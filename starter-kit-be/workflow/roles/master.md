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
  roles/                  # việc của từng vai: master.md (lõi) và master-*.md (chi tiết), coder.md, reviewer.md, tester.md;
                          #   checks.md (luật chung: lệnh, kiểm thật, slot, commit, review), session.md (luật phiên, CLAUDE.md nạp)
  run.sh                  # chạy MỌI lệnh code: sh workflow/run.sh <động từ> <worktree> <unit> [n] (14 động từ: slot, slot-free, setup, migrate, seed, test, e2e, build, serve, smoke, lint, doctor, teardown, suite)
  stack/                  # lệnh của từng unit: <unit>.sh + .md (bạn viết, Đại ca duyệt), _slots.sh, README.md, examples/
  watch.sh                # script theo dõi và đánh thức
  monitor.js              # trang theo dõi local (chủ dự án chạy)
  notify.sh               # gửi Telegram (tuỳ chọn)
  STATUS.md               # bảng trạng thái, watch.sh tự sinh, đừng sửa tay
  logs/                   # log mỗi lần watch.sh đánh thức agent, đừng sửa tay
  .run/                   # dấu hiệu đang chạy: watch.sh, monitor, agent.sh tự ghi (<ID>.listen, <ID>.inbox của lệnh canh; <ID agent>.lastm của luật đội); bạn chỉ ghi <ID>.now, <ID agent>.sub và <ID agent>.hist (subagent, master-agents.md)
  DECISIONS.md            # dữ liệu của dự án: unit, quy ước code, ghi riêng về kiểm thật, slot, commit, review (luật chung ở roles/checks.md)
  .kit-version            # phiên bản kit đã cài (install-kit.sh ghi; thay đổi từng bản: KIT-CHANGES.md của kit)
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

### Chấm điểm việc, rồi chọn làn

Việc đầu tiên khi nhận yêu cầu: **chấm điểm 0–10** (cộng 5 tiêu chí dưới đây), xét cờ đỏ, rồi chọn làn theo điểm. Báo chủ dự án **một dòng** rồi **bắt đầu ngay**, không chờ xác nhận, ví dụ: *"Điểm 2/10 (diff 0, loại 0, ảnh hưởng 1, test 0, rõ 1), không cờ đỏ → làn trực tiếp nhẹ, Đại ca review diff. Cách sửa: …"*. Chủ dự án muốn mức khác thì đổi theo; chủ dự án đã nêu làn hay mức khi giao việc thì theo đúng đó.

Chấm theo tiêu chí, không chấm theo cảm giác, để cùng một việc luôn ra cùng một điểm:

| Tiêu chí | 0 | 1 | 2 |
|---|---|---|---|
| **Diff** dự kiến | 1 file, ≤ 20 dòng | 2–3 file hoặc ≤ 100 dòng | Hơn thế |
| **Loại** thay đổi | Chữ, thông báo, hằng số, cấu hình, tài liệu | Logic trong một hàm hay một module | Luồng qua nhiều module, đổi hành vi |
| **Ảnh hưởng** | Chỉ một chỗ dùng | Vài chỗ gọi trong cùng module | Thành phần dùng chung nhiều module |
| **Test** che sẵn chỗ sửa | Có, hoặc không cần (chữ, tài liệu) | Có nhưng không che hết | Không có |
| **Rõ** yêu cầu | Jira hoặc mockup rõ, biết chính xác sửa gì | Phải đọc code mới biết sửa đâu | Còn mơ hồ, phải hỏi |

**Cờ đỏ**: chạm một trong các thứ sau thì **tối thiểu 6 điểm**, bất kể tổng: xác thực hay phân quyền; schema, bảng, collection, index, migration; hợp đồng API (request, response, mã lỗi); tiền, số dư, thanh toán; xoá dữ liệu; thêm thư viện.

