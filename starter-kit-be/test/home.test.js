'use strict';

// Kiểm chế độ nhà chung nhiều repo (workflow/repos.conf) và bot Telegram hai chiều (workflow/telegram.js).
// Mọi thứ chạy trong thư mục tạm: repo git thật, CLI claude giả, máy chủ Telegram giả trên localhost.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');

const KIT_DIR = path.resolve(__dirname, '..');
const FAIL_CODE_RUN_SH = 2;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

// CLI claude giả: ghi argv vào MOCK_CALL_LOG và in stream-json như CLI thật.
const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
function argVal(flag) {
  const i = args.indexOf(flag);
  return i !== -1 && i + 1 < args.length ? args[i + 1] : null;
}
const resumeId = argVal('--resume');
const sessionId = resumeId || argVal('--session-id') || crypto.randomUUID();
const prompt = args[args.length - 1];
fs.appendFileSync(process.env.MOCK_CALL_LOG, JSON.stringify({ args, sessionId, resumed: Boolean(resumeId), prompt }) + '\\n');
setTimeout(() => {
  console.log(JSON.stringify({ type: 'system', subtype: 'init', session_id: sessionId }));
  const extra = process.env.MOCK_LONG ? '\\n' + 'dong dai\\n'.repeat(900) : '';
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'claude ok ' + sessionId + extra, session_id: sessionId }));
}, Number(process.env.MOCK_SLEEP_MS || 0));
`;

function makeRepo(dir, { husky = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(dir, 'README.md'), '# repo\n');
  git(dir, 'add', 'README.md');
  git(dir, 'commit', '-q', '-m', 'init');
  git(dir, 'branch', 'develop');
  if (husky) {
    // Giống husky v9: core.hooksPath = .husky/_ (bị .gitignore, mỗi checkout tự sinh khi cài gói); .husky/_/pre-push
    // gọi h, h chạy .husky/pre-push của chính checkout đó nếu có
    huskyStubs(dir);
    git(dir, 'config', 'core.hooksPath', '.husky/_');
  }
}

function huskyStubs(dir) {
  const d = path.join(dir, '.husky', '_');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'h'), '#!/usr/bin/env sh\nn=$(basename "$0")\ns=$(dirname "$(dirname "$0")")/$n\n[ -f "$s" ] || exit 0\nsh -e "$s" "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'pre-push'), '#!/usr/bin/env sh\n. "$(dirname "$0")/h"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(d, '.gitignore'), '*\n');
}

// createHome: thư mục cha (không phải git) chứa repo api (thường), worker (husky) và personal (không bật).
function createHome(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-home-test-'));
  const home = path.join(base, 'home');
  const binDir = path.join(base, 'bin');
  const callLog = path.join(base, 'calls.jsonl');
  fs.mkdirSync(binDir, { recursive: true });
  makeRepo(path.join(home, 'api'));
  makeRepo(path.join(home, 'worker'), { husky: true });
  makeRepo(path.join(home, 'personal'));
  fs.writeFileSync(path.join(binDir, 'claude'), MOCK_CLAUDE, { mode: 0o755 });

  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), home, '--home', '--repo', 'api', '--repo', 'worker']);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}`, MOCK_CALL_LOG: callLog, MOCK_SLEEP_MS: '0' };
  delete env.OWNER_PUSH;
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return { base, home, callLog, env, wf: path.join(home, 'workflow') };
}

function writeUnit(wf, unit, repo, extra = '') {
  const body = `UNIT_REPO=${repo}\nUNIT_KIND=library\nPORT_OFFSET=${unit === 'api' ? 0 : 1}\n` +
    'stack_test() { echo "test ok in $PWD"; }\n' + extra;
  fs.writeFileSync(path.join(wf, 'stack', `${unit}.sh`), body);
}

function addWorktree(home, repo, name, branch) {
  const wt = path.join(home, '.worktrees', name);
  git(path.join(home, repo), 'worktree', 'add', '-q', wt, '-b', branch, 'develop');
  return wt;
}

function readCalls(callLog) {
  if (!fs.existsSync(callLog)) return [];
  return fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
}

function writeFeature(wf, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(wf, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

test('install --home: không cần git, repos.conf bật đúng repo, repo con chỉ thêm exclude cục bộ', t => {
  const { home, wf } = createHome(t);
  assert.equal(fs.existsSync(path.join(home, '.git')), false, 'nhà chung không bị git init');
  const conf = fs.readFileSync(path.join(wf, 'repos.conf'), 'utf8');
  assert.match(conf, /^api\s+develop\s+mr\s+feature\//m);
  assert.match(conf, /^worker\s+develop\s+mr\s+feature\//m);
  assert.match(conf, /^# personal\s+develop/m, 'repo không nêu bằng --repo chỉ để dạng chú thích');
  assert.ok(fs.existsSync(path.join(wf, 'telegram.js')));
  assert.ok(fs.existsSync(path.join(wf, 'streams')));
  for (const r of ['api', 'worker']) {
    assert.equal(git(path.join(home, r), 'status', '--porcelain'), '', `${r}: không có file nào được git theo dõi bị đổi`);
    const ex = fs.readFileSync(path.join(home, r, '.git', 'info', 'exclude'), 'utf8');
    assert.match(ex, /^\.slot\.\*\.env$/m);
    assert.match(ex, /^\.mr-review\/$/m);
  }
  const personalEx = path.join(home, 'personal', '.git', 'info', 'exclude');
  assert.doesNotMatch(fs.readFileSync(personalEx, 'utf8'), /multi-agent/, 'repo chưa bật không bị đụng');
});

test('run.sh nhà chung: worktree đúng repo của unit chạy được, sai repo hay thiếu UNIT_REPO thì mã 2', t => {
  const { home, wf } = createHome(t);
  writeUnit(wf, 'api', 'api');
  writeUnit(wf, 'worker', 'worker');
  const wtApi = addWorktree(home, 'api', 'F-001-T-01', 'feature/x-t01');
  const wtWorker = addWorktree(home, 'worker', 'F-001-T-02', 'feature/x-t02');
  const runSh = path.join(wf, 'run.sh');

  const ok = run('sh', [runSh, 'test', wtApi, 'api'], { cwd: home });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, new RegExp(`test ok in ${wtApi}`));

  const doctor = run('sh', [runSh, 'doctor', wtWorker, 'worker'], { cwd: home });
  assert.match(doctor.stdout, /repo=worker/);

  const wrong = run('sh', [runSh, 'test', wtWorker, 'api'], { cwd: home });
  assert.equal(wrong.status, FAIL_CODE_RUN_SH);
  assert.match(wrong.stderr, /không thuộc git worktree list của .*api/);

  const slot = run('sh', [runSh, 'slot', wtApi, 'api', '3'], { cwd: home });
  assert.equal(slot.status, 0, slot.stderr);
  assert.match(fs.readFileSync(path.join(wtApi, '.slot.api.env'), 'utf8'), /^SLOT_PORT=4030$/m);
  assert.equal(git(wtApi, 'status', '--porcelain'), '', '.slot.*.env bị bỏ qua trong repo con');

  writeUnit(wf, 'nounit', '');
  fs.writeFileSync(path.join(wf, 'stack', 'nounit.sh'), 'UNIT_KIND=library\nstack_test() { :; }\n');
  const missing = run('sh', [runSh, 'test', wtApi, 'nounit'], { cwd: home });
  assert.equal(missing.status, FAIL_CODE_RUN_SH);
  assert.match(missing.stderr, /chưa khai UNIT_REPO/);

  writeUnit(wf, 'ghost', 'personal');
  const unlisted = run('sh', [runSh, 'test', wtApi, 'ghost'], { cwd: home });
  assert.equal(unlisted.status, FAIL_CODE_RUN_SH);
  assert.match(unlisted.stderr, /không có trong workflow\/repos\.conf/);

  writeUnit(wf, 'escape', '../x');
  const escape = run('sh', [runSh, 'test', wtApi, 'escape'], { cwd: home });
  assert.equal(escape.status, FAIL_CODE_RUN_SH);
  assert.match(escape.stderr, /UNIT_REPO không hợp lệ/);
});

test('hook nhà chung: cài vào từng repo (kể cả husky), chặn push, DELIVERY=mr chặn nhánh chính theo repos.conf', t => {
  const { home, wf, env } = createHome(t);
  const check0 = run('sh', [path.join(wf, 'hooks', 'install.sh'), '--check'], { cwd: home });
  assert.notEqual(check0.status, 0, 'chưa cài thì --check báo chưa');

  const inst = run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home });
  assert.equal(inst.status, 0, inst.stdout + inst.stderr);
  const check1 = run('sh', [path.join(wf, 'hooks', 'install.sh'), '--check'], { cwd: home });
  assert.equal(check1.status, 0, check1.stdout);

  const apiHook = fs.readFileSync(path.join(home, 'api', '.git', 'hooks', 'pre-push'), 'utf8');
  assert.match(apiHook, new RegExp(`^_wf_home='${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'$`, 'm'));
  assert.match(apiHook, /^_wf_repo='api'$/m);
  assert.ok(fs.existsSync(path.join(home, 'worker', '.husky', 'pre-push')), 'husky: hook vào .husky/pre-push');
  assert.equal(git(path.join(home, 'worker'), 'status', '--porcelain'), '', 'hook husky không lọt vào git');
  assert.equal(fs.existsSync(path.join(home, 'personal', '.git', 'hooks', 'pre-push')), false);

  // Remote trần để thử push thật
  for (const r of ['api', 'worker']) {
    const bare = path.join(home, '..', `${r}.git`);
    git(path.join(home, '..'), 'init', '-q', '--bare', bare);
    git(path.join(home, r), 'remote', 'add', 'origin', bare);
  }
  const api = path.join(home, 'api');
  const blocked = run('git', ['-C', api, 'push', 'origin', 'main'], { env });
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /chỉ Đại ca được push/);

  const ownerEnv = { ...env, OWNER_PUSH: '1' };
  const toBase = run('git', ['-C', api, 'push', 'origin', 'develop'], { env: ownerEnv });
  assert.notEqual(toBase.status, 0, 'DELIVERY=mr: không push thẳng lên develop');
  assert.match(toBase.stderr, /repos\.conf \(api\): DELIVERY=mr/);

  const feature = run('git', ['-C', api, 'push', 'origin', 'main'], { env: ownerEnv });
  assert.equal(feature.status, 0, feature.stderr);

  // Đổi repo api sang merge trong repos.conf: hook đọc lại cấu hình, không cần cài lại
  const conf = path.join(wf, 'repos.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^api(\s+)develop(\s+)mr/m, 'api$1develop$2merge'));
  const merged = run('git', ['-C', api, 'push', 'origin', 'develop'], { env: ownerEnv });
  assert.equal(merged.status, 0, merged.stderr);
});

test('update-kit trên nhà chung không có git: giữ repos.conf, run.sh vẫn nhận worktree repo con (ca mất bản vá UNIT_REPO)', t => {
  const { home, wf } = createHome(t);
  writeUnit(wf, 'api', 'api');
  const wt = addWorktree(home, 'api', 'F-001-T-01', 'feature/y-t01');
  const confBefore = fs.readFileSync(path.join(wf, 'repos.conf'), 'utf8');
  fs.writeFileSync(path.join(wf, 'streams', 'main.conf'), 'api   fix/z\n');
  fs.appendFileSync(path.join(wf, 'run.sh'), '\n# sửa tay cục bộ\n');

  const up = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), home]);
  assert.equal(up.status, 0, up.stderr || up.stdout);
  assert.match(up.stdout, /cập nhật workflow\/run\.sh/);
  assert.equal(fs.readFileSync(path.join(wf, 'repos.conf'), 'utf8'), confBefore);
  assert.ok(fs.existsSync(path.join(wf, 'streams', 'main.conf')));

  const r = run('sh', [path.join(wf, 'run.sh'), 'test', wt, 'api'], { cwd: home });
  assert.equal(r.status, 0, r.stderr);
});

