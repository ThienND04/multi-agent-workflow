/* ---------- Đồ vật bấm cho vui: cửa sổ đổi thời tiết, đèn tường, chậu cây, poster SHIP IT, máy cà phê, máy bán nước ----------
 Chỉ để vui (không mang thông tin của dự án), dùng chung khung đồ vật bấm được của 07-things.js: clk() vẽ vùng bấm (khung chọn
 vàng khi rê chuột hay Tab tới), Enter/Space/bấm gọi objAct() và objAct() chuyển cho THING_ACTS[act](key). Bấm đồ vật không ném
 bóng cho chó (officeFloorClick bỏ qua .obj). Phần chuyển động chỉ chạy khi funMotion(); không thì chỉ đổi trạng thái và hiện
 bong bóng giấy (thingSay).
 Cảnh #office vẽ lại 3 giây một lần, nên mọi thứ ở đây hoặc là trạng thái (WG) vẽ lại theo mỗi lần dựng, hoặc là hiệu ứng ở
 lớp #funDeco (không bị thay). Vị trí các đồ vật chép từ nơi vẽ chúng (bảng WG_AT): bố cục đổi thì sửa ở bảng đó.
  wgBuild()                     funAddon.build: lớp vùng bấm của mọi đồ vật ở đây (nối vào cuối #office), đèn tường tắt thì
                                ẩn quầng sáng và nhuộm chụp đèn
  wgPlant(art,x,b)              03-office.js bọc hình chậu cây trên tường để lắc và nở hoa
  wgSnowy(snow), wgRainFx(...)  windowPane() (02-art.js): tuyết, mưa theo lựa chọn của bạn (nhớ trong trình duyệt)
  wgNextWeather, wgCleanWeather, wgEffectiveWeather   hàm thuần (kiểm trong test) */
const WG_WEATHER_KEY='monitor.weather';
const WG_WEATHERS=['auto','rain','snow','clear'];
const WG_WEATHER_NAME={auto:'tự động',rain:'mưa',snow:'tuyết',clear:'quang đãng'};
// Vòng: tự động → mưa → tuyết → quang đãng → tự động. Giá trị lạ (bị sửa tay trong localStorage) coi như tự động
const wgCleanWeather=v=>WG_WEATHERS.includes(v)?v:'auto';
const wgNextWeather=cur=>WG_WEATHERS[(WG_WEATHERS.indexOf(cur)+1)%WG_WEATHERS.length];
// Trời thật sự vẽ: tự động theo mùa (Noel có tuyết như trước), còn lại theo lựa chọn
const wgEffectiveWeather=(mode,snowSeason)=>mode==='auto'?(snowSeason?'snow':'clear'):mode;
// localStorage có thể bị chặn (chế độ riêng tư): bỏ qua, chỉ là tuỳ chọn hiển thị
function wgStoreGet(key){try{return localStorage.getItem(key)}catch(e){return null}}
function wgStoreSet(key,value){try{localStorage.setItem(key,value)}catch(e){}}
const WG={weather:wgCleanWeather(wgStoreGet(WG_WEATHER_KEY)),lampOff:new Set(),wiggleAt:-Infinity,bloomUntil:0,fx:new Set(),rocketStop:null};

// Chỗ của từng đồ vật, đúng chỗ nơi vẽ nó: cửa sổ windowPane(152,18,80,46) kể cả rèm; sconce(x,30); chậu cây plantBig(616,FLOOR_Y);
// poster(560,16) rộng 34 cao 44; máy cà phê RR(x+3,54,20,26) của pantry(102); máy bán nước ở góc nghỉ RR(538,b-52,40,52)
// (b = chân đồ góc nghỉ = FUN.loungeY + WG_LOUNGE_DB)
const WG_AT={window:{x:144,y:14,w:96,h:54},lampL:{x:134,y:30},lampR:{x:604,y:30},plant:{x:616},
 poster:{x:560,y:16,w:34,h:44},coffee:{x:105,y:54,w:20,h:26},vending:{x:538,w:40,h:52}};
