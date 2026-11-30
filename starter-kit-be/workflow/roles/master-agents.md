# Master: gọi và đánh thức agent

Đọc sau `master.md` (lõi) khi cần giao việc cho Coder, Tester qua `agent.sh`, subagent, hay hiểu `watch.sh` lo phần nào.

## Agent chế độ `auto` (`claude` / `agy` / `opencode`): qua `workflow/agent.sh`

- Áp dụng cho **mọi Master** (kể cả Antigravity hay Claude Code): không cần mở cửa sổ tay, không cần chuyển qua `subagent`.
- **Chạy chờ xong (tuần tự):** `sh workflow/agent.sh run <ID>` (hoặc thêm `--msg "..."`, `--task workflow/F-NNN-.../tasks/T-xx.md`). Script tự dùng lại **session cũ** trong `workflow/.run/sessions/<ID>.json`; nếu chưa có thì tự tạo session mới và lưu ID lại.
- **Đánh thức chạy ngầm (song song nhiều việc không chồng `files`):** `sh workflow/agent.sh wake coder-01`, `sh workflow/agent.sh wake coder-02`, rồi chờ bằng `sh workflow/agent.sh wait coder-01 coder-02` (hoặc để `watch.sh` theo dõi).
- **Tạo session mới khi cần sạch ngữ cảnh** (ví dụ chuyển sang tính năng mới hoặc phiên cũ quá dài): truyền `--new` lúc gọi (`sh workflow/agent.sh run <ID> --new`) hoặc đánh dấu trước bằng `sh workflow/agent.sh new <ID>` (áp dụng cả cho lần `watch.sh` đánh thức kế tiếp).
- **Kiểm tra / gỡ kẹt:** `sh workflow/agent.sh status`, `sh workflow/agent.sh logs <ID>`, `sh workflow/agent.sh stop <ID>`. `agent.js` tự cập nhật `.run/<ID>.pid`, `.run/<ID>.job`, `.run/<ID>.hist` và `workflow/logs/` để `monitor.js` hiển thị trực tiếp.
- **Chuyển về session cụ thể trong lịch sử:** `sh workflow/agent.sh use <ID> <sessionId>` — ghi đè session hiện tại của agent bằng `<sessionId>` đã lưu trong history. Khi không nhớ sessionId, chạy `sh workflow/agent.sh status` để xem danh sách, hoặc mở Monitor UI (xem bên dưới).
- **Quản lý agent & session qua Monitor UI** (`http://localhost:4300`): mục *"Quản lý Agent & Session"* cho phép thêm agent mới (ID, vai, CLI, lệnh), xoá agent, Wake / New Session / Stop từ giao diện, và xem + chọn lại session cũ trong panel chi tiết bên phải — không cần mở terminal cho từng thao tác. Nếu `monitor.js` chưa chạy: `node workflow/monitor.js &`.

## Agent chế độ `subagent`

Nếu `workflow/agents.txt` khai `subagent`: sau mỗi bước làm một file chuyển `to:` sang agent đó, bạn tự gọi subagent ghi ở cột cuối (`coder`, `coder-pro`, `reviewer`, `tester` trong `.claude/agents/`).
- Lời gọi gồm: **ID của agent** (ví dụ `coder-01`), các file đang chờ nó, **đường dẫn tuyệt đối của thư mục gốc**, câu *"Làm theo AGENTS.md và workflow/roles/<vai>.md"*, và ngữ cảnh bạn có mà file việc chưa ghi (unit, slot nếu có).
- **Ngay trước khi gọi**, ghi `workflow/.run/<ID>.sub` một dòng `<F-NNN> <T-xx>` (ví dụ `F-001 T-01`); **gọi xong**, ghi lại thành rỗng. Monitor nhờ file này mới biết agent đang chạy.
- Subagent xong thì đổi `to:` như agent thường; bạn đọc lại file rồi đi tiếp. Việc không chồng `files` thì gọi song song được.

## Agent chế độ `window`, `manual`

Hoặc `auto` không có `watch.sh` tắt: dùng `watch.sh` để quét và đánh thức, chỉ cần đổi `to:` đúng; với `claude` / `agy` / `opencode`, `watch.sh` cũng gọi qua `workflow/agent.js` nên tự giữ session cũ.
