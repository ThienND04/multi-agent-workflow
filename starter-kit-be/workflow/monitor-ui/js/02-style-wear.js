/* ---------- trang phục (dữ liệu cho bộ máy 02-people.js) ----------
 Mỗi kiểu: f nhìn thẳng, b nhìn sau. Thân viết ở bề rộng 12 ô (T6 = cột 6-17; hàng vai T7 = 10 ô ở cột 7-16), từ hàng vai
 (hàng 15) xuống: 11 hàng tới lưng quần (hàng 25); áo dài viết thêm hàng, phủ lên chân.
 Bộ máy tự thu theo dáng người (thân 8/10/12 ô) bằng cách bỏ cột thứ hai từ mỗi mép, và thắt eo hàng 7-9 (trừ straight):
 hoạ tiết nên đối xứng, cột mép trái là d (sáng), mép phải là C (tối).
 Chữ: c C d D màu tính năng (màu chính, là thông tin: phải chiếm phần lớn thân); o G J màu phụ của người (áo khoác, quần yếm…);
 x X trắng; i I áo trong; t T cà vạt; p P quần; s S da (cổ áo hở); Z thắt lưng; u kim loại; a vàng; q Q màu phụ kiện; R đỏ.
 Khoá: white (áo trắng, i là màu tính năng), straight (áo suông, không thắt eo), long (áo dài che váy), fixed (màu cố định),
 sleeve ('o' tay áo màu phụ, 'x' tay áo trắng; mặc định cùng màu thân), who ('f' chỉ nữ, 'm' chỉ nam; mặc định ai cũng mặc). */
const WEAR={
 tee:{f:[T7('dcCSssSCcC'),T6('dccCSssSCccC'),T6('dcccCCCCcccC'),T6('dccccccccccC'),T6('dcccxccxcccC'),T6('dccccxxccccC'),
  T6('dccccccccccC'),T6('dCcccccccCcC'),T6('dccccccccccC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
  b:[T7('dccccccccC'),...rep(8,T6('dccccccccccC')),T6('CCCCCCCCCCCC'),T6('pppppppppppP')]},
 hoodie:{f:[T7('dCCDDDDCCC'),T6('dcCDSSSSDCcC'),T6('dccCDDDDCccC'),T6('dcccxccxcccC'),T6('dcccxccxcccC'),T6('dccccccccccC'),
  T6('dcCCCCCCCCcC'),T6('dcCccccccCcC'),T6('dcCCCCCCCCcC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
  b:[T7('dCDDDDDDCC'),T6('dcCDDDDDDCcC'),T6('dccCDDDDCccC'),T6('dcccCDDCcccC'),T6('dccccCCccccC'),...rep(4,T6('dccccccccccC')),
  T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
 flannel:{f:[T7('dcxSssSxcC'),T6('dCcxxxxxxcCC'),T6('dcCxxxxxxCcC'),T6('dCcxxxxxxcCC'),T6('DDDxxxxxxDDD'),T6('dCcxxxxxxcCC'),
  T6('dcCxxxxxxCcC'),T6('dCcxxxxxxcCC'),T6('DDDxxxxxxDDD'),T6('dCcCxxxxCcCC'),T6('pppppppppppP')],
  b:[T7('dCcCcCcCcC'),T6('dcCcCcCcCcCC'),T6('dCcCcCcCcCcC'),T6('DDDDDDDDDDDD'),T6('dCcCcCcCcCcC'),T6('dcCcCcCcCcCC'),
  T6('dCcCcCcCcCcC'),T6('DDDDDDDDDDDD'),T6('dcCcCcCcCcCC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')]},
 shirt:{f:[T7('dcxXtTXxcC'),T6('dccxxtTxxccC'),T6('dcccxtTxcccC'),T6('dcccctTccccC'),T6('dcccctTccccC'),T6('dcccctTccccC'),
  T6('dcccctTccccC'),T6('dccccttccccC'),T6('dcccccTccccC'),T6('dccccccccccC'),T6('ZZZZZuuZZZZZ')],
  b:[T7('dcxxxxxxcC'),T6('dCCCCCCCCCCC'),...rep(8,T6('dccccccccccC')),T6('ZZZZZZZZZZZZ')]},
 blazer:{f:[T7('dcxXtTXxcC'),T6('dcCxxtTxxCcC'),T6('dccCxtTxCccC'),T6('dcccCtTCcccC'),T6('dccccCCccccC'),T6('dccccuCccccC'),
  T6('dccccCCccccC'),T6('dccccuCccccC'),T6('dccccCCccccC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
  b:[T7('dcCxxxxCcC'),...rep(5,T6('dccccccccccC')),...rep(3,T6('dcccccCccccC')),T6('CCCCCCCCCCCC'),T6('pppppppppppP')]},
 coat:{white:true,straight:true,long:true,
  f:[T7('dcCiIIiCcC'),T6('dccCiIIiCccC'),T6('dcccCiiCcccC'),T6('dccccCCccccC'),T6('dcqccCcccccC'),T6('dcqCCCcccccC'),
  ...rep(3,T6('dccccCcccccC')),T6('dCCccCccccCC'),...rep(3,T6('dccccCcccccC')),T6('CCCCCCCCCCCC')],
  b:[T7('dcCiiiiCcC'),...rep(5,T6('dccccccccccC')),T6('dccCCCCCCccC'),...rep(6,T6('dcccccCccccC')),T6('CCCCCCCCCCCC')]},
 sweater:{f:[T7('dcCxxxxCcC'),T6('dccCxxxxCccC'),T6('dcccCxxCcccC'),T6('dccccCCccccC'),T6('dccccccccccC'),T6('qqqqqqqqqqqQ'),
  T6('dccccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
  b:[T7('dcCxxxxCcC'),...rep(4,T6('dccccccccccC')),T6('qqqqqqqqqqqQ'),...rep(3,T6('dccccccccccC')),T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
 // áo khoác quản đốc: dây còi đỏ, còi kim loại, thắt lưng khoá vàng (06-foreman.js bỏ còi khi đưa lên miệng)
 foreman:{fixed:'#3a4256',straight:true,
  f:[T7('dcxXssXxcC'),T6('dccxSssSxccC'),T6('dcRcxxxxcccC'),T6('dccRccccuucC'),T6('dcccRccccccC'),T6('dccccuccccCC'),
  T6('dccccuccccCC'),T6('ZZZZZaaZZZZZ'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('CCCCCCCCCCCC')],
  b:[T7('dcCxxxxCcC'),...rep(6,T6('dccccccccccC')),T6('ZZZZZZZZZZZZ'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('CCCCCCCCCCCC')]},
};
// Kiểu áo theo vai: mỗi người chọn một kiểu theo ID (look().variant)
const WEAR_BY_ROLE={coder:['hoodie','tee','flannel'],master:['shirt','blazer'],boss:['blazer'],tester:['coat'],
 reviewer:['sweater'],foreman:['foreman']};