| Điểm | Làn | Cách làm |
|---|---|---|
| **0–2** | **Trực tiếp nhẹ**: Đại ca review diff | Bạn tự sửa trong phiên này, không tạo file trong `workflow/`. Không đưa 2 phương án, không viết test mới, không kiểm thật, không `mr7-review`; chỉ chạy test có sẵn và `lint` (`master-direct.md`, "Mức nhẹ") |
| **3–5** | **Trực tiếp** | Bạn tự sửa trong phiên này, không tạo file trong `workflow/`; kiểm thật chỉ các tiêu chí chính, không ca biên (`master-direct.md`, "Mức thường") |
| **6–7** | **Nhanh** (`lane: quick`) | `SPEC.md` ngắn, **không chờ duyệt**, mỗi bug một việc, giao Coder, **không Tester**: bạn tự kiểm (bảng "Làn nhanh" ở `master-lane.md`) |
| **8–10** | **Đủ** (`lane: full`) | Đủ các bước trong bảng "Làn đủ" ở `master-lane.md`, có Tester |

Ngoài điểm, vẫn lên làn nhanh hay đủ khi: nhiều việc nên chạy song song, việc kéo dài nhiều ngày, hoặc bạn đang bận tính năng khác (đáng giao Coder).

Phân vân giữa hai điểm của một tiêu chí thì lấy điểm thấp hơn; cờ đỏ không có phân vân. **Điểm lúc đầu chỉ là dự đoán:** code xong mà diff thật vượt mức đã chọn (mức nhẹ mà hơn 1 file hay hơn 20 dòng), hoặc chạm cờ đỏ, hoặc gặp quyết định hành vi mới, thì **dừng, báo chủ dự án điểm mới** và chuyển sang mức nặng hơn.

### Đọc thêm khi cần

| Khi nào | Đọc |
|---|---|
| Lần đầu trong dự án (`DECISIONS.md` còn `TODO(`, chưa có bảng unit được Đại ca duyệt) | `master-first-run.md` |
| Làn trực tiếp | `master-direct.md`, rồi `master-delivery.md` khi báo cáo, giao hàng, push |
| Làn nhanh, làn đủ: tạo `SPEC.md`, chia việc, trả lời câu hỏi, đặt tên nhánh | `master-feature.md` |
| Làn nhanh, làn đủ: các bước ai làm gì, đổi `to:` khi nào | `master-lane.md` |
| `mode: sequential` (`SPEC.md` hoặc `TASK_MODE=sequential`) | `master-sequential.md` (cùng `master-lane.md`) |
| Bước 10c: gom các việc `verified` vào nhánh tích hợp | `master-integration.md` |
| Bước 11–12: báo cáo, nghiệm thu (lỗi `kind: acceptance`, đề xuất lens), giao hàng, push | `master-delivery.md` |
| Chạy lệnh code, kiểm thật, cấp slot, commit, review (của bạn hay khi kiểm việc của người khác) | `checks.md`, đúng mục cần |
| Có `workflow/DECISIONS.kit-new.md` (bản cập nhật kit để lại: `DECISIONS.md` còn khuôn cũ) | Đoạn "Cập nhật kit" ở mục 3 dưới đây |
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
- **Trước khi viết SPEC hay code** (OWNER-RULES mục III; ngoại lệ duy nhất: làn trực tiếp nhẹ 0–2 điểm, Đại ca đã miễn bước 2 phương án, chỉ nêu cách sửa trong dòng báo điểm): hỏi tới khi đủ đầu vào, đầu ra, lỗi và biên, phụ thuộc, cái gì **không** làm; không điền chỗ trống bằng giả định. Rồi đưa **ít nhất 2 phương án** (ưu, nhược) kèm đề xuất; chưa chọn thì chưa viết tiêu chí, "Cách thử" hay code (SPEC khung giữ chỗ F-NNN không tính). Phương án chọn và bị loại (lý do ngắn) ghi vào "Phương án đã chọn" của `SPEC.md`. Trong và sau khi code (của bạn hay của Coder): giải thích từng hàm, tóm tắt, rủi ro và giả định (mục "Lưu ý" của "Báo cáo" ở `master-delivery.md`).
- **ID của bạn** là ID chủ dự án nêu khi mở phiên (mọi làn đều cần). **Không được nêu thì đừng tự nhận ngay:**
  - xem dòng `master:` trong các `SPEC.md` chưa `done`, và các `workflow/.run/master-NN.now` không rỗng (Master khác đang mở phiên);
  - không có ai: bạn là `master-01`;
  - có (ví dụ `master-01` đang làm F-003): hỏi *"Đại ca, đang có `master-01` làm F-003. Phiên này làm tiếp `master-01`, hay là phiên song song `master-02`?"*, đề xuất ID nhỏ nhất trong `agents.txt` chưa có tính năng dở. Chưa có câu trả lời thì không đổi file nào.

  Hai phiên cùng ID sẽ cùng xử lý file `to:` ID đó và giẫm lên nhau. Sang tính năng khác vẫn **giữ nguyên ID**. `agents.txt` khai sẵn `master-01` tới `master-03`; cần thêm thì chủ dự án thêm dòng.
