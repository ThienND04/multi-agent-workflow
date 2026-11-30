'use strict';
// Bố cục văn phòng theo bề rộng cửa sổ và phòng chờ (03-office.js): xếp kệ các khối, số bàn mỗi hàng, bề rộng cảnh và các
// lối đi phụ thuộc, chia người rảnh vào cây nước và phòng chờ, việc của người ngồi phòng chờ. Nạp nguyên script trình duyệt
// (monitor-ui/js/NN-*.js theo thứ tự tên, như máy chủ ghép /ui/app.js) vào vm với DOM giả rồi gọi thẳng các hàm thuần.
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

// Nạp script trình duyệt vào vm (như monitor-scene.test.js): DOM giả đủ cho phần chạy lúc nạp, hẹn giờ không chạy
function loadUi() {
  const files = fs.readdirSync(UI_JS_DIR).filter(n => /^\d\d-[a-z-]+\.js$/.test(n)).sort();
  const src = files.map(f => fs.readFileSync(path.join(UI_JS_DIR, f), 'utf8')).join('\n');
  const el = () => ({ addEventListener() {}, setAttribute() {}, appendChild() {}, append() {}, replaceChildren() {}, remove() {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, style: {}, dataset: {}, querySelector: () => null, querySelectorAll: () => [] });
  const ctx = {
    window: { addEventListener() {} },
    document: { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElementNS: el, createElement: el, body: el(), documentElement: el(), hidden: false },
    console, navigator: {}, location: { search: '', hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    setInterval() {}, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, performance: { now: () => 0 },
    fetch: () => new Promise(() => {}), localStorage: { getItem: () => null, setItem() {} }, EventSource: function () { return el(); },
    URLSearchParams, URL, UI_TOKEN: 'x',
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'app.js' });
  return code => vm.runInContext(code, ctx);
}

test('monitor --demo: /ui/app.js (có bố cục mới và phòng chờ) biên dịch được', async t => {
  const port = await freePort();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-layout-'));
  const mon = cp.spawn('node', [path.join(KIT_DIR, 'workflow', 'monitor.js'), '--demo', '--port', String(port)], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} fs.rmSync(cwd, { recursive: true, force: true }); });
  let js = null;
  for (let i = 0; i < 50 && !js; i++) {
    try { const r = await httpGet(port, '/ui/app.js'); if (r.status === 200) js = r.body; } catch {}
    if (!js) await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(js, 'monitor --demo phải phục vụ /ui/app.js');
  assert.doesNotThrow(() => new vm.Script(js), 'script trình duyệt phải biên dịch được');
  assert.match(js, /function packRows\(/);
  assert.match(js, /function seatPlan\(/);
});

test('packRows: xếp kệ theo bề rộng thật, khối nhỏ đứng cạnh nhau, phần thừa chia đều trừ hàng chỉ có một khối gọn', () => {
  const run = loadUi();
  const pack = (items, room) => JSON.parse(run('JSON.stringify(packRows(' + JSON.stringify(items) + ',' + room + ',4))'));
  // như cảnh cũ 720: hai khối gọn vừa khít một hàng; khối lớn đứng một mình thì rộng hết hàng
  assert.deepEqual(pack([{ w: 306, compact: true }, { w: 306, compact: true }], 616),
    [{ cells: [{ i: 0, x: 0, w: 306 }, { i: 1, x: 310, w: 306 }] }]);
  assert.deepEqual(pack([{ w: 600, compact: false }], 616), [{ cells: [{ i: 0, x: 0, w: 616 }] }]);
  // khối gọn lẻ giữ bề rộng thật
  assert.deepEqual(pack([{ w: 306, compact: true }], 616), [{ cells: [{ i: 0, x: 0, w: 306 }] }]);
  // vừa hàng đầu tiên còn chỗ (first-fit): khối gọn thứ ba lấp chỗ trống của hàng một, khối lớn xuống hàng hai
  const r = pack([{ w: 306, compact: true }, { w: 600, compact: false }, { w: 306, compact: true }], 616);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].cells.map(c => c.i), [0, 2]);
  assert.deepEqual(r[1].cells.map(c => c.i), [1]);
  // cảnh rộng: khối 3 người (404) và khối gọn chung một hàng, phần thừa chia đều
  const wide = pack([{ w: 404, compact: false }, { w: 306, compact: true }], 900);
  assert.equal(wide.length, 1);
  const [a, b] = wide[0].cells;
  assert.equal(a.w + 4 + b.w, 900);
  assert.equal(b.x, a.x + a.w + 4);
  // khối rộng hơn cả hàng (không xảy ra vì PER_ROW tính theo hàng) vẫn bị cắt cho vừa, không tràn
  assert.deepEqual(pack([{ w: 700, compact: false }], 616), [{ cells: [{ i: 0, x: 0, w: 616 }] }]);
  assert.deepEqual(pack([], 616), []);
});

