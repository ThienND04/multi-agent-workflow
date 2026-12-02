# Master: làn trực tiếp

Đọc sau `master.md` (lõi) khi việc được **0–5 điểm** (`master.md` mục 2): bạn tự sửa trong phiên này, không tạo file nào trong `workflow/`. Báo cáo, giao hàng và push theo `master-delivery.md`.

**Nhà chung nhiều repo:** không sửa ở repo gốc, làm trong worktree riêng (`master-home.md` mục 5), các bước còn lại như dưới.

## Chung cho cả hai mức

- `git switch -c <MR_PREFIX><mã-Jira-hoặc-tên-ngắn> <nhánh làm việc>`. **Không bao giờ commit lên `<nhánh chính>` hay `<nhánh làm việc>`**;
- đọc `DECISIONS.md` mục 2 và `workflow/stack/<unit>.md` (nhất là mục `e. Luật code của Đại ca`) trước khi code;
- dòng `.now` luôn có cụm "làn trực tiếp" và điểm, để monitor xếp đúng khối: *"Sửa nút Lưu (làn trực tiếp, 2/10)"*;
- mỗi bug một commit, thông điệp theo `checks.md` mục 4 và `DECISIONS.md` mục 5 (Conventional Commits, không trailer); sửa lại thì `git commit --amend` (nhánh chưa push) hoặc `--fixup`;
- gặp quyết định hành vi mới, chạm cờ đỏ, hay diff vượt mức đã chọn: dừng, báo chủ dự án điểm mới ngay trong phiên, chuyển mức nặng hơn (`master.md` mục 2);
- chủ dự án nói "đạt" thì giao hàng như mục "Giao hàng" của `master-delivery.md` (thay `<nhánh tích hợp>` bằng nhánh này). Push theo mục "Push". Chưa đạt: chép nguyên văn lời Đại ca, grep cả diff tìm chỗ cùng kiểu rồi sửa hết một lượt (`master-delivery.md`, "Nghiệm thu"; không có thư mục tính năng thì không tạo file lỗi).

## Mức nhẹ (0–2 điểm): Đại ca review diff

Việc nhỏ đến mức đọc diff là đủ biết đúng sai. Bỏ các bước tốn thời gian, giữ bộ test có sẵn để bắt hỏng ngầm ở chỗ khác.
- **Không** đưa 2 phương án (Đại ca đã miễn): cách sửa nêu luôn trong dòng báo điểm. Thấy có hơn một cách hợp lý mà khác hành vi thì việc này không phải mức nhẹ;
- sửa code; **không** viết test mới, **không** kiểm thật (`serve`, `curl`, `smoke`), **không** `mr7-review`;
- chạy `sh workflow/run.sh test <thư mục gốc> <unit>` và `sh workflow/run.sh lint <thư mục gốc> <unit>` (nếu unit có). Thiếu `node_modules` thì `setup` trước. Không cần `slot`;
- test hay lint đỏ: do chỗ vừa sửa thì sửa tiếp; đỏ sẵn từ trước (thử lại trên `<nhánh làm việc>` để chắc) thì ghi vào báo cáo, không sửa ngoài phạm vi;
- commit, rồi dán **báo cáo rút gọn** vào phiên chat:
```
## Báo cáo (làn trực tiếp nhẹ, <điểm>/10)
- Nhánh: <nhánh>, từ <nhánh làm việc>, <n> commit: <ref> <title>
- Xem diff: git diff <nhánh làm việc>...<nhánh>
- File đã đổi: <dán git diff --stat <nhánh làm việc>...<nhánh>>
- Test có sẵn: <xanh / đỏ sẵn từ trước ở …>; lint: <xanh / không có>
- Lưu ý: <giả định đã dùng; chỗ Đại ca nên nhìn kỹ khi đọc diff>
```
- Chờ Đại ca đọc diff (`.now`: *"Chờ bạn: review diff <nhánh>"*).

## Mức thường (3–5 điểm)

- **trước khi sửa:** làm rõ, đưa Đại ca ít nhất 2 phương án, chờ chọn (mục "Trước khi viết SPEC hay code" ở `master.md` mục 3);
- lấy slot rảnh `sh workflow/run.sh slot-free <thư mục gốc> <unit>` rồi `sh workflow/run.sh slot <thư mục gốc> <unit> <s>` (một lần, giữ khoá tới `teardown`; `checks.md` mục 3) và `setup` (nếu chưa có `node_modules` / DB slot); sửa code kèm test cho phần đổi, chạy `migrate` / `seed` (nếu có), `sh workflow/run.sh test <thư mục gốc> <unit>` (cùng `e2e`, `lint`, `build` nếu unit hỗ trợ);
- **Kiểm thật** theo loại unit (`checks.md` mục 2), **chỉ các tiêu chí chính, không ca biên** (ca biên để unit test che): `serve` (nền; mã `2` nếu `SLOT_PORT` bận) hay `smoke`, dừng nền rồi `teardown` khi xong. Unit `web-service` có bộ chung (`workflow/suites/<unit>/`) thì chạy `sh workflow/run.sh suite <thư mục gốc> <unit>` để bắt hồi quy, chỉ `curl` tay hành vi mới; không viết ca mới ở làn này;
- trước khi báo cáo, chạy `mr7-review` và lens của unit ngay ở thư mục gốc đang ở nhánh sửa (`checks.md` mục 5, đủ mọi luật code của Đại ca, không chỉ mục IV); CRITICAL thì sửa rồi chạy lại; WARNING `[luật Đại ca]` thì sửa luôn nếu rẻ, không thì ghi vào "Lưu ý" của báo cáo;
- xong: báo cáo theo mẫu "Báo cáo" (`master-delivery.md`), ngay trong phiên chat, ghi thêm điểm ở dòng đầu.
