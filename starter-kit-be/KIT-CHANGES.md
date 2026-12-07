# Thay đổi của kit (mới nhất trước)

Mỗi mục có tiêu đề `## <phiên bản> <tên>` và phần **Việc cho dự án**: những gì `update-kit.sh` không tự làm được
(file của dự án như `agents.txt`, `project.conf`, `CLAUDE.md`, `DECISIONS.md`, `stack/<unit>.*` không bị ghi đè).
`sh update-kit.sh <thư mục dự án>` in các mục mới hơn `workflow/.kit-version` của dự án rồi ghi phiên bản mới.
Phiên bản dạng `YYYY.MM.DD.NN`; mục mới đặt trên cùng và đổi `workflow/.kit-version` của kit cho khớp.

## 2026.12.07.02 Tối ưu điều phối song song, định tuyến khoẻ & vòng học tự động (Đợt B + P2)

- **Parallel Verification (`VERIFY_MODE=parallel`) & Test-First (`TEST_FIRST=1`) (`transition.js`, `agent.js`, `watch.sh`):**
  - Thêm trạng thái `in_verify` + Join Gate (`review_status`, `test_status`): khi `VERIFY_MODE=parallel`, task `risk: low/med` có cả `reviewer:` và `tester:` được `watch.sh` đánh thức Reviewer và Tester chạy song song; Reviewer dùng `transition ... review_pass`, Tester dùng `transition ... test_pass` (hoặc `reopened`), Join Gate tự chốt `verified` hoặc gom về `reopened` một lượt.
  - Khi `TEST_FIRST=1`, task `ready` tự gắn `suite_status: pending` để Tester viết trước `suite/` song song với Coder và xác nhận bằng `transition ... suite_ready`.
- **Zero-Token Merge Dry-Run & Custom Preflight Rules (`preflight.js`, `agent.js`):**
  - Lệnh mới `sh workflow/agent.sh merge-check <F-NNN> [--json]` dùng `git merge-tree --write-tree` (0-token, 0-worktree) phát hiện xung đột sớm giữa các nhánh việc; `preflight` cũng cảnh báo xung đột với nhánh anh em và hỗ trợ rule riêng của unit trong `workflow/stack/<unit>.preflight.json`.
- **Health-Aware `routeTask`, Quota Failover & Mềm hoá `#team` (`agent.js`, `watch.sh`):**
  - `routeTask()` ưu tiên agent khoẻ & rảnh (`agentHealthOf`), tránh agent đang `paused`/`auth`/`quota`, xét `failureRatePct` từ `metrics.js` và gợi ý `failover` sang CLI khác khi agent bị hỏng hoặc hết hạn mức dài; `inbox` cũng in gợi ý failover cho `dead:<agent>`.
  - Thêm `TEAM_BORROW=1` cho phép mượn agent đang rảnh của đội khác (vẫn ưu tiên việc của Master chủ quản).
- **Auto-Unblock `depends_on` & Closed Taxonomy / Graduate Lens (`transition.js`, `watch.sh`, `learn.js`):**
  - Thêm `AUTO_UNBLOCK=1` (`transition.js --auto-unblock`) tự mở task `blocked` ở `mode: parallel` khi `depends_on` đã `verified`/`done` và hết câu hỏi mở.
  - `learn.js` bổ sung `PATTERN_TAXONOMY` tự gom bug không ghi `pattern:` và đề xuất nâng cấp (`graduatable`) mẫu lặp sang rule máy `workflow/stack/<unit>.preflight.json`.

**Việc cho dự án**
- Chạy `sh <thư mục kit>/update-kit.sh <thư mục dự án>` để nhận bản cập nhật `transition.js`, `preflight.js`, `agent.js`, `watch.sh`, `learn.js`, `roles/`.
- Tuỳ chọn thêm vào `workflow/project.conf` (mặc định an toàn giữ nguyên hành vi cũ):
  - `VERIFY_MODE=parallel` (hoặc giữ `serial`)
  - `TEST_FIRST=1` (mặc định `0`)
  - `AUTO_UNBLOCK=1` (mặc định `0`)
  - `TEAM_BORROW=1` (mặc định `0`)

## 2026.12.07.01 Tối ưu vận hành Đợt A (Tier-0 Preflight, Transition CLI, Session-per-Task, Context Packer, Event-driven Watch)

