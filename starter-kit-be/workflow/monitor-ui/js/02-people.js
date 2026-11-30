/* ---------- nhân vật: bộ máy dựng sprite điểm ảnh từ lưới chữ ----------
 Mỗi người ghép từ các lớp lưới (đầu, tóc, mặt, áo, tay, chân, đồ cầm tay); mỗi chữ là một ô FIG_PX×FIG_PX, '.' là trong suốt.
 Nhân vật dùng điểm ảnh nhỏ bằng nửa đồ đạc (FIG_PX = PX/2): cùng khuôn khổ cũ (rộng 24, cao 38 đơn vị) nhưng đủ chi tiết
 cho tỉ lệ người cân đối, mắt có lòng trắng, lông mày, cổ, vai, bàn tay, giày.
 Khung chung (đơn vị ô): lưới rộng 24 ô, giữa người ở mép trái cột 12; hàng 0 là đỉnh đầu (y), đế giày ở hàng 37 (chạm y+38).
 Dáng người (BUILDS) đổi bề rộng thân (8/10/12 ô) và độ cao (đầu, thân dời xuống dy hàng, chân ngắn đi tương ứng).
 Dữ liệu kiểu tóc, mũ, râu ở 02-style-hair.js; trang phục ở 02-style-wear.js (nạp sau file này, chỉ dùng lúc vẽ).
 Chữ → màu qua bảng riêng của từng người (pplPal). Viền tự sinh ở ô trống quanh người, màu là tông rất tối của chính vùng
 nó ôm (không đen kịt). */

// Bảng màu người (ngoài PAL vì da, tóc, quần cần nhiều tông; lý do ghi trong skill pixel-ui)
const SKIN=['#fbe0c4','#f5cfa6','#e8b585','#c98d5e','#9c6b45','#6e4a30'];
const PANTS=['#3a3f5c','#4a3b2a','#2f4a5a','#3b3b3b','#3f5a8a','#5a3a5a','#7a6a4a'];
const SHOES=['#2b2118','#5a3420','#3a3f5c','#f4efe6','#a33a2a'];
const ACCENT=['#3f7ee0','#d64545','#4fa35a','#f2c14e','#9a5fd6','#e07a1f'];
// màu phụ của người: áo khoác, quần yếm, áo gi-lê… (màu chính của áo luôn là màu tính năng)
const SECOND=['#3f5a8a','#7a4a2c','#a89060','#3b3b45','#5a6a3a','#e8dcc0','#2f3a5c','#8a3a3a'];
const GREY_HAIR=['#d8d4cc','#b9b6b0','#e9e6df'];
const IRIS=['#5a3420','#2f5f8a','#3f6a3a','#6a3a6a','#2b2b3a']; // màu tròng mắt (hàng dưới của mắt nữ)
// Dáng người: w bề rộng thân (ô), dy dời đầu và thân xuống (âm: người cao, chân dài hơn), grey: tóc bạc (người có tuổi)
const BUILDS={normal:{w:10,dy:0},slim:{w:8,dy:0},stocky:{w:12,dy:0},tall:{w:10,dy:-2},short:{w:10,dy:3},
 petite:{w:8,dy:2},big:{w:12,dy:-1},elder:{w:10,dy:1,grey:true}};
const BUILD_POOL=['normal','normal','normal','slim','stocky','tall','short','petite','big','elder'];
const BUILD_POOL_F=['normal','normal','slim','petite','petite','short','tall','elder']; // nữ: nhỏ nhắn, mảnh nhiều hơn (dễ thương)
const FIG_PX=PX/2, FIG_W=24, FIG_HALF=FIG_W/2; // cỡ một ô của nhân vật; bề rộng lưới người (ô)
const SELOUT='#140c0a', SELOUT_K=.68; // viền: trộn màu vùng bên trong với gần đen
const HAT_ODDS=5, BEARD_ODDS=3; // 1/5 người đội mũ, 1/3 nam để râu
const ELDER_BEARD='elder'; // râu dài chấm ngực: chỉ người có tuổi (dáng grey)

