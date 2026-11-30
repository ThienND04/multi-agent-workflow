/* ---------- Đồ chơi cho thú cưng và tên trộm thò đầu qua cửa sổ ----------
 Chỉ để vui, chạy trong trình duyệt. Dùng khung đồ vật bấm được của 07-things.js (clk, THING_ACTS) như 07-widgets.js; hình là
 lưới chữ qua spriteSvg/fpart như quả bóng ở 07-play.js. Chó mèo chuột vẫn là CRIT của 04-pets.js: phần này chỉ đặt thêm đường
 đi, một chế độ của chó (toeat, eat: dogPlay gọi toyDogEat) và vài câu nói, không thêm chế độ cho mèo, chuột.
  - Bát ăn cạnh ổ chó (bấm): đổ hạt, chó chạy tới ăn "Măm măm…" (ngồi vẫy đuôi), hạt vơi dần.
  - Hang chuột (bấm): đặt phô mai; chuột thò ra, ngó rồi tha phô mai đi một vòng; mèo có thể ra đứng rình.
  - Mèo rảnh thỉnh thoảng vờn cuộn len lăn qua lại trước mặt.
  - Tên trộm: 5-10 phút một lần (chỉ khi funMotion()) thò mặt qua kính cửa sổ vài giây; chó thức thì sủa "Gâu!" và mặt cúi xuống,
    bấm vào mặt cũng đuổi được. Biển dưới đồng hồ đếm số lần đuổi hôm nay (localStorage, qua ngày thì về 0). Không có tên trộm đi lại.
  Tắt nút "Hoạt hình vui" hay bố cục đổi thì đưa mọi chế độ mới về như cũ (toysClear; setGraph đã đưa chó về đi dạo). Xem thử nhanh
  tên trộm bằng ?trom=1 trên địa chỉ trang.
  toyShooCount(raw,today), toyShooBump(raw,today), toyDayKey(d), toyThiefGap(rand,fast)   hàm thuần (kiểm trong test) */
const TOY_SHOO_KEY='monitor.thiefShoo';
const toyPad2=n=>String(n).padStart(2,'0');
// Ngày theo giờ máy, dạng 2026-12-01: đếm số lần đuổi theo ngày
const toyDayKey=d=>d.getFullYear()+'-'+toyPad2(d.getMonth()+1)+'-'+toyPad2(d.getDate());
// raw: chuỗi JSON {d:ngày,n:số lần} đã lưu (hay null, hay rác). Khác ngày hôm nay thì coi như 0
function toyShooCount(raw,today){
 try{const v=JSON.parse(raw);return v&&v.d===today&&Number.isInteger(v.n)&&v.n>0?v.n:0}catch(e){return 0}}
const toyShooBump=(raw,today)=>JSON.stringify({d:today,n:toyShooCount(raw,today)+1});
// Khoảng chờ tới lần thò đầu kế tiếp, rand trong [0,1): 5-10 phút; xem thử nhanh (?trom=1): 20-30 giây
const TOY_THIEF_MIN_MS=300000,TOY_THIEF_VAR_MS=300000,TOY_THIEF_FAST_MIN_MS=20000,TOY_THIEF_FAST_VAR_MS=10000;
const toyThiefGap=(rand,fast)=>fast?TOY_THIEF_FAST_MIN_MS+rand*TOY_THIEF_FAST_VAR_MS:TOY_THIEF_MIN_MS+rand*TOY_THIEF_VAR_MS;
const TOY_THIEF_FIRST_MS=8000; // lần đầu sau khi mở trang: chỉ khi xem thử nhanh; không thì theo toyThiefGap như các lần sau

const TOY={kibble:0,wantEat:false,eating:false,cheese:null,carry:null,yarn:null,yarnClock:0,thief:null,thiefClock:0,staticBowl:0,staticCheese:0};
const TOY_FAST=urlParam('trom')==='1';
TOY.thiefClock=TOY_FAST?TOY_THIEF_FIRST_MS:toyThiefGap(Math.random(),false);
const toyStoreGet=()=>{try{return localStorage.getItem(TOY_SHOO_KEY)}catch(e){return null}};
const toyShooToday=()=>toyShooCount(toyStoreGet(),toyDayKey(new Date()));
function toyShooAdd(){try{localStorage.setItem(TOY_SHOO_KEY,toyShooBump(toyStoreGet(),toyDayKey(new Date())))}catch(e){}}
const toyLaneY=()=>G&&G.get(BED)?G.get(BED).y:0;

