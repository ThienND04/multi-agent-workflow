/* ---------- các khu HTML ---------- */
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
 if(a.say){const p=el('p','say');p.append(document.createTextNode('Nói với Master: '),el('code',null,a.say));box.append(p)}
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
  paused.forEach(a=>{const p=el('p',null,a.id+' đang tạm dừng vì bị đánh thức quá nhiều lần. Xem log, rồi chạy: ');p.append(el('code',null,'sh workflow/watch.sh --resume '+a.id));b.append(p)});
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
  S.owner.forEach(o=>{const a=ownerAction(o);b.append(banLine('o:'+o.path,'small','▶ '+o.feature+' · '+a.act+(a.say?' → nói với Master: "'+a.say+'"':'')))});
  ow.extra.forEach(m=>b.append(banLine('w:'+m.id,'small','▶ '+m.id+': '+m.text+' (trả lời trong phiên chat của '+m.id+')')));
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
 const id=openId,key=openKey;openId=null;openKey=null;KEY_DETAIL='';$('#detail').style.display='none';build();
 const g=findAg($('#office'),key,id);if(g)g.focus({preventScroll:true});
}
// Esc đóng bảng đang có tiêu điểm (chi tiết hay chú thích); tiêu điểm ở ngoài cả hai thì đóng chú thích trước, rồi chi tiết
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 // đang có pháo hoa ăn mừng: Esc lần này chỉ để tắt nó (partyKey ở 05-fun.js), không đóng bảng đang đọc
 if(PARTY_LABEL)return;
 const ae=document.activeElement;
 if(openId&&$('#detail').contains(ae))closeDetail();
 else if(!$('#help').hidden)setHelpOpen(false,true);
 else if(openId)closeDetail();
});
// Trạng thái chạy của agent trong bảng chi tiết. Master chạy trong phiên chat: lấy dòng .now
function runLine(a){
 if(a.paused)return 'Tạm dừng (đánh thức quá nhiều lần): sh workflow/watch.sh --resume '+a.id;
 if(a.running)return a.sub?'Đang chạy: Master gọi subagent ('+a.sub+')':'Đang chạy';
 if(a.now)return masterLine({id:a.id,text:a.now,at:a.nowAt}).replace(/^MASTER \S+: /,'');
 return 'Không chạy';
}
const isEditingIn=box=>!!(box&&document.activeElement&&box.contains(document.activeElement)&&['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName));
let KEY_MGR='';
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
 const k=JSON.stringify(S.agents.map(a=>[a.id,a.role,a.mode,a.cliTool,a.running,a.paused,a.pending.length,a.session]));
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
  const tdSt=el('td',null,a.running?'Đang chạy':a.paused?'Tạm dừng':'Rảnh'+(a.pending.length?' ('+a.pending.length+' chờ)':''));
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
function buildSessionBox(a){
 const box=el('div','sessBox');
 box.append(el('h2',null,'Quản lý Session'));
 const sess=a.session;
 const curTxt=sess&&sess.forceNew?'Đang chờ tạo phiên mới ở lần đánh thức kế tiếp':sess&&sess.sessionId?sess.sessionId+' · '+(sess.turnCount||0)+' lượt'+(sess.lastTask?' · '+sess.lastTask:''):'Chưa có session (sẽ tự tạo khi đánh thức)';
 box.append(el('p',null,'Phiên hiện tại: '+curTxt));
 if(sess&&Array.isArray(sess.history)&&sess.history.length){
  const sel=el('select');
  sess.history.forEach(h=>{
   const opt=el('option',null,h.sessionId.slice(0,8)+'… ('+(h.repo?'repo '+h.repo+', ':'')+(h.turnCount||0)+' lượt'+(h.lastTask?', '+h.lastTask:'')+')');
   opt.value=h.sessionId;if(sess.sessionId===h.sessionId)opt.selected=true;sel.append(opt);
  });
  const bUse=el('button','btn','Dùng phiên này');bUse.type='button';bUse.disabled=a.running;
  bUse.onclick=async()=>{try{await apiPost('/api/agent/use',{id:a.id,sessionId:sel.value})}catch(err){alert(err.message)}};
  const row=el('div','rowAct');row.append(sel,bUse);box.append(row);
 }
 if(a.cliTool){
  const ta=el('textarea');ta.rows=2;ta.placeholder='Lời nhắn gửi cho '+a.id+' (tuỳ chọn nếu đã có file to: '+a.id+')...';
  const chkLbl=el('label');chkLbl.style.fontSize='12px';const chk=document.createElement('input');chk.type='checkbox';chkLbl.append(chk,document.createTextNode(' Tạo phiên mới (--new)'));
  const stMsg=el('p','msgStatus');stMsg.hidden=true;
  const row=el('div','rowAct');
  const bWake=el('button','btn pri',a.running?'Đang chạy...':'Đánh thức');bWake.type='button';bWake.disabled=a.running;
  bWake.onclick=async()=>{stMsg.hidden=true;try{const r=await apiPost('/api/agent/wake',{id:a.id,msg:ta.value,newSession:chk.checked});ta.value='';chk.checked=false;stMsg.textContent='Đã đánh thức (session: '+((r.result&&r.result.sessionId)||'...')+')';stMsg.className='msgStatus ok';stMsg.hidden=false}catch(err){stMsg.textContent=err.message;stMsg.className='msgStatus err';stMsg.hidden=false}};
  const bNew=el('button','btn warn','Phiên mới');bNew.type='button';bNew.disabled=a.running;
  bNew.onclick=async()=>{stMsg.hidden=true;try{const r=await apiPost('/api/agent/new',{id:a.id});stMsg.textContent=r.msg;stMsg.className='msgStatus ok';stMsg.hidden=false}catch(err){stMsg.textContent=err.message;stMsg.className='msgStatus err';stMsg.hidden=false}};
  row.append(bWake,bNew);
  if(a.running){const bStop=el('button','btn bad','Dừng');bStop.type='button';bStop.onclick=async()=>{try{await apiPost('/api/agent/stop',{id:a.id})}catch(err){stMsg.textContent=err.message;stMsg.className='msgStatus err';stMsg.hidden=false}};row.append(bStop)}
  box.append(ta,chkLbl,row,stMsg);
 }else if(a.role==='master'){
  box.append(el('p','muted','Master này mở thủ công ở terminal (claude, agy hoặc opencode). Muốn điều khiển từ web, tạo hoặc sửa sang chế độ auto trong Quản lý Agent.'));
 }
 return box;
}
function showDetail(){
 const d=$('#detail');const a=S.agents.find(x=>x.id===openId);d.style.display='block';
 const isM=!!a&&a.role==='master';
 // làm mới 3 giây: dữ liệu không đổi, bạn đang bôi đen chữ hoặc đang gõ trong ô nhập thì giữ nguyên bảng.
 // Bảng của Master còn theo các tính năng Master phụ trách và theo phút (thẻ "Đã chờ bạn")
 const k=isM?masterDetailKey(a):JSON.stringify([openId,a||null]);
 if(k===KEY_DETAIL||selIn(d)||isEditingIn(d))return;
 KEY_DETAIL=k;
 // dựng lại bảng xoá nút Đóng hay tiêu đề đang giữ tiêu điểm: nhớ để trả lại, kẻo Tab phải đi lại từ đầu trang
 const ae=document.activeElement,refocus=d.contains(ae)?(ae.tagName==='BUTTON'?'button':'#detailTitle'):null;
 keepScroll(d,()=>{
  d.replaceChildren();
  // Thanh tiêu đề dính ở đầu khung (CSS position:sticky): khung dài cuộn xuống vẫn thấy tên agent và nút đóng
  const head=el('div','detailHead');
  const close=el('button','btn close','✕');close.type='button';close.setAttribute('aria-label','Đóng chi tiết');close.title='Đóng (Esc)';close.onclick=closeDetail;
  const h=el('h2',null,openId);h.id='detailTitle';h.tabIndex=-1;head.append(h,close);d.append(head);
  if(!a){d.append(el('p',null,'Agent này được nhắc trong file nhưng chưa có trong workflow/agents.txt, nên watch.sh không đánh thức được.'));return}
  d.append(el('p',null,a.role+' · '+((Object.hasOwn(MODE_NAME,a.mode)&&MODE_NAME[a.mode])||'đánh thức tay')+(a.note?' · '+a.note:'')));
  // Master: dòng .now nằm ở mục "Đang làm" của bảng riêng; chỉ ghi dòng chạy khi Master chạy ngầm hay tạm dừng
  if(!isM||a.running||a.paused)d.append(el('p',a.nowWait?'act':null,runLine(a)));
  if(isM)masterDetail(d,a);
  if(!isDemo())d.append(buildSessionBox(a));
  d.append(el('h2',null,'File đang chờ'));
  if(a.pending.length){const ul=el('ul');a.pending.forEach(p=>{const li=el('li');li.append(el('code',null,p));ul.append(li)});d.append(ul)}else d.append(el('p','muted','Không có.'));
  if(a.hist&&a.hist.length){d.append(el('h2',null,'Các lần chạy gần đây'));const ul=el('ul');
   a.hist.forEach(h=>{const li=el('li');li.append(el('code',null,(h.start||'').replace('T',' ')+' → '+((h.end||'').split('T')[1]||h.end)),document.createTextNode(' '+h.what));ul.append(li)});d.append(ul)}
  if(isM&&!a.lastLog)return; // Master là phiên chat: thường không có log của watch.sh, bỏ hẳn mục log
  d.append(el('h2',null,'Log gần nhất'));
  if(a.lastLog)d.append(el('p','muted',a.lastLog.name+(a.lastLog.mtime?' · '+new Date(a.lastLog.mtime).toLocaleString('vi-VN',{hour12:false}):'')),el('pre',null,a.lastLog.tail||'(trống)'));
  else d.append(el('p','muted','Chưa có log (agent subagent hoặc đánh thức tay, hoặc chưa được đánh thức lần nào).'));
 });
 if(refocus){const n=d.querySelector(refocus);if(n)n.focus({preventScroll:true})}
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
 if(Array.isArray(VIEW_BACK.dets))VIEW_BACK.dets.forEach(x=>{if(Array.isArray(x)&&typeof x[0]==='string')OPEN.set(x[0],x[1]===true)});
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
