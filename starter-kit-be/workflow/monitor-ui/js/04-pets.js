/* ---------- chó, mèo, chuột chạy khắp văn phòng ---------- */
// Lối đi là lưới điểm cách nhau 4 đơn vị dọc các đoạn thẳng; con vật đi theo đường ngắn nhất (BFS) giữa hai điểm.
// Chó đi dạo, thỉnh thoảng ra ngồi cạnh bàn bạn hay về ổ ngủ. Chuột chui ra từ lỗ chân tường chạy một vòng rồi về,
// mèo rượt theo; chuột về lỗ thì mèo ngồi canh. Chó đi sát mèo thì mèo giật mình nhảy lên rồi bỏ chạy.
// Lớp #pets riêng, không bị thay khi trang làm mới 3 giây.
const XL=16,BASE_Y=124,q4=v=>Math.round(v/4)*4;
// XR (lối dọc trên thảm đỏ), XIN (lối dọc trái của các dãy bàn: XL, hay sát phải phòng chờ cột trái), BASE_END (lối sát tường
// dừng ở đây, trước bàn của bạn) đổi theo bề rộng cảnh: sceneLayout (03-office.js) gán lại. SPOT_Y: chó ngồi trên thảm đỏ
// ngay dưới bàn, không che biển "BẠN"
let XR=OWNER_X,XIN=XL,BASE_END=q4(AX-32);const SPOT_Y=q4(FLOOR_Y+42);
// BASE_X0: lối sát tường bắt đầu sau mép phải biển tên cuối ở cây nước (COOLER_RIGHT) thêm nửa bề ngang con vật,
// để con vật không đè lên chân người đứng uống nước và hàng biển tên đầu (y 120-140)
const PET_HALF_W=16,COOLER_RIGHT=COOLER_X+(COOLER_MAX-1)*COOLER_STEP+(COOLER_ROWS*COOLER_STEP-2)/2,BASE_X0=q4(COOLER_RIGHT+PET_HALF_W);
let G=null,GSIG='',HOLE='',GUARD='',BED='',SPOT='';const CRIT={};
function makeGraph(segs){const g=new Map();
 segs.forEach(([x0,y0,x1,y1])=>{const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0))/4,sx=Math.sign(x1-x0)*4,sy=Math.sign(y1-y0)*4;let prev=null;
  for(let i=0;i<=n;i++){const x=x0+sx*i,y=y0+sy*i,id=x+','+y;if(!g.has(id))g.set(id,{x,y,nb:[]});
   if(prev&&!g.get(id).nb.includes(prev)){g.get(id).nb.push(prev);g.get(prev).nb.push(id)}prev=id}});
 return g}
const nodeAt=(x,y)=>{let b=null,d=1e9;G.forEach((n,id)=>{const e=Math.abs(n.x-x)+Math.abs(n.y-y);if(e<d){d=e;b=id}});return b};
function route(from,to){if(from===to||!G.has(to))return[];const prev=new Map([[from,null]]),q=[from];
 for(let i=0;i<q.length;i++){const c=q[i];if(c===to)break;for(const n of G.get(c).nb)if(!prev.has(n)){prev.set(n,c);q.push(n)}}
 if(!prev.has(to))return[];const out=[];for(let c=to;c!==from;c=prev.get(c))out.push(c);return out.reverse()}
