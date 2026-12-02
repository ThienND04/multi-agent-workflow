'use strict';

// Kiểm các phần "chịu lỗi" của agent.js:
// - phân loại lượt hỏng (classifyFailure, parseQuotaReset) và file .run/<ID>.turn;
// - tự mở phiên mới khi ngữ cảnh to hay cache nguội (sessionRotateReason, ctxTokensOf, lastCtxTokens, `agent.sh use`);
// - đánh thức từ sandbox: dòng .pid "<pid> ns=.. boot=..", worker không khởi động được thì thoát mã 4, khoá .lock;
// - hộp thư Master báo "dead:<agent>" khi agent hỏng công cụ.
// Hàm thuần lấy thẳng từ agent.js (require); phần còn lại chạy trong dự án tạm cài kit thật, CLI claude giả theo MOCK_MODE.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const AGENT_JS = path.join(KIT_DIR, 'workflow', 'agent.js');
const { classifyFailure, parseQuotaReset, sessionRotateReason, ctxTokensOf, failPatterns } = require(AGENT_JS);

const EXIT_STATE = 3;
const EXIT_ENV = 4;
const NOW_SEC = 1_700_000_000;
const QUOTA_DEFAULT_WAIT_SEC = 3600;
const FAST_POLL_MS = '100';
const HAS_PROC_NS = fs.existsSync('/proc/self/ns/pid');
const REAL_BOOT_ID = fs.existsSync('/proc/sys/kernel/random/boot_id')
  ? fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
  : '';

const AGENTS_TXT = [
  'master-01    master    manual  phiên chat chính',
  'coder-01     coder     auto    claude --permission-mode acceptEdits',
  'tester-01    tester    auto    claude --permission-mode acceptEdits',
  '#team master-01: coder-01 tester-01',
].join('\n') + '\n';

