'use strict';

// Kiểm phần tóm tắt đầu ra của run.sh cho test, e2e, lint, build: lệnh thật chạy y như cũ (mã thoát trả nguyên), toàn bộ
// đầu ra vào <worktree>/.run-logs/<động từ>-<unit>-<giờ>.log, stdout chỉ có tóm tắt và dòng cuối log=<đường dẫn>.
// Mọi thứ chạy trong thư mục tạm: repo git thật cài kit thật, worktree thật, file unit viết riêng cho từng ca.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const net = require('node:net');

const KIT_DIR = path.resolve(__dirname, '..');
const EXIT_CONFIG = 2;
const KEEP_LOGS = 20;
const FALLBACK_TAIL_LINES = 80;
const FAILURE_TAIL_LINES = 40;
const MAX_BLOCK_LINES = 40;
const BIG_OUTPUT_LINES = 500;
const OLD_LOG_COUNT = 25;
const SECOND_MS = 1000;
const DAY_SECONDS = 86400;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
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

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

// Dự án một repo: nhánh main có README, worktree wt (nhánh wt) có thêm một commit sửa src/changed.service.ts.
// unitBody là phần thân file workflow/stack/api.sh (các hàm stack_*).
async function createProject(t, unitBody) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-summary-test-')));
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

  const port = await freePort();
  writeFiles(repo, {
    'workflow/stack/_slots.sh': fs.readFileSync(path.join(KIT_DIR, 'workflow', 'stack', '_slots.sh'), 'utf8')
      .replace(/^BASE_PORT=.*$/m, `BASE_PORT=${port}`),
    'workflow/stack/api.sh': `UNIT_KIND=web-service\n${unitBody}\n`,
  });
  // unchanged.service.ts đã có ở main, nên chỉ changed.service.ts là file đổi của nhánh wt so với main
  writeFiles(repo, { 'src/unchanged.service.ts': 'export const unchanged = 1;\n' });
  git(repo, 'add', 'src/unchanged.service.ts');
  git(repo, 'commit', '-q', '-m', 'chore: add unchanged service');
  const wt = path.join(base, 'wt');
  git(repo, 'worktree', 'add', '-q', wt, '-b', 'wt');
  writeFiles(wt, { 'src/changed.service.ts': 'export const changed = 1;\n' });
  git(wt, 'add', 'src/changed.service.ts');
  git(wt, 'commit', '-q', '-m', 'feat: add changed service');
  const p = { base, repo, wt, runSh: path.join(repo, 'workflow', 'run.sh') };
  p.sh = (verb, ...args) => run('sh', [p.runSh, verb, wt, 'api', ...args], { cwd: repo });
  p.logDir = path.join(wt, '.run-logs');
  p.logs = prefix => (fs.existsSync(p.logDir) ? fs.readdirSync(p.logDir).filter(f => f.startsWith(prefix)).sort() : []);
  return p;
}

// Dòng log= cuối cùng của stdout.
function logPathOf(stdout) {
  const lines = stdout.trimEnd().split('\n');
  const last = lines[lines.length - 1];
  assert.match(last, /^log=\/.+\.log$/, `dòng cuối phải là log=...: ${last}`);
  return last.slice('log='.length);
}

function countLines(text) {
  return text === '' ? 0 : text.replace(/\n$/, '').split('\n').length;
}

const JEST_FAILING_OUTPUT = `PASS src/ok.spec.ts
FAIL src/changed.service.spec.ts
  ● Console

    console.log
      noise from console

      at log (src/changed.service.ts:1:1)

  ● ChangedService › computes total

    expect(received).toBe(expected) // Object.is equality

    Expected: 3
    Received: 2

      10 |   it('computes total', () => {
    > 11 |     expect(sum(1, 1)).toBe(3);
         |                       ^
      at Object.<anonymous> (src/changed.service.spec.ts:11:23)
      at Promise.then.completed (node_modules/jest-circus/build/utils.js:298:28)

Summary of all failing tests
FAIL src/changed.service.spec.ts
  ● ChangedService › computes total

    expect(received).toBe(expected) // Object.is equality

Test Suites: 1 failed, 1 passed, 2 total
Tests:       1 failed, 1 passed, 2 total
Snapshots:   0 total
Time:        1.234 s
Ran all test suites.
----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|-------------------
All files             |   88.88 |       75 |     100 |   88.88 |
 src                  |   88.88 |       75 |     100 |   88.88 |
  changed.service.ts  |      80 |       50 |     100 |      80 | 12
  unchanged.service.ts|     100 |      100 |     100 |     100 |
----------------------|---------|----------|---------|---------|-------------------
`;

