/* ---------- vẽ: hình vector bo tròn, có viền và đổ bóng nhẹ ---------- */
const OL='#2b1d16'; // viền
const R=(x,y,w,h,c,ex)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"'+(ex||'')+'/>';
const RR=(x,y,w,h,r,c,ex)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"'+(ex||'')+'/>';
const E=(cx,cy,rx,ry,c,ex)=>'<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'"'+(ex||'')+'/>';
const C=(cx,cy,r,c,ex)=>'<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+c+'"'+(ex||'')+'/>';
const P=(d,c,ex)=>'<path d="'+d+'" fill="'+c+'"'+(ex||'')+'/>';
const LN=(d,c,w)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+(w||1)+'" stroke-linecap="round" stroke-linejoin="round"/>';
const K=w=>' stroke="'+OL+'" stroke-width="'+(w||1)+'" stroke-linejoin="round"';
const T=(x,y,s,c,t,a)=>'<text x="'+x+'" y="'+y+'" font-size="'+s+'" fill="'+c+'" text-anchor="'+(a||'middle')+'">'+esc(t)+'</text>';
const ROT=(a,x,y)=>' transform="rotate('+a+' '+x+' '+y+')"';
// Làm tối (k<0) hay sáng (k>0) một màu #rrggbb
const tint=(h,k)=>{const n=parseInt(h.slice(1),16),f=v=>Math.round(k<0?v*(1+k):v+(255-v)*k);return '#'+[n>>16,(n>>8)&255,n&255].map(v=>f(v).toString(16).padStart(2,'0')).join('')};
function defs(){return '<defs>'
 +'<linearGradient id="shd" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>'
 +'<linearGradient id="scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#302c5c"/><stop offset="1" stop-color="#15142a"/></linearGradient>'
 +'<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+(NIGHT?'#0d1636':'#68b8ef')+'"/><stop offset="1" stop-color="'+(NIGHT?'#2b3d70':'#d6f1ff')+'"/></linearGradient>'
 +'<linearGradient id="wallg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4ebd9"/><stop offset="1" stop-color="#e7d9bf"/></linearGradient>'
 +'<radialGradient id="glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>'
 +'<pattern id="wp" width="22" height="22" patternUnits="userSpaceOnUse">'+P('M11 6 l2.4 5 l-2.4 5 l-2.4 -5z','#e6d7ba')+C(0,0,1.3,'#e6d7ba')+C(22,0,1.3,'#e6d7ba')+C(0,22,1.3,'#e6d7ba')+C(22,22,1.3,'#e6d7ba')+'</pattern>'
 +'<pattern id="fl" width="80" height="20" patternUnits="userSpaceOnUse">'+R(0,0,80,10,'#dcaa74')+R(0,10,80,10,'#d5a06a')+R(0,0,80,.8,'#b88250')+R(0,10,80,.8,'#b88250')+R(52,0,.8,10,'#b88250')+R(18,10,.8,10,'#b88250')
  +LN('M4 4 q12 -1.6 24 0 t22 0','#e8bb88',.6)+LN('M57 6 q9 1 18 0','#e8bb88',.6)+LN('M24 15 q14 -1.6 28 0','#c8915c',.6)+LN('M60 16 q6 -1 14 0','#c8915c',.6)+'</pattern>'
 +'</defs>'}
/* ---------- tường, sàn ---------- */
function wall(){
 let s=R(0,0,W,76,'url(#wallg)')+R(0,0,W,76,'url(#wp)')+R(0,0,W,8,'#7a4a2c')+R(0,8,W,2,'#5e3820')
  +R(0,76,W,36,'#a8bea6')+R(0,73,W,4,'#8aa58a')+R(0,73,W,1,'#c6d6c4');
 for(let x=4;x<W;x+=44)s+=RR(x,82,36,24,2,'none',' stroke="#91aa8f" stroke-width="1.2"');
 return s+R(0,111,W,7,'#8a5a3a')+R(0,111,W,1.5,'#a87250')+R(0,117,W,1,'#5e3820');
}
function bunting(x0,x1,y,sag){const c=['#e05555','#f2c14e','#4fa35a','#3f7ee0','#9a5fd6'];
 let s=LN('M'+x0+' '+y+' Q'+(x0+x1)/2+' '+(y+sag*2)+' '+x1+' '+y,'#7a3d20',.8);const n=Math.floor((x1-x0)/13);
 for(let i=1;i<n;i++){const t=i/n,x=x0+(x1-x0)*t,yy=y+4*sag*t*(1-t);s+=P('M'+(x-4)+' '+yy+' l8 0 l-4 8z',c[i%c.length],K(.5))}return s}
function plantSmall(x,b){return E(x-2.6,b-10,2,4.2,'#4f9a48',K(.5)+ROT(-28,x-2.6,b-10))+E(x+2.6,b-10,2,4.2,'#5fae55',K(.5)+ROT(28,x+2.6,b-10))+E(x,b-12,2,4.6,'#478f41',K(.5))
 +RR(x-4,b-7,8,7,1.5,'#d9774a',K(.7))+R(x-3.5,b-6.3,7,1.2,'#ee9a66')}
function plantBig(x,b){let s='';
 [[-8,-30,-32],[8,-30,32],[-5,-40,-12],[5,-40,12],[0,-46,0],[-11,-21,-55],[11,-21,55]].forEach(([dx,dy,a],i)=>s+=E(x+dx,b+dy,4.2,10.5,i%2?'#5fae55':'#478f41',K(.6)+ROT(a,x+dx,b+dy)));
 return s+P('M'+(x-9)+' '+(b-16)+' l18 0 l-3 16 l-12 0z','#c96a3a',K(.9))+RR(x-10.5,b-19,21,4.5,1.5,'#b2582c',K(.8))}