test('watch.sh --lint nhà chung: báo thiếu hook, UNIT_REPO lạ, việc thiếu repo:, luồng không có file, trùng slot', t => {
  const { home, wf } = createHome(t);
  writeUnit(wf, 'api', 'api');
  writeUnit(wf, 'ghost', 'nope');
  writeFeature(wf, {
    'F-001-a/SPEC.md': '---\nid: F-001\ntitle: A\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\nstream: lost\nrepos: [api, worker]\n---\n',
    'F-001-a/tasks/T-01.md': '---\nid: T-01\ntitle: a\nstatus: in_progress\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: api\n---\n## Ngữ cảnh từ Master\n- Slot: 2\n',
    'F-001-a/tasks/T-02.md': '---\nid: T-02\ntitle: b\nstatus: in_progress\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n## Ngữ cảnh từ Master\n- `Slot: 2`\n',
  });
  const r = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: home });
  assert.equal(r.status, 1);
  const out = r.stdout;
  assert.match(out, /hook chặn git push chưa cài/);
  assert.match(out, /stack\/ghost\.sh`: UNIT_REPO=nope không có trong repos\.conf/);
  assert.match(out, /T-02\.md`: thiếu repo:/);
  assert.match(out, /stream: lost nhưng không có workflow\/streams\/lost\.conf/);
  assert.match(out, /repo worker chưa có file unit nào/);
  assert.match(out, /slot 2 đang dùng ở nhiều việc chưa xong/);

  // Sửa hết thì lint sạch phần nhà chung
  fs.unlinkSync(path.join(wf, 'stack', 'ghost.sh'));
  writeUnit(wf, 'worker', 'worker');
  fs.writeFileSync(path.join(wf, 'streams', 'lost.conf'), 'api\nworker\n');
  writeFeature(wf, {
    'F-001-a/tasks/T-02.md': '---\nid: T-02\ntitle: b\nstatus: in_progress\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: worker\n---\n- Slot: 3\n',
  });
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const clean = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: home });
  assert.equal(clean.status, 0, clean.stdout);
});