test('bề rộng khối, số bàn mỗi hàng và sceneLayout: cảnh rộng ra thì dãy bàn dài ra, các lối dời theo', () => {
  const run = loadUi();
  assert.equal(run('blockWidth(0)'), 306);
  assert.equal(run('blockWidth(2)'), 306);
  assert.equal(run('blockWidth(5)'), 600);
  assert.equal(run('seatsPerRow(616)'), 5, 'cảnh 720 như cũ: 5 bàn một hàng');
  assert.equal(run('seatsPerRow(844)'), 7);
  assert.equal(run('seatsPerRow(100)'), 1, 'không bao giờ dưới 1');
  // cảnh hẹp: không nhỏ hơn W_MIN, phòng chờ dùng góc nghỉ dưới cùng, lối trái các dãy bàn là XL
  const narrow = JSON.parse(run('sceneLayout(500);JSON.stringify({W,LX,BR,AX,OWNER_X,PER_ROW,WR_ON,XR,XIN,XL,BASE_END,FM_AISLE_L,FM_AISLE_R,FETCH_FROM_X,plant:FUN_POI.plant.seats[0]})'));
  assert.equal(narrow.W, 720);
  assert.equal(narrow.WR_ON, false);
  assert.equal(narrow.LX, 24);
  assert.equal(narrow.PER_ROW, 5);
  assert.equal(narrow.XIN, narrow.XL);
  assert.equal(narrow.FM_AISLE_L, 12);
  assert.equal(narrow.plant, 598, 'cảnh 720: điểm đến không dời');
  // cảnh rộng: W bội số 4 (lưới lối chó mèo), phòng chờ cột trái, lối dọc trong ở giữa phòng chờ và dãy bàn
  const wide = JSON.parse(run('sceneLayout(1110);JSON.stringify({W,LX,BR,AX,OWNER_X,PER_ROW,WR_ON,XR,XIN,BASE_END,FM_AISLE_L,FM_AISLE_R,FETCH_FROM_X,plant:FUN_POI.plant.seats[0],vend:FUN_POI.vending.seats[0]})'));
  assert.equal(wide.W % 4, 0);
  assert.equal(wide.WR_ON, true);
  assert.equal(wide.AX, wide.W - 68);
  assert.equal(wide.OWNER_X, wide.AX + 24);
  assert.equal(wide.XR, wide.OWNER_X);
  assert.equal(wide.XR % 4, 0, 'lối dọc phải trên lưới 4 đơn vị');
  assert.equal(wide.FM_AISLE_R, wide.OWNER_X);
  assert.equal(wide.FETCH_FROM_X, wide.OWNER_X - 10);
  assert.equal(wide.XIN, wide.LX - 12);
  assert.equal(wide.FM_AISLE_L, wide.XIN);
  assert.ok(wide.PER_ROW > 5);
  assert.equal(wide.plant, 598 + wide.W - 720);
  assert.equal(wide.vend, 558 + wide.W - 720);
  // tường thêm ra được lấp bằng đồ có sẵn; không có chỗ thì không vẽ gì
  assert.equal(run('wallFill(516,516,false,false)'), '');
  assert.ok(run('wallFill(516,900,false,false)').length > 0);
});

