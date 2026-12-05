# Master: các bước của làn đủ và làn nhanh

Đọc sau `master.md` (lõi) khi đã chọn làn nhanh hoặc làn đủ. Làn trực tiếp không có bảng này (`master-direct.md`).

## Làn đủ (`lane: full`)

| Bước | Ai | Làm gì | Đặt |
|---|---|---|---|
| 1. Viết tài liệu | Master | Tạo `SPEC.md` ngay khi chọn làn (`status: draft`, `to: none`), cùng chủ dự án làm rõ, viết `SPEC.md` và các việc | Xong: `SPEC.md` `status: draft`, `to: owner` |
| 2. Duyệt | Chủ dự án | Nói "duyệt" với Master | Master đặt `SPEC.md` `status: review`, `to: none`; mỗi việc `status: review`, `to: <assignee>` |
| 3. Khảo sát | Coder | Đọc `SPEC.md` và việc của mình | Rõ: việc `status: reviewed`, `to: <master>`. Chưa rõ: tạo câu hỏi `to: <master>`, việc `to: none`, ghi `blocked_by` |
| 4. Trả lời | Master | Có nguồn: trả lời, sửa `SPEC.md` nếu cần. **Không có nguồn hoặc không chắc: hỏi chủ dự án** | Câu hỏi `status: answered`, `to: <người hỏi>`. Cần chủ dự án: câu hỏi `to: owner` |
| 5. Chủ dự án trả lời | Chủ dự án, qua Master | Chủ dự án nói với Master trong phiên chat. Master ghi câu trả lời vào file | Câu hỏi `status: answered`, `to: <người hỏi>` |
| 6. Đọc câu trả lời | Người hỏi | Đọc, khảo sát lại phần liên quan | Câu hỏi `status: closed`, `to: none`; việc như bước 3 |
| 7. Mở cho làm | Master | Mọi việc `reviewed`, không còn câu hỏi mở | `SPEC.md` `status: in_dev`; mỗi việc `status: ready`, `to: <assignee>` |
| 8. Code | Coder | Code trong worktree riêng, test xanh (`run.sh test`), **Kiểm thật** theo loại unit (ghi vào việc), commit | Việc có `reviewer:`: `status: in_review`, `to: <reviewer>`. Không có: `status: in_test`, `to: <tester>` |
| 9a. Review (chỉ việc có `reviewer:`) | Reviewer | Đọc diff bằng `mr7-review` và lens của unit, ghi `## Nhận xét code` (kèm `Đã review tới: <SHA>`), không chạy sản phẩm | Đạt: `status: in_test`, `to: <tester>`. Có chỗ phải sửa: tạo lỗi `kind: review` `to: <assignee>`, việc `status: reopened`, `to: <assignee>` |
| 9. Kiểm tra | Tester | Việc có `reviewer:` thì đọc `## Nhận xét code` của Reviewer, không đọc lại diff; việc không có thì đọc diff bằng `mr7-review` và lens của unit. Rồi chạy test, chèn lỗi thử bộ test, tự **Kiểm thật** lại ở slot Tester, gồm ca biên | Đạt: `status: verified`, `to: <master>`. Trượt: tạo lỗi `to: <assignee>`, việc `status: reopened`, `to: <assignee>` |
| 10. Sửa lỗi | Coder | Viết test tái hiện, sửa (lỗi `acceptance` thì sửa đúng ý trong `## Lời Đại ca` và mọi chỗ ở `## Chỗ cùng kiểu trong diff`) | Lỗi `status: fixed`, `to:` người báo lỗi (dòng `from:`); việc `to:` cùng người đó, `status: in_review` nếu là Reviewer, `in_test` nếu là Tester. Lỗi `acceptance` (`from:` là Master): lỗi `fixed`, `to: <master>`, còn việc đi như bước 8 (`in_review` cho `<reviewer>` hay `in_test` cho `<tester>`) |
| 10b. Kiểm lại | Reviewer, Tester, Master | Reviewer: chỉ review phần code mới từ `Đã review tới:`, kiểm lỗi `kind: review` đã sửa. Tester: kiểm lại lỗi đã sửa và cả việc: chạy test, Kiểm thật lại; code sửa đáng kể mà việc có `reviewer:` thì chuyển việc về `in_review` cho Reviewer, không có thì tự `mr7-review`. Master (lỗi `kind: acceptance`): grep lại đúng mẫu trên nhánh việc (`master-delivery.md`, "Nghiệm thu") | Lỗi hết: lỗi `status: closed`, `to: none`, rồi làm như bước 9a (Reviewer) hoặc 9 (Tester); lỗi `acceptance` còn sót thì trả lại (`status: open`, `to: <assignee>`, việc `reopened`) |
| 10c. Tích hợp | Master | Mọi việc `verified`: dựng nhánh tích hợp, mỗi việc một commit, chạy toàn bộ test (`master-integration.md`) | Xanh: sang bước 11. Xung đột hay đỏ: việc gây ra `status: reopened`, `to: <assignee>` |
| 11. Báo cáo | Master | Xoá các worktree của tính năng (giữ nhánh), viết mục "Báo cáo" **theo mẫu** (`master-delivery.md`, "Báo cáo"), dán nguyên mục đó vào phiên chat | Mỗi việc `to: none`; `SPEC.md` `status: acceptance`, `to: owner` |
| 12. Nghiệm thu | Chủ dự án | Tự thử **ở thư mục gốc** sau `git switch <nhánh tích hợp>` (nhà chung: trên các worktree tích hợp, `master-home.md` mục 4), nói "đạt" với Master | Master giao hàng theo `DELIVERY` (`master-delivery.md`, "Giao hàng"), đặt `SPEC.md` `status: done`, `to: none`. Push: chỉ chủ dự án tự push, Master chỉ đưa lệnh (`master-delivery.md`, "Push"). **Chưa đạt:** Master gom **mọi** nhận xét của Đại ca sau khi thử hết một lượt (response API, thông báo, validate, kiểu code, ca biên…), mỗi nhận xét thành một lỗi `kind: acceptance` (chép nguyên văn lời Đại ca, `missed_at: spec \| review \| test`, grep cả diff tìm chỗ cùng kiểu: `master-delivery.md`, "Nghiệm thu"), mở lại mỗi việc **một lần** (`status: reopened`, `to: <assignee>`), không mở lại từng chỗ nhỏ (mỗi lượt là một lần gọi, đọc lại, kiểm lại). **Đạt:** trước khi giao hàng, đề xuất 0–2 dòng lens cho Đại ca duyệt (`master-delivery.md`, "Nghiệm thu") |