function bookshelf(x,y,w,h){const cols=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6','#e07a1f','#2fa3a3'];
 let s=RR(x,y,w,h,2,'#8a5634',K(1))+R(x+3,y+3,w-6,h-6,'#5a3420');const n=3,sh=(h-6)/n;
 for(let r=0;r<n;r++){const base=y+3+(r+1)*sh-3;let bx=x+5,i=0;
  while(bx<x+w-10){const bw=3+((r*5+i*3)%3),bh=sh-6-((i*7+r*3)%4),c=cols[(i+r*2)%cols.length];
   if((i+r)%5===4){s+=P('M'+bx+' '+base+' l'+bw+' 0 l4 '+(1-bh)+' l'+(-bw)+' 0z',c,K(.4));bx+=bw+5}
   else{s+=RR(bx,base-bh,bw,bh,.6,c,K(.4))+R(bx+.6,base-bh+2,bw-1.2,1,'rgba(255,255,255,.4)');bx+=bw+.8}i++}
  s+=R(x+3,base,w-6,3,'#a06a42')}
 return s+plantSmall(x+w-11,y)+RR(x+6,y-6,12,6,1,'#3f7ee0',K(.5))+RR(x+7,y-10,10,4,1,'#e05555',K(.5))}
function cooler(x){return RR(x+4,38,18,24,7,'#8fd3f4',K(1))+RR(x+7,41,4,16,2,'rgba(255,255,255,.55)')+R(x+9,61,8,3,'#6fb6dc')
 +RR(x,62,26,50,3,'#e4e9f0',K(1))+R(x+2,64,22,3,'rgba(255,255,255,.7)')+RR(x+4,70,18,12,2,'#c9d1dd',K(.6))+C(x+9,76,1.7,'#e05555')+C(x+17,76,1.7,'#3f7ee0')+RR(x+5,86,16,3,1,'#9aa3b5')
 +P('M'+(x+28)+' '+80+' l6 0 l-1 8 l-4 0z','#ffffff',K(.5))+P('M'+(x+28)+' '+86+' l6 0 l-1 8 l-4 0z','#ffffff',K(.5))}
function pantry(x){return RR(x,84,38,28,2,'#c88f5a',K(1))+R(x+19,86,1,24,'#8a5a30')+C(x+16,97,1,'#5e3820')+C(x+22,97,1,'#5e3820')+RR(x-2,80,42,5,1.5,'#8a5a3a',K(.8))
 +RR(x+3,54,20,26,3,'#3a3d4a',K(1))+RR(x+6,57,14,6,1.5,'#7de0a0')+R(x+11,66,4,3,'#222')+RR(x+9,71,8,8,1.2,'#ffffff',K(.6))
 +RR(x+26,72,6,8,1.5,'#e05555',K(.6))+RR(x+32,74,5,6,1.5,'#3f7ee0',K(.6))}
function windowPane(x,y,w,h){let s=RR(x,y,w,h,2,'#f4efe6',K(1))+R(x+3,y+3,w-6,h-6,'url(#sky)');
 if(NIGHT){s+=C(x+w-18,y+13,5,'#f4e9b8')+C(x+w-16,y+12,4.4,'#1b2a52');[[8,9],[22,18],[35,8],[48,22],[15,30],[58,12]].forEach(([a,b])=>s+=C(x+a,y+b,.8,'#fff'))}
 else s+=C(x+w-18,y+12,5,'#ffe27a')+E(x+20,y+14,8,3.5,'#fff')+E(x+26,y+12,6,4,'#fff')+E(x+50,y+24,7,3,'#fff');
 s+=P('M'+(x+3)+' '+(y+h-3)+' q'+(w*.25)+' -14 '+(w*.5)+' -6 q'+(w*.25)+' -10 '+(w*.5-6)+' -2 l0 8z',NIGHT?'#1f3a3a':'#7cc47a');
 s+=R(x+w/2-1.5,y+2,3,h-4,'#f4efe6')+R(x+2,y+h/2-1.5,w-4,3,'#f4efe6');
 const cur=(cx,f)=>P('M'+cx+' '+(y-4)+' l'+(f*14)+' 0 q'+(f*-4)+' '+(h*.5)+' '+(f*-2)+' '+(h+4)+' l'+(f*-12)+' 0z','#e07a6a',K(.8))
  +LN('M'+(cx+f*5)+' '+y+' l'+(-f)+' '+h,'#c25a4a',.8)+LN('M'+(cx+f*9)+' '+y+' l'+(-f*2)+' '+(h-2),'#c25a4a',.8);
 return s+LN('M'+(x-8)+' '+(y-4)+' l'+(w+16)+' 0','#7a4a2c',2.2)+cur(x-6,1)+cur(x+w+6,-1)+RR(x-4,y+h,w+8,4,1.5,'#d9cbb2',K(.8))}
// Đồng hồ treo tường: kim chạy khi watch.sh đang chạy, đứng yên khi nó tắt
function clock(cx,cy,run){let s=C(cx,cy,12,'#7a4a2c',K(1))+C(cx,cy,10,'#ffffff');
 for(let i=0;i<12;i++){const a=i*Math.PI/6;s+=C(cx+Math.sin(a)*8,cy-Math.cos(a)*8,i%3?.6:1,'#5b4a40')}
 const o=' style="transform-origin:'+cx+'px '+cy+'px"';
 return s+'<g class="'+(run?'hhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l5 0','#3b2a20',1.6)+'</g><g class="'+(run?'mhand':'')+'"'+o+'>'+LN('M'+cx+' '+cy+' l0 -8','#c23b3b',1.1)+'</g>'+C(cx,cy,1.3,OL)}
