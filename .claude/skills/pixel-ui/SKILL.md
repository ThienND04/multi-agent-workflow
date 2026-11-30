---
name: pixel-ui
description: Phong cách pixel ấm áp (kiểu game nông trại, xây dựng 2D) cho trang monitor của starter-kit-be. Dùng khi sửa bất cứ gì trong starter-kit-be/workflow/monitor-ui/ (style.css, js/02-art.js, js/03-office.js, đồ đạc, nhân vật, chó mèo, khung HTML) hay thêm đồ vật, hiệu ứng mới vào văn phòng.
---

# pixel-ui: phong cách pixel ấm áp cho monitor

Monitor là một "văn phòng pixel": mỗi tính năng một dãy bàn, mỗi agent một nhân vật. Mọi hình vẽ bằng **SVG do JavaScript tự ghép** (không ảnh, không tệp sprite, không font tải từ mạng; nhân vật là "sprite" viết bằng lưới chữ trong JS, mục 11), nhưng phải trông như **tranh điểm ảnh** của dòng game pixel ấm áp: gỗ, cỏ, nắng, khung viền gỗ, chữ khối, chuyển động theo khung hình.

Lấy cảm hứng từ **thể loại**, không chép game nào: không dùng nhân vật, hình, bảng màu đặc trưng, logo, tên riêng của một game có thật.

## 1. File và nơi sửa

| File | Nội dung |
|---|---|
| `workflow/monitor-ui/style.css` | Khung HTML: bảng, nút, ô nhập, huy hiệu, băng rôn, khung cảnh |
| `workflow/monitor-ui/js/02-art.js` | **Hàm vẽ nền** (mục 4), bảng màu (mục 3), tường, sàn, đồ đạc, bàn ghế, bong bóng, biển tên |
| `workflow/monitor-ui/js/02-people.js` | **Nhân vật** (mục 11): sprite ghép từ lưới chữ, ngoại hình theo ID, trang phục theo vai, thân quản đốc |
| `workflow/monitor-ui/js/03-office.js` | Dựng văn phòng: dãy bàn, tiêu đề khối, bảng trắng |
| `workflow/monitor-ui/js/04-pets.js`, `07-play.js` | Chó, mèo, chuột, bóng, máy bay giấy |
| `workflow/monitor-ui/js/05-fun.js`, `06-foreman.js` | Hoạt hình vui, quản đốc |
| `workflow/monitor-ui/js/07-widgets.js`, `07-toys.js` | Đồ vật bấm cho vui (cửa sổ đổi trời, đèn tường, chậu cây, poster tên lửa, máy cà phê, máy bán nước), bát ăn, phô mai, cuộn len, tên trộm thò đầu. Vùng bấm dựng bằng `clk()` (07-things.js) ở lớp cuối của `#office` sau mỗi lần vẽ (`funAddon.build`), đăng ký việc vào `THING_ACTS`; vị trí chép từ nơi vẽ đồ vật nên đổi bố cục thì sửa bảng `WG_AT`, `TOY_*` |
| `workflow/monitor.js` | Máy chủ. **Không** đặt CSS hay mã vẽ ở đây |

Máy chủ đọc lại các file mỗi lần phục vụ: sửa xong chỉ cần tải lại trang, không khởi động lại monitor.

## 2. Lưới điểm ảnh

- Cảnh SVG rộng tối thiểu `W_MIN = 720` đơn vị; `W` đổi theo bề rộng cửa sổ (`sceneLayout` trong `03-office.js`, bội số 4): màn rộng thì dãy bàn dài ra, có phòng chờ cột trái, chứ không phóng to. Đồ bên phải (lịch, áp phích, cây, bàn của bạn) dời theo `W - W_MIN`; toạ độ phụ thuộc bề rộng là `let` và được gán lại trong `sceneLayout`, đừng tính chúng một lần lúc nạp. **Một điểm ảnh nghệ thuật `PX = 2` đơn vị** (khoảng 3 điểm ảnh màn hình ở cửa sổ 1200px).
- Mọi **toạ độ và kích thước của hình nghệ thuật** là bội số của `PX` (dùng `px(v)` để làm tròn). Chi tiết nhỏ nhất là 1 `PX` (một ô vuông 2×2 đơn vị), không có gì mảnh hơn.
- Bố cục (vị trí dãy bàn, nhãn, vùng bấm) giữ nguyên đơn vị cũ; chỉ phần **vẽ** theo lưới.
- Mọi SVG cảnh có `shape-rendering="crispEdges"` (đặt trong CSS): không khử răng cưa, cạnh sắc như điểm ảnh.

