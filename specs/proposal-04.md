# Đề xuất bổ sung 04: một nhà chung cho nhiều repo

**Trạng thái:** **Đã triển khai** trên nhánh `feat/multi-repo-home` (30/11/2026). Đại ca giao tự quyết các điểm ở mục 8; lựa chọn ghi ở **mục 9**, cùng phần thêm ngoài đề xuất (chat Telegram hai chiều).

**Câu hỏi của Đại ca:** kit làm đa repo còn yếu. Việc công ty có nhiều repo quản lý cùng lúc; muốn chia nhiều luồng việc, mỗi luồng dùng nhiều repo, tất cả lưu ở một chỗ.

**Đã chốt trong phiên chat 30/11/2026:**
- Mô hình: **một nhà chung**. Cài kit một lần, mỗi repo đăng ký một lần, nhiều luồng việc chạy bên trong. Loại phương án mỗi luồng một nhà riêng (N bản cài, N `watch.sh`, file stack của repo dùng chung bị chép nhiều bản, phải thêm lớp điều phối cổng và DB giữa các nhà).
- Chỗ đặt: **thư mục cha chứa các repo**, như `~/Documents` hiện nay.

Phạm vi: chỉ `starter-kit-be/`. Cách cài một repo như hiện nay giữ nguyên hành vi.

---

## 1. Bản thử ở `~/Documents` cho thấy gì

`~/Documents` đang chạy đúng mô hình này bằng tay: kit cài ở thư mục cha, hai repo con (một NestJS, một Go), tính năng F-001 làm trên cả hai và đã giao ngày 30/11. Những chỗ vướng:

| # | Chuyện đã xảy ra | Nguồn (trong bản thử) | Gốc rễ |
|---|---|---|---|
| V1 | `update-kit` ghi đè `run.sh`, mất bản vá `UNIT_REPO`; Tester bị chặn tới khi Master vá lại | `F-001…/questions/D-02.md` | Đa repo là bản vá cục bộ, không nằm trong lõi kit |
| V2 | `project.conf` (`BASE_BRANCH=master`, `DELIVERY=merge`) là của chính thư mục cha; nhánh thật của từng repo con (`develop`, nhánh làm việc của Đại ca) chỉ ghi bằng lời trong `DECISIONS.md` | `DECISIONS.md` mục 1, `SPEC.md` mục 9 | Không có chỗ khai cấu hình theo repo |
| V3 | Master tự chép đường dẫn repo và lệnh `git -C <repo> worktree add` vào từng việc | `tasks/T-01.md`, `T-02.md` | File vai chỉ biết một thư mục gốc |
| V4 | Cả hai repo con **chưa có hook chặn push** (`.git/hooks` của repo Go và `.husky` của repo NestJS đều không có) | kiểm ngày 30/11 | `hooks/install.sh` chỉ cài vào repo chứa `workflow/` |
| V5 | Lần chạy slot 0 đầu tiên chạy ở repo gốc, dùng `.env` thật của Đại ca; nhánh tích hợp phải `switch` qua lại ở repo gốc để mở khoá | `D-01.md`, `SPEC.md` mục 9, `T-03.md` | File vai cho Master chạy và thử tay ở thư mục gốc |
| V6 | Kiểm ghép nối hai repo phải dựng việc riêng (T-03) với hai worktree, tên tự đặt | `tasks/T-03.md` | Chưa có mẫu việc kiểm nhiều repo |
| V7 | Thư mục cha là repo git rỗng (`.gitignore` là `*`, không commit) chỉ để script tìm được gốc | `.gitignore` của thư mục cha | `run.sh` bắt buộc gốc phải là repo git |

Những gì đã chạy tốt, giữ nguyên:
- Worktree đặt ở `<nhà>/.worktrees/`, ngoài các repo con, nên jest và `go ./...` của repo con không quét vào.
- Hai unit khác repo dùng chung một slot (slot 2: NestJS cổng 4020, Go cổng 4021), nên kiểm thật luồng xuyên repo chạy được.
- `.slot.*.env` được ghi vào `.git/info/exclude` của đúng repo con.

## 2. Chỗ đặt nhà chung

**Mặc định: thư mục cha chứa các repo** (ví dụ `~/Documents`). Không đặt ở hai chỗ sau:
- `~/.config/…`: chỗ đó dành cho cấu hình nhỏ, không phải nơi chứa worktree, `node_modules`, log. Repo cũng không nằm dưới đó, nên phiên Claude mở ở đó không thấy repo, và luật chặn `Read(**/.env)` (tính theo thư mục mở phiên) không che được repo.
- `~`: phiên Claude mở ở `~` thấy cả `~/.ssh`, cấu hình máy và mọi dự án cá nhân, quá rộng.

