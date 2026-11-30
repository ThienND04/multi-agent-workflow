/* ---------- trạng thái một agent trong một tính năng ---------- */
function stateOf(a,dir){
 if(!a)return{kind:'bad',txt:'?',label:'Chưa khai báo trong agents.txt',on:false};
 const here=a.pending.filter(p=>p.indexOf(dir+'/')===0).length;
 // dir thuộc một trong các tính năng ids ("F-005")? ids rỗng (không biết) hay dir rỗng (cây nước) thì coi là có
 const inF=ids=>!dir||!ids.length||ids.some(F=>dir.indexOf(F+'-')===0);
 // Agent đang chạy (subagent qua .sub, auto/window qua .job) chỉ hiện "…" ở dãy bàn của tính năng nó đang làm
 const runHere=a.running&&inF(a.runIn||[]),what=a.sub||a.job;
 if(runHere)return{kind:'run',txt:'…',label:a.sub?'Master đang gọi ('+a.sub+')':'Đang chạy'+(a.job?' ('+a.job+')':''),on:true};
 if(a.running&&!here)return{kind:'idle',txt:'z',label:'Đang chạy ở '+what,on:false};
 // Dòng .now của Master: có mã F-NNN thì chỉ hiện ở dãy bàn tính năng đó, không có mã thì hiện ở mọi dãy của Master
 if(a.now&&inF(a.now.match(/F-\d+/g)||[]))return a.nowWait?{kind:'wait',txt:'!',label:a.now,on:true}:{kind:'run',txt:'…',label:a.now,on:true};
 if(here)return{kind:'wait',txt:String(here),label:(Object.hasOwn(MODE_WAIT,a.mode)&&MODE_WAIT[a.mode])||'Có việc, cần mở phiên tay',on:true};
 // Bận ở tính năng khác (.now của Master, hay file chờ ở dãy khác): đừng ghi "Rảnh" kẻo bạn tưởng agent đang rảnh
 const nowIn=(a.now&&a.now.match(/F-\d+/g))||[];
 if(nowIn.length)return{kind:'idle',txt:'z',label:'Đang ở '+[...new Set(nowIn)].join(', ')+': '+a.now,on:false};
 const waitIn=[...new Set(a.pending.map(p=>(p.match(/F-\d+/)||[''])[0]).filter(Boolean))];
 if(waitIn.length)return{kind:'idle',txt:'z',label:'Có việc ở '+waitIn.join(', '),on:false};
 return{kind:'idle',txt:'z',label:'Rảnh',on:false};
}