const randNode=()=>{const ks=[...G.keys()];return ks[Math.floor(Math.random()*ks.length)]};
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const goTo=(a,id)=>{a.path=route(nodeAt(a.x,a.y),id)};
// Chỗ xa con vật a nhất trong vài điểm bốc ngẫu nhiên (để mèo chạy trốn)
const farNode=a=>{let b=randNode();for(let i=0;i<6;i++){const k=randNode();if(dist(G.get(k),a)>dist(G.get(b),a))b=k}return b};
function setGraph(g,laneB){
 G=g;HOLE=HOLE_X+','+BASE_Y;GUARD=(HOLE_X+16)+','+BASE_Y;BED=BED_X+','+laneB;SPOT=XR+','+SPOT_Y;
 const at=id=>G.get(id);
 if(!CRIT.dog){
  const c=at(randNode());
  CRIT.dog={x:at(BED).x,y:at(BED).y,dir:1,path:[],mode:'sleep',pose:'sleep',wait:120,spd:1.5,odo:0,say:'',sayT:0,jump:0};
  CRIT.cat={x:c.x,y:c.y,dir:-1,path:[],mode:'roam',pose:'sit',wait:40,spd:1.3,odo:0,say:'',sayT:0,jump:0,re:0};
  CRIT.mouse={x:at(HOLE).x,y:at(HOLE).y,dir:-1,path:[],mode:'hide',pose:'walk',wait:90,spd:2.6,odo:0,say:'',sayT:0,jump:0,hidden:true,trips:0};
  Object.entries(CRIT).forEach(([n,a])=>petInit(n,a));
  return}
 // bố cục đổi (thêm, bớt dãy bàn): đặt từng con vào điểm gần nhất trên lối đi mới, đang ngủ thì ngủ tiếp. Con đang ngồi
 // cạnh người ở cây nước, trên bàn, trên sofa thì giữ chỗ: petRelayout() cho nó đi theo chỗ đó
 Object.values(CRIT).forEach(a=>{if(petKeepsPlace(a))return;const n=at(nodeAt(a.x,a.y));a.x=n.x;a.y=n.y;a.path=[];if(a.mode!=='sleep'&&a.mode!=='nap'&&a.mode!=='hide')a.mode='roam';a.wait=10});
 if(CRIT.dog.mode==='sleep'){const n=at(BED);CRIT.dog.x=n.x;CRIT.dog.y=n.y}
 if(CRIT.mouse.hidden){const n=at(HOLE);CRIT.mouse.x=n.x;CRIT.mouse.y=n.y}
 petRelayout();
}
// Đi theo đường đã tính; k: số nhịp 50ms đã trôi qua. Trả về true khi tới nơi
function move(a,k){let left=a.spd*k*(a.boost?1.6:1);const sx=a.x,sy=a.y;
 while(left>1e-6&&a.path.length){const n=G.get(a.path[0]);if(!n){a.path=[];break}
  const dx=n.x-a.x,dy=n.y-a.y;
  if(dx){a.dir=Math.sign(dx);if(Math.abs(dx)<=left){left-=Math.abs(dx);a.x=n.x}else{a.x+=a.dir*left;left=0}}
  else if(dy){if(Math.abs(dy)<=left){left-=Math.abs(dy);a.y=n.y}else{a.y+=Math.sign(dy)*left;left=0}}
  if(a.x===n.x&&a.y===n.y)a.path.shift()}
 a.odo+=Math.abs(a.x-sx)+Math.abs(a.y-sy);return !a.path.length}