const WG_LOUNGE_DB=36;
// Cảnh rộng theo cửa sổ (03-office.js sceneLayout): đồ bên phải tường (đèn phải, poster, chậu cây lớn) và đồ góc phải của góc nghỉ
// (máy bán nước) được vẽ dời sang phải DX = W - W_MIN. Toạ độ ở WG_AT là theo cảnh gốc 720; wgAt cộng DX cho những món đó
const WG_RIGHT=new Set(['lampR','plant','poster','vending']);
const wgDX=()=>Math.max(0,W-W_MIN);
const wgAt=k=>WG_RIGHT.has(k)?Object.assign({},WG_AT[k],{x:WG_AT[k].x+wgDX()}):WG_AT[k];
const WG_LAMP_HIT={dx:7,top:10,w:14,h:20},WG_LAMP_MATCH_DX=3; // vùng bấm quanh chụp đèn; khớp quầng sáng, chụp đèn theo x
const WG_LAMP_OFF=PAL.wall2;
const WG_WIGGLE_MS=900,WG_BLOOM_MS=90000,WG_BLOOM_CHANCE=.4;
const WG_PLANT_HIT={dx:12,top:52}; // vùng bấm quanh chậu cây: nửa rộng, cao tính từ chân
const WG_SAY_MIN_TOP=THING_SAY_DY+1; // bong bóng của đồ vật sát mép trên cảnh thì đẩy xuống, không bị cắt
const wgSay=(x,top,text)=>thingSay(x,Math.max(top,WG_SAY_MIN_TOP),text);
const wgLoungeB=()=>FUN.loungeY+WG_LOUNGE_DB;

/* ----- cửa sổ: tự động → mưa → tuyết → quang đãng ----- */
// windowPane() gọi: tuyết có theo lựa chọn không (tự động thì như mùa: snowSeason)
const wgSnowy=snowSeason=>wgEffectiveWeather(WG.weather,snowSeason)==='snow';
// Mưa trong khung kính: trời xám phủ lên mặt trời, mây xám ô cờ, 18 vạch 2x6 (1x3 PX) rơi 6 đơn vị mỗi khung, ba khung
// nối nhau (CSS .rainf, steps) như tuyết; không được chuyển động thì chỉ khung đầu. Vẽ sau mặt trời, trước đồi
const WG_RAIN_N=18,WG_RAIN_FRAMES=3,WG_RAIN_FALL=6,WG_RAIN_PERIOD=.6,WG_RAIN_DROP_H=6,WG_RAIN_TOP=14;
function wgRainFx(x,y,w,h,blink,snowSeason){
 if(wgEffectiveWeather(WG.weather,snowSeason)!=='rain')return '';
 const cover=NIGHT?PAL.night1:PAL.metal1,cloud=NIGHT?PAL.night0:PAL.metal0,drop=NIGHT?PAL.night2:PAL.sky2;
 const ix=x+3,iy=y+3,iw=w-6,ih=h-6;
 let s=R(ix,iy,iw,ih,cover)+dither(ix,iy,iw,PX*8,cloud)+R(ix,iy,iw,PX,cloud)+E(ix+14,iy+7,12,4,cloud)+E(ix+44,iy+5,14,5,cloud)+E(ix+64,iy+8,9,4,cloud);
 const cols=Math.floor((iw-4)/PX),rows=Math.floor((ih-WG_RAIN_TOP-WG_RAIN_DROP_H)/PX);
 const frame=k=>{let g='';for(let i=0;i<WG_RAIN_N;i++)g+=R(px(ix+2)+PX*((i*11+3)%cols),iy+WG_RAIN_TOP+PX*((i*i*3+i*5+k*WG_RAIN_FALL/PX)%rows),PX,WG_RAIN_DROP_H,drop);return g};
 if(!blink)return s+frame(0);
 for(let k=0;k<WG_RAIN_FRAMES;k++)s+='<g class="rainf"'+animSync(WG_RAIN_PERIOD,-k*WG_RAIN_PERIOD/WG_RAIN_FRAMES)+'>'+frame(k)+'</g>';
 return s}
function wgWindowAct(){
 WG.weather=wgNextWeather(WG.weather);wgStoreSet(WG_WEATHER_KEY,WG.weather);
 const w=WG_AT.window;wgSay(w.x+w.w/2,w.y,'Trời: '+WG_WEATHER_NAME[WG.weather]+(WG.weather==='rain'?' ☔':WG.weather==='snow'?' ❄️':WG.weather==='clear'?' ☀️':''));
 if(S)build()}

/* ----- đèn tường: bật tắt (chỉ quầng sáng và chụp đèn; lớp tối "watch.sh ngừng" của build() không đụng tới) ----- */
// Quầng sáng đêm là path fill url(#glow) ở build(); chụp đèn là path màu #ffe9b0 ở sconce(): tìm theo hộp bao có tâm gần x của đèn
function wgLampSync(svg){
 const dim=WG.lampOff;if(!dim.size)return;
 // quầng sáng vẽ ở toạ độ tuyệt đối (đã cộng DX), chụp đèn nằm trong nhóm đã dời (getBBox trả toạ độ gốc): khớp cả hai
 const lamps=['lampL','lampR'].filter(k=>dim.has(k)).flatMap(k=>[WG_AT[k].x,wgAt(k).x]);
 try{svg.querySelectorAll('path[fill="url(#glow)"],path[fill="#ffe9b0"],path.lampShade').forEach(p=>{
  const b=p.getBBox(),cx=b.x+b.width/2;
  if(!lamps.some(x=>Math.abs(cx-x)<=WG_LAMP_MATCH_DX))return;
  if(p.getAttribute('fill')==='url(#glow)')p.setAttribute('visibility','hidden');else p.setAttribute('fill',PAL.wall2)})}catch(e){}}
