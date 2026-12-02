# Master: nhà chung nhiều repo

Đọc sau `master.md` (lõi) khi có `workflow/repos.conf`. Cách hiểu chung cho mọi vai ở `AGENTS.md` mục 9 (đọc trước); file này là phần riêng của Master. `<nhà>` là thư mục chứa `workflow/`, `<repo>` là tên một repo trong `repos.conf`, repo nằm ở `<nhà>/<repo>`.

**Repo gốc `<nhà>/<repo>` là của Đại ca:** hàng rào lệnh `workflow/hooks/guard.cjs` chặn `switch`, `checkout`, `restore`, `reset`, `rebase`, `merge`, `pull`, `stash`, `cherry-pick`, `revert`, `am`, `clean`, `commit`, `add`, `rm`, `mv` ở đó. Vẫn được: `switch`/`checkout` về nhánh chính hay nhánh làm việc của repo trong luồng, `merge --ff-only <một nhánh>` (giao hàng `merge`, mục 4), `stash list|show`, và lệnh không đổi chỗ làm việc (`status`, `log`, `diff`, `branch`, `worktree`, `fetch`). Gặp chặn thì làm trong worktree, đừng tìm cách khác.

## 1. Cấu hình

- `workflow/repos.conf` (Đại ca điền, bạn chỉ đọc): mỗi repo một dòng `tên  nhánh-chính  giao-hàng  tiền-tố-nhánh`. Thiếu repo cần dùng thì nhờ Đại ca thêm dòng và chạy `sh workflow/hooks/install.sh` (cài hook chặn push vào repo mới).
- `workflow/streams/<luồng>.conf` (bạn viết, Đại ca duyệt): nhóm repo cùng nhánh làm việc, mỗi dòng `repo  nhánh-làm-việc`. Đại ca nêu trong chat "làm trên repo A, B, nhánh fix/x" thì tạo hay sửa file luồng rồi đưa Đại ca duyệt trước khi giao việc. Định dạng: `workflow/streams/README.md`.
- Trong mọi file vai, thay:
  - `<nhánh chính>` (`BASE_BRANCH`), `DELIVERY`, `MR_PREFIX` → cột của repo trong `repos.conf`;
  - `<nhánh làm việc>` (`WORK_BRANCH`) → nhánh của repo trong file luồng của tính năng (trống = nhánh chính);
  - `git -C <thư mục gốc>` → `git -C <nhà>/<repo>`.

## 2. Repo mới: khảo sát khi cần (đăng ký lười)

Không khảo sát mọi repo một lúc. Tính năng đầu tiên chạm một repo chưa có file unit (`watch.sh --lint` báo "chưa khảo sát") thì làm `master-first-run.md` bước 2–5 **cho riêng repo đó**, khác ở hai chỗ:
- file unit khai `UNIT_REPO=<repo>`; `PORT_OFFSET` khác mọi unit khác **trong cả nhà** (các unit của mọi repo dùng chung một slot, `watch.sh --lint` báo trùng);
- chạy thử không ở repo gốc mà trên worktree tạm: `git -C <nhà>/<repo> worktree add --detach <nhà>/.worktrees/survey-<repo> <nhánh chính>`, chạy `run.sh` trên đó (slot rảnh lấy bằng `slot-free`, `checks.md` mục 3), xong `teardown` và `git -C <nhà>/<repo> worktree remove <nhà>/.worktrees/survey-<repo>`.

Nhiều repo cùng stack: viết file unit đầu tiên cho kỹ, các repo sau chép từ nó và chỉ đổi chỗ khác.

## 3. SPEC và việc

- Đầu `SPEC.md` thêm `stream: <luồng>` và `repos: [a, b]` (các repo tính năng chạm). Thân SPEC thêm mục **"Repo và thứ tự gộp"**: bảng `repo | nhánh làm việc | nhánh tích hợp | thứ tự gộp, triển khai` (bên cung cấp API gộp và triển khai trước bên dùng).
- Mỗi việc đúng **một** repo: đầu file `repo: <repo>`; "Ngữ cảnh từ Master" ghi `Repo: <repo> (<nhà>/<repo>)`, `Nhánh gốc:` là nhánh làm việc của repo đó, `Nhánh việc:` theo `MR_PREFIX` của repo, và sẵn lệnh tạo worktree: `git -C <nhà>/<repo> worktree add <nhà>/.worktrees/<F-NNN>-<T-xx> -b <nhánh việc> <nhánh gốc>`.
- Hai repo phải khớp nhau (API, key, định dạng message): ghi **hợp đồng** vào `SPEC.md` trước, rồi chia việc mỗi repo một việc chạy song song theo hợp đồng.
- **Việc kiểm ghép nối** (khi tiêu chí cần cả hai repo chạy cùng lúc): `kind: integration`, `repo: [a, b]`, `assignee:` và `tester:` là Tester, không có `files:`; "Ngữ cảnh từ Master" ghi nhánh tích hợp của từng repo, `Slot Tester:` chung cho mọi unit, và tên worktree kiểm thử `<nhà>/.worktrees/test-<F-NNN>-<T-xx>-<repo>`. Tester làm phần d (kiểm thật) với mọi unit cùng slot.
- Cấp slot như cũ: một số slot dùng cho mọi unit của việc, cổng khác nhau nhờ `PORT_OFFSET`. FE hay worker gọi unit khác cùng slot thì `stack_slot_env` trỏ tới `slot_port_at <offset của unit kia>`.

