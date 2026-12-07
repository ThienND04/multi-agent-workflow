const COLORS=['#2f6fe0','#1f9a6e','#e07a1f','#8b4fd0','#d8457f','#0f8f9f','#a0782a'];
const HAIR=['#3b2a20','#7a4a22','#c9a24a','#2d2d3a','#a33a2a','#5a3a2a','#1f1a17','#6b3d1e'];
const $=s=>document.querySelector(s);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// openKey: chỗ ngồi (data-k) của nhân vật vừa bấm; một agent có thể ngồi ở nhiều dãy bàn, đóng chi tiết thì trả tiêu điểm đúng chỗ đó
let S=null,openId=null,openKey=null;const OPEN=new Map();
// Màu theo thứ tự các tính năng còn trong văn phòng (không trùng màu khi ≤ 7 tính năng mở); đã giao chờ merge xanh nhạt,
// xong màu xám. Dùng chung cho dãy bàn, bảng trắng và danh sách file để ba chỗ cùng một màu
const DONE_COLOR='#b9b0a3',DELIVERED_COLOR='#7f9cc2';let FEAT_COLOR=new Map();
function paintFeatures(){FEAT_COLOR=new Map();let k=0;
 S.features.forEach(f=>FEAT_COLOR.set(f.dir,f.status==='done'?DONE_COLOR:f.status==='delivered'?DELIVERED_COLOR:COLORS[k++%COLORS.length]))}