Nhà chung **không bắt buộc là repo git**. Gốc là thư mục chứa `workflow/` có file `repos.conf`. Muốn giữ lịch sử SPEC thì `git init` và chỉ theo dõi `workflow/` (tuỳ chọn).

Thư mục cha có thể còn chứa thư mục cá nhân. Kit chỉ đụng tới repo có trong `repos.conf`, và luật chặn `.env` vẫn che toàn bộ. Muốn tách hẳn thì sau này dời các repo công ty vào một thư mục riêng và đặt nhà ở đó.

## 3. Bố cục

```
<nhà>/                                   ví dụ ~/Documents
  workflow/
    run.sh watch.sh monitor.js agent.js roles/ OWNER-RULES.md agents.txt   ← lõi kit, như cũ
    repos.conf                           ← MỚI: repo của nhà; có file này là chế độ nhà chung
    streams/<luồng>.conf                 ← MỚI: mỗi luồng việc một file
    stack/<unit>.sh .md                  ← như cũ, khai UNIT_REPO=<tên repo>
    DECISIONS.md                         ← phần chung; bảng unit thêm cột repo
    F-NNN-…/                             ← như cũ, đánh số chung cho cả nhà
  .worktrees/<F-NNN>-<T-xx>/             ← như cũ
  <repo-a>/  <repo-b>/  …                ← repo của team: không thêm file nào được git theo dõi
```

**`repos.conf`**: Đại ca điền, agent chỉ đọc. Mỗi repo một dòng:
```
# tên (= thư mục con)   nhánh chính   giao hàng   tiền tố nhánh
repo-a                  develop       mr          feature/
repo-b                  develop       mr          feature/
```
File này thay cho `BASE_BRANCH`, `DELIVERY`, `MR_PREFIX` của `project.conf` ở chế độ nhà chung. `project.conf` chỉ còn các khoá chung (`TASK_MODE`).

**`streams/<luồng>.conf`**: luồng việc là cái Đại ca gọi là "workflow". Đó là một nhóm repo cùng nhánh làm việc, dùng qua nhiều tính năng. Master viết khi Đại ca nêu repo và nhánh trong chat, Đại ca duyệt.
```
# repo      nhánh làm việc (để trống = nhánh chính của repo)
repo-a      fix/abc
repo-b      fix/abc
```
`SPEC.md` thêm `stream: <luồng>` và `repos: [...]` (một phần các repo của luồng). `Nhánh gốc:` của mỗi việc là nhánh làm việc của repo đó trong luồng. Monitor nhóm các tính năng theo luồng.

**Unit:** giữ `UNIT_REPO=<tên>` như bản thử, nên không phải sửa file unit cũ. Tên này phải có trong `repos.conf`.

**File việc:** thêm `repo: <tên>`.
- Việc có sửa code: đúng một repo. Nhờ vậy cách kiểm `files:`, diff và nhánh việc giữ nguyên.
- Việc kiểm ghép nối (Tester, không sửa code): `kind: integration`, `repo: [a, b]`.

## 4. Thay đổi theo file