// Cửa: mở khi có việc chờ bạn
function door(x,open){const y=24,w=50,h=88;let s=RR(x-4,y-4,w+8,h+4,2,'#7a4a2c',K(1));
 if(open)s+=R(x,y,w,h,'#2c201a')+P('M'+x+' '+(y+h)+' l0 '+(-h)+' l'+(w*.35)+' -6 l0 '+(h+10)+'z','#c88050',K(.8))+C(x+w*.3,y+h*.55,1.5,'#f0d07a');
 else s+=RR(x,y,w,h,1,'#c88050')+RR(x+6,y+8,w-12,30,2,'#d99a68',K(.6))+RR(x+6,y+46,w-12,34,2,'#d99a68',K(.6))+C(x+w-8,y+h*.55,2,'#f0d07a',K(.5));
 return s}
function whiteboard(){return RR(362,12,148,96,3,'#c9ced8',K(1))+RR(366,16,140,88,1.5,'#fbfbf8')+RR(380,107,112,4,1.5,'#9aa3b5',K(.6))+RR(390,104.5,10,3,1,'#e05555')+RR(402,104.5,10,3,1,'#3f7ee0')+RR(472,104,12,4,1,'#3b3b3b')}
function calendar(x,y){let s=RR(x,y,30,32,2,'#fbfbf7',K(.8))+RR(x,y,30,9,2,'#d64545')+R(x,y+5,30,4,'#d64545')+C(x+7,y,1.5,'#3b2a20')+C(x+23,y,1.5,'#3b2a20');
 for(let r=0;r<4;r++)for(let c=0;c<5;c++)s+=RR(x+3+c*5.2,y+12+r*5,3.6,3,.6,r===2&&c===3?'#d64545':'#d6d0c4');return s}
function poster(x,y){let s=RR(x,y,34,44,1.5,'#2f3d6b',K(1));
 [[5,6],[28,10],[8,30],[27,33],[18,5]].forEach(([a,b])=>s+=C(x+a,y+b,.7,'#fff'));
 return s+P('M'+(x+17)+' '+(y+7)+' q6 6 4 18 l-8 0 q-2 -12 4 -18z','#f4f1ea',K(.6))+C(x+17,y+17,2,'#8fd3f4',K(.4))
  +P('M'+(x+13)+' '+(y+21)+' l-4 6 l4 -1z','#e05555',K(.4))+P('M'+(x+21)+' '+(y+21)+' l4 6 l-4 -1z','#e05555',K(.4))+P('M'+(x+15)+' '+(y+26)+' l2 6 l2 -6z','#f2a03b')
  +T(x+17,y+40,6,'#ffe066','SHIP IT')}
function sconce(x,y){return RR(x-1.5,y,3,8,1,'#7a4a2c')+P('M'+(x-6)+' '+(y+1)+' l12 0 l-3 -9 l-6 0z','#ffe9b0',K(.8))}
// Lối đi thảm đỏ từ bàn của bạn chạy thẳng xuống
function aisle(x,y,w,h){let s=R(x,y,w,h,'#a3373a')+R(x+3,y,2,h,'#e0b65a')+R(x+w-5,y,2,h,'#e0b65a');for(let yy=y+10;yy<y+h-8;yy+=18)s+=P('M'+(x+w/2)+' '+yy+' l4 4 l-4 4 l-4 -4z','#c9585a');return s}
// Thảm dưới mỗi dãy bàn, viền màu của tính năng
function rugBlock(x,y,w,h,c){return RR(x,y,w,h,8,c,' fill-opacity=".13" stroke="'+c+'" stroke-width="2"')+RR(x+5,y+5,w-10,h-10,5,'none',' stroke="'+c+'" stroke-opacity=".45" stroke-width="1" stroke-dasharray="5 4"')}
// Đồ đặt giữa hai bàn: cây, tủ hồ sơ, thùng rác (b: chân đồ vật)
function gapDeco(kind,x,b){
 if(kind===0)return '<g transform="translate('+x+','+b+') scale(.72)">'+plantBig(0,0)+'</g>';
 if(kind===1)return RR(x-7,b-28,14,28,1.5,'#9aa3b5',K(.9))+R(x-6,b-19,12,1,'#7d879b')+R(x-6,b-10,12,1,'#7d879b')+RR(x-2.5,b-25,5,1.8,.9,'#e4e9f0')+RR(x-2.5,b-16,5,1.8,.9,'#e4e9f0')+RR(x-2.5,b-7,5,1.8,.9,'#e4e9f0')+plantSmall(x,b-28);
 if(kind===2)return P('M'+(x-5)+' '+(b-11)+' l10 0 l-1.5 11 l-7 0z','#6c7488',K(.8))+C(x-1,b-12,2,'#fbfbf7',K(.4))+C(x+2,b-11.5,1.6,'#fbfbf7',K(.4));
 return ''}
