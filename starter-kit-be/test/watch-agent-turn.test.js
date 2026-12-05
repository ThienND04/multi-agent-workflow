'use strict';

// Kiểm nối hai phía đầu-cuối (end-to-end) giữa agent.js và watch.sh qua file .run/<ID>.turn:
// watch.sh đánh thức agent auto qua agent.js -> CLI claude giả chạy -> agent.js phân loại lỗi và ghi .run/<ID>.turn ->
// watch.sh ở vòng quét tiếp theo đọc .turn và xử lý (chạy lại transient đúng 1 lần, tạm dừng auth/denied kèm gợi ý,
// tạm dừng quota tới retry_after cho các agent cùng công cụ rồi tự chạy lại khi tới giờ).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const NOTIFY_SEPARATOR = /\n@@@\n/;
const WAIT_TIMEOUT_MS = 15000;
const QUOTA_RESET_WAIT_SEC = 4;

const AGENTS_TXT = [
  'master-01     master    manual  phiên chat chính',
  'coder-01      coder     auto    claude --permission-mode acceptEdits',
  'tester-01     tester    auto    claude --permission-mode acceptEdits',
].join('\n') + '\n';

// CLI claude giả: đọc kịch bản từng lượt từ MOCK_PLAN (mảng các bước { mode, resetInSec }) theo bộ đếm MOCK_IDX,
// ghi lại thông tin lời gọi vào MOCK_CALL_LOG rồi mô phỏng đúng kiểu lỗi hoặc kết quả thành công của Claude Code.
const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');

const args = process.argv.slice(2);
const flag = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const resumeId = flag('--resume');
const sessionId = resumeId || flag('--session-id') || crypto.randomUUID();
const prompt = args[args.length - 1] || '';

const idxFile = process.env.MOCK_IDX;
const idx = fs.existsSync(idxFile) ? Number(fs.readFileSync(idxFile, 'utf8').trim()) : 0;
fs.writeFileSync(idxFile, String(idx + 1));

const plan = JSON.parse(fs.readFileSync(process.env.MOCK_PLAN, 'utf8'));
const step = plan[idx] || { mode: 'ok' };
fs.appendFileSync(
  process.env.MOCK_CALL_LOG,
  JSON.stringify({ idx, mode: step.mode, sessionId, resumed: Boolean(resumeId), prompt }) + '\\n'
);

const emit = o => console.log(JSON.stringify(o));

if (step.mode === 'transient') {
  console.error('read ECONNRESET');
  process.exit(1);
}
if (step.mode === 'auth') {
  console.error('Error: Authentication required. Please run /login');
  process.exit(1);
}
if (step.mode === 'quota') {
  const resetAt = step.resetAt || (Math.floor(Date.now() / 1000) + Number(step.resetInSec || 4));
  console.error('Claude usage limit reached|' + resetAt);
  process.exit(1);
}
if (step.mode === 'denied') {
  console.error('tool call auto-denied: Bash');
}

