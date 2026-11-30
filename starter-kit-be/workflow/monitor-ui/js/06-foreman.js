/* ---------- Quản đốc cầm roi (hoạt hình vui): có việc mà chưa ai làm ----------
 Người cần nhắc: ở dãy bàn, có việc chờ (bong bóng số: chờ Master gọi, chờ watch.sh đánh thức, cần mở phiên tay) mà không
 chạy; không tính người đang giơ tay hỏi Master hay ID chưa khai báo. Coder hỏi Master thì câu hỏi là việc chờ của Master,
 nên quản đốc tới nhắc Master (thổi còi, không quất roi sếp).
 Quản đốc vào từ cửa, đi trên sàn trống (dải sàn dưới tường, lối dọc trái, thảm đỏ bên phải, kênh giữa hai hàng khối;
 không đi dọc dãy bàn) tới cạnh bàn từng người một,
 ai lâu chưa bị nhắc nhất trước; quát một câu, quất roi vào không khí ("TÁCH!", không trúng ai), người đó giật mình "Ối!"
 rồi đáp; xong thì sang người kế (tối đa FM_ROUND_MAX người một lượt) hoặc ra cửa, nghỉ FM_PAUSE_MS rồi mới vào lại.
 Lần làm mới 3 giây: người đang được tới không còn chờ thì quản đốc biến mất ngay; chỗ ngồi dời thì đi tới chỗ mới.
 Chỉ khi funMotion(): tắt nút hay máy giảm chuyển động thì không có quản đốc, station() vẽ cái roi nhỏ cạnh bong bóng số.
 Không mượn nhân vật nào trừ lúc giật mình (funBorrow 'jolt', dưới một giây); lớp #fun không nhận chuột nên không chặn cú bấm.
 Cho phần sau: FM.a (quản đốc đang trong phòng, null nếu không), fmIsTarget(spot), FM.last (ID → FUN.clock lần bị nhắc) */
const FM_SPEED=.11; // nhanh hơn người đi chơi (FUN_SPEED): quản đốc đi tuần, lối vòng qua hai bên phòng khá dài
const FM_CHECK_MS=2000,FM_FIRST_MS=6000,FM_PAUSE_MS=25000,FM_GONE_PAUSE_MS=8000,FM_REVISIT_MS=90000,FM_ROUND_MAX=3;
const FM_FADE_MS=300,FM_ENTER_MS=500,FM_SHOUT_MS=1100,FM_RAISE_MS=380,FM_BURST_MS=480,FM_OUCH_MS=1200,FM_LINGER_MS=2000;
const FM_POP_MS=160,FM_POOF_MS=450,FM_POOF_DY=20;
const FM_JOLT_MS=650,FM_JOLT_RISE=6,FM_SHAKE=1.5,FM_SHAKE_MS=70;
// Chỗ đứng cạnh người ngồi: lệch ngang FM_SIDE_DX, đỉnh đầu thấp hơn y của chỗ FM_DESK_DY (ngang đầu người ngồi, chân còn
// trên biển tên); bong bóng của quản đốc ngay trên mũ
const FM_SIDE_DX=30,FM_DESK_DY=10,FM_TALK_DY=21;
// Đầu roi lúc quất (so với đỉnh đầu, mặt quay phải): ngay trên đầu người ngồi, cách một khoảng, không chạm ai.
// Còi: tiếng còi phía trước, cao hơn mũ
const FM_TIP_DX=30,FM_TIP_DY=-16,FM_WHISTLE_DX=14,FM_WHISTLE_DY=-18;
const FM_BURST_RX=17,FM_BURST_RY=11,FM_BURST_SPIKES=12,FM_BURST_INNER=.62,FM_BURST_PAD=7,FM_BURST_FS=7.5;
// Đường đi: giữa cửa (door() rộng 50), dải sàn dưới tường (đỉnh đầu ngay dưới hàng biển tên thứ ba ở cây nước, đáy 182;
// chân ở 221, trên tiêu đề khối đầu TOP+6), lối dọc trái (như người đi chơi) và thảm đỏ bên phải
const FM_DOOR_CX=DOOR_X+25,FM_FLOOR_Y=183,FM_AISLE_L=FUN_AISLE_X,FM_AISLE_R=OWNER_X;
// Kênh: dải sàn trống giữa hai hàng khối, đi ngang ở đây chứ không dọc theo dãy bàn (đè lên người ngồi, ghế, bàn). Đỉnh đầu
// cách chỗ ở hàng bàn cuối của khối FM_CHANNEL_DY (đáy biển tên ở +78), chân ngay trên tiêu đề khối kế (+118). Kênh trên một
// khối là kênh dưới của hàng khối phía trên: hai hàng bàn kề nhau ở hai khối cách nhau ROW_H+6+GAP+HEAD (h của khối trong build)
const FM_CHANNEL_DY=80,FM_CHANNEL_UP_DY=ROW_H+6+GAP+HEAD-FM_CHANNEL_DY;
const FM_SHOUT=['Việc chờ kìa!','Ngồi chơi à?','Làm đi nào!'],FM_SHOUT_BOSS=['Sếp ơi! 🙏'];
// Câu đáp theo cách agent được đánh thức: subagent phải đợi Master gọi, auto/window đợi watch.sh
const FM_REPLY={subagent:['Dạ em làm ngay!','Chờ Master gọi ạ 😅'],auto:['Dạ em làm ngay!','Chờ watch.sh gọi ạ 😅'],
 window:['Dạ em làm ngay!','Chờ watch.sh gọi ạ 😅'],manual:['Dạ em làm ngay!','Dạ, làm liền!']};
