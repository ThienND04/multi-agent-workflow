# Bộ script kiểm thử API (suite)

Kiểm thật unit `web-service` bằng file ca viết sẵn thay cho `curl` gõ tay. Ca viết một lần, lần sau (Coder tự kiểm, Tester kiểm lại, mở lại việc, tính năng sau chạm cùng module) chỉ chạy lại một lệnh và đọc dòng tổng kết: đỡ thời gian và token.

Lần đầu viết ca tốn hơn `curl` tay; lời từ lần chạy thứ hai. Việc một lần, không ai sửa lại module đó thì `curl` tay theo `DECISIONS.md` mục 3 vẫn được.

## Chạy

```
sh workflow/run.sh suite <worktree> <unit>                 # bộ chung của unit
sh workflow/run.sh suite <worktree> <unit> F-012           # bộ chung + ca của tính năng F-012
sh workflow/run.sh suite <worktree> <unit> F-012 A-03      # chỉ ca có chữ "A-03" (code, tiêu chí, nhóm hay tên ca)
```

- Cần slot và server đang chạy: `run.sh slot`, rồi `run.sh serve` ở nền (`DECISIONS.md` mục 3). Server chưa lên thì mã `2`.
- Chỉ gọi `http://127.0.0.1:<SLOT_PORT>`: đường dẫn trong ca phải bắt đầu bằng `/`, trình chạy chặn mọi URL khác.
- In ngắn: chỉ ca không đạt, bảng `tiêu chí | ca đạt/tổng | đạt`, dòng `passed= failed= setup_errors= skipped=`. Mã `0` đạt hết, `1` có ca trượt, `2` lỗi cấu hình.
- Ca chạy tuần tự (chung DB của slot).

## Chỗ đặt

| Thư mục | Là gì | Ai sửa |
|---|---|---|
| `workflow/suites/<unit>/_client.mjs` | Cách xác thực của unit (`basePath`, hàm `headers`) | Master (lần đầu, `master-first-run.md`), Đại ca duyệt |
| `workflow/suites/<unit>/<module>/*.mjs` | **Bộ chung**: hồi quy của các tính năng đã giao | Master, lúc giao hàng |
| `workflow/F-NNN-…/suite/<unit>/<module>/*.mjs` | **Ca của tính năng** đang làm | Tester (làn đủ), Coder (làn nhanh) |

Mọi file ở **thư mục gốc** (`<gốc>/workflow/…`), không ở worktree, như mọi file trong `workflow/` (`AGENTS.md` mục 4).

**Vì sao tách hai chỗ:** bộ chung không đi theo nhánh. Ca của hành vi mới để ở bộ chung ngay thì các nhánh khác chạy sẽ trượt oan. Nên ca mới hay ca sửa nằm ở thư mục tính năng tới khi Đại ca nói "đạt":
- ca có `code` **trùng** một ca của bộ chung thì **thay** ca đó khi chạy kèm `F-NNN` (luồng đổi thì viết lại ca cũ ở đây, đừng sửa thẳng bộ chung);
- giao hàng xong, Master chuyển ca của tính năng vào bộ chung (ca trùng `code` thì xoá ca cũ), rồi xoá `suite/` của tính năng.

File hay thư mục bắt đầu bằng `_` không phải file ca. Mẫu: `workflow/suites/_example/`.

## Viết ca

Mỗi file là một nhóm, `export default` một mảng ca:

```js
export default [
  {
    code: 'ORDERS-CREATE-01',   // duy nhất trong unit, giữ nguyên qua các tính năng: <MODULE>-<HÀNH-ĐỘNG>-<NN>
    criteria: 'A-01',           // tiêu chí trong SPEC.md (tuỳ chọn; có thì ra bảng theo tiêu chí)
    title: 'tạo đơn hợp lệ trả 201 và đọc lại đúng',
    async run(t) {
      const created = t.expectOk(await t.api.post('/orders', { name: t.uid('order'), quantity: 2 }));
      t.cleanup(() => t.api.delete(`/orders/${created.id}`));
      t.equal(created.quantity, 2, 'quantity');
    },
  },
];
```

Hàm có trong `t`:

| Hàm | Làm gì |
|---|---|
| `t.api.get(path, query)`, `post/put/patch(path, body)`, `delete(path, body?)` | Gọi server của slot, trả `{ status, body, data, raw, isOk, describe() }`. `data` là `body.data` |
| `t.api.call(method, path, { body, query, headers })` | Như trên, thêm header riêng cho một request |
| `t.api.withHeaders({ ... })` | Client khác header (tenant khác, quyền khác); giá trị `null` là bỏ header (không đăng nhập) |
| `t.expectOk(res)` | Phải 2xx, trả `data` |
| `t.expectStatus(res, 400, 422)` | Phải là một trong các mã |
| `t.equal(thực, mong, 'tên')`, `t.check(điều kiện, 'lời báo')` | So sánh (so sâu bằng JSON), kiểm tuỳ ý |
| `t.need(res, 'tạo dữ liệu thử')` | Dựng dữ liệu: không 2xx thì ca ra `SETUP` (lỗi dựng, không phải lỗi tính năng), trả `data` |
| `t.uid('nhãn')` | Tên duy nhất `AT-<run>-nhãn-<n>`, để ca không giẫm nhau và dễ dọn |
| `t.cleanup(async () => …)` | Dọn sau ca (thứ tự ngược); lỗi dọn chỉ cảnh báo |
| `t.parallel([() => …, () => …])` | Gọi cùng lúc (ca tranh chấp, cập nhật song song) |
| `t.skip('lý do')` | Bỏ ca khi môi trường slot không chạy được (ghi rõ lý do) |

Quy ước:
- **Mỗi ca tự dựng dữ liệu** bằng `t.uid` và tự dọn; không dựa vào ca khác hay dữ liệu có sẵn ngoài seed của slot.
- Mỗi tiêu chí có ít nhất một ca đúng và các ca biên của tiêu chí đó (400, 401/403, 404, 409, phân trang, giới hạn độ dài: `tester.md` mục 3).
- JavaScript thuần, không thư viện ngoài; kiểu lỏng theo luật unit (`AGENTS.md` mục 8): ghi JSDoc khi hàm phụ dùng chung.
- Không ghi khoá, token, tài khoản thật vào ca; chỉ dữ liệu thử của slot.
