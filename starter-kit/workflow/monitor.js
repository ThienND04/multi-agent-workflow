#!/usr/bin/env node
// monitor.js: trang theo dõi local dạng văn phòng hoạt hình (mỗi tính năng một dãy bàn). Chỉ đọc.
//
// Chạy:   node workflow/monitor.js              rồi mở http://localhost:4300
//         node workflow/monitor.js --port 5000
//         (thường không cần chạy riêng: sh workflow/watch.sh tự mở kèm monitor)
//         node workflow/monitor.js --demo --port 4321   xem thử giao diện với dữ liệu giả (không đụng dự án)
// Cần:    Node.js 18 trở lên. Không cần cài thư viện nào.
//
// Trang đọc đúng các file mà watch.sh đọc: workflow/agents.txt, workflow/F-*/SPEC.md,
// tasks/, questions/, bugs/, và log trong workflow/logs/. Không bao giờ đọc .env.
// Chỉ lắng nghe trên 127.0.0.1: máy khác trong mạng không truy cập được.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

let port = 4300, DEMO = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--port') port = Number(argv[++i]);
  else if (argv[i] === '--demo') DEMO = true;
  else { console.error('Tham số không hiểu: ' + argv[i]); process.exit(1); }
}

let ROOT;
try { ROOT = cp.execSync('git rev-parse --show-toplevel', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
catch { ROOT = process.cwd(); }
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
  const task = (f, id, title, status, to, assignee, tester) => put(f + '/tasks/' + id + '.md', doc({ id, title, status, to, assignee, tester }));
  const clear = () => { for (const n of fs.existsSync(w) ? fs.readdirSync(w) : []) if (/^F-|^\.run$|^logs$/.test(n)) fs.rmSync(path.join(w, n), { recursive: true, force: true }); };
  const scene = step => {
    clear();
    put('agents.txt', [
      'master-01 master manual phiên chat chính', 'master-02 master manual phiên chat song song',
      'master-03 master manual phiên chat thứ ba', 'master-04 master manual phiên chat thứ tư',
      'coder-01 coder subagent coder', 'coder-02 coder subagent coder', 'coder-03 coder auto claude -p --model sonnet',
      'coder-04 coder subagent coder-pro', 'coder-05 coder subagent coder',
      'tester-01 tester subagent tester', 'tester-02 tester window agy -i', 'tester-03 tester manual Antigravity'].join('\n') + '\n');
    const t = Math.floor(Date.now() / 1000);
    put('.run/watch.beat', (step === 3 ? t - 900 : t) + ' 30 1\n');
    // F-100: đã xong (chỉ còn trên bảng trắng)
    put('F-100-dang-nhap/SPEC.md', doc({ id: 'F-100', title: 'Trang đăng nhập mới', lane: 'full', status: 'done', to: 'none', master: 'master-01' }));
    put('F-099-slug/SPEC.md', doc({ id: 'F-099', title: 'Slug cho media', lane: 'quick', status: 'delivered', to: 'none', master: 'master-02' }, '## Việc treo\n- chờ feat/media-slug: cập nhật tài liệu API\n'));
    put('.run/coder-04.hist', '2026-11-21T08:10 2026-11-21T08:31 F-099 T-01 in_test\n2026-11-21T09:02 2026-11-21T09:15 F-102 T-01 in_test\n');
    put('.run/tester-03.hist', '2026-11-21T07:40 2026-11-21T08:05 F-100 T-02 verified\n');
    // F-101: đang làm; coder-01 Master gọi, coder-02 có việc chờ, coder-03 (auto) đang chạy, tester-01 có việc kiểm
    const f1 = 'F-101-otp';
    put(f1 + '/SPEC.md', doc({ id: 'F-101', title: 'Đăng nhập bằng mã OTP', lane: 'full', status: 'in_dev', to: 'none', master: 'master-01' }));
    task(f1, 'T-01', 'Gửi mã OTP', 'in_progress', 'coder-01', 'coder-01', 'tester-01');
    task(f1, 'T-02', 'Màn hình nhập mã', 'ready', 'coder-02', 'coder-02', 'tester-01');
    task(f1, 'T-03', 'Giới hạn số lần thử', 'ready', 'coder-03', 'coder-03', 'tester-01');
    // cảnh 2: T-04 kiểm tra đạt (dãy F-101 reo, pháo giấy); F-102 xong (pháo hoa toàn màn hình)
    task(f1, 'T-04', 'Hết hạn mã', step === 2 ? 'verified' : 'in_test', step === 2 ? 'none' : 'tester-01', 'coder-01', 'tester-01');
    put('.run/coder-01.sub', 'F-101 T-01\n');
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
    put(f4 + '/SPEC.md', doc({ id: 'F-104', title: 'Thông báo đẩy', lane: 'full', status: 'in_dev', to: 'none', master: 'master-02' }));
    task(f4, 'T-01', 'Đăng ký thiết bị', 'ready', 'coder-09', 'coder-09', 'tester-02');
    task(f4, 'T-02', 'Gửi thông báo', 'in_test', 'tester-01', 'coder-02', 'tester-01');
    task(f4, 'T-03', 'Mẫu nội dung', 'reopened', 'coder-04', 'coder-04', 'tester-02');
    put(f4 + '/questions/D-01.md', doc({ id: 'D-01', title: 'Gửi lại khi thiết bị offline?', from: 'coder-02', to: 'master-02', status: 'open', task: 'T-02' }));
    put(f4 + '/bugs/B-01.md', doc({ id: 'B-01', title: 'Thiếu tiêu đề', task: 'T-03', from: 'tester-02', to: 'coder-04', status: 'open', kind: 'bug' }));
    put('.run/tester-01.sub', 'F-104 T-02\n');
    // master-03 làm trực tiếp (không có thư mục tính năng), đang chờ bạn duyệt MR: ngồi dãy "Làm trực tiếp";
    // master-04 ghi "Chờ bạn" nhưng nhánh đã vào nhánh chính: coi là xong, ngồi phòng chờ
    put('.run/master-03.now', 'Chờ bạn: duyệt MR fix/vod-paging (làn trực tiếp)\n');
    put('.run/master-04.now', 'Chờ bạn: feat/media-thumb đã push, chờ MR\n');
    put('.run/merged.txt', 'now master-04 feat/media-thumb\n');
    put('.run/master-02.now', step === 2 ? 'Đang trả lời câu hỏi D-01 (F-104)\n' : 'Chờ bạn: nghiệm thu F-102\n');
    // cảnh 1: coder-05 được giao việc ở F-101, đi từ cây nước vào bàn
    if (step === 1 || step === 2) { task(f1, 'T-05', 'Ghi log đăng nhập', 'in_progress', 'coder-05', 'coder-05', 'tester-01'); put('.run/coder-05.sub', 'F-101 T-05\n'); }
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
    // at: lần sửa file cuối (ms), để monitor tính "chờ bạn đã bao lâu"
    const mtimeOf = rel => { try { return fs.statSync(path.join(fd, rel)).mtimeMs; } catch { return 0; } };
    const add = (rel, m, kind, text) => items.push({
      path: dir + '/' + rel, file: rel, kind, id: m.id || rel, title: m.title || '', status: m.status || '',
      to: m.to || 'none', assignee: m.assignee || '', tester: m.tester || '', from: m.from || '', at: mtimeOf(rel),
      // Chỉ kèm nội dung khi file đang chờ chủ dự án
      sections: m.to !== 'owner' ? [] : kind === 'spec' ? sections(text, /cách thử|báo cáo/i) : [{ title: 'Nội dung', text: bodyOf(text) }],
    });
    if (specText) add('SPEC.md', s, 'spec', specText);
    for (const sub of ['tasks', 'questions', 'bugs']) {
      const sd = path.join(fd, sub);
      if (!isDir(sd)) continue;
      for (const n of fs.readdirSync(sd).filter(n => n.endsWith('.md')).sort()) { const t = read(path.join(sd, n)); add(sub + '/' + n, frontmatter(t), sub, t); }
    }
    return { dir, id: s.id || dir.split('-').slice(0, 2).join('-'), title: s.title || dir, status: s.status || '', to: s.to || 'none', master: s.master || '', lane: s.lane || '', items };
  });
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
    out.push({ id: n.slice(0, -4), text: text.slice(0, 300), at, waitOwner: /^chờ bạn/i.test(text) });
  }
  return out;
}

// watch.sh ghi .run/watch.beat "<giây> <chu kỳ> <pid>" mỗi vòng quét; dừng đàng hoàng thì ghi .run/watch.stopped
function readWatch() {
  const b = read(path.join(RUNDIR, 'watch.beat')).trim().split(/\s+/);
  if (b[0]) {
    // b[3]: số giây vòng quét trước (watch.sh bản mới). Vòng quét chậm thì nới ngưỡng theo đó, kẻo báo nhầm "đã chết"
    // trong khi watch.sh vẫn đang quét dở
    const at = Number(b[0]) * 1000, iv = Number(b[1]) || 30, tick = Number(b[3]) || 0;
    const limit = Math.max(iv * 3, tick * 2) + 30;
    return { state: Date.now() - at < limit * 1000 ? 'running' : 'dead', at, tick, slow: tick > iv * 2 };
  }
  const s = read(path.join(RUNDIR, 'watch.stopped')).trim();
  if (s) { const i = s.indexOf(' '); return { state: 'stopped', at: Number(i > 0 ? s.slice(0, i) : s) * 1000, reason: i > 0 ? s.slice(i + 1) : '' }; }
  return { state: 'never' };
}