const JEST_PASSING_OUTPUT = `PASS src/ok.spec.ts
Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
Snapshots:   0 total
Time:        0.9 s
Ran all test suites.
`;

const GO_FAILING_OUTPUT = `=== RUN   TestSum
--- FAIL: TestSum (0.00s)
    sum_test.go:9: got 2, want 3
FAIL
FAIL	example.com/app/sum	0.003s
ok  	example.com/app/other	0.002s	coverage: 80.0% of statements
panic: boom [recovered]
`;

// Ghi fixture ngoài worktree rồi viết lại file unit để stack_test in nguyên nội dung đó và trả mã.
function setTestOutput(p, content, code) {
  const file = path.join(p.base, 'fixture.txt');
  fs.writeFileSync(file, content);
  writeFiles(p.repo, { 'workflow/stack/api.sh': `UNIT_KIND=web-service\nstack_test() { cat ${JSON.stringify(file)}; return ${code}; }\n` });
}

test('stack_test in 500 dòng rồi thoát 3: mã 3 nguyên vẹn, log đủ 500 dòng, stdout chỉ có tóm tắt', async t => {
  const p = await createProject(t,
    `stack_test() { i=1; while [ $i -le ${BIG_OUTPUT_LINES} ]; do echo "dong $i"; i=$((i + 1)); done; echo "loi stderr" >&2; return 3; }`);
  const r = p.sh('test');
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stdout, /^exit code: 3$/m);
  const logPath = logPathOf(r.stdout);
  assert.equal(path.dirname(logPath), p.logDir);
  assert.match(path.basename(logPath), /^test-api-\d{8}-\d{6}(-\d+)?\.log$/);
  const logText = fs.readFileSync(logPath, 'utf8');
  assert.equal(countLines(logText), BIG_OUTPUT_LINES + 1, 'log có đủ 500 dòng stdout và dòng stderr');
  assert.match(logText, /^dong 1$/m);
  assert.match(logText, /^loi stderr$/m, 'stderr của lệnh thật cũng vào log');
  assert.doesNotMatch(r.stderr, /loi stderr/, 'stderr của lệnh thật không rò ra ngoài');
  // Lọc không ra gì: 80 dòng cuối của log (79 dòng dong + dòng stderr cuối là dòng cuối cùng).
  assert.doesNotMatch(r.stdout, /^dong 1$/m);
  assert.match(r.stdout, new RegExp(`^dong ${BIG_OUTPUT_LINES}$`, 'm'));
  const tailLines = r.stdout.split('\n').filter(l => /^(dong \d+|loi stderr)$/.test(l));
  assert.equal(tailLines.length, FALLBACK_TAIL_LINES);
  assert.ok(countLines(r.stdout) < FALLBACK_TAIL_LINES + 5, 'stdout ngắn hơn nhiều so với 500 dòng');
});

test('đầu ra kiểu Jest: in khối hỏng một lần, tổng kết, All files và file đổi; bỏ dòng coverage khác, Console, node_modules', async t => {
  const p = await createProject(t, 'stack_test() { :; }');
  setTestOutput(p, JEST_FAILING_OUTPUT, 1);
  const r = p.sh('test');
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /^exit code: 1$/m);
  assert.match(r.stdout, /^Tests: {7}1 failed, 1 passed, 2 total$/m);
  assert.match(r.stdout, /^Test Suites: 1 failed/m);
  assert.match(r.stdout, /^Snapshots: /m);
  assert.match(r.stdout, /^Time: /m);
  assert.match(r.stdout, /^FAIL src\/changed\.service\.spec\.ts$/m);
  assert.equal(r.stdout.split('● ChangedService › computes total').length - 1, 1, 'khối hỏng chỉ in một lần');
  assert.match(r.stdout, /Expected: 3/);
  assert.match(r.stdout, /Received: 2/);
  assert.doesNotMatch(r.stdout, /● Console/);
  assert.doesNotMatch(r.stdout, /noise from console/);
  assert.doesNotMatch(r.stdout, /node_modules/, 'khung stack trong node_modules bị bỏ');
  assert.doesNotMatch(r.stdout, /^PASS /m);
  assert.match(r.stdout, /^File +\| % Stmts/m);
  assert.match(r.stdout, /^All files +\|/m);
  assert.match(r.stdout, /^ +changed\.service\.ts +\|/m);
  assert.doesNotMatch(r.stdout, /unchanged\.service\.ts/);
  assert.doesNotMatch(r.stdout, /^ src +\|/m);
  assert.ok(countLines(r.stdout) < countLines(JEST_FAILING_OUTPUT), 'ngắn hơn đầu ra gốc');
  const logPath = logPathOf(r.stdout);
  assert.equal(fs.readFileSync(logPath, 'utf8'), JEST_FAILING_OUTPUT, 'log là đầu ra nguyên vẹn');
  assert.doesNotMatch(r.stdout, /Ran all test suites/);
});

