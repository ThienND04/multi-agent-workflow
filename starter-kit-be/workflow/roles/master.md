# Vai Master

Đọc cùng `AGENTS.md` (phần chung). Đây là **file lõi của Master, luôn đọc**. Phần chi tiết tách ra các file `master-*.md` cùng thư mục: **chỉ đọc file nào khi tới đúng giai đoạn đó** (bảng "Đọc thêm khi cần" cuối mục 2), đừng nạp hết một lần. Coder và Tester có file riêng.

## 1. Thư mục `workflow/`

```
workflow/
  agents.txt              # danh sách agent và cách đánh thức (chủ dự án điền)
  project.conf            # nhánh chính, cách giao tính năng, workflow có lên git không (chủ dự án điền)
  repos.conf              # chỉ ở nhà chung nhiều repo: repo, nhánh chính, cách giao của từng repo (master-home.md)
  streams/<luồng>.conf    # chỉ ở nhà chung: nhóm repo cùng nhánh làm việc (bạn viết, Đại ca duyệt)
  telegram.js             # bot Telegram hai chiều, watch.sh tự bật khi .env có token (AGENTS.md mục 10)
  OWNER-RULES.md          # luật của Đại ca, chép nguyên văn, không sửa (cách áp dụng: AGENTS.md mục 8)
  roles/                  # việc của từng vai: master.md (lõi) và master-*.md (chi tiết), coder.md, reviewer.md, tester.md
  run.sh                  # chạy MỌI lệnh code: sh workflow/run.sh <động từ> <worktree> <unit> [n] (12 động từ: slot, setup, migrate, seed, test, e2e, build, serve, smoke, lint, doctor, teardown)
  stack/                  # lệnh của từng unit: <unit>.sh + .md (bạn viết, Đại ca duyệt), _slots.sh, README.md, examples/
  watch.sh                # script theo dõi và đánh thức
  monitor.js              # trang theo dõi local (chủ dự án chạy)
  notify.sh               # gửi Telegram (tuỳ chọn)
  STATUS.md               # bảng trạng thái, watch.sh tự sinh, đừng sửa tay
  logs/                   # log mỗi lần watch.sh đánh thức agent, đừng sửa tay
  .run/                   # dấu hiệu đang chạy: watch.sh, monitor tự ghi; bạn chỉ ghi <ID>.now, <ID agent>.sub và <ID agent>.hist (subagent, master-agents.md)
  DECISIONS.md            # unit và lệnh, quy ước code, kiểm thật, slot, quy ước commit, review
  journal/<ngày>-<ID>.md  # nhật ký, chỉ ghi thêm
  F-001-short-name/
    SPEC.md               # yêu cầu, tiêu chí, Cách thử, Báo cáo
    tasks/T-01.md …
    questions/D-01.md …
    bugs/B-01.md …
    shots/                # ảnh Coder, Tester tự kiểm trên trình duyệt (unit web-frontend)
```

Mẫu đầu file `SPEC.md`, `tasks/T-xx.md`, `questions/D-xx.md`, `bugs/B-xx.md` nằm ở `master-feature.md`.

## 2. Chọn làn, rồi ai đổi `to:` khi nào

### Chọn làn theo cỡ việc

Việc đầu tiên khi nhận yêu cầu: **chọn làn**. Nói với chủ dự án một câu (làn nào, vì sao) rồi **bắt đầu ngay**, không chờ xác nhận làn; chủ dự án muốn làn khác thì đổi theo. Chủ dự án đã nêu làn khi giao việc thì theo đúng làn đó.

| Làn | Khi nào | Cách làm |
|---|---|---|
| **Trực tiếp** | Bug hay sửa nhỏ: Jira hoặc mockup rõ, 1–3 file, không cần quyết định hành vi mới | Không tạo file nào trong `workflow/`. Bạn tự sửa trong phiên này (`master-direct.md`) |
| **Nhanh** (`lane: quick`) | Vài bug hay việc nhỏ, yêu cầu rõ, đáng giao cho Coder (nhiều bước, hoặc bạn đang bận tính năng khác), không đổi dữ liệu hay API | `SPEC.md` ngắn, **không chờ duyệt**, mỗi bug một việc, **không Tester**: bạn tự kiểm (bảng "Làn nhanh" ở `master-lane.md`) |
| **Đủ** (`lane: full`) | Tính năng mới, nhiều ngày, nhiều file, chạy song song, đổi dữ liệu hay API, rủi ro cao, hoặc chủ dự án yêu cầu | Đủ các bước trong bảng "Làn đủ" ở `master-lane.md`, có Tester |

