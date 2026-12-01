# Starter kit chung (FE + BE, mọi ngôn ngữ)

Bộ workflow multi-agent cho mọi dự án: frontend, backend, CLI, thư viện, viết bằng bất kỳ ngôn ngữ nào. Cơ chế giữ nguyên: Master, Coder, Tester trao đổi qua file trong `workflow/`, `watch.sh` đánh thức, `monitor.js` hiển thị. Phần riêng của từng stack nằm gọn trong `workflow/stack/`.

## run.sh và file stack
- Agent chạy MỌI lệnh code (cài, test, build, chạy server, chạy thử) qua một lệnh: `sh workflow/run.sh <động từ> <worktree> <unit> [n]`. 13 động từ: `slot`, `setup`, `migrate`, `seed`, `test` (0 đối số, luôn chạy `test:cov --maxWorkers=2`), `e2e`, `build`, `serve`, `smoke`, `lint`, `doctor`, `teardown`, `suite` (bộ script kiểm thử API viết sẵn thay `curl` tay, `workflow/suites/README.md`; nhận `F-NNN` và chữ lọc). Trong đó `migrate`, `seed`, `e2e`, `serve` bắt buộc đã có `.slot.<unit>.env` (`run.sh slot` trước); `serve` kiểm `SLOT_PORT` rảnh trước và dừng mã `2` nếu cổng đang bận; `test`, `build`, `serve`, `lint`, `e2e` dừng sớm mã `2` kèm `gợi_ý=sh workflow/run.sh setup ...` nếu unit có `package.json` nhưng thiếu `node_modules`; `doctor` in `UNIT_TOOLS`, gọi `stack_doctor` (nếu có) và báo trạng thái `SLOT_PORT`; `teardown` cảnh báo nếu `SLOT_PORT` còn bận. Giá trị trong `.slot.<unit>.env` (`stack_slot_env`) tuyệt đối không chứa `&` hay ký tự điều khiển/shell; tham số DB nhiều tuỳ chọn phải tách biến riêng (`PGSSLMODE`, `PGCONNECT_TIMEOUT`, v.v.), không dùng `&` trong URI.
- Lệnh thật của mỗi unit nằm trong `workflow/stack/<unit>.sh`, kèm `<unit>.md` (quy ước riêng, lens review, cách kiểm thật, bảng kiểu lỏng). Master viết sau khi khảo sát dự án, Đại ca duyệt. Định dạng và bảng nhận diện stack: `workflow/stack/README.md`.
- Mẫu có sẵn trong `workflow/stack/examples/` (hiện chỉ backend): `nestjs-pnpm` (NestJS + MongoDB + Redis), `nestjs-postgres-prisma` (NestJS + PostgreSQL + Prisma + Redis), `express-npm` (Express + npm/pnpm), `go` (Go + PostgreSQL). Stack khác: Master tự khảo sát, viết file unit theo cùng định dạng; kit chưa có mẫu.
- Slot: mỗi worktree có cổng và tài nguyên (DB…) riêng, `run.sh slot` sinh `.slot.<unit>.env`, nên nhiều agent chạy song song an toàn (`workflow/DECISIONS.md` mục 4).
- Kiểm thật theo loại unit (`web-service`: gọi API bằng `curl`; `web-frontend`: mở trình duyệt, ảnh vào `shots/`; `cli`: `smoke`; `worker`: `smoke` dạng one-shot/drain có timeout hoặc `serve` ở nền kiểm xử lý job/log cho worker dài hạn; `library`: test): `workflow/DECISIONS.md` mục 3.

## Luật của chủ dự án: `workflow/OWNER-RULES.md`
- Bản chép nguyên văn luật riêng của chủ dự án (ở đây là `~/.claude/CLAUDE.md` của Đại ca). Mọi agent đọc và tuân; `AGENTS.md` mục 8 nói cách áp dụng cho dự án nhiều ngôn ngữ.
- Người khác dùng kit: **thay nội dung bằng luật của mình**, giữ khối chú thích đầu file, rồi xem lại `AGENTS.md` mục 8 cho khớp.