test('khối test hỏng cắt ở 40 dòng', async t => {
  const longBlock = `  ● Suite › very long\n${Array.from({ length: 100 }, (_, i) => `    detail ${i + 1}`).join('\n')}\n\nTests: 1 failed, 1 total\n`;
  const p = await createProject(t, 'stack_test() { :; }');
  setTestOutput(p, longBlock, 1);
  const r = p.sh('test');
  assert.equal(r.status, 1);
  const shown = r.stdout.split('\n').filter(l => /detail \d+|● Suite/.test(l));
  assert.equal(shown.length, MAX_BLOCK_LINES);
  assert.match(r.stdout, /cắt bớt, xem file log/);
  assert.doesNotMatch(r.stdout, /detail 100$/m);
});

test('đầu ra kiểu Go: dòng ok, FAIL, panic và khối --- FAIL', async t => {
  const p = await createProject(t, 'stack_test() { :; }');
  setTestOutput(p, GO_FAILING_OUTPUT, 1);
  const r = p.sh('test');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^--- FAIL: TestSum/m);
  assert.match(r.stdout, /sum_test\.go:9: got 2, want 3/);
  assert.match(r.stdout, /^FAIL\texample\.com\/app\/sum/m);
  assert.match(r.stdout, /^ok {2}\texample\.com\/app\/other/m);
  assert.match(r.stdout, /^panic: boom/m);
  assert.doesNotMatch(r.stdout, /=== RUN/);
});

test('chạy thành công mã 0: có dòng tổng kết, không thêm đoạn đuôi log', async t => {
  const p = await createProject(t, 'stack_test() { :; }');
  setTestOutput(p, JEST_PASSING_OUTPUT, 0);
  const r = p.sh('test');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^exit code: 0$/m);
  assert.match(r.stdout, /^Tests: +2 passed, 2 total$/m);
  assert.doesNotMatch(r.stdout, /^PASS /m, 'không in lại đoạn đuôi khi lọc đã ra tổng kết');
  assert.doesNotMatch(r.stdout, /Ran all test suites/);
  logPathOf(r.stdout);
});

test('lọc không ra gì mà mã 0: in 80 dòng cuối của log', async t => {
  const p = await createProject(t, 'stack_test() { i=1; while [ $i -le 100 ]; do echo "dong $i"; i=$((i + 1)); done; }');
  const r = p.sh('test');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^exit code: 0$/m);
  assert.doesNotMatch(r.stdout, /^dong 20$/m);
  assert.match(r.stdout, /^dong 21$/m);
  assert.match(r.stdout, /^dong 100$/m);
});

test('lệnh hỏng, lọc có dòng tổng kết nhưng không có khối hỏng: thêm 40 dòng cuối của log', async t => {
  const body = 'i=1; while [ $i -le 100 ]; do echo "noise $i"; i=$((i + 1)); done; echo "Tests:       1 failed, 1 total"; return 1';
  const p = await createProject(t, `stack_test() { ${body}; }`);
  const r = p.sh('test');
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /^Tests: +1 failed, 1 total$/m);
  assert.match(r.stdout, /^noise 100$/m);
  assert.doesNotMatch(r.stdout, /^noise 50$/m);
  const noiseShown = r.stdout.split('\n').filter(l => /^noise \d+$/.test(l)).length;
  assert.equal(noiseShown, FAILURE_TAIL_LINES - 1, '40 dòng cuối gồm 39 dòng noise và dòng Tests');
});

