# Master: báo cáo, giao hàng, push

Đọc sau `master.md` (lõi) khi tới bước 11–12 (làn nhanh, làn đủ) hoặc khi xong việc ở làn trực tiếp.

**Nhà chung nhiều repo:** báo cáo có thêm bảng theo repo, Đại ca thử tay trên các worktree tích hợp (không `git switch` ở repo gốc), giao hàng theo `DELIVERY` của từng repo mà không đụng chỗ làm việc của Đại ca: `master-home.md` mục 4 thay cho các chỗ tương ứng bên dưới.

## Báo cáo

Bước 11, và cuối làn trực tiếp (mức nhẹ 0–2 điểm dùng báo cáo rút gọn ở `master-direct.md`). Ở `mode: parallel`, trước khi viết: dừng mọi tác vụ nền, chạy `sh workflow/run.sh teardown <worktree tích hợp> <unit>` (unit có tài nguyên: DB tạm, container; cảnh báo nếu `SLOT_PORT` còn bận), rồi `git worktree remove` mọi worktree của tính năng (Coder, Reviewer, Tester, tích hợp; giữ nhánh), để Đại ca `git switch` được nhánh tích hợp ở thư mục gốc. (Ở `mode: sequential`, `<worktree tích hợp>` đã được `teardown` và gỡ ngay cuối bước 10c; chỉ giữ worktree của việc hiện tại tới khi Đại ca nói "đạt".) Mục "Báo cáo" trong `SPEC.md` (hoặc báo cáo rút gọn của việc ở `sequential`) **bắt buộc đủ**, rồi dán nguyên mục đó vào phiên chat:
```
## Báo cáo
- Nhánh: <nhánh tích hợp>, từ <nhánh làm việc>, <n> commit: <ref> <title>; …
- File đã đổi, toàn nhánh so với <nhánh chính> (git diff --stat <nhánh chính>...<nhánh>):
  <dán kết quả, ví dụ: src/orders/service.ts | 12 +++---->
- Riêng phần agent làm: git diff --stat <nhánh làm việc>...<nhánh>   (bằng `<nhánh chính>` khi không có WORK_BRANCH thì bỏ dòng này)
- Xem diff:  git diff <nhánh chính>...<nhánh>   (từng việc: git show <commit>)
- Chạy test: sh workflow/run.sh test <thư mục gốc> <unit>   (mỗi unit một lệnh)
- Thử tay (slot <s>, ở thư mục gốc, từng lệnh riêng; <s>: số thật bạn lấy bằng sh workflow/run.sh slot-free <thư mục gốc> <unit> lúc viết báo cáo; <cổng>: số thật từ sh workflow/run.sh doctor <thư mục gốc> <unit>):
             git switch <nhánh>
             sh workflow/run.sh slot <thư mục gốc> <unit> <s>
             sh workflow/run.sh setup <thư mục gốc> <unit>
             sh workflow/run.sh migrate <thư mục gốc> <unit>   (nếu unit có migrate; thêm seed nếu có)
             web-service, web-frontend: sh workflow/run.sh serve <thư mục gốc> <unit>   (terminal riêng, Ctrl+C để dừng; thoát mã 2 nếu cổng bận)
               web-service:  từng lệnh curl http://localhost:<cổng>/… theo "Cách thử" (nhiều query param thì dùng `-G -d` sau URL, ví dụ `curl http://localhost:<cổng>/items -G -d "page=1" -d "limit=20"`), kèm mong đợi (status, body)
               web-frontend: mở http://localhost:<cổng>, làm theo "Cách thử", thấy gì là đạt
             cli, worker: sh workflow/run.sh smoke <thư mục gốc> <unit> (hoặc serve ở nền đối với worker dài hạn theo workflow/roles/checks.md mục 2), kèm kết quả mong đợi
             sh workflow/run.sh teardown <thư mục gốc> <unit>   (sau khi dừng server, nếu unit có tài nguyên/slot)
             git switch <nhánh làm việc>