## Chép vào dự án và Cập nhật
1. Từ thư mục kit chạy `sh install-kit.sh <thư mục gốc dự án>` (thêm `--local` cho dự án của team: kit ẩn khỏi git, chỉ có trên máy này). Script chép `.claude/`, `.agents/skills/mr7-review/`, `workflow/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.gitattributes` (không chép README này), không ghi đè file dự án đã có: `AGENTS.md` có sẵn thì kit vào `AGENTS-WORKFLOW.md`; `settings.json` có sẵn thì gộp tay `allow`, `deny` và khối `hooks` (mục "Hàng rào lệnh"); `workflow/` đã có thì dừng. Đặt `BASE_BRANCH` theo nhánh hiện tại; `--local` tự thêm `.agents/` (hoặc `/.agents/skills/mr7-review/` nếu dự án đã có `.agents/`) cùng `.claude/`, `workflow/`, `.worktrees/`, `.mr-review/`, `.slot.*.env` vào `.git/info/exclude`.
2. **Cập nhật khi bộ kit có bản mới:** chạy `sh update-kit.sh <thư mục gốc dự án>` (hoặc `sh install-kit.sh <thư mục gốc dự án> --update`, thêm `--dry-run` để xem trước). Lệnh sẽ ghi đè các file core của kit (`agent.js`, `agent.sh`, `watch.sh`, `monitor.js`, `run.sh`, `notify.sh`, `telegram.js`, `.env.example`, `repos.conf.example`, `streams/README.md`, `roles/*`, `hooks/*`, `stack/README.md`, `stack/examples/*`, `.claude/agents/*`, `skills/mr7-review/*`, `AGENTS.md`), tự gộp các rule mới và hook `PreToolUse` của kit vào `.claude/settings.json` (hook chỉ thêm khi chưa mục nào có cùng lệnh, hook của team giữ nguyên) mà **giữ nguyên** toàn bộ cấu hình và dữ liệu riêng của dự án (`project.conf`, `agents.txt`, `OWNER-RULES.md`, `DECISIONS.md`, `stack/<unit>.*`, `repos.conf`, `streams/*.conf`, `F-*`, `.run/`, `logs/`, `.env`).
3. Sửa `workflow/project.conf` (`BASE_BRANCH`: đích của MR và thước đo review, ví dụ `develop`; `WORK_BRANCH`: nhánh bạn đang code nếu nó đã đi trước `BASE_BRANCH`; `DELIVERY`). `install-kit.sh` đặt `BASE_BRANCH` theo nhánh hiện tại, **sai nếu đó là nhánh tính năng**, `workflow/agents.txt`, thay `workflow/OWNER-RULES.md` nếu cần.
4. Chạy `sh workflow/watch.sh --lint`.
5. Mở phiên chat Master và dán: "Bạn là master-01. Làm phần lần đầu trong dự án theo workflow/roles/master-first-run.md: khảo sát, điền workflow/DECISIONS.md, viết workflow/stack/<unit>.sh và .md, chạy thử, rồi đưa tôi duyệt."

## Nhà chung nhiều repo (việc công ty, nhiều repo cùng lúc)

Cài kit **một lần** ở thư mục cha chứa các repo (ví dụ `~/Documents`), thay vì cài vào từng repo. Repo của team không bị thêm file nào được git theo dõi: chỉ có hook chặn push và vài dòng `.git/info/exclude`.

1. `sh install-kit.sh ~/Documents --home --repo api --repo worker`. Script chép kit vào `~/Documents/workflow/`, tạo `workflow/repos.conf` liệt kê mọi repo con (repo nêu bằng `--repo` được bật, còn lại để dạng chú thích), không cần `~/Documents` là repo git.
2. Sửa `workflow/repos.conf`: mỗi repo một dòng `tên  nhánh-chính  giao-hàng(merge|mr)  tiền-tố-nhánh`. Mẫu: `workflow/repos.conf.example`.
3. Đại ca chạy `sh workflow/hooks/install.sh` trong `~/Documents`: cài hook chặn push vào **từng** repo đã bật (repo husky cũng được). Thêm repo sau này thì chạy lại.
4. Mở `claude` trong `~/Documents`, nói với Master: *"Bạn là master-01, nhà chung. Việc đầu: <mô tả>, làm trên repo api, worker, nhánh fix/x"*. Master tạo `workflow/streams/<luồng>.conf` (nhóm repo cùng nhánh làm việc) cho Đại ca duyệt, và **khảo sát repo khi tính năng đầu tiên chạm tới nó** (không khảo sát hết một lúc).

