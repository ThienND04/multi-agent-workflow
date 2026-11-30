'use strict';
// Cảnh văn phòng của monitor: mốc thời gian trong state (đồng hồ chờ), mùa lễ, quy ước dòng .now theo từng dãy bàn,
// ăn mừng việc vừa xong. Phần giao diện nạp nguyên script trình duyệt (monitor-ui/js/NN-*.js theo thứ tự tên, như máy
// chủ ghép /ui/app.js) vào vm với DOM giả, rồi gọi thẳng các hàm thuần.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const vm = require('node:vm');

const KIT_DIR = path.resolve(__dirname, '..');
const UI_JS_DIR = path.join(KIT_DIR, 'workflow', 'monitor-ui', 'js');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(err => (err ? reject(err) : resolve(p)));
    });
  });
}

function httpGet(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: raw }));
    }).on('error', reject);
  });
}

async function startDemo(t) {
  const port = await freePort();
  // cwd là thư mục tạm ngoài git: --demo tự dựng dữ liệu giả trong thư mục tạm riêng, không đụng repo này
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-scene-'));
  const mon = cp.spawn('node', [path.join(KIT_DIR, 'workflow', 'monitor.js'), '--demo', '--port', String(port)], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} fs.rmSync(cwd, { recursive: true, force: true }); });
  for (let i = 0; i < 50; i++) {
    try { const r = await httpGet(port, '/api/state'); if (r.status === 200) return port; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('monitor --demo không mở cổng');
}

// Nạp script trình duyệt vào vm. DOM giả đủ cho phần chạy lúc nạp (gắn sự kiện, tạo phần tử); hẹn giờ không chạy.
function loadUi(search = '') {
  const files = fs.readdirSync(UI_JS_DIR).filter(n => /^\d\d-[a-z-]+\.js$/.test(n)).sort();
  const src = files.map(f => fs.readFileSync(path.join(UI_JS_DIR, f), 'utf8')).join('\n');
  const el = () => ({ addEventListener() {}, setAttribute() {}, appendChild() {}, append() {}, replaceChildren() {}, remove() {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, style: {}, dataset: {}, querySelector: () => null, querySelectorAll: () => [] });
  const ctx = {
    window: { addEventListener() {} },
    document: { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElementNS: el, createElement: el, body: el(), documentElement: el(), hidden: false },
    console, navigator: {}, location: { search, hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    setInterval() {}, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, performance: { now: () => 0 },
    fetch: () => new Promise(() => {}), localStorage: { getItem: () => null, setItem() {} }, EventSource: function () { return el(); },
    URLSearchParams, URL, UI_TOKEN: 'x',
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'app.js' });
  // Hằng, hàm khai báo ở tầng trên cùng của script dùng được trong các lần chạy sau cùng ngữ cảnh
  return code => vm.runInContext(code, ctx);
}

test('monitor --demo: việc có mốc "at" (lần sửa file), Master có nowAt; /ui/app.js biên dịch được', async t => {
  const port = await startDemo(t);
  const state = JSON.parse((await httpGet(port, '/api/state')).body);
  const items = state.features.flatMap(f => f.items);
  assert.ok(items.length > 0, 'dữ liệu xem thử phải có việc');
  for (const it of items) assert.ok(typeof it.at === 'number' && it.at > 0, it.path + ' phải có at là số ms > 0');
  assert.ok(state.owner.length > 0 && state.owner.every(o => typeof o.at === 'number' && o.at > 0), 'việc chờ chủ dự án mang theo at');
  const masters = state.agents.filter(a => a.role === 'master' && a.now);
  assert.ok(masters.length > 0 && masters.every(a => typeof a.nowAt === 'number' && a.nowAt > 0), 'Master có .now thì có nowAt');
  const js = await httpGet(port, '/ui/app.js');
  assert.equal(js.status, 200);
  assert.doesNotThrow(() => new vm.Script(js.body), 'script trình duyệt phải biên dịch được');
});

test('seasonOf: Noel cả tháng 12, Tết từ 10 ngày trước tới 7 ngày sau mùng 1, ép mùa bằng ?mua=', () => {
  const run = loadUi();
  const season = (y, m, d, force) => run('seasonOf(new Date(' + y + ',' + (m - 1) + ',' + d + ')' + (force ? ',' + JSON.stringify(force) : '') + ')');
  assert.equal(season(2026, 12, 1), 'noel');
  assert.equal(season(2026, 12, 31), 'noel');
  assert.equal(season(2026, 11, 30), '');
  // Tết 2027: 6/2. Biên đúng 10 ngày trước, 7 ngày sau
  assert.equal(season(2027, 1, 26), '');
  assert.equal(season(2027, 1, 27), 'tet');
  assert.equal(season(2027, 2, 6), 'tet');
  assert.equal(season(2027, 2, 13), 'tet');
  assert.equal(season(2027, 2, 14), '');
  // Tết 2028 sớm (26/1): mùa Tết bắt đầu từ 16/1
  assert.equal(season(2028, 1, 16), 'tet');
  assert.equal(season(2028, 1, 15), '');
  // năm ngoài bảng ngày Tết: không đoán
  assert.equal(season(2033, 1, 31), '');
  assert.equal(season(2026, 6, 1, 'tet'), 'tet');
  assert.equal(season(2026, 12, 1, 'khong'), '');
  // ?mua=… trên địa chỉ trang; giá trị lạ bị bỏ qua
  assert.equal(loadUi('?mua=tet')('FORCE_SEASON'), 'tet');
  assert.equal(loadUi('?mua=abc')('FORCE_SEASON'), null);
  assert.equal(loadUi('?gio=21')('dayPhase()'), 'night');
  assert.equal(loadUi('?gio=6')('dayPhase()'), 'dawn');
});

test('dòng .now nhiều đoạn: mỗi dãy bàn chỉ hiện đoạn của nó; "chờ…", "duyệt" là chờ bạn; "Rảnh"/"Xong" là rảnh', () => {
  const run = loadUi();
  const st = (now, dir, extra) => JSON.parse(run('JSON.stringify(stateOf(' + JSON.stringify({ id: 'master-01', role: 'master', pending: [], now, nowWait: false, ...extra }) + ',' + JSON.stringify(dir) + '))'));
  const now = 'Đang làm F-002 code T-01; F-001 chờ cho push';
  const f1 = st(now, 'F-001-otp'), f2 = st(now, 'F-002-csv');
  assert.equal(f1.txt, '!');
  assert.equal(f1.label, 'F-001 chờ cho push');
  assert.equal(f2.kind, 'run');
  assert.equal(f2.label, 'Đang làm F-002 code T-01');
  assert.equal(st('Đang code F-003; F-004 Đại ca duyệt SPEC', 'F-004-x').txt, '!');
  assert.equal(st('Đang code F-003; F-004 đã duyệt SPEC, chia việc', 'F-004-x').kind, 'run');
  // dòng một đoạn: như trước (cả dòng ở dãy có mã của nó)
  const one = st('Đang làm rõ F-005 xuất CSV', 'F-005-csv');
  assert.equal(one.kind, 'run');
  assert.equal(one.label, 'Đang làm rõ F-005 xuất CSV');
  // "Chờ bạn:" đầu dòng (máy chủ đặt nowWait) vẫn là chờ bạn ở đoạn đầu
  assert.equal(st('Chờ bạn: nghiệm thu F-006; F-007 đang code', 'F-006-a', { nowWait: true }).txt, '!');
  assert.equal(st('Chờ bạn: nghiệm thu F-006; F-007 đang code', 'F-007-b', { nowWait: true }).kind, 'run');
  // Rảnh / Xong: gật gù, không vào khối "Làm trực tiếp"
  assert.equal(st('Xong F-008, đã gộp', 'F-008-a').txt, 'z');
  assert.equal(run('masterBusy(' + JSON.stringify({ role: 'master', now: 'Rảnh, chờ việc mới' }) + ')'), false);
  assert.equal(run('masterBusy(' + JSON.stringify({ role: 'master', now: 'Xong làn trực tiếp: sửa nút Lưu' }) + ')'), false);
  assert.equal(run('masterBusy(' + JSON.stringify({ role: 'master', now: 'Sửa nút Lưu (làn trực tiếp)' }) + ')'), true);
  assert.equal(run('masterBusy(' + JSON.stringify({ role: 'master', now: 'Xongxuôi mới nói' }) + ')'), true, '"Xong" phải là một từ riêng');
});

test('finishedNow: lần vẽ đầu không ăn mừng; việc sang verified và tính năng sang done được gom một lần', () => {
  const run = loadUi();
  run(`var mk=(fst,tst)=>({dir:'F-001-a',id:'F-001',status:fst,members:['master-01','coder-01'],master:'master-01',
    items:[{kind:'tasks',path:'F-001-a/tasks/T-01.md',id:'T-01',status:tst,assignee:'coder-01'},{kind:'spec',path:'F-001-a/SPEC.md',status:fst}]});
    var shown=new Set(['F-001-a']);`);
  const fin = code => JSON.parse(run('(()=>{const r=finishedNow(' + code + ',shown);return JSON.stringify({f:r.feats.map(f=>f.id),t:r.tasks.map(x=>x.it.id)})})()'));
  assert.deepEqual(fin("[mk('in_dev','verified')]"), { f: [], t: [] }, 'mở trang không ăn mừng việc đã xong từ trước');
  assert.deepEqual(fin("[mk('in_dev','verified')]"), { f: [], t: [] });
  assert.deepEqual(fin("[mk('in_dev','in_test')]"), { f: [], t: [] }, 'mở lại việc không phải ăn mừng');
  assert.deepEqual(fin("[mk('in_dev','verified')]"), { f: [], t: ['T-01'] });
  // tính năng xong cùng lúc việc cuối đạt: chỉ một lần ăn mừng lớn
  run("finishedNow([mk('in_test','in_test')],shown)");
  assert.deepEqual(fin("[mk('done','done')]"), { f: ['F-001'], t: [] });
  // đang bị bộ lọc ẩn: vẫn theo dõi trạng thái nhưng không ăn mừng (đổi bộ lọc không ăn mừng việc xong từ lâu)
  run("finishedNow([mk('in_test','in_test')],shown)");
  const hidden = JSON.parse(run("(()=>{const r=finishedNow([mk('done','done')],new Set());return JSON.stringify({f:r.feats.length,t:r.tasks.length})})()"));
  assert.deepEqual(hidden, { f: 0, t: 0 });
  assert.deepEqual(fin("[mk('done','done')]"), { f: [], t: [] }, 'hiện lại sau khi lọc: trạng thái đã ghi nhận, không ăn mừng muộn');
});

test('đồng hồ chờ: chữ ngắn và mức màu theo thời gian chờ', () => {
  const run = loadUi();
  const MIN = 60e3;
  assert.equal(run('waitClockText(' + 30e3 + ')'), 'mới');
  assert.equal(run('waitClockText(' + 47 * MIN + ')'), '47 phút');
  assert.equal(run('waitClockText(' + 125 * MIN + ')'), '2g05');
  assert.equal(run('waitClockText(' + 120 * MIN + ')'), '2g');
  assert.equal(run('waitClockText(' + 50 * 60 * MIN + ')'), '2 ngày');
  assert.equal(run('waitClockLevel(' + 10 * MIN + ')'), 'run');
  assert.equal(run('waitClockLevel(' + 60 * MIN + ')'), 'wait');
  assert.equal(run('waitClockLevel(' + 3 * 60 * MIN + ')'), 'bad');
  assert.equal(run('waitClockLong(' + 125 * MIN + ')'), 'đã chờ bạn 2 giờ 5 phút');
});
