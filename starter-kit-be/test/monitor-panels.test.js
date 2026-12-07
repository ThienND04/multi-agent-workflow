'use strict';

// Kiểm các khu thông tin của monitor: phiên bản giao diện v (tab tự tải lại), nút và bảng chú thích, thẻ "Đã chờ bạn",
// báo khi có việc mới chờ bạn. Monitor chạy --demo trên bản chép tạm của monitor.js và monitor-ui/ (không đụng repo);
// phần logic trong trình duyệt chạy trong DOM giả bằng node:vm.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const http = require('node:http');
const vm = require('node:vm');

const KIT_DIR = path.resolve(__dirname, '..');
const UI_JS_RE = /^\d\d-[a-z-]+\.js$/;
const UI_VERSION_RE = /^[0-9a-f]{12}$/;
const WAIT_TIMEOUT_MS = 8000;
const MIN_MS = 60e3;

function getText(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve(raw));
    }).on('error', reject);
  });
}

async function waitForAsync(fn, ms = WAIT_TIMEOUT_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('hết giờ chờ');
}

// Chép monitor.js và monitor-ui/ ra thư mục tạm (sửa file giao diện ở đó, không ở repo), chạy --demo trên cổng trống
async function startDemoCopy(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-panels-'));
  const wf = path.join(base, 'workflow');
  fs.mkdirSync(wf);
  fs.copyFileSync(path.join(KIT_DIR, 'workflow', 'monitor.js'), path.join(wf, 'monitor.js'));
  fs.cpSync(path.join(KIT_DIR, 'workflow', 'monitor-ui'), path.join(wf, 'monitor-ui'), { recursive: true });
  const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const mon = cp.spawn(process.execPath, [path.join(wf, 'monitor.js'), '--demo', '--port', String(port)], { cwd: base, stdio: 'ignore' });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} fs.rmSync(base, { recursive: true, force: true }); });
  await waitForAsync(async () => { try { return await getText(port, '/'); } catch { return null; } });
  return { port, wf };
}

const stateV = async port => JSON.parse(await getText(port, '/api/state')).v;

test('monitor --demo: /api/state có v ổn định, đổi khi sửa file giao diện hay monitor.js', async t => {
  const { port, wf } = await startDemoCopy(t);
  const v1 = await stateV(port);
  assert.equal(typeof v1, 'string');
  assert.match(v1, UI_VERSION_RE);
  assert.equal(await stateV(port), v1, 'không sửa gì thì v giữ nguyên');

  fs.appendFileSync(path.join(wf, 'monitor-ui', 'style.css'), '\n/* sửa thử */\n');
  const v2 = await waitForAsync(async () => { const v = await stateV(port); return v !== v1 ? v : null; });
  assert.match(v2, UI_VERSION_RE);

  // monitor.js tự băm cả chính nó: watch.sh nạp monitor bản mới thì tab cũng tải lại
  fs.appendFileSync(path.join(wf, 'monitor.js'), '\n// sửa thử\n');
  const v3 = await waitForAsync(async () => { const v = await stateV(port); return v !== v2 ? v : null; });
  assert.notEqual(v3, v1);
});

test('monitor --demo: trang có nút và bảng chú thích, nút báo khi cần bạn; /ui/app.js biên dịch được', async t => {
  const { port } = await startDemoCopy(t);
  const html = await getText(port, '/');
  assert.match(html, /<button[^>]*id="bHelp"[^>]*aria-expanded="false"[^>]*aria-controls="help"/);
  assert.match(html, /<section[^>]*id="help"[^>]*hidden/);
  assert.ok(html.includes('id="helpClose"'));
  assert.match(html, /<button[^>]*id="bNotify"[^>]*aria-pressed="false"/);
  assert.ok(html.includes('data-key="scene"') && html.includes('data-key="mgr"'), 'mốc giữ chỗ cuộn');
  const js = await getText(port, '/ui/app.js');
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'app.js' }));
});

// ---------- Logic trong trình duyệt: nạp các file js theo đúng thứ tự máy chủ ghép, trong DOM giả ----------

// Phần tử giả: ghi lại con được thêm (kids) để đọc chữ của cả khu (textOf)
function fakeEl() {
  const style = { setProperty(k, v) { style[k] = v; }, removeProperty(k) { delete style[k]; } };
  const cls = new Set();
  return {
    kids: [], get childNodes() { return this.kids; }, get innerHTML() { return textOf(this); },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    appendChild(k) { this.kids.push(k); }, append(...ks) { this.kids.push(...ks); }, replaceChildren(...ks) { this.kids = ks; },
    insertAdjacentHTML() {}, scrollIntoView() {},
    classList: {
      toggle(c, f) { const on = f !== undefined ? !!f : !cls.has(c); if (on) cls.add(c); else cls.delete(c); return on; },
      add(...cs) { cs.forEach(c => cls.add(c)); },
      remove(...cs) { cs.forEach(c => cls.delete(c)); },
      contains: c => cls.has(c),
    },
    style, dataset: {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false, focus() {}, hidden: true, textContent: '', value: '',
  };
}
const textOf = n => [n.textContent || ''].concat((n.kids || []).map(textOf)).filter(Boolean).join('\n');

function loadApp() {
  const dir = path.join(KIT_DIR, 'workflow', 'monitor-ui', 'js');
  const src = fs.readdirSync(dir).filter(n => UI_JS_RE.test(n)).sort().map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n');
  const els = new Map();
  const byId = sel => { if (!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); };
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const shown = [], reloads = [];
  class FakeNotification {
    constructor(title, opts) { shown.push({ title, ...opts }); }
    close() {}
  }
  FakeNotification.permission = 'granted';
  FakeNotification.requestPermission = () => Promise.resolve('granted');
  const localStorage = store();
  localStorage.setItem('monitor.notify', 'on');
  const ctx = {
    window: { addEventListener() {}, scrollY: 0, innerHeight: 900, focus() {} },
    document: { querySelector: byId, getElementById: byId, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {}, createElementNS: fakeEl,
      createElement: fakeEl, createTextNode: t => ({ textContent: t }), body: fakeEl(), documentElement: fakeEl(), hidden: false, activeElement: null },
    console, navigator: {}, location: { search: '', hash: '', reload: () => reloads.push(Date.now()) }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    setInterval() {}, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, performance: { now: () => 0 },
    fetch: () => new Promise(() => {}), localStorage, sessionStorage: store(), getSelection: () => null,
    CustomEvent: function (type, opts) { return { type, ...(opts || {}) }; },
    Notification: FakeNotification, URLSearchParams, URL, UI_TOKEN: 'x',
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'app.js' });
  return { ctx, shown, reloads, el: byId, run: code => vm.runInContext(code, ctx) };
}