Cách chạy:
- Một `watch.sh`, một monitor, một `agents.txt` cho cả nhà. Agent đi theo việc, không theo repo; mỗi việc ghi `repo:`, và mỗi cặp (agent, repo) có session riêng nên coder chuyển repo không lẫn ngữ cảnh.
- File unit khai `UNIT_REPO=<tên>`; `run.sh` chỉ nhận worktree của đúng repo đó. Worktree vẫn ở `~/Documents/.worktrees/`. Các unit của mọi repo dùng chung slot (khác `PORT_OFFSET`), nên kiểm thật xuyên repo (FE gọi BE, API gọi worker) chạy được trong một slot.
- Repo gốc là chỗ làm việc của Đại ca: agent không đổi nhánh, không chạy app ở đó (hàng rào lệnh chặn `switch`, `commit`, `reset`… ở repo gốc, mục "Hàng rào lệnh"). Đại ca thử tay trên worktree tích hợp; giao hàng theo `DELIVERY` của từng repo, báo cáo ghi lệnh push và thứ tự gộp MR của từng repo.
- Nhiều agent chung một tài khoản AI: đặt `MAX_RUNNING=<n>` trong `project.conf` để giới hạn số agent chạy cùng lúc.
- Repo dùng husky (`core.hooksPath` tương đối): git tìm hook trong từng worktree, nên `run.sh` tự chép hook chặn push đã cài ở repo gốc vào worktree mỗi lần chạy. Worktree chưa chạy `run.sh` lần nào thì chỉ còn quyền của Claude Code chặn push.
- `sh workflow/watch.sh --lint` kiểm thêm: repo thiếu hook, unit thiếu `UNIT_REPO` hay trỏ repo lạ, việc thiếu `repo:`, luồng không có file, hai việc đang chạy trùng slot, `PORT_OFFSET` trùng.
- Đang có bản thử dùng `UNIT_REPO` bằng bản vá cục bộ: tạo `workflow/repos.conf`, rồi `sh update-kit.sh ~/Documents` (bản vá không còn cần, `update-kit` không làm mất nó nữa).

Chi tiết cho Master: `workflow/roles/master-home.md`; luật chung: `AGENTS.md` mục 9.

## Hàng rào lệnh (`workflow/hooks/guard.cjs`)

Hook `PreToolUse` của Claude Code, chạy trước mỗi lệnh Bash, PowerShell của agent (Master, subagent, agent `auto` chạy `claude`, phiên Telegram). Kit đăng ký sẵn trong `.claude/settings.json`: `hooks.PreToolUse`, matcher `Bash|PowerShell`, lệnh `node "$CLAUDE_PROJECT_DIR/workflow/hooks/guard.cjs"`, timeout 10 giây. Hook đọc cả lệnh, tách từng đoạn (`&&`, `;`, `|`, xuống dòng, `$(…)`, `sh -c '…'`, theo `cd` và `git -C`) rồi chặn:
- mọi `git push`, `git send-pack`; lý do chặn đưa agent đúng lệnh để báo Đại ca: `OWNER_PUSH=1 git push -u <remote> <nhánh>`;
- lệnh đặt `OWNER_PUSH` (`OWNER_PUSH=1 …`, `export`, `env`, `$env:OWNER_PUSH`, `setx`); chữ `OWNER_PUSH` trong dấu nháy hay thân here-doc (thông điệp commit, mẫu tìm) thì không;
- đổi `core.hooksPath` (`git config`, `git -c`, `--config-env`, `GIT_CONFIG_*`); lệnh chỉ đọc thì được;
- `rm`, `mv`, `cp`, `ln`, `chmod`, `truncate`, `sed -i`, ghi đè `>`… vào file hook: `.git/hooks/`, `.husky/pre-push`, `.husky/_`, `workflow/hooks/`;
- `--no-verify` (cả dạng viết tắt git vẫn nhận) và `git commit -n`;
- **nhà chung:** `switch`, `checkout`, `restore`, `reset`, `rebase`, `merge`, `pull`, `stash`, `cherry-pick`, `revert`, `am`, `clean`, `commit`, `add`, `rm`, `mv` trên repo gốc `<nhà>/<repo>` (repo bật trong `repos.conf`). Vẫn được: về nhánh chính hay nhánh làm việc của luồng, `merge --ff-only <một nhánh>`, `stash list|show`, và mọi lệnh trong worktree `<nhà>/.worktrees/…`. Chế độ một repo không có hàng rào thư mục gốc, vì Master cố ý làm ở đó (làn trực tiếp, giao hàng).

