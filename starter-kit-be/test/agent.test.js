'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const http = require('node:http');
const vm = require('node:vm');
const net = require('node:net');

const KIT_DIR = path.resolve(__dirname, '..');

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, {
    encoding: 'utf8',
    ...opts,
  });
}

function createTempProject(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-agent-test-'));
  const repoDir = path.join(base, 'repo');
  const binDir = path.join(base, 'bin');
  const callLog = path.join(base, 'calls.jsonl');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(binDir, { recursive: true });

  // Khởi tạo git repo với 1 commit ban đầu để install-kit.sh và worktree hoạt động.
  assert.equal(run('git', ['init', '-b', 'main', repoDir]).status, 0);
  assert.equal(run('git', ['-C', repoDir, 'config', 'user.email', 'test@example.com']).status, 0);
  assert.equal(run('git', ['-C', repoDir, 'config', 'user.name', 'Test']).status, 0);
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Test\n', 'utf8');
  assert.equal(run('git', ['-C', repoDir, 'add', 'README.md']).status, 0);
  assert.equal(run('git', ['-C', repoDir, 'commit', '-m', 'init']).status, 0);

  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repoDir]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  // Tạo mock CLI `claude` và `agy` ghi lại toàn bộ argv và xuất stream-json giống CLI thật.
  const mockClaude = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const logFile = process.env.MOCK_CALL_LOG;
const sleepMs = Number(process.env.MOCK_SLEEP_MS || 0);

function argVal(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const pref = args.find(a => a.startsWith(flag + '='));
  return pref ? pref.slice(flag.length + 1) : null;
}

const resumeId = argVal('--resume');
const sessionId = resumeId || argVal('--session-id') || crypto.randomUUID();
fs.appendFileSync(logFile, JSON.stringify({ tool: 'claude', args, sessionId, resumed: Boolean(resumeId), ownerPush: process.env.OWNER_PUSH || null }) + '\\n');

setTimeout(() => {
  console.log(JSON.stringify({ type: 'system', subtype: 'init', session_id: sessionId }));
  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'claude ok ' + sessionId }] }, session_id: sessionId }));
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'claude ok ' + sessionId, session_id: sessionId, total_cost_usd: 0.01 }));
}, sleepMs);
`;

  const mockAgy = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const logFile = process.env.MOCK_CALL_LOG;
const sleepMs = Number(process.env.MOCK_SLEEP_MS || 0);

// Kiểm chứng đúng quy tắc của agy thật: -p không được đứng tách trước flag khác.
const barePIdx = args.indexOf('-p');
if (barePIdx !== -1 && barePIdx + 1 < args.length && args[barePIdx + 1].startsWith('-')) {
  console.error('Error: -p took flag as prompt');
  process.exit(2);
}

let resumeId = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--resume' || args[i] === '-r' || args[i] === '--conversation') resumeId = args[++i];
  else if (args[i].startsWith('--resume=')) resumeId = args[i].slice('--resume='.length);
}
const convId = resumeId || crypto.randomUUID();
fs.appendFileSync(logFile, JSON.stringify({ tool: 'agy', args, convId, resumed: Boolean(resumeId) }) + '\\n');

setTimeout(() => {
  console.log(JSON.stringify({ event: 'init', conversation_id: convId, init: { cwd: process.cwd() } }));
  console.log(JSON.stringify({ event: 'step_update', step_update: { conversation_id: convId, step_type: 'agent_response', text_delta: 'agy ok ' + convId } }));
  console.log(JSON.stringify({ event: 'result', result: { conversation_id: convId, status: 'SUCCESS', response: 'agy ok ' + convId } }));
}, sleepMs);
`;

  const mockOpencode = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const logFile = process.env.MOCK_CALL_LOG;

function argVal(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const pref = args.find(a => a.startsWith(flag + '='));
  return pref ? pref.slice(flag.length + 1) : null;
}

const resumeId = argVal('--session') || argVal('-s');
const sessionId = resumeId || ('ses_' + crypto.randomUUID().slice(0, 8));
fs.appendFileSync(logFile, JSON.stringify({ tool: 'opencode', args, sessionId, resumed: Boolean(resumeId) }) + '\\n');

// Định dạng thật của \`opencode run --format json\`: { type, timestamp, sessionID, part }.
const emit = (type, part) => console.log(JSON.stringify({ type, timestamp: Date.now(), sessionID: sessionId, part }));
emit('step_start', { type: 'step-start' });
emit('text', { type: 'text', text: 'opencode ok ' + sessionId });
emit('step_finish', { type: 'step-finish', reason: 'stop', cost: 0.01 });
`;

  const claudeBin = path.join(binDir, 'claude');
  const agyBin = path.join(binDir, 'agy');
  const opencodeBin = path.join(binDir, 'opencode');
  fs.writeFileSync(claudeBin, mockClaude, { mode: 0o755 });
  fs.writeFileSync(agyBin, mockAgy, { mode: 0o755 });
  fs.writeFileSync(opencodeBin, mockOpencode, { mode: 0o755 });

  // Tạo sẵn một file task mẫu trong workflow/.
  const featDir = path.join(repoDir, 'workflow', 'F-001-demo');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(featDir, 'SPEC.md'), '---\nid: F-001\ntitle: Demo\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n', 'utf8');
  fs.writeFileSync(path.join(featDir, 'tasks', 'T-01.md'), '---\nid: T-01\ntitle: Lam thu\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n', 'utf8');

  const env = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH}`,
    MOCK_CALL_LOG: callLog,
    MOCK_SLEEP_MS: '0',
  };

  t.after(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  return { base, repoDir, callLog, env };
}

function readCalls(callLog) {
  if (!fs.existsSync(callLog)) return [];
  return fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
}

test('claude: tạo session mới khi chưa có, tự resume session cũ ở lần gọi sau và --new tạo lại mới', t => {
  const { repoDir, callLog, env } = createTempProject(t);

  const r1 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--json'], { cwd: repoDir, env });
  assert.equal(r1.status, 0, r1.stderr);
  const out1 = JSON.parse(r1.stdout);
  assert.equal(out1.tool, 'claude');
  assert.equal(out1.mode, 'new');
  assert.ok(out1.sessionId);

  const sessionPath = path.join(repoDir, 'workflow', '.run', 'sessions', 'coder-01.json');
  const saved1 = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
  assert.equal(saved1.sessionId, out1.sessionId);
  assert.equal(saved1.turnCount, 1);

  const r2 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--msg', 'Lam tiep buoc 2', '--json'], { cwd: repoDir, env });
  assert.equal(r2.status, 0, r2.stderr);
  const out2 = JSON.parse(r2.stdout);
  assert.equal(out2.mode, 'resumed');
  assert.equal(out2.sessionId, out1.sessionId);

  const r3 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--new', '--json'], { cwd: repoDir, env });
  assert.equal(r3.status, 0, r3.stderr);
  const out3 = JSON.parse(r3.stdout);
  assert.equal(out3.mode, 'new');
  assert.notEqual(out3.sessionId, out1.sessionId);

  const calls = readCalls(callLog);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].resumed, false);
  assert.equal(calls[1].resumed, true);
  assert.equal(calls[1].sessionId, out1.sessionId);
  assert.equal(calls[2].resumed, false);
});

