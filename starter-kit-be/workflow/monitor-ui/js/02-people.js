/* ---------- nhân vật: sprite điểm ảnh ghép từ lưới chữ ----------
 Mỗi người ghép từ các lớp lưới (đầu, tóc, mặt, áo, tay, chân, đồ cầm tay); mỗi chữ là một ô FIG_PX×FIG_PX, '.' là trong suốt.
 Nhân vật dùng điểm ảnh nhỏ bằng nửa đồ đạc (FIG_PX = PX/2): cùng khuôn khổ cũ (rộng 24, cao 38 đơn vị) nhưng đủ chi tiết
 cho tỉ lệ người cân đối (khoảng 2,7 đầu), mắt có lòng trắng, lông mày, cổ, vai, bàn tay, giày.
 Khung chung (đơn vị ô): lưới rộng 24 ô, giữa người ở mép trái cột 12; hàng 0 là đỉnh đầu (y), đế giày ở hàng 37 (chạm y+38).
 Chữ → màu qua bảng riêng của từng người (pplPal). Viền tự sinh ở ô trống quanh người, màu là tông rất tối của chính vùng
 nó ôm (không đen kịt). */

// Bảng màu người (ngoài PAL vì da, tóc, quần cần nhiều tông; lý do ghi trong skill pixel-ui)
const SKIN=['#fbe0c4','#f5cfa6','#e8b585','#c98d5e','#9c6b45','#6e4a30'];
const PANTS=['#3a3f5c','#4a3b2a','#2f4a5a','#3b3b3b','#3f5a8a','#5a3a5a','#7a6a4a'];
const SHOES=['#2b2118','#5a3420','#3a3f5c','#f4efe6','#a33a2a'];
const ACCENT=['#3f7ee0','#d64545','#4fa35a','#f2c14e','#9a5fd6','#e07a1f'];
const HAIR_M=['short','short','spiky','buzz','curly','bun','bald','pixie'];
const HAIR_F=['long','long','bob','ponytail','bun','pigtails','braid','pixie','curly'];
const BIG_HAIR=['curly','bun']; // tóc cao, không đội mũ len, không kẹp tóc
const FIG_PX=PX/2, FIG_W=24, FIG_HALF=FIG_W/2; // cỡ một ô của nhân vật; bề rộng lưới người (ô)
const SELOUT='#140c0a', SELOUT_K=.68; // viền: trộn màu vùng bên trong với gần đen

// Băm trộn bit: các đặc điểm (giới, tóc, da…) độc lập nhau dù cùng một ID
const mixH=x=>{x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;return x>>>0};
const mixC=(a,b,t)=>{const n=h=>parseInt(h.slice(1),16),A=n(a),B=n(b),f=s=>Math.round(((A>>s)&255)*(1-t)+((B>>s)&255)*t);
 return '#'+[16,8,0].map(s=>f(s).toString(16).padStart(2,'0')).join('')};

// Ngoại hình cố định theo ID: nam/nữ, kiểu tóc, màu tóc, da, quần hay váy, giày, phụ kiện
function look(id){
 const h=k=>mixH((hashN(id)+Math.imul(k,0x9e3779b9))>>>0),fem=h(1)%2===0,pool=fem?HAIR_F:HAIR_M;
 const style=pool[h(2)%pool.length],big=BIG_HAIR.includes(style);
 return{key:id,fem,style,hair:HAIR[h(3)%HAIR.length],skin:SKIN[h(4)%SKIN.length],pants:PANTS[h(5)%PANTS.length],
  shoe:SHOES[h(6)%SHOES.length],acc:ACCENT[h(7)%ACCENT.length],skirt:fem&&h(8)%5<2,glasses:h(9)%4===0,
  beard:fem||h(10)%4?'':h(10)%3?'beard':'mustache',earring:fem&&h(11)%5<2,clip:fem&&!big&&h(12)%4===0,
  beanie:!big&&style!=='spiky'&&h(13)%9===0,variant:h(14)};
}
// Ngoại hình viết tay (bàn của bạn, quản đốc) chỉ cần nêu phần khác mặc định
const fullLook=L=>Object.assign({key:'',fem:false,style:'short',hair:HAIR[0],skin:SKIN[1],pants:PANTS[0],shoe:SHOES[0],acc:ACCENT[0],
 skirt:false,glasses:false,beard:'',earring:false,clip:false,beanie:false,variant:0},L);
