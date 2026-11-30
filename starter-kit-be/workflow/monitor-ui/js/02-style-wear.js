/* ---------- trang phục (dữ liệu cho bộ máy 02-people.js) ----------
 Mỗi kiểu: f nhìn thẳng, b nhìn sau. Thân viết ở bề rộng 12 ô (T6 = cột 6-17; hàng vai T7 = 10 ô ở cột 7-16), từ hàng vai
 (hàng 15) xuống: 11 hàng tới lưng quần (hàng 25); áo dài viết thêm hàng, phủ lên chân.
 Bộ máy tự thu theo dáng người (thân 8/10/12 ô) bằng cách bỏ cột thứ hai từ mỗi mép, và thắt eo hàng 7-9 (trừ straight):
 hoạ tiết nên đối xứng, cột mép trái là d (sáng), mép phải là C (tối).
 Chữ: c C d D màu tính năng (màu chính, là thông tin: phải chiếm phần lớn thân); o G J màu phụ của người (áo khoác, quần yếm…);
 x X trắng; i I áo trong; t T cà vạt; p P quần; s S da (cổ áo hở); Z thắt lưng; u kim loại; a vàng; q Q màu phụ kiện; R đỏ.
 Khoá: white (áo trắng, i là màu tính năng), straight (áo suông, không thắt eo), long (áo dài che váy), fixed (màu cố định),
 sleeve ('o' tay áo màu phụ, 'x' tay áo trắng; mặc định cùng màu thân), who ('f' chỉ nữ, 'm' chỉ nam; mặc định ai cũng mặc).
 Cột còn lại sau khi thu (đánh số 0-11 trong hàng 12 ô): thân 10 ô bỏ cột 1, 10; thân 8 ô bỏ thêm 2, 9; eo bỏ thêm một cột mỗi
 bên nữa. Vì vậy chi tiết quan trọng (cúc, cà vạt, túi, khoá) đặt ở cột 3-8, cột 1-2, 9-10 chỉ để tô bóng, gấp nếp.
 Hàng 8 của áo nhìn sau được lặp làm lưng người ngồi (torsoSit): để hàng trơn, không đặt thắt lưng hay gấu áo ở đó. */
