/* ---------- Vuốt ve chó mèo chuột, ném bóng cho chó, chó mèo với người, máy bay giấy, máy cà phê bốc khói ----------
 Chỉ để vui, chạy hoàn toàn trong trình duyệt, không đọc ghi gì thêm. Chó mèo chuột vẫn ở lớp #pets và đi trong vòng
 critLoop (nhịp PET_TICK_MS, chạy cả khi tắt nút: chúng có từ trước hoạt hình vui); phần này thêm vào đó:
  - Bấm con vật (poke): nút "Hoạt hình vui" bật thì vuốt ve: bàn tay của bạn vuốt qua lại, tim bay lên, con vật đứng yên;
    bấm liền tay (dưới PET_COMBO_MS) thì vui thêm một bậc, thêm tim, chó lăn ra ngửa bụng. Tắt nút thì chỉ kêu như cũ.
    Giảm chuyển động: tay, tim đứng yên, chó không đổi dáng; mèo vẫn nhắm mắt, chuột vẫn đỏ má (chỉ là hình tĩnh).
  - Bấm sàn trống ở #office (không phải nhân vật, bàn BẠN, tiêu đề khối, tường; không phải kéo chuột hay bôi đen chữ): bạn
    ném bóng từ bàn BẠN tới đó, bóng nảy rồi lăn tới điểm gần nhất trên lối chó mèo, chó chạy tới ngậm về thảm đỏ dưới bàn
    bạn, nhả ra rồi ngồi vẫy đuôi. Giảm chuyển động: bóng hiện ở chỗ bấm, chó sủa "Gâu! 🎾" tại chỗ, không chạy.
  - Mỗi PET_SOCIAL_EVERY_MS (chỉ khi funMotion()): chó ghé một người rảnh ở cây nước, được xoa đầu (tim, một câu); hoặc mèo
    trèo lên bàn người đang chờ (đi dọc mép bàn từ lối dọc gần hơn, không băng qua biển tên) hay nhảy lên sofa, ghế lười.
    Lúc ra khỏi lối của chúng, con vật mang class nohit (không nhận chuột): bấm vào đó vẫn mở chi tiết nhân vật bên dưới.
    Quản đốc quất roi cạnh bàn có mèo thì mèo giật mình bỏ chạy.
  - Máy bay giấy giữa hai người không bận cùng dãy bàn (lớp #funFly); máy cà phê bốc khói khi có người đứng pha (#funDeco).
 Tắt nút: bỏ ngay tay, tim, bóng, máy bay, khói; chó mèo đang ở cây nước, trên bàn thì về lối của chúng theo đường cũ.
 Cho phần sau:
  petLayer('under'|'over')      nhóm trong #pets dưới / trên các con vật, không nhận chuột (bóng nằm ở 'under')
  petStart(n,a)                 vuốt ve con n ('dog'|'cat'|'mouse'), a = CRIT[n]
  petHandOn(a,skin,sleeve,flip), petHandOff(a), petHearts(a,n)   bàn tay úp trên con a (sleeve rỗng: không tay áo; flip
                                null: từ phía đuôi, true/false: từ bên trái/phải), n trái tim hai bên tay
  petKeepsPlace(a), petRelayout()  setGraph() dùng khi bố cục đổi: con đang ở ngoài lối giữ chỗ, chuyến chơi đi tiếp
  moveFree(a,k)                 con vật đi theo a.free [{x,y,hop?}] ngoài lối (hop: nhảy vòng cung); true khi tới nơi
  throwBall(x,y)                ném bóng tới (x,y) toạ độ cảnh; FETCH.st: idle|fly|roll|wait|carry|rest|hint
  dogVisitStart(), catPerchStart(), planeLaunch()   ép ngay một lần chó ghé cây nước, mèo trèo bàn/sofa, máy bay giấy
                                (true nếu làm được: có người hợp, con vật đang rảnh)
  CRIT.<con>: pet (nhịp còn lại), joy (bậc vui), carry, nohit, free; CRIT.dog.visit, CRIT.cat.perch: chuyến đang đi */
