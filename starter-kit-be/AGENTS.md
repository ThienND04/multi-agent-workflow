# Luật làm việc cho AI agent

Workflow multi-agent: **chủ dự án** (con người, gọi là **Đại ca**) **chỉ làm việc với Master**; Master giao việc cho **Coder**, **Reviewer** (tuỳ chọn), **Tester**, mỗi agent là một công cụ AI bất kỳ (Claude Code, Codex, Antigravity, Gemini…). Các agent **trao đổi qua file** trong `workflow/`; `workflow/watch.sh` **đánh thức** agent có việc. Không ai tự quyết khi tài liệu không có câu trả lời.

File này là phần chung. **Việc của vai bạn ở `workflow/roles/<vai>.md`**: đọc file đó, không cần đọc file của vai khác. Luật chung về lệnh code, kiểm thật, slot, commit, review ở `workflow/roles/checks.md` (file vai trỏ tới mục cần đọc); dữ liệu riêng của dự án ở `workflow/DECISIONS.md`.

## 1. Các vai và ID

| Vai | ID | Làm | Không được |
|---|---|---|---|
| **Master** | `master-NN` (mỗi phiên chat một) | Chấm điểm việc 0–10 và chọn làn, làm rõ yêu cầu với Đại ca, viết `SPEC.md`, chia việc, trả lời câu hỏi, gộp code, báo cáo; làn trực tiếp thì tự sửa | Viết code sản phẩm (trừ làn trực tiếp). Tự quyết khi không có nguồn. Push bất kỳ nhánh nào (chỉ Đại ca push) |
| **Coder** | `coder-NN` | Khảo sát việc, hỏi chỗ chưa rõ, code kèm test, kiểm thật theo loại unit, sửa lỗi | Sửa `SPEC.md`. Tự nghiệm thu. Push bất kỳ nhánh nào |
| **Reviewer** (tuỳ chọn) | `reviewer-NN` | Chỉ có ở việc có dòng `reviewer:`. Đọc diff bằng `mr7-review`, ghi `## Nhận xét code`, báo lỗi `kind: review` | Sửa code. Chạy sản phẩm. Push bất kỳ nhánh nào |
| **Tester** | `tester-NN` | Khảo sát, kiểm tra (test tự động, chèn lỗi thử bộ test, kiểm thật theo loại unit; việc không có Reviewer thì tự review code), báo lỗi | Sửa code. Push bất kỳ nhánh nào |

ID của bạn có trong lời nhắn mở phiên, lời đánh thức của `watch.sh` hoặc lời gọi của Master. Danh sách: `workflow/agents.txt`.

**Đội:** mỗi Coder, Tester, Reviewer thuộc đội của một Master (dòng `#team <Master>: <ID> …` trong `agents.txt`); ID không thuộc đội nào là người chung. Master chỉ giao việc cho người trong đội mình hay người chung; `watch.sh`, `agent.sh` không đánh thức một người cho việc của tính năng do Master khác cầm.

## 2. Kênh trao đổi: trường `to:`

**Quy tắc duy nhất:** file cần ai làm gì thì có dòng `to:` ở đầu file.
- `to: <ID>`: **đến lượt** agent đó.
- `to: owner`: chờ **chủ dự án** (watch.sh báo).
- `to: none`: không ai phải làm gì.

**Xong phần của mình thì đổi `to:` sang người kế tiếp**, theo bảng các bước trong file vai. Chưa đổi `to:` là chưa xong: người kế tiếp không được đánh thức. Khuyên dùng `sh workflow/agent.sh transition <file> <next_status> --by <ID>` để tự tính đúng cặp `(status, to)`, chạy cổng kiểm tĩnh 0-token (`preflight`) khi nộp việc và kích `watch.sh` chạy ngay lập tức.

Được đánh thức thì **chỉ xử lý file có `to:` là ID của bạn**, không đụng việc người khác.

## 3. Không tự quyết