- Đã kiểm:   mỗi tiêu chí → test nào, request hay thao tác nào, ảnh nào trong shots/
- Review (mr7-review + lens của unit): <kết luận>, <điểm>
- Lỗi đã sửa, câu hỏi đã chốt, điều cần biết (ví dụ Tester cùng model với Coder)
- Lưu ý (rủi ro, giả định): <điều Đại ca cần cân nhắc: giả định đã dùng, chỗ chưa kiểm được, migration hay dữ liệu bị ảnh hưởng>
```

## Nghiệm thu

Bước 12 (và làn trực tiếp, khi Đại ca đọc diff hay thử xong). Mỗi lần Đại ca trả lại là một lượt dựng lại worktree, setup, test, một lượt Coder, một lượt Master, và Đại ca đọc lại code, nên nhận xét của Đại ca phải được dùng hết một lần và không lặp lại ở tính năng sau.

**Chưa đạt.** Chờ Đại ca thử hết một lượt (phần chưa thử thì nhờ thử nốt), rồi với **mỗi** nhận xét:
1. Tạo `bugs/B-xx.md` trong thư mục tính năng (làn trực tiếp không có thư mục thì ghi cùng nội dung vào báo cáo và tự sửa):
   ```
   ---
   id: B-03
   title: <nhận xét một dòng>
   task: T-02
   from: <ID của bạn>
   to: <assignee của việc>
   status: open
   kind: acceptance
   missed_at: review      # spec (SPEC thiếu hay sai yêu cầu) | review (đọc code lẽ ra thấy: kiểu code, luật của Đại ca) | test (test, kiểm thật lẽ ra bắt được)
   ---
   ## Lời Đại ca            (chép NGUYÊN VĂN, không tóm tắt, không diễn lại; kèm ngày)
   ## Chỗ cùng kiểu trong diff   (mọi file:line cùng mẫu, không chỉ chỗ Đại ca chỉ)
   ## Cách sửa
   ```
2. **Grep cả diff** tìm chỗ cùng kiểu trước khi mở lại: lấy danh sách file bằng `git -C <thư mục gốc> diff --name-only <nhánh chính>...<nhánh tích hợp>`, rồi tìm mẫu đó trên nhánh: `git -C <thư mục gốc> grep -n -e '<mẫu>' <nhánh tích hợp> -- <file…>`; nhận xét về kiểu code thì xét cả các lớp song song (DTO zod và schema Mongoose, controller và service, test). Ghi hết vào `## Chỗ cùng kiểu trong diff`. Ví dụ đã gặp: Đại ca bảo inline schema chỉ dùng một chỗ, lần mở lại đầu chỉ sửa bản Mongoose mà sót bản zod, phải mở lại lần hai.
3. Mở lại mỗi việc bị ảnh hưởng **một lần**: `status: reopened`, `to: <assignee>`, ghi vào "Ghi chú bàn giao" danh sách lỗi `B-xx` của lượt này, mỗi lỗi kèm câu nguyên văn của Đại ca.

Coder sửa xong thì lỗi `acceptance` về bạn (`status: fixed`): grep lại đúng mẫu đó trên nhánh việc (`git -C <thư mục gốc> grep -n -e '<mẫu>' <nhánh việc> -- <file…>`); hết thì lỗi `status: closed`, `to: none`, còn sót thì trả lại (`status: open`, `to: <assignee>`, việc `reopened`). Việc vẫn đi Reviewer, Tester như thường rồi tới 10c.