const FM_REPLY_BOSS=['Ừ, xem ngay!','Rồi, trả lời đây!'];
// ch: kênh của chỗ đứng đang tới hay vừa tới (lùi ra kênh đó trước khi đi tiếp)
const FM={a:null,door:null,phase:'off',phaseT:0,target:null,ch:null,visits:0,nextAt:FM_FIRST_MS,last:new Map(),
 shout:null,burst:null,jolt:null,after:null,replied:false,doorOpen:false};

// Quản đốc: mũ kê-pi, ria mép, lông mày nghiêm, áo khoác sẫm, còi đeo cổ, tay phải cầm roi ngắn. Gốc toạ độ như standFront
// (giữa người, y: đỉnh đầu, chân ở y+38), mặt quay sang phải; quay trái thì lật cả hình.
// pose: stand (roi cuộn thõng), raise (giơ roi lấy đà), crack (quất ra trước, đầu roi ở FM_TIP), whistle (thổi còi)
function foremanArt(pose){
 const skin='#e8b585',coat='#3a4256',lash='#4a2e1c',grip='#8a5a2e';
 const leg=(x,cls)=>'<g class="'+cls+'">'+RR(x,24,5.5,12,2,'#2b2b33',K(.9))+E(x+3.4,36.4,4.2,1.9,'#1d1612')+'</g>';
 const coil=(x,y)=>LN('M'+x+' '+y+' c4 1.6 4.4 7 .6 7.6 c-3.6 .6 -4 -4 -.6 -4.8 c2.6 -.6 3.8 1.8 3.4 4.6',lash,1.1);
 let s=leg(-6,'legL')+leg(.5,'legR')+RR(-12.5,14,5,12,2.5,coat,K(.9))+C(-10,26,2.2,skin,K(.7));
 s+=RR(-9.5,12,19,15,6,coat,K(1))+RR(-9.5,12,19,15,6,'url(#shd)')+P('M-3.6 12.4 l3.6 4 l3.6 -4z','#e9e3d8',K(.5))
  +R(-9.2,23.2,18.4,2.4,'#1d1612')+RR(-1.7,22.8,3.4,3.2,.6,'#f2c14e',K(.4));
 if(pose!=='whistle')s+=LN('M-3.4 13 q2.6 6.4 5.4 6.4','#d64545',.8)+RR(1.8,18.2,4.6,2.6,1,'#dfe3ea',K(.5))+C(6.4,19.5,1.3,'#dfe3ea',K(.5));
 s+=RR(-2.5,10,5,4,1.5,skin)+E(-6.8,7.6,1.6,2.2,skin,K(.7))+C(0,6.5,7.4,skin,K(1))
  +E(-.6,7.8,1,1.3,'#2b2b2b')+E(3.8,7.8,1,1.3,'#2b2b2b')+LN('M-2.8 4.9 l3.2 1.4 M6.2 4.9 l-3.2 1.4',OL,1.1)
  +E(2.4,9.3,1.4,1.1,'#d99a6a')+P('M1.6 10.1 q-2.4 -1 -4.6 1.4 q2.8 .7 4.6 -.4 q1.8 1.1 4.6 .4 q-2.2 -2.4 -4.6 -1.4z','#4a2e1c',K(.4));
 // mũ: chóp, vành sẫm, huy hiệu vàng, lưỡi trai chĩa về phía trước. Chóp thấp (đỉnh y-1, vừa trùm đầu): cả người cao
 // chưa tới 40, lọt dải sàn dưới tường (biển tên cây nước đáy 182, tiêu đề khối đầu 222) và kênh giữa hai hàng khối
 s+=P('M-7.8 4.8 Q-8.6 -1 0 -1 Q8.6 -1 7.8 4.8Z','#2a3040',K(.9))+R(-7.6,2.6,15.2,2.2,'#1a1d26')+C(.6,.6,1.5,'#f2c14e',K(.4))
  +P('M6.6 3.8 q5.4 -.4 8.4 1.6 q-4 1.4 -8.4 .6z','#1a1d26',K(.7));
 // tay phải và roi: vẽ sau đầu để tay giơ cao, tay đưa lên miệng vẫn thấy
 if(pose==='raise')s+=RR(7.5,3,5,12,2.5,coat,K(.9))+C(10,3,2.3,skin,K(.7))+LN('M10 2.6 l-2 -6',grip,2.4)+LN('M8 -3.4 q-6 -8 -14 -4 q-6 3 -4 10',lash,1.1);
 else if(pose==='crack')s+='<g'+ROT(-115,10,15)+'>'+RR(7.5,14,5,12,2.5,coat,K(.9))+'</g>'+C(20,10.4,2.3,skin,K(.7))+LN('M20 10.4 l5.4 -2.5',grip,2.4)
  +LN('M25.4 7.9 C33 5 25 -4 31 -8 S'+(FM_TIP_DX-1)+' '+(FM_TIP_DY+2)+' '+FM_TIP_DX+' '+FM_TIP_DY,lash,1.1);
 else if(pose==='whistle')s+=coil(9,24)+'<g'+ROT(125,10,15)+'>'+RR(7.5,14,5,9,2.5,coat,K(.9))+'</g>'+C(3.4,10.4,2.3,skin,K(.7))
  +RR(4.4,9.2,5,2.6,1,'#dfe3ea',K(.5))+C(9.6,10.5,1.4,'#dfe3ea',K(.5))+LN('M12.4 6.8 q1.8 2 0 4 M14.6 5.2 q3 3.4 0 6.8','#ffffff',.9);
 else s+=RR(7.5,14,5,12,2.5,coat,K(.9))+C(10,26,2.3,skin,K(.7))+LN('M10.6 24.6 l5.4 4.4',grip,2.4)+coil(16,29);
 return s;
}
const fmIsTarget=s=>!!s&&s.zone==='desk'&&s.pose==='wait'&&s.kind==='wait'&&!s.run&&/^\d+$/.test(s.txt||'');
const fmAisleNear=x=>x<(FM_AISLE_L+FM_AISLE_R)/2?FM_AISLE_L:FM_AISLE_R;
const fmSetPhase=p=>{FM.phase=p;FM.phaseT=0};
// Người kế tiếp: ai lâu chưa bị nhắc nhất (chưa lần nào: trước hết, theo thứ tự trên cảnh); một agent ngồi nhiều dãy chỉ
// tính một chỗ; vừa bị nhắc trong FM_REVISIT_MS thì thôi
function fmPick(){
 const seen=new Set(),lastOf=s=>FM.last.has(s.id)?FM.last.get(s.id):-Infinity;
 return [...FUN.spots.values()].filter(s=>{if(!fmIsTarget(s)||seen.has(s.id))return false;seen.add(s.id);return FUN.clock-lastOf(s)>=FM_REVISIT_MS})
  .sort((p,q)=>lastOf(p)-lastOf(q))[0]||null}
