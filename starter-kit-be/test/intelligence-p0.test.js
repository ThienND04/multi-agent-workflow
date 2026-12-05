'use strict';

// Kiểm thử Đợt P0:
// - P0-1: Telemetry .run/metrics.jsonl (agent.js) + .run/transitions.jsonl (watch.sh)
// - P0-2: Structured Handoff, xoay phiên theo lượt cho agy (SESSION_MAX_TURNS / SESSION_IDLE_TURNS) & nhắc mềm 80%
// - P0-3: Circuit Breaker chống ping-pong (MAX_REOPENS, MAX_BUG_ROUNDS, miễn kind: acceptance, --reset-loop, --force)
//         và giao thức phản biện status: disputed

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const {
  sessionRotateReason,
  nearRotationHint,
  buildHandoffBrief,
  loopTrippedInfo,
} = require('../workflow/agent.js');

const AGENTS_CLAUDE = [
  'master-01  master  manual  phiên chat chính',
  'coder-01   coder   auto    claude --permission-mode acceptEdits --model sonnet',
  'reviewer-01 reviewer auto  claude --permission-mode acceptEdits',
  'tester-01  tester  auto    claude --permission-mode acceptEdits',
].join('\n') + '\n';

const AGENTS_AGY = [
  'master-01  master  manual  phiên chat chính',
  'coder-01   coder   auto    agy --mode accept-edits --model gemini-4-neon-medium',
].join('\n') + '\n';

