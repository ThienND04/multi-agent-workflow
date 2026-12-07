/* ---------- Hoạt hình vui: lớp #fun, vòng lặp chung, điểm đến (POI). Chỉ để vui, không phải trạng thái ----------
 Chạy hoàn toàn trong trình duyệt, không đọc hay ghi gì thêm. Vẽ trên lớp #fun (aria-hidden, không nhận chuột) nằm giữa
 #walk và #pets: lần làm mới 3 giây (thay cả #office) không cắt ngang, chó mèo vẫn ở trên cùng và bấm được.
 Một vòng requestAnimationFrame với đồng hồ riêng FUN.clock: tab ẩn hay nút "Hoạt hình vui" tắt thì đồng hồ đứng, mọi thứ dừng.
 API cho các phần sau:
  funMotion()                 được chuyển động: đang bật và máy không đặt giảm chuyển động (không thì chỉ hiện bong bóng thoại)
  FUN.spots                   chỗ của từng nhân vật ở lần vẽ gần nhất, key giống data-k ("<dãy>/<ID>", "direct/<ID>", "cooler/<ID>"):
                              ("lounge/<ID>": ngồi phòng chờ, có thêm seat {name,x} và act: cup|book|phone|nap)
                              {id,key,zone:'desk'|'cooler'|'lounge',x,y (đỉnh đầu người đứng),pose (type|wait|idle|hand|stand|ghost|sit),kind,
                              txt (chữ trên bong bóng trạng thái: số việc chờ, "…", "z", "!", "?"),run (chỉ ở bàn: agent đang
                              chạy, có khi ở tính năng khác),dir,role,color}
  FUN_POI, funSeatY(def)      điểm đến lấy theo đồ đã vẽ: {zone:'top'|'lounge',seats:[x…],pose:'front'|'back'|'sit',hold,say:[…],carry}
  funEvery(ms,fn)             việc định kỳ; funLater(ms,fn): hẹn một lần. Cả hai theo FUN.clock
  funSay(x,y,text,ms)         bong bóng thoại, (x,y): tâm và mép trên; trả về bong bóng (funUnsay(b) để gỡ sớm),
                              chồng lên bong bóng đang hiện thì bỏ qua và trả về false
  funDialog(whereA,whereB,[câu,đáp])  hai người nói lần lượt; where(): {x,y} của bong bóng lúc nói, null nếu người đó đã đi
  funBorrow(spot,kind)        mượn nhân vật ở chỗ spot (chưa ai mượn: !FUN.hide.has(spot.key); muốn có chuyển động thì kiểm
                              funMotion() trước): ẩn hình ở #office (khung bấm, biển tên giữ nguyên), trả về actor
                              {id,x,y,pose:'front'|'back'|'sit'|'seat',hold,carry,lift,t,tick(actor)}; tick chạy mỗi khung (nhảy, vươn vai)
  funWalk(actor,{x,y},done)   đi trên sàn trống: dải chân tường (y = FUN_TOP_Y), lối dọc mép trái, dải trước góc nghỉ
                              (y = FUN.loungeY); điểm ngoài ba dải đó thì đi thẳng như người đi bộ đổi chỗ. Đường dài thì đi
                              nhanh hơn FUN_SPEED cho tới nơi trong FUN_WALK_MAX_MS (đặt actor.speed). Tới nơi gọi done().
                              Giảm chuyển động thì tới thẳng nơi; nhảy, vươn vai (tick) thì phần gọi tự kiểm funMotion()
  funRelease(actor)           xoá actor khỏi #fun, hiện lại hình ở #office (kèm bong bóng a.bubble nếu có)
  funStep(obj,dt)             cho đối tượng tự quản (không mượn ai, như quản đốc) đi theo obj.path; obj.speed: tốc độ riêng
                              (mặc định FUN_SPEED); chỉ vẽ bằng funDraw khi obj nằm trong FUN.actors
  funAddon({frame,build,clear})  phần thêm tự lo vòng đời: frame(dt) mỗi khung khi đồng hồ chạy, build() sau mỗi lần vẽ
                              #office (FUN.spots đã đủ), clear() khi tắt nút (lớp #fun bị xoá sạch ngay sau đó)
 Phần thông tin (chạy cả khi tắt nút, đồng hồ thật setTimeout, không theo FUN.clock):
  funInfoSay(x,y,text,ms,force)  bong bóng giấy đứng yên (talkBubble), theo luật chồng nhau của funSay và tránh đồng hồ chờ
  nhân vật nói việc thật      cứ 8-15 giây một người đang chạy việc ở bàn nói mình làm gì (FUN.spots[].job)
  celebrate(feats,tasks)      build() gọi khi có việc vừa đạt, tính năng vừa xong: reo, pháo giấy, pháo hoa, nhãn "🎉 … xong!" */