Không có biến nào mở được hàng rào: agent gặp chặn thì dừng và báo. Dự án không có `workflow/project.conf` hay `workflow/repos.conf` thì hook không làm gì; hook tự lỗi (hỏng, git treo) thì cho lệnh qua, vì hook `pre-push` vẫn đứng sau. Cần `node` trong PATH, như `agent.js` và `monitor.js`.
- **Team đã commit `.claude/settings.json`:** đừng sửa file đó. Gộp `allow`, `deny` và khối `hooks` của kit vào **`.claude/settings.local.json`** (file cá nhân; chưa bị ignore thì thêm `/.claude/settings.local.json` vào `.git/info/exclude`). Hook của team và của kit chạy cùng nhau, không đè nhau. Cài mới mà `settings.json` đã có thì `install-kit.sh` không đụng, chỉ nhắc gộp tay; `--update` tự thêm mục hook của kit khi chưa mục nào có cùng lệnh và giữ hook của team.
- Mở `claude` trong dự án và bấm tin cậy một lần (như với `allow`, phần "Lưu ý đã gặp"), để phiên `claude -p` của agent `auto` nạp đủ cấu hình của dự án.
- Giới hạn: chỉ Claude Code nạp hook từ `.claude/settings.json`. Gemini CLI, Antigravity: hook hiểu đầu vào của hai công cụ này (`BeforeTool` `run_shell_command`, `PreToolUse` `run_command`) nhưng kit không đăng ký sẵn; agent `agy` chạy ngầm vẫn chỉ có hook `pre-push` và luật. Hook không thấy lệnh giấu trong file script, cũng không thấy sửa file bằng công cụ Edit (ví dụ sửa tay `.git/config`); luật vẫn cấm. Một từ không nằm trong nháy mà đúng là cú pháp bị cấm (`echo git push`, `-m OWNER_PUSH=1`) vẫn bị chặn: đặt chữ đó trong nháy.

## watch.sh theo dõi nhánh giao hàng

- `watch.sh` tự `git fetch` mỗi 10 phút (`--fetch <phút>`, `0` là tắt), để biết MR nào đã vào nhánh chính. Master không tự fetch theo lịch: nhiều phiên cùng fetch trên Windows dễ va nhau.
- `sh workflow/watch.sh --lint` báo nhánh giao hàng còn giữ ở máy (`<MR_PREFIX>…`, `DELIVERY=mr`) đã merge vào nhánh chính, kể cả MR gộp kiểu squash: dòng "đã merge … Master dọn worktree và xoá nhánh". Master thấy thì dọn (`workflow/roles/master-delivery.md`, "Dọn dấu vết"). Giới hạn: squash chỉ nhận ra khi nhánh chính chưa sửa tiếp đúng các dòng đó; MR fast-forward không nhận ra.
- **Việc treo** (tuỳ chọn) trong `SPEC.md`: mục `## Việc treo`, mỗi dòng `- chờ <nhánh>: <việc>` (nhà chung: `- chờ <repo>:<nhánh>: <việc>`). `--lint` báo khi nhánh đó đã merge: Master làm việc đó rồi xoá dòng.
- Monitor hiện **WATCH CHẬM** khi một vòng quét lâu hơn 2 chu kỳ: `watch.sh` vẫn chạy, chỉ chậm (máy bận, Git Bash), không cần `--restart`. `WATCH LỖI` mới là `watch.sh` đã dừng.

## Chat với agent qua Telegram