test('stack_test_summary của unit thay cho bộ lọc có sẵn', async t => {
  const p = await createProject(t, `stack_test() { printf 'Tests: 1 failed, 1 total\\n'; return 1; }
stack_test_summary() { echo "TOM TAT RIENG $1"; }`);
  const r = p.sh('test');
  assert.equal(r.status, 1, r.stderr);
  const logPath = logPathOf(r.stdout);
  assert.match(r.stdout, /^exit code: 1$/m);
  assert.ok(r.stdout.includes(`TOM TAT RIENG ${logPath}`), r.stdout);
  assert.doesNotMatch(r.stdout, /^Tests:/m, 'bộ lọc có sẵn không chạy');
});

test('exec và exit trong stack_test không giết run.sh trước khi in tóm tắt', async t => {
  const p = await createProject(t, "stack_test() { exec sh -c 'echo xin chao; exit 4'; }");
  const r = p.sh('test');
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stdout, /^exit code: 4$/m);
  assert.match(fs.readFileSync(logPathOf(r.stdout), 'utf8'), /xin chao/);
});

test('.run-logs được thêm vào info/exclude, git status của worktree không thấy log', async t => {
  const p = await createProject(t, 'stack_test() { echo hi; }');
  const r = p.sh('test');
  assert.equal(r.status, 0, r.stderr);
  const logPath = logPathOf(r.stdout);
  assert.ok(fs.existsSync(logPath));
  const status = git(p.wt, 'status', '--porcelain', '--untracked-files=all');
  assert.doesNotMatch(status, /\.run-logs/);
  const ignored = run('git', ['-C', p.wt, 'check-ignore', '-q', logPath]);
  assert.equal(ignored.status, 0, 'git check-ignore phải khớp file log');
  const exclude = path.join(p.repo, '.git', 'info', 'exclude');
  const lines = fs.readFileSync(exclude, 'utf8').split('\n').filter(l => l === '.run-logs/');
  assert.equal(lines.length, 1);
  // Chạy lại không ghi trùng dòng
  assert.equal(p.sh('test').status, 0);
  assert.equal(fs.readFileSync(exclude, 'utf8').split('\n').filter(l => l === '.run-logs/').length, 1);
});

test('chỉ giữ 20 log mới nhất của mỗi cặp động từ + unit, không đụng log của cặp khác', async t => {
  const p = await createProject(t, 'stack_test() { echo hi; }');
  fs.mkdirSync(p.logDir, { recursive: true });
  const now = Date.now() / SECOND_MS;
  const oldNames = [];
  for (let i = 1; i <= OLD_LOG_COUNT; i += 1) {
    const name = `test-api-20200101-0000${String(i).padStart(2, '0')}.log`;
    const file = path.join(p.logDir, name);
    fs.writeFileSync(file, `cu ${i}\n`);
    // i càng lớn càng mới; tất cả đều cũ hơn log sắp ghi
    fs.utimesSync(file, now - DAY_SECONDS * (OLD_LOG_COUNT + 1 - i), now - DAY_SECONDS * (OLD_LOG_COUNT + 1 - i));
    oldNames.push(name);
  }
  const others = ['lint-api-20200101-000001.log', 'test-api-x-20200101-000001.log', 'test-other-20200101-000001.log', 'ghi-chu.txt'];
  for (const name of others) {
    fs.writeFileSync(path.join(p.logDir, name), 'giu\n');
    fs.utimesSync(path.join(p.logDir, name), now - DAY_SECONDS * 100, now - DAY_SECONDS * 100);
  }
  const r = p.sh('test');
  assert.equal(r.status, 0, r.stderr);
  const logPath = logPathOf(r.stdout);
  const remaining = p.logs('test-api-2');
  assert.equal(remaining.length, KEEP_LOGS, remaining.join(','));
  assert.ok(remaining.includes(path.basename(logPath)), 'log vừa ghi còn');
  const expectedKept = oldNames.slice(-(KEEP_LOGS - 1));
  for (const name of expectedKept) assert.ok(remaining.includes(name), `${name} phải còn`);
  assert.ok(!remaining.includes(oldNames[0]), 'log cũ nhất bị xoá');
  for (const name of others) assert.ok(fs.existsSync(path.join(p.logDir, name)), `${name} phải còn`);
});