const SVGNS='http://www.w3.org/2000/svg';
const FUN_PREF_KEY='monitor.funAnim';
const FUN_DT_MAX_MS=100; // một khung tiến tối đa ngần này: tab vừa hiện lại thì không nhảy cóc
// Sàn trống cho người (cao 38): dải chân tường (đỉnh đầu như người ở cây nước, chân ngay trên hàng biển tên đầu), lối dọc
// bên trái thảm các dãy bàn (LX), dải trước đồ góc nghỉ. Lối giữa các dãy bàn chỉ đủ cho chó mèo: người đi ở đó che biển tên
const FUN_TOP_Y=COOLER_Y,FUN_AISLE_X=12,FUN_LOUNGE_DY=40;
const FUN_SPEED=.06; // đơn vị cảnh mỗi ms: đi dạo, chậm hơn người được gọi vào bàn
// Một chặng đi chơi tối đa ngần này: đi đủ tốc độ dạo xuống góc nghỉ của văn phòng nhiều dãy bàn mất gần nửa phút mỗi chiều,
// phần lớn ở lối dọc ngoài màn hình, cây nước vắng hẳn (hết người tán gẫu)
const FUN_WALK_MAX_MS=9000;
const FUN_MAX_AWAY=2; // tối đa ngần này người đi chơi cùng lúc, cây nước không vắng hẳn
const FUN_TRIP_EVERY_MS=4000,FUN_TRIP_CHANCE=.35,FUN_STAY_MS=6000,FUN_STAY_VAR_MS=7000;
const FUN_CHAT_EVERY_MS=6500,FUN_CHAT_CHANCE=.5,FUN_SAY_MS=2300,FUN_REPLY_GAP_MS=250,FUN_NEAR=50;
const FUN_STRETCH_EVERY_MS=5000,FUN_STRETCH_CHANCE=.3,FUN_STRETCH_MS=2600,FUN_STRETCH_RISE=4,FUN_YAWN_CHANCE=.3;
const FUN_CHEER_WAIT_MS=250,FUN_CHEER_MS=2600,FUN_CHEER_HOP_MS=420,FUN_CHEER_HOP=6;
// Chỗ bong bóng: ở dải chân tường cao hơn bong bóng "z" của người ở cây nước; ở bàn đè lên màn hình (dưới bong bóng
// trạng thái, trên đầu người ngồi); ở góc nghỉ ngay trên đầu
const FUN_TOP_TALK_DY=36,FUN_DESK_TALK_DY=24,FUN_HEAD_TALK_DY=18,FUN_BUBBLE_H=13,FUN_BUBBLE_TAIL=4;
// Người ngồi ở bàn: đỉnh đầu và ghế so với y của chỗ (người đứng), đúng như station() vẽ
const FUN_SEAT_DY=8,FUN_CHAIR_DY=21;
const FUN_WINDOW_R=232; // mép phải cửa sổ: người ở cây nước đứng trước cửa sổ thì quay lưng ngắm trời ngay tại chỗ
const FUN_SIT_POSES=['type','wait','idle','hand'];
// x là tâm người. cooler: người ở cây nước đã ở đây rồi, để dành cho phần sau (người từ bàn ra uống nước)
const FUN_POI={
 cooler:{zone:'top',seats:[79],pose:'front',hold:'cup',say:['💧'],noTrip:true},
 bookshelf:{zone:'top',seats:[34],pose:'front',hold:'book',say:['📖 Hay ghê','📖'],carry:'book'},
 coffee:{zone:'top',seats:[114],pose:'back',hold:'',say:['☕ Cà phê nào','☕'],carry:'cup'},
 window:{zone:'top',seats:[],here:true,pose:'back',hold:'',say:[NIGHT?'🌙 Khuya rồi':'☀️ Đẹp trời ghê','☁️']},
 whiteboard:{zone:'top',seats:[520],pose:'back',hold:'',say:['📋']},
 plant:{zone:'top',seats:[598],pose:'back',hold:'',say:['🌱','🌱 Lớn nhanh nhé']},
 sofa:{zone:'lounge',seats:[76,120],pose:'sit',hold:'',say:['😌 Nghỉ tí','🛋️']},
 beanbag:{zone:'lounge',seats:[290],pose:'sit',hold:'',say:['😴']},
 vending:{zone:'lounge',seats:[558],pose:'back',hold:'',say:['🥤','🥤 Hết nước ngọt?'],carry:'cup'},
};
// Đồ bên phải (cây lớn trên tường, máy bán nước ở góc nghỉ) dời theo bàn của bạn khi cảnh rộng hơn W_MIN dx đơn vị
const FUN_POI_RIGHT={plant:598,vending:558};
function funLayout(dx){Object.entries(FUN_POI_RIGHT).forEach(([k,x])=>{FUN_POI[k].seats=[x+dx]})}
// Chỗ sofa, ghế lười đã có người ngồi thật (phòng chờ ở góc nghỉ dưới cùng, 03-office.js): người đi chơi, mèo không tới đó
const funSeatTaken=(name,x)=>[...FUN.spots.values()].some(s=>s.zone==='lounge'&&s.seat&&s.seat.name===name&&s.seat.x===x);
const FUN_SMALL_TALK=[['Trưa nay ăn gì?','Bún chả nhé!'],['Cà phê không?','Đi luôn ☕'],['Bug này lạ ghê','Tắt bật lại chưa?'],
 ['Mai deploy à?','Thứ Sáu thì thôi 😅'],['Rảnh quá 😎','Sướng thế!'],['Ai lấy cốc tôi?','Con mèo đấy 🐱'],['Mưa to ghê','Ở lại code tiếp']];