`workflow/telegram.js` là bot hai chiều; `watch.sh` tự bật khi `workflow/.env` có `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` **và `TELEGRAM_CHAT=1`** (mẫu: `workflow/.env.example`). Cấu hình cũ chỉ để gửi thông báo không tự bật; bot không bao giờ đọc `.env` ở gốc dự án (đó có thể là token bot của chính sản phẩm).
- Chỉ nhận tin từ đúng chat ID đó, và chỉ khi đó là **chat riêng** với bot. `TELEGRAM_CHAT_ID` là nhóm thì bắt buộc điền `TELEGRAM_USER_ID` (ID tài khoản Đại ca, `from.id` trong getUpdates): chỉ người đó điều khiển được agent. Tin bị bỏ qua không được trả lời; lý do ghi ở `workflow/.run/telegram.log`.
- Mỗi bot chỉ phục vụ một `watch.sh` trên máy (khoá theo ID bot): dự án khác đang giữ bot thì bot ở dự án này chờ, không đọc tin, để lệnh không chạy nhầm dự án. Nhiều dự án thì mỗi dự án một bot.
- `/agents`: danh sách agent (🟢 đang chạy, 🟡 có việc chờ, ⚪ rảnh) kèm nút; bấm để chọn người đang nói chuyện cùng, rồi gõ tin thường.
- `@coder-01 nội dung`: gửi thẳng cho coder-01 (nhiều `@` thì gửi cho từng agent, chạy song song).
- **Trả lời (reply)** vào tin kết quả của một agent: nói tiếp với đúng agent đó.
- `/status` (việc chờ Đại ca, agent đang chạy), `/new <id>`, `/stop <id>`, `/log <id>`, `/repos`.
- Mỗi lời nhắn chạy `agent.js run <id>` trong **phiên của agent đó** (dùng lại session cũ); bot báo "đang chạy", hiện "đang gõ…", rồi gửi câu trả lời cuối (dài thì tách nhiều tin). Master (chế độ `manual`) chạy bằng `CHAT_CMD` trong `project.conf`, là một phiên nền riêng, không phải phiên chat đang mở trong ứng dụng.
- Tắt chiều nhận: bỏ dòng `TELEGRAM_CHAT=1`; giới hạn thời gian mỗi lượt: `TELEGRAM_RUN_TIMEOUT` (phút). Log: `workflow/.run/telegram.log` (không chứa token).
## Lần đầu trong dự án (Master làm, chi tiết ở `workflow/roles/master-first-run.md`)
1. Chưa có git thì hỏi Đại ca trước khi `git init`.
2. Khảo sát theo thứ tự nguồn sự thật: tài liệu dự án (AGENTS.md, CLAUDE.md, CONTRIBUTING, README) → CI → runner sẵn có (Makefile, justfile, scripts trong manifest) → manifest và lockfile → file phiên bản → devcontainer, compose. Ghi bảng unit vào `DECISIONS.md` mục 1.
3. Viết `workflow/stack/<unit>.sh` và `.md` từ mẫu gần nhất, ghi nguồn lệnh; đọc danh sách biến nền từ `.env.example`/`.env.sample`/`.env.template` (**tuyệt đối không đọc `.env` thật**) để điền giá trị thử trong `stack_slot_env`, tách tham số DB thành biến riêng (không dùng `&`). Chỗ mơ hồ đưa Đại ca từ 2 phương án; thiếu script hay thư viện coverage thì hỏi Đại ca.
4. Chạy thử ở slot 0, mỗi động từ một lệnh: `sh workflow/run.sh slot <thư mục gốc> <unit> 0`, rồi `setup`, `migrate` và `seed` (nếu có), `test`, `e2e` (nếu có), `doctor` (cùng `<thư mục gốc> <unit>`), và `serve` ở nền một lúc rồi dừng nền và `teardown`.
5. Đại ca duyệt file unit, Master ghi "Đại ca duyệt: <ngày>".
6. Cài thư viện xong mới cài hook: `sh workflow/hooks/install.sh`, rồi `--check` (husky và công cụ tương tự có thể đặt `core.hooksPath` khi cài). **Đại ca tự chạy bước này**: từ đó mọi `git push` đều bị chặn, kể cả của Master; Đại ca tự push bằng `OWNER_PUSH=1 git push -u origin <nhánh>`. `watch.sh --lint` nhắc khi hook chưa cài.
7. Thêm `.worktrees/` (worktree nằm trong dự án, nên agent ghi file được mà không cần cấp quyền thêm) và `.mr-review/` vào `.git/info/exclude` (`.slot.*.env` do run.sh tự thêm).
8. `DECISIONS.md` còn `TODO(` hay `[NEEDS CLARIFICATION]` thì chưa giao việc code.