- **Cổng kiểm tĩnh Tier-0 0-token (`workflow/preflight.js`, `watch.sh`):**
  - Lệnh mới `sh workflow/agent.sh preflight <task> [--json] [--apply-block]` kiểm tra trước khi đánh thức Reviewer/Tester: chặn cứng 4 lỗi rõ ràng 100% (worktree bẩn/chưa có commit, sửa file ngoài `files:` hoặc dính `workflow/`/`.slot.*.env`, dính `any`/`unknown` trong diff thêm, commit trailer cấm) và cảnh báo (DTO `z.string()` thiếu `.max()`, thiếu log test `.run-logs/`, thiếu `### Handoff` / `## Kiểm thật`). Task chưa có `branch:` tự động bỏ qua an toàn.
  - `watch.sh` đọc `PREFLIGHT_MODE` (`block | warn | off`, mặc định `off` với dự án cũ chưa khai; `project.conf` mẫu đặt `block`): ở chế độ `block`, task lỗi được trả thẳng về `reopened, to: <assignee>` kèm khối `### Preflight FAIL` mà không đốt token đánh thức Reviewer/Tester.
- **Lệnh chuyển trạng thái chuẩn (`workflow/transition.js`):**
  - Lệnh mới `sh workflow/agent.sh transition <file> <next_status> [--by <ID>] [--source <nguồn>] [--note "<ghi chú>"] [--no-preflight] [--json]` kiểm quyền theo vai, tự tính cặp `(status, to)` kế tiếp, kiểm `--source` cho câu hỏi (tự tăng `hops` cho `kind: clarify`), chạy `preflight` khi chuyển sang `in_review`/`in_test` và đánh thức `watch.sh` ngay.
- **Tách session theo từng việc (`SESSION_PER_TASK=1`) & Context Packer (`agent.js`):**
  - `agent.js` lưu `byTask` trong `.run/sessions/<ID>.json` (tách song song với `byRepo`): làm tiếp cùng task (`F-001:T-01` hoặc bug thuộc task đó) thì resume giữ prompt cache; chuyển sang task khác tự mở phiên sạch để tránh context rot (`SESSION_PER_TASK=0` để tắt).
  - Mở rộng `buildHandoffBrief()` (tăng trần lên 8000 ký tự) thành Context Packer 0-token theo vai: trích mục `can_doc:` từ `SPEC.md`, chi tiết bug đang mở cho Coder, `git diff --stat` + lens `stack/<unit>.md` cho Reviewer, và `## Nhận xét code` / `## Kiểm thật` cho Tester.
- **Event-driven `watch.sh` & Archive (`watch.sh`, `learn.js`, `metrics.js`):**
  - `agent.js` (cuối lượt worker) và `transition.js` gửi `SIGUSR1` + `.run/watch.kick` để đánh thức `watch.sh` quét ngay (< 1 giây) thay vì chờ hết chu kỳ `--interval`.
  - `lint_sig()` và `lint_slots()` bỏ qua thư mục `F-*` có `SPEC.md` `status: done`; `learn.js` và `metrics.js` hỗ trợ quét cả `workflow/archive/F-*`.

**Việc cho dự án**
- Chạy `sh <thư mục kit>/update-kit.sh <thư mục dự án>` để nhận `preflight.js`, `transition.js` cùng bản cập nhật `agent.js`, `watch.sh`, `learn.js`, `metrics.js`, `roles/`.
- Tuỳ chọn thêm vào `workflow/project.conf` để bật cổng kiểm tĩnh và tách session theo việc (dự án cũ chưa khai `PREFLIGHT_MODE` mặc định `off`, `SESSION_PER_TASK` mặc định `1`):
  - `PREFLIGHT_MODE=block`
  - `SESSION_PER_TASK=1`

## 2026.12.05.02 Nâng cao độ thông minh & phối hợp đội agent (Telemetry, Handoff, Ping-pong, Learn, Routing, Clarify, Monitor Hiệu năng)

- **Telemetry & Observability (`agent.js`, `watch.sh`, `workflow/metrics.js`, `telegram.js`):**
  - `agent.js` ghi chi tiết mỗi lượt vào `workflow/.run/metrics.jsonl` (token vào/ra/cache, chi phí USD, số bước, thời lượng, lý do xoay phiên/lượt hỏng); `watch.sh` ghi chuyển trạng thái và thời gian chờ (`waitSec`) vào `workflow/.run/transitions.jsonl`.
  - Lệnh mới `sh workflow/agent.sh metrics [--days <n>] [--feature <F-NNN>] [--short] [--json]` và lệnh Telegram `/metrics [7d|F-NNN]` tổng hợp chi phí, cache-hit, tỉ lệ pass lần 1 (FPY), lọt nghiệm thu và chỉ ra nút cổ chai chờ theo vai.