test('agent.js nhà chung: mỗi cặp (agent, repo) một session, quay lại repo cũ thì resume đúng session', t => {
  const { wf, home, callLog, env } = createHome(t);
  const agentSh = path.join(wf, 'agent.sh');
  const feat = 'F-001-a';
  const task = (id, repo, to) => `---\nid: ${id}\ntitle: x\nstatus: ready\nto: ${to}\nassignee: coder-01\ntester: tester-01\nrepo: ${repo}\n---\n`;
  const runCoder = () => {
    const r = run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  writeFeature(wf, { [`${feat}/tasks/T-01.md`]: task('T-01', 'api', 'coder-01') });
  const a1 = runCoder();
  assert.equal(a1.repo, 'api');
  assert.equal(a1.mode, 'new');

  writeFeature(wf, { [`${feat}/tasks/T-01.md`]: task('T-01', 'api', 'none'), [`${feat}/tasks/T-02.md`]: task('T-02', 'worker', 'coder-01') });
  const w1 = runCoder();
  assert.equal(w1.repo, 'worker');
  assert.equal(w1.mode, 'new', 'repo khác thì phiên mới');
  assert.notEqual(w1.sessionId, a1.sessionId);

  writeFeature(wf, { [`${feat}/tasks/T-02.md`]: task('T-02', 'worker', 'none'), [`${feat}/bugs/B-01.md`]: '---\nid: B-01\ntitle: loi\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n' });
  const a2 = runCoder();
  assert.equal(a2.repo, 'api', 'lỗi lấy repo từ việc ở dòng task:');
  assert.equal(a2.mode, 'resumed');
  assert.equal(a2.sessionId, a1.sessionId);

  const saved = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(saved.byRepo.api.sessionId, a1.sessionId);
  assert.equal(saved.byRepo.worker.sessionId, w1.sessionId);

  const calls = readCalls(callLog);
  assert.match(calls[0].prompt, /Repo của lượt này: api/);

  // `new` xoá mọi session theo repo
  assert.equal(run('sh', [agentSh, 'new', 'coder-01'], { cwd: home, env }).status, 0);
  writeFeature(wf, { [`${feat}/bugs/B-01.md`]: '---\nid: B-01\ntitle: loi\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n' });
  const a3 = runCoder();
  assert.equal(a3.mode, 'new');
});

test('agent.js: Master chế độ manual gọi được bằng CHAT_CMD, lời nhắn ghi đúng người gửi', t => {
  const { wf, home, callLog, env } = createHome(t);
  const r = run('sh', [path.join(wf, 'agent.sh'), 'run', 'master-01', '--msg', 'bao cao F-001', '--from', 'Đại ca (Telegram)', '--json'], { cwd: home, env });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.tool, 'claude');
  assert.equal(out.repo, '', 'Master không chia session theo repo');
  const call = readCalls(callLog)[0];
  assert.ok(call.args.includes('--permission-mode'));
  assert.match(call.prompt, /Lời nhắn từ Đại ca \(Telegram\): bao cao F-001/);
  assert.match(call.prompt, /workflow\/roles\/master\.md/);

  const conf = path.join(wf, 'project.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^CHAT_CMD=.*$/m, 'CHAT_CMD=claude --permission-mode plan --model opus'));
  assert.equal(run('sh', [path.join(wf, 'agent.sh'), 'run', 'master-02', '--msg', 'x', '--json'], { cwd: home, env }).status, 0);
  const call2 = readCalls(callLog)[1];
  assert.ok(call2.args.includes('plan'));
  assert.ok(call2.args.includes('opus'));
});

test('watch.sh MAX_RUNNING: đủ trần thì agent có việc chờ lượt sau, không tính là một lần đánh thức', t => {
  const { wf, home, callLog, env } = createHome(t);
  const conf = path.join(wf, 'project.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^MAX_RUNNING=.*$/m, 'MAX_RUNNING=1'));
  writeFeature(wf, {
    'F-001-a/SPEC.md': '---\nid: F-001\ntitle: A\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n',
    'F-001-a/tasks/T-01.md': '---\nid: T-01\ntitle: a\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: api\n---\n',
    'F-001-a/tasks/T-02.md': '---\nid: T-02\ntitle: b\nstatus: ready\nto: tester-02\nassignee: coder-01\ntester: tester-02\nrepo: worker\n---\n',
  });
  // tester-02 trong agents.txt mẫu dùng claude; chuyển coder-01 sang claude để cả hai dùng CLI giả. Bỏ dòng #team:
  // ca này chỉ thử MAX_RUNNING, coder-01 (đội master-01) và tester-02 (đội master-02) cùng làm một tính năng
  const agentsFile = path.join(wf, 'agents.txt');
  fs.writeFileSync(agentsFile, fs.readFileSync(agentsFile, 'utf8').replace(/^(coder-02|tester-01)\s.*$/gm, '').replace(/^reviewer-01\s.*$/m, '').replace(/^#team\s.*$/gm, ''));
  const slowEnv = { ...env, MOCK_SLEEP_MS: '4000' };
  const w = run('sh', [path.join(wf, 'watch.sh'), '--once', '--no-monitor', '--no-telegram'], { cwd: home, env: slowEnv });
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /đã đủ 1 agent chạy cùng lúc/);
  const runDir = path.join(wf, '.run');
  const queued = fs.readdirSync(runDir).filter(n => n.endsWith('.queued'));
  assert.equal(queued.length, 1);
  // Chờ agent đang chạy xong để thư mục tạm dọn được
  run('sh', [path.join(wf, 'agent.sh'), 'wait', 'coder-01', 'tester-02', '--timeout', '1'], { cwd: home, env });
  assert.equal(readCalls(callLog).length, 1);
});

// ---------- Monitor ----------

function getText(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve(raw));
    }).on('error', reject);
  });
}

async function startMonitorAt(t, cwd, env, extra = []) {
  const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const mon = cp.spawn(process.execPath, [path.join(cwd, 'workflow', 'monitor.js'), '--port', String(port), ...extra], { cwd, env, stdio: 'ignore' });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} });
  const page = await waitForAsync(async () => { try { return await getText(port, '/'); } catch { return null; } });
  // Giao diện tách ra workflow/monitor-ui/: gắn script và CSS vào để kiểm như một trang
  const html = page + '<script>' + await getText(port, '/ui/app.js') + '</script><style>' + await getText(port, '/ui/style.css') + '</style>';
  return { port, html };
}

async function waitForAsync(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('hết giờ chờ');
}

test('monitor.js nhà chung: gốc không cần git, state có repo, luồng, repo của việc; trang có bộ lọc và script biên dịch được', async t => {
  const { home, wf, env } = createHome(t);
  fs.writeFileSync(path.join(wf, 'streams', 'import.conf'), 'api fix/import\nworker fix/import\n');
  writeFeature(wf, {
    'F-001-a/SPEC.md': '---\nid: F-001\ntitle: A\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\nstream: import\nrepos: [api, worker]\n---\n',
    'F-001-a/tasks/T-01.md': '---\nid: T-01\ntitle: a\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: api\n---\n',
  });
  const { port, html } = await startMonitorAt(t, home, env);
  const vm = require('node:vm');
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new vm.Script(m[1]));
  assert.ok(html.includes('id="fScope"'));
  const state = JSON.parse(await getText(port, '/api/state'));
  assert.equal(state.project, 'home');
  assert.deepEqual(state.home.repos.map(r => r.name), ['api', 'worker']);
  assert.deepEqual(state.home.streams.map(s => s.name), ['import']);
  const f = state.features.find(x => x.id === 'F-001');
  assert.equal(f.stream, 'import');
  assert.deepEqual(f.repos, ['api', 'worker']);
  assert.equal(f.items.find(i => i.id === 'T-01').repo, 'api');
  assert.ok(state.agents.find(a => a.id === 'coder-01').pending.length === 1);

  const demo = await startMonitorAt(t, home, env, ['--demo']);
  const dstate = JSON.parse(await getText(demo.port, '/api/state'));
  assert.ok(dstate.home && dstate.home.streams.length === 2, 'xem thử có dữ liệu nhà chung');
});

// ---------- Telegram ----------

function startFakeTelegram() {
  const state = { updates: [], sent: [], calls: [], nextUpdateId: 100, nextMsgId: 1, waiters: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const m = req.url.match(/^\/bot([^/]+)\/(\w+)$/);
      const params = body ? JSON.parse(body) : {};
      const method = m ? m[2] : '';
      state.calls.push({ method, params, token: m ? m[1] : '' });
      const reply = result => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true, result })); };
      if (method === 'getUpdates') {
        if (params.offset === -1) return reply(state.updates.slice(-1));
        const pending = state.updates.filter(u => u.update_id >= (params.offset || 0));
        if (pending.length) return reply(pending);
        const timer = setTimeout(() => reply([]), 150);
        state.waiters.push(timer);
        return undefined;
      }
      if (method === 'sendMessage') {
        if (state.failSends > 0) {
          state.failSends--;
          res.statusCode = 502;
          return res.end(JSON.stringify({ ok: false, error_code: 502, description: 'Bad Gateway' }));
        }
        const msg = { message_id: state.nextMsgId++, text: params.text, reply_markup: params.reply_markup };
        state.sent.push(msg);
        return reply(msg);
      }
      return reply(true);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, state, port: server.address().port })));
}

function pushText(state, chatId, text, extra = {}, chatType = 'private', fromId = chatId) {
  state.updates.push({ update_id: state.nextUpdateId++, message: { message_id: 1000 + state.nextUpdateId, chat: { id: chatId, type: chatType }, from: { id: fromId }, text, ...extra } });
}

async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('hết giờ chờ');
}