test('cờ do agent.js tự quản: loại -c/--continue với mọi tool, --effort chỉ lấy một lần từ lệnh chạy', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const agentsPath = path.join(repoDir, 'workflow', 'agents.txt');
  const agentsText = fs.readFileSync(agentsPath, 'utf8')
    .replace(/^coder-01 .*$/m, 'coder-01 coder auto claude --permission-mode acceptEdits --continue -c --effort low --model sonnet')
    .replace(/^tester-01 .*$/m, 'tester-01 tester auto agy --mode accept-edits --continue --effort low');
  fs.writeFileSync(agentsPath, agentsText, 'utf8');
  fs.writeFileSync(
    path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Kiem thu\nstatus: in_test\nto: tester-01\nassignee: coder-01\ntester: tester-01\n---\n',
    'utf8'
  );

  const claudeRun = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--msg', 'x', '--effort', 'high', '--json'], { cwd: repoDir, env });
  assert.equal(claudeRun.status, 0, claudeRun.stderr);
  const agyRun = run('sh', ['workflow/agent.sh', 'run', 'tester-01', '--effort', 'high', '--json'], { cwd: repoDir, env });
  assert.equal(agyRun.status, 0, agyRun.stderr);

  for (const call of readCalls(callLog)) {
    assert.ok(!call.args.includes('--continue') && !call.args.includes('-c'), `${call.tool} không được nhận --continue/-c: ${call.args.join(' ')}`);
    const effortFlags = call.args.filter(a => a === '--effort');
    assert.equal(effortFlags.length, 1, `${call.tool} phải có đúng một --effort`);
    assert.equal(call.args[call.args.indexOf('--effort') + 1], 'high');
  }
  assert.equal(readCalls(callLog).length, 2);
});

test('agy: bắt conversation_id từ stream-json, resume đúng ID và lệnh `new <id>` ép tạo mới', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  fs.writeFileSync(
    path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Kiem thu\nstatus: in_test\nto: tester-01\nassignee: coder-01\ntester: tester-01\n---\n',
    'utf8'
  );

  const r1 = run('sh', ['workflow/agent.sh', 'run', 'tester-01', '--json'], { cwd: repoDir, env });
  assert.equal(r1.status, 0, r1.stderr);
  const out1 = JSON.parse(r1.stdout);
  assert.equal(out1.tool, 'agy');
  assert.equal(out1.mode, 'new');
  assert.ok(out1.sessionId);

  const r2 = run('sh', ['workflow/agent.sh', 'run', 'tester-01', '--json'], { cwd: repoDir, env });
  assert.equal(r2.status, 0, r2.stderr);
  const out2 = JSON.parse(r2.stdout);
  assert.equal(out2.mode, 'resumed');
  assert.equal(out2.sessionId, out1.sessionId);

  const reset = run('sh', ['workflow/agent.sh', 'new', 'tester-01'], { cwd: repoDir, env });
  assert.equal(reset.status, 0, reset.stderr);

  const r3 = run('sh', ['workflow/agent.sh', 'run', 'tester-01', '--json'], { cwd: repoDir, env });
  assert.equal(r3.status, 0, r3.stderr);
  const out3 = JSON.parse(r3.stdout);
  assert.equal(out3.mode, 'new');
  assert.notEqual(out3.sessionId, out1.sessionId);

  const calls = readCalls(callLog);
  assert.equal(calls.length, 3);
  assert.ok(calls[0].args.some(a => a.startsWith('-p=')));
  assert.equal(calls[1].resumed, true);
  assert.equal(calls[1].convId, out1.sessionId);
  assert.equal(calls[2].resumed, false);
});

test('wake + wait + status + logs + stop + chặn chạy trùng khi đang chạy', t => {
  const { repoDir, env } = createTempProject(t);
  const slowEnv = { ...env, MOCK_SLEEP_MS: '600' };

  const w1 = run('sh', ['workflow/agent.sh', 'wake', 'coder-01', '--json'], { cwd: repoDir, env: slowEnv });
  assert.equal(w1.status, 0, w1.stderr);
  const info = JSON.parse(w1.stdout);
  assert.ok(info.pid);
  assert.ok(info.sessionId);

  // Đang chạy thì không cho wake/run đè.
  const dup = run('sh', ['workflow/agent.sh', 'wake', 'coder-01'], { cwd: repoDir, env: slowEnv });
  assert.equal(dup.status, 3);

  const st = run('sh', ['workflow/agent.sh', 'status', 'coder-01', '--json'], { cwd: repoDir, env });
  assert.equal(st.status, 0);
  const stData = JSON.parse(st.stdout);
  assert.equal(stData[0].running, true);

  const wt = run('sh', ['workflow/agent.sh', 'wait', 'coder-01', '--json'], { cwd: repoDir, env });
  assert.equal(wt.status, 0, wt.stderr);
  const wtData = JSON.parse(wt.stdout);
  assert.equal(wtData[0].exitCode, 0);
  assert.equal(wtData[0].sessionId, info.sessionId);

  const lg = run('sh', ['workflow/agent.sh', 'logs', 'coder-01', '--lines', '10'], { cwd: repoDir, env });
  assert.equal(lg.status, 0);
  assert.match(lg.stdout, /\[kết thúc, mã 0\]/);

  // Kiểm chứng stop dừng tiến trình ngủ dài mà vẫn giữ sessionId.
  const verySlowEnv = { ...env, MOCK_SLEEP_MS: '15000' };
  const w2 = run('sh', ['workflow/agent.sh', 'wake', 'coder-01', '--json'], { cwd: repoDir, env: verySlowEnv });
  assert.equal(w2.status, 0, w2.stderr);
  const stp = run('sh', ['workflow/agent.sh', 'stop', 'coder-01'], { cwd: repoDir, env });
  assert.equal(stp.status, 0, stp.stderr);
  const afterStop = JSON.parse(fs.readFileSync(path.join(repoDir, 'workflow', '.run', 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(afterStop.sessionId, info.sessionId);
});

test('watch.sh --once đánh thức agent auto qua agent.js và dùng lại session cũ giữa các vòng', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const taskPath = path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md');
  // coder-02 thuộc đội master-02 (dòng #team của agents.txt mẫu): tính năng phải do master-02 cầm
  fs.writeFileSync(path.join(repoDir, 'workflow', 'F-001-demo', 'SPEC.md'), '---\nid: F-001\ntitle: Demo\nlane: full\nstatus: in_dev\nto: none\nmaster: master-02\n---\n', 'utf8');
  fs.writeFileSync(taskPath, '---\nid: T-01\ntitle: Agy watch\nstatus: ready\nto: coder-02\nassignee: coder-02\ntester: tester-02\n---\n', 'utf8');

  const tick1 = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env });
  assert.equal(tick1.status, 0, tick1.stderr);

  const wt1 = run('sh', ['workflow/agent.sh', 'wait', 'coder-02', '--json'], { cwd: repoDir, env });
  assert.equal(wt1.status, 0, wt1.stderr);
  const sid1 = JSON.parse(wt1.stdout)[0].sessionId;
  assert.ok(sid1);

  // Giả lập vòng 2: file việc đổi nội dung nhưng vẫn to: coder-02 → watch.sh đánh thức lại đúng session cũ.
  fs.writeFileSync(taskPath, '---\nid: T-01\ntitle: Agy watch round 2\nstatus: reopened\nto: coder-02\nassignee: coder-02\ntester: tester-02\n---\n', 'utf8');
  const tick2 = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env });
  assert.equal(tick2.status, 0, tick2.stderr);

  const wt2 = run('sh', ['workflow/agent.sh', 'wait', 'coder-02', '--json'], { cwd: repoDir, env });
  assert.equal(wt2.status, 0, wt2.stderr);
  const sid2 = JSON.parse(wt2.stdout)[0].sessionId;
  assert.equal(sid2, sid1);

  const calls = readCalls(callLog);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].tool, 'agy');
  assert.equal(calls[0].resumed, false);
  assert.equal(calls[1].tool, 'agy');
  assert.equal(calls[1].resumed, true);
  assert.equal(calls[1].convId, sid1);
});

