# Quyết định của dự án

Master điền ở lần đầu trong dự án (`workflow/roles/master-first-run.md`), chỉ sửa khi Đại ca đồng ý. Coder, Tester đọc, không sửa.
Chỗ chưa điền ghi `TODO(<TRƯỜNG>)`; chỗ khảo sát chưa rõ ghi `[NEEDS CLARIFICATION]`. Còn một trong hai dấu này thì chưa giao việc code.

File này **chỉ chứa dữ liệu của dự án**. Luật chung của kit (cách chạy lệnh, kiểm thật, slot, commit, review) ở `workflow/roles/checks.md`, được cập nhật cùng kit; đừng chép luật đó vào đây. Số mục giữ như khuôn cũ để các chỗ trỏ `DECISIONS.md mục N` vẫn đúng. Khuôn: tách luật chung (kit 2026.12.02).

## 1. Unit và lệnh

Unit là một phần chạy được riêng của dự án, có `workflow/stack/<unit>.sh` (lệnh) và `<unit>.md` (ghi chú), định dạng ở `workflow/stack/README.md`. Cách gọi và danh sách động từ của `run.sh`: `workflow/roles/checks.md` mục 1.

| unit | repo | thư mục | loại | ngôn ngữ/phiên bản | trình gói | file stack | nguồn lệnh | Đại ca duyệt |
|---|---|---|---|---|---|---|---|---|
| TODO(UNIT) | TODO(REPO) | TODO(THƯ_MỤC) | TODO(LOẠI) | TODO(NGÔN_NGỮ) | TODO(TRÌNH_GÓI) | `workflow/stack/TODO(UNIT).sh` | TODO(NGUỒN) | TODO(NGÀY) |

Cột repo: `.` ở chế độ một repo; ở nhà chung nhiều repo là tên repo trong `workflow/repos.conf`, khớp `UNIT_REPO` của file unit (`AGENTS.md` mục 9). `PORT_OFFSET` khác nhau giữa mọi unit (nhà chung: mọi unit của mọi repo), vì các unit của một việc chạy chung một slot.

Loại: `web-service` | `web-frontend` | `cli` | `library` | `worker`, quyết định cách kiểm thật (`workflow/roles/checks.md` mục 2). Nguồn lệnh: file đã khảo sát, ngày, SHA ngắn.

Tài khoản, khoá THỬ của slot (chỉ giá trị thử, không dùng thứ thật, không đọc hay in `.env`): TODO(TÀI_KHOẢN_THỬ) (lấy ở đâu: seed, endpoint đăng ký, file mẫu; cho unit nào). Biến môi trường nền cần khi chạy worktree (tên biến, lấy từ `.env.example` / `.env.sample` / `.env.template`, cách đọc ở `workflow/roles/checks.md` mục 1): TODO(BIẾN_NỀN).

## 2. Quy ước code

### 2a. Luật chung

Theo `workflow/OWNER-RULES.md` (nguyên văn) và AGENTS.md mục 8.
Ưu tiên khi xung đột: OWNER-RULES mục II (luật thay bằng bản khác không có mục đó thì: đúng và an toàn, dễ đọc, DRY, hiệu năng sau khi đo).

### 2b. Quy ước theo unit

Mỗi unit ở `workflow/stack/<unit>.md`: chỉ ghi điều KHÁC mặc định, mỗi điều kèm nguồn. Code cũ khác OWNER-RULES ở đâu thì ghi ở đó. Luật code của Đại ca áp cho unit (kèm ví dụ cụ thể) ở mục `e. Luật code của Đại ca` của file đó (`workflow/stack/README.md` mục 2).

## 3. Kiểm thật

Cách làm theo loại unit: `workflow/roles/checks.md` mục 2. Ghi riêng của dự án (ngoài luật chung, mỗi điều kèm nguồn; không có thì ghi "không"): TODO(KIỂM_THẬT_RIÊNG).

## 4. Slot

Cách dùng slot, khoá slot, `slot-free`, `UNIT_MIN_SLOT`: `workflow/roles/checks.md` mục 3.
- Trạng thái: TODO(SLOT) (ví dụ: unit nào đặt `UNIT_MIN_SLOT` và vì sao; bảng chia slot cố định nếu Đại ca muốn, mỗi dòng kèm ngày duyệt).

## 5. Quy ước commit

Luật chung (Conventional Commits, không trailer, ai commit ở đâu): `workflow/roles/checks.md` mục 4. Của dự án, Master đối chiếu `git log` ở lần đầu:
- Ngôn ngữ, thể: TODO(NGÔN_NGỮ_COMMIT) (mặc định tiếng Anh, thể mệnh lệnh).
- Scope, mã Jira (đặt ở đâu, nếu dự án đòi): TODO(SCOPE_JIRA).
- Ví dụ lấy từ lịch sử git: TODO(VÍ_DỤ_COMMIT).

## 6. Review

Cách review, mức độ, 12 stage, luật code của Đại ca khi review: `workflow/roles/checks.md` mục 5. Ghi riêng của dự án (mỗi điều kèm nguồn; không có thì ghi "không"):
- Base branch và công cụ quét cả thư mục gốc đã bỏ qua `.worktrees` (jest, eslint, prettier, docker build; `master-first-run.md` bước 7): TODO(REVIEW_RIÊNG).

---

Nhật ký thay đổi (chỉ ghi thêm, ngay trên dòng phiên bản; mỗi lần sửa tăng Phiên bản, đổi "Sửa lần cuối"):
- TODO(NGÀY) TODO(ID_MASTER): lập file.

Phiên bản: 1 | Lập: TODO(NGÀY) | Sửa lần cuối: TODO(NGÀY)