const PET_TICK_MS=50; // một nhịp của vòng chó mèo: critLoop, think() đếm thời gian theo nhịp này
// Vuốt ve kéo dài PET_TICKS nhịp; bấm lại trong PET_COMBO_MS thì vui thêm một bậc (tối đa PET_JOY_MAX tim), tới PET_ROLL_JOY
// thì chó lăn ngửa bụng; chó được vuốt vẫy đuôi đổi nhịp mỗi PET_WAG_MS
const PET_TICKS=44,PET_COMBO_MS=4000,PET_JOY_MAX=5,PET_ROLL_JOY=3,PET_WAG_MS=90;
const PET_CHASE_HOLD=20; // mèo đang rượt dừng cách chuột đang được vuốt ngần này, không đè lên nó
const PET_STROKE_MS=320,PET_STROKE_DX=2.5; // tay vuốt qua lại: thời gian một chiều, biên độ
// Tim bay lên PET_HEART_RISE trong PET_HEART_MS, tim sau ra trễ PET_HEART_GAP_MS; xuất phát hai bên tay (cách PET_HEART_DX,
// lệch thêm tới PET_HEART_JITTER; con vật đang nói thì ra ngoài mép bong bóng), cao hơn chỗ tay chạm PET_HEART_DY. Mỗi con tối đa
// PET_HEART_ALIVE tim cùng lúc (bấm liền tay không thành một đống). Giảm chuyển động: xếp hàng hai bên, đứng yên tới hết lần vuốt.
// PET_HEART_HALF_W: nửa bề ngang trái tim (HEART_D rộng 8.4) kể cả viền, chừa một chút
const PET_HEART_MS=1200,PET_HEART_GAP_MS=140,PET_HEART_RISE=18,PET_HEART_SWAY=4,PET_HEART_DX=13,PET_HEART_JITTER=4,PET_HEART_DY=4,PET_HEART_STEP=7,PET_HEART_ALIVE=6,PET_HEART_SPARE_MS=300;
const PET_HEART_HALF_W=5;
const HEART_D='M0 0 C-1 -1.4 -4.2 -2.4 -4.2 -4.8 C-4.2 -6.8 -1.4 -7.4 0 -5.2 C1.4 -7.4 4.2 -6.8 4.2 -4.8 C4.2 -2.4 1 -1.4 0 0Z';
const PET_SKIN='#f5cfa6',PET_SLEEVE='#2f6fe0'; // tay của bạn: màu da, màu áo của người đứng ở bàn "BẠN"
// Bàn tay đặt nằm trên lưng (vuốt dọc lưng): cao PET_HAND_H so với chỗ chạm; bong bóng của con vật nằm trên tay (cao
// PET_SAY_H kể cả đuôi), để tay không che chữ
const PET_HAND_H=6,PET_SAY_H=14;
// Chỗ tay chạm so với chân con vật (mặt quay phải): lưng phía đuôi (ngón tay duỗi về phía đầu, không che mặt), bụng khi chó
// lăn ngửa; head: đầu chó (người ở cây nước xoa đầu). Tay to nhỏ theo con vật (PET_HAND_SCALE)
// (khớp lưới sprite ở 04-pets.js: mép trên lưng; chó, mèo ngồi lưng dựng đứng nên chạm thấp, tay không che mặt)
const PET_TOUCH={dog:{sit:[-5,-10],walk:[-3,-12],sleep:[-3,-9],roll:[-2,-6],head:[4,-21]},cat:{sit:[-4,-6],walk:[-2,-8.5],sleep:[-2,-8]},mouse:{walk:[-2,-7]}};
const PET_HAND_SCALE={dog:.85,cat:.7,mouse:.5};
const PET_LINES={dog:['Gâu!','Gâu gâu! 💕','🥰'],cat:['Rừ rừ…','Rừ rừ… 💕','Rừ rừ… 😻'],mouse:['Chít chít!','Chít chít! 💕','Chít chít! 😊']};
const PET_PLAIN={dog:'Gâu!',cat:'Meo!',mouse:'Chít!'}; // tắt hoạt hình vui: chỉ kêu như trước
// DOG_SPD: tốc độ đi dạo của chó (như lúc tạo CRIT.dog), trả lại sau khi chạy nhặt bóng. Đi có việc (tới cây nước, tới chỗ
// trèo) thì rảo bước: văn phòng nhiều dãy bàn rất dài, đi chậm thì người được ghé đã đi chỗ khác
const DOG_SPD=1.5,DOG_TROT_SPD=3.2,CAT_TROT_SPD=3;
// Ném bóng: bay từ tay bạn (đứng ở bàn BẠN) theo vòng cung, lâu và cao theo quãng xa (có chặn trên dưới); chạm sàn nảy
// FETCH_HOPS lần rồi lăn tới điểm gần nhất trên lối chó mèo (bóng xoay FETCH_SPIN_DEG độ mỗi đơn vị lăn)
// FETCH_FROM_X theo bàn của bạn, dời khi cảnh đổi bề rộng (sceneLayout, 03-office.js)
let FETCH_FROM_X=OWNER_X-10;const FETCH_FROM_Y=84,FETCH_GROUND_Y=FLOOR_Y+4;
const FETCH_FLY_MS_PER=1.1,FETCH_FLY_MIN_MS=350,FETCH_FLY_MAX_MS=900,FETCH_ARC_K=.3,FETCH_ARC_MIN=18,FETCH_ARC_MAX=70;
const FETCH_HOPS=2,FETCH_HOP_MS=180,FETCH_HOP_H=5,FETCH_ROLL_SPEED=.12,FETCH_SPIN_DEG=22;
// Bóng nằm dưới bàn bạn FETCH_REST_MS rồi mờ dần FETCH_FADE_MS; giảm chuyển động: bóng hiện FETCH_HINT_MS ở chỗ bấm.
// Chuột lệch quá FETCH_DRAG_PX giữa lúc nhấn và lúc thả là kéo (vuốt ngang, bôi đen), không phải bấm
const FETCH_REST_MS=4000,FETCH_FADE_MS=400,FETCH_HINT_MS=2500,FETCH_DRAG_PX=6;
const FETCH_DOG_SPD=5,FETCH_DROP_DX=11,FETCH_BARK_TICKS=14,DOG_PRESENT_TICKS=50,DOG_AFTER_PLAY=30;
const FETCH={st:'idle',g:null,x:0,y:0,h:0,t:0,fx:0,fy:0,tx:0,ty:0,shx:0,shy:0,dur:0,arc:0,node:'',nx:0,ny:0,spin:0,down:null};
// Chó mèo với người: thử mỗi PET_SOCIAL_EVERY_MS với xác suất PET_SOCIAL_CHANCE; có cả bàn người chờ lẫn ghế trống thì mèo
// chọn bàn với xác suất CAT_DESK_CHANCE
const PET_SOCIAL_EVERY_MS=8000,PET_SOCIAL_CHANCE=.45,CAT_DESK_CHANCE=.6;
// Chó ghé cây nước: rời lối sát tường ở BASE_X0, đi trên sàn ngay trên hàng biển tên đầu (chân ở VISIT_Y), ngồi bên phải
// người đó VISIT_DX, quay mặt vào người
const VISIT_Y=FLOOR_Y+1,VISIT_DX=13,VISIT_SIT_TICKS=56,VISIT_HEARTS=2;
const VISIT_LINES=['Ngoan quá! 🐶','Cún ơi 🐶','Ai ngoan đây?'];
// Mèo trèo bàn: ngồi trên mặt bàn bên trái màn hình (CAT_DESK_DX bên trái tâm bàn, chân thấp hơn y của chỗ CAT_DESK_DY);
// CAT_HALF_W, CAT_H: khung mèo ngồi, để biết tiếng roi có trúng chỗ mèo không
const CAT_DESK_DX=28,CAT_DESK_DY=7,CAT_DESK_SPD=2.2,CAT_FLEE_SPD=3.2,CAT_HALF_W=10,CAT_H=24;
// Sofa, ghế lười ở góc nghỉ: chân mèo cao hơn lối dưới cùng ngần này (mặt đệm sofa, đỉnh ghế lười); nhảy lên theo vòng cung
const CAT_SOFA_DY=19,CAT_BEANBAG_DY=18,CAT_HOP_SPD=2.4,CAT_HOP_LIFT=8;
const CAT_PERCH_TICKS=160,CAT_PERCH_VAR=120,CAT_NAP_CHANCE=.5,CAT_NAP_AFTER=60,CAT_TALK_TICKS=32,CAT_MEOW_TICKS=24,CAT_AFTER_PERCH=40;
const PERCH_TALK_DX=24; // người có mèo trên bàn nói lệch sang phải: bong bóng không đè lên mèo
const PERCH_LINES=['Ơ, mèo! 😅','Mèo ơi 🐱','Xuống đi! 😅'];
// Máy bay giấy: thử mỗi PLANE_EVERY_MS; hai người cách nhau ít nhất PLANE_MIN_DX (bong bóng của hai người không chồng nhau);
// bay vòng cung, điểm điều khiển cao hơn đầu PLANE_ARC, lâu theo quãng xa; xuất phát, hạ cánh ngang đầu người ngồi
const PLANE_EVERY_MS=11000,PLANE_CHANCE=.4,PLANE_MIN_DX=60,PLANE_MS_PER=4,PLANE_MIN_MS=900,PLANE_MAX_MS=2000,PLANE_ARC=70,PLANE_HEAD_DY=12;
const PLANE_LINES=['Bắt được! ✈️','Gì đây? 📄','Ha ha 😄'];
// Khói bốc lên từ cốc dưới vòi máy cà phê (pantry() vẽ ở x 102): chỉ khi có người đang đứng pha
const COFFEE_STEAM_X=115,COFFEE_STEAM_Y=64;
const PLAY={planes:[],steam:null};

