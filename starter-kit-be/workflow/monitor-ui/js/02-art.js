/* ---------- vẽ: tranh điểm ảnh bằng SVG (luật: skill pixel-ui, .claude/skills/pixel-ui/SKILL.md) ----------
   Một điểm ảnh nghệ thuật PX = 2 đơn vị cảnh. Góc chữ nhật là bậc thang, hình tròn là chồng hàng ngang (đĩa điểm
   ảnh), nét đầu vuông; CSS đặt shape-rendering: crispEdges cho mọi SVG cảnh. Mọi hàm vẽ phía sau đi qua đây. */
const PX=2;
const px=v=>Math.round(v/PX)*PX;
// Bảng màu (skill pixel-ui mục 3): chỉ dùng các màu này, màu tính năng, và sáng/tối một bậc bằng tint()
const PAL={ol:'#2b1d16',wood0:'#5a3420',wood1:'#7a4a2c',wood2:'#a86a3c',wood3:'#d0955a',
 plank0:'#b97d4b',plank1:'#c98d58',plank2:'#d9a06a',wall0:'#e9d9b8',wall1:'#f3e6c8',wall2:'#d8c39c',
 skirt0:'#8aa58a',skirt1:'#a8bea6',leaf0:'#3f7a3a',leaf1:'#5aa04a',leaf2:'#8ccf5a',pot0:'#a4512c',pot1:'#d9774a',
 sky0:'#5aa8e8',sky1:'#8cc8f2',sky2:'#c8e8fb',dusk0:'#5a4a8a',dusk1:'#d8706a',dusk2:'#f2b46a',
 night0:'#141a3a',night1:'#24305e',night2:'#3a4a7a',sun:'#ffe27a',lamp:'#ffd98a',
 metal0:'#6c7488',metal1:'#9aa3b5',metal2:'#d5d9e1',scr0:'#15142a',scr1:'#302c5c',paper:'#fbf7ec',parch:'#f4e7c9',
 ink:'#3b2a20',ink2:'#6b5c4e',run:'#3f9a4a',wait:'#e0a020',bad:'#d64545',
 // Mùa lễ và pháo hoa: đỏ lễ (đèn lồng, băng rôn, quả châu) tách khỏi đỏ trạng thái `bad` để đồ trang trí không bị đọc
 // thành lỗi; vàng kim (sao, viền, hoa mai); hồng hoa đào. Không có sẵn trong bảng nên thêm (skill pixel-ui mục 3)
 xred:'#c8323c',gold:'#e8a830',pink:'#f4a3c0',
 // Kiến trúc & nội thất văn phòng (để đổi theme đồng bộ 100%, giữ mặc định khớp y hệt theme Gỗ ấm gốc)
 trim:'#8a5a3a',trimHi:'#a87250',trimLo:'#5e3820',skirtHi:'#c6d6c4',skirtLine:'#91aa8f',
 deskTop:'#efd2a0',deskFront:'#b9824e',deskLeg:'#9a6a3e',
 door0:'#c88050',door1:'#d99a68',doorOpen:'#2c201a',curtain0:'#e07a6a',curtain1:'#c25a4a',winFrame:'#f4efe6',winSill:'#d9cbb2',
 aisle0:'#a3373a',aisle1:'#c9585a',aisleTrim:'#e0b65a',sofa0:'#5b7fbf',sofa1:'#6f93d3',sofaLine:'#4f6fa8',
 loungeRug:'#7b9ac9',loungeRugEdge:'#5a78a8',chair0:'#4f5669',chair1:'#3d4250',chairBase:'#2f333d',
 bossChair0:'#4a3b6b',bossChair1:'#6a5a95',
 boardBg:'#fbfbf8',boardFrame:'#c9ced8',boardInk:'#3b2a20',boardInk2:'#6b5c4e',boardBad:'#b23030',
 vendBody:'#c94040',vendGlass:'#1f2a45',shelf0:'#8a5634',shelf1:'#a06a42',lampShade:'#ffe9b0',sel:'#ffe066',
 lblBg:'rgba(43,33,27,.88)',lblFg:'#fff6e6',lblRun:'#8ff0b8',lblWait:'#ffd27a',lblIdle:'#ddd3c5',lblBad:'#ff9c9c',
 bubRunBg:'#ffffff',bubRunFg:'#1f7a4d',bubWaitBg:'#fff6dc',bubWaitFg:'#9a5a00',bubIdleBg:'#efe9df',bubIdleFg:'#8a8278',bubBadBg:'#ffe6e3',bubBadFg:'#b23030',
 codeG:'#55d27a',codeR:'#e05a5a',nightVeil:'rgba(20,30,70,.18)',floorEmptyFg:'#3b2a20'};
