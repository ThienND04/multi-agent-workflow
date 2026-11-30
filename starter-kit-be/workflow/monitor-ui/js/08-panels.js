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
// Một mục trong "Cần bạn" cho file to: owner
function ownerItem(o){
 const a=ownerAction(o),box=el('div','ask');
 box.append(el('p','act',o.feature+' · '+a.act),el('p',null,o.title||o.file),el('p','muted',a.how));
 if(a.say){const p=el('p','say');p.append(document.createTextNode('Nói với Master: '),el('code',null,a.say));box.append(p)}
 (o.sections||[]).forEach(x=>{const k=o.path+'#'+x.title,d=el('details');
  d.open=OPEN.has(k)?OPEN.get(k):/cách thử/i.test(x.title); // mặc định mở mục "Cách thử"; nhớ lựa chọn của bạn
  d.addEventListener('toggle',()=>OPEN.set(k,d.open));
  d.append(el('summary',null,x.title),el('pre',null,x.text||'(trống)'));box.append(d)});
 return box;
}
// Khu "Cần bạn": khớp với số trên huy hiệu và băng rôn (file to: owner + Master chờ bạn chưa có file), cộng bất thường
function renderNeed(){
 const anom=S.anomalies||[],paused=S.agents.filter(a=>a.paused),ow=ownerWaits();
 const has=S.owner.length>0||ow.extra.length>0||anom.length>0||paused.length>0;
 const nb=$('#needBox');nb.classList.toggle('on',has);
 nb.hidden=S.hasWorkflow&&!has; // không có gì thì ẩn hẳn, huy hiệu "0 CHỜ BẠN" đã nói đủ
 const need=$('#need'),k=JSON.stringify([S.hasWorkflow,S.owner,ow.extra,anom,paused.map(a=>a.id)]);
 if(k===KEY_NEED||selIn(need))return;
 KEY_NEED=k;
 keepScroll(need,()=>{
  need.replaceChildren();
  if(anom.length||paused.length){const box=el('div','ask');
   box.append(el('p','act','Bất thường ('+(anom.length+paused.length)+')'),el('p','muted','watch.sh phát hiện. Nói với Master: "Xử lý việc đang chờ", hoặc tự xem file.'));
   paused.forEach(a=>{const p=el('p',null,a.id+' đang tạm dừng vì bị đánh thức quá nhiều lần. Xem log, rồi chạy: ');p.append(el('code',null,'sh workflow/watch.sh --resume '+a.id));box.append(p)});
   anom.forEach(t=>box.append(el('p',null,'• '+t)));need.append(box)}
  if(!S.hasWorkflow){need.append(el('p','muted','Không thấy thư mục workflow/. Hãy chạy monitor tại thư mục dự án.'));return}
  S.owner.forEach(o=>need.append(ownerItem(o)));
  ow.extra.forEach(m=>{const box=el('div','ask');
   box.append(el('p','act',m.id+' · Master đang chờ bạn'),el('p',null,m.text),el('p','muted','Trả lời trong phiên chat của '+m.id+' ('+hm(m.at)+')'));
   need.append(box)});
 });
}
function renderFiles(){
 const files=$('#files'),k=JSON.stringify(S.features);
 if(k===KEY_FILES||selIn(files))return;
 KEY_FILES=k;
 files.replaceChildren();
 S.features.forEach(f=>{const d=el('details');const k='feat:'+f.dir;
  d.open=OPEN.get(k)===true; // giữ nguyên khung bạn đang mở
  d.addEventListener('toggle',()=>OPEN.set(k,d.open));
  const sm=el('summary');const sq=el('span','sq');sq.style.background=FEAT_COLOR.get(f.dir);sm.append(sq,f.id+' · '+f.title+' · '+stOf(f)+' ('+f.items.length+' file)'+homeNote(f));d.append(sm);
  const t=el('table');f.items.forEach(it=>{const tr=el('tr');const td=el('td');td.append(el('code',null,it.file));if(it.repo)td.append(el('span','repoTag',it.repo));tr.append(td,el('td',null,it.title),el('td',null,stOf(it)),el('td',null,'→ '+(it.to==='owner'?'bạn':it.to==='none'?'không ai':it.to)));t.append(tr)});d.append(t);files.append(d)});
 if(!S.features.length)files.append(el('p','muted','Chưa có.'));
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
 if(e.target&&e.target.id==='fScope'){SCOPE=e.target.value;try{localStorage.setItem('monitor.scope',SCOPE)}catch{}KEY_FILES='';KEY_NEED='';render()}
});
function render(){
 renderScope();
 applyScope();
 $('#proj').textContent='VĂN PHÒNG AGENT · '+S.project+(SCOPE?' · '+$('#fScope').selectedOptions[0].textContent:'');
 paintFeatures();
 renderBadges();
 banner();
 renderNeed();
 build();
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
function banner(){
 const b=$('#banner');
 // đang bôi đen lệnh trong băng rôn (để chép): giữ nguyên, lần làm mới sau sẽ vẽ lại
 if(selIn(b))return;
 // dựng lại băng rôn làm mất tiêu điểm trên "+N lượt khác": nhớ để trả lại
 const ae=document.activeElement,refocusSum=!!ae&&b.contains(ae)&&ae.tagName==='SUMMARY';
 b.replaceChildren();b.className='pix banner';
 const ms=S.masters||[],ow=ownerWaits(),act=S.features.filter(f=>f.status!=='done'&&f.status!=='delivered');
 const wl=watchLine(act.length>0||ms.length>0);
 const paused=S.agents.filter(a=>a.paused);
 const pausedLines=()=>paused.forEach(a=>b.append(el('p','small alert','⏸ '+a.id+' tạm dừng: sh workflow/watch.sh --resume '+a.id)));
 const turns=[];act.forEach(f=>f.items.forEach(it=>{if(it.to&&it.to!=='none'&&it.to!=='owner')turns.push({f,it})}));
 const run=S.agents.filter(a=>a.running);
 if(ow.total){
  b.classList.add('owner');b.append(el('p',null,'ĐANG CHỜ BẠN ('+ow.total+')'));
  S.owner.forEach(o=>{const a=ownerAction(o);b.append(el('p','small','▶ '+o.feature+' · '+a.act+(a.say?' → nói với Master: "'+a.say+'"':'')))});
  ow.extra.forEach(m=>b.append(el('p','small','▶ '+m.id+': '+m.text+' (trả lời trong phiên chat của '+m.id+')')));
  // Master chờ bạn về tính năng đã có file ở trên: hiện một dòng để biết, không đếm thêm
  ms.filter(m=>!m.waitOwner||ow.dup.includes(m)).forEach(m=>b.append(el('p','small',masterLine(m))));
  pausedLines();
  if(wl)b.append(el('p','small alert',wl));
  // bôi đen để chép lệnh thì không tính là bấm (không cuộn đi mất)
  b.setAttribute('role','button');b.tabIndex=0;b.onclick=()=>{if(!selIn(b))toNeed()};b.onkeydown=onActivate(toNeed);
  b.hidden=false;return}
 // băng rôn chỉ là nút khi bấm được (đỏ: tới mục Cần bạn); băng xanh chỉ để đọc. Chỉ gỡ ở đây, không gỡ rồi gắn lại mỗi
 // lần làm mới: gỡ tabindex thì trình duyệt bỏ tiêu điểm khỏi băng rôn, người dùng bàn phím bị đẩy về đầu trang
 b.removeAttribute('role');b.removeAttribute('tabindex');b.onclick=null;b.onkeydown=null;
 if(!turns.length&&!run.length&&!ms.length&&!wl&&!paused.length){b.hidden=true;return}
 b.classList.add('flow');
 b.append(el('p',null,run.length?'ĐANG CHẠY: '+run.map(a=>a.id+(a.sub?' ('+a.sub+', Master gọi)':'')).join(' · '):ms.length?'MASTER ĐANG LÀM':'KHÔNG AI ĐANG CHẠY'));
 ms.forEach(m=>b.append(el('p','small',masterLine(m))));
 const by={};turns.forEach(x=>{(by[x.it.to]=by[x.it.to]||[]).push(x.f.id+' '+x.it.file)});
 // Chỗ có vấn đề trước (không ai đánh thức được, rồi chờ đánh thức), agent đang chạy sau cùng
 const rank=a=>!a?0:a.running?2:1;
 const lines=Object.keys(by).map(id=>{const a=S.agents.find(z=>z.id===id);
  const how=!a?'không có trong agents.txt, không ai đánh thức được':a.running?'đang làm':a.mode==='subagent'?'chờ Master gọi':((Object.hasOwn(MODE_WAIT,a.mode)&&MODE_WAIT[a.mode])||'chờ đánh thức').toLowerCase();
  return{r:rank(a),t:'Lượt của '+id+' ('+how+'): '+by[id].join(', ')}}).sort((p,q)=>p.r-q.r);
 lines.slice(0,MAX_TURN_LINES).forEach(x=>b.append(el('p','small',x.t)));
 if(lines.length>MAX_TURN_LINES){const d=el('details','small');d.open=OPEN.get('banner:turns')===true;
  d.addEventListener('toggle',()=>OPEN.set('banner:turns',d.open));
  d.append(el('summary',null,'+'+(lines.length-MAX_TURN_LINES)+' lượt khác'));
  lines.slice(MAX_TURN_LINES).forEach(x=>d.append(el('p',null,x.t)));b.append(d)}
 pausedLines();
 if(wl)b.append(el('p','small alert',wl));
 b.hidden=false;
 if(refocusSum){const sm=b.querySelector('summary');if(sm)sm.focus({preventScroll:true})}
}
function closeDetail(){
 const id=openId,key=openKey;openId=null;openKey=null;KEY_DETAIL='';$('#detail').style.display='none';build();
 const g=findAg($('#office'),key,id);if(g)g.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openId)closeDetail()});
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
 if(data.state){S=data.state;KEY_MGR='';KEY_DETAIL='';render()}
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
 // làm mới 3 giây: dữ liệu không đổi, bạn đang bôi đen chữ hoặc đang gõ trong ô nhập thì giữ nguyên bảng
 const k=JSON.stringify([openId,a||null]);
 if(k===KEY_DETAIL||selIn(d)||isEditingIn(d))return;
 KEY_DETAIL=k;
 // dựng lại bảng xoá nút Đóng hay tiêu đề đang giữ tiêu điểm: nhớ để trả lại, kẻo Tab phải đi lại từ đầu trang
 const ae=document.activeElement,refocus=d.contains(ae)?(ae.tagName==='BUTTON'?'button':'#detailTitle'):null;
 keepScroll(d,()=>{
  d.replaceChildren();
  const close=el('button','btn','Đóng');close.setAttribute('aria-label','Đóng chi tiết');close.onclick=closeDetail;
  const h=el('h2',null,openId);h.id='detailTitle';h.tabIndex=-1;d.append(close,h);
  if(!a){d.append(el('p',null,'Agent này được nhắc trong file nhưng chưa có trong workflow/agents.txt, nên watch.sh không đánh thức được.'));return}
  d.append(el('p',null,a.role+' · '+((Object.hasOwn(MODE_NAME,a.mode)&&MODE_NAME[a.mode])||'đánh thức tay')+(a.note?' · '+a.note:'')),el('p',a.nowWait?'act':null,runLine(a)));
  if(!DEMO)d.append(buildSessionBox(a));
  d.append(el('h2',null,'File đang chờ'));
  if(a.pending.length){const ul=el('ul');a.pending.forEach(p=>{const li=el('li');li.append(el('code',null,p));ul.append(li)});d.append(ul)}else d.append(el('p','muted','Không có.'));
  if(a.hist&&a.hist.length){d.append(el('h2',null,'Các lần chạy gần đây'));const ul=el('ul');
   a.hist.forEach(h=>{const li=el('li');li.append(el('code',null,(h.start||'').replace('T',' ')+' → '+((h.end||'').split('T')[1]||h.end)),document.createTextNode(' '+h.what));ul.append(li)});d.append(ul)}
  d.append(el('h2',null,'Log gần nhất'));
  if(a.lastLog)d.append(el('p','muted',a.lastLog.name+(a.lastLog.mtime?' · '+new Date(a.lastLog.mtime).toLocaleString('vi-VN',{hour12:false}):'')),el('pre',null,a.lastLog.tail||'(trống)'));
  else d.append(el('p','muted',a.role==='master'?'Master chạy trong phiên chat, không có log của watch.sh.':'Chưa có log (agent subagent hoặc đánh thức tay, hoặc chưa được đánh thức lần nào).'));
 });
 if(refocus){const n=d.querySelector(refocus);if(n)n.focus({preventScroll:true})}
}
// Mất kết nối hay máy chủ lỗi: làm xám cả trang (trừ dòng trên cùng) và đổi tiêu đề tab, để không tưởng số liệu cũ là mới.
// Máy chủ treo (monitor bị Ctrl+Z, máy ngủ) không trả lời cũng không báo lỗi: quá POLL_TIMEOUT_MS thì coi là mất kết nối,
// và không gửi yêu cầu mới khi yêu cầu trước chưa xong (kẻo chồng chất)
const POLL_TIMEOUT_MS=5000;
let lastOk=null,polling=false;
async function poll(){
 if(polling)return;
 polling=true;
 const c=$('#bConn');
 try{
  const r=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout&&AbortSignal.timeout(POLL_TIMEOUT_MS)});
  if(!r.ok)throw new Error('LỖI MÁY CHỦ '+r.status+': '+(await r.text()).slice(0,120));
  S=await r.json();lastOk=Date.now();
 }catch(e){
  const server=/^LỖI MÁY CHỦ/.test(e.message);
  c.textContent=(server?'LỖI MÁY CHỦ':'MẤT KẾT NỐI')+(lastOk?' · số liệu lúc '+hms(lastOk):'');
  c.className='badge off';c.title=e.message;
  document.body.classList.add('stale');
  document.title='⚠ '+(server?'Lỗi máy chủ':'Mất kết nối')+' · Văn phòng agent';
  return;
 }finally{polling=false}
 c.textContent='CẬP NHẬT '+hms(lastOk);c.className='badge';c.title='';
 document.body.classList.remove('stale');
 // vẽ ngoài try: lỗi của trang hiện ra console với đủ vết, không bị báo nhầm thành "MẤT KẾT NỐI"
 render();
}
poll();setInterval(poll,3000);