test('seatPlan: Master rảnh thật vào phòng chờ trước, người thừa ở cây nước vào phòng chờ, hết chỗ thì ghi tên dưới cảnh', () => {
  const run = loadUi();
  const plan = (ids, masters, coolerMax, cap) => JSON.parse(run('(()=>{const ms=new Set(' + JSON.stringify(masters) + ');const p=seatPlan('
    + JSON.stringify(ids.map(id => ({ id }))) + ',a=>ms.has(a.id),' + coolerMax + ',' + cap + ');'
    + 'return JSON.stringify({c:p.cooler.map(a=>a.id),l:p.lounge.map(a=>a.id),h:p.hidden.map(a=>a.id)})})()'));
  // ai thừa (theo thứ tự ưu tiên) vào phòng chờ; Master rảnh không đứng cây nước
  assert.deepEqual(plan(['m1', 'a', 'b', 'c', 'd'], ['m1'], 2, 10), { c: ['a', 'b'], l: ['m1', 'c', 'd'], h: [] });
  // phòng chờ hết chỗ: Master được ngồi trước, người còn lại ghi tên dưới cảnh
  assert.deepEqual(plan(['a', 'b', 'c', 'd', 'm1'], ['m1'], 2, 2), { c: ['a', 'b'], l: ['m1', 'c'], h: ['d'] });
  // không có phòng chờ mà cây nước còn chỗ: Master đứng cây nước, không bị giấu
  assert.deepEqual(plan(['m1', 'a'], ['m1'], 5, 0), { c: ['a', 'm1'], l: [], h: [] });
  assert.deepEqual(plan([], [], 5, 3), { c: [], l: [], h: [] });
});

test('loungeActivity: cố định theo ID, người còn việc không bao giờ ngủ gật; chỗ ngồi phòng chờ theo bố cục', () => {
  const run = loadUi();
  const ids = Array.from({ length: 40 }, (_, i) => 'coder-' + String(i).padStart(2, '0'));
  const acts = JSON.parse(run('JSON.stringify(' + JSON.stringify(ids) + '.map(id=>[loungeActivity(id,false),loungeActivity(id,false),loungeActivity(id,true)]))'));
  acts.forEach(([a, b, busy], i) => {
    assert.equal(a, b, ids[i] + ': cùng ID cùng việc');
    assert.ok(['cup', 'book', 'phone', 'nap'].includes(a));
    assert.notEqual(busy, 'nap', ids[i] + ': còn việc thì không ngủ gật');
  });
  assert.ok(acts.some(([a]) => a === 'nap'), 'có người rảnh ngủ gật');
  assert.ok(new Set(acts.map(([a]) => a)).size === 4, 'đủ bốn việc');
  // cột trái: hai chỗ mỗi sofa, hàng sau cách hàng trước WR_PITCH; góc nghỉ dưới cùng: đúng chỗ sofa, ghế lười của FUN_POI
  const col = JSON.parse(run('sceneLayout(1110);JSON.stringify([0,1,2].map(k=>loungeSeatAt(k,600)))'));
  assert.equal(col[0].y, col[1].y);
  assert.notEqual(col[0].x, col[1].x);
  assert.equal(col[2].x, col[0].x);
  assert.equal(col[2].y - col[0].y, run('WR_PITCH'));
  assert.ok(col.every(s => s.x > run('WR_X0') && s.x < run('WR_X0+WR_W')), 'chỗ ngồi nằm trong cột phòng chờ');
  const bottom = JSON.parse(run('sceneLayout(500);JSON.stringify([0,1,2].map(k=>loungeSeatAt(k,600)))'));
  assert.deepEqual(bottom.map(s => s.x), [76, 120, 290]);
  assert.ok(bottom.every(s => s.y === 600 - 40), 'đầu người ngồi ngang FUN.loungeY (laneB - 40)');
});