function petInit(n,a){Object.assign(a,{n,free:[],pet:0,joy:0,petAt:-Infinity,roll:false,carry:false,nohit:false,hopLift:0,hand:null,handFlip:null,touch:'',hearts:0,visit:null,perch:null})}
// Nhóm trong #pets: 'under' dưới mọi con vật (bóng trên sàn), 'over' trên cùng (tay, tim). Không có class crit nên không
// nhận chuột (cả lớp #pets là pointer-events:none, chỉ con vật nhận)
function petLayer(which){
 const svg=$('#pets'),id=which==='under'?'petUnder':'petOver';
 let g=svg.querySelector('#'+id);
 if(!g){g=document.createElementNS(SVGNS,'g');g.id=id}
 if(which==='under'){if(svg.firstChild!==g)svg.insertBefore(g,svg.firstChild)}
 else if(svg.lastChild!==g)svg.appendChild(g);
 return g}

/* ----- vuốt ve ----- */
function petStart(n,a){
 const now=performance.now();
 a.joy=now-a.petAt<PET_COMBO_MS?Math.min(PET_JOY_MAX,a.joy+1):1;a.petAt=now;a.pet=PET_TICKS;
 // giảm chuyển động: không đổi dáng (chó không lăn), chỉ hình tĩnh
 if(n==='dog'&&MOTION_OK&&a.joy>=PET_ROLL_JOY)a.roll=true;
 const lines=PET_LINES[n];say(a,lines[Math.min(a.joy,lines.length)-1],PET_TICKS);
 if(!a.hand)petHandOn(a,PET_SKIN,PET_SLEEVE,null);
 petHearts(a,a.joy)}
const petTouch=a=>{const t=PET_TOUCH[a.n];return t[a.touch||a.pose]||t.walk};
function petPoint(a){const o=petTouch(a);return{x:a.x+a.dir*o[0],y:a.y+critLift(a)+o[1]}}
// Đỉnh bong bóng (so với chân) khi có tay: ngay trên tay; không có tay thì không đổi (drawCrit lấy chỗ cao hơn)
const petSayTop=a=>a.hand?petTouch(a)[1]-PET_HAND_H-PET_SAY_H:0;
// Bàn tay úp trên lưng con vật, nhìn từ trên xuống: (0,0) giữa mép dưới lòng bàn tay, bốn ngón duỗi sang trái, cổ tay áo
// bên phải (sleeve rỗng: không vẽ tay áo). Cao 7.4 trước khi thu nhỏ (≤ PET_HAND_H), vuốt qua lại theo chiều ngang (dọc lưng)
function petHandArt(skin,sleeve){
 return [[5,-7],[7,-5.4],[6.6,-3.8],[5,-2.2]].map(([l,y])=>RR(-1-l,y,l+1,1.75,.85,skin,K(.45))).join('')
  +E(2,-6.9,2.8,1.3,skin,K(.5))+RR(-3,-7,10,7,3,skin,K(.8))+(sleeve?RR(6,-7.4,5,7.4,2,sleeve,K(.7)):'')}
// flip: true tay chìa ra từ bên trái (người đứng bên trái con vật), false từ bên phải; null: từ phía đuôi, ngón tay
// duỗi về phía đầu, đổi theo hướng con vật quay mặt
function petHandOn(a,skin,sleeve,flip){
 petHandOff(a);
 const g=document.createElementNS(SVGNS,'g'),stroke=document.createElementNS(SVGNS,'g'),art=document.createElementNS(SVGNS,'g');
 art.innerHTML=petHandArt(skin,sleeve);
 stroke.appendChild(art);g.appendChild(stroke);petLayer('over').appendChild(g);
 if(MOTION_OK)stroke.animate([{transform:'translateX(-'+PET_STROKE_DX+'px)'},{transform:'translateX('+PET_STROKE_DX+'px)'}],
  {duration:PET_STROKE_MS,direction:'alternate',iterations:Infinity,easing:'ease-in-out'});
 a.hand=g;a.handFlip=flip;petHandPlace(a)}
function petHandOff(a){if(a.hand){a.hand.remove();a.hand=null}}
function petHandPlace(a){
 const p=petPoint(a),s=PET_HAND_SCALE[a.n],f=a.handFlip==null?(a.dir>0?-1:1):a.handFlip?-1:1;
 a.hand.setAttribute('transform','translate('+p.x.toFixed(1)+','+p.y.toFixed(1)+')');
 a.hand.firstChild.firstChild.setAttribute('transform','scale('+(f*s)+','+s+')')}