let OL=PAL.ol; // viền động theo theme hiện tại
const R=(x,y,w,h,c,ex)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"'+(ex||'')+'/>';
// Chữ nhật góc bậc thang: r >= 1 khuyết một ô PX mỗi góc, r >= 3PX khuyết hai bậc. Không bao giờ ra góc tròn
function RR(x,y,w,h,r,c,ex){
 const steps=r>=3*PX&&w>=6*PX&&h>=6*PX?2:r>=1&&w>=3*PX&&h>=3*PX?1:0;
 if(!steps)return R(x,y,w,h,c,ex);
 const s=PX,x2=x+w,y2=y+h;
 const d=steps===1
  ?'M'+(x+s)+' '+y+'H'+(x2-s)+'V'+(y+s)+'H'+x2+'V'+(y2-s)+'H'+(x2-s)+'V'+y2+'H'+(x+s)+'V'+(y2-s)+'H'+x+'V'+(y+s)+'H'+(x+s)+'Z'
  :'M'+(x+2*s)+' '+y+'H'+(x2-2*s)+'V'+(y+s)+'H'+(x2-s)+'V'+(y+2*s)+'H'+x2+'V'+(y2-2*s)+'H'+(x2-s)+'V'+(y2-s)+'H'+(x2-2*s)+'V'+y2
   +'H'+(x+2*s)+'V'+(y2-s)+'H'+(x+s)+'V'+(y2-2*s)+'H'+x+'V'+(y+2*s)+'H'+(x+s)+'V'+(y+s)+'H'+(x+2*s)+'Z';
 return '<path d="'+d+'" fill="'+c+'"'+(ex||'')+'/>';
}
// Đĩa điểm ảnh: các hàng ngang cao PX theo lưới chung; quá nhỏ thì là một ô PX
function discPath(cx,cy,rx,ry){
 if(!(rx>0&&ry>0))return '';
 const top=Math.floor((cy-ry)/PX)*PX,bot=Math.ceil((cy+ry)/PX)*PX;let d='';
 // Độ rộng mỗi hàng tính ở mép hàng gần tâm nhất: đĩa nhỏ ra bát giác đầy đặn, không thành dấu cộng
 for(let y=top;y<bot;y+=PX){const near=y+PX<=cy?y+PX:y>=cy?y:cy,t=(near-cy)/ry;if(Math.abs(t)>=1)continue;
  const hw=rx*Math.sqrt(1-t*t),x0=px(cx-hw),x1=px(cx+hw);if(x1>x0)d+='M'+x0+' '+y+'h'+(x1-x0)+'v'+PX+'h'+(x0-x1)+'z'}
 return d||'M'+Math.floor(cx/PX)*PX+' '+Math.floor(cy/PX)*PX+'h'+PX+'v'+PX+'h'+(-PX)+'z';
}
// Tách phần viền (stroke…) khỏi thuộc tính thêm: đĩa điểm ảnh vẽ viền bằng một đĩa to hơn phía sau, không bằng nét
const STROKE_ATTR=/\s(stroke|stroke-width|stroke-linejoin|stroke-linecap|stroke-dasharray|stroke-opacity)="[^"]*"/g;
function disc(cx,cy,rx,ry,c,ex){
 ex=ex||'';const sc=(ex.match(/\sstroke="([^"]*)"/)||[])[1],rest=ex.replace(STROKE_ATTR,'');
 let s='';
 if(sc&&sc!=='none'){
  // Viền: đĩa to hơn một ô; hình rỗng (fill none, như thảm tròn) thì chỉ còn vòng viền
  const outer=discPath(cx,cy,rx+PX/2,ry+PX/2);
  s+=c==='none'?'<path d="'+outer+discPath(cx,cy,rx-PX/2,ry-PX/2)+'" fill="'+sc+'" fill-rule="evenodd"/>':'<path d="'+outer+'" fill="'+sc+'"/>';
 }
 if(c!=='none')s+='<path d="'+discPath(cx,cy,rx-(sc&&sc!=='none'?PX/2:0),ry-(sc&&sc!=='none'?PX/2:0))+'" fill="'+c+'"/>';
 return rest.trim()?'<g'+rest+'>'+s+'</g>':s;
}
const E=(cx,cy,rx,ry,c,ex)=>disc(cx,cy,rx,ry,c,ex);
const C=(cx,cy,r,c,ex)=>disc(cx,cy,r,r,c,ex);
const P=(d,c,ex)=>'<path d="'+d+'" fill="'+c+'"'+(ex||'')+'/>';
const LN=(d,c,w)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+Math.max(PX/2,Math.round((w||1)/(PX/2))*(PX/2))+'" stroke-linecap="square" stroke-linejoin="miter"/>';
const K=w=>' stroke="'+PAL.ol+'" stroke-width="'+(w&&w<1?PX/2:Math.max(PX/2,Math.round((w||1)/(PX/2))*(PX/2)))+'" stroke-linejoin="miter"';
// Khối ba tông (skill mục 5): sáng một hàng trên và một cột trái, tối một cột phải và một hàng dưới
function shade(x,y,w,h,c){
 const hi=tint(c,.18),lo=tint(c,-.22);
 return R(x,y,w,h,c)+R(x,y,w,PX,hi)+R(x,y,PX,h,hi)+R(x+w-PX,y,PX,h,lo)+R(x,y+h-PX,w,PX,lo);
}
// Vùng chuyển tông bằng ô cờ, thay cho dải màu mượt
const dither=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" mask="url(#dithm)"/>';
const T=(x,y,s,c,t,a)=>'<text x="'+x+'" y="'+y+'" font-size="'+s+'" fill="'+c+'" text-anchor="'+(a||'middle')+'">'+esc(t)+'</text>';
const ROT=(a,x,y)=>' transform="rotate('+a+' '+x+' '+y+')"';
// Làm tối (k<0) hay sáng (k>0) một màu #rrggbb
const tint=(h,k)=>{const n=parseInt(h.slice(1),16),f=v=>Math.round(k<0?v*(1+k):v+(255-v)*k);return '#'+[n>>16,(n>>8)&255,n&255].map(v=>f(v).toString(16).padStart(2,'0')).join('')};
// Dải màu bậc thang: các điểm dừng trùng vị trí, ra các dải màu đặc (không chuyển mượt)
function bands(id,attrs,cols,op){
 const n=cols.length;let s='<linearGradient id="'+id+'" '+attrs+'>';
 cols.forEach((c,i)=>{const o=op?' stop-opacity="'+op[i]+'"':'';s+='<stop offset="'+(i/n)+'" stop-color="'+c+'"'+o+'/><stop offset="'+((i+1)/n)+'" stop-color="'+c+'"'+o+'/>'});
 return s+'</linearGradient>';
}
// Tham số trên địa chỉ trang (chỉ để xem thử). Trình duyệt chặn hay không có location thì coi như không có
const urlParam=k=>{try{return new URLSearchParams(location.search).get(k)}catch(e){return null}};
// Buổi trong ngày theo giờ máy (skill mục 8). Ép giờ để thử: window.PIXEL_HOUR trong console, hay ?gio=21 trên địa chỉ trang
const FORCE_HOUR=(v=>v!=null&&/^\d{1,2}$/.test(v)&&+v<24?+v:null)(urlParam('gio'));
function dayPhase(){
 const h=typeof window.PIXEL_HOUR==='number'?window.PIXEL_HOUR:FORCE_HOUR!=null?FORCE_HOUR:new Date().getHours();
 return h>=19||h<5?'night':h<7?'dawn':h<17?'day':'dusk';
}
// Mùa lễ để trang trí (tính một lần mỗi lần dựng cảnh): 'noel' cả tháng 12; 'tet' từ TET_BEFORE ngày trước tới TET_AFTER ngày
// sau mùng 1 Tết; '' ngày thường. Ngày Tết theo âm lịch không tính được bằng Date nên ghi tay trong TET_DAY (hết bảng thì
// không trang trí Tết nữa, thêm năm mới vào bảng). force: 'noel' | 'tet' | 'khong' (?mua=… trên địa chỉ trang, để xem thử)
const TET_DAY={2026:'2026-02-17',2027:'2027-02-06',2028:'2028-01-26',2029:'2029-02-13',2030:'2030-02-03',2031:'2031-01-23',2032:'2032-02-11'};
const TET_BEFORE=10,TET_AFTER=7,DAY_MS=864e5;
const FORCE_SEASON=(v=>v==='noel'||v==='tet'||v==='khong'?v:null)(urlParam('mua'));
function seasonOf(d,force){
 if(force)return force==='khong'?'':force;
 const day=new Date(d.getFullYear(),d.getMonth(),d.getDate());
 for(const y of [d.getFullYear(),d.getFullYear()+1]){
  if(!TET_DAY[y])continue;
  const [ty,tm,td]=TET_DAY[y].split('-').map(Number);
  // làm tròn: ngày có đổi giờ mùa hè (máy đặt múi giờ khác) dài 23 hay 25 giờ
  const diff=Math.round((day-new Date(ty,tm-1,td))/DAY_MS);
  if(diff>=-TET_BEFORE&&diff<=TET_AFTER)return 'tet';
 }
 return d.getMonth()===11?'noel':'';
}
let SEASON='';
const skyBands=ph=>({day:[PAL.sky0,PAL.sky1,PAL.sky2],dawn:[PAL.dusk0,PAL.dusk2,PAL.sky2],dusk:[PAL.dusk0,PAL.dusk1,PAL.dusk2],night:[PAL.night0,PAL.night1,PAL.night2]}[ph]);
function defs(){const ph=dayPhase();return '<defs>'
 +bands('shd','x1="0" x2="1"',['#fff','#fff','#000'],[.22,0,.2])
 +bands('scr','x1="0" y1="0" x2="0" y2="1"',[PAL.scr1,PAL.scr0])
 +bands('sky','x1="0" y1="0" x2="0" y2="1"',skyBands(ph))
 +bands('wallg','x1="0" y1="0" x2="0" y2="1"',[PAL.wall1,PAL.wall0])
 // Quầng đèn đêm: ba vòng bậc thang
 +'<radialGradient id="glow"><stop offset="0" stop-color="'+PAL.lamp+'" stop-opacity=".5"/><stop offset=".4" stop-color="'+PAL.lamp+'" stop-opacity=".5"/><stop offset=".4" stop-color="'+PAL.lamp+'" stop-opacity=".28"/><stop offset=".72" stop-color="'+PAL.lamp+'" stop-opacity=".28"/><stop offset=".72" stop-color="'+PAL.lamp+'" stop-opacity=".12"/><stop offset="1" stop-color="'+PAL.lamp+'" stop-opacity=".12"/></radialGradient>'
 // Giấy dán tường: hoa thoi điểm ảnh và chấm, lặp 24 đơn vị
 +'<pattern id="wp" width="24" height="24" patternUnits="userSpaceOnUse">'+R(10,6,4,2,PAL.wall2)+R(8,8,8,2,PAL.wall2)+R(10,10,4,2,PAL.wall2)+R(0,22,2,2,PAL.wall2)+R(22,22,2,2,PAL.wall2)+R(22,0,2,2,PAL.wall2)+R(0,0,2,2,PAL.wall2)+'</pattern>'
 // Sàn ván gỗ: hai hàng ván so le, mạch tối, vân gỗ là các vệt ngang điểm ảnh
 +'<pattern id="fl" width="96" height="24" patternUnits="userSpaceOnUse">'+R(0,0,96,12,PAL.plank2)+R(0,12,96,12,PAL.plank1)
  +R(0,0,96,2,PAL.plank0)+R(0,12,96,2,PAL.plank0)+R(60,2,2,10,PAL.plank0)+R(22,14,2,10,PAL.plank0)
  +R(6,6,14,2,tint(PAL.plank2,.12))+R(30,4,10,2,tint(PAL.plank2,.12))+R(70,8,12,2,tint(PAL.plank2,-.06))
  +R(30,18,16,2,tint(PAL.plank1,-.08))+R(66,16,10,2,tint(PAL.plank1,.1))+R(4,20,8,2,tint(PAL.plank1,-.08))+'</pattern>'
 // Mặt nạ ô cờ cho dither()
 +'<pattern id="dith" width="'+(2*PX)+'" height="'+(2*PX)+'" patternUnits="userSpaceOnUse">'+R(0,0,PX,PX,'#fff')+R(PX,PX,PX,PX,'#fff')+'</pattern>'
 +'<mask id="dithm" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="url(#dith)"/></mask>'
 +'</defs>'}
/* ---------- tường, sàn ---------- */
function wall(){
 let s=R(0,0,W,76,'url(#wallg)')+R(0,0,W,76,'url(#wp)')+R(0,0,W,8,PAL.wood1)+R(0,8,W,2,PAL.trimLo)
  +R(0,76,W,36,PAL.skirt1)+R(0,73,W,4,PAL.skirt0)+R(0,73,W,1,PAL.skirtHi);
 for(let x=4;x<W;x+=44)s+=RR(x,82,36,24,2,'none',' stroke="'+PAL.skirtLine+'" stroke-width="1.2"');
 return s+R(0,111,W,7,PAL.trim)+R(0,111,W,1.5,PAL.trimHi)+R(0,117,W,1,PAL.trimLo);
}
function bunting(x0,x1,y,sag){const c=['#e05555','#f2c14e','#4fa35a','#3f7ee0','#9a5fd6'];
 let s=LN('M'+x0+' '+y+' Q'+(x0+x1)/2+' '+(y+sag*2)+' '+x1+' '+y,PAL.wood1,.8);const n=Math.floor((x1-x0)/13);
 for(let i=1;i<n;i++){const t=i/n,x=x0+(x1-x0)*t,yy=y+4*sag*t*(1-t);s+=P('M'+(x-4)+' '+yy+' l8 0 l-4 8z',c[i%c.length],K(.5))}return s}
function plantSmall(x,b){return E(x-2.6,b-10,2,4.2,PAL.leaf1,K(.5)+ROT(-28,x-2.6,b-10))+E(x+2.6,b-10,2,4.2,tint(PAL.leaf1,.12),K(.5)+ROT(28,x+2.6,b-10))+E(x,b-12,2,4.6,PAL.leaf0,K(.5))
 +RR(x-4,b-7,8,7,1.5,PAL.pot1,K(.7))+R(x-3.5,b-6.3,7,1.2,tint(PAL.pot1,.22))}
function plantBig(x,b){let s='';
 [[-8,-30,-32],[8,-30,32],[-5,-40,-12],[5,-40,12],[0,-46,0],[-11,-21,-55],[11,-21,55]].forEach(([dx,dy,a],i)=>s+=E(x+dx,b+dy,4.2,10.5,i%2?PAL.leaf1:PAL.leaf0,K(.6)+ROT(a,x+dx,b+dy)));
 return s+P('M'+(x-9)+' '+(b-16)+' l18 0 l-3 16 l-12 0z',PAL.pot1,K(.9))+RR(x-10.5,b-19,21,4.5,1.5,PAL.pot0,K(.8))}
function bookshelf(x,y,w,h){const cols=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6','#e07a1f','#2fa3a3'];
 let s=RR(x,y,w,h,2,PAL.shelf0,K(1))+R(x+3,y+3,w-6,h-6,PAL.wood0);const n=3,sh=(h-6)/n;
 for(let r=0;r<n;r++){const base=y+3+(r+1)*sh-3;let bx=x+5,i=0;
  while(bx<x+w-10){const bw=3+((r*5+i*3)%3),bh=sh-6-((i*7+r*3)%4),c=cols[(i+r*2)%cols.length];
   if((i+r)%5===4){s+=P('M'+bx+' '+base+' l'+bw+' 0 l4 '+(1-bh)+' l'+(-bw)+' 0z',c,K(.4));bx+=bw+5}
   else{s+=RR(bx,base-bh,bw,bh,.6,c,K(.4))+R(bx+.6,base-bh+2,bw-1.2,1,'rgba(255,255,255,.4)');bx+=bw+.8}i++}
  s+=R(x+3,base,w-6,3,PAL.shelf1)}
 return s+plantSmall(x+w-11,y)+RR(x+6,y-6,12,6,1,'#3f7ee0',K(.5))+RR(x+7,y-10,10,4,1,'#e05555',K(.5))}
function cooler(x){return RR(x+4,38,18,24,7,'#8fd3f4',K(1))+RR(x+7,41,4,16,2,'rgba(255,255,255,.55)')+R(x+9,61,8,3,'#6fb6dc')
 +RR(x,62,26,50,3,PAL.metal2,K(1))+R(x+2,64,22,3,'rgba(255,255,255,.45)')+RR(x+4,70,18,12,2,PAL.metal1,K(.6))+C(x+9,76,1.7,'#e05555')+C(x+17,76,1.7,'#3f7ee0')+RR(x+5,86,16,3,1,PAL.metal1)
 +P('M'+(x+28)+' '+80+' l6 0 l-1 8 l-4 0z',PAL.paper,K(.5))+P('M'+(x+28)+' '+86+' l6 0 l-1 8 l-4 0z',PAL.paper,K(.5))}
function pantry(x){return RR(x,84,38,28,2,PAL.deskFront,K(1))+R(x+19,86,1,24,PAL.trim)+C(x+16,97,1,PAL.trimLo)+C(x+22,97,1,PAL.trimLo)+RR(x-2,80,42,5,1.5,PAL.trim,K(.8))
 +RR(x+3,54,20,26,3,PAL.chair1,K(1))+RR(x+6,57,14,6,1.5,PAL.codeG)+R(x+11,66,4,3,PAL.ol)+RR(x+9,71,8,8,1.2,PAL.paper,K(.6))
 +RR(x+26,72,6,8,1.5,'#e05555',K(.6))+RR(x+32,74,5,6,1.5,'#3f7ee0',K(.6))}
// snow: tuyết rơi ngoài cửa sổ (Noel), đồi phủ tuyết; blink: được chuyển động thì tuyết rơi bằng ba khung hình nối nhau
// (steps), không thì chỉ khung đầu, đứng yên
function windowPane(x,y,w,h,snowSeason,blink){
 // thời tiết bạn chọn bằng cách bấm cửa sổ (07-widgets.js): tuyết, mưa, quang đãng; tự động thì theo mùa như trước
 const snow=wgSnowy(snowSeason);
 let s=RR(x,y,w,h,2,PAL.winFrame,K(1))+R(x+3,y+3,w-6,h-6,'url(#sky)');
 const ph=dayPhase();
 if(NIGHT){s+=C(x+w-18,y+13,5,PAL.lamp)+C(x+w-16,y+12,4.4,PAL.night1);[[8,9],[22,18],[35,8],[48,22],[15,30],[58,12]].forEach(([a,b])=>s+=C(x+a,y+b,.8,'#fff'))}
 // sáng sớm mặt trời thấp bên trái, chiều tối bên phải, nửa khuất sau đồi; mây nhuộm màu giấy ấm
 else if(ph==='dawn'||ph==='dusk'){const sx=ph==='dawn'?x+20:x+w-20;
  s+=C(sx,y+h-14,7,PAL.dusk2)+C(sx,y+h-14,5,PAL.sun)+E(x+(ph==='dawn'?52:24),y+12,8,3,PAL.wall1)+E(x+(ph==='dawn'?58:30),y+10,5,3,PAL.wall1)}
 else s+=C(x+w-18,y+12,5,PAL.sun)+E(x+20,y+14,8,3.5,'#fff')+E(x+26,y+12,6,4,'#fff')+E(x+50,y+24,7,3,'#fff');
 s+=wgRainFx(x,y,w,h,blink,snowSeason);
 if(snow)s+=snowFall(x,y,w,h,blink);
 s+=P('M'+(x+3)+' '+(y+h-3)+' q'+(w*.25)+' -14 '+(w*.5)+' -6 q'+(w*.25)+' -10 '+(w*.5-6)+' -2 l0 8z',snow?(NIGHT?PAL.metal1:PAL.paper):NIGHT?tint(PAL.leaf0,-.4):PAL.leaf2);
 s+=R(x+w/2-1.5,y+2,3,h-4,PAL.winFrame)+R(x+2,y+h/2-1.5,w-4,3,PAL.winFrame);
 const cur=(cx,f)=>P('M'+cx+' '+(y-4)+' l'+(f*14)+' 0 q'+(f*-4)+' '+(h*.5)+' '+(f*-2)+' '+(h+4)+' l'+(f*-12)+' 0z',PAL.curtain0,K(.8))
  +LN('M'+(cx+f*5)+' '+y+' l'+(-f)+' '+h,PAL.curtain1,.8)+LN('M'+(cx+f*9)+' '+y+' l'+(-f*2)+' '+(h-2),PAL.curtain1,.8);
 return s+LN('M'+(x-8)+' '+(y-4)+' l'+(w+16)+' 0',PAL.wood1,2.2)+cur(x-6,1)+cur(x+w+6,-1)+RR(x-4,y+h,w+8,4,1.5,PAL.winSill,K(.8))}
// Đồng hồ treo tường: kim chạy khi watch.sh đang chạy, đứng yên khi nó tắt
function clock(cx,cy,run){let s=C(cx,cy,12,PAL.wood1,K(1))+C(cx,cy,10,PAL.paper);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;s+=C(cx+Math.sin(a)*8,cy-Math.cos(a)*8,i%3?.6:1,PAL.ink2)}
 const o=' style="transform-origin:'+cx+'px '+cy+'px"';
 return s+'<g class="'+(run?'hhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l5 0',PAL.ink,1.6)+'</g><g class="'+(run?'mhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l0 -8',PAL.bad,1.1)+'</g>'+C(cx,cy,1.3,PAL.ol)}
