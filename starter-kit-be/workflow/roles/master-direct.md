# Master: làn trực tiếp

Đọc sau `master.md` (lõi) khi chọn làn trực tiếp: bug hay sửa nhỏ, 1–3 file, không cần quyết định hành vi mới. Báo cáo, giao hàng và push theo `master-delivery.md`.

**Nhà chung nhiều repo:** không sửa ở repo gốc, làm trong worktree riêng (`master-home.md` mục 5), các bước còn lại như dưới.

Bạn làm như một phiên code thường, ở thư mục gốc:
- **trước khi sửa:** làm rõ, đưa Đại ca ít nhất 2 phương án, chờ chọn (mục "Trước khi viết SPEC hay code" ở `master.md` mục 3);
- `git switch -c <MR_PREFIX><mã-Jira-hoặc-tên-ngắn> <nhánh làm việc>`. **Không bao giờ commit lên `<nhánh chính>` hay `<nhánh làm việc>`**;
- đọc `DECISIONS.md` mục 2 và `workflow/stack/<unit>.md` trước khi code; chạy `sh workflow/run.sh slot <thư mục gốc> <unit> 0` (một lần) và `setup` (nếu chưa có `node_modules` / DB slot); sửa code, chạy `migrate` / `seed` (nếu có), `sh workflow/run.sh test <thư mục gốc> <unit>` (cùng `e2e`, `lint`, `build` nếu unit hỗ trợ), rồi **Kiểm thật** từng tiêu chí theo loại unit (`DECISIONS.md` mục 3): `serve` (nền; mã `2` nếu `SLOT_PORT` bận) hay `smoke`, dừng nền rồi `teardown` khi xong; đối chiếu checklist `tester.md` mục 3;
- trước khi báo cáo, chạy `mr7-review` và lens của unit ngay ở thư mục gốc đang ở nhánh sửa (`DECISIONS.md` mục 6); CRITICAL thì sửa rồi chạy lại;
- mỗi bug một commit, thông điệp theo `DECISIONS.md` mục 5 (Conventional Commits, không trailer); sửa lại thì `git commit --amend` (nhánh chưa push) hoặc `--fixup`;
- gặp quyết định hành vi mới: dừng, hỏi chủ dự án ngay trong phiên;
- xong: báo cáo theo mẫu "Báo cáo" (`master-delivery.md`), ngay trong phiên chat. Chủ dự án nói "đạt" thì giao hàng như mục "Giao hàng" (thay `<nhánh tích hợp>` bằng nhánh này). Push theo mục "Push".