function state() {
  const agents = readAgents();
  // Chỉ Master ghi .now. Coder, Tester (subagent cũng nạp CLAUDE.md) lỡ ghi thì bỏ qua, kẻo "Chờ bạn:" của họ
  // (thật ra là chờ Master) hiện thành việc chờ chủ dự án
  const isMaster = new Set(agents.filter(a => a.role === 'master').map(a => a.id));
  const masters = readMasters().filter(m => isMaster.has(m.id));
  // watch.sh ghi .run/merged.txt: "spec <F-NNN> <nhánh> <master>" / "now <master> <nhánh>" cho nhánh đã vào nhánh chính.
  // Dòng "Chờ bạn" của Master nói về nhánh đã merge là dòng cũ: không tính là việc chờ chủ dự án nữa
  const merged = read(path.join(W, '.run', 'merged.txt')).split(/\r?\n/).map(l => l.trim().split(/\s+/)).filter(p => p.length >= 3);
  for (const m of masters) {
    const hit = merged.find(p => p[0] === 'now' && p[1] === m.id);
    if (hit) { m.merged = hit[2]; m.waitOwner = false; }
  }
  const byId = Object.fromEntries(agents.map(a => [a.id, a]));
  for (const a of agents) {
    const lg = lastLog(a.id);
    a.running = !!(lg && !lg.finished && fs.existsSync(path.join(W, '.run', a.id + '.pid')));
    a.lastLog = lg; a.pending = []; a.features = [];
    a.paused = fs.existsSync(path.join(W, '.run', a.id + '.paused'));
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
    a.now = m ? m.text : ''; a.nowWait = !!(m && m.waitOwner);
    // dòng .now nói về nhánh đã vào nhánh chính: việc đó xong rồi, dòng chỉ còn là dòng cũ
    a.nowMerged = !!(m && m.merged);
    // Lịch sử các lần Master gọi subagent: .run/<id>.hist, mỗi dòng "<bắt đầu> <xong> <F-NNN> <T-xx> <kết quả>"
    a.hist = read(path.join(W, '.run', a.id + '.hist')).split(/\r?\n/).filter(l => l.trim()).slice(-6).reverse()
      .map(l => { const p = l.trim().split(/\s+/); return { start: p[0] || '', end: p[1] || '', what: p.slice(2).join(' ') }; });
  }
  const features = readFeatures();
  for (const f of features) { const hit = merged.find(p => p[0] === 'spec' && p[1] === f.id); if (hit) f.merged = hit[2]; }
  const owner = [];
  const unknown = new Set();
  for (const f of features) {
    const members = new Set();
    if (f.master) members.add(f.master);
    for (const it of f.items) {
      for (const x of [it.assignee, it.tester]) if (x) members.add(x);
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
    project: DEMO ? 'XEM THỬ (dữ liệu giả)' : path.basename(ROOT), now: new Date().toISOString(), demo: DEMO, v: PAGE_V,
    hasWorkflow: isDir(W), agents, features, owner, unknown: [...unknown], masters, watch: readWatch(),
    // Do watch.sh ghi mỗi lần quét (việc không ai cầm, status/to lệch, thiếu Nguồn:, chờ quá lâu)
    anomalies: read(path.join(W, '.run', 'lint.txt')).split(/\r?\n/).filter(Boolean).map(s => s.replace(/`/g, '')),
  };
}

// ---------- Máy chủ ----------
// Mã bí mật cho lệnh dừng (sh workflow/watch.sh --stop): ghi vào .run/, chỉ ai đọc được thư mục dự án mới dừng được
const TOKEN = crypto.randomBytes(16).toString('hex');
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

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url === '/api/stop') {
    if (req.headers['x-token'] !== TOKEN) { res.writeHead(403); return res.end(); }
    res.writeHead(200); res.end('ok');
    return setTimeout(quit, 50);
  }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  if (url === '/api/state') {
    let body;
    try { body = JSON.stringify(state()); } catch (e) { res.writeHead(500); return res.end(String(e.message)); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(PAGE);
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
const PAGE = String.raw`<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Văn phòng agent</title>
<style>
:root{--bg:#e9e1d0;--paper:#fbf4e4;--ink:#3b2a20;--fg:#2d241d;--fg2:#6b5c4e;--line:#cdbfa6;--accent:#2f63c4;
--run:#1f7a4d;--runbg:#dff3e6;--wait:#9a5a00;--waitbg:#fdf0d2;--bad:#b23030;--badbg:#fbe3e0}
@media (prefers-color-scheme:dark){:root{--bg:#1d1a17;--paper:#2a2520;--ink:#0e0c0a;--fg:#f2ebdf;--fg2:#bcae9c;--line:#4a4036;--accent:#8fb4ff;
--run:#6bd79f;--runbg:#1d3a2b;--wait:#f2b44f;--waitbg:#3d2f16;--bad:#ff8f8f;--badbg:#3f2020}}
*{box-sizing:border-box}
html{overflow-anchor:none} /* tự giữ chỗ cuộn bằng keepScroll() */
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:16px}
main{margin:0 auto} /* rộng hết màn hình; văn phòng tự xếp thêm bàn, thêm phòng chờ theo độ rộng */
.banner p,.ask,#needBox>.muted,.legend span{max-width:130ch} /* dòng chữ quá dài thì khó đọc */
.pix{background:var(--paper);border:3px solid var(--ink);box-shadow:4px 4px 0 var(--ink);padding:12px 14px;margin-bottom:16px}
header.pix{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
h1{font:700 19px ui-monospace,Consolas,monospace;margin:0;letter-spacing:.02em}
h2{font:700 12.5px ui-monospace,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--fg2);margin:0 0 8px}
.sp{flex:1}
.badge{font:700 12px ui-monospace,Consolas,monospace;padding:3px 8px;border:2px solid var(--ink);background:var(--paper);white-space:nowrap}
.badge.warn{background:var(--waitbg);color:var(--wait)}.badge.off{background:var(--badbg);color:var(--bad)}
.banner{font:700 18px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer}
.banner.owner{background:var(--badbg);color:var(--bad);border-color:var(--bad);box-shadow:4px 4px 0 var(--bad);font-size:20px}
.banner.flow{background:var(--runbg);color:var(--run);border-color:var(--run);box-shadow:4px 4px 0 var(--run)}
.banner p{margin:2px 0}.banner .small{font-size:14px;font-weight:600}.banner .alert{color:var(--bad);font-size:15px}
.need.on{background:var(--waitbg);border-color:var(--wait);box-shadow:4px 4px 0 var(--wait)}
.need.on h2{color:var(--wait)}
.ask{border-top:2px dashed var(--line);padding:10px 0 4px}.ask:first-of-type{border-top:0;padding-top:0}
.ask .act{font-weight:700;font-size:16px;margin:0 0 2px}
.ask p{margin:2px 0}.ask .say code{background:var(--paper);border:1px solid var(--line);padding:1px 6px;font-size:14px}
.ask details{margin-top:6px}.ask pre{white-space:pre-wrap;font:13px/1.5 ui-monospace,Consolas,monospace;background:var(--paper);border:1px solid var(--line);padding:8px 10px;margin:4px 0 0;max-height:360px;overflow:auto}
.muted{color:var(--fg2);font-size:13px;margin:0}
.scene{padding:6px;background:#2a211b}
#office{display:block;width:100%;height:auto}
.scene{position:relative}
#walk,#pets{position:absolute;left:6px;top:6px;width:calc(100% - 12px);height:auto;pointer-events:none}
#pets .crit{pointer-events:auto;cursor:pointer}#pets text{font-family:ui-monospace,Consolas,monospace;font-weight:700}
#pets .conf rect{transform-box:fill-box}
#office .ag.catted .sit .armL,#office .ag.catted .sit .armR{animation:none}
#office .obj{cursor:pointer}#office .obj:hover{filter:brightness(1.07) drop-shadow(0 0 1.5px #ffe066)}
#office .obj.sway{transform-box:fill-box;transform-origin:50% 100%}
#office .ag.gone{opacity:0}
#pets .puff,#pets .heart{transform-box:fill-box;transform-origin:center}
details.flash{outline:3px solid var(--wait);outline-offset:2px}
/* pháo hoa khi một tính năng xong: phủ toàn màn hình, không chặn chuột */
.fw{position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:20}
.fwText{position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);z-index:21;pointer-events:none;text-align:center;max-width:90vw;
 font:800 clamp(28px,4.5vw,64px)/1.15 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;text-shadow:0 3px 0 #b23030,0 0 22px rgba(255,200,80,.95)}
.fwText .fwSub{font-size:.42em;font-weight:700;margin-top:8px;text-shadow:0 2px 0 #7a2a00,0 0 12px rgba(255,200,80,.9)}
#office text{font-family:ui-monospace,Consolas,monospace;font-weight:700}
#office .ag{cursor:pointer}
#office .ag:focus{outline:none}
#office .ag .sel{display:none}#office .ag.on .sel,#office .ag:focus-visible .sel,#office .ag:hover .sel{display:inline}
#office .sit .armR,#office .sit .armL,#office .conf rect,#office .eyes{transform-box:fill-box}
@media (prefers-reduced-motion:no-preference){
 .sit.type .armL{animation:tp .32s steps(2) infinite}.sit.type .armR{animation:tp .32s steps(2) infinite .16s}@keyframes tp{50%{transform:translateY(-2px)}}
 .sit.wait .armR{animation:tap 1.1s steps(2) infinite}@keyframes tap{50%{transform:translateY(-3px)}}
 .sit.idle{animation:nod 3.2s ease-in-out infinite}@keyframes nod{50%{transform:translateY(1px)}}
 .glow{animation:glow 1.4s ease-in-out infinite}@keyframes glow{50%{opacity:.35}}
 .sit.hand .armR{animation:hand .9s ease-in-out infinite;transform-origin:50% 100%}@keyframes hand{50%{transform:rotate(9deg)}}
 .code rect{animation:cd 1.2s steps(1) infinite}.code rect:nth-child(2){animation-delay:.3s}.code rect:nth-child(3){animation-delay:.6s}.code rect:nth-child(4){animation-delay:.9s}@keyframes cd{50%{opacity:.15}}
 .steam rect{animation:st 1.6s ease-out infinite}.steam rect:nth-child(2){animation-delay:.7s}@keyframes st{0%{transform:translateY(2px);opacity:0}40%{opacity:.9}100%{transform:translateY(-5px);opacity:0}}
 .bug{animation:crawl 2.6s steps(7) infinite alternate}@keyframes crawl{100%{transform:translateX(20px)}}
 .bub.bob{animation:bob 1.2s ease-in-out infinite}@keyframes bob{50%{transform:translateY(-2px)}}
 .zzz{animation:zz 2.8s ease-in-out infinite}
 .bub.zz{animation:zz 2.8s ease-in-out infinite}@keyframes zz{0%,100%{transform:translate(0,0);opacity:.7}50%{transform:translate(2px,-3px);opacity:1}}
 .sip{animation:sip 3.6s steps(1) infinite}@keyframes sip{0%,70%{transform:none}75%,95%{transform:translateY(-8px)}}
 .eyes{animation:blink 4.2s steps(1) infinite;transform-origin:center}@keyframes blink{0%,94%{transform:none}95%,100%{transform:scaleY(.2)}}
 .wave{animation:paper 1s ease-in-out infinite}@keyframes paper{50%{transform:translateY(-3px)}}
 .walker .legL{animation:wl .3s steps(2) infinite}.walker .legR{animation:wl .3s steps(2) infinite .15s}@keyframes wl{50%{transform:translateY(-2px)}}
 .ag.arrive{animation:arrive 1.45s steps(1) both}@keyframes arrive{0%{opacity:0}100%{opacity:1}}
 .mhand{animation:spin 12s linear infinite}.hhand{animation:spin 144s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
 .conf rect{animation:fall 2.8s linear infinite;transform-origin:center}@keyframes fall{0%{transform:translateY(-6px) rotate(0)}100%{transform:translateY(96px) rotate(540deg)}}
 .blink{animation:bl 1s steps(2) infinite}@keyframes bl{50%{opacity:.35}}
 #office .ag.startle{animation:startle .45s ease-out 2}@keyframes startle{30%{transform:translateY(-7px)}}
 #office .ag.cheer{animation:cheer .5s ease-in-out infinite}@keyframes cheer{50%{transform:translateY(-4px)}}
 .fwText{animation:pop 4.8s ease-out both}@keyframes pop{0%{transform:translate(-50%,-50%) scale(.3);opacity:0}12%{transform:translate(-50%,-50%) scale(1.12);opacity:1}20%{transform:translate(-50%,-50%) scale(1)}85%{opacity:1}100%{transform:translate(-50%,-50%) scale(1);opacity:0}}
 .fish{animation:swim 7s ease-in-out infinite;transform-box:fill-box;transform-origin:center}.fish.f2{animation-duration:9s;animation-delay:-4s}
 @keyframes swim{0%{transform:translateX(0)}45%{transform:translateX(36px)}50%{transform:translateX(36px) scaleX(-1)}95%{transform:translateX(0) scaleX(-1)}100%{transform:translateX(0)}}
 .bubl circle{animation:rise 2.4s linear infinite}.bubl circle:nth-child(2){animation-delay:.8s}.bubl circle:nth-child(3){animation-delay:1.6s}@keyframes rise{0%{transform:translateY(0);opacity:1}100%{transform:translateY(-22px);opacity:0}}
 .rain{animation:rain .9s linear infinite}@keyframes rain{0%{transform:translate(0,0);opacity:0}10%{opacity:1}90%{opacity:1}100%{transform:translate(-6px,32px);opacity:0}}
 .snow{animation:snow 4s linear infinite}@keyframes snow{0%{transform:translate(0,0);opacity:0}10%{opacity:1}50%{transform:translate(3px,16px)}90%{opacity:1}100%{transform:translate(-2px,34px);opacity:0}}
 .twinkle{animation:tw 1.2s steps(2) infinite}@keyframes tw{50%{opacity:.3}}
 .lantern{animation:lant 3s ease-in-out infinite}@keyframes lant{50%{transform:rotate(5deg)}}
 #office .obj.sway{animation:sway 1s ease-in-out}@keyframes sway{25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}
 .flake{animation:flake 2.6s ease-in both}@keyframes flake{0%{transform:translateY(0);opacity:0}10%{opacity:1}80%{opacity:1}100%{transform:translateY(24px);opacity:0}}
 .fishup{animation:fishup 3s ease-in-out both}.fishup.f2{animation-delay:.35s}@keyframes fishup{0%{transform:translateY(8px);opacity:0}20%{opacity:1}50%{transform:translateY(-16px)}80%{opacity:1}100%{transform:translateY(0);opacity:0}}
 .candrop{animation:candrop .7s cubic-bezier(.5,0,1,1) both}@keyframes candrop{to{transform:translateY(18px)}}
 .heart{animation:heart 1.6s ease-out both}@keyframes heart{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(-24px);opacity:0}}
 .puff{animation:puff 1s ease-out both}@keyframes puff{0%{opacity:.85;transform:scale(.6)}100%{opacity:0;transform:scale(2)}}
 .flame{animation:flame .12s steps(2) infinite}@keyframes flame{50%{opacity:.5}}
 .fball{animation:fball .8s linear infinite alternate}@keyframes fball{to{transform:translateX(14px)}}
 .ppball{animation:pp 1.3s linear infinite alternate}@keyframes pp{0%{transform:translate(0,0)}25%{transform:translate(12px,-7px)}50%{transform:translate(24px,0)}75%{transform:translate(36px,-7px)}100%{transform:translate(48px,0)}}}
/* chú thích: bảng nổi góc dưới bên trái, mở bằng nút ❔ CHÚ THÍCH trên đầu trang */
button.badge{cursor:pointer;color:var(--fg);font-family:ui-monospace,Consolas,monospace}
button.badge[aria-expanded="true"]{background:var(--waitbg);color:var(--wait)}
#help{position:fixed;left:16px;bottom:16px;width:min(620px,calc(100% - 32px));max-height:75vh;overflow:auto;z-index:6}
#help ul{margin:4px 0 8px;padding-left:20px;font-size:13.5px}#help li{margin:2px 0}#help h3{font:700 12px ui-monospace,Consolas,monospace;color:var(--fg2);margin:10px 0 2px}
#help>button{float:right;font:inherit;font-size:13px;border:2px solid var(--ink);background:var(--paper);color:var(--fg);cursor:pointer;box-shadow:2px 2px 0 var(--ink)}
details{margin:6px 0}details summary{cursor:pointer;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:13px;margin-top:4px}
td{padding:3px 6px;border-top:1px dashed var(--line);vertical-align:top}
td:last-child{white-space:nowrap}
.sq{display:inline-block;width:10px;height:10px;border:1px solid var(--ink);margin-right:6px;vertical-align:-1px}
#detail{position:fixed;right:16px;bottom:16px;width:min(460px,calc(100% - 32px));max-height:70vh;overflow:auto;display:none;z-index:5}
#detail ul{margin:4px 0 6px;padding-left:18px;font-size:13px}#detail li{margin:1px 0}
#detail .mfeat{border-top:1px dashed var(--line);padding:6px 0 2px}#detail .mtitle{font-weight:700;margin:2px 0}
#detail .mnow{font-weight:600}#detail .mwait{color:var(--bad);font-weight:700}
#detail pre{white-space:pre-wrap;font-size:12px;background:var(--bg);border:1px solid var(--line);padding:8px;max-height:280px;overflow:auto}
#detail button{float:right;font:inherit;font-size:13px;border:2px solid var(--ink);background:var(--paper);color:var(--fg);cursor:pointer;box-shadow:2px 2px 0 var(--ink)}
</style></head>
<body><main>
<header class="pix" data-key="header"><h1 id="proj">VĂN PHÒNG AGENT</h1><span class="sp"></span>
<span class="badge" id="bFeat"></span><span class="badge" id="bRun"></span><span class="badge warn" id="bNeed"></span><span class="badge" id="bWatch"></span><span class="badge" id="bConn">…</span><button type="button" class="badge" id="bHelp" aria-expanded="false" aria-controls="help">❔ CHÚ THÍCH</button></header>
<section class="pix banner" id="banner" data-key="banner" hidden tabindex="0" role="button"></section>
<section class="pix need" id="needBox" data-key="needBox"><h2>Cần bạn</h2><div id="need"></div></section>
<section class="pix scene" data-key="scene" aria-label="Văn phòng: mỗi tính năng một dãy bàn">
<svg id="office" role="img" aria-label="Văn phòng agent"></svg>
<svg id="walk" aria-hidden="true"></svg>
<svg id="pets" aria-hidden="true"></svg>
</section>
<section class="pix" id="filesBox" data-key="filesBox"><h2>File của từng tính năng</h2><div id="files"></div></section>
<p class="muted">Trang chỉ đọc, tự làm mới 3 giây một lần. Bấm vào nhân vật để xem chi tiết. Trả lời và duyệt: nói với Master.</p>
</main>
<section class="pix" id="detail" aria-live="polite"></section>
<section class="pix" id="help" hidden aria-label="Chú thích văn phòng"><button type="button" id="helpClose">Đóng</button><h2>Chú thích</h2><div id="legend"></div></section>
<script>
const COLORS=['#2f6fe0','#1f9a6e','#e07a1f','#8b4fd0','#d8457f','#0f8f9f','#a0782a'];
const HAIR=['#3b2a20','#7a4a22','#c9a24a','#2d2d3a','#a33a2a','#5a3a2a','#1f1a17','#6b3d1e'];
const $=s=>document.querySelector(s);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let S=null,openId=null;const OPEN=new Map();
const MODE_NAME={auto:'chạy ngầm tự động',window:'tự mở cửa sổ',manual:'đánh thức tay',subagent:'subagent, Master tự gọi'};
const MODE_WAIT={auto:'Có việc, chờ watch.sh đánh thức',window:'Có việc, chờ watch.sh mở cửa sổ',manual:'Có việc, cần mở phiên tay',subagent:'Có việc, chờ Master gọi'};
const ST={draft:'chờ bạn duyệt',review:'đang khảo sát',reviewed:'đã khảo sát',in_dev:'đang làm',ready:'sẵn sàng làm',in_test:'đang kiểm tra',verified:'kiểm tra đạt',reopened:'phải sửa lại',acceptance:'chờ bạn nghiệm thu',delivered:'đã giao, chờ merge',done:'xong',open:'đang mở',answered:'đã trả lời',closed:'đã đóng',fixed:'đã sửa'};
const stVi=x=>ST[x]||x||'?';
// Vì sao dãy bàn không có Tester: ghi theo làn của tính năng
const LANE_NOTE={quick:'làn nhanh: Master tự kiểm, không có Tester'};
// Nhãn trạng thái của tính năng / file: draft chỉ là "chờ bạn duyệt" khi to: owner; còn lại Master đang làm rõ
const stOf=o=>o.merged&&o.status==='delivered'?'đã merge, chờ Master dọn':pushPending(o)?'chờ bạn cho push':o.status==='draft'&&o.to!=='owner'?'đang làm rõ':stVi(o.status);
// Tính năng bạn đã nghiệm thu ("đạt"), Master đang chờ bạn cho push. Quy trình chưa có trạng thái riêng cho bước này
// nên SPEC vẫn là acceptance tới khi push xong; nhận ra qua đoạn .now của Master phụ trách nói về tính năng đó
// (vd "…; F-021 chờ cho push")
function pushPending(f){
 if(!S||!f||f.status!=='acceptance'||!f.master||!f.dir)return false;
 const a=S.agents.find(x=>x.id===f.master);if(!a||!a.now||a.nowMerged)return false;
 if((a.now.match(/F-\d+/g)||[]).indexOf(f.id)<0)return false;
 const p=nowPart(a,f.dir);return /chờ (bạn )?(cho )?push/i.test(p?p.text:a.now)}
// Chủ dự án cần làm gì với một file to: owner
function ownerAction(o){
 if(o.kind==='spec'&&o.status==='acceptance'){const f=S.features.find(x=>x.id===o.feature);
  if(pushPending(f))return{act:'Đã nghiệm thu, chờ bạn cho push',how:f.master+' hỏi trong phiên chat: push nhánh nào lên remote nào. Đồng ý thì nói câu này với '+f.master+'; push xong tính năng chuyển sang "đã giao, chờ merge".',say:'đồng ý push'}}
 if(o.kind==='spec'&&o.status==='acceptance')return{act:'Đã làm xong, chờ bạn nghiệm thu',how:'Thử theo hướng dẫn bên dưới. Ổn thì nói với Master câu này; chưa ổn thì nói rõ chỗ chưa đạt.',say:'đạt'};
 if(o.kind==='spec')return{act:'Tài liệu chờ bạn duyệt',how:'Đọc file workflow/'+o.path+'. Ổn thì nói với Master câu này; chưa ổn thì nói chỗ cần sửa.',say:'duyệt'};
 if(o.kind==='questions')return{act:'Câu hỏi chờ bạn trả lời',how:'Master sẽ hỏi bạn trong phiên chat. Nếu Master chưa hỏi, nói với Master câu này.',say:'Xử lý việc đang chờ'};
 return{act:'Cần bạn xem',how:'Mở file workflow/'+o.path+' rồi trao đổi với Master.',say:''};
}
const hashN=s=>{let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h};

/* ---------- vẽ: hình vector bo tròn, có viền và đổ bóng nhẹ ---------- */
const OL='#2b1d16'; // viền
const R=(x,y,w,h,c,ex)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"'+(ex||'')+'/>';
const RR=(x,y,w,h,r,c,ex)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"'+(ex||'')+'/>';
const E=(cx,cy,rx,ry,c,ex)=>'<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'"'+(ex||'')+'/>';
const C=(cx,cy,r,c,ex)=>'<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+c+'"'+(ex||'')+'/>';
const P=(d,c,ex)=>'<path d="'+d+'" fill="'+c+'"'+(ex||'')+'/>';
const LN=(d,c,w)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+(w||1)+'" stroke-linecap="round" stroke-linejoin="round"/>';
const K=w=>' stroke="'+OL+'" stroke-width="'+(w||1)+'" stroke-linejoin="round"';
const T=(x,y,s,c,t,a)=>'<text x="'+x+'" y="'+y+'" font-size="'+s+'" fill="'+c+'" text-anchor="'+(a||'middle')+'">'+esc(t)+'</text>';
const ROT=(a,x,y)=>' transform="rotate('+a+' '+x+' '+y+')"';
// Làm tối (k<0) hay sáng (k>0) một màu #rrggbb
const tint=(h,k)=>{const n=parseInt(h.slice(1),16),f=v=>Math.round(k<0?v*(1+k):v+(255-v)*k);return '#'+[n>>16,(n>>8)&255,n&255].map(v=>f(v).toString(16).padStart(2,'0')).join('')};
function defs(){return '<defs>'
 +'<linearGradient id="shd" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>'
 +'<linearGradient id="scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#302c5c"/><stop offset="1" stop-color="#15142a"/></linearGradient>'
 +'<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+(NIGHT?'#0d1636':DUSK?'#e9835a':'#68b8ef')+'"/><stop offset="1" stop-color="'+(NIGHT?'#2b3d70':DUSK?'#ffd49a':'#d6f1ff')+'"/></linearGradient>'
 +'<linearGradient id="wallg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4ebd9"/><stop offset="1" stop-color="#e7d9bf"/></linearGradient>'
 +'<radialGradient id="glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>'
 +'<pattern id="wp" width="22" height="22" patternUnits="userSpaceOnUse">'+P('M11 6 l2.4 5 l-2.4 5 l-2.4 -5z','#e6d7ba')+C(0,0,1.3,'#e6d7ba')+C(22,0,1.3,'#e6d7ba')+C(0,22,1.3,'#e6d7ba')+C(22,22,1.3,'#e6d7ba')+'</pattern>'
 +'<pattern id="fl" width="80" height="20" patternUnits="userSpaceOnUse">'+R(0,0,80,10,'#dcaa74')+R(0,10,80,10,'#d5a06a')+R(0,0,80,.8,'#b88250')+R(0,10,80,.8,'#b88250')+R(52,0,.8,10,'#b88250')+R(18,10,.8,10,'#b88250')
  +LN('M4 4 q12 -1.6 24 0 t22 0','#e8bb88',.6)+LN('M57 6 q9 1 18 0','#e8bb88',.6)+LN('M24 15 q14 -1.6 28 0','#c8915c',.6)+LN('M60 16 q6 -1 14 0','#c8915c',.6)+'</pattern>'
 // thảm phòng chờ
 +'<pattern id="lf" width="18" height="18" patternUnits="userSpaceOnUse">'+R(0,0,18,18,'#b9c7b2')+C(4.5,4.5,1.1,'#a8b9a0')+C(13.5,13.5,1.1,'#a8b9a0')+'</pattern>'
 +'</defs>'}
/* ---------- đồ vật bấm được, thời tiết, mùa lễ, bảng tin ---------- */
// clk: bọc một món đồ cho bấm được; build() gắn sự kiện theo data-act, objAct() xử lý
const clk=(act,key,inner,title)=>'<g class="obj" data-act="'+act+'" data-k="'+esc(key)+'"><title>'+esc(title||'')+'</title>'+inner+'</g>';
// Ghi nhớ trong trình duyệt của người xem (thời tiết chọn tay, số lần đuổi trộm); không ghi được thì thôi
const store={get(k,d){try{const v=localStorage.getItem('ag-mon-'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('ag-mon-'+k,JSON.stringify(v))}catch(e){}}};
let WEATHER=store.get('weather','auto'),TV_CH=0,BOWL_FULL=false,BOWL=null,CHEESE=null,GAME_POS={},GLOWS=[];
const LAMP_OFF=new Set(),BLOOM=new Set(),HIDE=new Map(),WOKE=new Map();
const WEATHERS=['auto','rain','snow','clear'],WEATHER_NAME={auto:'Thời tiết tự động',rain:'Trời mưa ☔',snow:'Tuyết rơi ❄',clear:'Trời quang ☀'};
// Mùa lễ: Noel cả tháng 12 (mũ ông già Noel từ ngày 20); Tết từ 10 ngày trước tới 7 ngày sau mùng 1.
// Xem thử: thêm ?mua=noel, ?mua=tet hay ?mua=khong vào địa chỉ trang
const TET={2026:'2026-02-17',2027:'2027-02-06',2028:'2028-01-26',2029:'2029-02-13',2030:'2030-02-03',2031:'2031-01-23',2032:'2032-02-11'};
const FORCE_SEASON=(()=>{try{return new URLSearchParams(location.search).get('mua')}catch(e){return null}})();
let SEASON='',HATS=false;
function seasonOf(){
 if(FORCE_SEASON)return{s:FORCE_SEASON==='khong'?'':FORCE_SEASON,hats:FORCE_SEASON==='noel'};
 const d=new Date(),y=d.getFullYear();
 for(const yy of [y,y+1]){const t=TET[yy];if(!t)continue;const diff=(d-new Date(t+'T00:00'))/864e5;if(diff>=-10&&diff<=7)return{s:'tet',hats:false}}
 return d.getMonth()===11?{s:'noel',hats:d.getDate()>=20}:{s:'',hats:false}}
const effWeather=()=>WEATHER!=='auto'?WEATHER:SEASON==='noel'?'snow':'clear';
// Hoạt hình lặp chạy liền mạch qua các lần vẽ lại 3 giây: lùi animation-delay theo đồng hồ
const sync=(dur,off)=>' style="animation-delay:-'+(((Date.now()/1000)+(off||0))%dur).toFixed(2)+'s"';
const hh=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const localDate=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
// Bảng tin cho TV: các thay đổi giữa hai lần làm mới (việc đổi trạng thái, Master đổi dòng trạng thái, ai bắt đầu, xong lượt…)
const NEWS=[{t:Date.now(),text:'Mở monitor'}];
function news(text){NEWS.unshift({t:Date.now(),text});if(NEWS.length>30)NEWS.length=30}
// Số lần bạn đuổi tên trộm hôm nay (đếm riêng trong trình duyệt này)
function thiefCount(inc){let v=store.get('thief',{d:'',n:0});const t=localDate();if(v.d!==t)v={d:t,n:0};if(inc){v.n++;store.set('thief',v)}return v.n}
/* trang trí theo mùa */
function santa(cx,y){return P('M'+(cx-8)+' '+(y+1.5)+' Q'+(cx-2)+' '+(y-11)+' '+(cx+10)+' '+(y-5)+' L'+(cx+7.5)+' '+(y+1.5)+'Z','#d64545',K(.7))
 +RR(cx-8.8,y-.2,17.6,3.6,1.8,'#ffffff',K(.5))+C(cx+10.2,y-5,2.1,'#ffffff',K(.4))}
function xmasTree(x,b){let s=RR(x-4,b-10,8,10,1,'#7a4a2c',K(.6))
  +P('M'+x+' '+(b-62)+' L'+(x-14)+' '+(b-42)+' L'+(x-8)+' '+(b-42)+' L'+(x-20)+' '+(b-26)+' L'+(x-13)+' '+(b-26)+' L'+(x-27)+' '+(b-10)
   +' L'+(x+27)+' '+(b-10)+' L'+(x+13)+' '+(b-26)+' L'+(x+20)+' '+(b-26)+' L'+(x+8)+' '+(b-42)+' L'+(x+14)+' '+(b-42)+'Z','#2f7d3a',K(.9));
 [[-6,-40,'#e05555'],[6,-34,'#f2c14e'],[-10,-24,'#3f7ee0'],[9,-20,'#e05555'],[0,-28,'#9a5fd6'],[-3,-16,'#f2c14e'],[14,-14,'#3f7ee0'],[-15,-14,'#e05555']]
  .forEach(([dx,dy,c],i)=>s+='<g class="twinkle"'+sync(1.4,i*.35)+'>'+C(x+dx,b+dy,2,c,K(.4))+'</g>');
 s+=P('M'+x+' '+(b-69)+' l2 4.5 l5 .5 l-3.8 3.2 l1.2 5 l-4.4 -2.7 l-4.4 2.7 l1.2 -5 l-3.8 -3.2 l5 -.5z','#ffd23f',K(.5))
  +RR(x-24,b-9,10,9,1,'#d64545',K(.6))+R(x-20,b-9,2,9,'#f2c14e')+RR(x+13,b-8,11,8,1,'#3f7ee0',K(.6))+R(x+17.5,b-8,2,8,'#ffffff');
 return clk('plant',x+','+b,s,'Cây thông Noel')}
// Cây đào (hồng) hay cây mai (vàng) ngày Tết
function blossomTree(x,b,col){let s=P('M'+(x-9)+' '+(b-16)+' l18 0 l-3 16 l-12 0z','#c96a3a',K(.9))+RR(x-10.5,b-19,21,4.5,1.5,'#b2582c',K(.8))
  +LN('M'+x+' '+(b-19)+' q-2 -14 -10 -26 M'+x+' '+(b-24)+' q6 -12 12 -22 M'+(x-3)+' '+(b-34)+' q-8 -4 -12 -2 M'+(x+5)+' '+(b-36)+' q6 -2 10 2','#6e4228',1.8);
 [[-10,-46],[-14,-36],[-6,-40],[12,-46],[16,-38],[8,-42],[-2,-30],[4,-34],[-12,-28],[14,-30]].forEach(([dx,dy],i)=>s+=C(x+dx,b+dy,2.4,col,K(.3))+C(x+dx,b+dy,.8,i%2?'#ffffff':'#c94040'));
 return clk('plant',x+','+b,s,col==='#ffd23f'?'Cây mai ngày Tết':'Cây đào ngày Tết')}
// Dây đèn nháy (Noel) thay cho dây cờ
function fairyLights(x0,x1,y,sag){const c=['#ff5d5d','#ffd23f','#5fe08a','#5aa9ff','#c58bff'];
 let s=LN('M'+x0+' '+y+' Q'+(x0+x1)/2+' '+(y+sag*2)+' '+x1+' '+y,'#2f4a2f',.8);const n=Math.floor((x1-x0)/12);
 for(let i=1;i<n;i++){const t=i/n,x=x0+(x1-x0)*t,yy=y+4*sag*t*(1-t);s+='<g class="twinkle"'+sync(1.2,i*.27)+'>'+E(x,yy+3,1.8,2.6,c[i%c.length],K(.3))+'</g>'}return s}
function lantern(x,y){return '<g class="lantern" style="transform-origin:'+x+'px 8px">'+LN('M'+x+' 8 L'+x+' '+(y-6),'#7a3d20',.8)+RR(x-4,y-7,8,2,1,'#f2c14e')
 +E(x,y,7,6,'#d62828',K(.7))+LN('M'+(x-3)+' '+(y-5)+' q-2 5 0 10 M'+(x+3)+' '+(y-5)+' q2 5 0 10','#ffb300',.6)+RR(x-4,y+5,8,2,1,'#f2c14e')+LN('M'+x+' '+(y+7)+' l0 5','#ffb300',1.2)+'</g>'}
function tetBanner(x0,x1){const w=x1-x0;return RR(x0,9,w,13,3,'#c62828',K(.7))+RR(x0+2,11,w-4,9,2,'none',' stroke="#ffd54f" stroke-width=".7"')+T(x0+w/2,18.2,7,'#ffd54f','CHÚC MỪNG NĂM MỚI')}
/* hiệu ứng khi bấm: vẽ ở lớp #pets (không bị vẽ lại 3 giây một lần), tự gỡ sau ms */
function fx(html,ms){const svg=$('#pets');if(!svg)return null;const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.innerHTML=html;svg.appendChild(g);setTimeout(()=>g.remove(),ms||2500);return g}
const fxSay=(x,y,t,ms)=>fx('<g transform="translate('+Math.round(x)+','+Math.round(y)+')">'+critSay(0,t)+'</g>',ms||2600);
// Toạ độ (trong khung văn phòng) của mép trên, giữa một phần tử đang hiện
function svgPt(el){const svg=$('#office'),r=el.getBoundingClientRect(),m=svg.getScreenCTM();if(!m)return{x:0,y:0};const p=svg.createSVGPoint();p.x=r.left+r.width/2;p.y=r.top;const q=p.matrixTransform(m.inverse());return{x:q.x,y:q.y}}
// Một người ở phòng chờ (hay cây nước) đi tới (tx,ty), đứng stay ms, rồi đi về; chỗ ngồi để trống trong lúc đó
function trip(id,tx,ty,stay,onArrive){const p=PLACES.get(id),a=S.agents.find(x=>x.id===id),wk=$('#walk');if(!p||!a||!wk||!MOTION_OK)return false;
 markAg(HIDE,'gone',id,WALK_MS*2+stay+300);
 const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','walker');g.innerHTML=standFront(0,0,look(id),a.role,'#8f9bb0','');wk.appendChild(g);
 const go=[{transform:'translate('+p.x+'px,'+p.y+'px)'},{transform:'translate('+tx+'px,'+ty+'px)'}];
 g.animate(go,{duration:WALK_MS,easing:'ease-in-out',fill:'forwards'}).onfinish=()=>{g.setAttribute('class','');if(onArrive)onArrive();
  setTimeout(()=>{g.setAttribute('class','walker');g.innerHTML=standFront(0,0,look(id),a.role,'#8f9bb0','cup');g.animate(go.slice().reverse(),{duration:WALK_MS,easing:'ease-in-out',fill:'forwards'}).onfinish=()=>g.remove()},stay)};
 setTimeout(()=>g.remove(),WALK_MS*2+stay+2000);return true}
/* ---------- tường, sàn ---------- */
function wall(){const x0=VX,w=VW;
 let s=R(x0,0,w,76,'url(#wallg)')+R(x0,0,w,76,'url(#wp)')+R(x0,0,w,8,'#7a4a2c')+R(x0,8,w,2,'#5e3820')
  +R(x0,76,w,36,'#a8bea6')+R(x0,73,w,4,'#8aa58a')+R(x0,73,w,1,'#c6d6c4');
 for(let x=x0+4;x<x0+w;x+=44)s+=RR(x,82,36,24,2,'none',' stroke="#91aa8f" stroke-width="1.2"');
 return s+R(x0,111,w,7,'#8a5a3a')+R(x0,111,w,1.5,'#a87250')+R(x0,117,w,1,'#5e3820');
}
// Tranh phong cảnh treo tường
function picture(x,y){return RR(x,y,32,26,1.5,'#c9a24a',K(.9))+R(x+3,y+3,26,20,'#a9dcf5')+C(x+22,y+9,3,'#ffe27a')
 +P('M'+(x+3)+' '+(y+23)+' l8 -10 l6 6 l5 -5 l7 9z','#5fae55')+P('M'+(x+9)+' '+(y+15)+' l2 -2 l2 2z','#fbfbf7')}
// Màn hình rộng: lấp phần tường thừa bằng cửa sổ, tranh, tủ sách
function fillWall(x0,x1){let s='',i=0;
 const items=[[118,x=>windowPane(x+19,18,80,46)],[44,x=>picture(x+6,30)],[60,x=>bookshelf(x+6,28,48,84)],[44,x=>picture(x+6,26)+sconce(x+22,64)]];
 for(;;){const [w,f]=items[i%items.length];if(x0+w>x1)break;s+=f(x0);x0+=w;i++}return s}
/* ---------- phòng chờ và góc giải trí bên trái (màn hình rộng) ---------- */
// Sofa nhìn thẳng: lưng và đệm vẽ trước người ngồi, tay vịn vẽ sau. y: đỉnh đầu người ngồi
function sofaBack(x,y,w,c){let s=RR(x,y+9,w,19,7,c,K(1))+RR(x+3,y+11,w-6,3,1.5,'rgba(255,255,255,.2)')+RR(x+2,y+24,w-4,8,3,tint(c,.15),K(.9))
  +RR(x+3,y+31,4,5,1,'#5e3820')+RR(x+w-7,y+31,4,5,1,'#5e3820');
 for(let k=1;k<w/32;k++)s+=R(x+k*32,y+12,1,12,tint(c,-.2));return s}
function sofaArms(x,y,w,c){return RR(x-6,y+17,12,17,5,c,K(1))+RR(x+w-6,y+17,12,17,5,c,K(1))+RR(x-4,y+18,8,3,1.5,'rgba(255,255,255,.22)')+RR(x+w-4,y+18,8,3,1.5,'rgba(255,255,255,.22)')}
// Tường phòng chờ: cột ngăn, TV báo số việc, biển tên
function loungeWall(run,need,done){const tx=LW>=290?L0+165:L0+88;
 let tv;
 if(TV_CH===1){tv=T(tx-38,34,5,'#ffe066','TIN MỚI','start');NEWS.slice(0,4).forEach((n,i)=>tv+=T(tx-38,42.5+i*7.6,4.6,i?'#ddd3c5':'#7de0a0',hh(n.t)+' '+cut(n.text,22),'start'))}
 else if(TV_CH===2){const d=new Date();tv=T(tx,52,15,'#7de0a0',hh(d))+T(tx,64,5.5,'#ddd3c5',['Chủ nhật','Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7'][d.getDay()]+', '+d.getDate()+'/'+(d.getMonth()+1))}
 else tv=T(tx,39,7,'#7de0a0','ĐANG CHẠY '+run)+T(tx,52,7,need?'#ff9c9c':'#ddd3c5','CHỜ BẠN '+need)+T(tx,65,7,'#ffe066','XONG '+done);
 let s=clk('tv','',RR(tx-46,22,92,54,3,'#2d2d3a',K(1))+RR(tx-42,26,84,46,2,'url(#scr)')+R(tx-6,76,12,4,'#2d2d3a')+RR(tx-14,79,28,3,1.5,'#2d2d3a')+tv+T(tx+40,31,4,'#8a8aa0','CH'+(TV_CH+1),'end'),'Bấm để đổi kênh');
 s+=RR(tx-38,86,76,14,3,'#3b2a20',K(.6))+T(tx,96,7.5,'#f2c14e','PHÒNG CHỜ')+(SEASON==='tet'?blossomTree(L0+16,FLOOR_Y,'#ffd23f'):plantBig(L0+16,FLOOR_Y))+sconce(LR-40,30);
 if(LW>=290)s+=picture(L0+36,30)+sconce(L0+86,30)+plantBig(LR-22,FLOOR_Y);
 return s+R(LR-8,0,8,FLOOR_Y,'#8a5a3a')+R(LR-7,0,2,FLOOR_Y,'#a87250')}
// Vách ngăn phòng chờ với văn phòng, chừa lối đi ở các lối ngang
function partition(x,gaps,H){let s='',a=FLOOR_Y;
 gaps.slice().sort((p,q)=>p-q).forEach(g=>{if(g-22>a)s+=RR(x-7,a,6,g-22-a,2,'#a8794c',K(.8));a=Math.max(a,g+6)});
 return s+(H>a?RR(x-7,a,6,H-a,2,'#a8794c',K(.8)):'')}
function fish(x,y,c){return P('M'+(x-4)+' '+y+' l-4 -3 l0 6z',c,K(.5))+E(x,y,4.5,2.6,c,K(.5))+C(x+2,y-.6,.6,OL)}
// Bể cá; bấm để cho cá ăn
function aquarium(x,b){return clk('fish',x+','+b,RR(x,b-20,76,20,2,'#8a5634',K(1))+R(x+3,b-13,70,1,'#6e4228')
 +RR(x+2,b-62,72,42,3,'#bfe7f7',K(1))+R(x+4,b-58,68,36,'#6fc3e6')+R(x+4,b-28,68,6,'#e8d29a')
 +LN('M'+(x+12)+' '+(b-23)+' q-3 -6 0 -12 q3 -6 0 -12','#3f8f4a',1.6)+LN('M'+(x+62)+' '+(b-23)+' q3 -5 0 -10 q-3 -5 0 -9','#4fa35a',1.6)
 +RR(x+40,b-28,10,6,2,'#9aa3b5',K(.5))
 +'<g class="fish">'+fish(x+22,b-44,'#f28c28')+'</g><g class="fish f2">'+fish(x+20,b-34,'#f2c14e')+'</g>'
 +'<g class="bubl">'+C(x+58,b-30,1.2,'#ffffff')+C(x+60,b-36,1,'#ffffff')+C(x+57,b-42,.8,'#ffffff')+'</g>'+R(x,b-64,76,4,'#3b3b3b'),'Bấm để cho cá ăn')}
function arcade(x,b){return RR(x,b-62,32,62,3,'#6a3fa0',K(1))+RR(x+3,b-60,26,8,1.5,'#f2c14e')+T(x+16,b-54,5.5,'#6a3fa0','GAME')
 +RR(x+4,b-49,24,18,2,'#15142a',K(.6))+R(x+9,b-45,3,2,'#7de0a0')+R(x+15,b-45,3,2,'#7de0a0')+R(x+21,b-45,3,2,'#7de0a0')+R(x+12,b-42,8,2,'#7de0a0')
 +'<g class="blink">'+R(x+15,b-36,2,3,'#ffe066')+'</g>'+R(x+2,b-30,28,8,'#5a2f8a')+LN('M'+(x+10)+' '+(b-26)+' l0 -4','#2b2b2b',1)+C(x+10,b-30,1.8,'#e05555',K(.4))
 +C(x+20,b-26,1.4,'#3f7ee0')+C(x+25,b-26,1.4,'#f2c14e')+RR(x+8,b-17,16,9,1,'#2d1f45')+R(x+15,b-14,2,4,'#f2c14e')}
function foosball(x,b){GAME_POS.foos={x,b,w:72};let s=RR(x+4,b-14,4,14,1,'#5e3820')+RR(x+64,b-14,4,14,1,'#5e3820')+RR(x,b-32,72,20,3,'#8a5634',K(1))+RR(x+4,b-29,64,14,2,'#4fa35a')
  +LN('M'+(x+36)+' '+(b-29)+' l0 14','#e9f5e3',.8)+C(x+36,b-22,3,'none',' stroke="#e9f5e3" stroke-width=".8"')+'<g class="'+(PLAY&&PLAY.game==='foos'?'fball':'')+'">'+C(x+30,b-20,1.4,'#ffffff')+'</g>';
 [14,26,46,58].forEach((dx,i)=>s+=LN('M'+(x+dx)+' '+(b-35)+' l0 26','#c9cdd6',1)+RR(x+dx-2,b-25+(i%2)*3,4,5,1,i<2?'#e05555':'#3f7ee0',K(.4)));
 return clk('game','foos',s,'Bấm để rủ hai người ra chơi bi lắc')}
function vending(x,b){let s=RR(x,b-52,40,52,3,'#c94040',K(1))+RR(x+5,b-47,22,34,1.5,'#1f2a45');
 for(let r=0;r<3;r++)for(let c=0;c<3;c++)s+=RR(x+8+c*6.5,b-44+r*11,4.5,8,1.5,['#f2c14e','#4fa35a','#3f7ee0'][(r+c)%3]);
 return clk('vend',x+','+b,s+RR(x+30,b-44,6,14,1,'#e9e3d8',K(.4))+RR(x+7,b-10,18,5,1,'#2b1d16'),'Bấm để mua nước')}
function dogBed(x,b){return E(x,b+3,17,6,'#8a5a3a',K(.9))+E(x,b+2,13,3.8,'#ecd8b6')+RR(x+19,b+2,8,2,1,'#fbfbf7',K(.4))+C(x+19,b+2,1.5,'#fbfbf7',K(.4))+C(x+27,b+2,1.5,'#fbfbf7',K(.4))
 +bowl(x-26,b+2)}
// Bát ăn của chó; bấm để đổ thức ăn
function bowl(x,y){BOWL={x,y};return clk('bowl','',R(x-9,y-7,18,11,'transparent')+E(x,y,6,2.4,'#3f7ee0',K(.6))
 +(BOWL_FULL?E(x,y-1.4,4.6,1.9,'#c98d52')+C(x-2,y-2,1,'#a8703f')+C(x+2,y-1.6,1,'#a8703f'):E(x,y-.8,4,1,'#2d4f8a')),'Bấm để cho chó ăn')}
// Góc giải trí dưới phòng chờ, từ lối d0 tới lối dưới cùng laneB
// Phòng chờ rộng 300: bể cá, máy game, máy bán nước, bi lắc trên một hàng; hẹp 192: hai hàng
function playCorner(d0,laneB){let s,y0;
 if(LW>=290){s=aquarium(L0+10,d0+70)+arcade(L0+96,d0+70)+vending(L0+138,d0+70)+foosball(L0+190,d0+70);y0=d0+136}
 else{s=aquarium(L0+10,d0+66)+arcade(L0+100,d0+66)+foosball(L0+10,d0+132)+vending(L0+96,d0+132);y0=d0+200}
 s+=dogBed(BED_X,laneB-4)+plantBig(LR-44,laneB-8);
 // còn chỗ thì lần lượt: góc cà phê, bóng bàn, góc đọc sách; hết thì xen kẽ cây và kệ sách
 const mods=[cafeRow,pingRow,nookRow];
 for(let y=y0,i=0;y<=laneB-20;y+=70,i++)s+=i<mods.length?mods[i](y):i%2?bookshelf(L0+10,y-56,48,56):plantBig(L0+32,y);
 return s}
// Góc cà phê: các bàn tròn, mỗi bàn hai ghế đôn, trên bàn có cốc cà phê, bánh
function cafeTable(cx,b,k){let s='';
 [-18,18].forEach(dx=>{s+=R(cx+dx-1,b-14,2,13,'#5e3820')+RR(cx+dx-4,b-2,8,2,1,'#5e3820')+RR(cx+dx-6,b-17,12,4,2,'#c8775a',K(.6))});
 s+=R(cx-1.5,b-24,3,22,'#5e3820')+E(cx,b-1.5,7,2,'#5e3820')+E(cx,b-25,15,4.5,'#efd2a0',K(.8))+E(cx,b-26,12,2.4,'#f7e3bd');
 return s+(k%2?cup(cx-8,b-33,true)+E(cx+5,b-28,4.5,1.4,'#ffffff',K(.4))+P('M'+(cx+2)+' '+(b-29)+' l6 0 l-3 -4z','#f2c14e',K(.4))
  :cup(cx-6,b-33,true)+cup(cx+2,b-33,false))}
function cafeRow(b){const x0=L0+16,x1=LR-36,n=Math.max(1,Math.floor((x1-x0)/80)),gap=(x1-x0)/n;let s='';
 for(let i=0;i<n;i++)s+=cafeTable(Math.round(x0+gap*(i+.5)),b,i);return s}
// Bàn bóng bàn (quả bóng nảy qua lại), vợt hai đầu, ghế lười bên cạnh
function pingRow(b){const x=L0+16;GAME_POS.ping={x,b,w:120};
 let s=RR(x+8,b-16,4,16,1,'#3b3b3b')+RR(x+108,b-16,4,16,1,'#3b3b3b')+RR(x,b-27,120,12,2,'#2f6fb3',K(1))+R(x+3,b-25.5,114,1,'#e9f0ff')+R(x+59.5,b-25.5,1,9,'#e9f0ff')
  +RR(x+57.5,b-35,5,10,1,'rgba(255,255,255,.55)',K(.4))+E(x+12,b-31,4,5,'#d64545',K(.5))+R(x+11,b-27,2,4,'#8a5634')+E(x+108,b-31,4,5,'#3f7ee0',K(.5))+R(x+107,b-27,2,4,'#8a5634')
  +'<g class="ppball">'+C(x+36,b-31,1.7,'#ffffff',K(.4))+'</g>';s=clk('game','ping',s,'Bấm để rủ hai người ra chơi bóng bàn');
 if(LR-36-(x+120)>=40)s+=E(x+150,b-8,14,9,'#3f8f4a',K(1))+E(x+146,b-11,5,3,'rgba(255,255,255,.25)');
 if(LR-36-(x+120)>=80)s+=E(x+186,b-8,14,9,'#e07a1f',K(1))+E(x+182,b-11,5,3,'rgba(255,255,255,.25)');
 return s}
// Góc đọc sách: kệ sách, ghế bành, đèn cây, chậu cây
function nookRow(b){const x=L0+16;
 let s=bookshelf(x,b-56,48,56)+sofaBack(x+62,b-36,32,'#9a5fd6')+sofaArms(x+62,b-36,32,'#9a5fd6')+RR(x+68,b-28,14,10,1,'#c94040',K(.5)+ROT(-12,x+75,b-23))
  +LN('M'+(x+112)+' '+b+' l0 -42','#3b3b3b',1.6)+E(x+112,b,6,1.6,'#3b3b3b')+P('M'+(x+104)+' '+(b-40)+' l16 0 l-4 -10 l-8 0z','#ffe9b0',K(.8));
 if(LR-36-(x+120)>=40)s+=plantBig(x+150,b);
 return s}
function bunting(x0,x1,y,sag){const c=['#e05555','#f2c14e','#4fa35a','#3f7ee0','#9a5fd6'];
 let s=LN('M'+x0+' '+y+' Q'+(x0+x1)/2+' '+(y+sag*2)+' '+x1+' '+y,'#7a3d20',.8);const n=Math.floor((x1-x0)/13);
 for(let i=1;i<n;i++){const t=i/n,x=x0+(x1-x0)*t,yy=y+4*sag*t*(1-t);s+=P('M'+(x-4)+' '+yy+' l8 0 l-4 8z',c[i%c.length],K(.5))}return s}
function plantSmall(x,b){return E(x-2.6,b-10,2,4.2,'#4f9a48',K(.5)+ROT(-28,x-2.6,b-10))+E(x+2.6,b-10,2,4.2,'#5fae55',K(.5)+ROT(28,x+2.6,b-10))+E(x,b-12,2,4.6,'#478f41',K(.5))
 +RR(x-4,b-7,8,7,1.5,'#d9774a',K(.7))+R(x-3.5,b-6.3,7,1.2,'#ee9a66')}
// Chậu cây to; bấm thì lắc lư, có khi nở hoa (key: tên riêng của chậu, mặc định theo toạ độ)
function plantBig(x,b,key){let s='';const k=key||x+','+b;
 [[-8,-30,-32],[8,-30,32],[-5,-40,-12],[5,-40,12],[0,-46,0],[-11,-21,-55],[11,-21,55]].forEach(([dx,dy,a],i)=>s+=E(x+dx,b+dy,4.2,10.5,i%2?'#5fae55':'#478f41',K(.6)+ROT(a,x+dx,b+dy)));
 s+=P('M'+(x-9)+' '+(b-16)+' l18 0 l-3 16 l-12 0z','#c96a3a',K(.9))+RR(x-10.5,b-19,21,4.5,1.5,'#b2582c',K(.8));
 if(BLOOM.has(k))[[0,-3],[3,-1],[2,2.4],[-2,2.4],[-3,-1]].forEach(([dx,dy])=>s+=C(x+dx,b-50+dy,2.3,'#f48fb1',K(.3)));if(BLOOM.has(k))s+=C(x,b-50,1.6,'#ffd23f');
 return clk('plant',k,s,'Bấm vào cây')}
function bookshelf(x,y,w,h){const cols=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6','#e07a1f','#2fa3a3'];
 let s=RR(x,y,w,h,2,'#8a5634',K(1))+R(x+3,y+3,w-6,h-6,'#5a3420');const n=3,sh=(h-6)/n;
 for(let r=0;r<n;r++){const base=y+3+(r+1)*sh-3;let bx=x+5,i=0;
  while(bx<x+w-10){const bw=3+((r*5+i*3)%3),bh=sh-6-((i*7+r*3)%4),c=cols[(i+r*2)%cols.length];
   if((i+r)%5===4){s+=P('M'+bx+' '+base+' l'+bw+' 0 l4 '+(1-bh)+' l'+(-bw)+' 0z',c,K(.4));bx+=bw+5}
   else{s+=RR(bx,base-bh,bw,bh,.6,c,K(.4))+R(bx+.6,base-bh+2,bw-1.2,1,'rgba(255,255,255,.4)');bx+=bw+.8}i++}
  s+=R(x+3,base,w-6,3,'#a06a42')}
 return s+plantSmall(x+w-11,y)+RR(x+6,y-6,12,6,1,'#3f7ee0',K(.5))+RR(x+7,y-10,10,4,1,'#e05555',K(.5))}
function cooler(x){return RR(x+4,38,18,24,7,'#8fd3f4',K(1))+RR(x+7,41,4,16,2,'rgba(255,255,255,.55)')+R(x+9,61,8,3,'#6fb6dc')
 +RR(x,62,26,50,3,'#e4e9f0',K(1))+R(x+2,64,22,3,'rgba(255,255,255,.7)')+RR(x+4,70,18,12,2,'#c9d1dd',K(.6))+C(x+9,76,1.7,'#e05555')+C(x+17,76,1.7,'#3f7ee0')+RR(x+5,86,16,3,1,'#9aa3b5')
 +P('M'+(x+28)+' '+80+' l6 0 l-1 8 l-4 0z','#ffffff',K(.5))+P('M'+(x+28)+' '+86+' l6 0 l-1 8 l-4 0z','#ffffff',K(.5))}
function pantry(x){return RR(x,84,38,28,2,'#c88f5a',K(1))+R(x+19,86,1,24,'#8a5a30')+C(x+16,97,1,'#5e3820')+C(x+22,97,1,'#5e3820')+RR(x-2,80,42,5,1.5,'#8a5a3a',K(.8))
 +clk('coffee',String(x),RR(x+3,54,20,26,3,'#3a3d4a',K(1))+RR(x+6,57,14,6,1.5,'#7de0a0')+R(x+11,66,4,3,'#222')+RR(x+9,71,8,8,1.2,'#ffffff',K(.6)),'Bấm để pha cà phê')
 +RR(x+26,72,6,8,1.5,'#e05555',K(.6))+RR(x+32,74,5,6,1.5,'#3f7ee0',K(.6))}
// Cửa sổ; bấm vào để đổi thời tiết (mưa, tuyết, quang)
function windowPane(x,y,w,h){let s=RR(x,y,w,h,2,'#f4efe6',K(1))+R(x+3,y+3,w-6,h-6,'url(#sky)');const wth=effWeather();
 if(NIGHT){s+=C(x+w-18,y+13,5,'#f4e9b8')+C(x+w-16,y+12,4.4,'#1b2a52');[[8,9],[22,18],[35,8],[48,22],[15,30],[58,12]].forEach(([a,b])=>s+=C(x+a,y+b,.8,'#fff'))}
 else if(DUSK)s+=C(x+w-22,y+h-12,6,'#ff7a35')+E(x+20,y+14,8,3,'#ffc0a0')+E(x+48,y+20,7,2.6,'#ffb48f');
 else s+=C(x+w-18,y+12,5,'#ffe27a')+E(x+20,y+14,8,3.5,'#fff')+E(x+26,y+12,6,4,'#fff')+E(x+50,y+24,7,3,'#fff');
 s+=P('M'+(x+3)+' '+(y+h-3)+' q'+(w*.25)+' -14 '+(w*.5)+' -6 q'+(w*.25)+' -10 '+(w*.5-6)+' -2 l0 8z',NIGHT?'#1f3a3a':wth==='snow'?'#e8eef5':'#7cc47a');
 if(wth==='rain'){s+=R(x+3,y+3,w-6,h-6,'rgba(70,80,100,.35)');for(let i=0;i<10;i++)s+='<g class="rain"'+sync(.9,i*.13)+'>'+LN('M'+(x+8+i*7)+' '+(y+5)+' l-2 6','#d6e6ff',.8)+'</g>'}
 if(wth==='snow')for(let i=0;i<12;i++)s+='<g class="snow"'+sync(4,i*.41)+'>'+C(x+6+i*6,y+5+(i%3)*3,1.1,'#ffffff')+'</g>';
 s+=R(x+w/2-1.5,y+2,3,h-4,'#f4efe6')+R(x+2,y+h/2-1.5,w-4,3,'#f4efe6');
 const cur=(cx,f)=>P('M'+cx+' '+(y-4)+' l'+(f*14)+' 0 q'+(f*-4)+' '+(h*.5)+' '+(f*-2)+' '+(h+4)+' l'+(f*-12)+' 0z','#e07a6a',K(.8))
  +LN('M'+(cx+f*5)+' '+y+' l'+(-f)+' '+h,'#c25a4a',.8)+LN('M'+(cx+f*9)+' '+y+' l'+(-f*2)+' '+(h-2),'#c25a4a',.8);
 return clk('window','',s+LN('M'+(x-8)+' '+(y-4)+' l'+(w+16)+' 0','#7a4a2c',2.2)+cur(x-6,1)+cur(x+w+6,-1)+RR(x-4,y+h,w+8,4,1.5,'#d9cbb2',K(.8)),'Bấm để đổi thời tiết')}
// Đồng hồ treo tường: kim chạy khi watch.sh đang chạy, đứng yên khi nó tắt
function clock(cx,cy,run){let s=C(cx,cy,12,'#7a4a2c',K(1))+C(cx,cy,10,'#ffffff');
 for(let i=0;i<12;i++){const a=i*Math.PI/6;s+=C(cx+Math.sin(a)*8,cy-Math.cos(a)*8,i%3?.6:1,'#5b4a40')}
 const o=' style="transform-origin:'+cx+'px '+cy+'px"';
 return s+'<g class="'+(run?'hhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l5 0','#3b2a20',1.6)+'</g><g class="'+(run?'mhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l0 -8','#c23b3b',1.1)+'</g>'+C(cx,cy,1.3,OL)}
// Cửa: mở khi có việc chờ bạn
function door(x,open){const y=24,w=50,h=88;let s=RR(x-4,y-4,w+8,h+4,2,'#7a4a2c',K(1));
 if(open)s+=R(x,y,w,h,'#2c201a')+P('M'+x+' '+(y+h)+' l0 '+(-h)+' l'+(w*.35)+' -6 l0 '+(h+10)+'z','#c88050',K(.8))+C(x+w*.3,y+h*.55,1.5,'#f0d07a');
 else s+=RR(x,y,w,h,1,'#c88050')+RR(x+6,y+8,w-12,30,2,'#d99a68',K(.6))+RR(x+6,y+46,w-12,34,2,'#d99a68',K(.6))+C(x+w-8,y+h*.55,2,'#f0d07a',K(.5));
 return s}
function whiteboard(){return RR(362,12,148,96,3,'#c9ced8',K(1))+RR(366,16,140,88,1.5,'#fbfbf8')+RR(380,107,112,4,1.5,'#9aa3b5',K(.6))+RR(390,104.5,10,3,1,'#e05555')+RR(402,104.5,10,3,1,'#3f7ee0')+RR(472,104,12,4,1,'#3b3b3b')}
function calendar(x,y){let s=RR(x,y,30,32,2,'#fbfbf7',K(.8))+RR(x,y,30,9,2,'#d64545')+R(x,y+5,30,4,'#d64545')+C(x+7,y,1.5,'#3b2a20')+C(x+23,y,1.5,'#3b2a20');
 for(let r=0;r<4;r++)for(let c=0;c<5;c++)s+=RR(x+3+c*5.2,y+12+r*5,3.6,3,.6,r===2&&c===3?'#d64545':'#d6d0c4');return s}
function poster(x,y){let s=RR(x,y,34,44,1.5,'#2f3d6b',K(1));const wrap=v=>clk('rocket','',v,'Bấm thử xem');
 [[5,6],[28,10],[8,30],[27,33],[18,5]].forEach(([a,b])=>s+=C(x+a,y+b,.7,'#fff'));
 s+=P('M'+(x+17)+' '+(y+7)+' q6 6 4 18 l-8 0 q-2 -12 4 -18z','#f4f1ea',K(.6))+C(x+17,y+17,2,'#8fd3f4',K(.4))
  +P('M'+(x+13)+' '+(y+21)+' l-4 6 l4 -1z','#e05555',K(.4))+P('M'+(x+21)+' '+(y+21)+' l4 6 l-4 -1z','#e05555',K(.4))+P('M'+(x+15)+' '+(y+26)+' l2 6 l2 -6z','#f2a03b')
  +T(x+17,y+40,6,'#ffe066','SHIP IT');s=wrap(s);return s}
// Đèn tường; bấm để bật, tắt (ban đêm đèn bật thì toả sáng)
function sconce(x,y){const k=x+','+y,on=!LAMP_OFF.has(k);if(on&&NIGHT)GLOWS.push([x,y+4]);
 return clk('lamp',k,RR(x-1.5,y,3,8,1,'#7a4a2c')+P('M'+(x-6)+' '+(y+1)+' l12 0 l-3 -9 l-6 0z',on?'#ffe9b0':'#9a9488',K(.8)),on?'Bấm để tắt đèn':'Bấm để bật đèn')}
// Lối đi thảm đỏ từ bàn của bạn chạy thẳng xuống
function aisle(x,y,w,h){let s=R(x,y,w,h,'#a3373a')+R(x+3,y,2,h,'#e0b65a')+R(x+w-5,y,2,h,'#e0b65a');for(let yy=y+10;yy<y+h-8;yy+=18)s+=P('M'+(x+w/2)+' '+yy+' l4 4 l-4 4 l-4 -4z','#c9585a');return s}
// Thảm dưới mỗi dãy bàn, viền màu của tính năng
function rugBlock(x,y,w,h,c){return RR(x,y,w,h,8,c,' fill-opacity=".13" stroke="'+c+'" stroke-width="2"')+RR(x+5,y+5,w-10,h-10,5,'none',' stroke="'+c+'" stroke-opacity=".45" stroke-width="1" stroke-dasharray="5 4"')}
// Đồ đặt giữa hai bàn: cây, tủ hồ sơ, thùng rác (b: chân đồ vật)
function gapDeco(kind,x,b){
 if(kind===0)return '<g transform="translate('+x+','+b+') scale(.72)">'+plantBig(0,0,'g'+x+','+b)+'</g>';
 if(kind===1)return RR(x-7,b-28,14,28,1.5,'#9aa3b5',K(.9))+R(x-6,b-19,12,1,'#7d879b')+R(x-6,b-10,12,1,'#7d879b')+RR(x-2.5,b-25,5,1.8,.9,'#e4e9f0')+RR(x-2.5,b-16,5,1.8,.9,'#e4e9f0')+RR(x-2.5,b-7,5,1.8,.9,'#e4e9f0')+plantSmall(x,b-28);
 if(kind===2)return P('M'+(x-5)+' '+(b-11)+' l10 0 l-1.5 11 l-7 0z','#6c7488',K(.8))+C(x-1,b-12,2,'#fbfbf7',K(.4))+C(x+2,b-11.5,1.6,'#fbfbf7',K(.4));
 return ''}
// Góc nghỉ dưới cùng: thảm, đèn cây, sofa, ổ chó, ghế lười, kệ sách, máy in, máy bán nước. b: chân đồ vật
function lounge(b,bed){let s=E(112,b-2,72,9,'#7b9ac9',' fill-opacity=".55" stroke="#5a78a8" stroke-width="1.5"')+E(112,b-2,60,6,'none',' stroke="#e7eefc" stroke-opacity=".6" stroke-dasharray="4 3"');
 s+=LN('M22 '+b+' l0 -42','#3b3b3b',1.6)+E(22,b,6,1.6,'#3b3b3b')+P('M14 '+(b-40)+' l16 0 l-4 -10 l-8 0z','#ffe9b0',K(.8));
 const x=50;
 s+=RR(x,b-36,96,24,7,'#5b7fbf',K(1))+R(x+48,b-34,1,20,'#4f6fa8')+RR(x+4,b-17,88,12,3,'#6f93d3',K(1))+R(x+48,b-17,1,12,'#4f6fa8')
  +RR(x-5,b-25,13,22,5,'#5b7fbf',K(1))+RR(x+88,b-25,13,22,5,'#5b7fbf',K(1))+RR(x+12,b-31,18,13,4,'#f2c14e',K(.8)+ROT(-8,x+21,b-24))+RR(x+66,b-31,18,13,4,'#e07a6a',K(.8)+ROT(8,x+75,b-24))
  +RR(x+2,b-4,4,4,1,'#5e3820')+RR(x+90,b-4,4,4,1,'#5e3820');
 s+=RR(156,b-14,14,14,1.5,'#b9824e',K(.8))+E(163,b-15,7,1.5,'#d9a46c',K(.6))+RR(160,b-21,6,6,1.5,'#ffffff',K(.5));
 if(bed)s+=dogBed(BED_X,b);
 s+=plantBig(246,b);
 s+=E(290,b-8,14,9,'#e07a1f',K(1))+E(285,b-11,5,3,'rgba(255,255,255,.25)');
 s+=RR(322,b-30,70,30,2,'#8a5634',K(1))+R(325,b-27,64,24,'#5a3420')+R(325,b-16,64,2,'#a06a42');
 for(let i=0;i<12;i++){const c=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6'][i%5];s+=RR(327+i*5,(i<6?b-25:b-13)+(i%3),4,(i<6?9:10)-(i%3),.6,c,K(.3))}
 s+=plantSmall(334,b-30)+RR(372,b-36,12,6,1,'#e05555',K(.5));
 s+=RR(444,b-22,44,22,2,'#9aa3b5',K(1))+R(447,b-14,38,1,'#7d879b')+RR(448,b-36,36,14,2,'#e4e9f0',K(.8))+RR(452,b-40,28,5,1,'#ffffff',K(.5))+C(478,b-30,1.3,'#55d27a')+R(452,b-27,20,2,'#3a3d4a');
 s+=P('M500 '+(b-12)+' l12 0 l-2 12 l-8 0z','#6c7488',K(.8))+C(504,b-13,2.2,'#fbfbf7',K(.4));
 s+=vending(538,b);
 s+=plantBig(610,b);
 return s}
/* ---------- nhân vật ---------- */
const SKIN=['#f5cfa6','#e8b585','#c98d5e','#9c6b45'];
const STYLE=['short','long','bun','spiky','curly','short'];
const PANTS=['#3a3f5c','#4a3b2a','#2f4a5a','#3b3b3b'];
// Ngoại hình cố định theo ID: tóc, da, kiểu tóc, quần
function look(id){const h=hashN(id);return{hair:HAIR[h%HAIR.length],skin:SKIN[(h>>>3)%SKIN.length],style:STYLE[(h>>>5)%STYLE.length],pants:PANTS[(h>>>8)%PANTS.length]}}
// Trang phục theo vai: Master sơ mi, cà vạt và tai nghe, Coder áo hoodie, Tester áo blouse trắng
function outfit(role,color){
 if(role==='tester')return{shirt:'#f6f3ec',shade:'#cfc8bb',inner:color,dark:'#ddd6c8'};
 return{shirt:color,shade:'rgba(0,0,0,.22)',inner:'#ffffff',dark:tint(color,-.28)};
}
// Tóc nhô ra ngoài đầu (búi, dựng, xoăn): vẽ trước đầu
function hairExtra(cx,y,L){
 if(L.style==='bun')return C(cx,y-1,3.6,L.hair,K(.9))+C(cx-1,y-2,1,'rgba(255,255,255,.3)');
 if(L.style==='spiky')return P('M'+(cx-7.2)+' '+(y+5)+' l.6 -7 l3 3.5 l1.5 -6 l3 4.5 l2.5 -5 l2 5.5 l2 -3 l0 7.5z',L.hair,K(.9));
 if(L.style==='curly')return [[-6.6,1],[-4,-2.6],[0,-3.8],[4,-2.6],[6.6,1]].map(([dx,dy])=>C(cx+dx,y+dy,3,L.hair,K(.8))).join('');
 return '';
}
function headset(cx,y,front){return LN('M'+(cx-7.6)+' '+(y+7)+' Q'+cx+' '+(y-7)+' '+(cx+7.6)+' '+(y+7),'#2d2d3a',1.8)
 +RR(cx-10,y+4.5,4,7,1.8,'#2d2d3a')+RR(cx+6,y+4.5,4,7,1.8,'#2d2d3a')+(front?LN('M'+(cx+8)+' '+(y+11)+' q-1 4 -6 3.6','#2d2d3a',1)+C(cx+2,y+14.6,1,'#d64545'):'')}
// Người ngồi quay lưng lại, nhìn vào màn hình. y: đỉnh đầu.
// pose: type (gõ phím), wait (gõ ngón tay chờ), idle (gật gù), hand (giơ tay hỏi)
function sitBack(cx,y,L,role,color,pose){
 const o=outfit(role,color);let s='';
 const arm=(x,cls,up)=>'<g class="'+cls+'">'+(up
  ?RR(x,y-12,5,20,2.5,o.shirt,K(.9))+C(x+2.5,y-12.5,2.7,L.skin,K(.8))
  :RR(x,y+2,5,15,2.5,o.shirt,K(.9))+C(x+2.5,y+2.5,2.3,L.skin,K(.8)))+'</g>';
 // tay vươn tới bàn phím vẽ trước thân, thân che phần trong
 s+=arm(cx-13,'armL',false);
 if(pose!=='hand')s+=arm(cx+8,'armR',false);
 if(L.style==='long')s+=RR(cx-8,y+4,16,16,6,L.hair,K(.9));
 s+=RR(cx-10.5,y+12,21,20,7,o.shirt,K(1))+RR(cx-10.5,y+12,21,20,7,'url(#shd)');
 if(role==='coder')s+=E(cx,y+14.5,8.6,3.8,o.dark,K(.8))+E(cx,y+14,5.5,1.8,tint(o.dark,-.3));
 if(role==='tester')s+=LN('M'+cx+' '+(y+16)+' l0 15',o.shade,1)+LN('M'+(cx-9)+' '+(y+25)+' l18 0',o.shade,1);
 if(role==='master')s+=P('M'+(cx-4)+' '+(y+12.5)+' l4 3 l4 -3z','#ffffff',K(.5));
 if(L.style==='long')s+=RR(cx-7,y+10,14,9,4,L.hair);
 s+=hairExtra(cx,y,L)+E(cx-7.2,y+8,1.8,2.4,L.skin,K(.7))+E(cx+7.2,y+8,1.8,2.4,L.skin,K(.7));
 s+=C(cx,y+7,7.3,L.hair,K(1))+E(cx-2.6,y+3.4,3,1.6,'rgba(255,255,255,.22)');
 if(role==='master')s+=headset(cx,y+.5,false);
 if(HATS)s+=santa(cx,y);
 if(pose==='hand')s+=arm(cx+8,'armR',true);
 return '<g class="sit '+pose+'">'+s+'</g>';
}
// Phần tóc phía trước (nhìn thẳng): chỏm tóc và mái
function hairCap(cx,y){return 'M'+(cx-7.7)+' '+(y+7.5)+' C'+(cx-8.6)+' '+(y-4.6)+' '+(cx+8.6)+' '+(y-4.6)+' '+(cx+7.7)+' '+(y+7.5)
 +' Q'+(cx+5)+' '+(y+2.4)+' '+(cx+1)+' '+(y+3.3)+' Q'+(cx-4)+' '+(y+2.6)+' '+(cx-7.7)+' '+(y+7.5)+'Z'}
// Người đứng nhìn thẳng. hold: cup (cốc nước), paper (giơ tờ giấy), lens (kính lúp) hoặc rỗng
// seated: ngồi trên sofa ở phòng chờ (đầu gối nhô ra, chân ngắn lại); hold thêm book (sách trên đùi),
// phone (giơ điện thoại), nap (ngủ gật, nhắm mắt)
function standFront(cx,y,L,role,color,hold,seated){
 const o=outfit(role,color);let s='';
 if(L.style==='long')s+=RR(cx-8.6,y+1,17.2,17,6,L.hair,K(.9));
 const leg=seated
  ?(x,cls)=>'<g class="'+cls+'">'+RR(x,y+26,5.5,9,2,L.pants,K(.9))+E(x+2.75,y+26.5,3.3,2.6,L.pants,K(.8))+E(x+2.75,y+35.4,3.5,1.8,'#2b2118')+'</g>'
  :(x,cls)=>'<g class="'+cls+'">'+RR(x,y+24,5.5,12,2,L.pants,K(.9))+E(x+2.75,y+36.4,3.7,1.9,'#2b2118')+'</g>';
 s+=leg(cx-6,'legL')+leg(cx+.5,'legR');
 s+=RR(cx-12.5,y+14,5,12,2.5,o.shirt,K(.9))+C(cx-10,y+26,2.2,L.skin,K(.7));
 s+=RR(cx-9.5,y+12,19,15,6,o.shirt,K(1))+RR(cx-9.5,y+12,19,15,6,'url(#shd)');
 if(role==='tester')s+=P('M'+(cx-3.6)+' '+(y+12.5)+' l3.6 6 l3.6 -6z',o.inner,K(.6))+LN('M'+cx+' '+(y+18.5)+' l0 8',o.shade,.9)
  +RR(cx-7,y+19,4,4,.8,'none',' stroke="'+o.shade+'" stroke-width=".8"')+LN('M'+(cx-6)+' '+(y+19.5)+' l0 -2.5','#3f7ee0',.9);
 else if(role==='master'||role==='boss')s+=P('M'+(cx-3.8)+' '+(y+12.5)+' l3.8 4 l3.8 -4z','#ffffff',K(.6))+P('M'+cx+' '+(y+15.6)+' l-1.7 2 l1.7 7.4 l1.7 -7.4z','#d64545',K(.5));
 else s+=E(cx,y+13.6,6.2,2.3,o.dark,K(.6))+LN('M'+(cx-2.4)+' '+(y+15.2)+' l0 4','#f4efe6',.9)+LN('M'+(cx+2.4)+' '+(y+15.2)+' l0 4','#f4efe6',.9)+RR(cx-5,y+20,10,5,2,'rgba(0,0,0,.14)');
 s+=RR(cx-2.5,y+10,5,4,1.5,L.skin)+hairExtra(cx,y,L)+C(cx,y+6.5,7.4,L.skin,K(1))+P(hairCap(cx,y),L.hair,K(.9))+E(cx-3,y+1.5,2.6,1.2,'rgba(255,255,255,.25)');
 const dy=hold==='book'||hold==='phone'?.7:0; // nhìn xuống sách, điện thoại
 s+=(hold==='nap'?LN('M'+(cx-4)+' '+(y+7.6)+' q1.2 1 2.4 0 M'+(cx+1.6)+' '+(y+7.6)+' q1.2 1 2.4 0','#2b2b2b',.8)
  :'<g class="eyes">'+E(cx-2.8,y+7.6+dy,1.05,1.4,'#2b2b2b')+E(cx+2.8,y+7.6+dy,1.05,1.4,'#2b2b2b')+C(cx-2.5,y+7.1+dy,.4,'#fff')+C(cx+3.1,y+7.1+dy,.4,'#fff')+'</g>')
  +E(cx-4.7,y+9.9,1.5,.8,'#f19a9a',' opacity=".75"')+E(cx+4.7,y+9.9,1.5,.8,'#f19a9a',' opacity=".75"')+LN('M'+(cx-1.4)+' '+(y+10.4)+' q1.4 1.3 2.8 0','#7a3b2a',.8);
 if(role==='master')s+=headset(cx,y,true);
 if(HATS)s+=santa(cx,y);
 if(hold==='paper')s+='<g class="wave">'+RR(cx+7.5,y+3,5,13,2.5,o.shirt,K(.9))+RR(cx+6,y-10,14,12,1.2,'#ffffff',K(.8))
  +LN('M'+(cx+8.5)+' '+(y-7)+' l8 0 M'+(cx+8.5)+' '+(y-4.5)+' l8 0 M'+(cx+8.5)+' '+(y-2)+' l5 0','#9aa3b5',.8)+LN('M'+(cx+8.5)+' '+(y+.5)+' l6 0','#d64545',.8)+C(cx+10,y+3,2.3,L.skin,K(.7))+'</g>';
 else if(hold==='phone')s+=RR(cx+6.5,y+13,5,9,2.5,o.shirt,K(.9))+RR(cx+3.5,y+12,5,8,1.2,'#2d2d3a',K(.6))+R(cx+4.3,y+13,3.4,5.6,'#8fd3f4')+C(cx+7.5,y+19.5,2.2,L.skin,K(.7));
 else if(hold==='book')s+=RR(cx+7.5,y+14,5,12,2.5,o.shirt,K(.9))+'<g'+ROT(-8,cx+4,y+25)+'>'+RR(cx-3,y+21,14,9,1.2,'#c94040',K(.7))+R(cx-2,y+21.8,5.8,7,'#fbfbf4')+R(cx+4.2,y+21.8,5.8,7,'#fbfbf4')
  +LN('M'+(cx-.8)+' '+(y+24)+' l4 0 M'+(cx-.8)+' '+(y+26)+' l3.5 0 M'+(cx+5.4)+' '+(y+24)+' l4 0','#b9b0a3',.6)+'</g>'+C(cx+10,y+26,2.2,L.skin,K(.7));
 else s+='<g class="'+(hold==='cup'?'sip':'')+'">'+RR(cx+7.5,y+14,5,12,2.5,o.shirt,K(.9))
  +(hold==='cup'?RR(cx+9,y+20,6.5,7.5,1.3,'#ffffff',K(.7))+R(cx+9.8,y+20.8,4.9,2,'#bfe3f5'):'')
  +(hold==='lens'?LN('M'+(cx+10)+' '+(y+26)+' l4 -5','#7a4a22',1.8)+C(cx+15.5,y+18,4,'#bfe3f5',K(.8))+C(cx+14.4,y+16.9,1,'#fff'):'')
  +C(cx+10,y+26,2.2,L.skin,K(.7))+'</g>';
 return s;
}
/* ---------- bàn ghế, đồ trên bàn ---------- */
function desk(x,y,w,front){let s='';
 if(front)s+=RR(x+3,y+8,w-6,24,2,'#b9824e',K(1))+R(x+7,y+12,w-14,1,'#a06a3c');
 else s+=RR(x+4,y+8,3.4,22,1,'#9a6a3e',K(.6))+RR(x+w-7.4,y+8,3.4,22,1,'#9a6a3e',K(.6));
 return s+RR(x,y,w,10,2.5,'#efd2a0',K(1))+R(x+2,y+1.6,w-4,1.5,'rgba(255,255,255,.55)')+R(x+1.5,y+7,w-3,2,'rgba(160,100,50,.25)')}
// Màn hình trước mặt; đang làm thì có dòng code chạy. notes: giấy nhớ dán ở góc
function screen(x,y,on,run,c,notes){
 let s=R(x+14,y+21,4,5,'#4a4e5c')+RR(x+8,y+25,16,3,1.5,'#4a4e5c',K(.6))+RR(x,y,32,23,3,'#3a3d4a',K(1))+RR(x+2.5,y+2.5,27,17,1.5,on?'url(#scr)':'#15171d');
 if(on&&!run)s+=RR(x+5,y+6,9,2,1,c,' opacity=".55"')+RR(x+5,y+10,14,2,1,'#55d27a',' opacity=".4"');
 if(run)s+='<g class="code">'+RR(x+5,y+5,10,2,1,c)+RR(x+5,y+9,17,2,1,'#55d27a')+RR(x+5,y+13,7,2,1,'#e05a5a')+RR(x+14,y+13,10,2,1,c)+'</g>';
 s+=P('M'+(x+20)+' '+(y+2.5)+' l7 0 l-10 17 l-7 0z','rgba(255,255,255,.07)');
 if(notes)s+=RR(x+25,y-2,6,6,.8,'#ffe066',K(.4)+ROT(8,x+28,y+1))+RR(x+26.5,y+4.5,5,5,.8,'#9fe0ff',K(.4)+ROT(-6,x+29,y+7));
 return s}
function keyboard(cx,y){let s=RR(cx-11,y,22,5.5,1.5,'#d5d9e1',K(.7));for(let i=0;i<6;i++)s+=R(cx-9+i*3.2,y+1.4,2,1,'#9aa3b5')+R(cx-8+i*3,y+3.2,2,1,'#9aa3b5');return s}
function laptopBack(cx,y){return RR(cx-12,y-1.5,24,3,1.2,'#9aa3b5',K(.6))+RR(cx-10.5,y-15,21,14,1.5,'#c9cdd6',K(.8))+C(cx,y-8,1.6,'#ffffff')}
function cup(x,y,hot){return LN('M'+(x+7)+' '+(y+2)+' q3.2 0 3.2 2.6 q0 2.6 -3.2 2.6',OL,1)+RR(x,y,7,8,1.5,'#ffffff',K(.8))+E(x+3.5,y+1.2,2.8,.9,'#7a4a22')
 +(hot?'<g class="steam">'+RR(x+2,y-5,1.1,4,.55,'rgba(255,255,255,.8)')+RR(x+4.5,y-8,1.1,4,.55,'rgba(255,255,255,.65)')+'</g>':'')}
function lensProp(x,y){return LN('M'+(x+5)+' '+(y+4)+' l3.5 2.5','#7a4a22',1.6)+C(x+3,y+2,3,'#bfe3f5',K(.8))+C(x+2,y+1,.8,'#fff')}
function papers(x,y){return RR(x+1,y+1,13,8,1,'#d9d4c8',K(.6)+ROT(-7,x+7,y+5))+RR(x,y,13,8,1,'#ffffff',K(.6))+LN('M'+(x+3)+' '+(y+3)+' l7 0 M'+(x+3)+' '+(y+5.5)+' l5 0','#9aa3b5',.8)}
function bug(x,y){return '<g class="bug">'+LN('M'+(x+2)+' '+(y+1)+' l-2 -2 M'+(x+5)+' '+(y+1)+' l0 -2.5 M'+(x+8)+' '+(y+1)+' l2 -2 M'+(x+2)+' '+(y+7)+' l-2 2 M'+(x+5)+' '+(y+7)+' l0 2.5 M'+(x+8)+' '+(y+7)+' l2 2',OL,.8)
 +E(x+5,y+4,5,3.6,'#d64545',K(.8))+LN('M'+(x+5)+' '+(y+.6)+' l0 6.8',OL,.7)+C(x+3,y+3,.9,OL)+C(x+7,y+5,.9,OL)+C(x+10.5,y+4,2,OL)+'</g>'}
// Đồ riêng trên bàn, cố định theo ID: chậu cây, vịt cao su, đèn bàn, chồng sách, khung ảnh
function deskDeco(id,x,b){switch(hashN(id+'#')%5){
 case 0:return plantSmall(x,b);
 case 1:return E(x,b-3,4.6,3,'#ffd23f',K(.7))+C(x+2.6,b-7,2.7,'#ffd23f',K(.7))+P('M'+(x+5)+' '+(b-7.2)+' l2.6 .6 l-2.6 1z','#f08a24',K(.4))+C(x+3.2,b-7.8,.5,OL);
 case 2:return E(x,b-.8,4,1.2,'#3b3b3b')+LN('M'+x+' '+(b-1)+' l2 -10 l5 -2','#3b3b3b',1.2)+P('M'+(x+4)+' '+(b-15)+' l7 2 l-2 5 l-7 -2z','#e05555',K(.6));
 case 3:return RR(x-6,b-3,12,3,.6,'#3f7ee0',K(.4))+RR(x-5,b-6,11,3,.6,'#e05555',K(.4))+RR(x-6,b-9,10,3,.6,'#4fa35a',K(.4));
 default:return RR(x-4,b-10,8,10,1,'#c9a24a',K(.6))+R(x-2.6,b-8.6,5.2,7.2,'#9fd0f0')+E(x,b-3.6,2,1.4,'#4f9a48')+C(x,b-6,1.2,'#f5cfa6');
}}
// Ghế văn phòng nhìn từ sau lưng; y: đỉnh lưng ghế
function chair(cx,y){return R(cx-1.5,y+18,3,6,'#2f333d')+RR(cx-11,y+23.5,22,2.5,1.2,'#2f333d')+C(cx-10,y+27,1.7,'#1f2229')+C(cx+10,y+27,1.7,'#1f2229')+C(cx,y+27,1.7,'#1f2229')
 +RR(cx-12,y+13,24,5.5,2.7,'#3d4250',K(.8))+RR(cx-10,y,20,16,5,'#4f5669',K(1))+RR(cx-8,y+2,16,3,1.5,'rgba(255,255,255,.18)')}
/* ---------- bong bóng, biển tên ---------- */
function bubble(cx,y,txt,kind){
 const col={run:['#ffffff','#1f7a4d'],wait:['#fff6dc','#9a5a00'],idle:['#efe9df','#8a8278'],bad:['#ffe6e3','#b23030']}[kind];
 const w=Math.max(15,txt.length*5.4+9),x=cx-w/2;
 const cls=kind==='wait'||kind==='bad'?'bob':txt==='z'?'zz':'';
 return '<g class="bub '+cls+'">'
  +'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="13" rx="3.5" fill="'+col[0]+'" stroke="'+OL+'" stroke-width="1.3"/>'
  +'<path d="M'+(cx-2.5)+' '+(y+12.3)+' l2.5 4 l2.5 -4" fill="'+col[0]+'" stroke="'+OL+'" stroke-width="1.3" stroke-linejoin="round"/>'
  +T(cx,y+9.6,8.5,col[1],txt)+'</g>'}
// Biển tên: tên và trạng thái ngắn, cắt chữ cho vừa maxW để không đè lên biển bên cạnh
function label(cx,y,name,short,kind,maxW){
 const c={run:'#8ff0b8',wait:'#ffd27a',idle:'#ddd3c5',bad:'#ff9c9c'}[kind];maxW=maxW||90;
 const n=cut(name,Math.floor((maxW-8)/(7*CW))),sh=cut(short,Math.floor((maxW-8)/(6*CW)));
 const w=Math.min(maxW,Math.max(n.length*7*CW,sh.length*6*CW)+10);
 return '<g class="lbl"><rect x="'+(cx-w/2)+'" y="'+y+'" width="'+w+'" height="18" rx="3.5" fill="rgba(43,33,27,.84)"/>'+T(cx,y+8,7,'#fff6e6',n)+T(cx,y+15.5,6,c,sh)+'</g>'}
function selBox(x,y,w,h){return '<rect class="sel" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="6" fill="rgba(255,224,102,.12)" stroke="#ffe066" stroke-width="2"/>'}
// Trạng thái ngắn ghi dưới bàn
function shortOf(a,st,asking){
 if(st.kind==='bad')return 'chưa khai báo';
 if(a&&a.nowMerged&&st.kind==='idle')return 'xong · đã merge';
 if(asking)return 'đang hỏi Master';
 if(a&&a.now&&(st.fromNow||st.label===a.now))return cut(st.label,26);
 if(st.txt==='!')return 'chờ bạn';
 if(st.kind==='run')return st.label.indexOf('Master đang gọi')===0?'đang làm (Master gọi)':'đang làm';
 if(st.kind==='wait')return 'có '+st.txt+' việc chờ';
 if(/^Đang chạy ở/.test(st.label))return 'đang ở '+((st.label.match(/F-\d+/)||[''])[0]);
 if(a&&a.hist&&a.hist.length){const h=a.hist[0],m=(h.end||'').match(/T(\d\d:\d\d)/);if(m)return 'rảnh · lần cuối '+m[1]}
 return 'rảnh';
}
function confetti(cx,y,elapsed){let s='<g class="conf">';const c=['#d64545','#f2c14e','#3f8f4a','#2f6fe0','#8b4fd0'];
 for(let i=0;i<26;i++){const x=cx-70+((i*37)%140),d=-((elapsed/1000)+(i%7)*.4);
  s+='<rect x="'+x+'" y="'+y+'" width="3" height="5" rx="1" fill="'+c[i%c.length]+'" style="animation-delay:'+d.toFixed(2)+'s"/>'}
 return s+'</g>'}
/* ---------- trạng thái một agent trong một tính năng ---------- */
// Phần dòng .now nói về dãy bàn dir. Dòng "Đang làm: F-022 code T-01; F-021 chờ cho push" ở dãy F-021 chỉ còn
// "F-021 chờ cho push". null khi dòng không chia đoạn, dãy không phải tính năng, hay không đoạn nào có mã của dãy
// (khi đó dùng cả dòng như cũ). Chờ bạn: đoạn đầu theo cả dòng ("Chờ bạn: …"); đoạn sau thì theo chữ trong đoạn
function nowPart(a,dir){
 const code=(String(dir||'').match(/^F-\d+/)||[])[0];if(!code)return null;
 const parts=a.now.split(/\s*;\s*/).filter(Boolean);if(parts.length<2)return null;
 const mine=parts.map((t,i)=>({t,i})).filter(p=>(p.t.match(/F-\d+/g)||[]).indexOf(code)>=0);if(!mine.length)return null;
 const waitWord=/(^|[\s:])chờ (bạn|cho|duyệt|nghiệm thu|push|mr|merge)/i;
 return{text:mine.map(p=>p.t).join('; '),wait:mine.some(p=>(p.i===0&&a.nowWait)||waitWord.test(p.t))}}
function stateOf(a,dir){
 if(!a)return{kind:'bad',txt:'?',label:'Chưa khai báo trong agents.txt',on:false};
 const here=a.pending.filter(p=>p.indexOf(dir+'/')===0).length;
 // dir thuộc một trong các tính năng ids ("F-005")? ids rỗng (không biết) hay dir rỗng (cây nước) thì coi là có
 // dir bắt đầu bằng '~' (dãy Làm trực tiếp) thì mọi dòng trạng thái đều tính là ở đây
 const inF=ids=>!dir||dir[0]==='~'||!ids.length||ids.some(F=>dir.indexOf(F+'-')===0);
 // Agent đang chạy (subagent qua .sub, auto/window qua .job) chỉ hiện "…" ở dãy bàn của tính năng nó đang làm
 const runHere=a.running&&inF(a.runIn||[]),what=a.sub||a.job;
 if(runHere)return{kind:'run',txt:'…',label:a.sub?'Master đang gọi ('+a.sub+')':'Đang chạy'+(a.job?' ('+a.job+')':''),on:true};
 if(a.running&&!here)return{kind:'idle',txt:'z',label:'Đang chạy ở '+what,on:false};
 // Dòng .now của Master: có mã F-NNN thì chỉ hiện ở dãy bàn tính năng đó, không có mã thì hiện ở mọi dãy của Master.
 // Dòng nói về nhiều tính năng, chia đoạn bằng ";", thì mỗi dãy chỉ hiện các đoạn có mã của dãy đó (nowPart)
 // Dòng bắt đầu bằng "Rảnh"/"Xong" (cùng luật với masterBusy): Master không làm gì, chỉ ghi lại việc vừa xong. Ngồi "z",
 // nhãn vẫn là dòng đó; không hiện "…" như đang làm
 if(a.now&&!a.nowMerged&&!here&&/^\s*(rảnh|xong)\b/i.test(a.now))return{kind:'idle',txt:'z',label:a.now,on:false,fromNow:true};
 if(a.now&&!a.nowMerged&&inF(a.now.match(/F-\d+/g)||[])){
  const p=nowPart(a,dir),label=p?p.text:a.now,wait=p?p.wait:a.nowWait;
  return wait?{kind:'wait',txt:'!',label,on:true,fromNow:true}:{kind:'run',txt:'…',label,on:true,fromNow:true}}
 if(here)return{kind:'wait',txt:String(here),label:MODE_WAIT[a.mode]||'Có việc, cần mở phiên tay',on:true};
 return{kind:'idle',txt:'z',label:'Rảnh',on:false};
}

/* ---------- dựng cảnh ---------- */
const CW=0.6; // độ rộng một ký tự monospace so với cỡ chữ
const cut=(t,n)=>t.length>n?t.slice(0,Math.max(1,n-1))+'…':t;
// Toạ độ văn phòng bắt đầu từ x=0, rộng OW. Tường cao tới FLOOR_Y. Các dãy bàn từ LX tới BR, cách nhau GAP (lối đi cho thú cưng).
// Lối đi thảm đỏ từ AX, rộng AW, chính giữa là bàn của bạn. TOP: dãy bàn đầu tiên. Dưới cùng là góc nghỉ.
// Từ trái sang phải: phòng chờ và góc giải trí (màn rộng, rộng LW, từ L0 tới LR), cột của bạn (bàn sếp ở trên,
// lối đi thảm đỏ chạy xuống, rộng BW, từ -BW tới 0), rồi các phòng ban (từ 0 tới OW). Toạ độ phòng ban giữ như cũ.
// Khung nhìn (viewBox) từ VX, rộng VW; khung càng rộng thì mỗi hàng càng nhiều bàn, nhân vật giữ gần đúng cỡ.
const FLOOR_Y=118, LX=24, AW=48, BW=72, STEP=98, ROW_H=130, HEAD=30, TOP=192, GAP=24, HOLE_X=284;
// cỡ hiển thị mong muốn (điểm ảnh mỗi đơn vị); cỡ nhỏ nhất còn hiện phòng chờ; cỡ nhỏ nhất khi thu cảnh cho vừa chiều cao cửa sổ
const PX_PER_UNIT=1.6, MIN_WIDE_PX=1.2, MIN_PX=0.9;
let WIDE=false, LW=0, L0=-BW, LR=-BW, VX=-BW, VW=792, OW=720, AX=-60, BR=708, OWNER_X=-36, PER_ROW=5, BED_X=200, SCENE_PX=1.6;
// Chiều cao dành cho cảnh văn phòng: cả cửa sổ, trừ khung viền của khối (padding 6 và viền 3 mỗi bên)
const sceneAvail=()=>Math.max(420,innerHeight-20);
function layout(vwMin){
 const sc=$('.scene'),cw=Math.max(320,(sc&&sc.clientWidth||1212)-12),fit=w=>cw/(w+BW+720)>=MIN_WIDE_PX;
 LW=fit(300)?300:fit(192)?192:0;WIDE=LW>0; // phòng chờ rộng 300 (7 chỗ một hàng) hay 192 (4 chỗ), màn hẹp thì không có
 LR=-BW;L0=LR-LW;VX=L0;
 VW=Math.max(LW+BW+720,Math.round(cw/PX_PER_UNIT/4)*4,vwMin||0);
 OW=VW+VX;BR=OW-12;OWNER_X=-BW/2;XR=OWNER_X;AX=OWNER_X-AW/2;
 PER_ROW=Math.max(5,Math.floor((BR-LX-126)/STEP)); // một dãy đủ PER_ROW bàn rộng 126+PER_ROW*STEP, vừa khít BR-LX
 BED_X=WIDE?L0+60:200;SCENE_PX=cw/VW;
}
// Ngày, chiều tà, đêm theo giờ thật của máy (không theo chế độ tối của hệ điều hành).
// Xem thử giờ khác: thêm ?gio=21 vào địa chỉ trang
let NIGHT=false,DUSK=false;
const FORCE_H=(()=>{const v=new URLSearchParams(location.search).get('gio');return v!=null&&v!==''&&!isNaN(v)?Number(v):null})();
function timeOfDay(){const h=FORCE_H!=null?FORCE_H:new Date().getHours();NIGHT=h>=19||h<6;DUSK=!NIGHT&&(h>=17||h<7)}
const MOTION_OK=!window.matchMedia||!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Nhớ chỗ của từng agent ở lần vẽ trước: đổi chỗ (cây nước ↔ bàn) thì cho đi bộ; tính năng vừa xong thì bắn pháo giấy
const PREV_PLACE=new Map(),PREV_STATUS=new Map(),PREV_ITEM=new Map(),PREV_NOW=new Map(),PREV_RUN=new Map(),ARRIVE=new Map();let PARTY=[];
// Chỗ của từng agent ở lần vẽ gần nhất: x, y (đỉnh đầu), say (chỗ bong bóng phản ứng), foot (chân, gần lối đi), kbY (mặt bàn cạnh bàn phím)
let PLACES=new Map();const STARTLE=new Map(),CHEER=new Map();
const WALK_MS=1400;
// Agent vừa đi bộ tới chỗ mới: ẩn ở chỗ mới cho tới khi người đi bộ tới nơi (kể cả qua các lần làm mới 3 giây)
const arriving=id=>{const t=ARRIVE.get(id);if(!t)return null;const e=Date.now()-t;return e<WALK_MS+50?e:null};
const agG=(id,label,inner)=>{const e=arriving(id),now=Date.now();
 const fx=((HIDE.get(id)||0)>now?' gone':'')+((STARTLE.get(id)||0)>now?' startle':'')+((CHEER.get(id)||0)>now?' cheer':'')+(CATDESK===id?' catted':'');
 return '<g class="ag'+(openId===id?' on':'')+fx+(e!=null?' arrive':'')+'"'+(e!=null?' style="animation-delay:-'+(e/1000).toFixed(2)+'s"':'')
  +' data-id="'+esc(id)+'" tabindex="0" role="button" aria-label="'+esc(id+': '+label)+'"><title>'+esc(id+': '+label)+'</title>'+inner+'</g>'};

/* ---------- đã chờ bạn bao lâu ---------- */
// Tính từ lần sửa cuối của file đang chờ bạn (hay dòng "Chờ bạn:" của Master), lấy cái sớm nhất trong tính năng
/* ---------- Master làm trực tiếp ---------- */
// Master chưa rảnh: dòng trạng thái (.now) còn hiệu lực, tức không trống, không bắt đầu bằng "Rảnh"/"Xong",
// và nhánh nó nói chưa vào nhánh chính. Master như vậy mà không thuộc tính năng nào đang mở (làn trực tiếp,
// chờ bạn push hay duyệt MR…) thì ngồi ở dãy bàn "Làm trực tiếp" trong văn phòng, không ra phòng chờ
const masterBusy=a=>a.role==='master'&&!!a.now&&!a.nowMerged&&!/^\s*(rảnh|xong)\b/i.test(a.now);
const DIRECT_W=116; // một bàn Master (rộng 100) và khoảng cách
function directBlock(ids,byId){
 const wait=ids.some(id=>(byId[id]||{}).nowWait),per=Math.max(1,Math.floor((BR-LX-16)/DIRECT_W)),rows=Math.ceil(ids.length/per),cols=Math.min(per,ids.length);
 const f={id:'Làm trực tiếp',title:'',dir:'~direct',status:'in_dev',to:wait?'owner':'none',lane:'',items:[],members:ids,svLabel:wait?'chờ bạn':'đang làm'};
 return{f,color:'#5b6b8a',direct:true,master:'',others:ids,rows,per,w:Math.max(240,16+cols*DIRECT_W),h:HEAD+rows*ROW_H+6}}
function waitSince(f,id){let t=0;
 S.owner.forEach(o=>{if(o.path.indexOf(f.dir+'/')===0&&o.at&&(!t||o.at<t))t=o.at});
 const m=(S.masters||[]).find(m=>m.id===id&&m.waitOwner);if(m&&m.at&&(!t||m.at<t))t=m.at;return t}
const durShort=ms=>{const m=Math.floor(ms/60000);if(m<1)return 'mới';if(m<60)return m+' phút';const h=Math.floor(m/60);if(h<24)return h+'g'+(m%60?String(m%60).padStart(2,'0'):'');return Math.floor(h/24)+' ngày'};
const durLong=ms=>{const m=Math.floor(ms/60000);if(m<1)return 'vừa xong';if(m<60)return m+' phút';const h=Math.floor(m/60);if(h<24)return h+' giờ'+(m%60?' '+(m%60)+' phút':'');return Math.floor(h/24)+' ngày'+(h%24?' '+(h%24)+' giờ':'')};
// dưới 30 phút xanh, dưới 2 giờ vàng, lâu hơn thì đỏ
const waitCol=ms=>ms<30*60e3?'#3f8f4a':ms<2*3600e3?'#c98a12':'#c23b3b';
function waitBadge(x,y,ms){const t='⏱ '+durShort(ms),w=t.length*4.4+10;
 return '<g class="lbl">'+RR(x,y,w,12,3,waitCol(ms),K(.6))+T(x+w/2,y+8.6,7,'#ffffff',t)+'</g>'}
// Một chỗ ngồi: màn hình, bàn, đồ trên bàn, người quay lưng, ghế, bong bóng, biển tên
// Y: mép trên mặt bàn; đầu người ngồi ở Y+6, người đứng ở Y-2
function station(f,id,a,x,w,top,isMaster,color){
 const Y=top+50,cx=x+w/2,role=a?a.role:(id.split('-')[0]||'coder');
 let st=stateOf(a,f.dir);
 // Master không còn file chờ nhưng tính năng đang chờ chủ dự án: hiện "!" thay vì "z" (như trước)
 if(isMaster&&st.kind==='idle'&&S.owner.some(o=>o.path.indexOf(f.dir+'/')===0))st={kind:'wait',txt:'!',label:'Chờ bạn (xem mục Cần bạn)',on:true};
 // Câu hỏi của agent này trong tính năng còn mở, chưa tới lượt nó: giơ tay
 const asking=!!a&&!isMaster&&st.kind!=='run'&&st.txt!=='!'&&f.items.some(it=>it.kind==='questions'&&it.from===id&&it.status==='open'&&it.to!==id);
 const bugs=f.items.some(it=>it.kind==='bugs'&&it.to===id&&it.status==='open');
 const L=look(id),run=st.kind==='run',standUp=isMaster&&st.txt==='!',notes=hashN(id)%3===0;
 const pose=run?'type':asking?'hand':st.kind==='wait'?'wait':'idle';
 const bubbleTxt=asking?'?':st.txt,bubbleKind=asking?'wait':st.kind;
 let s=selBox(x-4,top+2,w+8,ROW_H-6);
 if(isMaster)s+=screen(x+12,Y-27,true,run,color,notes)+screen(x+w-44,Y-27,true,run,'#55d27a',false);
 else s+=screen(cx-16,Y-27,!!(a&&st.on),run,color,notes);
 s+=desk(x,Y,w)+keyboard(cx,Y+2.5)+cup(x+w-13,Y-3,run);
 if(isMaster)s+=papers(x+4,Y-2);else s+=deskDeco(id,x+10,Y+6);
 if(role==='tester')s+=lensProp(cx+13,Y);
 if(bugs)s+=bug(x+4,Y+12);
 // Master chờ bạn: đứng dậy quay lại, giơ tờ giấy; còn lại ngồi quay lưng nhìn màn hình
 if(standUp){const since=waitSince(f,id);s+=chair(cx+20,Y+27)+standFront(cx-8,Y-2,L,role,color,'paper')+(since?waitBadge(cx+14,Y-17,Date.now()-since):'')}
 else s+=(a?sitBack(cx,Y+6,L,role,color,pose):'<g opacity=".45">'+sitBack(cx,Y+6,L,role,'#8f9bb0','idle')+'</g>')+chair(cx,Y+27);
 s+=bubble(cx,top+4,bubbleTxt,bubbleKind)+label(cx,Y+56,id,shortOf(a,st,asking),asking?'wait':st.kind,w+18);
 return agG(id,st.label+(asking?' · đang chờ Master trả lời câu hỏi':'')+(bugs?' · có lỗi Tester báo':''),s);
}

function build(){
 timeOfDay();{const ss=seasonOf();SEASON=ss.s;HATS=ss.hats}GLOWS=[];GAME_POS={};
 const byId=Object.fromEntries(S.agents.map(a=>[a.id,a]));
 const now=Date.now();
 // tính năng vừa chuyển sang "xong" ở lần làm mới này: pháo giấy 6 giây
 // tính năng vừa xong (done, hay delivered: đã giao chờ merge) ở lần làm mới này: pháo hoa toàn màn hình, cả văn phòng reo.
 // Một việc (T-xx) vừa kiểm tra đạt hay xong: pháo giấy và reo ở dãy bàn đó. Lần tải trang đầu tiên không tính (chưa có trạng thái cũ)
 const FIN=x=>x==='done'||x==='delivered',TFIN=x=>x==='verified'||x==='done',celeb=[];
 S.features.forEach(f=>{const p=PREV_STATUS.get(f.dir);
  if(p&&p!==f.status)news(f.id+' → '+stOf(f));
  if(p&&!FIN(p)&&FIN(f.status)){if(f.status==='done')PARTY.push({id:f.id,at:now});celeb.push({big:true,f})}
  PREV_STATUS.set(f.dir,f.status);
  f.items.forEach(it=>{if(it.kind!=='tasks')return;const q=PREV_ITEM.get(it.path);
   if(q&&q!==it.status)news(f.id+' '+it.id+' → '+stVi(it.status));
   if(q&&!TFIN(q)&&TFIN(it.status)&&!FIN(f.status))celeb.push({f,it});PREV_ITEM.set(it.path,it.status)})});
 PARTY=PARTY.filter(p=>now-p.at<6000);
 // bảng tin: Master đổi dòng trạng thái, agent bắt đầu chạy hay xong lượt
 S.agents.forEach(a=>{const pn=PREV_NOW.get(a.id),pr=PREV_RUN.get(a.id);
  if(pn!==undefined&&a.now&&pn!==a.now)news(a.id+': '+a.now);
  if(pr!==undefined&&pr!==!!a.running)news(a.id+(a.running?' bắt đầu chạy'+(a.sub||a.job?' '+(a.sub||a.job):''):' xong lượt chạy'));
  PREV_NOW.set(a.id,a.now||'');PREV_RUN.set(a.id,!!a.running)});
 // Xếp chỗ. Cảnh cao hơn cửa sổ thì nới khung rộng ra (cảnh thu nhỏ lại, mỗi hàng nhiều bàn hơn nên cũng thấp đi)
 // tới khi vừa, nhưng không nhỏ hơn MIN_PX điểm ảnh mỗi đơn vị
 let blocks,busy,free,lanes,laneL,PERR=4,RROWS=0,CAP=5,d0=0,H=0,laneB=0,vwMin=0;
 for(let pass=0;pass<24;pass++){
  layout(vwMin);
  // tính năng đã xong rời văn phòng (chỉ còn trên bảng trắng); màu giữ theo thứ tự gốc
  blocks=S.features.map((f,i)=>[f,i]).filter(([f])=>f.status!=='done'&&f.status!=='delivered').map(([f,i])=>{
   const ms=f.members.filter(m=>m===f.master);
   const others=f.members.filter(m=>m!==f.master).sort((a,b)=>{const ra=(byId[a]||{}).role||'',rb=(byId[b]||{}).role||'';return ra===rb?a.localeCompare(b):(ra==='coder'?-1:rb==='coder'?1:ra.localeCompare(rb))});
   const rows=Math.max(1,Math.ceil(others.length/PER_ROW)),cols=Math.max(1,Math.min(PER_ROW,others.length));
   return{f,color:COLORS[i%COLORS.length],master:ms[0]||f.master||'',others,rows,w:126+cols*STEP,h:HEAD+rows*ROW_H+6};
  });
  {const inF=new Set(blocks.flatMap(b=>[b.master,...b.others])),dm=S.agents.filter(a=>masterBusy(a)&&!inF.has(a.id)).map(a=>a.id);
   if(dm.length)blocks.push(directBlock(dm,byId))}
  busy=new Set(blocks.flatMap(b=>[b.master,...b.others]));
  free=S.agents.filter(a=>!busy.has(a.id));
  // các dãy bàn rộng vừa đủ số bàn; dãy nhỏ xếp cạnh nhau trên một tầng nếu đủ chỗ; giữa các tầng là lối đi cho thú cưng
  lanes=[q4(TOP-12)];let y=TOP,shelf=null;const shelves=[];
  blocks.forEach(b=>{if(!shelf||shelf.x+b.w>BR){shelf={x:LX,h:0,items:[]};shelves.push(shelf)}b.x=shelf.x;shelf.x+=b.w+16;shelf.items.push(b);shelf.h=Math.max(shelf.h,b.h)});
  shelves.forEach(sh=>{sh.items.forEach(b=>{b.y=y;b.hh=sh.h});lanes.push(q4(y+sh.h+GAP/2));y+=sh.h+GAP});
  if(!blocks.length)lanes.push(q4(TOP+80));
  laneL=lanes[lanes.length-1];
  // phòng chờ (màn rộng): mỗi hàng 7 chỗ (2 sofa 3 chỗ, 1 ghế bành) hay 4 chỗ, 1–3 hàng; góc giải trí bên dưới, từ lối d0.
  // Khung cao bằng phần cao hơn giữa phòng ban và phòng chờ; lối laneB dưới cùng chạy suốt bề ngang (bội số của 4 để nối được)
  PERR=LW>=290?7:4;RROWS=WIDE?Math.min(3,Math.max(1,Math.ceil(free.length/PERR))):0;CAP=WIDE?RROWS*PERR:5;
  d0=WIDE?q4(140+(RROWS-1)*104+86):0;
  laneB=q4(Math.max(laneL+60,WIDE?d0+(LW>=290?112:192):0));H=laneB+14;
  const avail=sceneAvail(),cw=SCENE_PX*VW;
  if(H*SCENE_PX<=avail+1||SCENE_PX<=MIN_PX+.001)break;
  // nới dần 5% một lần: khung rộng ra thì cảnh cũng thấp đi, nên nới từ từ để giữ nhân vật to nhất mà vẫn vừa
  vwMin=Math.min(Math.ceil(cw/MIN_PX/4)*4,Math.ceil(VW*1.05/4)*4);
 }
 // cảnh thấp hơn cửa sổ (màn máy tính) thì kéo dài sàn xuống cho văn phòng chiếm hết chiều cao màn hình;
 // màn điện thoại (cảnh đã nhỏ hơn MIN_PX) thì thôi, kẻo sàn trống dài
 if(SCENE_PX>=MIN_PX&&H*SCENE_PX<sceneAvail()){laneB=Math.max(laneB,Math.floor((sceneAvail()/SCENE_PX-14)/4)*4);H=laneB+14}
 // phòng chờ còn chỗ (cột trái cao hơn mức cần) thì kê thêm hàng sofa, tối đa 3 hàng; chỗ trống còn lại do góc giải trí lấp
 if(WIDE)while(RROWS<3){const d2=q4(140+RROWS*104+86);if(d2+(LW>=290?112:192)>laneB)break;RROWS++;d0=d2;CAP=RROWS*PERR}
 const done=S.features.filter(f=>f.status==='done'),delivered=S.features.filter(f=>f.status==='delivered');
 // agent đổi khu (cây nước ↔ bàn) so với lần vẽ trước: ghi mốc để ẩn ở chỗ mới tới khi người đi bộ tới nơi
 if(PLAY&&(!WIDE||PLAY.ids.some(id=>busy.has(id)||!byId[id])))PLAY=null;
 if(MOTION_OK)S.agents.forEach(a=>{const q=PREV_PLACE.get(a.id),z=busy.has(a.id)?'desk':PLAY&&PLAY.ids.includes(a.id)?'play':'cooler';if(q&&q.zone!==z)ARRIVE.set(a.id,now)});
 const need=S.owner.length+(S.masters||[]).filter(m=>m.waitOwner).length;
 const watch=(S.watch||{state:'never'}).state;
 // chỗ của từng agent ở lần vẽ này: để so với lần trước và cho đi bộ
 const place=new Map();
 // ---- tường, sàn, đồ trang trí
 let s=defs()+wall()+R(VX,FLOOR_Y,VW,H-FLOOR_Y,'url(#fl)')+(WIDE?R(L0,FLOOR_Y,LW,H-FLOOR_Y,'url(#lf)'):'')+R(VX,FLOOR_Y,VW,5,'rgba(60,30,10,.12)');
 if(need)s+=P('M298 118 l50 0 l16 28 l-82 0z','rgba(255,214,140,.25)');
 s+=aisle(AX,FLOOR_Y,AW,H-FLOOR_Y)+(SEASON==='noel'?fairyLights(64,290,11,4)+fairyLights(514,OW-6,11,3):SEASON==='tet'?bunting(514,OW-6,11,3):bunting(64,290,11,4)+bunting(514,OW-6,11,3));
 s+=bookshelf(10,28,48,84)+cooler(66)+pantry(102)+sconce(134,30)+windowPane(152,18,80,46)+clk('clock','',clock(266,40,watch==='running'),'Bấm để xem watch.sh quét lúc nào')+door(298,need>0)
  +clk('cheese','',R(HOLE_X-12,104,24,16,'transparent')+P('M'+(HOLE_X-5)+' 117.5 l0 -4 q5 -7 10 0 l0 4z','#2b1d16'),'Bấm để đặt phô mai trước hang chuột')+whiteboard()+calendar(520,20)+poster(560,16)+fillWall(600,OW-52)+sconce(OW-40,30)+(SEASON==='noel'?xmasTree(OW-28,FLOOR_Y):SEASON==='tet'?blossomTree(OW-28,FLOOR_Y,'#f7a8c4'):plantBig(OW-28,FLOOR_Y));
 // Tết: băng rôn vẽ sau cửa sổ cho khỏi bị che; đèn lồng treo chỗ trống trên tường
 if(SEASON==='tet')s+=tetBanner(70,284)+lantern(88,20)+lantern(356,20)+lantern(OW-60,20)+(WIDE?lantern(L0+Math.round(LW*.3),20):'');
 // biển đếm số lần bạn đuổi trộm hôm nay, dưới đồng hồ
 s+=RR(242,56,48,11,2,'#3b2a20',K(.5))+T(266,63.6,5.6,'#ffe9b0','Đuổi trộm: '+thiefCount());
 s+=lounge(laneB-4,!WIDE);
 if(WIDE)s+=loungeWall(S.agents.filter(a=>a.running).length,need,done.length)+partition(LR,lanes.concat(laneB),H)
  +RR(L0+6,128,LW-20,RROWS*104-10,10,'#c96f5a',' fill-opacity=".18" stroke="#c96f5a" stroke-opacity=".5" stroke-width="1.5"')+playCorner(d0,laneB);
 if(DUSK)s+=R(VX,0,VW,H,'rgba(255,140,60,.08)');
 if(NIGHT)s+=R(VX,0,VW,H,'rgba(20,30,70,.18)')+GLOWS.map(([x,y])=>E(x,y,26,20,'url(#glow)')).join('')+E(22,laneB-52,30,26,'url(#glow)')+(WIDE?E(LW>=290?L0+165:L0+88,49,56,36,'url(#glow)'):'');
 if(need)s+=bubble(323,6,'!'+need,'bad');
 // ---- bảng trắng: các tính năng đang làm, rồi các tính năng đã xong
 s+=T(436,26,8.5,'#3b2a20','CÁC TÍNH NĂNG');
 const board=blocks.filter(b=>!b.direct).map(b=>({f:b.f,color:b.color})).concat(delivered.map(f=>({f,color:'#7f9cc2'})),done.slice().reverse().map(f=>({f,color:'#b9b0a3'})));
 board.slice(0,4).forEach((b,i)=>{const y=31+i*16.5;
  s+=clk('board',b.f.dir,R(368,y,136,16,'transparent')+RR(371,y+1,6,6,1.5,b.color)+T(381,y+7.5,7.5,'#3b2a20',cut(b.f.id+' '+b.f.title,Math.floor(122/(CW*7.5))),'start')+T(381,y+15,6.6,b.f.to==='owner'?'#b23030':'#6b5c4e',stOf(b.f),'start'),'Bấm để xem file của '+b.f.id)});
 if(board.length>4)s+=clk('board','',T(502,99,6.5,'#6b5c4e','+'+(board.length-4)+' nữa','end'),'Bấm để xem tất cả');
 if(!board.length)s+=T(436,60,7.5,'#6b5c4e','(chưa có)');
 PARTY.forEach(p=>{s+=confetti(436,14,now-p.at)+T(436,124,8.5,'#b23030','🎉 '+p.id+' xong!')});
 // ---- phòng chờ (màn rộng): agent rảnh ngồi sofa, mỗi người một việc (uống nước, đọc sách, xem điện thoại, ngủ gật);
 // có việc chờ thì không ngủ. Biển tên so le hai hàng để không đè nhau
 // mỗi hàng: sofa 3 chỗ (96), [sofa 3 chỗ], ghế bành 1 chỗ (32), cách nhau 10
 const FURN=LW>=290?[[L0+14,96,'#c8775a'],[L0+120,96,'#c8775a'],[L0+226,32,'#5b7fbf']]:[[L0+14,96,'#c8775a'],[L0+120,32,'#5b7fbf']];
 const SX=FURN.flatMap(([x,w])=>w===96?[x+16,x+48,x+80]:[x+16]);
 if(WIDE)for(let r=0;r<RROWS;r++){const y=140+r*104;
  FURN.forEach(([x,w,c])=>s+=sofaBack(x,y,w,c));
  free.slice(r*PERR,(r+1)*PERR).forEach((a,j)=>{if(PLAY&&PLAY.ids.includes(a.id))return;const k=r*PERR+j,cx=SX[j],st=stateOf(a,'');
   const act=actOf(a,st);
   place.set(a.id,{x:cx,y,zone:'cooler',say:y-34,foot:y+44});
   s+=agG(a.id,st.label,selBox(cx-14,y-21,28,80)+standFront(cx,y,look(a.id),a.role,'#8f9bb0',act,true).replace('class="sip"','class="sip" style="animation-delay:-'+(k*0.9)+'s"')
    +bubble(cx,y-18,act==='nap'&&st.txt==='z'?'zz':st.txt,st.kind)+label(cx,y+40+(j%2)*18,a.id,shortOf(a,st,false),st.kind,56))});
  FURN.forEach(([x,w,c])=>s+=sofaArms(x,y,w,c))}
 // hai người đang chơi: đứng hai đầu bàn, bảng tỉ số ở trên
 if(PLAY&&GAME_POS[PLAY.game]){const g=GAME_POS[PLAY.game],y=g.b-40;
  PLAY.ids.forEach((id,i)=>{const a=byId[id];if(!a)return;const x=i?Math.min(LR-20,g.x+g.w+9):Math.max(L0+12,g.x-9);
   place.set(id,{x,y,zone:'play',say:y-30,foot:g.b+4});s+=agG(id,'Đang chơi '+GAME_NAME[PLAY.game],standFront(x,y,look(id),a.role,'#8f9bb0',''))});
  s+=RR(g.x+g.w/2-17,g.b-52,34,11,3,'#3b2a20',K(.5))+T(g.x+g.w/2,g.b-44,7,'#ffe066',PLAY.score[0]+' - '+PLAY.score[1])}
 if(WIDE&&free.length>CAP)s+=T(L0+LW/2,140+RROWS*104-8,7,'#3b2a20','… và '+(free.length-CAP)+' người nữa (xem chú thích)');
 if(!WIDE&&free.length>5)s+=T(232,166,7,'#3b2a20','+'+(free.length-5)+' người nữa');
 // ---- cây nước (màn hẹp): agent rảnh đứng uống nước
 if(!WIDE)free.slice(0,5).forEach((a,k)=>{const cx=162+k*28,y=80,st=stateOf(a,'');
  place.set(a.id,{x:cx,y,zone:'cooler',say:y-34,foot:y+44});
  s+=agG(a.id,st.label,selBox(cx-13,y-22,26,66)+standFront(cx,y,look(a.id),a.role,'#8f9bb0','cup').replace('class="sip"','class="sip" style="animation-delay:-'+(k*0.9)+'s"')
   +bubble(cx,y-18,st.txt,st.kind)+label(cx,y+40+(k%2)*20,a.id,shortOf(a,st,false),st.kind,62))});
 // ---- bàn của bạn, lối đi thảm đỏ chạy thẳng xuống
 // Bạn đang đi một vòng văn phòng (lớp #pets): bàn để ghế trống, bong bóng đi theo người
 NEED_N=need;
 {const cx=OWNER_X,away=!!(CRIT.boss&&CRIT.boss.mode!=='desk');
  let o=RR(cx-17,46,34,38,4,'#4a3b6b',K(1))+RR(cx-15,48,30,3,1.5,'#6a5a95');
  o+=(away?chair(cx,62):standFront(cx,58,BOSS_L,'boss','#2f6fe0',''))+desk(cx-36,86,72,true)+laptopBack(cx,89)+cup(cx+20,80,!away)+plantSmall(cx-25,92);
  o+=RR(cx-15,100,30,11,2,'#3b2a20',K(.6))+T(cx,108.5,8,'#f2c14e','BẠN')+(away?'':bubble(cx,28,need?'!'+need:'z',need?'bad':'idle'));
  s+='<g id="owner" tabindex="0" role="button" aria-label="'+esc(need?'Bàn của bạn: '+need+' việc chờ bạn':'Bàn của bạn: không có việc chờ')+'" style="cursor:pointer"><title>'+(need?need+' việc chờ bạn: bấm để xem':'Không có việc chờ bạn')+'</title>'+o+'</g>'}
 // ---- các dãy bàn
 blocks.forEach(b=>{
  const f=b.f,y=b.y,X=b.x,R2=b.x+b.w,C0=X+124;
  s+=rugBlock(X,y,b.w,b.hh,b.color);
  const sv=f.svLabel||stOf(f),svw=sv.length*CW*7.5+12,lbl=cut(f.title?f.id+' · '+f.title:f.id,Math.floor((b.w-22-svw)/(CW*8.5))),lw=lbl.length*CW*8.5;
  s+=RR(X+4,y+6,Math.min(lw+svw+24,b.w-12),18,4,b.color)+T(X+10,y+18.5,8.5,'#ffffff',lbl,'start')
   +'<rect x="'+(X+16+lw)+'" y="'+(y+9)+'" width="'+svw+'" height="12" rx="3" fill="'+(f.to==='owner'?'#ffe066':'rgba(255,255,255,.88)')+'"/>'+T(X+16+lw+svw/2,y+17.8,7.5,f.to==='owner'?'#7a2a00':'#3b2a20',sv)
   +(LANE_NOTE[f.lane]&&X+28+lw+svw+LANE_NOTE[f.lane].length*CW*7<R2-8?T(X+24+lw+svw,y+18,7,'#3b2a20',LANE_NOTE[f.lane],'start'):'');
  const rowTop=r=>y+HEAD+r*ROW_H;
  // đồ giữa các bàn (cây, tủ hồ sơ, thùng rác) và cây ở cuối dãy
  if(!b.direct)for(let r=0;r<b.rows;r++){const n=Math.min(PER_ROW,b.others.length-r*PER_ROW);
   for(let c=0;c<n;c++){const gx=C0+c*STEP+72+13;if(c===n-1&&gx>R2-14)break;
    s+=gapDeco(c===n-1?0:hashN(f.dir+r+'/'+c)%4,c===n-1?Math.min(gx+12,R2-18):gx,rowTop(r)+80)}}
  const seat=(id,x,w,top,isM)=>{
   if(!place.has(id))place.set(id,{x:x+w/2,y:top+48,zone:'desk',say:top+34,foot:top+112,kbY:top+57});
   s+=station(f,id,byId[id],x,w,top,isM,b.color);
  };
  // dãy "Làm trực tiếp": toàn bàn Master (hai màn hình), mỗi người một bàn
  if(b.direct)b.others.forEach((id,k)=>{const r=Math.floor(k/b.per),c=k%b.per;seat(id,X+8+c*DIRECT_W,100,rowTop(r),true)});
  else{
   if(b.master)seat(b.master,X+8,100,rowTop(0),true);
   b.others.forEach((id,k)=>{const r=Math.floor(k/PER_ROW),c=k%PER_ROW;seat(id,C0+c*STEP,72,rowTop(r),false)})}
 });
 if(!blocks.length)s+=T((LX+BR)/2,TOP+44,9,'#3b2a20',done.length?'Không có tính năng nào đang làm':'Chưa có tính năng nào (workflow/F-*)');
 // ---- người đi bộ: agent vừa đổi chỗ (cây nước → bàn, bàn → cây nước). Vẽ ở lớp riêng #walk,
 // lần làm mới 3 giây (thay toàn bộ #office) không cắt ngang người đang đi
 const walkers=[];
 if(MOTION_OK)place.forEach((p,id)=>{const q=PREV_PLACE.get(id);if(!q||q.zone===p.zone)return;
  const a=byId[id];if(!a)return;
  walkers.push({x0:q.x,y0:q.y,x1:p.x,y1:p.y,svg:standFront(0,0,look(id),a.role,'#8f9bb0','')})});
 PREV_PLACE.clear();place.forEach((p,id)=>PREV_PLACE.set(id,p));PLACES=place;
 ARRIVE.forEach((t,id)=>{if(now-t>WALK_MS+100)ARRIVE.delete(id)});
 // ---- watch.sh chết: tắt đèn
 if(watch==='dead')s+=R(VX,0,VW,H,'rgba(10,10,30,.38)')+'<g class="bub bob">'+'<rect x="219" y="62" width="94" height="16" rx="4" fill="#ffe6e3" stroke="'+OL+'" stroke-width="1.5"/>'+T(266,74,8.5,'#b23030','watch.sh đã dừng')+'</g>';
 const vb=VX+' 0 '+VW+' '+H,svg=$('#office');svg.setAttribute('viewBox',vb);svg.innerHTML=s;
 const wk=$('#walk');wk.setAttribute('viewBox',vb);
 $('#pets').setAttribute('viewBox',vb);
 walkers.forEach(w=>{const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','walker');g.innerHTML=w.svg;wk.appendChild(g);
  const an=g.animate([{transform:'translate('+w.x0+'px,'+w.y0+'px)'},{transform:'translate('+w.x1+'px,'+w.y1+'px)'}],{duration:WALK_MS,easing:'ease-in-out',fill:'forwards'});
  an.onfinish=()=>g.remove();setTimeout(()=>g.remove(),WALK_MS+800)}); // dự phòng: tab chạy nền thì hoạt hình có thể dừng
 // ---- lối đi cho chó, mèo, chuột: dải sàn sát chân tường, lối giữa các dãy bàn, hai lối dọc hai bên, lối trước góc nghỉ.
 // Màn rộng: các lối ngang đi xuyên vách sang phòng chờ, thêm lối dọc trong phòng chờ và lối quanh góc giải trí
 // Lối dọc: theo thảm đỏ (XR) và mép phải phòng ban (XO); màn rộng thêm lối dọc sát vách phòng chờ (LV) và mép trái (LL)
 const LV=LR-20,LL=L0+16,XO=q4(OW-16),XW=WIDE?LV:XR;
 const segs=[[XR,BASE_Y,XO,BASE_Y],[XR,BASE_Y,XR,laneB],[XO,BASE_Y,XO,laneB],[WIDE?LL:XR,laneB,XO,laneB]].concat(lanes.map(v=>[XW,v,XO,v]),
  WIDE?[[LV,lanes[0],LV,laneB],[LL,d0,LV,d0],[LL,d0,LL,laneB]]:[]);
 const sig=JSON.stringify(segs);if(sig!==GSIG){GSIG=sig;setGraph(makeGraph(segs),BED_X+','+laneB)}
 svg.querySelectorAll('.obj').forEach(g=>g.addEventListener('click',e=>{e.stopPropagation();objAct(g.dataset.act,g.dataset.k,g)}));
 svg.querySelectorAll('.ag').forEach(g=>{const go=()=>{const id=g.dataset.id,p=PLACES.get(id),a=byId[id];
   if(p&&p.zone==='cooler'&&WIDE&&a&&actOf(a,stateOf(a,''))==='nap'){WOKE.set(id,Date.now()+20000);react(id,pick(['Hả? Tôi đâu có ngủ!','Ơ… đang nghĩ thôi mà','Dậy rồi, dậy rồi!']),2600)}
   openId=id;build();showDetail()};g.addEventListener('click',go);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}})});
 const ow=svg.querySelector('#owner'),toNeed=()=>$('#needBox').scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'start'});
 ow.addEventListener('click',toNeed);ow.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toNeed()}});
 // ăn mừng (sau khi đã có chỗ của mọi người ở lần vẽ này)
 celeb.forEach(c=>c.big?bigParty(c.f):smallParty(c.f,c.it));
 // chú thích (bảng #help): chỉ vẽ lại khi đang mở, hoặc khi danh sách người rảnh không hiện hết đổi
 const over=free.length>CAP?free.slice(CAP).map(a=>a.id).join(', '):'';
 if(!$('#help').hidden||LEGEND_OVER!==over){LEGEND_OVER=over;legend(over)}
}
let LEGEND_OVER=null;
const LEGEND=[
 ['Nhân vật',['Màn hình chạy code, tay gõ phím: đang làm','Gõ ngón tay: có việc chờ (số trên bong bóng)','Giơ tay "?": đang chờ Master trả lời câu hỏi','Bọ đỏ trên bàn: có lỗi Tester báo',
  'Master đứng dậy quay lại giơ giấy "!": chờ bạn; ⏱ bên cạnh là đã chờ bao lâu (xanh dưới 30 phút, vàng dưới 2 giờ, đỏ lâu hơn)','Gật gù "z": rảnh; ở phòng chờ thì ngồi sofa','Bóng mờ "?": ID chưa khai trong agents.txt',
  'Thỉnh thoảng một người hiện bong bóng việc mình đang làm']],
 ['Văn phòng',['Cửa mở: có việc chờ bạn','Đồng hồ đứng, đèn tắt: watch.sh không chạy','Trời ngoài cửa sổ theo giờ thật (xem thử giờ khác: thêm ?gio=21 vào địa chỉ trang)',
  'Một việc kiểm tra đạt: cả dãy reo, có pháo giấy','Một tính năng xong: pháo hoa toàn màn hình (bấm bất kỳ đâu để tắt)','Thỉnh thoảng bạn rời bàn đi một vòng văn phòng']],
 ['Bấm vào đồ vật',['Bể cá: cho cá ăn · máy cà phê: pha cà phê, có người ra lấy · máy bán nước: rơi một lon','Poster SHIP IT: phóng tên lửa · cửa sổ: đổi thời tiết (mưa, tuyết, quang) · đèn tường: bật, tắt · chậu cây: lắc lư, có khi nở hoa',
  'TV phòng chờ: đổi kênh (số liệu, tin mới, đồng hồ) · đồng hồ: watch.sh quét lúc nào · một dòng trên bảng trắng: mở danh sách file của tính năng đó',
  'Bát ăn: cho chó ăn · hang chuột: đặt phô mai · bàn bi lắc, bóng bàn: rủ hai người rảnh ra chơi (lâu lâu họ cũng tự rủ nhau)']],
 ['Mùa lễ',['Tháng 12: cây thông, dây đèn nháy, tuyết ngoài cửa sổ (từ ngày 20 ai cũng đội mũ Noel); dịp Tết: cây đào, cây mai, đèn lồng, băng rôn','Xem thử: thêm ?mua=noel hay ?mua=tet vào địa chỉ trang']],
 ['Bấm thử',['Rê chuột vào một người để xem trạng thái, bấm để mở chi tiết (file đang chờ, log)','Bấm bàn "BẠN": tới mục Cần bạn','Bấm chó: nó đuổi người gần nhất; bấm liền 3 lần: nó lăn một vòng',
  'Bấm mèo: nó nhảy lên bàn nằm cạnh bàn phím; bấm liền 3 lần: nó kêu grừ grừ ❤','Bấm chuột: nó chạy về hang','Bấm người đang ngủ gật ở phòng chờ: họ giật mình tỉnh','Biển dưới đồng hồ đếm số lần bạn đuổi tên trộm hôm nay','Lâu lâu có tên trộm ghé (chỉ là trò vui): bấm vào để đuổi']]];
function legend(over){const lg=$('#legend');lg.replaceChildren();
 LEGEND.forEach(([h,items])=>{const ul=el('ul');items.forEach(t=>ul.append(el('li',null,t)));lg.append(el('h3',null,h),ul)});
 if(over)lg.append(el('h3',null,'Rảnh, không hiện hết'),el('p',null,over))}

/* ---------- chó, mèo, chuột chạy khắp văn phòng ---------- */
// Lối đi là lưới điểm cách nhau 4 đơn vị dọc các đoạn thẳng; con vật đi theo đường ngắn nhất (BFS) giữa hai điểm.
// Chó đi dạo, thỉnh thoảng ra ngồi cạnh bàn bạn hay về ổ ngủ. Chuột chui ra từ lỗ chân tường chạy một vòng rồi về,
// mèo rượt theo; chuột về lỗ thì mèo ngồi canh. Chó đi sát mèo thì mèo giật mình nhảy lên rồi bỏ chạy.
// Lớp #pets riêng, không bị thay khi trang làm mới 3 giây.
const BASE_Y=124,q4=v=>Math.round(v/4)*4;let XR=-36;
let G=null,GSIG='',HOLE='',GUARD='',BED='',SPOT='',DOOR='';const CRIT={};
// Tên trộm: lâu lâu mới xuất hiện (5–10 phút; chế độ xem thử thì chừng một phút)
const thiefGap=first=>S&&S.demo?(first?300:900+Math.random()*700):(first?3600+Math.random()*2400:6000+Math.random()*6000);
// Bạn (chủ dự án) thỉnh thoảng rời bàn đi một vòng: dừng ở vài chỗ nói một câu, chó có khi lẽo đẽo theo, rồi về bàn
const BOSS_L={hair:'#2d2d3a',skin:'#f5cfa6',style:'short',pants:'#3a3f5c'};
const BOSS_SAY=['Cố lên!','Tốt lắm!','Đẹp đấy!','Hmm…','Nghỉ tí ☕','Ổn chứ?','Nhanh nào!'];
const bossGap=()=>1200+Math.random()*1200; // 60–120 giây giữa hai vòng (nhịp 50ms)
// Chỗ dừng kế tiếp: một điểm ngẫu nhiên không quá xa chỗ đang đứng, để một vòng chỉ mất chừng nửa phút tới một phút
const nearNode=(a,max)=>{let best=null;for(let i=0;i<24;i++){const k=randNode(),e=dist(G.get(k),a);if(e>40&&e<=max)return k;if(!best||e<dist(G.get(best),a))best=k}return best};
let NEED_N=0;
// Bạn rời bàn hay về bàn: vẽ lại văn phòng ngay để bàn có (hay không có) người
const setAway=()=>{if(S)keepScroll(build)};
// Toạ độ đầu, cuối đoạn được làm tròn về bội số của 4, để các đoạn cắt nhau luôn chung điểm (nối được với nhau)
function makeGraph(segs){const g=new Map();
 segs.map(s=>s.map(q4)).forEach(([x0,y0,x1,y1])=>{const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0))/4,sx=Math.sign(x1-x0)*4,sy=Math.sign(y1-y0)*4;let prev=null;
  for(let i=0;i<=n;i++){const x=x0+sx*i,y=y0+sy*i,id=x+','+y;if(!g.has(id))g.set(id,{x,y,nb:[]});
   if(prev&&!g.get(id).nb.includes(prev)){g.get(id).nb.push(prev);g.get(prev).nb.push(id)}prev=id}});
 return g}
const nodeAt=(x,y)=>{let b=null,d=1e9;G.forEach((n,id)=>{const e=Math.abs(n.x-x)+Math.abs(n.y-y);if(e<d){d=e;b=id}});return b};
function route(from,to){if(from===to||!G.has(to))return[];const prev=new Map([[from,null]]),q=[from];
 for(let i=0;i<q.length;i++){const c=q[i];if(c===to)break;for(const n of G.get(c).nb)if(!prev.has(n)){prev.set(n,c);q.push(n)}}
 if(!prev.has(to))return[];const out=[];for(let c=to;c!==from;c=prev.get(c))out.push(c);return out.reverse()}
const randNode=()=>{const ks=[...G.keys()];return ks[Math.floor(Math.random()*ks.length)]};
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const goTo=(a,id)=>{a.path=route(nodeAt(a.x,a.y),id)};
// Chỗ xa con vật a nhất trong vài điểm bốc ngẫu nhiên (để mèo chạy trốn)
const farNode=a=>{let b=randNode();for(let i=0;i<6;i++){const k=randNode();if(dist(G.get(k),a)>dist(G.get(b),a))b=k}return b};
function setGraph(g,bed){
 G=g;HOLE=HOLE_X+','+BASE_Y;GUARD=(HOLE_X+16)+','+BASE_Y;BED=bed;SPOT=XR+','+BASE_Y;DOOR=q4(323)+','+BASE_Y;
 const at=id=>G.get(id);
 if(!CRIT.dog){
  const c=at(randNode());
  CRIT.dog={x:at(BED).x,y:at(BED).y,dir:1,path:[],mode:'sleep',pose:'sleep',wait:120,spd:1.5,odo:0,say:'',sayT:0,jump:0};
  CRIT.cat={x:c.x,y:c.y,dir:-1,path:[],mode:'roam',pose:'sit',wait:40,spd:1.3,odo:0,say:'',sayT:0,jump:0,re:0};
  CRIT.mouse={x:at(HOLE).x,y:at(HOLE).y,dir:-1,path:[],mode:'hide',pose:'walk',wait:90,spd:2.6,odo:0,say:'',sayT:0,jump:0,hidden:true,trips:0};
  CRIT.boss={x:at(SPOT).x,y:at(SPOT).y,dir:1,path:[],mode:'desk',pose:'stand',wait:300,spd:1.8,odo:0,say:'',sayT:0,jump:0,stops:0,pause:0};
  CRIT.thief={x:at(DOOR).x,y:at(DOOR).y,dir:1,path:[],mode:'away',pose:'stand',wait:thiefGap(true),spd:1,odo:0,say:'',sayT:0,jump:0,loot:false};
  return}
 // bố cục đổi (thêm, bớt dãy bàn): đặt từng con vào điểm gần nhất trên lối đi mới, đang ngủ thì ngủ tiếp
 const b=CRIT.boss,th=CRIT.thief;
 if(CATDESK)catDesk('');
 Object.values(CRIT).forEach(a=>{const n=at(nodeAt(a.x,a.y));a.x=n.x;a.y=n.y;a.path=[];a.hop=null;if(a!==b&&a!==th&&a.mode!=='sleep'&&a.mode!=='nap'&&a.mode!=='hide'&&a.mode!=='follow')a.mode='roam';a.wait=a===b||a===th?a.wait:10});
 if(CRIT.dog.mode==='sleep'){const n=at(BED);CRIT.dog.x=n.x;CRIT.dog.y=n.y}
 if(CRIT.mouse.hidden){const n=at(HOLE);CRIT.mouse.x=n.x;CRIT.mouse.y=n.y}
 // bạn đang đi vòng thì đi tiếp tới một chỗ mới (hay về bàn), đang đứng xem thì đứng xem tiếp
 if(b.mode==='desk'){const n=at(SPOT);b.x=n.x;b.y=n.y}else if(!b.pause)goTo(b,b.mode==='back'?SPOT:nearNode(b,300))
 // tên trộm đang trong văn phòng thì chuồn ra cửa luôn
 if(th.mode!=='away'&&th.mode!=='peek'){th.mode='run';goTo(th,DOOR)}
 // bát còn đầy thì chó vẫn chạy về ăn (bát có thể đã dời chỗ theo bố cục mới)
 if(BOWL_FULL&&BOWL&&CRIT.dog.mode!=='sleep'){CRIT.dog.mode='toeat';goTo(CRIT.dog,nodeAt(BOWL.x+12,BOWL.y))}
}
// Đi theo đường đã tính; k: số nhịp 50ms đã trôi qua. Trả về true khi tới nơi
function move(a,k){let left=a.spd*k*(a.boost?(a.flee?2.2:1.6):1);const sx=a.x,sy=a.y;
 while(left>1e-6&&a.path.length){const n=G.get(a.path[0]);if(!n){a.path=[];break}
  const dx=n.x-a.x,dy=n.y-a.y;
  if(dx){a.dir=Math.sign(dx);if(Math.abs(dx)<=left){left-=Math.abs(dx);a.x=n.x}else{a.x+=a.dir*left;left=0}}
  else if(dy){if(Math.abs(dy)<=left){left-=Math.abs(dy);a.y=n.y}else{a.y+=Math.sign(dy)*left;left=0}}
  if(a.x===n.x&&a.y===n.y)a.path.shift()}
 a.odo+=Math.abs(a.x-sx)+Math.abs(a.y-sy);return !a.path.length}
const say=(a,t,n)=>{a.say=t;a.sayT=n||14};
function think(k){
 const d=CRIT.dog,c=CRIT.cat,m=CRIT.mouse,b=CRIT.boss,th=CRIT.thief;
 [d,c,m,b,th].forEach(a=>{if(a.sayT>0)a.sayT-=k;if(a.jump>0)a.jump-=k});
 // bạn: ngồi bàn một lúc, rồi đi qua vài chỗ ngẫu nhiên, mỗi chỗ đứng nhìn và nói một câu, xong về bàn
 if(b.mode==='desk'){if((b.wait-=k)<=0){b.mode='tour';b.stops=2+Math.floor(Math.random()*3);b.pause=0;goTo(b,nearNode(b,360));setAway();
  if(d.mode==='roam'&&Math.random()<.6){d.mode='follow';d.re=0}}}
 else if(b.pause>0){if((b.pause-=k)<=0){if(b.stops>0)goTo(b,nearNode(b,300));else{b.mode='back';goTo(b,SPOT)}}}
 else if(move(b,k)){
  if(b.mode==='back'){b.mode='desk';b.wait=bossGap();if(d.mode==='follow'){d.mode='roam';d.wait=20}setAway()}
  else{b.stops--;b.pause=50+Math.random()*50;say(b,BOSS_SAY[Math.floor(Math.random()*BOSS_SAY.length)],40)}}
 b.pose=b.path.length?'walk':'stand';
 // chuột: trốn trong lỗ, chui ra chạy một hai vòng rồi về
 if(m.mode==='hide'){if(CHEESE&&m.wait>30)m.wait=30;if((m.wait-=k)<=0){m.hidden=false;
  if(CHEESE){m.mode='cheese';goTo(m,nodeAt(CHEESE.x,CHEESE.y))}else{m.mode='out';m.trips=1+Math.floor(Math.random()*2);goTo(m,randNode())}}}
 else if(move(m,k)){
  if(m.mode==='home'){m.mode='hide';m.hidden=true;m.flee=false;m.wait=160+Math.random()*260;if(c.mode==='chase'){c.mode='guard';c.wait=90+Math.random()*90;goTo(c,GUARD)}}
  else if(m.mode==='cheese'){CHEESE=null;say(m,'Chít! 🧀',30);m.mode='home';m.flee=true;goTo(m,HOLE);if(c.mode==='guard'){c.jump=12;say(c,'!',12)}}
  else if(CHEESE){m.mode='cheese';goTo(m,nodeAt(CHEESE.x,CHEESE.y))}
  else if(m.trips-->0)goTo(m,randNode());else{m.mode='home';goTo(m,HOLE)}}
 // bị bấm (flee) hay mèo sát gót thì chạy nhanh hơn
 m.boost=!m.hidden&&(m.flee||c.mode==='chase'&&dist(m,c)<16);
 if(m.boost&&m.sayT<=0)say(m,'Chít!',12);
 // mèo: đang nhảy lên, xuống bàn thì bay theo đường cong; đang nằm trên bàn thì kệ chuột
 const onDesk=c.hop||c.mode==='todesk'||c.mode==='ondesk';
 if(c.hop){const h=c.hop;h.t=Math.min(1,h.t+k/10);c.x=h.x0+(h.x1-h.x0)*h.t;c.y=h.y0+(h.y1-h.y0)*h.t-Math.sin(h.t*Math.PI)*16;if(h.t>=1){c.hop=null;c.x=h.x1;c.y=h.y1}}
 else if(c.mode==='todesk'){c.spd=2.4;if(move(c,k)){const p=c.desk;c.dir=p.x+14>c.x?1:-1;c.hop={x0:c.x,y0:c.y,x1:p.x+14,y1:p.kbY,t:0};c.mode='ondesk';c.wait=170+Math.random()*90;catDesk(p.id)}}
 else if(c.mode==='purr'){if((c.wait-=k)<=0){c.mode='roam';c.wait=20}}
 else if(c.mode==='ondesk'){if((c.wait-=k)<=0){const n=G.get(nodeAt(c.x,c.desk.foot));c.hop={x0:c.x,y0:c.y,x1:n.x,y1:n.y,t:0};c.mode='roam';c.wait=30;catDesk('')}}
 // mèo: thấy chuột thì rượt (đang ngủ thì thỉnh thoảng mới tỉnh)
 else if(!m.hidden&&c.mode!=='chase'&&c.mode!=='flee'&&(c.mode!=='nap'||Math.random()<.008*k)){c.mode='chase';c.re=0;say(c,'Meo!')}
 if(onDesk||c.mode==='purr'){}
 else if(c.mode==='chase'){c.spd=2.1;if((c.re-=k)<=0){c.re=6;goTo(c,nodeAt(m.x,m.y))}move(c,k)}
 else if(c.mode==='guard'){c.spd=1.5;if(move(c,k)){c.dir=HOLE_X<c.x?-1:1;if((c.wait-=k)<=0){c.mode='roam';c.wait=10}}}
 else if(c.mode==='flee'){c.spd=3;if(move(c,k)){c.mode='roam';c.wait=30}}
 else if(c.mode==='nap'){if((c.wait-=k)<=0){c.mode='roam';c.wait=0}}
 else{c.spd=1.3;if(c.path.length){c.yarn=0;move(c,k)}
  else if(c.yarn>0){c.yarn-=k;if(Math.random()<.03*k)c.dir=-c.dir}
  else if(Math.random()<.003*k)c.yarn=110;
  else if((c.wait-=k)<=0){if(Math.random()<.3){c.mode='nap';c.wait=220+Math.random()*260}else{goTo(c,randNode());c.wait=25+Math.random()*90}}}
 c.pose=c.hop?'walk':c.mode==='nap'||c.mode==='ondesk'?'sleep':c.path.length?'walk':'sit';
 // chó: đi dạo, ra ngồi cạnh bàn bạn, hay về ổ ngủ
 if(d.mode!=='follow')d.spd=1.5;
 if(d.mode==='follow'){if(b.mode==='desk'){d.mode='roam';d.wait=20}
  else{d.spd=1.9;if((d.re-=k)<=0){d.re=8;if(dist(d,b)>16)goTo(d,nodeAt(b.x,b.y));else d.path=[]}move(d,k)}}
 else if(d.mode==='sleep'){if((d.wait-=k)<=0){d.mode='roam';d.wait=0}}
 else if(d.mode==='bed'){if(move(d,k)){d.mode='sleep';d.wait=260+Math.random()*320}}
 // bị bấm: chạy tới người gần nhất rồi sủa vòng quanh, người đó giật mình; không có ai gần thì chạy nhanh ra chỗ xa
 else if(d.mode==='hunt'){d.spd=2.8;if(move(d,k)){d.mode='bark';d.wait=70;say(d,'Gâu gâu!',40);startle(d.tgt);
  // chạy qua lại giữa chỗ đứng và một điểm cách vài bước, vừa chạy vừa sủa
  d.home=nodeAt(d.x,d.y);let n=d.home;for(let i=0;i<4;i++){const nb=G.get(n).nb;n=nb[Math.floor(Math.random()*nb.length)]}d.alt=n}}
 else if(d.mode==='bark'){d.spd=2.2;if(!d.path.length)goTo(d,nodeAt(d.x,d.y)===d.home?d.alt:d.home);move(d,k);
  if(d.sayT<=0)say(d,'Gâu gâu!',20);if((d.wait-=k)<=0){d.mode='roam';d.wait=30;d.path=[]}}
 else if(d.mode==='zoom'){d.spd=3.6;if(move(d,k)){d.mode='roam';d.wait=20}}
 // bát đầy: chạy về ăn rồi vẫy đuôi; bấm liền 3 lần: lăn một vòng
 else if(d.mode==='toeat'){d.spd=2.6;if(move(d,k)){d.mode='eat';d.wait=80;if(BOWL)d.dir=BOWL.x<d.x?-1:1;say(d,'Măm măm…',60)}}
 else if(d.mode==='eat'){if((d.wait-=k)<=0){BOWL_FULL=false;setAway();d.mode='roam';d.wait=40;say(d,'Gâu! 😋',30)}}
 else if(d.mode==='trick'){if((d.wait-=k)<=0){d.mode='roam';d.wait=30}}
 // thấy trộm: đuổi theo sủa ầm ĩ tới khi nó ra khỏi cửa
 else if(d.mode==='chaseThief'){d.spd=3;if((d.re-=k)<=0){d.re=6;if(th.mode==='away'||th.mode==='peek'){d.mode='roam';d.wait=20}else goTo(d,nodeAt(th.x,th.y))}move(d,k);if(d.sayT<=0)say(d,'Gâu!',12)}
 else if(d.path.length)move(d,k);
 else if((d.wait-=k)<=0){const r=Math.random();
  if(r<.15){d.mode='bed';goTo(d,BED)}else if(r<.3){goTo(d,SPOT);d.wait=60+Math.random()*80}else{goTo(d,randNode());d.wait=20+Math.random()*70}}
 d.pose=d.mode==='sleep'?'sleep':d.path.length?'walk':'sit';
 // chó đi sát mèo: mèo giật mình nhảy lên rồi chạy đi; chó thấy chuột thì sủa
 if(d.pose==='walk'&&!onDesk&&!c.hop&&c.mode!=='flee'&&c.jump<=0&&dist(d,c)<14){c.jump=12;say(c,'!',12);say(d,'Gâu!');c.mode='flee';goTo(c,farNode(c))}
 if(!m.hidden&&d.pose!=='sleep'&&d.sayT<=0&&dist(d,m)<18)say(d,'Gâu!');
 // tên trộm: thỉnh thoảng thò đầu nhìn qua cửa sổ; có lúc lẻn qua cửa vào lấy bánh trên một bàn rồi chuồn.
 // Chó đang thức mà thấy (trong tầm 220) thì đuổi, trộm bỏ chạy
 if(th.mode==='away'){th.counted=false;if((th.wait-=k)<=0){th.mode='peek';th.wait=110}}
 else if(th.mode==='peek'){if(th.wait>=80&&th.wait-k<80)say(th,pick(['Hehe…','Có ai không?','👀']),40);
  if((th.wait-=k)<=0){const desks=[...PLACES].filter(([,p])=>p.zone==='desk');
   if(desks.length&&!th.scared&&Math.random()<.55){const [id,p]=pick(desks),n=G.get(DOOR);th.x=n.x;th.y=n.y;th.tgt={id,...p};th.mode='sneak';goTo(th,nodeAt(p.x,p.foot));say(th,'Suỵt…',40)}
   else{th.mode='away';th.scared=false;th.wait=thiefGap()}}}
 else if(th.mode==='sneak'){th.spd=1.3;if(move(th,k)){th.mode='grab';th.wait=50;say(th,'Hehe 🍩',40);react(th.tgt.id,'Ơ, bánh của tôi!',2600,700)}}
 else if(th.mode==='grab'){if((th.wait-=k)<=0){th.loot=true;th.mode='leave';goTo(th,DOOR)}}
 else if(th.mode==='leave'||th.mode==='run'){th.spd=th.mode==='run'?3.2:1.5;if(move(th,k)){th.mode='away';th.loot=false;th.wait=thiefGap();if(d.mode==='chaseThief'){d.mode='roam';d.wait=20}}}
 th.pose=th.path.length?'walk':'stand';
 if((th.mode==='sneak'||th.mode==='grab'||th.mode==='leave')&&d.mode!=='sleep'&&d.mode!=='bed'&&dist(d,th)<180){
  d.mode='chaseThief';d.re=0;say(d,'Gâu gâu!',40);th.mode='run';say(th,'Chuồn thôi!',40);goTo(th,DOOR)}
}
/* hình con vật: gốc toạ độ ở giữa chân, mặt quay sang phải */
function dogArt(pose,fr,wag){const c='#c98d52',d='#8a5a30',l='#f3dcb8';
 const head=(x,y)=>C(x,y,5,c,K(.9))+E(x+4,y+1.5,3.2,2.3,l,K(.6))+C(x+6.8,y+.7,1,OL)+C(x+1.2,y-1.4,.9,OL)+P('M'+(x-3)+' '+(y-4)+' q-3.5 2 -2 8 q2.5 -1 3 -6z',d,K(.6));
 if(pose==='sleep')return LN('M-10 -3 q-4 3 1 4',c,2.4)+E(0,-4.6,11,4.8,c,K(.9))+E(-2,-2.6,6,1.6,l)+C(8,-4.6,4.6,c,K(.9))+P('M5.5 -8 q-3 1 -2 6 q2 -1 3 -4z',d,K(.6))
  +E(11.4,-3.3,2.6,1.9,l,K(.6))+C(13.7,-3.7,.9,OL)+LN('M7.6 -5.4 q1 .9 2 0',OL,.7)+T(6,-13,7,'#8a7a6a','z','middle').replace('<text','<text class="zzz"');
 if(pose==='sit')return LN('M-6 -2 q-5 '+(wag?-3:1)+' -8 '+(wag?-6:-3),c,2.4)+E(-2,-3,6,3,c,K(.8))+E(0,-9,6,7,c,K(.9))+E(2,-8,3,4,l)
  +RR(2,-6,3,6,1.4,c,K(.6))+RR(5,-6,3,6,1.4,c,K(.6))+head(4,-17)+RR(1,-12.5,6,2,1,'#d64545')+C(4,-10.2,1,'#f2c14e');
 const o=fr?1.6:-1.6;
 return LN('M-9 -9 q-5 '+(wag?-4:-2)+' -4 -9',c,2.4)+RR(-8-o,-6,3,6,1.4,d,K(.6))+RR(4+o,-6,3,6,1.4,d,K(.6))
  +E(0,-9,10,5,c,K(.9))+E(1,-6.6,7,1.8,l)+RR(-6+o,-6,3,6,1.4,c,K(.6))+RR(6-o,-6,3,6,1.4,c,K(.6))+head(10,-14)+RR(6,-10.6,5,2,1,'#d64545')+C(8.5,-8.4,1,'#f2c14e')}
function catArt(pose,fr,jump){const c='#8d96a8',d='#5d6576',w='#eef1f6';
 const head=(x,y)=>P('M'+(x-3)+' '+(y-2.5)+' l.6 -5 l3.2 3z',c,K(.6))+P('M'+(x+1.6)+' '+(y-3.6)+' l2.4 -3.8 l1 4.6z',c,K(.6))+C(x,y,4.3,c,K(.8))
  +E(x+2.8,y+1.2,1.9,1.3,w)+C(x+1.6,y-.6,jump?1.2:.9,jump?'#ffffff':'#2b2b2b',jump?K(.5):'')+C(x+4.3,y+.6,.6,'#f3a3a3')+LN('M'+(x+3)+' '+(y+1.2)+' l3.2 -.6 M'+(x+3)+' '+(y+1.8)+' l3.2 .7',d,.4);
 if(pose==='sleep')return LN('M-7 -1.5 q2 3 10 2',d,1.8)+E(0,-3.6,7.5,3.6,c,K(.8))+LN('M-3 -6.6 l.8 2 M0 -7 l.4 2 M3 -6.8 l0 2',d,.7)+C(5,-4,3.3,c,K(.7))
  +P('M3 -6 l.6 -3 l2 2z',c,K(.5))+P('M6 -6.6 l1.8 -2.4 l.6 3z',c,K(.5))+LN('M5 -4 q.8 .7 1.6 0',OL,.6)+'<text class="zzz" x="2" y="-11" font-size="6" fill="#8a7a6a" text-anchor="middle">z</text>';
 if(pose==='sit')return LN('M-3 -1 q-7 0 -5 -7',c,2)+E(0,-6,5,6,c,K(.8))+E(2,-5,2.4,4,w)+RR(1,-4,2.2,4,1,c,K(.5))+RR(3.6,-4,2.2,4,1,c,K(.5))+head(2,-13.5);
 const o=fr?1.2:-1.2;
 return LN('M-7 -7 q-6 -1 -6 '+(fr?-9:-8),c,2)+RR(-6-o,-4,2,4,1,d)+RR(4+o,-4,2,4,1,d)+E(0,-6.5,8,3.6,c,K(.8))
  +LN('M-3 -9.6 l1 2.4 M0 -10 l.5 2.4 M3 -9.8 l0 2.3',d,.8)+RR(-5+o,-4,2,4,1,c,K(.5))+RR(5-o,-4,2,4,1,c,K(.5))+head(8,-10)}
function mouseArt(fr){const c='#a5978a';
 return LN('M-4 -2 q-4 -2.4 -7 0',' #d8b4a8',.8)+C(-2+(fr?1:0),-.4,.8,c)+C(2-(fr?1:0),-.4,.8,c)+E(0,-2.6,4.2,2.6,c,K(.6))+C(2.4,-4.6,1.6,'#f3b3b3',K(.4))
  +E(4.2,-2.4,1.9,1.6,c)+C(6.1,-2.6,.55,'#f3a3a3')+C(4.4,-3,.45,OL)}
// Tên trộm kiểu hoạt hình: mũ len, mặt nạ đen, áo sọc, túi bị sau lưng; loot: cầm bánh donut
const THIEF_L={hair:'#1f1a17',skin:'#e8b585',style:'short',pants:'#2d2d3a'};
function thiefBody(cx,y,loot){
 const hat=HATS;HATS=false; // tên trộm đội mũ len, không đội mũ Noel
 let s=C(cx-12,y+19,6,'#c9a46a',K(.8))+LN('M'+(cx-15)+' '+(y+14)+' l5 0','#8a6a3a',1.2)+standFront(cx,y,THIEF_L,'thief','#3b3b4a','');HATS=hat;
 s+=R(cx-9,y+16.5,18,1.8,'rgba(255,255,255,.6)')+R(cx-9,y+21,18,1.8,'rgba(255,255,255,.6)');
 s+=P('M'+(cx-7.9)+' '+(y+5)+' C'+(cx-8.6)+' '+(y-6)+' '+(cx+8.6)+' '+(y-6)+' '+(cx+7.9)+' '+(y+5)+'Z','#22222c',K(.8))+RR(cx-8.3,y+2.6,16.6,3,1.5,'#3b3b4a',K(.6))+C(cx,y-4,1.8,'#3b3b4a',K(.5));
 s+=RR(cx-7.2,y+5.8,14.4,3.8,1.9,'#111111')+C(cx-2.8,y+7.7,1.15,'#ffffff')+C(cx+2.8,y+7.7,1.15,'#ffffff')+C(cx-2.6,y+7.8,.5,'#111')+C(cx+3,y+7.8,.5,'#111');
 if(loot)s+=C(cx+12.5,y+23.5,3.6,'#d9935a',K(.6))+C(cx+12.5,y+23,2.7,'#f08fb0')+C(cx+12.5,y+23.5,1.2,'#f5e7d6');
 return s}
function critSay(y,t){const w=t.length*4.4+8;return RR(-w/2,y,w,11,3,'#ffffff',K(.9))+P('M-2 '+(y+10.4)+' l2 3 l2 -3z','#ffffff')+T(0,y+8,7,'#3b2a20',t)}
function drawCrit(){
 const svg=$('#pets');if(!svg||!CRIT.dog)return;
 const t=performance.now();
 ['dog','cat','mouse','boss','thief'].forEach(n=>{const a=CRIT[n];let g=svg.querySelector('[data-c="'+n+'"]');
  if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('data-c',n);g.setAttribute('class','crit');svg.appendChild(g);g.addEventListener('pointerdown',()=>poke(n))}
  if(n==='thief'){
   const talk=a.sayT>0?a.say:'';
   if(a.mode==='away'){if(g._k!=='away'){g._k='away';g.innerHTML='';g.removeAttribute('transform')}return}
   if(a.mode==='peek'){
    // thò đầu sau ô kính cửa sổ (cắt theo khung kính), nhô lên, ngó qua lại rồi thụt xuống; song cửa vẽ đè lên
    const up=Math.max(0,Math.min(1,(110-a.wait)/12,a.wait/12)),px=Math.round(192+Math.sin(t/650)*18),py=Math.round(34+(1-up)*26);
    const key='peek'+px+'|'+py+'|'+talk;if(g._k===key)return;g._k=key;g.removeAttribute('transform');
    g.innerHTML='<defs><clipPath id="winclip"><rect x="155" y="21" width="74" height="40"/></clipPath></defs>'
     +'<g clip-path="url(#winclip)"><g transform="translate('+px+','+py+')">'+R(-10,-2,20,30,'transparent')+thiefBody(0,0,false)+'</g></g>'
     +R(190.5,20,3,44,'#f4efe6')+R(154,39.5,76,3,'#f4efe6')+(talk&&up>.8?'<g transform="translate('+px+','+(py-16)+')">'+critSay(0,talk)+'</g>':'');
    return}
   const key=[a.mode,a.pose,talk,a.loot].join('|');
   g.setAttribute('transform','translate('+a.x.toFixed(1)+','+a.y.toFixed(1)+')');
   if(g._k===key)return;g._k=key;
   g.innerHTML=R(-13,-40,26,41,'transparent')+'<g class="'+(a.pose==='walk'?'walker':'')+'">'+thiefBody(0,-38,a.loot)+'</g>'+(talk?critSay(-54,talk):'');
   return}
  if(n==='boss'){
   // bạn đi một vòng: người đứng thẳng (chân bước khi đi), bong bóng việc chờ bạn đi theo trên đầu
   const out=a.mode!=='desk',talk=a.sayT>0?a.say:'',key=[out,a.pose,talk,NEED_N].join('|');
   g.setAttribute('transform','translate('+a.x.toFixed(1)+','+a.y.toFixed(1)+')');
   if(g._k===key)return;g._k=key;
   if(!out){g.innerHTML='';return}
   g.innerHTML=R(-13,-40,26,41,'transparent')+'<g class="'+(a.pose==='walk'?'walker':'')+'">'+standFront(0,-38,BOSS_L,'boss','#2f6fe0','')+'</g>'
    +(NEED_N?bubble(0,-57,'!'+NEED_N,'bad'):'')+(talk?critSay(NEED_N?-71:-53,talk):'');
   return}
  const hide=n==='mouse'&&a.hidden,fr=Math.floor(a.odo/5)%2,wag=a.pose==='sit'&&n==='dog'?Math.floor(t/180)%2:0;
  const roll=n==='dog'&&a.mode==='trick'?Math.round((1-a.wait/40)*24)*15:0,yarn=n==='cat'&&a.yarn>0&&a.pose==='sit'?Math.floor(t/120):-1;
  const talk=a.sayT>0?a.say:'',key=[a.pose,fr,a.dir,talk,a.jump>0,hide,wag,roll,yarn].join('|');
  const lift=a.jump>0?-Math.sin(Math.max(0,Math.min(1,(12-a.jump)/12))*Math.PI)*9:0;
  g.setAttribute('transform','translate('+a.x.toFixed(1)+','+(a.y+lift).toFixed(1)+')');
  if(g._k===key)return;g._k=key;
  if(hide){g.innerHTML='';return}
  let art=n==='dog'?dogArt(a.pose,fr,wag):n==='cat'?catArt(a.pose,fr,a.jump>0):mouseArt(fr);
  if(roll)art='<g transform="rotate('+roll+' 0 -8)">'+art+'</g>';
  if(yarn>=0){const yx=11+Math.sin(t/180)*4;art+=LN('M5 -3 Q'+(yx-3)+' 0 '+yx+' -3','#e0457b',.6)+C(yx,-3.4,3.4,'#e0457b',K(.5))+LN('M'+(yx-2.4)+' -5 q2.4 1.6 4.8 0 M'+(yx-2.6)+' -2.6 q2.6 1.4 5.2 0','#b8325f',.5)}
  const top=n==='dog'?(a.pose==='sit'?-36:a.pose==='sleep'?-24:-32):n==='cat'?(a.pose==='sit'?-32:-27):-20;
  g.innerHTML=R(-12,n==='mouse'?-8:-20,24,n==='mouse'?9:21,'transparent')+'<g transform="scale('+a.dir+',1)">'+art+'</g>'+(talk?critSay(top,talk):'');
 });
 // miếng phô mai trước hang chuột
 let ch=svg.querySelector('#cheese');if(!ch){ch=document.createElementNS('http://www.w3.org/2000/svg','g');ch.id='cheese';svg.insertBefore(ch,svg.firstChild)}
 const chk=CHEESE?CHEESE.x+','+CHEESE.y:'';if(ch._k!==chk){ch._k=chk;ch.innerHTML=CHEESE?P('M'+(CHEESE.x-6)+' '+CHEESE.y+' l12 0 l-2 -7z','#ffd23f',K(.6))+C(CHEESE.x-2,CHEESE.y-2,.9,'#e0a12b')+C(CHEESE.x+2.5,CHEESE.y-1.5,.8,'#e0a12b'):''}
 // bong bóng phản ứng của người (giật mình, reo hò, bị mèo chiếm bàn), vẽ trên cùng
 const now=Date.now();REACT=REACT.filter(r=>r.until>now);
 const vis=REACT.filter(r=>r.from<=now&&PLACES.has(r.id)),rk=vis.map(r=>r.id+r.txt+r.from).join('|');
 let rg=svg.querySelector('#react');if(!rg){rg=document.createElementNS('http://www.w3.org/2000/svg','g');rg.id='react';svg.appendChild(rg)}
 if(rg._k!==rk){rg._k=rk;rg.innerHTML=vis.map(r=>{const p=PLACES.get(r.id);return '<g transform="translate('+p.x+','+p.say+')">'+critSay(0,r.txt)+'</g>'}).join('')}
}
/* ---------- phản ứng của người: bong bóng chữ, giật mình, reo hò ---------- */
// REACT: bong bóng chữ hiện trên đầu một agent (theo chỗ của họ ở lần vẽ gần nhất) từ lúc from tới until.
// STARTLE, CHEER: agent đang giật mình (nảy lên một cái), đang reo (nhún liên tục); CATDESK: agent đang bị mèo nằm cạnh bàn phím
let REACT=[],CATDESK='';
const pick=a=>a[Math.floor(Math.random()*a.length)];
function react(id,txt,ms,delay){const now=Date.now(),from=now+(delay||0);REACT.push({id,txt,from,until:from+(ms||2000)})}
// Thêm lớp CSS cho mọi chỗ ngồi của agent ngay (không chờ lần vẽ 3 giây), và ghi nhớ cho các lần vẽ sau tới khi hết hạn
function markAg(map,cls,id,ms){const until=Date.now()+ms;map.set(id,until);
 document.querySelectorAll('#office .ag').forEach(g=>{if(g.dataset.id===id){g.classList.remove(cls);void g.getBoundingClientRect();g.classList.add(cls)}});
 setTimeout(()=>{if((map.get(id)||0)<=Date.now())document.querySelectorAll('#office .ag.'+cls).forEach(g=>{if(g.dataset.id===id)g.classList.remove(cls)})},ms+50)}