// Chỗ xuất phát của tim h (bên h.side của tay h.p, con vật ở h.cx): không gần tay hơn PET_HEART_DX, và ngoài mép bong bóng
// (h.clear: nửa bề rộng bong bóng và nửa trái tim, 0 khi con vật không nói). Bong bóng nằm ngay trên tay, ở lớp dưới tim:
// tim bay lên cạnh bong bóng chứ không đè chữ
function petHeartPlace(h){
 const xOf=()=>h.cx+h.side*(Math.max(h.side*(h.p.x-h.cx)+PET_HEART_DX,h.clear)+h.out);
 let x=xOf();
 // sát mép cảnh (chó mèo hay đi lối dọc trái, XL): sang bên kia tay, kẻo tim ra ngoài khung
 if(x<PET_HEART_HALF_W||x>W-PET_HEART_HALF_W){h.side=-h.side;x=xOf()}
 h.g.firstChild.setAttribute('transform','translate('+x.toFixed(1)+','+(h.p.y-PET_HEART_DY).toFixed(1)+')')}
// Tim lần lượt bên trái, bên phải tay; tim thứ i ở hàng thứ i/2 ra ngoài (giảm chuyển động) hay lệch ngẫu nhiên (bay lên)
function petHearts(a,n){
 const p=petPoint(a),over=petLayer('over');
 const clear=a.sayT>0&&a.say?critSayW(a.say)/2+PET_HEART_HALF_W:0;
 // bấm liền tay, câu mới dài hơn: tim còn bay từ lần trước dời ra ngoài mép bong bóng mới (chỉ ra ngoài, không vào trong)
 over.querySelectorAll('[data-pet="'+a.n+'"]').forEach(g=>{if(g._h&&clear>g._h.clear){g._h.clear=clear;petHeartPlace(g._h)}});
 n=Math.min(n,PET_HEART_ALIVE-a.hearts);
 for(let i=0;i<n;i++){
  const side=i%2?1:-1,out=MOTION_OK?Math.random()*PET_HEART_JITTER:Math.floor(i/2)*PET_HEART_STEP;
  const g=document.createElementNS(SVGNS,'g');
  g.setAttribute('data-pet',a.n);g.innerHTML='<g>'+P(HEART_D,'#e8457a',K(.5))+'</g>';
  g._h={g,p,cx:a.x,side,out,clear};petHeartPlace(g._h);
  over.appendChild(g);a.hearts++;
  let life=PET_TICKS*PET_TICK_MS;
  if(MOTION_OK){life=PET_HEART_MS+i*PET_HEART_GAP_MS;
   g.animate([{transform:'translate(0,0)',opacity:0},{transform:'translate(0,-4px)',opacity:1,offset:.2},{transform:'translate('+g._h.side*PET_HEART_SWAY+'px,-'+PET_HEART_RISE+'px)',opacity:0}],
    {duration:PET_HEART_MS,delay:i*PET_HEART_GAP_MS,easing:'ease-out',fill:'both'})}
  setTimeout(()=>{g.remove();a.hearts=Math.max(0,a.hearts-1)},life+PET_HEART_SPARE_MS)}}
// Mỗi khung của vòng chó mèo (cả khi giảm chuyển động): hết giờ vuốt ve, tay đi theo con vật, nohit, bóng
function petFrame(k){
 Object.values(CRIT).forEach(a=>{
  if(a.pet>0&&(a.pet-=k)<=0){a.pet=0;a.roll=false;petHandOff(a)}
  if(a.hand)petHandPlace(a);
  // ra khỏi lối của chúng (ghé cây nước, trèo bàn), con vật đè lên nhân vật: không được giữ cú bấm của nhân vật
  a.nohit=!!(a.visit&&a.visit.phase!=='path'||a.perch&&a.perch.desk&&a.perch.phase!=='path')});
 fetchFrame(k*PET_TICK_MS)}
// Đi ngoài lưới lối chó mèo theo a.free [{x,y,hop?}] (k: số nhịp). hop: nhảy theo vòng cung (lên sofa, ghế lười)
function moveFree(a,k){
 const sx=a.x,sy=a.y;let left=a.spd*k;
 while(left>1e-6&&a.free.length){const p=a.free[0],dx=p.x-a.x,dy=p.y-a.y,d=Math.hypot(dx,dy);
  if(Math.abs(dx)>.01)a.dir=Math.sign(dx);
  if(p.hop&&!p.len)p.len=d||1;
  if(d<=left){a.x=p.x;a.y=p.y;left-=d;a.free.shift()}else{a.x+=dx/d*left;a.y+=dy/d*left;left=0}
  a.hopLift=p.hop&&a.free[0]===p?Math.sin((1-Math.hypot(p.x-a.x,p.y-a.y)/p.len)*Math.PI)*CAT_HOP_LIFT:0}
 if(!a.free.length)a.hopLift=0;
 a.odo+=Math.abs(a.x-sx)+Math.abs(a.y-sy);
 return !a.free.length}

/* ----- ném bóng cho chó ----- */
// Quả bóng tennis: sprite điểm ảnh 5×5 như chó mèo (đĩa C() viền K ở cỡ này thành ô vuông đen), tâm ~(0,-2.6), đáy chạm y = 0
const BALL_GRID=['.awb.','abwbc','bwbbc','bbwbc','.cwc.'],BALL_INK={a:'#e8f47e',b:'#cfe04a',c:'#a4b436',w:'#f7fbe0'};
const ballArt=()=>'<g transform="translate(-2.5,-5)">'+memoSprite('pet|ball',()=>spriteSvg([fpart(BALL_GRID,0)],BALL_INK))+'</g>';
function fetchG(){
 if(FETCH.g&&FETCH.g.isConnected)return FETCH.g;
 const g=document.createElementNS(SVGNS,'g');g.innerHTML=E(0,0,2.6,.9,'rgba(0,0,0,.28)')+'<g>'+ballArt()+'</g>';
 petLayer('under').appendChild(g);FETCH.g=g;return g}