const say=(a,t,n)=>{a.say=t;a.sayT=n||14};
function think(k){
 const d=CRIT.dog,c=CRIT.cat,m=CRIT.mouse;
 [d,c,m].forEach(a=>{if(a.sayT>0)a.sayT-=k;if(a.jump>0)a.jump-=k});
 // con đang được vuốt ve (a.pet) đứng yên, giữ nguyên đường đang đi: vuốt xong đi tiếp
 // chuột: trốn trong lỗ, chui ra chạy một hai vòng rồi về
 if(m.pet>0){}
 else if(m.mode==='hide'){if((m.wait-=k)<=0){m.hidden=false;m.mode='out';m.trips=1+Math.floor(Math.random()*2);goTo(m,randNode())}}
 else if(move(m,k)){
  if(m.mode==='home'){m.mode='hide';m.hidden=true;m.wait=160+Math.random()*260;if(c.mode==='chase'){c.mode='guard';c.wait=90+Math.random()*90;goTo(c,GUARD)}}
  else if(m.trips-->0)goTo(m,randNode());else{m.mode='home';goTo(m,HOLE)}}
 m.boost=!m.hidden&&c.mode==='chase'&&dist(m,c)<16;
 if(m.boost&&m.sayT<=0)say(m,'Chít!',12);
 // mèo: thấy chuột thì rượt (đang ngủ thì thỉnh thoảng mới tỉnh); đang được vuốt ve, đang trèo lên bàn hay sofa thì kệ chuột
 if(!m.hidden&&c.pet<=0&&c.mode!=='chase'&&c.mode!=='flee'&&c.mode!=='perch'&&(c.mode!=='nap'||Math.random()<.008*k)){c.mode='chase';c.re=0;say(c,'Meo!')}
 if(c.pet>0){}
 else if(c.mode==='perch')catPerch(c,k);
 // chuột đang được vuốt ve: mèo dừng lại cách một quãng, không đè lên nó
 else if(c.mode==='chase'){c.spd=2.1;if((c.re-=k)<=0){c.re=6;goTo(c,nodeAt(m.x,m.y))}if(m.pet<=0||dist(c,m)>PET_CHASE_HOLD)move(c,k)}
 else if(c.mode==='guard'){c.spd=1.5;if(move(c,k)){c.dir=HOLE_X<c.x?-1:1;if((c.wait-=k)<=0){c.mode='roam';c.wait=10}}}
 else if(c.mode==='flee'){c.spd=3;if(move(c,k)){c.mode='roam';c.wait=30}}
 else if(c.mode==='nap'){if((c.wait-=k)<=0){c.mode='roam';c.wait=0}}
 else{c.spd=1.3;if(c.path.length)move(c,k);else if((c.wait-=k)<=0){if(Math.random()<.3){c.mode='nap';c.wait=220+Math.random()*260}else{goTo(c,randNode());c.wait=25+Math.random()*90}}}
 c.pose=critPose(c);
 // chó: đi dạo, ra ngồi cạnh bàn bạn, hay về ổ ngủ; nhặt bóng, ghé cây nước thì dogPlay lo
 d.spd=d.mode==='fetch'||d.mode==='bring'?FETCH_DOG_SPD:DOG_SPD;
 if(d.pet>0){}
 else if(dogPlay(d,k)){}
 else if(d.mode==='sleep'){if((d.wait-=k)<=0){d.mode='roam';d.wait=0}}
 else if(d.mode==='bed'){if(move(d,k)){d.mode='sleep';d.wait=260+Math.random()*320}}
 else if(d.path.length)move(d,k);
 else if((d.wait-=k)<=0){const r=Math.random();
  if(r<.15){d.mode='bed';goTo(d,BED)}else if(r<.3){goTo(d,SPOT);d.wait=60+Math.random()*80}else{goTo(d,randNode());d.wait=20+Math.random()*70}}
 d.pose=critPose(d);
 // chó đi sát mèo: mèo giật mình nhảy lên rồi chạy đi; chó thấy chuột thì sủa (đang ngậm bóng thì không sủa được)
 if(d.pose==='walk'&&c.mode!=='flee'&&c.mode!=='perch'&&c.pet<=0&&c.jump<=0&&dist(d,c)<14){c.jump=12;say(c,'!',12);if(!d.carry)say(d,'Gâu!');c.mode='flee';goTo(c,farNode(c))}
 if(!m.hidden&&d.pose!=='sleep'&&!d.carry&&d.sayT<=0&&dist(d,m)<18)say(d,'Gâu!');
}
// Dáng: ngủ (cả lúc mèo cuộn tròn trên bàn, sofa), được vuốt (ngồi, chó vui quá thì lăn ngửa), đi hay ngồi
function critPose(a){
 if(a.mode==='nap'||a.mode==='sleep'||a.perch&&a.perch.phase==='sit'&&a.perch.nap&&a.perch.t>=CAT_NAP_AFTER)return 'sleep';
 if(a.pet>0)return a.roll?'roll':'sit';
 return a.path.length||a.free.length?'walk':'sit'}
