'use strict';

// Kiểm thử Đợt B + P2 (2026.12.07.02) — chạy 100% với CLI giả cục bộ (0 quota Claude thật):
// - B1: Parallel Verification (VERIFY_MODE=parallel, in_verify, Join Gate)
// - B2: Test-First song song (TEST_FIRST=1, suite_status: pending -> suite_ready)
// - B3: Health-aware routeTask, Quota Failover & mềm hoá #team (TEAM_BORROW=1)
// - B4: Zero-token Merge Dry-Run (merge-check) & Custom Unit Preflight Rules (*.preflight.json)
// - B5: Auto-Unblock depends_on (AUTO_UNBLOCK=1, parallel vs sequential)
// - B6: Closed Pattern Taxonomy & Graduate Lens (learn.js)

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');

const AGENTS_TXT = [
  'master-01    master   manual  phiên chat chính',
  'master-02    master   manual  phiên chat song song',
  '#team master-01: coder-01 reviewer-01 tester-01',
  '#team master-02: coder-02',
  '#meta coder-01:    tier=fast   model=sonnet cost=1',
  '#meta coder-02:    tier=fast   model=gemini cost=1',
  '#meta reviewer-01: tier=strong model=opus   cost=3',
  '#meta tester-01:   tier=strong model=gemini cost=2',
  'coder-01     coder    auto    claude --permission-mode acceptEdits --model sonnet',
  'coder-02     coder    auto    agy --mode accept-edits',
  'reviewer-01  reviewer auto    claude --permission-mode acceptEdits --model opus',
  'tester-01    tester   auto    agy --mode accept-edits',
].join('\n') + '\n';

