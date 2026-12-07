'use strict';

// Kiểm thử Đợt P2:
// - P2-1: Kênh hỏi kỹ thuật ngang hàng kind: clarify (tối đa 1 hop giữa Coder <-> Reviewer/Tester, hết 1 hop chặn đánh thức & báo Master)
// - P2-2: Monitor API GET /api/metrics, GET /api/learn và Panel #perfBox trong 08-panels.js
// - P2-3: Phiên bản 2026.12.05.02 trong .kit-version, KIT-CHANGES.md và update-kit.sh

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');
const vm = require('node:vm');

const KIT_DIR = path.resolve(__dirname, '..');
const { clarifyExhaustedInfo } = require('../workflow/agent.js');

const AGENTS_TXT = [
  'master-01   master   manual phiên chat chính',
  'coder-01    coder    auto   mock-cli',
  'reviewer-01 reviewer auto   mock-cli',
  'tester-01   tester   auto   mock-cli',
].join('\n') + '\n';

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function getJson(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    }).on('error', reject);
  });
}

async function waitForAsync(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 80));
  }
  throw new Error('hết giờ chờ');
}

// ---------- P2-1: clarify 1-hop ----------

test('P2-1 clarify 1-hop: cho phép hops=0 tới Reviewer, chặn đánh thức và báo lint/inbox khi hết 1 hop', t => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p2-clarify-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# r\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');
  assert.equal(run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]).status, 0);

  const callsFile = path.join(base, 'calls.log');
  fs.writeFileSync(
    path.join(bin, 'mock-cli'),
    `#!/usr/bin/env sh\nprintf '%s\\n' "$*" >> "${callsFile}"\n`,
    { mode: 0o755 }
  );

  const wf = path.join(repo, 'workflow');
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  fs.writeFileSync(path.join(wf, 'notify.sh'), '#!/usr/bin/env sh\nexit 0\n');
  const feat = path.join(wf, 'F-001-clarify');
  fs.mkdirSync(path.join(feat, 'questions'), { recursive: true });
  fs.writeFileSync(path.join(feat, 'SPEC.md'), '---\nid: F-001\ntitle: Clarify\nlane: full\nstatus: in_dev\nto: none\nmaster: master-01\n---\n');

  const qFile = path.join(feat, 'questions', 'D-01.md');
  fs.writeFileSync(
    qFile,
    '---\nid: D-01\ntitle: Hàm helper đặt ở đâu?\nfrom: coder-01\nto: reviewer-01\nstatus: open\nkind: clarify\nhops: 0\nmax_hops: 1\ntask: T-01\n---\n'
  );

  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  for (const k of ['WORKFLOW_HEADLESS', 'SANDBOX_RUNTIME', 'OWNER_PUSH', 'NODE_OPTIONS']) delete env[k];

  // Vòng 1: hops=0 < max_hops=1 -> đánh thức reviewer-01 bình thường, lint sạch về clarify
  const w1 = run('sh', [path.join(wf, 'watch.sh'), '--once', '--no-monitor', '--no-telegram'], { cwd: repo, env });
  assert.equal(w1.status, 0, w1.stderr);
  assert.equal(fs.existsSync(callsFile), true, 'phải đánh thức reviewer-01 khi hops=0');
  const calls1 = fs.readFileSync(callsFile, 'utf8').trim().split('\n').length;
  assert.equal(calls1, 1);
  assert.doesNotMatch(run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: repo, env }).stdout, /clarify đã hết vòng/);

  // Reviewer trả lời rồi Coder lại đẩy sang Reviewer (hops=1 >= max_hops=1) mà vẫn chưa chuyển về Master -> CHẶN
  fs.writeFileSync(
    qFile,
    '---\nid: D-01\ntitle: Hàm helper đặt ở đâu?\nfrom: coder-01\nto: reviewer-01\nstatus: answered\nkind: clarify\nhops: 1\nmax_hops: 1\ntask: T-01\n---\n## Trả lời\nNguồn: src/utils/a.ts:12\n'
  );
  const w2 = run('sh', [path.join(wf, 'watch.sh'), '--once', '--no-monitor', '--no-telegram'], { cwd: repo, env });
  assert.equal(w2.status, 0, w2.stderr);
  assert.equal(fs.readFileSync(callsFile, 'utf8').trim().split('\n').length, 1, 'hết 1 hop thì không được đánh thức reviewer-01 nữa');

  const lintOut = run('sh', [path.join(wf, 'watch.sh'), '--lint'], { cwd: repo, env }).stdout;
  assert.match(lintOut, /! `F-001-clarify\/questions\/D-01\.md`: câu hỏi clarify đã hết vòng \(1\/1\) nhưng vẫn to: reviewer-01, cần chuyển về Master \(master-01\)/);

  // Unit test clarifyExhaustedInfo
  assert.deepEqual(
    clarifyExhaustedInfo({ rel: 'F-001-clarify/questions/D-01.md', fm: { kind: 'clarify', status: 'answered', hops: '1', max_hops: '1', to: 'reviewer-01' } }, 'master-01'),
    { to: 'reviewer-01', hops: 1, maxHops: 1 }
  );
  assert.equal(
    clarifyExhaustedInfo({ rel: 'F-001-clarify/questions/D-01.md', fm: { kind: 'clarify', status: 'answered', hops: '1', max_hops: '1', to: 'master-01' } }, 'master-01'),
    null
  );
});