/* ----- bát ăn của chó ----- */
// Bát đỏ 12x4 ô, đống hạt (nâu: k sáng, K giữa, j sẫm) nhô trên miệng bát, ba mức; vẽ 7 hàng, đáy bát ở hàng 7
const TOY_BOWL=['aaaaaaaaaaaa','arrrrrrrrrrd','.arrrrrrrrd.','..dddddddd..'];
const TOY_KIBBLE=['....kKk.....','..kKjKkKk...','.KkKkKjKkK..'];
const TOY_BOWL_INK={a:tint(PAL.xred,.18),r:PAL.xred,d:tint(PAL.xred,-.22),k:PAL.wood3,K:PAL.wood2,j:PAL.wood1};
const TOY_BOWL_X=BED_X-24,TOY_BOWL_W=12,TOY_BOWL_ROWS=TOY_KIBBLE.length+TOY_BOWL.length; // giữa bát: cạnh ổ chó, bên trái
const TOY_BOWL_DB=7; // đáy bát cách chân đồ góc nghỉ (b) ngần này: ngang chân ổ chó
const TOY_EAT_DX=8,TOY_EAT_TICKS=70,TOY_STATIC_MS=6000; // chó đứng cách bát ngần này; ăn 70 nhịp (3,5 giây); giảm chuyển động: hạt nằm ngần này
const toyBowlArt=level=>memoSprite('toy|bowl|'+level,()=>spriteSvg([fpart(TOY_KIBBLE.slice(TOY_KIBBLE.length-level),TOY_KIBBLE.length-level),fpart(TOY_BOWL,TOY_KIBBLE.length)],TOY_BOWL_INK));
const toyBowlAt=()=>'translate('+(TOY_BOWL_X-TOY_BOWL_W/2)+','+(wgLoungeB()+TOY_BOWL_DB-TOY_BOWL_ROWS)+')';
// Đổi hình bát ngay (hạt vơi dần lúc chó ăn) mà không dựng lại cả cảnh
function toyBowlDraw(){
 const g=$('#office').querySelector('.toyBowlArt');if(g)g.innerHTML=toyBowlArt(TOY.kibble)}
function toyBowlAct(){
 const top=wgLoungeB()+TOY_BOWL_DB-TOY_BOWL_ROWS;
 TOY.kibble=TOY_KIBBLE.length;toyBowlDraw();
 if(!funMotion()||!G||!CRIT.dog){wgSay(TOY_BOWL_X,top,'Hạt thơm! 🦴');
  clearTimeout(TOY.staticBowl);TOY.staticBowl=setTimeout(()=>{TOY.kibble=0;toyBowlDraw()},TOY_STATIC_MS);return}
 TOY.wantEat=true;TOY.eating=false;wgSay(TOY_BOWL_X,top,'Ăn thôi! 🦴')}
// Chó rảnh (đi dạo, ngủ, đang về ổ) và không bận chơi bóng, ghé cây nước, được vuốt: được gọi đi ăn
const toyDogFree=d=>['roam','sleep','bed'].includes(d.mode)&&!d.visit&&d.pet<=0&&!d.carry;
function toyBowlFrame(d){
 // đang đi ăn mà bố cục đổi, chó bị đưa về đi dạo (setGraph): đi ăn lại
 if(TOY.eating&&d.mode!=='toeat'&&d.mode!=='eat'){TOY.eating=false;if(TOY.kibble>0)TOY.wantEat=true}
 if(!TOY.wantEat||!MOTION_OK||!toyDogFree(d))return;
 TOY.wantEat=false;TOY.eating=true;d.mode='toeat';d.carry=false;
 goTo(d,nodeAt(TOY_BOWL_X-TOY_EAT_DX,toyLaneY()));say(d,'Gâu!',14)}
