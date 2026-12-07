/* ---------- Đồ vật mang thông tin bấm được trong văn phòng: đồng hồ treo tường, các tính năng trên bảng trắng ----------
 build() (03-office.js) vẽ đồ vật qua clk(): nhóm <g class="obj"> có vùng bấm trong suốt đúng chỗ đồ vật, khung chọn vàng khi
 rê chuột hay Tab tới (.sel, CSS cuối style.css), role="button", tabindex, aria-label. Bấm, Enter hay Space: objAct(). Đây là
 thông tin nên chạy cả khi tắt "Hoạt hình vui". Bấm đồ vật không ném bóng cho chó (officeFloorClick ở 07-play.js bỏ qua .obj).
  clk(act,key,x,y,w,h,label,inner)  một đồ vật bấm được: act 'clock' | 'board', key (dir của tính năng, '' nếu không cần),
                                    vùng bấm (x,y,w,h), nhãn cho trình đọc màn hình và rê chuột, inner: hình vẽ kèm (nếu có)
  findObj(root,act,key)             tìm lại đồ vật sau khi vẽ lại (build() trả tiêu điểm bàn phím)
  objAct(act,key)                   việc khi bấm: đồng hồ nói watch.sh quét lúc nào, bảng trắng mở file của tính năng; các đồ vật
                                    bấm cho vui (07-widgets.js, 07-toys.js) đăng ký việc của mình vào THING_ACTS[act]
  openFeature(dir)                  mở danh sách file của tính năng dir ở khu "File của từng tính năng", cuộn tới và nháy
                                    sáng; phát sự kiện 'monitor:open-feature' ({detail:{dir}}) trên document trước, cho phần
                                    nào muốn tự xử lý (khu đó do 08-panels.js dựng) */
function clk(act,key,x,y,w,h,label,inner){
 return '<g class="obj" data-act="'+esc(act)+'" data-k="'+esc(key)+'" role="button" tabindex="0" aria-label="'+esc(label)+'"><title>'+esc(label)+'</title>'
  +R(x,y,w,h,'transparent')+selBox(px(x)-PX,px(y)-PX,px(w)+2*PX,px(h)+2*PX)+(inner||'')+'</g>'}
const findObj=(root,act,key)=>root.querySelector('.obj[data-act="'+CSS.escape(act)+'"][data-k="'+CSS.escape(key||'')+'"]');

// Bong bóng trả lời của đồ vật: một cái mỗi lúc (cái mới thay cái cũ), đè lên bong bóng khác nếu cần (bạn vừa bấm)
const THING_SAY_MS=3200,THING_SAY_DY=17; // mép trên bong bóng cao hơn mép trên đồ vật ngần này: đuôi chạm đồ vật
let THING_SAY=null;
function thingSay(x,top,text){funUnsay(THING_SAY);THING_SAY=funInfoSay(x,top-THING_SAY_DY,text,THING_SAY_MS,true)}
// Câu của đồng hồ theo S.watch: đang chạy thì lần quét cuối bao lâu trước, ngừng hay dừng thì từ lúc nào
function clockText(w,now){
 if(w.state==='running'){const sec=Math.max(0,Math.round((now-(w.at||now))/1000));return 'watch.sh quét '+(sec<60?sec+' giây':Math.round(sec/60)+' phút')+' trước'}
 if(w.state==='dead'||w.state==='stopped')return 'watch.sh dừng từ '+whenOf(w.at);
 return 'watch.sh chưa chạy'}
// Đồ vật bấm cho vui (07-widgets.js, 07-toys.js) tự đăng ký việc của mình vào đây: act → hàm(key)
const THING_ACTS={};
function objAct(act,key){
 if(act==='clock')thingSay(CLOCK_X,CLOCK_Y-CLOCK_R,clockText((S&&S.watch)||{state:'never'},Date.now()));
 else if(act==='board')openFeature(key);
 else if(THING_ACTS[act])THING_ACTS[act](key);
}
const FLASH_MS=1600; // khung file vừa mở nháy sáng ngần này (CSS details.flash)
function openFeature(dir){
 if(!dir)return false;
 document.dispatchEvent(new CustomEvent('monitor:open-feature',{detail:{dir}}));
 if(typeof switchTab==='function')switchTab('files',{scroll:false});
 if(typeof ensureFeatureVisible==='function')ensureFeatureVisible(dir);
 // nhớ "đang mở" như khi bạn tự bấm: renderFiles() dựng lại khu này vẫn giữ mở
 OPEN.set('feat:'+dir,true);
 const f=((S&&S.features)||[]).find(x=>x.dir===dir),list=[...document.querySelectorAll('#files details')];
 // khung có data-dir thì tìm theo đó; chưa có thì theo chữ đầu dòng tóm tắt ("F-101 · Tên · …")
 const d=list.find(x=>x.dataset.dir===dir)||(f&&list.find(x=>{const sm=x.querySelector('summary');return !!sm&&sm.textContent.startsWith(f.id+' · '+f.title+' · ')}));
 if(!d)return false;
 d.open=true;
 d.scrollIntoView({behavior:MOTION_OK?'smooth':'auto',block:'center'});
 // tiêu điểm theo tới khung vừa mở: người dùng bàn phím Tab tiếp vào danh sách file, không quay về văn phòng
 const sm=d.querySelector('summary');if(sm)sm.focus({preventScroll:true});
 d.classList.remove('flash');void d.offsetWidth;d.classList.add('flash');setTimeout(()=>d.classList.remove('flash'),FLASH_MS);
 return true}
// Gắn một lần ở #office (cảnh vẽ lại 3 giây một lần, đồ vật mới vẫn nhận bấm)
const objOf=e=>e.target instanceof Element?e.target.closest('.obj'):null;
$('#office').addEventListener('click',e=>{const g=objOf(e);if(g)objAct(g.dataset.act,g.dataset.k)});
$('#office').addEventListener('keydown',e=>{const g=objOf(e);if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();objAct(g.dataset.act,g.dataset.k)}});