/* ---------- dựng cảnh ---------- */
const CW=0.6; // độ rộng một ký tự monospace so với cỡ chữ
const cut=(t,n)=>t.length>n?t.slice(0,Math.max(1,n-1))+'…':t;
// Khung rộng W. Tường cao tới FLOOR_Y. Các dãy bàn từ LX tới BR, cách nhau GAP (lối đi cho thú cưng).
// Lối đi thảm đỏ từ AX, rộng AW, chính giữa là bàn của bạn. TOP: dãy bàn đầu tiên. Dưới cùng là góc nghỉ.
// TOP: dãy bàn đầu tiên; lối chó mèo phía trên nó, q4(TOP-12)=204, nằm dưới hàng biển tên thứ ba ở cây nước (y 162-182),
// để con vật (lớp #pets nằm trên cảnh) không che tên và không chặn cú bấm vào agent ở cây nước
const W=720, FLOOR_Y=118, LX=24, BR=640, AX=652, AW=48, OWNER_X=AX+AW/2, COL0=LX+124, STEP=98, PER_ROW=5, ROW_H=130, HEAD=30, TOP=216, GAP=24;
// HOLE_X: lỗ chuột ở chân tường, giữa cửa và bảng trắng, trên lối sát tường (lối này bắt đầu sau cây nước, xem BASE_X0).
// DOOR_X: mép trái cửa (quản đốc của hoạt hình vui ra vào ở đây)
const BED_X=200, HOLE_X=360, DOOR_X=298;
// Khối gọn: tính năng có tối đa COMPACT_SEATS chỗ (Master và 1-2 người: làn nhanh, đang làm rõ, làm trực tiếp) chỉ rộng
// nửa hàng, hai khối gọn chung một hàng, để vài việc nhỏ không mỗi việc chiếm cả một dãy bàn trống, đẩy dãy khác xuống dưới.
// HALF_W đủ chỗ cho bàn Master, hai bàn và biển tên của bàn cuối: SEAT_DX + STEP + 72/2 + DESK_LBL_W/2 = 306
const COMPACT_SEATS=3, MID_GAP=4, HALF_W=(BR-LX-MID_GAP)/2, SEAT_DX=COL0-LX;
// Khối phiên chat (Master không cầm tính năng nào đang mở) không phải tính năng nào: màu trung tính, không lấy màu của bảng màu tính năng
const DIRECT_COLOR='#6f7f94';
// Biển tên rộng tối đa bằng khoảng cách tâm hai bàn kề nhau trừ 2, để không đè biển bên cạnh.
// Bàn Master (rộng 100) cách bàn đầu tiên 102 đơn vị: biển Master rộng tới 2*102 - DESK_LBL_W
const DESK_LBL_W=STEP-2, MASTER_LBL_W=108;
// Cây nước: tối đa COOLER_MAX người đứng cách nhau COOLER_STEP, đỉnh đầu ở COOLER_Y; biển tên so le COOLER_ROWS hàng để mỗi biển rộng hơn
const COOLER_X=162, COOLER_Y=80, COOLER_STEP=28, COOLER_ROWS=3, COOLER_MAX=5;
// Sàn trống dưới bảng trắng, giữa lối chó mèo sát chân tường và lối trên dãy bàn đầu: nhãn pháo giấy, dưới nó là
// bong bóng "watch.sh ngừng bất thường" (hai cái hiện cùng lúc cũng không chồng nhau, không che người hay cửa)
const NOTE_X=436, PARTY_Y=127, DEAD_Y=147;
// Đêm theo giờ máy (skill pixel-ui mục 8), không theo chế độ màu tối; build() tính lại mỗi lần dựng cảnh
let NIGHT=dayPhase()==='night';
const MOTION_OK=!window.matchMedia||!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Nhớ chỗ của từng agent ở lần vẽ trước: đổi chỗ (cây nước ↔ bàn) thì cho đi bộ; tính năng vừa xong thì bắn pháo giấy
const PREV_PLACE=new Map(),PREV_STATUS=new Map(),ARRIVE=new Map();let PARTY=[];
const WALK_MS=1400;
// Agent vừa đi bộ tới chỗ mới: ẩn ở chỗ mới cho tới khi người đi bộ tới nơi (kể cả qua các lần làm mới 3 giây)
const arriving=id=>{const t=ARRIVE.get(id);if(!t)return null;const e=Date.now()-t;return e<WALK_MS+50?e:null};
// key: chỗ ngồi ("<dãy>/<ID>", "cooler/<ID>"), riêng cho từng chỗ vì một agent có thể ngồi ở nhiều dãy bàn
const agG=(id,label,inner,key)=>{const e=arriving(id);
 return '<g class="ag'+(openId===id?' on':'')+(e!=null?' arrive':'')+(FUN.hide.has(key)?' away':'')+'"'+(e!=null?' style="animation-delay:-'+(e/1000).toFixed(2)+'s"':'')
  +' data-id="'+esc(id)+'" data-k="'+esc(key)+'" tabindex="0" role="button" aria-label="'+esc(id+': '+label)+'"><title>'+esc(id+': '+label)+'</title>'+inner+'</g>'};
// Tìm lại nhân vật sau khi vẽ lại: đúng chỗ ngồi nếu còn, không thì (vừa đổi chỗ) chỗ đầu tiên của agent đó
const findAg=(root,key,id)=>(key&&root.querySelector('.ag[data-k="'+CSS.escape(key)+'"]'))||(id?root.querySelector('.ag[data-id="'+CSS.escape(id)+'"]'):null);