// Việc chờ chủ dự án. Master ghi "Chờ bạn: … F-102" đúng lúc đặt file của F-102 sang to: owner,
// nên dòng .now nói về tính năng đã có file chờ bạn thì không đếm thêm lần nữa (dup), chỉ hiện để biết
function ownerWaits(){
 const fs=new Set(S.owner.map(o=>o.feature)),mw=(S.masters||[]).filter(m=>m.waitOwner);
 const covered=m=>{const ids=m.text.match(/F-\d+/g)||[];return ids.length>0&&ids.every(id=>fs.has(id))};
 const extra=mw.filter(m=>!covered(m));
 return{extra,dup:mw.filter(covered),total:S.owner.length+extra.length};
}
// Giờ kiểu Việt Nam 24 giờ, không phụ thuộc ngôn ngữ trình duyệt
const hm=t=>new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',hour12:false});
const hms=t=>new Date(t).toLocaleTimeString('vi-VN',{hour12:false});
// Giờ nếu là hôm nay, ngày/tháng nếu khác ngày: chỉ ghi giờ thì dòng cũ từ hôm trước trông như việc mới bắt đầu hôm nay
const whenOf=t=>{const d=new Date(t);return d.toDateString()===new Date().toDateString()?hm(t):String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')};
// Dòng .now không đổi lâu hơn ngần này: phiên Master có thể đã đóng mà chưa xoá dòng
const STALE_NOW_MS=2*3600e3;
// Tới mục Cần bạn: chuyển sang tab Cần bạn (nếu có hệ thống menu), cuộn tới và đưa tiêu điểm vào đó
const toNeed=()=>{if(typeof switchTab==='function')switchTab('need',{scroll:false});const nb=$('#needBox'),ne=$('#needEmpty');const target=nb&&!nb.hidden?nb:ne;if(!target||target.hidden)return;if(typeof target.scrollIntoView==='function')target.scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'start'});target.tabIndex=-1;target.focus({preventScroll:true})};
const onActivate=fn=>e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn()}};
// Trang làm mới 3 giây một lần: chỉ dựng lại khu HTML khi dữ liệu của nó đổi, và không dựng lại khi bạn đang bôi đen
// chữ trong đó (để chép được lệnh, hướng dẫn); giữ vị trí cuộn của các khung có thanh cuộn.
// Chỉ giữ chỗ bôi đen trong SEL_HOLD_MS kể từ lần đổi cuối: quên bỏ bôi đen thì khu đó không đứng yên mãi, lệch với huy hiệu
const SEL_HOLD_MS=15000;
let KEY_NEED='',KEY_FILES='',KEY_DETAIL='',selAt=0;
document.addEventListener('selectionchange',()=>{selAt=Date.now()});
const selIn=n=>{const s=getSelection();return !!(s&&!s.isCollapsed&&s.rangeCount&&n.contains(s.getRangeAt(0).commonAncestorContainer))&&Date.now()-selAt<SEL_HOLD_MS};
const keepScroll=(box,fn)=>{const ps=[...box.querySelectorAll('pre')].map(p=>p.scrollTop),top=box.scrollTop;fn();box.querySelectorAll('pre').forEach((p,i)=>{if(ps[i])p.scrollTop=ps[i]});box.scrollTop=top};
// swapKids: khu dựng vào khung tạm rồi chỉ thay khi khác bản đang hiện. Phần lớn các lần làm mới không đổi gì: không thay
// thì không nháy, không giật, giữ được chữ đang chọn và tiêu điểm
function swapKids(target,fresh){if(target.innerHTML!==fresh.innerHTML)target.replaceChildren(...fresh.childNodes)}
// Dựng lại một khu khi tiêu điểm bàn phím đang ở một <summary> trong đó: trả tiêu điểm về đúng mục đó (theo data-key hay
// data-k của <details>), kẻo Tab phải đi lại từ đầu trang
function keepSummaryFocus(box,fn){
 const ae=document.activeElement,dt=ae&&ae.tagName==='SUMMARY'&&box.contains(ae)?ae.parentElement:null,k=dt&&(dt.dataset.key||dt.dataset.k);
 fn();
 if(!k||box.contains(ae))return;
 const d=[...box.querySelectorAll('details')].find(x=>(x.dataset.key||x.dataset.k)===k);
 if(d&&d.firstElementChild)d.firstElementChild.focus({preventScroll:true});
}
/* ---------- Giữ chỗ đang xem khi trang vẽ lại (3 giây một lần) ----------
 Các khu phía trên cao lên hay thấp đi (việc mới chờ bạn, băng rôn thêm bớt dòng, văn phòng đổi chiều cao) thì thứ bạn đang
 nhìn bị đẩy đi. Mốc là các phần tử có data-key trong <main>: từng dòng băng rôn, từng mục Cần bạn, từng tính năng trong
 danh sách file, khung văn phòng, khung Quản lý Agent. Thứ tự ưu tiên:
  1. khối lá (không chứa mốc con nào) chiếm nhiều chỗ nhất trên màn hình: thứ bạn nhiều khả năng đang nhìn. Không lấy theo
     mép trên: mép trên hay nằm trong khu Cần bạn rất cao, trong khi bạn đang nhìn văn phòng bên dưới;
  2. khối lá chứa đường giữa màn hình;
  3. dự phòng: vài phần tử đầu tiên nằm trọn trong màn hình (khi mốc trên biến mất, ví dụ việc vừa xong).
 Vẽ xong, tìm lại mốc đầu tiên còn tồn tại và cuộn bù đúng phần nó bị dịch. Đang ở đầu trang thì để yên. CSS tắt cơ chế giữ
 chỗ của trình duyệt (main{overflow-anchor:none}) để không bù hai lần. #detail, #help nằm ngoài <main>: không làm mốc */