- **Structured Handoff & xoay phiên cho `agy` (`agent.js`, `roles/*.md`):**
  - Chuẩn hoá khối `### Handoff` (≤ 12 dòng) trong bàn giao; khi mở phiên mới (`rotateReason` / `--new`), `agent.js` tự bơm `[NGỮ CẢNH BÀN GIAO TỪ PHIÊN CŨ]` (Handoff mới nhất, lỗi/câu hỏi mở, commit worktree) mà không tốn token; ở 80% ngưỡng xoay chèn nhắc mềm ghi Handoff.
  - CLI không báo token (như `agy`) tự xoay phiên theo `SESSION_MAX_TURNS` (mặc định `8`) và `SESSION_IDLE_TURNS` (mặc định `3`) trong `project.conf`.
- **Ngắt mạch chống ping-pong & Phản biện `status: disputed` (`watch.sh`, `agent.js`, `roles/*.md`):**
  - `watch.sh` tự đếm số lần mở lại task và sửa trượt bug vào `.run/counters.tsv` (không tính bug `kind: acceptance`); chạm `MAX_REOPENS` (mặc định `3`) hoặc `MAX_BUG_ROUNDS` (mặc định `2`) thì ngừng đánh thức Coder, `--lint` báo `!` và `agent.sh inbox` báo `pingpong:`. Master xử lý xong chạy `sh workflow/watch.sh --reset-loop <file>` hoặc `sh workflow/agent.sh wake <agent> --force`.
  - Coder không đồng ý với lỗi `review`/`bug`/`weak-test` đặt `bugs/B-xx.md` sang `status: disputed, to: <master>` để Master phân xử; `watch.sh` tạm giữ không đánh thức Coder chạy đè.
- **Vòng học `workflow/learn.js` & Định tuyến rủi ro × `#meta` (`agent.js`, `watch.sh`):**
  - `sh workflow/agent.sh learn [--unit <u>] [--propose <u>] [--lint] [--json]` tổng hợp `F-*/bugs/*.md` (kể cả việc `done`), tìm mẫu lặp và lỗi `acceptance` chưa đưa vào lens, đếm trần 10 dòng/unit (`watch.sh --lint` nhắc bằng `~ `).
  - Hỗ trợ `#meta <ID>: tier=fast|strong model=<tên> cost=<1-3>` trong `agents.txt`, `risk: low|med|high` trong task, lệnh `sh workflow/agent.sh route <task>` (có phát hiện escalation khi mở lại ≥ 2 lần trên bậc `fast`), và `watch.sh --lint` nhắc khi trùng model hoặc giao việc `risk: high` cho `tier=fast`.
- **Kênh hỏi ngang hàng `kind: clarify` (tối đa 1 hop) & Panel Hiệu năng trên Monitor (`monitor.js`, `monitor-ui/`):**
  - Cho phép câu hỏi thuần kỹ thuật nội bộ `kind: clarify` (`hops: 0, max_hops: 1`) giữa Coder ↔ Reviewer/Tester; hết vòng chưa về Master thì `watch.sh` ngừng đánh thức và báo `! ` ở `--lint` / `inbox`.
  - `monitor.js` thêm `GET /api/metrics`, `GET /api/learn` (cache theo `mtime`/TTL 5s) và khu **Hiệu năng & Vòng học** (`#perfBox`) trên giao diện web.

**Việc cho dự án**
- Chạy `sh <thư mục kit>/update-kit.sh <thư mục dự án>` để nhận `learn.js`, `metrics.js`, bản cập nhật `agent.js`, `watch.sh`, `monitor.js`, `monitor-ui/`, `telegram.js`, `roles/`.
- Tuỳ chọn thêm vào `workflow/project.conf` (không thêm vẫn dùng mặc định an toàn; `0` là tắt): `SESSION_MAX_TURNS=8`, `SESSION_IDLE_TURNS=3`, `MAX_REOPENS=3`, `MAX_BUG_ROUNDS=2`.
- Tuỳ chọn khai thêm dòng `#meta <ID>: tier=fast|strong model=<tên> cost=<1-3>` vào `workflow/agents.txt` để bật `agent.sh route` và kiểm tra trùng model.