## 3. Bảng màu

Chỉ dùng màu trong bảng `PAL` (khai ở đầu `02-art.js`). Màu riêng của từng tính năng (`COLORS` ở `01-core.js`) được phép, kèm sáng/tối một bậc bằng `tint(c, ±0.2)`. Không tự nghĩ màu mới; cần thêm thì thêm vào `PAL` và ghi lý do.

| Nhóm | Khoá | Màu | Dùng cho |
|---|---|---|---|
| Viền | `ol` | `#2b1d16` | Viền ngoài mọi vật |
| Gỗ | `wood0` `wood1` `wood2` `wood3` | `#5a3420` `#7a4a2c` `#a86a3c` `#d0955a` | Khung, đồ gỗ (tối → sáng) |
| Sàn | `plank0` `plank1` `plank2` | `#b97d4b` `#c98d58` `#d9a06a` | Ván sàn xen kẽ |
| Tường | `wall0` `wall1` `wall2` | `#e9d9b8` `#f3e6c8` `#d8c39c` | Giấy dán tường, hoa văn |
| Chân tường | `skirt0` `skirt1` | `#8aa58a` `#a8bea6` | Ốp chân tường xanh |
| Cỏ, lá | `leaf0` `leaf1` `leaf2` | `#3f7a3a` `#5aa04a` `#8ccf5a` | Cây, cỏ ngoài cửa sổ |
| Đất, chậu | `pot0` `pot1` | `#a4512c` `#d9774a` | Chậu cây, gạch |
| Trời ngày | `sky0` `sky1` `sky2` | `#5aa8e8` `#8cc8f2` `#c8e8fb` | Dải trời ban ngày (trên → dưới) |
| Trời hoàng hôn | `dusk0` `dusk1` `dusk2` | `#5a4a8a` `#d8706a` `#f2b46a` | Sáng sớm, chiều tối |
| Trời đêm | `night0` `night1` `night2` | `#141a3a` `#24305e` `#3a4a7a` | Đêm |
| Nắng, đèn | `sun` `lamp` | `#ffe27a` `#ffd98a` | Mặt trời, ánh đèn |
| Kim loại | `metal0` `metal1` `metal2` | `#6c7488` `#9aa3b5` `#d5d9e1` | Máy in, tủ, bàn phím |
| Màn hình | `scr0` `scr1` | `#15142a` `#302c5c` | Màn hình tắt |
| Giấy | `paper` `parch` | `#fbf7ec` `#f4e7c9` | Giấy, bảng, khung chữ |
| Mực | `ink` `ink2` | `#3b2a20` `#6b5c4e` | Chữ trên nền sáng |
| Trạng thái | `run` `wait` `bad` | `#3f9a4a` `#e0a020` `#d64545` | Đang chạy, đang chờ, lỗi (luôn kèm chữ hay biểu tượng, không chỉ màu) |

## 4. Hàm vẽ nền (trong `02-art.js`)

Mọi hình nghệ thuật đi qua các hàm này; không viết `<rect rx>`, `<circle>`, `<ellipse>` tay.

| Hàm | Vẽ ra |
|---|---|
| `px(v)` | Làm tròn về bội số `PX` |
| `R(x,y,w,h,c,ex)` | Hình chữ nhật thẳng góc |
| `RR(x,y,w,h,r,c,ex)` | Hình chữ nhật **góc bậc thang**: `r ≥ PX` thì khuyết 1 ô ở mỗi góc, `r ≥ 3PX` khuyết 2 bậc. Không bao giờ ra góc tròn |
| `C(cx,cy,r,c,ex)`, `E(cx,cy,rx,ry,c,ex)` | **Đĩa điểm ảnh**: chồng các hàng ngang cao `PX`; có viền (`K()`) thì vẽ đĩa viền to hơn một `PX` phía sau rồi đĩa màu phía trước, không có nét bên trong |
| `P(d,c,ex)` | Đa giác tự do: chỉ dùng cạnh ngang, dọc, chéo 45° hay 2:1; không đường cong (`q`, `c`, `a`) |
| `LN(d,c,w)` | Nét: đầu vuông, góc vuông (`stroke-linecap="square"`), độ dày bội số `PX/2` |
| `K(w)` | Viền: `stroke` màu `ol`, `stroke-linejoin="miter"` |
| `shade(x,y,w,h,c)` | Khối ba tông: màu gốc, một hàng sáng ở trên, một cột tối bên phải và hàng tối ở dưới |
| `dither(x,y,w,h,c)` | Vùng chuyển tông bằng ô cờ (`url(#dith)`), thay cho dải màu mượt |