// Một chỗ ngồi: màn hình, bàn, đồ trên bàn, người quay lưng, ghế, bong bóng, biển tên
// Y: mép trên mặt bàn; đầu người ngồi ở Y+6, người đứng ở Y-2
function station(f,id,a,x,w,top,isMaster,color){
 const Y=top+50,cx=x+w/2,role=a?a.role:(id.split('-')[0]||'coder');
 // Khối phiên chat chỉ có dòng .now (không file, có khi không mã F-NNN): đang làm, hay chờ bạn. Dòng không đổi quá
 // STALE_NOW_MS thì phiên có thể đã đóng: ngồi gật gù, không gõ phím, kẻo dòng từ mấy hôm trước trông như việc đang làm
 const since=f.direct?whenOf(a.nowAt):'',nowOld=f.direct&&!a.nowWait&&Date.now()-a.nowAt>STALE_NOW_MS;
 let st=!f.direct?stateOf(a,f.dir):a.nowWait?{kind:'wait',txt:'!',label:a.now,on:true}
  :nowOld?{kind:'idle',txt:'z',label:a.now+' (không đổi từ '+since+', phiên có thể đã đóng)',on:false}:{kind:'run',txt:'…',label:a.now,on:true};
 // Master không còn file chờ nhưng tính năng đang chờ chủ dự án: hiện "!" thay vì "z" (như trước)
 if(isMaster&&st.kind==='idle'&&S.owner.some(o=>o.path.indexOf(f.dir+'/')===0))st={kind:'wait',txt:'!',label:'Chờ bạn (xem mục Cần bạn)',on:true};
 // Câu hỏi của agent này trong tính năng còn mở, chưa tới lượt nó: giơ tay
 const asking=!!a&&!isMaster&&st.kind!=='run'&&st.txt!=='!'&&f.items.some(it=>it.kind==='questions'&&it.from===id&&it.status==='open'&&it.to!==id);
 const bugs=f.items.some(it=>it.kind==='bugs'&&it.to===id&&it.status==='open');
 const L=look(id),run=st.kind==='run',standUp=isMaster&&st.txt==='!',notes=hashN(id)%3===0;
 const pose=run?'type':asking?'hand':st.kind==='wait'?'wait':'idle';
 const bubbleTxt=asking?'?':st.txt,bubbleKind=asking?'wait':st.kind;
 let s=selBox(x-4,top+2,w+8,ROW_H-6);
 if(isMaster)s+=screen(x+12,Y-27,true,run,color,notes)+screen(x+w-44,Y-27,true,run,'#55d27a',false);
 else s+=screen(cx-16,Y-27,!!(a&&st.on),run,color,notes);
 s+=desk(x,Y,w)+keyboard(cx,Y+2.5)+cup(x+w-13,Y-3,run);
 if(isMaster)s+=papers(x+4,Y-2);else s+=deskDeco(id,x+10,Y+6);
 if(role==='tester')s+=lensProp(cx+13,Y);
 if(bugs)s+=bug(x+4,Y+12);
 // Master chờ bạn: đứng dậy quay lại, giơ tờ giấy; còn lại ngồi quay lưng nhìn màn hình
 if(standUp)s+=chair(cx+20,Y+27)+standFront(cx-8,Y-2,L,role,color,'paper');
 else s+=(a?sitBack(cx,Y+6,L,role,color,pose):'<g opacity=".45">'+sitBack(cx,Y+6,L,role,'#8f9bb0','idle')+'</g>')+chair(cx,Y+27);
 // khối phiên chat: tiêu đề khối đã ghi dòng .now, biển tên chỉ ghi từ lúc nào (biết việc nhỏ kéo dài bao lâu)
 const short=f.direct?(standUp?'chờ bạn':nowOld?'không đổi':'đang làm')+' từ '+since:shortOf(a,st,asking,f.id);
 s+=bubble(cx,top+4,bubbleTxt,bubbleKind)+label(cx,Y+56,id,short,asking?'wait':st.kind,isMaster?MASTER_LBL_W:DESK_LBL_W);
 // có việc mà chưa ai làm (bong bóng số, không giơ tay hỏi): quản đốc tới nhắc (hoạt hình vui); không có chuyển động
 // thì chỉ vẽ cái roi nhỏ cạnh bong bóng, cùng ý. Đang chạy ở tính năng khác (subagent, auto có việc xếp hàng ở dãy này)
 // thì không ai lười cả: không nhắc
 const running=!!(a&&a.running);
 if(pose==='wait'&&/^\d+$/.test(st.txt)&&!running&&!funMotion())s+=whipIcon(cx+bubbleW(bubbleTxt)/2+2,top+3);
 const key=(f.dir||'direct')+'/'+id;
 // chỗ ngồi cho hoạt hình vui (vươn vai, nói chuyện, reo mừng, quản đốc); y như người đứng ở bàn (Y-2), giống chỗ của người đi bộ
 FUN.spots.set(key,{id,key,zone:'desk',x:cx,y:Y-2,pose:standUp?'stand':a?pose:'ghost',kind:st.kind,txt:st.txt,run:running,dir:f.dir,role,color});
 return agG(id,st.label+(asking?' · đang chờ Master trả lời câu hỏi':'')+(bugs?' · có lỗi Tester báo':''),s,key);
}