## 2026.12.05.01 Nâng cấp Monitor UI (.turn, slot, chờ Đại ca), cải tiến run.sh tóm tắt và sửa lỗi review

- **Monitor UI (`monitor.js`, `monitor-ui/`):**
  - Hiển thị rõ trạng thái lượt hỏng `.turn` (`workflow/.run/<ID>.turn`: lý do `auth`/`denied`/`quota`/`timeout`/`transient`, giờ hồi `retry_after`, gợi ý sửa) qua huy hiệu `#bTurn`, badge trong bảng Quản lý Agent, hộp cảnh báo `.turnBox` kèm nút sao chép nhanh lệnh `sh workflow/watch.sh --resume <ID>`.
  - Hiển thị bảng **Slot đang giữ** (`#slotsBox` + huy hiệu `#bSlot`) đọc từ `workflow/.run/slots/*`: số slot, trạng thái đang giữ hay mồ côi, worktree, unit/PID và nút sao chép nhanh đường dẫn hoặc lệnh `teardown`.
  - Nhận diện cả `"Chờ bạn"` lẫn `"Chờ Đại ca"` từ `.run/<Master>.now` kèm thời gian đã chờ; bổ sung thanh lọc/tìm nhanh cho khung Trò chuyện và Log gần nhất cùng các nút sao chép nhanh.
- **Cải tiến `run.sh` tóm tắt (`test|e2e|lint|build`):**
  - Xét thêm `WORK_BRANCH` (của luồng `workflow/streams/*.conf` ở nhà chung và `workflow/project.conf` ở một repo), bỏ dấu nháy kép khi đọc `project.conf`, chọn nhánh gốc gần `HEAD` nhất để lọc danh sách file đổi.
  - Khớp bảng coverage theo đường dẫn tương đối / hậu tố đường dẫn (hỗ trợ cấu trúc cây thư mục Istanbul), chỉ rơi về basename khi tên file không trùng — tránh khớp nhầm file tên chung như `index.ts` giữa các module.
- **Sửa lỗi sau review phản biện & đồng bộ tài liệu vai:**
  - Thêm rule allow `"Bash(sh workflow/run.sh slot-free *)"` trong `.claude/settings.json`.
  - `watch.sh --lint` xét cả `shared=` khi kiểm khoá slot nhà chung; `to_clipboard()` chỉ gọi `wl-copy`/`xclip` khi có `WAYLAND_DISPLAY`/`DISPLAY` (kèm `timeout 3` và `>/dev/null 2>&1`) để không treo khi chạy qua SSH hoặc màn hình đang khoá.
  - Đồng bộ tài liệu vai về lỗi `kind: acceptance`, `slot-free`, khoá slot và danh sách file `--update` (`master-lane.md`, `master-sequential.md`, `checks.md`, `README.md`, `stack/README.md`).

**Việc cho dự án**
- Chạy `sh <thư mục kit>/update-kit.sh <thư mục dự án>` để nhận rule allow `slot-free` mới và bản cập nhật `run.sh`, `watch.sh`, `monitor.js`, `monitor-ui/`, `roles/`. `watch.sh`/`monitor.js` đang chạy sẽ tự nạp bản mới.

## 2026.12.02.04 run.sh chỉ in tóm tắt test, lệnh nền của Master chạy ngoài sandbox

- **`run.sh test|e2e|lint|build` in bản tóm tắt**: lệnh thật vẫn chạy y nguyên (đúng một lệnh, không thêm cờ) và mã thoát giữ nguyên, nhưng đầu ra đầy đủ ghi vào `<worktree>/.run-logs/<động từ>-<unit>-<ngày giờ>.log` (git bỏ qua, giữ 20 file mới nhất mỗi cặp động từ, unit). Màn hình chỉ có `exit code:`, dòng tổng Jest/Vitest/Go, khối test đỏ (tối đa 40 dòng), dòng coverage `All files` và của file đã đổi, rồi `log=<đường dẫn>`. Agent cần chi tiết thì đọc log bằng công cụ Read, không chạy lại cả bộ test. Unit dùng công cụ khác khai `stack_<động từ>_summary` (nhận đường dẫn log ở `$1`) để thay bộ lọc có sẵn.
- **`.claude/settings.json` của kit có thêm `sandbox.excludedCommands`** cho `sh workflow/agent.sh *` và `sh workflow/watch.sh *`: Master gọi hai lệnh này ngoài sandbox của Claude Code nên worker nền không còn bị giết khi lệnh xong. `update-kit` chỉ thêm mục còn thiếu vào danh sách của dự án, giữ nguyên các khoá `sandbox` khác. Lệnh vẫn qua quy tắc quyền và hàng rào lệnh `guard.cjs` như thường.