## 5. Tô bóng và viền

- **Ánh sáng từ trên bên trái.** Mỗi khối: 1 `PX` sáng ở cạnh trên và trái (`tint(c, +.18)`), 1 `PX` tối ở cạnh dưới và phải (`tint(c, -.22)`). Dùng `shade()`.
- **Viền ngoài 1 `PX` màu `ol`** cho vật đứng riêng (đồ đạc, nhân vật, con vật). Chi tiết bên trong dùng màu tối một bậc của chính nó, không dùng `ol`.
- **Không dải màu mượt** (`linearGradient` có điểm dừng khác nhau liền mạch). Cần chuyển tông thì dùng dải bậc (nhiều điểm dừng trùng vị trí) hoặc ô cờ `dither`.
- **Không mờ, không đổ bóng mềm** (`blur`, `feGaussianBlur`, `opacity` cho bóng). Bóng đổ dưới vật là một hình bậc thang màu `rgba(43,29,22,.25)` lệch xuống 1 `PX`.

## 6. Khung HTML (`style.css`)

- **Khung pixel (9-slice bằng `box-shadow`)**, không `border-radius`, không bóng mờ:
  ```css
  .pix{background:var(--paper);border:0;margin:6px;
    box-shadow:
      0 -4px 0 0 var(--ink), 0 4px 0 0 var(--ink), -4px 0 0 0 var(--ink), 4px 0 0 0 var(--ink),   /* viền 4px, góc khuyết */
      inset 0 4px 0 0 var(--hi), inset 4px 0 0 0 var(--hi),                                        /* sáng trên trái */
      inset 0 -4px 0 0 var(--lo), inset -4px 0 0 0 var(--lo),                                      /* tối dưới phải */
      8px 8px 0 0 rgba(43,29,22,.35)}                                                              /* bóng cứng */
  ```
- **Thanh tiêu đề gỗ**: nền `wood2`, chữ `paper`, đổ bóng chữ cứng `2px 2px 0 var(--ink)`.
- **Nút**: khung pixel nhỏ (2px), bấm thì dịch `translate(2px,2px)` và bỏ bóng; `:focus-visible` là viền vàng `#ffe066` 3px, không bo.
- **Huy hiệu** kiểu thẻ vật phẩm: nền `parch`, viền 2px, biểu tượng ô vuông màu ở đầu.
- **Ô nhập, ô chọn**: nền `paper`, viền 2px `ink`, viền trong sáng một bậc.
- **Chữ**: tiêu đề, huy hiệu, nút, chữ trong cảnh dùng `ui-monospace, "Cascadia Mono", Consolas, monospace` đậm, cỡ là bội số 2px, `letter-spacing:.04em`; văn bản dài (nội dung SPEC, log) giữ font hệ thống cho dễ đọc. Không tải font ngoài.
- Chế độ tối (`prefers-color-scheme: dark`): giữ cùng cấu trúc, đổi biến màu: nền gỗ tối `#2a211b`, giấy `#3a2f26`, mực `#f2ebdf`.

## 7. Chuyển động

- Chỉ dùng `steps(n)` hoặc đổi khung bằng JavaScript: 4–8 khung mỗi giây. Không `ease`, không trượt mượt cho hình nghệ thuật (riêng người đi bộ được dịch vị trí mượt nhưng toạ độ làm tròn theo `PX` mỗi khung).
- Mọi chuyển động tôn trọng `prefers-reduced-motion` và nút "Hoạt hình vui".
- Hiệu ứng ngắn, không lặp chói: chớp mắt 1 khung, gõ phím 2 khung, khói 3 khung.

## 8. Ngày và đêm

Theo giờ máy (không theo chế độ màu):

| Giờ | Trời | Cửa sổ, đèn |
|---|---|---|
| 05–07 | `dusk` (sáng sớm) | Đèn tường tắt dần |
| 07–17 | `sky` | Mây, mặt trời |
| 17–19 | `dusk` (chiều tối) | Đèn tường bật |
| 19–05 | `night` | Sao, trăng, đèn tường và đèn bàn sáng, quầng sáng bậc thang |