function startle(p){if(!p)return;
 if(p.id==='boss'){say(CRIT.boss,pick(['Á!','Ơ kìa!','Hú hồn!']),30);return}
 react(p.id,pick(['Á!','Ơ!','Hú hồn!','Gì thế?']),1800);markAg(STARTLE,'startle',p.id,950)}
function catDesk(id){const old=CATDESK;CATDESK=id;
 document.querySelectorAll('#office .ag').forEach(g=>{if(g.dataset.id===old)g.classList.remove('catted');if(id&&g.dataset.id===id)g.classList.add('catted')});
 if(id)react(id,pick(['Ơ kìa mèo!','Mèo ơi…','Gõ sao giờ?']),2600,500)}
// Người gần con vật a nhất (tính tới chỗ chân họ trên lối đi), trong phạm vi max; bạn đang đi vòng cũng tính
// min: bỏ qua người đứng quá sát (để con vật phải chạy một đoạn mới tới)
function nearestPerson(a,max,deskOnly,min){let best=null,bd=max;min=min||0;
 PLACES.forEach((p,id)=>{if(deskOnly&&p.zone!=='desk')return;const e=Math.abs(p.x-a.x)+Math.abs(p.foot-a.y);if(e>=min&&e<bd){bd=e;best={id,...p}}});
 const b=CRIT.boss;if(!deskOnly&&b&&b.mode!=='desk'){const e=dist(a,b);if(e>=min&&e<bd)best={id:'boss',x:b.x,y:b.y,foot:b.y}}
 return best}