// Cửa: mở khi có việc chờ bạn
function door(x,open){const y=24,w=50,h=88;let s=RR(x-4,y-4,w+8,h+4,2,PAL.wood1,K(1));
 if(open)s+=R(x,y,w,h,PAL.doorOpen)+P('M'+x+' '+(y+h)+' l0 '+(-h)+' l'+(w*.35)+' -6 l0 '+(h+10)+'z',PAL.door0,K(.8))+C(x+w*.3,y+h*.55,1.5,PAL.gold);
 else s+=RR(x,y,w,h,1,PAL.door0)+RR(x+6,y+8,w-12,30,2,PAL.door1,K(.6))+RR(x+6,y+46,w-12,34,2,PAL.door1,K(.6))+C(x+w-8,y+h*.55,2,PAL.gold,K(.5));
 return s}
function whiteboard(){return RR(362,12,148,96,3,PAL.boardFrame,K(1))+RR(366,16,140,88,1.5,PAL.boardBg)+RR(380,107,112,4,1.5,PAL.metal1,K(.6))+RR(390,104.5,10,3,1,'#e05555')+RR(402,104.5,10,3,1,'#3f7ee0')+RR(472,104,12,4,1,PAL.chairBase)}
function calendar(x,y){let s=RR(x,y,30,32,2,PAL.paper,K(.8))+RR(x,y,30,9,2,PAL.bad)+R(x,y+5,30,4,PAL.bad)+C(x+7,y,1.5,PAL.ink)+C(x+23,y,1.5,PAL.ink);
 for(let r=0;r<4;r++)for(let c=0;c<5;c++)s+=RR(x+3+c*5.2,y+12+r*5,3.6,3,.6,r===2&&c===3?PAL.bad:PAL.line);return s}