const PAGE_ANCHOR_MAX=8;
function pageAnchors(){
 const vh=window.innerHeight,mid=vh/2,out=[],seen=new Set();
 const vis=[...document.querySelectorAll('main [data-key]')].map(e=>({e,r:e.getBoundingClientRect()})).filter(x=>x.r.height>0&&x.r.bottom>0&&x.r.top<vh);
 const leaf=vis.filter(x=>!vis.some(y=>y!==x&&x.e.contains(y.e)));
 const shown=x=>Math.min(x.r.bottom,vh)-Math.max(x.r.top,0);
 const add=x=>{if(x&&!seen.has(x.e.dataset.key)){seen.add(x.e.dataset.key);out.push({k:x.e.dataset.key,top:x.r.top})}};
 add(leaf.slice().sort((p,q)=>shown(q)-shown(p))[0]);
 add(leaf.find(x=>x.r.top<=mid&&x.r.bottom>mid));
 for(const x of vis){if(out.length>=PAGE_ANCHOR_MAX)break;if(x.r.top>=0)add(x)}
 return out;
}
function restoreAnchors(list){
 for(const a of list){
  const e=document.querySelector('main [data-key="'+CSS.escape(a.k)+'"]');if(!e)continue;
  const r=e.getBoundingClientRect();if(r.height<=0)continue;
  const d=r.top-a.top;if(Math.abs(d)>.5)window.scrollBy(0,d);
  return true;
 }
 return false;
}
// keepPage(fn): vẽ lại cả trang mà chỗ đang xem đứng yên. Tên khác keepScroll(box,fn) (giữ chỗ cuộn bên trong một khung)
const keepPage=fn=>{const list=window.scrollY>0?pageAnchors():[];fn();if(list.length)restoreAnchors(list)};
const MODE_NAME={auto:'chạy ngầm tự động',window:'tự mở cửa sổ',manual:'đánh thức tay',subagent:'subagent, Master tự gọi'};
const MODE_WAIT={auto:'Có việc, chờ watch.sh đánh thức',window:'Có việc, chờ watch.sh mở cửa sổ',manual:'Có việc, cần mở phiên tay',subagent:'Có việc, chờ Master gọi'};
const ST={draft:'chờ bạn duyệt',review:'đang khảo sát',reviewed:'đã khảo sát',blocked:'đang chờ',in_dev:'đang làm',ready:'sẵn sàng làm',in_progress:'đang làm',in_review:'đang review code',in_test:'đang kiểm tra',verified:'kiểm tra đạt',reopened:'phải sửa lại',acceptance:'chờ bạn nghiệm thu',delivered:'đã giao, chờ merge',done:'xong',open:'đang mở',answered:'đã trả lời',closed:'đã đóng',fixed:'đã sửa',disputed:'đang phản biện'};
// status/mode đọc từ file: chỉ tra khoá riêng của bảng, tránh trúng tên có sẵn của Object (constructor, toString…)
const stVi=x=>(Object.hasOwn(ST,x)&&ST[x])||x||'?';
// Vì sao dãy bàn không có Tester: ghi theo làn của tính năng. chip: nhãn ngắn trên tiêu đề khối (vừa cả khối gọn nửa hàng),
// full: câu đầy đủ ở <title> (rê chuột) và aria-label (trình đọc màn hình)
const LANE_NOTE={quick:{chip:'làn nhanh',full:'Làn nhanh: Master tự kiểm, không có Tester'}};
// Dòng .now ở khối phiên chat: tiêu đề khối "Làm trực tiếp" đã nói điều đó nên bỏ cụm "làn trực tiếp", đỡ tốn chỗ trên nhãn trạng thái
const directNow=t=>t.replace(/\(?\s*làn trực tiếp\s*\)?\s*[:,]?/ig,' ').replace(/\s+/g,' ').trim()||t;
// Nhãn trạng thái của tính năng / file: draft chỉ là "chờ bạn duyệt" khi to: owner; còn lại Master đang làm rõ
const stOf=o=>o.status==='draft'&&o.to!=='owner'?'đang làm rõ':stVi(o.status);
// Chủ dự án cần làm gì với một file to: owner
function ownerAction(o){
 if(o.kind==='spec'&&o.status==='acceptance')return{act:'Đã làm xong, chờ bạn nghiệm thu',how:'Thử theo hướng dẫn bên dưới. Ổn thì nói với Master câu này; chưa ổn thì nói rõ chỗ chưa đạt.',say:'đạt'};
 if(o.kind==='spec')return{act:'Tài liệu chờ bạn duyệt',how:'Đọc file workflow/'+o.path+'. Ổn thì nói với Master câu này; chưa ổn thì nói chỗ cần sửa.',say:'duyệt'};
 if(o.kind==='tasks'&&o.status==='verified')return{act:'Việc kiểm tra đạt, chờ bạn duyệt',how:'Thử theo hướng dẫn ở báo cáo của Master. Ổn thì nói với Master câu này; chưa ổn thì nói rõ chỗ chưa đạt.',say:'đạt'};
 if(o.kind==='questions')return{act:'Câu hỏi chờ bạn trả lời',how:'Master sẽ hỏi bạn trong phiên chat. Nếu Master chưa hỏi, nói với Master câu này.',say:'Xử lý việc đang chờ'};
 return{act:'Cần bạn xem',how:'Mở file workflow/'+o.path+' rồi trao đổi với Master.',say:''};
}
const hashN=s=>{let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h};
/* ---------- Đã chờ bạn bao lâu ---------- */
const MIN_MS=60e3,HOUR_MS=3600e3,HOURS_PER_DAY=24;
// Mức chờ (màu PAL, skill pixel-ui mục 3): dưới WAIT_OK_MS xanh, dưới WAIT_LONG_MS vàng, lâu hơn đỏ. Luôn kèm chữ số phút
const WAIT_OK_MS=30*MIN_MS,WAIT_LONG_MS=2*HOUR_MS;
const waitTone=ms=>ms<WAIT_OK_MS?PAL.run:ms<WAIT_LONG_MS?PAL.wait:PAL.bad;
const minuteNow=()=>Math.floor(Date.now()/MIN_MS);
// "25 phút", "1 giờ 5 phút", "2 ngày 3 giờ"
function durVi(ms){
 const m=Math.floor(ms/MIN_MS),h=Math.floor(m/60),d=Math.floor(h/HOURS_PER_DAY);
 if(h<1)return m+' phút';
 if(d<1)return h+' giờ'+(m%60?' '+m%60+' phút':'');
 return d+' ngày'+(h%HOURS_PER_DAY?' '+h%HOURS_PER_DAY+' giờ':'');
}
// Mốc giờ: chỉ giờ nếu là hôm nay, kèm ngày/tháng nếu từ hôm trước
const sinceVi=t=>new Date(t).toDateString()===new Date().toDateString()?hm(t):whenOf(t)+' '+hm(t);
const isTime=t=>Number.isFinite(t)&&t>0;
// Lúc bắt đầu chờ bạn của một file to: owner: items[].at (giờ sửa file, máy chủ có thể chưa gửi); không có thì giờ Master
// ghi "Chờ bạn: … F-NNN" cho đúng tính năng đó (Master ghi dòng này cùng lúc đặt file sang to: owner). 0 là không biết
function ownerSince(o){
 if(isTime(o.at))return o.at;
 const m=(S.masters||[]).find(x=>x.waitOwner&&(x.text.match(/F-\d+/g)||[]).includes(o.feature));
 return m&&isTime(m.at)?m.at:0;
}
// Thẻ "Đã chờ bạn 25 phút (từ 14:05)": khung và ô vuông đầu thẻ màu theo mức chờ
function waitChip(since){
 const ms=Math.max(0,Date.now()-since);
 const p=el('p','waited',ms<MIN_MS?'Vừa tới lượt bạn ('+sinceVi(since)+')':'Đã chờ bạn '+durVi(ms)+' (từ '+sinceVi(since)+')');
 p.style.setProperty('--lv',waitTone(ms));
 return p;
}
// Xem thử (--demo) không ghi được gì: không hiện phần điều khiển session. Máy chủ chưa gửi cờ demo (S.demo) nên nhận cả
// theo tên dự án giả mà monitor.js đặt cho chế độ này
const isDemo=()=>!!S&&(S.demo===true||S.project==='XEM THỬ (dữ liệu giả)');