// Băm trộn bit: các đặc điểm (giới, tóc, da…) độc lập nhau dù cùng một ID
const mixH=x=>{x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;return x>>>0};
const mixC=(a,b,t)=>{const n=h=>parseInt(h.slice(1),16),A=n(a),B=n(b),f=s=>Math.round(((A>>s)&255)*(1-t)+((B>>s)&255)*t);
 return '#'+[16,8,0].map(s=>f(s).toString(16).padStart(2,'0')).join('')};
const pick=(arr,n)=>arr[n%arr.length];

// Ngoại hình cố định theo ID: nam/nữ, dáng, kiểu tóc, màu tóc, da, quần hay váy, giày, mũ, râu, phụ kiện
function look(id){
 const h=k=>mixH((hashN(id)+Math.imul(k,0x9e3779b9))>>>0),fem=h(1)%2===0,style=pick(fem?HAIR_F:HAIR_M,h(2));
 const build=pick(fem?BUILD_POOL_F:BUILD_POOL,h(15)),grey=BUILDS[build].grey,hats=Object.keys(HATS).filter(k=>!(HATS[k].no||[]).includes(style));
 return{key:id,fem,style,build,hair:grey?pick(GREY_HAIR,h(3)):pick(HAIR,h(3)),skin:pick(SKIN,h(4)),pants:pick(PANTS,h(5)),
  shoe:pick(SHOES,h(6)),acc:pick(ACCENT,h(7)),second:pick(SECOND,h(16)),iris:pick(IRIS,h(19)),skirt:fem&&h(8)%5<2,glasses:h(9)%(grey?2:fem?6:4)===0,
  beard:fem||h(10)%BEARD_ODDS?'':pick(BEARD_POOL.filter(b=>grey||b!==ELDER_BEARD),h(17)),earring:fem&&h(11)%5<2,clip:fem&&!BIG_HAIR.includes(style)&&h(12)%4===0,
  hat:hats.length&&h(13)%HAT_ODDS===0?pick(hats,h(18)):'',variant:h(14)};
}
// Ngoại hình viết tay (bàn của bạn, quản đốc) chỉ cần nêu phần khác mặc định
const fullLook=L=>Object.assign({key:'',fem:false,style:'short',build:'normal',hair:HAIR[0],skin:SKIN[1],pants:PANTS[0],shoe:SHOES[0],
 acc:ACCENT[0],second:SECOND[0],iris:IRIS[0],skirt:false,glasses:false,beard:'',earring:false,clip:false,hat:'',variant:0},L);
const OWNER_LOOK={key:'owner',style:'short',hair:'#2d2d3a',skin:'#f5cfa6',glasses:true,shoe:'#2b2118'};

// Trang phục theo vai (WEAR_BY_ROLE ở 02-style-wear.js); màu chính luôn là màu tính năng, trừ áo trắng (blouse) và áo cố định màu
// Áo khai báo who:'f' hay 'm' (váy liền…) chỉ dành cho người hợp; vai không có kiểu nào hợp thì dùng cả danh sách
function outfitOf(role,color,L){
 const all=WEAR_BY_ROLE[role]||WEAR_BY_ROLE.coder,fit=all.filter(k=>!WEAR[k].who||WEAR[k].who===(L.fem?'f':'m'));
 const kind=pick(fit.length?fit:all,L.variant),def=WEAR[kind];
 return{kind,def,c:def.fixed||(def.white?'#f2efe8':color),i:def.fixed||color};
}
function pplPal(L,o){
 const sk=L.skin,pl=L.skirt?sk:L.pants;
 return{s:sk,S:tint(sk,-.16),v:tint(sk,.3),k:mixC(sk,'#e0606a',L.fem?.42:.3),e:'#1a1218',w:'#ffffff',A:L.iris,m:tint(sk,-.34),r:'#d0606a',
  h:L.hair,H:tint(L.hair,-.28),j:tint(L.hair,.3),K:tint(L.hair,-.5),
  c:o.c,C:tint(o.c,-.2),d:tint(o.c,.22),D:tint(o.c,-.38),i:o.i,I:tint(o.i,-.22),o:L.second,G:tint(L.second,-.24),J:tint(L.second,.22),
  x:'#f6f3ec',X:'#cfc8bb',M:'#9aa3b5',t:'#d64545',T:'#a83232',
  p:L.pants,P:tint(L.pants,-.25),l:pl,L:tint(pl,-.2),b:L.shoe,B:tint(L.shoe,.3),O:'#1d1612',
  // gọng kính nữ màu hồng đất: gọng đen dày đè lên mắt to trông như đeo mặt nạ
  z:'#bfe3f5',u:'#d5d9e1',n:'#7a4a22',q:L.acc,Q:tint(L.acc,-.25),g:L.fem?'#a8606a':'#3b3340',y:'#2d2d3a',Y:'#4a4a5a',
  R:'#d64545',a:'#f2c14e',f:'#e86a8a',Z:'#3b2a20','1':'#2a3040','2':'#1a1d26','3':'#f2c14e'};
}

