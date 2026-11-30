'use strict';
// Phần vui của cảnh văn phòng (07-widgets.js, 07-toys.js, mũ Noel ở 02-style-hair.js): script trình duyệt biên dịch được,
// các hàm thuần (vòng thời tiết, biển đếm số lần đuổi trộm theo ngày, luật mũ Noel) và các đồ vật bấm được đã đăng ký đủ.
// Nạp nguyên script trình duyệt (monitor-ui/js/NN-*.js theo thứ tự tên) vào vm với DOM giả, như monitor-scene.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KIT_DIR = path.resolve(__dirname, '..');
const UI_JS_DIR = path.join(KIT_DIR, 'workflow', 'monitor-ui', 'js');
const UI_FILE_RE = /^\d\d-[a-z-]+\.js$/;

function uiSource() {
  const files = fs.readdirSync(UI_JS_DIR).filter(n => UI_FILE_RE.test(n)).sort();
  return { files, src: files.map(f => fs.readFileSync(path.join(UI_JS_DIR, f), 'utf8')).join('\n') };
}

// DOM giả đủ cho phần chạy lúc nạp; hẹn giờ không chạy. store: nội dung localStorage giả (đọc, ghi được)
function loadUi(search = '', store = {}) {
  const el = () => ({ addEventListener() {}, setAttribute() {}, appendChild() {}, append() {}, replaceChildren() {}, remove() {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, style: {}, dataset: {}, querySelector: () => null, querySelectorAll: () => [] });
  const ctx = {
    window: { addEventListener() {} },
    document: { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElementNS: el, createElement: el, body: el(), documentElement: el(), hidden: false },
    console, navigator: {}, location: { search, hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    setInterval() {}, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, performance: { now: () => 0 },
    fetch: () => new Promise(() => {}), EventSource: function () { return el(); }, URLSearchParams, URL, UI_TOKEN: 'x',
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  };
  vm.createContext(ctx);
  vm.runInContext(uiSource().src, ctx, { filename: 'app.js' });
  const run = code => vm.runInContext(code, ctx);
  run.ctx = ctx;
  return run;
}
const json = (run, code) => JSON.parse(run('JSON.stringify(' + code + ')'));

test('script trình duyệt: các file mới đúng tên NN-*.js, ghép lại biên dịch được và nạp được', () => {
  const { files, src } = uiSource();
  assert.ok(files.includes('07-widgets.js') && files.includes('07-toys.js'), 'thiếu file đồ vật hay đồ chơi');
  assert.doesNotThrow(() => new vm.Script(src, { filename: 'app.js' }));
  assert.doesNotThrow(() => loadUi());
});

test('thời tiết cửa sổ: vòng tự động → mưa → tuyết → quang đãng, giá trị lạ về tự động, tự động theo mùa', () => {
  const run = loadUi();
  assert.deepEqual(json(run, "['auto','rain','snow','clear','auto'].map(wgNextWeather)"), ['rain', 'snow', 'clear', 'auto', 'rain']);
  assert.equal(run("wgNextWeather('hỏng')"), 'auto');
  assert.deepEqual(json(run, "[null,'','storm','rain','snow'].map(wgCleanWeather)"), ['auto', 'auto', 'auto', 'rain', 'snow']);
  // tự động: có tuyết khi là mùa Noel (như trước), không thì quang; còn lại theo lựa chọn
  assert.equal(run("wgEffectiveWeather('auto',true)"), 'snow');
  assert.equal(run("wgEffectiveWeather('auto',false)"), 'clear');
  assert.equal(run("wgEffectiveWeather('rain',true)"), 'rain');
  assert.equal(run("wgEffectiveWeather('clear',true)"), 'clear');
});

test('thời tiết: nhớ trong localStorage (giá trị hỏng bị bỏ qua), mưa chỉ vẽ khi chọn mưa', () => {
  assert.equal(loadUi('', { 'monitor.weather': 'rain' })('WG.weather'), 'rain');
  assert.equal(loadUi('', { 'monitor.weather': '<script>' })('WG.weather'), 'auto');
  const run = loadUi();
  assert.equal(run("wgRainFx(152,18,80,46,true,false)"), '', 'tự động ngày thường: không mưa');
  run("WG.weather='rain'");
  const rain = run('wgRainFx(152,18,80,46,true,false)');
  assert.match(rain, /class="rainf"/, 'mưa nhiều khung nối nhau khi được chuyển động');
  assert.doesNotMatch(run('wgRainFx(152,18,80,46,false,false)'), /rainf/, 'không chuyển động: chỉ một khung tĩnh');
  assert.equal(run('wgSnowy(false)'), false);
  run("WG.weather='snow'");
  assert.equal(run('wgSnowy(false)'), true);
  assert.equal(run('wgRainFx(152,18,80,46,true,true)'), '', 'chọn tuyết thì không mưa');
});

test('biển đếm đuổi trộm: đếm theo ngày, qua ngày về 0, dữ liệu hỏng thì coi như 0', () => {
  const run = loadUi();
  assert.equal(run('toyDayKey(new Date(2026,11,1))'), '2026-12-01');
  assert.equal(run('toyDayKey(new Date(2027,0,9))'), '2027-01-09');
  assert.equal(run("toyShooCount(null,'2026-12-01')"), 0);
  assert.equal(run("toyShooCount('rác','2026-12-01')"), 0);
  assert.equal(run("toyShooCount('{\"d\":\"2026-12-01\",\"n\":\"3\"}','2026-12-01')"), 0, 'n phải là số nguyên');
  let raw = run("toyShooBump(null,'2026-12-01')");
  assert.equal(run("toyShooCount(" + JSON.stringify(raw) + ",'2026-12-01')"), 1);
  raw = run("toyShooBump(" + JSON.stringify(raw) + ",'2026-12-01')");
  assert.equal(run("toyShooCount(" + JSON.stringify(raw) + ",'2026-12-01')"), 2);
  // sang ngày khác: số cũ không tính, lần đuổi đầu của ngày mới là 1
  assert.equal(run("toyShooCount(" + JSON.stringify(raw) + ",'2026-12-02')"), 0);
  const next = run("toyShooBump(" + JSON.stringify(raw) + ",'2026-12-02')");
  assert.equal(run("toyShooCount(" + JSON.stringify(next) + ",'2026-12-02')"), 1);
  // biển dưới đồng hồ: không vẽ khi 0, vẽ chữ kèm số khi có
  assert.equal(run('toySign(0)'), '');
  assert.match(run('toySign(3)'), /TRỘM ×3/);
});

test('tên trộm: khoảng chờ 5-10 phút (xem thử nhanh 20-30 giây), localStorage hỏng không làm vỡ', () => {
  const run = loadUi();
  assert.equal(run('toyThiefGap(0,false)'), 5 * 60 * 1000);
  assert.equal(run('toyThiefGap(0.999,false)') < 10 * 60 * 1000, true);
  assert.equal(run('toyThiefGap(0,true)'), 20000);
  assert.equal(run('toyThiefGap(0.5,true)'), 25000);
  assert.equal(loadUi('?trom=1')('TOY_FAST'), true);
  assert.equal(run('TOY_FAST'), false);
  // localStorage ném lỗi (chế độ riêng tư): vẫn đếm được 0 và không ném
  const broken = loadUi();
  broken("Object.defineProperty(globalThis,'localStorage',{get(){throw new Error('bị chặn')}})");
  assert.equal(broken('toyShooToday()'), 0);
  assert.doesNotThrow(() => broken('toyShooAdd()'));
});

test('mũ Noel: từ 20/12 hay ?mua=noel; ngoài tháng 12, Tết, ?mua=khong thì không; không nằm trong kho mũ ngẫu nhiên', () => {
  const run = loadUi();
  const on = (y, m, d, force) => run('santaHatOn(new Date(' + y + ',' + (m - 1) + ',' + d + ')' + (force ? ',' + JSON.stringify(force) : '') + ')');
  assert.equal(on(2026, 12, 19), false);
  assert.equal(on(2026, 12, 20), true);
  assert.equal(on(2026, 12, 31), true);
  assert.equal(on(2026, 11, 30), false);
  assert.equal(on(2027, 2, 6), false, 'Tết không đội mũ Noel');
  assert.equal(on(2026, 6, 1, 'noel'), true, '?mua=noel xem thử mọi ngày');
  assert.equal(on(2026, 12, 25, 'khong'), false);
  assert.equal(on(2026, 12, 25, 'tet'), false);
  // mũ Noel: lưới đủ 24 cột, có danh sách kiểu tóc cao không đội được, được đánh dấu theo mùa
  assert.equal(run('HATS.santa.seasonal'), true);
  assert.equal(run('HATS.santa.f.every(r=>r.length===24)'), true);
  assert.equal(run('HATS.santa.f.length'), run('HATS.santa.up+6'), 'hàng vành mũ kết thúc ở hàng 5 như các mũ khác');
  assert.equal(run("HATS.santa.no.includes('curly')&&HATS.santa.no.includes('bun')"), true);
  // không ai tự nhiên có mũ Noel riêng (look() bỏ mũ theo mùa), kiểu có sẵn không đổi
  assert.equal(run("Array.from({length:300},(_,i)=>look('agent-'+i).hat).includes('santa')"), false);
});

test('mũ Noel: người đội theo ?mua=noel (trừ kiểu tóc cao, tên trộm), hình khác hình thường, quản đốc không qua hatOf', () => {
  const noel = loadUi('?mua=noel'), plain = loadUi('?mua=khong');
  const hatName = (run, look) => run('(()=>{const h=hatOf(fullLook(' + JSON.stringify(look) + ')).hat;return h===HATS.santa?"santa":h?"other":"none"})()');
  assert.equal(hatName(noel, { style: 'short' }), 'santa');
  assert.equal(hatName(noel, { style: 'short', hat: 'beanie' }), 'santa', 'thay mũ riêng của họ');
  assert.equal(hatName(noel, { style: 'curly' }), 'none', 'tóc xù không đội được');
  assert.equal(hatName(noel, { style: 'short', noSanta: true }), 'none', 'tên trộm không đội');
  assert.equal(hatName(plain, { style: 'short' }), 'none');
  assert.equal(hatName(plain, { style: 'short', hat: 'beanie' }), 'other');
  const art = (run) => run("standFront(0,0,{key:'t1',style:'short'},'coder','#3f7ee0','')");
  assert.notEqual(art(noel), art(plain), 'có mũ thì hình khác');
  // cả nhìn sau lẫn khi ngồi cũng đội
  assert.notEqual(noel("standBack(0,0,{key:'t1',style:'short'},'coder','#3f7ee0')"), plain("standBack(0,0,{key:'t1',style:'short'},'coder','#3f7ee0')"));
  assert.notEqual(noel("sitBack(0,0,{key:'t1',style:'short'},'coder','#3f7ee0','type')"), plain("sitBack(0,0,{key:'t1',style:'short'},'coder','#3f7ee0','type')"));
  // quản đốc: đầu riêng, giống nhau cả hai mùa
  assert.equal(noel("foremanBody('stand')"), plain("foremanBody('stand')"));
});

test('đồ vật bấm được: đăng ký đủ việc, vùng bấm có role, tabindex, nhãn; trợ giúp liệt kê', () => {
  const run = loadUi();
  const acts = ['window', 'lamp', 'plant', 'poster', 'coffee', 'vending', 'bowl', 'cheese'];
  assert.deepEqual(json(run, 'Object.keys(THING_ACTS).sort()'), acts.slice().sort());
  assert.equal(run("Object.values(THING_ACTS).every(f=>typeof f==='function')"), true);
  const hits = run('wgHits()');
  for (const a of ['window', 'lamp', 'plant', 'poster', 'coffee', 'vending']) assert.match(hits, new RegExp('data-act="' + a + '"'), a);
  assert.equal((hits.match(/role="button" tabindex="0"/g) || []).length, 7, 'mỗi đồ vật (hai đèn) một vùng bấm bàn phím được');
  assert.match(hits, /aria-label="Cửa sổ: bấm để đổi thời tiết/);
  const helps = run('HELP_GROUPS.find(g=>g[0]==="Bấm vào đồ vật")[1].join("|")');
  for (const w of ['Cửa sổ', 'Đèn tường', 'Chậu cây', 'SHIP IT', 'Máy cà phê', 'Máy bán nước', 'Bát ăn', 'Hang chuột', 'trộm']) assert.ok(helps.includes(w), 'trợ giúp thiếu: ' + w);
  // vùng bấm là .obj nên bấm sàn không ném bóng (officeFloorClick bỏ qua .obj); khung bấm đồ vật dùng chung của 07-things.js
  assert.match(fs.readFileSync(path.join(UI_JS_DIR, '07-play.js'), 'utf8'), /closest\('\.ag,#owner,\.bh,\.obj'\)/);
});

test('đèn tường tắt không đụng lớp tối "watch.sh ngừng": chỉ ẩn quầng sáng và nhuộm chụp đèn đúng chỗ', () => {
  const run = loadUi();
  const paths = [
    { fill: 'url(#glow)', cx: 134 }, { fill: 'url(#glow)', cx: 604 }, { fill: 'url(#glow)', cx: 22 },
    { fill: '#ffe9b0', cx: 134 }, { fill: '#ffe9b0', cx: 604 }, { fill: '#ffe9b0', cx: 22 },
  ].map(p => { const attrs = { fill: p.fill }; return { attrs, getBBox: () => ({ x: p.cx - 6, width: 12 }), getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } }; });
  run.ctx.__svg = { querySelectorAll: () => paths };
  // chưa tắt đèn nào: không đụng gì
  run('wgLampSync(__svg)');
  assert.ok(paths.every(p => p.attrs.visibility === undefined && p.attrs.fill !== '#d8c39c'));
  run("WG.lampOff.add('lampL')");
  run('wgLampSync(__svg)');
  const [glowL, glowR, glowFloor, shadeL, shadeR, shadeFloor] = paths.map(p => p.attrs);
  assert.equal(glowL.visibility, 'hidden', 'quầng sáng đèn trái bị ẩn');
  assert.equal(shadeL.fill, '#d8c39c', 'chụp đèn trái nhuộm tối (PAL.wall2)');
  for (const a of [glowR, glowFloor, shadeR, shadeFloor]) assert.ok(a.visibility === undefined && a.fill !== '#d8c39c', 'đèn khác giữ nguyên');
  // bật lại: bấm lần nữa bỏ đèn khỏi danh sách tắt (build() vẽ lại cả cảnh nên hình tự về như cũ)
  run("WG.lampOff.delete('lampL')");
  assert.equal(run('WG.lampOff.size'), 0);
  // lớp tối toàn cảnh của build() (watch.sh ngừng) không phải path glow nên không bị đụng: mã wgLampSync không nhắc tới nó
  assert.doesNotMatch(fs.readFileSync(path.join(UI_JS_DIR, '07-widgets.js'), 'utf8').split('function wgLampSync')[1].split('function wgLampAct')[0], /rgba\(10,10,30/);
});

test('biển đếm: toyShooAdd ghi vào localStorage theo ngày, đọc lại được; dữ liệu của ngày khác không tính', () => {
  const store = {};
  const run = loadUi('', store);
  run('toyShooAdd();toyShooAdd()');
  assert.equal(run('toyShooToday()'), 2);
  assert.equal(JSON.parse(store['monitor.thiefShoo']).n, 2);
  assert.equal(JSON.parse(store['monitor.thiefShoo']).d, run('toyDayKey(new Date())'));
  store['monitor.thiefShoo'] = JSON.stringify({ d: '2020-01-01', n: 9 });
  assert.equal(run('toyShooToday()'), 0, 'qua ngày thì về 0');
  run('toyShooAdd()');
  assert.equal(run('toyShooToday()'), 1);
});

test('chó ăn ở bát: toeat → eat, hạt vơi từng bậc tới hết, rồi đi dạo lại; dogPlay giao việc cho toyDogEat', () => {
  const run = loadUi();
  // k: nhịp 50ms. Chó đã ở bát (đường trống): vào eat, mặt quay phải, rồi hạt vơi dần theo thời gian ăn còn lại
  run("var d={mode:'toeat',path:[],dir:-1,wait:0,say:'',sayT:0};TOY.kibble=3;TOY.eating=true;toyDogEat(d,1)");
  assert.equal(run('d.mode'), 'eat');
  assert.equal(run('d.dir'), 1);
  assert.equal(run('d.wait'), run('TOY_EAT_TICKS'));
  assert.equal(run('d.say'), 'Măm măm…');
  const levels = [];
  for (let i = 0; i < 200 && run('d.mode') === 'eat'; i++) { run('toyDogEat(d,1)'); levels.push(run('TOY.kibble')); }
  assert.equal(run('d.mode'), 'roam', 'ăn xong thì đi dạo lại');
  assert.equal(run('TOY.kibble'), 0);
  assert.equal(run('TOY.eating'), false);
  assert.ok(levels.includes(2) && levels.includes(1), 'hạt vơi qua từng mức: ' + [...new Set(levels)]);
  assert.deepEqual([...levels].sort((a, b) => b - a), levels, 'mức hạt chỉ giảm');
  // dogPlay (07-play.js) giao việc cho toyDogEat với hai chế độ mới, các chế độ cũ chạy như trước
  assert.match(fs.readFileSync(path.join(UI_JS_DIR, '07-play.js'), 'utf8'), /d\.mode==='toeat'\|\|d\.mode==='eat'\)return toyDogEat\(d,k\)/);
  assert.equal(run("dogPlay({mode:'present',wait:1,pet:0},1)"), true);
  assert.equal(run("dogPlay({mode:'roam',wait:1,pet:0},1)"), false);
});