// Kênh để vào chỗ s: hàng bàn cuối của khối vào từ kênh dưới khối (chỉ lướt qua biển tên của chính người đó); hàng trên của
// khối nhiều hàng vào từ kênh trên khối, kẻo leo qua người ngồi ở hàng dưới. Kênh trên hàng khối đầu là dải sàn dưới tường.
// Khối phiên chat (dir rỗng, nhiều khối chung một dir) chỉ có một hàng
function fmChannel(s){
 const ys=s.dir?[...FUN.spots.values()].filter(o=>o.zone==='desk'&&o.dir===s.dir).map(o=>o.y):[s.y];
 if(s.y>=Math.max(...ys)-1)return s.y+FM_CHANNEL_DY;
 const up=Math.min(...ys)-FM_CHANNEL_UP_DY;
 return up<=FM_FLOOR_Y+1?FM_FLOOR_Y:up}
// Chỗ đứng cạnh người ngồi: đang ở cùng hàng thì đứng phía mình đi tới; không thì phía có ít bàn hơn. ch: kênh để vào
function fmStand(s,from){
 const y=s.y+FM_DESK_DY;let side;
 if(from&&Math.abs(from.y-y)<1)side=from.x<s.x?-1:1;
 else{const row=[...FUN.spots.values()].filter(o=>o.zone==='desk'&&o.key!==s.key&&Math.abs(o.y-s.y)<1),l=row.filter(o=>o.x<s.x).length,r=row.length-l;
  side=l!==r?(l<r?-1:1):fmAisleNear(s.x)===FM_AISLE_L?-1:1}
 return{x:s.x+side*FM_SIDE_DX,y,side,ch:fmChannel(s)}}