/* ----- dựng hàng lưới: ctr căn giữa (chiều rộng chẵn), at đặt từ cột pad (dùng cả ở 02-style-*.js) ----- */
const ctr=s=>{const p=(FIG_W-s.length)/2;return '.'.repeat(p)+s+'.'.repeat(p)};
const at=(pad,s)=>'.'.repeat(pad)+s+'.'.repeat(Math.max(0,FIG_W-pad-s.length));
const rep=(n,r)=>Array(n).fill(r);
const T6=s=>at(6,s), T7=s=>at(7,s); // thân viết ở bề rộng 12 ô (cột 6-17); hàng vai 10 ô (cột 7-16)
const edges=r=>{const a=r.search(/[^.]/);return a<0?null:[a,r.replace(/\.+$/,'').length-1]};

/* ----- đầu, mặt (lưới cả người, hàng 0 là đỉnh đầu) ----- */
const HEAD_GRID=['','',ctr('ssssssss'),ctr('ssssssssss'),...rep(3,ctr('sssssssssssS')),...rep(3,ctr('ssssssssssssSS')),
 ctr('sssssssssssS'),ctr('sssssssssS'),ctr('sssssssS'),ctr('ssssSS'),ctr('SSSS')]; // cằm thon dần (hàng 10-13), cổ hàng 14
const EAR_ROWS=[7,8,9], EAR_COLS=[5,18];
const EYES_M=['','','','','','','','',ctr('we....ew'),ctr('.e....e.')];
// mắt nữ to hơn (2×3) cho dễ thương: mi trên cong ra ngoài (hàng 8), đốm sáng góc trên trái (hàng 9), tròng màu A (hàng 10)
const EYES_F=['','','','','','','','',ctr('eee....eee'),ctr('.we....we.'),ctr('.AA....AA.')];
const FACE_M=['','','','','','','',ctr('KK....KK'),'','',at(12,'S'),ctr('k......k'),ctr('mm')];
// mặt nữ: lông mày mảnh, không vẽ mũi (mặt mềm hơn), má hồng 2 ô ngay dưới mắt, môi nhỏ
const FACE_F=['','','','','','','',ctr('.H......H.'),'','','',ctr('kk......kk'),ctr('rr')];
// tai nghe Master: quai kim loại sáng (quai tối thì trông như mũ bảo hiểm), hai chụp tai tối, cần mic tới miệng
const ACC_HEADSET_B=[ctr('MMMMMMMM'),ctr('MM........MM'),ctr('M............M'),...rep(3,ctr('M..............M')),
 ctr('yy..............yy'),...rep(3,ctr('yY..............Yy')),ctr('yy..............yy')];