Dải trời vẽ bằng 3 dải màu đặc (không dải mượt). Tính lại mỗi lần dựng cảnh.

## 9. Không làm

- Góc tròn, hình tròn khử răng cưa, đường cong Bézier, dải màu mượt, mờ, bóng mềm, độ trong suốt để tạo bóng.
- Màu ngoài bảng (trừ màu tính năng và sáng/tối một bậc của chúng).
- Chi tiết mảnh hơn 1 `PX`, nét 0.5 đơn vị.
- Ảnh, sprite, font tải từ mạng, thư viện ngoài.
- Chép hình, nhân vật, nhận diện của game có thật.
- Đổi bố cục, vùng bấm, nhãn, chữ trạng thái chỉ vì lý do thẩm mỹ: các phần đó là thông tin, test và người dùng dựa vào chúng.

## 10. Kiểm sau mỗi lần sửa

1. Test: `node --test starter-kit-be/test/` (phải xanh hết; có test biên dịch script trình duyệt).
2. Xem thử với dữ liệu giả (không đụng dự án):
   ```bash
   node starter-kit-be/workflow/monitor.js --demo --port 4321      # chạy nền
   google-chrome-stable --headless=new --disable-gpu --no-sandbox --window-size=1280,1600 \
     --virtual-time-budget=4000 --screenshot=<scratchpad>/pixel.png http://127.0.0.1:4321/
   ```
   Thêm `?scope=s:auth` để xem bộ lọc. Chế độ xem thử đổi cảnh 9 giây một lần: chụp vài lần để thấy đủ cảnh (người được gọi vào bàn, pháo giấy, watch.sh chết, cửa mở).
3. Nhìn ảnh, đối chiếu từng mục:
   - [ ] Không còn góc tròn, hình tròn mượt, dải màu mượt nào trong cảnh và khung HTML.
   - [ ] Mọi vật có viền `ol`, sáng trên trái, tối dưới phải.
   - [ ] Màu đều nằm trong bảng (mục 3).
   - [ ] Chữ đọc được: tên agent, trạng thái, tiêu đề khối, bong bóng số việc.
   - [ ] Trạng thái vẫn phân biệt được khi không nhìn màu (chữ, biểu tượng).
   - [ ] Bố cục, vị trí bàn, vùng bấm không đổi so với trước khi sửa.
   - [ ] Cửa sổ đúng giờ (đổi giờ máy hoặc ép `window.PIXEL_HOUR` để thử: mục 8).
   - [ ] Nhân vật: soi bảng nhân vật (mục 11.6), không chỉ cảnh demo (demo chỉ có vài ID, không đủ mọi kiểu tóc).
4. Dừng monitor xem thử, ghi ảnh trước/sau vào mô tả commit hay báo cáo.

## 11. Nhân vật (`02-people.js`)

Nhân vật **không** vẽ bằng `RR`/`C`/`E` như đồ đạc mà là **sprite điểm ảnh**: các lớp lưới chữ, mỗi chữ một ô, `'.'` là trong suốt. Cách này cho chi tiết từng điểm (lòng trắng mắt, lông mày, cà vạt, dây áo hoodie) mà hình tròn hay chữ nhật bo không làm được.

Phong cách mục tiêu: người cân đối khoảng 2,7 đầu như dòng game nông trại pixel (đầu to vừa, có cổ, vai bằng đầu, eo, bàn tay, giày), tô bóng 3-4 tông, viền tối theo màu vùng. Chỉ học **phong cách**: không chép nhân vật, trang phục đặc trưng hay bảng màu của game có thật.

### 11.1 Khung người