const FUN_DESK_TALK=[['Test xanh chưa?','Đợi tí'],['Test xanh chưa?','Xanh rồi ✓'],['Có bug nào không?','Một con 🐞'],['Có bug nào không?','Sạch bong ✨'],['Xem giúp nhé?','Ok, để tôi']];
// Bong bóng reo mừng: ở cây nước chỉ một biểu tượng (người đứng cách nhau 28, chữ dài sẽ chồng lên nhau)
const FUN_CHEER_DESK=['🎉 Yeah!','Xong rồi! 🎉','Tuyệt! 🙌'],FUN_CHEER_COOLER=['🎉','🙌','🥳'];
const FUN={on:true,clock:0,loungeY:0,spots:new Map(),hide:new Set(),actors:new Set(),timers:[],jobs:[],says:[],addons:[]};
const funMotion=()=>FUN.on&&MOTION_OK;
const funPick=arr=>arr[Math.floor(Math.random()*arr.length)];
const funSeatY=def=>def.zone==='lounge'?FUN.loungeY:FUN_TOP_Y;
function funEvery(ms,fn){FUN.jobs.push({ms,fn,next:FUN.clock+ms})}
function funLater(ms,fn){FUN.timers.push({at:FUN.clock+ms,fn})}
function funAddon(o){FUN.addons.push(o)}
const funMarkAway=(key,on)=>{const n=findAg($('#office'),key,null);if(n)n.classList.toggle('away',on)};
const funFocusId=()=>{const fe=document.activeElement;return fe&&fe.classList&&fe.classList.contains('ag')?fe.getAttribute('data-id'):null};

function funSay(x,y,text,ms){
 if(!FUN.on)return false;
 const w=bubbleW(text),bx=Math.max(2,Math.min(W-2-w,x-w/2)),tx=Math.max(bx+5,Math.min(bx+w-5,x));
 const box={x:bx,y,w,h:FUN_BUBBLE_H+FUN_BUBBLE_TAIL};
 if(FUN.says.some(b=>b.x<box.x+box.w&&box.x<b.x+b.w&&b.y<box.y+box.h&&box.y<b.y+b.h))return false;
 const g=document.createElementNS(SVGNS,'g');
 g.innerHTML=RR(bx,y,w,FUN_BUBBLE_H,3.5,PAL.paper,' stroke="'+PAL.ol+'" stroke-width="1.3"')
  +'<path d="M'+(tx-2.5)+' '+(y+12.3)+' l2.5 4 l2.5 -4" fill="'+PAL.paper+'" stroke="'+PAL.ol+'" stroke-width="1.3" stroke-linejoin="round"/>'
  +T(bx+w/2,y+9.6,8.5,PAL.ink,text);
 $('#funSays').appendChild(g);box.g=g;FUN.says.push(box);
 funLater(ms,()=>funUnsay(box));
 return box}
// Gỡ một bong bóng sớm (người nói đã về chỗ hay bị gọi đi)
function funUnsay(box){if(!box)return;box.g.remove();FUN.says=FUN.says.filter(b=>b!==box)}
function funDialog(whereA,whereB,lines){
 const a=whereA();if(!a||!funSay(a.x,a.y,lines[0],FUN_SAY_MS))return;
 // người kia đáp khi bong bóng đầu đã tắt: hai bong bóng không bao giờ chồng nhau
 funLater(FUN_SAY_MS+FUN_REPLY_GAP_MS,()=>{const b=whereB();if(b)funSay(b.x,b.y,lines[1],FUN_SAY_MS)});
}
// Chỗ bong bóng của người ở chỗ key, lúc nói (người đó đã đi vắng hay đổi chỗ thì null)
const funSpotTalk=(key,dy)=>()=>{const s=FUN.spots.get(key);return s&&!FUN.hide.has(key)?{x:s.x,y:s.y-dy}:null};

function funBorrow(spot,kind){
 const g=document.createElementNS(SVGNS,'g');$('#funActors').appendChild(g);
 const a={id:spot.id,home:spot.key,kind,role:spot.role,color:spot.color,L:look(spot.id),x:spot.x,y:spot.y,hx:spot.x,hy:spot.y,
  pose:'front',hold:'',carry:'',lift:0,t:0,path:[],arrive:null,tick:null,seat:null,staying:false,homing:false,bubble:null,g,art:''};
 FUN.actors.add(a);FUN.hide.add(spot.key);funMarkAway(spot.key,true);
 return a}
function funRelease(a){
 if(!FUN.actors.delete(a))return;
 a.g.remove();funUnsay(a.bubble);FUN.hide.delete(a.home);funMarkAway(a.home,false)}
// Đang ở dải nào của sàn trống (top: chân tường, lounge: góc nghỉ, aisle: lối dọc trái), other: chỗ khác (bàn)
function funZoneOf(p){
 if(Math.abs(p.y-FUN_TOP_Y)<1)return 'top';
 if(FUN.loungeY&&Math.abs(p.y-FUN.loungeY)<1)return 'lounge';
 return Math.abs(p.x-FUN_AISLE_X)<1?'aisle':'other'}
// Cùng dải thì đi thẳng; khác dải thì vòng qua lối dọc bên trái (không băng qua các dãy bàn)
function funPath(from,to){
 const zf=funZoneOf(from),zt=funZoneOf(to);
 if(zf==='other'||zt==='other'||zf===zt)return[{x:to.x,y:to.y}];
 const pts=zf==='aisle'?[]:[{x:FUN_AISLE_X,y:from.y}];
 return pts.concat(zt==='aisle'?[{x:to.x,y:to.y}]:[{x:FUN_AISLE_X,y:to.y},{x:to.x,y:to.y}])}
// Máy đặt giảm chuyển động: không lướt trên sàn, tới thẳng nơi (khung sau gọi done).
// Đường dài (văn phòng nhiều dãy bàn: góc nghỉ ở rất xa) thì rảo bước cho kịp trong FUN_WALK_MAX_MS
function funWalk(a,to,done){
 if(!MOTION_OK){a.x=to.x;a.y=to.y}
 a.path=funPath(a,to);a.arrive=done||null;
 let len=0,at=a;
 a.path.forEach(p=>{len+=Math.hypot(p.x-at.x,p.y-at.y);at=p});
 a.speed=Math.max(FUN_SPEED,len/FUN_WALK_MAX_MS)}