// Tiêu đề khối: tên, nhãn trạng thái, nhãn làn. Mọi thứ cắt cho vừa bề rộng khối w (khối gọn chỉ nửa hàng).
// Tính năng: nhãn trạng thái ngắn và quan trọng ("chờ bạn nghiệm thu") nên cắt tên trước, tên chỉ giữ chắc HEAD_TITLE_KEEP
// ký tự (mã F-NNN). Khối phiên chat: giữ nguyên tên ("Làm trực tiếp · master-NN"), cắt dòng .now ở nhãn trạng thái
const HEAD_FS=8.5, CHIP_FS=7.5, LANE_FS=7, HEAD_TITLE_KEEP=10;
function blockHead(b,x,y,w){
 const lane=LANE_NOTE[b.f.lane],lnw=lane?lane.chip.length*CW*LANE_FS+10:0;
 // chỗ cho tên và nhãn trạng thái: khung tiêu đề từ x+4 tới x+w-4, đệm 6 hai bên và giữa các nhãn
 const room=w-26-(lane?lnw+6:0),keep=b.f.direct?b.title.length:Math.min(b.title.length,HEAD_TITLE_KEEP);
 const sv=cut(b.status,Math.max(6,Math.floor((room-keep*CW*HEAD_FS-12)/(CW*CHIP_FS)))),svw=sv.length*CW*CHIP_FS+12;
 const lbl=cut(b.title,Math.floor((room-svw)/(CW*HEAD_FS))),lw=lbl.length*CW*HEAD_FS,lx=x+22+lw+svw;
 let s=RR(x+4,y+6,lw+svw+18+(lane?lnw+6:0),18,4,b.color)+T(x+10,y+18.5,HEAD_FS,'#ffffff',lbl,'start')
  +RR(x+16+lw,y+9,svw,12,3,b.warn?'#ffe066':'rgba(255,255,255,.88)')+T(x+16+lw+svw/2,y+17.8,CHIP_FS,b.warn?'#7a2a00':'#3b2a20',sv);
 if(lane)s+='<g role="img" aria-label="'+esc(lane.full)+'"><title>'+esc(lane.full)+'</title>'
  +RR(lx,y+9,lnw,12,3,'rgba(255,255,255,.16)',' stroke="#ffffff" stroke-width="1"')+T(lx+lnw/2,y+17.6,LANE_FS,'#ffffff',lane.chip)+'</g>';
 return s;
}
// Xếp khối thành hàng: khối lớn chiếm cả hàng; khối gọn rộng nửa hàng, khối gọn kế tiếp lấp nửa còn trống của hàng
// trước (kể cả khi có khối lớn xen giữa), để vài việc nhỏ không mỗi việc một hàng
function layoutRows(blocks){
 const rows=[];let half=null;
 blocks.forEach(b=>{
  if(!b.compact){rows.push({h:b.h,cells:[{b,x:LX,w:BR-LX}]});return}
  if(half){half.cells.push({b,x:LX+HALF_W+MID_GAP,w:HALF_W});half.h=Math.max(half.h,b.h);half=null;return}
  half={h:b.h,cells:[{b,x:LX,w:HALF_W}]};rows.push(half);
 });
 return rows;
}