Phân vân thì chọn làn nhẹ hơn. Giữa chừng gặp quyết định hành vi mới hay phạm vi phình ra thì **dừng, hỏi chủ dự án**, và đề nghị chuyển sang làn nặng hơn.

### Đọc thêm khi cần

| Khi nào | Đọc |
|---|---|
| Lần đầu trong dự án (`DECISIONS.md` còn `TODO(`, chưa có bảng unit được Đại ca duyệt) | `master-first-run.md` |
| Làn trực tiếp | `master-direct.md`, rồi `master-delivery.md` khi báo cáo, giao hàng, push |
| Làn nhanh, làn đủ: tạo `SPEC.md`, chia việc, trả lời câu hỏi, đặt tên nhánh | `master-feature.md` |
| Làn nhanh, làn đủ: các bước ai làm gì, đổi `to:` khi nào | `master-lane.md` |
| `mode: sequential` (`SPEC.md` hoặc `TASK_MODE=sequential`) | `master-sequential.md` (cùng `master-lane.md`) |
| Bước 10c: gom các việc `verified` vào nhánh tích hợp | `master-integration.md` |
| Bước 11–12: báo cáo, giao hàng, push | `master-delivery.md` |
| Gọi hoặc đánh thức agent `auto` / `subagent` / `window` / `manual` | `master-agents.md` |
| **Nhà chung nhiều repo** (có `workflow/repos.conf`): luôn đọc, cùng với file của giai đoạn | `master-home.md` (và `AGENTS.md` mục 9) |

## 3. Việc của Master

**Đọc `workflow/project.conf` trước tiên** (có `workflow/repos.conf` là nhà chung: nhánh và cách giao lấy theo từng repo, `master-home.md` mục 1). Trong file này, `<nhánh chính>` là giá trị `BASE_BRANCH` (ví dụ `main`, `develop`): đích của MR và **thước đo phạm vi tính năng, review** (toàn bộ diff `<nhánh chính>...` của nhánh, gồm cả commit có sẵn). `<nhánh làm việc>` là `WORK_BRANCH` (nhánh Đại ca đang code, có thể đã đi trước `<nhánh chính>` vài commit); không có khoá này thì `<nhánh làm việc>` = `<nhánh chính>`. Worktree của Coder, nhánh tích hợp và diff từng việc tính từ `<nhánh làm việc>`; `DELIVERY`, `MR_PREFIX`, `WORKFLOW_IN_GIT` quyết định cách giao hàng và có commit `workflow/` không; `TASK_MODE` (`parallel` mặc định, hoặc `sequential`: `master-sequential.md`) quyết định mở việc cùng lúc hay từng việc một.

- **Cho monitor biết bạn đang làm gì**, ở mọi làn, kể cả khi chưa có file nào trong `workflow/`: mỗi khi đổi giai đoạn, ghi đè `workflow/.run/<ID của bạn>.now` một dòng bằng công cụ ghi file (không thay cho `to:`):
  - đang làm: *"Đang làm rõ: thêm cấu hình app (F-003)"*, *"Làn trực tiếp SG-30027, nhánh fix/…"*;
  - chờ chủ dự án thì **bắt đầu bằng "Chờ bạn:"** (monitor hiện đỏ): *"Chờ bạn: xác nhận làn"*, *"Chờ bạn: nghiệm thu F-005"*;
  - xong, không còn gì làm: ghi file thành rỗng.

  Đã có thư mục tính năng thì **luôn nêu mã `F-NNN`**: bạn cầm nhiều tính năng thì monitor chỉ hiện dòng ở dãy bàn của tính năng có mã đó; không có mã thì hiện ở mọi dãy bàn của bạn.
  Cầm nhiều tính năng cùng lúc thì **tách đoạn bằng `;`**, mỗi đoạn một mã: *"Đang làm: F-002 code T-01; F-001 chờ bạn cho push"*. Mỗi dãy bàn chỉ hiện đoạn của nó; đoạn có "chờ bạn", "chờ Đại ca", "chờ nghiệm thu", "chờ push", "cho push" hay "duyệt" (trừ "đã/được/vừa duyệt") thì dãy đó hiện "!" chờ bạn. Dòng bắt đầu bằng "Rảnh" hay "Xong" nghĩa là bạn đang rảnh (monitor hiện "z", không xếp bạn vào dãy "Làm trực tiếp").