// Nhấc lên khỏi chân: nhảy giật mình (jump) và nhảy lên sofa, ghế lười (hopLift)
const critLift=a=>(a.jump>0?-Math.sin(Math.max(0,Math.min(1,(12-a.jump)/12))*Math.PI)*9:0)-(a.hopLift||0);
/* ----- hình con vật: sprite điểm ảnh, cùng bộ máy với người (spriteSvg, fpart ở 02-people.js) -----
 Một ô lưới = FIG_PX = 1 đơn vị (nửa ô đồ đạc): đủ điểm cho mắt có đốm sáng, mõm, tai cụp, sọc lông, đuôi khoanh.
 Viền tự sinh, màu là tông rất tối của chính vùng lông nó ôm. Ánh sáng từ trên bên trái: lông bốn tông (a sáng ở mép
 trên, trái; b gốc; c bóng dưới bụng, mép phải; d sẫm: sọc, chân phía xa). Lưới viết dọc, mỗi dòng một hàng ô, để
 nhìn ra hình ngay trong mã. Mỗi dáng ghép từ vài lưới bằng fpart (lệch hàng dr, lệch cột dc), rồi petPlace đặt gốc
 toạ độ ở giữa chân, hàng cuối chạm y = 0, mặt quay sang phải (drawCrit lật bằng scale(dir,1)).
 Khung giữ như cũ (chó ~24×20, mèo ~18×16, chuột ~20×9) để vùng bấm, bong bóng, chỗ tay vuốt (PET_TOUCH) vẫn khớp. */
// Đặt lưới: cột ox là giữa chân, h hàng (hàng h-1 chạm y = 0)
const petPlace=(ox,h,inner)=>'<g transform="translate('+(-ox)+','+(-h)+')">'+inner+'</g>';
const ZZZ=(x,y,s)=>T(x,y,s,'#8a7a6a','z','middle').replace('<text','<text class="zzz"');
// Dựng một lần mỗi dáng (drawCrit vẽ lại mỗi khi đổi khung, lưới thì không đổi)
const petSprite=(key,parts,pal)=>memoSprite('pet|'+key,()=>spriteSvg(parts,pal));

/* --- chó lông cam kiểu chó Nhật (đặc điểm chung của giống, không chép hình nào): tai dựng nhọn lòng kem, đuôi cong vồng lên
 lưng; mõm, má, ngực, bàn chân, chóp đuôi kem; vòng cổ đỏ thẻ vàng --- */
// h H j: lưng (cam sẫm hơn thân một chút, j vệt sáng trên đỉnh lưng); w W: kem; e E: mắt, đốm sáng; n: mũi; k K: lưỡi; r R g: vòng cổ, thẻ
const DOG_INK={a:'#f2a656',b:'#e07f2e',c:'#b86224',d:'#8a4418',w:'#fbe8c8',W:'#e6c594',h:'#d0722a',H:'#a85a20',j:'#ee9a48',
 e:'#2a1a14',E:'#ffffff',n:'#3a2420',k:'#ee8a98',K:'#c8606e',r:'#d64545',R:'#a83232',g:'#f2c14e'};
// Đầu nghiêng 12×10: hai tai dựng nhọn lòng kem (hàng 0-2), mắt 2×2 có đốm sáng, má và mõm kem, mũi ở chóp
const DOG_HEAD=[
 '..a...a.....',
 '.aab.aab....',
 '.awbaawbb...',
 '.abbbbbbbb..',
 'aabbbbbbbbb.',
 'abbbbbbeEbnn',
 'abbbbbbeewwn',
 'bbbbbbbwwwwW',
 'bcwwbbcWWWW.',
 '.cwwwwwwW...'];
