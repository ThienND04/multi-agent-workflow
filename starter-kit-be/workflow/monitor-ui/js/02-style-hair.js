/* ---------- kiểu tóc, mũ, râu, phụ kiện đầu (dữ liệu cho bộ máy 02-people.js) ----------
 Mọi lưới 24 cột (dùng ctr() căn giữa, at(cột, …) đặt từ cột), hàng 0 là đỉnh đầu: sọ ở cột 6-17 hàng 2-13, tai cột 5 và 18
 hàng 7-9, lông mày hàng 7, mắt hàng 8-9, mũi 10, má 11, miệng 12, cổ 14. Tóc mái không xuống quá hàng 6 (che mắt).
 Chữ màu: h tóc, H tóc tối, j tóc sáng, K tóc rất tối, s S da, v da sáng, q Q màu phụ kiện riêng của người, g gọng kính,
 a vàng, f hồng (bảng đủ ở skill pixel-ui mục 11.3). Dáng người dời cả đầu theo dy nên lưới không cần biết dáng. */

const HAIR_M=['short','short','spiky','buzz','curly','bun','bald','pixie'];
const HAIR_F=['long','long','bob','ponytail','bun','pigtails','braid','pixie','curly'];
const BIG_HAIR=['curly','bun']; // tóc cao: không kẹp tóc, không đội mũ (mũ khai báo no:)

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
// Nhìn từ sau (bộ máy hairBack): mặc định suy ra từ HAIR_FRONT (tô kín sọ, tai vẫn lộ).
// HAIR_BACK_TAIL: kiểu lệch một bên khi nhìn thẳng; bộ máy bỏ phần lệch (hàng ≥ 7, cột ≥ 19) rồi đè lưới này (đuôi giữa gáy).
// HAIR_BACK_OWN: vẽ hẳn hình nhìn sau. HAIR_CURTAIN: tóc dài phủ kín lưng.
const HAIR_BACK_TAIL={
 ponytail:['','','','','','','','','','','',ctr('qq'),ctr('hhHH'),ctr('hhHH'),...rep(5,ctr('hH')),ctr('H.')],
 braid:['','','','','','','','','','','',ctr('hH'),ctr('Hh'),ctr('hH'),ctr('Hh'),ctr('hH'),ctr('Hh'),ctr('hH'),ctr('qq'),ctr('hH'),ctr('H.')],
};
const HAIR_BACK_OWN={
 bald:['','','','','','','',at(6,'h..........H'),at(6,'h..........H'),at(6,'h..........H'),ctr('h..........H'),ctr('hhhhhhhhhH'),ctr('hhhhhhhH')],
};
const HAIR_CURTAIN=['long','bob'];
const BALD_SHINE=['','','',at(9,'vv'),at(8,'v')]; // đầu hói bóng

// Râu (chỉ nam): look() chọn trong BEARD_POOL
const BEARDS={
 beard:['','','','','','','','','','',ctr('h..........H'),ctr('hh........HH'),ctr('hhhh..hhhH'),ctr('hhhhhhHH'),ctr('HH')],
 mustache:['','','','','','','','','','','',ctr('hhhhhH')],
};
const BEARD_POOL=['beard','mustache'];
// Mũ: f nhìn thẳng, b nhìn sau (thiếu thì dùng f), no: kiểu tóc không đội được
const HATS={
 beanie:{f:[ctr('qqqqqq'),ctr('qqQqqqqQqq'),ctr('qqQqqqqqqQqQ'),ctr('qqqQqqqqqqQqqQ'),ctr('QQQQQQQQQQQQQQ'),ctr('QQQQQQQQQQQQQQ')],
  no:['curly','bun','spiky']},
};
const ACC_GLASSES=['','','','','','','',ctr('gggg..gggg'),ctr('g..gggg..g'),ctr('g..g..g..g'),ctr('gggg..gggg')];
const ACC_EARRING=['','','','','','','','','','',ctr('a............a')];
const ACC_CLIP=['','','','',at(16,'ff')];