## Chế độ agent (`workflow/agents.txt`) và `workflow/agent.sh`
- **auto với `claude` / `agy` (mặc định trên Linux):** chạy ngầm không cần mở cửa sổ tay, dùng chung cho cả Master (Claude Code hoặc Antigravity) gọi trực tiếp lẫn `watch.sh` tự đánh thức:
  - Script `sh workflow/agent.sh wake|run <ID>` (hoặc `watch.sh`) tự lưu `sessionId` vào `workflow/.run/sessions/<ID>.json`. Lần sau gọi lại đúng `<ID>` sẽ **tự resume session cũ**; nếu chưa có hoặc truyền `--new` (`sh workflow/agent.sh new <ID>`) sẽ **tạo session mới**.
  - Các lệnh hỗ trợ: `wake` (chạy ngầm), `run` (chạy chờ kết quả), `wait` (chờ nhiều agent chạy ngầm), `new` (đặt lại để lần tới tạo phiên mới), `use` (đổi về một session cũ), `status`, `logs`, `stop`.
  - **Trên UI của `watch.sh` (`http://localhost:4300`):** khu **Quản lý Agent & Session** và bảng chi tiết từng nhân vật cho phép thêm/xoá agent (`master`, `coder`, `tester`) vào `agents.txt`, đánh thức kèm lời nhắn, tạo phiên mới, dừng tiến trình, hoặc chuyển đổi giữa các session ID đã lưu.
  - Quyền khi chạy ngầm: với `claude`, quyền lấy từ `.claude/settings.json` (`--permission-mode acceptEdits`); `git push` đã bị chặn sẵn bằng `deny` trong `settings.json` (có hiệu lực cả khi workspace chưa tin cậy), bằng hàng rào lệnh `workflow/hooks/guard.cjs` và bằng hook `pre-push`; agent do `agent.sh`/`watch.sh` chạy không thừa hưởng `OWNER_PUSH`. Với `agy`, mặc định `--mode accept-edits`.
- **subagent** (tuỳ chọn cho Claude Code): Master tự gọi `coder`, `coder-pro`, `tester` trong `.claude/agents/` ngay trong phiên chat.
- **window**, **manual**: mở cửa sổ terminal, hoặc báo và chép lời nhắn để bạn dán (xem chú thích trong `agents.txt`). Có agent ở các chế độ cần quét tự động thì chạy `sh workflow/watch.sh`.

## Lưu ý đã gặp khi thử trên dự án thật (Express + Mongo, npm workspaces)
- Mở `claude` **trong thư mục dự án** và bấm tin cậy một lần. Phiên `claude -p` (agent `auto`) của workspace chưa tin cậy bỏ qua `permissions.allow` của dự án (cảnh báo "Ignoring … permissions.allow").
- `watch.sh`, `install.sh` tìm gốc dự án theo thư mục hiện tại: chạy chúng từ trong dự án.
- npm đời mới chặn script cài đặt của vài gói (ví dụ `bcrypt`). Module native thường vẫn nạp nhờ bản dựng sẵn; không thì xem `npm install-scripts ls` và quyết duyệt từng gói.
- Hook pre-commit của dự án (lint-staged, prettier) có thể định dạng lại file Coder commit, làm diff có dòng đổi cách viết ngoài phạm vi. Bình thường; review ghi INFO.
- Script chạy server của dự án mở cổng cố định khác (ví dụ `nodemon --inspect` 9229) thì không dùng cho `stack_serve`: hai slot sẽ đụng nhau. Gọi thẳng lệnh chạy app.
- Gọi `mr7-review` phải nêu đường dẫn `SPEC.md`, file việc và `workflow/stack/<unit>.md` (nằm ngoài diff), nếu không Stage 1 chỉ báo "không có spec". Skill kèm sẵn trong `.claude/skills/mr7-review/` (Claude Code) và `.agents/skills/mr7-review/` (Antigravity), có checklist cho Node, NestJS, Go do kit viết.
- Công cụ Workflow của Claude Code cần người duyệt, nên không chạy được trong phiên không giao diện.
- Hồ sơ một vòng thử thật (F-001, file unit `server`, báo cáo review): `internal/trial-onetimesecret/` của repo công cụ.

