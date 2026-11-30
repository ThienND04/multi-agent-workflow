# Luồng việc (chỉ dùng ở nhà chung nhiều repo)

Một luồng việc là một nhóm repo cùng nhánh làm việc, dùng qua nhiều tính năng (ví dụ "import": hai repo cùng làm trên `fix/import-errors`). Mỗi luồng một file `workflow/streams/<luồng>.conf`; tên luồng: chữ thường, số, gạch ngang.

```
# repo (tên trong repos.conf)   nhánh làm việc (để trống = nhánh chính của repo)
api-service                     fix/import-errors
import-worker                   fix/import-errors
```

- Master viết file luồng khi Đại ca nêu repo và nhánh trong phiên chat, rồi đưa Đại ca duyệt. Agent khác chỉ đọc.
- `SPEC.md` ghi `stream: <luồng>` và `repos: [...]` (một phần các repo của luồng). `Nhánh gốc:` của mỗi việc là nhánh làm việc của repo đó trong luồng.
- `sh workflow/watch.sh --lint` báo repo không có trong `repos.conf`, SPEC trỏ tới luồng không có file.
- Monitor và `STATUS.md` nhóm tính năng theo luồng.