// dogPlay (07-play.js) gọi khi d.mode là toeat hay eat; true: chó đang bận ăn. Tới nơi thì ngồi quay mặt vào bát (sprite ngồi,
// đuôi vẫy), hạt vơi theo thời gian ăn còn lại
function toyDogEat(d,k){
 if(d.mode==='toeat'){
  if(d.path.length&&!move(d,k))return true;
  d.mode='eat';d.dir=1;d.wait=TOY_EAT_TICKS;say(d,'Măm măm…',TOY_EAT_TICKS)}
 else{
  d.dir=1;d.wait-=k;
  const left=Math.max(0,Math.ceil(TOY_KIBBLE.length*d.wait/TOY_EAT_TICKS));
  if(left!==TOY.kibble){TOY.kibble=left;toyBowlDraw()}
  if(d.wait<=0){TOY.kibble=0;TOY.eating=false;toyBowlDraw();d.mode='roam';d.wait=DOG_AFTER_PLAY;say(d,'Gâu! 😋',14)}}
 return true}

/* ----- phô mai ở hang chuột ----- */
// Miếng phô mai 9x5 ô (a bề mặt, b mặt cắt tối hơn, c lỗ), và miếng nhỏ chuột tha 5x3
const TOY_CHEESE=['.....aab.','..aaaaabb','aaaacaabb','aacaaaabb','bbbbbbbbb'],TOY_CHEESE_SMALL=['..aab','aaabb','bbbbb'];
const TOY_CHEESE_INK={a:PAL.sun,b:PAL.gold,c:tint(PAL.gold,-.3)};
const toyCheeseArt=(small)=>memoSprite('toy|cheese|'+(small?'s':'l'),()=>spriteSvg([fpart(small?TOY_CHEESE_SMALL:TOY_CHEESE,0)],TOY_CHEESE_INK));
const TOY_CHEESE_DX=12,TOY_CHEESE_DB=3; // phô mai nằm trên lối sát tường, cách hang bên phải ngần này, đáy thấp hơn lối ngần này
const TOY_HOLE_HIT={dx:8,y:106,w:32,h:22}; // vùng bấm quanh hang chuột (P ở build(): giữa x HOLE_X, y 113-118) và phô mai
const TOY_WAKE_TICKS=10,TOY_STALK_TICKS=120,TOY_STALK_CHANCE=.6,TOY_GRAB_DX=5; // chuột ra sau ~0,5 giây; mèo rình
const TOY_CARRY_DX=8,TOY_CARRY_DY=-4;
function toyCheeseAct(){
 const x=HOLE_X+TOY_CHEESE_DX,m=CRIT.mouse,c=CRIT.cat;
 if(TOY.cheese||TOY.carry){wgSay(HOLE_X,TOY_HOLE_HIT.y,'Chít! 🧀');return}
 TOY.cheese={x,seen:false};toyHoleDraw();
 if(!funMotion()||!m||!G){wgSay(HOLE_X,TOY_HOLE_HIT.y,'Phô mai! 🧀');
  clearTimeout(TOY.staticCheese);TOY.staticCheese=setTimeout(()=>{TOY.cheese=null;toyHoleDraw()},TOY_STATIC_MS);return}
 // chuột đang trốn thì ra sớm; mèo đang đi dạo thì có lúc ra đứng rình trước hang
 if(m.hidden&&m.mode==='hide')m.wait=Math.min(m.wait,TOY_WAKE_TICKS);
 if(c.mode==='roam'&&c.pet<=0&&!c.perch&&Math.random()<TOY_STALK_CHANCE){c.mode='guard';c.wait=TOY_STALK_TICKS;goTo(c,GUARD)}}
function toyHoleDraw(){
 const g=$('#office').querySelector('.toyCheeseArt');if(g)g.innerHTML=TOY.cheese?toyCheeseArt(false):''}