const ownerItem = (feature, extra = {}) => ({ feature, featureTitle: 'Tính năng ' + feature, path: feature + '-x/SPEC.md', file: 'SPEC.md',
  kind: 'spec', status: 'acceptance', to: 'owner', title: 'Việc ' + feature, sections: [], ...extra });

test('monitor-ui: thời gian chờ bạn, màu theo mức (PAL), mốc lấy từ items[].at hay dòng .now của Master', () => {
  const app = loadApp();
  assert.equal(app.run('durVi(25*60e3)'), '25 phút');
  assert.equal(app.run('durVi(65*60e3)'), '1 giờ 5 phút');
  assert.equal(app.run('durVi(2*3600e3)'), '2 giờ');
  assert.equal(app.run('durVi((26*60+5)*60e3)'), '1 ngày 2 giờ');
  assert.equal(app.run('waitTone(10*60e3)'), app.run('PAL.run'));
  assert.equal(app.run('waitTone(31*60e3)'), app.run('PAL.wait'));
  assert.equal(app.run('waitTone(3*3600e3)'), app.run('PAL.bad'));

  app.ctx.items = [ownerItem('F-102', { at: 1234 }), ownerItem('F-102'), ownerItem('F-103')];
  app.run(`S={owner:[],agents:[],features:[],masters:[{id:'master-02',text:'Chờ bạn: nghiệm thu F-102',waitOwner:true,at:5000}]}`);
  assert.equal(app.run('ownerSince(items[0])'), 1234, 'có items[].at thì dùng');
  assert.equal(app.run('ownerSince(items[1])'), 5000, 'không có thì lấy giờ Master ghi "Chờ bạn" cho đúng tính năng');
  assert.equal(app.run('ownerSince(items[2])'), 0, 'không biết thì 0 (không hiện thẻ)');

  const chip = app.run(`waitChip(Date.now()-25*${MIN_MS})`);
  // Chạy sát nửa đêm thì mốc rơi vào hôm trước: có thêm ngày/tháng trước giờ
  assert.match(chip.textContent, /^Đã chờ bạn 25 phút \(từ (\d\d\/\d\d )?\d\d:\d\d\)$/);
  assert.equal(chip.style['--lv'], app.run('PAL.run'));
  assert.match(app.run('waitChip(Date.now()-5000)').textContent, /^Vừa tới lượt bạn/);
});

test('monitor-ui: báo khi cần bạn chỉ báo việc MỚI, một lần, không báo ở lần vẽ đầu', () => {
  const app = loadApp();
  app.ctx.first = ownerItem('F-101');
  app.ctx.second = ownerItem('F-102', { kind: 'questions', status: 'open', path: 'F-102-y/questions/D-01.md', file: 'questions/D-01.md' });
  app.run('S={owner:[first],agents:[],features:[],masters:[]};notifyUpdate()');
  assert.equal(app.shown.length, 0, 'lần vẽ đầu chỉ ghi nhận');
  app.run('S={owner:[first,second],agents:[],features:[],masters:[]};notifyUpdate()');
  assert.equal(app.shown.length, 1);
  assert.match(app.shown[0].title, /F-102/);
  assert.equal(app.shown[0].tag, 'monitor:o:F-102-y/questions/D-01.md|open');
  app.run('notifyUpdate();notifyUpdate()');
  assert.equal(app.shown.length, 1, 'không báo lại mục cũ');
  // Master chờ bạn mà chưa có file: cũng là việc mới
  app.run(`S.masters=[{id:'master-03',text:'Chờ bạn: xem lại nút Lưu',waitOwner:true,at:Date.now()}];notifyUpdate()`);
  assert.equal(app.shown.length, 2);
  // tắt thì không báo nữa
  app.run(`notifyPrefSet(false);S.owner=S.owner.concat([Object.assign({},first,{path:'F-109-z/SPEC.md'})]);notifyUpdate()`);
  assert.equal(app.shown.length, 2);
  assert.equal(app.ctx.localStorage.getItem('monitor.notify'), 'off');
});

