'use strict';

// Kiểm động từ `run.sh suite` và trình chạy workflow/suite.mjs: dự án tạm cài kit thật, server HTTP giả trên localhost
// ở cổng của slot 0. Server chạy trong tiến trình test nên lệnh con phải chạy bất đồng bộ (spawnSync chặn vòng sự kiện).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');
const net = require('node:net');

const KIT_DIR = path.resolve(__dirname, '..');
const EXIT_FAILED = 1;
const EXIT_CONFIG = 2;
const AUTH_TOKEN = 'Bearer thu-nghiem';

function runSync(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function runAsync(cmd, args, opts = {}) {
  return new Promise(resolve => {
    cp.execFile(cmd, args, { encoding: 'utf8', ...opts }, (error, stdout, stderr) => {
      resolve({ status: error ? error.code : 0, stdout, stderr });
    });
  });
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

// Server giả: /api/v1/login trả token, /api/v1/items cần token, /api/v1/old trả 410 (luồng cũ đã đổi).
function startServer(port) {
  const server = http.createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/api/v1/login' && req.method === 'POST') return send(200, { data: { token: 'thu-nghiem' } });
    if (req.url.startsWith('/api/v1/items')) {
      if (req.headers.authorization !== AUTH_TOKEN) return send(401, { message: 'unauthorized' });
      return send(200, { data: [{ id: 1 }], query: req.url });
    }
    if (req.url === '/api/v1/old') return send(410, { message: 'gone' });
    return send(404, { message: 'not found' });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

const CLIENT = `export const basePath = '/api/v1';
export async function headers({ api }) {
  const login = await api.post('/login', {});
  return { Authorization: 'Bearer ' + login.data.token };
}
`;

const SHARED_CASES = `export default [
  { code: 'ITEMS-LIST-01', criteria: 'A-01', title: 'danh sách có token', async run(t) {
      const items = t.expectOk(await t.api.get('/items', { page: 1, tags: ['a', 'b'] }));
      t.equal(items.length, 1, 'số dòng');
  } },
  { code: 'ITEMS-AUTH-01', criteria: 'A-02', title: 'không token trả 401', async run(t) {
      t.expectStatus(await t.api.withHeaders({ Authorization: null }).get('/items'), 401);
  } },
  { code: 'OLD-01', title: 'luồng cũ trả 200', async run(t) {
      t.expectStatus(await t.api.get('/old'), 200);
  } },
];
`;

// Tính năng đổi luồng cũ: viết lại ca OLD-01 cùng code ở thư mục tính năng.
const FEATURE_CASES = `export default [
  { code: 'OLD-01', title: 'luồng cũ nay trả 410', async run(t) {
      t.expectStatus(await t.api.get('/old'), 410);
  } },
];
`;

async function createProject(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-suite-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(repo);
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.email', 'test@example.com'], ['config', 'user.name', 'Test']]) {
    assert.equal(runSync('git', ['-C', repo, ...args]).status, 0);
  }
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  assert.equal(runSync('git', ['-C', repo, 'add', 'README.md']).status, 0);
  assert.equal(runSync('git', ['-C', repo, 'commit', '-q', '-m', 'init']).status, 0);
  const inst = runSync('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);

  const port = await freePort();
  writeFiles(repo, {
    'workflow/stack/_slots.sh': `BASE_PORT=${port}\nSLOT_STRIDE=10\n`,
    'workflow/stack/api.sh': 'UNIT_KIND=web-service\nstack_test() { :; }\n',
  });
  const runSh = path.join(repo, 'workflow', 'run.sh');
  const suite = (...args) => runAsync('sh', [runSh, 'suite', repo, 'api', ...args], { cwd: repo });
  return { repo, port, runSh, suite };
}

async function withServer(t, port) {
  const server = await startServer(port);
  t.after(() => new Promise(resolve => server.close(resolve)));
}

test('suite: cần slot trước, đối số sai thì mã 2', async t => {
  const { repo, runSh, suite } = await createProject(t);
  const noSlot = await suite();
  assert.equal(noSlot.status, EXIT_CONFIG);
  assert.match(noSlot.stderr, /suite cần slot/);

  assert.equal(runSync('sh', [runSh, 'slot', repo, 'api', '0'], { cwd: repo }).status, 0);
  for (const bad of [['F-01x'], ['có dấu cách'], ['A-01', 'B-02'], ['F-1', 'F-2'], ['F-1', 'x', 'y']]) {
    const r = await suite(...bad);
    assert.equal(r.status, EXIT_CONFIG, `đối số ${bad.join(' ')} phải bị từ chối`);
  }
});

test('suite: server chưa chạy hay chưa có ca thì mã 2', async t => {
  const { repo, port, runSh, suite } = await createProject(t);
  assert.equal(runSync('sh', [runSh, 'slot', repo, 'api', '0'], { cwd: repo }).status, 0);

  const noCases = await suite();
  assert.equal(noCases.status, EXIT_CONFIG);
  assert.match(noCases.stderr, /không có ca nào/);

  writeFiles(repo, { 'workflow/suites/api/items.mjs': SHARED_CASES });
  const down = await suite();
  assert.equal(down.status, EXIT_CONFIG);
  assert.match(down.stderr, new RegExp(`không kết nối được http://127.0.0.1:${port}`));
});

test('suite: bộ chung dùng _client.mjs, in ngắn ca trượt và bảng tiêu chí, mã 1 khi có ca trượt', async t => {
  const { repo, port, runSh, suite } = await createProject(t);
  assert.equal(runSync('sh', [runSh, 'slot', repo, 'api', '0'], { cwd: repo }).status, 0);
  writeFiles(repo, { 'workflow/suites/api/_client.mjs': CLIENT, 'workflow/suites/api/items.mjs': SHARED_CASES });
  await withServer(t, port);

  const r = await suite();
  assert.equal(r.status, EXIT_FAILED, r.stderr);
  assert.match(r.stdout, /FAIL\s+items OLD-01 luồng cũ trả 200/);
  assert.doesNotMatch(r.stdout, /ITEMS-LIST-01/, 'ca đạt không in từng dòng (đỡ token)');
  assert.match(r.stdout, /A-01 \| 1\/1 \| đạt/);
  assert.match(r.stdout, /A-02 \| 1\/1 \| đạt/);
  assert.match(r.stdout, /passed=2 failed=1 setup_errors=0 skipped=0/);
});

test('suite: ca của tính năng trùng code thay ca của bộ chung; lọc theo tiêu chí', async t => {
  const { repo, port, runSh, suite } = await createProject(t);
  assert.equal(runSync('sh', [runSh, 'slot', repo, 'api', '0'], { cwd: repo }).status, 0);
  writeFiles(repo, {
    'workflow/suites/api/_client.mjs': CLIENT,
    'workflow/suites/api/items.mjs': SHARED_CASES,
    'workflow/F-007-doi-luong/suite/api/old.mjs': FEATURE_CASES,
  });
  await withServer(t, port);

  const withFeature = await suite('F-007');
  assert.equal(withFeature.status, 0, withFeature.stdout + withFeature.stderr);
  assert.match(withFeature.stdout, /passed=3 failed=0/);

  const filtered = await suite('F-007', 'A-02');
  assert.equal(filtered.status, 0);
  assert.match(filtered.stdout, /ca=1 /);

  const unknownFeature = await suite('F-999');
  assert.equal(unknownFeature.status, EXIT_CONFIG);
  assert.match(unknownFeature.stderr, /không có thư mục tính năng F-999/);
});

test('suite: chặn gọi ra ngoài server của slot, lỗi dựng dữ liệu ra SETUP, dọn chạy cả khi ca trượt', async t => {
  const { repo, port, runSh, suite } = await createProject(t);
  assert.equal(runSync('sh', [runSh, 'slot', repo, 'api', '0'], { cwd: repo }).status, 0);
  const marker = path.join(repo, 'cleanup-ran');
  writeFiles(repo, {
    'workflow/suites/api/_client.mjs': CLIENT,
    'workflow/suites/api/guard.mjs': `import fs from 'node:fs';
export default [
  { code: 'OUT-01', title: 'gọi URL ngoài', async run(t) { await t.api.get('http://example.com/x'); } },
  { code: 'OUT-02', title: 'gọi //host', async run(t) { await t.api.get('//example.com/x'); } },
  { code: 'SETUP-01', title: 'dựng dữ liệu hỏng', async run(t) { t.need(await t.api.get('/missing'), 'dựng'); } },
  { code: 'CLEAN-01', title: 'dọn khi trượt', async run(t) {
      t.cleanup(() => fs.writeFileSync(${JSON.stringify(marker)}, 'x'));
      t.check(false, 'cố ý trượt');
  } },
];
`,
  });
  await withServer(t, port);

  const r = await suite();
  assert.equal(r.status, EXIT_FAILED);
  assert.match(r.stdout, /FAIL\s+guard OUT-01[\s\S]*phải bắt đầu bằng "\/"/);
  assert.match(r.stdout, /FAIL\s+guard OUT-02/);
  assert.match(r.stdout, /SETUP\s+guard SETUP-01/);
  assert.ok(fs.existsSync(marker), 'hàm dọn phải chạy dù ca trượt');
});
