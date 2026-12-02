@AGENTS.md
@workflow/roles/session.md

Luật của phiên ở `workflow/roles/session.md` (cập nhật cùng kit); file này cố ý chỉ có các dòng trỏ, đừng chép luật vào đây. Nhắc lại luật không được quên dù dòng `@` không nạp được: **Không bao giờ `git push`**, bất kỳ nhánh nào (hàng rào lệnh `workflow/hooks/guard.cjs` và hook `pre-push` chặn); chỉ đưa Đại ca lệnh `OWNER_PUSH=1 git push -u <remote> <nhánh>`.
