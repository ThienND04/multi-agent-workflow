// Mẫu cách xác thực của một unit: Master chép sang workflow/suites/<unit>/_client.mjs và sửa cho đúng dự án.
// Chỉ dùng tài khoản, ngữ cảnh thử của slot (seed, giá trị trong .env.example), không dùng khoá hay tài khoản thật.

/** Tiền tố chung của mọi route, ví dụ '/api/v1'. Trống thì ca viết đủ đường dẫn. */
export const basePath = '/api/v1';

/**
 * Header gửi kèm mọi request. Chạy một lần trước khi chạy ca.
 * `api` chưa có header nào, dùng để đăng nhập lấy token nếu dự án cần.
 * @param {{ api: { post: (path: string, body: object) => Promise<{ isOk: boolean, data: object, describe: () => string }> } }} ctx
 * @returns {Promise<Record<string, string>>}
 */
export async function headers({ api }) {
  // Cách 1: dự án đọc ngữ cảnh người dùng từ header (gateway sinh), dựng thẳng:
  // const context = { sub: 'AUTOTEST', tenantId: '01SYSTEM000000000000000000', isSuperAdmin: true };
  // return { 'x-user-context': Buffer.from(JSON.stringify(context)).toString('base64') };

  // Cách 2: đăng nhập bằng tài khoản seed của slot lấy token:
  const login = await api.post('/auth/login', { username: 'admin@example.test', password: 'seed-password' });
  if (!login.isOk) throw new Error(`đăng nhập thử thất bại: ${login.describe()}`);
  return { Authorization: `Bearer ${login.data.accessToken}` };
}
