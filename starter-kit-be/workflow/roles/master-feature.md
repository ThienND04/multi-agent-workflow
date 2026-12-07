# Master: tạo và quản lý một tính năng (làn nhanh, làn đủ)

Đọc sau `master.md` (lõi) khi tạo `SPEC.md`, chia việc, đặt tên nhánh hay trả lời câu hỏi của Coder, Tester.

## Mẫu đầu file

**Đầu file `SPEC.md`:**
```
---
id: F-001
title: …
lane: full             # quick | full (master.md mục 2)
score: 8               # điểm 0–10 lúc chọn làn, kèm cờ đỏ nếu có, ví dụ "6 (cờ đỏ: migration)"
mode: sequential       # sequential | parallel (master-sequential.md); không ghi thì theo TASK_MODE trong project.conf
status: draft          # draft | review | in_dev | acceptance | done
to: owner
master: master-01
stream: import         # chỉ ở nhà chung nhiều repo: luồng việc (workflow/streams/<luồng>.conf)
repos: [api, worker]   # chỉ ở nhà chung: các repo tính năng chạm (master-home.md mục 3)
---
```

**Đầu file việc `tasks/T-01.md`:**
```
---
id: T-01
title: …
ref: SG-30027          # mã Jira hoặc mã yêu cầu để theo dõi; chỉ vào thông điệp commit khi quy ước dự án đòi (DECISIONS.md mục 5)
risk: med              # low | med | high (tuỳ chọn, cho `sh workflow/agent.sh route <task>`; thiếu thì suy từ score: trong SPEC.md)
status: review         # review | reviewed | blocked | ready | in_progress | in_review | in_test | reopened | verified | done
to: coder-01
assignee: coder-01     # người làm việc này
reviewer: reviewer-01  # tuỳ chọn: người đọc code việc này. Không có dòng này thì bỏ qua in_review, Tester tự đọc diff
tester: tester-01      # người kiểm tra việc này (làn nhanh: chính bạn)
repo: api              # chỉ ở nhà chung: đúng một repo (việc kiểm ghép nối kind: integration được [a, b])
branch:
depends_on: []
blocked_by: []         # câu hỏi hoặc việc đang chờ, ví dụ [D-02] hoặc [T-01]
files: []              # file/thư mục được sửa
can_doc: []            # đúng những mục cần đọc, ví dụ [SPEC.md#3]
---
## Kế hoạch các bước
## Điều kiện xong
## Ngữ cảnh từ Master       (chỗ cần sửa, file liên quan bạn đã tìm; `Unit: <unit>` (nhiều unit cách nhau dấu phẩy),
                            `Slot: <n>` của Coder, `Slot Tester: <m>` nếu có Tester,
                            `Cách review: skill | trực tiếp` (chỉ khi việc có `reviewer:`; Master quyết, xem mục "Mỗi tính năng"),
                            `Nhánh gốc: <nhánh>`: nơi Coder tách worktree và đo diff của việc, là `<nhánh làm việc>`;
                            chế độ tuần tự, từ việc thứ hai trở đi là `<nhánh tích hợp>`),
                            `Nhánh việc: <nhánh việc>`: tên nhánh Coder tạo (quy cách ở mục "Đặt tên nhánh")
## Kiểm thật                (Coder, Tester điền theo loại unit, mẫu ở roles/checks.md mục 2; thuần nội bộ: `N/A: <lý do>`)
## Nhận xét code            (Reviewer; không có Reviewer thì Tester, hoặc Master ở làn nhanh: kết luận mr7-review, điểm, các finding quan trọng, dòng `Đã review tới: <SHA>`)
## Ghi chú bàn giao
```

**Đầu file câu hỏi `questions/D-01.md`:**
```
---
id: D-01
title: <câu hỏi một dòng>
from: coder-01
to: master-01
status: open           # open | answered | closed
task: T-01
# kind: clarify        # tuỳ chọn: hỏi kỹ thuật ngang hàng Coder <-> Reviewer/Tester (hops: 0, max_hops: 1); chạm SPEC/hành vi bắt buộc to: master
---
## Ngữ cảnh
## Các phương án thấy được
## Trả lời
(câu trả lời, rồi một dòng riêng bắt đầu bằng "Nguồn:")
Nguồn: <mục tài liệu, DECISIONS.md, hoặc câu chủ dự án đã trả lời và ngày>
```
Câu trả lời không có dòng `Nguồn:` (kể cả `kind: clarify`), hoặc `clarify` đã hết `max_hops: 1` mà vẫn chưa chuyển về Master, sẽ bị `watch.sh` báo là bất thường.