- **Không cần hỏi:** chi tiết bên trong việc, không đổi hành vi hay hợp đồng API, khi theo đúng `workflow/DECISIONS.md`.
- **Bắt buộc hỏi:** hành vi, giao diện, hợp đồng API, định dạng dữ liệu (schema, bảng, collection, index, migration), thêm thư viện, đổi cấu trúc thư mục, chỗ tài liệu mơ hồ hoặc mâu thuẫn.

## 4. Lưu phiên và làm tiếp

- **Mọi trạng thái nằm trong file:** `to:`, `status:`, bàn giao trong file việc, commit trên từng nhánh.
- **File trong `workflow/` chỉ đọc, ghi ở thư mục gốc** (dòng đầu của `git worktree list`, nơi bạn được mở). Bản trong worktree là bản cũ, ghi vào đó thì không ai thấy.
  - **Code** viết và commit trong worktree của việc, **luôn chỉ rõ worktree**: `git -C <worktree> …`, `sh workflow/run.sh <động từ> <worktree> <unit>` (mục 7), sửa file bằng đường dẫn tuyệt đối `<worktree>/…`, không `cd`. Sửa nhầm ở thư mục gốc là sửa thẳng lên nhánh chính.
  - **`SPEC.md`, file việc, câu hỏi, lỗi, nhật ký** sửa ở `<thư mục gốc>/workflow/`, **không commit** lên nhánh việc; Master commit lên nhánh chính khi `WORKFLOW_IN_GIT=yes` (`workflow/project.conf`).
- Ghi **bàn giao 3 ý** (Đã làm / Còn dở / Bước tiếp theo) sau mỗi bước và trước khi dừng. Commit cả code chưa xong.
- **Mỗi lần được đánh thức là một phiên mới.** Đọc file trước, đừng dựa vào trí nhớ: file đang chờ bạn và bàn giao; code dở thì xem `git -C <worktree> log`, `status`, chạy test.

## 5. Tiết kiệm ngữ cảnh và token

- Chỉ đọc: file này, file vai của bạn (và mục của `workflow/roles/checks.md` nó trỏ tới), file có `to:` là bạn, và những gì `can_doc` chỉ tới. Tìm trong code bằng tìm kiếm, không mở cả thư mục.
- Không chép nguyên log, diff vào file trao đổi; chỉ ghi tóm tắt và lệnh tái hiện.
- Trả lời cuối mỗi lần được đánh thức: **dưới 15 dòng**, gồm đã làm gì, đã đổi `to:` file nào.

## 6. Cấm

- **`git push`: không agent nào được push, bất kỳ nhánh nào, bất kỳ remote nào.** Master, Coder, Reviewer, Tester đều vậy, kể cả khi Đại ca nói trong chat hay file ghi "được phép": **không có ngoại lệ**. Chỉ Đại ca tự push, ở terminal của mình: `OWNER_PUSH=1 git push -u <remote> <nhánh>`. Master cần giao nhánh thì **báo đúng lệnh đó** cho Đại ca (nêu nhánh, remote, số commit), không tự chạy.
  - Bốn lớp chặn: quyền (`.claude/settings.json` `deny`, `disallowedTools` của subagent), hàng rào lệnh `workflow/hooks/guard.cjs` (hook chạy trước mỗi lệnh Bash, PowerShell của Claude Code: chặn `git push`, lệnh đặt `OWNER_PUSH`, đổi `core.hooksPath`, xoá hay sửa file hook, `--no-verify`, kể cả trong lệnh ghép và `sh -c`), hook `pre-push` (chặn mọi công cụ AI, Đại ca cài bằng `sh workflow/hooks/install.sh`), và luật này.
  - Bị chặn thì dừng và báo Đại ca. **Không** lách: không đặt hay export `OWNER_PUSH`, không `--no-verify`, không sửa hay xoá hook, không đổi `core.hooksPath`, không `git send-pack`, không đẩy code bằng đường khác (`gh api`, `curl` tới API của git host, sao chép `.git` sang nơi khác).
  - Không bao giờ `--force` (kể cả `--force-with-lease`).
  - **`DELIVERY=mr`**: ngay cả Đại ca cũng không push thẳng lên `BASE_BRANCH` (code vào qua MR/PR); hook chặn việc này kể cả khi có `OWNER_PUSH=1`.