const OWNER_LOOK={key:'owner',style:'short',hair:'#2d2d3a',skin:'#f5cfa6',glasses:true,shoe:'#2b2118'};

// Kiểu áo: màu chính luôn là màu tính năng (thông tin, giữ nguyên); kiểu áo đổi theo người cho đa dạng
function outfitOf(role,color,L){
 const v=L.variant;
 if(role==='tester')return{kind:'coat',c:'#f2efe8',i:color};
 if(role==='master')return{kind:v%2?'blazer':'shirt',c:color,i:color};
 if(role==='boss')return{kind:'blazer',c:color,i:color};
 if(role==='reviewer')return{kind:'sweater',c:color,i:color};
 if(role==='foreman')return{kind:'foreman',c:'#3a4256',i:'#3a4256'};
 return{kind:['hoodie','tee','flannel'][v%3],c:color,i:color};
}
function pplPal(L,o){
 const sk=L.skin,pl=L.skirt?sk:L.pants;
 return{s:sk,S:tint(sk,-.16),v:tint(sk,.3),k:mixC(sk,'#e0606a',.3),e:'#1a1218',w:'#ffffff',m:tint(sk,-.34),r:'#c0505a',
  h:L.hair,H:tint(L.hair,-.28),j:tint(L.hair,.3),K:tint(L.hair,-.5),
  c:o.c,C:tint(o.c,-.2),d:tint(o.c,.22),D:tint(o.c,-.38),i:o.i,I:tint(o.i,-.22),
  x:'#f6f3ec',X:'#cfc8bb',M:'#9aa3b5',t:'#d64545',T:'#a83232',
  p:L.pants,P:tint(L.pants,-.25),l:pl,L:tint(pl,-.2),b:L.shoe,B:tint(L.shoe,.3),O:'#1d1612',
  z:'#bfe3f5',u:'#d5d9e1',n:'#7a4a22',q:L.acc,Q:tint(L.acc,-.25),g:'#3b3340',y:'#2d2d3a',Y:'#4a4a5a',
  R:'#d64545',a:'#f2c14e',f:'#e86a8a',Z:'#3b2a20','1':'#2a3040','2':'#1a1d26','3':'#f2c14e'};
}

/* ----- dựng hàng lưới: ctr căn giữa (chiều rộng chẵn), at đặt từ cột pad ----- */
const ctr=s=>{const p=(FIG_W-s.length)/2;return '.'.repeat(p)+s+'.'.repeat(p)};
const at=(pad,s)=>'.'.repeat(pad)+s+'.'.repeat(Math.max(0,FIG_W-pad-s.length));
const rep=(n,r)=>Array(n).fill(r);
const T6=s=>at(6,s), T7=s=>at(7,s); // thân: 12 ô ở cột 6-17; hàng vai 10 ô ở cột 7-16

/* ----- đầu, mặt (lưới cả người, hàng 0 là đỉnh đầu) ----- */
const HEAD_GRID=['','',ctr('ssssssss'),ctr('ssssssssss'),...rep(3,ctr('sssssssssssS')),...rep(3,ctr('ssssssssssssSS')),
 ctr('sssssssssssS'),ctr('sssssssssS'),ctr('sssssssS'),ctr('ssssSS'),ctr('SSSS')]; // cằm thon dần (hàng 10-13), cổ hàng 14
const EAR_ROWS=[7,8,9], EAR_COLS=[5,18];
const EYES_M=['','','','','','','','',ctr('we....ew'),ctr('.e....e.')];
const EYES_F=['','','','','','','','',ctr('ewe....ewe'),ctr('.we....ew.')];
const FACE_M=['','','','','','','',ctr('KK....KK'),'','',at(12,'S'),ctr('k......k'),ctr('mm')];
const FACE_F=['','','','','','','',ctr('HH....HH'),'','',at(12,'S'),ctr('k......k'),ctr('rr')];
const BALD_SHINE=['','','',at(9,'vv'),at(8,'v')];