- **Ô của nhân vật nhỏ bằng nửa ô đồ đạc** (`FIG_PX = PX/2 = 1` đơn vị): cùng khuôn khổ cũ mà gấp đôi chi tiết. Đây là ngoại lệ có chủ ý của mục 2. Toạ độ ô vẫn nguyên, và vị trí đặt người được làm tròn theo `PX` (`figAt`).
- Lưới cả người rộng **24 ô** (mọi lưới viết đủ 24 cột, dùng `ctr()` căn giữa, `at(pad, …)` đặt từ cột), giữa người ở mép trái cột 12. Hàng 0 là đỉnh đầu (`y`), đế giày ở hàng 37 (chạm `y+38`): khớp toạ độ cũ của `standFront`, `sitBack`, `standBack`. Bề ngang người khoảng 16-18 đơn vị, vừa khoảng cách `COOLER_STEP=28`.
- Đầu 12×12 (sọ cột 6-17, hàng 2-13; tai cột 5 và 18, hàng 7-9; má giữ rộng tới hàng 11 rồi cằm bo tròn hàng 12-13; cổ hàng 14 nằm trong bóng cằm `E`). Mặt (`faceOf`): lông mày hàng 7 (ba kiểu theo `look().brow`), mắt hàng 8-9 (nam 2×2: đốm sáng, tròng `A`, con ngươi; nữ 2×3 có mi), mũi hàng 10 (chỉ nam), má hàng 11 (người hay cười có thêm hai khoé miệng, `look().smile`), miệng hàng 12. Bóng mái tóc và vành mũ đổ lên trán (`castShade`).
- Thân 10 ô (cột 7-16, hàng vai 15 hẹp 8 ô, eo hàng 22-24 hẹp 8 ô). Tay **2 ô** ôm sát (cột l-2..l-1 và r+1..r+2, hàng 16-27): vai tròn, ống tay, khuỷu (ô tối phía trong), cổ tay áo, bàn tay tròn có ngón cái chìa vào trong; áo `sleeve:'short'` để trần cẳng tay. Cột mép trái của thân dưới tay trái tối một bậc (`seamLeft`) để tay tách khỏi thân. Hông hàng 26-27 (đứng yên, liền hai chân), chân từ hàng 28: mỗi chân hẹp hơn nửa thân 1 ô, khe giữa 2 ô, gối một ô bóng, gấu quần (hay tất trắng khi mặc váy) `N`, giày 3 hàng (cổ giày, mũi nhô ra ngoài 1 ô có đốm bóng `B`, đế `O`).
- Người ngồi quay lưng: thân rộng 12 ô (cột 6-17, hàng 14 trở xuống), hai tay vươn lên bàn phím (hàng 4-16), phần dưới khuất sau ghế. Giơ tay hỏi: tay phải thẳng từ hàng -8 xuống tận vai.
- Quản đốc cao 40 (mũ kê-pi từ hàng -2): phải lọt dải sàn dưới tường và kênh giữa hai hàng khối.

### 11.2 Viền và tô bóng

- **Tô bóng xoay sắc độ** (`shiftC` trong `pplPal`): bóng ngả về tím lam và đậm màu hơn, vùng sáng ngả về vàng, không chỉ tối đi hay trộn trắng (màu đục). Màu gần xám (áo trắng) lấy bóng tím nhạt. Đốm bóng giày trộn với trắng ngà (`SHOE_SHINE`), má hồng nhạt dần theo độ tối của da, nét sợi tóc bạc nhạt hơn (`LIGHT_HAIR`).
- **Viền tự sinh** (`spriteSvg`) ở ô trống kề cạnh (4 hướng), màu là **tông tối, hơi lạnh của chính vùng nó ôm** (`pal.edge` = `edgeC`: bóng xoay sắc rồi trộn mực tím than `INK`; da viền mềm hơn vải và tóc). Bảng màu không có `edge` (thú cưng) thì trộn với `SELOUT`. Không vẽ viền ngoài trong lưới; nét bên trong (lông mày, nếp áo) dùng tông tối của vùng.
- Tuỳ chọn phần (`fpart(..., opt)`): `join` (thẻ coi như liền: hông và áo ngắn liền hai chân, không nét ngang), `front` (vật trước người như cốc đang cầm: có viền riêng cả trên nền áo).
- Phần đứng yên không tính ô của phần cử động (tay, chân, cốc, giấy): dưới tay vẫn có viền thân, tay nhấc lên không hở viền. Phần cử động tính mọi phần đứng yên, nên lúc nghỉ không có nét giữa tay và thân (tách bằng tông: tay trái `dc`, mép thân trái dưới tay tối `C`, thân phải `C`, tay phải `cC`). Hai chân là hai nhóm khác nhau nên giữa chúng có một nét.
- Mỗi phần có lớp CSS cho hoạt hình (`armL`, `armR`, `legL`, `legR`, `eyes`, `sip`, `wave`): phần liền nhau cùng lớp gộp chung một `<g>`. Giữ nguyên các lớp này, `style.css` dựa vào chúng. `figAt` đặt người bằng `transform` ở `<g>` ngoài cùng; lớp hoạt hình nằm bên trong, nên transform của CSS không đè lên vị trí.