const fmOnAisle=x=>Math.abs(x-FM_AISLE_L)<1||Math.abs(x-FM_AISLE_R)<1;
// Kênh đang đi hay vừa rời, để đổi đường giữa chừng (chỗ ngồi dời) không băng qua bàn: đang đi ngang thì chính hàng đó;
// đang lùi ra kênh thì kênh sắp tới; đứng cạnh bàn hay đang vào chỗ đứng thì kênh của chỗ đó
function fmFromChannel(a){
 const p=a.path[0];
 if(p&&Math.abs(p.y-a.y)<1)return a.y;
 if(p&&a.path.length>1)return p.y;
 return FM.ch!=null?FM.ch:a.y}
// Chỉ đi trên sàn trống: lùi ra kênh của hàng đang đứng, đổi hàng ở lối dọc (bên nào gần đường đi hơn), theo kênh của chỗ
// tới, rồi đi thẳng lên (xuống) chỗ đứng. Cùng kênh thì không ra lối dọc. to.door: về cửa (theo dải sàn dưới tường)
function fmRoute(from,to){
 const pts=[],go=(x,y)=>pts.push({x,y});
 if(to.door&&from.y<FM_FLOOR_Y-1)return[{x:FM_DOOR_CX,y:FUN_TOP_Y}];
 const tx=to.door?FM_DOOR_CX:to.x,ty=to.door?FM_FLOOR_Y:to.ch,onAisle=fmOnAisle(from.x);
 const ax=onAisle?from.x:fmAisleNear((from.x+tx)/2);
 let y=from.y;
 if(from.y<FM_FLOOR_Y-1){y=FM_FLOOR_Y;go(from.x,y)}
 else if(!onAisle){y=fmFromChannel(from);go(from.x,y)}
 if(Math.abs(y-ty)>=1){go(ax,y);go(ax,ty)}
 go(tx,ty);go(tx,to.door?FUN_TOP_Y:to.y);
 return pts}