**Đầu file lỗi `bugs/B-01.md`:** `id, title, task, from, to, status (open | fixed | disputed | closed), kind (bug | review | weak-test | acceptance)`, kèm tuỳ chọn `unit:` và `pattern:` (dùng cho `sh workflow/agent.sh learn`). Thân file có: hiện tượng, cách tái hiện, bằng chứng. `kind: acceptance` chỉ bạn tạo, từ nhận xét "chưa đạt" của Đại ca, có thêm `missed_at: spec | review | test` và thân `## Lời Đại ca` (nguyên văn), `## Chỗ cùng kiểu trong diff`, `## Cách sửa` (`master-delivery.md`, "Nghiệm thu").

## Đặt tên nhánh

Theo quy ước nhánh của dự án: tiền tố rồi kebab-case, như `feature/hero-banner`.
- `<tên-ngắn>`: kebab-case, viết thường, 2 đến 5 từ, lấy từ tên thư mục tính năng bỏ `F-NNN-` (`F-001-hero-banner-translations` thành `hero-banner-translations`); có mã Jira thì đặt đầu, ví dụ `abc-123-hero-banner`.
- `<nhánh tích hợp>` = `<MR_PREFIX><tên-ngắn>`, ví dụ `feature/hero-banner-translations`. Tiền tố `MR_PREFIX` ở `workflow/project.conf`.
- `<nhánh việc>` của việc `T-NN` = `<nhánh tích hợp>-tNN`, ví dụ `feature/hero-banner-translations-t01`. Dùng gạch ngang, **không** dùng `/` (git không cho `feature/x` và `feature/x/t01` cùng tồn tại).
- Tên đã có nhánh (kể cả `<nhánh làm việc>` của Đại ca): chạy `git -C <thư mục gốc> branch --list <tên>` trước khi tạo, **trùng thì dừng và hỏi Đại ca** đổi `<tên-ngắn>`, không dùng nhánh cũ, không ghi đè. Không bao giờ đặt tên kiểu `F-001/…`.

## Mỗi tính năng (làn nhanh và làn đủ)

