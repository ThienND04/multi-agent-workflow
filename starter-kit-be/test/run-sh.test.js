'use strict';

// Kiểm khoá slot của run.sh: giữ khoá (workflow/.run/slots/<n>/holder), cùng worktree khoá lại được, worktree khác bị từ
// chối (mã 2, gợi ý nêu người giữ và slot rảnh), khoá mồ côi được lấy lại, teardown nhả khoá, slot-free tôn trọng
// UNIT_MIN_SLOT và khoá đang bận, doctor in khoá, nhà chung dùng chung khoá theo nhóm worktree.
// Mọi thứ chạy trong thư mục tạm: repo git thật cài kit thật, worktree thật, cổng slot lấy từ một cổng đang rảnh.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const net = require('node:net');

const KIT_DIR = path.resolve(__dirname, '..');
const EXIT_CONFIG = 2;
const SLOT_STRIDE = 10;
const MIN_SLOT_CACHE = 2;
const OLD_LOCK_TIME = 1000;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function runAsync(cmd, args, opts = {}) {
  return new Promise(resolve => {
    cp.execFile(cmd, args, { encoding: 'utf8', ...opts }, (error, stdout, stderr) => {
      resolve({ status: error ? error.code : 0, stdout, stderr });
    });
  });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(err => (err ? reject(err) : resolve(port)));
    });
  });
}

function makeRepo(dir, { developBranch = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(dir, 'README.md'), '# repo\n');
  git(dir, 'add', 'README.md');
  git(dir, 'commit', '-q', '-m', 'init');
  if (developBranch) git(dir, 'branch', 'develop');
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

// Ba unit: api (không có sàn slot), web, cache (UNIT_MIN_SLOT=2: slot thấp trỏ Redis dùng chung, lý do ghi trong file unit).
// stack_teardown của cache ghi dấu vào TEARDOWN_MARK để thấy nó có được gọi hay không.
function unitFiles({ port, teardownMark, repoLine = '' }) {
  return {
    'workflow/stack/_slots.sh': fs.readFileSync(path.join(KIT_DIR, 'workflow', 'stack', '_slots.sh'), 'utf8')
      .replace(/^BASE_PORT=.*$/m, `BASE_PORT=${port}`),
    'workflow/stack/api.sh': `${repoLine}UNIT_KIND=web-service\nPORT_OFFSET=0\nstack_test() { :; }\n`,
    'workflow/stack/web.sh': `${repoLine}UNIT_KIND=web-service\nPORT_OFFSET=1\nstack_test() { :; }\n`,
    'workflow/stack/cache.sh': `${repoLine}UNIT_KIND=web-service\nPORT_OFFSET=2\nUNIT_MIN_SLOT=${MIN_SLOT_CACHE}\n` +
      `stack_test() { :; }\nstack_teardown() { echo ran > ${JSON.stringify(teardownMark)}; }\n`,
  };
}

// createProject: chế độ một repo, hai worktree wtA và wtB (nhánh a, b)
async function createProject(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-runsh-test-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  makeRepo(repo);
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  const port = await freePort();
  const teardownMark = path.join(base, 'teardown-ran');
  writeFiles(repo, unitFiles({ port, teardownMark }));
  const p = { base, repo, port, teardownMark, runSh: path.join(repo, 'workflow', 'run.sh'), slotsDir: path.join(repo, 'workflow', '.run', 'slots') };
  p.sh = (verb, wt, unit, ...args) => run('sh', [p.runSh, verb, wt, unit, ...args], { cwd: repo });
  p.shAsync = (verb, wt, unit, ...args) => runAsync('sh', [p.runSh, verb, wt, unit, ...args], { cwd: repo });
  p.addWorktree = name => {
    const wt = path.join(base, name);
    git(repo, 'worktree', 'add', '-q', wt, '-b', name);
    return wt;
  };
  p.lockDir = n => path.join(p.slotsDir, String(n));
  p.holder = n => readHolder(path.join(p.lockDir(n), 'holder'));
  return { ...p, wtA: p.addWorktree('wt-a'), wtB: p.addWorktree('wt-b') };
}

// readHolder: file holder (mỗi dòng khoá=giá_trị) thành { worktree, shared[], unit[], at }, null nếu chưa có
function readHolder(file) {
  if (!fs.existsSync(file)) return null;
  const h = { worktree: '', shared: [], unit: [], at: '' };
  for (const line of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const i = line.indexOf('=');
    const key = line.slice(0, i);
    const value = line.slice(i + 1);
    if (key === 'shared' || key === 'unit') h[key].push(value);
    else h[key] = value;
  }
  return h;
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('khoá slot: slot n tạo thư mục khoá có holder (worktree, unit, at) và file slot đúng cổng', async t => {
  const p = await createProject(t);
  const r = p.sh('slot', p.wtA, 'api', '2');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, new RegExp(`khoá=${escapeRe(p.lockDir(2))}`));
  const h = p.holder(2);
  assert.equal(h.worktree, p.wtA);
  assert.deepEqual(h.unit, ['api']);
  assert.deepEqual(h.shared, []);
  assert.match(h.at, /^\d+$/);
  const slotFile = fs.readFileSync(path.join(p.wtA, '.slot.api.env'), 'utf8');
  assert.match(slotFile, /^SLOT=2$/m);
  assert.match(slotFile, new RegExp(`^SLOT_PORT=${p.port + 2 * SLOT_STRIDE}$`, 'm'));
  assert.equal(fs.existsSync(p.lockDir(0)), false, 'chỉ khoá đúng slot được xin');
});

test('khoá slot: cùng worktree khoá lại được, giữ nguyên người giữ và mốc at, thêm unit thứ hai vào cùng khoá', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  const holderFile = path.join(p.lockDir(2), 'holder');
  fs.writeFileSync(holderFile, fs.readFileSync(holderFile, 'utf8').replace(/^at=.*$/m, `at=${OLD_LOCK_TIME}`));

  const again = p.sh('slot', p.wtA, 'api', '2');
  assert.equal(again.status, 0, again.stderr);
  assert.equal(p.holder(2).worktree, p.wtA);
  assert.equal(p.holder(2).at, String(OLD_LOCK_TIME), 'khoá lại không làm mới mốc at');

  const web = p.sh('slot', p.wtA, 'web', '2');
  assert.equal(web.status, 0, web.stderr);
  assert.deepEqual(p.holder(2).unit, ['api', 'web'], 'mỗi unit đang dùng slot một dòng unit=');
  assert.equal(p.holder(2).worktree, p.wtA);
  assert.equal(fs.readdirSync(p.slotsDir).length, 1);
});