function fetchAim(x,y){FETCH.node=nodeAt(x,y);const n=G.get(FETCH.node);FETCH.nx=n.x;FETCH.ny=n.y}
// Ném bóng tới (x,y) toạ độ cảnh. Ném lúc chó đang tha quả cũ thì nó nhả ra, chạy theo quả mới
function throwBall(x,y){
 const d=CRIT.dog;if(!d||!G)return;
 if(!MOTION_OK){Object.assign(FETCH,{st:'hint',t:0,x,y,h:0,spin:0});say(d,'Gâu! 🎾',FETCH_HINT_MS/PET_TICK_MS);fetchDraw();drawCrit();return}
 if(d.carry||d.mode==='fetch'||d.mode==='bring'||d.mode==='present'){d.carry=false;d.mode='roam';d.path=[];d.wait=DOG_AFTER_PLAY}
 const dd=Math.hypot(x-FETCH_FROM_X,y-FETCH_FROM_Y);
 Object.assign(FETCH,{st:'fly',t:0,fx:FETCH_FROM_X,fy:FETCH_FROM_Y,tx:x,ty:y,x:FETCH_FROM_X,y:FETCH_FROM_Y,h:0,spin:0,
  dur:Math.max(FETCH_FLY_MIN_MS,Math.min(FETCH_FLY_MAX_MS,dd*FETCH_FLY_MS_PER)),arc:Math.max(FETCH_ARC_MIN,Math.min(FETCH_ARC_MAX,dd*FETCH_ARC_K))});
 fetchAim(x,y);fetchFrame(0)}
function fetchFrame(dt){
 const f=FETCH;if(f.st==='idle'||f.st==='carry'||f.st==='wait')return;
 f.t+=dt;
 if(f.st==='fly'){const u=Math.min(1,f.t/f.dur);
  f.x=f.fx+(f.tx-f.fx)*u;f.y=f.fy+(f.ty-f.fy)*u;f.h=f.arc*4*u*(1-u);f.shx=f.x;f.shy=FETCH_GROUND_Y+(f.ty-FETCH_GROUND_Y)*u;
  if(u>=1){f.st='roll';f.t=0;f.h=0;dogFetchGo()}}
 else if(f.st==='roll'){const dx=f.nx-f.x,dy=f.ny-f.y,dd=Math.hypot(dx,dy),step=FETCH_ROLL_SPEED*dt,hops=FETCH_HOPS*FETCH_HOP_MS;
  if(dd<=step){f.x=f.nx;f.y=f.ny}else{f.x+=dx/dd*step;f.y+=dy/dd*step}
  f.spin+=Math.min(dd,step)*FETCH_SPIN_DEG*(dx<0?-1:1);
  f.h=f.t<hops?FETCH_HOP_H*Math.abs(Math.sin(Math.PI*f.t/FETCH_HOP_MS))*(1-f.t/hops):0;
  if(f.t>=hops&&dd<=step)f.st='wait'}
 else if(f.st==='rest'&&f.t>=FETCH_REST_MS+FETCH_FADE_MS||f.st==='hint'&&f.t>=FETCH_HINT_MS){fetchReset();return}
 fetchDraw()}
// Bóng: bóng đổ trên sàn (lúc bay thì ở dưới đường bay), quả bóng nhấc lên h; lúc chó ngậm thì ẩn (dogArt vẽ trong miệng)
function fetchDraw(){
 const f=FETCH,show=f.st!=='idle'&&f.st!=='carry';
 if(!show&&!f.g)return;
 const g=fetchG();g.setAttribute('visibility',show?'visible':'hidden');if(!show)return;
 const sx=f.st==='fly'?f.shx:f.x,sy=f.st==='fly'?f.shy:f.y;
 g.firstChild.setAttribute('transform','translate('+sx.toFixed(1)+','+sy.toFixed(1)+')');
 g.lastChild.setAttribute('transform','translate('+f.x.toFixed(1)+','+(f.y-f.h).toFixed(1)+') rotate('+f.spin.toFixed(0)+' 0 -2.6)');
 g.setAttribute('opacity',f.st==='rest'?Math.max(0,Math.min(1,1-(f.t-FETCH_REST_MS)/FETCH_FADE_MS)).toFixed(2):'1')}
// Thôi chơi bóng: bóng biến mất, chó đang chạy, tha hay ngồi khoe thì đi dạo tiếp
function fetchReset(){
 FETCH.st='idle';fetchDraw();
 const d=CRIT.dog;if(!d)return;
 d.carry=false;
 if(d.mode==='fetch'||d.mode==='bring'||d.mode==='present'){d.mode='roam';d.path=[];d.wait=DOG_AFTER_PLAY}}
// Bóng chạm sàn: chó (cả đang ngủ) chạy tới điểm bóng sẽ lăn tới. Đang ngồi cạnh người ở cây nước thì ra lối trước,
// dogVisitEnd cho chạy tiếp
function dogFetchGo(){
 const d=CRIT.dog;
 if(d.visit&&d.visit.phase!=='path'){if(d.visit.phase!=='out')dogVisitOut(d);return}
 d.visit=null;d.mode='fetch';goTo(d,FETCH.node);
 if(d.pet<=0)say(d,'Gâu!',FETCH_BARK_TICKS)}
// Các trò của chó; true nếu chó đang chơi (think() bỏ qua đi dạo, ngủ)
function dogPlay(d,k){
 if(d.mode==='fetch'){
  if(d.path.length&&!move(d,k))return true;
  // tới nơi: bóng nằm yên thì ngậm lấy mang về bàn bạn; bóng còn lăn thì ngồi chờ; bóng đã mất thì thôi
  if(FETCH.st==='wait'){FETCH.st='carry';fetchDraw();d.carry=true;d.mode='bring';goTo(d,SPOT)}
  else if(FETCH.st!=='roll'){d.mode='roam';d.wait=DOG_AFTER_PLAY}
  return true}
 if(d.mode==='bring'){if(!d.path.length||move(d,k))fetchDrop(d);return true}
 if(d.mode==='present'){if((d.wait-=k)<=0){d.mode='roam';d.wait=DOG_AFTER_PLAY}return true}
 if(d.mode==='visit'){dogVisit(d,k);return true}
 if(d.mode==='toeat'||d.mode==='eat')return toyDogEat(d,k); // bát ăn (07-toys.js)
 return false}
// Về tới thảm đỏ dưới bàn bạn: nhả bóng trước mặt, ngồi vẫy đuôi đòi ném tiếp
function fetchDrop(d){
 Object.assign(FETCH,{st:'rest',t:0,x:d.x+d.dir*FETCH_DROP_DX,y:d.y,h:0});fetchDraw();
 d.carry=false;d.mode='present';d.wait=DOG_PRESENT_TICKS;say(d,'Gâu! 🎾',DOG_PRESENT_TICKS)}