const WEAR={
 // áo phông cổ tròn: viền cổ bo, túi ngực bên phải, nếp nhăn ở eo
 tee:{f:[T7('dcCSssSCcC'),T6('dddcCDDCcccC'),T6('ddcccccDDccC'),T6('dccccccdDccC'),T6('dccccccDDccC'),T6('dccccccccccC'),
  T6('dcccccccccCC'),T6('dccCccccccCC'),T6('dcccCccCccCC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')],
  b:[T7('dccDDDDccC'),T6('dddcccccccCC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccccccccCCC'),T6('dccccccccccC'),T6('CCCCCCCCCCCC'),T6('pppppppppppP')]},
 // áo nỉ có mũ: mũ gom quanh cổ, hai dây rút đầu kim loại, túi kangaroo, gấu bo gân
 hoodie:{f:[T7('dcDCssCDcC'),T6('dccDdCCdDccC'),T6('dcccxDDxcccC'),T6('dcccxccxcccC'),T6('dcccuccucccC'),T6('dccccccccccC'),
  T6('dcCCCCCCCCcC'),T6('dccCddddCccC'),T6('dccCccccCccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
  b:[T7('dcDddddDcC'),T6('dccDdccccDcC'),T6('dccDccccCDcC'),T6('dcccDccDcccC'),T6('dccccDDccccC'),T6('dccccccccccC'),
  T6('dcccccccccCC'),T6('dccccccccccC'),T6('dcccccccccCC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
 // sơ mi kẻ ca-rô mở cúc khoác ngoài áo phông trắng: cổ bẻ, nẹp cúc, sọc ngang tối và sọc dọc
 flannel:{f:[T7('dcdxssxdcC'),T6('dcdDxxxxDdcC'),T6('dcCcxxxxcCcC'),T6('dDDDxxxxDDDC'),T6('dcCuxxxxcCcC'),T6('dcCcxxxxcCcC'),
  T6('dDDDxxxxDDDC'),T6('dcCuxxxxcCcC'),T6('dcCcxxxxcCcC'),T6('dDDDxXXxDDDC'),T6('pppppppppppP')],
  b:[T7('dcdDDDDdcC'),T6('dcCccCCccCcC'),T6('dDDDDDDDDDDC'),T6('dcCccCCccCcC'),T6('dcCccCCccCcC'),T6('dDDDDDDDDDDC'),
  T6('dcCccCCccCcC'),T6('dcCccCCccCcC'),T6('dcCccCCccCcC'),T6('dDDDDDDDDDDC'),T6('pppppppppppP')]},
 // sơ mi đóng thùng: cổ trắng, cà vạt có nút thắt, túi ngực cài bút, thắt lưng khoá kim loại
 shirt:{f:[T7('dcxXtTXxcC'),T6('dccxXtTXxccC'),T6('dcccctTcqccC'),T6('dccccTtcqCcC'),T6('dccccTtcCCcC'),T6('dcccctTccccC'),
  T6('dcccctTccccC'),T6('dccCcttcCccC'),T6('dcccctTccccC'),T6('dccccTTccccC'),T6('ZZZZZuuZZZZZ')],
  b:[T7('dcxxxxxxcC'),T6('dCCCCCCCCCCC'),T6('ddcccccccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),
  T6('dcccccCccccC'),T6('dccCccCcCccC'),T6('dcccccCccccC'),T6('dccccccccccC'),T6('ZZZZZZZZZZZZ')]},
 // vest công sở: ve áo khía, sơ mi trắng và cà vạt trong cổ chữ V, khăn cài túi ngực, hai cúc, túi nắp hai bên
 blazer:{f:[T7('dcxXtTXxcC'),T6('dcDxxtTxxDcC'),T6('dcdDxtTxDdqC'),T6('dccdDtTDdcCC'),T6('dcccdDDdcccC'),T6('dccccuCccccC'),
  T6('dccccdCccccC'),T6('dccccuCccccC'),T6('dCCCcdCcCCCC'),T6('dcccdcCccccC'),T6('pppppppppppP')],
  b:[T7('dcCxxxxCcC'),T6('dcCCCCCCCCcC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccccCCccccC'),T6('dcccccCccccC'),T6('dccccDCccccC'),T6('pppppppppppP')]},
 // áo blouse trắng cài kín của Tester: áo trong màu tính năng ở cổ, ve áo, bút ở túi ngực, hàng cúc, túi dưới, dài qua gối
 coat:{white:true,straight:true,long:true,
  f:[T7('dcCiIIiCcC'),T6('dcdCiIIiCdcC'),T6('dccdCiiCdccC'),T6('dcccdCCdcqcC'),T6('dccccuCcCCCC'),T6('dccccdCccccC'),
  T6('dccccuCccccC'),T6('dccccdCccccC'),T6('dCCCcuCcCCCC'),T6('dccccdCccccC'),T6('dccccuCccccC'),T6('dccccdCccccC'),
  T6('dccccdCccccC'),T6('dcccccCccCcC'),T6('CCCCCCCCCCCC')],
  // lưng: cổ lật, tà chiết có hai cúc ngang eo (không kẻ sống lưng ở hàng 0-8 vì đó là lưng người ngồi), xẻ tà từ hông
  b:[T7('dcCiiiiCcC'),T6('dccCCCCCCccC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccDDuuDDccC'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),
  T6('dcccccDccccC'),T6('dccccdDccccC'),T6('CCCCCCCCCCCC')]},
 // áo len cổ chữ V của Reviewer: cổ sơ mi trắng nhô ra, sọc màu phụ kiện ngang ngực, vặn thừng hai bên, gấu bo gân
 // vặn thừng: hai sống len (C, cạnh sáng d phía trái) ở cột 3-4 và 7-8, cứ hai hàng mới vặn một lần (vặn từng hàng thành nhiễu)
 sweater:{f:[T7('dcCxxxxCcC'),T6('dcCDxXXxDCcC'),T6('dccdCxxCdccC'),T6('dcccdCCdcccC'),T6('qqqqqqqqqqqQ'),T6('dccdCccdCccC'),
  T6('dccdCccdCccC'),T6('dccCdccCdccC'),T6('dccdCccdCccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
  b:[T7('dcCDDDDCcC'),T6('ddcccccccccC'),T6('dcccccccccCC'),T6('dccccccccccC'),T6('qqqqqqqqqqqQ'),T6('dccdCccdCccC'),
  T6('dccdCccdCccC'),T6('dccCdccCdccC'),T6('dccdCccdCccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
 // áo khoác quản đốc: cầu vai, dây còi đỏ, còi kim loại, túi ngực có nắp, thắt lưng khoá vàng
 // (06-foreman.js bỏ còi khi đưa lên miệng: đổi R thành c và cặp uu đầu tiên mỗi hàng thành cc, nên cúc chỉ là một chữ u)
 foreman:{fixed:'#3a4256',straight:true,
  f:[T7('dDxXssXxDC'),T6('dDcxSssSxcDC'),T6('dcRCxxxxCccC'),T6('dCCRccCCuucC'),T6('dcdCRcdCcccC'),T6('dCCCcuCCCCcC'),
  T6('dccccDcccccC'),T6('ZZZZZaaZZZZZ'),T6('dccccucccccC'),T6('dcCccDcccCcC'),T6('CCCCCCCCCCCC')],
  b:[T7('dDCxxxxCDC'),T6('dDcCCCCCCcDC'),T6('dCCCCCCCCCCC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),
  T6('dcccccccccCC'),T6('ZZZZZZZZZZZZ'),T6('dccccccccccC'),T6('dccccDCccccC'),T6('CCCCCCCCCCCC')]},

 /* ----- áo nhiều lớp (thêm mới): lớp ngoài vẫn là màu tính năng, lớp trong là màu phụ (o) hay trắng (x) ----- */
 // áo khoác mở khuy màu tính năng khoác ngoài áo thun màu phụ: ve áo bẻ, khoá kéo hai mép, túi chéo
 openjacket:{f:[T7('dcdJssJdcC'),T6('dcdCoJJoCdcC'),T6('dccdoooodccC'),T6('dccuoooouccC'),T6('dcCcoGGocCcC'),T6('dccuoooouccC'),
  T6('dcccoooocccC'),T6('dcDcoooocDcC'),T6('dccuoooouccC'),T6('dCCCGGGGCCCC'),T6('pppppppppppP')],
  b:[T7('dcCDDDDCcC'),T6('dcCCCCCCCCcC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dCCCCCCCCCCC'),T6('pppppppppppP')]},
 // quần yếm màu tính năng ngoài áo màu phụ: quai đeo cúc kim loại, túi yếm giữa ngực, túi hông, gấu áo lộ ra ở sườn
 overalls:{sleeve:'o',f:[T7('JoGSssSGoG'),T6('JocdoooodcoG'),T6('JoudoooduoGG'),T6('dccCCCCCCccC'),T6('dccCdddCCccC'),
  T6('dccCccccCccC'),T6('dccCCCCCCccC'),T6('dCcccccccCcC'),T6('dcCccccccCcC'),T6('dccccCCccccC'),T6('dccccCCccccC')],
  b:[T7('JoGooooGoG'),T6('JooGcoocGooG'),T6('JoooGccGoooG'),T6('JooooccooooG'),T6('dccccCCccccC'),T6('dccccccccccC'),
  T6('dcccccccccCC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dCCcccccccCC'),T6('dccccCCccccC')]},
 // tạp dề màu phụ buộc ngoài áo màu tính năng: dây cổ, túi ngực, dây buộc eo, vạt phủ đùi (áo vẫn là màu chính).
 // Không khai long: vạt chỉ hai hàng ở giữa, hai bên vẫn là quần (p) nên người mặc váy vẫn có váy; nhìn sau chỉ thấy nơ buộc
 apron:{f:[T7('dcCJssJCcC'),T6('dccJCSSCJccC'),T6('dccJooooJccC'),T6('dcCoGooooCcC'),T6('dcCoooooGCcC'),
  T6('dcCooooooCcC'),T6('dcCooooooCcC'),T6('GGGGGGGGGGGG'),T6('dcGJooooJGcC'),T6('dcGoGGGGoGcC'),T6('pPGooooooGpP'),
  T6('ppGooooooGpP'),T6('ppGGGGGGGGpP')],
  b:[T7('dcCJJJJCcC'),T6('dddcccccccCC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('GGGGJJJJGGGG'),T6('dcccJccJcccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('pppppppppppP')]},
 // váy liền dài của nữ: cổ sen trắng, hàng cúc nhỏ, dải thắt eo màu phụ có nơ, chân váy xếp ly dài qua gối.
 // Cố ý không khai straight: thân thắt ở eo (hàng 7-9) rồi chân váy bung đủ bề rộng từ hàng 10 thành dáng chữ A
 // Ly váy là cặp sáng/tối (dC) ở cột 2-3, 5-6, 8-9 rồi gấu tối: nếp xen từng cột (cCcC) nhìn như ô bàn cờ lấm tấm
 dress:{who:'f',long:true,f:[T7('dcxXssXxcC'),T6('dccxXSSXxccC'),T6('ddccdxXdcccC'),T6('dccccuCccccC'),
  T6('dcccccCccccC'),T6('dccccuCccccC'),T6('dcccccCcccCC'),T6('oooooJJooooG'),T6('dccCccCccCcC'),T6('dcdCcdCcdCcC'),
  T6('dcdCcdCcdCcC'),T6('dcdCcdCcdCcC'),T6('dcdCcdCcdCCC'),T6('dcdCcdCcdCcC'),T6('DDDDDDDDDDDD')],
  b:[T7('dccxxxxccC'),T6('ddcCxxxxCccC'),T6('ddcccDDccccC'),T6('dcccccDccccC'),T6('dcccccDccccC'),T6('dcccccDcccCC'),
  T6('dccccccccccC'),T6('ooooJJJJoooG'),T6('dccCccCccCcC'),T6('dcdCcdCcdCcC'),T6('dcdCcdCcdCcC'),T6('dcdCcdCcdCcC'),
  T6('dcdCcdCcdCCC'),T6('dcdCcdCcdCcC'),T6('DDDDDDDDDDDD')]},
 // áo gi-lê len màu tính năng ngoài sơ mi trắng: cổ sơ mi, cà vạt, cổ chữ V viền tối, hàng cúc, gấu nhọn
 vest:{sleeve:'x',f:[T7('dxxXtTXxxC'),T6('dcDxxtTxxDcC'),T6('dccDxtTxDccC'),T6('dcccDtTDcccC'),T6('dccccDDccccC'),
  T6('dccccuCccccC'),T6('dccccdCccccC'),T6('dccccuCccccC'),T6('dccccdCccccC'),T6('dCCCCDDCCCCC'),T6('pppppppppppP')],
  b:[T7('dxxxxxxxxC'),T6('dcCXxxxxXCcC'),T6('ddcCCCCCCccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccDDuuDDccC'),T6('dccccccccccC'),T6('dCCCCCCCCCCC'),T6('pppppppppppP')]},
 // áo măng tô thắt đai: ve rộng, khăn quàng màu phụ kiện, hàng cúc đôi, đai vải khoá kim loại, vạt dài qua gối
 trench:{long:true,f:[T7('dqqQssQqqC'),T6('dcdqQqqQqdcC'),T6('dcdDqQQqDdcC'),T6('dcuDcqQcDucC'),T6('dccDcqQcDccC'),
  T6('dcuccQQccucC'),T6('dccccqQccccC'),T6('DDDDDuuDDDDD'),T6('dcuccdCccucC'),T6('dccccdCccccC'),T6('dCCCCdCCCCCC'),
  T6('dccccdCccccC'),T6('dccccdCccccC'),T6('CCCCCCCCCCCC')],
  b:[T7('dqqqqqqqqC'),T6('dcdCqQQCdccC'),T6('dCCCCCCCCCCC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('DDDDuDDuDDDD'),T6('dccccccccccC'),T6('dccccDCccccC'),T6('dccccDCccccC'),T6('dcccdcCcCccC'),
  T6('dccdccCccCcC'),T6('CCCCCCCCCCCC')]},
 // áo blouse trắng mở vạt của Tester: lộ áo sơ mi màu tính năng cài cúc bên trong, ve áo, bút và thẻ tên
 labcoat:{white:true,straight:true,long:true,f:[T7('dcdiIIidcC'),T6('dcdCiIIiCdcC'),T6('dcdCiiiICdqC'),T6('dccCiiuiCcqC'),
  T6('dccCiiiiCCCC'),T6('dccCiiuiCccC'),T6('dccCiiiiCccC'),T6('dCCCiiuiCCcC'),T6('dccCiiiICccC'),T6('dcCCppppCCcC'),
  T6('dccCppppCccC'),T6('dccClLllCccC'),T6('dccClLllCccC'),T6('dccClLllCccC'),T6('CCCClLllCCCC')],
  b:[T7('dcCDDDDCcC'),T6('dccCCCCCCccC'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccDDuuDDccC'),T6('dccccccccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),T6('dcccccCccccC'),
  T6('dcccccDccccC'),T6('dccccdDccccC'),T6('CCCCCCCCCCCC')]},
 // áo khoác phòng thí nghiệm ngắn kéo khoá: cổ đứng, viền túi, gấu bo màu tính năng, khoá kéo giữa;
 // lưng có đường viền cầu vai màu tính năng để người ngồi quay lưng vẫn lộ màu tính năng
 labjacket:{white:true,f:[T7('dcIiSSiIcC'),T6('dccIiuCiIccC'),T6('ddccduCiiccC'),T6('dccccuCcCccC'),T6('dccccuCccccC'),
  T6('dccccuCcccCC'),T6('dcCCcuCcCCcC'),T6('dccccuCccccC'),T6('dccccuCccccC'),T6('iiiiiuIiiiiI'),T6('pppppppppppP')],
  b:[T7('dcIiiiiIcC'),T6('dddcccccccCC'),T6('diiiiiiiiiiI'),T6('ddcccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dccccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('iiiiiiiiiiiI'),T6('pppppppppppP')]},
 // áo len đan cài cúc (cardigan) màu tính năng ngoài áo thun màu phụ: cổ V sâu, hàng cúc, hai túi ốp, gấu bo
 cardigan:{f:[T7('dcDossoDcC'),T6('dccDoGGoDccC'),T6('dcccDooDcccC'),T6('dddccDDccccC'),T6('dccccuCccccC'),T6('dccccdCccccC'),
  T6('dCCCcuCcCCCC'),T6('dccCcdCcCccC'),T6('dCCCcuCcCCCC'),T6('CDCDCuDCDCDC'),T6('pppppppppppP')],
  b:[T7('dcCDDDDCcC'),T6('ddcccccccccC'),T6('dcccccccccCC'),T6('dCcccccccccC'),T6('dccccccccccC'),T6('dcccccccccCC'),
  T6('dCcccccccccC'),T6('dccccccccccC'),T6('dccccccccccC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
 // áo len cổ lọ: cổ cuộn dày sáng hơn thân (bóng tối ngay dưới), gân dọc đan len, gấu bo
 turtleneck:{f:[T7('dcddddddcC'),T6('dccDDDDDDccC'),T6('ddCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),
  T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')],
  b:[T7('dcddddddcC'),T6('dccDDDDDDccC'),T6('ddCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),
  T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('dcCcCccCcCcC'),T6('CDCDCDCDCDCD'),T6('pppppppppppP')]},
};
// Kiểu áo theo vai: mỗi người chọn một kiểu theo ID (look().variant); kiểu who:'f' chỉ vào danh sách của nữ
const WEAR_BY_ROLE={coder:['hoodie','tee','flannel','openjacket','overalls','apron','dress'],
 master:['shirt','blazer','vest','trench'],boss:['blazer'],tester:['coat','labcoat','labjacket'],
 reviewer:['sweater','cardigan','turtleneck'],foreman:['foreman']};