emit({ type: 'system', subtype: 'init', session_id: sessionId });
emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'xong việc' }] }, session_id: sessionId });
emit({ type: 'result', is_error: false, result: 'xong việc', session_id: sessionId, total_cost_usd: 0.01 });
`;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(fn, what, ms = WAIT_TIMEOUT_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(50);
  }
  throw new Error(`hết giờ chờ: ${what}`);
}

function createE2EProject(t, plan) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-watch-turn-e2e-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');

  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  fs.writeFileSync(path.join(bin, 'claude'), MOCK_CLAUDE, { mode: 0o755 });
  const planFile = path.join(base, 'mock-plan.json');
  const idxFile = path.join(base, 'mock-idx.txt');
  const callLog = path.join(base, 'calls.jsonl');
  fs.writeFileSync(planFile, JSON.stringify(plan));

  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  fs.writeFileSync(
    path.join(wf, 'notify.sh'),
    '#!/usr/bin/env sh\nmkdir -p "$(dirname "$0")/.run"\nprintf \'%s\\n@@@\\n\' "$1" >> "$(dirname "$0")/.run/notify.log"\n'
  );

  const featDir = path.join(wf, 'F-001-demo');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(featDir, 'SPEC.md'),
    '---\nid: F-001\ntitle: Demo\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n'
  );
  fs.writeFileSync(
    path.join(featDir, 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Việc thử\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n'
  );

  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    MOCK_PLAN: planFile,
    MOCK_IDX: idxFile,
    MOCK_CALL_LOG: callLog,
  };
  for (const key of ['WORKFLOW_HEADLESS', 'SANDBOX_RUNTIME', 'OWNER_PUSH', 'WAKE_INIT_WAIT_MS', 'NODE_OPTIONS']) {
    delete env[key];
  }

  const p = { base, repo, wf, runDir, env };
  p.runFile = name => path.join(runDir, name);
  p.hasRun = name => fs.existsSync(p.runFile(name));
  p.readRun = name => fs.readFileSync(p.runFile(name), 'utf8');
  p.watch = (...args) => run('sh', [path.join(wf, 'watch.sh'), ...args], { cwd: repo, env });
  p.once = () => {
    const r = p.watch('--once', '--no-monitor', '--no-telegram');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r;
  };
  p.calls = () => (fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
  p.turn = id => {
    const file = p.runFile(`${id}.turn`);
    if (!fs.existsSync(file)) return null;
    return Object.fromEntries(fs.readFileSync(file, 'utf8').trim().split(/\s+/).map(tok => tok.split('=')));
  };
  p.session = id => {
    const file = p.runFile(path.join('sessions', `${id}.json`));
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  };
  p.notifications = () => (p.hasRun('notify.log') ? p.readRun('notify.log').split(NOTIFY_SEPARATOR).filter(Boolean) : []);
  p.notificationsMatching = re => p.notifications().filter(n => re.test(n));
  p.waitTurnDone = async (id, turns) => {
    await waitFor(
      () => !p.hasRun(`${id}.pid`) && p.turn(id) !== null && p.calls().length >= turns && (p.session(id)?.turnCount || 0) >= turns,
      `${id} xong lượt ${turns}`
    );
  };
  return p;
}

test('E2E agent.js -> watch.sh: lỗi transient được chạy lại đúng 1 lần kèm lời nhắc, hỏng tiếp không lặp', async t => {
  const p = createE2EProject(t, [{ mode: 'transient' }, { mode: 'transient' }]);

  // Vòng 1: watch.sh đánh thức coder-01 qua agent.js -> CLI lỗi ECONNRESET -> agent.js ghi reason=transient
  p.once();
  await p.waitTurnDone('coder-01', 1);
  const firstTurn = p.turn('coder-01');
  assert.equal(firstTurn.reason, 'transient');
  assert.equal(firstTurn.exit, '1');
  assert.equal(firstTurn.files, '1');

  // Vòng 2: watch.sh đọc .turn, chạy lại coder-01 đúng một lần kèm lời nhắc kiểm git status và bàn giao
  const retryRun = p.once();
  assert.match(retryRun.stdout, /Chạy lại coder-01 một lần: lượt trước bị ngắt \(transient, mã 1\)/);
  await p.waitTurnDone('coder-01', 2);
  const calls = p.calls();
  assert.equal(calls.length, 2);
  assert.match(calls[1].prompt, /lượt trước bị ngắt \(transient, mã 1\)/);
  assert.equal(p.turn('coder-01').reason, 'transient');

  // Vòng 3: cùng chữ ký file đã chạy lại một lần (.retried) nên không đánh thức lần 3
  p.once();
  assert.equal(p.calls().length, 2);
  assert.equal(p.hasRun('coder-01.paused'), false);
});

test('E2E agent.js -> watch.sh: lỗi auth tạm dừng agent kèm gợi ý đăng nhập và --resume cho chạy lại', async t => {
  const p = createE2EProject(t, [{ mode: 'auth' }, { mode: 'ok' }]);

  p.once();
  await p.waitTurnDone('coder-01', 1);
  assert.equal(p.turn('coder-01').reason, 'auth');
  assert.equal(p.turn('coder-01').exit, '1');

  // Vòng sau: watch.sh đọc .turn, tạm dừng coder-01 và gửi đúng 1 thông báo kèm lệnh sửa + --resume
  p.once();
  assert.equal(p.hasRun('coder-01.paused'), true);
  assert.match(p.readRun('coder-01.paused'), /lỗi đăng nhập claude.*claude \/login/);
  const notes = p.notificationsMatching(/^Tạm dừng coder-01/);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Tạm dừng coder-01: claude báo cần đăng nhập/);
  assert.match(notes[0], /claude \/login/);
  assert.match(notes[0], /sh workflow\/watch\.sh --resume coder-01/);
  assert.equal(p.calls().length, 1);

  // Quét lại khi đang tạm dừng: không đánh thức, không báo lặp
  p.once();
  assert.equal(p.calls().length, 1);
  assert.equal(p.notificationsMatching(/^Tạm dừng coder-01/).length, 1);

  // Đại ca chạy --resume: lượt tiếp theo chạy bình thường và ghi reason=ok
  const resumed = p.watch('--resume', 'coder-01');
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(p.hasRun('coder-01.paused'), false);
  p.once();
  await p.waitTurnDone('coder-01', 2);
  assert.equal(p.turn('coder-01').reason, 'ok');
  assert.equal(p.turn('coder-01').exit, '0');
  assert.equal(p.hasRun('coder-01.paused'), false);
});

test('E2E agent.js -> watch.sh: auto-denied (mã thoát 0) bị agent.js đổi thành reason=denied exit=1 và watch.sh tạm dừng kèm gợi ý allow', async t => {
  const p = createE2EProject(t, [{ mode: 'denied' }]);

  p.once();
  await p.waitTurnDone('coder-01', 1);
  const turn = p.turn('coder-01');
  assert.equal(turn.reason, 'denied');
  assert.equal(turn.exit, '1');

  p.once();
  assert.equal(p.hasRun('coder-01.paused'), true);
  assert.match(p.readRun('coder-01.paused'), /claude từ chối quyền/);
  const notes = p.notificationsMatching(/^Tạm dừng coder-01/);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Tạm dừng coder-01: claude tự từ chối quyền \(auto-denied\)/);
  assert.match(notes[0], /permissions\.allow/);
  assert.match(notes[0], /sh workflow\/watch\.sh --resume coder-01/);

  // Quét lại: vẫn tạm dừng, không đánh thức lại và không báo thêm
  p.once();
  assert.equal(p.calls().length, 1);
  assert.equal(p.notificationsMatching(/^Tạm dừng coder-01/).length, 1);
});

test('E2E agent.js -> watch.sh: quota tạm dừng mọi agent cùng công cụ tới retry_after rồi tự chạy lại khi tới giờ', async t => {
  const p = createE2EProject(t, [{ mode: 'quota', resetInSec: QUOTA_RESET_WAIT_SEC }, { mode: 'ok' }]);

  // Vòng 1: coder-01 gặp quota -> agent.js đọc mốc epoch ghi vào retry_after của .turn
  p.once();
  await p.waitTurnDone('coder-01', 1);
  const turn1 = p.turn('coder-01');
  assert.equal(turn1.reason, 'quota');
  assert.equal(turn1.exit, '1');
  const retryAfter = Number(turn1.retry_after);
  assert.ok(retryAfter > Math.floor(Date.now() / 1000), `retry_after (${retryAfter}) phải ở tương lai`);

  // Vòng 2 (trước giờ hồi): watch.sh tạm dừng cả coder-01 và tester-01 (cùng dùng claude) tới retry_after
  p.once();
  assert.equal(p.hasRun('coder-01.paused'), true);
  assert.equal(p.hasRun('tester-01.paused'), true);
  assert.match(p.readRun('coder-01.paused'), new RegExp(`until=${retryAfter}`));
  assert.match(p.readRun('tester-01.paused'), new RegExp(`until=${retryAfter}`));
  assert.equal(p.calls().length, 1, 'đang chờ hết hạn mức nên chưa chạy lại');
  const pauseNotes = p.notificationsMatching(/^Hết hạn mức/);
  assert.equal(pauseNotes.length, 1);
  assert.match(pauseNotes[0], /^Hết hạn mức claude \(báo từ lượt của coder-01\): tạm dừng coder-01 tester-01/);

  // Chờ qua mốc retry_after
  const waitMs = (retryAfter + 1) * 1000 - Date.now();
  if (waitMs > 0) await sleep(waitMs);

  // Vòng 3 (đã tới giờ hồi): watch.sh gỡ tạm dừng, gửi tin báo gộp và tự chạy lại coder-01 một lần
  const backRun = p.once();
  assert.match(backRun.stdout, /Chạy lại coder-01 một lần: lượt trước bị ngắt \(quota, mã 1\)/);
  assert.equal(p.hasRun('coder-01.paused'), false);
  assert.equal(p.hasRun('tester-01.paused'), false);
  await p.waitTurnDone('coder-01', 2);

  const calls = p.calls();
  assert.equal(calls.length, 2);
  assert.match(calls[1].prompt, /lượt trước bị ngắt \(quota, mã 1\)/);
  assert.equal(p.turn('coder-01').reason, 'ok');
  assert.equal(p.turn('coder-01').exit, '0');
  const backNotes = p.notificationsMatching(/^Hết giờ chờ hạn mức/);
  assert.equal(backNotes.length, 1);
  assert.match(backNotes[0], /^Hết giờ chờ hạn mức, watch\.sh cho chạy lại: coder-01 tester-01/);
  assert.equal(p.notificationsMatching(/^Hết hạn mức/).length, 1);

  // Vòng 4: lượt vừa rồi thành công nên không chạy lại hay tạm dừng nữa
  p.once();
  assert.equal(p.calls().length, 2);
  assert.equal(p.hasRun('coder-01.paused'), false);
});