**Việc cho dự án**
- Chạy `update-kit` để nhận khoá `sandbox.excludedCommands` (xem diff `.claude/settings.json` nếu dự án có cấu hình sandbox riêng). Nếu sandbox do quản trị viên bắt buộc thì mục trong `.claude/settings.json` bị Claude Code bỏ qua: thêm hai mục đó vào `~/.claude/settings.json`.
- Master phải gọi đúng dạng `sh workflow/agent.sh wake <ID>` (một lệnh riêng, không kèm `cd`, `&&`, chuyển hướng, biến đầu lệnh) thì mới khớp mục loại khỏi sandbox.
- Unit dùng bộ test không phải Jest, Vitest, Go thì khai `stack_test_summary` trong `workflow/stack/<unit>.sh` (không khai thì in 80 dòng cuối của log).

## 2026.12.02.03 Luật kit tách khỏi file dự án, phiên tự thay khi ngữ cảnh to, lượt hỏng, thông báo, khoá slot

- **Luật chung của kit nằm trong `workflow/roles/`** (`checks.md`: lệnh code, kiểm thật, slot, commit, review; `session.md`: luật phiên). `CLAUDE.md`, `GEMINI.md` chỉ còn các dòng `@` trỏ tới `AGENTS.md` và `workflow/roles/session.md`; `DECISIONS.md` chỉ còn dữ liệu của dự án. Cập nhật kit ghi đè `roles/` nên luật mới tới được dự án.
- **Review kiểm mọi luật code của Đại ca** (OWNER-RULES mục I–IV, phần "Module", dòng inline hàm util/hằng số/dto đơn giản), không chỉ mục IV. Master chép các luật đó vào mục "Luật code của Đại ca" của `workflow/stack/<unit>.md`. Mỗi nhận xét "chưa đạt" lúc nghiệm thu thành `bugs/B-xx` có `kind: acceptance` và `missed_at: spec|review|test`.
- **Tự mở phiên CLI mới** khi ngữ cảnh lượt cuối quá `SESSION_MAX_CTX` token, hay phiên nghỉ quá `SESSION_IDLE_MIN` phút mà ngữ cảnh quá `SESSION_IDLE_CTX` (resume phiên nguội phải ghi lại cả ngữ cảnh vào cache). `agent.sh use <ID> <sessionId>` vẫn quay lại được phiên cũ. Lý do ghi trong log và `sessions/<ID>.json` (`lastRotateReason`).
- **Đánh thức từ sandbox của Master:** `agent.sh wake` chỉ báo "Đã đánh thức" khi worker thật sự chạy; không thì thoát mã 4 kèm cách chạy lại ngoài sandbox. `.pid` ghi thêm `ns=` (PID namespace) và `boot=`; khoá agent nhả cả khi `fail()` thoát.
- **Phân loại lượt hỏng:** `agent.js` ghi `workflow/.run/<ID>.turn` (`reason=ok|transient|auth|denied|quota|stopped|timeout`). `watch.sh` chạy lại đúng một lần lượt bị ngắt (transient, timeout), tạm dừng agent hỏng đăng nhập/quyền kèm cách sửa, tạm dừng mọi agent cùng công cụ tới giờ hồi khi hết hạn mức rồi tự chạy lại. Lệnh canh của Master báo `dead:<agent>` cho việc nằm ở agent hỏng công cụ.
- **Thông báo cho Đại ca:** dòng `.now` "Chờ bạn: …" của Master để yên từ 60 giây cũng được báo (Telegram, `STATUS.md`, `/status`); chờ quá `OWNER_REMIND` giờ thì nhắc gộp. Dòng bất thường của `watch.sh --lint` có tiền tố `! ` (chặn tiến độ, báo khi đổi) hay `~ ` (dọn dẹp, chỉ báo số dòng một lần mỗi ngày).
- **Khoá slot:** `run.sh slot` giữ khoá `workflow/.run/slots/<n>/`; slot đang bị worktree còn sống giữ thì dừng mã 2 kèm slot rảnh. Động từ mới `slot-free` (tổng 14 động từ) in slot rảnh thấp nhất. `UNIT_MIN_SLOT` trong `stack/<unit>.sh` chặn slot thấp. Không còn "slot 0 của Master".