// Bấm vào con vật. Chó: sủa rồi đuổi người gần nhất (không có ai gần thì chạy nhanh ra chỗ xa).
// Mèo: kêu rồi nhảy lên bàn gần nhất, nằm cạnh bàn phím một lúc (người ngồi đó ngừng gõ). Chuột: chạy thục mạng về hang.
function poke(n){const a=CRIT[n];if(!a)return;
 const combo=()=>{a.clicks=(a.clicks||[]).filter(x=>Date.now()-x<1500);a.clicks.push(Date.now());if(a.clicks.length<3||!MOTION_OK)return false;a.clicks=[];return true};
 if(n==='dog'&&combo()){a.mode='trick';a.wait=40;a.path=[];say(a,pick(['🐾 Lăn nè!','Gâu! Xem nè!','Đưa chân nè 🐾']),36);drawCrit();return}
 if(n==='cat'&&combo()){if(a.mode==='ondesk'||a.mode==='todesk')catDesk('');a.hop=null;a.mode='purr';a.wait=70;a.path=[];say(a,'Grừ grừ ❤',50);
  fx([0,1,2,3,4].map(i=>'<g class="heart" style="animation-delay:'+(i*.18).toFixed(2)+'s">'+T(Math.round(a.x-8+i*4),Math.round(a.y-16),8,'#e0457b','❤')+'</g>').join(''),2200);drawCrit();return}
 if(n==='dog'){say(a,'Gâu!',16);
  if(MOTION_OK){const tg=nearestPerson(a,640,false,60);if(tg){a.tgt=tg;a.mode='hunt';goTo(a,nodeAt(tg.x,tg.foot))}
   if(!tg||!a.path.length){a.mode='zoom';goTo(a,nearNode(a,260))}}
  else if(a.mode==='sleep'){a.mode='roam';a.wait=12}}
 else if(n==='cat'){say(a,'Meo!',16);
  if(MOTION_OK&&!a.hop&&a.mode!=='ondesk'&&a.mode!=='todesk'){const p=nearestPerson(a,480,true);
   if(p){a.desk=p;a.mode='todesk';goTo(a,nodeAt(p.x,p.foot))}else{a.mode='flee';goTo(a,farNode(a))}}
  else if(a.mode==='nap'){a.mode='roam';a.wait=12}}
 else if(n==='thief'){if(a.mode==='peek'){say(a,'Ối!',16);a.wait=Math.min(a.wait,12);a.scared=true}
  else if(a.mode!=='away'&&a.mode!=='run'){say(a,'Á! Bị lộ rồi!',40);a.loot=false;a.mode='run';goTo(a,DOOR)}
  if(a.mode!=='away'&&!a.counted){a.counted=true;const nn=thiefCount(true);news('Bạn đuổi tên trộm (lần '+nn+' hôm nay)');keepScroll(build)}}
 else if(n==='boss'){if(NEED_N)$('#needBox').scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'start'});else say(a,'Chào!',20)}
 else if(!a.hidden){say(a,'Chít!',16);if(MOTION_OK){a.mode='home';a.flee=true;goTo(a,HOLE)}}
 drawCrit()}