// ---------- P2-2: Monitor /api/metrics, /api/learn và #perfBox ----------

test('P2-2 monitor HTTP: GET /api/metrics và /api/learn trả JSON đúng số liệu từ dự án thật', async t => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p2-mon-')));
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

  const wf = path.join(repo, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  const feat = path.join(wf, 'F-010-perf');
  fs.mkdirSync(path.join(feat, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(feat, 'bugs'), { recursive: true });
  fs.writeFileSync(path.join(feat, 'SPEC.md'), '---\nid: F-010\ntitle: Perf\nlane: full\nstatus: done\nto: none\nmaster: master-01\n---\n');
  fs.writeFileSync(path.join(feat, 'tasks', 'T-01.md'), '---\nid: T-01\ntitle: OK\nstatus: done\nto: none\nassignee: coder-01\n---\n');
  fs.writeFileSync(path.join(feat, 'bugs', 'B-01.md'), '---\nid: B-01\ntitle: Thiếu max\ntask: T-01\nfrom: master-01\nto: none\nstatus: closed\nkind: acceptance\nmissed_at: review\nunit: api\npattern: dto-max\n---\n');

  const now = Math.floor(Date.now() / 1000);
  fs.writeFileSync(
    path.join(runDir, 'metrics.jsonl'),
    JSON.stringify({ ts: now - 60, agent: 'coder-01', role: 'coder', tool: 'claude', model: 'sonnet', feature: 'F-010', task: 'T-01', durationSec: 90, inTokens: 1000, outTokens: 200, cacheRead: 4000, cacheWrite: 0, stepsCount: 2, costUsd: 0.15, exit: 0, reason: 'ok' }) + '\n'
  );
  fs.writeFileSync(
    path.join(runDir, 'transitions.jsonl'),
    JSON.stringify({ ts: now - 30, file: 'F-010-perf/tasks/T-01.md', feature: 'F-010', task: 'T-01', fromStatus: 'in_review', toStatus: 'done', fromTo: 'reviewer-01', toTo: 'none', waitSec: 300 }) + '\n'
  );

  const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const mon = cp.spawn(process.execPath, [path.join(wf, 'monitor.js'), '--port', String(port)], { cwd: repo, stdio: 'ignore' });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} });
  await waitForAsync(async () => { try { return (await getJson(port, '/api/state')).status === 200; } catch { return false; } });

  const rm = await getJson(port, '/api/metrics?days=7');
  assert.equal(rm.status, 200);
  assert.equal(rm.body.totals.turns, 1);
  assert.equal(rm.body.totals.costUsd, 0.15);
  assert.equal(rm.body.quality.fpy.pct, 100);
  assert.equal(rm.body.bottleneck.role, 'reviewer');

  const rl = await getJson(port, '/api/learn');
  assert.equal(rl.status, 200);
  assert.equal(rl.body.totalBugs, 1);
  assert.equal(rl.body.byUnit.api.uncoveredAcceptance, 1);
});