test('build, lint, e2e cũng được tóm tắt; mỗi động từ một log riêng', async t => {
  const noisy = word => `i=1; while [ $i -le 200 ]; do echo "${word} $i"; i=$((i + 1)); done; echo "Tests:       2 passed, 2 total"`;
  const p = await createProject(t,
    `stack_build() { ${noisy('bd')}; }\nstack_lint() { ${noisy('ln')}; }\nstack_e2e() { ${noisy('e2')}; }`);
  assert.equal(p.sh('slot', '0').status, 0);
  for (const [verb, word] of [['build', 'bd'], ['lint', 'ln'], ['e2e', 'e2']]) {
    const r = p.sh(verb);
    assert.equal(r.status, 0, `${verb}: ${r.stderr}`);
    assert.match(r.stdout, /^exit code: 0$/m);
    assert.match(r.stdout, /^Tests: +2 passed, 2 total$/m);
    assert.doesNotMatch(r.stdout, new RegExp(`^${word} 1$`, 'm'), `${verb} không phát trực tiếp`);
    const logPath = logPathOf(r.stdout);
    assert.match(path.basename(logPath), new RegExp(`^${verb}-api-`));
    assert.equal(countLines(fs.readFileSync(logPath, 'utf8')), 201);
  }
});

test('serve và smoke vẫn phát đầu ra trực tiếp, không có log=', async t => {
  const p = await createProject(t, 'stack_serve() { echo "serve dang chay"; }\nstack_smoke() { echo "smoke ok"; return 5; }');
  assert.equal(p.sh('slot', '0').status, 0);
  const serve = p.sh('serve');
  assert.equal(serve.status, 0, serve.stderr);
  assert.equal(serve.stdout, 'serve dang chay\n');
  const smoke = p.sh('smoke');
  assert.equal(smoke.status, 5, 'mã thoát của lệnh thật trả nguyên');
  assert.equal(smoke.stdout, 'smoke ok\n');
  assert.equal(fs.existsSync(p.logDir), false, 'không tạo .run-logs cho động từ phát trực tiếp');
});

test('lỗi của run.sh vẫn là mã 2 và không tạo log; test vẫn không nhận đối số thêm', async t => {
  const p = await createProject(t, 'stack_build() { :; }');
  const unsupported = p.sh('test');
  assert.equal(unsupported.status, EXIT_CONFIG);
  assert.match(unsupported.stderr, /không hỗ trợ test/);
  assert.equal(unsupported.stdout, '');
  const extra = p.sh('build', '--watch');
  assert.equal(extra.status, EXIT_CONFIG);
  assert.equal(fs.existsSync(p.logDir), false);
});

test('thiếu node_modules vẫn dừng mã 2 trước khi chạy và không tạo log', async t => {
  const p = await createProject(t, 'stack_test() { echo khong-duoc-chay; }');
  writeFiles(p.wt, { 'package.json': '{}\n' });
  const r = p.sh('test');
  assert.equal(r.status, EXIT_CONFIG);
  assert.match(r.stderr, /thiếu node_modules/);
  assert.equal(r.stdout, '');
  assert.equal(fs.existsSync(p.logDir), false);
});

test('project.conf có BASE_BRANCH bọc nháy kép hoặc khai lặp: run_base_branch vẫn lọc đúng dòng coverage của file đổi', async t => {
  const p = await createProject(t, 'stack_test() { cat "$WT/cov.txt"; }');
  fs.writeFileSync(path.join(p.repo, 'workflow', 'project.conf'), 'BASE_BRANCH=old-branch\nBASE_BRANCH="main"\n');
  writeFiles(p.wt, {
    'cov.txt': [
      '----------------|---------|----------|---------|---------|-------------------',
      'File            | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s',
      '----------------|---------|----------|---------|---------|-------------------',
      'All files       |   80.00 |    70.00 |   80.00 |   80.00 |',
      ' src/changed.service.ts   |  100.00 |   100.00 |  100.00 |  100.00 |',
      ' src/unchanged.service.ts |   50.00 |    50.00 |   50.00 |   50.00 |',
      '----------------|---------|----------|---------|---------|-------------------',
    ].join('\n') + '\n',
  });
  const r = p.sh('test');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /All files/);
  assert.match(r.stdout, /src\/changed\.service\.ts/);
  assert.doesNotMatch(r.stdout, /src\/unchanged\.service\.ts/);
});

// ---------- WORK_BRANCH (một repo) và khớp đường dẫn coverage ----------