test('khoá slot: worktree khác xin slot đang bị giữ thì mã 2, gợi ý nêu người giữ và slot rảnh, không ghi file slot', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  const r = p.sh('slot', p.wtB, 'api', '2');
  assert.equal(r.status, EXIT_CONFIG);
  assert.match(r.stderr, new RegExp(`slot 2 đang do worktree ${escapeRe(p.wtA)} giữ \\(unit api\\)`));
  assert.match(r.stderr, /dùng slot rảnh 0: sh workflow\/run\.sh slot /);
  assert.match(r.stderr, new RegExp(`slot ${escapeRe(p.wtB)} api 0`));
  assert.equal(fs.existsSync(path.join(p.wtB, '.slot.api.env')), false);
  assert.equal(p.holder(2).worktree, p.wtA, 'khoá của người giữ không bị đụng');

  const other = p.sh('slot', p.wtB, 'api', '0');
  assert.equal(other.status, 0, other.stderr);
  assert.equal(p.holder(0).worktree, p.wtB);
});

test('khoá slot: worktree giữ khoá không còn (xoá thư mục hay git worktree remove) thì khoá bỏ lại được lấy lại, có báo', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  fs.rmSync(p.wtA, { recursive: true, force: true });
  const takeover = p.sh('slot', p.wtB, 'api', '2');
  assert.equal(takeover.status, 0, takeover.stderr);
  assert.match(takeover.stderr, /khoá slot 2 bị bỏ lại/);
  assert.match(takeover.stderr, new RegExp(escapeRe(p.wtA)));
  assert.equal(p.holder(2).worktree, p.wtB);
  assert.deepEqual(p.holder(2).unit, ['api']);

  const wtC = p.addWorktree('wt-c');
  assert.equal(p.sh('slot', p.wtB, 'api', '3').status, 0);
  git(p.repo, 'worktree', 'remove', '--force', p.wtB);
  const second = p.sh('slot', wtC, 'api', '3');
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stderr, /khoá slot 3 bị bỏ lại/);
  assert.equal(p.holder(3).worktree, wtC);
});