function poster(x,y){let s=RR(x,y,34,44,1.5,'#2f3d6b',K(1));
 [[5,6],[28,10],[8,30],[27,33],[18,5]].forEach(([a,b])=>s+=C(x+a,y+b,.7,'#fff'));
 return s+P('M'+(x+17)+' '+(y+7)+' q6 6 4 18 l-8 0 q-2 -12 4 -18z','#f4f1ea',K(.6))+C(x+17,y+17,2,'#8fd3f4',K(.4))
  +P('M'+(x+13)+' '+(y+21)+' l-4 6 l4 -1z','#e05555',K(.4))+P('M'+(x+21)+' '+(y+21)+' l4 6 l-4 -1z','#e05555',K(.4))+P('M'+(x+15)+' '+(y+26)+' l2 6 l2 -6z','#f2a03b')
  +T(x+17,y+40,6,'#ffe066','SHIP IT')}
function sconce(x,y){return RR(x-1.5,y,3,8,1,PAL.wood1)+P('M'+(x-6)+' '+(y+1)+' l12 0 l-3 -9 l-6 0z',PAL.lampShade,' class="lampShade"'+K(.8))}
// Lối đi thảm đỏ từ bàn của bạn chạy thẳng xuống
function aisle(x,y,w,h){let s=R(x,y,w,h,PAL.aisle0)+R(x+3,y,2,h,PAL.aisleTrim)+R(x+w-5,y,2,h,PAL.aisleTrim);for(let yy=y+10;yy<y+h-8;yy+=18)s+=P('M'+(x+w/2)+' '+yy+' l4 4 l-4 4 l-4 -4z',PAL.aisle1);return s}
// Thảm dưới mỗi dãy bàn, viền màu của tính năng
function rugBlock(x,y,w,h,c){return RR(x,y,w,h,8,c,' fill-opacity=".14" stroke="'+c+'" stroke-width="2"')+RR(x+5,y+5,w-10,h-10,5,'none',' stroke="'+c+'" stroke-opacity=".45" stroke-width="1" stroke-dasharray="5 4"')}
// Đồ đặt giữa hai bàn: cây, tủ hồ sơ, thùng rác (b: chân đồ vật)
function gapDeco(kind,x,b){
 if(kind===0)return '<g transform="translate('+x+','+b+') scale(.72)">'+plantBig(0,0)+'</g>';
 if(kind===1)return RR(x-7,b-28,14,28,1.5,PAL.metal1,K(.9))+R(x-6,b-19,12,1,PAL.metal0)+R(x-6,b-10,12,1,PAL.metal0)+RR(x-2.5,b-25,5,1.8,.9,PAL.metal2)+RR(x-2.5,b-16,5,1.8,.9,PAL.metal2)+RR(x-2.5,b-7,5,1.8,.9,PAL.metal2)+plantSmall(x,b-28);
 if(kind===2)return P('M'+(x-5)+' '+(b-11)+' l10 0 l-1.5 11 l-7 0z',PAL.metal0,K(.8))+C(x-1,b-12,2,PAL.paper,K(.4))+C(x+2,b-11.5,1.6,PAL.paper,K(.4));
 return ''}