// Bấm sàn trống ở #office: ném bóng. Nhân vật, bàn BẠN, tiêu đề khối, đồ vật bấm được (.obj), tường không tính; kéo chuột (vuốt ngang, bôi đen chữ),
// bấm đúp, có phím bổ trợ cũng không: các cú bấm đó giữ nguyên tác dụng cũ
function officeFloorClick(e){
 const down=FETCH.down;FETCH.down=null;
 if(!FUN.on||e.button!==0||e.detail>1||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)return;
 if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>FETCH_DRAG_PX)return;
 if(!(e.target instanceof Element)||e.target.closest('.ag,#owner,.bh,.obj'))return;
 const sel=getSelection();if(sel&&!sel.isCollapsed)return;
 const m=$('#office').getScreenCTM();if(!m)return;
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
 if(p.y<FLOOR_Y||p.x<0||p.x>W)return;
 throwBall(p.x,p.y)}
$('#office').addEventListener('pointerdown',e=>{FETCH.down={x:e.clientX,y:e.clientY}});
$('#office').addEventListener('click',officeFloorClick);

/* ----- chó ghé người rảnh ở cây nước, mèo trèo lên bàn người đang chờ hay lên sofa ----- */
function petSocial(){
 if(!funMotion()||!G||!CRIT.dog||Math.random()>PET_SOCIAL_CHANCE)return;
 if(Math.random()<.5){if(!dogVisitStart())catPerchStart()}
 else if(!catPerchStart())dogVisitStart()}
const visitOk=s=>!!s&&s.zone==='cooler'&&s.kind==='idle'&&!FUN.hide.has(s.key)&&arriving(s.id)==null;
// Người rảnh ở cây nước để chó ghé; ưu tiên người không có ai đứng ngay bên phải (chó ngồi ở đó, đỡ đè lên người bên cạnh)
function dogVisitPick(){
 const spots=[...FUN.spots.values()],all=spots.filter(visitOk);
 const roomy=all.filter(s=>!spots.some(o=>o.zone==='cooler'&&Math.abs(o.x-s.x-COOLER_STEP)<1));
 return funPick(roomy.length?roomy:all)||null}
function dogVisitStart(){
 const d=CRIT.dog;
 if(!d||d.mode!=='roam'||d.pet>0||FETCH.st!=='idle')return false;
 const s=dogVisitPick();if(!s)return false;
 d.mode='visit';d.visit={key:s.key,sx:s.x,phase:'path',t:0};d.free=[];goTo(d,BASE_X0+','+BASE_Y);
 return true}
// path: rảo bước theo lối tới đầu lối sát tường; in: ra sàn trên hàng biển tên tới cạnh người; sit: được xoa đầu; out: về lối.
// Lúc đang tới mà người đó đi chơi, có việc thì đổi sang người rảnh khác (hết người thì thôi); người dịch chỗ thì đi theo
function dogVisit(d,k){
 const v=d.visit;let s=FUN.spots.get(v.key);
 d.spd=v.phase==='path'?DOG_TROT_SPD:DOG_SPD;
 if(v.phase==='path'||v.phase==='in'){
  if(!visitOk(s)){s=dogVisitPick();if(s)v.key=s.key}
  if(!s){if(v.phase==='path')dogVisitEnd(d);else dogVisitOut(d);return}
  v.sx=s.x;if(v.phase==='in')d.free[d.free.length-1].x=s.x+VISIT_DX}
 if(v.phase==='path'){if(move(d,k)){v.phase='in';d.free=[{x:BASE_X0,y:VISIT_Y},{x:v.sx+VISIT_DX,y:VISIT_Y}]}return}
 if(v.phase==='in'){if(moveFree(d,k)){v.phase='sit';v.t=VISIT_SIT_TICKS;d.dir=-1;dogPat(d,s)}return}
 if(v.phase==='sit'){if(!visitOk(s)||s.x!==v.sx||(v.t-=k)<=0)dogVisitOut(d);return}
 if(moveFree(d,k))dogVisitEnd(d)}
// Người ở cây nước xoa đầu chó: tay người đó (không tay áo: tay cầm cốc của người đứng thõng ngay cạnh), tim, một câu
function dogPat(d,s){
 d.pose='sit';d.touch='head';petHandOn(d,look(s.id).skin,'',true);petHearts(d,VISIT_HEARTS);
 funSay(s.x,s.y-FUN_TOP_TALK_DY,funPick(VISIT_LINES),FUN_SAY_MS)}
function dogVisitOut(d){petHandOff(d);d.touch='';d.visit.phase='out';d.free=[{x:BASE_X0,y:VISIT_Y},{x:BASE_X0,y:BASE_Y}]}
// Về tới lối: đi dạo tiếp, hay chạy nhặt quả bóng bạn vừa ném lúc nó còn ở cây nước
function dogVisitEnd(d){
 d.visit=null;d.free=[];d.mode='roam';d.wait=DOG_AFTER_PLAY;
 if(FETCH.st==='roll'||FETCH.st==='wait'){d.mode='fetch';goTo(d,FETCH.node)}}
const perchSeats=()=>FUN_POI.sofa.seats.map(x=>({name:'sofa',x,dy:CAT_SOFA_DY})).concat(FUN_POI.beanbag.seats.map(x=>({name:'beanbag',x,dy:CAT_BEANBAG_DY})));
// Mèo chọn bàn người đang chờ (không phải Master: bàn Master rộng, hai màn hình) hay chỗ trống trên sofa, ghế lười
// (chỗ người đi chơi đang ngồi thì thôi; người tới ngồi sau thì mèo nằm trong lòng)
// Đường lên mặt bàn của người ở chỗ s: mặt bàn bên trái màn hình; vào từ lối dọc gần hơn (XIN bên trái các dãy bàn, XR trên
// thảm đỏ), đi dọc mép bàn (không băng qua biển tên, không băng qua phòng chờ cột trái); ra theo đường cũ
function catDeskPlan(s){
 const px=s.x-CAT_DESK_DX,py=s.y+CAT_DESK_DY,side=px-XIN<=XR-px?XIN:XR,entry=nodeAt(side,py),e=G.get(entry);
 return{desk:true,key:s.key,sx:s.x,sy:s.y,entry,inPath:[{x:side,y:py},{x:px,y:py}],outPath:[{x:side,y:py},{x:e.x,y:e.y}]}}
