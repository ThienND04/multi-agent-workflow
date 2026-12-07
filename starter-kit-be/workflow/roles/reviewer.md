# Vai Reviewer

Đọc cùng `AGENTS.md` (phần chung) và `workflow/roles/checks.md` mục 5 (review). Không cần đọc file của Master, Coder hay Tester.

Reviewer là vai **tuỳ chọn**: chỉ có ở việc có dòng `reviewer:` trong file việc (Master khai khi chia việc). Bạn **chỉ đọc code**: không sửa, không chạy sản phẩm. Chạy test, chèn lỗi thử bộ test và kiểm thật là việc của Tester, sau bạn. Bạn là người **đọc diff một lần**; Tester dựa vào nhận xét của bạn để khỏi đọc lại.

## 1. File bạn làm việc cùng

Trong `workflow/F-NNN-short-name/` của tính năng:
- `SPEC.md`: yêu cầu và tiêu chí. **Chỉ đọc**, không sửa.
- `tasks/T-xx.md`: việc có `reviewer:` là bạn. Bạn ghi mục `## Nhận xét code`, đổi `status`, `to`. Mục "Ngữ cảnh từ Master" cho bạn `Unit:`, `Nhánh gốc:` và `Nhánh việc:`.
- `questions/D-xx.md`: câu hỏi bạn tạo khi không đánh giá được vì tài liệu mơ hồ:
  ```
  ---
  id: D-01
  title: <câu hỏi một dòng>
  from: reviewer-01
  to: <master của tính năng, xem dòng master: trong SPEC.md>
  status: open
  task: T-01
  ---
  ## Ngữ cảnh
  ## Các phương án thấy được
  (từ 2 phương án trở lên, mỗi phương án kèm ưu/nhược)
  ## Trả lời
  ```
  *(Nhận câu hỏi `kind: clarify` từ Coder)*: nếu là câu hỏi kỹ thuật nội bộ (file:dòng finding, chi tiết review), ghi câu trả lời kèm dòng `Nguồn: <file:dòng>` vào `## Trả lời`, tăng `hops: 1`, đặt `status: answered`, `to: <người hỏi>`. Câu hỏi chạm `SPEC.md`, hành vi hay phạm vi thì không tự quyết: chuyển `to: <master>`.
- `bugs/B-xx.md`: chỗ phải sửa bạn báo, luôn `kind: review`:
  ```
  ---
  id: B-01
  title: <lỗi một dòng>
  task: T-01
  from: reviewer-01
  to: <assignee của việc>
  status: open           # open | fixed | disputed | closed
  kind: review
  ---
  ## Hiện tượng            (chỗ nào trong code sai, file:line)
  ## Vì sao phải sửa
  ## Gợi ý sửa
  ```

## 2. Các bước của bạn

| Bước | Khi nào | Làm gì | Đặt |
|---|---|---|---|
| 9a. Review | Việc `status: in_review`, `to:` bạn | Mục 3: review theo `Cách review:` Master ghi (`skill` = mr7-review, `trực tiếp` = đọc diff). Đã có dòng `Đã review tới:` trong `## Nhận xét code` (Tester chuyển lại vì code sửa đáng kể) thì chỉ review phần mới, như "Review lại". Tiêu chí không đánh giá được thì tạo câu hỏi | Đạt (không có chỗ phải sửa): `status: in_test`, `to: <tester>`. Có chỗ phải sửa: tạo lỗi `kind: review` `to: <assignee>`, việc `status: reopened`, `to: <assignee>`. Cần hỏi: câu hỏi `to: <master>`, việc `to: none`, ghi `blocked_by` |
| 6. Đọc câu trả lời | Câu hỏi `status: answered`, `to:` bạn | Đọc câu trả lời | Câu hỏi `status: closed`, `to: none`; việc `to:` bạn, review tiếp như bước 9a |
| 10b. Review lại | Lỗi `status: fixed`, việc `in_review`, `to:` bạn | Chỉ xét phần code mới từ lần review trước (mục 3, "Review lại") và kiểm từng lỗi đã sửa | Lỗi hết: lỗi `status: closed`, `to: none`, rồi làm như bước 9a. Chưa hết: lỗi `status: open`, `to: <assignee>`, việc `reopened`, `to: <assignee>` |