/* ---------- ăn mừng ---------- */
const CHEERS=['Yeah!','Xong rồi!','🎉','Tuyệt!','Hú hú!','Đỉnh!','Hoan hô!'];
// Pháo giấy rơi ở (x,y) trong lớp #pets, tự xoá sau 3 giây
function burst(x,y){if(!MOTION_OK)return;const fx=$('#pets');if(!fx)return;
 const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.innerHTML=confetti(x,y,0);fx.appendChild(g);setTimeout(()=>g.remove(),3000)}
// Một việc (T-xx) vừa kiểm tra đạt hay xong: người trong tính năng đó reo, pháo giấy trên chỗ người làm
function smallParty(f,it){const ids=f.members.filter(id=>PLACES.has(id));
 ids.forEach((id,i)=>{react(id,pick(CHEERS),3200,i*160);markAg(CHEER,'cheer',id,3000)});
 const p=PLACES.get(it.assignee)||PLACES.get(ids[0]);if(p)burst(p.x,p.say-6)}
// Một tính năng vừa xong: pháo hoa toàn màn hình, cả văn phòng reo, chó mèo cũng góp vui
function bigParty(f){
 [...PLACES.keys()].forEach((id,i)=>{react(id,pick(CHEERS),4500,(i%12)*140);markAg(CHEER,'cheer',id,4200)});
 if(CRIT.dog){say(CRIT.boss,'Tuyệt vời!',60);say(CRIT.dog,'Gâu gâu!',40);say(CRIT.cat,'Meo meo!',40)}
 fireworks(f.id+' xong!',f.title)}