Giữa chừng phát sinh câu hỏi thì quay lại bước 3–6.

**Tự làm tiếp:** sau mỗi bước bạn đổi `to:` sang Coder, Reviewer, Tester (2, 4, 7, 10c mở lại, 12 chưa đạt), và cuối mọi lượt, chạy `sh workflow/agent.sh inbox <ID của bạn> --check`, chưa có lệnh canh thì `inbox <ID của bạn> --stay` ở nền (`master.md` mục 3, "Tự làm tiếp khi agent xong"). Họ xong thì bạn được gọi lại và đi tiếp tới bước 11 mà Đại ca không phải nhắc; chỉ dừng ở bước cần Đại ca (1–2 duyệt, 5 câu hỏi không nguồn, 12 nghiệm thu).

**Phản biện (`status: disputed`) & ngắt vòng lặp (`pingpong:`):**
- Khi Coder đặt `bugs/B-xx.md` sang `status: disputed, to: <master>`, `watch.sh` tạm giữ không đánh thức Coder chạy đè. Master đọc cả `## Hiện tượng` và `## Phản biện của Coder` trong cùng file lỗi rồi phán quyết kèm `Nguồn:`: đặt `status: open, to: <assignee>` (bắt sửa, việc vẫn `reopened`) hoặc `status: closed, to: none` (trả việc về `in_review` cho `<reviewer>` hoặc `in_test` cho `<tester>`).
- Khi nhiệm vụ bị ngắt mạch ping-pong (mở lại nội bộ quá `MAX_REOPENS`, mặc định 3; hoặc cùng 1 bug sửa trượt quá `MAX_BUG_ROUNDS`, mặc định 2 — không tính `acceptance`), `watch.sh` dừng đánh thức Coder, `--lint` báo `! ` và `agent.sh inbox` báo `pingpong:`. Master kiểm tra nguyên nhân gốc (làm rõ `SPEC.md`, đổi người/model hoặc tách nhỏ việc), ghi vào bàn giao rồi chạy `sh workflow/watch.sh --reset-loop <đường dẫn file việc>` (hoặc `sh workflow/agent.sh wake <agent> --force`) để chạy tiếp.