// Góc nghỉ dưới cùng: thảm, đèn cây, sofa, ổ chó, ghế lười, kệ sách, máy in, máy bán nước. b: chân đồ vật
function lounge(b){let s=E(112,b-2,72,9,'#7b9ac9',' fill-opacity=".55" stroke="#5a78a8" stroke-width="1.5"')+E(112,b-2,60,6,'none',' stroke="#e7eefc" stroke-opacity=".6" stroke-dasharray="4 3"');
 s+=LN('M22 '+b+' l0 -42','#3b3b3b',1.6)+E(22,b,6,1.6,'#3b3b3b')+P('M14 '+(b-40)+' l16 0 l-4 -10 l-8 0z','#ffe9b0',K(.8));
 const x=50;
 s+=RR(x,b-36,96,24,7,'#5b7fbf',K(1))+R(x+48,b-34,1,20,'#4f6fa8')+RR(x+4,b-17,88,12,3,'#6f93d3',K(1))+R(x+48,b-17,1,12,'#4f6fa8')
  +RR(x-5,b-25,13,22,5,'#5b7fbf',K(1))+RR(x+88,b-25,13,22,5,'#5b7fbf',K(1))+RR(x+12,b-31,18,13,4,'#f2c14e',K(.8)+ROT(-8,x+21,b-24))+RR(x+66,b-31,18,13,4,'#e07a6a',K(.8)+ROT(8,x+75,b-24))
  +RR(x+2,b-4,4,4,1,'#5e3820')+RR(x+90,b-4,4,4,1,'#5e3820');
 s+=RR(156,b-14,14,14,1.5,'#b9824e',K(.8))+E(163,b-15,7,1.5,'#d9a46c',K(.6))+RR(160,b-21,6,6,1.5,'#ffffff',K(.5));
 s+=E(BED_X,b+3,17,6,'#8a5a3a',K(.9))+E(BED_X,b+2,13,3.8,'#ecd8b6')+RR(BED_X+19,b+2,8,2,1,'#fbfbf7',K(.4))+C(BED_X+19,b+2,1.5,'#fbfbf7',K(.4))+C(BED_X+27,b+2,1.5,'#fbfbf7',K(.4));
 s+=plantBig(246,b);
 s+=E(290,b-8,14,9,'#e07a1f',K(1))+E(285,b-11,5,3,'rgba(255,255,255,.25)');
 s+=RR(322,b-30,70,30,2,'#8a5634',K(1))+R(325,b-27,64,24,'#5a3420')+R(325,b-16,64,2,'#a06a42');
 for(let i=0;i<12;i++){const c=['#d64545','#3f7ee0','#4fa35a','#f2c14e','#9a5fd6'][i%5];s+=RR(327+i*5,(i<6?b-25:b-13)+(i%3),4,(i<6?9:10)-(i%3),.6,c,K(.3))}
 s+=plantSmall(334,b-30)+RR(372,b-36,12,6,1,'#e05555',K(.5));
 s+=RR(444,b-22,44,22,2,'#9aa3b5',K(1))+R(447,b-14,38,1,'#7d879b')+RR(448,b-36,36,14,2,'#e4e9f0',K(.8))+RR(452,b-40,28,5,1,'#ffffff',K(.5))+C(478,b-30,1.3,'#55d27a')+R(452,b-27,20,2,'#3a3d4a');
 s+=P('M500 '+(b-12)+' l12 0 l-2 12 l-8 0z','#6c7488',K(.8))+C(504,b-13,2.2,'#fbfbf7',K(.4));
 s+=RR(538,b-52,40,52,3,'#c94040',K(1))+RR(543,b-47,22,34,1.5,'#1f2a45');
 for(let r=0;r<3;r++)for(let c=0;c<3;c++)s+=RR(546+c*6.5,b-44+r*11,4.5,8,1.5,['#f2c14e','#4fa35a','#3f7ee0'][(r+c)%3]);
 s+=RR(568,b-44,6,14,1,'#e9e3d8',K(.4))+RR(545,b-10,18,5,1,'#2b1d16');
 s+=plantBig(610,b);
 return s}
/* ---------- nhân vật ---------- */
const SKIN=['#f5cfa6','#e8b585','#c98d5e','#9c6b45'];
const STYLE=['short','long','bun','spiky','curly','short'];
const PANTS=['#3a3f5c','#4a3b2a','#2f4a5a','#3b3b3b'];
// Ngoại hình cố định theo ID: tóc, da, kiểu tóc, quần
function look(id){const h=hashN(id);return{hair:HAIR[h%HAIR.length],skin:SKIN[(h>>>3)%SKIN.length],style:STYLE[(h>>>5)%STYLE.length],pants:PANTS[(h>>>8)%PANTS.length]}}
// Trang phục theo vai: Master sơ mi, cà vạt và tai nghe, Coder áo hoodie, Tester áo blouse trắng
function outfit(role,color){
 if(role==='tester')return{shirt:'#f6f3ec',shade:'#cfc8bb',inner:color,dark:'#ddd6c8'};
 return{shirt:color,shade:'rgba(0,0,0,.22)',inner:'#ffffff',dark:tint(color,-.28)};
}
// Tóc nhô ra ngoài đầu (búi, dựng, xoăn): vẽ trước đầu
function hairExtra(cx,y,L){
 if(L.style==='bun')return C(cx,y-1,3.6,L.hair,K(.9))+C(cx-1,y-2,1,'rgba(255,255,255,.3)');
 if(L.style==='spiky')return P('M'+(cx-7.2)+' '+(y+5)+' l.6 -7 l3 3.5 l1.5 -6 l3 4.5 l2.5 -5 l2 5.5 l2 -3 l0 7.5z',L.hair,K(.9));
 if(L.style==='curly')return [[-6.6,1],[-4,-2.6],[0,-3.8],[4,-2.6],[6.6,1]].map(([dx,dy])=>C(cx+dx,y+dy,3,L.hair,K(.8))).join('');
 return '';
}
function headset(cx,y,front){return LN('M'+(cx-7.6)+' '+(y+7)+' Q'+cx+' '+(y-7)+' '+(cx+7.6)+' '+(y+7),'#2d2d3a',1.8)
 +RR(cx-10,y+4.5,4,7,1.8,'#2d2d3a')+RR(cx+6,y+4.5,4,7,1.8,'#2d2d3a')+(front?LN('M'+(cx+8)+' '+(y+11)+' q-1 4 -6 3.6','#2d2d3a',1)+C(cx+2,y+14.6,1,'#d64545'):'')}
