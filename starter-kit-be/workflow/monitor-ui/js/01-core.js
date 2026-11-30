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
// Tới mục Cần bạn: cuộn tới và đưa cả tiêu điểm vào đó, để Tab tiếp theo đi vào các mục cần bạn chứ không quay về văn phòng
const toNeed=()=>{const nb=$('#needBox');if(nb.hidden)return;nb.scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'start'});nb.tabIndex=-1;nb.focus({preventScroll:true})};
const onActivate=fn=>e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn()}};
// Trang làm mới 3 giây một lần: chỉ dựng lại khu HTML khi dữ liệu của nó đổi, và không dựng lại khi bạn đang bôi đen
// chữ trong đó (để chép được lệnh, hướng dẫn); giữ vị trí cuộn của các khung có thanh cuộn.
// Chỉ giữ chỗ bôi đen trong SEL_HOLD_MS kể từ lần đổi cuối: quên bỏ bôi đen thì khu đó không đứng yên mãi, lệch với huy hiệu
const SEL_HOLD_MS=15000;
let KEY_NEED='',KEY_FILES='',KEY_DETAIL='',selAt=0;
document.addEventListener('selectionchange',()=>{selAt=Date.now()});
const selIn=n=>{const s=getSelection();return !!(s&&!s.isCollapsed&&s.rangeCount&&n.contains(s.getRangeAt(0).commonAncestorContainer))&&Date.now()-selAt<SEL_HOLD_MS};
const keepScroll=(box,fn)=>{const ps=[...box.querySelectorAll('pre')].map(p=>p.scrollTop),top=box.scrollTop;fn();box.querySelectorAll('pre').forEach((p,i)=>{if(ps[i])p.scrollTop=ps[i]});box.scrollTop=top};
const MODE_NAME={auto:'chạy ngầm tự động',window:'tự mở cửa sổ',manual:'đánh thức tay',subagent:'subagent, Master tự gọi'};
const MODE_WAIT={auto:'Có việc, chờ watch.sh đánh thức',window:'Có việc, chờ watch.sh mở cửa sổ',manual:'Có việc, cần mở phiên tay',subagent:'Có việc, chờ Master gọi'};
const ST={draft:'chờ bạn duyệt',review:'đang khảo sát',reviewed:'đã khảo sát',blocked:'đang chờ',in_dev:'đang làm',ready:'sẵn sàng làm',in_review:'đang review code',in_test:'đang kiểm tra',verified:'kiểm tra đạt',reopened:'phải sửa lại',acceptance:'chờ bạn nghiệm thu',delivered:'đã giao, chờ merge',done:'xong',open:'đang mở',answered:'đã trả lời',closed:'đã đóng',fixed:'đã sửa'};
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