const DOG_EAR_ROWS=2; // hai hàng tai nhô trên đỉnh đầu: đầu vẽ cao lên 2 hàng so với chỗ đặt
// Lớp đè lên đầu (chỉ ô khác '.'): mắt nhắm (ngủ), mắt cười ^ (vui), lưỡi thè (lăn ngửa)
const DOG_EYE_SHUT=['','','','','','.......bb','......ddd'];
const DOG_EYE_JOY=['','','','','','.......db','......dbd'];
const DOG_TONGUE=['','','','','','','','','........k','........kK'];
const dogHead=(dr,dc,...tops)=>[fpart(DOG_HEAD,dr-DOG_EAR_ROWS,'','',dc),...tops.filter(Boolean).map(g=>fpart(g,dr-DOG_EAR_ROWS,'','',dc))];
// Đi (từ hàng 2): đuôi cong vồng chóp kem, lưng cam sẫm, ngực kem, bụng thon; đùi sau có nét bóng
const DOG_WALK=[
 '.aww.',
 'ab.ww',
 'ab...',
 '.abc',
 '..ab',
 '..abb',
 '...aaajjjjjaa',
 '..aabbhhhhhbrrrrR',
 '..abbbbhhhbbbbwgwW',
 '..abbbbbbbbbbbwwwW',
 '..abbbbbbbbbbbwwwW',
 '..bbbbbcbbbbbbcwwW',
 '..cbbbbcWWWWWWbbbc',
 '...cbbbc......bbbc'];
// Hai khung chân (từ hàng 16): chân gần sáng (a b c), chân xa sẫm (c d); trước, sau đổi nhịp chéo nhau
const DOG_LEGS=[[
 '..abc.cd......cd.abc',
 '.abc..cd......cd..abc',
 '.abc..cd......cd..abc',
 '.wwW..WW......WW..wwW'],[
 '...cd.abc....abc.cd',
 '..cd...abc..abc...cd',
 '..cd...abc..abc...cd',
 '..WW...wwW..wwW...WW']];
// Ngồi (từ hàng 8): lưng gần thẳng đứng, đùi sau tròn chạm sàn, bàn chân sau chìa ra trước, chân trước thẳng, ngực kem
const DOG_SIT=[
 '........arrrrR',
 '.......ajjbbbwgw',
 '.......ahhhbbwwwW',
 '.......abhhbbbwwW',
 '......abbbbbbbwwW',
 '......abbbbbbbwwW',
 '.....aabbbbbdabc',
 '....abbbbbbcdabc',
 '...abbbbbbbcdabc',
 '...abbbbbbbcdabc',
 '...abbbbbbbcdabc',
 '...bbbbbbbbcdabc',
 '...cbbbbbwwWdabc',
 '....ccccwwwW.wwwW'];
// Đuôi lúc ngồi [cột, hàng, lưới]: wag 0 nằm sàn, wag 1 vẫy lên
const DOG_SIT_TAIL=[[0,20,['.ab','wwbc']],[0,14,['.w','ww','ab','.ab','..b']]];
// Ngủ (từ hàng 1): nằm cuộn, đầu gục lên hai chân trước, chóp đuôi kem vòng ra sau
const DOG_SLEEP=[
 '.....aaaaaa',
 '...aajjjjjjaa',
 '..abbhhhhhhbbb',
 '.abbbbhhhhbbbb',
 '.abbbbcbbbbbbb',
 '.bbbbcbbbbbbbb',
 '.cbbcbbbbbbbbbc',
 'wwcccbbbbbbbbbcc',
 '.WWW.ccccccccccc.wwwwW'];
// Lăn ngửa (từ hàng 2): lưng chạm sàn, bụng kem tròn lên trên, hai cặp chân co chổng lên (chân xa sẫm), mảng yên ở hông
const DOG_ROLL=[
 '..WWww...WWww',
 '..cdab...cdab',
 '..cdab...cdab',
 '..ccbb...ccbb',
 '...awwwwwwwwwwa',
 '..abwwwwwwwwwwwb',
 '.abbwwwwwwwwwwbbb',
 '.abbbhhhhhbbbbbbb',
 '..cbbbhhhbbbbbbc',
 '....cccccccccccc'];