test('telegram.js: chỉ nhận chat của Đại ca, @tag gửi vào phiên agent, trả kết quả, reply nói tiếp đúng agent, nút chọn agent', async t => {
  const { wf, home, callLog, env } = createHome(t);
  const tg = await startFakeTelegram();
  const OWNER = 4242;
  fs.writeFileSync(path.join(wf, '.env'), `TELEGRAM_BOT_TOKEN=123:abc\nTELEGRAM_CHAT_ID=${OWNER}\nTELEGRAM_RUN_TIMEOUT=2\nTELEGRAM_CHAT=1\n`);
  // Tin tồn đọng trước khi bật bot: phải bị bỏ qua
  pushText(tg.state, OWNER, '@coder-01 tin cu');
  const bot = cp.spawn(process.execPath, [path.join(wf, 'telegram.js')], {
    cwd: home, env: { ...env, TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`, TELEGRAM_LOCK_DIR: path.join(wf, ".run", "locks") }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let botLog = '';
  bot.stdout.on('data', d => { botLog += d; });
  bot.stderr.on('data', d => { botLog += d; });
  t.after(() => { bot.kill('SIGTERM'); for (const w of tg.state.waiters) clearTimeout(w); tg.server.close(); });

  await waitFor(() => tg.state.calls.some(c => c.method === 'getUpdates' && c.params.offset !== -1));
  assert.ok(tg.state.calls.some(c => c.method === 'setMyCommands'));
  assert.equal(tg.state.calls[0].token, '123:abc');

  // Người lạ: không trả lời gì
  pushText(tg.state, 999, '@coder-01 xoa het');
  pushText(tg.state, OWNER, '/agents');
  const list = await waitFor(() => tg.state.sent.find(s => /Chưa chọn agent nào/.test(s.text)));
  const buttons = list.reply_markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(buttons.includes('sel:coder-01'));
  assert.equal(readCalls(callLog).length, 0, 'tin tồn đọng và tin người lạ không chạy agent');

  pushText(tg.state, OWNER, '@coder-01 lam viec A');
  const result = await waitFor(() => tg.state.sent.find(s => /^✅ coder-01/.test(s.text)));
  assert.ok(tg.state.sent.some(s => /Đã gửi cho coder-01/.test(s.text)));
  assert.match(result.text, /claude ok/);
  const first = readCalls(callLog)[0];
  assert.match(first.prompt, /Lời nhắn từ Đại ca \(Telegram\): lam viec A/);

  // Reply vào tin kết quả: nói tiếp với coder-01, dùng lại phiên
  tg.state.sent.length = 0;
  pushText(tg.state, OWNER, 'tiep di', { reply_to_message: { message_id: result.message_id } });
  await waitFor(() => tg.state.sent.find(s => /^✅ coder-01 · phiên cũ/.test(s.text)));
  assert.equal(readCalls(callLog)[1].resumed, true);

  // Bấm nút chọn tester-02 rồi gõ tin thường
  tg.state.updates.push({ update_id: tg.state.nextUpdateId++, callback_query: { id: 'cb1', data: 'sel:tester-02', from: { id: OWNER }, message: { message_id: 1, chat: { id: OWNER, type: 'private' } } } });
  await waitFor(() => tg.state.sent.find(s => /Đang nói với tester-02/.test(s.text)));
  pushText(tg.state, OWNER, 'kiem tra giup');
  await waitFor(() => tg.state.sent.find(s => /^✅ tester-02/.test(s.text)));
  assert.ok(tg.state.calls.some(c => c.method === 'answerCallbackQuery'));

  // Subagent và agent lạ: trả lời rõ, không chạy
  pushText(tg.state, OWNER, '/status');
  await waitFor(() => tg.state.sent.find(s => /Chờ Đại ca:/.test(s.text)));
  pushText(tg.state, OWNER, '/repos');
  await waitFor(() => tg.state.sent.find(s => /api: nhánh chính develop, giao mr/.test(s.text)));
  assert.equal(readCalls(callLog).length, 3, botLog);
  const state = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'telegram.json'), 'utf8'));
  assert.equal(state.target, 'tester-02');
  assert.doesNotMatch(botLog, /123:abc/, 'không in token ra log');
});

test('telegram.js: chưa cấu hình thì thoát mã 3; hàm tách tin và @tag đúng', t => {
  const { wf, home, env } = createHome(t);
  const r = run(process.execPath, [path.join(wf, 'telegram.js')], { cwd: home, env, timeout: 5000 });
  assert.equal(r.status, 3);
  const { parseMentions, splitText } = require(path.join(wf, 'telegram.js'));
  const ids = new Set(['coder-01', 'tester-01']);
  assert.deepEqual(parseMentions('@coder-01 @tester-01 lam di', ids), { ids: ['coder-01', 'tester-01'], text: 'lam di' });
  assert.deepEqual(parseMentions('coder-01: sua loi', ids), { ids: ['coder-01'], text: 'sua loi' });
  assert.deepEqual(parseMentions('@ai-do lam di', ids), { ids: [], text: '@ai-do lam di' });
  const parts = splitText('a\n'.repeat(5000));
  assert.ok(parts.length >= 3);
  assert.ok(parts.every(p => p.length <= 3900));
});

// ---------- Hồi quy sau review ----------

test('run.sh nhà chung: không chạy trên repo gốc của Đại ca (mã 2), worktree vẫn chạy', t => {
  const { home, wf } = createHome(t);
  writeUnit(wf, 'api', 'api');
  const r = run('sh', [path.join(wf, 'run.sh'), 'test', path.join(home, 'api'), 'api'], { cwd: home });
  assert.equal(r.status, FAIL_CODE_RUN_SH);
  assert.match(r.stderr, /repo gốc của Đại ca/);
  const slot = run('sh', [path.join(wf, 'run.sh'), 'slot', path.join(home, 'api'), 'api', '0'], { cwd: home });
  assert.equal(slot.status, FAIL_CODE_RUN_SH);
  assert.equal(fs.existsSync(path.join(home, 'api', '.slot.api.env')), false, 'không ghi file slot vào repo gốc');
  const wt = addWorktree(home, 'api', 'F-009-T-01', 'feature/q-t01');
  assert.equal(run('sh', [path.join(wf, 'run.sh'), 'test', wt, 'api'], { cwd: home }).status, 0);
});

test('agent.js: CLI lỗi trước khi có session ID thì không gắn phiên repo khác vào repo mới', t => {
  const { wf, home, env, base } = createHome(t);
  // opencode giả: tự sinh session (không gán trước được), MOCK_FAIL=1 thì thoát lỗi không in gì
  const oc = path.join(base, 'bin', 'opencode');
  fs.writeFileSync(oc, `#!/usr/bin/env node
if (process.env.MOCK_FAIL === '1') process.exit(1);
const a = process.argv.slice(2); const i = a.indexOf('--session');
const s = i >= 0 ? a[i + 1] : 'ses_' + Math.random().toString(16).slice(2, 10);
console.log(JSON.stringify({ type: 'text', sessionID: s, part: { text: 'ok ' + s } }));
console.log(JSON.stringify({ type: 'step_finish', sessionID: s, part: { cost: 0 } }));
`, { mode: 0o755 });
  const agentsFile = path.join(wf, 'agents.txt');
  fs.writeFileSync(agentsFile, fs.readFileSync(agentsFile, 'utf8').replace(/^coder-01\s.*$/m, 'coder-01 coder auto opencode --model x'));
  const go = (repo, extraEnv = {}) => run('sh', [path.join(wf, 'agent.sh'), 'run', 'coder-01', '--msg', 'x', '--repo', repo, '--json'], { cwd: home, env: { ...env, ...extraEnv } });
  const a = JSON.parse(go('api').stdout);
  assert.ok(a.sessionId.startsWith('ses_'));
  assert.notEqual(go('worker', { MOCK_FAIL: '1' }).status, 0);
  const saved = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(saved.byRepo.worker, undefined, 'lần lỗi không ghi byRepo.worker');
  assert.equal(saved.history.find(h => h.sessionId === a.sessionId).repo, 'api', 'phiên của api không bị gắn nhãn worker');
  const w = JSON.parse(go('worker').stdout);
  assert.equal(w.mode, 'new');
  assert.notEqual(w.sessionId, a.sessionId);
});

test('agent.js use nhà chung: --repo gắn phiên cho repo, thiếu repo thì báo lỗi thay vì bỏ qua lặng lẽ', t => {
  const { wf, home, env, callLog } = createHome(t);
  const agentSh = path.join(wf, 'agent.sh');
  const noRepo = run('sh', [agentSh, 'use', 'coder-01', '11111111-1111-1111-1111-111111111111'], { cwd: home, env });
  assert.notEqual(noRepo.status, 0);
  assert.match(noRepo.stderr, /cần --repo/);
  const bad = run('sh', [agentSh, 'use', 'coder-01', '11111111-1111-1111-1111-111111111111', '--repo', 'personal'], { cwd: home, env });
  assert.notEqual(bad.status, 0);
  const ok = run('sh', [agentSh, 'use', 'coder-01', '11111111-1111-1111-1111-111111111111', '--repo', 'api'], { cwd: home, env });
  assert.equal(ok.status, 0, ok.stderr);
  const r = run('sh', [agentSh, 'run', 'coder-01', '--msg', 'x', '--repo', 'api', '--json'], { cwd: home, env });
  assert.equal(JSON.parse(r.stdout).mode, 'resumed');
  assert.equal(readCalls(callLog)[0].sessionId, '11111111-1111-1111-1111-111111111111');
  // Master không chia theo repo: use không cần --repo
  assert.equal(run('sh', [agentSh, 'use', 'master-01', '22222222-2222-2222-2222-222222222222'], { cwd: home, env }).status, 0);
});

test('hook nhà chung: dời thư mục nhà thì hook chặn hẳn kèm hướng dẫn, --check báo trỏ chỗ cũ, cài lại là hết', t => {
  const { home, base, env } = createHome(t);
  assert.equal(run('sh', [path.join(home, 'workflow', 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const moved = path.join(base, 'home2');
  fs.renameSync(home, moved);
  git(moved, '-C', 'api', 'worktree', 'prune');
  const bare = path.join(base, 'api.git');
  git(base, 'init', '-q', '--bare', bare);
  git(path.join(moved, 'api'), 'remote', 'add', 'origin', bare);
  const ownerEnv = { ...env, OWNER_PUSH: '1' };
  const push = run('git', ['-C', path.join(moved, 'api'), 'push', 'origin', 'main'], { env: ownerEnv });
  assert.notEqual(push.status, 0, 'không lặng lẽ cho qua khi mất cấu hình');
  assert.match(push.stderr, /không đọc được dòng của repo này/);
  const check = run('sh', [path.join(moved, 'workflow', 'hooks', 'install.sh'), '--check'], { cwd: moved });
  assert.notEqual(check.status, 0);
  assert.match(check.stdout, /trỏ nhà chung cũ/);
  assert.equal(run('sh', [path.join(moved, 'workflow', 'hooks', 'install.sh')], { cwd: moved }).status, 0);
  assert.equal(run('git', ['-C', path.join(moved, 'api'), 'push', 'origin', 'main'], { env: ownerEnv }).status, 0);
  assert.notEqual(run('git', ['-C', path.join(moved, 'api'), 'push', 'origin', 'develop'], { env: ownerEnv }).status, 0, 'DELIVERY=mr vẫn chặn nhánh chính');
});

test('update-kit nhà chung: làm mới hook ở từng repo đã cài dù có repo khác chưa cài', t => {
  const { home } = createHome(t);
  assert.equal(run('sh', [path.join(home, 'workflow', 'hooks', 'install.sh')], { cwd: home }).status, 0);
  fs.unlinkSync(path.join(home, 'worker', '.husky', 'pre-push'));
  const apiHook = path.join(home, 'api', '.git', 'hooks', 'pre-push');
  // Bản cũ của kit: khác nội dung bên trong (không phải gộp thêm phần của team ở cuối)
  fs.writeFileSync(apiHook, fs.readFileSync(apiHook, 'utf8').replace('# Hook git do workflow', '# BAN-CU Hook git do workflow'));
  const up = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), home]);
  assert.equal(up.status, 0, up.stderr);
  assert.doesNotMatch(fs.readFileSync(apiHook, 'utf8'), /BAN-CU/, 'hook của api được làm mới');
  assert.equal(fs.existsSync(path.join(home, 'worker', '.husky', 'pre-push')), false, 'repo chưa cài thì không tự cài (Đại ca cài)');
  assert.match(up.stdout, /còn repo chưa có hook/);
});

test('telegram.js: nhóm không có TELEGRAM_USER_ID thì bỏ qua; có thì chỉ người đó điều khiển; dấu bận khi agent chạy', async t => {
  const { wf, home, callLog, env } = createHome(t);
  const tg = await startFakeTelegram();
  const GROUP = -100777;
  const OWNER_USER = 5150;
  const start = envText => {
    fs.writeFileSync(path.join(wf, '.env'), envText);
    fs.rmSync(path.join(wf, '.run', 'telegram.json'), { force: true });
    const bot = cp.spawn(process.execPath, [path.join(wf, 'telegram.js')], {
      cwd: home, env: { ...env, MOCK_SLEEP_MS: '1200', TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`, TELEGRAM_LOCK_DIR: path.join(wf, ".run", "locks") }, stdio: 'ignore',
    });
    t.after(() => bot.kill('SIGTERM'));
    return bot;
  };
  t.after(() => { for (const w of tg.state.waiters) clearTimeout(w); tg.server.close(); });

  const bot1 = start(`TELEGRAM_BOT_TOKEN=1:a\nTELEGRAM_CHAT_ID=${GROUP}\nTELEGRAM_CHAT=1\n`);
  await waitFor(() => tg.state.calls.some(c => c.method === 'getUpdates' && c.params.offset !== -1));
  pushText(tg.state, GROUP, '@coder-01 xoa het', {}, 'supergroup', 999);
  pushText(tg.state, GROUP, '/agents', {}, 'supergroup', 999);
  await new Promise(r => setTimeout(r, 800));
  assert.equal(tg.state.sent.length, 0, 'nhóm không có TELEGRAM_USER_ID: không trả lời ai');
  assert.equal(readCalls(callLog).length, 0);
  bot1.kill('SIGTERM');
  await new Promise(r => setTimeout(r, 300));

  tg.state.calls.length = 0;
  start(`TELEGRAM_BOT_TOKEN=1:a\nTELEGRAM_CHAT_ID=${GROUP}\nTELEGRAM_USER_ID=${OWNER_USER}\nTELEGRAM_CHAT=1\n`);
  await waitFor(() => tg.state.calls.some(c => c.method === 'getUpdates' && c.params.offset !== -1));
  pushText(tg.state, GROUP, '@coder-01 nguoi la', {}, 'supergroup', 999);
  pushText(tg.state, GROUP, '@coder-01 lam di', {}, 'supergroup', OWNER_USER);
  const busyFile = path.join(wf, '.run', 'telegram.busy');
  await waitFor(() => fs.existsSync(busyFile) && fs.readFileSync(busyFile, 'utf8').includes('coder-01'));
  await waitFor(() => tg.state.sent.find(s => /^✅ coder-01/.test(s.text)));
  assert.equal(fs.readFileSync(busyFile, 'utf8'), '', 'xong thì bỏ dấu bận');
  const calls = readCalls(callLog);
  assert.equal(calls.length, 1, 'chỉ tin của TELEGRAM_USER_ID chạy agent');
  assert.match(calls[0].prompt, /lam di/);
});