// Pháo hoa trên một canvas phủ toàn màn hình (không chặn chuột), chừng 6 giây; bấm bất kỳ đâu thì tắt
function fireworks(head,sub){
 const tx=el('div','fwText');tx.append(el('div',null,'🎉 '+head));if(sub)tx.append(el('div','fwSub',sub));document.body.append(tx);
 let cv=null;const kill=()=>{tx.remove();if(cv)cv.remove();document.removeEventListener('pointerdown',kill)};
 document.addEventListener('pointerdown',kill);setTimeout(()=>tx.remove(),4800);
 if(!MOTION_OK)return;
 cv=document.createElement('canvas');cv.className='fw';document.body.append(cv);
 const ctx=cv.getContext('2d'),dpr=window.devicePixelRatio||1,Wd=innerWidth,Hd=innerHeight;
 cv.width=Wd*dpr;cv.height=Hd*dpr;ctx.scale(dpr,dpr);
 const cols=['#ff5d5d','#ffd23f','#5fe08a','#5aa9ff','#c58bff','#ff9f43','#ffffff'];
 let rockets=[],parts=[],t0=0,last=0,nextR=0;
 function boom(r){const n=60+Math.floor(Math.random()*30),c2=pick(cols);
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2,v=2+Math.random()*4;parts.push({x:r.x,y:r.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1,c:i%3?r.c:c2})}}
 function frame(t){if(!cv.isConnected)return;if(!t0){t0=last=t}const dt=Math.min(3,(t-last)/16.7),e=t-t0;last=t;
  ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(0,0,Wd,Hd);ctx.globalCompositeOperation='lighter';
  if(e<4300&&e>=nextR){nextR=e+220+Math.random()*260;rockets.push({x:Wd*(.12+Math.random()*.76),y:Hd,vx:(Math.random()-.5)*1.5,vy:-Math.sqrt(.5*Hd*(.45+Math.random()*.35)),c:pick(cols)})}
  rockets=rockets.filter(r=>{r.x+=r.vx*dt;r.y+=r.vy*dt;r.vy+=.25*dt;ctx.fillStyle=r.c;ctx.fillRect(r.x-1.5,r.y-1,3,7);if(r.vy>-1.2){boom(r);return false}return true});
  parts=parts.filter(p=>{p.vx*=.985;p.vy=p.vy*.985+.07*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=.0125*dt;
   if(p.life<=0)return false;ctx.globalAlpha=p.life;ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(p.x,p.y,2.2,0,6.283);ctx.fill();return true});
  ctx.globalAlpha=1;
  if(e>6500||(e>4300&&!rockets.length&&!parts.length)){kill();return}
  requestAnimationFrame(frame)}
 requestAnimationFrame(frame)}