// Người ngồi quay lưng lại, nhìn vào màn hình. y: đỉnh đầu.
// pose: type (gõ phím), wait (gõ ngón tay chờ), idle (gật gù), hand (giơ tay hỏi)
function sitBack(cx,y,L,role,color,pose){
 const o=outfit(role,color);let s='';
 const arm=(x,cls,up)=>'<g class="'+cls+'">'+(up
  ?RR(x,y-12,5,20,2.5,o.shirt,K(.9))+C(x+2.5,y-12.5,2.7,L.skin,K(.8))
  :RR(x,y+2,5,15,2.5,o.shirt,K(.9))+C(x+2.5,y+2.5,2.3,L.skin,K(.8)))+'</g>';
 // tay vươn tới bàn phím vẽ trước thân, thân che phần trong
 // stretch: vươn vai (hoạt hình vui), hai tay giơ cao chếch ra ngoài, vẽ sau đầu như tay giơ hỏi
 const stretch=pose==='stretch';
 if(!stretch)s+=arm(cx-13,'armL',false);
 if(pose!=='hand'&&!stretch)s+=arm(cx+8,'armR',false);
 if(L.style==='long')s+=RR(cx-8,y+4,16,16,6,L.hair,K(.9));
 s+=RR(cx-10.5,y+12,21,20,7,o.shirt,K(1))+RR(cx-10.5,y+12,21,20,7,'url(#shd)');
 if(role==='coder')s+=E(cx,y+14.5,8.6,3.8,o.dark,K(.8))+E(cx,y+14,5.5,1.8,tint(o.dark,-.3));
 if(role==='tester')s+=LN('M'+cx+' '+(y+16)+' l0 15',o.shade,1)+LN('M'+(cx-9)+' '+(y+25)+' l18 0',o.shade,1);
 if(role==='master')s+=P('M'+(cx-4)+' '+(y+12.5)+' l4 3 l4 -3z','#ffffff',K(.5));
 if(L.style==='long')s+=RR(cx-7,y+10,14,9,4,L.hair);
 s+=hairExtra(cx,y,L)+E(cx-7.2,y+8,1.8,2.4,L.skin,K(.7))+E(cx+7.2,y+8,1.8,2.4,L.skin,K(.7));
 s+=C(cx,y+7,7.3,L.hair,K(1))+E(cx-2.6,y+3.4,3,1.6,'rgba(255,255,255,.22)');
 if(role==='master')s+=headset(cx,y+.5,false);
 if(pose==='hand')s+=arm(cx+8,'armR',true);
 if(stretch)s+='<g'+ROT(-14,cx-10.5,y+8)+'>'+arm(cx-13,'armL',true)+'</g><g'+ROT(14,cx+10.5,y+8)+'>'+arm(cx+8,'armR',true)+'</g>';
 return '<g class="sit '+pose+'">'+s+'</g>';
}
// Phần tóc phía trước (nhìn thẳng): chỏm tóc và mái
function hairCap(cx,y){return 'M'+(cx-7.7)+' '+(y+7.5)+' C'+(cx-8.6)+' '+(y-4.6)+' '+(cx+8.6)+' '+(y-4.6)+' '+(cx+7.7)+' '+(y+7.5)
 +' Q'+(cx+5)+' '+(y+2.4)+' '+(cx+1)+' '+(y+3.3)+' Q'+(cx-4)+' '+(y+2.6)+' '+(cx-7.7)+' '+(y+7.5)+'Z'}