// CLI claude giả. MOCK_MODE: ok | auth | quota | denied-exit0 | tool-noise. MOCK_CTX: cỡ ngữ cảnh in trong usage.
const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const flag = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const resumeId = flag('--resume');
const sessionId = resumeId || flag('--session-id') || crypto.randomUUID();
fs.appendFileSync(process.env.MOCK_CALL_LOG, JSON.stringify({ sessionId, resumed: Boolean(resumeId), pid: process.pid }) + '\\n');
const mode = process.env.MOCK_MODE || 'ok';
const ctx = Number(process.env.MOCK_CTX || 0);
const emit = o => console.log(JSON.stringify(o));
setTimeout(() => {
  if (mode === 'auth') { console.error('Error: Authentication required. Please run /login'); process.exit(1); }
  if (mode === 'quota') { console.error('Claude usage limit reached|' + process.env.MOCK_RESET); process.exit(1); }
  if (mode === 'denied-exit0') console.error('tool call auto-denied: Bash');
  emit({ type: 'system', subtype: 'init', session_id: sessionId });
  if (mode === 'tool-noise') {
    emit({ type: 'user', message: { content: [{ type: 'tool_result', content: 'auto-denied unauthorized usage limit reached' }] } });
  }
  const usage = ctx ? { input_tokens: ctx - 100, cache_read_input_tokens: 100, output_tokens: 5 } : undefined;
  emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'xong việc' }], usage }, session_id: sessionId });
  // usage của result là tổng cả lượt (to hơn ngữ cảnh thật): agent.js phải ưu tiên số của tin assistant
  emit({ type: 'result', is_error: false, result: 'xong việc', session_id: sessionId, total_cost_usd: 0.01, usage: ctx ? { input_tokens: ctx * 3 } : undefined });
}, Number(process.env.MOCK_SLEEP_MS || 0));
`;

// Chặn worker (--require qua NODE_OPTIONS): BLOCK_MODE=exit thì thoát ngay, hang thì treo, để payload không bao giờ bị xoá
const BLOCK_WORKER_JS = `if (process.argv.includes('_worker')) {
  if (process.env.BLOCK_MODE === 'hang') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60000);
  else process.exit(0);
}
`;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function createProject(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-resil-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.email', 't@example.com'], ['config', 'user.name', 'T']]) {
    assert.equal(run('git', ['-C', repo, ...args]).status, 0);
  }
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  assert.equal(run('git', ['-C', repo, 'add', 'README.md']).status, 0);
  assert.equal(run('git', ['-C', repo, 'commit', '-q', '-m', 'init']).status, 0);
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  fs.writeFileSync(path.join(bin, 'claude'), MOCK_CLAUDE, { mode: 0o755 });
  const blockWorker = path.join(base, 'block-worker.js');
  fs.writeFileSync(blockWorker, BLOCK_WORKER_JS);

  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  fs.mkdirSync(runDir, { recursive: true });
  const featDir = path.join(wf, 'F-001-demo');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(featDir, 'SPEC.md'), '---\nid: F-001\ntitle: Demo\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n');
  const taskFile = path.join(featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Làm thử\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n');

  const callLog = path.join(base, 'calls.jsonl');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MOCK_CALL_LOG: callLog, MOCK_SLEEP_MS: '0' };
  for (const key of ['WORKFLOW_HEADLESS', 'SANDBOX_RUNTIME', 'OWNER_PUSH', 'WAKE_INIT_WAIT_MS', 'FAIL_AUTH_RE', 'FAIL_DENIED_RE', 'FAIL_QUOTA_RE',
    'SESSION_MAX_CTX', 'SESSION_IDLE_MIN', 'SESSION_IDLE_CTX', 'NODE_OPTIONS', 'MOCK_MODE', 'MOCK_CTX']) {
    delete env[key];
  }

  const agentSh = (args, extraEnv = {}) => run('sh', ['workflow/agent.sh', ...args], { cwd: repo, env: { ...env, ...extraEnv } });
  const readCalls = () => (fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
  const readTurn = id => {
    const file = path.join(runDir, `${id}.turn`);
    if (!fs.existsSync(file)) return null;
    return Object.fromEntries(fs.readFileSync(file, 'utf8').trim().split(/\s+/).map(tok => tok.split('=')));
  };
  const readSession = id => JSON.parse(fs.readFileSync(path.join(runDir, 'sessions', `${id}.json`), 'utf8'));
  const runFile = name => path.join(runDir, name);
  return { base, repo, wf, runDir, env, taskFile, blockWorker, callLog, agentSh, readCalls, readTurn, readSession, runFile };
}

async function waitFor(fn, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`hết giờ chờ: ${what}`);
}

// Worker nền đã xong lượt thứ n: session ghi đủ số lượt và .pid đã bị xoá (.turn được ghi trước khi xoá .pid)
async function waitIdle(p, id, turns) {
  await waitFor(() => !fs.existsSync(p.runFile(`${id}.pid`)) && fs.existsSync(p.runFile('sessions', `${id}.json`)) && p.readSession(id).turnCount >= turns,
    `${id} xong lượt ${turns}`);
}

// ---------- classifyFailure ----------

test('classifyFailure: mã 0 sạch là ok, mã 0 mà stderr báo bị từ chối là denied và đổi thành mã 1', () => {
  assert.deepEqual(classifyFailure({ exitCode: 0, nowSec: NOW_SEC }), { reason: 'ok', exit: 0, retryAfter: 0 });
  assert.deepEqual(classifyFailure({ exitCode: 0, stderrText: 'tool call auto-denied: Bash', nowSec: NOW_SEC }), { reason: 'denied', exit: 1, retryAfter: 0 });
  assert.deepEqual(classifyFailure({ exitCode: 0, finalText: 'Permission to use Bash has been denied.', nowSec: NOW_SEC }), { reason: 'denied', exit: 1, retryAfter: 0 });
});

test('classifyFailure: auth, denied, transient khi mã khác 0; auth thắng quota và denied', () => {
  const classify = stderrText => classifyFailure({ exitCode: 1, stderrText, nowSec: NOW_SEC });
  assert.deepEqual(classify('Error: Authentication required. Please run /login'), { reason: 'auth', exit: 1, retryAfter: 0 });
  assert.equal(classify('Invalid API key').reason, 'auth');
  assert.equal(classify('OAuth token has expired').reason, 'auth');
  assert.deepEqual(classify('Claude requested permissions to use Bash, but you haven\'t granted it yet'), { reason: 'denied', exit: 1, retryAfter: 0 });
  assert.deepEqual(classify('read ECONNRESET'), { reason: 'transient', exit: 1, retryAfter: 0 });
  assert.equal(classify('unauthorized, quota exceeded, auto-denied').reason, 'auth');
  assert.equal(classify('quota exceeded, auto-denied').reason, 'quota');
  // giữ nguyên mã thoát gốc
  assert.equal(classifyFailure({ exitCode: 137, stderrText: 'Authentication required', nowSec: NOW_SEC }).exit, 137);
});

test('classifyFailure: quota đọc giờ hồi từ epoch, "in 15 minutes", không có giờ thì now + 3600', () => {
  const classify = stderrText => classifyFailure({ exitCode: 1, stderrText, nowSec: NOW_SEC });
  assert.deepEqual(classify('Claude usage limit reached|1764320400'), { reason: 'quota', exit: 1, retryAfter: 1764320400 });
  assert.deepEqual(classify('Rate limit hit, try again in 15 minutes'), { reason: 'quota', exit: 1, retryAfter: NOW_SEC + 15 * 60 });
  assert.deepEqual(classify('You have hit your limit'), { reason: 'quota', exit: 1, retryAfter: NOW_SEC + QUOTA_DEFAULT_WAIT_SEC });
  assert.equal(classify('429 Too Many Requests').retryAfter, NOW_SEC + QUOTA_DEFAULT_WAIT_SEC);
});

test('classifyFailure: timeout và stopped giữ mã thoát, không đọc mẫu lỗi; stopped thắng timeout', () => {
  assert.deepEqual(classifyFailure({ exitCode: 124, timedOut: true, stderrText: 'Authentication required', nowSec: NOW_SEC }), { reason: 'timeout', exit: 124, retryAfter: 0 });
  assert.deepEqual(classifyFailure({ exitCode: 1, stopped: true, stderrText: 'usage limit reached', nowSec: NOW_SEC }), { reason: 'stopped', exit: 1, retryAfter: 0 });
  assert.equal(classifyFailure({ exitCode: 143, stopped: true, timedOut: true, nowSec: NOW_SEC }).reason, 'stopped');
});

test('classifyFailure: chỉ so mẫu với stderr và câu cuối, hai nguồn gộp lại', () => {
  assert.equal(classifyFailure({ exitCode: 1, finalText: 'Please run /login', nowSec: NOW_SEC }).reason, 'auth');
  assert.equal(classifyFailure({ exitCode: 1, stderrText: 'please run', finalText: '/login', nowSec: NOW_SEC }).reason, 'transient');
  // không có stderr, không có câu cuối (đầu ra công cụ không được truyền vào): không thể khớp mẫu nào
  assert.equal(classifyFailure({ exitCode: 1, nowSec: NOW_SEC }).reason, 'transient');
  assert.equal(classifyFailure({ exitCode: 0, nowSec: NOW_SEC }).reason, 'ok');
});

test('failPatterns: mẫu mặc định không phân biệt hoa thường', () => {
  const patterns = failPatterns();
  assert.ok(patterns.auth.test('AUTHENTICATION REQUIRED'));
  assert.ok(patterns.quota.test('Usage Limit Reached'));
  assert.ok(patterns.denied.test('Auto-Denied'));
  assert.ok(!patterns.auth.test('chạy xong, không lỗi'));
});

test('FAIL_*_RE trong project.conf ghi đè mẫu mặc định; regex hỏng thì dùng lại mặc định', t => {
  const p = createProject(t);
  fs.appendFileSync(path.join(p.wf, 'project.conf'), 'FAIL_AUTH_RE=boom custom\nFAIL_DENIED_RE=nope\\d+\nFAIL_QUOTA_RE=([\n');
  const script = `
    const a = require(process.argv[1]);
    const p = a.failPatterns();
    const c = text => a.classifyFailure({ exitCode: 1, stderrText: text, nowSec: 1000 }).reason;
    console.log(JSON.stringify({ auth: p.auth.flags, custom: c('BOOM custom'), oldAuth: c('Authentication required'), denied: c('nope42'), quotaFallback: c('usage limit reached') }));
  `;
  const r = run(process.execPath, ['-e', script, path.join(p.wf, 'agent.js')], { cwd: p.repo });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /FAIL_QUOTA_RE trong project\.conf không phải regex hợp lệ/);
  const out = JSON.parse(r.stdout);
  assert.equal(out.auth, 'i');
  assert.equal(out.custom, 'auth');
  assert.equal(out.oldAuth, 'transient');
  assert.equal(out.denied, 'denied');
  assert.equal(out.quotaFallback, 'quota');
});

// ---------- parseQuotaReset ----------

test('parseQuotaReset: epoch sau dấu |, "in N phút/giờ/giây", "retry after"', () => {
  assert.equal(parseQuotaReset('usage limit reached|1764320400', NOW_SEC), 1764320400);
  assert.equal(parseQuotaReset('Please try again in 15 minutes', NOW_SEC), NOW_SEC + 900);
  assert.equal(parseQuotaReset('limit resets in 2 hours', NOW_SEC), NOW_SEC + 7200);
  assert.equal(parseQuotaReset('Retry after 30 seconds', NOW_SEC), NOW_SEC + 30);
  assert.equal(parseQuotaReset('retry in 1 min', NOW_SEC), NOW_SEC + 60);
  assert.equal(parseQuotaReset('Resets in 3 hrs', NOW_SEC), NOW_SEC + 3 * 3600);
});

test('parseQuotaReset: giờ trong ngày của máy ("resets 3pm", "resets at 14:30"), qua rồi thì sang ngày mai', () => {
  const at = (h, m = 0, d = 15) => Math.floor(new Date(2026, 0, d, h, m, 0, 0).getTime() / 1000);
  const morning = at(10);
  assert.equal(parseQuotaReset('Your limit resets 3pm', morning), at(15));
  assert.equal(parseQuotaReset('resets at 14:30', morning), at(14, 30));
  assert.equal(parseQuotaReset('resets 12pm', morning), at(12));
  assert.equal(parseQuotaReset('resets 12am', morning), at(0, 0, 16));
  assert.equal(parseQuotaReset('resets 9am', morning), at(9, 0, 16));
});

test('parseQuotaReset: không đọc được giờ thì trả 0 ("resets 3" mơ hồ, không có giờ)', () => {
  assert.equal(parseQuotaReset('resets 3', NOW_SEC), 0);
  assert.equal(parseQuotaReset('You have hit your limit', NOW_SEC), 0);
  assert.equal(parseQuotaReset('', NOW_SEC), 0);
  assert.equal(parseQuotaReset('limit|123', NOW_SEC), 0);
});

// ---------- sessionRotateReason, ctxTokensOf ----------

test('sessionRotateReason: ngữ cảnh quá SESSION_MAX_CTX thì mở phiên mới', () => {
  const limits = { maxCtx: 150000, idleMin: 60, idleCtx: 60000 };
  const reason = sessionRotateReason({ ctxTokens: 200000, lastUsedAt: new Date(NOW_SEC * 1000).toISOString(), nowMs: NOW_SEC * 1000, limits });
  assert.match(reason, /SESSION_MAX_CTX 150000/);
  assert.match(reason, /200000/);
  // đúng bằng ngưỡng thì chưa quá
  assert.equal(sessionRotateReason({ ctxTokens: 150000, lastUsedAt: '', nowMs: NOW_SEC * 1000, limits }), '');
});

test('sessionRotateReason: nghỉ lâu mà ngữ cảnh to (cache nguội) thì mở phiên mới, nghỉ lâu mà ngữ cảnh nhỏ thì giữ', () => {
  const limits = { maxCtx: 150000, idleMin: 60, idleCtx: 60000 };
  const nowMs = NOW_SEC * 1000;
  const minutesAgo = min => new Date(nowMs - min * 60000).toISOString();
  const idleBig = sessionRotateReason({ ctxTokens: 70000, lastUsedAt: minutesAgo(120), nowMs, limits });
  assert.match(idleBig, /SESSION_IDLE_MIN 60/);
  assert.match(idleBig, /SESSION_IDLE_CTX 60000/);
  assert.equal(sessionRotateReason({ ctxTokens: 30000, lastUsedAt: minutesAgo(600), nowMs, limits }), '', 'ngữ cảnh nhỏ: resume vẫn rẻ');
  assert.equal(sessionRotateReason({ ctxTokens: 70000, lastUsedAt: minutesAgo(5), nowMs, limits }), '', 'mới dùng: cache còn nóng');
  assert.equal(sessionRotateReason({ ctxTokens: 70000, lastUsedAt: minutesAgo(60), nowMs, limits }), '', 'đúng bằng ngưỡng nghỉ thì chưa quá');
});

test('sessionRotateReason: không có số ngữ cảnh (agy) thì giữ; số 0 tắt kiểm tương ứng; giờ dùng hỏng thì bỏ qua kiểm nghỉ', () => {
  const nowMs = NOW_SEC * 1000;
  const longAgo = new Date(nowMs - 1000 * 60000).toISOString();
  const limits = { maxCtx: 150000, idleMin: 60, idleCtx: 60000 };
  assert.equal(sessionRotateReason({ ctxTokens: undefined, lastUsedAt: longAgo, nowMs, limits }), '');
  assert.equal(sessionRotateReason({ ctxTokens: null, lastUsedAt: longAgo, nowMs, limits }), '');
  assert.equal(sessionRotateReason({ ctxTokens: '999999', lastUsedAt: longAgo, nowMs, limits }), '');

  assert.equal(sessionRotateReason({ ctxTokens: 9_000_000, lastUsedAt: new Date(nowMs).toISOString(), nowMs, limits: { ...limits, maxCtx: 0 } }), '', 'maxCtx 0 tắt kiểm ngữ cảnh to');
  assert.equal(sessionRotateReason({ ctxTokens: 100000, lastUsedAt: longAgo, nowMs, limits: { ...limits, idleMin: 0 } }), '', 'idleMin 0 tắt kiểm nghỉ lâu');
  assert.equal(sessionRotateReason({ ctxTokens: 100000, lastUsedAt: 'không phải ngày', nowMs, limits }), '');
  assert.equal(sessionRotateReason({ ctxTokens: 100000, lastUsedAt: undefined, nowMs, limits }), '');
});

test('ctxTokensOf: cộng phần vào kể cả cache, bỏ qua số âm/chuỗi, không có số thì null', () => {
  assert.equal(ctxTokensOf({ input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 999 }), 60);
  assert.equal(ctxTokensOf({ prompt_token_count: 123 }), 123);
  assert.equal(ctxTokensOf({ promptTokenCount: 77 }), 77);
  assert.equal(ctxTokensOf({ input_tokens: -5, cache_read_input_tokens: '40' }), null);
  assert.equal(ctxTokensOf({ input_tokens: 0 }), null);
  assert.equal(ctxTokensOf({ output_tokens: 50 }), null);
  assert.equal(ctxTokensOf({}), null);
  assert.equal(ctxTokensOf(null), null);
  assert.equal(ctxTokensOf(undefined), null);
  assert.equal(ctxTokensOf('abc'), null);
});

// ---------- xoay phiên đầu cuối ----------

test('xoay phiên: ngữ cảnh lượt trước quá SESSION_MAX_CTX thì wake mở phiên mới; use <id> <sessionId> thì lượt sau vẫn resume đúng phiên đó', async t => {
  const p = createProject(t);
  const env = { MOCK_CTX: '5000' };

  const r1 = p.agentSh(['run', 'coder-01', '--json'], env);
  assert.equal(r1.status, 0, r1.stderr);
  const first = JSON.parse(r1.stdout);
  assert.equal(first.mode, 'new');
  const saved = p.readSession('coder-01');
  // số của tin assistant (5000), không phải usage tổng của result (15000)
  assert.equal(saved.lastCtxTokens, 5000);
  assert.equal(saved.history.find(h => h.sessionId === first.sessionId).lastCtxTokens, 5000);

  const r2 = p.agentSh(['run', 'coder-01', '--msg', 'tiếp', '--json'], env);
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(JSON.parse(r2.stdout).mode, 'resumed', 'ngữ cảnh nhỏ hơn ngưỡng mặc định: vẫn resume');
  assert.equal(JSON.parse(r2.stdout).sessionId, first.sessionId);

  const w3 = p.agentSh(['wake', 'coder-01', '--msg', 'tiếp nữa', '--json'], { ...env, SESSION_MAX_CTX: '1000' });
  assert.equal(w3.status, 0, w3.stderr);
  const woke = JSON.parse(w3.stdout);
  assert.equal(woke.mode, 'new');
  assert.match(woke.rotateReason, /SESSION_MAX_CTX 1000/);
  assert.notEqual(woke.sessionId, first.sessionId);
  await waitIdle(p, 'coder-01', 3);

  const afterRotate = p.readSession('coder-01');
  assert.equal(afterRotate.sessionId, woke.sessionId);
  assert.equal(afterRotate.lastRotateFrom, first.sessionId);
  assert.match(afterRotate.lastRotateReason, /SESSION_MAX_CTX/);
  assert.deepEqual(p.readCalls().map(c => c.resumed), [false, true, false]);
  const log = fs.readFileSync(path.join(p.repo, woke.logPath), 'utf8');
  assert.match(log, /phiên mới thay phiên/);
  assert.ok(log.includes(`agent.sh use coder-01 ${first.sessionId}`), 'log chỉ cách quay lại phiên cũ');

  const useIt = p.agentSh(['use', 'coder-01', first.sessionId]);
  assert.equal(useIt.status, 0, useIt.stderr);
  assert.equal(p.readSession('coder-01').noRotateOnce, first.sessionId);

  const r4 = p.agentSh(['run', 'coder-01', '--msg', 'quay lại', '--json'], { ...env, SESSION_MAX_CTX: '1000' });
  assert.equal(r4.status, 0, r4.stderr);
  const back = JSON.parse(r4.stdout);
  assert.equal(back.mode, 'resumed', 'use chọn tay thì không tự xoay một lần');
  assert.equal(back.sessionId, first.sessionId);
  assert.equal(p.readSession('coder-01').noRotateOnce, null);

  const r5 = p.agentSh(['run', 'coder-01', '--msg', 'lại nữa', '--json'], { ...env, SESSION_MAX_CTX: '1000' });
  assert.equal(r5.status, 0, r5.stderr);
  const rotatedAgain = JSON.parse(r5.stdout);
  assert.equal(rotatedAgain.mode, 'new', 'lần sau ngữ cảnh vẫn to nên xoay lại');
  assert.notEqual(rotatedAgain.sessionId, first.sessionId);
});

test('xoay phiên: SESSION_MAX_CTX đặt trong project.conf cũng có tác dụng; 0 thì tắt', t => {
  const p = createProject(t);
  const env = { MOCK_CTX: '5000' };
  assert.equal(p.agentSh(['run', 'coder-01', '--json'], env).status, 0);
  fs.appendFileSync(path.join(p.wf, 'project.conf'), 'SESSION_MAX_CTX=1000\n');
  const rotated = JSON.parse(p.agentSh(['run', 'coder-01', '--msg', 'x', '--json'], env).stdout);
  assert.equal(rotated.mode, 'new');
  fs.appendFileSync(path.join(p.wf, 'project.conf'), 'SESSION_MAX_CTX=0\n');
  const kept = JSON.parse(p.agentSh(['run', 'coder-01', '--msg', 'y', '--json'], env).stdout);
  assert.equal(kept.mode, 'resumed');
  assert.equal(kept.sessionId, rotated.sessionId);
});

test('xoay phiên: --new thì không ghi lý do xoay; CLI không in usage thì không có lastCtxTokens và luôn resume', t => {
  const p = createProject(t);
  const noUsage = JSON.parse(p.agentSh(['run', 'coder-01', '--json'], { SESSION_MAX_CTX: '1' }).stdout);
  assert.equal(noUsage.mode, 'new');
  assert.equal(p.readSession('coder-01').lastCtxTokens, null);
  const again = JSON.parse(p.agentSh(['run', 'coder-01', '--msg', 'x', '--json'], { SESSION_MAX_CTX: '1' }).stdout);
  assert.equal(again.mode, 'resumed');
  const forced = JSON.parse(p.agentSh(['run', 'coder-01', '--new', '--json'], { SESSION_MAX_CTX: '1', MOCK_CTX: '5000' }).stdout);
  assert.equal(forced.mode, 'new');
  assert.equal(forced.rotateReason, '');
});

// ---------- lượt hỏng: .run/<ID>.turn ----------

test('.turn: lượt thường ghi reason=ok, exit=0, files = số file chờ', t => {
  const p = createProject(t);
  assert.equal(p.agentSh(['run', 'coder-01']).status, 0);
  const turn = p.readTurn('coder-01');
  assert.match(fs.readFileSync(p.runFile('coder-01.turn'), 'utf8'), /^at=\d+ exit=0 reason=ok retry_after=0 files=1\n$/);
  assert.equal(turn.reason, 'ok');
});

test('.turn: CLI báo "Authentication required" ở stderr thì reason=auth, mã thoát 1; status --json đọc ra lastTurn', t => {
  const p = createProject(t);
  const r = p.agentSh(['run', 'coder-01', '--json'], { MOCK_MODE: 'auth' });
  assert.equal(r.status, 1);
  const turn = p.readTurn('coder-01');
  assert.equal(turn.reason, 'auth');
  assert.equal(turn.exit, '1');
  assert.equal(turn.retry_after, '0');
  const log = fs.readFileSync(path.join(p.repo, JSON.parse(r.stdout).logPath), 'utf8');
  assert.match(log, /\[lượt hỏng: auth, /);
  const status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].lastTurn.reason, 'auth');
  assert.equal(p.readSession('coder-01').lastTurnReason, 'auth');
  assert.equal(fs.existsSync(p.runFile('coder-01.pid')), false);
});

test('.turn: hết hạn mức có giờ hồi epoch thì reason=quota, retry_after đúng giờ đó', t => {
  const p = createProject(t);
  const resetAt = Math.floor(Date.now() / 1000) + 7200;
  const r = p.agentSh(['run', 'coder-01'], { MOCK_MODE: 'quota', MOCK_RESET: String(resetAt) });
  assert.equal(r.status, 1);
  const turn = p.readTurn('coder-01');
  assert.equal(turn.reason, 'quota');
  assert.equal(turn.retry_after, String(resetAt));
});

test('.turn: CLI in "auto-denied" rồi thoát 0 thì reason=denied và mã thoát bị đổi thành 1', t => {
  const p = createProject(t);
  const r = p.agentSh(['run', 'coder-01', '--json'], { MOCK_MODE: 'denied-exit0' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).exitCode, 1);
  const turn = p.readTurn('coder-01');
  assert.equal(turn.reason, 'denied');
  assert.equal(turn.exit, '1');
  assert.equal(p.readSession('coder-01').lastExitCode, 1);
});

test('.turn: chữ "auto-denied", "unauthorized", "usage limit reached" nằm trong đầu ra công cụ (JSON) không làm lượt hỏng', t => {
  const p = createProject(t);
  const r = p.agentSh(['run', 'coder-01'], { MOCK_MODE: 'tool-noise' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(p.readTurn('coder-01').reason, 'ok');
});

test('.turn: agent.sh stop trên lượt đang chạy thì reason=stopped, dấu .stopping được dọn', async t => {
  const p = createProject(t);
  const w = p.agentSh(['wake', 'coder-01', '--json'], { MOCK_SLEEP_MS: '60000' });
  assert.equal(w.status, 0, w.stderr);
  // CLI giả đã chạy thì worker đã ghi PID của nó vào .pid và đã đăng ký xử lý tín hiệu
  await waitFor(() => p.readCalls().length === 1, 'CLI giả khởi động');
  const stop = p.agentSh(['stop', 'coder-01']);
  assert.equal(stop.status, 0, stop.stderr);
  await waitFor(() => p.readTurn('coder-01'), 'worker ghi .turn');
  const turn = p.readTurn('coder-01');
  assert.equal(turn.reason, 'stopped');
  assert.equal(turn.exit, '1');
  assert.equal(fs.existsSync(p.runFile('coder-01.stopping')), false);
  await waitFor(() => !fs.existsSync(p.runFile('coder-01.pid')), 'worker xoá .pid');
});

// ---------- .pid: namespace, boot_id, dạng cũ ----------

test('.pid: worker ghi "<pid> ns=<ns> boot=<boot_id>", token đầu là PID trần', async t => {
  const p = createProject(t);
  const w = JSON.parse(p.agentSh(['wake', 'coder-01', '--json'], { MOCK_SLEEP_MS: '1500' }).stdout);
  await waitFor(() => p.readCalls().length === 1, 'CLI giả khởi động');
  const line = fs.readFileSync(p.runFile('coder-01.pid'), 'utf8');
  const [pid, ...rest] = line.trim().split(/\s+/);
  assert.match(pid, /^\d+$/);
  assert.equal(Number(pid), p.readCalls()[0].pid, 'sau khi chạy CLI thì .pid là PID của CLI');
  if (HAS_PROC_NS) assert.ok(rest.some(tok => /^ns=pid:\[\d+\]$/.test(tok)), line);
  if (REAL_BOOT_ID) assert.ok(rest.includes(`boot=${REAL_BOOT_ID}`), line);
  assert.ok(w.pid);
  await waitIdle(p, 'coder-01', 1);
});

test('.pid khác namespace, mtime còn mới: coi là đang chạy (status, wake bị chặn mã 3, stop không dừng được mã 4)', t => {
  const p = createProject(t);
  const boot = REAL_BOOT_ID ? ` boot=${REAL_BOOT_ID}` : '';
  fs.writeFileSync(p.runFile('coder-01.pid'), `99999999 ns=pid:[4026539999]${boot}\n`);
  const status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, true);
  assert.equal(status[0].pid, 99999999);
  assert.equal(p.agentSh(['wake', 'coder-01']).status, EXIT_STATE);
  assert.equal(fs.existsSync(p.runFile('coder-01.pid')), true, 'không được dọn .pid của tiến trình ở namespace khác');
  const stop = p.agentSh(['stop', 'coder-01']);
  assert.equal(stop.status, EXIT_ENV);
  assert.match(stop.stderr, /PID namespace khác/);
});

test('.pid khác namespace nhưng mtime đã cũ quá 5 phút: coi là đã chết và bị dọn', t => {
  const p = createProject(t);
  const file = p.runFile('coder-01.pid');
  fs.writeFileSync(file, `99999999 ns=pid:[4026539999]\n`);
  const old = new Date(Date.now() - 10 * 60 * 1000);
  fs.utimesSync(file, old, old);
  const status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, false);
  assert.equal(fs.existsSync(file), false);
});

test('.pid khác boot_id (máy đã khởi động lại) là đã chết dù PID đó đang sống; bị dọn', { skip: !REAL_BOOT_ID && 'không có /proc/sys/kernel/random/boot_id' }, t => {
  const p = createProject(t);
  const file = p.runFile('coder-01.pid');
  fs.writeFileSync(file, `${process.pid} boot=00000000-0000-0000-0000-000000000000\n`);
  const status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, false);
  assert.equal(fs.existsSync(file), false);
});

test('.pid dạng cũ (chỉ một số): vẫn đọc được, tiến trình sống là đang chạy, tiến trình chết bị dọn', t => {
  const p = createProject(t);
  const file = p.runFile('coder-01.pid');
  fs.writeFileSync(file, `${process.pid}\n`);
  let status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, true);
  assert.equal(status[0].pid, process.pid);

  const deadPid = run('true', []).pid;
  fs.writeFileSync(file, `${deadPid}\n`);
  status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, false);
  assert.equal(fs.existsSync(file), false);

  fs.writeFileSync(file, 'không phải số\n');
  status = JSON.parse(p.agentSh(['status', 'coder-01', '--json']).stdout);
  assert.equal(status[0].running, false);
});

// ---------- wake từ sandbox ----------

test('wake trong sandbox (SANDBOX_RUNTIME=1) bị từ chối mã 4, không để lại .pid, payload hay .lock', t => {
  const p = createProject(t);
  const r = p.agentSh(['wake', 'coder-01'], { SANDBOX_RUNTIME: '1' });
  assert.equal(r.status, EXIT_ENV);
  assert.match(r.stderr, /sandbox/);
  assert.deepEqual(fs.readdirSync(p.runDir).filter(n => /^coder-01\.(pid|lock|payload)/.test(n)), []);
  assert.deepEqual(p.readCalls(), []);
});

function assertWakeAborted(p, r) {
  assert.equal(r.status, EXIT_ENV, r.stderr);
  assert.match(r.stderr, /worker không khởi động được, có thể do chạy trong sandbox/);
  assert.deepEqual(fs.readdirSync(p.runDir).filter(n => /^coder-01\.(pid|lock|job|payload)/.test(n)), [], 'không để lại .pid, .lock, .job, payload');
  assert.deepEqual(p.readCalls(), [], 'CLI không được chạy');
  const chat = fs.readFileSync(p.runFile('chat/coder-01.jsonl'), 'utf8');
  assert.match(chat, /Không đánh thức được/);
}

test('wake: worker chết ngay khi khởi động thì thoát mã 4 kèm lời giải thích, dọn sạch .pid và payload', t => {
  const p = createProject(t);
  const r = p.agentSh(['wake', 'coder-01'], { NODE_OPTIONS: `--require=${p.blockWorker}`, BLOCK_MODE: 'exit', WAKE_INIT_WAIT_MS: '3000' });
  assertWakeAborted(p, r);
});

test('wake: worker treo không bao giờ nhận payload thì quá WAKE_INIT_WAIT_MS bị giết, thoát mã 4, dọn sạch', t => {
  const p = createProject(t);
  const started = Date.now();
  const r = p.agentSh(['wake', 'coder-01'], { NODE_OPTIONS: `--require=${p.blockWorker}`, BLOCK_MODE: 'hang', WAKE_INIT_WAIT_MS: '600' });
  assertWakeAborted(p, r);
  assert.ok(Date.now() - started < 8000);
});

test('wake: lỗi mã 4 rồi chạy lại bình thường thì đánh thức được (không kẹt khoá, không kẹt .pid)', async t => {
  const p = createProject(t);
  assertWakeAborted(p, p.agentSh(['wake', 'coder-01'], { NODE_OPTIONS: `--require=${p.blockWorker}`, BLOCK_MODE: 'exit', WAKE_INIT_WAIT_MS: '3000' }));
  fs.rmSync(p.runFile('chat'), { recursive: true, force: true });
  const ok = p.agentSh(['wake', 'coder-01', '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  await waitIdle(p, 'coder-01', 1);
  assert.equal(p.readTurn('coder-01').reason, 'ok');
});

// ---------- khoá .lock ----------

test('.lock: fail() trong lúc đang giữ khoá (không có việc, không có --msg) vẫn nhả khoá khi tiến trình thoát', t => {
  const p = createProject(t);
  fs.writeFileSync(p.taskFile, '---\nid: T-01\ntitle: Làm thử\nstatus: done\nto: none\nassignee: coder-01\ntester: tester-01\n---\n');
  for (const verb of ['wake', 'run']) {
    const r = p.agentSh([verb, 'coder-01']);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /Không có file nào đang có 'to: coder-01'/);
    assert.equal(fs.existsSync(p.runFile('coder-01.lock')), false, `${verb}: khoá còn sót`);
  }
});

test('.lock: khoá của tiến trình còn sống chặn mã 3 và không bị xoá; khoá mồ côi (tiến trình chết) được dọn và wake chạy được', async t => {
  const p = createProject(t);
  const lock = p.runFile('coder-01.lock');
  fs.writeFileSync(lock, `${JSON.stringify({ pid: process.pid, at: new Date().toISOString() })}\n`);
  const blocked = p.agentSh(['wake', 'coder-01']);
  assert.equal(blocked.status, EXIT_STATE);
  assert.match(blocked.stderr, /đang có tiến trình khởi chạy khác giữ khoá/);
  assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).pid, process.pid, 'khoá của người khác không bị xoá');

  fs.writeFileSync(lock, `${JSON.stringify({ pid: run('true', []).pid, at: new Date().toISOString() })}\n`);
  const ok = p.agentSh(['wake', 'coder-01', '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(fs.existsSync(lock), false);
  await waitIdle(p, 'coder-01', 1);
});

// ---------- hộp thư Master: dead:<agent> ----------

function runInbox(p, extraArgs = []) {
  return run('sh', ['workflow/agent.sh', 'inbox', 'master-01', '--poll-ms', FAST_POLL_MS, ...extraArgs], { cwd: p.repo, env: p.env, timeout: 20000 });
}

test('inbox: việc của tính năng Master cầm đang to: agent mà lượt cuối hỏng vì auth và hiện không chạy thì báo dead:<agent>', t => {
  const p = createProject(t);
  const nowSec = Math.floor(Date.now() / 1000);
  fs.writeFileSync(p.runFile('coder-01.turn'), `at=${nowSec} exit=1 reason=auth retry_after=0 files=1\n`);
  const r = runInbox(p);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Xử lý việc đang chờ \(to: master-01\): F-001-demo\/tasks\/T-01\.md/);
  assert.match(r.stdout, /F-001-demo\/tasks\/T-01\.md: coder-01 dừng vì lỗi công cụ \(auth: .*đăng nhập.*\)/);
  assert.match(r.stdout, /watch\.sh --resume coder-01/);
  assert.match(fs.readFileSync(p.runFile('master-01.inbox'), 'utf8'), /^F-001-demo\/tasks\/T-01\.md dead:coder-01$/m);
});

test('inbox: lượt cuối quota còn hiệu lực cũng báo dead; denied thì báo kèm cách sửa quyền', t => {
  const p = createProject(t);
  const nowSec = Math.floor(Date.now() / 1000);
  fs.writeFileSync(p.runFile('coder-01.turn'), `at=${nowSec} exit=1 reason=denied retry_after=0 files=1\n`);
  const denied = runInbox(p);
  assert.equal(denied.status, 0, denied.stderr);
  assert.match(denied.stdout, /coder-01 dừng vì lỗi công cụ \(denied: .*allow rule/);

  fs.rmSync(p.runFile('master-01.inbox'));
  fs.writeFileSync(p.runFile('coder-01.turn'), `at=${nowSec} exit=1 reason=quota retry_after=${nowSec + 7200} files=1\n`);
  const quota = runInbox(p);
  assert.equal(quota.status, 0, quota.stderr);
  assert.match(quota.stdout, /coder-01 dừng vì lỗi công cụ \(quota: hết hạn mức/);
});

test('inbox: không báo dead khi agent đang chạy, khi quota đã tới giờ hồi, khi lỗi chỉ thoáng qua hay lượt bị dừng', t => {
  const p = createProject(t);
  const nowSec = Math.floor(Date.now() / 1000);
  const turns = [
    ['đang chạy', `at=${nowSec} exit=1 reason=auth retry_after=0 files=1\n`, () => fs.writeFileSync(p.runFile('coder-01.pid'), `${process.pid}\n`)],
    ['quota hết hạn', `at=${nowSec} exit=1 reason=quota retry_after=${nowSec - 10} files=1\n`, () => {}],
    ['transient', `at=${nowSec} exit=1 reason=transient retry_after=0 files=1\n`, () => {}],
    ['stopped', `at=${nowSec} exit=1 reason=stopped retry_after=0 files=1\n`, () => {}],
  ];
  for (const [label, turn, setup] of turns) {
    fs.rmSync(p.runFile('coder-01.pid'), { force: true });
    fs.writeFileSync(p.runFile('coder-01.turn'), turn);
    setup();
    const r = runInbox(p, ['--timeout', '0.03']);
    assert.equal(r.status, EXIT_STATE, `${label}: ${r.stdout}${r.stderr}`);
    assert.doesNotMatch(r.stdout, /dừng vì lỗi công cụ/, label);
    assert.ok(!fs.existsSync(p.runFile('master-01.inbox')) || !/dead:/.test(fs.readFileSync(p.runFile('master-01.inbox'), 'utf8')), label);
  }
});
