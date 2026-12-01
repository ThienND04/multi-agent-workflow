# Master: gọi và đánh thức agent

Đọc sau `master.md` (lõi) khi cần giao việc cho Coder, Tester qua `agent.sh`, subagent, hay hiểu `watch.sh` lo phần nào.

**Chỉ gọi người trong đội mình** (dòng `#team <ID của bạn>:` trong `agents.txt`) hay người chung (`master.md` mục 3, "Đội của bạn"). `agent.sh run|wake` một file thuộc tính năng của Master khác đội thì thoát mã `6`; gọi không kèm file thì nó bỏ qua việc của đội khác. Gọi người chung thì luôn kèm `--task workflow/F-NNN-…/tasks/T-xx.md`. ID chạy kiểu `subagent` phải nằm trong đúng một đội: subagent không có khoá, hai Master cùng gọi một ID sẽ ghi đè `.run/<ID>.sub` của nhau.

## Agent chế độ `auto` (`claude` / `agy` / `opencode`): qua `workflow/agent.sh`

- Áp dụng cho **mọi Master** (kể cả Antigravity hay Claude Code): không cần mở cửa sổ tay, không cần chuyển qua `subagent`.
- **Chạy chờ xong (tuần tự):** `sh workflow/agent.sh run <ID>` (hoặc thêm `--msg "..."`, `--task workflow/F-NNN-.../tasks/T-xx.md`). Script tự dùng lại **session cũ** trong `workflow/.run/sessions/<ID>.json`; nếu chưa có thì tự tạo session mới và lưu ID lại.
- **Đánh thức chạy ngầm (song song nhiều việc không chồng `files`):** `sh workflow/agent.sh wake coder-01`, `sh workflow/agent.sh wake coder-02`, rồi chờ bằng `sh workflow/agent.sh wait coder-01 coder-02` (hoặc để `watch.sh` theo dõi).
- **Tạo session mới khi cần sạch ngữ cảnh** (ví dụ chuyển sang tính năng mới hoặc phiên cũ quá dài): truyền `--new` lúc gọi (`sh workflow/agent.sh run <ID> --new`) hoặc đánh dấu trước bằng `sh workflow/agent.sh new <ID>` (áp dụng cả cho lần `watch.sh` đánh thức kế tiếp).
- **Kiểm tra / gỡ kẹt:** `sh workflow/agent.sh status`, `sh workflow/agent.sh logs <ID>`, `sh workflow/agent.sh stop <ID>`. `agent.js` tự cập nhật `.run/<ID>.pid`, `.run/<ID>.job`, `.run/<ID>.hist` và `workflow/logs/` để `monitor.js` hiển thị trực tiếp.
- **Chuyển về session cụ thể trong lịch sử:** `sh workflow/agent.sh use <ID> <sessionId>` — ghi đè session hiện tại của agent bằng `<sessionId>` đã lưu trong history. Khi không nhớ sessionId, chạy `sh workflow/agent.sh status` để xem danh sách, hoặc mở Monitor UI (xem bên dưới).
- **Quản lý agent & session qua Monitor UI** (`http://localhost:4300`): mục *"Quản lý Agent & Session"* cho phép thêm agent mới (ID, vai, CLI, lệnh), xoá agent, Wake / New Session / Stop từ giao diện, và xem + chọn lại session cũ trong panel chi tiết bên phải — không cần mở terminal cho từng thao tác. Nếu `monitor.js` chưa chạy: `node workflow/monitor.js &`.

## Tự làm tiếp khi agent xong: `agent.sh inbox`

Coder, Tester, Reviewer xong phần của họ thì đổi `to:` về bạn (dòng `master:` của `SPEC.md`). Phiên chat của bạn không tự biết điều đó; lệnh `inbox` canh hộ:
- **Khi nào chạy:** cuối mỗi lượt, `sh workflow/agent.sh inbox <ID của bạn> --check` trước (chạy thường): mã `0` là đã có lệnh canh sống, thôi; mã `1` thì chạy **một** lệnh `sh workflow/agent.sh inbox <ID của bạn> --stay` bằng Bash `run_in_background`, không chờ. `--stay`: canh cả khi không còn việc ở agent khác, để tin Đại ca nhắn trong khung Trò chuyện của monitor tới được phiên của bạn; không tự hết giờ, thôi khi phiên chat đóng. Agent chế độ `subagent` thì bạn gọi và chờ nó ngay trong lượt, nhưng vẫn làm bước này cuối lượt để nhận tin từ monitor.
- **Tin từ monitor:** Đại ca gõ trong khung Trò chuyện của bạn trên monitor; monitor xếp tin vào `.run/<ID>.ask`, lệnh canh thấy thì thoát với *"Lời nhắn từ Đại ca (monitor) lúc HH:MM: …"*. Trả lời trong phiên như thường, rồi ghi câu trả lời ngắn vào khung chat: `sh workflow/agent.sh say <ID> --text '<câu trả lời>'` (hay `--file <đường dẫn>`). Coder, Tester chạy qua `agent.js` thì câu trả lời cuối mỗi lượt tự vào khung của họ.
- **Nó làm gì:** mỗi 5 giây đọc các file `to: <ID của bạn>`. Có file mới, hay file cũ đổi `status` so với lần báo trước (`.run/<ID>.inbox`), hay việc của bạn bị luật đội giữ lại (giao nhầm người đội khác: không ai đánh thức, phải giao lại), thì in *"Xử lý việc đang chờ (to: <ID>): …"* kèm từng file (mới hay đã báo) rồi thoát; Claude Code gọi lại bạn ngay trong phiên chat. Trong lúc canh nó ghi nhịp tim `.run/<ID>.listen`, nên `watch.sh` không báo Đại ca, không chép clipboard.
- **Mã thoát:**

  | Mã | Nghĩa | Bạn làm |
  |---|---|---|
  | `0` + "Xử lý việc đang chờ …" | Có việc về | Làm như Đại ca gõ câu đó (`master.md` mục 3), cuối lượt `--check` rồi bật lại `inbox --stay` nếu cần |
  | `0` + "Lời nhắn từ Đại ca (monitor) …" | Đại ca nhắn từ monitor | Trả lời trong phiên, ghi câu trả lời bằng `agent.sh say`, cuối lượt `--check` rồi bật lại nếu cần |
  | `0` + "Không còn việc nào …" | Kèm "Xử lý việc đang chờ" (đã báo): từ lần báo trước bạn chưa ghi `.now`, có thể phiên trước chết giữa lượt, nên giao lại (mỗi trạng thái một lần). Không có `--stay` thì còn nghĩa là hết việc của bạn ở agent khác | Xử lý (nếu có), cuối lượt `--check` như thường |
  | `3` | Hết giờ canh: chỉ khi chạy không có `--stay` (mặc định 120 phút) hay có `--timeout <phút>` | Còn việc thì bật lại |
  | `5` | Đã có lệnh canh khác cho ID này, hay bạn đang chạy ngầm (Telegram, monitor) | **Không** chạy lại |