test('khoá slot: teardown nhả khoá khi không còn unit nào của worktree dùng slot; còn unit khác thì giữ', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  assert.equal(p.sh('slot', p.wtA, 'web', '2').status, 0);

  const first = p.sh('teardown', p.wtA, 'api');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(fs.existsSync(path.join(p.wtA, '.slot.api.env')), false);
  assert.deepEqual(p.holder(2).unit, ['web'], 'web vẫn dùng slot 2 nên khoá còn');
  assert.equal(p.holder(2).worktree, p.wtA);

  const last = p.sh('teardown', p.wtA, 'web');
  assert.equal(last.status, 0, last.stderr);
  assert.match(last.stderr, /khoá_slot=2 đã_nhả/);
  assert.equal(fs.existsSync(p.lockDir(2)), false);

  const free = p.sh('slot', p.wtB, 'api', '2');
  assert.equal(free.status, 0, 'nhả rồi thì worktree khác lấy được');
});

test('khoá slot: teardown ở worktree không giữ khoá không đụng khoá của người khác', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  // File slot cũ của wtB trỏ slot 2 (tạo trước khi có khoá): teardown của wtB chỉ xoá file của nó
  writeFiles(p.wtB, { '.slot.api.env': `SLOT=2\nSLOT_PORT=${p.port + 2 * SLOT_STRIDE}\nSLOT_NAME=s2\n` });
  const r = p.sh('teardown', p.wtB, 'api');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(p.wtB, '.slot.api.env')), false);
  assert.equal(p.holder(2).worktree, p.wtA);
  assert.doesNotMatch(r.stderr, /đã_nhả/);
});

test('slot-free: in slot rảnh thấp nhất ra stdout; bỏ slot đang bị khoá, giữ nguyên slot của chính worktree', async t => {
  const p = await createProject(t);
  const empty = p.sh('slot-free', p.wtB, 'api');
  assert.equal(empty.status, 0, empty.stderr);
  assert.equal(empty.stdout, '0\n', 'stdout chỉ có đúng một số');
  assert.match(empty.stderr, /slot_rảnh=0 .*slot_tối_thiểu=0/);

  assert.equal(p.sh('slot', p.wtA, 'api', '0').status, 0);
  // unit web giữ slot 1 (đổi slot của chính unit api sẽ nhả slot 0)
  assert.equal(p.sh('slot', p.wtA, 'web', '1').status, 0);
  assert.equal(p.sh('slot-free', p.wtB, 'api').stdout, '2\n', 'slot 0, 1 đã khoá thì lấy 2');
  assert.equal(p.sh('slot-free', p.wtA, 'api').stdout, '0\n', 'khoá của chính mình tính là dùng được');

  // Đổi slot của unit api sang 4: slot 0 không còn unit nào của wtA dùng nên được nhả
  assert.equal(p.sh('slot', p.wtA, 'api', '4').status, 0);
  assert.equal(fs.existsSync(p.lockDir(0)), false);
  assert.equal(p.sh('slot-free', p.wtB, 'api').stdout, '0\n');
});