const ACC_HEADSET_F=ACC_HEADSET_B.concat([at(18,'y'),at(17,'y'),at(15,'Ry')]);
const isEar=(r,c)=>EAR_ROWS.includes(r)&&EAR_COLS.includes(c);
// Tóc nhìn từ sau: vẽ hẳn (HAIR_BACK_OWN) hoặc suy ra từ tóc nhìn thẳng: tô kín sọ, tóc dài (HAIR_CURTAIN) phủ kín lưng;
// kiểu lệch một bên (HAIR_BACK_TAIL: đuôi ngựa, bím) bỏ phần lệch (hàng ≥ 7, cột ≥ 19) rồi thêm đuôi ở giữa gáy
function hairBack(style){
 if(HAIR_BACK_OWN[style])return HAIR_BACK_OWN[style];
 const own=HAIR_BACK_TAIL[style];
 const out=(HAIR_FRONT[style]||[]).map((r,i)=>own&&i>=7?'':r).map(r=>(own?r.slice(0,19):r).padEnd(FIG_W,'.'));
 while(out.length<HEAD_GRID.length)out.push('.'.repeat(FIG_W));
 const curtain=HAIR_CURTAIN.includes(style);
 HEAD_GRID.forEach((row,r)=>{if(r<2||r>13)return;let last=-1;
  for(let c=0;c<row.length;c++)if(row[c]!=='.'&&!isEar(r,c))last=c;
  // hai cột phải và hai hàng gáy tối một bậc; tóc dài thì gáy không tối (phần rủ xuống lưng nối liền)
  out[r]=out[r].split('').map((ch,c)=>ch!=='.'||!row[c]||row[c]==='.'||isEar(r,c)?ch:c>=last-1||(r>=12&&!curtain)?'H':'h').join('')});
 // tóc dài: từ dưới tai trở xuống tô kín giữa hai mép tóc (cằm thon để lại khe giữa tóc và sọ, nhìn từ sau thành lỗ thủng)
 if(curtain)for(let r=EAR_ROWS[EAR_ROWS.length-1]+1;r<out.length;r++){const e=edges(out[r]);
  if(e)out[r]=out[r].slice(0,e[0])+out[r].slice(e[0],e[1]+1).replace(/\./g,'h')+out[r].slice(e[1]+1)}
 return own?gridOver(out,own):out;
}

/* ----- thân theo dáng người ----- */
// Thu một hàng hẹp đi 1 ô mỗi bên, giữ hai mép (d sáng trái, C tối phải): bỏ cột thứ hai từ mỗi mép
const narrow=r=>{const e=edges(r);if(!e)return r;const s=r.slice(e[0],e[1]+1);
 return s.length<4?r:at(e[0]+1,s[0]+s.slice(2,s.length-2)+s[s.length-1])};
const widen=r=>{const e=edges(r);return e?r.slice(0,e[0]-1)+r[e[0]]+r.slice(e[0],e[1]+1)+r[e[1]]+r.slice(e[1]+2):r};
const shrinkTo=(rows,w)=>rows.map(r=>{for(let k=12;k>w;k-=2)r=narrow(r);return r});
// Eo: ba hàng trên thắt lưng hẹp thêm 1 ô mỗi bên, tay tách khỏi người ở đó; áo suông (blouse, áo khoác dài) thì không
const WAIST_FROM=7, WAIST_TO=9;
const torsoStand=(rows,w,straight)=>shrinkTo(rows,w).map((r,i)=>!straight&&i>=WAIST_FROM&&i<=WAIST_TO?narrow(r):r);
// Lưng người ngồi: rộng thêm 1 ô mỗi bên, kéo dài thân (16 hàng); phần dưới khuất sau ghế
function torsoSit(rows,w){const b=shrinkTo(rows,w),out=b.slice(0,9);while(out.length<16)out.push(b[8]);return out.map(widen)}
// Khung theo dáng: thân ở cột l..r, dy dời xuống
function frameOf(L){const b=BUILDS[L.build]||BUILDS.normal,l=(FIG_W-b.w)/2;return{w:b.w,dy:b.dy,l,r:l+b.w-1}}
// Tay áo khác màu thân (áo khoác màu phụ, áo gi-lê để lộ tay áo sơ mi trắng): đổi chữ c C d của tay
const SLEEVE_MAP={o:{c:'o',C:'G',d:'J'},x:{c:'x',C:'X',d:'x'}};
const sleeveOf=(g,sl)=>sl&&SLEEVE_MAP[sl]?g.map(r=>r.replace(/[cCd]/g,ch=>SLEEVE_MAP[sl][ch])):g;
// tay thõng: 3 ô ôm sát thân, vai tròn (hàng đầu khuyết góc ngoài), bàn tay 3 hàng cuối
const armL=f=>[at(f.l-2,'cC'),...rep(7,at(f.l-3,'dcC')),at(f.l-3,'CCC'),at(f.l-3,'ssS'),at(f.l-3,'ssS'),at(f.l-2,'S')];
const armR=f=>[at(f.r+1,'cC'),...rep(7,at(f.r+1,'cCC')),at(f.r+1,'CCC'),at(f.r+1,'ssS'),at(f.r+1,'ssS'),at(f.r+2,'S')];
// giơ hai tay reo mừng: chéo từ vai ra ngoài, bàn tay trên cao
const armUpL=f=>[...rep(2,at(f.l-5,'ssS')),at(f.l-5,'CCC'),...rep(2,at(f.l-5,'dcC')),...rep(3,at(f.l-4,'dcC')),...rep(5,at(f.l-3,'dcC'))];
const armUpR=f=>[...rep(2,at(f.r+3,'ssS')),at(f.r+3,'CCC'),...rep(2,at(f.r+3,'cCC')),...rep(3,at(f.r+2,'cCC')),...rep(5,at(f.r+1,'cCC'))];
const armRaiseR=f=>[...rep(2,at(f.r+1,'ssS')),at(f.r+1,'CCC'),...rep(10,at(f.r+1,'cCC'))]; // giơ thẳng (tờ giấy), từ hàng 3
// người ngồi quay lưng: hai tay vươn lên bàn phím (từ hàng 4); giơ tay hỏi: tay phải thẳng lên từ hàng -8, vẫn nối vai
const sitArmL=f=>[...rep(2,at(f.l-4,'ssS')),at(f.l-4,'CCC'),...rep(10,at(f.l-4,'dcC'))];
const sitArmR=(f,n)=>[...rep(2,at(f.r+2,'ssS')),at(f.r+2,'CCC'),...rep(n,at(f.r+2,'cCC'))];
// hai chân sát nhau dưới thân (mỗi chân nửa bề rộng thân), cách một nét viền; giày nhô ra ngoài 1 ô; chân dài 8-dy hàng
function legsOf(f){const lw=f.w/2,n=8-f.dy,a=f.l,b=f.l+lw,run=(ch,k)=>ch.repeat(k);
 return[[...rep(n,at(a,run('l',lw-1)+'L')),at(a,run('L',lw)),at(a,run('b',lw-1)+'B'),at(a-1,'bB'+run('b',lw-1)),at(a-1,run('O',lw+1))],
  [...rep(n,at(b,run('l',lw-1)+'L')),at(b,run('L',lw)),at(b,run('b',lw-1)+'B'),at(b,run('b',lw-1)+'Bb'),at(b,run('O',lw+1))]]}
