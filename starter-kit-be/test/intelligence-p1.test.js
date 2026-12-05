'use strict';

// Kiểm thử Đợt P1:
// - P1-1: Vòng học workflow/learn.js (--json, --propose, --lint, suy unit từ tasks/, chạm trần 10 dòng lens)
// - P1-2: Định tuyến theo risk x #meta trong agents.txt (agent.sh route, escalation, watch.sh --lint trùng model / fast)
// - P1-3: Tổng hợp workflow/metrics.js (chịu dòng JSON hỏng, FPY, cache-hit, nút cổ chai, --short < 15 dòng, Telegram /metrics)
// - Đóng gói: update-kit.sh chép workflow/learn.js và workflow/metrics.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function createProject(t, { agentsTxt, extraStack = {} } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p1-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');

  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  if (agentsTxt) fs.writeFileSync(path.join(wf, 'agents.txt'), agentsTxt);
  for (const [name, content] of Object.entries(extraStack)) {
    fs.writeFileSync(path.join(wf, 'stack', name), content);
  }
  return {
    base,
    repo,
    wf,
    runDir,
    agent: (...args) => run('sh', [path.join(wf, 'agent.sh'), ...args], { cwd: repo }),
    watch: (...args) => run('sh', [path.join(wf, 'watch.sh'), ...args], { cwd: repo }),
  };
}

// ---------- P1-1: learn.js ----------

test('P1-1 learn.js: tổng hợp lỗi, suy unit từ task, phát hiện mẫu lặp, đề xuất và cảnh báo lint', t => {
  const lensLines = Array.from({ length: 10 }, (_, i) => `- Lens mẫu ${i + 1} (F-000 B-0${i + 1})`).join('\n');
  const p = createProject(t, {
    extraStack: { 'api.md': `# Unit api\n## b. Lens review\n${lensLines}\n` },
  });

  const f1 = path.join(p.wf, 'F-001-auth');
  const f2 = path.join(p.wf, 'F-002-orders');
  for (const d of [f1, f2]) {
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(d, 'bugs'), { recursive: true });
  }
  fs.writeFileSync(path.join(f1, 'SPEC.md'), '---\nid: F-001\ntitle: Auth\nlane: full\nstatus: done\nto: none\nmaster: master-01\n---\n');
  fs.writeFileSync(path.join(f2, 'SPEC.md'), '---\nid: F-002\ntitle: Orders\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n');

  // Task để suy unit cho B-02 không ghi unit:
  fs.writeFileSync(
    path.join(f2, 'tasks', 'T-01.md'),
    '---\nid: T-01\ntitle: Tạo đơn\nstatus: done\nto: none\nassignee: coder-01\n---\n## Ngữ cảnh từ Master\nUnit: api\n'
  );

  // 2 bug acceptance chưa vào lens trên unit api (cùng pattern fallback/tường minh) + 1 bug đã vào lens (F-000 B-01)
  fs.writeFileSync(
    path.join(f1, 'bugs', 'B-01.md'),
    '---\nid: B-01\ntitle: Thiếu giới hạn độ dài DTO\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\nunit: api\npattern: dto-missing-max\n---\n'
  );
  fs.writeFileSync(
    path.join(f2, 'bugs', 'B-02.md'),
    '---\nid: B-02\ntitle: Chưa giới hạn max cho DTO\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\npattern: dto-missing-max\n---\n'
  );
  fs.writeFileSync(
    path.join(f2, 'bugs', 'B-03.md'),
    '---\nid: B-03\ntitle: Thiếu test 409\ntask: T-01\nfrom: tester-01\nto: none\nstatus: closed\nkind: bug\nmissed_at: test\nunit: api\n---\n'
  );

  const jr = p.agent('learn', '--json');
  assert.equal(jr.status, 0, jr.stderr);
  const data = JSON.parse(jr.stdout);
  assert.equal(data.totalBugs, 3);
  assert.equal(data.byKind.acceptance, 2);
  assert.equal(data.byMissedAt.review, 2);
  assert.equal(data.byMissedAt.test, 1);
  assert.equal(data.byUnit.api.uncoveredAcceptance, 2);
  assert.equal(data.lensCounts.api.count, 10);
  assert.equal(data.lensCounts.api.atCap, true);
  assert.equal(data.repeatedPatterns.length, 1);
  assert.equal(data.repeatedPatterns[0].pattern, 'dto-missing-max');
  assert.equal(data.repeatedPatterns[0].count, 2);

  const pr = p.agent('learn', '--propose', 'api');
  assert.equal(pr.status, 0, pr.stderr);
  assert.match(pr.stdout, /chạm trần 10 dòng/);
  assert.match(pr.stdout, /dto-missing-max/);
  assert.match(pr.stdout, /F-001 B-01/);

  const lr = p.watch('--lint');
  assert.match(lr.stdout, /~ learn \(api\): có 2 lỗi acceptance chưa đưa vào lens/);
  assert.match(lr.stdout, /~ learn \(api\): đã chạm trần 10\/10 dòng lens nghiệm thu/);
});

