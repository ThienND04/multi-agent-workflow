'use strict';

// Kiểm thử Đợt A (2026.12.07.01):
// 1. Tier-0 Deterministic Pre-Review Gate (preflight.js + tích hợp watch.sh PREFLIGHT_MODE=block)
// 2. CLI chuyển trạng thái chuẩn (transition.js / agent.sh transition)
// 3. Tách session theo task (SESSION_PER_TASK=1 / 0, không tách với Master)
// 4. Context Packer 0-token theo vai (Coder, Reviewer, Tester)
// 5. Event-driven watch.sh (SIGUSR1), bỏ qua F-* done, archive/ trong learn.js/metrics.js và update-kit.sh

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const { runPreflight } = require('../workflow/preflight.js');

const AGENTS_TXT = [
  'master-01    master   manual  phiên chat chính',
  'coder-01     coder    auto    claude --permission-mode acceptEdits --model sonnet',
  'reviewer-01  reviewer auto    claude --permission-mode acceptEdits --model opus',
  'tester-01    tester   auto    claude --permission-mode acceptEdits --model haiku',
].join('\n') + '\n';

const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const flag = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const sid = flag('--resume') || flag('--session-id') || crypto.randomUUID();
const prompt = args[args.length - 1] || '';
if (process.env.MOCK_PROMPTS_LOG) {
  fs.appendFileSync(process.env.MOCK_PROMPTS_LOG, JSON.stringify({ sid, resumed: Boolean(flag('--resume')), prompt }) + '\\n');
}
const emit = o => console.log(JSON.stringify(o));
emit({ type: 'system', subtype: 'init', session_id: sid });
emit({ type: 'assistant', message: { usage: { input_tokens: 500, output_tokens: 100 }, content: [{ type: 'text', text: 'ok' }] }, session_id: sid });
emit({ type: 'result', is_error: false, result: 'ok', session_id: sid, total_cost_usd: 0.01 });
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

async function waitFor(fn, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(60);
  }
  throw new Error(`hết giờ chờ: ${what}`);
}