const skirtOf=f=>{const w=f.w,run=(ch,k)=>ch.repeat(k);
 return[at(f.l,run('p',w-1)+'P'),at(f.l,run('p',w-1)+'P'),at(f.l-1,run('p',w+1)+'P'),at(f.l-2,'pPpp'.repeat(w/2+1).slice(0,w+3)+'P'),at(f.l-2,run('P',w+4))]};
// ngồi nhìn thẳng (sofa, ghế lười): đùi chĩa ra trước, cẳng chân thõng
function sitLegsOf(f){const w=f.w,half=w/2,run=(ch,k)=>ch.repeat(k),shin=Math.max(1,4-f.dy);
 return[...rep(3,at(f.l,(run('p',half-1)+'P').repeat(2))),at(f.l,run('P',w)),...rep(shin,at(f.l,(run('l',half-1)+'L').repeat(2))),
  at(f.l,(run('b',half-1)+'B').repeat(2)),at(f.l,run('O',w))]}
const PROP_PAPER=['xxxxxxxxX','xMMMMMxxX','xxxxxxxxX','xMMMMxxxX','xxxxxxxxX','xRRRxxxxX','xxxxxxxxX','XXXXXXXXX'];
const PROP_CUP=['zzzz.','xxxXx','xxxX.','xxxXx','xxxX.','XXXX.'];
const PROP_LENS=['.uuuu.','uzzzwu','uzzzzu','uzzzzu','.uuuu.','.n....','.n....','n.....','n.....','n.....'];
const PROP_BOOK=['wxxxxxXXxxxxxX','wxMMMxXXxMMMxX','wxxxxxXXxxxxxX','wxMMxxXXxMMxxX','qqqqqqqqqqqqqq'];