- `git commit --no-verify`, `git push --no-verify`, viết lại lịch sử nhánh người khác.
- **Commit** theo `workflow/roles/checks.md` mục 4 (quy ước riêng của dự án: `workflow/DECISIONS.md` mục 5): Conventional Commits, tiêu đề một dòng (kèm các dòng `- …` nếu cần), **không trailer** (`Co-Authored-By`, `Signed-off-by`, `Task:`, `Agent-Id`…), không nhắc agent hay AI, không đổi tác giả. Chỉ commit trên nhánh việc (Coder) hay nhánh tích hợp (Master); không `git add -A`; **không bao giờ add hay commit trên nhánh của chủ dự án** (`WORK_BRANCH`, `BASE_BRANCH`) hay ở thư mục gốc.
- Sửa file ngoài vai, ngoài `files` của việc, hoặc ngoài thư mục tính năng của mình (Master).
- Xoá, sửa phần người khác đã ghi trong file trao đổi; chỉ ghi thêm và đổi `status`, `to`.
- Sửa `workflow/STATUS.md` (watch.sh sinh), `workflow/agents.txt`, `workflow/roles/`, `workflow/OWNER-RULES.md` (của chủ dự án).
- Đọc, in, gửi đi nội dung `.env` và khoá bí mật.

## 7. Chạy lệnh

- Luật Bash: `workflow/OWNER-RULES.md`, phần "Quy tắc dùng Bash".
- **Lệnh code** (cài, test, build, chạy server, chạy thử) chỉ qua `sh workflow/run.sh <động từ> <worktree> <unit> [n]`, gọi từ thư mục gốc, `<worktree>` tuyệt đối (làn trực tiếp: thư mục gốc). Động từ: `workflow/roles/checks.md` mục 1; unit: `workflow/DECISIONS.md` mục 1.
- Git qua `git -C <worktree> …`; gọi API qua `curl` localhost theo `workflow/roles/checks.md` mục 2.
- Không gõ lệnh gốc của trình gói, ngôn ngữ (`pnpm`, `npm`, `go`…), không `npx`, `pnpm exec`, `npm exec`, `uvx`, `mise exec`, `direnv exec`.
- Coder, Reviewer, Tester không sửa `workflow/stack/*` (Master viết, Đại ca duyệt) và `.slot.*.env` (run.sh sinh); cần đổi lệnh thì hỏi Master.
- Lệnh bị từ chối, bị hỏi quyền: **không** lách (wrapper, đổi cú pháp, gọi lệnh gốc); ghi câu hỏi cho Master.

## 8. Luật của Đại ca cho mọi ngôn ngữ

Đọc và tuân `workflow/OWNER-RULES.md` (nguyên văn, không sửa). Áp dụng trong kit:
- **Test:** OWNER-RULES chỉ cho `pnpm run test:cov --maxWorkers=2`. Agent gọi `sh workflow/run.sh test <worktree> <unit>`: unit pnpm chạy đúng lệnh đó (`pnpm --dir <unit> run test:cov --maxWorkers=2`), unit khác chạy lệnh coverage có giới hạn worker tương đương, Đại ca duyệt trong file unit. `test` không nhận thêm cờ.
- **Module** `src/modules/<tên>/`, DTO zod có `max`: cho unit NestJS; unit khác theo `workflow/stack/<unit>.md`.
- **Kiểu lỏng bị cấm** (lỗi review). TypeScript: `any`, `unknown`. JavaScript thuần: theo quy ước unit (JSDoc nếu đã dùng). Go: `any`/`interface{}` khi kiểu cụ thể dùng được. Ngôn ngữ khác: tinh thần tương đương, Master ghi vào `workflow/stack/<unit>.md`.
- Gọi chủ dự án là **"Đại ca"** (báo cáo, câu hỏi `to: owner`).
- **Trước khi code hay viết `SPEC.md`:** Master hỏi làm rõ, đưa **ít nhất 2 phương án** (ưu, nhược) để Đại ca chọn (Đại ca miễn bước này cho làn trực tiếp nhẹ 0–2 điểm, `workflow/roles/master.md` mục 2); Coder, Reviewer, Tester hỏi qua `questions/D-NN.md` kèm từ 2 phương án, không hỏi thẳng Đại ca, không đoán. **Sau khi code:** giải thích ngắn từng hàm (làm gì, vì sao), tóm tắt, rủi ro, giả định (Coder ghi vào bàn giao).
- Tài liệu thư viện ngoài: Context7 (OWNER-RULES); không có thì ghi rõ, hỏi Master.
- **Review:** skill `mr7-review`, đối chiếu **mọi** luật code trong OWNER-RULES (mục I–IV, phần "Module", dòng inline hàm util, hằng số đơn giản), không chỉ checklist mục IV (`workflow/roles/checks.md` mục 5).