const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const flag = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const sid = flag('--resume') || flag('--session-id') || crypto.randomUUID();
const prompt = args[args.length - 1] || '';
if (process.env.MOCK_PROMPTS_LOG) {
  fs.appendFileSync(process.env.MOCK_PROMPTS_LOG, JSON.stringify({ tool: 'claude', sid, prompt }) + '\\n');
}
const emit = o => console.log(JSON.stringify(o));
emit({ type: 'system', subtype: 'init', session_id: sid });
emit({ type: 'result', is_error: false, result: 'ok', session_id: sid, total_cost_usd: 0.01 });
`;

const MOCK_AGY = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const resArg = args.find(a => a.startsWith('--resume='));
const pArg = args.find(a => a.startsWith('-p='));
const sid = resArg ? resArg.slice('--resume='.length) : crypto.randomUUID();
const prompt = pArg ? pArg.slice('-p='.length) : '';
if (process.env.MOCK_PROMPTS_LOG) {
  fs.appendFileSync(process.env.MOCK_PROMPTS_LOG, JSON.stringify({ tool: 'agy', sid, prompt }) + '\\n');
}
const emit = o => console.log(JSON.stringify(o));
emit({ event: 'init', conversation_id: sid });
emit({ event: 'result', result: { conversation_id: sid, status: 'SUCCESS', response: 'agy ok' } });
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

function createProject(t, { extraConf = '', agentsTxt = AGENTS_TXT } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-waveb-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# demo\n');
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
  if (extraConf) fs.appendFileSync(path.join(wf, 'project.conf'), `\n${extraConf}\n`);

  const featDir = path.join(wf, 'F-001-orders');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'bugs'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'questions'), { recursive: true });
  fs.writeFileSync(
    path.join(featDir, 'SPEC.md'),
    '---\nid: F-001\ntitle: Orders\nlane: full\nscore: 5\nstatus: in_dev\nto: none\nmaster: master-01\n---\n'
  );

  const promptsLog = path.join(base, 'prompts.jsonl');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MOCK_PROMPTS_LOG: promptsLog };
  for (const k of ['WORKFLOW_HEADLESS', 'SANDBOX_RUNTIME', 'OWNER_PUSH', 'WAKE_INIT_WAIT_MS', 'NODE_OPTIONS']) delete env[k];

  const makeWorktree = (name, branch) => {
    const wt = path.join(repo, '.worktrees', name);
    git(repo, 'worktree', 'add', '-q', wt, '-b', branch, 'main');
    git(wt, 'config', 'user.email', 'test@example.com');
    git(wt, 'config', 'user.name', 'Test');
    return wt;
  };

  return {
    base,
    repo,
    wf,
    runDir,
    featDir,
    env,
    makeWorktree,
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

// ---------- B1: Parallel Verification (VERIFY_MODE=parallel) ----------

test('Wave B-1 parallel verification: fan-out Reviewer || Tester, Join Gate chốt verified hoặc reopened, risk high vẫn serial', async t => {
  const p = createProject(t, { extraConf: 'VERIFY_MODE=parallel\nPREFLIGHT_MODE=block' });
  const wt = p.makeWorktree('F-001-T-01', 'feature/orders-t01');
  fs.mkdirSync(path.join(wt, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'src', 'orders', 'svc.ts'), 'export const ok = 1;\n');
  git(wt, 'add', 'src/orders/svc.ts');
  git(wt, 'commit', '-q', '--no-verify', '-m', 'feat(orders): ok');

  const t1 = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(
    t1,
    [
      '---',
      'id: T-01',
      'title: Tạo đơn',
      'risk: med',
      'status: in_progress',
      'to: coder-01',
      'assignee: coder-01',
      'reviewer: reviewer-01',
      'tester: tester-01',
      'branch: feature/orders-t01',
      'files: [src/orders/**]',
      '---',
      '- Nhánh gốc: main',
    ].join('\n') + '\n'
  );

  // Coder nộp -> tự nâng lên in_verify
  const tr1 = p.agent('transition', 'F-001-orders/tasks/T-01.md', 'in_review', '--by', 'coder-01');
  assert.equal(tr1.status, 0, tr1.stderr);
  let txt = fs.readFileSync(t1, 'utf8');
  assert.match(txt, /^status:\s*in_verify\b/m);
  assert.match(txt, /^to:\s*none\b/m);
  assert.match(txt, /^review_status:\s*pending\b/m);
  assert.match(txt, /^test_status:\s*pending\b/m);

  // watch.sh --once đánh thức CẢ reviewer-01 và tester-01 trong cùng 1 vòng
  await p.once();
  const prompts = p.prompts();
  assert.equal(prompts.length, 2, 'phải đánh thức cả reviewer-01 và tester-01 cùng lúc');
  const promptTexts = prompts.map(x => x.prompt).join('\n---\n');
  assert.match(promptTexts, /ID của bạn: reviewer-01/);
  assert.match(promptTexts, /ID của bạn: tester-01/);
  assert.match(promptTexts, /review_pass/);
  assert.match(promptTexts, /test_pass/);

  // Reviewer xong trước -> vẫn giữ in_verify chờ Tester
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-01.md', 'review_pass', '--by', 'reviewer-01').status, 0);
  txt = fs.readFileSync(t1, 'utf8');
  assert.match(txt, /^status:\s*in_verify\b/m);
  assert.match(txt, /^review_status:\s*passed\b/m);

  // Tester xong sau -> Join Gate chốt verified, to: master-01
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-01.md', 'verified', '--by', 'tester-01').status, 0);
  txt = fs.readFileSync(t1, 'utf8');
  assert.match(txt, /^status:\s*verified\b/m);
  assert.match(txt, /^to:\s*master-01\b/m);

  // Ca lỗi: mở lại in_verify -> Reviewer reopened + Tester test_pass -> Join Gate chốt reopened, to: coder-01
  fs.writeFileSync(t1, txt.replace('status: verified', 'status: reopened').replace('to: master-01', 'to: coder-01'));
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-01.md', 'in_review', '--by', 'coder-01').status, 0);
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-01.md', 'reopened', '--by', 'reviewer-01').status, 0);
  assert.match(fs.readFileSync(t1, 'utf8'), /^status:\s*in_verify\b/m, 'vẫn chờ Tester xong mới gom 1 lượt');
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-01.md', 'test_pass', '--by', 'tester-01').status, 0);
  const afterFail = fs.readFileSync(t1, 'utf8');
  assert.match(afterFail, /^status:\s*reopened\b/m);
  assert.match(afterFail, /^to:\s*coder-01\b/m);

  // Việc risk: high vẫn đi tuần tự in_review
  const t2 = path.join(p.featDir, 'tasks', 'T-02.md');
  fs.writeFileSync(
    t2,
    '---\nid: T-02\ntitle: Thanh toán\nrisk: high\nstatus: in_progress\nto: coder-01\nassignee: coder-01\nreviewer: reviewer-01\ntester: tester-01\n---\n'
  );
  assert.equal(p.agent('transition', 'F-001-orders/tasks/T-02.md', 'in_review', '--by', 'coder-01').status, 0);
  assert.match(fs.readFileSync(t2, 'utf8'), /^status:\s*in_review\b/m);
});

// ---------- B2: Test-First song song ----------

test('Wave B-2 Test-First: TEST_FIRST=1 đánh thức Tester viết suite/ song song lúc Coder code, suite_ready giữ nguyên status Coder', async t => {
  const p = createProject(t, { extraConf: 'TEST_FIRST=1\nPREFLIGHT_MODE=off' });
  const t1 = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(
    t1,
    '---\nid: T-01\ntitle: API đơn\nstatus: reviewed\nto: master-01\nassignee: coder-01\ntester: tester-01\n---\n'
  );

  // Master mở việc ready -> tự gắn suite_status: pending
  const rReady = p.agent('transition', 'F-001-orders/tasks/T-01.md', 'ready', '--by', 'master-01');
  assert.equal(rReady.status, 0, rReady.stderr);
  assert.match(fs.readFileSync(t1, 'utf8'), /^suite_status:\s*pending\b/m);

  // watch.sh --once đánh thức cả coder-01 và tester-01
  await p.once();
  const prompts = p.prompts();
  assert.equal(prompts.length, 2);
  const testerPrompt = prompts.find(x => x.prompt.includes('ID của bạn: tester-01'));
  assert.ok(testerPrompt);
  assert.match(testerPrompt.prompt, /\[Test-First\]/);

  // Tester xong suite -> suite_ready giữ nguyên status: ready và to: coder-01
  const rSuite = p.agent('transition', 'F-001-orders/tasks/T-01.md', 'suite_ready', '--by', 'tester-01');
  assert.equal(rSuite.status, 0, rSuite.stderr);
  const after = fs.readFileSync(t1, 'utf8');
  assert.match(after, /^suite_status:\s*ready\b/m);
  assert.match(after, /^status:\s*ready\b/m);
  assert.match(after, /^to:\s*coder-01\b/m);
});

// ---------- B3: Health-aware routeTask + Failover + TEAM_BORROW ----------

test('Wave B-3 health-aware route, quota failover và TEAM_BORROW=0 vs 1', t => {
  const p = createProject(t, {
    agentsTxt: [
      'master-01    master   manual  phiên chính',
      'master-02    master   manual  phiên hai',
      '#team master-01: coder-01 coder-02 reviewer-01 tester-01',
      '#meta coder-01:    tier=fast   model=sonnet cost=1',
      '#meta coder-02:    tier=fast   model=gemini cost=1',
      '#meta reviewer-01: tier=strong model=opus   cost=3',
      '#meta tester-01:   tier=strong model=gemini cost=2',
      'coder-01     coder    auto    claude --model sonnet',
      'coder-02     coder    auto    agy --mode accept-edits',
      'reviewer-01  reviewer auto    claude --model opus',
      'tester-01    tester   auto    agy --mode accept-edits',
    ].join('\n') + '\n',
  });

  const t1 = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(
    t1,
    '---\nid: T-01\ntitle: Định tuyến\nrisk: low\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n'
  );
  // Đánh dấu coder-01 hết quota + paused -> route chọn coder-02 và gợi ý failover
  const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
  fs.writeFileSync(p.runDir + '/coder-01.turn', `at=${Math.floor(Date.now() / 1000)} exit=1 reason=quota retry_after=${futureEpoch} files=1\n`);
  fs.writeFileSync(p.runDir + '/coder-01.paused', '07/12 23:00 hết hạn mức\n');

  const routeRes = JSON.parse(p.agent('route', 'F-001-orders/tasks/T-01.md', '--json').stdout);
  assert.equal(routeRes.assignee, 'coder-02', 'phải né coder-01 đang lỗi/paused sang coder-02');
  assert.ok(routeRes.failover);
  assert.equal(routeRes.failover.from, 'coder-01');
  assert.equal(routeRes.failover.to, 'coder-02');

  // Mềm hoá #team: master-02 thử mượn coder-01
  const feat2 = path.join(p.wf, 'F-002-pay');
  fs.mkdirSync(path.join(feat2, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(feat2, 'SPEC.md'), '---\nid: F-002\ntitle: Pay\nlane: full\nstatus: in_dev\nto: none\nmaster: master-02\n---\n');
  const f2t1 = path.join(feat2, 'tasks', 'T-01.md');
  fs.writeFileSync(f2t1, '---\nid: T-01\ntitle: Pay\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');

  // Đặt T-01 của master-01 sang to: none để coder-01 rảnh
  fs.writeFileSync(t1, '---\nid: T-01\ntitle: Định tuyến\nrisk: low\nstatus: done\nto: none\nassignee: coder-01\n---\n');
  fs.rmSync(p.runDir + '/coder-01.paused');
  fs.rmSync(p.runDir + '/coder-01.turn');

  // TEAM_BORROW=0 -> bị chặn mã 6
  assert.equal(p.agent('run', 'coder-01', '--task', 'F-002-pay/tasks/T-01.md').status, 6);

  // TEAM_BORROW=1 -> rảnh nên mượn được; khi master-01 có việc chờ thì ưu tiên master-01 trước
  fs.appendFileSync(path.join(p.wf, 'project.conf'), '\nTEAM_BORROW=1\n');
  const borrowed = p.agent('run', 'coder-01', '--task', 'F-002-pay/tasks/T-01.md', '--json');
  assert.equal(borrowed.status, 0, borrowed.stderr);

  fs.writeFileSync(t1, '---\nid: T-01\ntitle: Việc đội nhà\nrisk: low\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');
  const ownFirstRes = p.agent('run', 'coder-01', '--json');
  assert.equal(ownFirstRes.status, 0, ownFirstRes.stderr);
  const lastPrompt = p.prompts()[1].prompt;
  assert.match(lastPrompt, /F-001-orders\/tasks\/T-01\.md/, 'phải ưu tiên việc của đội chủ quản trước');
  assert.doesNotMatch(lastPrompt, /F-002-pay/);
});

// ---------- B4: Merge Dry-Run + Custom Preflight Rules ----------

test('Wave B-4 merge-check (git merge-tree 0-token) và custom *.preflight.json', t => {
  const p = createProject(t);
  fs.writeFileSync(path.join(p.repo, 'shared.ts'), 'export const val = 0;\n');
  git(p.repo, 'add', 'shared.ts');
  git(p.repo, 'commit', '-q', '-m', 'add shared');

  const wt1 = p.makeWorktree('F-001-T-01', 'feature/mc-t01');
  fs.writeFileSync(path.join(wt1, 'shared.ts'), 'export const val = 1;\n');
  git(wt1, 'add', 'shared.ts');
  git(wt1, 'commit', '-q', '--no-verify', '-m', 'feat: val 1');

  const wt2 = p.makeWorktree('F-001-T-02', 'feature/mc-t02');
  fs.writeFileSync(path.join(wt2, 'shared.ts'), 'export const val = 2;\n');
  git(wt2, 'add', 'shared.ts');
  git(wt2, 'commit', '-q', '--no-verify', '-m', 'feat: val 2');

  const wt3 = p.makeWorktree('F-001-T-03', 'feature/mc-t03');
  fs.writeFileSync(path.join(wt3, 'other.ts'), 'export const other = 3;\nconsole.log("debug");\n');
  git(wt3, 'add', 'other.ts');
  git(wt3, 'commit', '-q', '--no-verify', '-m', 'feat: other');

  fs.writeFileSync(path.join(p.featDir, 'tasks', 'T-01.md'), '---\nid: T-01\ntitle: A\nstatus: verified\nto: master-01\nbranch: feature/mc-t01\n---\n');
  fs.writeFileSync(path.join(p.featDir, 'tasks', 'T-02.md'), '---\nid: T-02\ntitle: B\nstatus: in_review\nto: reviewer-01\nbranch: feature/mc-t02\n---\n');
  fs.writeFileSync(path.join(p.featDir, 'tasks', 'T-03.md'), '---\nid: T-03\ntitle: C\nstatus: in_review\nto: reviewer-01\nbranch: feature/mc-t03\nfiles: [other.ts]\n---\n- Unit: api\n');

  // merge-check phát hiện xung đột giữa T-01 và T-02 trên shared.ts (mã 3)
  const mcFail = p.agent('merge-check', 'F-001', '--json');
  assert.equal(mcFail.status, 3);
  const mcData = JSON.parse(mcFail.stdout);
  assert.equal(mcData.ok, false);
  assert.equal(mcData.conflicts.length, 1);
  assert.ok(mcData.conflicts[0].files.includes('shared.ts'));

  // Đóng T-02 -> cặp T-01 vs T-03 không xung đột (mã 0)
  fs.writeFileSync(path.join(p.featDir, 'tasks', 'T-02.md'), '---\nid: T-02\ntitle: B\nstatus: done\nto: none\nbranch: feature/mc-t02\n---\n');
  const mcOk = p.agent('merge-check', 'F-001', '--json');
  assert.equal(mcOk.status, 0, mcOk.stderr);

  // Custom preflight rule cho unit api: cấm console.log( mức block
  fs.writeFileSync(
    path.join(p.wf, 'stack', 'api.preflight.json'),
    JSON.stringify({
      rules: [{ id: 'no-console-log', pattern: '\\bconsole\\.log\\(', files: '*.ts', severity: 'block', message: 'Không dùng console.log trong unit api' }],
    })
  );
  const pf = p.agent('preflight', 'F-001-orders/tasks/T-03.md', '--json');
  assert.equal(pf.status, 3);
  const pfJson = JSON.parse(pf.stdout);
  assert.ok(pfJson.blocks.some(b => b.code === 'custom_rule' && b.ruleId === 'no-console-log'));
});

// ---------- B5: Auto-Unblock depends_on ----------

test('Wave B-5 AUTO_UNBLOCK=1 tự mở task blocked khi depends_on đạt verified/done ở parallel, bỏ qua ở sequential', async t => {
  const p = createProject(t, { extraConf: 'AUTO_UNBLOCK=1\nPREFLIGHT_MODE=off' });
  const t1 = path.join(p.featDir, 'tasks', 'T-01.md');
  const t2 = path.join(p.featDir, 'tasks', 'T-02.md');
  fs.writeFileSync(t1, '---\nid: T-01\ntitle: Base\nstatus: verified\nto: master-01\nassignee: coder-01\n---\n');
  fs.writeFileSync(t2, '---\nid: T-02\ntitle: Sau T-01\nstatus: blocked\nto: none\nassignee: coder-01\ndepends_on: [T-01]\nblocked_by: [T-01]\n---\n');

  await p.once();
  const afterPar = fs.readFileSync(t2, 'utf8');
  assert.match(afterPar, /^status:\s*ready\b/m);
  assert.match(afterPar, /^to:\s*coder-01\b/m);
  assert.match(afterPar, /^blocked_by:\s*\[\]/m);
  assert.equal(p.prompts().length, 1);

  // mode: sequential -> không tự mở khoá
  fs.writeFileSync(
    path.join(p.featDir, 'SPEC.md'),
    '---\nid: F-001\ntitle: Orders\nlane: full\nmode: sequential\nstatus: in_dev\nto: none\nmaster: master-01\n---\n'
  );
  const t3 = path.join(p.featDir, 'tasks', 'T-03.md');
  fs.writeFileSync(t3, '---\nid: T-03\ntitle: Sau T-01 seq\nstatus: blocked\nto: none\nassignee: coder-01\ndepends_on: [T-01]\n---\n');
  await p.once();
  assert.match(fs.readFileSync(t3, 'utf8'), /^status:\s*blocked\b/m, 'mode: sequential không được tự mở khoá');
});

// ---------- B6: Closed Pattern Taxonomy & Graduate Lens ----------

test('Wave B-6 learn.js: tự phân loại vào PATTERN_TAXONOMY khi thiếu pattern: và đề xuất graduate sang preflight.json', t => {
  const p = createProject(t);
  fs.writeFileSync(path.join(p.wf, 'stack', 'api.md'), '# Unit api\n## b. Lens review\n');
  fs.writeFileSync(
    path.join(p.featDir, 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Orders\nstatus: done\nto: none\nassignee: coder-01\n---\nUnit: api\n'
  );
  fs.writeFileSync(
    path.join(p.featDir, 'bugs', 'B-01.md'),
    '---\nid: B-01\ntitle: Dính any ở controller\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\n---\n'
  );
  fs.writeFileSync(
    path.join(p.featDir, 'bugs', 'B-02.md'),
    '---\nid: B-02\ntitle: Hàm helper dùng unknown\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\n---\n'
  );

  const report = JSON.parse(p.agent('learn', '--json').stdout);
  assert.equal(report.repeatedPatterns.length, 1);
  assert.equal(report.repeatedPatterns[0].pattern, 'loose-type');
  assert.equal(report.repeatedPatterns[0].count, 2);
  assert.equal(report.graduatable.length, 1);
  assert.equal(report.graduatable[0].pattern, 'loose-type');

  const propose = p.agent('learn', '--propose', 'api').stdout;
  assert.match(propose, /api\.preflight\.json/);
  assert.match(propose, /loose-type/);
});