test('một repo có WORK_BRANCH trong project.conf: lọc coverage so với WORK_BRANCH, không tính file đã có trên WORK_BRANCH', async t => {
  const p = await createProject(t, 'stack_test() { :; }');
  // Nhánh làm việc đi trước main một commit (thêm from-work.service.ts); worktree mới tách từ nhánh làm việc
  git(p.repo, 'checkout', '-q', '-b', 'fix/route-rule', 'main');
  writeFiles(p.repo, { 'src/from-work.service.ts': 'export const w = 1;\n' });
  git(p.repo, 'add', 'src/from-work.service.ts');
  git(p.repo, 'commit', '-q', '-m', 'feat: work branch base');
  git(p.repo, 'checkout', '-q', 'main');

  const wtWork = path.join(p.base, 'wt-work');
  git(p.repo, 'worktree', 'add', '-q', wtWork, '-b', 'feature/route-t01', 'fix/route-rule');
  writeFiles(wtWork, { 'src/task-only.service.ts': 'export const t = 1;\n' });
  git(wtWork, 'add', 'src/task-only.service.ts');
  git(wtWork, 'commit', '-q', '-m', 'feat: task only');

  const confPath = path.join(p.repo, 'workflow', 'project.conf');
  fs.writeFileSync(confPath, fs.readFileSync(confPath, 'utf8').replace(/^WORK_BRANCH=.*$/m, 'WORK_BRANCH=fix/route-rule'));

  const cov = `Test Suites: 1 passed, 1 total
Tests:       3 passed, 3 total
----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|-------------------
All files             |   85.00 |       80 |     100 |   85.00 |
 src                  |   85.00 |       80 |     100 |   85.00 |
  from-work.service.ts|   71.00 |       50 |     100 |   71.00 | 3
  task-only.service.ts|   94.00 |       90 |     100 |   94.00 | 8
  unchanged.service.ts|  100.00 |      100 |     100 |  100.00 |
----------------------|---------|----------|---------|---------|-------------------
`;
  setTestOutput(p, cov, 0);
  const r = run('sh', [p.runSh, 'test', wtWork, 'api'], { cwd: p.repo });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /task-only\.service\.ts/);
  assert.doesNotMatch(r.stdout, /from-work\.service\.ts/, 'file đã có sẵn trên WORK_BRANCH không nằm trong diff của việc');
  assert.doesNotMatch(r.stdout, /unchanged\.service\.ts/);

  // WORK_BRANCH không tồn tại trong git thì rơi về BASE_BRANCH mà không báo lỗi
  fs.writeFileSync(confPath, fs.readFileSync(confPath, 'utf8').replace(/^WORK_BRANCH=.*$/m, 'WORK_BRANCH=khong-ton-tai'));
  const fallback = run('sh', [p.runSh, 'test', wtWork, 'api'], { cwd: p.repo });
  assert.equal(fallback.status, 0, fallback.stderr);
  assert.match(fallback.stdout, /task-only\.service\.ts/);
  assert.match(fallback.stdout, /from-work\.service\.ts/, 'rơi về BASE_BRANCH=main nên thấy cả file từ nhánh làm việc');
});