// Góc nghỉ dưới cùng: thảm, đèn cây, sofa, ổ chó, ghế lười, kệ sách, máy in, máy bán nước. b: chân đồ vật
// Sofa hai chỗ (x: mép trái tựa lưng, b: chân sofa); chỗ ngồi ở x+26 và x+70. Dùng cho góc nghỉ và phòng chờ cột trái
function sofa(x,b){
 return RR(x,b-36,96,24,7,PAL.sofa0,K(1))+R(x+48,b-34,1,20,PAL.sofaLine)+RR(x+4,b-17,88,12,3,PAL.sofa1,K(1))+R(x+48,b-17,1,12,PAL.sofaLine)
  +RR(x-5,b-25,13,22,5,PAL.sofa0,K(1))+RR(x+88,b-25,13,22,5,PAL.sofa0,K(1))+RR(x+12,b-31,18,13,4,PAL.gold,K(.8)+ROT(-8,x+21,b-24))+RR(x+66,b-31,18,13,4,PAL.curtain0,K(.8)+ROT(8,x+75,b-24))
  +RR(x+2,b-4,4,4,1,PAL.trimLo)+RR(x+90,b-4,4,4,1,PAL.trimLo)}
// dx: cảnh rộng hơn 720 bao nhiêu; máy in, thùng rác, máy bán nước, cây ở góc phải dời theo bàn của bạn
function lounge(b,dx){dx=dx||0;let s=E(112,b-2,72,9,PAL.loungeRug,' fill-opacity=".55" stroke="'+PAL.loungeRugEdge+'" stroke-width="1.5"')+E(112,b-2,60,6,'none',' stroke="'+PAL.paper+'" stroke-opacity=".55" stroke-dasharray="4 3"');
 s+=LN('M22 '+b+' l0 -42',PAL.chairBase,1.6)+E(22,b,6,1.6,PAL.chairBase)+P('M14 '+(b-40)+' l16 0 l-4 -10 l-8 0z',PAL.lampShade,K(.8));
 s+=sofa(50,b);
 s+=RR(156,b-14,14,14,1.5,PAL.deskFront,K(.8))+E(163,b-15,7,1.5,PAL.deskTop,K(.6))+RR(160,b-21,6,6,1.5,PAL.paper,K(.5));
 s+=E(BED_X,b+3,17,6,PAL.trim,K(.9))+E(BED_X,b+2,13,3.8,PAL.parch)+RR(BED_X+19,b+2,8,2,1,PAL.paper,K(.4))+C(BED_X+19,b+2,1.5,PAL.paper,K(.4))+C(BED_X+27,b+2,1.5,PAL.paper,K(.4));
 s+=SEASON==='tet'?blossomTree(246,b,'mai'):plantBig(246,b);
 s+=E(290,b-8,14,9,'#e07a1f',K(1))+E(285,b-11,5,3,'rgba(255,255,255,.25)');
 s+=RR(322,b-30,70,30,2,PAL.shelf0,K(1))+R(325,b-27,64,24,PAL.wood0)+R(325,b-16,64,2,PAL.shelf1);
 for(let i=0;i<12;i++){const c=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6'][i%5];s+=RR(327+i*5,(i<6?b-25:b-13)+(i%3),4,(i<6?9:10)-(i%3),.6,c,K(.3))}
 s+=plantSmall(334,b-30)+RR(372,b-36,12,6,1,'#e05555',K(.5));
 if(dx)s+='<g transform="translate('+dx+',0)">';
 s+=RR(444,b-22,44,22,2,PAL.metal1,K(1))+R(447,b-14,38,1,PAL.metal0)+RR(448,b-36,36,14,2,PAL.metal2,K(.8))+RR(452,b-40,28,5,1,PAL.paper,K(.5))+C(478,b-30,1.3,PAL.codeG)+R(452,b-27,20,2,PAL.chair1);
 s+=P('M500 '+(b-12)+' l12 0 l-2 12 l-8 0z',PAL.metal0,K(.8))+C(504,b-13,2.2,PAL.paper,K(.4));
 s+=RR(538,b-52,40,52,3,PAL.vendBody,K(1))+RR(543,b-47,22,34,1.5,PAL.vendGlass);
 for(let r=0;r<3;r++)for(let c=0;c<3;c++)s+=RR(546+c*6.5,b-44+r*11,4.5,8,1.5,['#f2c14e','#4fa35a','#3f7ee0'][(r+c)%3]);
 s+=RR(568,b-44,6,14,1,PAL.parch,K(.4))+RR(545,b-10,18,5,1,PAL.ol);
 s+=plantBig(610,b);
 return s+(dx?'</g>':'')}
/* ---------- bàn ghế, đồ trên bàn ---------- */
function desk(x,y,w,front){let s='';
 if(front)s+=RR(x+3,y+8,w-6,24,2,PAL.deskFront,K(1))+R(x+7,y+12,w-14,1,PAL.wood2);
 else s+=RR(x+4,y+8,3.4,22,1,PAL.deskLeg,K(.6))+RR(x+w-7.4,y+8,3.4,22,1,PAL.deskLeg,K(.6));
 return s+RR(x,y,w,10,2.5,PAL.deskTop,K(1))+R(x+2,y+1.6,w-4,1.5,'rgba(255,255,255,.38)')+R(x+1.5,y+7,w-3,2,'rgba(0,0,0,.18)')}
// Màn hình trước mặt; đang làm thì có dòng code chạy. notes: giấy nhớ dán ở góc
function screen(x,y,on,run,c,notes){
 let s=R(x+14,y+21,4,5,PAL.chair0)+RR(x+8,y+25,16,3,1.5,PAL.chair0,K(.6))+RR(x,y,32,23,3,PAL.chair1,K(1))+RR(x+2.5,y+2.5,27,17,1.5,on?'url(#scr)':PAL.scr0);
 if(on&&!run)s+=RR(x+5,y+6,9,2,1,c,' opacity=".55"')+RR(x+5,y+10,14,2,1,PAL.codeG,' opacity=".4"');
 if(run)s+='<g class="code">'+RR(x+5,y+5,10,2,1,c)+RR(x+5,y+9,17,2,1,PAL.codeG)+RR(x+5,y+13,7,2,1,PAL.codeR)+RR(x+14,y+13,10,2,1,c)+'</g>';
 s+=P('M'+(x+20)+' '+(y+2.5)+' l7 0 l-10 17 l-7 0z','rgba(255,255,255,.07)');
 if(notes)s+=RR(x+25,y-2,6,6,.8,'#ffe066',K(.4)+ROT(8,x+28,y+1))+RR(x+26.5,y+4.5,5,5,.8,'#9fe0ff',K(.4)+ROT(-6,x+29,y+7));
 return s}
function keyboard(cx,y){let s=RR(cx-11,y,22,5.5,1.5,PAL.metal2,K(.7));for(let i=0;i<6;i++)s+=R(cx-9+i*3.2,y+1.4,2,1,PAL.metal1)+R(cx-8+i*3,y+3.2,2,1,PAL.metal1);return s}
function laptopBack(cx,y){return RR(cx-12,y-1.5,24,3,1.2,PAL.metal1,K(.6))+RR(cx-10.5,y-15,21,14,1.5,PAL.metal2,K(.8))+C(cx,y-8,1.6,PAL.paper)}
function cup(x,y,hot){return LN('M'+(x+7)+' '+(y+2)+' q3.2 0 3.2 2.6 q0 2.6 -3.2 2.6',PAL.ol,1)+RR(x,y,7,8,1.5,PAL.paper,K(.8))+E(x+3.5,y+1.2,2.8,.9,PAL.wood1)
 +(hot?'<g class="steam">'+RR(x+2,y-5,1.1,4,.55,'rgba(255,255,255,.8)')+RR(x+4.5,y-8,1.1,4,.55,'rgba(255,255,255,.65)')+'</g>':'')}
function lensProp(x,y){return LN('M'+(x+5)+' '+(y+4)+' l3.5 2.5',PAL.wood1,1.6)+C(x+3,y+2,3,'#bfe3f5',K(.8))+C(x+2,y+1,.8,'#fff')}
function papers(x,y){return RR(x+1,y+1,13,8,1,PAL.parch,K(.6)+ROT(-7,x+7,y+5))+RR(x,y,13,8,1,PAL.paper,K(.6))+LN('M'+(x+3)+' '+(y+3)+' l7 0 M'+(x+3)+' '+(y+5.5)+' l5 0',PAL.metal1,.8)}
function bug(x,y){return '<g class="bug">'+LN('M'+(x+2)+' '+(y+1)+' l-2 -2 M'+(x+5)+' '+(y+1)+' l0 -2.5 M'+(x+8)+' '+(y+1)+' l2 -2 M'+(x+2)+' '+(y+7)+' l-2 2 M'+(x+5)+' '+(y+7)+' l0 2.5 M'+(x+8)+' '+(y+7)+' l2 2',PAL.ol,.8)
 +E(x+5,y+4,5,3.6,PAL.bad,K(.8))+LN('M'+(x+5)+' '+(y+.6)+' l0 6.8',PAL.ol,.7)+C(x+3,y+3,.9,PAL.ol)+C(x+7,y+5,.9,PAL.ol)+C(x+10.5,y+4,2,PAL.ol)+'</g>'}
// Đồ riêng trên bàn, cố định theo ID: chậu cây, vịt cao su, đèn bàn, chồng sách, khung ảnh
function deskDeco(id,x,b){switch(hashN(id+'#')%5){
 case 0:return plantSmall(x,b);
 case 1:return E(x,b-3,4.6,3,'#ffd23f',K(.7))+C(x+2.6,b-7,2.7,'#ffd23f',K(.7))+P('M'+(x+5)+' '+(b-7.2)+' l2.6 .6 l-2.6 1z','#f08a24',K(.4))+C(x+3.2,b-7.8,.5,PAL.ol);
 case 2:return E(x,b-.8,4,1.2,PAL.chairBase)+LN('M'+x+' '+(b-1)+' l2 -10 l5 -2',PAL.chairBase,1.2)+P('M'+(x+4)+' '+(b-15)+' l7 2 l-2 5 l-7 -2z',PAL.curtain0,K(.6));
 case 3:return RR(x-6,b-3,12,3,.6,'#3f7ee0',K(.4))+RR(x-5,b-6,11,3,.6,'#e05555',K(.4))+RR(x-6,b-9,10,3,.6,'#4fa35a',K(.4));
 default:return RR(x-4,b-10,8,10,1,PAL.gold,K(.6))+R(x-2.6,b-8.6,5.2,7.2,PAL.sky1)+E(x,b-3.6,2,1.4,PAL.leaf0)+C(x,b-6,1.2,'#f5cfa6');
}}
// Ghế văn phòng nhìn từ sau lưng; y: đỉnh lưng ghế
function chair(cx,y){return R(cx-1.5,y+18,3,6,PAL.chairBase)+RR(cx-11,y+23.5,22,2.5,1.2,PAL.chairBase)+C(cx-10,y+27,1.7,PAL.ol)+C(cx+10,y+27,1.7,PAL.ol)+C(cx,y+27,1.7,PAL.ol)
 +RR(cx-12,y+13,24,5.5,2.7,PAL.chair1,K(.8))+RR(cx-10,y,20,16,5,PAL.chair0,K(1))+RR(cx-8,y+2,16,3,1.5,'rgba(255,255,255,.18)')}
/* ---------- bong bóng, biển tên ---------- */
// Bề rộng bong bóng theo chữ (cỡ 8.5): dùng chung cho bong bóng trạng thái, bong bóng thoại và roi nhỏ đặt cạnh nó
const bubbleW=t=>Math.max(15,t.length*5.4+9);
function bubble(cx,y,txt,kind){
 const col={run:[PAL.bubRunBg,PAL.bubRunFg],wait:[PAL.bubWaitBg,PAL.bubWaitFg],idle:[PAL.bubIdleBg,PAL.bubIdleFg],bad:[PAL.bubBadBg,PAL.bubBadFg]}[kind];
 const w=bubbleW(txt),x=cx-w/2;
 const cls=kind==='wait'||kind==='bad'?'bob':txt==='z'?'zz':'';
 return '<g class="bub '+cls+'">'
  +RR(x,y,w,13,3,col[0],K(1))
  // Đuôi bong bóng: bậc thang hai ô, viền theo cùng màu viền
  +R(cx-2*PX,y+12,4*PX,PX,col[0])+R(cx-PX,y+12+PX,2*PX,PX,col[0])+R(cx-2*PX-PX/2,y+12,PX/2,PX,PAL.ol)+R(cx+2*PX,y+12,PX/2,PX,PAL.ol)
  +R(cx-PX-PX/2,y+12+PX,PX/2,PX,PAL.ol)+R(cx+PX,y+12+PX,PX/2,PX,PAL.ol)+R(cx-PX,y+12+2*PX,2*PX,PX/2,PAL.ol)
  +T(cx,y+9.6,8.5,col[1],txt)+'</g>'}
// Roi nhỏ (x, y: góc trên trái, rộng ~15, cao ~14): gợi ý tĩnh "có việc mà chưa ai làm" thay cho quản đốc khi không có
// chuyển động (tắt hoạt hình vui, máy giảm chuyển động). Cán chéo, dây cuộn lên, hai vạch "tách" ở đầu dây
function whipIcon(x,y){return '<g class="whip">'+LN('M'+x+' '+(y+13)+' l3.6 -4.8',PAL.ol,3.4)+LN('M'+x+' '+(y+13)+' l3.6 -4.8',PAL.deskLeg,1.8)
 +LN('M'+(x+3.6)+' '+(y+8.2)+' q.6 -7 6.4 -6.8 q3.4 .4 1.6 3.6',PAL.ol,1.2)+LN('M'+(x+12.4)+' '+(y+.6)+' l1.8 -1.8 M'+(x+13.4)+' '+(y+3.4)+' l2.4 0',PAL.bad,1)+'</g>'}
// Biển tên: tên và trạng thái ngắn, cắt chữ cho vừa maxW để không đè lên biển bên cạnh
const LBL_NAME=8,LBL_SHORT=7,LBL_H=20; // cỡ chữ dòng tên, dòng trạng thái; chiều cao biển
function label(cx,y,name,short,kind,maxW){
 const c={run:PAL.lblRun,wait:PAL.lblWait,idle:PAL.lblIdle,bad:PAL.lblBad}[kind];maxW=maxW||90;
 const n=cut(name,Math.floor((maxW-8)/(LBL_NAME*CW))),sh=cut(short,Math.floor((maxW-8)/(LBL_SHORT*CW)));
 const w=Math.min(maxW,Math.max(n.length*LBL_NAME*CW,sh.length*LBL_SHORT*CW)+10);
 // Biển tên kiểu tấm gỗ tối: góc bậc thang, một hàng sáng ở mép trên
 return '<g class="lbl">'+RR(cx-w/2,y,w,LBL_H,3,PAL.lblBg)+R(cx-w/2+PX,y,w-2*PX,PX/2,'rgba(255,240,210,.22)')+T(cx,y+8.5,LBL_NAME,PAL.lblFg,n)+T(cx,y+17,LBL_SHORT,c,sh)+'</g>'}
function selBox(x,y,w,h){return RR(x,y,w,h,6,PAL.sel,' class="sel" fill-opacity=".12" stroke="'+PAL.sel+'" stroke-width="2"')}
// Dòng .now (hay một đoạn của nó) gọn cho dãy bàn có mã fid: tiêu đề dãy đã ghi mã này nên bỏ đi để còn chỗ cho chữ có ích,
// kéo theo ngoặc rỗng, khoảng trắng trước dấu câu. Bỏ xong mà rỗng thì giữ nguyên
const nowText=(t,fid)=>(fid?t.split(fid).join('').replace(/\(\s*\)/g,'').replace(/\s+([,.;:)])/g,'$1').replace(/\s+/g,' ').trim():'')||t;
// Trạng thái ngắn ghi dưới bàn
// fid: mã tính năng của dãy bàn (nowText). Dòng của Master: st.label là phần dòng .now của dãy này (fromNow, stateOf).
// Bỏ cả chữ "Đang" đầu dòng: bong bóng "…" và tay gõ phím đã nói Master đang làm, biển Master chỉ chứa ~23 ký tự
function shortOf(a,st,asking,fid){
 if(st.kind==='bad')return 'chưa khai báo';
 if(asking)return 'đang hỏi Master';
 if(a&&a.now&&(st.fromNow||st.label===a.now))return cut(nowText(st.label,fid).replace(/^Đang\s+/i,''),30);
 if(st.txt==='!')return 'chờ bạn';
 if(st.kind==='run')return st.label.indexOf('Master đang gọi')===0?'Master gọi, đang làm':'đang làm';
 if(st.kind==='wait')return 'có '+st.txt+' việc chờ';
 if(/^(Đang chạy ở|Đang ở)/.test(st.label))return 'đang ở '+((st.label.match(/F-\d+/)||[''])[0]);
 if(/^Có việc ở/.test(st.label))return 'có việc ở '+((st.label.match(/F-\d+/)||[''])[0]);
 // Lần Master gọi gần nhất đã xong: rảnh từ giờ đó; khác ngày thì ghi ngày (biển tên hẹp, chữ ngắn mới đọc hết)
 if(a&&a.hist&&a.hist.length){const m=(a.hist[0].end||'').match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/);
  if(m){const d=new Date(),today=+m[1]===d.getFullYear()&&+m[2]===d.getMonth()+1&&+m[3]===d.getDate();return 'rảnh từ '+(today?m[4]:m[3]+'/'+m[2])}}
 return 'rảnh';
}
// Pháo giấy điểm ảnh (một việc vừa kiểm tra đạt hay xong, ở chỗ người làm): mảnh 1x2 PX rơi theo bậc (CSS .pxconf, steps),
// nửa trôi trái nửa trôi phải, bắt đầu so le. (cx,y): tâm và mép trên của đám pháo
const CONF_N=18,CONF_SPREAD=36;
function confetti(cx,y){const c=[PAL.xred,PAL.gold,PAL.run,PAL.sky0,PAL.pink,COLORS[3]];let s='<g class="pxconf">';
 for(let i=0;i<CONF_N;i++){const x=px(cx-CONF_SPREAD+((i*29)%(2*CONF_SPREAD))),yy=px(y-((i*7)%12));
  s+=R(x,yy,PX,2*PX,c[i%c.length],' class="'+(i%2?'cfL':'cfR')+'" style="animation-delay:'+((i%5)*.12).toFixed(2)+'s"')}
 return s+'</g>'}