// ---------- Hồi quy sau review vòng 2 ----------

test('telegram.js: chỉ bật khi TELEGRAM_CHAT=1 trong workflow/.env; không đọc .env ở gốc (token bot của sản phẩm)', t => {
  const { wf, home, env } = createHome(t);
  const tg = path.join(wf, 'telegram.js');
  const runBot = () => run(process.execPath, [tg], { cwd: home, env: { ...env, TELEGRAM_API_BASE: 'http://127.0.0.1:9' }, timeout: 5000 });
  fs.writeFileSync(path.join(home, '.env'), 'TELEGRAM_BOT_TOKEN=9:prod\nTELEGRAM_CHAT_ID=1\nTELEGRAM_CHAT=1\n');
  assert.equal(runBot().status, 3, '.env ở gốc không được dùng');
  fs.writeFileSync(path.join(wf, '.env'), 'TELEGRAM_BOT_TOKEN=9:a\nTELEGRAM_CHAT_ID=1\n');
  assert.equal(runBot().status, 3, 'cấu hình cũ chỉ để thông báo: không tự bật chiều nhận');
  // watch.sh cũng không bật bot khi thiếu TELEGRAM_CHAT=1
  const w = run('sh', [path.join(wf, 'watch.sh'), '--once'], { cwd: home, env });
  assert.equal(w.status, 0);
  assert.equal(fs.existsSync(path.join(wf, '.run', 'telegram.pid')), false);
});