/* ----- dựng hình ----- */
// Đè lớp: ô khác '.' (và có mặt) của lớp sau thay ô của lớp trước
function gridOver(base,...tops){const out=base.slice();
 tops.forEach(top=>top.forEach((row,r)=>{const b=out[r]||'';let s='';
  for(let c=0;c<Math.max(b.length,row.length);c++){const t=row[c];s+=t&&t!=='.'?t:(b[c]||'.')}out[r]=s}));
 return out}
const DIRS=[[0,-1],[-1,0],[1,0],[0,1]];
// Vẽ các phần (theo thứ tự, phần sau đè phần trước) thành path: mỗi màu một path; phần cùng lớp CSS liền nhau gộp một <g>.
// Viền: ô trống kề cạnh. Phần đứng yên không tính ô của phần cử động (tay, chân, cốc…), nên dưới tay vẫn có viền thân,
// lúc tay nhấc lên không hở; phần cử động tính mọi phần đứng yên và chính nhóm của nó, nên không có viền giữa tay và thân.
// Dùng chung cho chó, mèo, chuột (04-pets.js).
function spriteSvg(parts,pal){
 const tagOf=p=>(p.cls||'')+'|'+(p.tf||''),cells=new Map();
 parts.forEach(p=>p.g.forEach((row,r)=>{for(let c=0;c<row.length;c++)if(row[c]!=='.')cells.set((c+(p.dc||0))+','+(r+p.dr),tagOf(p))}));
 const seg=(X,Y,n)=>'M'+X*FIG_PX+' '+Y*FIG_PX+'h'+n*FIG_PX+'v'+FIG_PX+'h'+(-n*FIG_PX)+'z';
 const runs=(byRow,emit)=>Object.entries(byRow).forEach(([Y,xs])=>{xs.sort((a,b)=>a-b);
  for(let i=0;i<xs.length;){let n=1;while(xs[i+n]===xs[i]+n)n++;emit(seg(xs[i],+Y,n));i+=n}});
 const draw=p=>{const tag=tagOf(p),still=tag==='|',fill={},edge={};
  const solid=k=>{const t=cells.get(k);return t!==undefined&&(t==='|'||(!still&&t===tag))};
  p.g.forEach((row,r)=>{const Y=r+p.dr;
   for(let c=0;c<row.length;c++){const ch=row[c];if(ch==='.')continue;const X=c+(p.dc||0),col=pal[ch]||ch;
    ((fill[col]=fill[col]||{})[Y]=fill[col][Y]||[]).push(X);
    DIRS.forEach(([a,b])=>{const k=(X+a)+','+(Y+b);if(!solid(k)&&!edge[k])edge[k]=col})}});
  const out={};Object.entries(edge).forEach(([k,col])=>{const [X,Y]=k.split(',').map(Number),oc=mixC(col,SELOUT,SELOUT_K);
   ((out[oc]=out[oc]||{})[Y]=out[oc][Y]||[]).push(X)});
  let s='';
  Object.entries(out).forEach(([oc,byRow])=>{let d='';runs(byRow,x=>{d+=x});s+='<path d="'+d+'" fill="'+oc+'"/>'});
  Object.entries(fill).forEach(([col,byRow])=>{let d='';runs(byRow,x=>{d+=x});s+='<path d="'+d+'" fill="'+col+'"/>'});
  return s};
 let s='',open='';
 parts.forEach(p=>{const tag=(p.cls?' class="'+p.cls+'"':'')+(p.tf?' transform="'+p.tf+'"':'');
  if(tag!==open){if(open)s+='</g>';if(tag)s+='<g'+tag+'>';open=tag}
  s+=draw(p)});
 return s+(open?'</g>':'');
}
const fpart=(g,dr,cls,tf,dc)=>({g,dr,cls,tf,dc});
// Đầu nhìn thẳng: da, mặt, râu, tóc, phụ kiện (kính sau tóc, mũ, tai nghe sau cùng); mắt là lớp riêng (chớp mắt)
function headFront(L,role,dy){
 const hair=HAIR_FRONT[L.style]||HAIR_FRONT.short,hat=HATS[L.hat];
 const g=gridOver(HEAD_GRID,L.style==='bald'?BALD_SHINE:[],L.fem?FACE_F:FACE_M,BEARDS[L.beard]||[],hair,L.earring?ACC_EARRING:[],
  L.clip?ACC_CLIP:[],L.glasses||role==='reviewer'?ACC_GLASSES:[],hat?hat.f:[],role==='master'?ACC_HEADSET_F:[]);
 return [fpart(g,dy),fpart(L.fem?EYES_F:EYES_M,dy,'eyes')];
}
const headBack=(L,role,dy)=>{const hat=HATS[L.hat];
 return fpart(gridOver(HEAD_GRID,hairBack(L.style),hat?hat.b||hat.f:[],role==='master'?ACC_HEADSET_B:[]),dy)};
