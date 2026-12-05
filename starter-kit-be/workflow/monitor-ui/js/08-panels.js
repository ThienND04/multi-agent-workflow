/* ---------- các khu HTML ---------- */
const TURN_META={
 auth:{title:'Lỗi đăng nhập',short:'Lỗi: auth',cls:'bad'},
 denied:{title:'Bị từ chối quyền',short:'Lỗi: denied',cls:'bad'},
 quota:{title:'Hết hạn mức',short:'Hết hạn mức',cls:'wait'},
 timeout:{title:'Quá thời gian',short:'Lỗi: timeout',cls:'bad'},
 transient:{title:'Lỗi tạm thời',short:'Lỗi: transient',cls:'wait'},
};
function turnFail(a,nowMs){
 if(!a||a.running||!a.lastTurn)return null;
 const t=a.lastTurn,r=t.reason;
 if(!r||r==='ok'||r==='stopped')return null;
 const now=nowMs==null?Date.now():nowMs;
 if(r==='quota'&&isTime(t.retryAfter)&&t.retryAfter<=now&&!a.paused)return null;
 const meta=Object.hasOwn(TURN_META,r)?TURN_META[r]:{title:'Lượt hỏng ('+r+')',short:'Lỗi: '+r,cls:'bad'};
 return{reason:r,title:meta.title,short:meta.short,cls:meta.cls,at:t.at||0,exit:t.exit,retryAfter:t.retryAfter||0,
  hint:t.hint||'',resumeCmd:'sh workflow/watch.sh --resume '+a.id};
}
function copyText(text,btn){
 const done=()=>{if(!btn)return;const orig=btn.dataset.orig||btn.textContent;btn.dataset.orig=orig;
  btn.textContent='Đã chép ✓';btn.classList.add('copied');clearTimeout(btn._ct);
  btn._ct=setTimeout(()=>{btn.textContent=orig;btn.classList.remove('copied')},1500)};
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done,()=>{fallbackCopy(text);done()});return}
 fallbackCopy(text);done();
}
function fallbackCopy(text){
 try{const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove()}catch{}
}
function copyBtn(text,label,title){
 const b=el('button','btn copyBtn',label||'Chép');b.type='button';if(title)b.title=title;
 b.onclick=e=>{e.stopPropagation();copyText(text,b)};
 return b;
}
function waitTag(since){
 if(!isTime(since))return '';
 const ms=Math.max(0,Date.now()-since);
 return ms<MIN_MS?' (vừa tới lượt)':' (đã chờ '+durVi(ms)+')';
}
function renderBadges(){
 const d=S.features.filter(f=>f.status==='done').length,g=S.features.filter(f=>f.status==='delivered').length,bf=$('#bFeat');
 bf.textContent=(S.features.length-d-g)+' TÍNH NĂNG ĐANG MỞ · '+(g?g+' CHỜ MERGE · ':'')+d+' XONG';
 bf.title='Số tính năng trong workflow/F-*. Đang mở gồm cả đang làm rõ và chờ bạn nghiệm thu; chờ merge là đã giao, chờ gộp vào nhánh chính';
 // Master chạy trong phiên chat, không bao giờ "đang chạy" theo watch.sh: không tính vào đây
 const wk=S.agents.filter(a=>a.role!=='master'),br=$('#bRun');
 br.textContent=wk.filter(a=>a.running).length+'/'+wk.length+' CODER·TESTER CHẠY';
 br.title='Coder, Tester đang chạy (watch.sh đánh thức hoặc Master gọi) trên tổng số khai trong agents.txt. Master không tính vào đây';
 const n=ownerWaits().total,bn=$('#bNeed');
 bn.textContent=n+' CHỜ BẠN';bn.className='badge'+(n?' warn':'');
 document.title=(n?'('+n+') Chờ bạn · ':'')+'Văn phòng agent';
 const bt=$('#bTurn');
 if(bt){
  const bads=S.agents.map(a=>[a,turnFail(a)]).filter(x=>x[1]);
  bt.hidden=!bads.length;
  if(bads.length){bt.textContent=bads.length+' LƯỢT HỎNG';bt.className='badge off';
   bt.title='Agent vừa hỏng lượt (.turn): '+bads.map(([a,tf])=>a.id+' ('+tf.reason+')').join(', ')}
 }
 const bs=$('#bSlot');
 if(bs){
  const slots=S.slots||[],orph=slots.filter(s=>s.orphan).length;
  bs.hidden=!slots.length;
  if(slots.length){bs.textContent=slots.length+' SLOT'+(orph?' · '+orph+' MỒ CÔI':'');bs.className='badge'+(orph?' warn':'');
   bs.title='Khoá slot trong workflow/.run/slots/: '+(slots.length-orph)+' đang giữ'+(orph?', '+orph+' mồ côi':'')}
 }
 const w=S.watch||{state:'never'},bw=$('#bWatch');
 // Vòng quét lâu hơn 2 chu kỳ (máy bận, nhiều file): watch.sh vẫn chạy, chỉ đánh thức agent trễ hơn
 const slow=w.state==='running'&&w.slow;
 bw.textContent=slow?'WATCH CHẬM':w.state==='running'?'WATCH ✓':w.state==='dead'?'WATCH LỖI':'WATCH TẮT';
 bw.className='badge'+(w.state==='dead'?' off':w.state==='running'&&!slow?'':' warn');
 bw.title=w.state==='running'?'watch.sh đang chạy, quét lần cuối '+hm(w.at)+(w.tick?', vòng quét trước mất '+w.tick+' giây':'')
   +(slow?': chậm hơn 2 chu kỳ quét, agent được đánh thức trễ hơn':'')
  :w.state==='dead'?'watch.sh ngừng bất thường, nhịp cuối '+hm(w.at)+'. Chạy lại: sh workflow/watch.sh --restart'
  :'Chạy: sh workflow/watch.sh';
}
// Một mục trong "Cần bạn" cho file to: owner. data-key: mốc giữ chỗ cuộn (keepPage); data-k của <details>: trả tiêu điểm
function ownerItem(o){
 const a=ownerAction(o),box=el('div','ask');box.dataset.key='need:'+o.path;
 box.append(el('p','act',o.feature+' · '+a.act),el('p',null,o.title||o.file));
 const since=ownerSince(o);if(since)box.append(waitChip(since));
 box.append(el('p','muted',a.how));
 if(a.say){const p=el('p','say');p.append(document.createTextNode('Nói với Master: '),el('code',null,a.say),copyBtn(a.say,'Chép câu','Sao chép câu nói nhanh'));box.append(p)}
 (o.sections||[]).forEach(x=>{const k=o.path+'#'+x.title,d=el('details');d.dataset.k=k;
  d.open=OPEN.has(k)?OPEN.get(k):/cách thử/i.test(x.title); // mặc định mở mục "Cách thử"; nhớ lựa chọn của bạn
  d.addEventListener('toggle',()=>OPEN.set(k,d.open));
  d.append(el('summary',null,x.title),el('pre',null,x.text||'(trống)'));box.append(d)});
 return box;
}
// Khu "Cần bạn": khớp với số trên huy hiệu và băng rôn (file to: owner + Master chờ bạn chưa có file), cộng bất thường.
// Khoá có phút hiện tại: thẻ "Đã chờ bạn … phút" tự tăng mỗi phút dù dữ liệu không đổi. Dựng vào khung tạm, chỉ thay khi khác
function renderNeed(){
 const anom=S.anomalies||[],paused=S.agents.filter(a=>a.paused),ow=ownerWaits();
 const has=S.owner.length>0||ow.extra.length>0||anom.length>0||paused.length>0;
 const nb=$('#needBox');nb.classList.toggle('on',has);
 nb.hidden=S.hasWorkflow&&!has; // không có gì thì ẩn hẳn, huy hiệu "0 CHỜ BẠN" đã nói đủ
 const need=$('#need'),k=JSON.stringify([S.hasWorkflow,S.owner,ow.extra,ow.dup,anom,paused.map(a=>a.id),minuteNow()]);
 if(k===KEY_NEED||selIn(need))return;
 KEY_NEED=k;
 const fresh=el('div');needItems(fresh,{anom,paused,ow});
 keepSummaryFocus(need,()=>keepScroll(need,()=>swapKids(need,fresh)));
}
function needItems(box,{anom,paused,ow}){
 if(anom.length||paused.length){const b=el('div','ask');b.dataset.key='need:anom';
  b.append(el('p','act','Bất thường ('+(anom.length+paused.length)+')'),el('p','muted','watch.sh phát hiện. Nói với Master: "Xử lý việc đang chờ", hoặc tự xem file.'));
  paused.forEach(a=>{const cmd='sh workflow/watch.sh --resume '+a.id;const p=el('p',null,a.id+' đang tạm dừng: '+pauseWhy(a)+'. '+(a.pausedUntil?'watch.sh tự chạy lại khi tới giờ; muốn chạy ngay: ':'Xem log, sửa xong thì chạy: '));p.append(el('code',null,cmd),copyBtn(cmd,'Chép lệnh','Sao chép lệnh chạy lại'));b.append(p)});
  anom.forEach(t=>b.append(el('p',null,'• '+t)));box.append(b)}
 if(!S.hasWorkflow){box.append(el('p','muted','Không thấy thư mục workflow/. Hãy chạy monitor tại thư mục dự án.'));return}
 S.owner.forEach(o=>box.append(ownerItem(o)));
 ow.extra.forEach(m=>{const b=el('div','ask');b.dataset.key='need:m:'+m.id;
  b.append(el('p','act',m.id+' · Master đang chờ bạn'),el('p',null,m.text));
  if(isTime(m.at))b.append(waitChip(m.at));
  b.append(el('p','muted','Trả lời trong phiên chat của '+m.id));
  box.append(b)});
}
function renderFiles(){
 const files=$('#files'),k=JSON.stringify(S.features);
 if(k===KEY_FILES||selIn(files))return;
 KEY_FILES=k;
 const fresh=el('div');
 S.features.forEach(f=>{const d=el('details'),fk='feat:'+f.dir;d.dataset.key='file:'+f.dir;d.dataset.dir=f.dir;
  d.open=OPEN.get(fk)===true; // giữ nguyên khung bạn đang mở
  d.addEventListener('toggle',()=>OPEN.set(fk,d.open));
  const sm=el('summary');const sq=el('span','sq');sq.style.background=FEAT_COLOR.get(f.dir);sm.append(sq,f.id+' · '+f.title+' · '+stOf(f)+' ('+f.items.length+' file)'+homeNote(f));d.append(sm);
  const t=el('table');f.items.forEach(it=>{const tr=el('tr');const td=el('td');td.append(el('code',null,it.file));if(it.repo)td.append(el('span','repoTag',it.repo));tr.append(td,el('td',null,it.title),el('td',null,stOf(it)),el('td',null,'→ '+(it.to==='owner'?'bạn':it.to==='none'?'không ai':it.to)));t.append(tr)});d.append(t);fresh.append(d)});
 if(!S.features.length)fresh.append(el('p','muted','Chưa có.'));
 keepSummaryFocus(files,()=>swapKids(files,fresh));
}
// ---------- Nhà chung nhiều repo: lọc văn phòng theo luồng việc hoặc repo ----------
// Giá trị bộ lọc: '' (tất cả), 's:<luồng>', 'r:<repo>'. Nhớ trong trình duyệt (chỉ là tiện ích, mất cũng không sao).
// ?scope=s:<luồng> hay ?scope=r:<repo> trên URL (đánh dấu trang cho từng luồng) thắng giá trị đã nhớ.
let SCOPE=(()=>{const q=new URLSearchParams(location.search).get('scope');if(q!=null)return q;try{return localStorage.getItem('monitor.scope')||''}catch{return ''}})();
const homeNote=f=>(f.stream?' · luồng '+f.stream:'')+(f.repos&&f.repos.length?' · repo '+f.repos.join(', '):'');
function scopeOk(f){
 if(!SCOPE)return true;
 if(SCOPE.startsWith('s:'))return f.stream===SCOPE.slice(2);
 return (f.repos||[]).includes(SCOPE.slice(2));
}
function renderScope(){
 const box=$('#scopeBox'),sel=$('#fScope'),h=S.home;
 box.hidden=!h;
 if(!h){SCOPE='';return}
 const opts=[['','Tất cả tính năng']].concat((h.streams||[]).map(s=>['s:'+s.name,'Luồng '+s.name+' ('+s.repos.map(r=>r.repo).join(', ')+')']),(h.repos||[]).map(r=>['r:'+r.name,'Repo '+r.name+' ('+r.base+', '+r.delivery+')']));
 if(!opts.some(o=>o[0]===SCOPE))SCOPE='';
 const k=JSON.stringify(opts);
 if(sel.dataset.k!==k){sel.dataset.k=k;sel.replaceChildren(...opts.map(([v,t])=>{const o=el('option',null,t);o.value=v;return o}))}
 sel.value=SCOPE;
}
function applyScope(){
 if(!S._all)S._all=S.features;
 S.features=S._all.filter(scopeOk);
}
document.addEventListener('change',e=>{
 // chọn lại bộ lọc thì ghi luôn vào URL: trang tự tải lại (giao diện monitor đổi) giữ ?scope= nên không được quay về lựa chọn cũ
 if(e.target&&e.target.id==='fScope'){SCOPE=e.target.value;try{localStorage.setItem('monitor.scope',SCOPE)}catch{}
  try{const u=new URL(location.href);if(SCOPE)u.searchParams.set('scope',SCOPE);else u.searchParams.delete('scope');history.replaceState(history.state,'',u)}catch{}
  KEY_FILES='';KEY_NEED='';render()}
});
function render(){
 renderScope();
 applyScope();
 $('#proj').textContent='VĂN PHÒNG AGENT · '+S.project+(SCOPE?' · '+$('#fScope').selectedOptions[0].textContent:'');
 paintFeatures();
 renderBadges();
 banner();
 renderNeed();
 notifyUpdate();
 build();
 renderMore();
 renderMgr();
 renderSlots();
 renderFiles();
 if(openId)showDetail();
}
// Một dòng to nói rõ ai đang cầm lượt: chủ dự án (đỏ) hay agent nào (xanh), Master nào đang mở, watch.sh còn chạy không
function watchLine(active){
 const w=S.watch||{state:'never'};
 if(w.state==='dead')return '⚠ watch.sh ngừng bất thường (nhịp tim cuối '+hm(w.at)+'): không báo Telegram, không đánh thức agent auto/window. Chạy lại: sh workflow/watch.sh --restart';
 if(w.state!=='running'&&active)return '⚠ watch.sh không chạy'+(w.state==='stopped'?' (dừng lúc '+hm(w.at)+(w.reason?', '+w.reason:'')+')':'')+': không báo Telegram, không đánh thức agent auto/window. Chạy: sh workflow/watch.sh';
 return '';
}
function masterLine(m){const old=Date.now()-m.at>STALE_NOW_MS;
 return 'MASTER '+m.id+': '+m.text+(old?' (không đổi từ '+whenOf(m.at)+', phiên có thể đã đóng)':' ('+hm(m.at)+')')}
