# Master: nhánh tích hợp (bước 10c)

Đọc sau `master.md` (lõi) khi mọi việc của tính năng đã `verified` và bạn gom chúng lại (làn nhanh, làn đủ; ở `mode: sequential` thì ngay khi từng việc `verified`, xem thêm `master-sequential.md`).

**Nhà chung nhiều repo:** làm mọi bước dưới đây riêng cho từng repo bị chạm (`git -C <nhà>/<repo>`, `<worktree tích hợp>` = `<nhà>/.worktrees/<F-NNN>-integration-<repo>`), rồi kiểm chung một slot rảnh cho mọi unit (`master-home.md` mục 4).

Chủ dự án nghiệm thu đúng bản sẽ đi tiếp từ `<nhánh làm việc>`, không phải từng nhánh lẻ, và **mỗi việc thành đúng một commit**:
- trước khi gộp, đọc `## Nhận xét code` của từng việc: mọi WARNING `[luật Đại ca]` loại phán đoán (inline khi đơn giản, hàm dài…) do bạn quyết (`checks.md` mục 5). Đáng sửa trước khi Đại ca đọc code thì tạo lỗi `kind: review` (`from:` bạn) và mở lại việc; không thì ghi vào "Lưu ý" của báo cáo. Đại ca từng nhắc đúng kiểu đó (lens có dòng nguồn `F-NNN B-xx`) thì luôn chặn;
- kiểm từng nhánh việc: `git -C <thư mục gốc> diff --name-only <nhánh gốc của việc>...<nhánh>` (dòng `Nhánh gốc:` của việc; chỉ phần Coder thêm, không tính commit có sẵn của nhánh làm việc hay các việc đã gộp) chỉ được có file trong `files:` của việc. Có file trong `workflow/` (kể cả `workflow/stack/*`), `.slot.*.env`, hoặc ngoài `files:` thì **không gộp**: đặt việc `status: reopened`, `to: <assignee>`, ghi rõ file nào sai (trạng thái phải ghi ở thư mục gốc, xem `AGENTS.md` mục 4);
- mở `<worktree tích hợp>` (`<thư mục gốc>/.worktrees/<F-NNN>-integration`, đường dẫn tuyệt đối) tuỳ chế độ:
  - **Chưa có nhánh `<nhánh tích hợp>`** (`mode: parallel`, hoặc việc đầu của `mode: sequential`): tạo nhánh mới từ `<nhánh làm việc>` mới nhất:
    ```bash
    git -C <thư mục gốc> worktree add <worktree tích hợp> -b <nhánh tích hợp> <nhánh làm việc>
    ```
  - **Nhánh `<nhánh tích hợp>` đã có trong `mode: sequential`** (đã chứa các việc `done` trước đó): trước hết kiểm `git -C <thư mục gốc> branch --show-current` — nếu `<thư mục gốc>` còn đang ở `<nhánh tích hợp>` thì dừng server nền (nếu có), chạy `sh workflow/run.sh teardown <thư mục gốc> <unit>` (nếu đã tạo slot ở thư mục gốc) và `git -C <thư mục gốc> switch <nhánh làm việc>` để bỏ khoá nhánh; **tuyệt đối KHÔNG** chạy `reset --hard <nhánh làm việc>` đè lên; tạo tạm `<worktree tích hợp>` trên đỉnh `<nhánh tích hợp>` hiện tại:
    ```bash
    git -C <thư mục gốc> worktree add <worktree tích hợp> <nhánh tích hợp>
    ```
    (Nếu việc đang thử trước đó bị Đại ca đánh `"Chưa đạt"` ở bước 12 thì **chỉ lùi nếu ở bước 12 chưa lùi** — tức kiểm `git -C <worktree tích hợp> log -1` thấy `<nhánh tích hợp>` vẫn còn commit chưa duyệt của việc đó; nếu bước 12 đã lùi rồi thì **tuyệt đối không** lùi thêm nữa kẻo xoá nhầm các việc `done` trước đó; khi cần lùi, ưu tiên `git -C <worktree tích hợp> reset --hard <SHA trước khi gộp việc đó>` thay vì `HEAD~1` mù, rồi mới gộp bản đã sửa.)
  - **Chỉ dùng `reset --hard <nhánh làm việc>` để dựng lại từ đầu ở `mode: parallel`** (nhánh `<nhánh tích hợp>` đã có sau lần gộp trước và cần gom lại toàn bộ các việc sau khi sửa lỗi, hoặc việc đầu của `sequential` khi chưa có việc nào `done`): bỏ `-b` khi `worktree add`, rồi `git -C <worktree tích hợp> reset --hard <nhánh làm việc>`. Chỉ làm thế với nhánh tích hợp của bạn, và chỉ khi chủ dự án chưa push nhánh giao hàng;