function funStep(a,dt){
 a.t+=dt;
 let left=(a.speed||FUN_SPEED)*dt;
 while(left>0&&a.path.length){const p=a.path[0],dx=p.x-a.x,dy=p.y-a.y,d=Math.hypot(dx,dy);
  if(d<=left){a.x=p.x;a.y=p.y;left-=d;a.path.shift()}else{a.x+=dx/d*left;a.y+=dy/d*left;left=0}}
 if(!a.path.length&&a.arrive){const f=a.arrive;a.arrive=null;f()}
 if(a.tick)a.tick(a);
 if(FUN.actors.has(a))funDraw(a)}
// Chỉ vẽ lại hình khi đổi dáng; mỗi khung chỉ đổi transform
function funDraw(a){
 const walking=a.path.length>0,key=a.pose+'|'+(walking?a.carry:a.hold)+'|'+walking;
 if(key!==a.art){a.art=key;a.g.setAttribute('class',walking?'walker':'');
  const art=walking?standFront(0,0,a.L,a.role,a.color,a.carry):a.pose==='back'?standBack(0,0,a.L,a.role,a.color)
   :a.pose==='seat'?sitBack(0,0,a.L,a.role,a.color,'stretch'):standFront(0,0,a.L,a.role,a.color,a.pose==='sit'?'sit':a.hold);
  // ngồi ở bàn: ghế vẽ lại phía trước người (như ở #office), người nhổm lên thì ghế đứng yên
  a.g.innerHTML='<g>'+art+'</g>'+(a.pose==='seat'?chair(a.x,a.y+FUN_CHAIR_DY):'')}
 a.g.firstChild.setAttribute('transform','translate('+px(a.x)+','+px(a.y-a.lift)+')')}

/* ----- người rảnh ở cây nước đi chơi rồi về ----- */
const funCount=kind=>[...FUN.actors].filter(a=>a.kind===kind).length;
// Chỉ người rảnh thật (không chạy, không có việc chờ), chưa đi, không vừa đi bộ tới, và không đang được bạn chọn hay Tab tới
const funCanLeave=s=>s.zone==='cooler'&&s.kind==='idle'&&!FUN.hide.has(s.key)&&s.id!==openId&&s.id!==funFocusId()&&arriving(s.id)==null;
function funFreeSeats(spot){
 const out=[];
 Object.entries(FUN_POI).forEach(([name,def])=>{
  if(def.noTrip||(def.zone==='lounge'&&!FUN.loungeY))return;
  if(def.here){if(spot.x<=FUN_WINDOW_R)out.push({name,def,x:spot.x});return}
  def.seats.forEach(x=>{if(!funSeatTaken(name,x)&&![...FUN.actors].some(a=>a.seat&&a.seat.name===name&&a.seat.x===x))out.push({name,def,x})})});
 return out}
function funTrip(){
 if(!funMotion()||funCount('trip')>=FUN_MAX_AWAY||Math.random()>FUN_TRIP_CHANCE)return;
 const spot=funPick([...FUN.spots.values()].filter(funCanLeave));if(!spot)return;
 const seat=funPick(funFreeSeats(spot));if(!seat)return;
 const a=funBorrow(spot,'trip');a.seat=seat;
 funWalk(a,{x:seat.x,y:funSeatY(seat.def)},()=>funArrive(a));
}
const funTalkAt=a=>FUN.actors.has(a)&&a.staying?{x:a.x,y:a.y-(funZoneOf(a)==='top'?FUN_TOP_TALK_DY:FUN_HEAD_TALK_DY)}:null;
function funArrive(a){
 const d=a.seat.def;a.pose=d.pose;a.hold=d.hold;a.staying=true;
 // có người đi chơi khác ngồi, đứng gần (sofa hai chỗ…): nói chuyện với nhau thay vì nói một mình; đợi bong bóng
 // lúc tới nơi của người kia tắt đã, kẻo hai bong bóng chồng nhau và câu chuyện bị bỏ qua
 const mate=[...FUN.actors].find(b=>b!==a&&b.kind==='trip'&&b.staying&&Math.abs(b.y-a.y)<1&&Math.abs(b.x-a.x)<=FUN_NEAR);
 if(mate)funLater(FUN_SAY_MS+FUN_REPLY_GAP_MS,()=>funDialog(()=>funTalkAt(a),()=>funTalkAt(mate),funPick(FUN_SMALL_TALK)));
 else{const p=funTalkAt(a);a.bubble=funSay(p.x,p.y,funPick(d.say),FUN_SAY_MS)}
 funLater(FUN_STAY_MS+Math.random()*FUN_STAY_VAR_MS,()=>funGoHome(a));
}
// Về chỗ ở cây nước (chỗ có thể đã dời vì người khác tới, đi); mất chỗ thì biến mất luôn
function funGoHome(a){
 if(!FUN.actors.has(a)||a.homing)return;
 const s=FUN.spots.get(a.home);if(!s){funRelease(a);return}
 a.homing=true;a.staying=false;a.carry=a.seat?a.seat.def.carry||'':'';
 funWalk(a,{x:s.x,y:s.y},()=>funRelease(a));
}
// Bạn bấm hay Tab tới chỗ của người đang đi vắng: về ngay (không đi bộ), để khung chọn, bảng chi tiết khớp với hình
function funRecall(){const fid=funFocusId();FUN.actors.forEach(a=>{if(a.kind==='trip'&&(a.id===openId||a.id===fid))funRelease(a)})}
// build(): người đang đi chơi được gọi vào bàn. Trả về chỗ đang đứng (người đi bộ xuất phát từ đó) và xoá hình ở #fun
function funTakeBack(id){
 const a=[...FUN.actors].find(b=>b.id===id&&b.kind==='trip');if(!a)return null;
 const at={x:a.x,y:a.y};funRelease(a);return at}