function wgLampAct(key){
 const off=WG.lampOff.has(key);off?WG.lampOff.delete(key):WG.lampOff.add(key);
 const l=wgAt(key);wgSay(l.x,l.y-9,off?'Đèn bật 💡':'Đèn tắt 🌑');
 if(S)build()}

/* ----- chậu cây: lắc bằng bậc (CSS .wgwig), có lúc nở hoa ----- */
// Hoa nở: dấu cộng 3x3 PX có nhụy, ở đầu lá (toạ độ so với giữa chậu và chân)
const WG_BLOOM_AT=[[-14,-46,'pink'],[10,-48,'xred'],[-4,-58,'gold'],[3,-52,'pink'],[15,-30,'xred'],[-16,-32,'gold']];
function wgBlooms(x,b){
 let s='';WG_BLOOM_AT.forEach(([dx,dy,c])=>{const fx=x+dx,fy=b+dy;
  s+=P('M'+(fx+2)+' '+fy+'h2v2h2v2h-2v2h-2v-2h-2v-2h2z',PAL[c],K(1))+R(fx+2,fy+2,PX,PX,PAL.paper)});
 return s}
// build() truyền hình chậu cây (hay cây thông Noel, cây đào Tết) và chỗ của nó; bọc lại để lắc, nở hoa đè lên. Đang lắc thì
// hoạt hình bắt đầu ở đúng nhịp đã trôi (animation-delay âm), lần dựng lại 3 giây một lần không làm nó chạy lại từ đầu
function wgPlant(art,x,b){
 const age=Date.now()-WG.wiggleAt,wig=funMotion()&&age<WG_WIGGLE_MS;
 return '<g class="wgplant'+(wig?' wgwig" style="animation-delay:-'+(age/1000).toFixed(2)+'s':'')+'">'+art+(Date.now()<WG.bloomUntil&&!SEASON?wgBlooms(x,b):'')+'</g>'}
function wgPlantAct(){
 const bloom=!SEASON&&Math.random()<WG_BLOOM_CHANCE,p=wgAt('plant');
 WG.wiggleAt=Date.now();if(bloom)WG.bloomUntil=Date.now()+WG_BLOOM_MS;
 wgSay(p.x,FLOOR_Y-WG_PLANT_HIT.top,bloom?'Nở hoa rồi! 🌸':SEASON==='noel'?'Ho ho ho! 🎄':SEASON==='tet'?'Chúc mừng năm mới! 🌸':'Lắc lư… 🌱');
 if(S)build()}

/* ----- hiệu ứng ở lớp #funDeco: đều gỡ khi tắt nút "Hoạt hình vui" (wgClear) ----- */
function wgFxAdd(g,ms){
 $('#funDeco').appendChild(g);WG.fx.add(g);
 setTimeout(()=>{g.remove();WG.fx.delete(g)},ms)}
function wgFxG(svg,ms){const g=document.createElementNS(SVGNS,'g');g.innerHTML=svg;wgFxAdd(g,ms);return g}
const wgStep=(n,ms,from,to)=>({keyframes:[{transform:'translate('+from[0]+'px,'+from[1]+'px)'},{transform:'translate('+to[0]+'px,'+to[1]+'px)'}],opts:{duration:ms,easing:'steps('+n+')',fill:'forwards'}});

