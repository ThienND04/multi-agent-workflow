/* ---------- chó, mèo, chuột chạy khắp văn phòng ---------- */
// Lối đi là lưới điểm cách nhau 4 đơn vị dọc các đoạn thẳng; con vật đi theo đường ngắn nhất (BFS) giữa hai điểm.
// Chó đi dạo, thỉnh thoảng ra ngồi cạnh bàn bạn hay về ổ ngủ. Chuột chui ra từ lỗ chân tường chạy một vòng rồi về,
// mèo rượt theo; chuột về lỗ thì mèo ngồi canh. Chó đi sát mèo thì mèo giật mình nhảy lên rồi bỏ chạy.
// Lớp #pets riêng, không bị thay khi trang làm mới 3 giây.
const XL=16,XR=OWNER_X,BASE_Y=124,q4=v=>Math.round(v/4)*4;
// BASE_END: lối sát tường dừng ở đây (trước bàn của bạn); SPOT_Y: chó ngồi trên thảm đỏ ngay dưới bàn, không che biển "BẠN"
const BASE_END=q4(AX-32),SPOT_Y=q4(FLOOR_Y+42);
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
/* hình con vật: gốc toạ độ ở giữa chân, mặt quay sang phải */
// carry: ngậm bóng (ném bóng cho chó); roll: lăn ra ngửa bụng, bốn chân chổng lên (được vuốt ve nhiều)
function dogArt(pose,fr,wag,carry){const c='#c98d52',d='#8a5a30',l='#f3dcb8';
 const head=(x,y)=>C(x,y,5,c,K(.9))+E(x+4,y+1.5,3.2,2.3,l,K(.6))+C(x+6.8,y+.7,1,OL)+C(x+1.2,y-1.4,.9,OL)+P('M'+(x-3)+' '+(y-4)+' q-3.5 2 -2 8 q2.5 -1 3 -6z',d,K(.6));
 const ball=(x,y)=>carry?'<g transform="translate('+x+','+y+')">'+ballArt()+'</g>':'';
 if(pose==='roll')return LN('M-9 -4 q-5 '+(wag?-5:0)+' -8 '+(wag?-7:-2),c,2.4)
  +[-7.5,-3.5,1,5].map((x,i)=>RR(x,-16+(i%3?-1:0),3,8,1.4,c,K(.6))+E(x+1.5,-15.6+(i%3?-1:0),1.9,1.3,l,K(.4))).join('')
  +E(0,-5,10,5,c,K(.9))+E(-.6,-7.4,6.6,2.4,l)+RR(5.4,-8.4,2.2,5.4,1,'#d64545')
  +C(10.4,-4.6,4.8,c,K(.9))+P('M7.4 -1.6 q-1.6 4 1.6 5.4 q1 -2.4 .8 -4.6z',d,K(.6))+E(13.4,-3.2,2.6,1.8,l,K(.6))+C(15.4,-3.6,.9,OL)
  +LN('M8.4 -6.8 q1 -1.2 2 0 M11.6 -7 q1 -1.2 2 0',OL,.7)+E(12.8,-.8,1.1,1.6,'#f08a9a',K(.4));
 if(pose==='sleep')return LN('M-10 -3 q-4 3 1 4',c,2.4)+E(0,-4.6,11,4.8,c,K(.9))+E(-2,-2.6,6,1.6,l)+C(8,-4.6,4.6,c,K(.9))+P('M5.5 -8 q-3 1 -2 6 q2 -1 3 -4z',d,K(.6))
  +E(11.4,-3.3,2.6,1.9,l,K(.6))+C(13.7,-3.7,.9,OL)+LN('M7.6 -5.4 q1 .9 2 0',OL,.7)+T(6,-13,7,'#8a7a6a','z','middle').replace('<text','<text class="zzz"');
 if(pose==='sit')return LN('M-6 -2 q-5 '+(wag?-3:1)+' -8 '+(wag?-6:-3),c,2.4)+E(-2,-3,6,3,c,K(.8))+E(0,-9,6,7,c,K(.9))+E(2,-8,3,4,l)
  +RR(2,-6,3,6,1.4,c,K(.6))+RR(5,-6,3,6,1.4,c,K(.6))+head(4,-17)+RR(1,-12.5,6,2,1,'#d64545')+C(4,-10.2,1,'#f2c14e')+ball(10,-10.4);
 const o=fr?1.6:-1.6;
 return LN('M-9 -9 q-5 '+(wag?-4:-2)+' -4 -9',c,2.4)+RR(-8-o,-6,3,6,1.4,d,K(.6))+RR(4+o,-6,3,6,1.4,d,K(.6))
  +E(0,-9,10,5,c,K(.9))+E(1,-6.6,7,1.8,l)+RR(-6+o,-6,3,6,1.4,c,K(.6))+RR(6-o,-6,3,6,1.4,c,K(.6))+head(10,-14)+RR(6,-10.6,5,2,1,'#d64545')+C(8.5,-8.4,1,'#f2c14e')+ball(16,-7.4)}