/* ----- vươn vai ở bàn, nói chuyện, reo mừng ----- */
const funSeat=(a,spot)=>{a.pose='seat';a.y=spot.y+FUN_SEAT_DY};
function funStretch(){
 if(!funMotion()||Math.random()>FUN_STRETCH_CHANCE)return;
 const spot=funPick([...FUN.spots.values()].filter(s=>s.zone==='desk'&&s.pose==='idle'&&!FUN.hide.has(s.key)&&arriving(s.id)==null));if(!spot)return;
 const a=funBorrow(spot,'stretch');funSeat(a,spot);
 a.tick=b=>{b.lift=Math.sin(Math.min(1,b.t/FUN_STRETCH_MS)*Math.PI)*FUN_STRETCH_RISE;if(b.t>=FUN_STRETCH_MS)funRelease(b)};
 if(Math.random()<FUN_YAWN_CHANCE)funSay(spot.x,spot.y-FUN_DESK_TALK_DY,'🥱',FUN_SAY_MS);
}
// Tán gẫu: hai người rảnh đứng cạnh nhau ở cây nước, hoặc Coder hỏi Tester cùng dãy bàn
function funChat(){
 if(Math.random()>FUN_CHAT_CHANCE)return;
 const all=[...FUN.spots.values()].filter(s=>s.pose!=='ghost'&&!FUN.hide.has(s.key));
 const cool=all.filter(s=>s.zone==='cooler'&&s.kind==='idle').sort((p,q)=>p.x-q.x);
 const near=cool.slice(1).map((s,i)=>[cool[i],s]).filter(([p,q])=>q.x-p.x<=COOLER_STEP+1);
 const desk=all.filter(s=>s.zone==='desk'),pairs=[];
 desk.filter(s=>s.role==='coder').forEach(c=>desk.forEach(t=>{if(t.role==='tester'&&t.dir===c.dir)pairs.push([c,t])}));
 if(pairs.length&&(!near.length||Math.random()<.5)){const [c,t]=funPick(pairs);
  funDialog(funSpotTalk(c.key,FUN_DESK_TALK_DY),funSpotTalk(t.key,FUN_DESK_TALK_DY),funPick(FUN_DESK_TALK));return}
 if(!near.length)return;
 const pr=funPick(near);if(Math.random()<.5)pr.reverse();
 funDialog(funSpotTalk(pr[0].key,FUN_TOP_TALK_DY),funSpotTalk(pr[1].key,FUN_TOP_TALK_DY),funPick(FUN_SMALL_TALK));
}
// Ăn mừng (celebrate): việc đạt hay tính năng xong. Chờ người đi bộ (bàn → cây nước) tới nơi rồi mới reo.
// dir: dãy bàn đang ăn mừng; người ngồi ở nhiều dãy thì reo ở dãy đó, không còn ở dãy đó (đã ra cây nước) thì reo ở chỗ đang đứng
function funCheer(ids,dir){if(FUN.on)funLater(WALK_MS+FUN_CHEER_WAIT_MS,()=>ids.forEach((id,i)=>funCheerOne(id,i,dir)))}
function funCheerOne(id,i,dir){
 const trip=[...FUN.actors].find(a=>a.id===id&&a.kind==='trip');
 if(trip){const p=funTalkAt(trip);if(p)funSay(p.x,p.y,FUN_CHEER_COOLER[i%3],FUN_CHEER_MS);return}
 const mine=[...FUN.spots.values()].filter(s=>s.id===id&&s.pose!=='ghost'&&!FUN.hide.has(s.key));
 const spot=mine.find(s=>dir&&s.dir===dir)||mine[0];if(!spot)return;
 // phòng chờ: bong bóng trên bong bóng trạng thái như ở cây nước; chỉ reo bằng bong bóng (dáng ngồi không nhảy được)
 const atCooler=spot.zone==='cooler';
 funSay(spot.x,spot.y-(spot.zone==='desk'?FUN_DESK_TALK_DY:FUN_TOP_TALK_DY),(atCooler?FUN_CHEER_COOLER:FUN_CHEER_DESK)[i%3],FUN_CHEER_MS);
 // giảm chuyển động hay Master đang đứng chờ bạn: chỉ bong bóng
 if(!funMotion()||!(atCooler||FUN_SIT_POSES.includes(spot.pose)))return;
 const a=funBorrow(spot,'cheer'),hop=atCooler?FUN_CHEER_HOP:FUN_CHEER_HOP/2;
 if(atCooler)a.hold='cheer';else funSeat(a,spot);
 a.tick=b=>{b.lift=Math.abs(Math.sin(b.t/FUN_CHEER_HOP_MS*Math.PI))*hop;if(b.t>=FUN_CHEER_MS)funRelease(b)};
}