/* ---------- đã chờ bạn bao lâu, bong bóng lời nói ---------- */
// Chữ ngắn trên thẻ đồng hồ ("47 phút", "2g05"), câu đầy đủ cho rê chuột và trình đọc màn hình, mức màu theo thời gian chờ:
// dưới WAIT_WARN_MS xanh (run), dưới WAIT_LONG_MS vàng (wait), lâu hơn đỏ (bad). Hai mốc dùng chung với bảng "Cần bạn"
// (WAIT_OK_MS, WAIT_LONG_MS khai ở 01-core.js) để cảnh và bảng cùng một màu cho cùng một khoảng chờ
const WAIT_WARN_MS=WAIT_OK_MS,WAIT_CLOCK_H=14;
function waitClockText(ms){const m=Math.floor(Math.max(0,ms)/60000);if(m<1)return 'mới';if(m<60)return m+' phút';
 const h=Math.floor(m/60);if(h<24)return h+'g'+(m%60?String(m%60).padStart(2,'0'):'');return Math.floor(h/24)+' ngày'}
function waitClockLong(ms){const m=Math.floor(Math.max(0,ms)/60000);if(m<1)return 'vừa tới lượt bạn';
 const h=Math.floor(m/60),d=Math.floor(h/24);
 return 'đã chờ bạn '+(h<1?m+' phút':d<1?h+' giờ'+(m%60?' '+(m%60)+' phút':''):d+' ngày'+(h%24?' '+(h%24)+' giờ':''))}