// Mỗi khung: chuột vừa ra khỏi hang (mode out) thì ngó rồi đi tới phô mai, tới nơi thì tha lên; tha đi suốt vòng, về hang thì thôi
function toyCheeseFrame(m){
 const ch=TOY.cheese;
 if(ch&&!m.hidden&&m.mode==='out'&&m.pet<=0){
  if(!ch.seen){ch.seen=true;say(m,'Chít?',10);goTo(m,nodeAt(ch.x,BASE_Y))}
  else if(Math.abs(m.x-ch.x)<=TOY_GRAB_DX&&Math.abs(m.y-BASE_Y)<=TOY_GRAB_DX){
   TOY.cheese=null;toyHoleDraw();say(m,'Chít! 🧀',14);toyCarryOn()}}
 if(TOY.carry){
  if(m.hidden||!funMotion())toyCarryOff();
  else TOY.carry.setAttribute('transform','translate('+(m.x+m.dir*TOY_CARRY_DX-2.5).toFixed(1)+','+(m.y+TOY_CARRY_DY-1.5).toFixed(1)+')')}}
function toyCarryOn(){
 if(TOY.carry)return;
 const g=document.createElementNS(SVGNS,'g');g.innerHTML=toyCheeseArt(true);petLayer('over').appendChild(g);TOY.carry=g}
function toyCarryOff(){if(TOY.carry){TOY.carry.remove();TOY.carry=null}}

/* ----- mèo vờn cuộn len ----- */
const TOY_YARN=['..bbb..','.bacbb.','bbcabbc','bcbbacb','.bbcbb.','..ccc..'];
const TOY_YARN_INK={a:tint(PAL.pink,.3),b:PAL.pink,c:tint(PAL.pink,-.22)};
const toyYarnArt=()=>memoSprite('toy|yarn',()=>spriteSvg([fpart(TOY_YARN,0)],TOY_YARN_INK));
const TOY_YARN_EVERY_MS=15000,TOY_YARN_CHANCE=.4,TOY_YARN_MS=6000,TOY_YARN_DX=14,TOY_YARN_STEP_MS=150,TOY_YARN_ROLL=[0,2,4,2,0,-2,-4,-2];
const TOY_YARN_W=7,TOY_YARN_H=6;
function toyYarnStart(c){
 if(TOY.yarn)return;
 const g=document.createElementNS(SVGNS,'g');g.innerHTML=toyYarnArt();petLayer('under').appendChild(g);
 TOY.yarn={g,t:0};c.wait=Math.max(c.wait,Math.ceil(TOY_YARN_MS/PET_TICK_MS)+20);say(c,'Meo~ 🧶',24)}
function toyYarnEnd(c){
 if(!TOY.yarn)return;
 TOY.yarn.g.remove();TOY.yarn=null;c.wait=15}
// Mèo bị làm phiền (chuột, chó, được vuốt, đi đâu đó) thì thôi
const toyCatBusy=c=>c.mode!=='roam'||c.path.length>0||c.pet>0||!!c.perch||c.free.length>0||c.jump>0;
function toyYarnFrame(c,dt){
 const y=TOY.yarn;
 if(!y){
  if((TOY.yarnClock-=dt)>0)return;
  TOY.yarnClock=TOY_YARN_EVERY_MS;
  if(MOTION_OK&&!toyCatBusy(c)&&Math.random()<TOY_YARN_CHANCE)toyYarnStart(c);
  return}
 if(toyCatBusy(c)||(y.t+=dt)>=TOY_YARN_MS){toyYarnEnd(c);return}
 const roll=TOY_YARN_ROLL[Math.floor(y.t/TOY_YARN_STEP_MS)%TOY_YARN_ROLL.length];
 y.g.setAttribute('transform','translate('+(c.x+c.dir*(TOY_YARN_DX+roll)-TOY_YARN_W/2).toFixed(1)+','+(c.y-TOY_YARN_H).toFixed(1)+')')}

/* ----- tên trộm thò đầu qua cửa sổ ----- */
// Mặt nạ đen che mắt (hàng 7-9; mắt vẽ sau nên lòng trắng vẫn hiện qua), mũ len đen. Đầu là đầu người thường (headFront)
const TOY_THIEF_LOOK={key:'thief',style:'short',hair:'#2b2b33',skin:'#e8b585',hat:'beanie',second:'#2a2a33',beard:'stubble',noSanta:true};
const TOY_MASK=['','','','','','','',at(6,'222222222222'),at(6,'222222222222'),at(6,'222222222222')];
const TOY_THIEF_PAL={c:'#3a3a48',i:'#3a3a48'};
const toyThiefArt=()=>memoSprite('toy|thief',()=>{
 const L=fullLook(TOY_THIEF_LOOK),[face,eyes]=headFront(L,'coder',0);
 return spriteSvg([face,fpart(TOY_MASK,0),eyes],pplPal(L,TOY_THIEF_PAL))});