/* ----- giữ lớp #fun khớp với #office sau mỗi lần vẽ ----- */
// Bố cục đổi (thêm, bớt dãy bàn) thì góc nghỉ dời: người đang ở đó, đường đi tới đó dời theo
function funShiftLounge(old,nw){
 const fix=p=>{if(Math.abs(p.y-old)<1)p.y=nw;else if(p.y>FUN_TOP_Y+1&&p.y>nw)p.y=nw};
 FUN.actors.forEach(a=>{if(a.kind==='trip'){fix(a);a.path.forEach(fix)}});
}
function funAfterBuild(laneB){
 const ly=laneB-FUN_LOUNGE_DY;
 if(FUN.loungeY&&ly!==FUN.loungeY)funShiftLounge(FUN.loungeY,ly);
 FUN.loungeY=ly;
 FUN.actors.forEach(a=>{const s=FUN.spots.get(a.home);
  if(!s){funRelease(a);return}
  // vươn vai, reo mừng ở chỗ đã dời hay người đó bắt đầu làm việc: thôi luôn
  if(a.kind!=='trip'){if(s.x!==a.hx||s.y!==a.hy||(a.kind==='stretch'&&s.pose!=='idle'))funRelease(a);return}
  // có việc (chạy, chờ): về ngay, không đi bộ (như funRecall), kẻo bong bóng trạng thái ở cây nước (trong hình đang ẩn)
  // bị giấu suốt quãng đường về
  if(s.kind!=='idle'){funRelease(a);return}
  if(a.homing){const p=a.path[a.path.length-1];if(p){p.x=s.x;p.y=s.y}return}
  // Chỗ ở cây nước dời (người khác tới, đi): chỉ người ngắm cửa sổ tại chỗ cũ phải dời theo,
  // người đang ở chỗ khác cứ chơi tiếp, lúc về funGoHome đọc chỗ mới
  if(s.x!==a.hx&&a.seat&&a.seat.def.here)funGoHome(a);
  a.hx=s.x;
 });
 FUN.addons.forEach(o=>{if(o.build)o.build()});
}
function funClear(){
 FUN.addons.forEach(o=>{if(o.clear)o.clear()});
 [...FUN.actors].forEach(funRelease);FUN.timers=[];FUN.says=[];
 $('#funActors').replaceChildren();$('#funSays').replaceChildren();
}