// Tiếng roi (hay còi): ngôi sao vàng có chữ, vài vạch toả ra phía trên, bật lên rất nhanh. Tính như một bong bóng
// (FUN.says) để bong bóng khác né; bong bóng đang ở đúng chỗ đó thì tắt luôn (tiếng roi cắt ngang câu chuyện)
function fmBurst(x,y,text){
 const pad=FM_BURST_PAD,box={x:x-FM_BURST_RX-pad,y:y-FM_BURST_RY-pad,w:2*(FM_BURST_RX+pad),h:2*(FM_BURST_RY+pad)};
 FUN.says.filter(b=>b.x<box.x+box.w&&box.x<b.x+b.w&&b.y<box.y+box.h&&box.y<b.y+b.h).forEach(funUnsay);
 let pts='';
 for(let i=0;i<2*FM_BURST_SPIKES;i++){const t=i*Math.PI/FM_BURST_SPIKES-Math.PI/2,k=i%2?FM_BURST_INNER:i%4?1:1.12;
  pts+=(x+Math.cos(t)*FM_BURST_RX*k).toFixed(1)+','+(y+Math.sin(t)*FM_BURST_RY*k).toFixed(1)+' '}
 const rays=[-160,-120,-90,-60,-20,20,160].map(d=>{const t=d*Math.PI/180,c=Math.cos(t),n=Math.sin(t);
  return 'M'+(x+c*(FM_BURST_RX+3)).toFixed(1)+' '+(y+n*(FM_BURST_RY+3)).toFixed(1)+' L'+(x+c*(FM_BURST_RX+8)).toFixed(1)+' '+(y+n*(FM_BURST_RY+8)).toFixed(1)}).join(' ');
 const g=document.createElementNS(SVGNS,'g');
 g.innerHTML=LN(rays,'#d9480f',1.2)+'<polygon points="'+pts+'" fill="#ffe066" stroke="#d9480f" stroke-width="1.2" stroke-linejoin="round"/>'
  +T(x,y+FM_BURST_FS*.35,FM_BURST_FS,'#b23030',text);
 g.style.transformOrigin=x+'px '+y+'px';
 $('#funSays').appendChild(g);box.g=g;FUN.says.push(box);
 g.animate([{transform:'scale(.4)'},{transform:'scale(1.15)',offset:.6},{transform:'scale(1)'}],{duration:FM_POP_MS,easing:'ease-out'});
 return box}
// Biến mất giữa chừng (người được tới không còn chờ): một làn khói nhỏ tan đi
function fmPoof(x,y){
 const g=document.createElementNS(SVGNS,'g');
 g.innerHTML=C(x-6,y+2,6,'#e9e3d8',K(.8))+C(x+6,y+1,7,'#f4efe6',K(.8))+C(x,y-5,7,'#fbfbf7',K(.8))+C(x+1,y+5,5,'#fbfbf7');
 g.style.transformOrigin=x+'px '+y+'px';
 $('#funSays').appendChild(g);
 g.animate([{opacity:1,transform:'scale(.6)'},{opacity:0,transform:'scale(1.4)'}],{duration:FM_POOF_MS,fill:'forwards'});
 funLater(FM_POOF_MS,()=>g.remove())}
// Người bị nhắc giật mình: nhổm lên, giơ hai tay (dáng vươn vai), rung nhẹ rồi ngồi lại
const fmJoltTick=b=>{const k=Math.min(1,b.t/FM_JOLT_MS);b.lift=Math.sin(k*Math.PI)*FM_JOLT_RISE;
 b.x=b.hx+(1-k)*FM_SHAKE*Math.sin(b.t/FM_SHAKE_MS*2*Math.PI);if(b.t>=FM_JOLT_MS)funRelease(b)};
// Bong bóng của người bị nhắc (ở bàn, như tán gẫu), nhớ trong FM.after: lần làm mới sau người đó hết chờ thì tắt luôn
function fmSayAt(key,text,ms){
 const s=FUN.spots.get(key);if(!fmIsTarget(s))return;
 const b=funSay(s.x,s.y-FUN_DESK_TALK_DY,text,ms);if(b&&FM.after&&FM.after.key===key)FM.after.boxes.push(b)}

