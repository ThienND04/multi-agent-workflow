/* ---------- nhân vật: bộ máy dựng sprite điểm ảnh từ lưới chữ ----------
 Mỗi người ghép từ các lớp lưới (đầu, tóc, mặt, áo, tay, chân, đồ cầm tay); mỗi chữ là một ô FIG_PX×FIG_PX, '.' là trong suốt.
 Nhân vật dùng điểm ảnh nhỏ bằng nửa đồ đạc (FIG_PX = PX/2): cùng khuôn khổ cũ (rộng 24, cao 38 đơn vị) nhưng đủ chi tiết
 cho mắt có đốm sáng và tròng màu, lông mày, cổ, vai xuôi, bàn tay có ngón cái, đầu gối, giày có mũi và đế.
 Khung chung (đơn vị ô): lưới rộng 24 ô, giữa người ở mép trái cột 12; hàng 0 là đỉnh đầu (y), đế giày ở hàng 37 (chạm y+38).
 Dáng người (BUILDS) đổi bề rộng thân (8/10/12 ô) và độ cao (đầu, thân dời xuống dy hàng, chân ngắn đi tương ứng).
 Dữ liệu kiểu tóc, mũ, râu ở 02-style-hair.js; trang phục ở 02-style-wear.js (nạp sau file này, chỉ dùng lúc vẽ).
 Chữ → màu qua bảng riêng của từng người (pplPal). Tô bóng xoay sắc độ (shiftC): bóng ngả về tím lam và đậm màu hơn, vùng sáng
 ngả về vàng, không chỉ tối đi hay trắng ra (màu đỡ đục). Viền tự sinh ở ô trống quanh người, màu là tông tối của chính vùng
 nó ôm; da viền mềm hơn vải và tóc. */

// Bảng màu người (ngoài PAL vì da, tóc, quần cần nhiều tông; lý do ghi trong skill pixel-ui)
const SKIN=['#fbe0c4','#f5cfa6','#e8b585','#c98d5e','#9c6b45','#6e4a30'];
const PANTS=['#3a3f5c','#4a3b2a','#2f4a5a','#3b3b3b','#3f5a8a','#5a3a5a','#7a6a4a'];
const SHOES=['#2b2118','#5a3420','#3a3f5c','#f4efe6','#a33a2a'];
// Đế theo đôi giày (cùng thứ tự SHOES): giày da đế tối, giày vải đế cao su trắng, giày trắng đế xám; giày lạ thì đế tối
const SOLES=['#17110e','#2a1810','#efe9dc','#a8a094','#efe9dc'], SOLE_DARK='#17110e';
// đốm bóng mũi giày: trộn với trắng ngà ấm (sáng theo HSL thì giày nâu sẫm ngả màu ô liu)
const SHOE_SHINE='#f6e8d4';
const ACCENT=['#3f7ee0','#d64545','#4fa35a','#f2c14e','#9a5fd6','#e07a1f'];
// màu phụ của người: áo khoác, quần yếm, áo gi-lê… (màu chính của áo luôn là màu tính năng)
const SECOND=['#3f5a8a','#7a4a2c','#a89060','#3b3b45','#5a6a3a','#e8dcc0','#2f3a5c','#8a3a3a'];
const GREY_HAIR=['#d8d4cc','#b9b6b0','#e9e6df'], LIGHT_HAIR=.7; // tóc sáng hơn mức này (độ sáng HSL) thì nét sợi nhạt đi
const IRIS=['#5a3420','#2f5f8a','#3f6a3a','#6a3a6a','#2b2b3a']; // màu tròng mắt (hàng dưới của mắt)
// Dáng người: w bề rộng thân (ô), dy dời đầu và thân xuống (âm: người cao, chân dài hơn), grey: tóc bạc (người có tuổi)
const BUILDS={normal:{w:10,dy:0},slim:{w:8,dy:0},stocky:{w:12,dy:0},tall:{w:10,dy:-2},short:{w:10,dy:3},
 petite:{w:8,dy:2},big:{w:12,dy:-1},elder:{w:10,dy:1,grey:true}};
const BUILD_POOL=['normal','normal','normal','slim','stocky','tall','short','petite','big','elder'];
const BUILD_POOL_F=['normal','normal','slim','petite','petite','short','tall','elder']; // nữ: nhỏ nhắn, mảnh nhiều hơn (dễ thương)
const FIG_PX=PX/2, FIG_W=24, FIG_HALF=FIG_W/2; // cỡ một ô của nhân vật; bề rộng lưới người (ô)
const SELOUT='#140c0a', SELOUT_K=.68; // viền mặc định (thú cưng, quả bóng): trộn màu vùng bên trong với gần đen
const HAT_ODDS=5, BEARD_ODDS=3; // 1/5 người đội mũ, 1/3 nam để râu
const ELDER_BEARD='elder'; // râu dài chấm ngực: chỉ người có tuổi (dáng grey)
const BROW_KINDS=3, SMILE_ODDS=3; // ba kiểu lông mày; 1/3 người hay cười mỉm

// Băm trộn bit: các đặc điểm (giới, tóc, da…) độc lập nhau dù cùng một ID
const mixH=x=>{x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;return x>>>0};
const rgbOf=h=>{const n=parseInt(h.slice(1),16);return[n>>16,(n>>8)&255,n&255]};
const hexOf=rgb=>'#'+rgb.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const mixC=(a,b,t)=>{const A=rgbOf(a),B=rgbOf(b);return hexOf(A.map((v,i)=>v*(1-t)+B[i]*t))};
const pick=(arr,n)=>arr[n%arr.length];