test('telegram.js: hai dự án cùng một bot thì bot sau chờ, không đọc tin; gửi "đang chạy" lỗi không làm agent kẹt; reply vào mẩu đầu của câu dài về đúng agent', async t => {
  const { wf, home, env, callLog } = createHome(t);
  const tg = await startFakeTelegram();
  const OWNER = 31;
  const lockDir = path.join(wf, '.run', 'locks');
  const botEnv = extra => ({ ...env, TELEGRAM_API_BASE: `http://127.0.0.1:${tg.port}`, TELEGRAM_LOCK_DIR: lockDir, ...extra });
  fs.writeFileSync(path.join(wf, '.env'), `TELEGRAM_BOT_TOKEN=77:x\nTELEGRAM_CHAT_ID=${OWNER}\nTELEGRAM_CHAT=1\n`);
  const first = cp.spawn(process.execPath, [path.join(wf, 'telegram.js')], { cwd: home, env: botEnv({ MOCK_LONG: '1' }), stdio: 'ignore' });
  t.after(() => { first.kill('SIGTERM'); for (const w of tg.state.waiters) clearTimeout(w); tg.server.close(); });
  await waitFor(() => tg.state.calls.some(c => c.method === 'getUpdates' && c.params.offset !== -1));

  // Bot thứ hai cùng token (dự án khác): chờ khoá, không gọi Telegram
  const second = cp.spawn(process.execPath, [path.join(wf, 'telegram.js')], { cwd: home, env: botEnv({}), stdio: ['ignore', 'pipe', 'pipe'] });
  let out2 = '';
  second.stdout.on('data', d => { out2 += d; });
  t.after(() => second.kill('SIGTERM'));
  await waitFor(() => /đang được .* dùng/.test(out2));
  assert.equal(fs.readdirSync(lockDir).length, 1);

  tg.state.failSends = 1; // "⏳ đang chạy" gửi lỗi 502
  pushText(tg.state, OWNER, '@coder-01 lam A');
  const res = await waitFor(() => tg.state.sent.find(s => /^✅ coder-01/.test(s.text)));
  assert.equal(fs.readFileSync(path.join(wf, '.run', 'telegram.busy'), 'utf8'), '', 'không kẹt dấu bận');
  const parts = tg.state.sent.filter(s => s.message_id >= res.message_id);
  assert.ok(parts.length >= 2, 'câu trả lời dài được tách');
  // chọn agent khác, rồi reply vào mẩu ĐẦU của câu trả lời: phải về coder-01
  pushText(tg.state, OWNER, '/to tester-02');
  await waitFor(() => tg.state.sent.find(s => /Đang nói với tester-02/.test(s.text)));
  pushText(tg.state, OWNER, 'tiep', { reply_to_message: { message_id: res.message_id } });
  await waitFor(() => readCalls(callLog).length === 2);
  assert.match(readCalls(callLog)[1].prompt, /ID: coder-01|ID của bạn: coder-01/);
  second.kill('SIGTERM');
});

test('agent.js wake nhà chung: báo đúng session của repo mới, không lấy session cũ của repo khác', t => {
  const { wf, home, env, base } = createHome(t);
  const oc = path.join(base, 'bin', 'opencode');
  fs.writeFileSync(oc, `#!/usr/bin/env node
const a = process.argv.slice(2); const i = a.indexOf('--session');
const s = i >= 0 ? a[i + 1] : 'ses_' + Math.random().toString(16).slice(2, 10);
setTimeout(() => {
console.log(JSON.stringify({ type: 'text', sessionID: s, part: { text: 'ok' } }));
console.log(JSON.stringify({ type: 'step_finish', sessionID: s, part: { cost: 0 } }));
}, 300);
`, { mode: 0o755 });
  const agentsFile = path.join(wf, 'agents.txt');
  fs.writeFileSync(agentsFile, fs.readFileSync(agentsFile, 'utf8').replace(/^coder-01\s.*$/m, 'coder-01 coder auto opencode --model x'));
  const agentSh = path.join(wf, 'agent.sh');
  const a = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--msg', 'x', '--repo', 'api', '--json'], { cwd: home, env }).stdout);
  const w = run('sh', [agentSh, 'wake', 'coder-01', '--msg', 'y', '--repo', 'worker', '--json'], { cwd: home, env });
  assert.equal(w.status, 0, w.stderr);
  const info = JSON.parse(w.stdout);
  assert.notEqual(info.sessionId, a.sessionId, 'không báo session của api');
  run('sh', [agentSh, 'wait', 'coder-01', '--timeout', '1'], { cwd: home, env });
  const saved = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), 'utf8'));
  if (info.sessionId) assert.equal(info.sessionId, saved.byRepo.worker.sessionId);
});

test('watch.sh --lint: hiểu chú thích cuối dòng trong file unit; báo dòng repos.conf thiếu cột', t => {
  const { home, wf } = createHome(t);
  fs.writeFileSync(path.join(wf, 'stack', 'api.sh'), 'UNIT_REPO=api      # repo con\nPORT_OFFSET=0   # cổng chính\nstack_test() { :; }\n');
  fs.writeFileSync(path.join(wf, 'stack', 'worker.sh'), 'UNIT_REPO="worker"  # repo husky\nPORT_OFFSET=1\nstack_test() { :; }\n');
  writeFeature(wf, { 'F-001-a/SPEC.md': '---\nid: F-001\ntitle: A\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\nrepos: [api, worker]\n---\n' });
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const clean = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: home });
  assert.equal(clean.status, 0, clean.stdout);
  const conf = path.join(wf, 'repos.conf');
  fs.appendFileSync(conf, 'personal develop\n');
  const bad = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: home });
  assert.match(bad.stdout, /dòng của personal phải đủ 4 cột/);
});

test('husky trong worktree: run.sh chép hook chặn push vào worktree, push từ worktree bị chặn; dòng repos.conf thiếu cột thì hook chặn', t => {
  const { home, wf, env, base } = createHome(t);
  writeUnit(wf, 'worker', 'worker');
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const worker = path.join(home, 'worker');
  const bare = path.join(base, 'worker.git');
  git(base, 'init', '-q', '--bare', bare);
  git(worker, 'remote', 'add', 'origin', bare);
  const wt = addWorktree(home, 'worker', 'F-002-T-01', 'feature/h-t01');
  // Worktree mới: KHÔNG có .husky/_ (husky chưa chạy ở đây, bị .gitignore) — run.sh phải tự dựng
  assert.equal(fs.existsSync(path.join(wt, '.husky', '_')), false);
  const before = run('git', ['-C', wt, 'push', 'origin', 'feature/h-t01'], { env });
  assert.equal(before.status, 0, 'chưa chạy run.sh: worktree chưa có hook (lỗ đã biết, ghi ở README)');
  const r = run('sh', [path.join(wf, 'run.sh'), 'test', wt, 'worker'], { cwd: home });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /hook_chặn_push=đã chép/);
  git(wt, 'commit', '-q', '--allow-empty', '-m', 'x');
  const after = run('git', ['-C', wt, 'push', 'origin', 'feature/h-t01'], { env });
  assert.notEqual(after.status, 0, 'sau run.sh: push từ worktree bị chặn');
  assert.match(after.stderr, /chỉ Đại ca được push/);
  assert.equal(git(wt, 'status', '--porcelain'), '', 'hook chép vào worktree không lọt vào git');

  const conf = path.join(wf, 'repos.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^worker\s.*$/m, 'worker develop'));
  const owner = run('git', ['-C', worker, 'push', 'origin', 'main'], { env: { ...env, OWNER_PUSH: '1' } });
  assert.notEqual(owner.status, 0, 'dòng thiếu cột: chặn, không đoán');
  assert.match(owner.stderr, /không đọc được dòng của repo này/);
});

test('install-kit --home: --repo sai thì dừng trước khi chép gì', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-home-bad-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  makeRepo(path.join(base, 'api'));
  const r = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), base, '--home', '--repo', 'apii']);
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(base, 'workflow')), false, 'không để lại nhà chung cài dở');
  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), base, '--home', '--repo', 'api']).status, 0);
});

// ---------- Hồi quy sau review vòng 3 ----------

test('install-kit --home: đường dẫn qua symlink và --repo có dấu / cuối vẫn bật đúng repo', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-home-sym-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  makeRepo(path.join(base, 'real', 'h', 'api'));
  fs.symlinkSync(path.join(base, 'real'), path.join(base, 'link'));
  const r = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), path.join(base, 'link', 'h'), '--home', '--repo', 'api/']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(fs.readFileSync(path.join(base, 'real', 'h', 'workflow', 'repos.conf'), 'utf8'), /^api\s+develop\s+mr/m);
  assert.notEqual(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), path.join(base, 'x'), '--home', '--repo', 'a/b']).status, 0);
});

test('hooks/install.sh: thư mục hook tương đối do team theo dõi (.githooks) thì hook kit bị bỏ qua cục bộ, không thành file lạ', t => {
  const { home, wf } = createHome(t);
  const web = path.join(home, 'web');
  makeRepo(web);
  fs.mkdirSync(path.join(web, '.githooks'));
  fs.writeFileSync(path.join(web, '.githooks', 'pre-commit'), '#!/bin/sh\n', { mode: 0o755 });
  git(web, 'add', '.githooks/pre-commit');
  git(web, 'commit', '-q', '-m', 'hooks');
  git(web, 'config', 'core.hooksPath', '.githooks');
  fs.appendFileSync(path.join(wf, 'repos.conf'), 'web develop mr feature/\n');
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  assert.ok(fs.existsSync(path.join(web, '.githooks', 'pre-push')));
  assert.equal(git(web, 'status', '--porcelain'), '', 'hook kit không hiện thành file lạ');
});