### 11.3 Chữ trong lưới

| Chữ | Màu | Chữ | Màu |
|---|---|---|---|
| `s` `S` `v` `E` | da, da tối, da sáng (đầu hói bóng), bóng sâu (dưới cằm, cổ) | `h` `H` `j` `K` | tóc, tóc tối, tóc sáng, rất tối (lông mày nam) |
| `e` `w` `A` | con ngươi, lòng trắng, tròng mắt | `k` `m` `r` | má hồng, miệng, môi |
| `c` `C` `d` `D` | áo: màu tính năng, tối, sáng, rất tối | `i` `I` | áo trong (blouse Tester) |
| `x` `X` | trắng, trắng tối | `t` `T` | cà vạt |
| `p` `P` | quần, váy | `l` `L` | chân: màu quần, hay màu da khi mặc váy |
| `b` `B` `O` `N` | giày, đốm bóng mũi giày, đế (theo đôi: `SOLES`), gấu quần hay tất trắng khi mặc váy | `q` `Q` | màu phụ kiện riêng (mũ len, dây buộc tóc, bút, bìa sách, sọc áo len) |
| `g` | gọng kính | `y` `Y` `M` | chụp tai nghe, quai kim loại, dòng chữ trên giấy |
| `a` `f` | vàng (khuyên tai, khoá thắt lưng), kẹp tóc | `Z` `u` | thắt lưng, kim loại sáng (nút, khoá, còi) |
| `z` `n` `R` | nước, gỗ cán kính lúp, đỏ | `1` `2` `3` | mũ kê-pi quản đốc |

Màu da, tóc, quần, giày, phụ kiện nằm trong các mảng `SKIN`, `HAIR` (`01-core.js`), `PANTS`, `SHOES`, `ACCENT`: đây là **ngoại lệ có chủ ý** của mục 3 (người cần nhiều tông da, tóc). Áo luôn lấy **màu tính năng**: đó là thông tin, không đổi vì thẩm mỹ.

### 11.4 Ngoại hình theo ID (`look`)

- Cố định theo ID (băm trộn bit `mixH`, mỗi đặc điểm một khoá riêng nên không dính nhau): nam/nữ, **dáng người**, kiểu tóc, màu tóc (người có tuổi tóc bạc), da (6 tông), màu tròng mắt, màu phụ của áo, quần hay váy, giày, kính, râu, khuyên tai, kẹp tóc (nơ), mũ, kiểu áo.
- **Dáng người** (`BUILDS`, `02-people.js`): `normal`, `slim`, `stocky`, `tall`, `short`, `petite`, `big`, `elder`: thân 8/10/12 ô, đầu và thân dời xuống `dy` hàng (chân ngắn đi tương ứng, đế giày luôn ở hàng 37). Tay, chân, váy, đồ cầm tay sinh theo khung (`frameOf`). Nữ hay ra dáng nhỏ nhắn, mảnh (`BUILD_POOL_F`).
- **Dữ liệu tách file** (nạp sau `02-people.js`, chỉ dùng lúc vẽ): `02-style-hair.js` có kiểu tóc (`HAIR_FRONT`, `HAIR_M`, `HAIR_F`, nhìn sau `HAIR_BACK_OWN` / `HAIR_BACK_TAIL` / `HAIR_CURTAIN`), mũ (`HATS` với `no:` kiểu tóc không đội được), râu (`BEARDS`, `BEARD_POOL`; râu dài `elder` chỉ cho người có tuổi), kính, khuyên, kẹp. `02-style-wear.js` có trang phục (`WEAR`: `f`, `b`, `white`, `straight`, `long`, `fixed`, `sleeve`, `who`) và `WEAR_BY_ROLE`. Danh sách kiểu xem thẳng trong hai file đó (header ghi hợp đồng dữ liệu).
- Mặt nữ: mắt 2×3 có mi cong, đốm sáng, tròng màu (`IRIS`), không vẽ mũi, má hồng 2 ô; gọng kính nữ màu hồng đất (gọng đen đè lên mắt to trông như mặt nạ).
- Thú cưng (`04-pets.js`) dùng cùng bộ máy: lưới chó, mèo, chuột với bảng màu riêng (`DOG_INK`, `CAT_INK`, `MOUSE_INK`), gốc ở giữa chân, mặt quay phải.
- Ngoại hình viết tay (`OWNER_LOOK`, `FOREMAN_LOOK`) chỉ nêu phần khác mặc định (`fullLook`).