test('reviewer: lint hiểu in_review và dòng reviewer:, watch.sh --once đánh thức reviewer-01 đúng vai', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const taskPath = path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md');
  const writeTask = (status, to, reviewerLine) => fs.writeFileSync(
    taskPath,
    `---\nid: T-01\ntitle: Review\nstatus: ${status}\nto: ${to}\nassignee: coder-01\n${reviewerLine}tester: tester-01\n---\n`,
    'utf8'
  );
  const lint = () => run('sh', ['workflow/watch.sh', '--lint'], { cwd: repoDir, env }).stdout;

  // SPEC.md mẫu đang `in_dev`, nên lint kiểm việc như bình thường.
  writeTask('in_review', 'reviewer-01', 'reviewer: reviewer-01\n');
  assert.doesNotMatch(lint(), /T-01/, 'việc in_review đúng người thì không có cảnh báo');

  writeTask('in_review', 'tester-01', 'reviewer: reviewer-01\n');
  assert.match(lint(), /status: in_review nhưng to: tester-01 \(lẽ ra là reviewer-01\)/);

  writeTask('in_review', 'reviewer-01', '');
  assert.match(lint(), /status: in_review nhưng việc không có dòng reviewer:/);

  writeTask('in_review', 'reviewer-01', 'reviewer: reviewer-09\n');
  assert.match(lint(), /reviewer: reviewer-09 không có trong agents\.txt/);

  writeTask('in_review', 'none', 'reviewer: reviewer-01\n');
  assert.match(lint(), /không ai cầm \(status: in_review/);

  // Đánh thức thật: việc in_review to: reviewer-01 phải gọi đúng tool, kèm file vai reviewer.md.
  writeTask('in_review', 'reviewer-01', 'reviewer: reviewer-01\n');
  const tick = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env });
  assert.equal(tick.status, 0, tick.stderr);
  const waited = run('sh', ['workflow/agent.sh', 'wait', 'reviewer-01'], { cwd: repoDir, env });
  assert.equal(waited.status, 0, waited.stderr);
  const calls = readCalls(callLog);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tool, 'claude');
  assert.ok(calls[0].args.some(a => a.includes('workflow/roles/reviewer.md') && a.includes('reviewer-01')), 'lời nhắn phải trỏ tới roles/reviewer.md');
});

test('luồng có Reviewer: ready → in_review → in_test → reopened đánh thức đúng agent, lint không báo lỗi', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const taskPath = path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md');
  const setTask = (status, to) => fs.writeFileSync(
    taskPath,
    `---\nid: T-01\ntitle: Luong\nstatus: ${status}\nto: ${to}\nassignee: coder-01\nreviewer: reviewer-01\ntester: tester-01\n---\n`,
    'utf8'
  );
  const lintOutput = () => run('sh', ['workflow/watch.sh', '--lint'], { cwd: repoDir, env }).stdout;
  const agentOfCall = call => call.args.join(' ').match(/(?:ID của bạn|ID): ([a-z0-9-]+)/)[1];

  const steps = [
    { status: 'ready', to: 'coder-01' },
    { status: 'in_review', to: 'reviewer-01' },
    { status: 'in_test', to: 'tester-01' },
    { status: 'reopened', to: 'coder-01' },
  ];
  steps.forEach(({ status, to }, index) => {
    setTask(status, to);
    assert.doesNotMatch(lintOutput(), /T-01/, `lint phải sạch ở ${status}/${to}`);
    const tick = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env });
    assert.equal(tick.status, 0, tick.stderr);
    const waited = run('sh', ['workflow/agent.sh', 'wait', to], { cwd: repoDir, env });
    assert.equal(waited.status, 0, waited.stderr);
    const calls = readCalls(callLog);
    assert.equal(calls.length, index + 1, `sau ${status} phải có đúng ${index + 1} lần gọi`);
    assert.equal(agentOfCall(calls[index]), to, `${status} phải đánh thức ${to}`);
  });

  // Coder được đánh thức lần hai thì dùng lại phiên cũ (resume), không mở phiên mới.
  assert.equal(readCalls(callLog)[3].resumed, true);
});