| File | Đổi |
|---|---|
| `run.sh` | Đưa `UNIT_REPO` vào lõi (V1). Tìm gốc: nếu có `workflow/repos.conf` thì gốc là thư mục cha của `workflow/`, không cần git (V7). `UNIT_REPO` phải có trong `repos.conf` |
| `hooks/install.sh`, `hooks/pre-push` | Chế độ nhà chung: duyệt `repos.conf`, cài hook vào từng repo (giữ cách xử lý husky). Ghi luôn nhánh chính và `DELIVERY` của repo vào hook, vì repo con không có `project.conf` (V4). `--check` kiểm mọi repo |
| `watch.sh` | `--lint` báo thêm: repo nêu trong SPEC, luồng, unit hay việc mà không có trong `repos.conf`; repo chưa có hook; việc thiếu `repo:`; repo trong SPEC chưa có file unit ("chưa khảo sát"); hai việc đang mở trùng `Slot:`. `STATUS.md` ghi luồng của từng tính năng |
| `monitor.js` | Lọc theo luồng và theo repo; gắn nhãn repo trên thẻ việc |
| `roles/master-feature.md` | Mẫu SPEC có `stream:`, `repos:`, `Thứ tự gộp:`. Mẫu việc có `repo:`. "Ngữ cảnh từ Master" có `Repo:` và lệnh tạo worktree theo repo (V3). Thêm mẫu việc `kind: integration` (V6) |
| `roles/coder.md`, `tester.md`, `reviewer.md` | Tạo worktree bằng `git -C <nhà>/<repo của việc> worktree add <nhà>/.worktrees/<F>-<T> …`. Base của review là nhánh chính của repo trong `repos.conf` |
| `roles/master-integration.md` | Mỗi repo bị chạm có một `<nhà>/.worktrees/<F>-integration-<repo>`, tất cả cùng slot 0. Kiểm luồng thật xuyên repo ở đó |
| `roles/master-delivery.md` | Báo cáo một bảng theo repo: nhánh, số commit, lệnh `OWNER_PUSH=1 git push …`, thứ tự gộp MR. Giao hàng theo `DELIVERY` của từng repo (V2). **Thử tay trong worktree tích hợp, không `git switch` ở repo gốc** (V5) |
| `roles/master-first-run.md` | Khảo sát từng repo, chỉ khi có tính năng đầu tiên chạm tới repo đó (đăng ký lười): không phải khảo sát cả chục repo một lúc |
| `roles/master.md`, `master-direct.md` | Luật mới: repo gốc là của Đại ca; agent không đổi nhánh, không chạy app, không chạy test ở đó (V5). Làn trực tiếp cũng sửa trong worktree của repo |
| `DECISIONS.md` | Bảng unit thêm cột repo; bỏ đoạn "Nhiều repo" viết tay |
| `install-kit.sh`, `update-kit.sh` | `--home <thư mục>`: cài không cần git, tạo `repos.conf` mẫu liệt kê các repo con tìm thấy (Đại ca xoá dòng thừa). `update-kit` không ghi đè `repos.conf` và `streams/` |
| `README.md`, `AGENTS.md` mục 4, 7 | Mô tả chế độ nhà chung |

## 5. Không đổi

- Một repo đơn lẻ (không có `repos.conf`) chạy như hôm nay.
- Cả nhà có một `watch.sh`, một monitor, một `agents.txt`. Agent đi theo việc, không theo repo.
- Slot: công thức cổng như cũ. Các unit khác repo trong cùng slot vốn đã không đụng nhau nhờ `PORT_OFFSET`.
- Luật push, commit, kiểu lỏng, chạy test.

## 6. Tuỳ chọn (làm sau, nếu Đại ca muốn)

- **Session theo cặp (ID, repo):** `agent.js` lưu `sessions/<ID>.<repo>.json`. Coder quay lại repo cũ thì dùng lại session của repo đó, không lẫn ngữ cảnh hai repo.
- **Trần số agent chạy cùng lúc:** khoá `MAX_RUNNING` trong `project.conf`, mặc định 0 (không giới hạn). Vượt trần thì `watch.sh` chờ lượt quét sau, tránh vượt hạn mức tài khoản AI.
- **Cấp slot tự động:** `run.sh` cấp số slot còn trống và ghi ai đang giữ, thay cho việc Master tự chọn số.
- **Mẫu stack dùng chung:** nhiều repo cùng stack thì file unit nạp một mẫu chung và chỉ ghi chỗ khác.

## 7. Chia đợt

| Đợt | Nội dung | Gỡ vướng |
|---|---|---|
| 1 | `repos.conf`; `run.sh` (đưa `UNIT_REPO` vào lõi, gốc không cần git); hook cho từng repo; lint cơ bản | V1, V4, V7 |
| 2 | Luồng; `repo:` trong việc; sửa các file vai (feature, coder, tester, reviewer, integration, delivery, direct); mẫu việc `kind: integration` | V2, V3, V5, V6 |
| 3 | `install-kit --home`, `update-kit`, monitor lọc theo luồng và repo, README | |
| 4 | Những tuỳ chọn ở mục 6 Đại ca chọn | |

Xong đợt 1 thì chuyển `~/Documents` sang bản kit mới: viết `repos.conf` cho hai repo con, chạy `hooks/install.sh` để hai repo có hook, bỏ bản vá `run.sh` cục bộ.

