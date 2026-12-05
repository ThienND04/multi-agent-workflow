#!/usr/bin/env node
// monitor.js: trang theo dõi local dạng văn phòng hoạt hình (mỗi tính năng một dãy bàn). Chỉ đọc.
//
// Chạy:   node workflow/monitor.js              rồi mở http://localhost:4300
//         node workflow/monitor.js --port 5000
//         (thường không cần chạy riêng: sh workflow/watch.sh tự mở kèm monitor)
//         node workflow/monitor.js --demo --port 4321   xem thử giao diện với dữ liệu giả (không đụng dự án)
// Cần:    Node.js 18 trở lên. Không cần cài thư viện nào.
//
// File này là máy chủ (đọc trạng thái, API). Giao diện nằm ở workflow/monitor-ui/: index.html, style.css,
// js/NN-*.js (01-core, 02-art: hàm vẽ và đồ đạc, 03-office: dựng văn phòng, 04-pets, 05-fun, 06-foreman,
// 07-play, 08-panels: các khu HTML). Phong cách vẽ: skill pixel-ui (.claude/skills/pixel-ui/ của repo kit).
// Trang đọc đúng các file mà watch.sh đọc: workflow/agents.txt, workflow/F-*/SPEC.md,
// tasks/, questions/, bugs/, và log trong workflow/logs/. Không bao giờ đọc .env.
// Chỉ lắng nghe trên 127.0.0.1: máy khác trong mạng không truy cập được.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

let metricsMod = null;
let learnMod = null;
try { metricsMod = require('./metrics.js'); } catch {}
try { learnMod = require('./learn.js'); } catch {}

let port = 4300, DEMO = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--port') port = Number(argv[++i]);
  else if (argv[i] === '--demo') DEMO = true;
  else { console.error('Tham số không hiểu: ' + argv[i]); process.exit(1); }
}