// Chỗ thò đầu: nửa dưới ô kính bên phải của windowPane(152,18,80,46) (dưới thanh ngang giữa, tránh thanh dọc), cắt theo kính;
// đầu trồi lên từng bậc TOY_THIEF_STEP từ dưới mép kính. Toạ độ x0: giữa đầu (ô 12) ở giữa ô kính phải
const TOY_PANE={x:155,y:42,w:74,h:19};
const TOY_THIEF_X=199,TOY_THIEF_TOP=44,TOY_THIEF_DROP=20,TOY_THIEF_STEP=4;
const TOY_THIEF_OUCH='Ối! 😱';
const TOY_UP_STEP_MS=110,TOY_DOWN_STEP_MS=70,TOY_HOLD_MIN_MS=2500,TOY_HOLD_VAR_MS=2000,TOY_BARK_AFTER_MS=900;
const toyDogAwake=d=>d.mode!=='sleep'&&d.mode!=='nap'&&d.pose!=='sleep';
function toyThiefShow(){
 const g=document.createElementNS(SVGNS,'g');
 g.innerHTML='<defs><clipPath id="toyThiefClip"><rect x="'+TOY_PANE.x+'" y="'+TOY_PANE.y+'" width="'+TOY_PANE.w+'" height="'+TOY_PANE.h+'"/></clipPath></defs>'
  +'<g clip-path="url(#toyThiefClip)"><g class="toyThief" style="pointer-events:all;cursor:pointer"><title>Tên trộm: bấm để đuổi</title>'+R(TOY_THIEF_X+5,-1,14,16,'transparent')+toyThiefArt()+'</g></g>';
 $('#funDeco').appendChild(g);
 const face=g.querySelector('.toyThief');
 face.addEventListener('click',()=>toyThiefDuck(TOY_THIEF_OUCH,true));
 TOY.thief={g,face,phase:'up',t:0,step:0,hold:TOY_HOLD_MIN_MS+Math.random()*TOY_HOLD_VAR_MS,barked:false};
 toyThiefPlace()}
const toyThiefY=th=>TOY_THIEF_TOP+TOY_THIEF_DROP-TOY_THIEF_STEP*th.step;
function toyThiefPlace(){const th=TOY.thief;if(th)th.face.setAttribute('transform','translate('+TOY_THIEF_X+','+toyThiefY(th)+')')}
// Cúi xuống ngay (bị đuổi hay chó sủa). count: tính vào biển đếm
function toyThiefDuck(text,count){
 const th=TOY.thief;if(!th||th.phase==='down')return;
 // nhớ đang trồi tới bậc nào: bị đuổi lúc mới trồi nửa chừng thì thụt xuống từ đó, không nhảy vọt lên bậc cao nhất trước
 th.phase='down';th.t=0;th.from=th.step||0;
 if(count)toyShooAdd();
 wgSay(WG_AT.window.x+WG_AT.window.w/2,WG_AT.window.y,text);
 if(S)build()}
function toyThiefEnd(){
 if(TOY.thief){TOY.thief.g.remove();TOY.thief=null}
 TOY.thiefClock=toyThiefGap(Math.random(),TOY_FAST)}
const TOY_UP_STEPS=TOY_THIEF_DROP/TOY_THIEF_STEP;
function toyThiefFrame(dt,d){
 const th=TOY.thief;
 if(!th){if(funMotion()&&(TOY.thiefClock-=dt)<=0)toyThiefShow();return}
 if(!funMotion()){toyThiefEnd();return}
 th.t+=dt;
 if(th.phase==='up'){
  th.step=Math.min(TOY_UP_STEPS,Math.floor(th.t/TOY_UP_STEP_MS));
  if(th.step>=TOY_UP_STEPS){th.phase='hold';th.t=0}}
 else if(th.phase==='hold'){
  // chó thức thì sủa một lần rồi mặt cúi xuống; chó ngủ thì mặt cứ thò, hết giờ mới rút
  if(!th.barked&&th.t>=TOY_BARK_AFTER_MS&&toyDogAwake(d)){th.barked=true;say(d,'Gâu!',14);toyThiefDuck(TOY_THIEF_OUCH,true);return}
  if(th.t>=th.hold){th.phase='down';th.t=0;th.from=TOY_UP_STEPS}}
 else{
  const from=th.from==null?TOY_UP_STEPS:th.from;
  th.step=Math.max(0,Math.min(from,TOY_UP_STEPS)-Math.floor(th.t/TOY_DOWN_STEP_MS)-1);
  if(th.t>=from*TOY_DOWN_STEP_MS){toyThiefEnd();return}}
 toyThiefPlace()}