// Dựng repo thử có remote thật (bare) và hook chặn push đã cài; trả về các đường dẫn và env sạch OWNER_PUSH.
function createPushSandbox(t) {
  const { base, repoDir, env } = createTempProject(t);
  const remoteDir = path.join(base, 'remote.git');
  assert.equal(run('git', ['init', '--bare', '-b', 'main', remoteDir]).status, 0);
  assert.equal(run('git', ['-C', repoDir, 'remote', 'add', 'origin', remoteDir]).status, 0);
  const cleanEnv = { ...env };
  delete cleanEnv.OWNER_PUSH;
  const hook = run('sh', ['workflow/hooks/install.sh'], { cwd: repoDir, env: cleanEnv });
  assert.equal(hook.status, 0, hook.stderr || hook.stdout);
  const remoteHas = branch => run('git', ['--git-dir', remoteDir, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).status === 0;
  return { repoDir, remoteDir, cleanEnv, remoteHas };
}

test('hook pre-push: chặn mọi push, chỉ OWNER_PUSH=1 của Đại ca mới qua, DELIVERY=mr vẫn chặn nhánh chính', t => {
  const { repoDir, cleanEnv, remoteHas } = createPushSandbox(t);
  assert.equal(run('git', ['-C', repoDir, 'switch', '-c', 'feat/x']).status, 0);
  assert.equal(run('git', ['-C', repoDir, 'commit', '--allow-empty', '-m', 'x']).status, 0);

  // Agent (không có OWNER_PUSH): push nhánh tính năng cũng bị chặn, remote không nhận gì.
  const blocked = run('git', ['-C', repoDir, 'push', '-u', 'origin', 'feat/x'], { env: cleanEnv });
  assert.notEqual(blocked.status, 0, 'push không có OWNER_PUSH phải bị chặn');
  assert.match(blocked.stderr, /chỉ Đại ca được push/);
  assert.match(blocked.stderr, /KHÔNG đặt OWNER_PUSH/);
  assert.equal(remoteHas('feat/x'), false);

  // OWNER_PUSH khác 1 cũng không qua.
  const wrongValue = run('git', ['-C', repoDir, 'push', 'origin', 'feat/x'], { env: { ...cleanEnv, OWNER_PUSH: 'yes' } });
  assert.notEqual(wrongValue.status, 0, 'OWNER_PUSH khác 1 không được tính');

  // Đại ca tự push: qua.
  const owner = run('git', ['-C', repoDir, 'push', '-u', 'origin', 'feat/x'], { env: { ...cleanEnv, OWNER_PUSH: '1' } });
  assert.equal(owner.status, 0, owner.stderr);
  assert.equal(remoteHas('feat/x'), true);

  // DELIVERY=mr: ngay cả Đại ca cũng không push thẳng lên nhánh chính.
  const confPath = path.join(repoDir, 'workflow', 'project.conf');
  fs.writeFileSync(confPath, fs.readFileSync(confPath, 'utf8').replace(/^DELIVERY=.*$/m, 'DELIVERY=mr'), 'utf8');
  const toBase = run('git', ['-C', repoDir, 'push', 'origin', 'main'], { env: { ...cleanEnv, OWNER_PUSH: '1' } });
  assert.notEqual(toBase.status, 0, 'DELIVERY=mr phải chặn push thẳng lên nhánh chính');
  assert.match(toBase.stderr, /DELIVERY=mr/);
  assert.equal(remoteHas('main'), false);
});

test('update-kit làm mới hook chặn push cài kiểu thường (.git/hooks) từ bản cũ', t => {
  const { repoDir, cleanEnv, remoteHas } = createPushSandbox(t);
  const hookPath = path.join(repoDir, '.git', 'hooks', 'pre-push');
  // Bản hook cũ: có dấu nhận diện của kit nhưng chưa chặn gì.
  fs.writeFileSync(hookPath, '#!/usr/bin/env sh\n# workflow-multi-agent: block-push\nexit 0\n', { mode: 0o755 });
  assert.equal(run('git', ['-C', repoDir, 'push', 'origin', 'main'], { env: cleanEnv }).status, 0, 'hook cũ cho qua (đúng là nguy cơ cần vá)');
  assert.equal(remoteHas('main'), true);

  const upd = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repoDir], { env: cleanEnv });
  assert.equal(upd.status, 0, upd.stderr);
  assert.match(fs.readFileSync(hookPath, 'utf8'), /OWNER_PUSH/, 'update-kit phải thay hook cũ bằng bản mới');

  assert.equal(run('git', ['-C', repoDir, 'commit', '--allow-empty', '-m', 'y']).status, 0);
  const blocked = run('git', ['-C', repoDir, 'push', 'origin', 'main'], { env: cleanEnv });
  assert.notEqual(blocked.status, 0, 'sau update, push phải bị chặn');
});

test('watch.sh --lint nhắc cài hook chặn push khi chưa cài, hết nhắc khi đã cài', t => {
  const { repoDir, env } = createTempProject(t);
  const cleanEnv = { ...env };
  delete cleanEnv.OWNER_PUSH;
  const lint = () => run('sh', ['workflow/watch.sh', '--lint'], { cwd: repoDir, env: cleanEnv }).stdout;
  assert.match(lint(), /hook chặn git push chưa cài/);
  assert.equal(run('sh', ['workflow/hooks/install.sh'], { cwd: repoDir, env: cleanEnv }).status, 0);
  assert.doesNotMatch(lint(), /hook chặn git push chưa cài/);
});

const PUSH_DENY_PATTERNS = [
  'Bash(git push:*)', 'Bash(git -C * push:*)', 'Bash(git -C* push:*)', 'Bash(git -c * push:*)',
  'Bash(git --git-dir=* push*)', 'Bash(git --work-tree=* push*)', 'Bash(git send-pack:*)', 'Bash(git -C * send-pack*)',
];
const PUSH_DENY_SETTINGS = [
  'Bash(git push)', 'Bash(git push:*)', 'Bash(git -C * push)', 'Bash(git -C * push *)', 'Bash(git -c * push)', 'Bash(git -c * push *)',
  'Bash(git --git-dir=* push*)', 'Bash(git --work-tree=* push*)', 'Bash(git send-pack:*)', 'Bash(git -C * send-pack*)',
];

test('quyền: settings.json không allow push, deny đủ dạng, mọi subagent đều khoá git push', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(KIT_DIR, '.claude', 'settings.json'), 'utf8'));
  assert.deepEqual(settings.permissions.allow.filter(rule => /\bpush\b|send-pack/.test(rule)), [], 'allow không được có rule push');
  for (const rule of PUSH_DENY_SETTINGS) assert.ok(settings.permissions.deny.includes(rule), `deny thiếu ${rule}`);

  const agentsDir = path.join(KIT_DIR, '.claude', 'agents');
  const agentFiles = fs.readdirSync(agentsDir).filter(name => name.endsWith('.md'));
  assert.ok(agentFiles.length >= 4, 'phải có đủ subagent coder, coder-pro, reviewer, tester');
  for (const name of agentFiles) {
    const text = fs.readFileSync(path.join(agentsDir, name), 'utf8');
    const disallowed = text.match(/^disallowedTools:(.*)$/m);
    assert.ok(disallowed, `${name} phải có disallowedTools`);
    for (const rule of PUSH_DENY_PATTERNS) assert.ok(disallowed[1].includes(rule), `${name} thiếu ${rule}`);
    assert.match(text, /Không bao giờ `git push`|không push/, `${name} phải ghi luật không push`);
  }
});

test('update-kit gỡ rule allow git push cũ khỏi settings.json của dự án và thêm deny', t => {
  const { repoDir, env } = createTempProject(t);
  const settingsPath = path.join(repoDir, '.claude', 'settings.json');
  const old = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  old.permissions.allow.push('Bash(git push:*)', 'Bash(custom-keep:*)');
  old.permissions.deny = old.permissions.deny.filter(rule => !/push|send-pack/.test(rule) || /force|-f|\+/.test(rule));
  fs.writeFileSync(settingsPath, JSON.stringify(old, null, 2), 'utf8');

  const upd = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repoDir], { env });
  assert.equal(upd.status, 0, upd.stderr);
  const merged = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.ok(!merged.permissions.allow.includes('Bash(git push:*)'), 'allow git push cũ phải bị gỡ');
  assert.ok(merged.permissions.allow.includes('Bash(custom-keep:*)'), 'rule riêng của dự án phải được giữ');
  for (const rule of PUSH_DENY_SETTINGS) assert.ok(merged.permissions.deny.includes(rule), `deny thiếu ${rule} sau update`);
});