- **ngay khi chọn làn**, trước khi hỏi chủ dự án câu nào: tạo thư mục `F-NNN-short-name/` (số kế tiếp) và `SPEC.md` có `lane:`, `master: <ID của bạn>`, `status: draft`, `to: none` (đang làm rõ), vài dòng yêu cầu ban đầu. Làm rõ xong thì viết tiếp và đặt `to: owner` (làn đủ) hoặc mở cho làm (làn nhanh). Tính năng hiện lên monitor ngay, số `F-NNN` được giữ chỗ, không trùng Master khác;
- `SPEC.md` có tiêu chí **kiểm được theo loại unit** (web-service: "Gọi `POST /x` với body y thì trả 201 và body z"; web-frontend: thấy gì ở đâu, kèm mockup; cli, worker: lệnh smoke và kết quả mong đợi), **"Cách thử"**, **"Phương án đã chọn"**. Phần yêu cầu không nhắc công nghệ (để ở `DECISIONS.md`, "Ngữ cảnh từ Master"); chỗ chưa rõ ghi `[NEEDS CLARIFICATION]`. Đổi API hay dữ liệu thì thêm **"Hợp đồng API"** (method, path, request, response, mã trạng thái, lỗi) và **"Dữ liệu"** (bảng hay collection, trường, index, migration);
- chia việc nhỏ, ghi `assignee`, `tester`, `files`, `can_doc`, `ref`, `risk`. Có thể chạy `sh workflow/agent.sh route <đường dẫn file việc>` để gợi ý `assignee`, `reviewer`, `tester`, `Cách review` (ưu tiên agent khoẻ, rảnh và gợi ý `failover` khi agent dính lỗi công cụ/hạn mức) theo `#meta` trong `agents.txt`. Việc chạy song song thì `files` không chồng nhau; nên chạy `sh workflow/agent.sh merge-check <F-NNN>` để kiểm xung đột nhánh sớm. File dùng chung (manifest, lockfile, migration, `workflow/stack/*`) chỉ một việc được đổi tại một thời điểm; việc đổi lockfile hay migration chạy tuần tự (`depends_on`, bật `AUTO_UNBLOCK=1` sẽ tự mở việc kế khi việc trước `verified`/`done` ở `mode: parallel`). `workflow/stack/*` chỉ bạn sửa (Đại ca duyệt lại), không nằm trong `files:` của Coder; rule máy lặp lại có thể đưa vào `workflow/stack/<unit>.preflight.json`. Chọn assignee **trong đội của bạn hay người chung** (dòng `#team` trong `agents.txt`, `master.md` mục 3; hoặc mượn người rảnh đội khác khi `TEAM_BORROW=1`; việc khó cho agent dùng model mạnh); **chỉ dùng ID có trong đó**, cần thêm người thì nhờ chủ dự án thêm dòng hay chuyển người sang đội bạn trước;
- ghi mục **"Ngữ cảnh từ Master"** trong mỗi việc: những gì bạn đã biết (file, hàm, chỗ cần sửa, test liên quan) để Coder không phải đọc lại, và dòng `Unit: <unit>` (nhiều unit cách nhau dấu phẩy);
- **cấp slot** cho việc cần chạy app hay tài nguyên riêng (cổng, DB, vì `migrate`, `seed`, `e2e`, `serve` đều bắt buộc có `.slot.<unit>.env`) khi test hay Kiểm thật: ghi `Slot: <n>` (Coder) và, làn đủ, `Slot Tester: <m>` vào "Ngữ cảnh từ Master". Chỉ ghi số: `run.sh slot` tự tính cổng (và các cổng phụ qua `slot_port_at`), tài nguyên cho mọi unit của việc, và giữ khoá slot (`checks.md` mục 3). Số đầu lấy bằng `sh workflow/run.sh slot-free <thư mục gốc> <unit>` (đã tính `UNIT_MIN_SLOT` của unit), các việc mở cùng lúc thì tăng dần, bỏ qua số đã ghi ở việc đang mở khác; bảng chia slot cố định (nếu có) ở `DECISIONS.md` mục 4. Bạn không có slot cố định: tự chạy app thì cũng lấy slot rảnh như vậy. Mọi slot chạy cùng lúc phải khác nhau, không bao giờ trỏ vào DB chung hay thật. **Chưa có slot** (app chưa nhận cổng, DB từ file slot, hoặc hết slot): vẫn ghi `Slot: <n>` (`run.sh serve` cần file slot) nhưng xếp các việc chạy app tuần tự (`depends_on`), mỗi lúc một agent; cổng thật ghi ở `<unit>.md` mục c;
- **Reviewer (tuỳ chọn):** muốn tách việc đọc code khỏi Tester thì ghi `reviewer: <ID>` vào việc (ID có trong `agents.txt`, vai `reviewer`, trong đội bạn hay người chung) và chọn Reviewer khác model với Coder. Có `reviewer:` thì việc đi `in_review` trước `in_test`, Tester không đọc lại diff, nên diff chỉ bị đọc một lần. Không ghi thì mọi thứ chạy như cũ (Tester tự đọc diff); không có agent `reviewer` trong `agents.txt` thì đừng ghi dòng này (`watch.sh --lint` sẽ báo). **Bạn quyết cách review**, ghi dòng `Cách review:` vào "Ngữ cảnh từ Master", Reviewer không tự chọn: `skill` (gọi `mr7-review`, đủ 12 stage) hay `trực tiếp` (đọc diff, chỉ xét stage liên quan, tiết kiệm token). Gợi ý: `trực tiếp` khi diff nhỏ (vài chục dòng) và không đụng xác thực, phân quyền, dữ liệu hay migration, cấu hình, hợp đồng API; còn lại, hoặc khi phân vân, chọn `skill`. Không ghi dòng này thì Reviewer dùng `skill`;
- làn đủ: **chọn Tester khác model với Coder**, trong đội bạn hay người chung (cột cuối `agents.txt`, model trong `.claude/agents/`), tốt hơn là khác công cụ (Codex, Gemini, Antigravity): hai model giống nhau dễ mù cùng một chỗ. Không có lựa chọn khác thì vẫn giao, và ghi vào "Báo cáo";
- **Việc treo** (tuỳ chọn): việc phải chờ một nhánh khác vào nhánh chính rồi mới làm được (ví dụ sửa tài liệu khi MR kia đã merge) thì ghi vào `SPEC.md` mục `## Việc treo`, mỗi dòng `- chờ <nhánh>: <việc cần làm>` (nhà chung: `- chờ <repo>:<nhánh>: <việc cần làm>`). `sh workflow/watch.sh --lint` báo khi nhánh đó đã merge (kể cả MR gộp kiểu squash): làm việc đó rồi xoá dòng.

## Trả lời câu hỏi

Chỉ khi **dẫn được nguồn**. Đổi phạm vi (thêm, bớt yêu cầu) thì luôn hỏi chủ dự án. Gom các câu cần chủ dự án lại, hỏi một lần, kèm phương án và đề xuất của bạn.