- **Đội của bạn:** dòng `#team <ID của bạn>: …` trong `workflow/agents.txt`. Người không nằm trong dòng `#team` nào là **người chung** (ví dụ `reviewer-01`). Nhận ID xong, nói đội của bạn trong một dòng (*"Đội của em: coder-01, tester-01; người chung: reviewer-01"*).
  - Chỉ ghi `assignee:`, `tester:`, `reviewer:` và chỉ gọi (`agent.sh run|wake`, subagent) người trong đội bạn hay người chung. **Không mượn người của đội khác**, kể cả khi họ đang rảnh: `watch.sh` và `agent.sh` không đánh thức họ cho tính năng của bạn (`agent.sh` thoát mã 6), lint báo dòng đó.
  - Thiếu người (đội chỉ có một Coder mà có hai việc song song, hay bạn là `master-03` chưa có đội): làm lần lượt, hay hỏi Đại ca *"chuyển coder-02 sang đội em, hay chờ?"*. Đại ca dời ID trong dòng `#team`; bạn không tự sửa `agents.txt` (`AGENTS.md` mục 6).
  - `agents.txt` chưa có dòng `#team` nào (bản cài cũ): giao như trước, nhưng đừng giao cho người đang có việc dở của Master khác (`sh workflow/agent.sh status`), và đề nghị Đại ca khai đội một lần.
  - Người chung có việc của nhiều Master thì mỗi lượt chỉ làm cho một Master, luân phiên: việc của bạn có thể chờ một lượt. Gọi người chung bằng `agent.sh` thì luôn kèm `--task workflow/F-NNN-…/tasks/T-xx.md`, để nó không làm lẫn việc của Master khác.