test('tài liệu không còn luật cũ cho phép agent push, và mọi file vai đều ghi luật không push', () => {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', '.git', 'test'].includes(entry.name)) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
  const docs = walk(KIT_DIR).filter(f => /\.(md|txt|conf|sh|json)$/.test(f));
  const oldRules = [
    'được push nhánh việc của chính mình', 'Được push nhánh việc của mình', 'cho phép Master push',
    'Master push khi chủ dự án bảo', 'chủ dự án cho phép đúng lần push đó', 'Push không bị khoá ở công cụ',
  ];
  for (const file of docs) {
    const text = fs.readFileSync(file, 'utf8');
    for (const phrase of oldRules) assert.ok(!text.includes(phrase), `${path.relative(KIT_DIR, file)} còn luật cũ: "${phrase}"`);
  }

  const read = rel => fs.readFileSync(path.join(KIT_DIR, rel), 'utf8');
  assert.match(read('AGENTS.md'), /không agent nào được push, bất kỳ nhánh nào/);
  assert.match(read('workflow/roles/master-delivery.md'), /Master không bao giờ push/);
  for (const rel of ['CLAUDE.md', 'GEMINI.md']) assert.match(read(rel), /Không bao giờ `git push`/, `${rel} phải ghi luật không push`);
  for (const role of ['coder', 'tester', 'reviewer']) {
    assert.match(read(`workflow/roles/${role}.md`), /không `?(bao giờ )?`?git push|không `push`|Không bao giờ `git push`/i, `roles/${role}.md phải ghi luật không push`);
  }
  assert.match(read('workflow/hooks/pre-push'), /OWNER_PUSH/);
});

test('agent chạy ngầm không thừa hưởng OWNER_PUSH, kể cả khi shell của Đại ca đã export sẵn', t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const ownerEnv = { ...env, OWNER_PUSH: '1' };

  const direct = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--msg', 'x', '--json'], { cwd: repoDir, env: ownerEnv });
  assert.equal(direct.status, 0, direct.stderr);

  const taskPath = path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md');
  fs.writeFileSync(taskPath, '---\nid: T-01\ntitle: Env\nstatus: reopened\nto: coder-01\nassignee: coder-01\ntester: tester-02\n---\n', 'utf8');
  const tick = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env: ownerEnv });
  assert.equal(tick.status, 0, tick.stderr);
  assert.equal(run('sh', ['workflow/agent.sh', 'wait', 'coder-01'], { cwd: repoDir, env: ownerEnv }).status, 0);

  const calls = readCalls(callLog);
  assert.ok(calls.length >= 2, 'phải có cả lần chạy trực tiếp lẫn lần watch.sh đánh thức');
  for (const call of calls) assert.equal(call.ownerPush, null, 'agent không được thấy OWNER_PUSH');
});

test('tài liệu thống nhất khoá "Cách review:" với hai giá trị skill và trực tiếp, Master là người quyết', () => {
  const read = rel => fs.readFileSync(path.join(KIT_DIR, rel), 'utf8');
  const masterFeature = read('workflow/roles/master-feature.md');
  const reviewerRole = read('workflow/roles/reviewer.md');
  const reviewerAgent = read('.claude/agents/reviewer.md');

  assert.match(masterFeature, /`Cách review: skill \| trực tiếp`/, 'mẫu file việc phải có khoá Cách review');
  assert.match(masterFeature, /Bạn quyết cách review/, 'Master phải là người quyết');
  assert.match(masterFeature, /Không ghi dòng này thì Reviewer dùng `skill`/, 'mặc định khi thiếu dòng phải là skill');
  for (const [name, text] of [['reviewer.md', reviewerRole], ['subagent reviewer.md', reviewerAgent]]) {
    assert.match(text, /Cách review:/, `${name} phải nhắc khoá Cách review`);
    assert.match(text, /trực tiếp/, `${name} phải mô tả chế độ trực tiếp`);
  }
  assert.match(reviewerRole, /bạn không tự chọn/, 'Reviewer không được tự chọn cách review');
});

test('chạy từ bên trong worktree vẫn trỏ đúng về repo chính', t => {
  const { repoDir, env } = createTempProject(t);
  const wtDir = path.join(repoDir, '.worktrees', 'test-wt');
  assert.equal(run('git', ['-C', repoDir, 'worktree', 'add', wtDir, '-b', 'feat/wt-test']).status, 0);

  const st = run('node', [path.join(repoDir, 'workflow', 'agent.js'), 'status', '--json'], { cwd: wtDir, env });
  assert.equal(st.status, 0, st.stderr);
  const rows = JSON.parse(st.stdout);
  assert.ok(rows.some(r => r.id === 'coder-01'));
});

test('lưu lịch sử nhiều session và chuyển qua lại bằng `use <id> <sessionId>`', t => {
  const { repoDir, callLog, env } = createTempProject(t);

  const r1 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--json'], { cwd: repoDir, env });
  assert.equal(r1.status, 0, r1.stderr);
  const sid1 = JSON.parse(r1.stdout).sessionId;

  const r2 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--new', '--json'], { cwd: repoDir, env });
  assert.equal(r2.status, 0, r2.stderr);
  const sid2 = JSON.parse(r2.stdout).sessionId;
  assert.notEqual(sid2, sid1);

  const sw = run('sh', ['workflow/agent.sh', 'use', 'coder-01', sid1], { cwd: repoDir, env });
  assert.equal(sw.status, 0, sw.stderr);

  const r3 = run('sh', ['workflow/agent.sh', 'run', 'coder-01', '--json'], { cwd: repoDir, env });
  assert.equal(r3.status, 0, r3.stderr);
  const out3 = JSON.parse(r3.stdout);
  assert.equal(out3.mode, 'resumed');
  assert.equal(out3.sessionId, sid1);

  const st = JSON.parse(run('sh', ['workflow/agent.sh', 'status', 'coder-01', '--json'], { cwd: repoDir, env }).stdout);
  assert.equal(st[0].history.length, 2);
  assert.equal(readCalls(callLog)[2].sessionId, sid1);
});