/* ----- tóc nhìn thẳng ----- */
const HAIR_FRONT={
 short:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hhjjhhhhhhhhHH'),ctr('hhhhhhhhhhhhHH'),
  at(5,'hhhhH.hhhhhhHH'),at(5,'hhH......hhhHH'),at(6,'h..........H'),at(6,'h..........H')],
 spiky:[at(7,'h..h..h..h'),at(6,'hh.hh.hh.hhH'),ctr('hjjhhjhhhhhH'),ctr('hhjjhhhhhhhhHH'),ctr('hhhhhhhhhhhhHH'),
  at(5,'hhh.hh.hhh.hHH'),at(5,'hH..h....h..HH'),at(6,'h..........H')],
 buzz:['',ctr('hHhHhH'),ctr('HhHhHhHhHh'),ctr('hHhHhHhHhHhH'),ctr('HhHhHhHhHhHH'),ctr('Hh........hH'),ctr('H..........H')],
 curly:[ctr('hhhhhhhh'),ctr('hhjhhhhHhhhh'),ctr('hjjhhHhhhhHhhH'),ctr('hhjhhhhhHhhhhhHH'),ctr('hhhhHhhhhhhHhhhHHH'),
  ctr('hhHhhhhhHhhhhhHhHH'),ctr('hhhhh.hh.hh.hhhhHH'),ctr('hhhh..........hhHH'),ctr('hhhh..........hhHH'),
  ctr('hhh............hHH'),ctr('.hh............HH.'),ctr('..h............H..')],
 long:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hjjhhhhhhhhhHH'),ctr('hhjhhhhhhhhhhhHH'),
  at(4,'hhhhhhh.hhhhhhHH'),at(4,'hhhhh......hhhhH'),at(4,'hhhh..........hH'),...rep(7,ctr('hh............hH')),
  ctr('hhh............hhH'),...rep(4,ctr('hHh............hhH')),ctr('Hh..............hH'),ctr('H................H')],
 bob:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hjjhhhhhhhhhHH'),ctr('hhjhhhhhhhhhhhHH'),
  ctr('hhhhhhhhhhhhhhHH'),ctr('hhhhhhhhhhhhhhHH'),ctr('hhh..........hHH'),...rep(4,ctr('hh............HH')),
  ctr('hhh..........HHH'),ctr('.hHh........HhH.'),ctr('..HH........HH..')],
 ponytail:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),at(5,'hjjhhhhhhhhHHq'),at(5,'hhhhhhhhhhhhHHhh'),
  at(5,'hhhhhH..hhhhhHHhH'),at(5,'hhH........hhH.hH'),at(6,'h..........H..hH'),at(19,'hhH'),at(19,'hH'),at(18,'hhH'),
  at(18,'hH'),at(19,'H')],
 bun:[ctr('hjhH'),ctr('hjjhhH'),ctr('qqqq'),ctr('hhjjhhhhhhHH'),ctr('hjjhhhhhhhhhHH'),ctr('hhhhhhhhhhhhHH'),
  at(5,'hhH........hHH'),at(6,'h..........H'),at(6,'h..........H')],
 pigtails:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hjjhhhhhhhhhHH'),ctr('hhhhhhhhhhhhhhHH'),
  ctr('hhhhhhhhhhhhhhHH'),ctr('hhhhhh....hhhhHH'),ctr('qhh..........hHq'),ctr('hhh..............hHh'),
  ctr('hhh..............hhH'),ctr('hHh..............hhH'),ctr('hhh..............hHh'),ctr('hHh..............hhH'),
  ctr('.hh..............hH.'),ctr('.H................H.')],
 braid:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hjjhhhhhhhhhHH'),ctr('hhjhhhhhhhhhhhHH'),
  at(4,'hhhhhhh.hhhhhhHH'),at(4,'hhhhh......hhhhH'),at(4,'hhh...........hH'),ctr('hh............hH'),
  at(4,'h.............hH'),at(17,'hhH'),at(17,'hHh'),at(16,'hhH'),at(16,'hHh'),at(16,'hhH'),at(15,'hHh'),
  at(15,'hhH'),at(15,'hHh'),at(16,'qq'),at(16,'hH'),at(16,'H')],
 pixie:[ctr('hhhhhh'),ctr('hhjjhhhhhh'),ctr('hjjjhhhhhhhH'),ctr('hjjhhhhhhhhhHH'),ctr('hhhhhhhhhhhhHH'),
  at(5,'hhhhhhhh...hHH'),at(5,'hhhhhh.....hHH'),at(5,'hh..........H'),at(6,'h')],
 bald:['','','','','','',at(5,'hh..........HH'),at(6,'h..........H')],
};
// Tóc nhìn từ sau: phần lớn suy ra từ tóc nhìn thẳng (tô kín sọ); đuôi ngựa, bím, hói vẽ thêm
const TAIL_BACK=['','','','','','','','','','','',ctr('qq'),ctr('hhHH'),ctr('hhHH'),...rep(5,ctr('hH')),ctr('H.')];
const BRAID_BACK=['','','','','','','','','','','',ctr('hH'),ctr('Hh'),ctr('hH'),ctr('Hh'),ctr('hH'),ctr('Hh'),ctr('hH'),ctr('qq'),ctr('hH'),ctr('H.')];
const BALD_BACK=['','','','','','','',at(6,'h..........H'),at(6,'h..........H'),at(6,'h..........H'),
 ctr('h..........H'),ctr('hhhhhhhhhH'),ctr('hhhhhhhH')];