test('monitor-ui: bảng chi tiết của Master (tính năng phụ trách kể cả ngoài bộ lọc, việc chờ bạn, ai đang chạy); không còn lỗi DEMO', () => {
  const app = loadApp();
  // Trước đây showDetail() gọi biến DEMO không có trong trang: bấm vào bất kỳ ai cũng ném ReferenceError giữa chừng
  // trong hàm: const của đoạn này không lẫn vào phạm vi chung của script trang
  app.run(`(()=>{
   const task=(id,title,status,to,assignee,reviewer)=>({kind:'tasks',path:'F-104-push/tasks/'+id+'.md',file:'tasks/'+id+'.md',id,title,status,to,assignee,reviewer:reviewer||'',tester:'tester-01',from:''});
   const f102={dir:'F-102-vod',id:'F-102',title:'Sửa lỗi bảng VOD',status:'acceptance',to:'owner',master:'master-02',lane:'quick',stream:'',repos:[],
    items:[{kind:'spec',path:'F-102-vod/SPEC.md',file:'SPEC.md',id:'F-102',title:'Sửa lỗi bảng VOD',status:'acceptance',to:'owner'}]};
   const f104={dir:'F-104-push',id:'F-104',title:'Thông báo đẩy',status:'in_dev',to:'none',master:'master-02',lane:'full',stream:'push',repos:['api','worker'],
    items:[task('T-01','Đăng ký thiết bị','ready','coder-09','coder-09'),task('T-02','Gửi thông báo','in_test','tester-01','coder-03','reviewer-01'),
     task('T-03','Mẫu nội dung','in_progress','coder-04','coder-04'),
     {kind:'questions',path:'F-104-push/questions/D-01.md',file:'questions/D-01.md',id:'D-01',title:'Gửi lại khi offline?',status:'open',to:'master-02',from:'coder-02'},
     {kind:'questions',path:'F-104-push/questions/D-02.md',file:'questions/D-02.md',id:'D-02',title:'Đã xong',status:'closed',to:'none',from:'coder-02'}]};
   const fOld={dir:'F-090-old',id:'F-090',title:'Cũ',status:'done',to:'none',master:'master-02',lane:'full',stream:'',repos:[],items:[]};
   S={project:'du-an',agents:[{id:'master-02',role:'master',mode:'manual',note:'',pending:[],hist:[],lastLog:null,running:false,paused:false,
      now:'Chờ bạn: nghiệm thu F-102',nowWait:true,nowAt:Date.now()-50*60e3,session:null,cliTool:''},
     {id:'coder-03',role:'coder',mode:'auto',note:'',pending:[],running:true,sub:'',job:'F-104 T-02',runIn:['F-104']}],
    masters:[{id:'master-02',text:'Chờ bạn: nghiệm thu F-102',waitOwner:true,at:Date.now()-50*60e3}],
    owner:[Object.assign({feature:'F-102',featureTitle:'Sửa lỗi bảng VOD',sections:[]},f102.items[0])],
    features:[f102],_all:[f102,f104,fOld]};
   SCOPE='s:auth';openId='master-02';KEY_DETAIL='';OPEN.set('tab:master-02','info');showDetail()})()`);
  const text = textOf(app.el('#detail'));
  assert.match(text, /Đang làm\nChờ bạn: nghiệm thu F-102\nĐã chờ bạn 50 phút/);
  assert.match(text, /Đang chờ bạn \(1\)\nF-102 · Đã làm xong, chờ bạn nghiệm thu/);
  assert.match(text, /Nói với master-02: \nđạt/);
  assert.match(text, /Tính năng phụ trách \(2 đang mở · 1 đã xong\)/);
  assert.match(text, /F-102 · Sửa lỗi bảng VOD\nchờ bạn nghiệm thu · Làn nhanh: Master tự kiểm, không có Tester · đang chờ bạn/);
  assert.match(text, /F-104 · Thông báo đẩy · ngoài bộ lọc\nđang làm · luồng push · repo api, worker/);
  assert.match(text, /3 việc: 1 sẵn sàng làm · 1 đang làm · 1 đang kiểm tra/);
  assert.match(text, /T-02 Gửi thông báo · đang kiểm tra · coder-03 · review reviewer-01 → tester-01/);
  assert.match(text, /Câu hỏi D-01 Gửi lại khi offline\? · đang mở · từ coder-02 → master-02/);
  assert.ok(!text.includes('D-02'), 'câu hỏi đã đóng không hiện');
  assert.match(text, /Đang chạy: coder-03 \(coder: F-104 T-02\)/);
  assert.ok(!text.includes('Log gần nhất'), 'Master không có log: bỏ mục log');
});

test('monitor-ui: tab Trò chuyện (Master và coder): tin hai phía, mốc hệ thống, trạng thái chuyển tin, lỗi mã, nút nói nhanh, ô soạn giữ nguyên khi làm mới', () => {
  const app = loadApp();
  app.run(`(()=>{
   const f={dir:'F-102-vod',id:'F-102',title:'VOD',status:'acceptance',to:'owner',master:'master-02',lane:'quick',stream:'',repos:[],
    items:[{kind:'spec',path:'F-102-vod/SPEC.md',file:'SPEC.md',id:'F-102',title:'VOD',status:'acceptance',to:'owner'}]};
   const base={note:'',pending:[],hist:[],lastLog:null,running:false,paused:false,session:null,sub:'',job:'',runIn:[],asks:0};
   S={project:'du-an',features:[f],_all:[f],masters:[],owner:[Object.assign({feature:'F-102',featureTitle:'VOD',sections:[]},f.items[0])],agents:[
    Object.assign({},base,{id:'master-02',role:'master',mode:'manual',cliTool:'',now:'Chờ bạn: nghiệm thu F-102',nowWait:true,nowAt:Date.now(),listening:true,
     chat:[{at:1,from:'owner',via:'monitor',kind:'ask',text:'Xong F-102 chưa?'},{at:2,from:'system',kind:'delivered',text:'Đã chuyển 1 tin vào phiên chat của master-02'},
      {at:3,from:'master-02',kind:'reply',text:'Dạ xong, chờ Đại ca nghiệm thu.'},{at:4,from:'owner',via:'monitor',kind:'ask',text:'OK để anh thử'}]}),
    Object.assign({},base,{id:'coder-03',role:'coder',mode:'auto',cliTool:'claude',now:'',nowWait:false,listening:false,
     chat:[{at:5,from:'system',kind:'start',task:'F-101 T-03',text:'Bắt đầu F-101 T-03'},{at:6,from:'coder-03',kind:'reply',task:'F-101 T-03',exit:1,text:'Lỗi test'}]})]};
   openId='master-02';KEY_DETAIL='';showDetail()})()`);
  const master = textOf(app.el('#detail'));
  assert.match(master, /master-02\nmaster · phiên chat\nChờ bạn/, 'thanh tiêu đề: tên, vai, chip trạng thái');
  assert.match(master, /Trò chuyện\nTính năng/, 'hai tab của Master');
  assert.match(master, /Đang làm: Chờ bạn: nghiệm thu F-102/);
  assert.match(master, /Bạn\n.*\nMaster đã nhận\nXong F-102 chưa\?/, 'tin đã được lệnh canh chuyển vào phiên chat');
  assert.match(master, /Đã chuyển 1 tin vào phiên chat của master-02/);
  assert.match(master, /master-02\n.*\nDạ xong, chờ Đại ca nghiệm thu\./);
  assert.match(master, /chờ Master nhận\nOK để anh thử/, 'tin sau mốc chuyển: còn chờ');
  assert.match(master, /đạt\nXử lý việc đang chờ/, 'nút nói nhanh lấy từ việc chờ Đại ca');
  assert.match(master, /● Master đang canh/);

  // Làm mới: ô soạn tin (đang gõ dở) không bị dựng lại
  app.run(`DETAIL.ta.value='đang gõ dở';S.agents[0].chat=S.agents[0].chat.concat([{at:9,from:'master-02',kind:'reply',text:'Tin mới'}]);showDetail()`);
  assert.equal(app.run('DETAIL.ta.value'), 'đang gõ dở');
  assert.match(textOf(app.el('#detail')), /Tin mới/);

  // Bản nháp theo agent: chuyển sang coder-03 rồi quay lại master-02 vẫn còn chữ đang gõ dở
  app.run(`DRAFTS.set('master-02',DETAIL.ta.value);openId='coder-03';KEY_DETAIL='';showDetail()`);
  const coder = textOf(app.el('#detail'));
  assert.match(coder, /Trò chuyện\nViệc\nPhiên & log/);
  assert.match(coder, /· Bắt đầu F-101 T-03/);
  assert.match(coder, /coder-03\n.*· F-101 T-03\nlỗi mã 1\nLỗi test/);
  assert.equal(app.run('DETAIL.newWrap.hidden'), false, 'coder có CLI: được chọn phiên mới');
  assert.equal(app.run('DETAIL.ta.value'), '', 'nháp của Master không lẫn sang coder');
  app.run(`openId='master-02';KEY_DETAIL='';showDetail()`);
  assert.equal(app.run('DETAIL.ta.value'), 'đang gõ dở', 'quay lại thì nháp còn');
  // Agent chế độ window (chạy trong cửa sổ terminal riêng): không có tab Trò chuyện
  assert.equal(app.run(`JSON.stringify(detailTabs({id:'tester-02',role:'tester',mode:'window',cliTool:'agy',session:null,lastLog:null}).map(t=>t[0]))`), '["info","sess"]');
});