const MAX_TURN_LINES=3; // băng rôn xanh chỉ liệt kê vài lượt, còn lại gập lại (bàn trong văn phòng đã hiện đủ)
// Băng rôn dựng vào khung tạm rồi chỉ thay khi khác bản đang hiện (swapKids): làm mới 3 giây không nháy, không giật trang
function banner(){
 const b=$('#banner');
 // đang bôi đen lệnh trong băng rôn (để chép): giữ nguyên, lần làm mới sau sẽ vẽ lại
 if(selIn(b))return;
 // dựng lại băng rôn làm mất tiêu điểm trên "+N lượt khác": nhớ để trả lại
 const ae=document.activeElement,refocusSum=!!ae&&b.contains(ae)&&ae.tagName==='SUMMARY';
 const fresh=el('div'),mode=bannerLines(fresh);
 b.className='pix banner'+(mode?' '+mode:'');b.hidden=!mode;
 if(mode==='owner'){
  // bôi đen để chép lệnh thì không tính là bấm (không cuộn đi mất)
  b.setAttribute('role','button');b.tabIndex=0;b.onclick=()=>{if(!selIn(b))toNeed()};b.onkeydown=onActivate(toNeed);
 }else{
  // băng rôn chỉ là nút khi bấm được (đỏ: tới mục Cần bạn); băng xanh chỉ để đọc. Đặt lại cùng giá trị mỗi lần làm mới
  // không sao; chỉ đừng gỡ tabindex của băng đỏ (trình duyệt bỏ tiêu điểm, người dùng bàn phím bị đẩy về đầu trang)
  b.removeAttribute('role');b.removeAttribute('tabindex');b.onclick=null;b.onkeydown=null;
 }
 swapKids(b,fresh);
 if(refocusSum&&!b.contains(document.activeElement)){const sm=b.querySelector('summary');if(sm)sm.focus({preventScroll:true})}
}
// Một dòng băng rôn có mốc data-key (giữ chỗ cuộn khi băng rôn thêm, bớt dòng)
const banLine=(key,cls,txt)=>{const p=el('p',cls,txt);p.dataset.key='ban:'+key;return p};
// Ghi các dòng vào b; trả về kiểu băng rôn: 'owner' (đỏ, chờ bạn), 'flow' (xanh, ai đang cầm lượt), '' (ẩn)
function bannerLines(b){
 const ms=S.masters||[],ow=ownerWaits(),act=S.features.filter(f=>f.status!=='done'&&f.status!=='delivered');
 const wl=watchLine(act.length>0||ms.length>0);
 const paused=S.agents.filter(a=>a.paused);
 const pausedLines=()=>paused.forEach(a=>b.append(banLine('p:'+a.id,'small alert','⏸ '+a.id+' tạm dừng: sh workflow/watch.sh --resume '+a.id)));
 const turns=[];act.forEach(f=>f.items.forEach(it=>{if(it.to&&it.to!=='none'&&it.to!=='owner')turns.push({f,it})}));
 const run=S.agents.filter(a=>a.running);
 if(ow.total){
  b.append(banLine('head',null,'ĐANG CHỜ BẠN ('+ow.total+')'));
  S.owner.forEach(o=>{const a=ownerAction(o);b.append(banLine('o:'+o.path,'small','▶ '+o.feature+' · '+a.act+waitTag(ownerSince(o))+(a.say?' → nói với Master: "'+a.say+'"':'')))});
  ow.extra.forEach(m=>b.append(banLine('w:'+m.id,'small','▶ '+m.id+': '+m.text+waitTag(m.at)+' (trả lời trong phiên chat của '+m.id+')')));
  // Master chờ bạn về tính năng đã có file ở trên: hiện một dòng để biết, không đếm thêm
  ms.filter(m=>!m.waitOwner||ow.dup.includes(m)).forEach(m=>b.append(banLine('m:'+m.id,'small',masterLine(m))));
  pausedLines();
  if(wl)b.append(banLine('watch','small alert',wl));
  return 'owner'}
 if(!turns.length&&!run.length&&!ms.length&&!wl&&!paused.length)return '';
 b.append(banLine('head',null,run.length?'ĐANG CHẠY: '+run.map(a=>a.id+(a.sub?' ('+a.sub+', Master gọi)':'')).join(' · '):ms.length?'MASTER ĐANG LÀM':'KHÔNG AI ĐANG CHẠY'));
 ms.forEach(m=>b.append(banLine('m:'+m.id,'small',masterLine(m))));
 const by={};turns.forEach(x=>{(by[x.it.to]=by[x.it.to]||[]).push(x.f.id+' '+x.it.file)});
 // Chỗ có vấn đề trước (không ai đánh thức được, rồi chờ đánh thức), agent đang chạy sau cùng
 const rank=a=>!a?0:a.running?2:1;
 const lines=Object.keys(by).map(id=>{const a=S.agents.find(z=>z.id===id);
  const how=!a?'không có trong agents.txt, không ai đánh thức được':a.running?'đang làm':a.mode==='subagent'?'chờ Master gọi':((Object.hasOwn(MODE_WAIT,a.mode)&&MODE_WAIT[a.mode])||'chờ đánh thức').toLowerCase();
  return{id,r:rank(a),t:'Lượt của '+id+' ('+how+'): '+by[id].join(', ')}}).sort((p,q)=>p.r-q.r);
 lines.slice(0,MAX_TURN_LINES).forEach(x=>b.append(banLine('t:'+x.id,'small',x.t)));
 if(lines.length>MAX_TURN_LINES){const d=el('details','small');d.dataset.key='ban:more';d.open=OPEN.get('banner:turns')===true;
  d.addEventListener('toggle',()=>OPEN.set('banner:turns',d.open));
  d.append(el('summary',null,'+'+(lines.length-MAX_TURN_LINES)+' lượt khác'));
  lines.slice(MAX_TURN_LINES).forEach(x=>d.append(el('p',null,x.t)));b.append(d)}
 pausedLines();
 if(wl)b.append(banLine('watch','small alert',wl));
 return 'flow';
}
function closeDetail(){
 const id=openId,key=openKey;openId=null;openKey=null;KEY_DETAIL='';DETAIL.id=null;$('#detail').style.display='none';build();
 const g=findAg($('#office'),key,id);if(g)g.focus({preventScroll:true});
}
// Esc đóng bảng đang có tiêu điểm (chi tiết hay chú thích); tiêu điểm ở ngoài cả hai thì đóng chú thích trước, rồi chi tiết
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 // đang có pháo hoa ăn mừng: Esc lần này chỉ để tắt nó (partyKey ở 05-fun.js), không đóng bảng đang đọc
 if(PARTY_LABEL)return;
 const ae=document.activeElement;
 // đang gõ dở trong ô nhắn: Esc không đóng bảng, kẻo mất chữ
 if(openId&&$('#detail').contains(ae)){if(ae.tagName==='TEXTAREA'&&ae.value.trim())return;closeDetail()}
 else if(!$('#help').hidden)setHelpOpen(false,true);
 else if(openId)closeDetail();
});
// Lý do tạm dừng (monitor.js đọc .run/<ID>.paused). Bản cũ của watch.sh chỉ ghi ngày giờ, lý do duy nhất khi ấy là
// đánh thức quá nhiều lần
function pauseWhy(a){
 const t=String(a.pausedWhy||'').replace(/^\d\d\/\d\d \d\d:\d\d\s*/,'');
 return t||'bị đánh thức quá nhiều lần';
}
// Trạng thái chạy của agent trong bảng chi tiết. Master chạy trong phiên chat: lấy dòng .now
function runLine(a){
 if(a.paused)return 'Tạm dừng ('+pauseWhy(a)+'): sh workflow/watch.sh --resume '+a.id;
 if(a.running)return a.sub?'Đang chạy: Master gọi subagent ('+a.sub+')':'Đang chạy';
 if(a.now)return masterLine({id:a.id,text:a.now,at:a.nowAt}).replace(/^MASTER \S+: /,'');
 return 'Không chạy';
}
const isEditingIn=box=>!!(box&&document.activeElement&&box.contains(document.activeElement)&&['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName));
let KEY_MGR='',KEY_SLOTS='';
async function apiPost(endpoint,payload){
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-UI-Token':UI_TOKEN},body:JSON.stringify(payload||{})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(data.error||('HTTP '+r.status));
 // trạng thái mới đi kèm: xử lý như một lần làm mới (giao diện vừa đổi thì tải lại, không thì vẽ lại giữ chỗ đang xem)
 if(data.state&&!reloadForNewUi(data.state)){S=data.state;KEY_MGR='';KEY_DETAIL='';keepPage(render)}
 return data;
}
function showMgrMsg(text,isErr){
 const m=$('#mgrMsg');if(!m)return;
 m.textContent=text;m.className='msgStatus '+(isErr?'err':'ok');m.hidden=!text;
}
function nextAgentIdFor(role){
 const used=new Set((S&&S.agents||[]).map(a=>a.id));
 for(let i=1;i<=99;i++){const id=role+'-'+String(i).padStart(2,'0');if(!used.has(id))return id}
 return role+'-new';
}
function initMgrForm(){
 const form=$('#mgrForm'),roleEl=$('#fRole'),modeEl=$('#fMode'),toolEl=$('#fTool'),idEl=$('#fId');
 if(!form||form.dataset.bound)return;form.dataset.bound='1';
 let idTouched=false;
 idEl.addEventListener('input',()=>{idTouched=true});
 roleEl.addEventListener('change',()=>{
  if(roleEl.value==='master'){modeEl.value='manual';toolEl.value='terminal'}
  else{modeEl.value='auto';if(toolEl.value==='terminal')toolEl.value='claude'}
  if(!idTouched||!idEl.value.trim())idEl.value=nextAgentIdFor(roleEl.value);
 });
 modeEl.addEventListener('change',()=>{
  if(modeEl.value==='auto'&&toolEl.value==='terminal')toolEl.value='claude';
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();showMgrMsg('');
  try{
   const res=await apiPost('/api/agents',{id:idEl.value.trim(),role:roleEl.value,mode:modeEl.value,tool:toolEl.value,model:$('#fModel').value.trim(),effort:$('#fEffort').value});
   idTouched=false;idEl.value=nextAgentIdFor(roleEl.value);$('#fModel').value='';
   showMgrMsg('Đã thêm agent '+res.id+' vào workflow/agents.txt',false);
  }catch(err){showMgrMsg(err.message,true)}
 });
}
function renderMgr(){
 initMgrForm();
 const idEl=$('#fId'),roleEl=$('#fRole');
 if(idEl&&!idEl.value.trim()&&S)idEl.value=nextAgentIdFor(roleEl.value);
 const box=$('#mgrList');if(!box||!S)return;
 const hasTime=S.agents.some(a=>a.nowWait||turnFail(a));
 const k=JSON.stringify([S.agents.map(a=>[a.id,a.role,a.mode,a.cliTool,a.running,a.paused,a.pending.length,a.session,a.lastTurn,a.nowWait,a.nowAt]),hasTime?minuteNow():0]);
 if(k===KEY_MGR||selIn(box)||isEditingIn(box))return;
 KEY_MGR=k;
 box.replaceChildren();
 if(!S.agents.length){box.append(el('p','muted','Chưa có agent nào trong workflow/agents.txt.'));return}
 const t=el('table');
 S.agents.forEach(a=>{
  const tr=el('tr');
  const tdId=el('td');const btnId=el('button','btn',a.id);btnId.type='button';btnId.onclick=()=>{openId=a.id;openKey=null;KEY_DETAIL='';showDetail();$('#detailTitle').focus({preventScroll:true})};
  tdId.append(btnId);
  const tdRole=el('td',null,a.role+' · '+a.mode+(a.cliTool?' ('+a.cliTool+')':''));
  const tdSt=el('td');
  const tf=turnFail(a);
  if(a.role==='master'&&a.nowWait){
   const ms=isTime(a.nowAt)?Math.max(0,Date.now()-a.nowAt):-1;
   const wb=el('span','inlineBadge wait','Chờ bạn'+(ms>=0?' · '+(ms<MIN_MS?'vừa xong':durVi(ms)):''));
   wb.title=a.now;tdSt.append(wb);
  }else{
   tdSt.append(document.createTextNode(a.running?'Đang chạy':a.paused?'Tạm dừng':'Rảnh'+(a.pending.length?' ('+a.pending.length+' chờ)':'')));
  }
  if(tf){
   const retryTxt=tf.reason==='quota'&&isTime(tf.retryAfter)&&tf.retryAfter>Date.now()?' · hồi '+hm(tf.retryAfter):'';
   const tb=el('span','inlineBadge '+tf.cls,tf.short+retryTxt);
   tb.title=tf.hint||tf.title;
   tdSt.append(document.createTextNode(' '),tb);
  }
  const sess=a.session;
  const sessTxt=!a.cliTool&&a.mode!=='auto'?'(mở tay)':sess&&sess.forceNew?'sẽ tạo mới':sess&&sess.sessionId?sess.sessionId.slice(0,8)+'… ('+(sess.turnCount||0)+' lượt)':'chưa có';
  const tdSess=el('td',null,sessTxt);
  const tdAct=el('td');const actWrap=el('div','rowAct');
  if(a.cliTool){
   const bWake=el('button','btn pri',a.running?'Đang chạy':'Đánh thức');bWake.type='button';bWake.disabled=a.running;
   bWake.onclick=async()=>{showMgrMsg('');try{const m=prompt('Lời nhắn cho '+a.id+' (bỏ trống nếu chỉ chạy các file đang chờ to: '+a.id+'):','');if(m===null)return;await apiPost('/api/agent/wake',{id:a.id,msg:m});showMgrMsg('Đã đánh thức '+a.id,false)}catch(err){showMgrMsg(err.message,true)}};
   const bNew=el('button','btn warn','Phiên mới');bNew.type='button';bNew.disabled=a.running;
   bNew.onclick=async()=>{showMgrMsg('');try{const r=await apiPost('/api/agent/new',{id:a.id});showMgrMsg(r.msg||'Đã đặt phiên mới cho '+a.id,false)}catch(err){showMgrMsg(err.message,true)}};
   actWrap.append(bWake,bNew);
   if(a.running){const bStop=el('button','btn bad','Dừng');bStop.type='button';bStop.onclick=async()=>{showMgrMsg('');try{const r=await apiPost('/api/agent/stop',{id:a.id});showMgrMsg(r.msg||'Đã dừng '+a.id,false)}catch(err){showMgrMsg(err.message,true)}};actWrap.append(bStop)}
  }else if(a.role==='master'&&a.mode==='manual'){
   const hint=el('span','muted','Terminal: ');const code=el('code',null,'claude / agy / opencode');actWrap.append(hint,code);
  }
  const bDel=el('button','btn','Xoá');bDel.type='button';bDel.disabled=a.running;
  bDel.onclick=async()=>{if(!confirm('Xoá '+a.id+' khỏi workflow/agents.txt?'))return;showMgrMsg('');try{await apiPost('/api/agents/delete',{id:a.id});showMgrMsg('Đã xoá '+a.id,false)}catch(err){showMgrMsg(err.message,true)}};
  actWrap.append(bDel);tdAct.append(actWrap);
  tr.append(tdId,tdRole,tdSt,tdSess,tdAct);t.append(tr);
 });
 box.append(t);
}
// Khu "Slot đang giữ" (workflow/.run/slots/*): chỉ hiện khi có ít nhất một khoá slot
function slotBaseName(p){if(!p)return '(không rõ)';const parts=String(p).replace(/[\\/]+$/,'').split(/[\\/]/);return parts[parts.length-1]||p}
function renderSlots(){
 const box=$('#slotsBox'),list=$('#slotsList');
 if(!box||!list||!S)return;
 const slots=S.slots||[];
 box.hidden=!slots.length;
 if(!slots.length){KEY_SLOTS='';return}
 const k=JSON.stringify([slots,minuteNow()]);
 if(k===KEY_SLOTS||selIn(list))return;
 KEY_SLOTS=k;
 const fresh=el('div');
 const orphans=slots.filter(s=>s.orphan).length,alive=slots.length-orphans;
 fresh.append(el('p','slotSummary',alive+' đang giữ'+(orphans?' · '+orphans+' mồ côi (worktree/tiến trình không còn, có thể dọn)':' · tất cả còn sống')));
 const t=el('table');
 slots.forEach(s=>{
  const tr=el('tr');
  const tdSlot=el('td');tdSlot.append(el('code',null,'#'+s.slot));
  const tdSt=el('td');
  const sb=el('span','inlineBadge '+(s.orphan?'bad':'run'),s.orphan?'Mồ côi':'Đang giữ');
  if(s.orphan)sb.title='Worktree hoặc tiến trình giữ slot này không còn tồn tại';
  tdSt.append(sb);
  const tdWt=el('td');
  const wtSpan=el('span','slotPath',slotBaseName(s.worktree));wtSpan.title=s.worktree||'';
  tdWt.append(wtSpan);
  if(s.shared&&s.shared.length)tdWt.append(el('span','muted',' (+'+s.shared.length+' dùng chung)'));
  const unitTxt=(s.units&&s.units.length?s.units.join(', '):'—')+(s.pid?' · PID '+s.pid+(s.pidAlive===false?' (đã tắt)':''):'');
  const tdUnit=el('td',null,unitTxt);
  const atTxt=isTime(s.at)?sinceVi(s.at)+' ('+durVi(Math.max(0,Date.now()-s.at))+')':'—';
  const tdAt=el('td',null,atTxt);
  const tdAct=el('td');
  if(s.worktree){
   const firstUnit=(s.units&&s.units[0])||'<unit>';
   const tdCmd='sh workflow/run.sh teardown '+s.worktree+' '+firstUnit;
   tdAct.append(copyBtn(s.worktree,'Chép path','Sao chép đường dẫn worktree'),copyBtn(tdCmd,'Chép teardown','Sao chép lệnh dọn slot'));
  }
  tr.append(tdSlot,tdSt,tdWt,tdUnit,tdAt,tdAct);
  t.append(tr);
 });
 fresh.append(t);
 swapKids(list,fresh);
}
let PERF={metrics:null,learn:null,at:0,loading:false},KEY_PERF='';
const PERF_EVERY_MS=30000;
const fmtPerfDur=s=>s<60?s+'s':s<3600?Math.round(s/60)+'m':(s/3600).toFixed(1)+'h';
function renderPerf(metricsData,learnData){
 const box=$('#perfBox'),body=$('#perfBody');
 if(!box||!body)return;
 const m=metricsData||PERF.metrics,l=learnData||PERF.learn;
 if(!m&&!l){box.hidden=true;return}
 const t=(m&&m.totals)||{},waits=(m&&m.waitByRole)||{},hasWait=Object.keys(waits).length>0;
 const hasLearn=l&&(l.totalBugs>0||Object.keys(l.lensCounts||{}).length>0);
 if(!(t.turns>0)&&!hasWait&&!hasLearn){box.hidden=true;KEY_PERF='';return}
 box.hidden=false;
 const k=JSON.stringify([m,l]);
 if(k===KEY_PERF||selIn(body))return;
 KEY_PERF=k;
 const grid=el('div','perfGrid');
 if(m){
  const c1=el('div','perfCard');c1.append(el('h3',null,'Hiệu năng '+(m.days>0?m.days+' ngày':'toàn bộ')));
  const cost=t.costUsd!=null?'$'+Number(t.costUsd).toFixed(2):'—';
  const cache=t.cacheHitPct!=null?t.cacheHitPct+'%':'—';
  const fpy=m.quality&&m.quality.fpy&&m.quality.fpy.total?m.quality.fpy.pct+'% ('+m.quality.fpy.passedFirst+'/'+m.quality.fpy.total+')':'—';
  const acc=m.quality&&m.quality.acceptance?m.quality.acceptance:{total:0,byMissedAt:{}};
  const addRow=(lbl,val)=>{const r=el('div','perfRow');r.append(el('span',null,lbl),el('span','perfVal',val));c1.append(r)};
  addRow('Lượt chạy / Hỏng / Xoay phiên',(t.turns||0)+' / '+(t.failedTurns||0)+' / '+(t.rotations||0));
  addRow('Chi phí USD / Cache-hit',cost+' / '+cache);
  addRow('Pass lần 1 (FPY) / Lọt nghiệm thu',fpy+' / '+acc.total);
  if(hasWait){
   const entries=Object.entries(waits);
   const maxW=Math.max(1,...entries.map(x=>x[1].totalWaitSec||0));
   entries.slice(0,5).forEach(([role,w])=>{
    const r=el('div','perfRow');
    const hot=m.bottleneck&&m.bottleneck.role===role;
    const lbl=el('span',null,role+(hot?' (chậm nhất)':''));
    const bar=el('div','perfBar'),fill=el('div','perfBarFill'+(hot?' hot':''));
    fill.style.width=Math.max(6,Math.round(((w.totalWaitSec||0)/maxW)*100))+'%';
    bar.append(fill);
    r.append(lbl,bar,el('span','perfVal','TB '+fmtPerfDur(w.avgWaitSec||0)));
    c1.append(r);
   });
  }
  grid.append(c1);
 }
 if(l&&hasLearn){
  const c2=el('div','perfCard');c2.append(el('h3',null,'Vòng học lens ('+(l.totalBugs||0)+' lỗi)'));
  const units=Object.keys(l.lensCounts||{}).sort();
  if(!units.length)c2.append(el('p','muted','Chưa có dữ liệu unit.'));
  units.forEach(u=>{
   const lc=l.lensCounts[u],st=(l.byUnit&&l.byUnit[u])||{uncoveredAcceptance:0};
   const r=el('div','perfRow');
   const txt=u+': lens '+lc.count+'/'+lc.cap+(lc.atCap?' (trần)':'')+(st.uncoveredAcceptance?' · '+st.uncoveredAcceptance+' acceptance chờ':'');
   r.append(el('span',null,txt));
   r.append(copyBtn('sh workflow/agent.sh learn --propose '+u,'Chép --propose','Chép lệnh xem ứng viên lens của '+u));
   c2.append(r);
  });
  if(l.repeatedPatterns&&l.repeatedPatterns.length){
   const r=el('div','perfRow');
   r.append(el('span','muted','Mẫu lặp nhiều: '+l.repeatedPatterns.slice(0,2).map(p=>p.pattern+' ('+p.count+'x)').join(', ')));
   c2.append(r);
  }
  grid.append(c2);
 }
 const wrap=el('div');wrap.append(grid);
 swapKids(body,wrap);
}
async function refreshPerf(force){
 if(typeof fetch!=='function'||!$('#perfBox'))return;
 const now=Date.now();
 if(PERF.loading||(!force&&now-PERF.at<PERF_EVERY_MS))return;
 PERF.loading=true;
 try{
  const opts={cache:'no-store',signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(POLL_TIMEOUT_MS):undefined};
  const [rm,rl]=await Promise.all([fetch('/api/metrics?days=7',opts),fetch('/api/learn',opts)]);
  if(rm.ok)PERF.metrics=await rm.json();
  if(rl.ok)PERF.learn=await rl.json();
  PERF.at=Date.now();
  renderPerf();
 }catch{}finally{PERF.loading=false}
}
// Tab "Phiên & log": lệnh chạy, phiên hiện tại, đổi phiên cũ, đánh thức không kèm lời nhắn, phiên mới, dừng
function buildSessionBox(a){
 const box=el('div','sessBox');
 const stMsg=el('p','msgStatus');stMsg.hidden=true;
 const say=(t,ok)=>{stMsg.textContent=t;stMsg.className='msgStatus '+(ok?'ok':'err');stMsg.hidden=false};
 const sess=a.session;
 const curTxt=sess&&sess.forceNew?'Đang chờ tạo phiên mới ở lần đánh thức kế tiếp':sess&&sess.sessionId?sess.sessionId.slice(0,8)+'… · '+(sess.turnCount||0)+' lượt'+(sess.lastTask?' · '+sess.lastTask:''):'Chưa có (tự tạo khi đánh thức)';
 const cur=el('p',null,'Phiên hiện tại: ');cur.append(el('code',null,curTxt));if(sess&&sess.sessionId)cur.title=sess.sessionId;
 box.append(el('h2',null,'Phiên'),cur);
 if(sess&&Array.isArray(sess.history)&&sess.history.length>1){
  const sel=el('select');sel.setAttribute('aria-label','Chọn phiên cũ của '+a.id);
  sess.history.forEach(h=>{
   const opt=el('option',null,h.sessionId.slice(0,8)+'… · '+(h.turnCount||0)+' lượt'+(h.lastTask?' · '+h.lastTask:'')+(h.repo?' · '+h.repo:''));
   opt.value=h.sessionId;if(sess.sessionId===h.sessionId)opt.selected=true;sel.append(opt);
  });
  const bUse=el('button','btn','Dùng phiên này');bUse.type='button';bUse.disabled=a.running;
  bUse.onclick=async()=>{try{await apiPost('/api/agent/use',{id:a.id,sessionId:sel.value});say('Đã chuyển sang phiên '+sel.value.slice(0,8)+'…',true)}catch(err){say(err.message)}};
  const row=el('div','rowAct sessPick');row.append(sel,bUse);box.append(row);
 }
 const row=el('div','rowAct');
 const bWake=el('button','btn pri',a.running?'Đang chạy…':'Đánh thức');bWake.type='button';bWake.disabled=a.running;
 bWake.title='Chạy các file đang chờ '+a.id+' (to: '+a.id+'), không kèm lời nhắn. Muốn nhắn thì dùng tab Trò chuyện';
 bWake.onclick=async()=>{try{await apiPost('/api/agent/wake',{id:a.id});say('Đã đánh thức '+a.id,true)}catch(err){say(err.message)}};
 const bNew=el('button','btn warn','Phiên mới');bNew.type='button';bNew.disabled=a.running;bNew.title='Lần đánh thức kế tiếp mở phiên CLI mới (ngữ cảnh sạch)';
 bNew.onclick=async()=>{try{const r=await apiPost('/api/agent/new',{id:a.id});say(r.msg||'Đã đặt phiên mới',true)}catch(err){say(err.message)}};
 row.append(bWake,bNew);
 if(a.running){const bStop=el('button','btn bad','Dừng');bStop.type='button';bStop.onclick=async()=>{try{await apiPost('/api/agent/stop',{id:a.id});say('Đã dừng '+a.id,true)}catch(err){say(err.message)}};row.append(bStop)}
 box.append(row,stMsg);
 return box;
}
/* ---------- Bảng chi tiết agent: thanh tiêu đề, tab, khung trò chuyện ----------
 Khung dựng một lần cho mỗi agent đang mở (DETAIL); mỗi lần làm mới (3 giây) chỉ vẽ lại nội dung tab đang xem, nên ô soạn
 tin (nằm ngoài phần vẽ lại) giữ nguyên chữ đang gõ và tiêu điểm. Chỉ phần nội dung cuộn: tiêu đề, tab, ô soạn luôn thấy.
 Tab nhớ theo agent (OPEN 'tab:<ID>'). Trò chuyện: Đại ca nhắn coder, tester (đánh thức kèm lời nhắn) hay Master (xếp vào
 .run/<ID>.ask, lệnh canh inbox giao vào đúng phiên chat của Master); câu trả lời cuối mỗi lượt hiện bên trái. */
const DETAIL={id:null,shape:'',tabsKey:'',tabBtns:[],chipsKey:'',chip:null,sub:null,tabs:null,pane:null,box:null,ta:null,send:null,note:null,res:null,resAt:0,chips:null,newWrap:null,newChk:null};
let CHAT_STICK=false,CHAT_SENDING=false;
// Bản nháp chưa gửi theo từng agent: đóng bảng hay chuyển agent khác rồi quay lại vẫn còn
const DRAFTS=new Map();
const CHAT_FILTER=new Map();
const LOG_FILTER=new Map();
function filterChatItems(chat,flt){
 const q=(flt&&flt.q||'').trim().toLowerCase(),mode=(flt&&flt.mode)||'all';
 return (chat||[]).filter(m=>{
  if(mode==='err'&&!m.exit)return false;
  if(mode==='me'&&m.from!=='owner')return false;
  if(q){const hay=(String(m.text||'')+' '+String(m.task||'')+' '+String(m.from||'')).toLowerCase();if(!hay.includes(q))return false}
  return true;
 });
}
function filterLogLines(text,q){
 const lines=String(text||'').split(/\r?\n/),needle=String(q||'').trim().toLowerCase();
 if(!needle)return{lines,total:lines.length,matched:lines.length};
 const kept=lines.filter(l=>l.toLowerCase().includes(needle));
 return{lines:kept,total:lines.length,matched:kept.length};
}
// Nhắn được từ monitor: Master (phiên chat nhận qua inbox, hay Master chạy ngầm có CLI) và agent chạy ngầm qua agent.js.
// Agent chế độ window chạy trong cửa sổ terminal riêng: câu trả lời ở đó không về khung này, nên không có tab Trò chuyện
const canChat=a=>!!a&&(a.role==='master'||(!!a.cliTool&&a.mode==='auto'));
function detailTabs(a){
 if(!a)return[['info','Việc']];
 if(a.role==='master')return a.cliTool?[['chat','Trò chuyện'],['info','Tính năng'],['sess','Phiên & log']]:[['chat','Trò chuyện'],['info','Tính năng']];
 const t=canChat(a)?[['chat','Trò chuyện']]:[];
 t.push(['info','Việc']);
 if(a.cliTool||a.session||a.lastLog)t.push(['sess','Phiên & log']);
 return t;
}
function detailTab(a){const tabs=detailTabs(a),k=OPEN.get('tab:'+openId);return tabs.some(t=>t[0]===k)?k:tabs[0][0]}
const detailShape=a=>JSON.stringify(a?[a.id,a.role,a.mode,a.cliTool,detailTabs(a).map(t=>t[0])]:[openId]);
// Chip trạng thái ở thanh tiêu đề: luôn có chữ, màu chỉ là phụ
function statusOf(a){
 if(!a)return{t:'Chưa khai báo',c:'bad'};
 if(a.paused)return{t:'Tạm dừng',c:'bad'};
 if(a.running)return{t:'Đang chạy'+(a.sub||a.job?' · '+(a.sub||a.job):''),c:'run'};
 const tf=turnFail(a);
 if(tf)return{t:tf.short,c:tf.cls};
 if(a.role==='master'){
  if(a.nowWait)return{t:'Chờ bạn'+(isTime(a.nowAt)?' · '+(Date.now()-a.nowAt<MIN_MS?'vừa xong':durVi(Date.now()-a.nowAt)):''),c:'wait'};
  if(a.listening)return{t:'Đang canh',c:'run'};
  return{t:a.now?'Đang làm':'Rảnh',c:''};
 }
 return a.pending&&a.pending.length?{t:a.pending.length+' việc chờ',c:'wait'}:{t:'Rảnh',c:''};
}
function buildDetailShell(d,a){
 d.replaceChildren();
 const head=el('div','detailHead'),titles=el('div','dtTitles');
 const h=el('h2',null,openId);h.id='detailTitle';h.tabIndex=-1;
 const sub=el('p','dtSub');titles.append(h,sub);
 const chip=el('span','dtChip');
 const copyId=copyBtn(openId,'Chép ID','Sao chép ID agent');
 const close=el('button','btn close','✕');close.type='button';close.setAttribute('aria-label','Đóng chi tiết');close.title='Đóng (Esc)';close.onclick=closeDetail;
 head.append(titles,chip,copyId,close);
 const tabs=el('div','dtTabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Mục của '+openId);
 const pane=el('div','dtPane');pane.setAttribute('role','tabpanel');pane.tabIndex=-1;
 const c=buildComposer();
 d.append(head,tabs,pane,c.box);
 Object.assign(DETAIL,{id:openId,shape:detailShape(a),tabsKey:'',chipsKey:'',resAt:0,chip,sub,tabs,pane,...c});
 c.ta.value=DRAFTS.get(openId)||'';autoGrow(c.ta);
 KEY_DETAIL='';CHAT_STICK=true;
}
function buildComposer(){
 const box=el('form','composer');box.hidden=true;
 const chips=el('div','qchips');
 const ta=el('textarea');ta.rows=2;ta.setAttribute('aria-label','Tin nhắn');
 const row=el('div','composeRow');
 const newWrap=el('label','newSess');const newChk=document.createElement('input');newChk.type='checkbox';
 newWrap.append(newChk,document.createTextNode(' Phiên mới'));newWrap.title='Mở phiên CLI mới (ngữ cảnh sạch) cho tin này';
 const note=el('p','composeNote');
 const send=el('button','btn pri','Gửi');send.type='submit';
 row.append(note,newWrap,send);
 const res=el('p','msgStatus');res.hidden=true;
 box.append(chips,ta,row,res);
 // Enter gửi, Shift+Enter xuống dòng; đang gõ dấu (bộ gõ đang ghép chữ) thì Enter không gửi
 ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();sendChat()}});
 ta.addEventListener('input',()=>{autoGrow(ta);if(DETAIL.id)DRAFTS.set(DETAIL.id,ta.value)});
 box.addEventListener('submit',e=>{e.preventDefault();sendChat()});
 return{box,ta,send,note,res,chips,newWrap,newChk};
}
// Ô soạn cao tối đa 180px, nhưng không quá 22% màn hình: màn thấp vẫn còn chỗ cho tin nhắn và nút Gửi
const CHAT_TA_MAX_PX=180,CHAT_TA_MAX_VH=0.22;
const autoGrow=ta=>{if(!ta.style)return;ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight||0,CHAT_TA_MAX_PX,Math.round((window.innerHeight||900)*CHAT_TA_MAX_VH))+'px'};
// Dòng kết quả dưới ô soạn: ok xanh, wait vàng (đã xếp hàng nhưng chưa chắc tới), err đỏ
function composeResult(t,kind){const r=DETAIL.res;if(!r)return;r.textContent=t;r.className='msgStatus '+(kind||'ok');r.hidden=!t}
async function sendChat(){
 const a=S&&S.agents.find(x=>x.id===openId),text=DETAIL.ta.value.trim();
 if(!a||!text||CHAT_SENDING||DETAIL.send.disabled)return;
 CHAT_SENDING=true;DETAIL.send.disabled=true;DETAIL.ta.readOnly=true;composeResult('Đang gửi…');
 try{
  const r=await apiPost('/api/agent/chat',{id:a.id,text,newSession:!!DETAIL.newChk.checked});
  // Chỉ xoá khi ô vẫn đúng là tin vừa gửi (không xoá chữ gõ thêm trong lúc chờ)
  if(DETAIL.ta.value.trim()===text){DETAIL.ta.value='';autoGrow(DETAIL.ta);DRAFTS.delete(a.id)}
  DETAIL.newChk.checked=false;CHAT_STICK=true;DETAIL.resAt=Date.now();
  if(!r.queued)composeResult('Đã gửi, '+a.id+' đang làm…');
  else if(r.listening)composeResult('Đã gửi: Master đang canh, sẽ nhận ngay.');
  else composeResult('Đã xếp hàng: Master chưa canh, tin tới khi Master bật canh (hay gõ thẳng trong VS Code).','wait');
 }catch(err){composeResult(err.message,'err')}
 finally{CHAT_SENDING=false;DETAIL.ta.readOnly=false;updateComposer(S.agents.find(x=>x.id===openId))}
}
// Câu nói nhanh cho Master: lấy từ việc đang chờ Đại ca của các tính năng Master cầm ("đạt", "duyệt"…). Nhiều tính năng
// cùng chờ thì kèm mã tính năng ("F-102: đạt"), kẻo một chữ "đạt" không rõ cho tính năng nào
function masterQuickSays(a){
 const ids=new Set(masterFeatures(a).map(f=>f.id));
 const waits=S.owner.filter(o=>ids.has(o.feature)).map(o=>[o.feature,ownerAction(o).say]).filter(x=>x[1]);
 const many=new Set(waits.map(x=>x[0])).size>1;
 return[...new Set([...waits.map(([f,s])=>many?f+': '+s:s),'Xử lý việc đang chờ'])];
}
function updateComposer(a){
 const tab=detailTab(a),on=tab==='chat'&&canChat(a);
 DETAIL.box.hidden=!on;
 if(!on)return;
 const isM=a.role==='master'&&!a.cliTool,demo=isDemo();
 DETAIL.ta.placeholder='Nhắn '+a.id+'… (Enter gửi, Shift+Enter xuống dòng)';
 DETAIL.newWrap.hidden=isM;
 let note='',busy=false;
 if(demo){note='Xem thử: không gửi được';busy=true}
 else if(isM)note=(a.listening?'● Master đang canh: tin tới phiên chat ngay':'○ Master chưa canh: tin chờ tới khi Master bật canh')+(a.asks?' · '+a.asks+' tin chưa chuyển':'');
 else if(a.running){note=a.id+' đang chạy: nhắn được khi xong';busy=true}
 else if(a.paused){note='Đang tạm dừng: nhắn vẫn đánh thức được'}
 DETAIL.note.textContent=note;DETAIL.note.className='composeNote'+(isM&&a.listening?' ok':'');
 DETAIL.send.disabled=busy||CHAT_SENDING;DETAIL.ta.disabled=demo;
 // Kết quả lần gửi trước hết hạn khi đã có hồi âm (agent trả lời, hay lệnh canh đã chuyển tin cho Master)
 if(DETAIL.resAt&&(a.chat||[]).some(m=>m.at>=DETAIL.resAt&&m.from!=='owner'&&(m.kind==='reply'||m.kind==='delivered'))){DETAIL.resAt=0;composeResult('')}
 const says=isM?masterQuickSays(a):[],k=JSON.stringify(says);
 if(k!==DETAIL.chipsKey){
  DETAIL.chipsKey=k;DETAIL.chips.replaceChildren();DETAIL.chips.hidden=!says.length;
  says.forEach(s=>{const b=el('button','btn qchip',s);b.type='button';b.title='Điền "'+s+'" vào ô nhắn';
   b.onclick=()=>{DETAIL.ta.value=s;autoGrow(DETAIL.ta);DETAIL.ta.focus()};DETAIL.chips.append(b)});
 }
}
// Hàng tab: nút dựng một lần theo bộ tab của agent, đổi tab chỉ đổi đánh dấu (nút giữ nguyên, tiêu điểm bàn phím không
// mất). Mũi tên trái/phải chuyển tab như mọi role=tab. Bảng cao cố định (style.css) nên đổi tab hàng tab không nhảy chỗ
function selectTab(key){OPEN.set('tab:'+openId,key);KEY_DETAIL='';if(key==='chat')CHAT_STICK=true;showDetail()}
function renderTabs(a){
 const tabs=detailTabs(a),cur=detailTab(a),k=JSON.stringify(tabs);
 if(DETAIL.tabsKey!==k){
  DETAIL.tabsKey=k;DETAIL.tabs.replaceChildren();DETAIL.tabs.hidden=tabs.length<2;
  DETAIL.tabBtns=tabs.map(([key,label],i)=>{
   const b=el('button','dtTab',label);b.type='button';b.setAttribute('role','tab');b.dataset.k=key;
   b.onclick=()=>selectTab(key);
   b.addEventListener('keydown',e=>{
    if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
    e.preventDefault();const j=(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;
    selectTab(tabs[j][0]);DETAIL.tabBtns[j].focus();
   });
   DETAIL.tabs.append(b);
   return b;
  });
 }
 DETAIL.tabBtns.forEach(b=>{const on=b.dataset.k===cur;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
}
// Một tin trong khung trò chuyện. Mốc hệ thống (bắt đầu lượt, đã chuyển tin) là một dòng nhỏ ở giữa
const LONG_MSG_CHARS=600,LONG_MSG_LINES=8;
function chatItem(m,a,chat,i){
 if(m.from==='system')return el('p','cSys',hm(m.at)+' · '+m.text);
 const mine=m.from==='owner',box=el('div','cMsg '+(mine?'me':'them')+(m.exit?' fail':''));
 const meta=el('p','cMeta');
 meta.append(el('b',null,mine?'Bạn':m.from),document.createTextNode(' · '+sinceVi(m.at)+(m.task?' · '+m.task:'')+(mine&&m.via&&m.via!=='monitor'?' · qua '+m.via:'')));
 if(m.exit)meta.append(el('span','cExit','lỗi mã '+m.exit));
 // Tin Đại ca gửi Master: đã chuyển vào phiên chat chưa (có mốc "đã chuyển" sau nó)
 if(m.kind==='ask'){const got=chat.slice(i+1).some(x=>x.from==='system'&&x.kind==='delivered');meta.append(el('span','cAsk'+(got?' ok':''),got?'Master đã nhận':'chờ Master nhận'))}
 const body=el('div','cText',m.text);
 box.append(meta,body);
 const long=m.text.length>LONG_MSG_CHARS||m.text.split('\n').length>LONG_MSG_LINES;
 if(long){
  // Khoá theo thời điểm và người gửi (không theo vị trí: khung chỉ giữ 60 tin cuối, vị trí trượt khi có tin mới)
  const key='msg:'+a.id+':'+m.at+':'+m.from,open=OPEN.get(key)===true;
  body.classList.toggle('clamp',!open);
  const more=el('button','btn more',open?'Thu gọn':'Xem thêm');more.type='button';more.dataset.k=key;more.setAttribute('aria-expanded',String(open));
  more.onclick=()=>{
   OPEN.set(key,!open);KEY_DETAIL='';showDetail();
   // Vẽ lại tạo nút mới: trả tiêu điểm cho nó và giữ tin đang đọc trong tầm nhìn (không nhảy xuống đáy)
   const nb=[...DETAIL.pane.querySelectorAll('.more')].find(x=>x.dataset.k===key);
   if(nb){nb.focus({preventScroll:true});nb.closest('.cMsg').scrollIntoView({block:'nearest'})}
  };
  box.append(more);
 }
 return box;
}
function turnAlertBox(a){
 const tf=turnFail(a);
 if(!tf)return null;
 const box=el('div','turnBox'+(tf.cls==='wait'?' wait':''));
 const exitTxt=tf.exit!=null?' · mã '+tf.exit:'';
 const atTxt=isTime(tf.at)?' · '+sinceVi(tf.at):'';
 box.append(el('p','turnHead','Lượt hỏng: '+tf.title+' ('+tf.reason+exitTxt+atTxt+')'));
 if(isTime(tf.retryAfter)){
  const rem=tf.retryAfter-Date.now();
  const remTxt=rem>MIN_MS?' (còn '+durVi(rem)+')':rem>0?' (sắp tới giờ hồi)':' (đã tới giờ hồi)';
  box.append(el('p',null,'Giờ hồi hạn mức: '+sinceVi(tf.retryAfter)+remTxt));
 }
 if(tf.hint)box.append(el('p','turnHint','Gợi ý sửa: '+tf.hint));
 const row=el('div','rowAct');
 row.append(copyBtn(tf.resumeCmd,'Chép lệnh resume','Sao chép: '+tf.resumeCmd));
 box.append(row);
 return box;
}
function chatPane(pane,a){
 const isM=a.role==='master'&&!a.cliTool;
 if(isM&&a.now){
  pane.append(el('p','dtNow'+(a.nowWait?' wait':''),'Đang làm: '+a.now));
  if(a.nowWait&&isTime(a.nowAt))pane.append(waitChip(a.nowAt));
 }
 const chat=a.chat||[];
 const log=el('div','cLog');log.setAttribute('role','log');log.setAttribute('aria-live','polite');
 const flt=CHAT_FILTER.get(a.id)||{q:'',mode:'all'};
 const drawList=()=>{
  log.replaceChildren();
  if(!chat.length){log.append(el('p','cEmpty',isM
   ?'Chưa có tin nào. Nhắn ở ô dưới: tin vào thẳng phiên chat của '+a.id+' (khi Master đang canh), Master trả lời lại ở đây.'
   :'Chưa có tin nào. Câu trả lời cuối mỗi lượt chạy của '+a.id+' sẽ hiện ở đây; nhắn ở ô dưới là đánh thức kèm lời nhắn.'));return}
  const list=filterChatItems(chat,flt);
  if(!list.length){log.append(el('p','cEmpty','Không có tin nào khớp bộ lọc.'));return}
  list.forEach(m=>log.append(chatItem(m,a,chat,chat.indexOf(m))));
 };
 if(chat.length){
  const bar=el('div','filterBar');
  const inp=el('input');inp.type='search';inp.placeholder='Tìm trong trò chuyện…';inp.value=flt.q;inp.setAttribute('aria-label','Tìm trong trò chuyện của '+a.id);
  const cnt=el('span','filterCount');
  const syncCount=()=>{const n=filterChatItems(chat,flt).length;cnt.textContent=(flt.q||flt.mode!=='all')?n+'/'+chat.length+' tin':''};
  const modes=[['all','Tất cả'],['err','Lỗi'],['me','Của bạn']];
  const btns=modes.map(([k,lbl])=>{
   const b=el('button','btn fchip'+(flt.mode===k?' on':''),lbl);b.type='button';
   b.onclick=()=>{flt.mode=k;CHAT_FILTER.set(a.id,flt);btns.forEach((x,idx)=>x.classList.toggle('on',modes[idx][0]===k));syncCount();drawList()};
   return b;
  });
  inp.addEventListener('input',()=>{flt.q=inp.value;CHAT_FILTER.set(a.id,flt);syncCount();drawList()});
  syncCount();
  bar.append(inp,...btns,cnt);
  pane.append(bar);
 }
 drawList();
 pane.append(log);
}
// Một lần chạy: "14:13 → 14:16 F-009 T-12" kèm chip mã thoát; khác ngày thì ghi ngày
function runItem(h){
 const li=el('li'),day=(h.start||'').split('T')[0],today=new Date().toISOString().slice(0,10);
 const t=(day&&day!==today?day.slice(5)+' ':'')+((h.start||'').split('T')[1]||h.start||'?')+' → '+((h.end||'').split('T')[1]||h.end||'…');
 const m=String(h.what||'').match(/exit=(\d+)/),what=String(h.what||'').replace(/\s*exit=\d+/,'').replace(/\s*session=\S+/,'');
 li.append(el('code',null,t),document.createTextNode(' '+what+' '));
 if(m)li.append(el('span','runExit'+(m[1]==='0'?' ok':''),m[1]==='0'?'xong':'lỗi '+m[1]));
 const sid=String(h.what||'').match(/session=(\S+)/);if(sid)li.title='Phiên '+sid[1];
 return li;
}
function logBlock(box,a){
 box.append(el('h2',null,'Log gần nhất'));
 if(!a.lastLog){box.append(el('p','muted','Chưa có log (agent subagent hoặc đánh thức tay, hoặc chưa được đánh thức lần nào).'));return}
 const meta=el('p','muted',a.lastLog.name+(a.lastLog.mtime?' · '+new Date(a.lastLog.mtime).toLocaleString('vi-VN',{hour12:false}):''));
 box.append(meta);
 const rawTail=a.lastLog.tail||'';
 const q0=LOG_FILTER.get(a.id)||'';
 const bar=el('div','filterBar');
 const inp=el('input');inp.type='search';inp.placeholder='Lọc dòng log…';inp.value=q0;inp.setAttribute('aria-label','Lọc log của '+a.id);
 const cnt=el('span','filterCount');
 const pre=el('pre');
 const apply=()=>{
  const res=filterLogLines(rawTail,inp.value);
  pre.textContent=res.lines.length?res.lines.join('\n'):(rawTail?'(không có dòng nào khớp)':'(trống)');
  cnt.textContent=inp.value.trim()?res.matched+'/'+res.total+' dòng':'';
 };
 inp.addEventListener('input',()=>{LOG_FILTER.set(a.id,inp.value);apply()});
 apply();
 bar.append(inp,cnt,copyBtn(rawTail,'Chép log','Sao chép nội dung log gần nhất'));
 box.append(bar,pre);
}
function infoPane(pane,a){
 const tb=turnAlertBox(a);if(tb)pane.append(tb);
 if(a.role==='master'){masterDetail(pane,a);if(a.running||a.paused)pane.append(el('p',null,runLine(a)));return}
 pane.append(el('p',a.nowWait?'act':null,runLine(a)));
 pane.append(el('h2',null,'File đang chờ'));
 if(a.pending.length){const ul=el('ul');a.pending.forEach(p=>{const li=el('li');li.append(el('code',null,p));ul.append(li)});pane.append(ul)}else pane.append(el('p','muted','Không có.'));
 if(a.hist&&a.hist.length){pane.append(el('h2',null,'Các lần chạy gần đây'));const ul=el('ul','runs');a.hist.forEach(h=>ul.append(runItem(h)));pane.append(ul)}
 if(!detailTabs(a).some(t=>t[0]==='sess'))logBlock(pane,a);
}
function sessPane(pane,a){
 const tb=turnAlertBox(a);if(tb)pane.append(tb);
 const how=el('p','muted',a.role+' · '+((Object.hasOwn(MODE_NAME,a.mode)&&MODE_NAME[a.mode])||'đánh thức tay'));
 pane.append(how);
 if(a.note)pane.append(el('pre','cmdLine',a.note));
 if(!isDemo()&&a.cliTool)pane.append(buildSessionBox(a));
 logBlock(pane,a);
}
// Khoá vẽ lại nội dung tab: đổi tab, dữ liệu của tab đổi thì vẽ lại; không thì giữ nguyên (chữ đang bôi đen, chỗ cuộn)
function paneKey(a,tab){
 if(!a)return JSON.stringify([openId,null]);
 if(tab==='chat')return JSON.stringify([tab,openId,a.chat,a.now,a.nowWait,a.nowAt,a.listening,minuteNow()]);
 if(tab==='info')return a.role==='master'?JSON.stringify([tab,masterDetailKey(a),a.running,a.paused,a.lastTurn]):JSON.stringify([tab,openId,a.pending,a.hist,a.running,a.sub,a.job,a.paused,a.lastTurn,a.now,a.lastLog&&a.lastLog.mtime]);
 return JSON.stringify([tab,openId,a.session,a.running,a.mode,a.note,a.lastTurn,a.lastLog]);
}
function renderPane(a){
 const tab=detailTab(a),pane=DETAIL.pane,k=paneKey(a,tab);
 if(k===KEY_DETAIL||selIn(pane)||isEditingIn(pane))return;
 // Khung trò chuyện bám đáy: đang ở đáy (hay vừa mở agent, vừa chuyển sang tab, vừa gửi: CHAT_STICK) thì tin mới hiện
 // ra; đang kéo lên đọc (kể cả bấm "Xem thêm", thao tác khác làm vẽ lại) thì đứng yên
 const stick=tab==='chat'&&(CHAT_STICK||pane.scrollHeight-pane.scrollTop-pane.clientHeight<40);
 KEY_DETAIL=k;
 keepScroll(pane,()=>{
  pane.replaceChildren();
  if(!a){pane.append(el('p',null,'Agent này được nhắc trong file nhưng chưa có trong workflow/agents.txt, nên watch.sh không đánh thức được.'));return}
  if(tab==='chat')chatPane(pane,a);else if(tab==='sess')sessPane(pane,a);else infoPane(pane,a);
 });
 if(stick){pane.scrollTop=pane.scrollHeight;CHAT_STICK=false}
}
// Làm mới bảng chi tiết (mở agent, mỗi 3 giây, sau mỗi thao tác). Khung dựng lại chỉ khi đổi agent hay agent đổi vai,
// chế độ: còn lại chỉ cập nhật chip trạng thái, tab, ô soạn và nội dung tab đang xem
function showDetail(){
 const d=$('#detail'),a=S.agents.find(x=>x.id===openId);d.style.display='flex';
 if(DETAIL.id!==openId||DETAIL.shape!==detailShape(a))buildDetailShell(d,a);
 // Master không có CLI là phiên chat Đại ca đang mở (VS Code…), không phải "đánh thức tay" như agent manual khác
 DETAIL.sub.textContent=!a?'chưa khai báo trong agents.txt':a.role+' · '+(a.cliTool||(a.role==='master'?'phiên chat':(Object.hasOwn(MODE_NAME,a.mode)&&MODE_NAME[a.mode])||a.mode));
 const s=statusOf(a);DETAIL.chip.textContent=s.t;DETAIL.chip.className='dtChip'+(s.c?' '+s.c:'');DETAIL.chip.title=s.t;
 renderTabs(a);
 if(a)updateComposer(a);else DETAIL.box.hidden=true;
 renderPane(a);
}
/* ---------- Bảng chi tiết riêng cho Master ----------
 Master là phiên chat: không có log của watch.sh, phần chung gần như trống. Ở đây hiện điều Đại ca cần biết về phiên đó:
 đang làm gì (.now, đã chờ bạn bao lâu), việc đang chờ bạn kèm câu cần nói, các tính năng phụ trách (đếm việc theo trạng
 thái, danh sách việc, câu hỏi và lỗi chưa đóng, ai đang chạy). Tính năng lấy từ S._all: bộ lọc luồng/repo chỉ để gọn văn
 phòng, không được giấu việc của Master (tính năng bị lọc ghi "ngoài bộ lọc") */
const masterFeatures=a=>(S._all||S.features).filter(f=>f.master===a.id);
// Khoá dựng lại bảng của Master: thêm tính năng phụ trách, việc chờ bạn, ai đang chạy, bộ lọc và phút hiện tại
function masterDetailKey(a){
 const mine=masterFeatures(a),ids=new Set(mine.map(f=>f.id));
 return JSON.stringify([openId,a,mine,S.owner.filter(o=>ids.has(o.feature)),S.masters,
  S.agents.filter(x=>x.running).map(x=>[x.id,x.role,x.sub,x.job,x.runIn]),SCOPE,minuteNow()]);
}
function masterDetail(d,a){
 const mine=masterFeatures(a),live=mine.filter(f=>f.status!=='done');
 const delivered=live.filter(f=>f.status==='delivered').length,doneN=mine.length-live.length;
 masterNow(d,a);
 masterOwnerWaits(d,a,mine);
 d.append(el('h2',null,'Tính năng phụ trách ('+[(live.length-delivered)+' đang mở',delivered?delivered+' chờ merge':'',doneN?doneN+' đã xong':''].filter(Boolean).join(' · ')+')'));
 if(!live.length)d.append(el('p','muted','Không có tính năng nào đang mở.'));
 live.forEach(f=>d.append(masterFeature(f)));
}
// Mục "Đang làm": dòng .now; chờ bạn thì kèm thẻ đã chờ bao lâu, không thì lần cập nhật cuối
function masterNow(d,a){
 d.append(el('h2',null,'Đang làm'));
 if(!a.now){d.append(el('p','muted','Không ghi trạng thái (.run/'+a.id+'.now trống): phiên đang rảnh, hay đã xong việc.'));return}
 d.append(el('p',a.nowWait?'act':null,a.now));
 if(!isTime(a.nowAt))return;
 if(a.nowWait){d.append(waitChip(a.nowAt));return}
 const ms=Date.now()-a.nowAt;
 d.append(el('p','muted','Cập nhật '+(ms<MIN_MS?'vừa xong':durVi(ms)+' trước')+' (lúc '+sinceVi(a.nowAt)+')'+(ms>STALE_NOW_MS?': lâu không đổi, phiên có thể đã đóng':'')));
}
// File to: owner thuộc các tính năng của Master này, kèm câu cần nói với đúng Master đó
function masterOwnerWaits(d,a,mine){
 const ids=new Set(mine.map(f=>f.id)),own=S.owner.filter(o=>ids.has(o.feature));
 if(!own.length)return;
 d.append(el('h2',null,'Đang chờ bạn ('+own.length+')'));
 own.forEach(o=>{const ac=ownerAction(o),box=el('div','mfeat');
  box.append(el('p','mtitle',o.feature+' · '+ac.act),el('p',null,o.title||o.file));
  const since=ownerSince(o);if(since)box.append(waitChip(since));
  if(ac.say){const p=el('p','say');p.append(document.createTextNode('Nói với '+a.id+': '),el('code',null,ac.say));box.append(p)}
  else box.append(el('p','muted',ac.how));
  d.append(box)});
}
const itemTo=i=>i.to&&i.to!=='none'?' → '+(i.to==='owner'?'bạn':i.to):'';
// "5 việc: 1 sẵn sàng làm · 2 đang làm · 1 đang kiểm tra": đếm theo trạng thái, xếp theo thứ tự các bước (thứ tự khoá của ST)
function taskCounts(tasks){
 const order=Object.keys(ST),rank=s=>{const i=order.indexOf(s);return i<0?order.length:i},cnt=new Map();
 tasks.forEach(t=>cnt.set(t.status,(cnt.get(t.status)||0)+1));
 return tasks.length+' việc: '+[...cnt].sort((p,q)=>rank(p[0])-rank(q[0])).map(([s,n])=>n+' '+stVi(s)).join(' · ');
}
// Một tính năng của Master: trạng thái, làn, luồng/repo, việc (người làm, Reviewer, đang tới lượt ai), câu hỏi, lỗi, ai đang chạy
function masterFeature(f){
 const box=el('div','mfeat'),lane=Object.hasOwn(LANE_NOTE,f.lane)?LANE_NOTE[f.lane]:null;
 box.append(el('p','mtitle',f.id+' · '+f.title+(S.features.includes(f)?'':' · ngoài bộ lọc')),
  el('p','muted',stOf(f)+(lane?' · '+lane.full:'')+homeNote(f)+(f.to==='owner'?' · đang chờ bạn':'')));
 const tasks=f.items.filter(i=>i.kind==='tasks');
 if(tasks.length){const ul=el('ul');
  tasks.forEach(t=>ul.append(el('li',null,t.id+' '+t.title+' · '+stOf(t)+(t.assignee?' · '+t.assignee:'')+(t.reviewer?' · review '+t.reviewer:'')+itemTo(t))));
  box.append(el('p',null,taskCounts(tasks)),ul)}
 const open=f.items.filter(i=>(i.kind==='questions'||i.kind==='bugs')&&i.status!=='closed');
 if(open.length){const ul=el('ul');
  open.forEach(i=>ul.append(el('li',null,(i.kind==='bugs'?'Lỗi ':'Câu hỏi ')+i.id+' '+i.title+' · '+stOf(i)+(i.from?' · từ '+i.from:'')+itemTo(i))));
  box.append(el('p','muted','Câu hỏi, lỗi chưa đóng:'),ul)}
 const runs=S.agents.filter(x=>x.running&&(x.runIn||[]).includes(f.id));
 if(runs.length)box.append(el('p',null,'Đang chạy: '+runs.map(x=>x.id+' ('+x.role+(x.sub?', Master gọi':'')+(x.sub||x.job?': '+(x.sub||x.job):'')+')').join(', ')));
 return box;
}
// Mất kết nối hay máy chủ lỗi: làm xám cả trang (trừ dòng trên cùng) và đổi tiêu đề tab, để không tưởng số liệu cũ là mới.
// Máy chủ treo (monitor bị Ctrl+Z, máy ngủ) không trả lời cũng không báo lỗi: quá POLL_TIMEOUT_MS thì coi là mất kết nối,
// và không gửi yêu cầu mới khi yêu cầu trước chưa xong (kẻo chồng chất)
const POLL_TIMEOUT_MS=5000;
let lastOk=null,polling=false;
async function poll(){
 if(polling||RELOADING)return;
 polling=true;
 const c=$('#bConn');
 let st;
 try{
  const r=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout&&AbortSignal.timeout(POLL_TIMEOUT_MS)});
  if(!r.ok)throw new Error('LỖI MÁY CHỦ '+r.status+': '+(await r.text()).slice(0,120));
  st=await r.json();lastOk=Date.now();
 }catch(e){
  const server=/^LỖI MÁY CHỦ/.test(e.message);
  c.textContent=(server?'LỖI MÁY CHỦ':'MẤT KẾT NỐI')+(lastOk?' · số liệu lúc '+hms(lastOk):'');
  c.className='badge off';c.title=e.message;
  document.body.classList.add('stale');
  document.title='⚠ '+(server?'Lỗi máy chủ':'Mất kết nối')+' · Văn phòng agent';
  return;
 }finally{polling=false}
 if(reloadForNewUi(st))return;
 S=st;
 c.textContent='CẬP NHẬT '+hms(lastOk);c.className='badge';c.title='';
 document.body.classList.remove('stale');
 // vẽ ngoài try: lỗi của trang hiện ra console với đủ vết, không bị báo nhầm thành "MẤT KẾT NỐI".
 // keepPage: các khu phía trên cao lên hay thấp đi thì chỗ bạn đang xem vẫn đứng yên
 keepPage(render);
 viewBackOnce();
}

/* ---------- Tab tự tải lại khi giao diện đổi ----------
 Máy chủ gửi v (phiên bản giao diện, uiVersion() trong monitor.js). Tab ghi v lần đầu thấy; v khác là monitor-ui/ hay
 monitor.js vừa đổi: ghi chỗ đang xem rồi tải lại trang để dùng bản mới, không phải F5 từng tab. Đang gõ hay bôi đen thì
 hoãn, lần làm mới sau thử lại (UI_V0 giữ nguyên nên v vẫn còn khác). Máy chủ cũ không gửi v: bỏ qua */
let UI_V0='',RELOADING=false;
// Đang gõ (ô nhập, ô chọn, lời nhắn chưa gửi) hay đang bôi đen chữ: tải lại lúc này làm mất chữ
function busyEditing(){
 const ae=document.activeElement;
 if(ae&&['INPUT','TEXTAREA','SELECT'].includes(ae.tagName))return true;
 if([...document.querySelectorAll('#detail textarea,#fModel')].some(x=>x.value.trim()))return true;
 return selIn(document.body);
}
function reloadForNewUi(st){
 const v=st&&typeof st.v==='string'?st.v:'';
 if(!v)return false;
 if(!UI_V0){UI_V0=v;return false}
 if(v===UI_V0||busyEditing())return false;
 RELOADING=true;saveView(true);location.reload();
 return true;
}
// Giữ chỗ đang xem qua lần tải lại: trình duyệt không tự khôi phục được (trang còn ngắn lúc chưa có dữ liệu nên bị kéo về
// đầu), nên tự ghi vào sessionStorage (chỉ tab này) rồi lần vẽ đầu cuộn về. Tải lại vì giao diện đổi (full) thì nhớ cả bảng
// chi tiết, bảng chú thích và các mục đang mở: lần tải lại tự động không được làm mất chỗ bạn đang đọc
const VIEW_KEY='monitor.view';
if(typeof history!=='undefined'&&'scrollRestoration' in history)history.scrollRestoration='manual';
function saveView(full){
 const v={y:window.scrollY,a:window.scrollY>0?pageAnchors():[]};
 if(full)Object.assign(v,{open:openId,key:openKey,help:!$('#help').hidden,dets:[...OPEN]});
 try{sessionStorage.setItem(VIEW_KEY,JSON.stringify(v))}catch(e){console.warn('Không ghi được chỗ đang xem (sessionStorage bị chặn):',e.message)}
}
// Đọc một lần lúc nạp trang. Trình duyệt chặn lưu trữ (chế độ riêng tư) thì thôi: chỉ mất chỗ cuộn, không báo gì thêm
let VIEW_BACK=(()=>{try{const s=sessionStorage.getItem(VIEW_KEY);sessionStorage.removeItem(VIEW_KEY);return s?JSON.parse(s):null}catch(e){return null}})();
// Các mục đang mở và bảng chi tiết phải có trước lần vẽ đầu; chỗ cuộn và bảng chú thích thì sau (viewBackOnce)
if(VIEW_BACK){
 // Giá trị là đóng/mở (true/false), riêng tab đang xem của bảng chi tiết là chữ ("tab:<ID>" → "chat")
 if(Array.isArray(VIEW_BACK.dets))VIEW_BACK.dets.forEach(x=>{if(Array.isArray(x)&&typeof x[0]==='string')OPEN.set(x[0],typeof x[1]==='string'?x[1]:x[1]===true)});
 if(typeof VIEW_BACK.open==='string'){openId=VIEW_BACK.open;openKey=typeof VIEW_BACK.key==='string'?VIEW_BACK.key:null}
}
function viewBackOnce(){
 const v=VIEW_BACK;if(!v)return;VIEW_BACK=null;
 if(v.help===true)setHelpOpen(true,false);
 if(!(v.y>0))return;
 window.scrollTo(0,v.y);
 if(Array.isArray(v.a)&&v.a.length)restoreAnchors(v.a);
}
// Bấm F5 hay rời trang: chỉ ghi chỗ cuộn. Đang tự tải lại thì saveView(true) đã ghi đủ, không ghi đè
window.addEventListener('pagehide',()=>{if(!RELOADING)saveView(false)});

/* ---------- Nút ❔ CHÚ THÍCH: bảng chú thích văn phòng ----------
 Trước đây là mấy đoạn chữ dài dưới cảnh, dựng lại mỗi 3 giây và đẩy trang dài ra. Giờ gom theo nhóm trong bảng #help, mở
 bằng nút trên đầu trang; nút Đóng hay phím Esc đóng và trả tiêu điểm về nút. Thêm đồ vật bấm được thì thêm dòng ở đây */
const HELP_GROUPS=[
 ['Nhân vật',[
  'Màn hình chạy code, tay gõ phím: đang làm',
  'Gõ ngón tay: có việc chờ (số trên bong bóng)',
  'Giơ tay "?": đang chờ Master trả lời câu hỏi',
  'Bọ đỏ trên bàn: có lỗi Tester báo',
  'Master đứng dậy quay lại, giơ giấy "!": chờ bạn',
  'Gật gù "z": không có việc ở dãy này',
  'Bóng mờ "?": ID chưa khai trong agents.txt',
  'Quản đốc cầm roi: có việc mà chưa ai làm (chưa được đánh thức). Thỉnh thoảng quản đốc vào từ cửa, quất roi vào không khí cạnh người đó (với Master thì thổi còi) rồi đi tiếp; tắt hoạt hình vui hay máy giảm chuyển động thì chỉ có cái roi nhỏ cạnh bong bóng số']],
 ['Văn phòng',[
  'Mỗi tính năng một dãy bàn; văn phòng rộng theo cửa sổ: màn rộng thì một hàng nhiều bàn hơn, dãy nhỏ (Master và 1-2 người) đứng cạnh nhau',
  'Khối xám: Master đang làm trong phiên chat, không cầm tính năng nào đang mở. "Làm trực tiếp" là tự sửa việc nhỏ, không có file trong workflow/; "Phiên chat" là việc khác (chọn làn, chờ MR…)',
  'Cửa mở: có việc chờ bạn',
  'Đồng hồ đứng: watch.sh không chạy; đèn tắt: watch.sh ngừng bất thường',
  'Cây nước chỉ đủ chỗ vài người: người rảnh còn lại và Master rảnh ngồi sofa ở phòng chờ (cột trái khi màn rộng, góc nghỉ dưới cùng khi màn hẹp), uống nước, đọc sách, xem điện thoại hay ngủ gật "z z" (bấm để đánh thức; ai còn việc thì không ngủ). Hết chỗ nữa thì ghi tên ngay dưới văn phòng',
  'Đồng hồ nhỏ cạnh Master đứng chờ: đã chờ bạn bao lâu (xanh, vàng, đỏ như thẻ "Đã chờ bạn")',
  'Bong bóng giấy trên đầu dãy bàn: người đang chạy việc nói mình làm gì (cả khi tắt hoạt hình vui)',
  'Việc kiểm tra đạt: cả dãy reo, pháo giấy ở chỗ người làm; tính năng xong: pháo hoa (bấm đâu đó để tắt)',
  'Tháng 12 có Noel, quanh Tết có hoa đào, mai, đèn lồng (xem thử bằng địa chỉ trang: ?mua=noel, ?mua=tet, ?mua=khong; trời theo giờ: ?gio=21)',
  'Hoạt hình vui (nút ngay dưới văn phòng; chỉ để vui, không phải trạng thái): ai rảnh ở cây nước thỉnh thoảng đi pha cà phê (máy bốc khói), đọc sách, ngắm cửa sổ, ngồi sofa rồi quay về; ai rảnh ở bàn vươn vai; bong bóng tán gẫu, máy bay giấy; tính năng xong thì cả nhóm reo mừng; chó ghé cây nước xin xoa đầu, mèo nằm sofa hay trèo lên bàn người đang chờ']],
 ['Bấm vào đồ vật',[
  'Bàn "BẠN": tới mục Cần bạn',
  'Đồng hồ treo tường: watch.sh quét lần cuối lúc nào (hay dừng từ bao giờ)',
  'Một tính năng trên bảng trắng: mở danh sách file của tính năng đó',
  'Sàn trống: ném bóng cho chó (khi bật hoạt hình vui)',
  'Cửa sổ: đổi trời tự động → mưa → tuyết → quang đãng (trình duyệt nhớ lựa chọn)',
  'Đèn tường: bật, tắt quầng sáng (đèn tắt toàn cảnh là watch.sh ngừng, không liên quan)',
  'Chậu cây: lắc lư, có lúc nở hoa. Poster SHIP IT: tên lửa phóng ra khỏi cảnh',
  'Máy cà phê: bốc khói, người rảnh ở cây nước đi pha rồi về. Máy bán nước: rơi một lon',
  'Bát ăn cạnh ổ chó: đổ hạt, chó chạy tới ăn. Hang chuột: đặt phô mai, chuột thò ra lấy; mèo thỉnh thoảng vờn cuộn len',
  'Tên trộm thò đầu qua cửa sổ 5 đến 10 phút một lần: bấm vào mặt nó để đuổi (chó thức thì tự sủa đuổi); biển dưới đồng hồ đếm số lần đuổi hôm nay']],
 ['Bấm thử',[
  'Bấm, chạm (hay Tab rồi Enter) vào một người: mở bảng chi tiết. Bảng của Master ghi Master đang làm gì, việc nào đang chờ bạn kèm câu cần nói, và các tính năng Master phụ trách',
  'Rê chuột vào một người: xem trạng thái',
  'Người đi vắng vẫn bấm được ở chỗ cũ (biển tên còn đó), bấm hay Tab tới là về ngay',
  'Chó, mèo, chuột: bấm để vuốt ve (tắt hoạt hình vui thì chỉ nghe chúng kêu); chó mèo đang ngồi cạnh ai, trên bàn ai thì bấm vào đó vẫn mở chi tiết người đó']],
 ['Cần bạn',[
  'Thẻ "Đã chờ bạn …": xanh dưới '+durVi(WAIT_OK_MS)+', vàng dưới '+durVi(WAIT_LONG_MS)+', đỏ lâu hơn. Tính từ lần cuối file chờ bạn (hay dòng "Chờ bạn:" của Master) được ghi',
  'Nút "Báo khi cần bạn": bật thì trình duyệt hiện thông báo mỗi khi có việc mới chờ bạn (trang monitor phải đang mở)',
  'Giao diện monitor vừa được sửa: trang tự tải lại và giữ chỗ đang xem (đang gõ hay bôi đen thì đợi bạn xong)']]];
function renderHelp(){
 const body=$('#helpBody');if(body.childElementCount)return; // nội dung cố định: dựng một lần
 HELP_GROUPS.forEach(([h,items])=>{const ul=el('ul');items.forEach(t=>ul.append(el('li',null,t)));body.append(el('h3',null,h),ul)});
}
// moveFocus: mở thì đưa tiêu điểm vào tiêu đề bảng (trình đọc màn hình đọc ngay), đóng thì trả về nút ❔ nếu tiêu điểm đang trong bảng
function setHelpOpen(open,moveFocus){
 const box=$('#help'),btn=$('#bHelp'),hadFocus=box.contains(document.activeElement);
 if(open)renderHelp();
 box.hidden=!open;btn.setAttribute('aria-expanded',String(open));
 if(!moveFocus)return;
 if(open)$('#helpTitle').focus({preventScroll:true});
 else if(hadFocus)btn.focus({preventScroll:true});
}
$('#bHelp').addEventListener('click',()=>setHelpOpen($('#help').hidden,true));
$('#helpClose').addEventListener('click',()=>setHelpOpen(false,true));

// Người không có chỗ trong văn phòng lần vẽ này (cây nước và phòng chờ đều hết chỗ): ghi tên ngay dưới cảnh, như dòng cuối
// của chú thích cũ. Lấy theo đúng các nhân vật #office vừa vẽ (data-id), không tính lại cách xếp chỗ của 03-office.js
function renderMore(){
 const shown=new Set([...$('#office').querySelectorAll('.ag[data-id]')].map(g=>g.dataset.id));
 const rest=S.agents.filter(a=>!shown.has(a.id)),p=$('#moreAgents');
 const t=rest.length?'Cây nước, phòng chờ hết chỗ, không hiện: '+rest.map(a=>{const st=stateOf(a,'');return a.id+(st.kind==='idle'?'':' ('+st.label+')')}).join(', '):'';
 if(p.textContent!==t)p.textContent=t;
 p.hidden=!t;
}

/* ---------- Báo khi cần bạn: thông báo của trình duyệt cho việc MỚI chờ bạn (tự chọn bật) ----------
 Mỗi mục chờ bạn (file to: owner theo trạng thái của nó, dòng "Chờ bạn:" của Master chưa có file) báo đúng một lần, lúc nó
 mới xuất hiện; lần vẽ đầu (mở trang, tải lại) chỉ ghi nhận, không báo. tag theo mục: nhiều tab cùng mở thì trình duyệt
 thay thông báo cũ chứ không chồng. Lựa chọn nhớ trong trình duyệt này (mất cũng không sao, mặc định tắt) */
const NOTIFY_PREF_KEY='monitor.notify';
let notifyWant=(()=>{try{return localStorage.getItem(NOTIFY_PREF_KEY)==='on'}catch(e){return false}})();
let NOTIFY_SEEN=null; // khoá các mục đã thấy ở lần vẽ trước; null: chưa vẽ lần nào
const notifyApi=()=>typeof Notification==='undefined'?null:Notification;
const notifyOn=()=>notifyWant&&!!notifyApi()&&notifyApi().permission==='granted';
function notifyPrefSet(on){
 notifyWant=on;
 try{localStorage.setItem(NOTIFY_PREF_KEY,on?'on':'off')}catch(e){console.warn('Không nhớ được lựa chọn thông báo (localStorage bị chặn):',e.message)}
}
// Các mục đang chờ bạn: khoá riêng cho từng mục (đổi trạng thái là mục mới), kèm chữ để báo
function ownerWaitItems(){
 const fromFiles=S.owner.map(o=>{const a=ownerAction(o);
  return{k:'o:'+o.path+'|'+o.status,title:'Cần bạn: '+o.feature+' · '+a.act,body:(o.title||o.file)+(a.say?'\nNói với Master: "'+a.say+'"':'')}});
 return fromFiles.concat(ownerWaits().extra.map(m=>({k:'m:'+m.id+'|'+m.text,title:'Cần bạn: '+m.id+' đang chờ',body:m.text+'\nTrả lời trong phiên chat của '+m.id})));
}
function notifyUpdate(){
 const items=ownerWaitItems(),fresh=NOTIFY_SEEN===null?[]:items.filter(x=>!NOTIFY_SEEN.has(x.k));
 NOTIFY_SEEN=new Set(items.map(x=>x.k));
 if(notifyOn())fresh.forEach(notifyShow);
 renderNotifyBtn();
}
function notifyShow(x){
 try{const n=new Notification(x.title,{body:x.body,tag:'monitor:'+x.k});n.onclick=()=>{window.focus();toNeed();n.close()}}
 catch(e){console.warn('Không hiện được thông báo:',e.message)} // vài trình duyệt (Chrome Android) chỉ cho thông báo qua service worker
}
function renderNotifyBtn(){
 const b=$('#bNotify'),api=notifyApi(),blocked=!!api&&api.permission==='denied',on=notifyOn();
 b.disabled=!api;b.setAttribute('aria-pressed',String(on));
 $('#notifyState').textContent=': '+(!api?'không hỗ trợ':blocked?'bị chặn':on?'bật':'tắt');
 b.title=!api?'Trình duyệt này không có thông báo trên máy'
  :blocked?'Trình duyệt đang chặn thông báo của trang này: cho phép lại trong cài đặt trang (biểu tượng cạnh địa chỉ trang), rồi bấm nút này'
  :on?'Mỗi việc mới chờ bạn hiện một thông báo của trình duyệt (trang này phải đang mở). Bấm để tắt'
  :'Bấm để nhận thông báo của trình duyệt mỗi khi có việc mới chờ bạn';
}
async function notifyToggle(){
 const api=notifyApi();if(!api)return;
 if(notifyOn()){notifyPrefSet(false);renderNotifyBtn();return}
 let perm=api.permission;
 // Safari cũ: requestPermission dùng callback, trả về undefined; đọc lại permission sau đó
 if(perm==='default'){try{perm=(await api.requestPermission())||api.permission}catch(e){perm=api.permission}}
 notifyPrefSet(perm==='granted');
 renderNotifyBtn();
}
$('#bNotify').addEventListener('click',notifyToggle);
renderNotifyBtn();

poll();setInterval(poll,3000);
refreshPerf(true);setInterval(()=>refreshPerf(false),30000);