const waitClockLevel=ms=>ms<WAIT_WARN_MS?'run':ms<WAIT_LONG_MS?'wait':'bad';
// Thẻ đồng hồ kiểu thẻ vật phẩm (skill mục 6): nền giấy, viền tối, mặt đồng hồ điểm ảnh màu theo mức, chữ mực (đọc được
// không cần nhìn màu). (x,y): góc trên trái. Trả về {svg,w} để phần gọi biết chỗ đã chiếm
function waitClock(x,y,ms){
 const t=waitClockText(ms),w=px(16+t.length*8*CW+4);
 return{w,svg:RR(x,y,w,WAIT_CLOCK_H,PX,PAL.parch,K(1))+RR(x+2,y+2,10,10,PX,PAL[waitClockLevel(ms)],K(1))
  +R(x+6,y+4,PX,4,PAL.paper)+R(x+8,y+6,PX,PX,PAL.paper)+T(x+15,y+10.5,8,PAL.ink,t,'start')}}
// Bong bóng lời nói kiểu giấy (nhân vật nói việc thật, đồ vật trả lời khi bấm): (bx,y) góc trên trái, rộng w, đuôi bậc thang
// chỉ xuống tx. Cao bằng bong bóng trạng thái (13) để luật chồng nhau của funSay dùng chung kích thước
function talkBubble(bx,y,w,tx,text){
 tx=Math.max(bx+3*PX,Math.min(bx+w-3*PX,px(tx)));
 return RR(bx,y,w,13,3,PAL.paper,K(1))
  +R(tx-2*PX,y+12,4*PX,PX,PAL.paper)+R(tx-PX,y+12+PX,2*PX,PX,PAL.paper)+R(tx-2*PX-PX/2,y+12,PX/2,PX,OL)+R(tx+2*PX,y+12,PX/2,PX,OL)
  +R(tx-PX-PX/2,y+12+PX,PX/2,PX,OL)+R(tx+PX,y+12+PX,PX/2,PX,OL)+R(tx-PX,y+12+2*PX,2*PX,PX/2,OL)
  +T(bx+w/2,y+9.6,8.5,PAL.ink,text)}

/* ---------- mùa lễ (SEASON = seasonOf(), build() tính mỗi lần dựng cảnh) ---------- */
// Lệch nhịp hoạt hình theo đồng hồ chung: cảnh vẽ lại 3 giây một lần mà đèn nháy, tuyết rơi không bị giật về khung đầu
function animSync(dur,off){const t=(((Date.now()/1000)+(off||0))%dur+dur)%dur;return ' style="animation-delay:-'+t.toFixed(2)+'s"'}
// Tam giác bậc thang (tầng lá cây thông): rows hàng cao rowH, nửa bề ngang hw0 ở hàng trên, mỗi hàng nở thêm dhw
function stairTri(cx,top,rows,hw0,dhw,rowH,c,ex){
 let d='M'+(cx-hw0)+' '+top;
 for(let i=0;i<rows;i++)d+='V'+(top+(i+1)*rowH)+(i<rows-1?'H'+(cx-hw0-(i+1)*dhw):'');
 d+='H'+(cx+hw0+(rows-1)*dhw);
 for(let i=rows-1;i>=0;i--)d+='V'+(top+i*rowH)+(i>0?'H'+(cx+hw0+(i-1)*dhw):'');
 return P(d+'Z',c,ex)}