let ROOT;
// Nhà chung nhiều repo (workflow/repos.conf cạnh file này): gốc là thư mục cha của workflow/, không cần git.
if (fs.existsSync(path.join(__dirname, 'repos.conf')) && path.basename(__dirname) === 'workflow') ROOT = path.resolve(__dirname, '..');
else {
  try { ROOT = cp.execSync('git rev-parse --show-toplevel', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { ROOT = process.cwd(); }
}
let W = path.join(ROOT, 'workflow');
let RUNDIR = path.join(W, '.run');

// ---------- Đọc dữ liệu ----------
function frontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (!/^---/.test(lines[0] || '')) return {};
  const o = {};
  for (let i = 1; i < lines.length; i++) {
    if (/^---/.test(lines[i])) break;
    const m = lines[i].match(/^([A-Za-z_]+):(.*)$/);
    // "#" chỉ là chú thích khi có khoảng trắng ở cả hai bên ("review  # review | …"), nên "Sửa lỗi #123" giữ nguyên;
    // bỏ một cặp ngoặc bao quanh giá trị. Cùng quy tắc với fm() trong watch.sh.
    if (m) o[m[1]] = m[2].replace(/\s#(\s.*)?$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  return o;
}
// Lấy các mục có tiêu đề khớp re (ví dụ "Cách thử", "Báo cáo") trong phần thân Markdown
function sections(text, re) {
  const lines = text.split(/\r?\n/), out = [];
  let i = 0;
  if (/^---/.test(lines[0] || '')) { i = 1; while (i < lines.length && !/^---/.test(lines[i])) i++; i++; }
  for (; i < lines.length; i++) {
    const h = lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (!h || !re.test(h[2])) continue;
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) { const n = lines[j].match(/^(#{1,6})\s/); if (n && n[1].length <= h[1].length) break; body.push(lines[j]); }
    out.push({ title: h[2].trim(), text: body.join('\n').trim().slice(0, 3000) });
    i = j - 1;
  }
  return out;
}
// Phần thân (bỏ frontmatter), dùng cho câu hỏi chờ chủ dự án
const bodyOf = text => text.replace(/^---[\s\S]*?\n---[^\n]*\n?/, '').trim().slice(0, 2000);
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };

// ---------- Xem thử (--demo): dữ liệu giả trong một thư mục tạm, không đọc hay ghi gì của dự án ----------
// Đi qua đủ các trạng thái, mỗi 9 giây một cảnh: agent được gọi đi từ cây nước vào bàn, tính năng xong
// bắn pháo giấy, watch.sh chết thì tắt đèn, rồi quay lại từ đầu. Dữ liệu đi qua đúng các hàm đọc file thật.
function demoSetup() {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'monitor-demo-'));
  const w = path.join(base, 'workflow');
  const put = (rel, text) => { const p = path.join(w, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
  const doc = (o, body) => '---\n' + Object.entries(o).map(([k, v]) => k + ': ' + v).join('\n') + '\n---\n' + (body || '');
  const task = (f, id, title, status, to, assignee, tester, reviewer) => put(f + '/tasks/' + id + '.md', doc(reviewer ? { id, title, status, to, assignee, reviewer, tester } : { id, title, status, to, assignee, tester }));
  const clear = () => { for (const n of fs.existsSync(w) ? fs.readdirSync(w) : []) if (/^F-|^\.run$|^logs$/.test(n)) fs.rmSync(path.join(w, n), { recursive: true, force: true }); };
  const scene = step => {
    clear();
    put('agents.txt', [
      'master-01 master manual phiên chat chính', 'master-02 master manual phiên chat song song', 'master-03 master manual phiên chat thứ ba',
      'master-04 master manual phiên chat thứ tư',
      'coder-01 coder subagent coder', 'coder-02 coder subagent coder', 'coder-03 coder auto claude -p --model sonnet',
      'coder-04 coder subagent coder-pro', 'coder-05 coder subagent coder', 'coder-06 coder subagent coder',
      'coder-07 coder subagent coder', 'coder-08 coder subagent coder',
      'reviewer-01 reviewer subagent reviewer',
      'tester-01 tester subagent tester', 'tester-02 tester window agy -i', 'tester-03 tester manual Antigravity',
      'tester-04 tester subagent tester'].join('\n') + '\n');
    // master-04 rảnh thật, cùng coder-07, coder-08, tester-04 rảnh: cây nước hết chỗ, người còn lại ngồi phòng chờ
    put('.run/master-04.now', 'Rảnh, vừa xong F-100\n');
    const t = Math.floor(Date.now() / 1000);
    put('.run/watch.beat', (step === 3 ? t - 900 : t) + ' 30 1\n');
    // Nhà chung nhiều repo: hai luồng việc trên ba repo, để thấy bộ lọc "Xem" ở đầu trang
    put('repos.conf', 'api develop mr feature/\nweb develop mr feature/\nworker main merge fix/\n');
    put('streams/auth.conf', 'api feat/otp\nweb feat/otp\n');
    put('streams/push.conf', 'api\nworker\n');
    // F-100: đã xong (chỉ còn trên bảng trắng)
    put('F-100-dang-nhap/SPEC.md', doc({ id: 'F-100', title: 'Trang đăng nhập mới', lane: 'full', status: 'done', to: 'none', master: 'master-01' }));
    put('F-099-slug/SPEC.md', doc({ id: 'F-099', title: 'Slug cho media', lane: 'quick', status: 'delivered', to: 'none', master: 'master-02' }, '## Việc treo\n- chờ feat/media-slug: cập nhật tài liệu API\n'));
    put('.run/coder-04.hist', '2026-11-21T08:10 2026-11-21T08:31 F-099 T-01 in_test\n2026-11-21T09:02 2026-11-21T09:15 F-102 T-01 in_test\n');
    put('.run/tester-03.hist', '2026-11-21T07:40 2026-11-21T08:05 F-100 T-02 verified\n');
    // F-101: đang làm; coder-01 Master gọi, coder-02 có việc chờ, coder-03 (auto) đang chạy, tester-01 có việc kiểm
    const f1 = 'F-101-otp';
    put(f1 + '/SPEC.md', doc({ id: 'F-101', title: 'Đăng nhập bằng mã OTP', lane: 'full', status: 'in_dev', to: 'none', master: 'master-01', stream: 'auth', repos: '[api, web]' }));
    task(f1, 'T-01', 'Gửi mã OTP', 'in_progress', 'coder-01', 'coder-01', 'tester-01');
    task(f1, 'T-02', 'Màn hình nhập mã', 'ready', 'coder-02', 'coder-02', 'tester-01');
    task(f1, 'T-03', 'Giới hạn số lần thử', 'ready', 'coder-03', 'coder-03', 'tester-01');
    task(f1, 'T-04', 'Hết hạn mã', 'in_test', 'tester-01', 'coder-01', 'tester-01');
    task(f1, 'T-06', 'Ghi nhật ký OTP', 'in_review', 'reviewer-01', 'coder-02', 'tester-01', 'reviewer-01');
    put('.run/coder-01.sub', 'F-101 T-01\n');
    put('.run/reviewer-01.sub', 'F-101 T-06\n');
    put('logs/20261117-090000-coder-03.log', '[đang chạy]\n'); put('.run/coder-03.pid', '1\n'); put('.run/coder-03.job', 'F-101 T-03\n');
    // F-102: làn nhanh, chờ bạn nghiệm thu; cảnh 2: xong (pháo giấy)
    const f2 = 'F-102-vod';
    put(f2 + '/SPEC.md', doc({ id: 'F-102', title: 'Sửa lỗi bảng VOD #42', lane: 'quick', status: step === 2 ? 'done' : 'acceptance', to: step === 2 ? 'none' : 'owner', master: 'master-02' },
      '## Cách thử\n1. Mở trang VOD, lọc theo năm.\n2. Bảng phải hiện đúng 20 dòng mỗi trang.\n'));
    task(f2, 'T-01', 'Sửa phân trang', step === 2 ? 'done' : 'verified', 'none', 'coder-04', 'master-02');
    // F-103: master-01 đang làm rõ (draft, to: none)
    put('F-103-csv/SPEC.md', doc({ id: 'F-103', title: 'Xuất báo cáo CSV', lane: 'full', status: 'draft', to: 'none', master: 'master-01' }));
    put('.run/master-01.now', 'Đang làm rõ: F-103 xuất báo cáo CSV\n');
    // F-104: coder-02 đang hỏi Master, tester-01 đang kiểm (Master gọi), coder-04 có lỗi phải sửa, coder-09 chưa khai báo
    const f4 = 'F-104-push';
    put(f4 + '/SPEC.md', doc({ id: 'F-104', title: 'Thông báo đẩy', lane: 'full', status: 'in_dev', to: 'none', master: 'master-02', stream: 'push', repos: '[api, worker]' }));
    task(f4, 'T-01', 'Đăng ký thiết bị', 'ready', 'coder-09', 'coder-09', 'tester-02');
    task(f4, 'T-02', 'Gửi thông báo', 'in_test', 'tester-01', 'coder-02', 'tester-01');
    task(f4, 'T-03', 'Mẫu nội dung', 'reopened', 'coder-04', 'coder-04', 'tester-02');
    put(f4 + '/questions/D-01.md', doc({ id: 'D-01', title: 'Gửi lại khi thiết bị offline?', from: 'coder-02', to: 'master-02', status: 'open', task: 'T-02' }));
    put(f4 + '/bugs/B-01.md', doc({ id: 'B-01', title: 'Thiếu tiêu đề', task: 'T-03', from: 'tester-02', to: 'coder-04', status: 'open', kind: 'bug' }));
    put('.run/tester-01.sub', 'F-104 T-02\n');
    put('.run/master-02.now', step === 2 ? 'Đang trả lời câu hỏi D-01 (F-104)\n' : 'Chờ bạn: nghiệm thu F-102\n');
    // master-03: làn trực tiếp, không có file nào trong workflow/, chỉ có dòng .now; cảnh 4: chờ bạn xem lại
    put('.run/master-03.now', step === 4 ? 'Chờ bạn: xem lại nút Lưu\n' : 'Sửa nút Lưu ở trang hồ sơ (làn trực tiếp)\n');
    // cảnh 1: coder-05 được giao việc ở F-101, đi từ cây nước vào bàn
    if (step === 1 || step === 2) { task(f1, 'T-05', 'Ghi log đăng nhập', 'in_progress', 'coder-05', 'coder-05', 'tester-01'); put('.run/coder-05.sub', 'F-101 T-05\n'); }
    // Khung trò chuyện: coder-03 (auto) có vài lượt, master-01 đang canh và đã trả lời một tin từ monitor
    const ms = Date.now(), min = 60 * 1000, line = o => JSON.stringify(o) + '\n';
    put('.run/chat/coder-03.jsonl', [
      { at: ms - 50 * min, from: 'system', kind: 'start', task: 'F-101 T-03', text: 'Bắt đầu F-101 T-03' },
      { at: ms - 38 * min, from: 'coder-03', kind: 'reply', task: 'F-101 T-03', exit: 0, text: 'Đã thêm giới hạn 5 lần thử mỗi 15 phút cho POST /otp/verify.\n- service: đếm số lần sai theo số điện thoại (Redis, TTL 15 phút)\n- trả 429 kèm retryAfter khi quá giới hạn\nTest xanh (12 ca mới). Chuyển T-03 sang in_test cho tester-01.' },
      { at: ms - 20 * min, from: 'owner', via: 'monitor', text: 'Giới hạn 5 lần có áp dụng cho cả gửi lại mã không?' },
      { at: ms - 20 * min, from: 'system', kind: 'start', task: 'F-101 T-03', text: 'Bắt đầu F-101 T-03' },
      { at: ms - 18 * min, from: 'coder-03', kind: 'reply', task: 'F-101 T-03', exit: 1, text: 'Chưa: gửi lại mã đang dùng giới hạn riêng (3 lần/giờ). Em hỏi Master để chốt (D-02).' },
    ].map(line).join(''));
    put('.run/master-01.listen', Math.floor(ms / 1000) + ' 1\n');
    put('.run/chat/master-01.jsonl', [
      { at: ms - 9 * min, from: 'owner', via: 'monitor', kind: 'ask', text: 'F-103 xuất CSV cần những cột nào thì hỏi anh trước khi viết SPEC nhé' },
      { at: ms - 9 * min, from: 'system', kind: 'delivered', text: 'Đã chuyển 1 tin vào phiên chat của master-01' },
      { at: ms - 7 * min, from: 'master-01', kind: 'reply', via: 'chat', text: 'Dạ Đại ca. Em đang làm rõ F-103: em sẽ đưa 2 phương án cột (tối thiểu / đầy đủ) trong phiên chat để Đại ca chọn.' },
    ].map(line).join(''));
    // Lượt hỏng (.turn) và khoá slot (.run/slots/*) mẫu để xem thử hiển thị đầy đủ
    put('.run/coder-04.turn', `at=${t - 180} exit=1 reason=quota retry_after=${t + 2400} files=1\n`);
    put('.run/coder-06.turn', `at=${t - 600} exit=1 reason=auth retry_after=0 files=0\n`);
    put('.run/slots/1/holder', `worktree=${base}\nunit=api\nat=${t - 1200}\n`);
    put('.run/slots/2/holder', `worktree=${path.join(base, 'worktree-da-xoa')}\nunit=worker\nat=${t - 5400}\n`);
    // Dữ liệu Hiệu năng & Vòng học mẫu cho panel /api/metrics và /api/learn
    put('.run/metrics.jsonl', [
      { ts: t - 3600, agent: 'coder-03', role: 'coder', tool: 'claude', model: 'sonnet', feature: 'F-101', task: 'T-03', durationSec: 185, inTokens: 3200, outTokens: 900, cacheRead: 12800, cacheWrite: 600, stepsCount: 5, costUsd: 0.19, exit: 0, reason: 'ok' },
      { ts: t - 1800, agent: 'tester-02', role: 'tester', tool: 'agy', model: 'gemini', feature: 'F-104', task: 'T-03', durationSec: 140, inTokens: null, outTokens: null, cacheRead: null, cacheWrite: null, stepsCount: 4, costUsd: null, exit: 0, reason: 'ok' },
      { ts: t - 600, agent: 'coder-04', role: 'coder', tool: 'claude', model: 'sonnet', feature: 'F-104', task: 'T-03', durationSec: 75, inTokens: 1100, outTokens: 200, cacheRead: 2900, cacheWrite: 0, stepsCount: 2, costUsd: 0.06, exit: 1, reason: 'quota' },
    ].map(line).join(''));
    put('.run/transitions.jsonl', [
      { ts: t - 2400, file: 'F-101-otp/tasks/T-04.md', feature: 'F-101', task: 'T-04', fromStatus: 'in_review', toStatus: 'in_test', fromTo: 'reviewer-01', toTo: 'tester-01', waitSec: 420 },
      { ts: t - 1200, file: 'F-102-vod/tasks/T-01.md', feature: 'F-102', task: 'T-01', fromStatus: 'acceptance', toStatus: 'done', fromTo: 'owner', toTo: 'none', waitSec: 900 },
    ].map(line).join(''));
    put(f1 + '/bugs/B-01.md', doc({ id: 'B-01', title: 'Thiếu max độ dài DTO OTP', task: 'T-01', from: 'master-01', to: 'none', status: 'closed', kind: 'acceptance', missed_at: 'review', unit: 'api', pattern: 'dto-missing-max' }));
    put(f4 + '/bugs/B-02.md', doc({ id: 'B-02', title: 'Chưa chặn chuỗi quá dài ở push title', task: 'T-03', from: 'master-02', to: 'none', status: 'closed', kind: 'acceptance', missed_at: 'review', unit: 'api', pattern: 'dto-missing-max' }));
  };
  let step = 0;
  const next = () => { try { scene(step % 5); } catch (e) { console.error(e.message); } step++; };
  next(); setInterval(next, 9000);
  process.on('exit', () => { try { fs.rmSync(base, { recursive: true, force: true }); } catch {} });
  return w;
}
if (DEMO) { W = demoSetup(); RUNDIR = path.join(W, '.run'); }


function readAgents() {
  return read(path.join(W, 'agents.txt')).split(/\r?\n/).map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(l => { const p = l.split(/\s+/); return { id: p[0], role: p[1] || '', mode: p[2] || '', note: p.slice(3).join(' ') }; });
}

function lastLog(id) {
  const d = path.join(W, 'logs');
  if (!isDir(d)) return null;
  const names = fs.readdirSync(d).filter(n => n.endsWith('-' + id + '.log')).sort();
  if (!names.length) return null;
  const name = names[names.length - 1];
  const text = read(path.join(d, name));
  const finished = /\[kết thúc/.test(text);
  const lines = text.trimEnd().split(/\r?\n/);
  let mtime = null; try { mtime = fs.statSync(path.join(d, name)).mtime.toISOString(); } catch {}
  return { name, finished, mtime, tail: lines.slice(-15).join('\n') };
}

function readFeatures() {
  if (!isDir(W)) return [];
  return fs.readdirSync(W).filter(n => /^F-\d+/.test(n) && isDir(path.join(W, n))).sort().map(dir => {
    const fd = path.join(W, dir);
    const specText = read(path.join(fd, 'SPEC.md'));
    const s = frontmatter(specText);
    const items = [];
    // Lần sửa cuối của file (ms): trang tính "đã chờ bạn bao lâu" từ đây. Chỉ là ước lượng (sửa chính tả cũng đổi);
    // không đọc được thì 0, trang coi như không biết
    const mtimeOf = rel => { try { return fs.statSync(path.join(fd, rel)).mtimeMs; } catch { return 0; } };
    const add = (rel, m, kind, text) => items.push({
      path: dir + '/' + rel, file: rel, kind, id: m.id || rel, title: m.title || '', status: m.status || '',
      to: m.to || 'none', assignee: m.assignee || '', reviewer: m.reviewer || '', tester: m.tester || '', from: m.from || '',
      repo: listOf(m.repo).join(', '), at: mtimeOf(rel),
      // Chỉ kèm nội dung khi file đang chờ chủ dự án
      sections: m.to !== 'owner' ? [] : kind === 'spec' ? sections(text, /cách thử|báo cáo/i) : [{ title: 'Nội dung', text: bodyOf(text) }],
    });
    if (specText) add('SPEC.md', s, 'spec', specText);
    for (const sub of ['tasks', 'questions', 'bugs']) {
      const sd = path.join(fd, sub);
      if (!isDir(sd)) continue;
      for (const n of fs.readdirSync(sd).filter(n => n.endsWith('.md')).sort()) { const t = read(path.join(sd, n)); add(sub + '/' + n, frontmatter(t), sub, t); }
    }
    // Nhà chung: luồng việc và các repo của tính năng (repos: trong SPEC, thêm repo của từng việc nếu SPEC thiếu)
    const repos = [...new Set([...listOf(s.repos), ...items.flatMap(it => listOf(it.repo))])];
    return { dir, id: s.id || dir.split('-').slice(0, 2).join('-'), title: s.title || dir, status: s.status || '', to: s.to || 'none', master: s.master || '', lane: s.lane || '', stream: s.stream || '', repos, items };
  });
}

// listOf: "[a, b]" hay "a b" thành mảng tên
function listOf(v) { return String(v || '').replace(/[[\]"']/g, '').split(/[\s,]+/).filter(Boolean); }

// Nhà chung: repo trong repos.conf và các luồng trong streams/ (null nếu là chế độ một repo)
function readHome() {
  const conf = read(path.join(W, 'repos.conf'));
  if (!conf) return null;
  const repos = conf.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => { const p = l.split(/\s+/); return { name: p[0], base: p[1] || '', delivery: p[2] || '', prefix: p[3] || '' }; });
  const sd = path.join(W, 'streams');
  const streams = isDir(sd) ? fs.readdirSync(sd).filter(n => n.endsWith('.conf')).sort().map(n => ({
    name: n.slice(0, -5),
    repos: read(path.join(sd, n)).split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
      .map(l => { const p = l.split(/\s+/); return { repo: p[0], branch: p[1] || '' }; }),
  })) : [];
  return { repos, streams };
}

// .run/lint.txt của watch.sh: mỗi dòng có tiền tố "! " (chặn tiến độ) hay "~ " (dọn dẹp); bản cũ không có tiền tố thì
// coi là chặn. Giữ dạng cũ cho giao diện (anomalies là mảng chữ): dòng chặn trước, dòng dọn dẹp sau và mở đầu bằng
// "Dọn dẹp: "; anomaliesBlocking là số dòng chặn ở đầu mảng. Bỏ dòng "agent <ID> đang tạm dừng: …": giao diện đã hiện
// agent tạm dừng (kèm lý do) ở mục riêng.
function readAnomalies() {
  const block = [], house = [];
  for (const raw of read(path.join(W, '.run', 'lint.txt')).split(/\r?\n/)) {
    const line = raw.replace(/`/g, '').trim();
    if (!line) continue;
    if (line.startsWith('~ ')) { house.push('Dọn dẹp: ' + line.slice(2)); continue; }
    const text = line.replace(/^! /, '');
    if (/^agent \S+ đang tạm dừng: /.test(text)) continue;
    block.push(text);
  }
  return { anomalies: [...block, ...house], anomaliesBlocking: block.length };
}

// Master ghi .run/<ID>.now một dòng: đang làm gì, hoặc "Chờ bạn: …". Rỗng là phiên rảnh hay đã xong.
function readMasters() {
  const out = [];
  let names = [];
  try { names = fs.readdirSync(RUNDIR).filter(n => n.endsWith('.now')); } catch { return out; }
  for (const n of names) {
    const fp = path.join(RUNDIR, n), text = read(fp).trim().split(/\r?\n/)[0] || '';
    if (!text) continue;
    let at = 0; try { at = fs.statSync(fp).mtimeMs; } catch {}
    out.push({ id: n.slice(0, -4), text: text.slice(0, 300), at, waitOwner: /^chờ\s+(bạn|đại\s*ca)/i.test(text) });
  }
  return out;
}

// watch.sh ghi .run/watch.beat "<giây> <chu kỳ> <pid> <số giây vòng quét trước>" nhiều lần mỗi vòng quét (bản cũ
// chỉ có 3 trường); dừng đàng hoàng thì ghi .run/watch.stopped
function readWatch() {
  const b = read(path.join(RUNDIR, 'watch.beat')).trim().split(/\s+/);
  if (b[0]) {
    // Vòng quét chậm (Git Bash, nhiều file) thì nới ngưỡng theo nó, kẻo báo nhầm "đã chết" khi watch.sh vẫn đang quét
    // dở; chậm hơn 2 chu kỳ thì báo "chậm" để Đại ca biết agent sẽ được đánh thức trễ
    const at = Number(b[0]) * 1000, iv = Number(b[1]) || 30, tick = Number(b[3]) || 0;
    const limit = Math.max(iv * 3, tick * 2) + 30;
    return { state: Date.now() - at < limit * 1000 ? 'running' : 'dead', at, tick, slow: tick > iv * 2 };
  }
  const s = read(path.join(RUNDIR, 'watch.stopped')).trim();
  if (s) { const i = s.indexOf(' '); return { state: 'stopped', at: Number(i > 0 ? s.slice(0, i) : s) * 1000, reason: i > 0 ? s.slice(i + 1) : '' }; }
  return { state: 'never' };
}

function detectCliTool(mode, note) {
  if (mode !== 'auto' && mode !== 'window') return '';
  const parts = String(note || '').trim().split(/\s+/);
  for (const p of parts) {
    const base = path.basename(p);
    if (base === 'claude' || base === 'agy' || base === 'opencode') return base;
  }
  return '';
}

function turnHint(reason, id, cliTool) {
  const resume = 'sh workflow/watch.sh --resume ' + id;
  if (reason === 'auth') {
    if (cliTool === 'claude') return 'Đăng nhập lại Claude CLI (claude /login), rồi chạy: ' + resume;
    if (cliTool === 'agy') return 'Đăng nhập lại agy CLI, rồi chạy: ' + resume;
    return 'Kiểm tra đăng nhập hoặc API key của CLI, rồi chạy: ' + resume;
  }
  if (reason === 'denied') return 'Công cụ bị chặn quyền: thêm allow rule trong cấu hình CLI (settings.json / permission mode), rồi chạy: ' + resume;
  if (reason === 'quota') return 'Đã chạm hạn mức: chờ tới giờ hồi để watch.sh tự chạy lại, hoặc đổi model/tài khoản rồi chạy: ' + resume;
  if (reason === 'timeout') return 'Lượt chạy quá thời gian: chia nhỏ việc hoặc kiểm tra tiến trình treo, sau đó đánh thức lại.';
  if (reason === 'transient') return 'Lỗi tạm thời (mạng/CLI): xem log gần nhất và thử đánh thức lại.';
  if (reason === 'stopped') return 'Lượt trước đã được dừng thủ công.';
  return '';
}

// .run/<ID>.turn do agent.js ghi sau mỗi lượt: "at=<giây> exit=<mã> reason=<lý_do> retry_after=<giây> files=<số>"
function readTurn(id, cliTool) {
  const raw = read(path.join(RUNDIR, id + '.turn')).trim();
  if (!raw) return null;
  const o = {};
  for (const tok of raw.split(/\s+/)) {
    const i = tok.indexOf('=');
    if (i > 0) o[tok.slice(0, i)] = tok.slice(i + 1);
  }
  const reason = o.reason || '';
  if (!reason) return null;
  const atSec = Number(o.at) || 0;
  const retrySec = Number(o.retry_after) || 0;
  const exitNum = o.exit !== undefined && o.exit !== '' ? Number(o.exit) : null;
  const filesNum = Number(o.files) || 0;
  return {
    at: atSec > 0 ? atSec * 1000 : 0,
    exit: Number.isFinite(exitNum) ? exitNum : null,
    reason,
    retryAfter: retrySec > 0 ? retrySec * 1000 : 0,
    files: Number.isFinite(filesNum) ? filesNum : 0,
    hint: turnHint(reason, id, cliTool),
  };
}

// Khoá slot đang giữ: workflow/.run/slots/<n>/holder (run.sh ghi worktree=, shared=, unit=, at=, có thể kèm pid=)
function readSlots() {
  const dir = path.join(RUNDIR, 'slots');
  if (!isDir(dir)) return [];
  const names = fs.readdirSync(dir).filter(n => /^\d+$/.test(n) && isDir(path.join(dir, n)))
    .sort((a, b) => Number(a) - Number(b));
  return names.map(name => {
    const holder = read(path.join(dir, name, 'holder'));
    let worktree = '';
    const shared = [];
    const units = [];
    let atSec = 0;
    let pid = null;
    for (const rawLine of holder.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const i = line.indexOf('=');
      if (i <= 0) continue;
      const k = line.slice(0, i), v = line.slice(i + 1).trim();
      if (!v) continue;
      if (k === 'worktree' && !worktree) worktree = v;
      else if (k === 'shared') shared.push(v);
      else if (k === 'unit' && !units.includes(v)) units.push(v);
      else if (k === 'at' && !atSec) atSec = Number(v) || 0;
      else if (k === 'pid' && pid === null) {
        const p = Number(v);
        if (Number.isInteger(p) && p > 0) pid = p;
      }
    }
    const allWts = [worktree, ...shared].filter(Boolean);
    const worktreeAlive = allWts.some(wt => isDir(wt));
    let pidAlive = null;
    if (pid !== null) {
      try { process.kill(pid, 0); pidAlive = true; } catch { pidAlive = false; }
    }
    const alive = allWts.length > 0 && worktreeAlive && (pid === null || pidAlive);
    return {
      slot: Number(name),
      worktree,
      shared,
      units,
      pid,
      pidAlive,
      at: atSec > 0 ? atSec * 1000 : 0,
      alive,
      orphan: !alive,
    };
  });
}

function readAgentSession(id) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(RUNDIR, 'sessions', id + '.json'), 'utf8'));
    return {
      sessionId: raw.sessionId || null,
      tool: raw.tool || '',
      turnCount: raw.turnCount || 0,
      lastUsedAt: raw.lastUsedAt || null,
      lastTask: raw.lastTask || '',
      lastExitCode: typeof raw.lastExitCode === 'number' ? raw.lastExitCode : null,
      forceNew: Boolean(raw.forceNew),
      history: Array.isArray(raw.history) ? raw.history.slice(0, 12) : [],
    };
  } catch {
    return null;
  }
}

// ---------- Khung trò chuyện ----------
// .run/chat/<ID>.jsonl (agent.js ghi câu trả lời mỗi lượt, lệnh say, monitor ghi tin Đại ca gửi Master). Chỉ đọc phần
// cuối file: trang làm mới 3 giây một lần
const CHAT_TAIL_BYTES = 96 * 1024;
const CHAT_TAIL_ITEMS = 60;
const MAX_CHAT_TEXT = 4000;
const LISTEN_STALE_MS = 60 * 1000;
function readChat(id) {
  const file = path.join(RUNDIR, 'chat', id + '.jsonl');
  let text = '';
  try {
    const size = fs.statSync(file).size, fd = fs.openSync(file, 'r');
    const len = Math.min(size, CHAT_TAIL_BYTES), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd);
    text = buf.toString('utf8');
    if (len < size) text = text.slice(text.indexOf('\n') + 1);
  } catch { return []; }
  return text.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } })
    .filter(m => m && typeof m.text === 'string').slice(-CHAT_TAIL_ITEMS)
    .map(m => ({ at: Number(m.at) || 0, from: String(m.from || ''), kind: m.kind || '', via: m.via || '', task: m.task || '',
      exit: typeof m.exit === 'number' ? m.exit : null, text: m.text }));
}
function appendChatLine(id, entry) {
  const dir = path.join(RUNDIR, 'chat');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, id + '.jsonl'), JSON.stringify({ at: Date.now(), ...entry }) + '\n', 'utf8');
}
// Master đang tự canh hộp thư (agent.sh inbox): nhịp tim .run/<ID>.listen "<giây epoch> <pid>" còn mới
function isListening(id) {
  const sec = Number(read(path.join(RUNDIR, id + '.listen')).trim().split(/\s+/)[0]);
  return Number.isFinite(sec) && sec > 0 && Date.now() - sec * 1000 < LISTEN_STALE_MS;
}

function state() {
  const agents = readAgents();
  // Chỉ Master ghi .now. Coder, Tester (subagent cũng nạp CLAUDE.md) lỡ ghi thì bỏ qua, kẻo "Chờ bạn:" của họ
  // (thật ra là chờ Master) hiện thành việc chờ chủ dự án
  const isMaster = new Set(agents.filter(a => a.role === 'master').map(a => a.id));
  const masters = readMasters().filter(m => isMaster.has(m.id));
  const byId = Object.fromEntries(agents.map(a => [a.id, a]));
  for (const a of agents) {
    const lg = lastLog(a.id);
    a.running = !!(lg && !lg.finished && fs.existsSync(path.join(W, '.run', a.id + '.pid')));
    // Vừa đánh thức, tiến trình đã có mà log của lượt chưa kịp tạo: vẫn là đang chạy (kẻo trang cho gửi tin thứ hai ngay)
    if (!a.running) {
      // agent.js ghi được "<pid> ns=… boot=…": chỉ chữ đầu là pid
      const pidFile = path.join(W, '.run', a.id + '.pid'), pid = Number(read(pidFile).trim().split(/\s+/)[0]);
      try {
        if (pid > 0 && (!lg || fs.statSync(pidFile).mtimeMs >= Date.parse(lg.mtime || 0))) { process.kill(pid, 0); a.running = true; }
      } catch {}
    }
    a.lastLog = lg; a.pending = []; a.features = [];
    a.paused = fs.existsSync(path.join(W, '.run', a.id + '.paused'));
    // .paused: "<dd/mm HH:MM> <lý do>[ until=<giây>]" (bản cũ chỉ có ngày giờ); until= là chờ hạn mức, watch.sh tự chạy lại
    const pausedLine = a.paused ? read(path.join(W, '.run', a.id + '.paused')).split(/\r?\n/)[0] : '';
    a.pausedWhy = pausedLine.replace(/\s*until=\d+/, '').trim();
    a.pausedUntil = (Number((pausedLine.match(/until=(\d+)/) || [])[1]) || 0) * 1000;
    a.cliTool = detectCliTool(a.mode, a.note);
    a.session = readAgentSession(a.id);
    a.lastTurn = readTurn(a.id, a.cliTool);
    // Subagent do Master gọi không có pid hay log của watch.sh: Master ghi .run/<id>.sub ("F-001 T-01") lúc gọi,
    // ghi rỗng khi xong. File cũ hơn 90 phút coi như Master quên xoá.
    a.sub = '';
    try {
      const sf = path.join(W, '.run', a.id + '.sub');
      if (Date.now() - fs.statSync(sf).mtimeMs < 90 * 60 * 1000) a.sub = read(sf).trim();
    } catch {}
    if (a.sub) a.running = true;
    // Agent auto/window đang chạy: watch.sh ghi .run/<id>.job các việc nó được đánh thức cho ("F-001 T-01, F-001 B-02")
    a.job = a.running && !a.sub ? read(path.join(W, '.run', a.id + '.job')).trim() : '';
    // Các tính năng agent đang chạy cho; rỗng là không biết (hiện "đang chạy" ở mọi dãy bàn như cũ)
    a.runIn = [...new Set(((a.sub || a.job).match(/F-\d+/g) || []))];
    const m = masters.find(x => x.id === a.id);
    a.now = m ? m.text : ''; a.nowWait = !!(m && m.waitOwner); a.nowAt = m ? m.at : 0;
    // Lịch sử các lần Master gọi subagent: .run/<id>.hist, mỗi dòng "<bắt đầu> <xong> <F-NNN> <T-xx> <kết quả>"
    a.hist = read(path.join(W, '.run', a.id + '.hist')).split(/\r?\n/).filter(l => l.trim()).slice(-6).reverse()
      .map(l => { const p = l.trim().split(/\s+/); return { start: p[0] || '', end: p[1] || '', what: p.slice(2).join(' ') }; });
    // Khung trò chuyện: tin gần đây; Master: có đang canh không, còn bao nhiêu tin Đại ca chưa chuyển vào phiên chat
    a.chat = readChat(a.id);
    a.listening = a.role === 'master' && isListening(a.id);
    a.asks = a.role === 'master' ? read(path.join(RUNDIR, a.id + '.ask')).split('\n').filter(l => l.trim()).length : 0;
  }
  const features = readFeatures();
  const owner = [];
  const unknown = new Set();
  for (const f of features) {
    const members = new Set();
    if (f.master) members.add(f.master);
    for (const it of f.items) {
      for (const x of [it.assignee, it.reviewer, it.tester]) if (x) members.add(x);
      if (it.to === 'owner') owner.push({ feature: f.id, featureTitle: f.title, ...it });
      else if (it.to && it.to !== 'none') {
        members.add(it.to);
        if (byId[it.to]) byId[it.to].pending.push(it.path); else unknown.add(it.to);
      }
    }
    f.members = [...members];
    for (const m of f.members) if (byId[m]) byId[m].features.push(f.id); else unknown.add(m);
  }
  return {
    project: DEMO ? 'XEM THỬ (dữ liệu giả)' : path.basename(ROOT), now: new Date().toISOString(),
    hasWorkflow: isDir(W), agents, features, owner, unknown: [...unknown], masters, slots: readSlots(), watch: readWatch(), home: readHome(),
    // Do watch.sh ghi mỗi lần quét (việc không ai cầm, status/to lệch, thiếu Nguồn:, chờ quá lâu): xem readAnomalies
    ...readAnomalies(),
    // Phiên bản giao diện: tab đang mở thấy v khác lần đầu thì tự tải lại trang (uiVersion() ở cuối file)
    v: uiVersion(),
  };
}

// ---------- Máy chủ ----------
// Mã bí mật cho lệnh dừng (sh workflow/watch.sh --stop): ghi vào .run/, chỉ ai đọc được thư mục dự án mới dừng được.
// UI_TOKEN chỉ giữ trong bộ nhớ và nhúng vào HTML khi phục vụ trang, dùng chống CSRF cho các nút điều khiển trên web.
const TOKEN = crypto.randomBytes(16).toString('hex');
const UI_TOKEN = crypto.randomBytes(16).toString('hex');
const runFile = n => path.join(RUNDIR, n);
function writeRun() {
  if (!isDir(W)) return;
  try {
    fs.mkdirSync(RUNDIR, { recursive: true });
    fs.writeFileSync(runFile('monitor.token'), TOKEN, { mode: 0o600 });
    fs.writeFileSync(runFile('monitor.port'), String(port));
    fs.writeFileSync(runFile('monitor.pid'), String(process.pid));
  } catch {}
}
function quit() {
  if (read(runFile('monitor.token')).trim() === TOKEN) for (const n of ['monitor.token', 'monitor.port', 'monitor.pid']) { try { fs.unlinkSync(runFile(n)); } catch {} }
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, quit);

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 65536) { reject(new Error('Dữ liệu quá lớn')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON không hợp lệ')); }
    });
    req.on('error', reject);
  });
}

function checkUiAuth(req, res) {
  if (DEMO) { sendJson(res, 400, { error: 'Chế độ xem thử không hỗ trợ thao tác ghi.' }); return false; }
  if (!isDir(W)) { sendJson(res, 400, { error: 'Không tìm thấy thư mục workflow/.' }); return false; }
  if (req.headers['x-ui-token'] !== UI_TOKEN) { sendJson(res, 403, { error: 'Thiếu hoặc sai mã phiên UI.' }); return false; }
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    sendJson(res, 403, { error: 'Origin không hợp lệ.' });
    return false;
  }
  return true;
}

function validId(id) {
  return typeof id === 'string' && /^[a-z]+-[0-9a-z-]+$/.test(id) && id !== 'owner' && id !== 'none';
}

function sanitizeOpt(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (!/^[A-Za-z0-9._:/-]+$/.test(trimmed)) throw new Error('Tham số chứa ký tự không hợp lệ: ' + trimmed);
  return trimmed;
}

function buildAgentLine(body) {
  const id = String(body.id || '').trim();
  const role = String(body.role || '').trim();
  const mode = String(body.mode || '').trim();
  const tool = String(body.tool || '').trim();
  const model = sanitizeOpt(body.model || '');
  const effort = sanitizeOpt(body.effort || '');
  const note = String(body.note || '').replace(/[\r\n]/g, ' ').trim();

  if (!validId(id)) throw new Error('ID không hợp lệ (dạng đúng: coder-03, reviewer-01, tester-03, master-04).');
  if (!['master', 'coder', 'reviewer', 'tester'].includes(role)) throw new Error('Vai chỉ có thể là master, coder, reviewer hoặc tester.');
  if (!['auto', 'manual', 'window', 'subagent'].includes(mode)) throw new Error('Chế độ không hợp lệ.');

  let rest = note;
  if (mode === 'auto') {
    if (tool === 'claude') {
      const args = ['claude', '--permission-mode', 'acceptEdits'];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      rest = args.join(' ');
    } else if (tool === 'agy') {
      const args = ['agy', '--mode', 'accept-edits'];
      if (model) args.push('--model', model);
      if (effort) args.push('--effort', effort);
      rest = args.join(' ');
    } else if (tool === 'opencode') {
      const args = ['opencode'];
      if (model) args.push('--model', model);
      rest = args.join(' ');
    } else {
      throw new Error('Chế độ auto chỉ hỗ trợ công cụ claude, agy hoặc opencode.');
    }
  } else if (!rest) {
    rest = tool && tool !== 'terminal' ? `phiên ${tool}` : 'phiên mở tay';
  }
  // Canh cột, nhưng luôn chừa ít nhất một khoảng trắng (vai "reviewer" dài đúng bằng cột, nếu không sẽ dính vào chế độ).
  const column = (text, width) => (text.length >= width ? text + ' ' : text.padEnd(width));
  return { id, line: `${column(id, 14)}${column(role, 8)}${column(mode, 10)}${rest}` };
}

function upsertAgentInFile(id, newLine, allowUpdate) {
  const agentsPath = path.join(W, 'agents.txt');
  const lines = read(agentsPath).split(/\r?\n/);
  let foundIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith('#')) continue;
    if (t.split(/\s+/)[0] === id) { foundIdx = i; break; }
  }
  if (foundIdx !== -1 && !allowUpdate) throw new Error(`Agent '${id}' đã tồn tại trong workflow/agents.txt.`);
  if (foundIdx !== -1) lines[foundIdx] = newLine;
  else {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(newLine);
  }
  fs.writeFileSync(agentsPath, lines.join('\n') + '\n', 'utf8');
}

function removeAgentFromFile(id) {
  const agentsPath = path.join(W, 'agents.txt');
  const lines = read(agentsPath).split(/\r?\n/);
  let removed = false;
  const kept = lines.filter(l => {
    const t = l.trim();
    if (t && !t.startsWith('#') && t.split(/\s+/)[0] === id) { removed = true; return false; }
    return true;
  });
  if (!removed) throw new Error(`Không tìm thấy '${id}' trong workflow/agents.txt.`);
  fs.writeFileSync(agentsPath, dropFromTeams(kept, id).join('\n').replace(/\n*$/, '\n'), 'utf8');
}

// Xoá agent thì gỡ nó khỏi dòng đội "#team <Master>: <ID> …" (watch.sh --lint báo ID đội không có trong agents.txt);
// xoá Master thì bỏ cả dòng đội của nó, người trong đội thành người chung.
function dropFromTeams(lines, id) {
  const out = [];
  for (const line of lines) {
    const tokens = line.replace(/,/g, ' ').trim().split(/\s+/);
    if (tokens[0] !== '#team' || tokens.length < 2) { out.push(line); continue; }
    if (tokens[1].replace(/:$/, '') === id) continue;
    const members = tokens.slice(2).filter(m => m !== ':');
    if (!members.includes(id)) { out.push(line); continue; }
    const rest = members.filter(m => m !== id);
    if (rest.length) out.push(`#team ${tokens[1].replace(/:$/, '')}: ${rest.join(' ')}`);
  }
  return out;
}

function runAgentScript(args) {
  const scriptPath = path.join(W, 'agent.js');
  if (!fs.existsSync(scriptPath)) return Promise.reject(new Error('Thiếu workflow/agent.js. Hãy cập nhật kit.'));
  return new Promise((resolve, reject) => {
    cp.execFile(process.execPath, [scriptPath, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 15000 }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr || stdout || err.message || 'Lỗi chạy agent.js').trim();
        // Mã thoát của agent.js đi kèm lỗi: 3 là agent đang chạy hay đang được khởi chạy (API trả 409)
        return reject(Object.assign(new Error(msg), { exitCode: typeof err.code === 'number' ? err.code : null }));
      }
      resolve(stdout.trim());
    });
  });
}

async function handleApiPost(req, res, url) {
  if (!checkUiAuth(req, res)) return;
  let body;
  try { body = await readJsonBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }

  try {
    if (url === '/api/agents') {
      const { id, line } = buildAgentLine(body);
      upsertAgentInFile(id, line, Boolean(body.update));
      return sendJson(res, 200, { ok: true, id, state: state() });
    }
    if (url === '/api/agents/delete') {
      const id = String(body.id || '').trim();
      if (!validId(id)) return sendJson(res, 400, { error: 'ID không hợp lệ.' });
      const cur = state().agents.find(a => a.id === id);
      if (cur && cur.running) return sendJson(res, 409, { error: `Agent '${id}' đang chạy, hãy dừng trước khi xoá.` });
      removeAgentFromFile(id);
      return sendJson(res, 200, { ok: true, id, state: state() });
    }
    if (url === '/api/agent/wake') {
      const id = String(body.id || '').trim();
      if (!validId(id)) return sendJson(res, 400, { error: 'ID không hợp lệ.' });
      const args = ['wake', id, '--json'];
      if (body.newSession) args.push('--new');
      if (typeof body.msg === 'string' && body.msg.trim()) args.push('--msg', body.msg.trim());
      if (typeof body.files === 'string' && body.files.trim()) args.push('--files', body.files.trim());
      const out = await runAgentScript(args);
      return sendJson(res, 200, { ok: true, result: JSON.parse(out), state: state() });
    }
    if (url === '/api/agent/chat') {
      // Đại ca nhắn từ khung trò chuyện. Master trong phiên chat (manual, không có CLI): xếp tin vào .run/<ID>.ask,
      // lệnh canh inbox của Master giao vào đúng phiên đó. Agent có CLI: đánh thức kèm lời nhắn (agent.js tự ghi tin
      // và câu trả lời vào khung).
      const id = String(body.id || '').trim();
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!validId(id)) return sendJson(res, 400, { error: 'ID không hợp lệ.' });
      if (!text) return sendJson(res, 400, { error: 'Tin nhắn rỗng.' });
      if (text.length > MAX_CHAT_TEXT) return sendJson(res, 400, { error: `Tin nhắn dài quá ${MAX_CHAT_TEXT} ký tự.` });
      const a = state().agents.find(x => x.id === id);
      if (!a) return sendJson(res, 404, { error: `Không có '${id}' trong workflow/agents.txt.` });
      if (a.role === 'master' && !a.cliTool) {
        // Ghi dòng chat trước khi xếp tin: lệnh canh giao tin xong mới ghi mốc "đã chuyển", mốc phải đứng sau tin
        appendChatLine(id, { from: 'owner', via: 'monitor', kind: 'ask', text });
        fs.appendFileSync(path.join(RUNDIR, id + '.ask'), JSON.stringify({ at: Date.now(), text }) + '\n', 'utf8');
        return sendJson(res, 200, { ok: true, queued: true, listening: isListening(id), state: state() });
      }
      if (!a.cliTool) return sendJson(res, 400, { error: `${id} không chạy qua agent.js (chế độ ${a.mode}): nhắn trong công cụ của nó.` });
      if (a.running) return sendJson(res, 409, { error: `${id} đang chạy: nhắn được khi lượt này xong.` });
      const args = ['wake', id, '--json', '--msg', text, '--from', 'Đại ca (monitor)'];
      if (body.newSession) args.push('--new');
      const out = await runAgentScript(args);
      return sendJson(res, 200, { ok: true, result: JSON.parse(out), state: state() });
    }
    if (url === '/api/agent/new') {
      const id = String(body.id || '').trim();
      if (!validId(id)) return sendJson(res, 400, { error: 'ID không hợp lệ.' });
      const msg = await runAgentScript(['new', id]);
      return sendJson(res, 200, { ok: true, msg, state: state() });
    }
    if (url === '/api/agent/use') {
      const id = String(body.id || '').trim();
      const sessionId = String(body.sessionId || '').trim();
      if (!validId(id) || !sessionId) return sendJson(res, 400, { error: 'Thiếu ID hoặc sessionId.' });
      const msg = await runAgentScript(['use', id, sessionId]);
      return sendJson(res, 200, { ok: true, msg, state: state() });
    }
    if (url === '/api/agent/stop') {
      const id = String(body.id || '').trim();
      if (!validId(id)) return sendJson(res, 400, { error: 'ID không hợp lệ.' });
      const msg = await runAgentScript(['stop', id]);
      return sendJson(res, 200, { ok: true, msg, state: state() });
    }
    return sendJson(res, 404, { error: 'Không có endpoint này.' });
  } catch (e) {
    if (e.exitCode === 3) return sendJson(res, 409, { error: `Agent đang chạy hay đang được khởi chạy: nhắn được khi lượt này xong. (${e.message})` });
    return sendJson(res, 400, { error: e.message || String(e) });
  }
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url === '/api/stop') {
    if (req.headers['x-token'] !== TOKEN) { res.writeHead(403); return res.end(); }
    res.writeHead(200); res.end('ok');
    return setTimeout(quit, 50);
  }
  if (req.method === 'POST' && url.startsWith('/api/')) {
    return handleApiPost(req, res, url);
  }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  if (url === '/api/state') {
    let body;
    try { body = JSON.stringify(state()); } catch (e) { res.writeHead(500); return res.end(String(e.message)); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  if (url === '/api/metrics') {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const rawDays = q.get('days');
    const days = rawDays !== null && /^\d+$/.test(rawDays) ? Number(rawDays) : 7;
    const feature = (q.get('feature') || '').trim();
    let body;
    try { body = JSON.stringify(cachedMetrics(days, feature)); } catch (e) { res.writeHead(500); return res.end(String(e.message)); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  if (url === '/api/learn') {
    let body;
    try { body = JSON.stringify(cachedLearn()); } catch (e) { res.writeHead(500); return res.end(String(e.message)); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  // Chỉ ba đường cố định, không ghép đường dẫn từ yêu cầu: không đọc được file nào ngoài monitor-ui/
  const UI_ROUTES = {
    '/': ['text/html', () => uiFile('index.html').replace('__UI_TOKEN__', UI_TOKEN)],
    '/index.html': ['text/html', () => uiFile('index.html').replace('__UI_TOKEN__', UI_TOKEN)],
    '/ui/style.css': ['text/css', () => uiFile('style.css')],
    '/ui/app.js': ['text/javascript', uiScript],
  };
  if (Object.hasOwn(UI_ROUTES, url)) {
    const [type, make] = UI_ROUTES[url];
    let body;
    try { body = make(); } catch (e) { res.writeHead(500); return res.end('Thiếu file giao diện trong workflow/monitor-ui/: ' + e.message); }
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  res.writeHead(404); res.end('Không có');
});
function fail(e) {
  console.error(e && e.code === 'EADDRINUSE'
    ? `Cổng ${port} đang bị chiếm, có thể bởi monitor bản cũ (chưa có lệnh dừng): đóng terminal đang chạy nó. Hoặc dùng cổng khác: --port ${port + 1}`
    : String(e && e.message || e));
  process.exit(1);
}
let retried = false;
server.on('error', e => {
  // Cổng bận vì monitor cũ của chính dự án này: dừng nó bằng mã bí mật nó để lại, rồi chạy bản mới
  const old = read(runFile('monitor.token')).trim(), oldPort = Number(read(runFile('monitor.port')).trim());
  if (e.code !== 'EADDRINUSE' || retried || !old || oldPort !== port) return fail(e);
  retried = true;
  const r = http.request({ host: '127.0.0.1', port, path: '/api/stop', method: 'POST', headers: { 'X-Token': old }, timeout: 3000 }, res => {
    res.resume();
    if (res.statusCode !== 200) return fail(e);
    console.log('Đã dừng monitor cũ trên cổng ' + port + ', chạy bản mới.');
    setTimeout(() => server.listen(port, '127.0.0.1'), 800);
  });
  r.on('error', () => fail(e)); r.on('timeout', () => { r.destroy(); fail(e); }); r.end();
});
server.listen(port, '127.0.0.1', () => {
  writeRun();
  console.log(`Monitor: http://localhost:${port}   (đọc ${W})`);
  console.log('Ctrl+C để dừng, hoặc: sh workflow/watch.sh --stop');
});

// ---------- Trang ----------
// Giao diện nằm ở workflow/monitor-ui/: index.html, style.css, và js/NN-*.js (ghép theo thứ tự tên thành một
// /ui/app.js, vì các phần gọi lẫn nhau và có lệnh chạy ngay lúc nạp). Đọc lại mỗi lần phục vụ: sửa giao diện
// không cần khởi động lại monitor, chỉ cần tải lại trang.
const UI_DIR = path.join(__dirname, 'monitor-ui');
const UI_JS_RE = /^\d\d-[a-z-]+\.js$/;
function uiFile(name) { return fs.readFileSync(path.join(UI_DIR, name), 'utf8'); }
function uiScript() {
  const dir = path.join(UI_DIR, 'js');
  return fs.readdirSync(dir).filter(n => UI_JS_RE.test(n)).sort()
    .map(n => '// ===== ' + n + ' =====\n' + fs.readFileSync(path.join(dir, n), 'utf8')).join('\n');
}

const PERF_CACHE_TTL_MS = 5000;
const metricsCache = new Map();
const learnCache = { at: 0, data: null };

function mtimeOf(f) {
  try { return fs.statSync(f).mtimeMs; } catch { return 0; }
}

function cachedMetrics(days, feature) {
  if (!metricsMod) return { days, feature: feature || null, totals: { turns: 0, failedTurns: 0, failureRatePct: 0, rotations: 0, durationSec: 0, stepsCount: 0, inTokens: null, outTokens: null, cacheRead: null, cacheWrite: null, cacheHitPct: null, costUsd: null }, byAgent: {}, byFeature: {}, quality: { fpy: { passedFirst: 0, total: 0, pct: null }, acceptance: { total: 0, byMissedAt: { spec: 0, review: 0, test: 0, other: 0 } } }, waitByRole: {}, bottleneck: null };
  const stamp = `${mtimeOf(path.join(RUNDIR, 'metrics.jsonl'))}:${mtimeOf(path.join(RUNDIR, 'transitions.jsonl'))}`;
  const key = `${days}|${feature}`;
  const hit = metricsCache.get(key);
  const now = Date.now();
  if (hit && hit.stamp === stamp && now - hit.at < PERF_CACHE_TTL_MS) return hit.data;
  const data = metricsMod.computeMetrics(W, { days, feature });
  metricsCache.set(key, { at: now, stamp, data });
  return data;
}

function cachedLearn() {
  if (!learnMod) return { totalBugs: 0, byKind: {}, byMissedAt: { spec: 0, review: 0, test: 0, other: 0 }, byUnit: {}, repeatedPatterns: [], candidates: [], lensCounts: {} };
  const now = Date.now();
  if (learnCache.data && now - learnCache.at < PERF_CACHE_TTL_MS) return learnCache.data;
  const data = learnMod.analyzeLearning(W);
  learnCache.at = now;
  learnCache.data = data;
  return data;
}

// Phiên bản giao diện (v trong /api/state): băm tên, giờ sửa, cỡ của các file trang phục vụ (index.html, style.css,
// js/NN-*.js) và chính monitor.js. Sửa giao diện, hay watch.sh nạp monitor bản mới, thì v đổi và mọi tab đang mở tự tải
// lại, không phải F5 từng tab. Chỉ stat, không đọc nội dung. Nhớ đệm UI_VERSION_TTL_MS: nhiều tab cùng hỏi 3 giây một lần
// không phải stat lại cả thư mục. stat lỗi (file đang được lưu, vừa đổi tên) thì giữ v cũ, kẻo tab tải lại hai lần liền
const UI_VERSION_TTL_MS = 2000;
const UI_VERSION_LEN = 12;
const uiVer = { at: 0, v: '', err: '' };
function uiVersion() {
  const now = Date.now();
  if (uiVer.v && now - uiVer.at < UI_VERSION_TTL_MS) return uiVer.v;
  uiVer.at = now;
  try {
    const jsDir = path.join(UI_DIR, 'js');
    const files = [path.join(UI_DIR, 'index.html'), path.join(UI_DIR, 'style.css')]
      .concat(fs.readdirSync(jsDir).filter(n => UI_JS_RE.test(n)).sort().map(n => path.join(jsDir, n)), __filename);
    // mã phiên UI của tiến trình này cũng vào phép băm: monitor khởi động lại (watch.sh --restart, sập rồi bật lại) mà không
    // file nào đổi thì v vẫn đổi, tab tải lại và nhận UI_TOKEN mới; không thì mọi nút ghi trả 403 tới khi F5
    const h = crypto.createHash('sha1').update(UI_TOKEN + '\n');
    for (const f of files) { const st = fs.statSync(f); h.update(path.relative(__dirname, f) + ':' + st.mtimeMs + ':' + st.size + '\n'); }
    uiVer.v = h.digest('hex').slice(0, UI_VERSION_LEN);
    uiVer.err = '';
  } catch (e) {
    // Chỉ in một lần cho mỗi lỗi: file thiếu hẳn thì lần hỏi nào (2 giây một lần) cũng lỗi
    if (e.message !== uiVer.err) console.error('Không tính được phiên bản giao diện, giữ bản cũ: ' + e.message);
    uiVer.err = e.message;
  }
  return uiVer.v;
}