// happy: được vuốt ve, mắt nhắm tít
function catArt(pose,fr,jump,happy){const c='#8d96a8',d='#5d6576',w='#eef1f6';
 const eye=(x,y)=>happy?LN('M'+(x+.6)+' '+(y-.2)+' q1 -1.3 2 0',OL,.7):C(x+1.6,y-.6,jump?1.2:.9,jump?'#ffffff':'#2b2b2b',jump?K(.5):'');
 const head=(x,y)=>P('M'+(x-3)+' '+(y-2.5)+' l.6 -5 l3.2 3z',c,K(.6))+P('M'+(x+1.6)+' '+(y-3.6)+' l2.4 -3.8 l1 4.6z',c,K(.6))+C(x,y,4.3,c,K(.8))
  +E(x+2.8,y+1.2,1.9,1.3,w)+eye(x,y)+C(x+4.3,y+.6,.6,'#f3a3a3')+LN('M'+(x+3)+' '+(y+1.2)+' l3.2 -.6 M'+(x+3)+' '+(y+1.8)+' l3.2 .7',d,.4);
 if(pose==='sleep')return LN('M-7 -1.5 q2 3 10 2',d,1.8)+E(0,-3.6,7.5,3.6,c,K(.8))+LN('M-3 -6.6 l.8 2 M0 -7 l.4 2 M3 -6.8 l0 2',d,.7)+C(5,-4,3.3,c,K(.7))
  +P('M3 -6 l.6 -3 l2 2z',c,K(.5))+P('M6 -6.6 l1.8 -2.4 l.6 3z',c,K(.5))+LN('M5 -4 q.8 .7 1.6 0',OL,.6)+'<text class="zzz" x="2" y="-11" font-size="6" fill="#8a7a6a" text-anchor="middle">z</text>';
 if(pose==='sit')return LN('M-3 -1 q-7 0 -5 -7',c,2)+E(0,-6,5,6,c,K(.8))+E(2,-5,2.4,4,w)+RR(1,-4,2.2,4,1,c,K(.5))+RR(3.6,-4,2.2,4,1,c,K(.5))+head(2,-13.5);
 const o=fr?1.2:-1.2;
 return LN('M-7 -7 q-6 -1 -6 '+(fr?-9:-8),c,2)+RR(-6-o,-4,2,4,1,d)+RR(4+o,-4,2,4,1,d)+E(0,-6.5,8,3.6,c,K(.8))
  +LN('M-3 -9.6 l1 2.4 M0 -10 l.5 2.4 M3 -9.8 l0 2.3',d,.8)+RR(-5+o,-4,2,4,1,c,K(.5))+RR(5-o,-4,2,4,1,c,K(.5))+head(8,-10)}
// blush: được vuốt ve, má ửng hồng, mắt nhắm
function mouseArt(fr,blush){const c='#a5978a';
 return LN('M-4 -2 q-4 -2.4 -7 0',' #d8b4a8',.8)+C(-2+(fr?1:0),-.4,.8,c)+C(2-(fr?1:0),-.4,.8,c)+E(0,-2.6,4.2,2.6,c,K(.6))+C(2.4,-4.6,1.6,blush?'#ff8fa8':'#f3b3b3',K(.4))
  +E(4.2,-2.4,1.9,1.6,c)+C(6.1,-2.6,.55,'#f3a3a3')+(blush?E(4,-1.3,1.5,.8,'#ff5f86',' opacity=".85"')+LN('M3.7 -3.1 q.6 -.7 1.2 0',OL,.5):C(4.4,-3,.45,OL))}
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
  const top=Math.min(n==='dog'?(a.pose==='sit'?-36:a.pose==='sleep'?-24:a.pose==='roll'?-28:-32):n==='cat'?(a.pose==='sit'?-32:-27):-20,petSayTop(a));
  g.innerHTML=R(-12,n==='mouse'?-8:-20,24,n==='mouse'?9:21,'transparent')+'<g transform="scale('+a.dir+',1)">'+art+'</g>'+(talk?'<g pointer-events="none">'+critSay(top,talk)+'</g>':'');
 })}
// Bấm vào con vật: đang ngủ thì tỉnh dậy; hoạt hình vui bật thì được vuốt ve (petStart: kêu, tay, tim), tắt thì chỉ kêu như cũ
function poke(n){const a=CRIT[n];if(!a||(n==='mouse'&&a.hidden))return;
 if(n==='dog'&&a.mode==='sleep'){a.mode='roam';a.wait=12}
 if(n==='cat'&&a.mode==='nap'){a.mode='roam';a.wait=12}
 if(FUN.on)petStart(n,a);else say(a,PET_PLAIN[n],16);
 drawCrit()}
let lastT=0;
function critLoop(t){requestAnimationFrame(critLoop);
 if(!G||!CRIT.dog){lastT=t;return}
 const k=lastT?Math.min(3,(t-lastT)/50):1;lastT=t;
 if(MOTION_OK)think(k);else[CRIT.dog,CRIT.cat,CRIT.mouse].forEach(a=>{if(a.sayT>0)a.sayT-=k});
 petFrame(k);
 drawCrit()}
requestAnimationFrame(critLoop);