test('update-kit.sh ghi đè core, merge settings.json và giữ nguyên cấu hình dự án', t => {
  const { repoDir, env } = createTempProject(t);

  // Sửa cấu hình riêng của dự án + làm hỏng 1 file core để kiểm tra update ghi đè core & bảo vệ config.
  const customConf = 'BASE_BRANCH=develop\nWORK_BRANCH=feat/keep\nDELIVERY=mr\nWORKFLOW_IN_GIT=yes\n';
  fs.writeFileSync(path.join(repoDir, 'workflow', 'project.conf'), customConf, 'utf8');
  fs.writeFileSync(path.join(repoDir, 'workflow', 'agents.txt'), 'coder-99 coder auto agy --mode accept-edits\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'workflow', 'stack', 'api.sh'), '# custom unit\n', 'utf8');
  fs.writeFileSync(path.join(repoDir, 'workflow', 'agent.js'), '// outdated core\n', 'utf8');

  const settingsPath = path.join(repoDir, '.claude', 'settings.json');
  const oldSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  oldSettings.permissions.allow = oldSettings.permissions.allow.filter(x => !x.includes('agent.sh'));
  oldSettings.permissions.allow.push('Bash(custom-keep:*)');
  fs.writeFileSync(settingsPath, JSON.stringify(oldSettings, null, 2), 'utf8');

  const dry = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repoDir, '--dry-run'], { env });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /workflow\/agent\.js/);
  // Dry-run chưa ghi đè file thật.
  assert.equal(fs.readFileSync(path.join(repoDir, 'workflow', 'agent.js'), 'utf8'), '// outdated core\n');

  const upd = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repoDir], { env });
  assert.equal(upd.status, 0, upd.stderr);

  assert.equal(
    fs.readFileSync(path.join(repoDir, 'workflow', 'agent.js'), 'utf8'),
    fs.readFileSync(path.join(KIT_DIR, 'workflow', 'agent.js'), 'utf8')
  );
  assert.equal(fs.readFileSync(path.join(repoDir, 'workflow', 'project.conf'), 'utf8'), customConf);
  assert.equal(fs.readFileSync(path.join(repoDir, 'workflow', 'agents.txt'), 'utf8'), 'coder-99 coder auto agy --mode accept-edits\n');
  assert.equal(fs.readFileSync(path.join(repoDir, 'workflow', 'stack', 'api.sh'), 'utf8'), '# custom unit\n');

  const mergedSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.ok(mergedSettings.permissions.allow.includes('Bash(custom-keep:*)'));
  assert.ok(mergedSettings.permissions.allow.includes('Bash(sh workflow/agent.sh:*)'));
});

test('install-kit và update-kit chép đủ file vai và subagent reviewer', t => {
  const { repoDir, env } = createTempProject(t);
  const files = ['workflow/roles/reviewer.md', '.claude/agents/reviewer.md'];

  // Cài mới (createTempProject đã chạy install-kit.sh vào repo chưa có .claude).
  for (const f of files) assert.ok(fs.existsSync(path.join(repoDir, f)), `cài mới phải có ${f}`);

  // Cài vào dự án đã có sẵn .claude/: nhánh chép riêng từng subagent.
  const base = path.dirname(repoDir);
  const otherRepo = path.join(base, 'repo-with-claude');
  assert.equal(run('git', ['init', '-b', 'main', otherRepo]).status, 0);
  fs.mkdirSync(path.join(otherRepo, '.claude'), { recursive: true });
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), otherRepo], { env });
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  for (const f of files) assert.ok(fs.existsSync(path.join(otherRepo, f)), `cài vào dự án có .claude phải có ${f}`);

  // Cập nhật: file bị xoá hoặc cũ được khôi phục theo bản của kit.
  fs.rmSync(path.join(repoDir, '.claude/agents/reviewer.md'));
  fs.writeFileSync(path.join(repoDir, 'workflow/roles/reviewer.md'), 'outdated\n', 'utf8');
  const upd = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repoDir], { env });
  assert.equal(upd.status, 0, upd.stderr);
  for (const f of files) {
    assert.equal(fs.readFileSync(path.join(repoDir, f), 'utf8'), fs.readFileSync(path.join(KIT_DIR, f), 'utf8'), `${f} phải khớp bản kit sau update`);
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(err => (err ? reject(err) : resolve(p)));
    });
  });
}