// Người đứng nhìn thẳng. hold: cup (cốc nước), paper (giơ tờ giấy), lens (kính lúp) hoặc rỗng.
// Hoạt hình vui thêm: cheer (giơ hai tay reo mừng), book (cầm sách đọc), sit (ngồi nhìn thẳng: sofa, ghế lười)
function standFront(cx,y,L,role,color,hold){
 const o=outfit(role,color);let s='';
 if(L.style==='long')s+=RR(cx-8.6,y+1,17.2,17,6,L.hair,K(.9));
 const leg=(x,cls)=>'<g class="'+cls+'">'+RR(x,y+24,5.5,12,2,L.pants,K(.9))+E(x+2.75,y+36.4,3.7,1.9,'#2b2118')+'</g>';
 // tay giơ cao, xoay quanh vai chếch ra ngoài (side -1 trái, 1 phải)
 const armUp=(x,side)=>'<g'+ROT(side*18,x+2.5,y+15)+'>'+RR(x,y+1,5,15,2.5,o.shirt,K(.9))+C(x+2.5,y+.8,2.3,L.skin,K(.7))+'</g>';
 if(hold!=='sit')s+=leg(cx-6,'legL')+leg(cx+.5,'legR');
 s+=hold==='cheer'?armUp(cx-12.5,-1):RR(cx-12.5,y+14,5,12,2.5,o.shirt,K(.9))+C(cx-10,y+26,2.2,L.skin,K(.7));
 s+=RR(cx-9.5,y+12,19,15,6,o.shirt,K(1))+RR(cx-9.5,y+12,19,15,6,'url(#shd)');
 if(role==='tester')s+=P('M'+(cx-3.6)+' '+(y+12.5)+' l3.6 6 l3.6 -6z',o.inner,K(.6))+LN('M'+cx+' '+(y+18.5)+' l0 8',o.shade,.9)
  +RR(cx-7,y+19,4,4,.8,'none',' stroke="'+o.shade+'" stroke-width=".8"')+LN('M'+(cx-6)+' '+(y+19.5)+' l0 -2.5','#3f7ee0',.9);
 else if(role==='master'||role==='boss')s+=P('M'+(cx-3.8)+' '+(y+12.5)+' l3.8 4 l3.8 -4z','#ffffff',K(.6))+P('M'+cx+' '+(y+15.6)+' l-1.7 2 l1.7 7.4 l1.7 -7.4z','#d64545',K(.5));
 else s+=E(cx,y+13.6,6.2,2.3,o.dark,K(.6))+LN('M'+(cx-2.4)+' '+(y+15.2)+' l0 4','#f4efe6',.9)+LN('M'+(cx+2.4)+' '+(y+15.2)+' l0 4','#f4efe6',.9)+RR(cx-5,y+20,10,5,2,'rgba(0,0,0,.14)');
 s+=RR(cx-2.5,y+10,5,4,1.5,L.skin)+hairExtra(cx,y,L)+C(cx,y+6.5,7.4,L.skin,K(1))+P(hairCap(cx,y),L.hair,K(.9))+E(cx-3,y+1.5,2.6,1.2,'rgba(255,255,255,.25)');
 s+='<g class="eyes">'+E(cx-2.8,y+7.6,1.05,1.4,'#2b2b2b')+E(cx+2.8,y+7.6,1.05,1.4,'#2b2b2b')+C(cx-2.5,y+7.1,.4,'#fff')+C(cx+3.1,y+7.1,.4,'#fff')+'</g>'
  +E(cx-4.7,y+9.9,1.5,.8,'#f19a9a',' opacity=".75"')+E(cx+4.7,y+9.9,1.5,.8,'#f19a9a',' opacity=".75"')+LN('M'+(cx-1.4)+' '+(y+10.4)+' q1.4 1.3 2.8 0','#7a3b2a',.8);
 if(role==='master')s+=headset(cx,y,true);
 // Reviewer đeo kính gọng tròn (đọc code kỹ)
 if(role==='reviewer')s+=C(cx-2.8,y+7.6,2.3,'none',' stroke="#2d2d3a" stroke-width=".7"')+C(cx+2.8,y+7.6,2.3,'none',' stroke="#2d2d3a" stroke-width=".7"')+LN('M'+(cx-.5)+' '+(y+7.6)+' l1 0','#2d2d3a',.7);
 if(hold==='paper')s+='<g class="wave">'+RR(cx+7.5,y+3,5,13,2.5,o.shirt,K(.9))+RR(cx+6,y-10,14,12,1.2,'#ffffff',K(.8))
  +LN('M'+(cx+8.5)+' '+(y-7)+' l8 0 M'+(cx+8.5)+' '+(y-4.5)+' l8 0 M'+(cx+8.5)+' '+(y-2)+' l5 0','#9aa3b5',.8)+LN('M'+(cx+8.5)+' '+(y+.5)+' l6 0','#d64545',.8)+C(cx+10,y+3,2.3,L.skin,K(.7))+'</g>';
 else if(hold==='cheer')s+=armUp(cx+7.5,1);
 else s+='<g class="'+(hold==='cup'?'sip':'')+'">'+RR(cx+7.5,y+14,5,12,2.5,o.shirt,K(.9))
  +(hold==='cup'?RR(cx+9,y+20,6.5,7.5,1.3,'#ffffff',K(.7))+R(cx+9.8,y+20.8,4.9,2,'#bfe3f5'):'')
  +(hold==='lens'?LN('M'+(cx+10)+' '+(y+26)+' l4 -5','#7a4a22',1.8)+C(cx+15.5,y+18,4,'#bfe3f5',K(.8))+C(cx+14.4,y+16.9,1,'#fff'):'')
  +C(cx+10,y+26,2.2,L.skin,K(.7))+'</g>';
 // sách mở cầm trước bụng, hai tay đỡ hai mép
 if(hold==='book')s+=P('M'+(cx-9)+' '+(y+17)+' l9 2 l0 8 l-9 -2z','#ffffff',K(.7))+P('M'+(cx+9)+' '+(y+17)+' l-9 2 l0 8 l9 -2z','#f4efe6',K(.7))
  +LN('M'+(cx-7)+' '+(y+20)+' l5 1 M'+(cx-7)+' '+(y+22.5)+' l5 1 M'+(cx+7)+' '+(y+20)+' l-5 1','#9aa3b5',.6)+C(cx-9,y+24,2.2,L.skin,K(.7))+C(cx+9,y+24,2.2,L.skin,K(.7));
 // ngồi nhìn thẳng: cẳng chân thõng xuống, đùi chĩa ra trước nên ngắn lại và che phần dưới thân
 if(hold==='sit')s+=RR(cx-7.5,y+27,5.5,8,2,L.pants,K(.9))+RR(cx+2,y+27,5.5,8,2,L.pants,K(.9))+E(cx-4.75,y+35.3,3.6,1.8,'#2b2118')+E(cx+4.75,y+35.3,3.6,1.8,'#2b2118')
  +RR(cx-8.5,y+22,8,7,3,L.pants,K(.9))+RR(cx+.5,y+22,8,7,3,L.pants,K(.9));
 return s;
}
// Người đứng quay lưng (ngắm cửa sổ, pha cà phê, mua nước…): cùng khung với standFront (y: đỉnh đầu, chân ở y+38)
function standBack(cx,y,L,role,color){
 const o=outfit(role,color);
 const leg=(x,cls)=>'<g class="'+cls+'">'+RR(x,y+24,5.5,12,2,L.pants,K(.9))+E(x+2.75,y+36.4,3.7,1.9,'#2b2118')+'</g>';
 const arm=x=>RR(x,y+14,5,12,2.5,o.shirt,K(.9))+C(x+2.5,y+26,2.2,L.skin,K(.7));
 let s=leg(cx-6,'legL')+leg(cx+.5,'legR')+arm(cx-12.5)+arm(cx+7.5);
 if(L.style==='long')s+=RR(cx-8,y+4,16,16,6,L.hair,K(.9));
 s+=RR(cx-9.5,y+12,19,15,6,o.shirt,K(1))+RR(cx-9.5,y+12,19,15,6,'url(#shd)');
 if(role==='coder')s+=E(cx,y+14,7.6,3.4,o.dark,K(.8));
 if(role==='tester')s+=LN('M'+cx+' '+(y+16)+' l0 10',o.shade,1);
 if(L.style==='long')s+=RR(cx-7,y+10,14,9,4,L.hair);
 s+=hairExtra(cx,y,L)+E(cx-7.2,y+7.5,1.6,2.2,L.skin,K(.7))+E(cx+7.2,y+7.5,1.6,2.2,L.skin,K(.7));
 s+=C(cx,y+6.5,7.4,L.hair,K(1))+E(cx-2.6,y+3,3,1.6,'rgba(255,255,255,.22)');
 if(role==='master')s+=headset(cx,y,false);
 return s;
}
/* ---------- bàn ghế, đồ trên bàn ---------- */
function desk(x,y,w,front){let s='';
 if(front)s+=RR(x+3,y+8,w-6,24,2,'#b9824e',K(1))+R(x+7,y+12,w-14,1,'#a06a3c');
 else s+=RR(x+4,y+8,3.4,22,1,'#9a6a3e',K(.6))+RR(x+w-7.4,y+8,3.4,22,1,'#9a6a3e',K(.6));
 return s+RR(x,y,w,10,2.5,'#efd2a0',K(1))+R(x+2,y+1.6,w-4,1.5,'rgba(255,255,255,.55)')+R(x+1.5,y+7,w-3,2,'rgba(160,100,50,.25)')}