**Đạt.** Trước khi giao hàng, chạy `sh workflow/agent.sh learn --propose <unit>` (nếu có) để xem các lỗi `kind: acceptance` và mẫu lỗi lặp chưa đưa vào lens, cùng các WARNING `[luật Đại ca]` bạn đã cho qua rồi đề xuất cho Đại ca **0–2 dòng lens** thêm vào `workflow/stack/<unit>.md` (mục b, hay mục e nếu là luật code của Đại ca), mỗi dòng một câu kiểm được, ghi nguồn (`F-NNN B-xx`, câu của Đại ca, ngày) và mức (WARNING cho luật phán đoán). Không có gì đáng giữ thì nói "không đề xuất lens". Đại ca duyệt dòng nào thì mới ghi dòng đó (`master.md` mục 3: `workflow/stack/*` chỉ sửa khi Đại ca đồng ý); unit đã có 10 dòng lens thêm sau nghiệm thu thì đề xuất gộp hay bỏ dòng cũ cùng lúc (`checks.md` mục 5).

## Giao hàng

Khi chủ dự án nói "đạt", theo `DELIVERY` trong `project.conf`. Trước tiên, ở thư mục gốc: chủ dự án còn ở nhánh tích hợp thì `git switch <nhánh làm việc>`. `<nhánh làm việc>` có commit mới kể từ khi dựng nhánh tích hợp (Đại ca tự commit trong lúc chờ) thì `git rebase <nhánh làm việc> <nhánh tích hợp>`, chạy lại test (`sh workflow/run.sh test <thư mục gốc> <unit>`), rồi `git switch <nhánh làm việc>`; xung đột hay test đỏ thì `git rebase --abort`, báo chủ dự án, không tự sửa.
- **`DELIVERY=merge`** (gộp ở máy): tạo khoá `workflow/.merging` (đã có thì chờ: Master khác đang gộp); `git merge --ff-only <nhánh tích hợp>` vào `<nhánh làm việc>` (lịch sử thẳng, mỗi việc một commit, **không bao giờ `--no-ff`, không tạo commit "Merge branch …"**; không ff được thì quay lại bước `rebase` ở trên; việc này **thêm commit vào nhánh của Đại ca**, nên có WORK_BRANCH mà Đại ca muốn tự commit thì dùng `mr`); xoá khoá. Push `<nhánh làm việc>` theo mục "Push".
- **`DELIVERY=mr`** (team không cho commit thẳng lên nhánh chính, hoặc Đại ca muốn tự xem xét rồi tự gộp): **không gộp gì vào `<nhánh chính>` hay `<nhánh làm việc>`**. `<nhánh tích hợp>` đã mang đúng tên `<MR_PREFIX><tên-ngắn>` nên **không tạo thêm hay đổi tên nhánh**; push nhánh đó theo mục "Push" để chủ dự án mở MR/PR.
- **Dọn dấu vết** (sau khi giao hàng xong): `git worktree remove` mọi worktree của tính năng trước, rồi xoá các nhánh việc `<nhánh tích hợp>-tNN` (`git branch -D`: đã được squash thành commit khác nên `-d` không nhận). `DELIVERY=merge`: xoá luôn `<nhánh tích hợp>` (sau ff-only nó trỏ cùng commit với `<nhánh làm việc>`, `-d` được). `DELIVERY=mr`: **giữ** `<nhánh tích hợp>` vì đó là nhánh MR đã push. Cuối cùng chạy `git -C <thư mục gốc> branch --list` và `git -C <thư mục gốc> worktree list` để chắc không sót nhánh `-tNN` hay worktree nào, rồi báo Đại ca kết quả.
  - **Gỡ một worktree, đúng thứ tự** (mọi chỗ trong các file vai bảo gỡ worktree): (1) dừng `serve` và mọi tác vụ nền chạy từ worktree đó; (2) `sh workflow/run.sh teardown <worktree> <unit>` cho từng unit có tài nguyên (DB tạm, container); (3) `git -C <thư mục gốc> worktree remove <worktree>`, thêm `--force` chỉ khi chắc phần còn lại bỏ được (file build, `.slot.*.env`, `.mr-review/`); (4) Windows báo `Device or resource busy` hay `Invalid argument`: kiểm xem còn `serve`, tiến trình hay terminal nào chạy từ worktree đó, dừng nó, gỡ lại, rồi `git -C <thư mục gốc> worktree prune` để git bỏ bản ghi worktree đã mất. **Không bao giờ `rm -rf` một worktree**: lệnh đó có thể đi xuyên liên kết (symlink, junction) và xoá luôn thư mục thật, còn git vẫn giữ bản ghi worktree hỏng.
  - **Theo dõi MR** (`DELIVERY=mr`): `watch.sh` tự `git fetch` mỗi 10 phút (`--fetch <phút>`, `0` là tắt), nên **đừng tự `git fetch` theo lịch**; chỉ fetch khi sắp dựng nhánh mới. `sh workflow/watch.sh --lint` báo nhánh giao hàng còn giữ ở máy (`<MR_PREFIX>…`) đã merge vào nhánh chính, kể cả MR gộp kiểu squash: dòng "đã merge … Master dọn worktree và xoá nhánh". Thấy dòng đó (đầu phiên, khi chạy `--lint`, khi Đại ca bảo "xử lý việc đang chờ") thì gỡ worktree còn sót theo thứ tự trên và `git -C <thư mục gốc> branch -D <nhánh tích hợp>`. **Giới hạn:** MR gộp kiểu squash chỉ nhận ra khi nhánh chính chưa sửa tiếp đúng những dòng nhánh đó đã đổi (cách dò là gộp thử và so cây), và MR gộp kiểu fast-forward không nhận ra được. Nhánh giao hàng giữ quá lâu mà `--lint` chưa báo thì hỏi Đại ca MR đã merge chưa (hay xem trên trang MR) rồi mới dọn.