test('khớp coverage không nhầm file trùng basename (index.ts): ưu tiên đường dẫn / hậu tố, chỉ rơi về basename khi không trùng', async t => {
  const p = await createProject(t, 'stack_test() { :; }');
  writeFiles(p.wt, {
    'apps/api/src/modules/auth/index.ts': 'export const auth = 1;\n',
    'apps/api/src/modules/auth/unique-helper.ts': 'export const helper = 1;\n',
  });
  git(p.wt, 'add', 'apps/api/src/modules/auth/index.ts', 'apps/api/src/modules/auth/unique-helper.ts');
  git(p.wt, 'commit', '-q', '-m', 'feat: add auth module');

  // Bảng kiểu Istanbul (thư mục lùi 1 dấu cách, file lùi 2 dấu cách; hậu tố đường dẫn khi Jest chạy trong apps/api)
  const istanbulCov = `Tests:       2 passed, 2 total
----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|-------------------
All files             |   80.00 |       75 |     100 |   80.00 |
 src/modules/auth     |   91.00 |       80 |     100 |   91.00 |
  index.ts            |   91.00 |       80 |     100 |   91.00 | 10
 src/modules/orders   |   42.00 |       50 |      50 |   42.00 |
  index.ts            |   42.00 |       50 |      50 |   42.00 | 5-9
----------------------|---------|----------|---------|---------|-------------------
`;
  setTestOutput(p, istanbulCov, 0);
  const r1 = p.sh('test');
  assert.equal(r1.status, 0, r1.stderr);
  assert.match(r1.stdout, /index\.ts\s+\|\s+91\.00/, 'khớp đúng index.ts của src/modules/auth qua hậu tố đường dẫn');
  assert.doesNotMatch(r1.stdout, /42\.00/, 'không khớp nhầm index.ts của src/modules/orders');

  // Bảng phẳng có đường dẫn đầy đủ trong cột File
  const flatCov = `Tests:       2 passed, 2 total
-----------------------------|---------|----------|---------|---------|-------------------
File                         | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-----------------------------|---------|----------|---------|---------|-------------------
All files                    |   80.00 |       75 |     100 |   80.00 |
 src/modules/auth/index.ts   |   92.00 |       80 |     100 |   92.00 | 11
 src/modules/orders/index.ts |   43.00 |       50 |      50 |   43.00 | 6-8
-----------------------------|---------|----------|---------|---------|-------------------
`;
  setTestOutput(p, flatCov, 0);
  const r2 = p.sh('test');
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /src\/modules\/auth\/index\.ts/);
  assert.doesNotMatch(r2.stdout, /src\/modules\/orders\/index\.ts/);

  // Bảng chỉ có tên file trần (không thư mục, không "/"): tên duy nhất rơi về basename, tên trùng không khớp bừa
  const bareCov = `Tests:       2 passed, 2 total
----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|-------------------
All files             |   80.00 |       75 |     100 |   80.00 |
 unique-helper.ts     |   88.00 |       80 |     100 |   88.00 | 4
 index.ts             |   93.00 |       80 |     100 |   93.00 | 1
 index.ts             |   44.00 |       50 |      50 |   44.00 | 2
----------------------|---------|----------|---------|---------|-------------------
`;
  setTestOutput(p, bareCov, 0);
  const r3 = p.sh('test');
  assert.equal(r3.status, 0, r3.stderr);
  assert.match(r3.stdout, /unique-helper\.ts\s+\|\s+88\.00/, 'tên file trần không trùng thì rơi về basename');
  assert.doesNotMatch(r3.stdout, /93\.00|44\.00/, 'hai dòng index.ts trần trùng tên thì không khớp nhầm');
});

// ---------- Nhà chung (home mode): WORK_BRANCH của streams/*.conf và coverage ----------

async function createHomeProject(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-home-summary-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(base, 'home');
  const api = path.join(home, 'api');
  fs.mkdirSync(api, { recursive: true });
  git(api, 'init', '-q', '-b', 'main');
  git(api, 'config', 'user.email', 'test@example.com');
  git(api, 'config', 'user.name', 'Test');
  writeFiles(api, { 'README.md': '# api\n', 'src/modules/orders/index.ts': 'export const orders = 1;\n' });
  git(api, 'add', 'README.md', 'src/modules/orders/index.ts');
  git(api, 'commit', '-q', '-m', 'init');
  git(api, 'branch', 'develop');

  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), home, '--home', '--repo', 'api']);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  const port = await freePort();
  writeFiles(home, {
    'workflow/stack/_slots.sh': fs.readFileSync(path.join(KIT_DIR, 'workflow', 'stack', '_slots.sh'), 'utf8')
      .replace(/^BASE_PORT=.*$/m, `BASE_PORT=${port}`),
  });
  return { base, home, api, wf: path.join(home, 'workflow'), runSh: path.join(home, 'workflow', 'run.sh') };
}