// Thân dưới đứng: hai chân (lớp legL/legR cho bước đi), váy phủ lên (áo dài thì che váy)
function legsStand(L,o,f){
 const [lg,rg]=legsOf(f),ps=[fpart(lg,26+f.dy,'legL'),fpart(rg,26+f.dy,'legR')];
 if(L.skirt&&!o.def.long)ps.push(fpart(skirtOf(f),25+f.dy));
 return ps;
}
// Bộ nhớ hình đã dựng (theo người, vai, màu, dáng): hoạt hình vui vẽ lại khi đổi dáng, không dựng lại lưới
const SPRITE_MEMO=new Map(), SPRITE_MEMO_MAX=400;
function memoSprite(key,make){
 if(SPRITE_MEMO.has(key))return SPRITE_MEMO.get(key);
 if(SPRITE_MEMO.size>=SPRITE_MEMO_MAX)SPRITE_MEMO.clear();
 const s=make();SPRITE_MEMO.set(key,s);return s;
}
// Đặt hình (gốc lưới) vào cảnh: lớp CSS hoạt hình nằm bên trong, không đụng transform này
const figAt=(cx,y,inner)=>'<g transform="translate('+(px(cx)-FIG_HALF*FIG_PX)+' '+px(y)+')">'+inner+'</g>';
const memoKey=(L,role,color,what)=>(L.key||JSON.stringify(L))+'|'+role+'|'+color+'|'+what;
// Chuẩn bị chung: ngoại hình đủ trường, trang phục, khung dáng người, bảng màu
function figSetup(L0,role,color){const L=fullLook(L0),o=outfitOf(role,color,L);return{L,o,f:frameOf(L),pal:pplPal(L,o)}}