// Đường lên sofa, ghế lười st ({name,x,dy}): theo lối dưới cùng tới ngay dưới ghế rồi nhảy lên; xuống thì nhảy ngược lại
function catSeatPlan(st){
 const laneB=FUN.loungeY+FUN_LOUNGE_DY,entry=nodeAt(st.x,laneB),e=G.get(entry);
 return{desk:false,seat:st,entry,inPath:[{x:st.x,y:laneB-st.dy,hop:true}],outPath:[{x:e.x,y:e.y,hop:true}]}}
// Chỉ cần còn chờ: người được quản đốc nhắc (mượn hình một chút) hay vươn vai vẫn ngồi đó
const perchDeskOk=s=>!!s&&s.zone==='desk'&&s.pose==='wait';
function catPerchStart(){
 const c=CRIT.cat;
 if(!c||c.mode!=='roam'||c.pet>0)return false;
 const desks=[...FUN.spots.values()].filter(s=>perchDeskOk(s)&&s.role!=='master'&&!FUN.hide.has(s.key));
 const taken=p=>[...FUN.actors].some(a=>a.seat&&a.seat.name===p.name&&a.seat.x===p.x)||funSeatTaken(p.name,p.x);
 const seats=FUN.loungeY?perchSeats().filter(p=>!taken(p)):[];
 let p=null;
 if(desks.length&&(!seats.length||Math.random()<CAT_DESK_CHANCE))p=catDeskPlan(funPick(desks));
 else if(seats.length)p=catSeatPlan(funPick(seats));
 if(!p)return false;
 Object.assign(p,{phase:'path',t:0,stay:0,nap:false,talked:false,fast:false});
 c.mode='perch';c.perch=p;c.free=[];goTo(c,p.entry);
 return true}
// path: rảo bước theo lối tới lối dọc / dưới ghế; in: đi dọc mép bàn hay nhảy lên; sit: ngồi (có khi cuộn tròn ngủ); out: về
// lối. Người trên bàn hết chờ thì mèo thôi; chỗ ngồi dời (thêm, bớt người cùng dãy) lúc đang tới thì đi tới chỗ mới
function catPerch(c,k){
 const p=c.perch,s=p.desk?FUN.spots.get(p.key):null,ok=!p.desk||perchDeskOk(s);
 const moved=p.desk&&ok&&(s.x!==p.sx||s.y!==p.sy);
 c.spd=p.fast?CAT_FLEE_SPD:p.phase==='path'?CAT_TROT_SPD:p.desk?CAT_DESK_SPD:CAT_HOP_SPD;
 if(p.phase==='path'){
  if(!ok){catPerchEnd(c);return}
  if(moved){const q=catDeskPlan(s);Object.assign(p,q);goTo(c,p.entry)}
  if(move(c,k)){p.phase='in';c.free=p.inPath.map(q=>({...q}))}
  return}
 if(p.phase==='in'){
  // dời trong cùng hàng: chỉ đổi điểm đến; dời sang hàng khác thì quay ra
  if(!ok||moved&&s.y!==p.sy){catPerchOut(c,false);return}
  if(moved){p.sx=s.x;c.free[c.free.length-1].x=s.x-CAT_DESK_DX}
  if(moveFree(c,k)){p.phase='sit';p.t=0;p.stay=CAT_PERCH_TICKS+Math.random()*CAT_PERCH_VAR;p.nap=Math.random()<CAT_NAP_CHANCE;
   c.dir=p.desk?1:Math.random()<.5?-1:1;say(c,'Meo~',CAT_MEOW_TICKS)}
  return}
 if(p.phase==='sit'){
  p.t+=k;
  if(!ok||moved||p.t>=p.stay){catPerchOut(c,false);return}
  if(p.desk&&catStartled(c)){catPerchOut(c,true);return}
  if(p.desk&&!p.talked&&p.t>=CAT_TALK_TICKS){p.talked=true;funSay(s.x+PERCH_TALK_DX,s.y-FUN_DESK_TALK_DY,funPick(PERCH_LINES),FUN_SAY_MS)}
  return}
 if(moveFree(c,k))catPerchEnd(c)}
function catPerchOut(c,fast){const p=c.perch;p.phase='out';p.fast=fast;c.free=p.outPath.map(q=>({...q}))}
function catPerchEnd(c){c.perch=null;c.free=[];c.mode='roam';c.wait=CAT_AFTER_PERCH}
// Quản đốc quất roi ("TÁCH!" của FM.burst) trúng chỗ mèo ngồi: mèo giật mình nhảy lên rồi chạy khỏi bàn
function catStartled(c){
 const b=FM.burst;if(!b)return false;
 const hit=b.x<c.x+CAT_HALF_W&&c.x-CAT_HALF_W<b.x+b.w&&b.y<c.y&&c.y-CAT_H<b.y+b.h;
 if(hit){c.jump=12;say(c,'!',12)}
 return hit}
// Giữ chỗ lúc bố cục đổi: chó ở ngoài lối gần cây nước (dải trên cùng không bao giờ dời), mèo đang ngồi trên bàn, sofa
const petKeepsPlace=a=>!!(a.visit&&a.visit.phase!=='path'||a.perch&&a.perch.phase==='sit');
// Kế hoạch mới cho chỗ mèo trèo sau khi bố cục đổi (bàn, góc nghỉ dời); null nếu người trên bàn đã hết chờ
function catPerchReplan(p){
 if(!p.desk)return Object.assign(p,catSeatPlan(p.seat));
 const s=FUN.spots.get(p.key);return perchDeskOk(s)?Object.assign(p,catDeskPlan(s)):null}
