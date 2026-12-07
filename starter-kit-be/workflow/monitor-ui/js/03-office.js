/* ---------- trạng thái một agent trong một tính năng ---------- */
// Quy ước dòng .now của Master (tương thích ngược: dòng một đoạn, không từ khoá mới thì hiện như trước):
//  - bắt đầu bằng "Rảnh" hay "Xong": Master không làm gì, chỉ ghi lại việc vừa xong. Ngồi "z", không vào dãy "Làm trực tiếp"
//  - nhiều đoạn cách nhau ";": dãy bàn của tính năng nào chỉ hiện đoạn có mã F-NNN của tính năng đó
//  - đoạn có "chờ bạn", "chờ Đại ca", "chờ nghiệm thu", "chờ push", "cho push" hay chữ "duyệt" (trừ "đã/được/vừa duyệt":
//    việc đã qua): dãy đó hiện "!" (chờ bạn).
//    Đoạn đầu còn theo cả dòng: dòng bắt đầu bằng "Chờ bạn:" (máy chủ đặt nowWait) thì đoạn đầu là chờ bạn
const NOW_IDLE_RE=/^\s*(rảnh|xong)(?![\p{L}\p{N}])/iu;
const NOW_WAIT_RE=/(^|[^\p{L}])(chờ\s+(bạn|đại\s*ca|nghiệm\s*thu|push)|cho\s+push|(?<!(?:đã|được|vừa)\s+)duyệt)(?![\p{L}])/iu;
// Master còn việc (dòng .now không rỗng, không "Rảnh"/"Xong"): không cầm tính năng nào thì ngồi dãy "Làm trực tiếp"
const masterBusy=a=>!!a&&a.role==='master'&&!!a.now&&!NOW_IDLE_RE.test(a.now);
// Phần dòng .now nói về dãy bàn dir: "Đang làm F-002 code T-01; F-001 chờ cho push" ở dãy F-001 chỉ còn "F-001 chờ cho push"
// (wait: đoạn đó là chờ bạn). null khi dòng không chia đoạn, dãy không phải tính năng, hay không đoạn nào có mã của dãy:
// khi đó dùng cả dòng như cũ
function nowPart(a,dir){
 const code=(String(dir||'').match(/^F-\d+/)||[])[0];if(!code)return null;
 const parts=a.now.split(/\s*;\s*/).filter(Boolean);if(parts.length<2)return null;
 const mine=parts.map((t,i)=>({t,i})).filter(p=>(p.t.match(/F-\d+/g)||[]).includes(code));if(!mine.length)return null;
 return{text:mine.map(p=>p.t).join('; '),wait:mine.some(p=>(p.i===0&&a.nowWait)||NOW_WAIT_RE.test(p.t))};
}
// fromNow: trạng thái lấy từ dòng .now (label là dòng hay đoạn của dãy này), shortOf và câu nói việc thật dùng nó
function stateOf(a,dir){
 if(!a)return{kind:'bad',txt:'?',label:'Chưa khai báo trong agents.txt',on:false};
 const here=a.pending.filter(p=>p.indexOf(dir+'/')===0).length;
 // dir thuộc một trong các tính năng ids ("F-005")? ids rỗng (không biết) hay dir rỗng (cây nước) thì coi là có
 const inF=ids=>!dir||!ids.length||ids.some(F=>dir.indexOf(F+'-')===0);
 // Agent đang chạy (subagent qua .sub, auto/window qua .job) chỉ hiện "…" ở dãy bàn của tính năng nó đang làm
 const runHere=a.running&&inF(a.runIn||[]),what=a.sub||a.job;
 if(runHere)return{kind:'run',txt:'…',label:a.sub?'Master đang gọi ('+a.sub+')':'Đang chạy'+(a.job?' ('+a.job+')':''),on:true};
 if(a.running&&!here)return{kind:'idle',txt:'z',label:'Đang chạy ở '+what,on:false};
 // "Rảnh…"/"Xong…": gật gù, nhãn vẫn là dòng đó; còn file chờ ở dãy này thì số việc chờ quan trọng hơn
 const nowIdle=!!a.now&&NOW_IDLE_RE.test(a.now);
 if(nowIdle&&!here)return{kind:'idle',txt:'z',label:a.now,on:false,fromNow:true};
 // Dòng .now của Master: có mã F-NNN thì chỉ hiện ở dãy bàn tính năng đó, không có mã thì hiện ở mọi dãy của Master;
 // dòng nhiều đoạn thì mỗi dãy chỉ hiện đoạn của nó (nowPart)
 if(a.now&&!nowIdle&&inF(a.now.match(/F-\d+/g)||[])){const p=nowPart(a,dir),label=p?p.text:a.now;
  return(p?p.wait:a.nowWait)?{kind:'wait',txt:'!',label,on:true,fromNow:true}:{kind:'run',txt:'…',label,on:true,fromNow:true}}
 if(here)return{kind:'wait',txt:String(here),label:(Object.hasOwn(MODE_WAIT,a.mode)&&MODE_WAIT[a.mode])||'Có việc, cần mở phiên tay',on:true};
 // Bận ở tính năng khác (.now của Master, hay file chờ ở dãy khác): đừng ghi "Rảnh" kẻo bạn tưởng agent đang rảnh
 const nowIn=(!nowIdle&&a.now&&a.now.match(/F-\d+/g))||[];
 if(nowIn.length)return{kind:'idle',txt:'z',label:'Đang ở '+[...new Set(nowIn)].join(', ')+': '+a.now,on:false};
 const waitIn=[...new Set(a.pending.map(p=>(p.match(/F-\d+/)||[''])[0]).filter(Boolean))];
 if(waitIn.length)return{kind:'idle',txt:'z',label:'Có việc ở '+waitIn.join(', '),on:false};
 return{kind:'idle',txt:'z',label:'Rảnh',on:false};
}
// Câu "đang làm gì" của người đang chạy việc ở dãy bàn f (nhân vật nói việc thật, 05-fun.js): Master nói dòng .now của dãy
// (bỏ mã tính năng của dãy, tiêu đề dãy đã ghi), người khác nói mã và tên việc lấy từ .sub/.job ("F-101 T-03" →
// "T-03: Thêm API login", tên tìm trong mọi tính năng kể cả đang bị bộ lọc ẩn). Rỗng: không có gì để nói
function jobText(a,st,f){
 if(!a||st.kind!=='run')return '';
 if(st.fromNow)return f.direct?directNow(st.label):nowText(st.label,f.id);
 const m=(a.sub||a.job||'').match(/(F-\d+)\s+([A-Z]-\d+)/);if(!m)return '';
 const ff=((S&&(S._all||S.features))||[]).find(x=>x.id===m[1]),it=ff&&ff.items.find(i=>i.id===m[2]||i.file.endsWith('/'+m[2]+'.md'));
 return m[2]+(it&&it.title?': '+it.title:'');
}
// Đã chờ bạn từ lúc nào ở dãy f (đồng hồ cạnh Master đứng chờ): file chờ bạn của tính năng sửa sớm nhất, hay lần ghi dòng .now
// khi chính dòng đó nói Master chờ bạn ở dãy này; lấy mốc sớm hơn. 0: không biết (không vẽ đồng hồ)
function waitStartOf(f,a,st){
 let t=0;const take=v=>{if(v>0&&(!t||v<t))t=v};
 if(f.dir)S.owner.forEach(o=>{if(o.path.indexOf(f.dir+'/')===0)take(o.at)});
 if(a&&st.fromNow&&st.kind==='wait')take(a.nowAt);
 return t;
}
// Chỗ các đồng hồ chờ ở lần vẽ gần nhất (toạ độ cảnh): bong bóng nói việc thật tránh đè lên
let WAIT_CLOCKS=[];