### 11.5 Thêm kiểu mới

- **Kiểu tóc**: thêm lưới vào `HAIR_FRONT` (24 cột, sọ ở cột 6-17 hàng 2-13, lông mày hàng 7, mắt hàng 8-9: tóc mái không xuống quá hàng 6), thêm tên vào `HAIR_M` hay `HAIR_F`. Tóc nhìn từ sau tự suy ra (`hairBack` tô kín sọ); kiểu có đuôi lệch một bên thì thêm đuôi ở gáy như `TAIL_BACK`, `BRAID_BACK`; tóc dài phủ lưng thì thêm vào `HAIR_CURTAIN`. Tóc cao (búi, xù) thêm vào `BIG_HAIR` để không đội mũ len. Tóc nhô cao hơn hàng 0 (vuốt ngược) khai số hàng trong `HAIR_UP` và viết thêm từng ấy hàng ở đầu lưới; bộ máy dời cả đầu lên cho khớp (nhìn sau giữ nguyên các hàng nhô làm bóng khối tóc).
- **Mũ**: `HATS[k]` có `f`, `b`, `no` và `up` (số hàng chóp nhô cao hơn hàng 0, lưới viết từ hàng `-up`): mũ có chóp mà không nhô thì đè bẹp lên sọ như cái nắp.
- **Phụ kiện**: một lưới `ACC_*` 24 cột cùng hệ toạ độ cả người (hàng 0 là đỉnh đầu), thêm vào `headFront` (thứ tự: mặt, râu, tóc, khuyên, kẹp, kính, mũ, tai nghe).
- **Kiểu áo**: thêm cả `TORSO_F` (nhìn thẳng) và `TORSO_B` (nhìn sau), viết ở bề rộng 12 (`T6`; hàng vai `T7` 10 ô): `narrow` tự thu còn 10, `torsoStand` thắt eo, `torsoSit` nới rộng cho lưng người ngồi. Áo dài không thắt eo thì thêm vào `STRAIGHT`.
- **Đồ cầm tay**: lưới `PROP_*`, vẽ trước tay cầm nó (bàn tay đè lên đồ).
- Đã thử và bỏ: người 14×19 ô cỡ `PX` (đầu khối vuông, thân hộp, chân cọc: không đủ điểm cho tỉ lệ người); thân 12 ô (cộng hai tay rộng hơn đầu, trông như cái hộp); viền đen kịt; quai tai nghe tối (như mũ bảo hiểm); búi đôi trên đỉnh (như tai gấu); tay 3 ô (người bè như cái hộp); hoạ tiết xen từng cột hay vặn từng hàng (nếp ly, vặn thừng: lấm tấm như bàn cờ khi thu thân); mép tóc lượn từng hàng (răng cưa, lượn theo nhịp 2 hàng); mào tóc phồng đều cả đỉnh (thành đầu quả trứng, phải lệch một bên); làm sáng màu sẫm theo HSL cho đốm bóng (nâu thành ô liu).

### 11.6 Bảng nhân vật

Cảnh demo chỉ có vài ID. Để soi mọi kiểu, mở trang demo, chạy trong console (hoặc qua công cụ chụp CDP) một đoạn vẽ lưới nhiều người rồi chụp phóng to:

```js
let s=defs();['short','spiky','buzz','curly','long','bob','ponytail','bun','pigtails','braid','pixie','bald'].forEach((st,k)=>{
 const L={key:'x'+k,style:st,fem:k>=4&&k<11,hair:HAIR[k%8],skin:SKIN[k%6],glasses:k%3===0};
 s+=standFront(20+k*35,10,L,'coder',COLORS[k%7],'')+standBack(20+k*35,60,L,'coder',COLORS[k%7])+sitBack(20+k*35,112,L,'coder',COLORS[k%7],'type')});
document.body.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 720 160" width="1280" style="position:fixed;z-index:9;background:#c98d58;shape-rendering:crispEdges">'+s+'</svg>');
```

Đối chiếu: mặt đọc được (mắt, miệng), tóc nhìn sau khớp nhìn trước, không lỗ thủng trong viền, các dáng (`cup`, `paper`, `lens`, `book`, `cheer`, `sit`, `hand`, `stretch`) không lệch tay.