**Tiêu chí kiểm đợt 1:**
- **A1.** Nhà chung không có `.git`: `run.sh doctor <worktree của repo con> <unit>` chạy được; worktree không thuộc repo của unit thì `run.sh` dừng với mã 2.
- **A2.** Chạy `update-kit.sh` trên nhà chung xong, `run.sh` vẫn nhận worktree của repo con (đúng ca V1).
- **A3.** `hooks/install.sh` cài hook vào mọi repo trong `repos.conf`, kể cả repo dùng husky, mà không sửa file nào được git theo dõi. Repo có `DELIVERY=mr` thì push thẳng lên nhánh chính bị chặn, kể cả khi có `OWNER_PUSH=1`.
- **A4.** `watch.sh --lint` báo được hai trường hợp: repo thiếu hook, và `UNIT_REPO` không có trong `repos.conf`.
- **A5.** Không có `repos.conf`: mọi test hiện có của kit vẫn xanh.

## 8. Điểm cần Đại ca duyệt

1. **Bố cục mục 3:** `repos.conf` và `streams/<luồng>.conf`; F-NNN đánh số chung cho cả nhà. Phương án bị loại: mỗi luồng một thư mục chứa F-* riêng, vì phải đổi đường quét của `watch.sh`, monitor và mọi đường dẫn trong file vai.
2. **Luồng việc:** dùng file `streams/` (đề xuất), hay chỉ ghi bảng repo và nhánh ngay trong mỗi `SPEC.md`? Cách sau gọn hơn, nhưng mỗi tính năng phải chép lại bảng và monitor không nhóm được.
3. **Luật repo gốc của Đại ca** (agent không chạy app, không đổi nhánh ở đó; thử tay trong worktree tích hợp; làn trực tiếp cũng sửa trong worktree): chỉ áp cho chế độ nhà chung, hay áp cả cho chế độ một repo?
4. **Nhà chung có bắt buộc là git không:** không bắt buộc (đề xuất), hay vẫn `git init` như bản thử?
5. **Tuỳ chọn ở mục 6:** chọn những cái nào để làm ở đợt 4.
6. **Cách chia đợt ở mục 7.**

## 9. Đã chốt và đã làm (30/11/2026)

Đại ca giao: "tự triển khai, nghĩ ra cái gì hợp lý thì thêm vào, miễn hợp UI/UX, ví dụ chat trên Telegram, kiểm tra thật chuẩn". Lựa chọn cho các điểm ở mục 8:

| Điểm | Chọn | Lý do ngắn |
|---|---|---|
| 1. Bố cục | Như mục 3; F-NNN đánh số chung cả nhà | `watch.sh`, monitor, file vai không phải đổi đường quét |
| 2. Luồng việc | File `streams/<luồng>.conf` | Nhiều tính năng dùng lại; monitor lọc được theo luồng |
| 3. Luật repo gốc của Đại ca | Chỉ chế độ nhà chung | Chế độ một repo giữ nguyên thói quen cũ |
| 4. Nhà chung có git không | Không bắt buộc | Gốc nhận ra nhờ `workflow/repos.conf`; có git thì `install-kit` thêm exclude |
| 5. Tuỳ chọn mục 6 | Session theo (agent, repo); `MAX_RUNNING`; lint trùng slot và trùng `PORT_OFFSET`. Bỏ cấp slot tự động | Ba cái đầu rẻ và gỡ va chạm thật; cấp slot tự động đổi cách Master làm việc, để sau |
| 6. Chia đợt | Làm cả bốn đợt một lần | Các phần phụ thuộc nhau, kiểm chung một bộ test |

Thêm ngoài đề xuất:
- **Chat hai chiều qua Telegram** (`workflow/telegram.js`, `watch.sh` tự bật): chỉ nhận chat ID của Đại ca; `/agents` có nút chọn agent; `@coder-01 …` gửi thẳng (nhiều `@` chạy song song); trả lời vào tin kết quả là nói tiếp đúng agent; `/status`, `/new`, `/stop`, `/log`, `/repos`; báo "đang chạy", hiện "đang gõ…", gửi câu trả lời cuối. Master chế độ `manual` chạy bằng `CHAT_CMD`. Luật cho agent: `AGENTS.md` mục 10.
- Monitor: bộ lọc "Xem" theo luồng hay repo (nhớ lựa chọn, có `?scope=` để đánh dấu trang), nhãn repo ở bảng file; việc chờ Đại ca luôn hiện đủ dù đang lọc.