// Màn hình trước mặt; đang làm thì có dòng code chạy. notes: giấy nhớ dán ở góc
function screen(x,y,on,run,c,notes){
 let s=R(x+14,y+21,4,5,'#4a4e5c')+RR(x+8,y+25,16,3,1.5,'#4a4e5c',K(.6))+RR(x,y,32,23,3,'#3a3d4a',K(1))+RR(x+2.5,y+2.5,27,17,1.5,on?'url(#scr)':'#15171d');
 if(on&&!run)s+=RR(x+5,y+6,9,2,1,c,' opacity=".55"')+RR(x+5,y+10,14,2,1,'#55d27a',' opacity=".4"');
 if(run)s+='<g class="code">'+RR(x+5,y+5,10,2,1,c)+RR(x+5,y+9,17,2,1,'#55d27a')+RR(x+5,y+13,7,2,1,'#e05a5a')+RR(x+14,y+13,10,2,1,c)+'</g>';
 s+=P('M'+(x+20)+' '+(y+2.5)+' l7 0 l-10 17 l-7 0z','rgba(255,255,255,.07)');
 if(notes)s+=RR(x+25,y-2,6,6,.8,'#ffe066',K(.4)+ROT(8,x+28,y+1))+RR(x+26.5,y+4.5,5,5,.8,'#9fe0ff',K(.4)+ROT(-6,x+29,y+7));
 return s}
function keyboard(cx,y){let s=RR(cx-11,y,22,5.5,1.5,'#d5d9e1',K(.7));for(let i=0;i<6;i++)s+=R(cx-9+i*3.2,y+1.4,2,1,'#9aa3b5')+R(cx-8+i*3,y+3.2,2,1,'#9aa3b5');return s}
function laptopBack(cx,y){return RR(cx-12,y-1.5,24,3,1.2,'#9aa3b5',K(.6))+RR(cx-10.5,y-15,21,14,1.5,'#c9cdd6',K(.8))+C(cx,y-8,1.6,'#ffffff')}
function cup(x,y,hot){return LN('M'+(x+7)+' '+(y+2)+' q3.2 0 3.2 2.6 q0 2.6 -3.2 2.6',OL,1)+RR(x,y,7,8,1.5,'#ffffff',K(.8))+E(x+3.5,y+1.2,2.8,.9,'#7a4a22')
 +(hot?'<g class="steam">'+RR(x+2,y-5,1.1,4,.55,'rgba(255,255,255,.8)')+RR(x+4.5,y-8,1.1,4,.55,'rgba(255,255,255,.65)')+'</g>':'')}
function lensProp(x,y){return LN('M'+(x+5)+' '+(y+4)+' l3.5 2.5','#7a4a22',1.6)+C(x+3,y+2,3,'#bfe3f5',K(.8))+C(x+2,y+1,.8,'#fff')}
function papers(x,y){return RR(x+1,y+1,13,8,1,'#d9d4c8',K(.6)+ROT(-7,x+7,y+5))+RR(x,y,13,8,1,'#ffffff',K(.6))+LN('M'+(x+3)+' '+(y+3)+' l7 0 M'+(x+3)+' '+(y+5.5)+' l5 0','#9aa3b5',.8)}
function bug(x,y){return '<g class="bug">'+LN('M'+(x+2)+' '+(y+1)+' l-2 -2 M'+(x+5)+' '+(y+1)+' l0 -2.5 M'+(x+8)+' '+(y+1)+' l2 -2 M'+(x+2)+' '+(y+7)+' l-2 2 M'+(x+5)+' '+(y+7)+' l0 2.5 M'+(x+8)+' '+(y+7)+' l2 2',OL,.8)
 +E(x+5,y+4,5,3.6,'#d64545',K(.8))+LN('M'+(x+5)+' '+(y+.6)+' l0 6.8',OL,.7)+C(x+3,y+3,.9,OL)+C(x+7,y+5,.9,OL)+C(x+10.5,y+4,2,OL)+'</g>'}
// Đồ riêng trên bàn, cố định theo ID: chậu cây, vịt cao su, đèn bàn, chồng sách, khung ảnh
function deskDeco(id,x,b){switch(hashN(id+'#')%5){
 case 0:return plantSmall(x,b);
 case 1:return E(x,b-3,4.6,3,'#ffd23f',K(.7))+C(x+2.6,b-7,2.7,'#ffd23f',K(.7))+P('M'+(x+5)+' '+(b-7.2)+' l2.6 .6 l-2.6 1z','#f08a24',K(.4))+C(x+3.2,b-7.8,.5,OL);
 case 2:return E(x,b-.8,4,1.2,'#3b3b3b')+LN('M'+x+' '+(b-1)+' l2 -10 l5 -2','#3b3b3b',1.2)+P('M'+(x+4)+' '+(b-15)+' l7 2 l-2 5 l-7 -2z','#e05555',K(.6));
 case 3:return RR(x-6,b-3,12,3,.6,'#3f7ee0',K(.4))+RR(x-5,b-6,11,3,.6,'#e05555',K(.4))+RR(x-6,b-9,10,3,.6,'#4fa35a',K(.4));
 default:return RR(x-4,b-10,8,10,1,'#c9a24a',K(.6))+R(x-2.6,b-8.6,5.2,7.2,'#9fd0f0')+E(x,b-3.6,2,1.4,'#4f9a48')+C(x,b-6,1.2,'#f5cfa6');
}}
// Ghế văn phòng nhìn từ sau lưng; y: đỉnh lưng ghế
function chair(cx,y){return R(cx-1.5,y+18,3,6,'#2f333d')+RR(cx-11,y+23.5,22,2.5,1.2,'#2f333d')+C(cx-10,y+27,1.7,'#1f2229')+C(cx+10,y+27,1.7,'#1f2229')+C(cx,y+27,1.7,'#1f2229')
 +RR(cx-12,y+13,24,5.5,2.7,'#3d4250',K(.8))+RR(cx-10,y,20,16,5,'#4f5669',K(1))+RR(cx-8,y+2,16,3,1.5,'rgba(255,255,255,.18)')}
