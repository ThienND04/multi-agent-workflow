---
name: pixel-ui
description: Phong cách pixel ấm áp (kiểu game nông trại, xây dựng 2D) cho trang monitor của starter-kit-be. Dùng khi sửa bất cứ gì trong starter-kit-be/workflow/monitor-ui/ (style.css, js/02-art.js, js/03-office.js, đồ đạc, nhân vật, chó mèo, khung HTML) hay thêm đồ vật, hiệu ứng mới vào văn phòng.
---

# pixel-ui: phong cách pixel ấm áp cho monitor

Monitor là một "văn phòng pixel": mỗi tính năng một dãy bàn, mỗi agent một nhân vật. Mọi hình vẽ bằng **SVG do JavaScript tự ghép** (không ảnh, không sprite, không font tải từ mạng), nhưng phải trông như **tranh điểm ảnh** của dòng game pixel ấm áp: gỗ, cỏ, nắng, khung viền gỗ, chữ khối, chuyển động theo khung hình.

Lấy cảm hứng từ **thể loại**, không chép game nào: không dùng nhân vật, hình, bảng màu đặc trưng, logo, tên riêng của một game có thật.

## 1. File và nơi sửa

| File | Nội dung |
|---|---|
| `workflow/monitor-ui/style.css` | Khung HTML: bảng, nút, ô nhập, huy hiệu, băng rôn, khung cảnh |
| `workflow/monitor-ui/js/02-art.js` | **Hàm vẽ nền** (mục 4), bảng màu (mục 3), tường, sàn, đồ đạc, nhân vật, bàn ghế, bong bóng, biển tên |
| `workflow/monitor-ui/js/03-office.js` | Dựng văn phòng: dãy bàn, tiêu đề khối, bảng trắng |
| `workflow/monitor-ui/js/04-pets.js`, `07-play.js` | Chó, mèo, chuột, bóng, máy bay giấy |
| `workflow/monitor-ui/js/05-fun.js`, `06-foreman.js` | Hoạt hình vui, quản đốc |
| `workflow/monitor.js` | Máy chủ. **Không** đặt CSS hay mã vẽ ở đây |

Máy chủ đọc lại các file mỗi lần phục vụ: sửa xong chỉ cần tải lại trang, không khởi động lại monitor.

## 2. Lưới điểm ảnh

- Cảnh SVG rộng `W = 720` đơn vị. **Một điểm ảnh nghệ thuật `PX = 2` đơn vị** (khoảng 3 điểm ảnh màn hình ở cửa sổ 1200px).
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
4. Dừng monitor xem thử, ghi ảnh trước/sau vào mô tả commit hay báo cáo.