test('watch.sh --lint: file luồng lưu kiểu Windows (CRLF) không báo lỗi sai', t => {
  const { home, wf } = createHome(t);
  writeUnit(wf, 'api', 'api');
  writeUnit(wf, 'worker', 'worker');
  fs.writeFileSync(path.join(wf, 'streams', 'push.conf'), 'api\r\nworker  fix/x\r\n');
  fs.writeFileSync(path.join(wf, 'repos.conf'), fs.readFileSync(path.join(wf, 'repos.conf'), 'utf8').replace(/\n/g, '\r\n'));
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const r = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: home });
  assert.equal(r.status, 0, r.stdout);
});

test('một repo có UNIT_REPO trỏ repo con (bố cục bản thử): hook cũng cài vào repo con, --check báo khi thiếu', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-proto-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'docs');
  makeRepo(root);
  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), root]).status, 0);
  const sub = path.join(root, 'api');
  makeRepo(sub);
  fs.writeFileSync(path.join(root, 'workflow', 'stack', 'api.sh'), 'UNIT_REPO=api   # repo con\nstack_test() { :; }\n');
  assert.equal(run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh'), '--check'], { cwd: root }).status, 1);
  assert.equal(run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh')], { cwd: root }).status, 0);
  assert.ok(fs.readFileSync(path.join(sub, '.git', 'hooks', 'pre-push'), 'utf8').includes('workflow-multi-agent: block-push'));
  assert.equal(run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh'), '--check'], { cwd: root }).status, 0);
});

test('agent.js nhà chung: việc chờ ở hai repo thì mỗi lượt một repo, đúng phiên của repo đó; wake --new báo phiên mới', t => {
  const { wf, home, env, base, callLog } = createHome(t);
  const agentSh = path.join(wf, 'agent.sh');
  const task = (f, id, repo, to) => [`${f}/tasks/${id}.md`, `---\nid: ${id}\ntitle: x\nstatus: ready\nto: ${to}\nassignee: coder-01\ntester: tester-01\nrepo: ${repo}\n---\n`];
  const runCoder = () => JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  writeFeature(wf, Object.fromEntries([task('F-001-a', 'T-01', 'api', 'coder-01')]));
  const a1 = runCoder();
  writeFeature(wf, Object.fromEntries([task('F-001-a', 'T-01', 'api', 'none'), task('F-002-b', 'T-01', 'worker', 'coder-01')]));
  const w1 = runCoder();
  // cả hai việc cùng chờ coder-01
  writeFeature(wf, Object.fromEntries([task('F-001-a', 'T-01', 'api', 'coder-01'), task('F-002-b', 'T-01', 'worker', 'coder-01')]));
  const t3 = runCoder();
  assert.equal(t3.repo, 'api', 'lượt này chỉ một repo');
  assert.equal(t3.sessionId, a1.sessionId, 'đúng phiên của api');
  assert.match(readCalls(callLog)[2].prompt, /F-001-a\/tasks\/T-01\.md/);
  assert.doesNotMatch(readCalls(callLog)[2].prompt, /F-002-b/, 'việc của worker để lượt sau');
  writeFeature(wf, Object.fromEntries([task('F-001-a', 'T-01', 'api', 'none')]));
  const t4 = runCoder();
  assert.equal(t4.repo, 'worker');
  assert.equal(t4.sessionId, w1.sessionId);

  // lời nhắn không kèm việc: ô phiên riêng, không lấy phiên repo gần nhất
  writeFeature(wf, Object.fromEntries([task('F-002-b', 'T-01', 'worker', 'none')]));
  const m = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--msg', 'hoi nhanh', '--json'], { cwd: home, env }).stdout);
  assert.equal(m.mode, 'new');
  assert.ok(![a1.sessionId, w1.sessionId].includes(m.sessionId));

  // wake --new với agent tự sinh session (opencode): báo phiên mới, không phải phiên cũ của repo
  fs.writeFileSync(path.join(base, 'bin', 'opencode'), `#!/usr/bin/env node
const a = process.argv.slice(2); const i = a.indexOf('--session');
const s = i >= 0 ? a[i + 1] : 'ses_' + Math.random().toString(16).slice(2, 10);
setTimeout(() => { console.log(JSON.stringify({ type: 'text', sessionID: s, part: { text: 'ok' } }));
console.log(JSON.stringify({ type: 'step_finish', sessionID: s, part: { cost: 0 } })); }, 300);
`, { mode: 0o755 });
  const agentsFile = path.join(wf, 'agents.txt');
  fs.writeFileSync(agentsFile, fs.readFileSync(agentsFile, 'utf8').replace(/^coder-02\s.*$/m, 'coder-02 coder auto opencode --model x'));
  const first = JSON.parse(run('sh', [agentSh, 'run', 'coder-02', '--msg', 'x', '--repo', 'api', '--json'], { cwd: home, env }).stdout);
  const w = JSON.parse(run('sh', [agentSh, 'wake', 'coder-02', '--new', '--msg', 'y', '--repo', 'api', '--json'], { cwd: home, env }).stdout);
  assert.notEqual(w.sessionId, first.sessionId, 'wake --new không báo phiên cũ');
  run('sh', [agentSh, 'wait', 'coder-02', '--timeout', '1'], { cwd: home, env });
});

// ---------- Chuyển bản thử sang nhà chung, hook gộp tay bị cũ ----------

test('hook gộp tay với hook của team: phần kit bản cũ thì --check và cài lại báo gộp lại, không ghi đè phần của team', t => {
  const { home, wf } = createHome(t);
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home }).status, 0);
  const hook = path.join(home, 'api', '.git', 'hooks', 'pre-push');
  // Đại ca gộp tay: phần kit (đã điền đúng nhà chung) + phần của team phía sau
  fs.writeFileSync(hook, fs.readFileSync(hook, 'utf8') + '# --- phần của team ---\necho team-lint\n');
  assert.equal(run('sh', [path.join(wf, 'hooks', 'install.sh'), '--check'], { cwd: home }).status, 0, 'gộp tay, đúng nhà chung, đúng phiên bản: đạt');
  // Kit lên phiên bản mới: phần kit trong hook gộp tay thành bản cũ
  fs.writeFileSync(hook, fs.readFileSync(hook, 'utf8').replace(/version \d+/, 'version 1'));
  const check = run('sh', [path.join(wf, 'hooks', 'install.sh'), '--check'], { cwd: home });
  assert.notEqual(check.status, 0);
  assert.match(check.stdout, /bản cũ \(phiên bản 1/);
  const inst = run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home });
  assert.notEqual(inst.status, 0);
  assert.match(fs.readFileSync(hook, 'utf8'), /echo team-lint/, 'không ghi đè phần của team');
  // Hook thuần của kit bản cũ: cài lại thì tự làm mới
  const wh = path.join(home, 'worker', '.husky', 'pre-push');
  fs.writeFileSync(wh, fs.readFileSync(wh, 'utf8').replace(/version \d+/, 'version 1'));
  assert.notEqual(run('sh', [path.join(wf, 'hooks', 'install.sh'), '--check'], { cwd: home }).status, 0);
  run('sh', [path.join(wf, 'hooks', 'install.sh')], { cwd: home });
  assert.doesNotMatch(fs.readFileSync(wh, 'utf8'), /version 1\b/);
});