/* ----- poster SHIP IT: tên lửa pixel phóng ra khỏi cảnh ----- */
// Tên lửa 8x14 ô, vẽ gấp đôi (mỗi ô 1 PX): mũi đỏ, thân trắng bóng xám bên phải, cửa sổ xanh, hai cánh đỏ; lửa hai khung
const WG_ROCKET=['...rr...','..rrrr..','..wwWW..','.wwwwWW.','.wbbbWW.','.wbbbWW.','.wwwwWW.','.wwwwWW.','fwwwwWWf','ffwwWWff','f.wwWW.f'];
const WG_FLAME=[['..oyyo..','...oo...'],['..oooo..','...yy...','....o...']];
const WG_ROCKET_INK={r:PAL.xred,w:PAL.paper,W:PAL.metal2,b:PAL.sky1,f:tint(PAL.xred,-.22),o:PAL.gold,y:PAL.sun};
const WG_ROCKET_SCALE=2,WG_ROCKET_STEPS=14,WG_ROCKET_MS=1900,WG_ROCKET_HOLD=.25,WG_ROCKET_DX=28,WG_ROCKET_DY=-84,WG_SMOKE_MS=600,WG_SMOKE_STEPS=3;
const wgRocketArt=k=>memoSprite('wg|rocket|'+k,()=>spriteSvg([fpart(WG_ROCKET,0),fpart(WG_FLAME[k],WG_ROCKET.length)],WG_ROCKET_INK));
function wgPosterAct(){
 const p=wgAt('poster'),x0=p.x+p.w/2-WG_ROCKET[0].length*WG_ROCKET_SCALE/2,y0=p.y+p.h/2-WG_ROCKET.length*WG_ROCKET_SCALE/2;
 wgSay(p.x+p.w/2,p.y,'Ship it! 🚀');
 if(!funMotion()||WG.rocketStop)return;
 const g=document.createElementNS(SVGNS,'g'),flames=[0,1].map(k=>{const f=document.createElementNS(SVGNS,'g');f.innerHTML='<g transform="scale('+WG_ROCKET_SCALE+')">'+wgRocketArt(k)+'</g>';g.appendChild(f);return f});
 let frame=0;const show=()=>flames.forEach((f,k)=>f.setAttribute('visibility',k===frame%2?'visible':'hidden'));show();
 $('#funDeco').appendChild(g);WG.fx.add(g);
 // một phần tư đầu đứng yên nháy lửa (nổ máy), rồi bay lên theo bậc; cảnh chỉ cao tới mép trên nên bay hết là ra khỏi cảnh
 const at0='translate('+x0+'px,'+y0+'px)';
 const a=g.animate([{transform:at0},{transform:at0,offset:WG_ROCKET_HOLD},{transform:'translate('+(x0+WG_ROCKET_DX)+'px,'+(y0+WG_ROCKET_DY)+'px)'}],{duration:WG_ROCKET_MS,easing:'steps('+WG_ROCKET_STEPS+')',fill:'forwards'});
 // mỗi bậc một cái lửa khác và một cụm khói ở chỗ vừa rời đi
 const tick=setInterval(()=>{frame++;show();const u=Math.max(0,Math.min(1,(a.currentTime/WG_ROCKET_MS-WG_ROCKET_HOLD)/(1-WG_ROCKET_HOLD))),sx=x0+WG_ROCKET_DX*u,sy=y0+WG_ROCKET_DY*u+WG_ROCKET.length*WG_ROCKET_SCALE+PX;
  const s=document.createElementNS(SVGNS,'g');s.innerHTML=R(px(sx)+WG_ROCKET[0].length-PX,px(sy),2*PX,2*PX,PAL.metal2)+R(px(sx)+WG_ROCKET[0].length+PX,px(sy)+PX,PX,PX,PAL.paper);
  wgFxAdd(s,WG_SMOKE_MS);s.animate([{opacity:1},{opacity:0}],{duration:WG_SMOKE_MS,easing:'steps('+WG_SMOKE_STEPS+')',fill:'forwards'})},WG_ROCKET_MS/WG_ROCKET_STEPS);
 // wgClear gọi WG.rocketStop khi tắt nút: dừng nhịp lửa, khói (gỡ hình không huỷ hoạt hình)
 const done=()=>{clearInterval(tick);a.cancel();g.remove();WG.fx.delete(g);WG.rocketStop=null};
 WG.rocketStop=done;a.onfinish=done}

/* ----- máy cà phê: bốc khói, người rảnh ở cây nước đi tới pha rồi về ----- */
const WG_STEAM_MS=2600;
function wgCoffeeAct(){
 const m=WG_AT.coffee;
 if(!funMotion()){wgSay(m.x+m.w/2,m.y,'Cà phê nóng ☕');return}
 // khói bốc lên ngay (cùng hình với khói khi có người pha: CSS .steam), người rảnh tới sau nếu có
 wgFxG('<g class="steam">'+RR(COFFEE_STEAM_X-2.5,COFFEE_STEAM_Y,1.4,6,.7,'rgba(255,255,255,.85)')+RR(COFFEE_STEAM_X+1,COFFEE_STEAM_Y-3,1.4,6,.7,'rgba(255,255,255,.7)')+'</g>',WG_STEAM_MS);
 const spot=funPick([...FUN.spots.values()].filter(funCanLeave));
 if(!spot||funCount('trip')>=FUN_MAX_AWAY){wgSay(m.x+m.w/2,m.y,'Pha cà phê… ☕');return}
 const seat=funFreeSeats(spot).find(s=>s.name==='coffee');
 if(!seat){wgSay(m.x+m.w/2,m.y,'Có người đang pha rồi ☕');return}
 const a=funBorrow(spot,'trip');a.seat=seat;
 funWalk(a,{x:seat.x,y:funSeatY(seat.def)},()=>funArrive(a))}