test('slot-free: bỏ slot có file slot ở worktree khác (chưa có khoá) và slot có cổng đang lắng nghe', async t => {
  const p = await createProject(t);
  assert.equal(p.sh('slot', p.wtA, 'api', '0').status, 0);
  fs.rmSync(p.lockDir(0), { recursive: true });
  const legacy = p.sh('slot-free', p.wtB, 'api');
  assert.equal(legacy.stdout, '1\n', 'file slot 0 của wtA chưa có khoá vẫn tính là đang bị giữ');

  fs.rmSync(path.join(p.wtA, '.slot.api.env'));
  const server = net.createServer();
  await new Promise(resolve => server.listen(p.port, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const busy = await p.shAsync('slot-free', p.wtB, 'api');
  assert.equal(busy.stdout, '1\n', 'cổng slot 0 có tiến trình lắng nghe thì không rảnh');
});

test('slot-free: bắt đầu từ UNIT_MIN_SLOT của unit, vẫn bỏ khoá đang bận', async t => {
  const p = await createProject(t);
  const first = p.sh('slot-free', p.wtB, 'cache');
  assert.equal(first.stdout, `${MIN_SLOT_CACHE}\n`);
  assert.match(first.stderr, new RegExp(`slot_tối_thiểu=${MIN_SLOT_CACHE}`));

  assert.equal(p.sh('slot', p.wtA, 'cache', String(MIN_SLOT_CACHE)).status, 0);
  assert.equal(p.sh('slot-free', p.wtB, 'cache').stdout, `${MIN_SLOT_CACHE + 1}\n`);
  assert.equal(p.sh('slot-free', p.wtB, 'api').stdout, '0\n', 'unit khác sàn khác: api vẫn bắt đầu từ 0');
});

test('UNIT_MIN_SLOT: slot dưới sàn bị từ chối mã 2 và không để lại khoá hay file slot; UNIT_MIN_SLOT sai dạng cũng mã 2', async t => {
  const p = await createProject(t);
  const r = p.sh('slot', p.wtA, 'cache', '1');
  assert.equal(r.status, EXIT_CONFIG);
  assert.match(r.stderr, new RegExp(`slot 1 nhỏ hơn UNIT_MIN_SLOT=${MIN_SLOT_CACHE} của unit cache`));
  assert.match(r.stderr, /slot-free/);
  assert.equal(fs.existsSync(path.join(p.wtA, '.slot.cache.env')), false);
  assert.equal(fs.existsSync(p.lockDir(1)), false);

  const ok = p.sh('slot', p.wtA, 'cache', String(MIN_SLOT_CACHE));
  assert.equal(ok.status, 0, ok.stderr);

  writeFiles(p.repo, { 'workflow/stack/bad.sh': 'UNIT_MIN_SLOT=abc\nstack_test() { :; }\n' });
  const bad = p.sh('test', p.wtA, 'bad');
  assert.equal(bad.status, EXIT_CONFIG);
  assert.match(bad.stderr, /UNIT_MIN_SLOT=abc không hợp lệ/);
});

test('UNIT_MIN_SLOT: file slot cũ dưới sàn làm động từ khác dừng mã 2; teardown chỉ xoá file, không gọi stack_teardown', async t => {
  const p = await createProject(t);
  writeFiles(p.wtA, { '.slot.cache.env': `SLOT=1\nSLOT_PORT=${p.port + SLOT_STRIDE}\nSLOT_NAME=s1\n` });
  const blocked = p.sh('test', p.wtA, 'cache');
  assert.equal(blocked.status, EXIT_CONFIG);
  assert.match(blocked.stderr, /file slot ghi slot 1, nhỏ hơn UNIT_MIN_SLOT=2/);

  const doctor = p.sh('doctor', p.wtA, 'cache');
  assert.match(doctor.stdout, /cảnh_báo=slot 1 nhỏ hơn UNIT_MIN_SLOT=2/);

  const down = p.sh('teardown', p.wtA, 'cache');
  assert.equal(down.status, 0, down.stderr);
  assert.match(down.stderr, /không gọi stack_teardown/);
  assert.equal(fs.existsSync(p.teardownMark), false, 'dọn slot dưới sàn sẽ xoá dữ liệu dùng chung nên không được chạy');
  assert.equal(fs.existsSync(path.join(p.wtA, '.slot.cache.env')), false);

  assert.equal(p.sh('slot', p.wtA, 'cache', String(MIN_SLOT_CACHE)).status, 0);
  assert.equal(p.sh('teardown', p.wtA, 'cache').status, 0);
  assert.equal(fs.existsSync(p.teardownMark), true, 'slot trên sàn thì teardown gọi stack_teardown như thường');
});

test('doctor: in khoá slot (người giữ, unit, lúc, còn sống), báo khi worktree chưa giữ khoá, khoá mồ côi còn_sống=không', async t => {
  const p = await createProject(t);
  const none = p.sh('doctor', p.wtA, 'api');
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stdout, /^khoá_slot=-$/m);
  assert.match(none.stdout, /slot=- slot_tối_thiểu=0 gợi_ý=sh workflow\/run\.sh slot-free /);

  assert.equal(p.sh('slot', p.wtA, 'api', '2').status, 0);
  const held = p.sh('doctor', p.wtA, 'api');
  assert.equal(held.status, 0, held.stderr);
  assert.match(held.stdout, new RegExp(`^khoá_slot=2 worktree=${escapeRe(p.wtA)} dùng_chung=- unit=api lúc=\\d+ còn_sống=có$`, 'm'));
  assert.doesNotMatch(held.stdout, /chưa giữ khoá/);

  const fromB = p.sh('doctor', p.wtB, 'api');
  assert.match(fromB.stdout, new RegExp(`^khoá_slot=2 worktree=${escapeRe(p.wtA)} .* còn_sống=có$`, 'm'), 'mọi worktree thấy khoá của nhau');

  fs.rmSync(p.lockDir(2), { recursive: true });
  const lost = p.sh('doctor', p.wtA, 'api');
  assert.match(lost.stdout, /cảnh_báo=worktree này chưa giữ khoá slot 2 gợi_ý=chạy lại sh workflow\/run\.sh slot /);
  assert.match(lost.stdout, /^khoá_slot=-$/m);

  assert.equal(p.sh('slot', p.wtA, 'api', '3').status, 0);
  fs.rmSync(p.wtA, { recursive: true, force: true });
  const orphan = p.sh('doctor', p.wtB, 'api');
  assert.match(orphan.stdout, new RegExp(`^khoá_slot=3 worktree=${escapeRe(p.wtA)} .* còn_sống=không$`, 'm'));
});

// ---------- Nhà chung: worktree cùng nhóm kiểm ghép nối dùng chung khoá ----------

function createHome(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-runsh-home-test-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(base, 'home');
  makeRepo(path.join(home, 'api'), { developBranch: true });
  makeRepo(path.join(home, 'worker'), { developBranch: true });
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), home, '--home', '--repo', 'api', '--repo', 'worker']);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  const teardownMark = path.join(base, 'teardown-ran');
  const files = unitFiles({ port: 0, teardownMark });
  writeFiles(home, {
    'workflow/stack/api.sh': 'UNIT_REPO=api\nUNIT_KIND=web-service\nPORT_OFFSET=0\nstack_test() { :; }\n',
    'workflow/stack/worker.sh': 'UNIT_REPO=worker\nUNIT_KIND=web-service\nPORT_OFFSET=1\nstack_test() { :; }\n',
    'workflow/stack/_slots.sh': files['workflow/stack/_slots.sh'].replace(/^BASE_PORT=.*$/m, 'BASE_PORT=4000'),
  });
  const addWorktree = (repo, name) => {
    const wt = path.join(home, '.worktrees', name);
    git(path.join(home, repo), 'worktree', 'add', '-q', wt, '-b', `feature/${name}`, 'develop');
    return wt;
  };
  const runSh = path.join(home, 'workflow', 'run.sh');
  const slotsDir = path.join(home, 'workflow', '.run', 'slots');
  return {
    home,
    slotsDir,
    sh: (verb, wt, unit, ...args) => run('sh', [runSh, verb, wt, unit, ...args], { cwd: home }),
    holder: n => readHolder(path.join(slotsDir, String(n), 'holder')),
    wtApi: addWorktree('api', 'F-001-api'),
    wtWorker: addWorktree('worker', 'F-001-worker'),
    wtOther: addWorktree('api', 'F-002-api'),
  };
}