- **Lưới an toàn:** lệnh canh chết, phiên chat đã đóng, hay công cụ không gọi lại (Antigravity) thì `watch.sh` báo Đại ca như cũ: ngay khi không có nhịp tim, hay 10 phút sau lần lệnh canh giao việc cho bạn mà chưa có lệnh canh nào chạy lại. Mỗi lần việc chờ bạn đổi thì chỉ báo một lần.

## Agent chế độ `subagent`

Nếu `workflow/agents.txt` khai `subagent`: sau mỗi bước làm một file chuyển `to:` sang agent đó, bạn tự gọi subagent ghi ở cột cuối (`coder`, `coder-pro`, `reviewer`, `tester` trong `.claude/agents/`).
- Lời gọi gồm: **ID của agent** (ví dụ `coder-01`), các file đang chờ nó, **đường dẫn tuyệt đối của thư mục gốc**, câu *"Làm theo AGENTS.md và workflow/roles/<vai>.md"*, và ngữ cảnh bạn có mà file việc chưa ghi (unit, slot nếu có).
- **Ngay trước khi gọi**, lấy giờ thật bằng lệnh `date +%Y-%m-%dT%H:%M` (đừng ghi theo trí nhớ) và ghi `workflow/.run/<ID>.sub` một dòng `<F-NNN> <T-xx>` (ví dụ `F-001 T-01`). **Gọi xong**, ghi lại `.sub` thành rỗng, lấy giờ thật lần nữa, rồi **ghi thêm** (công cụ sửa file, không xoá dòng cũ) một dòng vào cuối `workflow/.run/<ID>.hist`: `<giờ bắt đầu> <giờ xong> <F-NNN> <T-xx> <kết quả ngắn>`, ví dụ `2026-11-21T09:40 2026-11-21T10:02 F-009 T-01 in_test`. Hai mốc giờ cùng dạng `agent.js` ghi cho agent `auto` (`YYYY-MM-DDTHH:MM`, giờ máy), nên monitor đọc chung một kiểu: nhờ `.sub` biết agent đang chạy, nhờ `.hist` hiện các lần chạy gần đây.
- Subagent xong thì đổi `to:` như agent thường; bạn đọc lại file rồi đi tiếp. Việc không chồng `files` thì gọi song song được.

## Agent chế độ `window`, `manual`

Hoặc `auto` không có `watch.sh` tắt: dùng `watch.sh` để quét và đánh thức, chỉ cần đổi `to:` đúng; với `claude` / `agy` / `opencode`, `watch.sh` cũng gọi qua `workflow/agent.js` nên tự giữ session cũ.

## `watch.sh` còn lo gì

- **`git fetch` theo lịch:** `watch.sh` tự fetch mỗi 10 phút (`--fetch <phút>`, `0` là tắt) để biết MR nào đã vào nhánh chính. Đừng tự `git fetch` theo lịch: nhiều phiên cùng fetch trên Windows dễ va nhau (`unable to unlink …`); chỉ fetch khi sắp dựng nhánh mới.
- **Nhánh giao hàng đã merge, việc treo:** `sh workflow/watch.sh --lint` báo nhánh `<MR_PREFIX>…` còn giữ ở máy mà đã merge (kể cả squash) và dòng "Việc treo" trong `SPEC.md` đã tới lúc làm; cách xử lý ở `master-delivery.md` ("Dọn dấu vết", "Theo dõi MR") và `master-feature.md`.
- **Monitor báo `WATCH CHẬM`:** một vòng quét lâu hơn 2 chu kỳ (máy bận, Git Bash chậm), `watch.sh` vẫn chạy: đừng bảo Đại ca `--restart`. Chỉ `WATCH LỖI` (nhịp tim cũ hẳn) mới là `watch.sh` đã dừng.