test('monitor-ui: v đổi thì tải lại trang (hoãn khi đang gõ), ghi chỗ đang xem; máy chủ không gửi v thì bỏ qua', () => {
  const app = loadApp();
  assert.equal(app.run('reloadForNewUi({})'), false);
  assert.equal(app.run('UI_V0'), '', 'không có v: không ghi nhận gì');
  assert.equal(app.run(`reloadForNewUi({v:'aaaaaaaaaaaa'})`), false);
  assert.equal(app.run(`reloadForNewUi({v:'aaaaaaaaaaaa'})`), false);
  assert.equal(app.reloads.length, 0);
  app.ctx.document.activeElement = { tagName: 'TEXTAREA' };
  assert.equal(app.run(`reloadForNewUi({v:'bbbbbbbbbbbb'})`), false, 'đang gõ: hoãn');
  assert.equal(app.reloads.length, 0);
  app.ctx.document.activeElement = null;
  app.run(`openId='coder-01'`);
  assert.equal(app.run(`reloadForNewUi({v:'bbbbbbbbbbbb'})`), true);
  assert.equal(app.reloads.length, 1);
  const view = JSON.parse(app.ctx.sessionStorage.getItem('monitor.view'));
  assert.equal(view.open, 'coder-01', 'nhớ bảng chi tiết đang mở');
  assert.equal(view.y, 0);
});