**Việc cho dự án**
- Thay `CLAUDE.md` và `GEMINI.md` của dự án bằng bản của kit (hai file này không bị `update-kit` ghi đè; bản cũ vẫn chạy nhưng không nhận luật phiên mới).
- `DECISIONS.md` còn khuôn cũ thì `update-kit` để `workflow/DECISIONS.kit-new.md` cạnh đó và `watch.sh --lint` nhắc: mở phiên Master mới, Master chuyển dữ liệu của dự án sang khuôn mới theo `roles/master.md` mục "Cập nhật kit", Đại ca duyệt diff rồi xoá file `.kit-new`.
- Unit không được dùng slot thấp (ví dụ teardown ở slot 0 xoá Redis DB 0 dùng chung) thì thêm `UNIT_MIN_SLOT=1` vào `workflow/stack/<unit>.sh`. Sửa dòng "slot 0 của Master" còn sót ở `DECISIONS.md` và `stack/<unit>.md`.
- Chép luật code của Đại ca (từ `OWNER-RULES.md`, kèm ví dụ) vào mục "Luật code của Đại ca" của từng `workflow/stack/<unit>.md` (Master làm, Đại ca duyệt).
- Khoá mới của `project.conf`, tuỳ chọn (thiếu thì dùng mặc định): `SESSION_MAX_CTX=150000`, `SESSION_IDLE_MIN=60`, `SESSION_IDLE_CTX=60000`, `OWNER_REMIND=4`, `WAKE_INIT_WAIT_MS=8000`, `FAIL_AUTH_RE`, `FAIL_DENIED_RE`, `FAIL_QUOTA_RE`.
- Gọi `agent.sh wake` từ trong sandbox của Claude Code sẽ báo lỗi mã 4 (bản `2026.12.02.04` đã thêm khoá loại hai lệnh này khỏi sandbox).
- Mở phiên Master mới để đọc lại `roles/`.

## 2026.12.02.02 Khung trò chuyện trên monitor

- Monitor có khung trò chuyện chung cho mọi agent: nhắn coder, tester, reviewer thì đánh thức kèm lời nhắn; nhắn Master thì xếp tin (`.ask`) cho lệnh canh `agent.sh inbox`. Bảng chi tiết agent giữ chiều cao đồng nhất giữa các agent, các tab.

**Việc cho dự án:** không có. `watch.sh`/`monitor.js` đang chạy tự nạp bản mới (hoặc chạy lại `sh workflow/watch.sh`). Master dùng lệnh canh theo `roles/master.md` để nhận tin nhắn từ monitor.

## 2026.12.01.03 Đội theo Master, Master tự làm tiếp khi agent xong

- Mỗi Coder, Tester, Reviewer thuộc đội của một Master (dòng `#team <Master>: <ID> …` trong `agents.txt`); `watch.sh`, `agent.sh` không đánh thức người trong đội cho việc của Master khác. Lệnh canh `agent.sh inbox` giao việc về cho Master khi agent xong. `watch.sh --lint` báo giao nhầm đội. Khung chi tiết agent giữ nút đóng khi cuộn.

**Việc cho dự án**
- Có nhiều Master song song thì thêm dòng `#team <Master>: <ID> …` vào `workflow/agents.txt` (không có dòng nào thì mọi agent là người chung, vẫn chạy như cũ).
- Mở phiên Master mới để đọc lại `roles/master.md`.

## 2026.12.01.02 Bộ script kiểm thử API (`run.sh suite`)

- Động từ `suite [F-NNN] [lọc]` chạy bộ script viết sẵn vào server đang `serve` của slot, thay `curl` tay (`workflow/suites/README.md`). Tester viết ca ở làn đủ, Coder ở làn nhanh.

**Việc cho dự án:** tuỳ chọn viết ca trong `workflow/suites/`. `update-kit` tự gộp rule allow mới vào `.claude/settings.json`.

## 2026.12.01.01 Master chấm điểm việc 0–10 để chọn làn và mức kiểm

- Master chấm rủi ro 0–10 rồi chọn làn (trực tiếp nhẹ 0–2, trực tiếp thường 3–5, nhanh, đủ) và mức kiểm thật theo điểm (`roles/master.md` mục 2).

**Việc cho dự án:** mở phiên Master mới. Nếu `CLAUDE.md` của dự án còn dòng "chọn làn theo cỡ việc" thì thay bằng bản của kit.