const HAIR_CURTAIN=['long','bob']; // tóc dài phủ kín lưng khi nhìn từ sau
const isEar=(r,c)=>EAR_ROWS.includes(r)&&EAR_COLS.includes(c);
function hairBack(style){
 if(style==='bald')return BALD_BACK;
 // đuôi ngựa, bím lệch một bên khi nhìn thẳng: nhìn từ sau bỏ phần lệch, thêm đuôi ở giữa gáy
 const own=style==='ponytail'?TAIL_BACK:style==='braid'?BRAID_BACK:null;
 const out=(HAIR_FRONT[style]||[]).map((r,i)=>own&&i>=7?'':r).map(r=>(own?r.slice(0,19):r).padEnd(FIG_W,'.'));
 while(out.length<HEAD_GRID.length)out.push('.'.repeat(FIG_W));
 const curtain=HAIR_CURTAIN.includes(style);
 HEAD_GRID.forEach((row,r)=>{if(r<2||r>13)return;let last=-1;
  for(let c=0;c<row.length;c++)if(row[c]!=='.'&&!isEar(r,c))last=c;
  // hai cột phải và hai hàng gáy tối một bậc; tóc dài thì gáy không tối (phần rủ xuống lưng nối liền)
  out[r]=out[r].split('').map((ch,c)=>ch!=='.'||!row[c]||row[c]==='.'||isEar(r,c)?ch:c>=last-1||(r>=12&&!curtain)?'H':'h').join('')});
 // tóc dài: từ dưới tai trở xuống tô kín giữa hai mép tóc (cằm thon để lại khe giữa tóc và sọ, nhìn từ sau thành lỗ thủng)
 if(curtain)for(let r=EAR_ROWS[EAR_ROWS.length-1]+1;r<out.length;r++){const s=out[r],a=s.search(/[^.]/),b=s.length-1-[...s].reverse().join('').search(/[^.]/);
  if(a>=0)out[r]=s.slice(0,a)+s.slice(a,b+1).replace(/\./g,'h')+s.slice(b+1)}
 return own?gridOver(out,own):out;
}

/* ----- phụ kiện ----- */
const ACC_GLASSES=['','','','','','','',ctr('gggg..gggg'),ctr('g..gggg..g'),ctr('g..g..g..g'),ctr('gggg..gggg')];
const ACC_BEARD=['','','','','','','','','','',ctr('h..........H'),ctr('hh........HH'),ctr('hhhh..hhhH'),ctr('hhhhhhHH'),ctr('HH')];
const ACC_MUSTACHE=['','','','','','','','','','','',ctr('hhhhhH')];
const ACC_EARRING=['','','','','','','','','','',ctr('a............a')];
const ACC_CLIP=['','','','',at(16,'ff')];
const ACC_BEANIE=[ctr('qqqqqq'),ctr('qqQqqqqQqq'),ctr('qqQqqqqqqQqQ'),ctr('qqqQqqqqqqQqqQ'),ctr('QQQQQQQQQQQQQQ'),ctr('QQQQQQQQQQQQQQ')];
// tai nghe: quai kim loại sáng (quai tối thì trông như mũ bảo hiểm), hai chụp tai tối, cần mic tới miệng
const ACC_HEADSET_B=[ctr('MMMMMMMM'),ctr('MM........MM'),ctr('M............M'),...rep(3,ctr('M..............M')),
 ctr('yy..............yy'),...rep(3,ctr('yY..............Yy')),ctr('yy..............yy')];