// ---------- P1-2: #meta + route + lint_meta ----------

test('P1-2 route & lint_meta: chọn coder/reviewer/tester theo risk x #meta, phát hiện escalation và im lặng khi không có #meta', t => {
  const agentsWithMeta = [
    'master-01    master   manual  phiên chat chính',
    '#team master-01: coder-fast coder-strong reviewer-opus reviewer-sonnet tester-agy',
    '#meta coder-fast:     tier=fast   model=sonnet cost=1',
    '#meta coder-strong:   tier=strong model=opus   cost=3',
    '#meta reviewer-opus:  tier=strong model=opus   cost=3',
    '#meta reviewer-sonnet: tier=fast  model=sonnet cost=1',
    '#meta tester-agy:     tier=strong model=gemini cost=2',
    'coder-fast     coder    auto claude --model sonnet',
    'coder-strong   coder    auto claude --model opus',
    'reviewer-opus  reviewer auto claude --model opus',
    'reviewer-sonnet reviewer auto claude --model sonnet',
    'tester-agy     tester   auto agy --mode accept-edits',
  ].join('\n') + '\n';

  const p = createProject(t, { agentsTxt: agentsWithMeta });
  const feat = path.join(p.wf, 'F-001-route');
  fs.mkdirSync(path.join(feat, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(feat, 'SPEC.md'), '---\nid: F-001\ntitle: Route\nlane: full\nscore: 5\nstatus: in_dev\nto: none\nmaster: master-01\n---\n');

  // Việc risk: low -> coder-fast (sonnet), reviewer-opus (khác model sonnet), review trực tiếp
  const tLow = path.join(feat, 'tasks', 'T-01.md');
  fs.writeFileSync(tLow, '---\nid: T-01\ntitle: Sửa text\nrisk: low\nstatus: review\nto: coder-fast\nassignee: coder-fast\n---\n');
  const rLow = JSON.parse(p.agent('route', 'F-001-route/tasks/T-01.md', '--json').stdout);
  assert.equal(rLow.risk, 'low');
  assert.equal(rLow.assignee, 'coder-fast');
  assert.equal(rLow.reviewer, 'reviewer-opus');
  assert.equal(rLow.reviewMode, 'trực tiếp');
  assert.equal(rLow.tester, 'tester-agy');
  assert.equal(rLow.escalate, null);

  // Việc risk: high -> coder-strong (opus), reviewer-sonnet (khác model opus), review skill; giao nhầm coder-fast -> escalation & lint báo ~
  const tHigh = path.join(feat, 'tasks', 'T-02.md');
  fs.writeFileSync(
    tHigh,
    '---\nid: T-02\ntitle: Thanh toán\nrisk: high\nreopen_count: 2\nstatus: ready\nto: coder-fast\nassignee: coder-fast\nreviewer: reviewer-sonnet\ntester: tester-agy\n---\n'
  );
  const rHigh = JSON.parse(p.agent('route', 'F-001-route/tasks/T-02.md', '--json').stdout);
  assert.equal(rHigh.risk, 'high');
  assert.equal(rHigh.assignee, 'coder-strong');
  assert.equal(rHigh.reviewer, 'reviewer-sonnet');
  assert.equal(rHigh.reviewMode, 'skill');
  assert.ok(rHigh.escalate);
  assert.equal(rHigh.escalate.from, 'coder-fast');
  assert.equal(rHigh.escalate.to, 'coder-strong');

  const lintOut = p.watch('--lint').stdout;
  assert.match(lintOut, /~ `F-001-route\/tasks\/T-02\.md`: coder-fast và reviewer-sonnet dùng chung model \(sonnet\) theo #meta/);
  assert.match(lintOut, /~ `F-001-route\/tasks\/T-02\.md`: việc risk: high đang giao cho coder-fast \(tier=fast theo #meta\)/);

  // Bỏ #meta -> lint_meta im lặng hoàn toàn
  fs.writeFileSync(
    path.join(p.wf, 'agents.txt'),
    'master-01 master manual chính\ncoder-fast coder auto claude\nreviewer-sonnet reviewer auto claude\ntester-agy tester auto agy\n'
  );
  assert.doesNotMatch(p.watch('--lint').stdout, /theo #meta/);
});

// ---------- P1-3: metrics.js + Telegram /metrics ----------

test('P1-3 metrics.js & Telegram /metrics: chịu dòng JSON hỏng, tính FPY/cache/bottleneck và trả bảng < 15 dòng', async t => {
  const agents = [
    'master-01   master   manual phiên chat chính',
    'coder-01    coder    auto   claude --model sonnet',
    'coder-02    coder    auto   agy --mode accept-edits',
    'reviewer-01 reviewer auto   claude --model opus',
    'tester-01   tester   auto   agy --mode accept-edits',
  ].join('\n') + '\n';

  const p = createProject(t, { agentsTxt: agents });
  const feat = path.join(p.wf, 'F-001-pay');
  fs.mkdirSync(path.join(feat, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(feat, 'bugs'), { recursive: true });
  fs.writeFileSync(path.join(feat, 'SPEC.md'), '---\nid: F-001\ntitle: Pay\nlane: full\nstatus: done\nto: none\nmaster: master-01\n---\n');
  fs.writeFileSync(path.join(feat, 'tasks', 'T-01.md'), '---\nid: T-01\ntitle: A\nstatus: done\nto: none\nassignee: coder-01\n---\n');
  fs.writeFileSync(path.join(feat, 'tasks', 'T-02.md'), '---\nid: T-02\ntitle: B\nstatus: verified\nto: master-01\nassignee: coder-02\nreopen_count: 1\n---\n');
  fs.writeFileSync(path.join(feat, 'bugs', 'B-01.md'), '---\nid: B-01\ntitle: Thiếu log\ntask: T-02\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\n---\n');

  const now = Math.floor(Date.now() / 1000);
  fs.writeFileSync(
    path.join(p.runDir, 'metrics.jsonl'),
    [
      JSON.stringify({ ts: now - 100, agent: 'coder-01', role: 'coder', tool: 'claude', model: 'sonnet', feature: 'F-001', task: 'T-01', durationSec: 120, inTokens: 2000, outTokens: 500, cacheRead: 8000, cacheWrite: 0, stepsCount: 3, costUsd: 0.25, exit: 0, reason: 'ok' }),
      '{bad json line that must be skipped',
      JSON.stringify({ ts: now - 50, agent: 'coder-02', role: 'coder', tool: 'agy', model: 'gemini', feature: 'F-001', task: 'T-02', durationSec: 90, inTokens: null, outTokens: null, cacheRead: null, cacheWrite: null, stepsCount: 4, costUsd: null, exit: 1, reason: 'transient' }),
      JSON.stringify({ ts: now - 900000, agent: 'coder-01', role: 'coder', tool: 'claude', model: 'sonnet', feature: 'F-001', task: 'T-00', durationSec: 300, inTokens: 9999, outTokens: 999, cacheRead: 0, cacheWrite: 0, costUsd: 9.99, exit: 0, reason: 'ok' }),
    ].join('\n') + '\n'
  );
  fs.writeFileSync(
    path.join(p.runDir, 'transitions.jsonl'),
    [
      JSON.stringify({ ts: now - 80, file: 'F-001-pay/tasks/T-01.md', feature: 'F-001', task: 'T-01', fromStatus: 'in_review', toStatus: 'in_test', fromTo: 'reviewer-01', toTo: 'tester-01', waitSec: 600 }),
      JSON.stringify({ ts: now - 40, file: 'F-001-pay/tasks/T-01.md', feature: 'F-001', task: 'T-01', fromStatus: 'ready', toStatus: 'in_review', fromTo: 'coder-01', toTo: 'reviewer-01', waitSec: 120 }),
    ].join('\n') + '\n'
  );

  const mr = p.agent('metrics', '--days', '7', '--json');
  assert.equal(mr.status, 0, mr.stderr);
  const m = JSON.parse(mr.stdout);
  assert.equal(m.totals.turns, 2);
  assert.equal(m.totals.failedTurns, 1);
  assert.equal(m.totals.failureRatePct, 50);
  assert.equal(m.totals.costUsd, 0.25);
  assert.equal(m.totals.cacheHitPct, 80); // 8000 / (8000 + 2000)
  assert.equal(m.quality.fpy.passedFirst, 1);
  assert.equal(m.quality.fpy.total, 2);
  assert.equal(m.quality.fpy.pct, 50);
  assert.equal(m.quality.acceptance.total, 1);
  assert.equal(m.quality.acceptance.byMissedAt.review, 1);
  assert.equal(m.bottleneck.role, 'reviewer');
  assert.equal(m.bottleneck.totalWaitSec, 600);

  const sr = p.agent('metrics', '--short');
  assert.equal(sr.status, 0, sr.stderr);
  const shortLines = sr.stdout.trim().split('\n');
  assert.ok(shortLines.length <= 14, `phải < 15 dòng, hiện ${shortLines.length}`);
  assert.match(sr.stdout, /\$0\.25/);
  assert.match(sr.stdout, /FPY 50%/);
  assert.match(sr.stdout, /reviewer/);

  // Kiểm Telegram /metrics qua createBot (dùng workflow đã dựng ở p.wf bằng symlink/copy tạm hay chạy trực tiếp telegram.js từ p.wf)
  const sent = [];
  const tgPath = path.join(p.wf, 'telegram.js');
  const { createBot } = require(tgPath);
  const bot = createBot(
    { token: '123:abc', chatId: '42', userId: '', runTimeoutMin: 5 },
    {
      call: async (method, params) => {
        if (method === 'sendMessage') sent.push(params.text);
        return { message_id: sent.length };
      },
    }
  );
  await bot.handleUpdate({ update_id: 1, message: { chat: { id: 42, type: 'private' }, from: { id: 42 }, text: '/metrics 7d' } });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].split('\n').length <= 14);
  assert.match(sent[0], /Hiệu năng đội/);
});

test('P1 update-kit.sh: cập nhật cả workflow/learn.js và workflow/metrics.js', t => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p1-upd-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# r\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');

  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]).status, 0);
  fs.unlinkSync(path.join(repo, 'workflow', 'learn.js'));
  fs.unlinkSync(path.join(repo, 'workflow', 'metrics.js'));

  const up = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repo]);
  assert.equal(up.status, 0, up.stderr);
  assert.equal(fs.existsSync(path.join(repo, 'workflow', 'learn.js')), true);
  assert.equal(fs.existsSync(path.join(repo, 'workflow', 'metrics.js')), true);
});
