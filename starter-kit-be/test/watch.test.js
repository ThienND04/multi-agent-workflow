'use strict';

// Kiểm watch.sh: quét phần đầu file bằng một lệnh awk (giống hệt bản cũ, kể cả file rỗng, chú thích, CRLF), lint bỏ
// qua tính năng đã xong, cổng lint (chỉ chạy lại khi có gì đổi), nhịp tim 4 trường và monitor báo chậm, dò nhánh đã
// merge (merge commit, squash, nhánh xa đã xoá) ở một repo và nhà chung, fetch theo lịch, .now của ID không phải
// Master, clipboard lỗi. Mọi thứ chạy trong thư mục tạm, repo git thật, remote là repo trần cục bộ.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');
const vm = require('node:vm');

const KIT_WF = path.resolve(__dirname, '..', 'workflow');
const WAIT_MS = 15000;
// Vòng lặp chạy với --interval 1: chờ chừng này giây là đủ ít nhất hai vòng quét
const TWO_TICKS_SECS = 3;

const AGENTS_TXT = [
  'master-01     master  manual    phiên chat chính',
  'coder-01      coder   subagent  coder',
  'tester-01     tester  subagent  tester',
].join('\n') + '\n';

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(fn, what, ms = WAIT_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(100);
  }
  throw new Error('hết giờ chờ: ' + what);
}

function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  commitFile(dir, 'README.md', '# repo\n', 'init');
}

function commitFile(dir, file, text, msg) {
  fs.writeFileSync(path.join(dir, file), text);
  git(dir, 'add', file);
  git(dir, 'commit', '-q', '-m', msg);
}

// branchWithCommits: tạo <nhánh> từ <gốc> với n commit riêng, rồi quay về nhánh đang đứng trước đó
function branchWithCommits(dir, branch, from, n) {
  const back = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  git(dir, 'switch', '-q', '-c', branch, from);
  const slug = branch.replace(/\W/g, '-');
  for (let i = 1; i <= n; i++) commitFile(dir, `${slug}-${i}.txt`, `${branch} ${i}\n`, `${branch} ${i}`);
  git(dir, 'switch', '-q', back);
}