/* ---------- bấm vào đồ vật ---------- */
function objAct(act,k,g){const pt=svgPt(g),[kx,ky]=String(k||'').split(',').map(Number);
 switch(act){
  case 'fish':feedFish(kx,ky);break;
  case 'coffee':brew(kx);break;
  case 'vend':vend(kx,ky);break;
  case 'rocket':rocket();break;
  case 'window':WEATHER=WEATHERS[(WEATHERS.indexOf(WEATHER)+1)%WEATHERS.length];store.set('weather',WEATHER);keepScroll(build);fxSay(pt.x,Math.max(4,pt.y-14),WEATHER_NAME[WEATHER]);break;
  case 'lamp':if(LAMP_OFF.has(k))LAMP_OFF.delete(k);else LAMP_OFF.add(k);keepScroll(build);break;
  case 'plant':g.classList.remove('sway');void g.getBoundingClientRect();g.classList.add('sway');
   if(!BLOOM.has(k)&&Math.random()<.4){BLOOM.add(k);setTimeout(()=>keepScroll(build),700);fxSay(pt.x,pt.y-14,'🌸 Nở hoa!')}break;
  case 'tv':TV_CH=(TV_CH+1)%3;keepScroll(build);break;
  case 'clock':{const w=S.watch||{state:'never'},sec=Math.round((Date.now()-(w.at||0))/1000);
   fxSay(pt.x,Math.max(4,pt.y-14),w.state==='running'?'watch.sh quét '+(sec<60?sec+' giây':Math.round(sec/60)+' phút')+' trước':w.state==='dead'?'watch.sh dừng từ '+hh(w.at):'watch.sh không chạy',3000);break}
  case 'board':openFeature(k);break;
  case 'bowl':fillBowl(pt);break;
  case 'cheese':putCheese(pt);break;
  case 'game':if(!startGame(k))fxSay(pt.x,pt.y-16,PLAY?'Đang có người chơi rồi':'Cần ít nhất 2 người rảnh');break;
 }}
// Bể cá: rắc thức ăn, hai con cá bơi lên đớp
function feedFish(x,b){if(isNaN(x))return;let s='';
 for(let i=0;i<9;i++)s+='<g class="flake" style="animation-delay:'+(i*.12).toFixed(2)+'s">'+R(Math.round(x+10+Math.random()*56),b-57,1.8,1.8,'#c98d52')+'</g>';
 fx(s+'<g class="fishup">'+fish(x+30,b-32,'#f28c28')+'</g><g class="fishup f2">'+fish(x+50,b-28,'#9a5fd6')+'</g>',3400);fxSay(x+38,b-80,'Măm măm! 🐟')}
// Máy pha cà phê: bốc hơi, rồi một người rảnh đi tới lấy cốc
function brew(x){if(isNaN(x))return;fx('<g class="steam">'+RR(x+11,60,1.4,5,.7,'rgba(255,255,255,.9)')+RR(x+14,58,1.4,5,.7,'rgba(255,255,255,.8)')+'</g>',3200);
 fxSay(x+13,34,'Đang pha… ☕',1600);setTimeout(()=>fxSay(x+13,34,'Xong! ☕',1800),1700);
 const idle=[...PLACES].filter(([id,p])=>p.zone==='cooler'&&!((HIDE.get(id)||0)>Date.now()));
 if(idle.length){const id=pick(idle)[0];trip(id,x+14,80,1800,()=>fxSay(x+14,46,pick(['Thơm quá ☕','Cà phê đây rồi!','Cảm ơn nhé!']),1800))}}
// Máy bán nước: một lon rơi xuống khay
function vend(x,b){if(isNaN(x))return;fx('<g class="candrop">'+RR(x+14,b-34,5,8,1.5,pick(['#f2c14e','#4fa35a','#3f7ee0','#e05555']),K(.4))+'</g>',1600);fxSay(x+20,b-68,'Cạch! 🥤',1800)}
// Poster SHIP IT: tên lửa phóng vụt ra khỏi màn hình, để lại khói
function rocket(){fxSay(577,2,'🚀 Ship it!',2200);if(!MOTION_OK)return;
 const r=fx('<g class="rk">'+P('M0 -9 q5 5 3.5 14 l-7 0 q-1.5 -9 3.5 -14z','#f4f1ea',K(.6))+C(0,-2,1.8,'#8fd3f4',K(.4))+P('M-3.5 3 l-3 5 l3 -1z','#e05555',K(.4))+P('M3.5 3 l3 5 l-3 -1z','#e05555',K(.4))
  +'<g class="flame">'+P('M-2 5 l2 6 l2 -6z','#f2a03b')+'</g></g>',2400);if(!r)return;
 const x0=577,y0=34,x1=OW+80,y1=-140,dur=1700;
 r.animate([{transform:'translate('+x0+'px,'+y0+'px) rotate(0deg)'},{transform:'translate('+(x0+40)+'px,'+(y0-40)+'px) rotate(30deg)'},{transform:'translate('+x1+'px,'+y1+'px) rotate(55deg)'}],{duration:dur,easing:'ease-in',fill:'forwards'});
 for(let i=1;i<9;i++)setTimeout(()=>{const t=i/9,x=x0+(x1-x0)*t*t,y=y0+(y1-y0)*t*t;fx('<g class="puff">'+C(Math.round(x),Math.round(y+8),3,'rgba(230,230,230,.8)')+'</g>',1100)},i*dur/10)}
