/* ---------- kiểu tóc, mũ, râu, phụ kiện đầu (dữ liệu cho bộ máy 02-people.js) ----------
 Mọi lưới 24 cột, hàng 0 là đỉnh đầu: sọ ở cột 6-17 hàng 2-13, tai cột 5 và 18 hàng 7-9, lông mày hàng 7, mắt hàng 8-9,
 mũi 10, má 11, miệng 12, cổ 14. Tóc mái không xuống quá hàng 6 (che mắt).
 Tóc viết thẳng đủ 24 ký tự mỗi hàng để nhìn ra hình ngay trong mã (dễ sửa từng điểm hơn ctr/at).
 Chữ màu: h tóc, H tóc tối, j tóc sáng, K tóc rất tối, s S da, v da sáng, q Q màu phụ kiện riêng của người, o G J màu phụ
 (G tối, J sáng: đủ 3 tông cho mũ vải), g gọng kính, a vàng, f hồng, x trắng, u kim loại (bảng đủ ở skill pixel-ui mục 11.3).
 Tô bóng theo nắng trên trái: vệt sáng j chạy theo chiều chải ở nửa trên trái, H ở mép phải và mặt dưới lọn,
 K ở khe giữa hai lọn mái (chỗ sâu nhất). Dáng người dời cả đầu theo dy nên lưới không cần biết dáng. */

const HAIR_M=['short','short','sidepart','spiky','buzz','curly','quiff','messy','topknot','shoulder','bun','bald','afro'];
const HAIR_F=['long','long','wavy','bangs','bob','ponytail','bun','pigtails','braid','pixie','curly','afro','lowbun','messy'];
const BIG_HAIR=['curly','bun','afro','topknot','quiff']; // tóc cao, phồng: không kẹp tóc, không đội mũ có chóp (mũ khai báo no:)