function writeFiles(wf, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(wf, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

const spec = (id, status, extra = '', body = '') =>
  `---\nid: ${id}\ntitle: Tính năng ${id}\nlane: full\nstatus: ${status}\nto: none\nmaster: master-01\n${extra}---\n${body}`;
const task = (id, to, status = 'ready') =>
  `---\nid: ${id}\ntitle: Việc ${id}\nstatus: ${status}\nto: ${to}\nassignee: coder-01\ntester: tester-01\n---\n`;

// newBase: thư mục tạm của một ca thử. Dọn sau khi dừng mọi tiến trình nền (watchers: watch.sh, monitor) còn chạy:
// tiến trình còn ghi vào .run/ thì xoá thư mục có thể vấp
function newBase(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-watch-test-'));
  const watchers = [];
  t.after(async () => {
    for (const w of watchers) await w.stop();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return { base, watchers };
}

// newWorkflow: thư mục workflow/ tối thiểu (watch.sh của kit, agents.txt, project.conf), không có hook và file unit
function newWorkflow(wf, projectConf) {
  fs.mkdirSync(wf, { recursive: true });
  fs.copyFileSync(path.join(KIT_WF, 'watch.sh'), path.join(wf, 'watch.sh'));
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  fs.writeFileSync(path.join(wf, 'project.conf'), projectConf);
}

// makeProject: chế độ một repo, nhánh chính main, giao kiểu mr với tiền tố feature/
function makeProject(t, { workBranch = '' } = {}) {
  const { base, watchers } = newBase(t);
  const root = path.join(base, 'repo');
  makeRepo(root);
  const wf = path.join(root, 'workflow');
  newWorkflow(wf, `BASE_BRANCH=main\nWORK_BRANCH=${workBranch}\nDELIVERY=mr\nMR_PREFIX=feature/\n`);
  return { base, root, cwd: root, wf, runDir: path.join(wf, '.run'), watchers };
}

// makeHome: nhà chung (không phải repo git) có api (nhánh chính develop, tiền tố feature/) và web (main, fix/)
function makeHome(t) {
  const { base, watchers } = newBase(t);
  const home = path.join(base, 'home');
  makeRepo(path.join(home, 'api'));
  git(path.join(home, 'api'), 'branch', 'develop');
  makeRepo(path.join(home, 'web'));
  const wf = path.join(home, 'workflow');
  newWorkflow(wf, 'MAX_RUNNING=0\n');
  fs.writeFileSync(path.join(wf, 'repos.conf'), 'api   develop   mr   feature/\nweb   main      mr   fix/\n');
  return { base, home, cwd: home, wf, runDir: path.join(wf, '.run'), watchers };
}

function watchSh(p, args, opts = {}) {
  return run('sh', [path.join(p.wf, 'watch.sh'), ...args], { cwd: p.cwd, ...opts });
}

// track: tiến trình nền của ca thử; stop() gửi SIGTERM rồi chờ nó thoát. Ghi vào p.watchers để dọn trước khi xoá
function track(p, child) {
  const exited = new Promise(resolve => child.on('exit', resolve));
  const w = {
    child,
    out: '',
    stop: async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await exited;
    },
  };
  p.watchers.push(w);
  return w;
}

// startWatch: chạy watch.sh liên tục (không monitor, không Telegram), gom stdout và stderr
function startWatch(p, args, env = process.env) {
  const child = cp.spawn('sh', [path.join(p.wf, 'watch.sh'), '--no-monitor', '--no-telegram', ...args],
    { cwd: p.cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const w = track(p, child);
  child.stdout.on('data', d => { w.out += d; });
  child.stderr.on('data', d => { w.out += d; });
  return w;
}

function readBeat(p) {
  try { return fs.readFileSync(path.join(p.runDir, 'watch.beat'), 'utf8').trim().split(/\s+/); } catch { return null; }
}

// Chờ tới khi nhịp tim cho thấy vòng lặp đã chạy thêm ít nhất `secs` giây kể từ mốc `sinceSecs`
function waitLoopPast(p, sinceSecs, secs) {
  return waitFor(() => { const b = readBeat(p); return b && Number(b[0]) >= sinceSecs + secs; }, `vòng quét sau mốc ${sinceSecs}`);
}

const nowSecs = () => Math.floor(Date.now() / 1000);

// ---------- scan: một lệnh awk, kết quả như bản cũ ----------

// Bản cũ của scan (3 lệnh fm mỗi file), để so với bản mới trích từ watch.sh
const OLD_SCAN = [
  'scan_slow() {',
  '  for f in "$W"/F-*/SPEC.md "$W"/F-*/tasks/*.md "$W"/F-*/questions/*.md "$W"/F-*/bugs/*.md; do',
  '    [ -f "$f" ] || continue',
  '    to=$(fm "$f" to); st=$(fm "$f" status); ti=$(fm "$f" title)',
  '    [ -n "$to" ] || to="none"',
  '    echo "$to|$st|${f#$W/}|$ti"',
  '  done',
  '}',
].join('\n');

// shFunction: trích hàm <tên>() { … } (dòng } ở cột 0 là hết hàm) trong mã sh
function shFunction(src, name) {
  const m = src.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}$`, 'm'));
  assert.ok(m, `watch.sh phải có hàm ${name}()`);
  return m[0];
}

test('scan: một lệnh awk cho ra đúng như bản cũ (chú thích, nháy, CRLF, không có phần đầu); file rỗng vẫn có mặt trong STATUS.md', t => {
  const p = makeProject(t);
  writeFiles(p.wf, {
    'F-001-a/SPEC.md': '---\nid: F-001\ntitle: Sửa lỗi #123\nstatus: in_dev  # draft | review | in_dev\nto: none\n---\n## Mục tiêu\nto: coder-01\n',
    'F-001-a/tasks/T-01.md': '---\r\nid: T-01\r\ntitle: "Gửi mã OTP"\r\nstatus: ready\r\nto: coder-01   # đến lượt\r\n---\r\nto: tester-01\r\n',
    'F-001-a/tasks/T-02.md': '',
    'F-001-a/tasks/T-03.md': '# Ghi chú, không có phần đầu\nto: coder-01\n',
    'F-001-a/tasks/T-04.md': "---\ntitle: 'Tiêu đề trong nháy đơn'\nto: 'tester-01'\nto: coder-01\n---\n",
    'F-001-a/tasks/T-05.md': '---\ntitle: Chưa đóng phần đầu\nstatus:\tready\t\nto:coder-01\n',
    'F-001-a/tasks/T-06.md': '---\ntitle: C#\n---\nto: coder-01\nstatus: done\n',
    'F-001-a/questions/D-01.md': '---\nid: D-01\ntitle: abc #\nstatus: open\nto: owner\n---\n',
    'F-002-b/SPEC.md': '---\nid: F-002\ntitle: "#tag ở đầu"\nstatus: draft\nto:owner\n---\n',
    'F-002-b/bugs/B-01.md': '---\nid: B-01\ntitle: Lỗi\nstatus: open\nto: coder-01\n---\n',
  });

  const src = fs.readFileSync(path.join(KIT_WF, 'watch.sh'), 'utf8');
  const harness = path.join(p.base, 'harness.sh');
  fs.writeFileSync(harness, ['W=$1', shFunction(src, 'fm'), shFunction(src, 'scan'), OLD_SCAN,
    'if [ "$2" = old ]; then scan_slow; else scan; fi', ''].join('\n'));
  const scanWith = which => {
    const r = run('sh', [harness, p.wf, which]);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const fresh = scanWith('new');
  assert.equal(fresh, scanWith('old'), 'bản một lệnh awk phải cho ra đúng từng dòng như bản cũ');
  const lines = fresh.trim().split('\n');
  assert.ok(lines.includes('none||F-001-a/tasks/T-02.md|'), 'file rỗng vẫn được liệt kê');
  assert.ok(lines.includes('coder-01|ready|F-001-a/tasks/T-01.md|Gửi mã OTP'), 'CRLF, nháy kép, chú thích cuối dòng');
  assert.ok(lines.includes('none|in_dev|F-001-a/SPEC.md|Sửa lỗi #123'), '"#" không có khoảng trắng hai bên không phải chú thích');
  assert.ok(lines.includes('none||F-001-a/tasks/T-03.md|'), 'không có phần đầu');
  assert.ok(lines.includes('tester-01||F-001-a/tasks/T-04.md|Tiêu đề trong nháy đơn'), 'nháy đơn, lấy dòng to: đầu tiên');
  assert.ok(lines.includes('none||F-001-a/tasks/T-06.md|C#'), 'khoá sau dòng --- thứ hai không tính');

  // Chạy thật một vòng: STATUS.md có dòng cho file rỗng; --once và --lint không ghi nhịp tim
  const once = watchSh(p, ['--once', '--no-monitor', '--no-telegram']);
  assert.equal(once.status, 0, once.stderr);
  const status = fs.readFileSync(path.join(p.wf, 'STATUS.md'), 'utf8');
  assert.match(status, /\| `tasks\/T-02\.md` \|  \|  \| none \|/);
  watchSh(p, ['--lint']);
  assert.equal(fs.existsSync(path.join(p.runDir, 'watch.beat')), false, '--once, --lint không giả làm watch.sh đang chạy');
});

// ---------- lint ----------

test('watch.sh --lint: bỏ qua cả thư mục tính năng đã xong (done), vẫn kiểm tính năng đang mở', t => {
  const p = makeProject(t);
  writeFiles(p.wf, {
    'F-001-old/SPEC.md': spec('F-001', 'done', 'reviewer: ghost-05\n'),
    'F-001-old/tasks/T-01.md': task('T-01', 'ghost-01', 'done').replace('assignee: coder-01', 'assignee: ghost-02'),
    'F-002-new/SPEC.md': spec('F-002', 'in_dev'),
    'F-002-new/tasks/T-01.md': task('T-01', 'ghost-03'),
  });
  const r = watchSh(p, ['--lint']);
  assert.equal(r.status, 1, r.stdout);
  assert.doesNotMatch(r.stdout, /F-001-old/, 'tính năng done không còn gì để kiểm');
  assert.match(r.stdout, /F-002-new\/tasks\/T-01\.md`: to: ghost-03 không có trong agents\.txt/);
});

test('watch.sh --lint: dòng .now của ID không phải Master thì nhắc; của Master, hay rỗng, thì không', t => {
  const p = makeProject(t);
  writeFiles(p.runDir, {
    'master-01.now': 'Đang làm rõ F-001\n',
    'coder-01.now': 'Chờ Master trả lời D-01\r\n',
    'tester-01.now': ' \r\n',
  });
  const out = watchSh(p, ['--lint']).stdout;
  assert.match(out, /`\.run\/coder-01\.now`: chỉ Master ghi \.now \(coder-01 không phải Master trong agents\.txt\)/);
  assert.doesNotMatch(out, /master-01\.now|tester-01\.now/);
});

// ---------- cổng lint, nhịp tim ----------

test('watch.sh liên tục: nhịp tim 4 trường; lint không chạy lại khi không có gì đổi; cài hook hay sửa file thì chạy lại ngay', async t => {
  const p = makeProject(t);
  fs.cpSync(path.join(KIT_WF, 'hooks'), path.join(p.wf, 'hooks'), { recursive: true });
  writeFiles(p.wf, { 'F-001-a/SPEC.md': spec('F-001', 'in_dev'), 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01') });
  const lintTxt = path.join(p.runDir, 'lint.txt');
  const lintText = () => (fs.existsSync(lintTxt) ? fs.readFileSync(lintTxt, 'utf8') : '');

  const w = startWatch(p, ['--interval', '1', '--fetch', '0']);
  await waitFor(() => /hook chặn git push chưa cài/.test(lintText()), 'lint lần đầu');
  const beat = readBeat(p);
  assert.equal(beat.length, 4, 'nhịp tim: <giây> <chu kỳ> <pid> <số giây vòng quét trước>');
  assert.equal(beat[1], '1');
  assert.equal(beat[2], String(w.child.pid));
  assert.match(beat[3], /^\d+$/);

  // Không có gì đổi: hai vòng quét sau không ghi lại lint.txt
  const m0 = fs.statSync(lintTxt).mtimeMs;
  await waitLoopPast(p, Math.ceil(m0 / 1000), TWO_TICKS_SECS);
  assert.equal(fs.statSync(lintTxt).mtimeMs, m0, 'không có gì đổi thì lint không chạy lại');

  // Đại ca cài hook (chỉ đổi file hook trong .git/hooks): cảnh báo hết ngay, không phải chờ 5 phút
  const inst = run('sh', [path.join(p.wf, 'hooks', 'install.sh')], { cwd: p.root });
  assert.equal(inst.status, 0, inst.stdout + inst.stderr);
  await waitFor(() => !/hook chặn git push chưa cài/.test(lintText()), 'lint thấy hook vừa cài');

  // Sửa file trao đổi: lint chạy lại ở vòng sau
  writeFiles(p.wf, { 'F-001-a/tasks/T-02.md': task('T-02', 'ghost-02') });
  await waitFor(() => /T-02\.md`: to: ghost-02 không có trong agents\.txt/.test(lintText()), 'lint thấy việc mới');

  // Chỉ nhánh git đổi (như sau một lần fetch thấy MR đã merge): lint cũng chạy lại
  branchWithCommits(p.root, 'feature/x', 'main', 1);
  git(p.root, 'merge', '--no-ff', '-q', '-m', 'Merge feature/x', 'feature/x');
  await waitFor(() => lintText().includes('nhánh feature/x đã merge vào main'), 'lint thấy nhánh vừa merge');
  await w.stop();
  assert.equal(fs.existsSync(path.join(p.runDir, 'watch.beat')), false, 'dừng đàng hoàng thì xoá nhịp tim');
});

test('monitor: vòng quét chậm thì nới ngưỡng "đã chết" và báo slow; nhịp tim cũ 3 trường vẫn đọc được; giao diện có WATCH CHẬM', async t => {
  const p = makeProject(t);
  fs.mkdirSync(p.runDir, { recursive: true });
  const port = await new Promise(resolve => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => resolve(n)); });
  });
  // monitor.js của kit, chạy ở gốc dự án tạm: đọc workflow/ của dự án đó (không có repos.conf cạnh file thì theo git)
  track(p, cp.spawn(process.execPath, [path.join(KIT_WF, 'monitor.js'), '--port', String(port)], { cwd: p.root, stdio: 'ignore' }));
  const get = reqPath => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve(raw));
    }).on('error', reject);
  });
  await waitFor(() => fs.existsSync(path.join(p.runDir, 'monitor.port')), 'monitor mở cổng');
  const watchAt = async beat => {
    fs.writeFileSync(path.join(p.runDir, 'watch.beat'), beat + '\n');
    return JSON.parse(await get('/api/state')).watch;
  };
  const now = nowSecs();
  const quick = await watchAt(`${now} 30 123 2`);
  assert.equal(quick.state, 'running');
  assert.equal(quick.slow, false);
  assert.equal(quick.tick, 2);
  const slow = await watchAt(`${now} 30 123 75`);
  assert.equal(slow.state, 'running');
  assert.equal(slow.slow, true, 'vòng quét 75 giây > 2 chu kỳ 30 giây');
  // Nhịp cuối 150 giây trước: vòng quét 100 giây thì ngưỡng là max(90, 200) + 30 = 230 giây, vẫn đang chạy
  assert.equal((await watchAt(`${now - 150} 30 123 100`)).state, 'running');
  assert.equal((await watchAt(`${now - 150} 30 123 0`)).state, 'dead', 'vòng quét nhanh thì ngưỡng vẫn 3 chu kỳ + 30 giây');
  const old = await watchAt(`${now - 100} 30 123`);
  assert.equal(old.state, 'running');
  assert.equal(old.slow, false, 'nhịp tim bản cũ (3 trường) không bị coi là chậm');

  const app = await get('/ui/app.js');
  assert.doesNotThrow(() => new vm.Script(app), 'script trình duyệt phải biên dịch được');
  assert.ok(app.includes('WATCH CHẬM'), 'huy hiệu watch có trạng thái chậm');
});

// ---------- Dò nhánh đã merge ----------

test('lint một repo: nhánh giao hàng đã merge (merge commit, squash nhiều commit, nhánh xa đã xoá) thì nhắc dọn; nhánh mới, chưa merge, nhánh làm việc thì không; Việc treo', t => {
  const p = makeProject(t, { workBranch: 'feature/work' });
  const root = p.root;
  const bare = path.join(p.base, 'origin.git');
  git(p.base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(root, 'remote', 'add', 'origin', bare);

  branchWithCommits(root, 'feature/noff', 'main', 2);
  git(root, 'merge', '--no-ff', '-q', '-m', 'Merge feature/noff', 'feature/noff');
  branchWithCommits(root, 'feature/squash', 'main', 3);
  git(root, 'merge', '--squash', '-q', 'feature/squash');
  git(root, 'commit', '-q', '-m', 'Squash feature/squash');
  branchWithCommits(root, 'feature/work', 'main', 1);
  git(root, 'merge', '--no-ff', '-q', '-m', 'Merge feature/work', 'feature/work');
  git(root, 'branch', 'feature/new', 'main');
  branchWithCommits(root, 'feature/open', 'main', 1);
  branchWithCommits(root, 'feature/gone', 'main', 2);
  git(root, 'push', '-q', 'origin', 'main', 'feature/gone');
  // MR của feature/gone được squash trên máy chủ rồi xoá nhánh xa; main ở máy chưa kéo về
  git(root, 'switch', '-q', '-c', 'server-main', 'main');
  git(root, 'merge', '--squash', '-q', 'feature/gone');
  git(root, 'commit', '-q', '-m', 'Squash feature/gone (!12)');
  git(root, 'push', '-q', 'origin', 'server-main:main');
  git(root, 'switch', '-q', 'main');
  git(root, 'branch', '-q', '-D', 'server-main');
  git(root, 'push', '-q', 'origin', '--delete', 'feature/gone');
  git(root, 'fetch', '-q', '--prune', 'origin');
  assert.equal(run('git', ['-C', root, 'rev-parse', '-q', '--verify', 'refs/remotes/origin/feature/gone']).status, 1);

  writeFiles(p.wf, {
    'F-001-a/SPEC.md': spec('F-001', 'in_dev', '', '## Mục tiêu\nx\n\n## Việc treo\n- chờ feature/squash: cập nhật tài liệu API\n- chờ feature/open: viết hướng dẫn\n* chờ other/none: nhánh không có\n\n## Báo cáo\n- chờ feature/noff: không thuộc mục Việc treo\n'),
    'F-002-b/SPEC.md': spec('F-002', 'done', '', '## Việc treo\n- chờ feature/noff: tính năng đã xong, không nhắc\n'),
    'F-003-c/SPEC.md': spec('F-003', 'in_dev', '', '## Việc treo\n- chờ feature/gone: dọn cấu hình\n').replace(/\n/g, '\r\n'),
  });
  const r = watchSh(p, ['--lint']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const out = r.stdout;
  for (const b of ['feature/noff', 'feature/squash', 'feature/gone']) {
    assert.ok(out.includes(`nhánh ${b} đã merge vào main (kể cả squash): Master dọn worktree và xoá nhánh`), `${b}:\n${out}`);
  }
  assert.doesNotMatch(out, /nhánh feature\/(new|open|work) /, 'nhánh mới chưa có commit, chưa merge, nhánh làm việc của Đại ca');
  assert.ok(out.includes('`F-001-a/SPEC.md`: việc treo tới lúc làm, feature/squash đã vào main: chờ feature/squash: cập nhật tài liệu API'), out);
  assert.ok(out.includes('`F-003-c/SPEC.md`: việc treo tới lúc làm, feature/gone đã vào main: chờ feature/gone: dọn cấu hình\n'), 'SPEC lưu CRLF');
  assert.doesNotMatch(out, /việc treo tới lúc làm, feature\/(open|noff)|other\/none/);
  assert.match(fs.readFileSync(path.join(p.runDir, 'ismerged.cache'), 'utf8'), /^\. feature\/squash yes$/m, 'nhớ kết quả theo "<repo> <nhánh>"');
});

test('lint nhà chung: mỗi repo so với nhánh chính và tiền tố của nó trong repos.conf; Việc treo có repo hay thử các repo của SPEC', t => {
  const h = makeHome(t);
  const api = path.join(h.home, 'api');
  const web = path.join(h.home, 'web');
  // api: feature/a vào develop (nhánh chính của api) bằng merge commit; feature/b chỉ vào main
  git(api, 'switch', '-q', 'develop');
  branchWithCommits(api, 'feature/a', 'develop', 2);
  git(api, 'merge', '--no-ff', '-q', '-m', 'Merge feature/a', 'feature/a');
  git(api, 'switch', '-q', 'main');
  branchWithCommits(api, 'feature/b', 'main', 1);
  git(api, 'merge', '--no-ff', '-q', '-m', 'Merge feature/b', 'feature/b');
  // web: fix/c squash vào main; feature/a (khác tiền tố của web) và fix/w (nhánh làm việc của luồng) cũng đã vào main
  branchWithCommits(web, 'fix/c', 'main', 2);
  git(web, 'merge', '--squash', '-q', 'fix/c');
  git(web, 'commit', '-q', '-m', 'Squash fix/c');
  branchWithCommits(web, 'feature/a', 'main', 1);
  git(web, 'merge', '--no-ff', '-q', '-m', 'Merge feature/a', 'feature/a');
  branchWithCommits(web, 'fix/w', 'main', 1);
  git(web, 'merge', '--no-ff', '-q', '-m', 'Merge fix/w', 'fix/w');
  writeFiles(h.wf, {
    'streams/s1.conf': 'web   fix/w\napi\n',
    'F-010-x/SPEC.md': spec('F-010', 'in_dev', 'stream: s1\nrepos: [api, web]\n',
      '## Việc treo\n- chờ web:fix/c: cập nhật web\n- chờ feature/a: việc ở api\n- chờ api:feature/b: chưa tới lúc\n'),
  });

  const out = watchSh(h, ['--lint']).stdout;
  assert.ok(out.includes('api: nhánh feature/a đã merge vào develop (kể cả squash): Master dọn worktree và xoá nhánh'), out);
  assert.ok(out.includes('web: nhánh fix/c đã merge vào main (kể cả squash)'), out);
  assert.doesNotMatch(out, /nhánh feature\/b |web: nhánh feature\/a|fix\/w/, 'sai nhánh chính, khác tiền tố, nhánh làm việc của luồng');
  assert.ok(out.includes('`F-010-x/SPEC.md`: việc treo tới lúc làm, web:fix/c đã vào main: chờ web:fix/c: cập nhật web'), out);
  assert.ok(out.includes('`F-010-x/SPEC.md`: việc treo tới lúc làm, api:feature/a đã vào develop: chờ feature/a: việc ở api'), out);
  assert.doesNotMatch(out, /api:feature\/b đã vào/);
});

// ---------- fetch theo lịch ----------

test('fetch: --fetch 0 không bao giờ fetch; có thì fetch ngay vòng đầu; remote hỏng chỉ báo một dòng, vòng quét chạy tiếp (nhà chung)', async t => {
  const p = makeProject(t);
  const bad = watchSh(p, ['--fetch', 'abc']);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /--fetch cần một số nguyên/);

  const bare = path.join(p.base, 'origin.git');
  git(p.base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(p.root, 'remote', 'add', 'origin', bare);
  git(p.root, 'push', '-q', 'origin', 'main');
  git(bare, 'branch', 'extra', 'main');
  const hasExtra = () => run('git', ['-C', p.root, 'rev-parse', '-q', '--verify', 'refs/remotes/origin/extra']).status === 0;
  const lintTxt = path.join(p.runDir, 'lint.txt');

  // lint.txt có nghĩa là vòng quét đầu đã xong, mà fetch chạy trước mỗi vòng quét
  const off = startWatch(p, ['--interval', '1', '--fetch', '0']);
  await waitFor(() => fs.existsSync(lintTxt), 'vòng quét đầu (--fetch 0)');
  await off.stop();
  assert.equal(hasExtra(), false, '--fetch 0 không fetch');
  const on = startWatch(p, ['--interval', '1', '--fetch', '1']);
  await waitFor(hasExtra, 'fetch ở vòng đầu');
  await on.stop();
  assert.doesNotMatch(on.out, /git fetch lỗi/);

  // Nhà chung: api có remote hỏng, web có remote tốt
  const h = makeHome(t);
  git(path.join(h.home, 'api'), 'remote', 'add', 'origin', path.join(h.base, 'missing.git'));
  const webBare = path.join(h.base, 'web.git');
  git(h.base, 'init', '-q', '--bare', '-b', 'main', webBare);
  git(path.join(h.home, 'web'), 'remote', 'add', 'origin', webBare);
  git(path.join(h.home, 'web'), 'push', '-q', 'origin', 'main');
  git(webBare, 'branch', 'fix/new', 'main');
  const w = startWatch(h, ['--interval', '1', '--fetch', '1']);
  await waitFor(() => /git fetch lỗi/.test(w.out), 'báo fetch lỗi');
  await waitFor(() => run('git', ['-C', path.join(h.home, 'web'), 'rev-parse', '-q', '--verify', 'refs/remotes/origin/fix/new']).status === 0,
    'repo còn lại vẫn được fetch');
  await waitLoopPast(h, nowSecs(), TWO_TICKS_SECS);
  assert.equal(w.child.exitCode, null, 'vòng quét chạy tiếp sau khi fetch lỗi');
  const errLines = w.out.split('\n').filter(l => /git fetch lỗi/.test(l));
  assert.equal(errLines.length, 1, w.out);
  assert.match(errLines[0], /api: git fetch lỗi \(thử lại sau 1 phút\): \S/);
  await w.stop();
});

// ---------- clipboard ----------

test('agent manual: clip.exe lỗi (ứng dụng khác giữ clipboard) thì ẩn lỗi của nó, báo rõ lời nhắn nằm ở đâu', t => {
  const p = makeProject(t);
  const bin = path.join(p.base, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'clip.exe'), '#!/bin/sh\ncat >/dev/null\necho "ERROR: Access is denied." >&2\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'iconv'), '#!/bin/sh\ncat\n', { mode: 0o755 });
  writeFiles(p.wf, {
    'F-001-a/SPEC.md': spec('F-001', 'in_dev'),
    'F-001-a/questions/D-01.md': '---\nid: D-01\ntitle: Hỏi\nfrom: coder-01\nto: master-01\nstatus: open\n---\n',
  });
  const r = watchSh(p, ['--once', '--no-monitor', '--no-telegram'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout + r.stderr, /Access is denied/);
  assert.match(r.stdout, /Có việc cho master-01 \(master\): .*không chép được vào clipboard \(ứng dụng khác đang giữ hoặc máy đang khoá\), lời nhắn ở workflow\/\.run\/master-01\.prompt/);
  assert.ok(fs.existsSync(path.join(p.runDir, 'master-01.prompt')));
});