// Bảng trắng: bấm vào một tính năng thì mở danh sách file của nó
function openFeature(dir){if(dir)OPEN.set('feat:'+dir,true);render();
 const d=dir&&[...document.querySelectorAll('#files details')].find(x=>x.dataset.dir===dir);
 (d||$('#filesBox')).scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'center'});if(d){d.classList.add('flash');setTimeout(()=>d.classList.remove('flash'),1600)}}
// Bát ăn: đổ thức ăn, chó chạy về ăn
function fillBowl(pt){if(!BOWL||BOWL_FULL)return;BOWL_FULL=true;keepScroll(build);fxSay(pt.x,pt.y-18,'Chó ơi, ăn cơm! 🦴');
 const d=CRIT.dog;if(d&&MOTION_OK&&G){d.mode='toeat';d.hop=null;goTo(d,nodeAt(BOWL.x+12,BOWL.y))}else setTimeout(()=>{BOWL_FULL=false;keepScroll(build)},8000)}
// Phô mai trước hang chuột: chuột thò ra lấy rồi chạy, mèo đứng rình
function putCheese(pt){if(CHEESE)return;CHEESE={x:HOLE_X+28,y:BASE_Y};fxSay(pt.x,pt.y-16,'🧀 Mồi đây…');
 const m=CRIT.mouse,c=CRIT.cat;if(m&&m.hidden)m.wait=Math.min(m.wait,30);
 if(c&&MOTION_OK&&!c.hop&&c.mode!=='ondesk'&&c.mode!=='todesk'&&c.mode!=='chase'){c.mode='guard';c.wait=220;goTo(c,GUARD);say(c,'Rình… 👀',40)}}
/* ---------- người rảnh rủ nhau ra chơi bi lắc, bóng bàn ---------- */
// PLAY: ván đang chơi {game, ids:[hai người], score, until, next}; lâu lâu tự bắt đầu, hay bấm vào bàn để gọi người ra chơi
let PLAY=null,PLAY_AT=Date.now()+60000,PLAY_TICK=0;
const GAME_NAME={foos:'bi lắc',ping:'bóng bàn'};
function startGame(game){if(PLAY||!WIDE||!GAME_POS[game]||!MOTION_OK)return false;
 const now=Date.now(),ids=[...PLACES].filter(([id,p])=>p.zone==='cooler'&&!((HIDE.get(id)||0)>now)).map(([id])=>id);if(ids.length<2)return false;
 const a=pick(ids),b=pick(ids.filter(x=>x!==a));
 PLAY={game,ids:[a,b],score:[0,0],until:now+(S.demo?20000:30000)+Math.random()*12000,next:now+WALK_MS+2500};
 news(a+' và '+b+' ra chơi '+GAME_NAME[game]);keepScroll(build);return true}
function playTick(){const now=Date.now();
 if(!PLAY){if(WIDE&&MOTION_OK&&now>PLAY_AT){PLAY_AT=now+(S&&S.demo?40000:90000)+Math.random()*90000;const gs=Object.keys(GAME_POS);if(gs.length)startGame(pick(gs))}return}
 if(now>PLAY.until){const w=PLAY.score[0]>=PLAY.score[1]?0:1;react(PLAY.ids[w],'Thắng rồi! 🏆',3000);react(PLAY.ids[1-w],'Ván sau nhé!',2600,400);
  news(PLAY.ids[w]+' thắng '+GAME_NAME[PLAY.game]+' '+Math.max(...PLAY.score)+'-'+Math.min(...PLAY.score));PLAY=null;keepScroll(build);return}
 if(now>PLAY.next){PLAY.next=now+2500+Math.random()*2500;const w=Math.random()<.5?0:1;PLAY.score[w]++;
  react(PLAY.ids[w],pick(['Vàooo!','Ăn rồi!','Hay!','Đỡ nè!']),1800);react(PLAY.ids[1-w],pick(['Ối!','Tiếc quá','Lần sau!']),1800,300);keepScroll(build)}}
// Người ngồi phòng chờ làm gì, cố định theo ID; có việc chờ hay vừa bị đánh thức thì không ngủ
function actOf(a,st){let act=['cup','book','phone','nap'][hashN(a.id)%4];if(act==='nap'&&(st.kind!=='idle'||(WOKE.get(a.id)||0)>Date.now()))act='phone';return act}
/* ---------- nhân vật nói việc thật ---------- */
// Cứ 8–15 giây, một người đang ngồi bàn nói việc mình đang làm (mã và tên việc, hay dòng trạng thái của Master);
// thỉnh thoảng người ở phòng chờ nói chuyện phiếm
const IDLE_SAY=['Cà phê ngon ghê ☕','Chờ việc thôi…','Có ai cần giúp không?','Nghỉ tí đã','Hôm nay ổn áp ghê','Zzz…'];
function jobText(a){const m=(a.sub||a.job||'').match(/(F-\d+)\s+([TB]-\d+)/);
 if(m){const f=S.features.find(x=>x.id===m[1]),it=f&&f.items.find(i=>i.id===m[2]);return m[2]+(it&&it.title?': '+it.title:'')}
 return a.now&&!a.nowWait?a.now:''}
let CHAT_AT=Date.now()+4000;
function chatter(){if(!S||!PLACES.size)return;
 const now=Date.now(),talking=new Set(REACT.filter(r=>r.until>now).map(r=>r.id));
 const busy=S.agents.filter(a=>(PLACES.get(a.id)||{}).zone==='desk'&&!talking.has(a.id)&&jobText(a));
 const idle=[...PLACES.keys()].filter(id=>PLACES.get(id).zone==='cooler'&&!talking.has(id));
 if(busy.length&&(Math.random()<.75||!idle.length)){const a=pick(busy);react(a.id,cut(jobText(a),32),4500)}
 else if(idle.length)react(pick(idle),pick(IDLE_SAY),3500)}
let lastT=0;
function critLoop(t){requestAnimationFrame(critLoop);
 if(!G||!CRIT.dog){lastT=t;return}
 const k=lastT?Math.min(3,(t-lastT)/50):1;lastT=t;
 if(MOTION_OK)think(k);else[CRIT.dog,CRIT.cat,CRIT.mouse].forEach(a=>{if(a.sayT>0)a.sayT-=k});
 const nw=Date.now();if(nw>CHAT_AT){CHAT_AT=nw+8000+Math.random()*7000;chatter()}
 if(nw>PLAY_TICK){PLAY_TICK=nw+500;playTick()}
 drawCrit()}
requestAnimationFrame(critLoop);

/* ---------- các khu HTML ---------- */
function render(){
 $('#proj').textContent='VĂN PHÒNG AGENT · '+S.project;
 {const d=S.features.filter(f=>f.status==='done').length,g=S.features.filter(f=>f.status==='delivered').length;$('#bFeat').textContent=(S.features.length-d-g)+' ĐANG LÀM · '+(g?g+' CHỜ MERGE · ':'')+d+' XONG'}
 $('#bRun').textContent=S.agents.filter(a=>a.running).length+'/'+S.agents.length+' ĐANG CHẠY';
 {const mw=(S.masters||[]).filter(m=>m.waitOwner).length;$('#bNeed').textContent=(S.owner.length+mw)+' CHỜ BẠN'}
 {const w=S.watch||{state:'never'},bw=$('#bWatch');
  bw.textContent=w.state==='running'?'WATCH ✓':w.state==='dead'?'WATCH ĐÃ CHẾT':'WATCH TẮT';
  bw.className='badge'+(w.state==='dead'?' off':w.state==='running'?'':' warn');
  bw.title=w.state==='running'?'watch.sh đang chạy, quét lần cuối '+hm(w.at)+(w.tick?' (vòng quét '+w.tick+' giây)':''):'Chạy: sh workflow/watch.sh';
  // vòng quét chậm (máy bận, nhiều tính năng): vẫn chạy, chỉ phản hồi chậm hơn chu kỳ
  if(w.state==='running'&&w.slow){bw.textContent='WATCH CHẬM';bw.className='badge warn'}}
 {const n=S.owner.length+(S.masters||[]).filter(m=>m.waitOwner).length;document.title=(n?'('+n+') Chờ bạn · ':'')+'Văn phòng agent'}
 const anom=S.anomalies||[],paused=S.agents.filter(a=>a.paused);
 $('#needBox').classList.toggle('on',S.owner.length>0||anom.length>0||paused.length>0);
 banner();
 const need=document.createElement('div');
 if(anom.length||paused.length){const box=el('div','ask');
  box.append(el('p','act','Bất thường ('+(anom.length+paused.length)+')'),el('p','muted','watch.sh phát hiện. Nói với Master: "Xử lý việc đang chờ", hoặc tự xem file.'));
  paused.forEach(a=>{const p=el('p',null,a.id+' đang tạm dừng vì bị đánh thức quá nhiều lần. Xem log, rồi chạy: ');p.append(el('code',null,'sh workflow/watch.sh --resume '+a.id));box.append(p)});
  anom.forEach(t=>box.append(el('p',null,'• '+t)));box.dataset.key='need:anom';need.append(box)}
 if(!S.hasWorkflow)need.append(el('p','muted','Không thấy thư mục workflow/. Hãy chạy monitor tại thư mục dự án.'));
 else if(!S.owner.length){if(!anom.length&&!paused.length)need.append(el('p','muted','Không có gì chờ bạn.'))}
 else S.owner.forEach(o=>{const a=ownerAction(o),box=el('div','ask');box.dataset.key='need:'+o.path;
  box.append(el('p','act',o.feature+' · '+a.act),el('p',null,o.title||o.file),el('p','muted',a.how));
  if(o.at){const ms=Date.now()-o.at,at=ms>864e5?new Date(o.at).toLocaleString():hm(o.at),w=el('p','muted',ms<60e3?'⏱ Vừa tới lượt bạn ('+at+')':'⏱ Đã chờ bạn '+durLong(ms)+' (từ '+at+')');w.style.color=waitCol(ms);w.style.fontWeight='700';box.append(w)}
  if(a.say){const p=el('p','say');p.append(document.createTextNode('Nói với Master: '),el('code',null,a.say));box.append(p)}
  (o.sections||[]).forEach((x,i)=>{const k=o.path+'#'+x.title,d=el('details');
   d.open=OPEN.has(k)?OPEN.get(k):/cách thử/i.test(x.title); // mặc định mở mục "Cách thử"; nhớ lựa chọn của bạn
   d.addEventListener('toggle',()=>OPEN.set(k,d.open));
   d.append(el('summary',null,x.title),el('pre',null,x.text||'(trống)'));box.append(d)});
  need.append(box)});
 swapKids($('#need'),need);
 build();
 const files=document.createElement('div');
 S.features.forEach((f,i)=>{const d=el('details');d.dataset.dir=f.dir;d.dataset.key='file:'+f.dir;const k='feat:'+f.dir;
  d.open=OPEN.get(k)===true; // trang làm mới 3 giây một lần: giữ nguyên khung bạn đang mở
  d.addEventListener('toggle',()=>OPEN.set(k,d.open));
  const sm=el('summary');const sq=el('span','sq');sq.style.background=COLORS[i%COLORS.length];sm.append(sq,f.id+' · '+f.title+' · '+stOf(f)+' ('+f.items.length+' file)');d.append(sm);
  const t=el('table');f.items.forEach(it=>{const tr=el('tr');const td=el('td');td.append(el('code',null,it.file));tr.append(td,el('td',null,it.title),el('td',null,stOf(it)),el('td',null,'→ '+(it.to==='owner'?'bạn':it.to==='none'?'không ai':it.to)));t.append(tr)});d.append(t);files.append(d)});
 if(!S.features.length)files.append(el('p','muted','Chưa có.'));
 swapKids($('#files'),files);
 if(openId)showDetail();
}
// Một dòng to nói rõ ai đang cầm lượt: chủ dự án (đỏ) hay agent nào (xanh), Master nào đang mở, watch.sh còn chạy không
const hm=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
function watchLine(active){
 const w=S.watch||{state:'never'};
 if(w.state==='dead')return '⚠ watch.sh đã dừng bất thường (nhịp tim cuối '+hm(w.at)+'): không báo Telegram, không đánh thức agent auto/window. Chạy lại: sh workflow/watch.sh --restart';
 if(w.state!=='running'&&active)return '⚠ watch.sh không chạy'+(w.state==='stopped'?' (dừng lúc '+hm(w.at)+(w.reason?', '+w.reason:'')+')':'')+': không báo Telegram, không đánh thức agent auto/window. Chạy: sh workflow/watch.sh';
 return '';
}
function masterLine(m){const old=Date.now()-m.at>2*3600e3;
 if(m.merged)return 'MASTER '+m.id+': '+m.text+' → '+m.merged+' đã merge, chờ '+m.id+' dọn (không còn chờ bạn)';
 return 'MASTER '+m.id+': '+m.text+(old?' (không đổi từ '+hm(m.at)+', phiên có thể đã đóng)':' ('+hm(m.at)+')')}
function banner(){
 const b=document.createElement('section');bannerBuild(b);
 const r=$('#banner');r.className=b.className;r.hidden=b.hidden;r.onclick=b.onclick;swapKids(r,b);
}
// bp: một dòng banner có mốc (data-key) để giữ chỗ cuộn khi banner thêm, bớt dòng
const bp=(key,cls,txt)=>{const p=el('p',cls,txt);p.dataset.key='ban:'+key;return p};
function bannerBuild(b){
 b.className='pix banner';
 const ms=S.masters||[],mw=ms.filter(m=>m.waitOwner),act=S.features.filter(f=>f.status!=='done'&&f.status!=='delivered');
 const wl=watchLine(act.length>0||ms.length>0);
 const turns=[];act.forEach(f=>f.items.forEach(it=>{if(it.to&&it.to!=='none'&&it.to!=='owner')turns.push({f,it})}));
 const run=S.agents.filter(a=>a.running);
 const need=S.owner.length+mw.length;
 if(need){
  b.classList.add('owner');b.append(bp('head',null,'ĐANG CHỜ BẠN ('+need+')'));
  S.owner.forEach(o=>{const a=ownerAction(o);b.append(bp('o:'+o.path,'small','▶ '+o.feature+' · '+a.act+(a.say?' → nói với Master: "'+a.say+'"':'')))});
  mw.forEach(m=>b.append(bp('m:'+m.id,'small','▶ '+m.id+': '+m.text+' (trả lời trong phiên chat của '+m.id+')')));
  ms.filter(m=>!m.waitOwner).forEach(m=>b.append(bp('m:'+m.id,'small',masterLine(m))));
  if(wl)b.append(bp('watch','small alert',wl));
  b.hidden=false;b.onclick=()=>$('#needBox').scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'start'});return}
 if(!turns.length&&!run.length&&!ms.length&&!wl){b.hidden=true;return}
 b.classList.add('flow');
 b.append(bp('head',null,run.length?'ĐANG CHẠY: '+run.map(a=>a.id+(a.sub?' ('+a.sub+', Master gọi)':'')).join(' · '):ms.length?'MASTER ĐANG LÀM':'KHÔNG AI ĐANG CHẠY'));
 ms.forEach(m=>b.append(bp('m:'+m.id,'small',masterLine(m))));
 const by={};turns.forEach(x=>{(by[x.it.to]=by[x.it.to]||[]).push(x.f.id+' '+x.it.file)});
 Object.keys(by).forEach(id=>{const a=S.agents.find(z=>z.id===id);
  const how=!a?'không có trong agents.txt, không ai đánh thức được':a.running?'đang làm':a.mode==='subagent'?'chờ Master gọi':(MODE_WAIT[a.mode]||'chờ đánh thức').toLowerCase();
  b.append(bp('t:'+id,'small','Lượt của '+id+' ('+how+'): '+by[id].join(', ')))});
 if(wl)b.append(bp('watch','small alert',wl));
 b.hidden=false;b.onclick=null;
}
// Master: đang làm gì (dòng .now), các tính năng mình phụ trách (tiến độ từng việc, câu hỏi và lỗi còn mở,
// subagent đang chạy), những việc đang chờ bạn và câu cần nói
function masterDetail(d,a){
 const m=(S.masters||[]).find(x=>x.id===a.id),now=Date.now();
 d.append(el('h2',null,'Đang làm'));
 if(m){d.append(el('p',m.waitOwner?'mwait':'mnow',m.text),
  el('p','muted',(m.waitOwner?(now-m.at<60e3?'⏱ Vừa tới lượt bạn':'⏱ Đã chờ bạn '+durLong(now-m.at)):'Cập nhật '+durLong(now-m.at)+(now-m.at<60e3?'':' trước'))+' (lúc '+hm(m.at)+')'+(m.merged?' · nhánh '+m.merged+' đã vào nhánh chính':'')))}
 else d.append(el('p','muted','Không ghi trạng thái: phiên đang rảnh, hay đã xong việc.'));
 const mine=S.features.filter(f=>f.master===a.id&&f.status!=='done'),doneN=S.features.filter(f=>f.master===a.id&&f.status==='done').length;
 d.append(el('h2',null,'Tính năng phụ trách ('+mine.length+' đang mở'+(doneN?', '+doneN+' đã xong':'')+')'));
 if(!mine.length)d.append(el('p','muted','Không có tính năng nào đang mở.'));
 mine.forEach(f=>{const box=el('div','mfeat');
  box.append(el('p','mtitle',f.id+' · '+f.title),el('p','muted',stOf(f)+(LANE_NOTE[f.lane]?' · '+LANE_NOTE[f.lane]:'')+(f.to==='owner'?' · đang chờ bạn':'')));
  const tasks=f.items.filter(i=>i.kind==='tasks');
  if(tasks.length){const cnt={};tasks.forEach(t=>cnt[t.status]=(cnt[t.status]||0)+1);
   box.append(el('p',null,tasks.length+' việc: '+Object.entries(cnt).map(([k,v])=>v+' '+stVi(k)).join(' · ')));
   const ul=el('ul');tasks.forEach(t=>ul.append(el('li',null,t.id+' '+t.title+' · '+stVi(t.status)+(t.assignee?' · '+t.assignee:'')+(t.to&&t.to!=='none'?' → '+(t.to==='owner'?'bạn':t.to):''))));box.append(ul)}
  const open=f.items.filter(i=>(i.kind==='questions'||i.kind==='bugs')&&i.status==='open');
  if(open.length){const ul=el('ul');open.forEach(i=>ul.append(el('li',null,(i.kind==='bugs'?'🐞 ':'❓ ')+i.id+' '+i.title+(i.from?' · từ '+i.from:'')+(i.to&&i.to!=='none'?' → '+(i.to==='owner'?'bạn':i.to):''))));
   box.append(el('p','muted','Câu hỏi, lỗi còn mở:'),ul)}
  const runs=S.agents.filter(x=>x.running&&(x.runIn||[]).includes(f.id));
  if(runs.length)box.append(el('p',null,'Đang chạy: '+runs.map(x=>x.id+(x.sub||x.job?' ('+(x.sub||x.job)+')':'')).join(', ')));
  d.append(box)});
 const own=S.owner.filter(o=>mine.some(f=>f.id===o.feature));
 if(own.length){d.append(el('h2',null,'Đang chờ bạn'));const ul=el('ul');
  own.forEach(o=>{const ac=ownerAction(o);ul.append(el('li',null,o.feature+' · '+ac.act+(o.at?(now-o.at<60e3?' (vừa tới lượt bạn)':' (đã chờ '+durLong(now-o.at)+')'):'')+(ac.say?' → nói với '+a.id+': "'+ac.say+'"':'')))});d.append(ul)}
}
// Bảng chi tiết làm mới 3 giây một lần: giữ chỗ đang cuộn đọc, chỉ về đầu khi mở người khác
let DETAIL_ID=null;
function showDetail(){const d=$('#detail'),keep=DETAIL_ID===openId?d.scrollTop:0;DETAIL_ID=openId;showDetailBody();d.scrollTop=keep}
function showDetailBody(){
 const d=$('#detail');const a=S.agents.find(x=>x.id===openId);d.replaceChildren();d.style.display='block';
 const close=el('button',null,'Đóng');close.onclick=()=>{openId=null;d.style.display='none';build()};d.append(close,el('h2',null,openId));
 if(!a){d.append(el('p',null,'Agent này được nhắc trong file nhưng chưa có trong workflow/agents.txt, nên watch.sh không đánh thức được.'));return}
 const isM=a.role==='master';
 d.append(el('p',null,a.role+' · '+(MODE_NAME[a.mode]||'đánh thức tay')+(a.note?' · '+a.note:'')));
 if(isM)masterDetail(d,a);
 else d.append(el('p',null,a.paused?'Tạm dừng (đánh thức quá nhiều lần): sh workflow/watch.sh --resume '+a.id:a.running?(a.sub?'Đang chạy: Master gọi subagent ('+a.sub+')':'Đang chạy'):'Không chạy'));
 d.append(el('h2',null,'File đang chờ'));
 if(a.pending.length){const ul=el('ul');a.pending.forEach(p=>{const li=el('li');li.append(el('code',null,p));ul.append(li)});d.append(ul)}else d.append(el('p','muted','Không có.'));
 if(a.hist&&a.hist.length){d.append(el('h2',null,'Các lần chạy gần đây'));const ul=el('ul');
  a.hist.forEach(h=>{const li=el('li');li.append(el('code',null,(h.start||'').replace('T',' ')+' → '+((h.end||'').split('T')[1]||h.end)),document.createTextNode(' '+h.what));ul.append(li)});d.append(ul)}
 if(isM&&!a.lastLog)return; // Master là phiên chat, thường không có log của watch.sh
 d.append(el('h2',null,'Log gần nhất'));
 if(a.lastLog)d.append(el('p','muted',a.lastLog.name+(a.lastLog.mtime?' · '+new Date(a.lastLog.mtime).toLocaleString():'')),el('pre',null,a.lastLog.tail||'(trống)'));
 else d.append(el('p','muted','Chưa có log (agent subagent hoặc đánh thức tay, hoặc chưa được đánh thức lần nào).'));
}
// Giữ nguyên chỗ đang xem khi trang vẽ lại (3 giây một lần) mà các phần khác cao lên hay thấp đi (việc mới chờ bạn,
// dòng banner thêm bớt, văn phòng đổi chiều cao). Mốc là các phần tử có data-key: từng dòng banner, từng việc trong
// "Cần bạn", từng tính năng trong danh sách file, khối văn phòng. Thứ tự ưu tiên:
//   1. khối lá (không chứa mốc con nào) chiếm nhiều chỗ nhất trên màn hình: thứ bạn nhiều khả năng đang nhìn.
//      Không lấy theo mép trên: mép trên hay nằm trong khối "Cần bạn" rất cao, trong khi bạn nhìn văn phòng bên dưới;
//   2. khối lá chứa đường giữa màn hình;
//   3. dự phòng: vài phần tử đầu tiên nằm trọn trong màn hình (khi mốc trên biến mất, ví dụ việc vừa xong).
// Vẽ xong, tìm lại mốc đầu tiên còn tồn tại và cuộn bù đúng phần nó bị dịch. Khi có thứ chen vào giữa hai khối
// đang cùng hiện thì một trong hai phải dịch: giữ khối lớn hơn trên màn hình.
// Đang ở đầu trang thì để yên. Cơ chế giữ chỗ tự động của trình duyệt tắt đi (overflow-anchor) để không bù hai lần.
function scrollAnchors(){
 const vh=window.innerHeight,mid=vh/2,all=[...document.querySelectorAll('main [data-key]')],out=[];
 const vis=all.map(e=>({e,r:e.getBoundingClientRect()})).filter(x=>x.r.height>0&&x.r.bottom>0&&x.r.top<vh);
 const leaf=vis.filter(x=>!vis.some(y=>y!==x&&x.e.contains(y.e)));
 const seen=new Set(),add=x=>{if(x&&!seen.has(x.e.dataset.key)){seen.add(x.e.dataset.key);out.push({k:x.e.dataset.key,top:x.r.top})}};
 add(leaf.slice().sort((p,q)=>(Math.min(q.r.bottom,vh)-Math.max(q.r.top,0))-(Math.min(p.r.bottom,vh)-Math.max(p.r.top,0)))[0]);
 add(leaf.find(x=>x.r.top<=mid&&x.r.bottom>mid));
 for(const x of vis){if(out.length>=8)break;if(x.r.top>=0)add(x)}
 return out}
function restoreAnchors(list){
 for(const a of list){const e=document.querySelector('main [data-key="'+CSS.escape(a.k)+'"]');if(!e)continue;
  const r=e.getBoundingClientRect();if(r.height<=0)continue;const d=r.top-a.top;if(Math.abs(d)>.5)window.scrollBy(0,d);return true}
 return false}
function keepScroll(fn){const list=window.scrollY>0?scrollAnchors():[];fn();if(list.length)restoreAnchors(list)}
// swapKids: chỉ thay nội dung khi bản mới khác bản đang hiện. Phần lớn các lần làm mới 3 giây không đổi gì: không
// dựng lại thì không nháy, không giật, và giữ được chữ đang chọn, khung đang mở
function swapKids(target,fresh){if(target.innerHTML!==fresh.innerHTML)target.replaceChildren(...fresh.childNodes)}
// Giữ chỗ cuộn qua lần tải lại trang (monitor.js vừa đổi): ghi chỗ đang xem trước khi tải lại, vẽ xong lần đầu thì
// cuộn về đó. Trình duyệt không tự khôi phục (trang còn ngắn lúc chưa có dữ liệu nên hay bị kéo về đầu)
if('scrollRestoration' in history)history.scrollRestoration='manual';
const SCROLL_KEY='monitor-scroll';
function saveScroll(){try{sessionStorage.setItem(SCROLL_KEY,JSON.stringify({y:window.scrollY,a:window.scrollY>0?scrollAnchors():[]}))}catch{}}
let SCROLL_BACK=(()=>{try{const s=sessionStorage.getItem(SCROLL_KEY);sessionStorage.removeItem(SCROLL_KEY);return s?JSON.parse(s):null}catch{return null}})();
function scrollBackOnce(){const s=SCROLL_BACK;SCROLL_BACK=null;if(!s||!(s.y>0))return;window.scrollTo(0,s.y);if(s.a&&s.a.length)restoreAnchors(s.a)}
let PAGE_V0='';
async function poll(){
 try{const r=await fetch('/api/state',{cache:'no-store'}),st=await r.json();
  // monitor vừa được nạp bản mới (giao diện khác bản đang mở): tải lại trang để dùng giao diện mới
  if(st.v){if(!PAGE_V0)PAGE_V0=st.v;else if(st.v!==PAGE_V0){saveScroll();location.reload();return}}
  S=st;const c=$('#bConn');c.textContent='CẬP NHẬT '+new Date().toLocaleTimeString();c.className='badge';keepScroll(render);if(SCROLL_BACK)scrollBackOnce()}
 catch(e){const c=$('#bConn');c.textContent='MẤT KẾT NỐI';c.className='badge off'}
}
poll();setInterval(poll,3000);
// Đổi cỡ cửa sổ: xếp lại văn phòng (số bàn mỗi hàng, có hay không cột phòng chờ)
let resizeT=0;window.addEventListener('resize',()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{if(S)keepScroll(build)},200)});
// Nút ❔ CHÚ THÍCH trên đầu trang: mở, đóng bảng chú thích (nút Đóng hay phím Esc cũng đóng)
function setHelp(open){$('#help').hidden=!open;$('#bHelp').setAttribute('aria-expanded',String(open));if(open)legend(LEGEND_OVER||'')}
$('#bHelp').addEventListener('click',()=>setHelp($('#help').hidden));$('#helpClose').addEventListener('click',()=>setHelp(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#help').hidden)setHelp(false)});
</script></body></html>`;
// Phiên bản giao diện: monitor.js đổi (watch.sh nạp lại bản mới) thì tab đang mở thấy v khác và tự tải lại trang
const PAGE_V = crypto.createHash('sha1').update(PAGE).digest('hex').slice(0, 12);