const HAIR_FRONT={
 // tóc ngắn chải lệch phải: ba lọn mái nhọn, khe K phía trên mỗi khe da
 short:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhjjhhhH......','.....hjhhhhhhjjhhHH.....',
  '.....hhhhhhhhhhjjHH.....','.....hhhKhjhKhhKhHH.....','.....hhH.hhH.hH..HH.....','......h..........H......',
  '......H..........H......'],
 // rẽ ngôn bên trái (khe da ở cột 7), phần lớn chải sang phải thành sóng mượt, vệt sáng dài theo sóng
 sidepart:['.........hhhhhh.........','.......hhjjjjjhhh.......','......hKhhhhjjjhhH......','.....hK.hhhhhhjjhHH.....',
  '.....hK.hhhhhhhhjHH.....','.....hh..hhhhhhhhHH.....','.....hH......KHhhHH.....','......h..........H......',
  '......H..........H......'],
 // tóc dựng: chóp nhọn ở hàng 0-1, mặt trái mỗi chóp sáng (nắng trái), mái tua nhọn chĩa xuống
 spiky:['.......j..j..h..H.......','......jh.jh.hh.hH.......','.....hjhhjhhjhhjhHH.....','.....hhjhhhjhhhhhHH.....',
  '.....hhhhhhhhhhhhHH.....','.....hhhhKhhKhhKhHH.....','.....hH.H..H..H..HH.....','......h..........H......'],
 // đầu đinh: ôm sát sọ, vài chấm H làm kết cấu tóc cắt ngắn, chân tóc thẳng ở hàng 5
 buzz:['','........hjjhhhhH........','.......hjhhhhHhhH.......','......hjhhHhhhhhhH......','......hhhhhhhhHhhH......',
  '......hHhhhhhhhhHH......','......H..........H......','......H..........H......'],
 // vuốt ngược: mái dựng cao lệch trái, nét H chéo lên phía sau theo chiều vuốt, mép trước bắt nắng (jj),
 // hai bên cắt ngắn tối (H), mặt dưới mái chìm trong bóng ngay trên trán
 quiff:['.......hjjjjhh..........','......hjjhhhhhhhH.......','......hjhhHhhhhhhH......','.....HhjhHhhhHhhhHH.....',
  '.....HHjjhhhHhhhhHH.....','.....HH..KHHHK...HH.....','......H..........H......','......H..........H......'],
 // rối bù: túm tóc lởm chởm trên đỉnh, các lọn tách bằng đường H chéo (không chấm K lẻ, nhìn như bụi), mái so le
 messy:['.......jh..jh..hH.......','......hjhhhjhhhhhhH.....','.....hjjhhHjjhhHhhHH....','....hhjhhHhjhhHhhhhHH...',
  '....hhhhHhhhhHhhhhHHH...','....hhhHhhhhHhhhHhhHH...','....hH.hhH.hhH..hhHH....','.....hH..........HhH....',
  '......h..........hH.....'],
 // búi nhỏ trên đỉnh, dây buộc q, tóc chải ngược hội về búi (vệt H chụm lên), hai bên cạo tối
 topknot:['..........hjjH..........','..........hhHH..........','........HhqqQQhH........','.......hjjHhhHhhH.......',
  '......HhjhHhhHhhHH......','......HHhhhhhhhhHH......','......HH........HH......','......H..........H......'],
 // xoăn vừa: viền lượn sóng (mép so le từng hàng), mỗi lọn xoăn có chấm sáng trên trái và nét H dưới phải
 curly:['........hjh.hjhh........','......hjjhhhjjhhhH......','.....hjjhHhhjhHhjhH.....','....hhjhHhjjhHhhjhHH....',
  '...hjjhHhhhhHhjjhHhHH...','...hhhHhjjhHhhhhHhHH....','...hhHhh.hH.hh.hhHhHH...','...hjhh..........hhHH...',
  '..hhjhh..........hHhHH..','...hhHh..........hhHH...','..hhHH............HhHH..','...hHKK..........KKHH...'],
 // tóc xù tròn to: viền tròn bậc thang, lọn xoăn rải đều (cặp jh / hH), lòng trong quanh cằm tối K
 afro:['.......hhjjhhhhhh.......','.....hhjjhhhHhhhhH......','...hhjjjhhHhhhhjhhhHH...','..hhjjhhHhhhjhhHhhhhHH..',
  '..hjjhhhhhjhhHhhhjhhHH..','.hhjhhHhhhhHhhjhhhHhhHH.','.hhhhhh..........hhhHHH.','.hjhhh............hhhHH.',
  '.hhHhh............hHhHH.','.hhhhH............hhHHH.','..hHhh............hhHH..','..hhhhK..........KhHHH..',
  '...hhHKK........KKHHH...','.....HHKK......KKHH.....'],
 // tóc dài thẳng rẽ ngôi giữa (K), mái rèm hai bên, vệt sáng chạy dọc lọn trái; lòng tóc sau cổ tối K
 long:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhKhjjhH......','.....hjhhhhhKhhjhHH.....',
  '....hhjhhhhhKhhhhhHH....','....hjhhhhH..HhhhhHH....','....hjhhH.......HhHH....','....hjhH........HhhH....',
  '....hjh..........hhH....','....hjh..........hhH....','....hj............hH....','....hjK..........KhH....',
  '....hjKK........KKhH....','....hhKKK......KKKhH....','....hhHKKK....KKKHhH....','...hhjh..........hhhH...',
  '...hhjH..........HhhH...','...hhjH..........HhhH...','...hhjH..........HhhH...','...hhjH..........HhhH...',
  '...hHhH..........HhHH...','...H.H............H.H...'],
 // dài gợn sóng, rẽ ngôi lệch trái: hai mép lượn ra vào từng nhịp, vệt sáng nằm trên ngọn sóng
 wavy:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjKhhhjjhhhH......','.....hjhKhhhhhjjhHH.....',
  '....hhjhKhhhhhhhjhHH....','....hjhh.HhhhhhhhhHH....','....hjhH....HhhhhhHH....','....hjh.........HhhhH...',
  '...hjh............hjH...','...hhjh...........hhjH..','....hjH...........hjH...','...hjhK..........KhjH...',
  '..hjhKKK........KKhjhH..','...hjhKKK......KKKhjH...','....hjhHKK....KKHhjH....','....hjH..........Hjh....',
  '...hjh............hjH...','...hhjh..........hhjH...','....hjH..........hjH....','...hjh............hjH...',
  '...hhjH..........hhjH...','....H.H..........H.H....'],
 // mái bằng cắt ngang hàng 6 (nét H/K dọc báo sợi), hai lọn mai tới hàm, tóc dài phía sau thả xuống vai
 bangs:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjjhhhhhhhH......','.....hjjhhhhhhhhhHH.....',
  '....hhjhhhhhhhhhhhHH....','....hjhhhHhhhhHhhhHH....','....hjHhKhhHhKhhHhHH....','....hjh..........hhH....',
  '....hjh..........hhH....','....hjh..........hhH....','....hjH..........HhH....','...hhHK..........KHhh...',
  '...hhKKK........KKKhH...','...hhHKKK......KKKHhH...','...hhHHKKK....KKKHHhH...','...hhH............HhH...',
  '...hhH............HhH...','...hhH............HhH...','...hhH............HhH...','...hhH............HhH...',
  '...hHH............HhH...','...H.H............H.H...'],
 // ngang vai (nam): rẽ giữa, mái rèm, đuôi tóc hất ra ở hàng 14-15
 shoulder:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhKhhhhhH......','.....hjhhhhKhhhhhHH.....',
  '....hhjhhhhKhhhhhhHH....','....hjhhhH...HhhhhHH....','....hjhH........hhHH....','....hjh..........hhH....',
  '....hjh..........hhH....','....hjh..........hhH....','....hj............hH....','....hjK..........KhH....',
  '....hhKK........KKhH....','....hhHKK......KKHhH....','...hhH............hhH...','...H................H...'],
 // bob ngang cằm, rẽ ngôi phải (K), mái chéo sang trái; đuôi tóc cụp vào trong ở hàng 12-13
 bob:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhhhKhH......','.....hjjhhhhhhhKhHH.....',
  '....hhjhhhhhhhhKhhHH....','....hjhhhhhhhhH.hhHH....','....hjhhhH......hhHH....','....hjhH.........hhH....',
  '....hjh..........hhH....','....hjh..........hhH....','....hj............hH....','....hjh..........hhH....',
  '....hhhK........KhhH....','.....HHhK......KhHH.....'],
 // đuôi ngựa: tóc chải ngược (vệt H chạy về sau), dây buộc q sau đầu bên phải, đuôi thả sau vai phải
 ponytail:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhhhhhH......','.....hjjhhhHhhhhHHhqq...',
  '.....hjhhHhhhHhhhHHhjH..','.....hhhH......HhHH.hjH.','.....hH..........HH.hjH.','......h..........H.hjH..',
  '......H............hjH..','...................hjH..','..................hhjH..','..................hjhH..',
  '..................hjH...','.................hhH....','.................hH.....','.................H......'],
 // búi cao: búi tròn 6 ô có vệt sáng, khe K hai bên dây buộc q (không có khe thì búi liền sọ thành củ hành)
 bun:['.........hjjhhH.........','.........hjhhHH.........','........hKqqqqKH........','.......hjjhhHhhhH.......',
  '......hjhhhHhhhhhH......','......hhH......HhH......','......hH........HH......','......h..........H......',
  '......h..........H......'],
 // búi thấp sau gáy (thấy rõ khi nhìn sau): rẽ giữa, tóc vén qua tai
 lowbun:['.........hhhhhh.........','.......hhjjKjhhhh.......','......hjjhhKhjhhhH......','.....hjhhhhKhhjhhHH.....',
  '....hhjhhhH.HhhjhhHH....','....hjhhH.....HhhhHH....','....hjhH........HhHH....','....hjhH........HhhH....',
  '....hjh..........hhH....','....hhH..........HhH....','.....H............H.....'],
 // hai bím thấp hai bên (dây buộc q ngang tai), rẽ ngôi giữa
 pigtails:['.........hhhhhh.........','.......hhjjjKhhhh.......','......hjjhhhKhjhhH......','.....hjhhhhhKhhjhHH.....',
  '.....hhhhhhhKhhhhHH.....','.....hhhHhhK.KhhhHH.....','.....hhH.hH....HhHH.....','...qq.h..........H.qq...',
  '..hjh..............hjH..','..hjH..............hjH..','.hhjH..............hhjH.','.hjhH..............hjhH.',
  '.hjhH..............hjhH.','..hjH..............hjH..','..hH................hH..','..H..................H..'],
 // bím lệch phải: tóc rẽ trái chải sang phải, bím vắt qua vai phải (mắt bím so le sáng/tối), buộc q ở cuối
 braid:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhhhhhH......','.....hjjhhhhhhhhhHH.....',
  '....hhjhhhhhhhhhhhHH....','....hjhK..hhhhhhhhHH....','....hjH......HhhhhHH....','....hjH.........hhhH....',
  '....hjh..........hhH....','....hjh..........hhhH...','....hH............hhH...','.....K...........KhjH...',
  '.................jhH....','................hHhK....','.................hjH....','................HhHK....',
  '.................jhH....','................hHhK....','.................hjH....','.................qq.....',
  '.................hjH....','.................H.H....'],
 // tóc tém: mái dài chéo sang trái, vệt sáng chéo theo chiều chải, gáy ngắn
 pixie:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhjjhhH......','.....hjhhhhjjhhhhHH.....',
  '.....hhhhjjhhhhhhHH.....','.....hhhhKhhhH..hHH.....','.....hhhH.hH.....HH.....','.....hhH.........H......',
  '......h..........H......'],
 bald:['','','','','','','.....hh..........HH.....','......h..........H......','......H..........H......'],
};
// Nhìn từ sau (bộ máy hairBack): mặc định suy ra từ HAIR_FRONT (tô kín sọ, tai vẫn lộ).
// HAIR_BACK_TAIL: kiểu lệch một bên khi nhìn thẳng; bộ máy bỏ phần lệch (hàng ≥ 7, cột ≥ 19) rồi đè lưới này (đuôi giữa gáy).
// HAIR_BACK_OWN: vẽ hẳn hình nhìn sau. HAIR_CURTAIN: tóc dài phủ kín lưng.
const HAIR_BACK_TAIL={
 // đuôi ngựa nhìn sau: nét tóc chụm về dây buộc giữa gáy, đuôi thả xuống lưng
 ponytail:['','','','........H......H........','.........H.hjH.H........','..........qqqq..........','..........hjhH..........',
  '.........hhjhHH.........','.........hjhhHH.........','..........hjhH..........','..........hjhH..........','..........hjhH..........',
  '..........hjhH..........','..........hjH...........','..........hH............','...........H............'],
 braid:['','','','','','','','','','','','..........hjhH..........','...........jhH..........','..........hHhK..........',
  '...........hjH..........','..........HhHK..........','...........jhH..........','..........hHhK..........','...........qq...........',
  '...........hjH..........','...........H.H..........'],
};
const HAIR_BACK_OWN={
 bald:['','','','','','','',at(6,'h..........H'),at(6,'h..........H'),at(6,'h..........H'),ctr('h..........H'),ctr('hhhhhhhhhH'),ctr('hhhhhhhH')],
 long:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhhhhhH......','.....hjjhhhhhhhhhHH.....',
  '....hhjhhhhHhhhhhhHH....','....hjhhhhHhhhhHhhHH....','....hjhhhHhhhhhHhhhH....','....hjhhhHhhhhhhHhhH....',
  '....hjhhhHhhhhhhHhhH....','....hjhhhhHhhhhhHhhH....','....hjhhhhHhhhhhHhhH....','....hjhhhhHhhhhhhHhH....',
  '....hjhhhhHhhhhhhHhH....','....hjhhhhhHhhhhhHhH....','....hjhhhhhHhhhhhHhH....','...hhjhhhhhHhhhhhhHhH...',
  '...hhjhhhhhHhhhhhhHhH...','...hhjhhhhHhhhhhhHhhH...','...hhjhhhhHhhhhhhHhhH...','...hhjhhhhHhhhhhhHhhH...',
  '...hHhhhhHhhhhhhhHhHH...','...H.hH.hhH..HhH.Hh.H...'],
 // xoăn, xù: phần mặt của hình nhìn thẳng thay bằng lọn xoăn; gáy lượn sóng cho thấy đuôi tóc xoăn
 curly:['........hjh.hjhh........','......hjjhhhjjhhhH......','.....hjjhHhhjhHhjhH.....','....hhjhHhjjhHhhjhHH....',
  '...hjjhHhhhhHhjjhHhHH...','...hhhHhjjhHhhhhHhHH....','...hhHhhjhHhhhHhhHhHH...','...hjhhHhhhhHhhhHhhHH...',
  '..hhjhhhhHhhhhHhhhhHHH..','...hhHhhjhhHhhjhhhhHH...','..hhHHhhhHhhhhHhhhHhHH..','...hHHhhHhhhHhhhHhHHH...',
  '.....HHhHhhHhhHhHHH.....','.......HHKHHKHHKH.......'],
 afro:['.......hhjjhhhhhh.......','.....hhjjhhhHhhhhH......','...hhjjjhhHhhhhjhhhHH...','..hhjjhhHhhhjhhHhhhhHH..',
  '..hjjhhhhhjhhHhhhjhhHH..','.hhjhhHhhhhHhhjhhhHhhHH.','.hhhhhhhjhhhHhhhhhhhHHH.','.hjhhhHhhhhhhhjhhHhhhHH.',
  '.hhHhhhhjhhHhhhhhhhHhHH.','.hhhhHhhhhhhhjhhHhhhHHH.','..hHhhhhHhhhhhhhhhhhHH..','..hhhhhHhhhhHhhhHhhHHH..',
  '...hhHhhhhHhhhhhhHHHH...','.....HHhhHhhhHhhHHH.....'],
 // búi thấp: tóc chải ngược chụm về búi tròn sau gáy, viền K tách búi khỏi lớp tóc phía sau, trâm q cài ngang
 lowbun:['.........hhhhhh.........','.......hhjjjhhhhh.......','......hjjhhhhhhhhH......','.....hjhhhHhhhHhhHH.....',
  '....hhjhhhHhhhHhhhHH....','....hjhhhhHhhHhhhhHH....','....hjhhhhhHHhhhhhHH....','....hhhhhhhHHhhhhhHH....',
  '....hhhhKjjhhhHKhhhH....','....hhhKjhhhhhhHKhhH....','....hhhKhhhqqhhHKhhH....','.....hhKHhhhhhHHKhH.....',
  '.......KHHHHHHHHK.......','.........KKKKKK.........'],
};
const HAIR_CURTAIN=['long','bob','wavy','bangs','shoulder'];
// Nhìn sau của các kiểu còn lại: suy ra từ nhìn thẳng (hairBack) nhưng khe K của mái và lòng tóc tối sau cổ chỉ có
// khi nhìn từ trước, nên đổi về tóc thường; rồi đè nét sợi (H) cho mảng tóc sau gáy khỏi trơn lì.
const BACK_WHORL=['','','',at(11,'HH'),at(10,'H..H'),at(9,'H....H'),at(9,'H....H'),'',at(10,'H..H'),at(10,'H..H'),at(9,'H....H')];
const BACK_STRAIGHT=['','','','',at(11,'H'),at(9,'H...H'),...rep(8,at(8,'H.....H')),...rep(7,at(8,'H......H'))];
const BACK_WAVE=['','','','',at(11,'H'),at(9,'H...H'),...rep(4,[at(8,'H.....H'),at(8,'H.....H'),at(9,'H.....H'),at(9,'H.....H')]).flat()];
// nét sợi chỉ vẽ lên ô đã là tóc: tóc ngắn hơn lưới nét (bob, ngang vai) thì nét không lấn xuống áo
function backFromFront(style,strands){
 return hairBack(style).map((row,r)=>row.split('').map((ch,c)=>{const t=(strands[r]||'')[c];
  return ch==='K'?'h':ch!=='.'&&t&&t!=='.'?t:ch}).join(''));
}
['short','sidepart','spiky','buzz','quiff','messy','topknot','pixie','bun'].forEach(st=>{HAIR_BACK_OWN[st]=backFromFront(st,BACK_WHORL)});
['bob','bangs','shoulder'].forEach(st=>{HAIR_BACK_OWN[st]=backFromFront(st,BACK_STRAIGHT)});
HAIR_BACK_OWN.wavy=backFromFront('wavy',BACK_WAVE);
const BALD_SHINE=['','',at(10,'vv'),at(9,'v'),at(8,'v')]; // đầu hói bóng: vệt sáng cong theo đỉnh sọ