// Biển đếm dưới đồng hồ (chỉ hiện khi hôm nay đã đuổi được lần nào)
// biển treo sát dưới đồng hồ, đáy ở y=62 (CLOCK_Y+CLOCK_R+dy+h): bong bóng trạng thái của người ở cây nước bắt đầu từ
// COOLER_Y-18 = 62, biển cao hơn thì đè lên bong bóng của người thứ 4, 5 (x 246-290)
const TOY_SIGN={w:38,h:9,dy:1};
function toySign(n){
 if(n<1)return '';
 const x=CLOCK_X-TOY_SIGN.w/2,y=CLOCK_Y+CLOCK_R+TOY_SIGN.dy;
 return R(CLOCK_X-1,y-2,PX,2,PAL.wood0)+RR(x,y,TOY_SIGN.w,TOY_SIGN.h,PX,PAL.parch,K(.8))+R(x+PX,y+PX,TOY_SIGN.w-2*PX,PX,tint(PAL.parch,.4))+T(CLOCK_X,y+7,6,PAL.ink,'TRỘM ×'+n)}

/* ----- vùng bấm và vòng lặp ----- */
function toysBuild(){
 const svg=$('#office');if(!svg||!FUN.loungeY)return;
 const b=wgLoungeB(),bw=TOY_BOWL_W,h=TOY_HOLE_HIT,top=b+TOY_BOWL_DB-TOY_BOWL_ROWS;
 const cheese='<g class="toyCheeseArt" transform="translate('+(HOLE_X+TOY_CHEESE_DX-4.5)+','+(BASE_Y+TOY_CHEESE_DB-5)+')">'+(TOY.cheese?toyCheeseArt(false):'')+'</g>';
 svg.insertAdjacentHTML('beforeend','<g id="toyLayer">'
  +clk('bowl','',TOY_BOWL_X-bw/2-2,top-1,bw+4,TOY_BOWL_ROWS+2,'Bát ăn của chó: bấm để đổ hạt','<g class="toyBowlArt" transform="'+toyBowlAt()+'">'+toyBowlArt(TOY.kibble)+'</g>')
  +clk('cheese','',HOLE_X-h.dx,h.y,h.w,h.h,'Hang chuột: bấm để đặt phô mai',cheese)
  +toySign(toyShooToday())+'</g>')}
function toysFrame(dt){
 const d=CRIT.dog,c=CRIT.cat,m=CRIT.mouse;if(!d||!G)return;
 toyBowlFrame(d);toyCheeseFrame(m);toyYarnFrame(c,dt);toyThiefFrame(dt,d)}
// Tắt nút "Hoạt hình vui": bỏ phô mai, hạt, cuộn len, tên trộm; chó đang đi ăn thì thôi (không đứng ngẩn ra ở bát)
function toysClear(){
 clearTimeout(TOY.staticBowl);clearTimeout(TOY.staticCheese);
 TOY.kibble=0;TOY.wantEat=false;TOY.eating=false;TOY.cheese=null;toyCarryOff();
 if(CRIT.dog&&(CRIT.dog.mode==='toeat'||CRIT.dog.mode==='eat')){CRIT.dog.mode='roam';CRIT.dog.path=[];CRIT.dog.wait=DOG_AFTER_PLAY}
 if(CRIT.cat)toyYarnEnd(CRIT.cat);
 if(TOY.thief)toyThiefEnd()}
Object.assign(THING_ACTS,{bowl:toyBowlAct,cheese:toyCheeseAct});
funAddon({frame:toysFrame,build:toysBuild,clear:toysClear});