/* ---------- dựng cảnh ---------- */
const CW=0.6; // độ rộng một ký tự monospace so với cỡ chữ
const cut=(t,n)=>t.length>n?t.slice(0,Math.max(1,n-1))+'…':t;
// Khung rộng W. Tường cao tới FLOOR_Y. Các dãy bàn từ LX tới BR, cách nhau GAP (lối đi cho thú cưng).
// Lối đi thảm đỏ từ AX, rộng AW, chính giữa là bàn của bạn. TOP: dãy bàn đầu tiên. Dưới cùng là góc nghỉ.
// TOP: dãy bàn đầu tiên; lối chó mèo phía trên nó, q4(TOP-12)=204, nằm dưới hàng biển tên thứ ba ở cây nước (y 162-182),
// để con vật (lớp #pets nằm trên cảnh) không che tên và không chặn cú bấm vào agent ở cây nước
// W, LX, BR, AX, OWNER_X, PER_ROW đổi theo bề rộng cửa sổ (sceneLayout): cảnh rộng hết màn hình, dãy bàn dài ra thay vì phóng to
let W=720, LX=24, BR=640, AX=652, OWNER_X=676, PER_ROW=5;
const FLOOR_Y=118, AW=48, STEP=98, ROW_H=130, HEAD=30, TOP=216, GAP=24;
// Bề rộng tối thiểu (mọi đồ trên tường bên trái, bảng trắng, bàn của bạn vừa khít ở 720), khoảng từ mép phải cảnh tới lối thảm
// đỏ, và mép trái thảm các dãy bàn khi không có phòng chờ bên trái
const W_MIN=720, AX_FROM_RIGHT=68, BR_GAP=12, LX_BASE=24;
// Mật độ: SCENE_UPX điểm ảnh màn hình mỗi đơn vị cảnh (như cảnh cũ 720 đơn vị ở khung 1200px). Cảnh cao quá màn hình thì
// thử nhỏ dần theo FIT_SCALES (rộng thêm đơn vị, dãy bàn xếp được nhiều hơn, cảnh thấp lại) nhưng không dưới 0.8: chữ 7 đơn vị
// còn khoảng 9px. FIT_VIEW: phần chiều cao cửa sổ dành cho cảnh (chừa thanh nút dưới cảnh). SCENE_MIN_PX khớp min-width CSS
const SCENE_UPX=1200/W_MIN, FIT_SCALES=[1,.9,.8], FIT_VIEW=.82, SCENE_MIN_PX=900, SCENE_MIN_SPLIT_PX=740;
const SCENE_ZOOM_MAP={compact:.8,medium:.9,large:1};
const sceneZoomVal=()=>SCENE_ZOOM_MAP[typeof PREFS==='object'&&PREFS.sceneZoom]||.8;
// Phòng chờ cột trái (cảnh đủ rộng): người rảnh ngoài sức chứa cây nước, Master rảnh thật ngồi sofa ở đây. WR_X0: mép trái
// cột (lối dọc chó mèo XL và lối người đi chơi chạy bên trái nó), WR_W: rộng cột; cảnh hẹp hơn WR_MIN_W thì dùng góc nghỉ
// dưới cùng (chỉ vài chỗ). WR_PITCH: một hàng sofa (bong bóng trên đầu tới hai hàng biển tên so le dưới sofa)
const WR_X0=36, WR_W=124, WR_MIN_W=W_MIN+WR_W+40, WR_PITCH=100, WR_HEAD_DY=36, WR_SOFA_DX=8, WR_SEAT_DX=[26,70];
// HOLE_X: lỗ chuột ở chân tường, giữa cửa và bảng trắng, trên lối sát tường (lối này bắt đầu sau cây nước, xem BASE_X0).
// DOOR_X: mép trái cửa (quản đốc của hoạt hình vui ra vào ở đây)
const BED_X=200, HOLE_X=360, DOOR_X=298;
// Khối gọn: tính năng có tối đa COMPACT_SEATS chỗ (Master và 1-2 người: làn nhanh, đang làm rõ, làm trực tiếp) chỉ rộng
// HALF_W (nửa hàng ở cảnh 720), đứng cạnh khối khác (packRows), để vài việc nhỏ không mỗi việc chiếm cả một dãy bàn trống.
// HALF_W đủ chỗ cho bàn Master, hai bàn và biển tên của bàn cuối: SEAT_DX + STEP + 72/2 + DESK_LBL_W/2 = 306.
// SEAT_DX: bàn người đầu tiên cách mép trái khối (sau bàn Master)
const COMPACT_SEATS=3, MID_GAP=4, HALF_W=306, SEAT_DX=124;
// Bề rộng thật của khối có n người (không kể Master): bàn cuối ở SEAT_DX+(n-1)*STEP, cộng nửa bàn và nửa biển tên (84).
// Khối chỉ có Master (hay khối gọn) không hẹp hơn HALF_W: tiêu đề khối còn chỗ cho tên và nhãn trạng thái
const SEAT_TAIL=84;
const blockWidth=n=>Math.max(HALF_W,n>0?SEAT_DX+(n-1)*STEP+SEAT_TAIL:0);
// Số bàn tối đa một hàng của khối khi thảm rộng room
const seatsPerRow=room=>Math.max(1,Math.floor((room-SEAT_DX-SEAT_TAIL)/STEP)+1);
// Khối phiên chat (Master không cầm tính năng nào đang mở) không phải tính năng nào: màu trung tính, không lấy màu của bảng màu tính năng
const DIRECT_COLOR='#6f7f94';
// Biển tên rộng tối đa bằng khoảng cách tâm hai bàn kề nhau trừ 2, để không đè biển bên cạnh.
// Bàn Master (rộng 100) cách bàn đầu tiên 102 đơn vị: biển Master rộng tới 2*102 - DESK_LBL_W
const DESK_LBL_W=STEP-2, MASTER_LBL_W=108;
// Cây nước: tối đa COOLER_MAX người đứng cách nhau COOLER_STEP, đỉnh đầu ở COOLER_Y; biển tên so le COOLER_ROWS hàng để mỗi biển rộng hơn
const COOLER_X=162, COOLER_Y=80, COOLER_STEP=28, COOLER_ROWS=3, COOLER_MAX=5;
// Sàn trống dưới bảng trắng, giữa lối chó mèo sát chân tường và lối trên dãy bàn đầu: bong bóng "watch.sh ngừng bất thường"
// (không che người hay cửa). NOTE_X cũng là giữa bảng trắng
const NOTE_X=436, DEAD_Y=147;
// Bảng trắng: tối đa BOARD_LINES tính năng, mỗi tính năng hai dòng cao BOARD_LINE_H từ BOARD_Y; mỗi tính năng bấm được
// (mở danh sách file của nó, 07-things.js) trên vùng BOARD_HIT_X .. +BOARD_HIT_W
const BOARD_LINES=4, BOARD_Y=31, BOARD_LINE_H=16.5, BOARD_HIT_X=368, BOARD_HIT_W=138;
// Đồng hồ treo tường (bấm được: watch.sh quét lúc nào)
const CLOCK_X=266, CLOCK_Y=40, CLOCK_R=12;
// Đêm theo giờ máy (skill pixel-ui mục 8), không theo chế độ màu tối; build() tính lại mỗi lần dựng cảnh
let NIGHT=dayPhase()==='night';
const MOTION_OK=!window.matchMedia||!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Nhớ chỗ của từng agent ở lần vẽ trước: đổi chỗ (cây nước ↔ bàn) thì cho đi bộ. Trạng thái tính năng và việc (tasks) ở lần
// vẽ trước: vừa xong thì ăn mừng (finishedNow)
const PREV_PLACE=new Map(),PREV_STATUS=new Map(),PREV_ITEM=new Map(),ARRIVE=new Map();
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
 let st=!f.direct?stateOf(a,f.dir):a.nowWait?{kind:'wait',txt:'!',label:a.now,on:true,fromNow:true}
  :nowOld?{kind:'idle',txt:'z',label:a.now+' (không đổi từ '+since+', phiên có thể đã đóng)',on:false}:{kind:'run',txt:'…',label:a.now,on:true,fromNow:true};
 // Master không còn file chờ nhưng tính năng đang chờ chủ dự án: hiện "!" thay vì "z" (như trước)
 if(isMaster&&st.kind==='idle'&&S.owner.some(o=>o.path.indexOf(f.dir+'/')===0))st={kind:'wait',txt:'!',label:'Chờ bạn (xem mục Cần bạn)',on:true};
 // Câu hỏi của agent này trong tính năng còn mở, chưa tới lượt nó: giơ tay
 const asking=!!a&&!isMaster&&st.kind!=='run'&&st.txt!=='!'&&f.items.some(it=>it.kind==='questions'&&it.from===id&&it.status==='open'&&it.to!==id);
 const bugs=f.items.some(it=>it.kind==='bugs'&&it.to===id&&it.status==='open');
 const L=look(id),run=st.kind==='run',standUp=isMaster&&st.txt==='!',notes=hashN(id)%3===0;
 const pose=run?'type':asking?'hand':st.kind==='wait'?'wait':'idle';
 const bubbleTxt=asking?'?':st.txt,bubbleKind=asking?'wait':st.kind;
 let s=selBox(x-4,top+2,w+8,ROW_H-6);
 if(isMaster)s+=screen(x+12,Y-27,true,run,color,notes)+screen(x+w-44,Y-27,true,run,PAL.codeG,false);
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
 // Master đứng chờ bạn: thẻ đồng hồ "đã chờ bao lâu" ngay bên phải bong bóng "!" (như roi nhỏ cạnh bong bóng số), ngang
 // hàng bong bóng trạng thái: trên màn hình thứ hai của bàn Master, dưới tiêu đề dãy, xa biển tên dưới bàn
 const waitFrom=standUp?waitStartOf(f,a,st):0,waited=waitFrom?Math.max(0,Date.now()-waitFrom):-1;
 if(waited>=0){const wx=px(cx+bubbleW(bubbleTxt)/2+PX),wy=px(top+4),wc=waitClock(wx,wy,waited);
  s+='<g class="wclock">'+wc.svg+'</g>';WAIT_CLOCKS.push({x:wx,y:wy,w:wc.w,h:WAIT_CLOCK_H})}
 // có việc mà chưa ai làm (bong bóng số, không giơ tay hỏi): quản đốc tới nhắc (hoạt hình vui); không có chuyển động
 // thì chỉ vẽ cái roi nhỏ cạnh bong bóng, cùng ý. Đang chạy ở tính năng khác (subagent, auto có việc xếp hàng ở dãy này)
 // thì không ai lười cả: không nhắc
 const running=!!(a&&a.running);
 if(pose==='wait'&&/^\d+$/.test(st.txt)&&!running&&!funMotion())s+=whipIcon(cx+bubbleW(bubbleTxt)/2+2,top+3);
 const key=(f.dir||'direct')+'/'+id;
 // chỗ ngồi cho hoạt hình vui (vươn vai, nói chuyện, reo mừng, quản đốc); y như người đứng ở bàn (Y-2), giống chỗ của người đi bộ.
 // job: câu nói việc thật (jobText), rỗng nếu không chạy việc ở dãy này
 FUN.spots.set(key,{id,key,zone:'desk',x:cx,y:Y-2,pose:standUp?'stand':a?pose:'ghost',kind:st.kind,txt:st.txt,run:running,dir:f.dir,role,color,job:jobText(a,st,f)});
 return agG(id,st.label+(waited>=0?' · '+waitClockLong(waited)+' (từ '+whenOf(waitFrom)+')':'')+(asking?' · đang chờ Master trả lời câu hỏi':'')+(bugs?' · có lỗi Tester báo':''),s,key);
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
// Xếp kệ (hàm thuần, test gọi thẳng): items [{w,compact}] theo thứ tự, mỗi khối vào hàng đầu tiên còn đủ chỗ (room: bề rộng
// thảm, gap: khe giữa hai khối), không thì mở hàng mới; vài việc nhỏ đứng cạnh nhau thay vì mỗi việc một hàng. Phần thừa của
// hàng chia đều cho các khối trong hàng (thảm liền mạch tới mép phải), trừ hàng chỉ có một khối gọn: giữ bề rộng thật như cũ.
// Trả về [{cells:[{i,x,w}]}], x tính từ mép trái thảm
function packRows(items,room,gap){
 const rows=[];
 items.forEach((it,i)=>{const w=Math.min(it.w,room);
  const r=rows.find(q=>q.used+gap+w<=room+1e-6);
  if(r){r.cells.push({i,x:r.used+gap,w});r.used+=gap+w}else rows.push({used:w,cells:[{i,x:0,w}]})});
 rows.forEach(r=>{const n=r.cells.length,extra=room-r.used;
  if(extra<=0||(n===1&&items[r.cells[0].i].compact))return;
  r.cells.forEach((c,k)=>{c.x+=k*extra/n;c.w+=extra/n})});
 return rows.map(r=>({cells:r.cells}));
}
function layoutRows(blocks){
 return packRows(blocks.map(b=>({w:b.w,compact:b.compact})),BR-LX,MID_GAP).map(r=>{
  const cells=r.cells.map(c=>({b:blocks[c.i],x:LX+c.x,w:c.w}));
  return{h:Math.max(...cells.map(c=>c.b.h)),cells}});
}
// Phòng chờ đang ở cột trái (true) hay dùng góc nghỉ dưới cùng (false); sceneLayout đặt lại theo W
let WR_ON=false;
// Bố cục theo bề rộng cảnh w (đơn vị): W bội số 4 (lối chó mèo là lưới 4 đơn vị, XR = W-44 phải nằm trên lưới, kẻo lối
// ngang không nối được lối dọc). Gán lại cả các giá trị phụ thuộc khai ở file sau (04-pets, 05-fun, 06-foreman, 07-play):
// build() chỉ chạy khi cả script đã nạp xong nên các biến đó đã có
function sceneLayout(w){
 W=Math.max(W_MIN,Math.round(w/4)*4);AX=W-AX_FROM_RIGHT;BR=AX-BR_GAP;OWNER_X=AX+AW/2;
 WR_ON=W>=WR_MIN_W;LX=WR_ON?WR_X0+WR_W+GAP:LX_BASE;PER_ROW=seatsPerRow(BR-LX);
 XR=OWNER_X;BASE_END=q4(AX-32);XIN=WR_ON?LX-12:XL;
 // quản đốc đổi hàng ở lối dọc giữa phòng chờ và các dãy bàn (lối mép trái băng qua sofa ở mỗi kênh ngang)
 FM_AISLE_L=WR_ON?XIN:FUN_AISLE_X;FM_AISLE_R=OWNER_X;FETCH_FROM_X=OWNER_X-10;
 funLayout(W-W_MIN);
}
// Số hàng bàn, chiều cao, bề rộng thật của từng khối theo PER_ROW hiện tại
function sizeBlocks(blocks){blocks.forEach(b=>{const n=b.others.length;b.rows=Math.max(1,Math.ceil(n/PER_ROW));b.h=HEAD+b.rows*ROW_H+6;b.w=blockWidth(Math.min(n,PER_ROW))})}
/* ---------- phòng chờ ---------- */
// Góc nghỉ dưới cùng (cảnh hẹp): người ngồi đúng các chỗ sofa, ghế lười mà người đi chơi vẫn ngồi (FUN_POI)
const bottomSeats=()=>FUN_POI.sofa.seats.map(x=>({name:'sofa',x})).concat(FUN_POI.beanbag.seats.map(x=>({name:'beanbag',x})));
const WR_MAX_ROWS=8; // cột phòng chờ tối đa ngần này hàng sofa (16 người), hơn nữa thì ghi tên dưới cảnh
// Chia người rảnh (free đã xếp ưu tiên: chờ, chạy rồi mới tới rảnh) vào cây nước và phòng chờ (hàm thuần, test gọi thẳng).
// loungeFirst(a): Master rảnh thật, ngồi phòng chờ trước; người khác đứng cây nước tới coolerMax, thừa thì vào phòng chờ tới
// loungeCap; phòng chờ hết chỗ mà cây nước còn chỗ thì đứng cây nước; còn lại không có chỗ (#moreAgents ghi tên)
function seatPlan(free,loungeFirst,coolerMax,loungeCap){
 let cooler=free.filter(a=>!loungeFirst(a)).slice(0,coolerMax);
 // Master rảnh thật được chỗ phòng chờ trước người thừa ở cây nước (họ không có chỗ nào khác)
 const rest0=free.filter(a=>!cooler.includes(a)),rest=rest0.filter(loungeFirst).concat(rest0.filter(a=>!loungeFirst(a)));
 const lounge=rest.slice(0,loungeCap),left=rest.slice(loungeCap);
 const spare=Math.max(0,coolerMax-cooler.length);
 cooler=cooler.concat(left.slice(0,spare));
 return{cooler,lounge,hidden:left.slice(spare)};
}
// Việc của người ngồi phòng chờ, cố định theo ID (hàm thuần): uống nước, đọc sách, xem điện thoại, ngủ gật.
// Còn việc (file chờ, đang chạy, trạng thái không phải rảnh) thì không bao giờ ngủ gật
const LOUNGE_ACTS=['cup','book','phone','nap'];
const loungeActivity=(id,hasWork)=>{const h=hashN('lounge|'+id);return hasWork?LOUNGE_ACTS[h%3]:LOUNGE_ACTS[h%4]};
// Chỗ ngồi thứ k trong phòng chờ: cột trái thì hàng sofa k/2, chỗ k%2; góc nghỉ dưới cùng thì chỗ thứ k của bottomSeats.
// y: đỉnh đầu người ngồi (đáy sofa ở y + WR_HEAD_DY, như người đi chơi ngồi sofa: FUN.loungeY = đáy góc nghỉ - 36)
function loungeSeatAt(k,laneB){
 if(WR_ON){const r=Math.floor(k/2),c=k%2,y=TOP+22+r*WR_PITCH;
  return{x:WR_X0+WR_SOFA_DX+WR_SEAT_DX[c],y,seat:{name:'wr',x:WR_X0+WR_SOFA_DX+WR_SEAT_DX[c],y},lblY:y+WR_HEAD_DY+2+c*(LBL_H+1),lblW:2*(WR_SEAT_DX[0]+WR_SOFA_DX-PX)}}
 const b=bottomSeats()[k],y=laneB-FUN_LOUNGE_DY;
 // hai chỗ sofa sát nhau (cách 44): biển tên so le hai hàng để mỗi biển đủ rộng
 return{x:b.x,y,seat:b,lblY:y+WR_HEAD_DY+2+(k===1?LBL_H+1:0),lblW:80};
}
// Thảm phòng chờ: màu thảm góc nghỉ (lounge() ở 02-art.js) để hai chỗ nghỉ cùng một kiểu
const WR_RUG='#7b9ac9';
// Tường mới khi cảnh rộng ra: từ sau bảng trắng (mép phải 510) tới chỗ lịch đã dời. Lặp các đồ có sẵn theo thứ tự, mỗi món một
// ô rộng cố định, căn giữa khoảng tường; không đủ chỗ cho món kế thì dừng (tường trống vẫn có giấy dán, không vẽ dở).
// Không dùng lịch, áp phích: hai món đó đứng ngay sau khoảng tường này, lặp lại cạnh nhau trông như dán nhầm
const WALL_FILL_X0=516;
const WALL_KIT=[[104,(x,n,b)=>windowPane(x+12,18,80,46,n,b)],[44,x=>plantBig(x+22,FLOOR_Y)],[64,x=>bookshelf(x+8,28,48,84)],[40,x=>sconce(x+20,30)]];
function wallFill(x0,x1,noel,blink){
 const picks=[];let used=0;
 for(let i=0;;i++){const k=WALL_KIT[i%WALL_KIT.length];if(used+k[0]>x1-x0)break;picks.push(k);used+=k[0]}
 let x=x0+Math.floor((x1-x0-used)/8)*4,s='';
 picks.forEach(([w,fn])=>{s+=fn(x,noel,blink);x+=w});
 return s;
}
// Đánh thức người ngủ gật (bấm vào): thức trong WAKE_MS rồi lại gật gù
const WOKE=new Map(),WAKE_MS=20000;
// Một người ngồi phòng chờ ở chỗ sp (loungeSeatAt): dáng ngồi nhìn thẳng cầm cốc, sách, điện thoại hay ngủ gật; giữ khung
// chọn, biển tên, bấm, Tab như mọi nhân vật. FUN.spots vùng 'lounge': không đi chơi, chó không ghé, mèo không nhảy vào chỗ này
function loungeSitter(a,sp,k){
 const st=stateOf(a,''),key='lounge/'+a.id,busy=a.pending.length>0||a.running||st.kind!=='idle';
 const woke=Date.now()-(WOKE.get(a.id)||0)<WAKE_MS;
 let act=loungeActivity(a.id,busy);if(act==='nap'&&woke)act='cup';
 const nap=act==='nap';
 FUN.spots.set(key,{id:a.id,key,zone:'lounge',x:sp.x,y:sp.y,pose:'sit',kind:st.kind,txt:st.txt,dir:'',role:a.role,color:'#8f9bb0',seat:sp.seat,act});
 let fig=standFront(sp.x,sp.y,look(a.id),a.role,'#8f9bb0',nap?'sit':'sit-'+act);
 if(act==='cup')fig=fig.replace('class="sip"','class="sip" style="animation-delay:-'+(k*1.3).toFixed(1)+'s"');
 const zz=nap?ZZZ(sp.x+12,sp.y-2,7)+ZZZ(sp.x+16,sp.y-8,9):'';
 const short=nap?'ngủ gật':shortOf(a,st,false);
 return agG(a.id,st.label+(nap?' · đang ngủ gật (bấm để đánh thức)':''),selBox(sp.x-14,sp.y-22,28,sp.lblY+LBL_H+2-(sp.y-22))
  +'<g class="fig">'+fig+bubble(sp.x,sp.y-18,st.txt,st.kind)+zz+'</g>'+label(sp.x,sp.lblY,a.id,short,st.kind,sp.lblW),key);
}
// Bấm (hay Enter) vào người đang ngủ gật ở phòng chờ: giật mình tỉnh dậy (cầm cốc, bong bóng "Hả?"), rồi mở chi tiết như mọi người
function wakeUp(key){
 const sp=FUN.spots.get(key);if(!sp||sp.act!=='nap')return;
 WOKE.set(sp.id,Date.now());funInfoSay(sp.x,sp.y-FUN_TOP_TALK_DY,'😳 Hả? Dậy rồi!',FUN_SAY_MS,true);
}
// Mặt bằng sàn: y từng hàng khối, các lối ngang cho chó mèo, lối cuối (laneL), lối trước góc nghỉ (laneB), chiều cao cảnh.
// Cột phòng chờ cần nhiều hàng sofa hơn chiều cao các dãy bàn thì cảnh dài thêm. nLounge: số người ngồi phòng chờ
function floorPlan(rowsL,nLounge){
 const lanes=[q4(TOP-12)];let y=TOP;
 rowsL.forEach(r=>{r.y=y;lanes.push(q4(y+r.h+GAP/2));y+=r.h+GAP});
 if(!rowsL.length)lanes.push(q4(TOP+80));
 let colRows=0,colBottom=0;
 if(WR_ON){const last=lanes[lanes.length-1];
  colRows=Math.min(WR_MAX_ROWS,Math.max(1,Math.ceil(nLounge/2),Math.floor((last-TOP)/WR_PITCH)));
  colBottom=TOP+colRows*WR_PITCH;if(colBottom+8>last)lanes.push(q4(colBottom+12))}
 const laneL=lanes[lanes.length-1],laneB=laneL+60,bottomSit=!WR_ON&&nLounge>0;
 // người ngồi góc nghỉ dưới cùng có biển tên dưới sofa: cảnh dài thêm cho biển khỏi bị cắt
 return{lanes,laneL,laneB,H:laneB+(bottomSit?2*LBL_H+4:14),colRows,colBottom};
}
// Ai là "Master rảnh thật": không chạy, không file chờ, dòng .now rỗng hay "Rảnh/Xong"
const restingMaster=a=>a.role==='master'&&!a.running&&!a.pending.length&&stateOf(a,'').kind==='idle';
// Dựng thử bố cục ở bề rộng w: khối, hàng, người rảnh, mặt bằng
function planAt(w,blocks,free){
 sceneLayout(w);sizeBlocks(blocks);
 const rowsL=layoutRows(blocks),seat=seatPlan(free,restingMaster,COOLER_MAX,WR_ON?2*WR_MAX_ROWS:bottomSeats().length);
 return{rowsL,seat,fp:floorPlan(rowsL,seat.lounge.length)};
}
// Chọn bề rộng cảnh: theo khung chứa (không nhỏ hơn SCENE_MIN_PX, nhỏ hơn thì vuốt ngang), mật độ SCENE_UPX; cảnh cao hơn
// màn hình thì thử thu nhỏ theo FIT_SCALES, lấy mức lớn nhất vừa màn hình; không mức nào vừa thì giữ 1 (chữ to, cuộn trang).
// Nhớ chiều rộng thật gần nhất (LAST_SCENE_CW) để khi tab Văn phòng tạm ẩn không rơi nhầm về mặc định
let LAST_SCENE_CW=0,SCENE_DIRTY=false;
function isSceneVisible(){const p=$('#panel-office');return !p||!p.dataset||p.dataset.tab!=='office'||!p.hidden}
function fitScene(blocks,free){
 const box=$('.sceneScroll'),raw=(box&&box.clientWidth)||0;
 if(raw>0)LAST_SCENE_CW=raw;
 const minPx=(typeof PREFS==='object'&&PREFS.layout==='split')?SCENE_MIN_SPLIT_PX:SCENE_MIN_PX;
 const upx=SCENE_UPX*sceneZoomVal();
 const cw=raw||LAST_SCENE_CW||1200,spx=Math.max(cw,minPx),vh=window.innerHeight||0;
 let k=1;
 for(const s of FIT_SCALES){const p=planAt(spx/(upx*s),blocks,free);if(vh&&p.fp.H*spx/W<=vh*FIT_VIEW){k=s;break}}
 return planAt(spx/(upx*k),blocks,free);
}
// Đổi cỡ cửa sổ: dựng lại khi thôi kéo RESIZE_MS. Bề rộng cảnh đổi thì người đi chơi, quản đốc về chỗ ngay (đường đi cũ theo
// toạ độ cũ có thể băng qua bàn ở bố cục mới); chó mèo thì setGraph tự đặt lại lên lối mới
const RESIZE_MS=200;let resizeT=0,LAST_W=0;
window.addEventListener('resize',()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{if(S)build()},RESIZE_MS)});
// Ăn mừng: việc (tasks) và tính năng vừa xong so với lần vẽ trước. Lần vẽ đầu chưa có trạng thái cũ nên không tính (mở trang
// không ăn mừng việc cũ). Theo dõi mọi tính năng (all, kể cả đang bị bộ lọc ẩn) nhưng chỉ ăn mừng cái đang hiện (shown: tập
// dir), kẻo đổi bộ lọc là ăn mừng việc xong từ lâu. Trả về feats: tính năng vừa sang done; tasks: [{f,it}] việc vừa sang
// verified/done ở tính năng còn trong văn phòng (tính năng vừa xong thì việc của nó gộp vào lần ăn mừng lớn)
const TASK_FIN=s=>s==='verified'||s==='done';
function finishedNow(all,shown){
 const feats=[],tasks=[];
 all.forEach(f=>{const known=PREV_STATUS.has(f.dir),p=PREV_STATUS.get(f.dir);PREV_STATUS.set(f.dir,f.status);
  const here=shown.has(f.dir),open=f.status!=='done'&&f.status!=='delivered';
  if(here&&known&&p!=='done'&&f.status==='done')feats.push(f);
  f.items.forEach(it=>{if(it.kind!=='tasks')return;const seen=PREV_ITEM.has(it.path),q=PREV_ITEM.get(it.path);PREV_ITEM.set(it.path,it.status);
   if(here&&open&&seen&&!TASK_FIN(q)&&TASK_FIN(it.status))tasks.push({f,it})})});
 return{feats,tasks};
}