function httpReq(port, method, reqPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: raw }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('monitor.js UI API: thêm agent, đánh thức, tạo phiên mới, đổi phiên và xoá agent', async t => {
  const { repoDir, env } = createTempProject(t);
  const port = await freePort();
  const mon = cp.spawn('node', [path.join(repoDir, 'workflow', 'monitor.js'), '--port', String(port)], {
    cwd: repoDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => {
    try { mon.kill('SIGTERM'); } catch {}
  });

  // Đợi monitor mở cổng.
  let html = '';
  for (let i = 0; i < 30; i++) {
    try {
      const r = await httpReq(port, 'GET', '/');
      if (r.status === 200) { html = r.body; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(html.includes('Quản lý Agent'), 'Monitor HTML phải chứa khu Quản lý Agent');
  const tokMatch = html.match(/const UI_TOKEN='([0-9a-f]+)'/);
  assert.ok(tokMatch, 'Monitor HTML phải nhúng UI_TOKEN');
  const uiToken = tokMatch[1];

  // Thiếu token bị 403.
  const unauth = await httpReq(port, 'POST', '/api/agents', { id: 'coder-03', role: 'coder', mode: 'auto', tool: 'agy' });
  assert.equal(unauth.status, 403);

  // Thêm agent mới qua API.
  const add = await httpReq(port, 'POST', '/api/agents', { id: 'coder-03', role: 'coder', mode: 'auto', tool: 'agy' }, { 'X-UI-Token': uiToken });
  assert.equal(add.status, 200, add.body);
  assert.ok(JSON.parse(add.body).state.agents.some(a => a.id === 'coder-03' && a.cliTool === 'agy'));

  // Đánh thức agent qua API (tạo session đầu tiên).
  const w1 = await httpReq(port, 'POST', '/api/agent/wake', { id: 'coder-03', msg: 'Khảo sát T-01' }, { 'X-UI-Token': uiToken });
  assert.equal(w1.status, 200, w1.body);
  const sid1 = JSON.parse(w1.body).result.sessionId;
  assert.ok(sid1);

  const wait1 = run('sh', ['workflow/agent.sh', 'wait', 'coder-03'], { cwd: repoDir, env });
  assert.equal(wait1.status, 0, wait1.stderr);

  // Yêu cầu tạo phiên mới rồi đánh thức lại.
  const nw = await httpReq(port, 'POST', '/api/agent/new', { id: 'coder-03' }, { 'X-UI-Token': uiToken });
  assert.equal(nw.status, 200, nw.body);
  const w2 = await httpReq(port, 'POST', '/api/agent/wake', { id: 'coder-03', msg: 'Phiên mới' }, { 'X-UI-Token': uiToken });
  assert.equal(w2.status, 200, w2.body);
  const sid2 = JSON.parse(w2.body).result.sessionId;
  assert.notEqual(sid2, sid1);

  const wait2 = run('sh', ['workflow/agent.sh', 'wait', 'coder-03'], { cwd: repoDir, env });
  assert.equal(wait2.status, 0, wait2.stderr);

  // Chuyển về sid1 qua API.
  const sw = await httpReq(port, 'POST', '/api/agent/use', { id: 'coder-03', sessionId: sid1 }, { 'X-UI-Token': uiToken });
  assert.equal(sw.status, 200, sw.body);
  const stRes = JSON.parse((await httpReq(port, 'GET', '/api/state')).body);
  const c3 = stRes.agents.find(a => a.id === 'coder-03');
  assert.equal(c3.session.sessionId, sid1);

  // Xoá agent qua API.
  const del = await httpReq(port, 'POST', '/api/agents/delete', { id: 'coder-03' }, { 'X-UI-Token': uiToken });
  assert.equal(del.status, 200, del.body);
  assert.ok(!JSON.parse(del.body).state.agents.some(a => a.id === 'coder-03'));

  // Dòng đội (#team) còn nguyên khi thêm, sửa agent; xoá agent thì gỡ nó khỏi đội, xoá Master thì bỏ cả dòng đội
  const agentsPath = path.join(repoDir, 'workflow', 'agents.txt');
  assert.match(fs.readFileSync(agentsPath, 'utf8'), /^#team master-02: coder-02 tester-02$/m);
  const delCoder = await httpReq(port, 'POST', '/api/agents/delete', { id: 'coder-02' }, { 'X-UI-Token': uiToken });
  assert.equal(delCoder.status, 200, delCoder.body);
  assert.match(fs.readFileSync(agentsPath, 'utf8'), /^#team master-02: tester-02$/m);
  const delMaster = await httpReq(port, 'POST', '/api/agents/delete', { id: 'master-02' }, { 'X-UI-Token': uiToken });
  assert.equal(delMaster.status, 200, delMaster.body);
  const after = fs.readFileSync(agentsPath, 'utf8');
  assert.doesNotMatch(after, /^#team master-02/m);
  assert.match(after, /^#team master-01: coder-01 tester-01$/m);
  assert.equal(run('sh', ['workflow/watch.sh', '--lint'], { cwd: repoDir, env }).stdout.includes('#team'), false, 'lint không còn báo dòng đội');
});

async function startMonitor(t, repoDir, env, extraArgs = []) {
  const port = await freePort();
  const mon = cp.spawn('node', [path.join(repoDir, 'workflow', 'monitor.js'), '--port', String(port), ...extraArgs], {
    cwd: repoDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} });
  let html = '';
  for (let i = 0; i < 30; i++) {
    try {
      const r = await httpReq(port, 'GET', '/');
      if (r.status === 200) { html = r.body; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(html, 'monitor phải trả trang chủ');
  // Giao diện tách ra workflow/monitor-ui/: tải script và CSS, gắn vào trang để các kiểm tra nội dung vẫn áp dụng
  const js = await httpReq(port, 'GET', '/ui/app.js');
  const css = await httpReq(port, 'GET', '/ui/style.css');
  assert.equal(js.status, 200, 'monitor phải trả /ui/app.js');
  assert.equal(css.status, 200, 'monitor phải trả /ui/style.css');
  assert.match(html, /<script src="\/ui\/app\.js"><\/script>/);
  html = html + '<script>' + js.body + '</script><style>' + css.body + '</style>';
  return { port, html };
}

function assertBrowserScriptsCompile(html) {
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.trim());
  assert.ok(scripts.length > 0, 'trang phải có script');
  for (const code of scripts) assert.doesNotThrow(() => new vm.Script(code), 'script trình duyệt phải biên dịch được');
}

test('monitor.js: vai reviewer (form, API, trạng thái in_review) và script trình duyệt biên dịch được', async t => {
  const { repoDir, env } = createTempProject(t);
  fs.writeFileSync(
    path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Review\nstatus: in_review\nto: reviewer-01\nassignee: coder-01\nreviewer: reviewer-01\ntester: tester-02\n---\n',
    'utf8'
  );
  const { port, html } = await startMonitor(t, repoDir, env);
  assertBrowserScriptsCompile(html);
  assert.ok(html.includes('<option value="reviewer">reviewer</option>'), 'form thêm agent phải có vai reviewer');
  assert.ok(html.includes("in_review:'đang review code'"), 'bảng nhãn trạng thái phải có in_review');
  const uiToken = html.match(/const UI_TOKEN='([0-9a-f]+)'/)[1];

  const state = JSON.parse((await httpReq(port, 'GET', '/api/state')).body);
  const feature = state.features.find(f => f.id === 'F-001');
  const item = feature.items.find(i => i.id === 'T-01');
  assert.equal(item.reviewer, 'reviewer-01', 'state phải mang theo trường reviewer');
  assert.ok(feature.members.includes('reviewer-01'), 'reviewer là thành viên của tính năng');
  const reviewer = state.agents.find(a => a.id === 'reviewer-01');
  assert.equal(reviewer.role, 'reviewer');
  assert.ok(reviewer.pending.some(p => p.endsWith('tasks/T-01.md')), 'việc in_review phải hiện là việc chờ reviewer-01');
  assert.ok(!state.unknown.includes('reviewer-01'), 'reviewer-01 đã khai trong agents.txt');

  const add = await httpReq(port, 'POST', '/api/agents', { id: 'reviewer-02', role: 'reviewer', mode: 'auto', tool: 'claude', model: 'opus' }, { 'X-UI-Token': uiToken });
  assert.equal(add.status, 200, add.body);
  const added = JSON.parse(add.body).state.agents.find(a => a.id === 'reviewer-02');
  assert.ok(added, 'reviewer-02 phải có trong state');
  assert.equal(added.role, 'reviewer');
  assert.equal(added.cliTool, 'claude', JSON.stringify(added));
  assert.match(fs.readFileSync(path.join(repoDir, 'workflow', 'agents.txt'), 'utf8'), /^reviewer-02\s+reviewer\s+auto\s+claude .*--model opus/m);

  const bad = await httpReq(port, 'POST', '/api/agents', { id: 'qa-01', role: 'qa', mode: 'auto', tool: 'claude' }, { 'X-UI-Token': uiToken });
  assert.equal(bad.status, 400, 'vai không có trong danh sách phải bị từ chối');
});

test('monitor.js API chat: nhắn Master thì xếp tin cho lệnh canh (.ask), nhắn coder thì đánh thức kèm lời nhắn; tin rỗng, ID lạ bị từ chối', async t => {
  const { repoDir, env } = createTempProject(t);
  // CLI giả chạy chậm một chút: nhắn lần hai lúc coder-01 còn đang chạy phải bị từ chối (409)
  const { port, html } = await startMonitor(t, repoDir, { ...env, MOCK_SLEEP_MS: '1500' });
  const uiToken = html.match(/const UI_TOKEN='([0-9a-f]+)'/)[1];
  const post = body => httpReq(port, 'POST', '/api/agent/chat', body, { 'X-UI-Token': uiToken });

  const toMaster = await post({ id: 'master-01', text: 'F-001 tới đâu rồi?' });
  assert.equal(toMaster.status, 200, toMaster.body);
  const mres = JSON.parse(toMaster.body);
  assert.equal(mres.queued, true);
  assert.equal(mres.listening, false, 'chưa có lệnh canh nào');
  const ask = fs.readFileSync(path.join(repoDir, 'workflow', '.run', 'master-01.ask'), 'utf8').trim().split('\n');
  assert.equal(JSON.parse(ask[0]).text, 'F-001 tới đâu rồi?');
  const m01 = mres.state.agents.find(a => a.id === 'master-01');
  assert.equal(m01.asks, 1);
  assert.deepEqual(m01.chat.map(m => [m.from, m.kind, m.text]), [['owner', 'ask', 'F-001 tới đâu rồi?']]);

  const toCoder = await post({ id: 'coder-01', text: 'Làm T-01 nhé' });
  assert.equal(toCoder.status, 200, toCoder.body);
  const sent = JSON.parse(toCoder.body).state.agents.find(a => a.id === 'coder-01');
  assert.ok(sent.chat.some(m => m.from === 'owner' && m.text === 'Làm T-01 nhé'), 'vừa gửi xong đã thấy tin của mình');
  assert.equal(sent.running, true, 'vừa đánh thức: đang chạy (kẻo trang cho gửi tin thứ hai)');
  const again = await post({ id: 'coder-01', text: 'Thêm nữa' });
  assert.equal(again.status, 409, again.body);
  assert.equal(run('sh', ['workflow/agent.sh', 'wait', 'coder-01'], { cwd: repoDir, env }).status, 0);
  const state = JSON.parse((await httpReq(port, 'GET', '/api/state')).body);
  const c01 = state.agents.find(a => a.id === 'coder-01');
  assert.ok(c01.chat.some(m => m.from === 'owner' && m.via === 'monitor' && m.text === 'Làm T-01 nhé'), JSON.stringify(c01.chat));
  assert.ok(c01.chat.some(m => m.from === 'coder-01' && m.kind === 'reply'), 'câu trả lời của lượt hiện trong khung');

  assert.equal((await post({ id: 'coder-01', text: '   ' })).status, 400);
  assert.equal((await post({ id: 'ghost-01', text: 'x' })).status, 404);
});

test('monitor.js --demo: có reviewer-01 và việc in_review, script biên dịch được', async t => {
  const { repoDir, env } = createTempProject(t);
  const { port, html } = await startMonitor(t, repoDir, env, ['--demo']);
  assertBrowserScriptsCompile(html);
  const state = JSON.parse((await httpReq(port, 'GET', '/api/state')).body);
  assert.ok(state.agents.some(a => a.id === 'reviewer-01' && a.role === 'reviewer'));
  const item = state.features.flatMap(f => f.items).find(i => i.status === 'in_review');
  assert.ok(item, 'dữ liệu xem thử phải có một việc in_review');
  assert.equal(item.reviewer, 'reviewer-01');
});

test('opencode: tạo coder/tester qua monitor API, resume đúng --session và watch.sh --once đánh thức được', async t => {
  const { repoDir, callLog, env } = createTempProject(t);
  const port = await freePort();
  const mon = cp.spawn('node', [path.join(repoDir, 'workflow', 'monitor.js'), '--port', String(port)], {
    cwd: repoDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => {
    try { mon.kill('SIGTERM'); } catch {}
  });

  let html = '';
  for (let i = 0; i < 30; i++) {
    try {
      const r = await httpReq(port, 'GET', '/');
      if (r.status === 200) { html = r.body; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(html.includes('<option value="opencode">opencode</option>'), 'UI phải có option opencode');
  const uiToken = html.match(/const UI_TOKEN='([0-9a-f]+)'/)[1];

  // Tạo coder-03 và tester-03 dùng opencode qua API.
  const addCoder = await httpReq(port, 'POST', '/api/agents', {
    id: 'coder-03',
    role: 'coder',
    mode: 'auto',
    tool: 'opencode',
    model: 'openrouter/deepseek/deepseek-chat',
  }, { 'X-UI-Token': uiToken });
  assert.equal(addCoder.status, 200, addCoder.body);
  assert.ok(JSON.parse(addCoder.body).state.agents.some(a => a.id === 'coder-03' && a.cliTool === 'opencode'));

  const addTester = await httpReq(port, 'POST', '/api/agents', {
    id: 'tester-03',
    role: 'tester',
    mode: 'auto',
    tool: 'opencode',
    model: 'openrouter/deepseek/deepseek-r1',
  }, { 'X-UI-Token': uiToken });
  assert.equal(addTester.status, 200, addTester.body);
  assert.ok(JSON.parse(addTester.body).state.agents.some(a => a.id === 'tester-03' && a.cliTool === 'opencode'));

  // Đánh thức lần 1 (tạo session mới).
  const r1 = run('sh', ['workflow/agent.sh', 'run', 'coder-03', '--msg', 'Làm thử', '--json'], { cwd: repoDir, env });
  assert.equal(r1.status, 0, r1.stderr);
  const out1 = JSON.parse(r1.stdout);
  assert.equal(out1.tool, 'opencode');
  assert.equal(out1.mode, 'new');
  assert.ok(out1.sessionId && out1.sessionId.startsWith('ses_'));

  // Đánh thức lần 2 qua watch.sh --once cho tester-03 (đổi task sang to: tester-03) và resume coder-03.
  const r2 = run('sh', ['workflow/agent.sh', 'run', 'coder-03', '--msg', 'Làm tiếp', '--json'], { cwd: repoDir, env });
  assert.equal(r2.status, 0, r2.stderr);
  const out2 = JSON.parse(r2.stdout);
  assert.equal(out2.mode, 'resumed');
  assert.equal(out2.sessionId, out1.sessionId);

  const taskPath = path.join(repoDir, 'workflow', 'F-001-demo', 'tasks', 'T-01.md');
  fs.writeFileSync(taskPath, '---\nid: T-01\ntitle: Kiem thu\nstatus: in_test\nto: tester-03\nassignee: coder-03\ntester: tester-03\n---\n', 'utf8');
  const wOnce = run('sh', ['workflow/watch.sh', '--once'], { cwd: repoDir, env });
  assert.equal(wOnce.status, 0, wOnce.stderr || wOnce.stdout);
  const waitTester = run('sh', ['workflow/agent.sh', 'wait', 'tester-03'], { cwd: repoDir, env });
  assert.equal(waitTester.status, 0, waitTester.stderr);

  const calls = readCalls(callLog).filter(c => c.tool === 'opencode');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].args[0], 'run');
  assert.equal(calls[0].resumed, false);
  assert.equal(calls[1].resumed, true);
  assert.ok(calls[1].args.includes('--session'));
  assert.ok(calls[1].args.includes(out1.sessionId));
  assert.equal(calls[2].resumed, false);
  assert.ok(calls[2].args.includes('openrouter/deepseek/deepseek-r1'));
});