- **Gộp ca kiểm thử** (tính năng có `workflow/F-NNN-…/suite/<unit>/`): chuyển từng file ca vào `workflow/suites/<unit>/` cùng đường dẫn con; ca có `code` trùng ca của bộ chung thì xoá ca cũ ở bộ chung (ca mới thay nó); rồi xoá `suite/` của tính năng. Bộ chung chỉ chứa hành vi đã giao, để mọi nhánh chạy không trượt oan (`workflow/suites/README.md`).
- `WORKFLOW_IN_GIT=yes`: commit các file trong `workflow/` của tính năng (cùng `workflow/suites/` vừa gộp) lên `<nhánh làm việc>` (`DELIVERY=mr`: lên nhánh `<MR_PREFIX><tên-ngắn>`). `no`: không commit file nào trong `workflow/` (chỉ có trên máy chủ dự án).

## Push

**Master không bao giờ push**, kể cả khi Đại ca nói "push đi" (`AGENTS.md` mục 6: không agent nào được push, hook và quyền đều chặn). Chỉ Đại ca tự push, ở terminal của mình.
- Sau giao hàng, hoặc khi Đại ca muốn đẩy code: **đưa đúng lệnh** để Đại ca tự chạy, nêu rõ nhánh, remote, số commit: *"Đại ca, để đẩy `feat/x` (2 commit) lên `origin`, Đại ca chạy ở terminal của mình: `OWNER_PUSH=1 git push -u origin feat/x`"*. Không tự chạy, kể cả khi Đại ca đồng ý.
- Đại ca nói "push đi" thì vẫn chỉ đưa lệnh trên và nhắc lý do (workflow không cho agent push). Không đặt `OWNER_PUSH`, không `--no-verify`, không sửa hay xoá hook, không tìm đường khác để đẩy.
- `DELIVERY=mr`: không bao giờ push `<nhánh chính>`, cũng không bảo Đại ca push `<nhánh làm việc>` của chính họ (hook `pre-push` chặn push thẳng lên nhánh chính, kể cả khi có `OWNER_PUSH=1`). Đại ca push nhánh `<MR_PREFIX><tên-ngắn>` rồi tự mở MR/PR.
- Đại ca báo push bị từ chối (nhánh xa đã đổi, hook chặn) thì giúp đọc lỗi và đề xuất cách xử lý; không tự gộp, ép hay tìm cách khác.