Kiểm: `node --test starter-kit-be/test/` 34/34 (10 test mới ở `test/home.test.js`: cài `--home`, `run.sh` đúng/sai repo, hook từng repo kể cả husky và push thật vào remote trần, `update-kit` không làm mất đa repo, lint, session theo repo, Master qua `CHAT_CMD`, `MAX_RUNNING`, monitor, bot Telegram với máy chủ Telegram giả). Thử thật: `watch.sh` chạy liên tục tự bật bot, Master trả lời qua Telegram, `watch.sh --stop` tắt cả bot, log không lộ token. Monitor xem thử chụp ảnh kiểm giao diện lọc.

### Ba vòng review sau khi làm (30/11/2026)

Mỗi vòng: các agent review theo nhiều góc (bảo mật, shell và tính chạy được trên máy khác, logic trạng thái, tài liệu so với code), mỗi phát hiện qua hai agent khác cố bác bỏ; chỉ sửa cái được xác nhận. Mỗi lỗi sửa đều có test hồi quy, đã kiểm test đỏ trên code cũ.

| Vòng | Xác nhận / phát hiện | Lỗi đáng kể đã sửa |
|---|---|---|
| 1 | 7 / 12 | `run.sh` chạy được trên repo gốc của Đại ca; session repo B dính session repo A khi CLI lỗi; bot nhận lệnh từ cả nhóm chat; dời nhà chung thì hook lặng lẽ bỏ lớp chặn MR |
| 2 | 12 / 22 | Bot tự bật với cấu hình cũ, đọc `.env` gốc (token bot của sản phẩm), nhiều dự án chung một bot thì lệnh chạy nhầm dự án; hook husky không chạy trong worktree; hook gộp tay bị ghi đè |
| 3 | 9 / 14 | Worktree mới của repo husky vẫn chưa chặn được push; hook trong `.githooks` của team hiện thành file lạ; symlink, CRLF, `--repo api/`; việc ở hai repo cùng lúc nạp nhầm phiên; bố cục bản thử (`UNIT_REPO` không có `repos.conf`) để repo con không có hook |
| 5 | 2 / 2 | Phiên dở đang sửa lỗi hay trả lời câu hỏi (nhãn `B-`, `D-`) không suy ra được repo; hook gộp tay trong repo con: không có hướng dẫn, và hook bản cũ chỉ thêm một dòng vẫn được báo đạt (nâng hook lên phiên bản 3) |
| 4 | 4 / 4 | Repo con ở bố cục bản thử không đọc `DELIVERY=mr` của repo gốc; khi chuyển sang nhà chung, lượt chỉ có lời nhắn làm mất phiên dở, phiên dở gắn nhầm repo; file thiếu `repo:` kéo việc của repo thật sang ô phiên `*` |

Bị bác (có lý do, giữ nguyên): giả danh Đại ca qua `--from` (agent vốn cùng mức tin cậy, không push được), `CHAT_CMD` cho agent manual không phải Master, thứ tự nạp file unit, `watch.sh` tìm gốc theo thư mục hiện tại.

Giới hạn còn lại (đã ghi ở README): worktree repo husky chưa chạy `run.sh` lần nào thì chỉ còn quyền của Claude Code chặn push; `watch.sh` phải chạy từ thư mục nhà chung.

Kiểm cuối: `node --test starter-kit-be/test/` **58/58**. Diễn tập chuyển bản thử trên bản sao (hai repo clone `--shared`, `workflow/` chép bỏ `.env`): `update-kit` → `hooks/install.sh` → `watch.sh --lint` sạch → `run.sh doctor` trên worktree đạt, trên repo gốc bị từ chối → session cũ của agent còn nguyên.

### Chuyển `~/Documents` (Đại ca tự chạy, đụng repo thật)

1. Tạo `~/Documents/workflow/repos.conf`, mỗi repo con đang dùng một dòng (ví dụ `<repo> develop merge feature/`; team không cho gộp thẳng thì `mr`).
2. Tạo `~/Documents/workflow/streams/<luồng>.conf` cho nhánh đang làm (ví dụ hai repo cùng `fix/...`).
3. `sh <kit>/update-kit.sh ~/Documents`, rồi trong `~/Documents`: `sh workflow/hooks/install.sh` và `sh workflow/watch.sh --lint`.
4. Chat Telegram (tuỳ chọn): thêm `TELEGRAM_CHAT=1` vào `workflow/.env`, chạy `sh workflow/watch.sh`.
5. Thư mục `~/Documents` không còn cần là repo git (nhà chung nhận ra nhờ `repos.conf`); giữ hay xoá `.git` rỗng ở đó đều được.