test('P2-2 monitor-ui: renderPerf hiển thị #perfBox kèm chi phí, FPY, nút cổ chai và nút chép --propose', () => {
  const UI_JS_RE = /^\d\d-[a-z-]+\.js$/;
  function fakeEl() {
    return {
      kids: [], get childNodes() { return this.kids; },
      addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
      classList: { toggle() {}, add() {}, remove() {} },
      dataset: {}, style: { setProperty() {} }, hidden: false, textContent: '', value: '',
      append(...ns) { for (const n of ns) if (n != null) this.kids.push(typeof n === 'string' ? { textContent: n, kids: [] } : n); },
      replaceChildren(...ns) { this.kids = []; this.append(...ns); },
      querySelector: () => null, querySelectorAll: () => [],
      get innerHTML() { return textOf(this); },
    };
  }
  function textOf(n) { return n.kids && n.kids.length ? n.kids.map(textOf).join('\n') : (n.textContent || ''); }

  const ids = {};
  for (const id of ['proj', 'bFeat', 'bRun', 'bNeed', 'bTurn', 'bSlot', 'bWatch', 'bConn', 'bHelp', 'bNotify', 'notifyState',
    'banner', 'needBox', 'need', 'office', 'walk', 'fun', 'pets', 'moreAgents', 'funBtn', 'funState', 'funNote',
    'mgrBox', 'mgrForm', 'mgrList', 'mgrMsg', 'slotsBox', 'slotsList', 'perfBox', 'perfBody', 'files',
    'detail', 'help', 'helpTitle', 'helpBody', 'helpClose', 'scopeBox', 'fScope',
    'fRole', 'fId', 'fMode', 'fTool', 'fModel', 'fEffort']) {
    ids['#' + id] = fakeEl();
  }
  const document = {
    body: fakeEl(), activeElement: null, title: '',
    querySelector: s => ids[s] || null, querySelectorAll: () => [],
    createElement: () => fakeEl(), createTextNode: t => ({ textContent: t, kids: [] }),
    addEventListener() {}, getElementById: id => ids['#' + id] || null,
  };
  const ctx = vm.createContext({
    document, window: { innerHeight: 800, scrollY: 0, addEventListener() {} },
    navigator: {}, location: { search: '', href: 'http://127.0.0.1/' },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    getSelection: () => null, fetch: () => new Promise(() => {}),
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    CSS: { escape: s => s }, console, Date, Math, JSON, Array, Object, Set, Map, String, Number, Boolean, Promise, URLSearchParams,
    UI_TOKEN: 'tok',
  });
  const jsDir = path.join(KIT_DIR, 'workflow', 'monitor-ui', 'js');
  for (const n of fs.readdirSync(jsDir).filter(x => UI_JS_RE.test(x)).sort()) {
    vm.runInContext(fs.readFileSync(path.join(jsDir, n), 'utf8'), ctx, { filename: n });
  }

  vm.runInContext(`renderPerf(
    { days: 7, totals: { turns: 5, failedTurns: 1, rotations: 1, costUsd: 0.45, cacheHitPct: 75 },
      quality: { fpy: { passedFirst: 3, total: 4, pct: 75 }, acceptance: { total: 1 } },
      waitByRole: { reviewer: { totalWaitSec: 600, avgWaitSec: 300 }, coder: { totalWaitSec: 120, avgWaitSec: 60 } },
      bottleneck: { role: 'reviewer' } },
    { totalBugs: 2, lensCounts: { api: { count: 4, cap: 10, atCap: false } }, byUnit: { api: { uncoveredAcceptance: 2 } }, repeatedPatterns: [{ pattern: 'dto-max', count: 2 }] }
  )`, ctx);

  assert.equal(ids['#perfBox'].hidden, false);
  const txt = textOf(ids['#perfBody']);
  assert.match(txt, /\$0\.45/);
  assert.match(txt, /75%/);
  assert.match(txt, /reviewer \(chậm nhất\)/);
  assert.match(txt, /api: lens 4\/10 · 2 acceptance chờ/);
  assert.match(txt, /Chép --propose/);
  assert.match(txt, /dto-max \(2x\)/);
});

// ---------- P2-3: Phiên bản 2026.12.05.02 ----------

test('P2-3 release: .kit-version là 2026.12.05.02 trở lên và update-kit cập nhật từ bản cũ lên đủ file mới', t => {
  const kitVer = fs.readFileSync(path.join(KIT_DIR, 'workflow', '.kit-version'), 'utf8').trim();
  assert.match(kitVer, /^\d{4}\.\d{2}\.\d{2}\.\d{2}$/);
  assert.ok(kitVer >= '2026.12.05.02');

  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-p2-rel-')));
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
  fs.writeFileSync(path.join(repo, 'workflow', '.kit-version'), '2026.12.05.01\n');
  const up = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repo]);
  assert.equal(up.status, 0, up.stderr);
  assert.equal(fs.readFileSync(path.join(repo, 'workflow', '.kit-version'), 'utf8').trim(), kitVer);
  assert.match(up.stdout, /2026\.12\.05\.02/);
});