// setGraph() khi bố cục đổi: các con khác đã về điểm gần nhất trên lối mới và chuyển sang đi dạo. Chó đang trên đường tới
// cây nước thì tìm đường lại; mèo đang ngồi thì ngồi theo bàn, ghế tới chỗ mới (bàn hết chờ thì xuống lối), đang trên đường
// tới thì đi lại từ chỗ mới, đang về thì thôi. Bóng đang lăn, nằm chờ thì lăn tới điểm gần nhất của lối mới; chó đang tha
// bóng thì mang tiếp về bàn bạn
function petRelayout(){
 const d=CRIT.dog,c=CRIT.cat;
 if(d.visit&&d.visit.phase==='path'){d.mode='visit';goTo(d,BASE_X0+','+BASE_Y)}
 const p=c.perch;
 if(p){
  const q=p.phase==='out'?null:catPerchReplan(p);
  c.free=[];c.hopLift=0;
  if(!q){c.perch=null;if(p.phase==='sit'){const n=G.get(nodeAt(c.x,c.y));c.x=n.x;c.y=n.y;c.path=[];c.mode='roam';c.wait=10}}
  else if(q.phase==='sit'){const at=q.inPath[q.inPath.length-1];c.x=at.x;c.y=at.y}
  else{q.phase='path';c.mode='perch';goTo(c,q.entry)}}
 if(FETCH.st==='fly')fetchAim(FETCH.tx,FETCH.ty);
 // chó còn ở cây nước: dogVisitEnd cho chạy nhặt khi về tới lối
 else if(FETCH.st==='roll'||FETCH.st==='wait'){fetchAim(FETCH.x,FETCH.y);FETCH.st='roll';if(!d.visit){d.mode='fetch';goTo(d,FETCH.node)}}
 else if(FETCH.st==='carry'){d.mode='bring';goTo(d,SPOT)}}

/* ----- máy bay giấy, máy cà phê bốc khói (lớp #fun) ----- */
const planeArt=()=>P('M7 0 L-6 -4.6 L-2.4 0 Z','#ffffff',K(.6))+P('M7 0 L-2.4 0 L-5 3.4 Z','#d5dbe6',K(.6));
function playPlane(){if(funMotion()&&!PLAY.planes.length&&Math.random()<PLANE_CHANCE)planeLaunch()}
// Hai người cùng dãy bàn, không đang chạy việc (đang gõ thì không rảnh phóng máy bay), không đi vắng
function planeLaunch(){
 const ok=s=>s.zone==='desk'&&s.pose!=='ghost'&&s.kind!=='run'&&!FUN.hide.has(s.key)&&arriving(s.id)==null;
 const desk=[...FUN.spots.values()].filter(ok),pairs=[];
 desk.forEach(a=>desk.forEach(b=>{if(a.id!==b.id&&a.dir===b.dir&&Math.abs(a.x-b.x)>=PLANE_MIN_DX)pairs.push([a,b])}));
 const pr=funPick(pairs);if(!pr)return false;
 const [a,b]=pr,ay=a.y+PLANE_HEAD_DY,by=b.y+PLANE_HEAD_DY;
 const g=document.createElementNS(SVGNS,'g');g.innerHTML=planeArt();$('#funFly').appendChild(g);
 const p={g,ax:a.x,ay,bx:b.x,by,cx:(a.x+b.x)/2,cy:Math.min(ay,by)-PLANE_ARC,t:0,to:b.key,
  dur:Math.max(PLANE_MIN_MS,Math.min(PLANE_MAX_MS,Math.hypot(b.x-a.x,by-ay)*PLANE_MS_PER))};
 PLAY.planes.push(p);planeMove(p,0);
 funSay(a.x,a.y-FUN_DESK_TALK_DY,'Ê! ✈️',FUN_SAY_MS);
 return true}
function planeMove(p,dt){
 p.t+=dt;const u=Math.min(1,p.t/p.dur),v=1-u;
 const x=v*v*p.ax+2*v*u*p.cx+u*u*p.bx,y=v*v*p.ay+2*v*u*p.cy+u*u*p.by,tx=2*v*(p.cx-p.ax)+2*u*(p.bx-p.cx),ty=2*v*(p.cy-p.ay)+2*u*(p.by-p.cy);
 // bay sang trái thì lật dọc để cánh trắng vẫn ở trên
 p.g.setAttribute('transform','translate('+x.toFixed(1)+','+y.toFixed(1)+') rotate('+(Math.atan2(ty,tx)*180/Math.PI).toFixed(0)+')'+(tx<0?' scale(1,-1)':''));
 if(u<1)return;
 p.g.remove();PLAY.planes=PLAY.planes.filter(q=>q!==p);
 const w=funSpotTalk(p.to,FUN_DESK_TALK_DY)();if(w)funSay(w.x,w.y,funPick(PLANE_LINES),FUN_SAY_MS)}
function steamFrame(){
 const busy=[...FUN.actors].some(a=>a.kind==='trip'&&a.staying&&a.seat&&a.seat.name==='coffee');
 if(busy===!!PLAY.steam)return;
 if(!busy){PLAY.steam.remove();PLAY.steam=null;return}
 // dùng lại hoạt hình .steam của cốc trên bàn (CSS chỉ chạy khi máy không đặt giảm chuyển động)
 const g=document.createElementNS(SVGNS,'g');g.setAttribute('class','steam');
 g.innerHTML=RR(COFFEE_STEAM_X-2.5,COFFEE_STEAM_Y,1.4,6,.7,'rgba(255,255,255,.85)')+RR(COFFEE_STEAM_X+1,COFFEE_STEAM_Y-3,1.4,6,.7,'rgba(255,255,255,.7)');
 $('#funDeco').appendChild(g);PLAY.steam=g}
function playFrame(dt){PLAY.planes.slice().forEach(p=>planeMove(p,dt));steamFrame()}
// Tắt nút "Hoạt hình vui": bỏ ngay máy bay, khói, tay, tim, bóng; chó mèo đang ở ngoài lối thì về lối theo đường cũ
// (không biến mất giữa chừng: chúng vẫn ở đó khi tắt nút)
function playClear(){
 PLAY.planes.forEach(p=>p.g.remove());PLAY.planes=[];
 if(PLAY.steam){PLAY.steam.remove();PLAY.steam=null}
 if(!CRIT.dog)return;
 Object.values(CRIT).forEach(a=>{a.pet=0;a.roll=false;a.hearts=0;petHandOff(a)});
 petLayer('over').replaceChildren();
 fetchReset();
 const d=CRIT.dog,c=CRIT.cat;
 if(d.visit&&d.visit.phase==='path')dogVisitEnd(d);
 else if(d.visit&&d.visit.phase!=='out')dogVisitOut(d);
 if(c.perch&&c.perch.phase==='path')catPerchEnd(c);
 else if(c.perch&&c.perch.phase!=='out')catPerchOut(c,false)}
funAddon({frame:playFrame,clear:playClear});
funEvery(PET_SOCIAL_EVERY_MS,petSocial);
funEvery(PLANE_EVERY_MS,playPlane);