// Người ngồi quay lưng lại, nhìn vào màn hình. y: đỉnh đầu.
// pose: type (gõ phím), wait (gõ ngón tay chờ), idle (gật gù), hand (giơ tay hỏi), stretch (vươn vai, hoạt hình vui)
function sitBack(cx,y,L0,role,color,pose){
 const {L,o,f,pal}=figSetup(L0,role,color),sl=g=>sleeveOf(g,o.def.sleeve);
 const inner=memoSprite(memoKey(L,role,color,'sit/'+pose),()=>{
  const ps=[];
  if(pose==='stretch')ps.push(fpart(sl(armUpL(f)),4+f.dy,'armL'),fpart(sl(armUpR(f)),4+f.dy,'armR'));
  else{ps.push(fpart(sl(sitArmL(f)),4+f.dy,'armL'));if(pose!=='hand')ps.push(fpart(sl(sitArmR(f,10)),4+f.dy,'armR'))}
  ps.push(fpart(torsoSit(o.def.b,f.w),14+f.dy),headBack(L,role,f.dy));
  if(pose==='hand')ps.push(fpart(sl(sitArmR(f,20)),-8+f.dy,'armR'));
  return spriteSvg(ps,pal)});
 return figAt(cx,y,'<g class="sit '+pose+'">'+inner+'</g>');
}
// Người đứng nhìn thẳng. hold: cup (cốc nước), paper (giơ tờ giấy), lens (kính lúp) hoặc rỗng.
// Hoạt hình vui thêm: cheer (giơ hai tay reo mừng), book (cầm sách đọc), sit (ngồi nhìn thẳng: sofa, ghế lười)
function standFront(cx,y,L0,role,color,hold){
 const {L,o,f,pal}=figSetup(L0,role,color),sl=g=>sleeveOf(g,o.def.sleeve),dy=f.dy;
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'front/'+hold),()=>{
  const ps=hold==='sit'?[]:legsStand(L,o,f);
  ps.push(fpart(torsoStand(o.def.f,f.w,o.def.straight),15+dy));
  if(hold==='sit')ps.push(fpart(sitLegsOf(f),25+dy));
  if(hold==='book')ps.push(fpart(PROP_BOOK,22+dy,'','',5));
  if(hold==='cheer')ps.push(fpart(sl(armUpL(f)),4+dy),fpart(sl(armUpR(f)),4+dy));
  else{ps.push(fpart(sl(armL(f)),16+dy));
   if(hold==='paper')ps.push(fpart(PROP_PAPER,-5+dy,'wave','',f.r-2),fpart(sl(armRaiseR(f)),3+dy,'wave'));
   else if(hold==='cup')ps.push(fpart(PROP_CUP,22+dy,'sip','',f.r+2),fpart(sl(armR(f)),16+dy,'sip'));
   else if(hold==='lens')ps.push(fpart(PROP_LENS,15+dy,'','',f.r+3),fpart(sl(armR(f)),16+dy));
   else ps.push(fpart(sl(armR(f)),16+dy))}
  ps.push(...headFront(L,role,dy));
  return spriteSvg(ps,pal)}));
}
// Người đứng quay lưng (ngắm cửa sổ, pha cà phê, mua nước…): cùng khung với standFront
function standBack(cx,y,L0,role,color){
 const {L,o,f,pal}=figSetup(L0,role,color),sl=g=>sleeveOf(g,o.def.sleeve);
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'back'),()=>spriteSvg(legsStand(L,o,f).concat([
  fpart(torsoStand(o.def.b,f.w,o.def.straight),15+f.dy),fpart(sl(armL(f)),16+f.dy),fpart(sl(armR(f)),16+f.dy),headBack(L,role,f.dy)]),pal)));
}
// Quản đốc (06-foreman.js): cả người là sprite; tay phải theo dáng, roi và tiếng còi vẽ thêm bằng nét ở 06-foreman.js.
// Mũ thấp (đỉnh y-2): cả người cao 40, lọt dải sàn dưới tường và kênh giữa hai hàng khối. Dáng thường (thân cột 7-16)
const FOREMAN_LOOK={key:'foreman',style:'short',hair:'#4a2e1c',skin:'#e8b585',shoe:'#1d1612',pants:'#2b2b33'};
const FM_CAP=[ctr('1111331111'),ctr('11111111111111'),ctr('22222222222222'),at(6,'2222222222222222')]; // kê-pi, hàng -2..1
const FM_FACE=['','','','','','',ctr('K......K'),ctr('.KK..KK.'),'','',at(12,'S'),ctr('hhhhhhhh')]; // lông mày nghiêm, ria rậm
const FM_EYES=['','','','','','','','',at(9,'we...we'),at(10,'e....e')]; // mắt liếc sang phải
const FM_ARM_FWD=[at(17,'cCcccccsS'),at(17,'CCCCCCCsS')]; // quất roi: tay duỗi ngang ra trước (hàng 16-17)
const FM_ARM_WHISTLE=[at(13,'ssSuu'),at(13,'ssSuu'),at(15,'cCC'),at(16,'cCC'),...rep(6,at(17,'cCC'))]; // tay đưa còi lên miệng (hàng 11-20)
function foremanBody(pose){
 const {L,o,f,pal}=figSetup(FOREMAN_LOOK,'foreman','');
 return figAt(0,0,memoSprite('foreman|'+pose,()=>{
  const torso=pose==='whistle'?o.def.f.map(r=>r.replace(/R/g,'c').replace(/uu/,'cc')):o.def.f;
  const arm=pose==='raise'?fpart(armRaiseR(f),3):pose==='crack'?fpart(FM_ARM_FWD,16):pose==='whistle'?fpart(FM_ARM_WHISTLE,11):fpart(armR(f),16);
  const head=gridOver(HEAD_GRID,FM_FACE,HAIR_FRONT.short.map((r,i)=>i<2?'':r));
  const [lg,rg]=legsOf(f);
  return spriteSvg([fpart(lg,26,'legL'),fpart(rg,26,'legR'),fpart(torsoStand(torso,f.w,true),15),fpart(armL(f),16),fpart(head,0),
   fpart(FM_CAP,-2),fpart(FM_EYES,0,'eyes'),arm],pal)}));
}