test('chuyển từ một repo sang nhà chung khi coder đang làm dở: lượt đầu dùng tiếp phiên cũ rồi gắn với repo đó', t => {
  const { wf, home, env, callLog } = createHome(t);
  const sid = '33333333-3333-3333-3333-333333333333';
  fs.mkdirSync(path.join(wf, '.run', 'sessions'), { recursive: true });
  // Phiên của bản cài một repo: có sessionId, chưa có byRepo
  fs.writeFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), JSON.stringify({ id: 'coder-01', tool: 'claude', sessionId: sid, history: [{ sessionId: sid, tool: 'claude' }] }));
  writeFeature(wf, { 'F-001-a/tasks/T-01.md': '---\nid: T-01\ntitle: x\nstatus: in_progress\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: api\n---\n' });
  const r = JSON.parse(run('sh', [path.join(wf, 'agent.sh'), 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  assert.equal(r.mode, 'resumed');
  assert.equal(r.sessionId, sid);
  assert.equal(readCalls(callLog)[0].sessionId, sid);
  const saved = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(saved.byRepo.api.sessionId, sid);
  // repo khác sau đó: phiên mới, không dùng lại phiên của api
  const w = JSON.parse(run('sh', [path.join(wf, 'agent.sh'), 'run', 'coder-01', '--msg', 'x', '--repo', 'worker', '--json'], { cwd: home, env }).stdout);
  assert.equal(w.mode, 'new');
});

// ---------- Hồi quy sau review vòng 4 ----------

test('một repo có repo con (UNIT_REPO): hook của repo con đọc DELIVERY=mr của repo gốc, chặn push thẳng lên nhánh chính', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-proto-mr-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'docs');
  makeRepo(root);
  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), root]).status, 0);
  const conf = path.join(root, 'workflow', 'project.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^BASE_BRANCH=.*$/m, 'BASE_BRANCH=develop').replace(/^DELIVERY=.*$/m, 'DELIVERY=mr'));
  const sub = path.join(root, 'api');
  makeRepo(sub);
  fs.writeFileSync(path.join(root, 'workflow', 'stack', 'api.sh'), 'UNIT_REPO=api\nstack_test() { :; }\n');
  assert.equal(run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh')], { cwd: root }).status, 0);
  const bare = path.join(base, 'api.git');
  git(base, 'init', '-q', '--bare', bare);
  git(sub, 'remote', 'add', 'origin', bare);
  const ownerEnv = { ...process.env, OWNER_PUSH: '1' };
  const toBase = run('git', ['-C', sub, 'push', 'origin', 'develop'], { env: ownerEnv });
  assert.notEqual(toBase.status, 0, 'DELIVERY=mr của repo gốc chặn push thẳng lên develop của repo con');
  assert.match(toBase.stderr, /DELIVERY=mr/);
  assert.equal(run('git', ['-C', sub, 'push', 'origin', 'main'], { env: ownerEnv }).status, 0);
});

test('chuyển sang nhà chung: lượt chỉ có lời nhắn không làm mất phiên dở; phiên dở chỉ gắn vào đúng repo của việc nó đang làm', t => {
  const { wf, home, env } = createHome(t);
  const sid = '44444444-4444-4444-4444-444444444444';
  const agentSh = path.join(wf, 'agent.sh');
  fs.mkdirSync(path.join(wf, '.run', 'sessions'), { recursive: true });
  // Phiên của bản cài một repo đang làm F-001 T-02 (repo worker)
  fs.writeFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), JSON.stringify({ id: 'coder-01', tool: 'claude', sessionId: sid, lastTask: 'F-001 T-02', history: [{ sessionId: sid, tool: 'claude' }] }));
  const task = (id, repo, to) => [`F-001-a/tasks/${id}.md`, `---\nid: ${id}\ntitle: x\nstatus: in_progress\nto: ${to}\nassignee: coder-01\ntester: tester-01\nrepo: ${repo}\n---\n`];
  writeFeature(wf, Object.fromEntries([task('T-01', 'api', 'none'), task('T-02', 'worker', 'none')]));
  // Lượt chỉ có lời nhắn (Telegram): ô '*', phiên mới, không đụng phiên dở
  const m = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--msg', 'tien do?', '--json'], { cwd: home, env }).stdout);
  assert.equal(m.mode, 'new');
  assert.notEqual(m.sessionId, sid);
  // Cả hai việc cùng chờ: lượt đầu là api (theo tên) => phiên mới; phiên dở để dành cho worker
  writeFeature(wf, Object.fromEntries([task('T-01', 'api', 'coder-01'), task('T-02', 'worker', 'coder-01')]));
  const a = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  assert.equal(a.repo, 'api');
  assert.notEqual(a.sessionId, sid, 'api không lấy phiên của worker');
  writeFeature(wf, Object.fromEntries([task('T-01', 'api', 'none')]));
  const w = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  assert.equal(w.repo, 'worker');
  assert.equal(w.mode, 'resumed');
  assert.equal(w.sessionId, sid, 'worker dùng tiếp phiên dở');
  const saved = JSON.parse(fs.readFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(saved.byRepo.worker.sessionId, sid);
  assert.equal(saved.legacySessionId, undefined, 'đã gắn xong thì hết phiên chờ gắn');
});

test('agent.js nhà chung: file chờ không ghi repo: không kéo việc của repo thật sang ô phiên *', t => {
  const { wf, home, env, callLog } = createHome(t);
  const agentSh = path.join(wf, 'agent.sh');
  writeFeature(wf, { 'F-001-a/tasks/T-01.md': '---\nid: T-01\ntitle: x\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\nrepo: api\n---\n' });
  const a1 = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  writeFeature(wf, { 'F-001-a/tasks/T-02.md': '---\nid: T-02\ntitle: y\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n' });
  const a2 = JSON.parse(run('sh', [agentSh, 'run', 'coder-01', '--json'], { cwd: home, env }).stdout);
  assert.equal(a2.repo, 'api');
  assert.equal(a2.sessionId, a1.sessionId);
  assert.doesNotMatch(readCalls(callLog)[1].prompt, /T-02/, 'việc không ghi repo: để lượt sau');
});

// ---------- Hồi quy sau review vòng 5 ----------

test('chuyển sang nhà chung: phiên dở đang sửa lỗi (nhãn B-) gắn đúng repo của việc mà lỗi trỏ tới', t => {
  const { wf, home, env } = createHome(t);
  const sid = '55555555-5555-5555-5555-555555555555';
  fs.mkdirSync(path.join(wf, '.run', 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(wf, '.run', 'sessions', 'coder-01.json'), JSON.stringify({ id: 'coder-01', tool: 'claude', sessionId: sid, lastTask: 'F-001 B-01' }));
  writeFeature(wf, {
    'F-001-a/tasks/T-02.md': '---\nid: T-02\ntitle: x\nstatus: reopened\nto: none\nassignee: coder-01\ntester: tester-01\nrepo: worker\n---\n',
    'F-001-a/bugs/B-01.md': '---\nid: B-01\ntitle: loi\ntask: T-02\nfrom: tester-01\nto: none\nstatus: open\nkind: bug\n---\n',
  });
  const a = JSON.parse(run('sh', [path.join(wf, 'agent.sh'), 'run', 'coder-01', '--msg', 'x', '--repo', 'api', '--json'], { cwd: home, env }).stdout);
  assert.equal(a.mode, 'new', 'api không lấy phiên đang sửa lỗi của worker');
  const w = JSON.parse(run('sh', [path.join(wf, 'agent.sh'), 'run', 'coder-01', '--msg', 'y', '--repo', 'worker', '--json'], { cwd: home, env }).stdout);
  assert.equal(w.sessionId, sid);
});

test('repo con (UNIT_REPO) có hook gộp tay bản cũ: --check báo kèm dòng cần điền, thêm dòng mà chưa gộp lại thì vẫn báo cũ', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-proto-merge-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'docs');
  makeRepo(root);
  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), root]).status, 0);
  const sub = path.join(root, 'api');
  makeRepo(sub);
  fs.writeFileSync(path.join(root, 'workflow', 'stack', 'api.sh'), 'UNIT_REPO=api\nstack_test() { :; }\n');
  assert.equal(run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh')], { cwd: root }).status, 0);
  const hook = path.join(sub, '.git', 'hooks', 'pre-push');
  // Hook gộp tay từ bản kit cũ (phiên bản 2, chưa có dòng _wf_conf_path) + phần của team
  const old = fs.readFileSync(hook, 'utf8').replace(/version \d+/, 'version 2').replace(/^_wf_conf_path=.*\n/m, '') + 'echo team\n';
  fs.writeFileSync(hook, old);
  const check = run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh'), '--check'], { cwd: root });
  assert.notEqual(check.status, 0);
  assert.match(check.stdout, /_wf_conf_path='.*project\.conf'/, 'chỉ đúng dòng cần điền');
  // Chỉ thêm dòng mà không gộp lại logic mới: vẫn là bản cũ
  fs.writeFileSync(hook, old.replace("_wf_repo=''\n", `_wf_repo=''\n_wf_conf_path='${path.join(root, 'workflow', 'project.conf')}'\n`));
  const check2 = run('sh', [path.join(root, 'workflow', 'hooks', 'install.sh'), '--check'], { cwd: root });
  assert.notEqual(check2.status, 0, 'phần kit bản cũ không đọc dòng đó: không được báo đạt');
  assert.match(check2.stdout, /bản cũ/);
});