function build(){
 NIGHT=dayPhase()==='night';
 const byId=Object.fromEntries(S.agents.map(a=>[a.id,a]));
 const now=Date.now();
 FUN.spots.clear(); // station() và cây nước ghi lại chỗ của từng nhân vật ở lần vẽ này
 // tính năng vừa chuyển sang "xong" ở lần làm mới này: pháo giấy 6 giây, người trong nhóm reo mừng (hoạt hình vui)
 S.features.forEach(f=>{const p=PREV_STATUS.get(f.dir);if(p&&p!=='done'&&f.status==='done'){PARTY.push({id:f.id,at:now});funCheer(f.members)}PREV_STATUS.set(f.dir,f.status)});
 PARTY=PARTY.filter(p=>now-p.at<6000);
 // tính năng đã xong hay đã giao rời văn phòng (chỉ còn trên bảng trắng); màu lấy từ FEAT_COLOR
 const blocks=S.features.filter(f=>f.status!=='done'&&f.status!=='delivered').map(f=>{
  const ms=f.members.filter(m=>m===f.master);
  const others=f.members.filter(m=>m!==f.master).sort((a,b)=>{const ra=(byId[a]||{}).role||'',rb=(byId[b]||{}).role||'';return ra===rb?a.localeCompare(b):(ra==='coder'?-1:rb==='coder'?1:ra.localeCompare(rb))});
  const rows=Math.max(1,Math.ceil(others.length/PER_ROW)),master=ms[0]||f.master||'';
  return{f,color:FEAT_COLOR.get(f.dir)||COLORS[0],master,others,rows,h:HEAD+rows*ROW_H+6,
   // chỗ Master luôn để dành (bàn người khác bắt đầu sau nó), nên chỉ đếm người khác: tối đa COMPACT_SEATS - 1
   title:f.id+' · '+f.title,status:stOf(f),warn:f.to==='owner',compact:others.length<COMPACT_SEATS};
 });
 const featBlocks=blocks.slice(),members=new Set(blocks.flatMap(b=>[b.master,...b.others]));
 // Master có .now mà không cầm tính năng nào đang mở vẫn là đang làm việc: ngồi ở một khối gọn riêng, không đứng ở cây nước.
 // Chỉ ghi "Làm trực tiếp" khi dòng .now nói vậy (làn trực tiếp: Master tự sửa 1-3 file, không có file trong workflow/).
 // Còn lại là "Phiên chat": chờ xác nhận làn, watch.sh dừng, tính năng đã giao chờ MR… không phải đang sửa việc nhỏ
 // Đang lọc theo luồng hay repo: Master cầm tính năng bị ẩn không phải "rảnh", nên không dựng khối phiên chat cho họ
 const hiddenBusy=new Set((S._all||[]).filter(f=>!S.features.includes(f)&&f.status!=='done'&&f.status!=='delivered').flatMap(f=>f.members||[]));
 S.agents.filter(a=>a.role==='master'&&a.now&&!members.has(a.id)&&!hiddenBusy.has(a.id)).forEach(a=>blocks.push({
  f:{dir:'',id:'',title:'',items:[],direct:true},color:DIRECT_COLOR,master:a.id,others:[],rows:1,h:HEAD+ROW_H+6,
  title:(/làn trực tiếp/i.test(a.now)?'Làm trực tiếp':'Phiên chat')+' · '+a.id,status:directNow(a.now),warn:a.nowWait,compact:true}));
 const busy=new Set(blocks.flatMap(b=>[b.master,...b.others]));
 // Cây nước chỉ vẽ COOLER_MAX người: ai đang chạy hay đang chờ được ưu tiên chỗ (sort ổn định, giữ thứ tự agents.txt trong nhóm)
 const freeRank=a=>{const k=stateOf(a,'').kind;return k==='wait'||k==='bad'?0:k==='run'?1:2};
 const free=S.agents.filter(a=>!busy.has(a.id)).sort((a,b)=>freeRank(a)-freeRank(b));
 const done=S.features.filter(f=>f.status==='done'),delivered=S.features.filter(f=>f.status==='delivered');
 // agent đổi khu (cây nước ↔ bàn) so với lần vẽ trước: ghi mốc để ẩn ở chỗ mới tới khi người đi bộ tới nơi
 if(MOTION_OK)S.agents.forEach(a=>{const q=PREV_PLACE.get(a.id),z=busy.has(a.id)?'desk':'cooler';if(q&&q.zone!==z)ARRIVE.set(a.id,now)});
 // vị trí các dãy bàn, các lối đi ngang (cho thú cưng) và góc nghỉ dưới cùng
 const rowsL=layoutRows(blocks),lanes=[q4(TOP-12)];let y=TOP;
 rowsL.forEach(r=>{r.y=y;lanes.push(q4(y+r.h+GAP/2));y+=r.h+GAP});
 if(!rowsL.length)lanes.push(q4(TOP+80));
 const laneL=lanes[lanes.length-1],laneB=laneL+60,H=laneB+14;
 const need=ownerWaits().total;
 const watch=(S.watch||{state:'never'}).state;
 // chỗ của từng agent ở lần vẽ này: để so với lần trước và cho đi bộ
 const place=new Map();
 // ---- tường, sàn, đồ trang trí: chỉ để nhìn, trình đọc màn hình bỏ qua (số liệu đã có ở huy hiệu và băng rôn)
 let s=defs()+'<g aria-hidden="true">'+wall()+R(0,FLOOR_Y,W,H-FLOOR_Y,'url(#fl)')+R(0,FLOOR_Y,W,5,'rgba(60,30,10,.12)');
 if(need)s+=P('M298 118 l50 0 l16 28 l-82 0z','rgba(255,214,140,.25)');
 s+=aisle(AX,FLOOR_Y,AW,H-FLOOR_Y)+bunting(64,290,11,4)+bunting(514,646,11,3);
 s+=bookshelf(10,28,48,84)+cooler(66)+pantry(102)+sconce(134,30)+windowPane(152,18,80,46)+clock(266,40,watch==='running')+door(DOOR_X,need>0)
  +P('M'+(HOLE_X-5)+' 117.5 l0 -4 q5 -7 10 0 l0 4z','#2b1d16')+whiteboard()+calendar(520,20)+poster(560,16)+sconce(604,30)+plantBig(616,FLOOR_Y);
 s+=lounge(laneB-4);
 if(NIGHT)s+=R(0,0,W,H,'rgba(20,30,70,.18)')+E(134,34,26,20,'url(#glow)')+E(604,34,26,20,'url(#glow)')+E(22,laneB-52,30,26,'url(#glow)');
 s+='</g>';
 if(need)s+=bubble(323,6,'!'+need,'bad');
 // ---- bảng trắng: các tính năng đang làm, rồi các tính năng đã giao, đã xong
 s+=T(NOTE_X,26,8.5,'#3b2a20','CÁC TÍNH NĂNG');
 const board=featBlocks.map(b=>({f:b.f,color:b.color})).concat(delivered.map(f=>({f,color:DELIVERED_COLOR})),done.slice().reverse().map(f=>({f,color:DONE_COLOR})));
 board.slice(0,4).forEach((b,i)=>{const y=31+i*16.5;
  s+=RR(371,y+1,6,6,1.5,b.color)+T(381,y+7.5,7.5,'#3b2a20',cut(b.f.id+' '+b.f.title,Math.floor(122/(CW*7.5))),'start')+T(381,y+15,7.2,b.f.to==='owner'?'#b23030':'#6b5c4e',stOf(b.f),'start')});
 if(board.length>4)s+=T(502,99,7,'#6b5c4e','+'+(board.length-4)+' nữa','end');
 if(!board.length)s+=T(NOTE_X,60,7.5,'#6b5c4e','(chưa có)');
 // pháo giấy: một nhãn chung trên sàn dưới bảng trắng (nền trắng, đọc được), nhiều tính năng xong cùng lúc không chồng chữ
 if(PARTY.length){const last=PARTY[PARTY.length-1];s+=confetti(NOTE_X,14,now-last.at)+bubble(NOTE_X,PARTY_Y,cut('🎉 '+PARTY.map(p=>p.id).join(', ')+' xong!',26),'run')}
 // ---- cây nước: agent rảnh đứng uống nước; biển tên so le COOLER_ROWS hàng để không đè nhau
 // .fig: hình và bong bóng, ẩn khi người đó đang ở lớp #fun (đi chơi); khung chọn và biển tên luôn ở lại
 free.slice(0,COOLER_MAX).forEach((a,k)=>{const cx=COOLER_X+k*COOLER_STEP,y=COOLER_Y,st=stateOf(a,''),key='cooler/'+a.id;
  place.set(a.id,{x:cx,y,zone:'cooler'});
  FUN.spots.set(key,{id:a.id,key,zone:'cooler',x:cx,y,pose:'stand',kind:st.kind,txt:st.txt,dir:'',role:a.role,color:'#8f9bb0'});
  s+=agG(a.id,st.label,selBox(cx-13,y-22,26,66)+'<g class="fig">'+standFront(cx,y,look(a.id),a.role,'#8f9bb0','cup').replace('class="sip"','class="sip" style="animation-delay:-'+(k*0.9)+'s"')
   +bubble(cx,y-18,st.txt,st.kind)+'</g>'+label(cx,y+40+(k%COOLER_ROWS)*(LBL_H+1),a.id,shortOf(a,st,false),st.kind,COOLER_ROWS*COOLER_STEP-2),key)});
 // ---- bàn của bạn, lối đi thảm đỏ chạy thẳng xuống
 {const cx=OWNER_X,L={hair:'#2d2d3a',skin:'#f5cfa6',style:'short',pants:'#3a3f5c'};
  let o=RR(cx-17,46,34,38,4,'#4a3b6b',K(1))+RR(cx-15,48,30,3,1.5,'#6a5a95');
  o+=standFront(cx,58,L,'boss','#2f6fe0','')+desk(cx-36,86,72,true)+laptopBack(cx,89)+cup(cx+20,80,true)+plantSmall(cx-25,92);
  o+=RR(cx-15,100,30,11,2,'#3b2a20',K(.6))+T(cx,108.5,8,'#f2c14e','BẠN')+bubble(cx,28,need?'!'+need:'z',need?'bad':'idle');
  s+='<g id="owner" tabindex="0" role="button" aria-label="'+esc(need?'Bàn của bạn: '+need+' việc chờ bạn':'Bàn của bạn: không có việc chờ')+'" style="cursor:pointer"><title>'+(need?need+' việc chờ bạn: bấm để xem':'Không có việc chờ bạn')+'</title>'+o+'</g>'}
 // ---- các dãy bàn: mỗi ô (bx, bw) là một khối, khối gọn rộng nửa hàng
 rowsL.forEach(row=>row.cells.forEach(({b,x:bx,w:bw})=>{
  const f=b.f,y=row.y,right=bx+bw;
  // .bh: bấm vào tiêu đề khối không tính là bấm sàn (không ném bóng cho chó)
  s+=rugBlock(bx,y,bw,b.h,b.color)+'<g class="bh">'+blockHead(b,bx,y,bw)+'</g>';
  const rowTop=r=>y+HEAD+r*ROW_H;
  // đồ giữa các bàn (cây, tủ hồ sơ, thùng rác) và cây ở cuối dãy; khối chỉ có Master thì đặt cây ở góc phải
  for(let r=0;r<b.rows;r++){const n=Math.min(PER_ROW,b.others.length-r*PER_ROW);
   for(let c=0;c<n;c++){const gx=bx+SEAT_DX+c*STEP+72+13;if(c===n-1&&gx>right-14)break;
    s+=gapDeco(c===n-1?0:hashN(f.dir+r+'/'+c)%4,c===n-1?Math.min(gx+12,right-18):gx,rowTop(r)+80)}}
  if(!b.others.length)s+=gapDeco(0,right-18,rowTop(0)+80);
  const seat=(id,x,w,top,isM)=>{
   if(!place.has(id))place.set(id,{x:x+w/2,y:top+48,zone:'desk'});
   s+=station(f,id,byId[id],x,w,top,isM,b.color);
  };
  if(b.master)seat(b.master,bx+8,100,rowTop(0),true);
  b.others.forEach((id,k)=>{const r=Math.floor(k/PER_ROW),c=k%PER_ROW;seat(id,bx+SEAT_DX+c*STEP,72,rowTop(r),false)});
 }));
 if(!blocks.length)s+=T((LX+BR)/2,TOP+44,9,'#3b2a20',done.length?'Không có tính năng nào đang làm':'Chưa có tính năng nào (workflow/F-*)');
 // ---- người đi bộ: agent vừa đổi chỗ (cây nước → bàn, bàn → cây nước). Vẽ ở lớp riêng #walk,
 // lần làm mới 3 giây (thay toàn bộ #office) không cắt ngang người đang đi
 const walkers=[];
 if(MOTION_OK)place.forEach((p,id)=>{const q=PREV_PLACE.get(id);if(!q||q.zone===p.zone)return;
  const a=byId[id];if(!a)return;
  // đang đi chơi (lớp #fun) thì được gọi vào bàn: đi từ chỗ đang đứng, không từ cây nước
  const from=funTakeBack(id)||q;
  walkers.push({x0:from.x,y0:from.y,x1:p.x,y1:p.y,svg:standFront(0,0,look(id),a.role,'#8f9bb0','')})});
 PREV_PLACE.clear();place.forEach((p,id)=>PREV_PLACE.set(id,p));
 ARRIVE.forEach((t,id)=>{if(now-t>WALK_MS+100)ARRIVE.delete(id)});
 // ---- watch.sh ngừng bất thường: tắt đèn. Lớp tối không nhận chuột để vẫn bấm được nhân vật bên dưới;
 // bong bóng đặt trên sàn trống dưới bảng trắng, không che cửa hay người ở cây nước
 if(watch==='dead'){const t='watch.sh ngừng bất thường',bw=t.length*8.5*CW+10;
  s+='<g pointer-events="none">'+R(0,0,W,H,'rgba(10,10,30,.38)')+'<g class="bub bob">'+RR(NOTE_X-bw/2,DEAD_Y,bw,16,4,'#ffe6e3',K(1.5))+T(NOTE_X,DEAD_Y+11.5,8.5,'#b23030',t)+'</g></g>'}
 const svg=$('#office');
 // thay cả SVG mỗi lần vẽ: nhớ ai đang được chọn bằng bàn phím (đúng chỗ ngồi) để trả lại tiêu điểm, kẻo Tab phải đi lại từ đầu trang
 const fe=document.activeElement,refocus=fe&&svg.contains(fe)?{owner:fe.id==='owner',key:fe.dataset.k,id:fe.dataset.id}:null;
 svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.innerHTML=s;
 // lớp người đi bộ, chó mèo nằm trên lớp tối của #office: tự làm tối theo, kẻo đèn tắt mà chúng vẫn sáng
 const wk=$('#walk');wk.setAttribute('viewBox','0 0 '+W+' '+H);wk.classList.toggle('dim',watch==='dead');
 const pets=$('#pets');pets.setAttribute('viewBox','0 0 '+W+' '+H);pets.classList.toggle('dim',watch==='dead');
 const fun=$('#fun');fun.setAttribute('viewBox','0 0 '+W+' '+H);fun.classList.toggle('dim',watch==='dead');
 funAfterBuild(laneB);
 walkers.forEach(w=>{const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','walker');g.innerHTML=w.svg;wk.appendChild(g);
  const an=g.animate([{transform:'translate('+w.x0+'px,'+w.y0+'px)'},{transform:'translate('+w.x1+'px,'+w.y1+'px)'}],{duration:WALK_MS,easing:'ease-in-out',fill:'forwards'});
  an.onfinish=()=>g.remove();setTimeout(()=>g.remove(),WALK_MS+800)}); // dự phòng: tab chạy nền thì hoạt hình có thể dừng
 // ---- lối đi cho chó, mèo, chuột: dải sàn sát chân tường, lối giữa các dãy bàn, hai lối dọc hai bên, lối trước góc nghỉ.
 // Lớp #pets nằm trên cảnh nên con vật không được đi hay ngồi đè lên chỗ bấm được (che chữ, chặn cú bấm): lối sát chân tường
 // chỉ chạy từ sau cây nước (BASE_X0) tới trước lối đi thảm đỏ (BASE_END), một lối dọc nối nó xuống lối trên dãy bàn đầu;
 // lối dọc bên phải bắt đầu dưới biển "BẠN"
 const segs=[[BASE_X0,BASE_Y,BASE_END,BASE_Y],[BASE_X0,BASE_Y,BASE_X0,lanes[0]],[XL,lanes[0],XL,laneB],[XR,SPOT_Y,XR,laneL],[XL,laneB,632,laneB]].concat(lanes.map(v=>[XL,v,XR,v]));
 const sig=JSON.stringify(segs);if(sig!==GSIG){GSIG=sig;setGraph(makeGraph(segs),laneB)}
 // bấm hay Enter vào nhân vật: mở bảng chi tiết và đưa tiêu điểm vào đó (trình đọc màn hình đọc tên agent)
 svg.querySelectorAll('.ag').forEach(g=>{const go=()=>{openId=g.dataset.id;openKey=g.dataset.k;KEY_DETAIL='';build();showDetail();$('#detailTitle').focus({preventScroll:true})};g.addEventListener('click',go);g.addEventListener('keydown',onActivate(go))});
 const ow=svg.querySelector('#owner');
 ow.addEventListener('click',toNeed);ow.addEventListener('keydown',onActivate(toNeed));
 if(refocus){const n=refocus.owner?ow:findAg(svg,refocus.key,refocus.id);if(n)n.focus({preventScroll:true})}
 const lg=$('#legend');lg.replaceChildren();
 lg.append(el('span',null,'Màn hình chạy code, tay gõ phím = đang làm · gõ ngón tay = có việc chờ (số trên bong bóng) · giơ tay "?" = đang chờ Master trả lời · bọ đỏ trên bàn = có lỗi Tester báo · Master đứng dậy quay lại giơ giấy "!" = chờ bạn · gật gù "z" = không có việc ở dãy này · bóng mờ "?" = ID chưa khai trong agents.txt'),
  el('span',null,'Dãy bàn nhỏ (Master và 1-2 người) chỉ rộng nửa hàng · khối xám = Master đang làm trong phiên chat, không cầm tính năng nào đang mở: "Làm trực tiếp" là tự sửa việc nhỏ, không có file trong workflow/; "Phiên chat" là việc khác (chọn làn, chờ MR…)'),
  el('span',null,'Cửa mở = có việc chờ bạn · đồng hồ đứng = watch.sh không chạy · đèn tắt = watch.sh ngừng bất thường · bấm (hoặc chạm) vào ai để mở chi tiết · bấm bàn "BẠN" để tới mục Cần bạn · bấm vào chó, mèo, chuột để vuốt ve (tắt hoạt hình vui thì chỉ nghe chúng kêu) · bấm sàn trống để ném bóng cho chó'),
  el('span',null,'Hoạt hình vui (nút bên dưới, chỉ để vui, không phải trạng thái): ai rảnh ở cây nước thỉnh thoảng đi pha cà phê (máy bốc khói), đọc sách, ngắm cửa sổ, ngồi sofa rồi quay về; ai rảnh ở bàn vươn vai; bong bóng tán gẫu, máy bay giấy; tính năng xong thì cả nhóm reo mừng; chó ghé cây nước xin xoa đầu, mèo nằm sofa hay trèo lên bàn người đang chờ. Người đi vắng vẫn bấm được ở chỗ cũ (biển tên còn đó), bấm hay Tab tới là về ngay; chó mèo đang ngồi cạnh ai, trên bàn ai thì bấm vào đó vẫn mở chi tiết người đó'),
  el('span',null,'Quản đốc cầm roi = có việc mà chưa ai làm (chưa được đánh thức): thỉnh thoảng quản đốc vào từ cửa, quất roi vào không khí cạnh người đó (với Master thì thổi còi) rồi đi tiếp. Tắt hoạt hình vui hay máy giảm chuyển động: chỉ có cái roi nhỏ cạnh bong bóng số'));
 if(free.length>COOLER_MAX)lg.append(el('span',null,'Ở cây nước, không hiện hết: '+free.slice(COOLER_MAX).map(a=>{const st=stateOf(a,'');return a.id+(st.kind==='idle'?'':' ('+st.label+')')}).join(', ')));
}