## Giới hạn đã biết
- Windows: cần Git Bash (`run.sh`, `watch.sh`, hook là POSIX sh).
- Quyền chỉ cấu hình sẵn cho Claude Code (`.claude/settings.json`). Codex, Gemini, Antigravity cấu hình quyền riêng theo công cụ: cho phép `sh workflow/run.sh …`, `git`, `curl` localhost; chặn push, `--no-verify`, `npx` và tương tự. `GEMINI.md` hỗ trợ cả phiên Master chính lẫn phiên Worker có ID (tương đương `CLAUDE.md`), còn `.agents/skills/mr7-review/` cung cấp sẵn skill review cho Antigravity.
- Ở chế độ `subagent`, `.claude/agents/{coder,coder-pro,tester}.md` đã khoá qua `disallowedTools` các quyền `Edit`/`Write` trên `workflow/stack/**`, `Edit`/`Write` trên `workflow/DECISIONS.md` và `workflow/OWNER-RULES.md`, (`tester` và `reviewer` khoá thêm `git commit`). Cả bốn subagent đều khoá mọi dạng `git push`. Với agent chạy độc lập ngoài `subagent` (`auto`, `window`, `manual`), `settings.json` chung không chặn Edit/Write để Master còn dùng: khi đó dựa vào luật vai và Tester kiểm diff (file stack không được nằm trong diff của nhánh việc).
- **Chặn push (không agent nào push, kể cả Master)** có bốn lớp: luật (`AGENTS.md` mục 6), quyền (`deny` trong `settings.json` và `disallowedTools` của subagent, chỉ có ở Claude Code), hàng rào lệnh `workflow/hooks/guard.cjs` (chỉ có ở Claude Code, mục "Hàng rào lệnh") và hook `pre-push` (mọi công cụ, mọi người, Đại ca cài bằng `sh workflow/hooks/install.sh`). Đại ca lách hook cho đúng một lệnh bằng `OWNER_PUSH=1 git push …` trong terminal của mình; `DELIVERY=mr` vẫn chặn push thẳng lên nhánh chính kể cả khi có `OWNER_PUSH=1`. Giới hạn: hook `pre-push` không có tác dụng khi chưa cài, hoặc khi người push dùng `--no-verify` (git bỏ qua hook): với Codex, Gemini, Antigravity, cấu hình quyền của công cụ phải chặn `git push` và `--no-verify`, vì ở đó chỉ còn luật và hook. `OWNER_PUSH` dựa vào việc agent không tự đặt (ở Claude Code hàng rào lệnh chặn lệnh đặt nó), nên không export nó trong shell dùng chung với agent. Chưa chặn các đường đẩy code ngoài `git push` (ví dụ `gh api`, `curl` tới API của git host); luật cấm, nhưng không có quyền chặn sẵn.
- Dạng quyền có `*` ở giữa lệnh (`curl -X * http://localhost:*`, `git -C * push …`) phụ thuộc phiên bản Claude Code. Bị hỏi quyền dù đã khai thì đối chiếu cú pháp theo phiên bản đang dùng, đừng đổi lệnh để lách.
- Quy tắc `curl` và dấu `&`: rule allow dùng `http://localhost:*` và `http://127.0.0.1:*` (có dấu `:`), khi URL đứng ngay sau `curl`, sau `-s`/`-sS`/`-i`, hoặc sau `-X <method>`; cờ `-H`, `-G`, `-d` đặt SAU URL. **Tuyệt đối không dùng ký tự `&` trong lệnh `curl`** (kể cả bọc trong dấu nháy) vì bất kỳ ký tự `&` nào cũng làm mất hiệu lực rule allow của Claude Code và bật hỏi quyền; khi cần nhiều query params, bắt buộc viết `curl http://localhost:<SLOT_PORT>/... -G -d "page=1" -d "limit=20"`. Quy tắc khớp theo chuỗi, người duyệt vẫn cần đọc URL.
- `settings.json` chặn `Read(**/.env)` và `Read(**/.env.*)` trên mọi thư mục con monorepo, đồng thời khai allow cho `.claude/skills/**`, `.agents/skills/**`, `.env.example`, `.env.sample`, `.env.template` và `.slot.*.env`. Lưu ý cơ chế ưu tiên của Claude Code: `deny` luôn thắng `allow`, nên quy tắc `Read(**/.env.*)` cũng sẽ chặn công cụ `Read` đọc `.env.example`, `.env.sample`, `.env.template` (trong khi `.slot.*.env` và các skill vẫn đọc được bằng `Read`). Khi `Read` bị chặn ở các file mẫu env này, Master lấy danh sách tên biến qua shell (hoặc `stack_setup` sao chép từ `.env.example`), tuyệt đối không đọc `.env` thật.
- Deny `pnpm test`, `npm test` (cả dạng `run test`, `--dir`, `--prefix`) khớp theo từ nên không chặn nhầm `test:cov`; chúng chỉ áp cho lệnh agent gõ, lệnh bên trong `run.sh` không đi qua quyền. Thử lại sau khi cài kit.