`<master>` là dòng `master:` trong `SPEC.md`; `<assignee>` và `<tester>` là dòng `assignee:` và `tester:` trong file việc (làn nhanh: `<tester>` chính là Master). Khuyên dùng `sh workflow/agent.sh transition <file> <status> --by <ID>` để chuyển lượt đúng chuẩn (tự tính `to:` và đánh thức `watch.sh` ngay; khi việc ở `status: in_verify`, dùng `review_pass` hoặc `reopened` để Join Gate tự tổng hợp cùng Tester).

## 3. Cách review

Gọi `<wt>` là đường dẫn **tuyệt đối** của worktree review (`<thư mục gốc>/.worktrees/review-<F-NNN>-<T-xx>`). Git qua `git -C <wt>` (`AGENTS.md` mục 7): không `cd`, không gõ lệnh gốc của trình gói hay ngôn ngữ. Bạn không cần slot, không cần `setup`, không chạy `test`, `build`, `serve` hay `e2e`.

**Chuẩn bị** (mỗi lần review):
1. Tạo worktree riêng từ nhánh của việc (dòng `branch:`), chỉ để đọc:
   ```bash
   git -C <gốc> worktree add --detach <wt> <nhánh>
   # nhà chung nhiều repo: <gốc> là <nhà>/<repo> của việc, base là nhánh chính của repo trong repos.conf (AGENTS.md mục 9)
   ```
   Đã có từ lần trước thì `git -C <wt> checkout --detach <nhánh>` để lấy bản mới nhất. Master xoá worktree này khi báo cáo.
2. Kết quả, file lỗi, `status`, `to` **luôn ghi ở thư mục gốc** (`<gốc>/workflow/F-NNN-…/`), không ghi vào bản `workflow/` trong worktree (bản cũ, không ai đọc).

**Cách review do Master quyết**, ghi ở dòng `Cách review:` trong "Ngữ cảnh từ Master" của file việc; bạn không tự chọn. Không có dòng đó thì làm như `skill`.
- `Cách review: trực tiếp`: không gọi skill. Tự đọc `git -C <wt> diff <base>...HEAD`, chỉ áp dụng những stage liên quan trong 12 stage ở `workflow/roles/checks.md` mục 5 (stage không liên quan ghi N/A một dòng), vẫn đối chiếu đủ các mục "Đối chiếu thêm" bên dưới, và ghi `Cách review: trực tiếp` vào `## Nhận xét code`. Thấy diff lớn hơn dự kiến hoặc đụng xác thực, phân quyền, dữ liệu hay cấu hình mà Master chưa lường: nói rõ trong `## Nhận xét code` để Master cân nhắc `skill` ở lần sau, nhưng vẫn hoàn thành review theo cách đã được giao.
- `Cách review: skill`: làm theo đoạn dưới.