const ACC_HEADSET_F=ACC_HEADSET_B.concat([at(18,'y'),at(17,'y'),at(15,'Ry')]);
// Quản đốc: kê-pi lưỡi trai chĩa sang phải, lông mày nghiêm, ria mép rậm, mắt liếc sang phải
const FM_CAP=[ctr('1111331111'),ctr('11111111111111'),ctr('22222222222222'),at(6,'2222222222222222')]; // hàng -2..1
const FM_FACE=['','','','','','',ctr('K......K'),ctr('.KK..KK.'),'','',at(12,'S'),ctr('hhhhhhhh')];
const FM_EYES=['','','','','','','','',at(9,'we...we'),at(10,'e....e')];

/* ----- áo (thân 12 ô ở cột 6-17, hàng vai 15; áo blouse dài tới hàng 28) ----- */
const TORSO_F={
 tee:[T7('dcCSssSCcC'),T6('dccCSssSCccC'),T6('dcccCCCCcccC'),T6('dccccccccccC'),T6('dcccxccxcccC'),T6('dccccxxccccC'),
  T6('dccccccccccC'),T6('dCcccccccCcC'),T6('dccccccccccC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
 hoodie:[T7('dCCDDDDCCC'),T6('dcCDSSSSDCcC'),T6('dccCDDDDCccC'),T6('dcccxccxcccC'),T6('dcccxccxcccC'),T6('dccccccccccC'),
  T6('dcCCCCCCCCcC'),T6('dcCccccccCcC'),T6('dcCCCCCCCCcC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
 flannel:[T7('dcxSssSxcC'),T6('dCcxxxxxxcCC'),T6('dcCxxxxxxCcC'),T6('dCcxxxxxxcCC'),T6('DDDxxxxxxDDD'),T6('dCcxxxxxxcCC'),
  T6('dcCxxxxxxCcC'),T6('dCcxxxxxxcCC'),T6('DDDxxxxxxDDD'),T6('dCcCxxxxCcCC'),T6('pppppppppppP')],
 shirt:[T7('dcxXtTXxcC'),T6('dccxxtTxxccC'),T6('dcccxtTxcccC'),T6('dcccctTccccC'),T6('dcccctTccccC'),T6('dcccctTccccC'),
  T6('dcccctTccccC'),T6('dccccttccccC'),T6('dcccccTccccC'),T6('dccccccccccC'),T6('ZZZZZuuZZZZZ')],
 blazer:[T7('dcxXtTXxcC'),T6('dcCxxtTxxCcC'),T6('dccCxtTxCccC'),T6('dcccCtTCcccC'),T6('dccccCCccccC'),T6('dccccuCccccC'),
  T6('dccccCCccccC'),T6('dccccuCccccC'),T6('dccccCCccccC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
 coat:[T7('dcCiIIiCcC'),T6('dccCiIIiCccC'),T6('dcccCiiCcccC'),T6('dccccCCccccC'),T6('dcqccCcccccC'),T6('dcqCCCcccccC'),
  ...rep(3,T6('dccccCcccccC')),T6('dCCccCccccCC'),...rep(3,T6('dccccCcccccC')),T6('CCCCCCCCCCCC')],
 sweater:[T7('dcCxxxxCcC'),T6('dccCxxxxCccC'),T6('dcccCxxCcccC'),T6('dccccCCccccC'),T6('dccccccccccC'),T6('qqqqqqqqqqqQ'),
  T6('dccccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
 foreman:[T7('dcxXssXxcC'),T6('dccxSssSxccC'),T6('dcRcxxxxcccC'),T6('dccRccccuucC'),T6('dcccRccccccC'),T6('dccccuccccCC'),
  T6('dccccuccccCC'),T6('ZZZZZaaZZZZZ'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('CCCCCCCCCCCC')],
};
const TORSO_B={
 tee:[T7('dccccccccC'),...rep(8,T6('dccccccccccC')),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
 hoodie:[T7('dCDDDDDDCC'),T6('dcCDDDDDDCcC'),T6('dccCDDDDCccC'),T6('dcccCDDCcccC'),T6('dccccCCccccC'),...rep(4,T6('dccccccccccC')),
  T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
 flannel:[T7('dCcCcCcCcC'),T6('dcCcCcCcCcCC'),T6('dCcCcCcCcCcC'),T6('DDDDDDDDDDDD'),T6('dCcCcCcCcCcC'),T6('dcCcCcCcCcCC'),
  T6('dCcCcCcCcCcC'),T6('DDDDDDDDDDDD'),T6('dcCcCcCcCcCC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
 shirt:[T7('dcxxxxxxcC'),T6('dCCCCCCCCCCC'),...rep(7,T6('dccccccccccC')),T6('dccccccccccC'),T6('ZZZZZZZZZZZZ')],
 blazer:[T7('dcCxxxxCcC'),...rep(5,T6('dccccccccccC')),...rep(3,T6('dcccccCccccC')),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
 coat:[T7('dcCiiiiCcC'),...rep(5,T6('dccccccccccC')),T6('dccCCCCCCccC'),...rep(6,T6('dcccccCccccC')),T6('CCCCCCCCCCCC')],
 sweater:[T7('dcCxxxxCcC'),...rep(4,T6('dccccccccccC')),T6('qqqqqqqqqqqQ'),...rep(3,T6('dccccccccccC')),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
 foreman:[T7('dcCxxxxCcC'),...rep(6,T6('dccccccccccC')),T6('ZZZZZZZZZZZZ'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('CCCCCCCCCCCC')],
};
// Áo vẽ ở bề rộng 12 cho dễ đọc, rồi thu còn 10 ô (cột 7-16; hàng vai 8 ô) bằng cách bỏ cột thứ hai từ mỗi mép:
// vai rộng bằng đầu, thân thon như người thật (thân 12 ô cộng hai tay rộng hơn cả đầu, trông như cái hộp)
const narrow=r=>{const a=r.search(/[^.]/);if(a<0)return r;const s=r.slice(a).replace(/\.+$/,'');
 return s.length<4?r:at(a+1,s[0]+s.slice(2,s.length-2)+s[s.length-1])};
[TORSO_F,TORSO_B].forEach(set=>Object.keys(set).forEach(k=>{set[k]=set[k].map(narrow)}));
// Người đứng: ba hàng trên thắt lưng hẹp 1 ô mỗi bên (eo), tay tách khỏi người ở đó; áo blouse, áo khoác quản đốc thì suông
const WAIST_FROM=7, WAIST_TO=9, STRAIGHT=['coat','foreman'];
const waistRow=s=>at(8,'d'+s.slice(9,15)+'C');
const torsoStand=(set,kind)=>STRAIGHT.includes(kind)?set[kind]:set[kind].map((r,i)=>i>=WAIST_FROM&&i<=WAIST_TO?waistRow(r):r);
// Lưng người ngồi: rộng thêm 1 ô mỗi bên (cột 6-17), kéo dài thân; phần dưới khuất sau ghế
const widen=r=>{const a=r.search(/[^.]/),b=r.length-1-[...r].reverse().join('').search(/[^.]/);return r.slice(0,a-1)+r[a]+r.slice(a,b+1)+r[b]+r.slice(b+2)};
function torsoSit(kind){const b=TORSO_B[kind],rows=b.slice(0,9);while(rows.length<16)rows.push(b[8]);return rows.map(widen)}

/* ----- tay, chân, đồ cầm (lưới cả người) ----- */
// tay 3 ô ôm sát thân (cột 4-6, 17-19), bàn tay hàng 25-27
const HAND_L=[at(4,'ssS'),at(4,'ssS'),at(5,'S')], HAND_R=[at(17,'ssS'),at(17,'ssS'),at(18,'S')];
const ARM_L=[at(5,'cC'),...rep(7,at(4,'dcC')),at(4,'CCC'),...HAND_L], ARM_R=[at(17,'cC'),...rep(7,at(17,'cCC')),at(17,'CCC'),...HAND_R]; // vai tròn: hàng đầu khuyết góc ngoài
// giơ hai tay reo mừng: chéo từ vai ra ngoài, bàn tay trên cao
const ARM_UP_L=[at(2,'ssS'),at(2,'ssS'),at(2,'CCC'),...rep(2,at(2,'dcC')),...rep(3,at(3,'dcC')),...rep(5,at(4,'dcC'))];
const ARM_UP_R=[at(19,'ssS'),at(19,'ssS'),at(19,'CCC'),...rep(2,at(19,'cCC')),...rep(3,at(18,'cCC')),...rep(5,at(17,'cCC'))];
const ARM_RAISE_R=[at(17,'ssS'),at(17,'ssS'),at(17,'CCC'),...rep(10,at(17,'cCC'))]; // giơ thẳng (giơ tờ giấy), hàng 3-15
// người ngồi quay lưng: hai tay vươn lên bàn phím (hàng 4-16); giơ tay hỏi: tay phải thẳng lên, vẫn nối vai (hàng -8..14)
const SIT_ARM_L=[at(3,'ssS'),at(3,'ssS'),at(3,'CCC'),...rep(10,at(3,'dcC'))];
const SIT_ARM_R=[at(18,'ssS'),at(18,'ssS'),at(18,'CCC'),...rep(10,at(18,'cCC'))];
const SIT_ARM_UP=[at(18,'ssS'),at(18,'ssS'),at(18,'CCC'),...rep(20,at(18,'cCC'))];
// hai chân 5 ô sát nhau (cột 7-11, 12-16), cách một nét viền; giày nhô ra ngoài 1 ô
const LEG_L=[...rep(8,at(7,'llllL')),at(7,'LLLLL'),at(7,'bbbbB'),at(6,'bBbbbb'),at(6,'OOOOOO')];
const LEG_R=[...rep(8,at(12,'llllL')),at(12,'LLLLL'),at(12,'bbbbB'),at(12,'bbbbBb'),at(12,'OOOOOO')];
const SKIRT=[at(7,'pppppppppP'),at(7,'pppppppppP'),at(6,'pppppppppppP'),at(5,'pPpppPppPpppPP'),at(5,'PPPPPPPPPPPPPP')];
const SIT_LEGS=[...rep(3,at(7,'ppppPppppP')),at(7,'PPPPPPPPPP'),...rep(4,at(7,'llllLllllL')),at(7,'bbbbBbbbbB'),at(7,'OOOOOOOOOO')];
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
// Đầu nhìn thẳng: da, mặt, râu, tóc, phụ kiện (kính sau tóc, mũ len, tai nghe sau cùng); mắt là lớp riêng (chớp mắt)
function headFront(L,role){
 const hair=HAIR_FRONT[L.style]||HAIR_FRONT.short;
 const g=gridOver(HEAD_GRID,L.style==='bald'?BALD_SHINE:[],L.fem?FACE_F:FACE_M,L.beard==='beard'?ACC_BEARD:L.beard==='mustache'?ACC_MUSTACHE:[],
  hair,L.earring?ACC_EARRING:[],L.clip?ACC_CLIP:[],L.glasses||role==='reviewer'?ACC_GLASSES:[],L.beanie?ACC_BEANIE:[],
  role==='master'?ACC_HEADSET_F:[]);
 return [fpart(g,0),fpart(L.fem?EYES_F:EYES_M,0,'eyes')];
}
const headBack=(L,role)=>fpart(gridOver(HEAD_GRID,hairBack(L.style),L.beanie?ACC_BEANIE:[],role==='master'?ACC_HEADSET_B:[]),0);
// Thân dưới đứng: hai chân (lớp legL/legR cho bước đi), váy phủ lên (áo blouse dài thì che váy)
function legsStand(L,o){
 const ps=[fpart(LEG_L,26,'legL'),fpart(LEG_R,26,'legR')];
 if(L.skirt&&o.kind!=='coat')ps.push(fpart(SKIRT,25));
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

// Người ngồi quay lưng lại, nhìn vào màn hình. y: đỉnh đầu.
// pose: type (gõ phím), wait (gõ ngón tay chờ), idle (gật gù), hand (giơ tay hỏi), stretch (vươn vai, hoạt hình vui)
function sitBack(cx,y,L0,role,color,pose){
 const L=fullLook(L0),o=outfitOf(role,color,L);
 const inner=memoSprite(memoKey(L,role,color,'sit/'+pose),()=>{
  const ps=[];
  if(pose==='stretch')ps.push(fpart(ARM_UP_L,4,'armL'),fpart(ARM_UP_R,4,'armR'));
  else{ps.push(fpart(SIT_ARM_L,4,'armL'));if(pose!=='hand')ps.push(fpart(SIT_ARM_R,4,'armR'))}
  ps.push(fpart(torsoSit(o.kind),14),headBack(L,role));
  if(pose==='hand')ps.push(fpart(SIT_ARM_UP,-8,'armR'));
  return spriteSvg(ps,pplPal(L,o))});
 return figAt(cx,y,'<g class="sit '+pose+'">'+inner+'</g>');
}
// Người đứng nhìn thẳng. hold: cup (cốc nước), paper (giơ tờ giấy), lens (kính lúp) hoặc rỗng.
// Hoạt hình vui thêm: cheer (giơ hai tay reo mừng), book (cầm sách đọc), sit (ngồi nhìn thẳng: sofa, ghế lười)
function standFront(cx,y,L0,role,color,hold){
 const L=fullLook(L0),o=outfitOf(role,color,L);
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'front/'+hold),()=>{
  const ps=hold==='sit'?[]:legsStand(L,o);
  ps.push(fpart(torsoStand(TORSO_F,o.kind),15));
  if(hold==='sit')ps.push(fpart(SIT_LEGS,25));
  if(hold==='book')ps.push(fpart(PROP_BOOK,22,'','',5));
  if(hold==='cheer')ps.push(fpart(ARM_UP_L,4),fpart(ARM_UP_R,4));
  else{ps.push(fpart(ARM_L,16));
   if(hold==='paper')ps.push(fpart(PROP_PAPER,-5,'wave','',14),fpart(ARM_RAISE_R,3,'wave'));
   else if(hold==='cup')ps.push(fpart(PROP_CUP,22,'sip','',18),fpart(ARM_R,16,'sip'));
   else if(hold==='lens')ps.push(fpart(PROP_LENS,15,'','',19),fpart(ARM_R,16));
   else ps.push(fpart(ARM_R,16))}
  ps.push(...headFront(L,role));
  return spriteSvg(ps,pplPal(L,o))}));
}
// Người đứng quay lưng (ngắm cửa sổ, pha cà phê, mua nước…): cùng khung với standFront
function standBack(cx,y,L0,role,color){
 const L=fullLook(L0),o=outfitOf(role,color,L);
 return figAt(cx,y,memoSprite(memoKey(L,role,color,'back'),()=>spriteSvg(legsStand(L,o).concat([
  fpart(torsoStand(TORSO_B,o.kind),15),fpart(ARM_L,16),fpart(ARM_R,16),headBack(L,role)]),pplPal(L,o))));
}
// Quản đốc (06-foreman.js): cả người là sprite; tay phải theo dáng, roi và tiếng còi vẽ thêm bằng nét ở 06-foreman.js.
// Mũ thấp (đỉnh y-2): cả người cao 40, lọt dải sàn dưới tường và kênh giữa hai hàng khối
const FOREMAN_LOOK={key:'foreman',style:'short',hair:'#4a2e1c',skin:'#e8b585',shoe:'#1d1612',pants:'#2b2b33'};
const FM_ARM_FWD=[at(17,'cCcccccsS'),at(17,'CCCCCCCsS')]; // quất roi: tay duỗi ngang ra trước (hàng 16-17)
const FM_ARM_WHISTLE=[at(13,'ssSuu'),at(13,'ssSuu'),at(15,'cCC'),at(16,'cCC'),...rep(6,at(17,'cCC'))]; // tay đưa còi lên miệng (hàng 11-20)
function foremanBody(pose){
 const L=fullLook(FOREMAN_LOOK),o=outfitOf('foreman','',L);
 return figAt(0,0,memoSprite('foreman|'+pose,()=>{
  const torso=pose==='whistle'?TORSO_F.foreman.map(r=>r.replace(/R/g,'c').replace(/uu/,'cc')):TORSO_F.foreman;
  const arm=pose==='raise'?fpart(ARM_RAISE_R,3):pose==='crack'?fpart(FM_ARM_FWD,16):pose==='whistle'?fpart(FM_ARM_WHISTLE,11):fpart(ARM_R,16);
  const head=gridOver(HEAD_GRID,FM_FACE,HAIR_FRONT.short.map((r,i)=>i<2?'':r));
  return spriteSvg([fpart(LEG_L,26,'legL'),fpart(LEG_R,26,'legR'),fpart(torso,15),fpart(ARM_L,16),fpart(head,0),fpart(FM_CAP,-2),
   fpart(FM_EYES,0,'eyes'),arm],pplPal(L,o))}));
}