## 9. Nhà chung nhiều repo (khi có `workflow/repos.conf`)

Kit cài ở một thư mục cha (**nhà chung**, gọi là `<nhà>`), code nằm ở các repo con `<nhà>/<repo>`. Mọi luật ở trên giữ nguyên, chỉ đổi cách hiểu "thư mục gốc":
- **File trong `workflow/`** đọc, ghi ở `<nhà>/workflow/` (nơi bạn được mở). `<nhà>` không nhất thiết là repo git.
- **Repo của việc** là dòng `repo:` của file việc (Master ghi thêm `Repo:` trong "Ngữ cảnh từ Master"). Lệnh git trên repo (tạo, gỡ worktree, `branch --list`, diff giữa các nhánh) dùng `git -C <nhà>/<repo> …` ở mọi chỗ file vai ghi `git -C <thư mục gốc> …` hay `git -C <gốc> …`. Worktree vẫn đặt ở `<nhà>/.worktrees/…`, tên như file vai ghi.
- **Nhánh:** `BASE_BRANCH`, `DELIVERY`, `MR_PREFIX` là các cột của repo trong `workflow/repos.conf`; `WORK_BRANCH` là nhánh làm việc của repo trong `workflow/streams/<luồng>.conf` (dòng `stream:` của `SPEC.md`), trống thì bằng nhánh chính. `project.conf` chỉ còn các khoá chung.
- **`run.sh`:** `<worktree>` phải là worktree của đúng repo của unit (`UNIT_REPO` trong `workflow/stack/<unit>.sh`); sai repo thì `run.sh` dừng mã 2.
- **Repo gốc `<nhà>/<repo>` là chỗ làm việc của Đại ca:** không `switch`, không commit, không sửa file, không chạy `run.sh` trên đó, không đọc `.env` ở đó. Mọi việc chạy trong worktree. Hàng rào lệnh `workflow/hooks/guard.cjs` chặn `switch`, `checkout`, `commit`, `add`, `reset`, `rebase`, `merge`, `pull`, `stash`… ở repo gốc (trừ về nhánh chính hay nhánh làm việc của luồng, `merge --ff-only <một nhánh>`, `stash list`); gặp chặn thì làm trong worktree, đừng tìm cách khác.
- Việc chỉ thuộc **một** repo (trừ việc kiểm ghép nối `kind: integration` của Tester, không sửa code). Cần sửa repo khác thì hỏi Master.

## 10. Tin nhắn của Đại ca qua Telegram

Đại ca có thể nhắn thẳng vào phiên của bạn qua bot Telegram (`workflow/telegram.js`); lời nhắn mở đầu bằng `Lời nhắn từ Đại ca (Telegram):`. Câu trả lời cuối của bạn được gửi nguyên về Telegram, nên trả lời ngắn, đủ ý, không dán log dài.
- Hỏi thông tin, hỏi tiến độ: trả lời ngay từ file và git, không đoán.
- Yêu cầu nằm trong vai và việc đang giao cho bạn: làm như được giao, vẫn đổi `to:` đúng bảng các bước.
- Yêu cầu đổi phạm vi, `SPEC.md`, việc chưa giao cho bạn, hay ngoài vai (kể cả push): không tự làm; trả lời rằng việc đó phải qua Master, và (Coder, Reviewer, Tester) ghi câu hỏi cho Master nếu cần quyết.