/* ----- vòng đời: vào cửa, đi tới, quát, quất roi, sang người kế hay ra cửa ----- */
function fmEnter(){
 const acts=$('#funActors'),dg=document.createElementNS(SVGNS,'g'),g=document.createElementNS(SVGNS,'g');
 // cửa mở lúc quản đốc ra vào (cửa ở #office chỉ mở khi có việc chờ bạn); ban đêm phủ màu đêm như #office (khung door())
 dg.innerHTML=door(DOOR_X,true)+(NIGHT?R(DOOR_X-4,20,58,92,'rgba(20,30,70,.18)'):'');
 acts.prepend(dg);acts.appendChild(g);
 FM.a={x:FM_DOOR_CX,y:FUN_TOP_Y,path:[],arrive:null,tick:null,t:0,speed:FM_SPEED,dir:1,g,art:''};
 FM.door=dg;FM.visits=0;FM.target=null;FM.ch=null;fmSetPhase('enter');
}
function fmDropEffects(){
 funUnsay(FM.shout);funUnsay(FM.burst);FM.shout=FM.burst=null;
 if(FM.jolt){funRelease(FM.jolt);FM.jolt=null}}
function fmRemove(pause){
 fmDropEffects();
 if(FM.a){FM.a.g.remove();FM.door.remove()}
 FM.a=FM.door=FM.target=null;FM.phase='off';FM.nextAt=FUN.clock+pause}
function fmVanish(){fmPoof(FM.a.x,FM.a.y+FM_POOF_DY);fmRemove(FM_GONE_PAUSE_MS)}
function fmGo(s){
 const a=FM.a,st=fmStand(s,a);fmDropEffects();
 FM.target={key:s.key,id:s.id,role:s.role,sx:s.x,sy:s.y,side:st.side};FM.replied=false;
 // đường đi tính từ kênh cũ (FM.ch) rồi mới đổi sang kênh của chỗ mới
 a.path=fmRoute(a,st);FM.ch=st.ch;a.arrive=fmArrive;fmSetPhase('walk')}
function fmArrive(){
 const a=FM.a,tg=FM.target;a.dir=-tg.side;fmSetPhase('shout');
 FM.shout=funSay(a.x,a.y-FM_TALK_DY,funPick(tg.role==='master'?FM_SHOUT_BOSS:FM_SHOUT),FM_SHOUT_MS)}
function fmCrack(){
 const a=FM.a,tg=FM.target,boss=tg.role==='master';
 FM.last.set(tg.id,FUN.clock);
 FM.burst=boss?fmBurst(a.x+a.dir*FM_WHISTLE_DX,a.y+FM_WHISTLE_DY,'TUÝT!'):fmBurst(a.x+a.dir*FM_TIP_DX,a.y+FM_TIP_DY,'TÁCH!');
 const s=FUN.spots.get(tg.key);
 if(fmIsTarget(s)&&!FUN.hide.has(s.key)){const j=funBorrow(s,'jolt');funSeat(j,s);j.tick=fmJoltTick;FM.jolt=j}}
function fmReply(){
 const tg=FM.target,ag=S.agents.find(x=>x.id===tg.id);
 // mode là chữ thứ ba trong agents.txt, ai gõ gì cũng được: chỉ lấy khoá của chính FM_REPLY ("constructor", "__proto__"
 // sẽ trả về hàm, nguyên mẫu của Object chứ không phải danh sách câu)
 const rep=ag&&Object.hasOwn(FM_REPLY,ag.mode)?FM_REPLY[ag.mode]:FM_REPLY.manual;
 fmSayAt(tg.key,funPick(tg.role==='master'?FM_REPLY_BOSS:rep),FUN_SAY_MS)}
function fmNext(){FM.visits++;const s=FM.visits<FM_ROUND_MAX?fmPick():null;if(s)fmGo(s);else fmLeave()}
function fmLeave(){
 const a=FM.a;fmDropEffects();FM.target=null;
 a.path=fmRoute(a,{door:true});a.arrive=()=>fmSetPhase('out');fmSetPhase('leave')}