/* ----- tô bóng xoay sắc độ ----- */
const COOL_HUE=255, WARM_HUE=50; // bóng ngả về tím lam, vùng sáng ngả về vàng
// Độ xoay sắc của bóng: tỉ lệ với độ tối (tối 1.0 thì HUE_PER_SHADE độ), màu nhạt xoay nhiều hơn, không quá HUE_MAX; vùng sáng xoay HUE_LIGHT
const HUE_PER_SHADE=55, HUE_MAX=28, HUE_LIGHT=8, CHROMA_REF=.35;
// Màu gần xám (độ đậm dưới NEUTRAL): bóng lấy thẳng sắc lạnh, đậm NEUTRAL_SAT cho vừa đủ thấy (bóng áo trắng ngả tím nhạt)
const NEUTRAL=.08, NEUTRAL_SAT=.1;
function hslOf(hex){const [r,g,b]=rgbOf(hex).map(v=>v/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
 if(!d)return[0,0,l];
 return[60*(mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4),d/(1-Math.abs(2*l-1)),l]}
function hexOfHsl(h,s,l){const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
 return hexOf([[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h/60)%6].map(v=>(v+m)*255))}
const turnTo=(h,to,deg)=>{const d=((to-h+540)%360)-180;return(h+Math.sign(d)*Math.min(Math.abs(d),deg)+360)%360};
// k<0: tối đi |k| (nhân như tint) rồi xoay sắc về lạnh và đậm màu hơn; k>0: sáng lên k theo độ sáng HSL (giữ độ đậm, không
// bạc phếch như trộn với trắng) rồi xoay về ấm. maxTurn: trần độ xoay của bóng (viền xoay ít hơn bóng)
function shiftC(hex,k,maxTurn){
 if(k>=0){const [h,s,l]=hslOf(hex);return hexOfHsl(s<.05?h:turnTo(h,WARM_HUE,HUE_LIGHT),s*(1-.25*k),l+(1-l)*k)}
 const a=-k,base=tint(hex,k),rgb=rgbOf(base),chroma=(Math.max(...rgb)-Math.min(...rgb))/255,[h,s,l]=hslOf(base);
 if(chroma<NEUTRAL)return hexOfHsl(COOL_HUE,Math.max(s,NEUTRAL_SAT),l);
 const turn=Math.min(maxTurn==null?HUE_MAX:maxTurn,HUE_PER_SHADE*a*CHROMA_REF/chroma);
 return hexOfHsl(turnTo(h,COOL_HUE,turn),Math.min(1,s*(1+.45*a)+.05*a),l)}
// Viền của người: tông tối, hơi lạnh của vùng nó ôm, trộn thêm mực tím than; da trộn ít mực hơn (viền mềm, mặt không bị đóng khung)
const INK='#1c1220', EDGE_SHADE=.45, EDGE_TURN=14, EDGE_INK=.5, EDGE_INK_SOFT=.3, SOFT_EDGE='sSEvk';
const edgeC=(col,ch)=>col[0]==='#'?mixC(shiftC(col,-EDGE_SHADE,EDGE_TURN),INK,SOFT_EDGE.includes(ch)?EDGE_INK_SOFT:EDGE_INK):SELOUT;

// Ngoại hình cố định theo ID: nam/nữ, dáng, kiểu tóc, màu tóc, da, quần hay váy, giày, mũ, râu, phụ kiện, lông mày, nét miệng
function look(id){
 const h=k=>mixH((hashN(id)+Math.imul(k,0x9e3779b9))>>>0),fem=h(1)%2===0,style=pick(fem?HAIR_F:HAIR_M,h(2));
 const build=pick(fem?BUILD_POOL_F:BUILD_POOL,h(15)),grey=BUILDS[build].grey,hats=Object.keys(HATS).filter(k=>!HATS[k].seasonal&&!(HATS[k].no||[]).includes(style));
 return{key:id,fem,style,build,hair:grey?pick(GREY_HAIR,h(3)):pick(HAIR,h(3)),skin:pick(SKIN,h(4)),pants:pick(PANTS,h(5)),
  shoe:pick(SHOES,h(6)),acc:pick(ACCENT,h(7)),second:pick(SECOND,h(16)),iris:pick(IRIS,h(19)),skirt:fem&&h(8)%5<2,glasses:h(9)%(grey?2:fem?6:4)===0,
  beard:fem||h(10)%BEARD_ODDS?'':pick(BEARD_POOL.filter(b=>grey||b!==ELDER_BEARD),h(17)),earring:fem&&h(11)%5<2,clip:fem&&!BIG_HAIR.includes(style)&&h(12)%4===0,
  hat:hats.length&&h(13)%HAT_ODDS===0?pick(hats,h(18)):'',variant:h(14),brow:h(20)%BROW_KINDS,smile:h(21)%SMILE_ODDS===0};
}
// Ngoại hình viết tay (bàn của bạn, quản đốc) chỉ cần nêu phần khác mặc định
const fullLook=L=>Object.assign({key:'',fem:false,style:'short',build:'normal',hair:HAIR[0],skin:SKIN[1],pants:PANTS[0],shoe:SHOES[0],
 acc:ACCENT[0],second:SECOND[0],iris:IRIS[0],skirt:false,glasses:false,beard:'',earring:false,clip:false,hat:'',variant:0,brow:0,smile:false},L);
const OWNER_LOOK={key:'owner',style:'short',hair:'#2d2d3a',skin:'#f5cfa6',glasses:true,shoe:'#2b2118',smile:true};

// Trang phục theo vai (WEAR_BY_ROLE ở 02-style-wear.js); màu chính luôn là màu tính năng, trừ áo trắng (blouse) và áo cố định màu
// Áo khai báo who:'f' hay 'm' (váy liền…) chỉ dành cho người hợp; vai không có kiểu nào hợp thì dùng cả danh sách
function outfitOf(role,color,L){
 const all=WEAR_BY_ROLE[role]||WEAR_BY_ROLE.coder,fit=all.filter(k=>!WEAR[k].who||WEAR[k].who===(L.fem?'f':'m'));
 const kind=pick(fit.length?fit:all,L.variant),def=WEAR[kind];
 return{kind,def,c:def.fixed||(def.white?'#f2efe8':color),i:def.fixed||color};
}
function pplPal(L,o){
 const sk=L.skin,pl=L.skirt?sk:L.pants,sole=SOLES[SHOES.indexOf(L.shoe)]||SOLE_DARK;
 // má hồng nhạt dần theo độ tối của da: da sẫm trộn cùng lượng hồng thì má thành mảng tím
 const blush=(L.fem?.42:.28)*(.45+.55*hslOf(sk)[2]);
 return{s:sk,S:shiftC(sk,-.13),E:shiftC(sk,-.27),v:shiftC(sk,.25),k:mixC(sk,'#e2606e',blush),e:'#1c141c',w:'#fdf8f0',A:L.iris,
  m:shiftC(sk,-.4),r:mixC('#d0606a',sk,.12),
  // tóc bạc (rất sáng): nét sợi H nhạt hơn, đậm như tóc thường thì chấm H nổi lên như lỗ thủng
  h:L.hair,H:shiftC(L.hair,hslOf(L.hair)[2]>LIGHT_HAIR?-.17:-.26),j:shiftC(L.hair,.2),K:shiftC(L.hair,-.48),
  c:o.c,C:shiftC(o.c,-.2),d:shiftC(o.c,.18),D:shiftC(o.c,-.38),i:o.i,I:shiftC(o.i,-.22),o:L.second,G:shiftC(L.second,-.24),J:shiftC(L.second,.18),
  x:'#f6f3ec',X:shiftC('#f6f3ec',-.16),M:'#9aa3b5',t:'#d64545',T:'#a83232',
  // N: gấu quần, hay tất trắng khi mặc váy
  p:L.pants,P:shiftC(L.pants,-.25),l:pl,L:shiftC(pl,-.2),N:L.skirt?'#f3eee4':shiftC(L.pants,-.25),b:L.shoe,B:mixC(L.shoe,SHOE_SHINE,.38),O:sole,
  // gọng kính nữ màu hồng đất: gọng đen dày đè lên mắt to trông như đeo mặt nạ
  z:'#bfe3f5',u:'#d5d9e1',n:'#7a4a22',q:L.acc,Q:shiftC(L.acc,-.25),g:L.fem?'#a8606a':'#5a4858',y:'#2d2d3a',Y:'#4a4a5a',
  R:'#d64545',a:'#f2c14e',f:'#e86a8a',Z:'#3b2a20','1':'#2a3040','2':'#1a1d26','3':'#f2c14e',edge:edgeC};
}

/* ----- dựng hàng lưới: ctr căn giữa (chiều rộng chẵn), at đặt từ cột pad (dùng cả ở 02-style-*.js) ----- */
const ctr=s=>{const p=(FIG_W-s.length)/2;return '.'.repeat(p)+s+'.'.repeat(p)};
const at=(pad,s)=>'.'.repeat(pad)+s+'.'.repeat(Math.max(0,FIG_W-pad-s.length));
const rep=(n,r)=>Array(n).fill(r);
const T6=s=>at(6,s), T7=s=>at(7,s); // thân viết ở bề rộng 12 ô (cột 6-17); hàng vai 10 ô (cột 7-16)
const edges=r=>{const a=r.search(/[^.]/);return a<0?null:[a,r.replace(/\.+$/,'').length-1]};

/* ----- đầu, mặt (lưới cả người, hàng 0 là đỉnh đầu) ----- */
// Sọ 12 ô (cột 6-17): đỉnh bo hai bậc, má giữ đủ rộng tới hàng 11 rồi cằm bo tròn (10, 8 ô) cho mặt mềm; mép phải và dưới cằm
// tối một bậc (nắng trên trái). Tai ở cột 5 và 18 (hàng 7-9), lòng tai tối. Cổ hàng 14 nằm trong bóng cằm (E)
const HEAD_GRID=['','',ctr('ssssssss'),ctr('ssssssssss'),...rep(3,ctr('sssssssssssS')),
 ctr('ssssssssssssSS'),ctr('SsssssssssssSE'),ctr('ssssssssssssSS'),
 ctr('sssssssssssS'),ctr('ssssssssssSS'),ctr('ssssssssSS'),ctr('ssssssSS'),ctr('EEEE')];
const EAR_ROWS=[7,8,9], EAR_COLS=[5,18];
const BROW_ROW=7, NOSE_ROW=10, CHEEK_ROW=11, MOUTH_ROW=12;
// mắt nam 2×2 (hàng 8-9): đốm sáng trên trái, con ngươi bên phải, tròng màu A dưới đốm sáng; cả hai mắt cùng chiều nên không lác
const EYES_M=['','','','','','','','',ctr('we....we'),ctr('Ae....Ae')];
// mắt nữ to hơn (2×3) cho dễ thương: mi trên cong ra ngoài (hàng 8), đốm sáng góc trên trái (hàng 9), tròng màu A (hàng 10)
const EYES_F=['','','','','','','','',ctr('eee....eee'),ctr('.we....we.'),ctr('.AA....AA.')];
// lông mày theo người (look().brow): nam ngang, rậm, ngắn; nữ mảnh ở đuôi mắt, cong dài, hay không vẽ (mái che)
const BROWS_M=[ctr('KK....KK'),ctr('KKK....KKK'),ctr('.K....K.')];
const BROWS_F=[ctr('.H......H.'),ctr('HH......HH'),''];
// Mặt: lông mày, mũi (nam: một ô bóng lệch phải; nữ không vẽ cho mặt mềm), má hồng, miệng; cười mỉm thêm hai khoé miệng (S) ở hàng má
function faceOf(L){
 const g=rep(MOUTH_ROW+1,''),smile=L.smile?'.S..S.':'......';
 g[BROW_ROW]=pick(L.fem?BROWS_F:BROWS_M,L.brow||0);
 if(!L.fem)g[NOSE_ROW]=at(12,'S');
 g[CHEEK_ROW]=L.fem?ctr('kk'+smile+'kk'):ctr('k'+smile+'k');
 g[MOUTH_ROW]=ctr(L.fem?'rr':'mm');
 return g;
}
// Bóng mái tóc và vành mũ đổ lên trán: ô da ngay dưới một ô tóc (hay mũ), từ trán tới hàng mắt, tối một bậc.
// up: số hàng lưới đã dời xuống (mũ nhô cao hơn đỉnh đầu)
const CAST_FROM='hHjKoGJqQ', CAST_TOP=3, CAST_BOTTOM=8;
const castShade=(g,up)=>g.map((row,r)=>r-up<CAST_TOP||r-up>CAST_BOTTOM?row
 :row.split('').map((ch,c)=>ch==='s'&&CAST_FROM.includes((g[r-1]||'')[c]||'.')?'S':ch).join(''));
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
 const out=(HAIR_FRONT[style]||[]).slice(hairUp(style)).map((r,i)=>own&&i>=7?'':r).map(r=>(own?r.slice(0,19):r).padEnd(FIG_W,'.'));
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
// Tay áo khác màu thân (áo khoác màu phụ, áo gi-lê để lộ tay áo sơ mi trắng): đổi chữ c C d của tay.
// sleeve:'short' không đổi màu: bộ dựng tay để trần cẳng tay (khung f.short)
const SLEEVE_MAP={o:{c:'o',C:'G',d:'J'},x:{c:'x',C:'X',d:'x'}};
const sleeveOf=(g,sl)=>sl&&SLEEVE_MAP[sl]?g.map(r=>r.replace(/[cCd]/g,ch=>SLEEVE_MAP[sl][ch])):g;

/* ----- tay: rộng 2 ô, ôm sát thân (thân cộng hai tay không rộng hơn đầu và tóc: người đỡ giống cái hộp) ----- */
// Chữ của một hàng tay theo loại hàng: tay trái sáng mép ngoài, tay phải tối mép ngoài; fold là khuỷu tay (một ô tối phía trong)
const ARM_L={sleeve:'dc',fold:'dC',cuff:'CC',bare:'ss',hand:'ss'}, ARM_R={sleeve:'cC',fold:'cC',cuff:'CC',bare:'sS',hand:'sS'};
// Dựng tay từ danh sách [cột trái, loại hàng hoặc chữ viết thẳng]. Loại fore (cẳng tay) và cuff (cổ tay áo) thành da trần khi áo
// ngắn tay (f.short)
const armRows=(f,side,rows)=>rows.map(([x,k])=>{const m=side==='L'?ARM_L:ARM_R,kind=k==='fore'||k==='cuff'?(f.short?'bare':k==='fore'?'sleeve':k):k;
 return at(x,m[kind]||kind)});
const span=(n,x,k)=>Array.from({length:n},()=>[x,k]);
// cột của n hàng chạy chéo đều từ x0 (hàng đầu) tới x1 (hàng cuối)
const lean=(x0,x1,n)=>Array.from({length:n},(_,i)=>Math.round(x0+(x1-x0)*i/(n-1)));
const ARM_W=2, mirrorX=x=>FIG_W-ARM_W-x; // cột trái của hàng tay 2 ô ở bên đối xứng
// tay thõng (hàng 16-27): vai tròn 1 ô, ống tay, khuỷu, cổ tay áo, bàn tay tròn có ngón cái chìa vào trong, đầu ngón tối
const armL=f=>armRows(f,'L',[[f.l-1,'d'],...span(f.short?1:3,f.l-2,'sleeve'),[f.l-2,f.short?'CC':'fold'],...span(f.short?5:3,f.l-2,'fore'),
 [f.l-2,'cuff'],[f.l-2,'ssS'],[f.l-2,'sS'],[f.l-1,'S']]);
const armR=f=>armRows(f,'R',[[f.r+1,'C'],...span(f.short?1:3,f.r+1,'sleeve'),[f.r+1,f.short?'CC':'fold'],...span(f.short?5:3,f.r+1,'fore'),
 [f.r+1,'cuff'],[f.r,'SsS'],[f.r+1,'sS'],[f.r+1,'S']]);
// loại hàng của tay giơ (bàn tay ở trên): 2 hàng bàn tay, cổ tay áo, cẳng tay, rồi ống tay tới vai
const UP_FORE=5;
const upKinds=n=>Array.from({length:n},(_,i)=>i<2?'hand':i===2?'cuff':i<3+UP_FORE?'fore':'sleeve');
const armOf=(f,side,xs)=>{const ks=upKinds(xs.length);return armRows(f,side,xs.map((x,i)=>[side==='L'?x:mirrorX(x),ks[i]]))};
// giơ hai tay reo mừng (hàng 4-16): đoạn trên đứng thẳng, cách tai một ô viền; đoạn dưới chéo về vai
const UP_ROWS=13, UP_STRAIGHT=6, UP_X=2;
const upXs=f=>{const top=Math.min(f.l-5,UP_X),sh=f.l-2;return[...rep(UP_STRAIGHT,top),...lean(Math.min(top+1,sh),sh,UP_ROWS-UP_STRAIGHT)]};
const armUpL=f=>armOf(f,'L',upXs(f)), armUpR=f=>armOf(f,'R',upXs(f));
// giơ tay phải cầm tờ giấy (hàng 3-16): bàn tay ở cột RAISE_X trở ra cho khỏi khuất sau tai và tóc
const RAISE_ROWS=14, RAISE_STRAIGHT=7, RAISE_X=20;
const raiseX=f=>Math.max(f.r+4,RAISE_X);
const armRaiseR=f=>{const hx=raiseX(f),sh=f.r+1;return armRows(f,'R',[...rep(RAISE_STRAIGHT,hx),...lean(Math.max(hx-1,sh),sh,RAISE_ROWS-RAISE_STRAIGHT)]
 .map((x,i)=>[x,upKinds(RAISE_ROWS)[i]]))};
// Người ngồi quay lưng: hai tay vươn lên mép bàn (hàng 4-16), khuỷu tay hơi dang ra cho khỏi dính tai. Thân người ngồi rộng
// thêm 1 ô mỗi bên nên vai tay ở cột l-3
const SIT_HAND_X=3;
const sitXs=f=>{const sh=f.l-3,hx=Math.min(sh,SIT_HAND_X),mid=Math.round((hx+sh)/2);return[hx,hx,hx,hx-1,hx-1,hx-1,hx-1,hx,hx,mid,mid,sh,sh]};
const sitArmL=f=>armOf(f,'L',sitXs(f));
// n>10: giơ tay hỏi, tay phải thẳng lên từ hàng -8 (n+3 hàng), đoạn cuối chéo về vai; còn lại là tay vươn lên bàn như tay trái
const SIT_RAISE_LEAN=5;
function sitArmR(f,n){
 if(n<=10)return armOf(f,'R',sitXs(f));
 const hx=raiseX(f),sh=f.r+2,rows=n+3;
 return armRows(f,'R',[...rep(rows-SIT_RAISE_LEAN,hx),...lean(Math.max(hx-1,sh),sh,SIT_RAISE_LEAN)].map((x,i)=>[x,upKinds(rows)[i]]));
}
// Tay phải gập cầm cốc trước bụng: bắp tay đứng yên (hàng 16-21); cẳng tay nằm ngang và bàn tay (hàng 22-23) đi cùng cốc (lớp sip)
const armCupUpper=f=>armRows(f,'R',[[f.r+1,'C'],...span(5,f.r+1,'sleeve')]);
const armCupFore=f=>[at(f.r-2,'ss'+(f.short?'ssS':'ccC')),at(f.r-2,'sS'+(f.short?'SSS':'CCC'))];

/* ----- hông, chân, váy ----- */
const HIP_TOP=26, LEG_TOP=28, LEG_ROWS=6, LEG_TAGS=['legL|','legR|'];
// Hông: hai hàng quần liền dưới lưng quần, là phần đứng yên (che gốc chân lúc bước, không có nét ngang giữa áo và chân); đáy quần tối
const hipsOf=f=>{const h=f.w/2;return[at(f.l,'p'.repeat(f.w-1)+'P'),at(f.l,'p'.repeat(h-1)+'PP'+'p'.repeat(h-2)+'P')]};
// Hai chân (từ hàng 28): mỗi chân hẹp hơn nửa thân 1 ô, khe giữa 2 ô (viền tự sinh lấp khe thành bóng giữa hai chân);
// đầu gối là 1 ô bóng lấn vào; hàng N là gấu quần (hay tất khi mặc váy); giày 3 hàng: cổ giày có đốm sáng, mũi giày nhô ra
// ngoài 1 ô, đế. Chân dài LEG_ROWS-dy hàng
function legsOf(f){const lw=f.w/2-1,n=Math.max(2,LEG_ROWS-f.dy),a=f.l,b=f.r-lw+1,run=(ch,k)=>ch.repeat(k),knee=Math.floor(n/2)-1;
 const leg=x=>Array.from({length:n},(_,i)=>at(x,i===knee?run('l',lw-2)+'LL':run('l',lw-1)+'L'));
 return[[...leg(a),at(a,run('N',lw)),at(a,'B'+run('b',lw-1)),at(a-1,'bB'+run('b',lw-1)),at(a-1,run('O',lw+1))],
  [...leg(b),at(b,run('N',lw)),at(b,'B'+run('b',lw-1)),at(b,'bB'+run('b',lw-1)),at(b,run('O',lw+1))]]}
// Váy xếp ly chữ A: lưng váy rồi xoè dần 1 ô mỗi bên; nếp ly là cột tối cách trục giữa 1, 4, 7 ô (đối xứng), mép phải tối
function skirtOf(f){
 const row=(x,n)=>at(x,Array.from({length:n},(_,i)=>{const c=x+i,d=c>=FIG_HALF?c-FIG_HALF:FIG_HALF-1-c;return i===n-1||d%3===1?'P':'p'}).join(''));
 return[at(f.l,'p'.repeat(f.w-1)+'P'),row(f.l-1,f.w+2),row(f.l-1,f.w+2),row(f.l-2,f.w+4),row(f.l-2,f.w+4)]}
// ngồi nhìn thẳng (sofa, ghế lười): đùi chĩa ra trước, cẳng chân thõng cách nhau 2 ô, giày nhô ra ngoài 1 ô
function sitLegsOf(f){const w=f.w,half=w/2,lw=half-1,run=(ch,k)=>ch.repeat(k),shin=Math.max(1,4-f.dy);
 return[...rep(3,at(f.l,(run('p',half-1)+'P').repeat(2))),at(f.l,run('P',w)),...rep(shin,at(f.l,(run('l',lw-1)+'L..').repeat(2).slice(0,w))),
  at(f.l-1,'bB'+run('b',lw-1)+'..'+'B'+run('b',lw)),at(f.l-1,run('O',lw+1)+'..'+run('O',lw+1))]}
const PROP_PAPER=['xxxxxxxxX','xMMMMMxxX','xxxxxxxxX','xMMMMxxxX','xxxxxxxxX','xRRRxxxxX','xxxxxxxxX','XXXXXXXXX'];
const PROP_CUP=['zzzz.','xxxXx','xxxX.','xxxXx','xxxX.','XXXX.'];
const PROP_LENS=['.uuuu.','uzzzwu','uzzzzu','uzzzzu','.uuuu.','.n....','.n....','n.....','n.....','n.....'];
const PROP_BOOK=['wxxxxxXXxxxxxX','wxMMMxXXxMMMxX','wxxxxxXXxxxxxX','wxMMxxXXxMMxxX','qqqqqqqqqqqqqq'];
// Điện thoại 4×5 ô (vỏ tối b, màn hình nước z sáng lên): giữa người, cột 10-13
const PROP_PHONE=['bbbb','bzzb','bzzb','bzzb','bbbb'],PHONE_DC=10;
const PAPER_W=9, CUP_TOP=20, CUP_DC=6; // tờ giấy rộng 9 ô, tay ở giữa mép dưới; cốc trước bụng: miệng cốc hàng 20, lệch trái f.r 6 ô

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
// Tuỳ chọn của phần: join (danh sách thẻ 'lớp|tf' coi như liền với nó: hông liền hai chân), front (vật nằm trước người như
// cốc đang cầm: có viền riêng cả trên nền thân). Màu viền: pal.edge(màu, chữ) nếu bảng màu có, không thì trộn với SELOUT.
// Dùng chung cho chó, mèo, chuột (04-pets.js).
function spriteSvg(parts,pal){
 const tagOf=p=>(p.cls||'')+'|'+(p.tf||''),cells=new Map(),edgeOf=pal.edge||(col=>mixC(col,SELOUT,SELOUT_K));
 parts.forEach(p=>p.g.forEach((row,r)=>{for(let c=0;c<row.length;c++)if(row[c]!=='.')cells.set((c+(p.dc||0))+','+(r+p.dr),tagOf(p))}));
 const seg=(X,Y,n)=>'M'+X*FIG_PX+' '+Y*FIG_PX+'h'+n*FIG_PX+'v'+FIG_PX+'h'+(-n*FIG_PX)+'z';
 const runs=(byRow,emit)=>Object.entries(byRow).forEach(([Y,xs])=>{xs.sort((a,b)=>a-b);
  for(let i=0;i<xs.length;){let n=1;while(xs[i+n]===xs[i]+n)n++;emit(seg(xs[i],+Y,n));i+=n}});
 const draw=p=>{const tag=tagOf(p),still=tag==='|',join=p.join||[],fill={},edge={};
  const solid=k=>{const t=cells.get(k);return t!==undefined&&((t==='|'&&!p.front)||(!still&&t===tag)||join.includes(t))};
  p.g.forEach((row,r)=>{const Y=r+p.dr;
   for(let c=0;c<row.length;c++){const ch=row[c];if(ch==='.')continue;const X=c+(p.dc||0),col=pal[ch]||ch;
    ((fill[col]=fill[col]||{})[Y]=fill[col][Y]||[]).push(X);
    DIRS.forEach(([a,b])=>{const k=(X+a)+','+(Y+b);if(!solid(k)&&!edge[k])edge[k]=ch})}});
  const out={};Object.entries(edge).forEach(([k,ch])=>{const [X,Y]=k.split(',').map(Number),oc=edgeOf(pal[ch]||ch,ch);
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
// opt: {join, front} (xem spriteSvg)
const fpart=(g,dr,cls,tf,dc,opt)=>Object.assign({g,dr,cls,tf,dc},opt);
// Mũ (HATS[k].up) hay tóc (HAIR_UP[kiểu]) có thể nhô cao hơn đỉnh đầu: lưới của chúng viết từ hàng -up, cả lớp đầu dời
// lên up hàng (up là phần nhô cao nhất của hai thứ; tóc nhô thấp hơn mũ thì dời thêm cho khớp)
const hairUp=style=>HAIR_UP[style]||0;
const hatOf=L=>{const hat=HATS[santaFor(L)?'santa':L.hat],hu=hairUp(L.style);return{hat,up:Math.max((hat&&hat.up)||0,hu),hu}};
// Mũ Noel: từ ngày SANTA_FROM_DAY của tháng 12 (hay ?mua=noel để xem thử) mọi người đội, thay mũ riêng của họ; kiểu tóc cao
// không đội được (HATS.santa.no) thì thôi; người có noSanta (tên trộm) không đội. Quản đốc có đầu riêng, không qua hatOf.
// Ngày tính lại khi đổi ngày (trang mở qua đêm), không mỗi lần vẽ
const SANTA_FROM_DAY=20;
const santaHatOn=(d,force)=>seasonOf(d,force)==='noel'&&(force==='noel'||d.getDate()>=SANTA_FROM_DAY);
let SANTA_DAY='',SANTA_ON=false;
function santaNow(){const d=new Date(),k=d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate();
 if(k!==SANTA_DAY){SANTA_DAY=k;SANTA_ON=santaHatOn(d,FORCE_SEASON)}
 return SANTA_ON}
const santaFor=L=>!L.noSanta&&santaNow()&&!(HATS.santa.no||[]).includes(L.style);
const liftGrid=(g,up)=>up?[...rep(up,''),...g]:g;
// Đầu nhìn thẳng: da, mặt, râu, tóc, phụ kiện (kính sau tóc, mũ, tai nghe sau cùng); mắt là lớp riêng (chớp mắt)
function headFront(L,role,dy){
 const hair=HAIR_FRONT[L.style]||HAIR_FRONT.short,{hat,up,hu}=hatOf(L);
 const face=gridOver(liftGrid(gridOver(HEAD_GRID,L.style==='bald'?BALD_SHINE:[],faceOf(L),BEARDS[L.beard]||[]),up),liftGrid(hair,up-hu),
  liftGrid(gridOver([],L.earring?ACC_EARRING:[],L.clip?ACC_CLIP:[],L.glasses||role==='reviewer'?ACC_GLASSES:[]),up));
 const g=gridOver(castShade(gridOver(face,liftGrid(hat?hat.f:[],up-((hat&&hat.up)||0))),up),role==='master'?liftGrid(ACC_HEADSET_F,up):[]);
 return [fpart(g,dy-up),fpart(L.fem?EYES_F:EYES_M,dy,'eyes')];
}
// Nhìn sau: phần tóc nhô cao (HAIR_UP) lấy nguyên hàng trên của lưới nhìn thẳng (chỉ là bóng khối tóc)
const headBack=(L,role,dy)=>{const {hat,up,hu}=hatOf(L),crest=(HAIR_FRONT[L.style]||[]).slice(0,hu);
 return fpart(gridOver(liftGrid(gridOver(HEAD_GRID,hairBack(L.style)),up),liftGrid(crest,up-hu),
  liftGrid(hat?hat.b||hat.f:[],up-((hat&&hat.up)||0)),role==='master'?liftGrid(ACC_HEADSET_B,up):[]),dy-up)};
// Thân dưới đứng: hai chân (lớp legL/legR cho bước đi), hông liền hai chân, váy phủ lên (áo dài thì che váy)
function legsStand(L,o,f){
 const [lg,rg]=legsOf(f),ps=[fpart(lg,LEG_TOP+f.dy,'legL'),fpart(rg,LEG_TOP+f.dy,'legR'),fpart(hipsOf(f),HIP_TOP+f.dy,'','',0,{join:LEG_TAGS})];
 if(L.skirt&&!o.def.long)ps.push(fpart(skirtOf(f),25+f.dy));
 return ps;
}
// Thân người đứng: áo ngắn liền với hai chân (không viền dưới gấu áo); áo dài thì gấu đổ viền lên chân
// seam: tay trái thõng che mép sáng của thân, nên cột mép trái từ dưới vai tới trên eo tối một bậc (bóng tay đổ lên sườn):
// tay và thân tách nhau bằng tông, không thì ống tay sáng nằm sát mép thân sáng thành một mảng sọc liền
const SEAM_DARK={d:'C',c:'C',J:'G',o:'G',x:'X',i:'I',q:'Q'}, SEAM_ROWS=[1,6];
const seamLeft=rows=>rows.map((r,i)=>{if(i<SEAM_ROWS[0]||i>SEAM_ROWS[1])return r;const e=edges(r);
 return e&&SEAM_DARK[r[e[0]]]?r.slice(0,e[0])+SEAM_DARK[r[e[0]]]+r.slice(e[0]+1):r});
const torsoPart=(o,f,rows,seam)=>{const t=torsoStand(rows,f.w,o.def.straight);
 return fpart(seam?seamLeft(t):t,15+f.dy,'','',0,o.def.long?null:{join:LEG_TAGS})};
// Bộ nhớ hình đã dựng (theo người, vai, màu, dáng): hoạt hình vui vẽ lại khi đổi dáng, không dựng lại lưới
const SPRITE_MEMO=new Map(), SPRITE_MEMO_MAX=400;
function memoSprite(key,make){
 if(SPRITE_MEMO.has(key))return SPRITE_MEMO.get(key);
 if(SPRITE_MEMO.size>=SPRITE_MEMO_MAX)SPRITE_MEMO.clear();
 const s=make();SPRITE_MEMO.set(key,s);return s;
}
// Đặt hình (gốc lưới) vào cảnh: lớp CSS hoạt hình nằm bên trong, không đụng transform này
const figAt=(cx,y,inner)=>'<g transform="translate('+(px(cx)-FIG_HALF*FIG_PX)+' '+px(y)+')">'+inner+'</g>';
const memoKey=(L,role,color,what)=>(L.key||JSON.stringify(L))+'|'+role+'|'+color+'|'+what+(santaFor(L)?'|santa':'');
// Chuẩn bị chung: ngoại hình đủ trường, trang phục, khung dáng người (short: áo ngắn tay), bảng màu
function figSetup(L0,role,color){const L=fullLook(L0),o=outfitOf(role,color,L),f=frameOf(L);f.short=o.def.sleeve==='short';
 return{L,o,f,pal:pplPal(L,o)}}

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
// Phòng chờ (03-office.js) ngồi mà cầm đồ: hold 'sit-cup', 'sit-book', 'sit-phone' (chân ngồi như 'sit', tay như cup, book,
// phone). phone: điện thoại cầm trước bụng, hai tay thõng ôm hai bên
function standFront(cx,y,L0,role,color,holdArg){
 const hold0=holdArg||'';
 const {L,o,f,pal}=figSetup(L0,role,color),sl=g=>sleeveOf(g,o.def.sleeve),dy=f.dy;
 const sit=hold0==='sit'||hold0.startsWith('sit-'),hold=hold0.startsWith('sit-')?hold0.slice(4):hold0;
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'front/'+hold0),()=>{
  const ps=sit?[]:legsStand(L,o,f),over=[];
  ps.push(torsoPart(o,f,o.def.f,hold!=='cheer'));
  if(sit)ps.push(fpart(sitLegsOf(f),25+dy));
  if(hold==='phone')over.push(fpart(PROP_PHONE,21+dy,'','',PHONE_DC,{front:true}));
  if(hold==='book')ps.push(fpart(PROP_BOOK,22+dy,'','',5));
  if(hold==='cheer')ps.push(fpart(sl(armUpL(f)),4+dy),fpart(sl(armUpR(f)),4+dy));
  else{ps.push(fpart(sl(armL(f)),16+dy));
   if(hold==='paper')ps.push(fpart(PROP_PAPER,-5+dy,'wave','',raiseX(f)+1-PAPER_W+3),fpart(sl(armRaiseR(f)),3+dy,'wave'));
   // cốc: bắp tay đứng yên sau đầu; cốc, bàn tay, cẳng tay vẽ sau đầu (nhấc lên thì cốc tới miệng), có viền riêng trên nền áo
   else if(hold==='cup'){const front={front:true,join:['armR|']};
    ps.push(fpart(sl(armCupUpper(f)),16+dy,'armR'));
    over.push(fpart(PROP_CUP,CUP_TOP+dy,'sip','',f.r-CUP_DC,front),fpart(sl(armCupFore(f)),22+dy,'sip','',0,front))}
   else if(hold==='lens')ps.push(fpart(PROP_LENS,15+dy,'','',f.r+2),fpart(sl(armR(f)),16+dy));
   else ps.push(fpart(sl(armR(f)),16+dy))}
  ps.push(...headFront(L,role,dy),...over);
  return spriteSvg(ps,pal)}));
}
// Người đứng quay lưng (ngắm cửa sổ, pha cà phê, mua nước…): cùng khung với standFront
function standBack(cx,y,L0,role,color){
 const {L,o,f,pal}=figSetup(L0,role,color),sl=g=>sleeveOf(g,o.def.sleeve);
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'back'),()=>spriteSvg(legsStand(L,o,f).concat([
  torsoPart(o,f,o.def.b,true),fpart(sl(armL(f)),16+f.dy),fpart(sl(armR(f)),16+f.dy),headBack(L,role,f.dy)]),pal)));
}
// Quản đốc (06-foreman.js): cả người là sprite; tay phải theo dáng, roi và tiếng còi vẽ thêm bằng nét ở 06-foreman.js.
// Mũ thấp (đỉnh y-2): cả người cao 40, lọt dải sàn dưới tường và kênh giữa hai hàng khối. Dáng thường (thân cột 7-16)
const FOREMAN_LOOK={key:'foreman',style:'short',hair:'#4a2e1c',skin:'#e8b585',shoe:'#1d1612',pants:'#2b2b33'};
const FM_CAP=[ctr('1111331111'),ctr('11111111111111'),ctr('22222222222222'),at(6,'2222222222222222')]; // kê-pi, hàng -2..1
const FM_FACE=['','','','','','',ctr('K......K'),ctr('.KK..KK.'),'','',at(12,'S'),ctr('hhhhhhhh')]; // lông mày nghiêm, ria rậm
const FM_EYES=['','','','','','','','',at(9,'we...we'),at(10,'e....e')]; // mắt liếc sang phải
const FM_ARM_FWD=[at(17,'cCcccccsS'),at(17,'CCCCCCCsS')]; // quất roi: tay duỗi ngang ra trước (hàng 16-17)
const FM_ARM_WHISTLE=[at(14,'sSuu'),at(14,'sSuu'),at(15,'cC'),at(16,'cC'),...rep(6,at(17,'cC'))]; // tay đưa còi lên miệng (hàng 11-20)
function foremanBody(pose){
 const {L,o,f,pal}=figSetup(FOREMAN_LOOK,'foreman','');
 return figAt(0,0,memoSprite('foreman|'+pose,()=>{
  const torso=pose==='whistle'?o.def.f.map(r=>r.replace(/R/g,'c').replace(/uu/,'cc')):o.def.f;
  const arm=pose==='raise'?fpart(armRaiseR(f),3):pose==='crack'?fpart(FM_ARM_FWD,16):pose==='whistle'?fpart(FM_ARM_WHISTLE,11):fpart(armR(f),16);
  const head=gridOver(HEAD_GRID,FM_FACE,HAIR_FRONT.short.map((r,i)=>i<2?'':r));
  return spriteSvg([...legsStand(L,o,f),fpart(torsoStand(torso,f.w,true),15,'','',0,{join:LEG_TAGS}),fpart(armL(f),16),fpart(head,0),
   fpart(FM_CAP,-2),fpart(FM_EYES,0,'eyes'),arm],pal)}));
}