const DOG_ROLL_TAIL=[[9,['w','wb']],[5,['w','wb','.a']]]; // [hàng, lưới]: wag 0 nằm sàn, wag 1 vẫy lên
// pose: walk (fr đổi chân), sit (wag đổi đuôi; carry: ngậm bóng ở mõm), sleep (z bay lên), roll (lăn ngửa khi được vuốt nhiều)
function dogArt(pose,fr,wag,carry){
 const ball=(x,y)=>carry?'<g transform="translate('+x+','+y+')">'+ballArt()+'</g>':'';
 if(pose==='roll'){const [dr,tail]=DOG_ROLL_TAIL[wag?1:0];
  return petPlace(9,12,petSprite('dog|roll|'+wag,[fpart(DOG_ROLL,2),fpart(tail,dr),...dogHead(4,12,DOG_EYE_JOY,DOG_TONGUE)],DOG_INK))}
 if(pose==='sleep')return petPlace(10,10,petSprite('dog|sleep',[fpart(DOG_SLEEP,1),...dogHead(1,12,DOG_EYE_SHUT)],DOG_INK))+ZZZ(6,-12,7);
 if(pose==='sit'){const [dc,dr,tail]=DOG_SIT_TAIL[wag?1:0];
  return petPlace(11,22,petSprite('dog|sit|'+wag,[fpart(DOG_SIT,8),fpart(tail,dr,'','',dc),...dogHead(0,8)],DOG_INK))+ball(9,-11)}
 return petPlace(12,20,petSprite('dog|walk|'+fr,[fpart(DOG_WALK,2),fpart(DOG_LEGS[fr?1:0],16),...dogHead(1,12)],DOG_INK))+ball(12,-9)}

/* --- mèo mướp xám: sọc sẫm trên trán, lưng, đuôi khoanh; mõm, ngực, bàn chân trắng; mắt xanh lá, tai trong hồng --- */
const CAT_INK={a:'#b6bfce',b:'#8d96a8',c:'#6f7889',d:'#4e5566',w:'#f2f3f6',W:'#cdd2dc',k:'#f3a3b3',n:'#e88a9a',
 e:'#1e1a22',y:'#8fc85a',E:'#ffffff'};
// Đầu 10×10: hai tai nhọn (tai trước có lòng hồng), hai sọc trán, mắt 2×2 (tròng xanh, con ngươi), mõm trắng, mũi hồng
const CAT_HEAD=[
 '.a.....a..',
 '.ab...akb.',
 'abbb.abkbb',
 'abdbdbbbbb',
 'abbbbbbbbb',
 'abbbbbyebb',
 'abbbbbeebw',
 'cbbbbbbwwn',
 '.cbbbbcwWW',
 '..cccc....'];
const CAT_EYE_JOY=['','','','','','......bd','......dbd'];      // vuốt ve: mắt nhắm tít ^
const CAT_EYE_WIDE=['','','','','......EEE','......EeE','......EEE']; // giật mình: mắt tròn xoe
const catHead=(dr,dc,eyes)=>[fpart(CAT_HEAD,dr,'','',dc),...(eyes?[fpart(eyes,dr,'','',dc)]:[])];
// Đi (từ hàng 1): đuôi dựng khoanh sọc, lưng ba sọc dọc, bụng trắng
const CAT_WALK=[
 '.dd',
 'dd',
 'ab',
 'dd',
 'ab',
 '.dd',
 '.ab',
 '.aaadaadaa',
 '.abbdbbdbbd',
 '.abbbbbbbbbbw',
 '.cbbbbbbbbbbWw',
 '..cbbWWWWWbbcW'];
// Hai khung chân (từ hàng 13): chân gần sáng, chân xa sẫm, bàn chân trắng
const CAT_LEGS=[[
 '.ab.cd..cd.ab',
 'ab..cd..cd..ab',
 'ww..WW..WW..ww'],[
 '..cd.ab..ab.cd',
 '.cd..ab..ab..cd',
 '.WW..ww..ww..WW']];