function fmAdvance(){
 const t=FM.phaseT;
 switch(FM.phase){
  case 'enter':if(t>=FM_ENTER_MS){const s=fmPick();if(s)fmGo(s);else fmLeave()}break;
  case 'shout':if(t>=FM_SHOUT_MS){funUnsay(FM.shout);FM.shout=null;fmSetPhase('raise')}break;
  case 'raise':if(t>=FM_RAISE_MS){fmCrack();fmSetPhase('crack')}break;
  case 'crack':if(t>=FM_BURST_MS){funUnsay(FM.burst);FM.burst=null;FM.after={key:FM.target.key,boxes:[]};fmSayAt(FM.target.key,'Ối!',FM_OUCH_MS);fmSetPhase('linger')}break;
  case 'linger':if(!FM.replied&&t>=FM_OUCH_MS+FUN_REPLY_GAP_MS){FM.replied=true;fmReply()}if(t>=FM_LINGER_MS)fmNext();break;
  case 'out':if(t>=FM_FADE_MS)fmRemove(FM_PAUSE_MS);break;
 }}
// Chỉ vẽ lại hình khi đổi dáng; mỗi khung đổi transform, độ mờ (hiện dần ở cửa, mờ dần lúc ra) và cửa mở
function fmDraw(){
 const a=FM.a,walking=a.path.length>0,boss=FM.target&&FM.target.role==='master';
 const pose=walking?'walk':FM.phase==='raise'||FM.phase==='crack'?(boss?'whistle':FM.phase):'stand';
 if(pose!==a.art){a.art=pose;a.g.setAttribute('class',walking?'walker':'');a.g.innerHTML='<g>'+foremanArt(pose==='walk'?'stand':pose)+'</g>'}
 a.g.firstChild.setAttribute('transform','translate('+a.x.toFixed(1)+','+a.y.toFixed(1)+') scale('+a.dir+',1)');
 const op=FM.phase==='out'?1-FM.phaseT/FM_FADE_MS:a.t/FM_FADE_MS;
 a.g.setAttribute('opacity',Math.max(0,Math.min(1,op)).toFixed(2));
 FM.door.setAttribute('visibility',!FM.doorOpen&&a.y<FM_FLOOR_Y-1?'visible':'hidden')}
function fmFrame(dt){
 const a=FM.a;if(!a)return;
 if(a.path.length){const dx=a.path[0].x-a.x;if(Math.abs(dx)>.5)a.dir=Math.sign(dx)}
 funStep(a,dt);
 FM.phaseT+=dt;fmAdvance();
 if(FM.a)fmDraw()}
// Sau mỗi lần vẽ #office: người đang được tới hết chờ (bắt đầu chạy, giơ tay hỏi, hết việc, rời dãy) thì biến mất;
// chỗ ngồi dời (thêm, bớt dãy bàn) lúc đang đi tới hay sắp quất thì đi tới chỗ mới
function fmBuild(){
 FM.doorOpen=ownerWaits().total>0;
 if(FM.after&&!fmIsTarget(FUN.spots.get(FM.after.key))){FM.after.boxes.forEach(funUnsay);FM.after=null}
 if(!FM.a||!FM.target)return;
 const s=FUN.spots.get(FM.target.key);
 if(!fmIsTarget(s)){fmVanish();return}
 const moved=s.x!==FM.target.sx||s.y!==FM.target.sy;
 if(moved&&(FM.phase==='walk'||FM.phase==='shout'||FM.phase==='raise'))fmGo(s)}
function fmClear(){if(FM.a)fmRemove(FM_FIRST_MS);FM.after=null}
function fmPatrol(){if(funMotion()&&!FM.a&&FUN.clock>=FM.nextAt&&fmPick())fmEnter()}
funEvery(FM_CHECK_MS,fmPatrol);
funAddon({frame:fmFrame,build:fmBuild,clear:fmClear});