// Chạy monitor.js thật trên thư mục dự án tạm (có workflow/repos.conf để ROOT = thư mục tạm, không cần git)
async function startRealMonitor(t, setupFn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-real-'));
  const wf = path.join(base, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(runDir, { recursive: true });
  fs.copyFileSync(path.join(KIT_DIR, 'workflow', 'monitor.js'), path.join(wf, 'monitor.js'));
  fs.cpSync(path.join(KIT_DIR, 'workflow', 'monitor-ui'), path.join(wf, 'monitor-ui'), { recursive: true });
  fs.writeFileSync(path.join(wf, 'repos.conf'), 'api develop mr feature/\n');
  setupFn({ base, wf, runDir });
  const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const mon = cp.spawn(process.execPath, [path.join(wf, 'monitor.js'), '--port', String(port)], { cwd: base, stdio: 'ignore' });
  t.after(() => { try { mon.kill('SIGTERM'); } catch {} fs.rmSync(base, { recursive: true, force: true }); });
  await waitForAsync(async () => { try { return await getText(port, '/api/state'); } catch { return null; } });
  return { port, base, wf, runDir };
}

test('monitor API: đọc .turn (auth/denied/quota/timeout/transient/ok), slots (sống/mồ côi/pid) và "Chờ Đại ca" trong .now', async t => {
  const nowSec = Math.floor(Date.now() / 1000);
  const resetSec = nowSec + 3600;
  let aliveWt = '';
  const { port } = await startRealMonitor(t, ({ base, wf, runDir }) => {
    aliveWt = path.join(base, 'wt-live');
    fs.mkdirSync(aliveWt, { recursive: true });
    fs.writeFileSync(path.join(wf, 'agents.txt'), [
      'master-01 master manual phiên chat',
      'coder-01 coder auto claude --permission-mode acceptEdits',
      'coder-02 coder auto agy --mode accept-edits',
      'coder-03 coder auto claude --permission-mode acceptEdits',
      'coder-04 coder auto claude --permission-mode acceptEdits',
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(runDir, 'master-01.now'), 'Chờ Đại ca: duyệt F-201\n');
    fs.writeFileSync(path.join(runDir, 'coder-01.turn'), `at=${nowSec - 60} exit=1 reason=auth retry_after=0 files=2\n`);
    fs.writeFileSync(path.join(runDir, 'coder-02.turn'), `at=${nowSec - 120} exit=1 reason=quota retry_after=${resetSec} files=1\n`);
    fs.writeFileSync(path.join(runDir, 'coder-03.turn'), `at=${nowSec - 30} exit=1 reason=denied retry_after=0 files=1\n`);
    fs.writeFileSync(path.join(runDir, 'coder-04.turn'), `at=${nowSec - 10} exit=0 reason=ok retry_after=0 files=0\n`);

    const s1 = path.join(runDir, 'slots', '1');
    const s2 = path.join(runDir, 'slots', '2');
    const s10 = path.join(runDir, 'slots', '10');
    fs.mkdirSync(s1, { recursive: true });
    fs.mkdirSync(s2, { recursive: true });
    fs.mkdirSync(s10, { recursive: true });
    fs.writeFileSync(path.join(s1, 'holder'), `worktree=${aliveWt}\nunit=api\nunit=worker\npid=${process.pid}\nat=${nowSec - 300}\n`);
    fs.writeFileSync(path.join(s2, 'holder'), `worktree=${path.join(base, 'wt-missing')}\nunit=web\nat=${nowSec - 900}\n`);
    fs.writeFileSync(path.join(s10, 'holder'), `worktree=${aliveWt}\nunit=api\npid=999999\nat=${nowSec - 600}\n`);
  });

  const st = JSON.parse(await getText(port, '/api/state'));
  const html = await getText(port, '/');
  assert.ok(html.includes('id="bTurn"') && html.includes('id="bSlot"') && html.includes('id="slotsBox"'));

  const m1 = st.agents.find(a => a.id === 'master-01');
  assert.equal(m1.nowWait, true, '"Chờ Đại ca:" phải được nhận diện là waitOwner');

  const c1 = st.agents.find(a => a.id === 'coder-01');
  assert.equal(c1.lastTurn.reason, 'auth');
  assert.equal(c1.lastTurn.exit, 1);
  assert.equal(c1.lastTurn.files, 2);
  assert.match(c1.lastTurn.hint, /claude \/login/);

  const c2 = st.agents.find(a => a.id === 'coder-02');
  assert.equal(c2.lastTurn.reason, 'quota');
  assert.equal(c2.lastTurn.retryAfter, resetSec * 1000);
  assert.match(c2.lastTurn.hint, /hạn mức/i);

  const c3 = st.agents.find(a => a.id === 'coder-03');
  assert.equal(c3.lastTurn.reason, 'denied');
  assert.match(c3.lastTurn.hint, /allow rule/i);

  const c4 = st.agents.find(a => a.id === 'coder-04');
  assert.equal(c4.lastTurn.reason, 'ok');
  assert.equal(c4.lastTurn.hint, '');

  assert.deepEqual(st.slots.map(s => s.slot), [1, 2, 10], 'slot sắp xếp tăng dần theo số');
  assert.equal(st.slots[0].alive, true);
  assert.equal(st.slots[0].orphan, false);
  assert.deepEqual(st.slots[0].units, ['api', 'worker']);
  assert.equal(st.slots[0].pid, process.pid);
  assert.equal(st.slots[0].pidAlive, true);

  assert.equal(st.slots[1].alive, false);
  assert.equal(st.slots[1].orphan, true, 'worktree không tồn tại là mồ côi');

  assert.equal(st.slots[2].alive, false);
  assert.equal(st.slots[2].orphan, true, 'PID chết là mồ côi dù thư mục worktree còn');
});

test('monitor-ui: lượt hỏng (.turn), bảng Slot đang giữ, làm nổi bật chờ Đại ca và lọc nhanh chat/log', () => {
  const app = loadApp();
  const now = Date.now();
  app.run(`(()=>{
   const base={note:'',pending:[],hist:[],running:false,paused:false,session:null,sub:'',job:'',runIn:[],asks:0,chat:[],now:'',nowWait:false,nowAt:0,listening:false};
   S={project:'du-an',hasWorkflow:true,features:[],_all:[],owner:[],masters:[{id:'master-01',text:'Chờ Đại ca: duyệt F-201',waitOwner:true,at:${now - 45 * MIN_MS}}],
    watch:{state:'running',at:${now}},
    slots:[
     {slot:1,worktree:'/tmp/wt-api',shared:[],units:['api'],pid:1234,pidAlive:true,at:${now - 20 * MIN_MS},alive:true,orphan:false},
     {slot:2,worktree:'/tmp/wt-gone',shared:[],units:['worker'],pid:null,pidAlive:null,at:${now - 90 * MIN_MS},alive:false,orphan:true}
    ],
    agents:[
     Object.assign({},base,{id:'master-01',role:'master',mode:'manual',cliTool:'',now:'Chờ Đại ca: duyệt F-201',nowWait:true,nowAt:${now - 45 * MIN_MS},lastLog:null,lastTurn:null}),
     Object.assign({},base,{id:'coder-01',role:'coder',mode:'auto',cliTool:'claude',lastLog:{name:'1.log',mtime:new Date().toISOString(),tail:'line one ok\\nERROR auth failed\\nline three'},
      lastTurn:{at:${now - 5 * MIN_MS},exit:1,reason:'auth',retryAfter:0,files:1,hint:'Đăng nhập lại Claude CLI (claude /login), rồi chạy: sh workflow/watch.sh --resume coder-01'}}),
     Object.assign({},base,{id:'coder-02',role:'coder',mode:'auto',cliTool:'agy',lastLog:null,
      lastTurn:{at:${now - 2 * MIN_MS},exit:1,reason:'quota',retryAfter:${now + 40 * MIN_MS},files:1,hint:'Đã chạm hạn mức'}}),
     Object.assign({},base,{id:'coder-03',role:'coder',mode:'auto',cliTool:'claude',lastLog:null,
      lastTurn:{at:${now - 2 * MIN_MS},exit:0,reason:'ok',retryAfter:0,files:0,hint:''}})
    ]};
   renderBadges();
   renderMgr();
   renderSlots();
  })()`);

  assert.equal(app.el('#bTurn').hidden, false);
  assert.equal(app.el('#bTurn').textContent, '2 LƯỢT HỎNG');
  assert.equal(app.el('#bSlot').hidden, false);
  assert.equal(app.el('#bSlot').textContent, '2 SLOT · 1 MỒ CÔI');

  const mgrText = textOf(app.el('#mgrList'));
  assert.match(mgrText, /Chờ bạn · 45 phút/);
  assert.match(mgrText, /Lỗi: auth/);
  assert.match(mgrText, /Hết hạn mức/);

  const slotsText = textOf(app.el('#slotsList'));
  assert.equal(app.el('#slotsBox').hidden, false);
  assert.match(slotsText, /1 đang giữ · 1 mồ côi/);
  assert.match(slotsText, /#1[\s\S]*Đang giữ[\s\S]*wt-api[\s\S]*api · PID 1234/);
  assert.match(slotsText, /#2[\s\S]*Mồ côi[\s\S]*wt-gone[\s\S]*worker/);
  assert.match(slotsText, /Chép teardown/);

  // Panel chi tiết của agent có lượt hỏng .turn hiện đầy đủ lý do, gợi ý sửa, nút chép ID và chép lệnh resume
  app.run(`openId='coder-01';KEY_DETAIL='';OPEN.set('tab:coder-01','info');showDetail()`);
  const detText = textOf(app.el('#detail'));
  assert.match(detText, /Chép ID/);
  assert.match(detText, /Lượt hỏng: Lỗi đăng nhập \(auth · mã 1/);
  assert.match(detText, /Gợi ý sửa: Đăng nhập lại Claude CLI/);
  assert.match(detText, /Chép lệnh resume/);

  // Lọc nhanh tin nhắn trò chuyện và dòng log
  const chatFilteredErr = app.run(`filterChatItems([
    {from:'owner',text:'Chạy test đi'},
    {from:'coder-01',exit:1,text:'Lỗi auth'},
    {from:'coder-01',exit:0,text:'Xong rồi'}
  ], {q:'',mode:'err'})`);
  assert.equal(chatFilteredErr.length, 1);
  assert.equal(chatFilteredErr[0].text, 'Lỗi auth');

  const chatFilteredMe = app.run(`filterChatItems([
    {from:'owner',text:'Chạy test đi'},
    {from:'coder-01',exit:0,text:'Xong rồi'}
  ], {q:'test',mode:'me'})`);
  assert.equal(chatFilteredMe.length, 1);

  const logFiltered = JSON.parse(app.run(`JSON.stringify(filterLogLines('info start\\nERROR timeout\\nok done', 'error'))`));
  assert.equal(logFiltered.total, 3);
  assert.equal(logFiltered.matched, 1);
  assert.deepEqual(logFiltered.lines, ['ERROR timeout']);
});

test('monitor --demo: HTML có Web Header, Status Bar, thanh menu 5 tab, 5 panel, nút Cài đặt và giữ nguyên các ID cũ', async t => {
  const { port } = await startDemoCopy(t);
  const html = await getText(port, '/');
  for (const id of ['topHeader', 'statusBar', 'splitShowBtn', 'splitResizer', 'mainNav', 'navCollapse', 'ovBackdrop', 'bSettings', 'settings', 'settingsClose', 'mgrAddToggle', 'mgrFilter', 'filesFilter', 'needEmpty', 'opsEmpty',
    'tab-office', 'tab-need', 'tab-mgr', 'tab-files', 'tab-ops',
    'panel-office', 'panel-need', 'panel-mgr', 'panel-files', 'panel-ops',
    'needBox', 'mgrBox', 'slotsBox', 'perfBox', 'files']) {
    assert.ok(html.includes('id="' + id + '"'), 'thiếu phần tử #' + id);
  }
});

test('monitor-ui: switchTab, 3 chế độ bố cục (tabs/sidebar/overlay), compact banner, toNeed/openFeature và bộ lọc Agent/File', () => {
  const app = loadApp();
  // Gán dataset.tab cho 5 panel để kiểm tra ẩn/hiện chính xác trong VM
  app.run(`
    const owEl=$('#owner');$('#office').querySelector=s=>s==='#owner'?owEl:null;
    ['office','need','mgr','files','ops'].forEach(k=>{const p=$('#panel-'+k);p.dataset.tab=k;});
    S={project:'du-an',hasWorkflow:true,owner:[],masters:[],anomalies:[],watch:{state:'running',at:Date.now()},
      agents:[
        {id:'master-01',role:'master',mode:'manual',cliTool:'',running:false,paused:false,pending:[],note:''},
        {id:'coder-01',role:'coder',mode:'auto',cliTool:'claude',running:true,paused:false,pending:[],note:'sonnet'},
        {id:'coder-02',role:'coder',mode:'auto',cliTool:'claude',running:false,paused:true,pending:[],note:'',lastTurn:{at:Date.now()-1000,exit:1,reason:'auth'}}
      ],
      features:[
        {dir:'F-01-a',id:'F-01',title:'Auth OTP',status:'in_dev',stream:'auth',repos:['api'],master:'master-01',members:['master-01','coder-01'],items:[{file:'SPEC.md',title:'OTP'}]},
        {dir:'F-02-b',id:'F-02',title:'Export CSV',status:'delivered',stream:'',repos:[],master:'master-01',members:['master-01'],items:[]},
        {dir:'F-03-c',id:'F-03',title:'Old Done',status:'done',stream:'',repos:[],master:'master-01',members:['master-01'],items:[]}
      ]};
    S._all=S.features;
  `);

  // Mặc định tabs + ACTIVE_TAB = office
  app.run(`switchTab('office')`);
  assert.equal(app.run('PREFS.layout'), 'tabs');
  assert.equal(app.el('#panel-office').hidden, false);
  assert.equal(app.el('#panel-need').hidden, true);
  assert.equal(app.el('#ovBackdrop').hidden, true);

  // Chuyển sang mgr ở chế độ tabs
  app.run(`switchTab('mgr')`);
  assert.equal(app.el('#panel-office').hidden, true);
  assert.equal(app.el('#panel-mgr').hidden, false);
  assert.equal(app.ctx.localStorage.getItem('monitor.tab'), 'mgr');

  // Chế độ overlay: panel-office luôn hiện làm nền, ovBackdrop + body.ov-open bật khi mở tab khác, bấm lại tab đang mở -> đóng về office
  app.run(`setLayout('overlay', true); switchTab('need');`);
  assert.equal(app.el('#panel-office').hidden, false);
  assert.equal(app.el('#panel-need').hidden, false);
  assert.equal(app.el('#ovBackdrop').hidden, false);
  assert.equal(app.ctx.document.body.classList.contains('ov-open'), true);
  app.run(`switchTab('need', { toggle: true });`);
  assert.equal(app.run('ACTIVE_TAB'), 'office');
  assert.equal(app.el('#panel-need').hidden, true);
  assert.equal(app.el('#ovBackdrop').hidden, true);
  assert.equal(app.ctx.document.body.classList.contains('ov-open'), false);

  // Chế độ sidebar & SCENE_DIRTY: đổi layout khi đang ở tab khác đánh dấu SCENE_DIRTY, quay về office tự vẽ lại
  app.run(`switchTab('mgr'); setLayout('sidebar', true);`);
  assert.equal(app.ctx.localStorage.getItem('monitor.layout'), 'sidebar');
  assert.equal(app.ctx.document.body.dataset.layout, 'sidebar');
  assert.equal(app.run('SCENE_DIRTY'), true);
  app.run(`switchTab('office');`);
  assert.equal(app.run('SCENE_DIRTY'), false);

  // Lazy-render: khi đang ở tab office, render() không vẽ lại #mgrList/#files; khi chuyển tab thì vẽ ngay
  app.run(`
    $('#mgrList').replaceChildren(); $('#files').replaceChildren();
    KEY_MGR=''; KEY_FILES='';
    render();
  `);
  assert.equal(app.el('#mgrList').kids.length, 0, 'tab Agent đang ẩn: không vẽ DOM #mgrList lúc poll');
  assert.equal(app.el('#files').kids.length, 0, 'tab File đang ẩn: không vẽ DOM #files lúc poll');
  app.run(`switchTab('mgr');`);
  assert.ok(app.el('#mgrList').kids.length > 0, 'chuyển sang tab Agent: vẽ #mgrList ngay');
  app.run(`switchTab('files');`);
  assert.ok(app.el('#files').kids.length > 0, 'chuyển sang tab File: vẽ #files ngay');

  // Compact banner: ẩn khi không có việc khẩn; hiện 1 dòng khi có agent tạm dừng hoặc việc chờ bạn; ẩn trên tab need nếu watch ok
  app.run(`S.agents[1].running=false;S.agents[2].paused=false;S.owner=[];switchTab('office');banner();`);
  assert.equal(app.el('#banner').hidden, true, 'không có việc khẩn: ẩn banner');
  app.run(`S.owner=[{feature:'F-01',path:'F-01-a/SPEC.md',file:'SPEC.md',kind:'spec',status:'acceptance',to:'owner',title:'OTP',sections:[]}];renderNeed();banner();`);
  assert.equal(app.el('#banner').hidden, false, 'có việc chờ bạn: hiện banner gọn');
  assert.match(textOf(app.el('#banner')), /CHỜ BẠN \(1\)/);
  assert.match(textOf(app.el('#banner')), /Xem Cần bạn/);
  app.run(`toNeed();`);
  assert.equal(app.run('ACTIVE_TAB'), 'need');
  assert.equal(app.el('#banner').hidden, true, 'đang ở tab Cần bạn và watch ok: ẩn banner tránh lặp');

  // openFeature: chuyển sang tab files và tự reset bộ lọc nếu tính năng đang bị lọc ẩn
  app.run(`FILES_FLT.mode='done'; openFeature('F-01-a');`);
  assert.equal(app.run('ACTIVE_TAB'), 'files');
  assert.equal(app.run('FILES_FLT.mode'), 'all');

  // Hàm thuần lọc Agent & lọc File
  assert.equal(app.run(`filterMgrAgents(S.agents, {q:'', mode:'run'}).length`), 0);
  assert.equal(app.run(`filterMgrAgents(S.agents, {q:'coder-02', mode:'all'}).length`), 1);
  assert.equal(app.run(`filterMgrAgents(S.agents, {q:'', mode:'err'}).length`), 1);
  assert.equal(app.run(`filterFeatureItems(S.features, {q:'', mode:'open'}).length`), 1);
  assert.equal(app.run(`filterFeatureItems(S.features, {q:'', mode:'delivered'}).length`), 1);
  assert.equal(app.run(`filterFeatureItems(S.features, {q:'otp', mode:'all'}).length`), 1);

  // Chế độ Chia đôi (split): tự mở cột công cụ khi từ office chuyển sang split; ẩn/hiện cột công cụ và đổi bên
  app.run(`switchTab('office'); setLayout('split', true);`);
  assert.notEqual(app.run('ACTIVE_TAB'), 'office', 'chuyển sang split từ office phải tự mở cột công cụ');
  assert.equal(app.el('#panel-office').hidden, false);
  assert.equal(app.el('#panel-' + app.run('ACTIVE_TAB')).hidden, false);
  assert.equal(app.ctx.document.body.classList.contains('split-collapsed'), false);
  assert.equal(app.el('#splitShowBtn').hidden, true);
  // Ẩn cột công cụ bằng switchTab('office') hoặc bấm lại tab đang mở
  assert.equal(app.el('#splitResizer').hidden, false, 'đang mở 2 cột split: hiện thanh kéo #splitResizer');
  app.run(`switchTab('office');`);
  assert.equal(app.ctx.document.body.classList.contains('split-collapsed'), true);
  assert.equal(app.el('#panel-office').hidden, false);
  assert.equal(app.el('#splitShowBtn').hidden, false);
  assert.equal(app.el('#splitResizer').hidden, true, 'khi ẩn cột công cụ: ẩn thanh kéo #splitResizer');
  // Đổi bên (splitFlip) và mở lại cột công cụ + kiểm tra splitPx áp lên --split-w
  app.run(`PREFS.splitFlip=true; PREFS.splitPx=440; applyLayoutPrefs(true); switchTab('mgr');`);
  assert.equal(app.ctx.document.body.classList.contains('split-flip'), true);
  assert.equal(app.el('#panel-mgr').hidden, false);
  assert.equal(app.ctx.document.documentElement.style['--split-w'], '440px');
  app.run(`PREFS.splitPx=0; applyLayoutPrefs(false);`);
  assert.equal(app.ctx.document.documentElement.style['--split-w'], undefined);
  app.run(`switchTab('mgr', { toggle: true });`);
  assert.equal(app.run('ACTIVE_TAB'), 'office', 'bấm lại tab đang mở ở mode split -> ẩn cột công cụ');

  // Cỡ Văn phòng (sceneZoom) & Status Bar & ẩn tạm Banner
  assert.equal(app.run('sceneZoomVal()'), 0.8);
  app.run(`setSceneZoom('large', true);`);
  assert.equal(app.ctx.document.body.dataset.zoom, 'large');
  assert.equal(app.run('sceneZoomVal()'), 1);
  app.run(`PREFS.statusBar=false; applyLayoutPrefs(false);`);
  assert.equal(app.el('#statusBar').hidden, true);

  // Chống nhiễu (Anti-Alarm Fatigue): cảnh báo tô lên .navCnt, không tô cả nút .navTab
  app.run(`renderBadges();`);
  assert.equal(app.el('#tab-need').classList.contains('bad'), false, '.navTab không tự tô nền đỏ');
  assert.equal(app.el('#cnt-need').classList.contains('bad'), true, 'chỉ chip đếm #cnt-need giữ màu cảnh báo');
  assert.equal(app.el('#tab-mgr').classList.contains('bad'), false, '.navTab mgr không tự tô nền đỏ');
  assert.equal(app.el('#cnt-mgr').classList.contains('bad'), true, 'chỉ chip đếm #cnt-mgr giữ màu lỗi');

  // Banner hành động trực tiếp: khi watch.sh dead phải có nút "Chép --restart"
  app.run(`S.watch={state:'dead',at:Date.now()-60000}; BANNER_DISMISSED_SIG=''; setLayout('tabs', true); switchTab('office'); banner();`);
  assert.equal(app.el('#banner').hidden, false);
  assert.match(textOf(app.el('#banner')), /Chép --restart/, 'watch.sh ngừng phải có nút chép lệnh restart ngay trên banner');
  app.run(`$('#banner').kids.find(k=>k.onclick&&k.textContent==='✕').onclick({stopPropagation(){}});`);
  assert.equal(app.el('#banner').hidden, true, 'bấm ✕ ẩn tạm banner cho cảnh báo hiện tại');
  app.run(`S.agents[2].paused=true; banner();`);
  assert.equal(app.el('#banner').hidden, false, 'có cảnh báo mới thì banner hiện lại');
});

test('monitor-ui: hệ thống 11 Theme đồng bộ bảng màu PAL động, COLORS và SCENE_DIRTY', () => {
  const app = loadApp();
  const ids = Array.from(app.run('VALID_THEMES'));
  assert.deepEqual(ids, ['warm', 'gruvbox', 'everforest', 'catppuccin', 'nord', 'tokyonight', 'dracula', 'latte', 'matcha', 'cyber', 'hc']);
  const metaOk = app.run(`THEME_LIST.every(t => t.swatches.length === 5 && t.pal && typeof t.scheme === 'string' && t.name)`);
  assert.equal(metaOk, true, 'mỗi theme phải có đủ 5 swatch, pal, scheme và tên');
  assert.equal(app.run(`cleanTheme('khong-ton-tai')`), 'warm');

  // Chuyển sang Catppuccin khi đang ở tab mgr (Văn phòng ẩn) -> đổi dataset.theme, PAL, COLORS và đánh dấu SCENE_DIRTY
  app.run(`
    const owEl=$('#owner');$('#office').querySelector=s=>s==='#owner'?owEl:null;
    ['office','need','mgr','files','ops'].forEach(k=>{const p=$('#panel-'+k);p.dataset.tab=k;});
    S={project:'du-an',hasWorkflow:true,owner:[],masters:[],anomalies:[],watch:{state:'running',at:Date.now()},
      agents:[{id:'master-01',role:'master',mode:'manual',cliTool:'',running:false,paused:false,pending:[],note:''}],
      features:[{dir:'F-01-a',id:'F-01',title:'Auth OTP',status:'in_dev',stream:'',repos:[],master:'master-01',members:['master-01'],items:[]}]};
    S._all=S.features;
    SCENE_DIRTY=false;
    setLayout('tabs', false);
    switchTab('mgr');
    setTheme('catppuccin', true);
  `);
  assert.equal(app.ctx.document.documentElement.dataset.theme, 'catppuccin');
  assert.equal(app.ctx.localStorage.getItem('monitor.theme'), 'catppuccin');
  assert.equal(app.run('PAL.wall0'), '#2b2c40');
  assert.equal(app.run('PAL.plank1'), '#242536');
  assert.equal(app.run('OL'), '#0c0c14');
  assert.equal(app.run('COLORS[0]'), '#3366cc', 'theme tối phải chuyển bộ màu tính năng tối ưu nền tối');
  assert.equal(app.run('SCENE_DIRTY'), true, 'tab Văn phòng đang ẩn nên chỉ đánh dấu SCENE_DIRTY');

  // Đổi lại về warm -> khôi phục PAL_BASE và COLORS_BASE chuẩn mực
  app.run(`setTheme('warm', true);`);
  assert.equal(app.ctx.document.documentElement.dataset.theme, 'warm');
  assert.equal(app.run('PAL.wall0'), '#e9d9b8');
  assert.equal(app.run('PAL.lampShade'), '#ffe9b0');
  assert.equal(app.run('OL'), '#2b1d16');
  assert.equal(app.run('COLORS[0]'), '#2f6fe0');
});