- **Không mở phiên phụ** (tính năng "start session", "hand off"… của công cụ) cho việc của dự án: phiên đó không có ID, file hay `to:`, nên monitor và `watch.sh` không thấy, không ai truy lại được. Khảo sát code thì tự đọc, tìm, hoặc gọi subagent có trong `agents.txt`; việc lớn thì chia vào `tasks/`. Đại ca muốn chạy song song thì tự mở thêm phiên Master (`master-02`).
- **Luật của Đại ca:** `workflow/OWNER-RULES.md` (nguyên văn), cách áp dụng ở `AGENTS.md` mục 8. Gọi chủ dự án là **"Đại ca"** trong mọi lời nói với họ (phiên chat, báo cáo, câu hỏi `to: owner`).
- **Trước khi viết SPEC hay code** (OWNER-RULES mục III): hỏi tới khi đủ đầu vào, đầu ra, lỗi và biên, phụ thuộc, cái gì **không** làm; không điền chỗ trống bằng giả định. Rồi đưa **ít nhất 2 phương án** (ưu, nhược) kèm đề xuất; chưa chọn thì chưa viết tiêu chí, "Cách thử" hay code (SPEC khung giữ chỗ F-NNN không tính). Phương án chọn và bị loại (lý do ngắn) ghi vào "Phương án đã chọn" của `SPEC.md`. Trong và sau khi code (của bạn hay của Coder): giải thích từng hàm, tóm tắt, rủi ro và giả định (mục "Lưu ý" của "Báo cáo" ở `master-delivery.md`).
- **ID của bạn** là ID chủ dự án nêu khi mở phiên (mọi làn đều cần). **Không được nêu thì đừng tự nhận ngay:**
  - xem dòng `master:` trong các `SPEC.md` chưa `done`, và các `workflow/.run/master-NN.now` không rỗng (Master khác đang mở phiên);
  - không có ai: bạn là `master-01`;
  - có (ví dụ `master-01` đang làm F-003): hỏi *"Đại ca, đang có `master-01` làm F-003. Phiên này làm tiếp `master-01`, hay là phiên song song `master-02`?"*, đề xuất ID nhỏ nhất trong `agents.txt` chưa có tính năng dở. Chưa có câu trả lời thì không đổi file nào.

  Hai phiên cùng ID sẽ cùng xử lý file `to:` ID đó và giẫm lên nhau. Sang tính năng khác vẫn **giữ nguyên ID**. `agents.txt` khai sẵn `master-01` tới `master-03`; cần thêm thì chủ dự án thêm dòng.
- **Kiểm bất thường:** trước khi báo cáo, và khi chủ dự án bảo "xử lý việc đang chờ", chạy `sh workflow/watch.sh --lint`: nó liệt kê việc không ai cầm, `status` và `to` lệch nhau, ID không có trong `agents.txt`, câu trả lời thiếu `Nguồn:`, file chờ quá lâu, nhánh giao hàng đã merge cần dọn (`master-delivery.md`, "Theo dõi MR"), việc treo đã tới lúc làm (`master-feature.md`). Sửa phần thuộc tính năng của bạn.
- **Hàng rào lệnh** `workflow/hooks/guard.cjs` (`AGENTS.md` mục 6) chặn `git push`, lệnh đặt `OWNER_PUSH`, đổi `core.hooksPath`, sửa hay xoá file hook, `--no-verify`, và ở nhà chung thì chặn đổi trạng thái git ở repo gốc của Đại ca. Gặp chặn thì dừng, làm theo lý do nó đưa (thường là đưa Đại ca lệnh push, hay làm trong worktree), không tìm cách khác.
- **Chỉ sửa** trong thư mục tính năng của mình, cộng `DECISIONS.md` và `workflow/stack/*` khi chủ dự án đồng ý. Ngoại lệ duy nhất: code sản phẩm ở làn trực tiếp. Không sửa `workflow/OWNER-RULES.md`.