// Ngồi (từ hàng 9): lưng cong, đùi sau tròn có sọc cong, yếm trắng, chân trước thẳng
const CAT_SIT=[
 '......abbbw',
 '.....abdbbww',
 '.....abdbbww',
 '....abbbdbww',
 '...abdbbdbbw',
 '..abdbbbdcab',
 '..abbdbbbcab',
 '..abbbdbbcab',
 '..ccccccwwww'];
const CAT_SIT_TAIL=['.dd','dd','ab','dd','ab','dd','.a']; // từ hàng 10: đuôi khoanh sọc dựng sau lưng, chóp cong vào
// Ngủ: cuộn tròn như ổ bánh, đầu gục bên phải (cột mép sáng tách đầu khỏi lưng), mắt nhắm, đuôi sọc vòng dưới bụng
const CAT_SLEEP=[
 '...........a...a',
 '.....aaaa..ab.akb',
 '...aabdbdbabbbakb',
 '..abbbbbbbabdbdbb',
 '.abdbbdbbdabbbbbb',
 '.abbbbbbbbabbddbw',
 '.cbbbbbbbbcbbbwwn',
 'ddbbbbbbbbccwwwW',
 '.dbdbccccccccc'];
// jump: giật mình (mắt tròn xoe), happy: được vuốt ve (mắt nhắm tít); ngủ thì luôn nhắm mắt
function catArt(pose,fr,jump,happy){
 const eyes=happy?CAT_EYE_JOY:jump?CAT_EYE_WIDE:null,mood=(happy?'h':'')+(jump?'j':'');
 if(pose==='sleep')return petPlace(8,9,petSprite('cat|sleep',[fpart(CAT_SLEEP,0)],CAT_INK))+ZZZ(4,-11,6);
 if(pose==='sit')return petPlace(8,18,petSprite('cat|sit|'+mood,[fpart(CAT_SIT_TAIL,10),fpart(CAT_SIT,9),...catHead(0,5,eyes)],CAT_INK));
 return petPlace(8,16,petSprite('cat|walk|'+fr+mood,[fpart(CAT_WALK,1),fpart(CAT_LEGS[fr?1:0],13),...catHead(0,8,eyes)],CAT_INK))}

/* --- chuột nâu xám: lưng tròn, tai tròn to lòng hồng, mõm nhọn mũi hồng, mắt đen; chân và đuôi hồng --- */
const MOUSE_INK={a:'#c2b3a2',b:'#9a8a7c',c:'#786a5e',w:'#eadfd2',W:'#cbbcae',k:'#f3a3b3',K:'#d8848f',e:'#1a1214',n:'#e07a8a',p:'#ff8fa8'};
// lưng gù lên ở giữa, nét bóng c sau hông, bụng sáng; tai đứng trước lưng (lòng hồng), mắt đen hai ô, mũi hồng ở chóp
const MOUSE_BODY=[
 '............abb',
 '........aaa.akkb',
 '......aabbbbakkb',
 '.....abbbbbbbbbbb',
 '.....abbcbbbbbbbeb',
 '.....abcbbbbbbbbebbn',
 '.....cbcbWWWWWWwwwW',
 '......cccccccccc'];
// Hai khung: đuôi cong lên, rủ xuống; chân bước (hàng 8)
const MOUSE_TAIL=[['','','','','K','.KK','...KK'],['','','','','','','..KKK','KK']];
const MOUSE_FEET=[['','','','','','','','','........kk...kk'],['','','','','','','','','.........kk.kk']];
const MOUSE_BLUSH=['','','','','................c','...............cbc','...............pp']; // mắt cười, má hồng
function mouseArt(fr,blush){
 return petPlace(11,9,petSprite('mouse|'+fr+(blush?'b':''),[fpart(MOUSE_TAIL[fr?1:0],0),fpart(MOUSE_BODY,0),fpart(MOUSE_FEET[fr?1:0],0),
  ...(blush?[fpart(MOUSE_BLUSH,0)]:[])],MOUSE_INK))}