/* ---------- bong bóng, biển tên ---------- */
// Bề rộng bong bóng theo chữ (cỡ 8.5): dùng chung cho bong bóng trạng thái, bong bóng thoại và roi nhỏ đặt cạnh nó
const bubbleW=t=>Math.max(15,t.length*5.4+9);
function bubble(cx,y,txt,kind){
 const col={run:['#ffffff','#1f7a4d'],wait:['#fff6dc','#9a5a00'],idle:['#efe9df','#8a8278'],bad:['#ffe6e3','#b23030']}[kind];
 const w=bubbleW(txt),x=cx-w/2;
 const cls=kind==='wait'||kind==='bad'?'bob':txt==='z'?'zz':'';
 return '<g class="bub '+cls+'">'
  +'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="13" rx="3.5" fill="'+col[0]+'" stroke="'+OL+'" stroke-width="1.3"/>'
  +'<path d="M'+(cx-2.5)+' '+(y+12.3)+' l2.5 4 l2.5 -4" fill="'+col[0]+'" stroke="'+OL+'" stroke-width="1.3" stroke-linejoin="round"/>'
  +T(cx,y+9.6,8.5,col[1],txt)+'</g>'}
// Roi nhỏ (x, y: góc trên trái, rộng ~15, cao ~14): gợi ý tĩnh "có việc mà chưa ai làm" thay cho quản đốc khi không có
// chuyển động (tắt hoạt hình vui, máy giảm chuyển động). Cán chéo, dây cuộn lên, hai vạch "tách" ở đầu dây
function whipIcon(x,y){return '<g class="whip">'+LN('M'+x+' '+(y+13)+' l3.6 -4.8',OL,3.4)+LN('M'+x+' '+(y+13)+' l3.6 -4.8','#a0652e',1.8)
 +LN('M'+(x+3.6)+' '+(y+8.2)+' q.6 -7 6.4 -6.8 q3.4 .4 1.6 3.6',OL,1.2)+LN('M'+(x+12.4)+' '+(y+.6)+' l1.8 -1.8 M'+(x+13.4)+' '+(y+3.4)+' l2.4 0','#d64545',1)+'</g>'}
// Biển tên: tên và trạng thái ngắn, cắt chữ cho vừa maxW để không đè lên biển bên cạnh
const LBL_NAME=8,LBL_SHORT=7,LBL_H=20; // cỡ chữ dòng tên, dòng trạng thái; chiều cao biển
function label(cx,y,name,short,kind,maxW){
 const c={run:'#8ff0b8',wait:'#ffd27a',idle:'#ddd3c5',bad:'#ff9c9c'}[kind];maxW=maxW||90;
 const n=cut(name,Math.floor((maxW-8)/(LBL_NAME*CW))),sh=cut(short,Math.floor((maxW-8)/(LBL_SHORT*CW)));
 const w=Math.min(maxW,Math.max(n.length*LBL_NAME*CW,sh.length*LBL_SHORT*CW)+10);
 return '<g class="lbl"><rect x="'+(cx-w/2)+'" y="'+y+'" width="'+w+'" height="'+LBL_H+'" rx="3.5" fill="rgba(43,33,27,.84)"/>'+T(cx,y+8.5,LBL_NAME,'#fff6e6',n)+T(cx,y+17,LBL_SHORT,c,sh)+'</g>'}
function selBox(x,y,w,h){return '<rect class="sel" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="6" fill="rgba(255,224,102,.12)" stroke="#ffe066" stroke-width="2"/>'}
// Trạng thái ngắn ghi dưới bàn
// fid: mã tính năng của dãy bàn; tiêu đề dãy đã ghi mã này nên bỏ khỏi dòng .now để còn chỗ cho chữ có ích.
// Bỏ cả chữ "Đang" đầu dòng: bong bóng "…" và tay gõ phím đã nói Master đang làm, biển Master chỉ chứa ~23 ký tự
function shortOf(a,st,asking,fid){
 if(st.kind==='bad')return 'chưa khai báo';
 if(asking)return 'đang hỏi Master';
 if(a&&a.now&&st.label===a.now)return cut(((fid?a.now.split(fid).join('').replace(/\(\s*\)/g,'').replace(/\s+/g,' ').trim():'')||a.now).replace(/^Đang\s+/i,''),30);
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
function confetti(cx,y,elapsed){let s='<g class="conf">';const c=['#d64545','#f2c14e','#3f8f4a','#2f6fe0','#8b4fd0'];
 for(let i=0;i<26;i++){const x=cx-70+((i*37)%140),d=-((elapsed/1000)+(i%7)*.4);
  s+='<rect x="'+x+'" y="'+y+'" width="3" height="5" rx="1" fill="'+c[i%c.length]+'" style="animation-delay:'+d.toFixed(2)+'s"/>'}
 return s+'</g>'}