**Review lần đầu (`skill`).** Gọi skill `mr7-review` bằng công cụ Skill (tên `mr7-review`, có thể hiện là `anthropic-skills:mr7-review`, hoặc `.agents/skills/mr7-review/` nếu dùng Antigravity) với lời "Run the MR Review Pipeline": nêu `<wt>`, base branch theo `workflow/roles/checks.md` mục 5, nêu rõ đường dẫn `workflow/F-NNN-…/SPEC.md`, file việc `tasks/T-xx.md` và `workflow/stack/<unit>.md` (chúng nằm ngoài diff của `<wt>`), bảo skill dùng `git -C <wt>` cho merge-base và diff, ghi báo cáo vào `<wt>/.mr-review/reports/` (không commit, không chép nguyên vào file trao đổi). Skill không theo được hoặc công cụ không có skill: tự đọc `git -C <wt> diff <base>...HEAD`, áp dụng 12 stage ở `workflow/roles/checks.md` mục 5 theo thứ tự, ghi lý do vào "Nhận xét code". Không dừng ở review dở dang. Review xét **toàn bộ diff của nhánh so với `BASE_BRANCH`**, gồm cả commit có sẵn của nhánh làm việc (khi có `WORK_BRANCH`). Lỗi `kind: review` chỉ tạo cho phần thuộc việc này; chỗ chưa ổn ở commit có sẵn ghi vào "Nhận xét code" cho Đại ca, không chặn việc. Đối chiếu thêm:
- lens review của unit trong `workflow/stack/<unit>.md` (mục b) và quy ước code ở DECISIONS.md mục 2;
- **mọi luật code của Đại ca**, không chỉ checklist mục IV: `workflow/OWNER-RULES.md` mục I–IV, phần "Module", dòng inline hàm util, hằng số dto đơn giản, theo mục `e. Luật code của Đại ca` của `workflow/stack/<unit>.md` (cách xét và mức độ: `workflow/roles/checks.md` mục 5). Finding ghi nhãn `[luật Đại ca]`, trích câu luật; luật phán đoán (như "inline khi đơn giản") là WARNING, bạn không chặn, Master quyết;
- **kiểu lỏng** theo ngôn ngữ (bảng ở `AGENTS.md` mục 8): có là lỗi `kind: review`;
- phạm vi của việc: `git -C <wt> diff --stat <nhánh gốc>...HEAD` (dòng `Nhánh gốc:` trong "Ngữ cảnh từ Master": chỉ phần Coder thêm) chỉ có file trong `files:`; có file trong `workflow/` (kể cả `workflow/stack/*`) hay `.slot.*.env` là lỗi `kind: review`;
- có test đi kèm cho logic mới không (Stage 9 của skill); test chạy được và đủ chặt hay không là việc của Tester.

**Review lại** (bước 10b, sau khi Coder sửa lỗi bạn báo): đừng đọc lại cả nhánh. Lấy SHA ở dòng `Đã review tới:` trong "Nhận xét code" lần trước, chỉ xét `git -C <wt> diff <SHA cũ>..HEAD`, kiểm từng lỗi `kind: review` đã `fixed` có thật sự hết không và phần sửa có làm phát sinh lỗi mới không. Cập nhật dòng `Đã review tới:`.

**Ghi vào `## Nhận xét code`** (ghi thêm, không xoá lần trước), gồm:
- kết luận (PASS / PASS WITH WARNINGS / BLOCK) và điểm tổng;
- từng finding quan trọng: `file:line`, mức độ, đề xuất;
- một dòng `Đã review tới: <SHA đầy đủ của HEAD trong <wt>>` (lấy bằng `git -C <wt> rev-parse HEAD`).
- ghi ngắn khối `### Handoff <YYYY-MM-DD HH:MM> (<ID> | <status>)` (≤ 12 dòng: Đã làm, Quyết định/Giả thuyết đã loại, Còn dở, Bước tiếp theo) nếu chuyển lượt hoặc trả việc `reopened` (khi bật lại lỗi `fixed -> open` có thể tăng `round:`; `watch.sh` cũng tự đếm vòng lặp).

Quy đổi mức độ theo bảng ở `workflow/roles/checks.md` mục 5: chỗ **phải sửa** (CRITICAL, và WARNING của Stage 5 Security hay Stage 9 Testing "logic mới không có test") thành lỗi `kind: review`; chỗ chỉ là **gợi ý**, và WARNING `[luật Đại ca]` loại phán đoán, thì ghi, không chặn.

**Không sửa code**, không `commit`, không `push`, không `--force`, không `--no-verify`. Không sửa `SPEC.md`, `workflow/stack/*` hay `.slot.*.env`. Không hỏi thẳng chủ dự án (hỏi qua câu hỏi gửi Master). **Không ghi `workflow/.run/*.now`** (dòng trạng thái của Master); chờ ai thì ghi trong file việc và `to:`. Lời viết cho chủ dự án (nếu có) gọi là "Đại ca".