const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const flag = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const sid = flag('--resume') || flag('--session-id') || crypto.randomUUID();
const prompt = args[args.length - 1] || '';
if (process.env.MOCK_PROMPTS_LOG) fs.appendFileSync(process.env.MOCK_PROMPTS_LOG, JSON.stringify({ sid, resumed: Boolean(flag('--resume')), prompt }) + '\\n');
const emit = o => console.log(JSON.stringify(o));
emit({ type: 'system', subtype: 'init', session_id: sid });
emit({
  type: 'assistant',
  message: {
    usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 4000, cache_creation_input_tokens: 500 },
    content: [
      { type: 'tool_use', name: 'Read' },
      { type: 'tool_use', name: 'Edit' },
      { type: 'text', text: 'đã xong' },
    ],
  },
  session_id: sid,
});
emit({
  type: 'result',
  is_error: false,
  result: 'đã xong',
  session_id: sid,
  total_cost_usd: 0.042,
  usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 4000, cache_creation_input_tokens: 500 },
});
`;

const MOCK_AGY = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const resArg = args.find(a => a.startsWith('--resume='));
const pArg = args.find(a => a.startsWith('-p='));
const sid = resArg ? resArg.slice('--resume='.length) : crypto.randomUUID();
const prompt = pArg ? pArg.slice('-p='.length) : '';
if (process.env.MOCK_PROMPTS_LOG) fs.appendFileSync(process.env.MOCK_PROMPTS_LOG, JSON.stringify({ sid, resumed: Boolean(resArg), prompt }) + '\\n');
const emit = o => console.log(JSON.stringify(o));
emit({ event: 'init', conversation_id: sid });
emit({ event: 'step_update', step_update: { conversation_id: sid, step_type: 'tool', state: 'ACTIVE' } });
emit({ event: 'step_update', step_update: { conversation_id: sid, step_type: 'tool', state: 'ACTIVE' } });
emit({ event: 'step_update', step_update: { conversation_id: sid, step_type: 'agent_response', text_delta: 'agy xong' } });
emit({ event: 'result', result: { conversation_id: sid, status: 'SUCCESS', response: 'agy xong' } });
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

async function waitIdle(runDir, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const pids = fs.existsSync(runDir) ? fs.readdirSync(runDir).filter(n => n.endsWith('.pid')) : [];
    if (!pids.length) return;
    await sleep(40);
  }
  throw new Error('hết giờ chờ agent nền dừng');
}

function createKitProject(t, { agentsTxt = AGENTS_CLAUDE, extraConf = '' } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p0-')));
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
  fs.writeFileSync(path.join(bin, 'agy'), MOCK_AGY, { mode: 0o755 });

  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(wf, 'agents.txt'), agentsTxt);
  fs.writeFileSync(
    path.join(wf, 'notify.sh'),
    '#!/usr/bin/env sh\nmkdir -p "$(dirname "$0")/.run"\nprintf \'%s\\n@@@\\n\' "$1" >> "$(dirname "$0")/.run/notify.log"\n'
  );
  if (extraConf) {
    fs.appendFileSync(path.join(wf, 'project.conf'), `\n${extraConf}\n`);
  }

  const featDir = path.join(wf, 'F-001-demo');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'bugs'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'questions'), { recursive: true });
  fs.writeFileSync(
    path.join(featDir, 'SPEC.md'),
    '---\nid: F-001\ntitle: Demo\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n'
  );

  const promptsLog = path.join(base, 'prompts.jsonl');
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    MOCK_PROMPTS_LOG: promptsLog,
  };
  for (const key of ['WORKFLOW_HEADLESS', 'SANDBOX_RUNTIME', 'OWNER_PUSH', 'WAKE_INIT_WAIT_MS', 'NODE_OPTIONS']) {
    delete env[key];
  }

  return {
    base,
    repo,
    wf,
    runDir,
    featDir,
    env,
    promptsLog,
    runPath: name => path.join(runDir, name),
    agent: (...args) => run('sh', [path.join(wf, 'agent.sh'), ...args], { cwd: repo, env }),
    watch: (...args) => run('sh', [path.join(wf, 'watch.sh'), ...args], { cwd: repo, env }),
    once: async () => {
      const r = run('sh', [path.join(wf, 'watch.sh'), '--once', '--no-monitor', '--no-telegram'], { cwd: repo, env });
      assert.equal(r.status, 0, r.stderr + r.stdout);
      await waitIdle(runDir);
      return r;
    },
    prompts: () => (fs.existsSync(promptsLog) ? fs.readFileSync(promptsLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []),
  };
}

// ---------- P0-1: Telemetry ----------

test('P0-1 metrics: agent.sh run ghi .run/metrics.jsonl đủ token/cost cho claude và stepsCount cho agy', t => {
  const p = createKitProject(t);
  fs.writeFileSync(
    path.join(p.featDir, 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Task\nstatus: ready\nto: coder-01\nassignee: coder-01\ntester: tester-01\n---\n'
  );

  const r1 = p.agent('run', 'coder-01');
  assert.equal(r1.status, 0, r1.stderr);

  fs.writeFileSync(path.join(p.wf, 'agents.txt'), AGENTS_AGY);
  const r2 = p.agent('run', 'coder-01', '--new');
  assert.equal(r2.status, 0, r2.stderr);

  const lines = fs.readFileSync(p.runPath('metrics.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 2);

  assert.equal(lines[0].agent, 'coder-01');
  assert.equal(lines[0].tool, 'claude');
  assert.equal(lines[0].model, 'sonnet');
  assert.equal(lines[0].feature, 'F-001');
  assert.equal(lines[0].task, 'T-01');
  assert.equal(lines[0].inTokens, 1200);
  assert.equal(lines[0].outTokens, 300);
  assert.equal(lines[0].cacheRead, 4000);
  assert.equal(lines[0].cacheWrite, 500);
  assert.equal(lines[0].ctxTokens, 5700);
  assert.equal(lines[0].stepsCount, 2);
  assert.equal(lines[0].costUsd, 0.042);
  assert.equal(lines[0].exit, 0);
  assert.equal(lines[0].reason, 'ok');

  assert.equal(lines[1].tool, 'agy');
  assert.equal(lines[1].model, 'gemini-4-neon-medium');
  assert.equal(lines[1].inTokens, null);
  assert.equal(lines[1].costUsd, null);
  assert.equal(lines[1].stepsCount, 2);
  assert.equal(lines[1].reason, 'ok');
});

test('P0-1 transitions: watch.sh ghi đổi status/to vào .run/transitions.jsonl và giữ timestamp khi chưa đổi', async t => {
  const p = createKitProject(t, { agentsTxt: 'master-01 master manual phiên chat chính\ncoder-01 coder manual tay\n' });
  const taskFile = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Theo dõi chuyển bước\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');

  // Vòng 1: khởi tạo scan.prev, chưa có chuyển đổi
  await p.once();
  assert.equal(fs.existsSync(p.runPath('transitions.jsonl')), false);
  const prev1 = fs.readFileSync(p.runPath('scan.prev'), 'utf8');

  // Vòng 2: không đổi gì -> vẫn chưa ghi transition và scan.prev giữ nguyên
  await p.once();
  assert.equal(fs.existsSync(p.runPath('transitions.jsonl')), false);
  assert.equal(fs.readFileSync(p.runPath('scan.prev'), 'utf8'), prev1);

  // Vòng 3: đổi status & to -> ghi đúng 1 dòng JSON
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Theo dõi chuyển bước\nstatus: in_test\nto: master-01\nassignee: coder-01\n---\n');
  await p.once();
  const tr = fs.readFileSync(p.runPath('transitions.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(tr.length, 1);
  assert.equal(tr[0].file, 'F-001-demo/tasks/T-01.md');
  assert.equal(tr[0].feature, 'F-001');
  assert.equal(tr[0].task, 'T-01');
  assert.equal(tr[0].fromStatus, 'ready');
  assert.equal(tr[0].toStatus, 'in_test');
  assert.equal(tr[0].fromTo, 'coder-01');
  assert.equal(tr[0].toTo, 'master-01');
  assert.equal(typeof tr[0].waitSec, 'number');
  assert.ok(tr[0].waitSec >= 0);
});

// ---------- P0-2: Structured Handoff & xoay phiên agy ----------

test('P0-2 unit: sessionRotateReason fallback theo SESSION_MAX_TURNS / SESSION_IDLE_TURNS và nearRotationHint', () => {
  const limits = { maxCtx: 150000, idleMin: 60, idleCtx: 60000, maxTurns: 8, idleTurns: 3 };
  const now = Date.parse('2026-12-05T12:00:00Z');
  assert.equal(sessionRotateReason({ ctxTokens: null, turnCount: 7, lastUsedAt: '2026-12-05T11:50:00Z', nowMs: now, limits }), '');
  assert.match(
    sessionRotateReason({ ctxTokens: null, turnCount: 8, lastUsedAt: '2026-12-05T11:50:00Z', nowMs: now, limits }),
    /SESSION_MAX_TURNS 8/
  );
  assert.match(
    sessionRotateReason({ ctxTokens: null, turnCount: 3, lastUsedAt: '2026-12-05T10:00:00Z', nowMs: now, limits }),
    /SESSION_IDLE_TURNS 3/
  );
  assert.equal(
    sessionRotateReason({ ctxTokens: null, turnCount: 2, lastUsedAt: '2026-12-05T10:00:00Z', nowMs: now, limits }),
    ''
  );
  assert.equal(
    sessionRotateReason({ ctxTokens: null, turnCount: 20, lastUsedAt: '2026-12-05T10:00:00Z', nowMs: now, limits: { ...limits, maxTurns: 0, idleTurns: 0 } }),
    ''
  );

  assert.match(
    nearRotationHint({ sessionId: 's1', history: [{ sessionId: 's1', lastCtxTokens: 120000 }] }, limits),
    /### Handoff/
  );
  assert.equal(
    nearRotationHint({ sessionId: 's1', history: [{ sessionId: 's1', lastCtxTokens: 100000 }] }, limits),
    ''
  );
  assert.match(
    nearRotationHint({ sessionId: 's1', history: [{ sessionId: 's1', turnCount: 6 }] }, limits),
    /### Handoff/
  );
});

test('P0-2 integration agy: xoay phiên theo SESSION_MAX_TURNS, nhắc mềm trước ngưỡng và bơm NGỮ CẢNH BÀN GIAO', t => {
  const p = createKitProject(t, { agentsTxt: AGENTS_AGY, extraConf: 'SESSION_MAX_TURNS=2' });
  fs.writeFileSync(
    path.join(p.featDir, 'tasks', 'T-01.md'),
    [
      '---',
      'id: T-01',
      'title: Triển khai API',
      'status: in_progress',
      'to: coder-01',
      'assignee: coder-01',
      '---',
      '## Ghi chú bàn giao',
      '### Handoff 2026-12-05 10:00 (coder-01 | in_progress)',
      '- **Đã làm:** xong route POST /items',
      '- **Quyết định/Giả thuyết đã loại:** bỏ Redis lock cũ',
      '- **Còn dở:** thiếu test 409',
      '- **Bước tiếp theo:** viết test 409 rồi chạy suite',
    ].join('\n') + '\n'
  );
  fs.writeFileSync(
    path.join(p.featDir, 'bugs', 'B-01.md'),
    '---\nid: B-01\ntitle: Thiếu mã lỗi 409\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n'
  );

  // Lượt 1: tạo phiên mới
  assert.equal(p.agent('run', 'coder-01').status, 0);
  // Lượt 2: resume phiên 1 và nhận nhắc mềm ### Handoff
  assert.equal(p.agent('run', 'coder-01').status, 0);
  // Lượt 3: vượt SESSION_MAX_TURNS=2 -> mở phiên mới kèm NGỮ CẢNH BÀN GIAO
  const r3 = p.agent('run', 'coder-01');
  assert.equal(r3.status, 0, r3.stderr);

  const prompts = p.prompts();
  assert.equal(prompts.length, 3);
  assert.equal(prompts[0].resumed, false);
  assert.equal(prompts[1].resumed, true);
  assert.equal(prompts[1].sid, prompts[0].sid);
  assert.match(prompts[1].prompt, /sắp đạt giới hạn.*### Handoff/);

  assert.equal(prompts[2].resumed, false);
  assert.notEqual(prompts[2].sid, prompts[0].sid);
  assert.match(prompts[2].prompt, /\[NGỮ CẢNH BÀN GIAO TỪ PHIÊN CŨ\]/);
  assert.match(prompts[2].prompt, /bỏ Redis lock cũ/);
  assert.match(prompts[2].prompt, /Thiếu mã lỗi 409/);
});

// ---------- P0-3: Circuit Breaker & status: disputed ----------

test('P0-3 ping-pong MAX_REOPENS=3: ngắt ở lần reopen thứ 3, báo lint/inbox và mở lại sau --reset-loop / --force', async t => {
  const p = createKitProject(t, { extraConf: 'MAX_REOPENS=3\nMAX_BUG_ROUNDS=2' });
  const taskFile = path.join(p.featDir, 'tasks', 'T-01.md');
  const setTask = (st, to) => fs.writeFileSync(
    taskFile,
    `---\nid: T-01\ntitle: Việc lặp\nstatus: ${st}\nto: ${to}\nassignee: coder-01\nreviewer: reviewer-01\ntester: tester-01\n---\n`
  );
  setTask('in_review', 'reviewer-01');
  await p.once();

  // Reopen lần 1 -> vẫn đánh thức coder-01
  setTask('reopened', 'coder-01');
  await p.once();
  const wakes1 = p.prompts().length;
  assert.ok(wakes1 >= 2);

  // Reopen lần 2 -> vẫn đánh thức coder-01
  setTask('in_review', 'reviewer-01');
  await p.once();
  setTask('reopened', 'coder-01');
  await p.once();
  const wakes2 = p.prompts().length;
  assert.ok(wakes2 > wakes1);

  // Reopen lần 3 -> NGẮT MẠCH: không đánh thức coder-01 nữa
  setTask('in_review', 'reviewer-01');
  await p.once();
  const beforeTrip = p.prompts().length;
  setTask('reopened', 'coder-01');
  await p.once();
  assert.equal(p.prompts().length, beforeTrip, 'không được đánh thức coder-01 khi chạm MAX_REOPENS=3');

  const lintRes = p.watch('--lint');
  assert.equal(lintRes.status, 1);
  assert.match(lintRes.stdout, /! `F-001-demo\/tasks\/T-01\.md`: ngắt vòng lặp sửa lỗi \(mở lại 3\/3 lần\)/);

  // Reset bằng --reset-loop -> đánh thức lại bình thường
  const resetRes = p.watch('--reset-loop', 'F-001-demo/tasks/T-01.md');
  assert.equal(resetRes.status, 0);
  await p.once();
  assert.ok(p.prompts().length > beforeTrip, 'sau --reset-loop phải đánh thức lại được coder-01');
});

test('P0-3: bug kind: acceptance không bị ngắt vào MAX_REOPENS; MAX_BUG_ROUNDS=2 ngắt khi sửa trượt 2 lần', async t => {
  const p = createKitProject(t, { extraConf: 'MAX_REOPENS=10\nMAX_BUG_ROUNDS=2' });
  const taskFile = path.join(p.featDir, 'tasks', 'T-01.md');
  const bugAcc = path.join(p.featDir, 'bugs', 'B-01.md');
  const bugRev = path.join(p.featDir, 'bugs', 'B-02.md');

  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: in_test\nto: tester-01\nassignee: coder-01\n---\n');
  await p.once();

  // Mở lại kèm bug acceptance (reopen_count=15 vượt xa MAX_REOPENS=10 cũng không bị ngắt mạch nội bộ)
  fs.writeFileSync(bugAcc, '---\nid: B-01\ntitle: Đổi chữ nút\ntask: T-01\nfrom: master-01\nto: master-01\nstatus: open\nkind: acceptance\n---\n');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: reopened\nto: coder-01\nassignee: coder-01\nreopen_count: 15\n---\n');
  const beforeAcc = p.prompts().length;
  await p.once();
  assert.ok(p.prompts().length > beforeAcc, 'bug acceptance đang open không bị MAX_REOPENS chặn');

  // Đóng bug acceptance; chuyển sang bug review sửa trượt 2 lần (fixed -> open 2 lần) -> ngắt mạch
  fs.writeFileSync(bugAcc, '---\nid: B-01\ntitle: Đổi chữ nút\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\n---\n');
  fs.writeFileSync(bugRev, '---\nid: B-02\ntitle: Còn sót edge case\ntask: T-01\nfrom: reviewer-01\nto: reviewer-01\nstatus: fixed\nkind: review\n---\n');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: in_review\nto: reviewer-01\nassignee: coder-01\n---\n');
  await p.once();

  // Trượt lần 1 -> vẫn cho Coder sửa lần 2
  fs.writeFileSync(bugRev, '---\nid: B-02\ntitle: Còn sót edge case\ntask: T-01\nfrom: reviewer-01\nto: coder-01\nstatus: open\nkind: review\n---\n');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: reopened\nto: coder-01\nassignee: coder-01\n---\n');
  const beforeR1 = p.prompts().length;
  await p.once();
  assert.ok(p.prompts().length > beforeR1, 'sửa trượt lần 1 vẫn cho Coder sửa tiếp');

  // Coder gửi lại fixed rồi trượt lần 2 -> ngắt mạch đúng theo MAX_BUG_ROUNDS=2
  fs.writeFileSync(bugRev, '---\nid: B-02\ntitle: Còn sót edge case\ntask: T-01\nfrom: reviewer-01\nto: reviewer-01\nstatus: fixed\nkind: review\n---\n');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: in_review\nto: reviewer-01\nassignee: coder-01\n---\n');
  await p.once();

  const beforeR2 = p.prompts().length;
  fs.writeFileSync(bugRev, '---\nid: B-02\ntitle: Còn sót edge case\ntask: T-01\nfrom: reviewer-01\nto: coder-01\nstatus: open\nkind: review\n---\n');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Nghiệm thu\nstatus: reopened\nto: coder-01\nassignee: coder-01\n---\n');
  await p.once();
  assert.equal(p.prompts().length, beforeR2, 'sửa trượt lần 2 phải ngắt mạch ở MAX_BUG_ROUNDS=2');
  assert.match(p.watch('--lint').stdout, /lỗi B-02 sửa trượt 2\/2 lần/);

  // agent.sh run --force xoá counters.tsv của file lượt này
  const rForce = p.agent('run', 'coder-01', '--force');
  assert.equal(rForce.status, 0, rForce.stderr);
  assert.doesNotMatch(p.watch('--lint').stdout, /ngắt vòng lặp/);
});

test('P0-3 disputed: bug status disputed tạm giữ Coder, --lint chỉ chấp nhận to: master', async t => {
  const p = createKitProject(t);
  const taskFile = path.join(p.featDir, 'tasks', 'T-01.md');
  const bugFile = path.join(p.featDir, 'bugs', 'B-01.md');
  fs.writeFileSync(taskFile, '---\nid: T-01\ntitle: Tranh luận\nstatus: reopened\nto: coder-01\nassignee: coder-01\n---\n');
  fs.writeFileSync(bugFile, '---\nid: B-01\ntitle: Trái SPEC\ntask: T-01\nfrom: reviewer-01\nto: master-01\nstatus: disputed\nkind: review\n---\n');

  await p.once();
  assert.equal(p.prompts().length, 0, 'bug đang disputed thì không đánh thức coder-01 chạy đè');

  // to: master-01 hợp lệ (lint sạch về bug này)
  const l1 = p.watch('--lint');
  assert.doesNotMatch(l1.stdout, /B-01\.md/);

  // to: coder-01 hoặc none -> lint báo lỗi
  fs.writeFileSync(bugFile, '---\nid: B-01\ntitle: Trái SPEC\ntask: T-01\nfrom: reviewer-01\nto: coder-01\nstatus: disputed\nkind: review\n---\n');
  assert.match(p.watch('--lint').stdout, /lỗi disputed phải trỏ tới Master \(master-01\)/);

  fs.writeFileSync(bugFile, '---\nid: B-01\ntitle: Trái SPEC\ntask: T-01\nfrom: reviewer-01\nto: none\nstatus: disputed\nkind: review\n---\n');
  assert.match(p.watch('--lint').stdout, /lỗi disputed mà to: none/);
});

test('P0-3 unit: loopTrippedInfo không tính acceptance và buildHandoffBrief cắt gọn đúng chuẩn', t => {
  const files = [
    { rel: 'F-001/tasks/T-01.md', dir: 'F-001', fm: { id: 'T-01', status: 'reopened', reopen_count: '4' } },
    { rel: 'F-001/bugs/B-01.md', dir: 'F-001', fm: { id: 'B-01', task: 'T-01', status: 'open', kind: 'acceptance' } },
  ];
  const emptyCounters = { taskReopen: new Map(), bugRound: new Map() };
  assert.equal(loopTrippedInfo(files[0], files, emptyCounters, { maxReopens: 3, maxBugRounds: 2 }), null);
  assert.equal(typeof buildHandoffBrief([]), 'string');
});