/* ----- bong bóng thông tin, nhân vật nói việc thật: thông tin, không phải trò vui ----- */
const funBoxHit=(p,q)=>p.x<q.x+q.w&&q.x<p.x+p.w&&p.y<q.y+q.h&&q.y<p.y+p.h;
const funShuffle=arr=>{const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// Bong bóng thông tin (nói việc thật, đồ vật trả lời khi bấm): như funSay nhưng hiện cả khi tắt hoạt hình vui, đứng yên, tự tắt
// theo đồng hồ thật (FUN.clock đứng khi tắt nút). Vẫn ghi vào FUN.says để funSay tránh nó; chồng lên bong bóng khác hay đồng hồ
// chờ (WAIT_CLOCKS) thì bỏ qua và trả về false, trừ khi force
function funInfoSay(x,y,text,ms,force){
 const w=px(bubbleW(text)),bx=px(Math.max(2,Math.min(W-2-w,x-w/2))),by=px(y),box={x:bx,y:by,w,h:FUN_BUBBLE_H+FUN_BUBBLE_TAIL};
 if(!force&&(FUN.says.some(b=>funBoxHit(b,box))||WAIT_CLOCKS.some(b=>funBoxHit(b,box))))return false;
 const g=document.createElementNS(SVGNS,'g');g.innerHTML=talkBubble(bx,by,w,x,text);$('#funSays').appendChild(g);
 box.g=g;FUN.says.push(box);setTimeout(()=>funUnsay(box),ms);
 return box}
// Cứ JOB_TALK_MIN_MS cộng tới JOB_TALK_VAR_MS, một người đang chạy việc ở bàn nói mình làm gì (FUN.spots[].job, jobText:
// "T-03: Thêm API login", Master nói dòng .now của dãy). Một bong bóng mỗi lúc, đè lên bong bóng trạng thái của chính người
// nói, trên đầu dãy bàn (không che biển tên); không chồng lên bong bóng khác hay đồng hồ chờ
const JOB_TALK_FIRST_MS=4000,JOB_TALK_MIN_MS=8000,JOB_TALK_VAR_MS=7000,JOB_TALK_MS=4600,JOB_TALK_MAX=30;
// Từ y của chỗ ngồi (Y-2) lên mép trên bong bóng: đúng chỗ bong bóng trạng thái (top+4), cùng cao, cùng đuôi, nên che kín nó
const JOB_TALK_DY=44;
let JOB_TALK=null,JOB_TALK_LAST='';
function funJobTalk(){
 if(JOB_TALK&&JOB_TALK.g.isConnected)return false;
 const ok=[...FUN.spots.values()].filter(s=>s.zone==='desk'&&s.kind==='run'&&s.job&&s.pose!=='ghost'&&!FUN.hide.has(s.key)&&arriving(s.id)==null);
 // đổi người nói nếu có thể, để không một người nói mãi
 for(const s of funShuffle(ok.length>1?ok.filter(s=>s.key!==JOB_TALK_LAST):ok)){
  const b=funInfoSay(s.x,s.y-JOB_TALK_DY,cut(s.job,JOB_TALK_MAX),JOB_TALK_MS);
  if(b){Object.assign(b,{key:s.key,sx:s.x});JOB_TALK=b;JOB_TALK_LAST=s.key;return true}}
 return false}
function funJobTalkTick(){try{if(S&&!document.hidden&&(typeof isSceneVisible!=='function'||isSceneVisible()))funJobTalk()}finally{setTimeout(funJobTalkTick,JOB_TALK_MIN_MS+Math.random()*JOB_TALK_VAR_MS)}}
// Sau mỗi lần vẽ: người nói thôi chạy việc, đổi chỗ hay đi vắng thì bỏ bong bóng ngay (không nói sai chỗ)
function funJobTalkBuild(){const b=JOB_TALK;if(!b||!b.g.isConnected)return;const s=FUN.spots.get(b.key);
 if(!s||s.kind!=='run'||!s.job||FUN.hide.has(s.key)||s.x!==b.sx||px(s.y-JOB_TALK_DY)!==b.y)funUnsay(b)}

/* ----- ăn mừng: việc kiểm tra đạt, tính năng xong (build() gọi celebrate một lần cho mọi sự kiện của một lần làm mới) ----- */
// Reo: người của mỗi dãy có việc vừa đạt hay tính năng vừa xong, mỗi người một lần (funCheer: chỉ khi bật hoạt hình vui).
// Được chuyển động: pháo giấy điểm ảnh ở chỗ người làm (tối đa CELEB_BURSTS chỗ), tính năng xong thì pháo hoa phủ cảnh.
// Nhãn "🎉 F-xxx xong!" luôn hiện (là thông tin), PARTY_MS hay tới khi bấm đâu đó, Esc
const CELEB_BURSTS=3,CONF_MS=2400,CONF_DY=22,PARTY_MS=6000;
function celebrate(feats,tasks){
 const cheered=new Set(),rows=feats.slice();
 tasks.forEach(x=>{if(!rows.includes(x.f))rows.push(x.f)});
 rows.forEach(f=>{const ids=(f.members||[]).filter(id=>!cheered.has(id));ids.forEach(id=>cheered.add(id));if(ids.length)funCheer(ids,f.dir)});
 if(funMotion()){const at=new Set();
  tasks.forEach(({f,it})=>{const who=it.assignee||f.master;
   const sp=FUN.spots.get(f.dir+'/'+who)||[...FUN.spots.values()].find(s=>s.id===who)||FUN.spots.get(f.dir+'/'+f.master);
   if(!sp||at.has(sp.key)||at.size>=CELEB_BURSTS)return;at.add(sp.key);funConfetti(sp.x,sp.y-CONF_DY)})}
 if(feats.length)partyStart(feats);
}
function funConfetti(x,y){const g=document.createElementNS(SVGNS,'g');g.innerHTML=confetti(x,y);$('#funDeco').appendChild(g);setTimeout(()=>g.remove(),CONF_MS)}
let PARTY_LABEL=null,PARTY_TIMER=0;
const partyKey=e=>{if(e.key==='Escape')partyStop()};
// Nhãn khung pixel giữa phía trên cảnh (CSS .partyLabel, không nhận chuột); role=status để trình đọc màn hình đọc lên
function partyStart(feats){
 partyStop();
 const host=$('.sceneScroll');if(!host)return;
 const box=el('div','partyLabel');box.setAttribute('role','status');
 box.append(el('div',null,'🎉 '+feats.map(f=>f.id).join(', ')+' xong!'));
 if(feats.length===1&&feats[0].title)box.append(el('div','partySub',feats[0].title));
 host.append(box);PARTY_LABEL=box;PARTY_TIMER=setTimeout(partyStop,PARTY_MS);
 document.addEventListener('pointerdown',partyStop);document.addEventListener('keydown',partyKey);
 if(funMotion())fwStart();
}
function partyStop(){
 clearTimeout(PARTY_TIMER);if(PARTY_LABEL){PARTY_LABEL.remove();PARTY_LABEL=null}
 document.removeEventListener('pointerdown',partyStop);document.removeEventListener('keydown',partyKey);
 fwStop()}
// Pháo hoa điểm ảnh trên lớp #fun (toạ độ cảnh, không nhận chuột), bắn ở phần cảnh đang thấy trên màn hình. Đổi khung
// FW_STEP_MS một lần (8 khung mỗi giây, skill pixel-ui mục 7): pháo bay lên thẳng, nổ thành FW_SPARKS hạt ô vuông theo lưới PX,
// rơi dần; hạt mới nổ là ô 2 PX màu giấy, tàn thì tối một bậc rồi biến mất (đổi màu theo bậc, không mờ dần)
const FW_STEP_MS=125,FW_LAUNCH_MS=4200,FW_GAP_MS=450,FW_GAP_VAR_MS=450,FW_RISE_STEPS=7;
const FW_SPARKS=20,FW_SPEED=8,FW_GRAVITY=1.2,FW_DRAG=.84,FW_LIFE=9,FW_BIG_AGE=4;
const FW={g:null,on:false,t:0,acc:0,next:0,rockets:[],sparks:[]};
const fwColors=()=>[PAL.xred,PAL.gold,PAL.sky0,PAL.leaf1,PAL.pink,COLORS[0],COLORS[3],COLORS[4]];
function fwStart(){
 if(!FW.g){FW.g=document.createElementNS(SVGNS,'g');FW.g.setAttribute('class','fw')}
 $('#fun').appendChild(FW.g); // luôn trên cùng của lớp #fun
 Object.assign(FW,{on:true,t:0,acc:0,next:0,rockets:[],sparks:[]})}
function fwStop(){FW.on=false;FW.rockets=[];FW.sparks=[];if(FW.g)FW.g.replaceChildren()}
// Phần cảnh đang thấy theo chiều dọc (toạ độ cảnh); cảnh lọt hẳn ngoài màn hình thì lấy cả cảnh
function fwView(){
 const r=$('#fun').getBoundingClientRect(),k=r.width?r.width/W:1,h=r.height/k;
 const top=Math.max(0,-r.top/k),bot=Math.min(h,(innerHeight-r.top)/k);
 return bot-top>60?{top,bot}:{top:0,bot:h}}
function fwFrame(dt){
 if(!FW.on)return;
 FW.acc+=dt;let stepped=false;
 while(FW.acc>=FW_STEP_MS){FW.acc-=FW_STEP_MS;fwStep();stepped=true}
 if(stepped&&FW.on)fwDraw()}
function fwStep(){
 FW.t+=FW_STEP_MS;
 if(FW.t<FW_LAUNCH_MS&&FW.t>=FW.next){FW.next=FW.t+FW_GAP_MS+Math.random()*FW_GAP_VAR_MS;
  const v=fwView(),y=px(v.bot-8),top=px(v.top+(v.bot-v.top)*(.12+Math.random()*.3));
  FW.rockets.push({x:px(48+Math.random()*(W-96)),y,top,vy:Math.max(PX,px((y-top)/FW_RISE_STEPS)),c:funPick(fwColors())})}
 FW.rockets=FW.rockets.filter(r=>{r.y-=r.vy;if(r.y>r.top)return true;fwBoom(r);return false});
 FW.sparks=FW.sparks.filter(p=>{p.ox=p.x;p.oy=p.y;p.x+=p.vx;p.y+=p.vy;p.vy+=FW_GRAVITY;p.vx*=FW_DRAG;p.vy*=FW_DRAG;return --p.life>0});
 if(FW.t>=PARTY_MS||(FW.t>=FW_LAUNCH_MS&&!FW.rockets.length&&!FW.sparks.length))fwStop()}
function fwBoom(r){
 for(let i=0;i<FW_SPARKS;i++){const a=i/FW_SPARKS*Math.PI*2,v=FW_SPEED*(i%2?1:.62),life=FW_LIFE+(i%3);
  FW.sparks.push({x:r.x,y:r.top,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life,max:life,c:i%4?r.c:PAL.sun})}}
function fwDraw(){
 let s='';
 FW.rockets.forEach(r=>{s+=R(r.x,r.y,PX,2*PX,PAL.sun)+R(r.x,r.y+3*PX,PX,PX,PAL.gold)+R(r.x,r.y+5*PX,PX,PX,tint(PAL.gold,-.22))});
 // hạt to (2 PX) lùi một ô để vẫn nằm giữa chỗ của nó, góc vẫn trên lưới PX; vệt 1 PX tối một bậc ở chỗ khung trước cho
 // chùm hạt đọc thành tia toả ra (hạt rời rạc trông như bụi)
 FW.sparks.forEach(p=>{const age=p.max-p.life,fresh=age<1,c=fresh?PAL.paper:p.life<=2?tint(p.c,-.22):p.c,big=fresh||age<FW_BIG_AGE,o=big?PX:0,sz=big?2*PX:PX;
  if(p.ox!=null&&p.life>2)s+=R(px((p.x+p.ox)/2),px((p.y+p.oy)/2),PX,PX,tint(p.c,-.22));
  s+=R(px(p.x)-o,px(p.y)-o,sz,sz,c)});
 FW.g.innerHTML=s}
funAddon({frame:fwFrame,build:funJobTalkBuild,clear:fwStop});
setTimeout(funJobTalkTick,JOB_TALK_FIRST_MS);

/* ----- vòng lặp chung ----- */
let funLast=0;
function funLoop(t){requestAnimationFrame(funLoop);
 const dt=funLast?Math.min(FUN_DT_MAX_MS,t-funLast):0;funLast=t;
 if(!FUN.on||!S||document.hidden||(typeof isSceneVisible==='function'&&!isSceneVisible()))return;
 FUN.clock+=dt;
 // tách việc tới hạn ra trước khi chạy: việc vừa chạy có thể hẹn thêm việc mới
 const due=FUN.timers.filter(x=>x.at<=FUN.clock);FUN.timers=FUN.timers.filter(x=>x.at>FUN.clock);due.forEach(x=>x.fn());
 FUN.jobs.forEach(j=>{if(FUN.clock>=j.next){j.next=FUN.clock+j.ms;j.fn()}});
 funRecall();
 FUN.actors.forEach(a=>funStep(a,dt));
 FUN.addons.forEach(o=>{if(o.frame)o.frame(dt)});
}
funEvery(FUN_TRIP_EVERY_MS,funTrip);
funEvery(FUN_CHAT_EVERY_MS,funChat);
funEvery(FUN_STRETCH_EVERY_MS,funStretch);
requestAnimationFrame(funLoop);

/* ----- nút "Hoạt hình vui": nhớ lựa chọn trong trình duyệt này ----- */
// Trình duyệt chặn localStorage (chế độ riêng tư, chặn dữ liệu trang): bỏ qua, mặc định bật; chỉ là tuỳ chọn hiển thị
function funPrefGet(){try{return localStorage.getItem(FUN_PREF_KEY)!=='off'}catch(e){return true}}
function funPrefSet(on){try{localStorage.setItem(FUN_PREF_KEY,on?'on':'off')}catch(e){}}
function funSetOn(on){
 FUN.on=on;$('#funBtn').setAttribute('aria-pressed',String(on));$('#funState').textContent=on?': bật':': tắt';
 if(!on)funClear();
 // roi nhỏ tĩnh ở #office (thay cho quản đốc khi tắt) đổi theo nút ngay, không đợi lần làm mới 3 giây
 if(S)build();
}
$('#funBtn').addEventListener('click',()=>{funSetOn(!FUN.on);funPrefSet(FUN.on)});
$('#funNote').hidden=MOTION_OK;
funSetOn(funPrefGet());