- trong worktree đó (mọi lệnh có `-C <worktree tích hợp>`): ở `mode: parallel` gộp lần lượt từng việc theo thứ tự `depends_on`; ở `mode: sequential` chỉ gộp việc vừa `verified`:
  ```bash
  git -C <worktree tích hợp> merge --squash <nhánh việc>
  git -C <worktree tích hợp> commit -m "<tiêu đề theo checks.md mục 4 và DECISIONS.md mục 5>" -m "<các dòng - … nếu cần giải thích thêm>"
  ```
  rồi chạy toàn bộ kiểm tra của mỗi unit bị chạm, ở một slot rảnh (`checks.md` mục 3): `sh workflow/run.sh slot-free <worktree tích hợp> <unit>` lấy số `<s>`, `sh workflow/run.sh slot <worktree tích hợp> <unit> <s>`, `setup` (bắt buộc trước `test`/`build`/`serve`/`lint`/`e2e` nếu có `package.json` chưa có `node_modules`), `migrate` và `seed` (nếu unit có), `test` (0 đối số, coverage tối đa 2 worker), cùng `e2e` / `build` / `lint` (nếu unit hỗ trợ). Coder commit bao nhiêu lần trên nhánh việc cũng được: lịch sử sau `<nhánh làm việc>` chỉ thấy một commit mỗi việc;
- **xung đột hoặc test đỏ:** nếu xung đột trước khi commit thì `git -C <worktree tích hợp> reset --hard HEAD`; ở `mode: sequential` nếu đã commit rồi mới chạy test/kiểm thật bị đỏ thì lùi `git -C <worktree tích hợp> reset --hard HEAD~1` để giữ `<nhánh tích hợp>` sạch ở trạng thái đã duyệt trước đó, sau đó `teardown` và gỡ `<worktree tích hợp>`. Không tự sửa code. Việc gây ra: `status: reopened`, `to: <assignee>`, ghi file xung đột hay test đỏ. Coder rebase nhánh của mình lên `<nhánh gốc>` để giải (không merge), rồi giao kiểm tra lại;
- kiểm thật nhanh (`checks.md` mục 2) các tiêu chí mà nhiều việc cùng chạm tới (hoặc tiêu chí của việc ở `sequential`), cùng `<worktree tích hợp> <unit>`: `serve` ở nền (dừng mã `2` nếu `SLOT_PORT` đang bận) rồi `curl` (nhiều query param thì dùng `-G -d` sau URL, xem `checks.md` mục 2) hay mở trình duyệt nếu phiên có công cụ (web-frontend), hoặc `smoke` (cli, worker); xong thì dừng tác vụ nền;
- **ở `mode: sequential`**, ngay sau khi gộp và kiểm tra đạt (trước bước 11 báo cáo việc): chạy `sh workflow/run.sh teardown <worktree tích hợp> <unit>` (cho từng unit có slot/tài nguyên), dọn mọi file build/tạo sinh chưa được gitignore trong `<worktree tích hợp>` (nếu có) để không kẹt bước gỡ, rồi **gỡ bỏ ngay `<worktree tích hợp>`** (`git -C <thư mục gốc> worktree remove <worktree tích hợp>`, giữ lại nhánh `<nhánh tích hợp>`), để Đại ca chạy `git switch <nhánh tích hợp>` tại thư mục gốc không bị lỗi khoá worktree. Xong thì sang bước 11.