test('nhà chung: worktree <tên>-<repo> cùng nhóm dùng chung khoá (shared=), nhóm khác bị từ chối, nhả khi unit cuối teardown', t => {
  const h = createHome(t);
  assert.equal(h.sh('slot', h.wtApi, 'api', '3').status, 0);
  const second = h.sh('slot', h.wtWorker, 'worker', '3');
  assert.equal(second.status, 0, second.stderr);
  const holder = h.holder(3);
  assert.equal(holder.worktree, h.wtApi);
  assert.deepEqual(holder.shared, [h.wtWorker]);
  assert.deepEqual(holder.unit.sort(), ['api', 'worker']);

  const doctor = h.sh('doctor', h.wtWorker, 'worker');
  assert.match(doctor.stdout, new RegExp(`^khoá_slot=3 worktree=${escapeRe(h.wtApi)} dùng_chung=${escapeRe(h.wtWorker)} unit=api,worker `, 'm'));

  const refused = h.sh('slot', h.wtOther, 'api', '3');
  assert.equal(refused.status, EXIT_CONFIG);
  assert.match(refused.stderr, new RegExp(`slot 3 đang do worktree ${escapeRe(h.wtApi)} giữ`));
  assert.equal(h.sh('slot-free', h.wtOther, 'api').stdout, '0\n');

  const firstDown = h.sh('teardown', h.wtApi, 'api');
  assert.equal(firstDown.status, 0, firstDown.stderr);
  const remaining = h.holder(3);
  assert.equal(remaining.worktree, h.wtWorker, 'người giữ còn lại thành chủ khoá');
  assert.deepEqual(remaining.shared, []);
  assert.deepEqual(remaining.unit, ['worker']);

  const lastDown = h.sh('teardown', h.wtWorker, 'worker');
  assert.equal(lastDown.status, 0, lastDown.stderr);
  assert.match(lastDown.stderr, /khoá_slot=3 đã_nhả/);
  assert.equal(h.holder(3), null);
});