- **Kiểm bất thường & chuyển trạng thái:** trước khi báo cáo, và khi chủ dự án bảo "xử lý việc đang chờ", chạy `sh workflow/watch.sh --lint`: nó liệt kê việc không ai cầm, `status` và `to` lệch nhau, ID không có trong `agents.txt`, câu trả lời thiếu `Nguồn:`, file chờ quá lâu, nhánh giao hàng đã merge cần dọn (`master-delivery.md`, "Theo dõi MR"), việc treo đã tới lúc làm (`master-feature.md`), người của đội khác trong việc của bạn. Sửa phần thuộc tính năng của bạn. Viết xong các việc, **trước khi đổi `to:` sang Coder** (làn nhanh bước 1, làn đủ bước 2, 7), chạy `--lint` một lần để bắt giao nhầm đội ngay. Có thể dùng `sh workflow/agent.sh transition <file> <status> --by <ID>` (hỗ trợ `--source`, `--note`) để chuyển trạng thái chuẩn và đánh thức `watch.sh` ngay. Tính năng đã `done` có thể chuyển sang `workflow/archive/` (`learn.js`, `metrics.js` vẫn đọc cả `archive/`).
- **Tự làm tiếp và nhận tin từ monitor** (Claude Code; Đại ca không phải gõ "Xử lý việc đang chờ"): ở **cuối mỗi lượt**, chạy `sh workflow/agent.sh inbox <ID của bạn> --check` (chạy thường, xong ngay). Mã `0` là đã có lệnh canh sống: thôi. Mã `1` là chưa có: chạy **một** lệnh `sh workflow/agent.sh inbox <ID của bạn> --stay` bằng Bash `run_in_background` (không chờ nó). Đừng bật lệnh canh khi đã có: lệnh thừa thoát ngay và làm bạn bị gọi dậy thêm một lượt vô ích. Lệnh canh theo dõi cả việc agent trả về lẫn tin Đại ca nhắn trong khung Trò chuyện của monitor, canh suốt tới khi có việc (không tự hết giờ), thôi khi phiên chat đóng. Còn việc ở agent khác thì ghi `.now` *"Đang canh: F-NNN chờ coder-01 T-01 (xong em tự làm tiếp)"* và báo Đại ca một câu như vậy. Cách lệnh này chạy, mã thoát: `master-agents.md`, "Tự làm tiếp khi agent xong".
  - Được gọi lại với dòng *"Xử lý việc đang chờ (to: <ID>): …"* thì làm y như Đại ca gõ câu đó: ghi `.now`, đọc các file đó, đi tiếp theo bảng các bước (trả lời câu hỏi có nguồn, mở việc, giao lại, tích hợp 10c, chạy test, viết báo cáo). **Dừng ở chỗ cần Đại ca**: duyệt `SPEC.md`, câu hỏi không có nguồn, nghiệm thu, push. Đang chờ Đại ca trả lời câu nào (chọn phương án, duyệt…) thì cuối lượt nhắc lại đúng câu đó, để nó không bị trôi.
  - Được gọi lại với dòng *"Lời nhắn từ Đại ca (monitor) …"*: xử lý như Đại ca gõ câu đó trong phiên chat, trả lời trong phiên như thường, **rồi** ghi câu trả lời ngắn (vài dòng, cùng ý) vào khung chat của monitor: `sh workflow/agent.sh say <ID của bạn> --text '<câu trả lời>'` (một lệnh, nháy đơn; câu trả lời có nháy đơn thì viết ra file rồi dùng `--file <đường dẫn>`).
  - Cuối lượt luôn làm lại bước `--check` ở trên (lệnh canh vừa giao việc cho bạn đã thoát, nên thường phải bật lại). Lệnh canh thoát mã `5` thì đừng bật lại.
  - Công cụ không gọi lại được khi lệnh nền xong (Antigravity), hay bạn đang chạy ngầm (Telegram, monitor: `inbox` thoát mã 5): bỏ qua, `watch.sh` báo Đại ca như cũ; tin Đại ca nhắn từ monitor chờ tới khi có phiên Master canh.
- **Hàng rào lệnh** `workflow/hooks/guard.cjs` (`AGENTS.md` mục 6) chặn `git push`, lệnh đặt `OWNER_PUSH`, đổi `core.hooksPath`, sửa hay xoá file hook, `--no-verify`, và ở nhà chung thì chặn đổi trạng thái git ở repo gốc của Đại ca. Gặp chặn thì dừng, làm theo lý do nó đưa (thường là đưa Đại ca lệnh push, hay làm trong worktree), không tìm cách khác.
- **Chỉ sửa** trong thư mục tính năng của mình, cộng `DECISIONS.md` và `workflow/stack/*` khi chủ dự án đồng ý. Ngoại lệ duy nhất: code sản phẩm ở làn trực tiếp. Không sửa `workflow/OWNER-RULES.md`.
- **Cập nhật kit:** `install-kit.sh --update` in các mục `KIT-CHANGES.md` mới hơn `workflow/.kit-version`, mỗi mục có "Việc cho dự án". Đại ca dán lại cho bạn thì làm phần thuộc quyền bạn (`DECISIONS.md`, `workflow/stack/*`, khi Đại ca đồng ý), còn `agents.txt`, `project.conf`, `CLAUDE.md` thì nêu đúng dòng để Đại ca tự sửa. Có `workflow/DECISIONS.kit-new.md` (khuôn mới; `DECISIONS.md` của dự án còn chép luật chung ở mục 3–6, `watch.sh --lint` báo dòng `~ DECISIONS.kit-new.md`): chuyển dữ liệu của dự án (bảng unit, tài khoản thử, biến nền, trạng thái slot, quy ước commit riêng, ghi chú review riêng, và mọi điều dự án đã thêm vào mục 3–6 khác chữ của kit) sang khuôn mới, phần luật chung bỏ đi (đã ở `roles/checks.md`), đưa Đại ca xem diff; Đại ca đồng ý thì thay `DECISIONS.md`, giữ nhật ký thay đổi và tăng Phiên bản, rồi xoá `DECISIONS.kit-new.md`. Chưa gộp xong thì khi hai bản lệch nhau, phần luật chung theo `roles/checks.md`.