test('nhà chung (home mode): tóm tắt dùng WORK_BRANCH của streams/*.conf và lọc coverage không nhầm file trùng basename', async t => {
  const h = await createHomeProject(t);

  // Luồng import có nhánh làm việc fix/import-errors đi trước develop một commit
  git(h.api, 'checkout', '-q', '-b', 'fix/import-errors', 'develop');
  writeFiles(h.api, { 'src/modules/stream/from-stream.ts': 'export const s = 1;\n' });
  git(h.api, 'add', 'src/modules/stream/from-stream.ts');
  git(h.api, 'commit', '-q', '-m', 'feat: stream work branch commit');
  // Luồng khác trên cùng repo để kiểm run.sh chọn đúng nhánh gốc gần HEAD nhất
  git(h.api, 'checkout', '-q', '-b', 'feat/other-stream', 'develop');
  writeFiles(h.api, { 'src/modules/other/other.ts': 'export const o = 1;\n' });
  git(h.api, 'add', 'src/modules/other/other.ts');
  git(h.api, 'commit', '-q', '-m', 'feat: other stream commit');
  git(h.api, 'checkout', '-q', 'develop');

  writeFiles(h.home, {
    'workflow/streams/import.conf': '# repo   nhánh làm việc\napi   fix/import-errors\n',
    'workflow/streams/other.conf': 'api   feat/other-stream\n',
  });

  // Worktree tách từ nhánh làm việc của luồng import, chỉ sửa src/modules/auth/index.ts
  const wtStream = path.join(h.home, '.worktrees', 'F-010-T-01');
  git(h.api, 'worktree', 'add', '-q', wtStream, '-b', 'feature/import-t01', 'fix/import-errors');
  writeFiles(wtStream, { 'src/modules/auth/index.ts': 'export const auth = 2;\n' });
  git(wtStream, 'add', 'src/modules/auth/index.ts');
  git(wtStream, 'commit', '-q', '-m', 'feat: update auth index');

  // Worktree tách trực tiếp từ nhánh chính develop của repos.conf
  const wtBase = path.join(h.home, '.worktrees', 'F-011-T-01');
  git(h.api, 'worktree', 'add', '-q', wtBase, '-b', 'feature/billing-t01', 'develop');
  writeFiles(wtBase, { 'src/modules/billing/index.ts': 'export const billing = 1;\n' });
  git(wtBase, 'add', 'src/modules/billing/index.ts');
  git(wtBase, 'commit', '-q', '-m', 'feat: add billing index');

  const fixture = path.join(h.base, 'home-cov.txt');
  fs.writeFileSync(fixture, `Test Suites: 2 passed, 2 total
Tests:       4 passed, 4 total
Snapshots:   0 total
Time:        0.8 s
----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|-------------------
All files             |   82.00 |       75 |     100 |   82.00 |
 src/modules/auth     |   95.00 |       90 |     100 |   95.00 |
  index.ts            |   95.00 |       90 |     100 |   95.00 | 7
 src/modules/billing  |   88.00 |       80 |     100 |   88.00 |
  index.ts            |   88.00 |       80 |     100 |   88.00 | 9
 src/modules/orders   |   33.00 |       20 |      50 |   33.00 |
  index.ts            |   33.00 |       20 |      50 |   33.00 | 1-5
 src/modules/stream   |   77.00 |       70 |     100 |   77.00 |
  from-stream.ts      |   77.00 |       70 |     100 |   77.00 | 2
----------------------|---------|----------|---------|---------|-------------------
`);
  writeFiles(h.home, {
    'workflow/stack/api.sh': `UNIT_REPO=api\nUNIT_KIND=web-service\nstack_test() { cat ${JSON.stringify(fixture)}; }\n`,
  });

  // Ca 1: worktree của luồng import -> chỉ giữ auth/index.ts (95.00), bỏ from-stream.ts và các index.ts khác
  const rStream = run('sh', [h.runSh, 'test', wtStream, 'api'], { cwd: h.home });
  assert.equal(rStream.status, 0, rStream.stderr);
  assert.match(rStream.stdout, /^exit code: 0$/m);
  assert.match(rStream.stdout, /^All files\s+\|/m);
  assert.match(rStream.stdout, /index\.ts\s+\|\s+95\.00/, 'giữ đúng src/modules/auth/index.ts');
  assert.doesNotMatch(rStream.stdout, /33\.00|88\.00/, 'không khớp nhầm orders/index.ts hay billing/index.ts');
  assert.doesNotMatch(rStream.stdout, /from-stream\.ts/, 'so với WORK_BRANCH fix/import-errors nên không lấy file đã có trên luồng');
  const logStream = logPathOf(rStream.stdout);
  assert.equal(path.dirname(logStream), path.join(wtStream, '.run-logs'));
  assert.equal(git(wtStream, 'status', '--porcelain', '--untracked-files=all'), '', '.run-logs/ được loại trừ trong repo con');

  // Ca 2: worktree tách từ develop (repos.conf) -> chỉ giữ billing/index.ts (88.00), không nhầm sang auth hay orders
  const rBase = run('sh', [h.runSh, 'test', wtBase, 'api'], { cwd: h.home });
  assert.equal(rBase.status, 0, rBase.stderr);
  assert.match(rBase.stdout, /index\.ts\s+\|\s+88\.00/, 'giữ đúng src/modules/billing/index.ts');
  assert.doesNotMatch(rBase.stdout, /95\.00|33\.00|from-stream\.ts/);
});
