// Nạp các file monitor-ui/js theo thứ tự tên trong vm rồi kiểm: lưới tóc ≤ 24 ô, áo đúng 12 ô (hàng vai 10),
// dựng thử mọi dáng × kiểu tóc × kiểu áo × dáng cầm đồ, thú cưng mọi dáng. In lỗi; không lỗi thì in số ký tự đã dựng.
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2];
const files = fs.readdirSync(dir).filter(n => /^\d\d-[a-z-]+\.js$/.test(n)).sort();
const src = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const el = () => ({ addEventListener() {}, setAttribute() {}, appendChild() {}, classList: { toggle() {}, add() {}, remove() {} }, style: {}, querySelector: () => null, querySelectorAll: () => [] });
const ctx = { window: { addEventListener() {} }, document: { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener() {}, createElementNS: el, createElement: el, body: el(), documentElement: el(), hidden: false },
  console, navigator: {}, location: { search: '', hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }), setInterval() {}, setTimeout() {}, clearTimeout() {},
  requestAnimationFrame() {}, performance: { now: () => 0 }, fetch: () => new Promise(() => {}), localStorage: { getItem: () => null, setItem() {} }, EventSource: function () { return el(); }, URLSearchParams, URL, UI_TOKEN: 'x' };
vm.createContext(ctx);
try { vm.runInContext(src, ctx, { filename: 'app.js' }); } catch (e) { console.log('LOAD ERROR', e.message); }
vm.runInContext(`
var __out=[];
const chk=(name,g,w,exact)=>g.forEach((r,i)=>{const e=edges(r);if(r.length>(w||24))__out.push(name+' row '+i+' len '+r.length);
 if(exact&&e&&i>0&&e[1]-e[0]+1!==12&&i<11)__out.push(name+' row '+i+' width '+(e[1]-e[0]+1)+' (cần 12)');
 if(exact&&e&&i===0&&e[1]-e[0]+1!==10)__out.push(name+' row 0 width '+(e[1]-e[0]+1)+' (cần 10)')});
Object.entries(HAIR_FRONT).forEach(([k,g])=>{chk('hair '+k,g);chk('back '+k,hairBack(k))});
[...HAIR_M,...HAIR_F].forEach(k=>{if(!HAIR_FRONT[k])__out.push('pool style thiếu lưới: '+k)});
Object.entries(HATS).forEach(([k,h])=>{chk('hat '+k,h.f);if(h.b)chk('hatB '+k,h.b)});
Object.entries(BEARDS).forEach(([k,g])=>chk('beard '+k,g));
BEARD_POOL.forEach(k=>{if(!BEARDS[k])__out.push('beard pool thiếu: '+k)});
Object.entries(WEAR).forEach(([k,d])=>{if(!d.f||!d.b)__out.push('wear thiếu f/b: '+k);else{chk('wearF '+k,d.f,24,true);chk('wearB '+k,d.b,24,true)}});
Object.entries(WEAR_BY_ROLE).forEach(([r,ks])=>ks.forEach(k=>{if(!WEAR[k])__out.push('role '+r+' thiếu áo '+k)}));
let n=0;
for(const build of Object.keys(BUILDS))for(const st of Object.keys(HAIR_FRONT))for(const kind of Object.keys(WEAR)){
 const role=Object.keys(WEAR_BY_ROLE).find(r=>WEAR_BY_ROLE[r].includes(kind));
 const L={key:build+st+kind,style:st,build,fem:st.length%2===0,skirt:true,glasses:true,beard:'beard',earring:true,clip:true,hat:Object.keys(HATS)[0]};
 L.variant=WEAR_BY_ROLE[role].indexOf(kind);
 for(const h of ['','cup','paper','lens','book','cheer','sit'])n+=standFront(100,50,L,role,'#2f6fe0',h).length;
 n+=standBack(1,1,L,role,'#1f9a6e').length;
 for(const p of ['type','wait','idle','hand','stretch'])n+=sitBack(1,1,L,role,'#1f9a6e',p).length;}
for(const p of ['stand','raise','crack','whistle'])n+=foremanBody(p).length;
for(let i=0;i<40;i++){const L=look('agent-'+i);n+=standFront(0,0,L,'coder','#2f6fe0','').length;}
if(typeof dogArt==='function'){for(const p of ['walk','sit','sleep','roll'])for(const fr of [0,1])for(const w of [0,1])n+=dogArt(p,fr,w,true).length+dogArt(p,fr,w,false).length;
 for(const p of ['walk','sit','sleep'])for(const fr of [0,1])n+=catArt(p,fr,false,false).length+catArt(p,fr,true,true).length;
 for(const fr of [0,1])n+=mouseArt(fr,false).length+mouseArt(fr,true).length;}
__out.push('rendered chars '+n);
`, ctx);
console.log(ctx.__out.join('\n'));