// Râu (chỉ nam): look() chọn trong BEARD_POOL; màu theo tóc. Râu dài phủ xuống ngực (hàng 14-20), vẽ đè lên áo
const BEARDS={
 beard:['','','','','','','','......h..........H......','......h..........H......','......h..........H......',
  '......hh........HH......','.......hhhjhhhhH........','........hhh..hhH........','.........hjhhH..........',
  '..........hhHH..........','...........HH...........'],
 mustache:['','','','','','','','','','','','.........hjhhH..........','.........H....H.........'],
 goatee:['','','','','','','','','','','','..........hjhH..........','..........h..H..........','..........hjhH..........',
  '...........hH...........'],
 // râu cụ: dài chảy xuống ngực, nét H chéo báo sợi
 elder:['','','','','','','','......h..........H......','......h..........H......','......h..........H......',
  '......hh........HH......','.......hjhhhhhhH........','.......hhhh..hhhH.......','.......hjhhhhhhhH.......',
  '.......hjhhHhhhhH.......','.......hjhhhHhhhH.......','........hjhhHhhH........','........hhjhhHhH........',
  '.........hjhHhH.........','..........hhHH..........','...........HH...........'],
 // râu lún phún: mảng da tối S dọc hàm (ô cờ dày trông như vết xước), vài chấm H ở mép môi và cằm
 stubble:['','','','','','','','','','','......S..........S......','.......SSSHSSHSSS.......','........SSS..SSS........',
  '.........SHSSHS.........'],
 // quai nón: tóc mai nối viền hàm tới cằm
 chinstrap:['','','','','','','','......h..........H......','......h..........H......','......h..........H......',
  '......h..........H......','.......h........H.......','........h......H........','.........hhhhhH.........'],
};
const BEARD_POOL=['beard','beard','mustache','goatee','stubble','chinstrap','elder'];
// Mũ: f nhìn thẳng, b nhìn sau (thiếu thì dùng f), no: kiểu tóc không đội được.
// Lưới bắt đầu ở hàng 0 nên chóp mũ thay chỗ phần tóc trên đỉnh; vành mũ không xuống quá hàng 5 (lông mày ở hàng 7).
// Kiểu tóc cao hay có túm ở hàng 0 rộng hơn chóp mũ (cột 8-15) thì tóc lòi ra ngoài chóp: không đội mũ có chóp
const HAT_NO_TALL=['curly','bun','spiky','afro','topknot','quiff','messy'];
const HATS={
 // mũ len màu phụ: chóp tròn có sọc đan dọc (G), gấu gập rộng hơn chóp 1 ô mỗi bên, gân sáng/tối xen kẽ
 beanie:{f:['.........JJoooo.........','.......JJoooGoooG.......','......JooGoooGoooG......','.....JooGoooGoooGoG.....',
  '....JoJoJoJoJoJoJoGG....','....oGoGoGoGoGoGoGGG....'],
  no:HAT_NO_TALL},
 // mũ lưỡi trai: lưỡi chĩa sang phải (dáng hơi nghiêng), miếng logo trắng; nhìn sau thấy lỗ cài và lưỡi ló bên trái
 cap:{f:['.........qqqqqq.........','.......qqqqQqqqqQ.......','......qqxxqQqqqqQQ......','.....qqqxxqQqqqqqQQ.....',
  '.....QQQQQQQQQQQQqqqqqq.','.................QQQQQ..'],
  b:['.........qqqqqq.........','.......qqqqQqqqqQ.......','......qqqqqQqqqqQQ......','.....qqqqq..QqqqqQQ.....',
  '.qqqqQQQQQuuQQQQQQQ.....','..QQQ...................'],
  no:HAT_NO_TALL},
 // mũ phớt vành rộng: chóp màu phụ, dải băng q, vành phủ cột 1-22, mặt dưới vành tối
 widebrim:{f:['........JoooooGG........','.......JJoooooGGG.......','.......JooooooooG.......','.......qqqqqqqqqQ.......',
  '.JJJooooooooooooooooGGG.','..GGGGGGGGGGGGGGGGGGGG..'],
  no:HAT_NO_TALL},
 // mũ nồi: đỉnh phủ kín (không lộ tóc phía trên như nón), phồng rộng nhất ở hàng 3 và lệch sang phải, viền ôm đầu hẹp hơn
 beret:{f:['.........qqQqqq.........','.......qqqqqqqqqqQ......','.....qqqqqqqqqqqqqqQ....','.....QqqqqqqqqqqqqQQQ...',
  '......QQQQQQQQQQQQ......'],
  no:HAT_NO_TALL},
 // khăn buộc trán chấm bi, nút thắt và hai đuôi khăn bên phải: không che đỉnh nên kiểu tóc nào cũng đội được
 bandana:{f:['','','','','.....qxqqqqxqqqqxqqQ....','.....QQQQQQQQQQQQQQQqQ..','...................QqQ..',
  '....................Q.Q.'],
  b:['','','','','....QqqqxqqqqxqqqqxqQ...','..QqQQQQQQQQQQQQQQQQ....','..QqQ...................','..Q.Q...................']},
 // mũ tai bèo: chóp vuông thành thẳng (chóp thu nhọn thì thành nón lá), đường may G, vành mềm chỉ xệ ở hai đầu
 bucket:{f:['........JJoooooG........','.......JooooooooG.......','.......JooooooooG.......','......GGGGGGGGGGGG......',
  '....JJoooooooooooooG....','...GGG............GGG...'],
  no:HAT_NO_TALL},
};
// kính gọng tròn: góc khuyết cho mềm mặt, cầu kính nối hai mắt kính ở hàng 8
const ACC_GLASSES=['','','','','','','',ctr('.gg....gg.'),ctr('g..gggg..g'),ctr('g..g..g..g'),ctr('.gg....gg.')];
// khuyên tai: hạt vàng dưới dái tai và mặt đá màu phụ kiện riêng treo bên dưới
const ACC_EARRING=['','','','','','','','','','',ctr('a............a'),ctr('q............q')];
// kẹp nơ hồng bên phải đỉnh đầu: hai cánh f, nút giữa vàng
const ACC_CLIP=['','','',at(15,'f.f'),at(15,'faf'),at(15,'f.f')];