function createProject(t, { extraConf = '', agentsTxt = AGENTS_TXT } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-wavea-')));
  const cleanups = [];
  t.after(async () => {
    for (const fn of cleanups) await fn();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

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
  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(wf, 'agents.txt'), agentsTxt);
  if (extraConf) fs.appendFileSync(path.join(wf, 'project.conf'), `\n${extraConf}\n`);

  const featDir = path.join(wf, 'F-001-demo');
  fs.mkdirSync(path.join(featDir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'bugs'), { recursive: true });
  fs.mkdirSync(path.join(featDir, 'questions'), { recursive: true });
  fs.writeFileSync(
    path.join(featDir, 'SPEC.md'),
    [
      '---',
      'id: F-001',
      'title: Demo Wave A',
      'lane: full',
      'status: in_dev',
      'to: none',
      'master: master-01',
      '---',
      '## 1. Mục tiêu',
      'Xây module orders.',
      '## 2. Hợp đồng API',
      'POST /orders trả 201 với id.',
    ].join('\n') + '\n'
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
    cleanups,
    makeWorktree,
    agent: (...args) => run('sh', [path.join(wf, 'agent.sh'), ...args], { cwd: repo, env }),
    watch: (...args) => run('sh', [path.join(wf, 'watch.sh'), ...args], { cwd: repo, env }),
    prompts: () => (fs.existsSync(promptsLog) ? fs.readFileSync(promptsLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []),
  };
}

// ---------- 1. preflight.js ----------

test('Wave A-1 preflight: bỏ qua khi thiếu branch:, chặn đủ 4 lỗi cứng, cảnh báo nhẹ và pass khi sạch', async t => {
  const p = createProject(t);
  const tSkip = path.join(p.featDir, 'tasks', 'T-00.md');
  fs.writeFileSync(tSkip, '---\nid: T-00\ntitle: No branch\nstatus: in_review\nto: reviewer-01\nassignee: coder-01\n---\n');
  const resSkip = runPreflight(p.wf, 'F-001-demo/tasks/T-00.md');
  assert.equal(resSkip.ok, true);
  assert.equal(resSkip.skipped, true);
  // Đóng T-00 để phần watch.sh bên dưới chỉ kiểm tra T-01
  fs.writeFileSync(tSkip, '---\nid: T-00\ntitle: No branch\nstatus: done\nto: none\nassignee: coder-01\n---\n');

  // Tạo worktree nhánh feature/demo-t01 chưa có commit + dirty
  const branch = 'feature/demo-t01';
  const wt = p.makeWorktree('F-001-T-01', branch);
  const tFile = path.join(p.featDir, 'tasks', 'T-01.md');
  const writeTask = (extraBody = '') => fs.writeFileSync(
    tFile,
    [
      '---',
      'id: T-01',
      'title: Tạo đơn',
      'status: in_review',
      'to: reviewer-01',
      'assignee: coder-01',
      'reviewer: reviewer-01',
      'tester: tester-01',
      `branch: ${branch}`,
      'files: [src/orders/**]',
      '---',
      '## Ngữ cảnh từ Master',
      '- Nhánh gốc: main',
      '- Unit: api',
      '## Kiểm thật',
      extraBody,
      '## Ghi chú bàn giao',
      extraBody ? '### Handoff 2026-12-07 10:00 (coder-01 | in_review)\n- **Đã làm:** xong\n' : '',
    ].join('\n') + '\n'
  );
  writeTask('');

  // (a) Chưa commit + dirty
  fs.mkdirSync(path.join(wt, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'src', 'orders', 'a.ts'), 'export const a = 1;\n');
  const rDirty = runPreflight(p.wf, 'F-001-demo/tasks/T-01.md');
  assert.equal(rDirty.ok, false);
  assert.ok(rDirty.blocks.some(b => b.code === 'dirty_or_no_commit'));

  // (b) Commit dính file ngoài files:, dính .slot.api.env, dính : any thật (và bỏ qua // any + 'any'), dính Co-Authored-By
  fs.mkdirSync(path.join(wt, 'src', 'other'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'src', 'other', 'bad.ts'), 'export const x = 1;\n');
  fs.writeFileSync(path.join(wt, '.slot.api.env'), 'SLOT_PORT=4010\n');
  fs.writeFileSync(
    path.join(wt, 'src', 'orders', 'create-order.dto.ts'),
    [
      '// comment có chữ : any và as unknown không bị bắt',
      "export const label = 'giá trị any và unknown trong chuỗi';",
      'export const badVal: any = 1;',
      "export const schema = { name: z.string() };",
    ].join('\n') + '\n'
  );
  git(wt, 'add', '-f', 'src/other/bad.ts', '.slot.api.env', 'src/orders/create-order.dto.ts', 'src/orders/a.ts');
  git(wt, 'commit', '-q', '--no-verify', '-m', 'feat(orders): bad commit', '-m', 'Co-Authored-By: AI Bot <bot@example.com>');

  const rBad = runPreflight(p.wf, 'F-001-demo/tasks/T-01.md');
  assert.equal(rBad.ok, false);
  const codes = new Set(rBad.blocks.map(b => b.code));
  assert.ok(codes.has('scope_violation'), 'phải chặn file ngoài files: và .slot.api.env');
  assert.ok(codes.has('loose_type'), 'phải chặn : any thật');
  assert.ok(codes.has('forbidden_trailer'), 'phải chặn Co-Authored-By');
  const looseMsgs = rBad.blocks.filter(b => b.code === 'loose_type').map(b => b.message).join('\n');
  assert.match(looseMsgs, /create-order\.dto\.ts:3/);
  assert.doesNotMatch(looseMsgs, /:1\b|:2\b/, 'không báo nhầm comment hoặc string literal');

  // Cảnh báo (DTO thiếu .max, thiếu .run-logs, thiếu Handoff/Kiểm thật)
  const warnCodes = new Set(rBad.warns.map(w => w.code));
  assert.ok(warnCodes.has('dto_missing_max'));
  assert.ok(warnCodes.has('missing_test_log'));
  assert.ok(warnCodes.has('missing_handoff_or_check'));

  // Kiểm tích hợp watch.sh PREFLIGHT_MODE=block: trả về reopened cho coder-01, KHÔNG wake reviewer-01
  const wOnce = run('sh', [path.join(p.wf, 'watch.sh'), '--once', '--no-monitor', '--no-telegram'], { cwd: p.repo, env: p.env });
  assert.equal(wOnce.status, 0, wOnce.stderr);
  assert.match(wOnce.stdout, /Preflight CHẶN F-001-demo\/tasks\/T-01\.md/);
  const updatedTask = fs.readFileSync(tFile, 'utf8');
  assert.match(updatedTask, /^status:\s*reopened\b/m);
  assert.match(updatedTask, /^to:\s*coder-01\b/m);
  assert.match(updatedTask, /### Preflight FAIL/);
  assert.equal(p.prompts().length, 0, 'không được đánh thức reviewer-01 khi preflight chặn');

  // Dọn nhánh sạch đúng scope, thêm .max(100), log test exit 0, Handoff + Kiểm thật -> PASS
  const branchClean = 'feature/demo-t02';
  const wt2 = p.makeWorktree('F-001-T-02', branchClean);
  fs.mkdirSync(path.join(wt2, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(
    path.join(wt2, 'src', 'orders', 'create-clean.dto.ts'),
    'export const nameSchema = z.string().max(100);\n'
  );
  git(wt2, 'add', 'src/orders/create-clean.dto.ts');
  git(wt2, 'commit', '-q', '--no-verify', '-m', 'feat(orders): clean dto');
  fs.mkdirSync(path.join(wt2, '.run-logs'), { recursive: true });
  fs.writeFileSync(path.join(wt2, '.run-logs', 'test-api-20261207.log'), 'All passed\nexit code: 0\n');

  const tClean = path.join(p.featDir, 'tasks', 'T-02.md');
  fs.writeFileSync(
    tClean,
    [
      '---',
      'id: T-02',
      'title: Clean task',
      'status: in_review',
      'to: reviewer-01',
      'assignee: coder-01',
      'reviewer: reviewer-01',
      `branch: ${branchClean}`,
      'files: [src/orders/**]',
      '---',
      '## Ngữ cảnh từ Master',
      '- Nhánh gốc: main',
      '## Kiểm thật',
      '- POST /orders trả 201 OK',
      '## Ghi chú bàn giao',
      '### Handoff 2026-12-07 10:05 (coder-01 | in_review)',
      '- **Đã làm:** xong DTO',
    ].join('\n') + '\n'
  );

  const cliPass = p.agent('preflight', 'F-001-demo/tasks/T-02.md', '--json');
  assert.equal(cliPass.status, 0, cliPass.stderr);
  const parsed = JSON.parse(cliPass.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.blocks.length, 0);
  assert.equal(parsed.warns.length, 0);

  // Log thật của run.sh (node --test, không chứa dòng exit code: 0) cũng phải được nhận là pass
  fs.writeFileSync(
    path.join(wt2, '.run-logs', 'test-api-20261208.log'),
    '✔ sample test (1.2ms)\nℹ tests 5\nℹ pass 5\nℹ fail 0\n'
  );
  const cliNodeLogPass = p.agent('preflight', 'F-001-demo/tasks/T-02.md', '--json');
  assert.equal(cliNodeLogPass.status, 0, cliNodeLogPass.stderr);
  const parsedNodeLog = JSON.parse(cliNodeLogPass.stdout);
  assert.equal(parsedNodeLog.warns.length, 0);
});

// ---------- 2. transition.js ----------

test('Wave A-2 transition: chuyển lượt đúng vai, chặn preflight mã 3, kiểm quyền mã 2, bug & question clarify', t => {
  const p = createProject(t);
  const wtBad = p.makeWorktree('F-001-T-bad', 'feature/tr-bad');
  fs.mkdirSync(path.join(wtBad, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(wtBad, 'src', 'orders', 'x.ts'), 'export const v: unknown = 1;\n');
  git(wtBad, 'add', 'src/orders/x.ts');
  git(wtBad, 'commit', '-q', '--no-verify', '-m', 'feat(orders): bad');

  const tBad = path.join(p.featDir, 'tasks', 'T-01.md');
  const origBad = [
    '---',
    'id: T-01',
    'title: Task',
    'status: ready',
    'to: coder-01',
    'assignee: coder-01',
    'reviewer: reviewer-01',
    'tester: tester-01',
    'branch: feature/tr-bad',
    'files: [src/orders/**]',
    '---',
    '- Nhánh gốc: main',
  ].join('\n') + '\n';
  fs.writeFileSync(tBad, origBad);

  // Chặn preflight mã 3, file giữ nguyên
  const blk = p.agent('transition', 'F-001-demo/tasks/T-01.md', 'in_review', '--by', 'coder-01');
  assert.equal(blk.status, 3);
  assert.equal(fs.readFileSync(tBad, 'utf8'), origBad);

  // Tạo nhánh sạch -> transition ready -> in_review thành công, tự trỏ to: reviewer-01
  const wtOk = p.makeWorktree('F-001-T-ok', 'feature/tr-ok');
  fs.mkdirSync(path.join(wtOk, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(wtOk, 'src', 'orders', 'ok.ts'), 'export const ok: number = 1;\n');
  git(wtOk, 'add', 'src/orders/ok.ts');
  git(wtOk, 'commit', '-q', '--no-verify', '-m', 'feat(orders): ok');
  fs.writeFileSync(tBad, origBad.replace('feature/tr-bad', 'feature/tr-ok'));

  const okRev = p.agent('transition', 'F-001-demo/tasks/T-01.md', 'in_review', '--by', 'coder-01', '--note', 'Xong code');
  assert.equal(okRev.status, 0, okRev.stderr);
  let txt = fs.readFileSync(tBad, 'utf8');
  assert.match(txt, /^status:\s*in_review\b/m);
  assert.match(txt, /^to:\s*reviewer-01\b/m);
  assert.match(txt, /Xong code/);

  // Sai vai: Coder không được verified/done (mã 2); Reviewer chuyển in_test -> Tester không được done (mã 2)
  assert.equal(p.agent('transition', 'F-001-demo/tasks/T-01.md', 'in_test', '--by', 'reviewer-01').status, 0);
  assert.equal(p.agent('transition', 'F-001-demo/tasks/T-01.md', 'verified', '--by', 'coder-01').status, 2);
  assert.equal(p.agent('transition', 'F-001-demo/tasks/T-01.md', 'verified', '--by', 'tester-01').status, 0);
  assert.equal(p.agent('transition', 'F-001-demo/tasks/T-01.md', 'done', '--by', 'tester-01').status, 2);
  assert.equal(p.agent('transition', 'F-001-demo/tasks/T-01.md', 'done', '--by', 'master-01').status, 0);

  // Bug: open -> fixed trỏ về from; open -> disputed trỏ về master
  const bFile = path.join(p.featDir, 'bugs', 'B-01.md');
  fs.writeFileSync(bFile, '---\nid: B-01\ntitle: Loi\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n');
  assert.equal(p.agent('transition', 'F-001-demo/bugs/B-01.md', 'fixed', '--by', 'coder-01').status, 0);
  assert.match(fs.readFileSync(bFile, 'utf8'), /^to:\s*tester-01\b/m);

  const b2File = path.join(p.featDir, 'bugs', 'B-02.md');
  fs.writeFileSync(b2File, '---\nid: B-02\ntitle: Phan bien\ntask: T-01\nfrom: reviewer-01\nto: coder-01\nstatus: open\nkind: review\n---\n');
  assert.equal(p.agent('transition', 'F-001-demo/bugs/B-02.md', 'disputed', '--by', 'coder-01').status, 0);
  assert.match(fs.readFileSync(b2File, 'utf8'), /^to:\s*master-01\b/m);

  // Question clarify: thiếu --source -> mã 1; có --source -> ghi Nguồn:, tăng hops: 1, trả về from
  const qFile = path.join(p.featDir, 'questions', 'D-01.md');
  fs.writeFileSync(qFile, '---\nid: D-01\ntitle: Hỏi file\nfrom: coder-01\nto: reviewer-01\nstatus: open\ntask: T-01\nkind: clarify\nhops: 0\nmax_hops: 1\n---\n## Trả lời\n');
  assert.equal(p.agent('transition', 'F-001-demo/questions/D-01.md', 'answered', '--by', 'reviewer-01').status, 1);
  assert.equal(p.agent('transition', 'F-001-demo/questions/D-01.md', 'answered', '--by', 'reviewer-01', '--source', 'src/orders/ok.ts:1').status, 0);
  const qTxt = fs.readFileSync(qFile, 'utf8');
  assert.match(qTxt, /^status:\s*answered\b/m);
  assert.match(qTxt, /^to:\s*coder-01\b/m);
  assert.match(qTxt, /^hops:\s*1\b/m);
  assert.match(qTxt, /^Nguồn:\s*src\/orders\/ok\.ts:1/m);
});

// ---------- 3. Session-per-Task ----------

test('Wave A-3 session-per-task: cùng task/bug thì resume, đổi task mở phiên mới, quay lại task cũ resume đúng phiên, tắt bằng =0', t => {
  const p = createProject(t);
  const t1 = path.join(p.featDir, 'tasks', 'T-01.md');
  const t2 = path.join(p.featDir, 'tasks', 'T-02.md');
  const b1 = path.join(p.featDir, 'bugs', 'B-01.md');

  fs.writeFileSync(t1, '---\nid: T-01\ntitle: A\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');
  const r1 = JSON.parse(p.agent('run', 'coder-01', '--json').stdout);
  assert.equal(r1.mode, 'new');

  // Bug thuộc T-01 -> cùng taskKey F-001:T-01 -> resume đúng session của T-01
  fs.writeFileSync(t1, '---\nid: T-01\ntitle: A\nstatus: reopened\nto: none\nassignee: coder-01\n---\n');
  fs.writeFileSync(b1, '---\nid: B-01\ntitle: Loi T-01\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n');
  const rBug = JSON.parse(p.agent('run', 'coder-01', '--json').stdout);
  assert.equal(rBug.mode, 'resumed');
  assert.equal(rBug.sessionId, r1.sessionId);

  // Đổi sang T-02 -> mở phiên mới có rotateReason
  fs.writeFileSync(b1, '---\nid: B-01\ntitle: Loi T-01\ntask: T-01\nfrom: tester-01\nto: none\nstatus: closed\nkind: bug\n---\n');
  fs.writeFileSync(t2, '---\nid: T-02\ntitle: B\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');
  const r2 = JSON.parse(p.agent('run', 'coder-01', '--json').stdout);
  assert.equal(r2.mode, 'new');
  assert.notEqual(r2.sessionId, r1.sessionId);
  assert.match(r2.rotateReason, /F-001:T-02/);

  // Quay lại T-01 -> resume đúng session r1
  fs.writeFileSync(t2, '---\nid: T-02\ntitle: B\nstatus: done\nto: none\nassignee: coder-01\n---\n');
  fs.writeFileSync(t1, '---\nid: T-01\ntitle: A\nstatus: reopened\nto: coder-01\nassignee: coder-01\n---\n');
  const r1Back = JSON.parse(p.agent('run', 'coder-01', '--json').stdout);
  assert.equal(r1Back.mode, 'resumed');
  assert.equal(r1Back.sessionId, r1.sessionId);

  // SESSION_PER_TASK=0 -> giữ nguyên session khi đổi sang T-03
  fs.appendFileSync(path.join(p.wf, 'project.conf'), '\nSESSION_PER_TASK=0\n');
  fs.writeFileSync(t1, '---\nid: T-01\ntitle: A\nstatus: done\nto: none\nassignee: coder-01\n---\n');
  const t3 = path.join(p.featDir, 'tasks', 'T-03.md');
  fs.writeFileSync(t3, '---\nid: T-03\ntitle: C\nstatus: ready\nto: coder-01\nassignee: coder-01\n---\n');
  const rOff = JSON.parse(p.agent('run', 'coder-01', '--json').stdout);
  assert.equal(rOff.mode, 'resumed');
  assert.equal(rOff.sessionId, r1.sessionId);

  // Master không bị tách session khi đổi task
  const m1 = JSON.parse(p.agent('run', 'master-01', '--task', 'F-001-demo/tasks/T-01.md', '--msg', 'x', '--json').stdout);
  const m2 = JSON.parse(p.agent('run', 'master-01', '--task', 'F-001-demo/tasks/T-02.md', '--msg', 'y', '--json').stdout);
  assert.equal(m2.mode, 'resumed');
  assert.equal(m2.sessionId, m1.sessionId);
});

// ---------- 4. Context Packer ----------

test('Wave A-4 Context Packer: bơm đúng gói ngữ cảnh theo vai Coder, Reviewer và Tester', t => {
  const p = createProject(t);
  const wt = p.makeWorktree('F-001-T-01', 'feature/pack-t01');
  fs.mkdirSync(path.join(wt, 'src', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'src', 'orders', 'service.ts'), 'export const createOrder = () => 1;\n');
  git(wt, 'add', 'src/orders/service.ts');
  git(wt, 'commit', '-q', '--no-verify', '-m', 'feat(orders): service');

  fs.writeFileSync(
    path.join(p.wf, 'stack', 'api.md'),
    '# Unit api\n## b. Lens review\n- Luôn validate DTO với Zod max\n## e. Luật code của Đại ca\n- Cấm any và unknown\n'
  );

  const tFile = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(
    tFile,
    [
      '---',
      'id: T-01',
      'title: Tạo đơn',
      'status: reopened',
      'to: coder-01',
      'assignee: coder-01',
      'reviewer: reviewer-01',
      'tester: tester-01',
      'branch: feature/pack-t01',
      'files: [src/orders/**]',
      'can_doc: [SPEC.md#2]',
      '---',
      '## Ngữ cảnh từ Master',
      '- Nhánh gốc: main',
      '- Unit: api',
      '## Kiểm thật',
      '- POST /orders trả 201 OK',
      '## Nhận xét code',
      'PASS WITH WARNINGS (8/10): cân nhắc inline helper nhỏ.',
    ].join('\n') + '\n'
  );
  fs.writeFileSync(
    path.join(p.featDir, 'bugs', 'B-01.md'),
    '---\nid: B-01\ntitle: Thiếu status 409\ntask: T-01\nfrom: tester-01\nto: coder-01\nstatus: open\nkind: bug\n---\n## Hiện tượng\nTrả 500 thay vì 409 khi trùng mã.\n'
  );

  assert.equal(p.agent('run', 'coder-01').status, 0);
  fs.writeFileSync(tFile, fs.readFileSync(tFile, 'utf8').replace('to: coder-01', 'to: reviewer-01').replace('status: reopened', 'status: in_review'));
  assert.equal(p.agent('run', 'reviewer-01').status, 0);
  fs.writeFileSync(tFile, fs.readFileSync(tFile, 'utf8').replace('to: reviewer-01', 'to: tester-01').replace('status: in_review', 'status: in_test'));
  assert.equal(p.agent('run', 'tester-01').status, 0);

  const prompts = p.prompts();
  assert.equal(prompts.length, 3);
  assert.match(prompts[0].prompt, /POST \/orders trả 201 với id/, 'Coder nhận SPEC.md#2');
  assert.match(prompts[0].prompt, /Trả 500 thay vì 409/, 'Coder nhận chi tiết bug mở');

  assert.match(prompts[1].prompt, /service\.ts/, 'Reviewer nhận git diff --stat');
  assert.match(prompts[1].prompt, /Luôn validate DTO với Zod max/, 'Reviewer nhận lens từ stack/api.md');

  assert.match(prompts[2].prompt, /PASS WITH WARNINGS \(8\/10\)/, 'Tester nhận tóm tắt Nhận xét code');
});

// ---------- 5. Event-driven watch.sh + archive/ + update-kit ----------

test('Wave A-5 event-driven watch.sh (SIGUSR1), archive/ trong learn & metrics, update-kit chép file mới', async t => {
  const p = createProject(t, { extraConf: 'PREFLIGHT_MODE=off' });
  const tFile = path.join(p.featDir, 'tasks', 'T-01.md');
  fs.writeFileSync(tFile, '---\nid: T-01\ntitle: Quick wake\nstatus: ready\nto: master-01\nassignee: coder-01\n---\n');

  let watchOut = '';
  const child = cp.spawn('sh', [path.join(p.wf, 'watch.sh'), '--interval', '30', '--fetch', '0', '--no-monitor', '--no-telegram'], {
    cwd: p.repo,
    env: p.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', d => { watchOut += d; });
  child.stderr.on('data', d => { watchOut += d; });
  p.cleanups.push(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  });

  await waitFor(() => fs.existsSync(path.join(p.wf, 'STATUS.md')), 'watch.sh chạy vòng đầu');
  // Đổi to: coder-01 bằng agent.sh transition -> phải đánh thức watch.sh và wake coder-01 trong < 4s (không đợi 30s)
  const startedAt = Date.now();
  const tr = p.agent('transition', 'F-001-demo/tasks/T-01.md', 'in_progress', '--by', 'coder-01', '--no-preflight');
  assert.equal(tr.status, 0, tr.stderr);
  try {
    await waitFor(() => p.prompts().length >= 1, 'watch.sh đánh thức coder-01 ngay nhờ SIGUSR1', 4500);
  } catch (err) {
    throw new Error(`${err.message}\n--- watchOut ---\n${watchOut}`);
  }
  const elapsedMs = Date.now() - startedAt;
  assert.ok(elapsedMs < 6000, `kỳ vọng < 6000ms nhờ SIGUSR1, thực tế ${elapsedMs}ms`);

  // archive/ trong learn.js và metrics.js
  const archDir = path.join(p.wf, 'archive', 'F-000-old');
  fs.mkdirSync(path.join(archDir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(archDir, 'bugs'), { recursive: true });
  fs.writeFileSync(path.join(archDir, 'SPEC.md'), '---\nid: F-000\ntitle: Old\nstatus: done\nto: none\n---\n');
  fs.writeFileSync(path.join(archDir, 'tasks', 'T-01.md'), '---\nid: T-01\ntitle: Old task\nstatus: done\nto: none\n---\n');
  fs.writeFileSync(path.join(archDir, 'bugs', 'B-01.md'), '---\nid: B-01\ntitle: Archived bug\ntask: T-01\nstatus: closed\nkind: acceptance\nmissed_at: review\n---\n');

  const learnOut = JSON.parse(p.agent('learn', '--json').stdout);
  assert.equal(learnOut.totalBugs, 1);
  const metricsOut = JSON.parse(p.agent('metrics', '--json').stdout);
  assert.equal(metricsOut.quality.fpy.total, 1);
  assert.equal(metricsOut.quality.acceptance.total, 1);

  // update-kit.sh chép preflight.js và transition.js sang bản cài cũ thiếu 2 file này
  fs.rmSync(path.join(p.wf, 'preflight.js'));
  fs.rmSync(path.join(p.wf, 'transition.js'));
  fs.writeFileSync(path.join(p.wf, '.kit-version'), '2026.12.05.02\n');
  const up = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), p.repo]);
  assert.equal(up.status, 0, up.stderr || up.stdout);
  assert.ok(fs.existsSync(path.join(p.wf, 'preflight.js')));
  assert.ok(fs.existsSync(path.join(p.wf, 'transition.js')));
  assert.match(up.stdout, /## 2026\.12\.07\.01 /);
});