function build(){
 if(!isSceneVisible()){SCENE_DIRTY=true;return}
 SCENE_DIRTY=false;
 NIGHT=dayPhase()==='night';SEASON=seasonOf(new Date(),FORCE_SEASON);WAIT_CLOCKS=[];
 const byId=Object.fromEntries(S.agents.map(a=>[a.id,a]));
 const now=Date.now();
 FUN.spots.clear(); // station() và cây nước ghi lại chỗ của từng nhân vật ở lần vẽ này
 // việc, tính năng vừa xong ở lần làm mới này: ăn mừng một lần cho cả lô, sau khi dựng xong (celebrate, 05-fun.js)
 const fin=finishedNow(S._all||S.features,new Set(S.features.map(f=>f.dir)));
 // tính năng đã xong hay đã giao rời văn phòng (chỉ còn trên bảng trắng); màu lấy từ FEAT_COLOR
 const blocks=S.features.filter(f=>f.status!=='done'&&f.status!=='delivered').map(f=>{
  const ms=f.members.filter(m=>m===f.master);
  const others=f.members.filter(m=>m!==f.master).sort((a,b)=>{const ra=(byId[a]||{}).role||'',rb=(byId[b]||{}).role||'';return ra===rb?a.localeCompare(b):(ra==='coder'?-1:rb==='coder'?1:ra.localeCompare(rb))});
  // rows, h, w: sizeBlocks (theo PER_ROW của bề rộng cảnh)
  const master=ms[0]||f.master||'';
  return{f,color:FEAT_COLOR.get(f.dir)||COLORS[0],master,others,
   // chỗ Master luôn để dành (bàn người khác bắt đầu sau nó), nên chỉ đếm người khác: tối đa COMPACT_SEATS - 1
   title:f.id+' · '+f.title,status:stOf(f),warn:f.to==='owner',compact:others.length<COMPACT_SEATS};
 });
 const featBlocks=blocks.slice(),members=new Set(blocks.flatMap(b=>[b.master,...b.others]));
 // Master có .now mà không cầm tính năng nào đang mở vẫn là đang làm việc: ngồi ở một khối gọn riêng, không đứng ở cây nước.
 // Chỉ ghi "Làm trực tiếp" khi dòng .now nói vậy (làn trực tiếp: Master tự sửa 1-3 file, không có file trong workflow/).
 // Còn lại là "Phiên chat": chờ xác nhận làn, watch.sh dừng, tính năng đã giao chờ MR… không phải đang sửa việc nhỏ
 // Đang lọc theo luồng hay repo: Master cầm tính năng bị ẩn không phải "rảnh", nên không dựng khối phiên chat cho họ.
 // Dòng .now "Rảnh…"/"Xong…" là rảnh thật (masterBusy): đứng ở cây nước
 const hiddenBusy=new Set((S._all||[]).filter(f=>!S.features.includes(f)&&f.status!=='done'&&f.status!=='delivered').flatMap(f=>f.members||[]));
 S.agents.filter(a=>masterBusy(a)&&!members.has(a.id)&&!hiddenBusy.has(a.id)).forEach(a=>blocks.push({
  f:{dir:'',id:'',title:'',items:[],direct:true},color:DIRECT_COLOR,master:a.id,others:[],
  title:(/làn trực tiếp/i.test(a.now)?'Làm trực tiếp':'Phiên chat')+' · '+a.id,status:directNow(a.now),warn:a.nowWait,compact:true}));
 const busy=new Set(blocks.flatMap(b=>[b.master,...b.others]));
 // Cây nước chỉ vẽ COOLER_MAX người: ai đang chạy hay đang chờ được ưu tiên chỗ (sort ổn định, giữ thứ tự agents.txt trong nhóm)
 const freeRank=a=>{const k=stateOf(a,'').kind;return k==='wait'||k==='bad'?0:k==='run'?1:2};
 const freeAll=S.agents.filter(a=>!busy.has(a.id)).sort((a,b)=>freeRank(a)-freeRank(b));
 const done=S.features.filter(f=>f.status==='done'),delivered=S.features.filter(f=>f.status==='delivered');
 // bề rộng cảnh theo cửa sổ, vị trí các dãy bàn, ai đứng cây nước, ai ngồi phòng chờ, các lối đi ngang (cho thú cưng)
 const plan=fitScene(blocks,freeAll),rowsL=plan.rowsL,free=plan.seat.cooler,loungers=plan.seat.lounge;
 const {lanes,laneL,laneB,H,colRows,colBottom}=plan.fp;
 // bề rộng đổi (kéo cửa sổ): người đi chơi, quản đốc về chỗ ngay, đường đi cũ theo toạ độ cũ
 if(LAST_W&&LAST_W!==W){fmClear();[...FUN.actors].forEach(funRelease)}
 LAST_W=W;
 const loungeIds=new Set(loungers.map(a=>a.id)),zoneOfId=id=>busy.has(id)?'desk':loungeIds.has(id)?'lounge':'cooler';
 // agent đổi khu (cây nước, phòng chờ, bàn) so với lần vẽ trước: ghi mốc để ẩn ở chỗ mới tới khi người đi bộ tới nơi
 if(MOTION_OK)S.agents.forEach(a=>{const q=PREV_PLACE.get(a.id);if(q&&q.zone!==zoneOfId(a.id))ARRIVE.set(a.id,now)});
 const need=ownerWaits().total;
 const watch=(S.watch||{state:'never'}).state;
 // chỗ của từng agent ở lần vẽ này: để so với lần trước và cho đi bộ
 const place=new Map();
 // ---- tường, sàn, đồ trang trí: chỉ để nhìn, trình đọc màn hình bỏ qua (số liệu đã có ở huy hiệu và băng rôn)
 let s=defs()+'<g aria-hidden="true">'+wall()+R(0,FLOOR_Y,W,H-FLOOR_Y,'url(#fl)')+R(0,FLOOR_Y,W,5,'rgba(0,0,0,.16)');
 if(need)s+=P('M298 118 l50 0 l16 28 l-82 0z',PAL.lamp,' fill-opacity=".22"');
 // mùa lễ: Noel thay dây cờ bằng dây đèn nháy, chậu cây lớn bằng cây thông, tuyết ngoài cửa sổ; Tết có băng rôn treo trước
 // mép trên cửa sổ (thay dây cờ bên trái: dây cờ đi ngang đúng chỗ đó), đèn lồng, cây đào trên tường, cây mai ở góc nghỉ
 // (lounge). Đèn nháy, tuyết rơi chỉ khi được chuyển động
 const blink=funMotion(),noel=SEASON==='noel',tet=SEASON==='tet';
 // DX: cảnh rộng hơn W_MIN bao nhiêu. Đồ bên phải tường (lịch, áp phích, đèn, cây lớn, dây cờ) dời theo bàn của bạn; khoảng
 // tường mới giữa bảng trắng và chúng lấp bằng cửa sổ, áp phích, kệ sách, lịch (wallFill)
 const DX=W-W_MIN,right=inner=>DX?'<g transform="translate('+DX+',0)">'+inner+'</g>':inner;
 s+=aisle(AX,FLOOR_Y,AW,H-FLOOR_Y)+(noel?fairyLights(64,290,11,4,blink):(tet?'':bunting(64,290,11,4)))
  +right(noel?fairyLights(514,646,11,3,blink):bunting(514,646,11,3));
 s+=bookshelf(10,28,48,84)+cooler(66)+pantry(102)+sconce(134,30)+windowPane(152,18,80,46,noel,blink)+clock(CLOCK_X,CLOCK_Y,watch==='running')+door(DOOR_X,need>0)
  +P('M'+(HOLE_X-5)+' 117.5 l0 -4 q5 -7 10 0 l0 4z',PAL.ol)+whiteboard()+wallFill(WALL_FILL_X0,WALL_FILL_X0+DX,noel,blink)
  // wgPlant: bọc chậu cây để bấm thì lắc, nở hoa (07-widgets.js); nằm trong right() nên toạ độ hoa vẫn theo cảnh gốc 720
  +right(calendar(520,20)+poster(560,16)+sconce(604,30)+wgPlant(noel?pineTree(616,FLOOR_Y,blink):tet?blossomTree(616,FLOOR_Y,'dao'):plantBig(616,FLOOR_Y),616,FLOOR_Y));
 // vẽ sau cửa sổ: băng rôn che mép rèm, không bị rèm che chữ
 if(tet)s+=tetBanner(142,238,8)+lantern(244,12)+lantern(358,12)+right(lantern(554,12));
 // phòng chờ cột trái: thảm và một sofa mỗi hàng (kể cả hàng trống: chỗ cho người rảnh sau này)
 if(WR_ON){s+=rugBlock(WR_X0,TOP,WR_W,colBottom-TOP,PAL.loungeRug);for(let r=0;r<colRows;r++)s+=sofa(WR_X0+WR_SOFA_DX,TOP+22+r*WR_PITCH+WR_HEAD_DY)}
 s+=lounge(laneB-4,DX);
 if(NIGHT)s+=R(0,0,W,H,PAL.nightVeil)+E(134,34,26,20,'url(#glow)')+E(604+DX,34,26,20,'url(#glow)')+E(22,laneB-52,30,26,'url(#glow)');
 s+='</g>';
 if(need)s+=bubble(323,6,'!'+need,'bad');
 // ---- đồ vật bấm được (07-things.js): ngoài nhóm trang trí aria-hidden để phím Tab, trình đọc màn hình tới được.
 // Đồng hồ: vùng bấm phủ lên mặt đồng hồ đã vẽ ở trên (giữ nguyên lớp tối ban đêm)
 s+=clk('clock','',CLOCK_X-CLOCK_R-2,CLOCK_Y-CLOCK_R-2,2*CLOCK_R+4,2*CLOCK_R+4,'Đồng hồ: watch.sh quét lần cuối lúc nào (bấm để xem)');
 // ---- bảng trắng: các tính năng đang làm, rồi các tính năng đã giao, đã xong; bấm một tính năng thì mở danh sách file của nó
 s+=T(NOTE_X,26,8.5,PAL.boardInk,'CÁC TÍNH NĂNG');
 const board=featBlocks.map(b=>({f:b.f,color:b.color})).concat(delivered.map(f=>({f,color:DELIVERED_COLOR})),done.slice().reverse().map(f=>({f,color:DONE_COLOR})));
 board.slice(0,BOARD_LINES).forEach((b,i)=>{const y=BOARD_Y+i*BOARD_LINE_H;
  s+=clk('board',b.f.dir,BOARD_HIT_X,y-.5,BOARD_HIT_W,BOARD_LINE_H,b.f.id+' '+b.f.title+' · '+stOf(b.f)+': bấm để mở danh sách file',
   RR(371,y+1,6,6,1.5,b.color)+T(381,y+7.5,7.5,PAL.boardInk,cut(b.f.id+' '+b.f.title,Math.floor(122/(CW*7.5))),'start')+T(381,y+15,7.2,b.f.to==='owner'?PAL.boardBad:PAL.boardInk2,stOf(b.f),'start'))});
 if(board.length>BOARD_LINES)s+=T(502,99,7,PAL.boardInk2,'+'+(board.length-BOARD_LINES)+' nữa','end');
 if(!board.length)s+=T(NOTE_X,60,7.5,PAL.boardInk2,'(chưa có)');
 // ---- cây nước: agent rảnh đứng uống nước; biển tên so le COOLER_ROWS hàng để không đè nhau
 // .fig: hình và bong bóng, ẩn khi người đó đang ở lớp #fun (đi chơi); khung chọn và biển tên luôn ở lại
 free.slice(0,COOLER_MAX).forEach((a,k)=>{const cx=COOLER_X+k*COOLER_STEP,y=COOLER_Y,st=stateOf(a,''),key='cooler/'+a.id;
  place.set(a.id,{x:cx,y,zone:'cooler'});
  FUN.spots.set(key,{id:a.id,key,zone:'cooler',x:cx,y,pose:'stand',kind:st.kind,txt:st.txt,dir:'',role:a.role,color:'#8f9bb0'});
  s+=agG(a.id,st.label,selBox(cx-13,y-22,26,66)+'<g class="fig">'+standFront(cx,y,look(a.id),a.role,'#8f9bb0','cup').replace('class="sip"','class="sip" style="animation-delay:-'+(k*0.9)+'s"')
   +bubble(cx,y-18,st.txt,st.kind)+'</g>'+label(cx,y+40+(k%COOLER_ROWS)*(LBL_H+1),a.id,shortOf(a,st,false),st.kind,COOLER_ROWS*COOLER_STEP-2),key)});
 // ---- phòng chờ: người rảnh ngoài sức chứa cây nước, Master rảnh thật ngồi sofa
 loungers.forEach((a,k)=>{const sp=loungeSeatAt(k,laneB);place.set(a.id,{x:sp.x,y:sp.y,zone:'lounge'});s+=loungeSitter(a,sp,k)});
 // ---- bàn của bạn, lối đi thảm đỏ chạy thẳng xuống
 {const cx=OWNER_X,L=OWNER_LOOK;
  let o=RR(cx-17,46,34,38,4,PAL.bossChair0,K(1))+RR(cx-15,48,30,3,1.5,PAL.bossChair1);
  o+=standFront(cx,58,L,'boss','#2f6fe0','')+desk(cx-36,86,72,true)+laptopBack(cx,89)+cup(cx+20,80,true)+plantSmall(cx-25,92);
  o+=RR(cx-15,100,30,11,2,PAL.wood0,K(.6))+T(cx,108.5,8,PAL.gold,'BẠN')+bubble(cx,28,need?'!'+need:'z',need?'bad':'idle');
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
 if(!blocks.length)s+=T((LX+BR)/2,TOP+44,9,PAL.floorEmptyFg,done.length?'Không có tính năng nào đang làm':'Chưa có tính năng nào (workflow/F-*)');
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
  s+='<g pointer-events="none">'+R(0,0,W,H,'rgba(10,10,30,.38)')+'<g class="bub bob">'+RR(NOTE_X-bw/2,DEAD_Y,bw,16,4,PAL.bubBadBg,K(1.5))+T(NOTE_X,DEAD_Y+11.5,8.5,PAL.bubBadFg,t)+'</g></g>'}
 const svg=$('#office');
 // thay cả SVG mỗi lần vẽ: nhớ ai (hay đồ vật nào) đang được chọn bằng bàn phím (đúng chỗ ngồi) để trả lại tiêu điểm, kẻo Tab
 // phải đi lại từ đầu trang
 const fe=document.activeElement,refocus=fe&&svg.contains(fe)?{owner:fe.id==='owner',key:fe.dataset.k,id:fe.dataset.id,obj:fe.classList.contains('obj')?fe.dataset.act:''}:null;
 svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.innerHTML=s;
 // lớp người đi bộ, chó mèo nằm trên lớp tối của #office: tự làm tối theo, kẻo đèn tắt mà chúng vẫn sáng
 const wk=$('#walk');wk.setAttribute('viewBox','0 0 '+W+' '+H);wk.classList.toggle('dim',watch==='dead');
 const pets=$('#pets');pets.setAttribute('viewBox','0 0 '+W+' '+H);pets.classList.toggle('dim',watch==='dead');
 const fun=$('#fun');fun.setAttribute('viewBox','0 0 '+W+' '+H);fun.classList.toggle('dim',watch==='dead');
 funAfterBuild(laneB);
 // FUN.spots đã đủ chỗ của mọi người ở lần vẽ này: reo ở đúng dãy bàn, pháo giấy ở chỗ người làm
 if(fin.feats.length||fin.tasks.length)celebrate(fin.feats,fin.tasks);
 walkers.forEach(w=>{const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','walker');g.innerHTML=w.svg;wk.appendChild(g);
  const an=g.animate([{transform:'translate('+w.x0+'px,'+w.y0+'px)'},{transform:'translate('+w.x1+'px,'+w.y1+'px)'}],{duration:WALK_MS,easing:'ease-in-out',fill:'forwards'});
  an.onfinish=()=>g.remove();setTimeout(()=>g.remove(),WALK_MS+800)}); // dự phòng: tab chạy nền thì hoạt hình có thể dừng
 // ---- lối đi cho chó, mèo, chuột: dải sàn sát chân tường, lối giữa các dãy bàn, hai lối dọc hai bên, lối trước góc nghỉ.
 // Lớp #pets nằm trên cảnh nên con vật không được đi hay ngồi đè lên chỗ bấm được (che chữ, chặn cú bấm): lối sát chân tường
 // chỉ chạy từ sau cây nước (BASE_X0) tới trước lối đi thảm đỏ (BASE_END), một lối dọc nối nó xuống lối trên dãy bàn đầu;
 // lối dọc bên phải bắt đầu dưới biển "BẠN"
 // Có phòng chờ cột trái: lối ngang giữa các hàng khối bắt đầu từ lối dọc XIN (giữa phòng chờ và dãy bàn), không băng qua sofa
 const inCol=v=>WR_ON&&v>lanes[0]&&v<colBottom;
 const segs=[[BASE_X0,BASE_Y,BASE_END,BASE_Y],[BASE_X0,BASE_Y,BASE_X0,lanes[0]],[XL,lanes[0],XL,laneB],[XR,SPOT_Y,XR,laneL],[XL,laneB,XR-44,laneB]]
  .concat(WR_ON?[[XIN,lanes[0],XIN,laneL]]:[],lanes.map(v=>[inCol(v)?XIN:XL,v,XR,v]));
 const sig=JSON.stringify(segs);if(sig!==GSIG){GSIG=sig;setGraph(makeGraph(segs),laneB)}
 // bấm hay Enter vào nhân vật: mở bảng chi tiết và đưa tiêu điểm vào đó (trình đọc màn hình đọc tên agent)
 svg.querySelectorAll('.ag').forEach(g=>{const go=()=>{wakeUp(g.dataset.k);openId=g.dataset.id;openKey=g.dataset.k;KEY_DETAIL='';build();showDetail();$('#detailTitle').focus({preventScroll:true})};g.addEventListener('click',go);g.addEventListener('keydown',onActivate(go))});
 const ow=svg.querySelector('#owner');
 ow.addEventListener('click',toNeed);ow.addEventListener('keydown',onActivate(toNeed));
 if(refocus){const n=refocus.owner?ow:refocus.obj?findObj(svg,refocus.obj,refocus.key):findAg(svg,refocus.key,refocus.id);if(n)n.focus({preventScroll:true})}
 // chú thích nằm trong bảng ❔ CHÚ THÍCH, dòng "ai không hiện được" là #moreAgents (cả hai ở 08-panels.js)
}

