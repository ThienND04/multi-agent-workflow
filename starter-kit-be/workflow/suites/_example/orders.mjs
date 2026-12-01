// Mẫu một file ca: mỗi file là một nhóm (tên file), export default một mảng ca.
// Mỗi ca: code (duy nhất trong unit, giữ nguyên qua các tính năng), criteria (tiêu chí A-xx của SPEC, nếu có),
// title (một dòng, nói hành vi), run(t) (tự dựng dữ liệu, tự đăng ký dọn). Hàm của t: workflow/suites/README.md.

export default [
  {
    code: 'ORDERS-CREATE-01',
    criteria: 'A-01',
    title: 'tạo đơn hợp lệ trả 201 và đọc lại đúng',
    async run(t) {
      const created = t.expectOk(await t.api.post('/orders', { name: t.uid('order'), quantity: 2 }));
      t.cleanup(() => t.api.delete(`/orders/${created.id}`));
      const fetched = t.expectOk(await t.api.get(`/orders/${created.id}`));
      t.equal(fetched.quantity, 2, 'quantity');
    },
  },
  {
    code: 'ORDERS-CREATE-02',
    criteria: 'A-01',
    title: 'số lượng âm trả 400',
    async run(t) {
      t.expectStatus(await t.api.post('/orders', { name: t.uid('order'), quantity: -1 }), 400);
    },
  },
  {
    code: 'ORDERS-AUTH-01',
    title: 'không đăng nhập trả 401',
    async run(t) {
      t.expectStatus(await t.api.withHeaders({ Authorization: null }).get('/orders'), 401);
    },
  },
  {
    code: 'ORDERS-LIST-01',
    title: 'phân trang trả đúng số dòng',
    async run(t) {
      const prefix = t.uid('page');
      for (let i = 0; i < 3; i += 1) {
        const order = t.need(await t.api.post('/orders', { name: `${prefix}-${i}`, quantity: 1 }), 'tạo đơn thử');
        t.cleanup(() => t.api.delete(`/orders/${order.id}`));
      }
      const page = t.expectOk(await t.api.get('/orders', { keyword: prefix, page: 1, limit: 2 }));
      t.equal(page.length, 2, 'số dòng trang 1');
    },
  },
];