// Cây thông Noel thay chậu cây lớn trên tường (x: giữa, b: chân): ba tầng lá viền tối, vệt sáng bên trái, sao trên ngọn,
// quả châu hai nhóm (blink: nhấp nháy so le), chậu gỗ đai tối, hai hộp quà
const PINE_BALLS=[[[-8,-30,'xred'],[4,-28,'gold'],[-2,-46,'sky0'],[0,-58,'xred']],[[6,-36,'sky0'],[-12,-26,'gold'],[6,-44,'pink'],[10,-24,'xred']]];
function pineTree(x,b,blink){
 const lit=PAL.leaf1;
 let s=RR(x-28,b-10,10,10,PX,PAL.xred,K(1))+R(x-24,b-10,PX,10,PAL.gold)+R(x-28,b-6,10,PX,PAL.gold)
  +RR(x+16,b-8,10,8,PX,PAL.sky0,K(1))+R(x+20,b-8,PX,8,PAL.paper)
  +R(x-2,b-20,4,6,PAL.wood0)+RR(x-10,b-14,20,14,PX,PAL.wood1,K(1))+R(x-8,b-12,16,PX,PAL.wood2)+R(x-10,b-8,20,PX,PAL.wood0)+R(x-10,b-4,20,PX,PAL.wood0);
 s+=stairTri(x,b-40,5,8,2,4,PAL.leaf0,K(1))+R(x-8,b-36,PX,PX,lit)+R(x-10,b-32,PX,PX,lit)+R(x-12,b-28,PX,PX,lit)
  +stairTri(x,b-54,4,6,2,4,PAL.leaf0,K(1))+R(x-6,b-50,PX,PX,lit)+R(x-8,b-46,PX,PX,lit)
  +stairTri(x,b-66,4,2,2,4,PAL.leaf0,K(1))+R(x-2,b-62,PX,PX,lit)+R(x-4,b-58,PX,PX,lit);
 PINE_BALLS.forEach((grp,k)=>{s+='<g'+(blink?' class="twinkle"'+animSync(1.2,k*.6):'')+'>';grp.forEach(([dx,dy,c])=>s+=R(x+dx,b+dy,4,4,PAL[c],K(1)));s+='</g>'});
 return s+P('M'+(x-2)+' '+(b-72)+'h4v2h4v4h-4v2h-4v-2h-4v-4h4z',PAL.sun,K(1))}
// Cây đào (hồng) hay cây mai (vàng) ngày Tết thay chậu cây: chậu bậc thang, cành gỗ đi theo bậc chéo, hoa là dấu cộng 3x3 PX
// viền tối có nhụy. kind: 'dao' | 'mai'
const BLOSSOMS=[[-16,-52],[-10,-48],[-18,-42],[-6,-56],[2,-54],[8,-50],[12,-44],[-12,-36],[6,-38],[-4,-46]];
function blossomTree(x,b,kind){
 const c=kind==='mai'?PAL.gold:PAL.pink,core=kind==='mai'?PAL.wood2:PAL.xred,wd=PAL.wood0;
 let s=P('M'+(x-10)+' '+(b-18)+'h20v4h-2v14h-16v-14h-2z',PAL.pot0,K(1))+R(x-6,b-12,PX,6,PAL.pot1)+R(x-2,b-32,4,14,wd)+R(x-2,b-44,PX,12,wd);
 for(let i=1;i<=4;i++)s+=R(x-2-2*i,b-32-2*i,PX,PX,wd)+R(x+2*i,b-32-2*i,PX,PX,wd);
 s+=R(x-12,b-46,PX,6,wd)+R(x+10,b-46,PX,6,wd);
 BLOSSOMS.forEach(([dx,dy])=>{const fx=x+dx,fy=b+dy;s+=P('M'+(fx+2)+' '+fy+'h2v2h2v2h-2v2h-2v-2h-2v-2h2z',c,K(1))+R(fx+2,fy+2,PX,PX,core)});
 return s}
// Đèn lồng đỏ ngày Tết treo từ trần: dây ở cột x..x+2, thân rộng 14 (giữa ở x+1), top: mép trên nắp; cao 26
function lantern(x,top){
 return R(x,8,PX,top-8,PAL.wood0)+R(x-4,top,10,4,PAL.gold,K(1))
  +P('M'+(x-4)+' '+(top+4)+'h10v2h2v10h-2v2h-10v-2h-2v-10h2z',PAL.xred,K(1))
  +R(x-2,top+6,PX,10,tint(PAL.xred,.18))+R(x+2,top+6,PX,10,tint(PAL.xred,-.22))
  +R(x-4,top+18,10,PX,PAL.gold,K(1))+R(x,top+20,PX,6,PAL.gold)}
// Băng rôn ngày Tết thay dây cờ bên trái, treo trước mép trên cửa sổ: khung vàng kim viền tối, nền đỏ lễ, chữ vàng nắng;
// treo bằng hai dây từ trần (y > 8). Cao 12 để chỉ che rèm và khung, không che kính cửa sổ
function tetBanner(x0,x1,y){
 return (y>8?R(x0+6,8,PX,y-8,PAL.wood0)+R(x1-8,8,PX,y-8,PAL.wood0):'')
  +RR(x0,y,x1-x0,12,PX,PAL.gold,K(1))+RR(x0+2,y+2,x1-x0-4,8,PX,PAL.xred)+T((x0+x1)/2,y+8.6,7,PAL.sun,'CHÚC MỪNG NĂM MỚI')}
// Dây đèn nháy Noel thay dây cờ: dây võng theo bậc (đoạn ngang cao 1 PX), bóng 2x2 PX viền tối treo dưới đui kim loại.
// blink: hai nhóm bóng xen kẽ nháy so le (CSS .twinkle, steps); không thì sáng đứng yên
const LIGHT_GAP=12;
function fairyLights(x0,x1,y,sag,blink){
 const cols=[PAL.xred,PAL.gold,PAL.leaf2,PAL.sky0,PAL.pink],n=Math.max(2,Math.floor((x1-x0)/LIGHT_GAP)),at=i=>px(x0+(x1-x0)*i/n),yAt=t=>px(y+4*sag*t*(1-t));
 let s='';const bulbs=['',''];
 for(let i=0;i<n;i++)s+=R(at(i),yAt((i+.5)/n),at(i+1)-at(i),PX,PAL.wood0);
 for(let i=1;i<n;i++){const bx=at(i),by=yAt(i/n);bulbs[i%2]+=R(bx-PX,by+PX,2*PX,PX,PAL.metal0)+R(bx-PX,by+2*PX,2*PX,2*PX,cols[i%cols.length],K(1))}
 return s+bulbs.map((g,k)=>'<g'+(blink?' class="twinkle"'+animSync(1.2,k*.6):'')+'>'+g+'</g>').join('')}
// Tuyết trong khung kính cửa sổ: bông 1 PX ở chỗ cố định theo chỉ số, mỗi khung dời xuống SNOW_FALL và quay vòng trong khung
// kính. blink: SNOW_FRAMES khung nối nhau (CSS .snowf, steps), không thì chỉ khung đầu, đứng yên
// 20 bông: ít hơn thì ban ngày (bông màu giấy trên trời sáng) trông như mẩu mây lẻ chứ không ra tuyết rơi
const SNOW_N=20,SNOW_FRAMES=3,SNOW_FALL=4;
// Chỗ bông tính theo ô PX: cột i*13, hàng bậc hai theo i. Công thức tuyến tính cả hai chiều (cũ) xếp bông thành vệt chéo
function snowFall(x,y,w,h,blink){
 const top=px(y+4),cols=Math.floor((w-10)/PX),rows=Math.floor((h-12)/PX);
 const frame=k=>{let s='';for(let i=0;i<SNOW_N;i++)s+=R(px(x+4)+PX*((i*13)%cols),top+PX*(((i*i*3+i*7)+k*SNOW_FALL/PX)%rows),PX,PX,PAL.paper);return s};
 if(!blink)return frame(0);
 let s='';for(let k=0;k<SNOW_FRAMES;k++)s+='<g class="snowf"'+animSync(1.2,-k*.4)+'>'+frame(k)+'</g>';
 return s}