/* ----- máy bán nước: rơi một lon ----- */
// Lon 5x8 ô vẽ gấp đôi: thân màu, nắp kim loại, dải trắng giữa. Ba màu chọn ngẫu nhiên
const WG_CAN=['.mmm.','mmmmm','bbbbb','bwwwb','bwwwb','bbbbb','bbbbb','.ccc.'];
const WG_CAN_COLORS=[PAL.xred,PAL.sky0,PAL.leaf1];
const WG_CAN_SCALE=2,WG_CAN_STEPS=6,WG_CAN_FALL_MS=500,WG_CAN_STAY_MS=3500,WG_CAN_FROM_DY=-44,WG_CAN_TO_DY=-13,WG_CAN_X=554;
const wgCanArt=c=>memoSprite('wg|can|'+c,()=>spriteSvg([fpart(WG_CAN,0)],{m:PAL.metal2,b:c,c:PAL.metal1,w:PAL.paper}));
function wgVendingAct(){
 const v=wgAt('vending'),b=wgLoungeB(),cx=WG_CAN_X+wgDX();
 wgSay(cx,b-v.h,'Cạch! 🥤');
 if(!funMotion()||!FUN.loungeY)return;
 const x=cx-WG_CAN[0].length*WG_CAN_SCALE/2,g=document.createElementNS(SVGNS,'g');
 g.innerHTML='<g transform="scale('+WG_CAN_SCALE+')">'+wgCanArt(funPick(WG_CAN_COLORS))+'</g>';
 wgFxAdd(g,WG_CAN_FALL_MS+WG_CAN_STAY_MS);
 g.animate([{transform:'translate('+x+'px,'+(b+WG_CAN_FROM_DY)+'px)'},{transform:'translate('+x+'px,'+(b+WG_CAN_TO_DY)+'px)'}],
  {duration:WG_CAN_FALL_MS,easing:'steps('+WG_CAN_STEPS+')',fill:'forwards'})}

/* ----- vùng bấm, dựng sau mỗi lần vẽ #office (funAddon.build: FUN.spots, FUN.loungeY đã đủ) ----- */
function wgHits(){
 const w=WG_AT.window,l=WG_LAMP_HIT,p=wgAt('plant'),po=wgAt('poster'),c=WG_AT.coffee,v=wgAt('vending'),b=wgLoungeB();
 const lamp=k=>clk('lamp',k,wgAt(k).x-l.dx,wgAt(k).y-l.top,l.w,l.h,'Đèn tường: bấm để '+(WG.lampOff.has(k)?'bật':'tắt'));
 return clk('window','',w.x,w.y,w.w,w.h,'Cửa sổ: bấm để đổi thời tiết (đang: '+WG_WEATHER_NAME[WG.weather]+')')
  +lamp('lampL')+lamp('lampR')
  +clk('plant','',p.x-WG_PLANT_HIT.dx,FLOOR_Y-WG_PLANT_HIT.top,2*WG_PLANT_HIT.dx,WG_PLANT_HIT.top,'Chậu cây: bấm cho nó lắc lư')
  +clk('poster','',po.x,po.y,po.w,po.h,'Poster SHIP IT: bấm để phóng tên lửa')
  +clk('coffee','',c.x,c.y,c.w,c.h,'Máy cà phê: bấm để pha cà phê')
  +clk('vending','',v.x,b-v.h,v.w,v.h,'Máy bán nước: bấm để rơi một lon')}
function wgBuild(){
 const svg=$('#office');if(!svg||!FUN.loungeY)return;
 wgLampSync(svg);
 svg.insertAdjacentHTML('beforeend','<g id="wgLayer">'+wgHits()+'</g>')}
// Tắt nút "Hoạt hình vui": bỏ mọi hiệu ứng đang bay (tên lửa, lon, khói)
function wgClear(){if(WG.rocketStop)WG.rocketStop();WG.fx.forEach(g=>g.remove());WG.fx.clear()}
Object.assign(THING_ACTS,{window:wgWindowAct,lamp:wgLampAct,plant:wgPlantAct,poster:wgPosterAct,coffee:wgCoffeeAct,vending:wgVendingAct});
funAddon({build:wgBuild,clear:wgClear});