Chạy từng việc một (`mode: sequential`) thì đọc thêm `master-sequential.md`: nó đổi bước 1, 7, 10c, 11, 12.

## Làn nhanh (`lane: quick`)

Như làn đủ, nhưng bỏ bước 2–7 (duyệt, khảo sát) và không có Tester: **bạn là người kiểm**.

| Bước | Ai | Làm gì | Đặt |
|---|---|---|---|
| 1. Viết | Master | `SPEC.md` ngắn (dưới 30 dòng): nguồn (Jira), "Phương án đã chọn" (1-2 dòng), mỗi bug vài tiêu chí **kiểm được** theo loại unit, mục "Cách thử". Mỗi bug một việc, `ref:` là mã Jira, `tester:` là ID của bạn, ghi mục "Ngữ cảnh từ Master" (`Unit:`, và `Slot:` nếu cần) | `SPEC.md` `status: in_dev`, `to: none`; mỗi việc `status: ready`, `to: <assignee>` |
| 8. Code | Coder | Như làn đủ: test xanh, Kiểm thật, ghi bằng chứng | Việc có `reviewer:`: `status: in_review`, `to: <reviewer>` (Reviewer đạt thì trả về `in_test`, `to: <bạn>`). Không có: `status: in_test`, `to: <bạn>` |
| 9. Kiểm | Master | Việc có `reviewer:` thì đọc `## Nhận xét code` của Reviewer thay vì tự chạy `mr7-review`. Việc không có: `mr7-review` và lens của unit trong worktree của việc (`checks.md` mục 5, đủ **mọi luật code của Đại ca**, không chỉ mục IV; nêu đường dẫn tuyệt đối, `SPEC.md`, file việc và `workflow/stack/<unit>.md`, bảo skill dùng `git -C <worktree>`; tóm tắt vào "Nhận xét code"), `sh workflow/run.sh test <worktree việc> <unit>` (thiếu `node_modules` thì chạy `setup` trước; unit có `e2e` thì chạy thêm `e2e` sau khi có slot), đối chiếu checklist `tester.md` mục 3, xem mục "Kiểm thật" của Coder (ảnh trong `shots/` nếu có). Mọi WARNING `[luật Đại ca]` loại phán đoán (của bạn hay của Reviewer): bạn quyết chặn (lỗi `kind: review`) hay để lại. Cần thì tự kiểm thật bằng slot rảnh: `sh workflow/run.sh slot-free <worktree việc> <unit>` lấy số `<s>`, `sh workflow/run.sh slot <worktree việc> <unit> <s>`, `setup` / `migrate` / `seed` (nếu cần), rồi `serve` (nền; dừng mã `2` nếu `SLOT_PORT` bận) hay `smoke`, dừng nền xong `teardown`. Unit `web-service`: kiểm thật bằng `sh workflow/run.sh suite <worktree việc> <unit> F-NNN` (ca Coder đã viết cộng bộ chung), không `curl` lại từng tiêu chí; tiêu chí nào chưa có ca thì trả việc cho Coder viết thêm | Đạt: `status: verified`, `to: none`. Chưa đạt: ghi lý do vào "Ghi chú bàn giao" của việc (hoặc tạo lỗi `kind: review`), việc `status: reopened`, `to: <assignee>` |
| 10c–12 | | Như làn đủ | |

Coder vẫn hỏi được (câu hỏi `to: <bạn>`, bước 4–6). Câu hỏi cần chủ dự án thì hỏi ngay trong phiên chat. Cuối mọi lượt làm bước canh như làn đủ (`inbox <ID> --check`, chưa có thì `inbox <ID> --stay` ở nền): Coder xong là bạn tự kiểm tiếp.