const critSayW=t=>t.length*4.4+8;
function critSay(y,t){const w=critSayW(t);return RR(-w/2,y,w,11,3,'#ffffff',K(.9))+P('M-2 '+(y+10.4)+' l2 3 l2 -3z','#ffffff')+T(0,y+8,7,'#3b2a20',t)}
function drawCrit(){
 const svg=$('#pets');if(!svg||!CRIT.dog)return;
 const t=performance.now();
 ['dog','cat','mouse'].forEach(n=>{const a=CRIT[n];let g=svg.querySelector('[data-c="'+n+'"]');
  if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('data-c',n);g.setAttribute('class','crit');svg.appendChild(g);g.addEventListener('pointerdown',()=>poke(n))}
  // đang được vuốt ve: chó vẫy đuôi nhanh hơn, mèo nhắm mắt, chuột đỏ má
  const hide=n==='mouse'&&a.hidden,fr=Math.floor(a.odo/5)%2,wag=(a.pose==='sit'||a.pose==='roll')&&n==='dog'?Math.floor(t/(a.pet>0?PET_WAG_MS:180))%2:0;
  const happy=a.pet>0,talk=a.sayT>0?a.say:'',key=[a.pose,fr,a.dir,talk,a.jump>0,hide,wag,happy,a.carry,!!a.hand].join('|');
  g.setAttribute('transform','translate('+a.x.toFixed(1)+','+(a.y+critLift(a)).toFixed(1)+')');
  g.classList.toggle('nohit',!!a.nohit);
  if(g._k===key)return;g._k=key;
  if(hide){g.innerHTML='';return}
  const art=n==='dog'?dogArt(a.pose,fr,wag,a.carry):n==='cat'?catArt(a.pose,fr,a.jump>0,happy):mouseArt(fr,happy);
  // đang có tay vuốt: bong bóng nằm trên tay (petSayTop). Bong bóng không nhận chuột: không che cú bấm vào biển tên, bàn BẠN
  // đỉnh bong bóng: đuôi bong bóng (dài 13.4) dừng ngay trên đỉnh hình (tai mèo, tai chuột)
  const top=Math.min(n==='dog'?(a.pose==='sit'?-36:a.pose==='sleep'?-24:a.pose==='roll'?-28:-32):n==='cat'?(a.pose==='sit'?-32:-30):-23,petSayTop(a));
  g.innerHTML=R(-12,n==='mouse'?-9:-20,24,n==='mouse'?10:21,'transparent')+'<g transform="scale('+a.dir+',1)">'+art+'</g>'+(talk?'<g pointer-events="none">'+critSay(top,talk)+'</g>':'');
 })}
// Bấm vào con vật: đang ngủ thì tỉnh dậy; hoạt hình vui bật thì được vuốt ve (petStart: kêu, tay, tim), tắt thì chỉ kêu như cũ
function poke(n){const a=CRIT[n];if(!a||(n==='mouse'&&a.hidden))return;
 if(n==='dog'&&a.mode==='sleep'){a.mode='roam';a.wait=12}
 if(n==='cat'&&a.mode==='nap'){a.mode='roam';a.wait=12}
 if(FUN.on)petStart(n,a);else say(a,PET_PLAIN[n],16);
 drawCrit()}
let lastT=0;
function critLoop(t){requestAnimationFrame(critLoop);
 if(!G||!CRIT.dog||document.hidden||(typeof isSceneVisible==='function'&&!isSceneVisible())){lastT=t;return}
 const k=lastT?Math.min(3,(t-lastT)/50):1;lastT=t;
 if(MOTION_OK)think(k);else[CRIT.dog,CRIT.cat,CRIT.mouse].forEach(a=>{if(a.sayT>0)a.sayT-=k});
 petFrame(k);
 drawCrit()}
requestAnimationFrame(critLoop);