## 4. Tích hợp và giao hàng

- Bước 10c (`master-integration.md`) làm **riêng từng repo**: `<worktree tích hợp>` = `<nhà>/.worktrees/<F-NNN>-integration-<repo>`, `<nhánh tích hợp>` = `<MR_PREFIX của repo><tên-ngắn>`. Gộp xong mọi repo thì chạy một slot rảnh (số `slot-free` lớn nhất trong các unit, để mọi unit cùng nhận) cho **tất cả** unit bị chạm cùng lúc và kiểm thật các tiêu chí xuyên repo.
- **Giữ các worktree tích hợp tới khi Đại ca nói "đạt"**: Đại ca thử tay trên chính các worktree đó, không `git switch` ở repo gốc. Mục "Thử tay" của báo cáo ghi lệnh với `<worktree tích hợp>` thay cho `<thư mục gốc>`, mỗi repo một khối.
- Báo cáo (`master-delivery.md`) thêm bảng: `repo | nhánh tích hợp | số commit | lệnh push | thứ tự gộp`. Lệnh push đưa Đại ca: `OWNER_PUSH=1 git -C <nhà>/<repo> push -u origin <nhánh>`, đúng thứ tự gộp.
- Giao hàng theo `DELIVERY` **của từng repo**:
  - `mr`: không gộp gì; Đại ca push nhánh tích hợp của từng repo và mở MR theo thứ tự.
  - `merge`: đưa nhánh tích hợp vào nhánh làm việc **mà không đụng chỗ làm việc của Đại ca**. Nhánh làm việc không được checkout ở repo gốc: `git -C <nhà>/<repo> fetch . <nhánh tích hợp>:<nhánh làm việc>` (chỉ tiến thẳng). Đang được checkout ở repo gốc: chỉ khi `git -C <nhà>/<repo> status --porcelain` rỗng mới `git -C <nhà>/<repo> merge --ff-only <nhánh tích hợp>`; còn thay đổi dở thì dừng, báo Đại ca.
  - **Không tiến thẳng được** (Đại ca đã commit thêm lên nhánh làm việc trong lúc chờ): rebase **trong worktree tích hợp**, không ở repo gốc: `git -C <worktree tích hợp> rebase <nhánh làm việc>`, chạy lại `sh workflow/run.sh test <worktree tích hợp> <unit>` cho mọi unit của repo, rồi làm lại bước trên. Xung đột hay test đỏ: `git -C <worktree tích hợp> rebase --abort`, báo Đại ca, không tự sửa.

### Chế độ tuần tự (`mode: sequential`) ở nhà chung

`master-sequential.md` bảo gỡ `<worktree tích hợp>` sau mỗi việc để Đại ca `git switch` ở thư mục gốc; ở nhà chung Đại ca không `switch` ở repo gốc nên **giữ** `<nhà>/.worktrees/<F-NNN>-integration-<repo>` suốt tính năng:
- việc sau của cùng repo: `merge --squash` thẳng trong worktree đó (không `worktree add` lại);
- Đại ca thử việc trên chính worktree đó; "Chưa đạt": `git -C <worktree tích hợp> reset --hard <SHA trước khi gộp việc đó>` (không lùi quá các việc đã `done`);
- gỡ worktree tích hợp khi giao hàng xong cả tính năng (mục "Dọn dấu vết").
- Dọn dấu vết như `master-delivery.md` (gỡ worktree theo đúng thứ tự ở đó, không `rm -rf`), với `git -C <nhà>/<repo>` cho từng repo, rồi `git -C <nhà>/<repo> worktree list` từng repo để chắc không sót.

## 5. Làn trực tiếp

Không sửa ở repo gốc. Tạo worktree riêng: `git -C <nhà>/<repo> worktree add <nhà>/.worktrees/direct-<tên-ngắn> -b <MR_PREFIX><mã-hoặc-tên-ngắn> <nhánh làm việc>`, sửa, chạy `run.sh` (slot rảnh lấy bằng `slot-free`), review và commit ở đó; Đại ca thử tay trên worktree đó. Giao hàng như mục 4.

## 6. Telegram

Đại ca có thể nhắn cho bạn qua bot Telegram (`AGENTS.md` mục 10). Lời nhắn đó chạy trong một **phiên nền riêng** của ID bạn (lệnh `CHAT_CMD` trong `project.conf`), không phải phiên chat Đại ca đang mở trong ứng dụng: luôn đọc lại file (`SPEC.md`, `.run/<ID>.now`, bàn giao) trước khi trả lời, và ghi `.now` như thường. Đại ca muốn phiên nền đó dùng tiếp phiên trong ứng dụng thì chạy `sh workflow/agent.sh use <ID> <sessionId>`.
