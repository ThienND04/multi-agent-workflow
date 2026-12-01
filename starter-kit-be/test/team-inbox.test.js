'use strict';

// Kiểm luật đội (dòng #team trong agents.txt) và lệnh Master tự canh hộp thư (agent.sh inbox):
// - agent.js: --task "workflow/F-…" được chuẩn hoá; người trong đội không nhận việc của Master khác (mã 6), người chung
//   mỗi lượt làm cho một Master, luân phiên;
// - inbox: chỉ Master, không chạy trong phiên chạy ngầm, người đến trước giữ, báo việc mới hay đổi trạng thái, không báo
//   lại việc đã báo, báo lại việc bị sửa sau lần báo;
// - watch.sh: lint báo giao chéo đội, không báo Đại ca khi Master đang canh, lọc file theo đội khi đánh thức, agent.js
//   thoát mã 3 thì không chạy lệnh thô (hai phiên làm cùng một việc).
// Mọi thứ chạy trong dự án tạm cài kit thật, CLI claude giả ghi lại lời nhắn.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const EXIT_STATE = 3;
const EXIT_NO_LISTEN = 5;
const EXIT_TEAM = 6;
const FAST_POLL_MS = '100';

const MOCK_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const crypto = require('crypto');
const args = process.argv.slice(2);
const i = args.indexOf('--resume');
const sessionId = i >= 0 ? args[i + 1] : crypto.randomUUID();
const prompt = args[args.length - 1];
fs.appendFileSync(process.env.MOCK_CALL_LOG, JSON.stringify({ prompt, headless: process.env.WORKFLOW_HEADLESS || null }) + '\\n');
setTimeout(() => {
  console.log(JSON.stringify({ type: 'system', subtype: 'init', session_id: sessionId }));
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok', session_id: sessionId }));
}, Number(process.env.MOCK_SLEEP_MS || 0));
`;

const AGENTS_TXT = [
  'master-01    master    manual  phiên chat chính',
  'master-02    master    manual  phiên chat thứ hai',
  'coder-01     coder     auto    claude --permission-mode acceptEdits',
  'coder-02     coder     auto    claude --permission-mode acceptEdits',
  'tester-01    tester    auto    claude --permission-mode acceptEdits',
  'reviewer-01  reviewer  auto    claude --permission-mode acceptEdits',
  '#team master-01: coder-01 tester-01',
  '#team master-02: coder-02',
].join('\n') + '\n';

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

const spec = (id, master) => `---\nid: ${id}\ntitle: Tính năng ${id}\nlane: full\nstatus: in_dev\nto: none\nmaster: ${master}\n---\n`;
const task = ({ id = 'T-01', to, status = 'ready', assignee = 'coder-01', tester = 'tester-01', extra = '' }) =>
  `---\nid: ${id}\ntitle: Việc ${id}\nstatus: ${status}\nto: ${to}\nassignee: ${assignee}\ntester: ${tester}\n${extra}---\n`;
const question = (to, status = 'open') => `---\nid: D-01\ntitle: Hỏi\nfrom: coder-01\nto: ${to}\nstatus: ${status}\n---\n`;

function createProject(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-team-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.email', 't@example.com'], ['config', 'user.name', 'T']]) {
    assert.equal(run('git', ['-C', repo, ...args]).status, 0);
  }
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  assert.equal(run('git', ['-C', repo, 'add', 'README.md']).status, 0);
  assert.equal(run('git', ['-C', repo, 'commit', '-q', '-m', 'init']).status, 0);
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  fs.writeFileSync(path.join(bin, 'claude'), MOCK_CLAUDE, { mode: 0o755 });
  const wf = path.join(repo, 'workflow');
  fs.writeFileSync(path.join(wf, 'agents.txt'), AGENTS_TXT);
  const callLog = path.join(base, 'calls.jsonl');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MOCK_CALL_LOG: callLog, MOCK_SLEEP_MS: '0' };
  delete env.WORKFLOW_HEADLESS;
  const write = files => {
    for (const [rel, content] of Object.entries(files)) {
      const abs = path.join(wf, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
  };
  const agentSh = (...args) => run('sh', ['workflow/agent.sh', ...args], { cwd: repo, env });
  const watchSh = (...args) => run('sh', ['workflow/watch.sh', ...args], { cwd: repo, env });
  const calls = () => (fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
  return { repo, wf, runDir: path.join(wf, '.run'), env, write, agentSh, watchSh, calls };
}

// inbox chạy nền: trả promise kết quả (status, stdout, stderr) để test ghi file trong lúc nó canh
function startInbox(p, id, extraArgs = [], env = p.env) {
  return new Promise(resolve => {
    const child = cp.spawn('sh', ['workflow/agent.sh', 'inbox', id, '--poll-ms', FAST_POLL_MS, ...extraArgs], { cwd: p.repo, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('close', status => resolve({ status, stdout, stderr }));
  });
}

async function waitFor(fn, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`hết giờ chờ: ${what}`);
}

// ---------- agent.js: luật đội ----------

test('agent.js: --task "workflow/F-…" được chuẩn hoá (nhãn .job, lastTask); phiên chạy ngầm có WORKFLOW_HEADLESS', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }) });
  const r = p.agentSh('run', 'coder-01', '--task', 'workflow/F-001-a/tasks/T-01.md', '--json');
  assert.equal(r.status, 0, r.stderr);
  const session = JSON.parse(fs.readFileSync(path.join(p.runDir, 'sessions', 'coder-01.json'), 'utf8'));
  assert.equal(session.lastTask, 'F-001 T-01', 'nhãn việc phải ghi được dù --task có tiền tố workflow/');
  assert.match(p.calls()[0].prompt, /\(to: coder-01\): F-001-a\/tasks\/T-01\.md/);
  assert.equal(p.calls()[0].headless, '1', 'phiên agent.js chạy ngầm phải có WORKFLOW_HEADLESS=1');
});

test('agent.js: người trong đội không nhận việc của Master khác (mã 6), gọi không kèm file thì bỏ qua việc đó', t => {
  const p = createProject(t);
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }),
    'F-002-b/SPEC.md': spec('F-002', 'master-02'),
    'F-002-b/tasks/T-01.md': task({ to: 'coder-01' }),
  });
  const explicit = p.agentSh('run', 'coder-01', '--task', 'workflow/F-002-b/tasks/T-01.md');
  assert.equal(explicit.status, EXIT_TEAM);
  assert.match(explicit.stderr, /coder-01 thuộc đội master-01, không nhận việc .*F-002-b\/tasks\/T-01\.md/);

  const scanned = p.agentSh('run', 'coder-01', '--json');
  assert.equal(scanned.status, 0, scanned.stderr);
  const prompt = p.calls()[0].prompt;
  assert.match(prompt, /F-001-a\/tasks\/T-01\.md/);
  assert.doesNotMatch(prompt, /F-002-b/, 'việc của đội khác không lọt vào lời nhắn');

  p.write({ 'F-001-a/tasks/T-01.md': task({ to: 'none', status: 'in_test' }) });
  const onlyForeign = p.agentSh('run', 'coder-01');
  assert.equal(onlyForeign.status, EXIT_TEAM);
  assert.match(onlyForeign.stderr, /chỉ còn việc của tính năng do Master khác đội cầm/);
});

test('agent.js: người chung có việc của hai Master thì mỗi lượt làm cho một Master, luân phiên', t => {
  const p = createProject(t);
  const review = to => task({ to, status: 'in_review', extra: 'reviewer: reviewer-01\n' });
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': review('reviewer-01'),
    'F-002-b/SPEC.md': spec('F-002', 'master-02'),
    'F-002-b/tasks/T-01.md': task({ to: 'reviewer-01', status: 'in_review', assignee: 'coder-02', tester: 'master-02', extra: 'reviewer: reviewer-01\n' }),
  });
  assert.equal(p.agentSh('run', 'reviewer-01').status, 0);
  assert.equal(p.agentSh('run', 'reviewer-01').status, 0);
  assert.equal(p.agentSh('run', 'reviewer-01').status, 0);
  const prompts = p.calls().map(c => c.prompt);
  assert.match(prompts[0], /F-001-a/);
  assert.doesNotMatch(prompts[0], /F-002-b/);
  assert.match(prompts[1], /F-002-b/);
  assert.doesNotMatch(prompts[1], /F-001-a/);
  assert.match(prompts[2], /F-001-a/, 'hết vòng thì quay về Master đầu');
});

// ---------- agent.js: inbox ----------

test('inbox: chỉ Master; phiên chạy ngầm thì mã 5; không còn việc ở agent khác thì thoát ngay', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'none', status: 'in_test' }) });
  assert.equal(p.agentSh('inbox', 'coder-01').status, 1);
  const headless = run('sh', ['workflow/agent.sh', 'inbox', 'master-01'], { cwd: p.repo, env: { ...p.env, WORKFLOW_HEADLESS: '1' } });
  assert.equal(headless.status, EXIT_NO_LISTEN);
  const idle = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS);
  assert.equal(idle.status, 0, idle.stderr);
  assert.match(idle.stdout, /Không còn việc nào của master-01 đang ở agent khác/);
  assert.equal(fs.existsSync(path.join(p.runDir, 'master-01.listen')), false, 'thoát thì xoá nhịp tim');
});

test('inbox: báo khi việc về, không báo lại việc đã báo, báo lại khi đổi trạng thái; người đến trước giữ (mã 5)', async t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }) });

  const first = startInbox(p, 'master-01');
  await waitFor(() => fs.existsSync(path.join(p.runDir, 'master-01.listen')), 'nhịp tim .listen');
  const second = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS);
  assert.equal(second.status, EXIT_NO_LISTEN, 'đã có lệnh canh thì lệnh sau không giành');
  p.write({ 'F-001-a/questions/D-01.md': question('master-01') });
  const got = await first;
  assert.equal(got.status, 0, got.stderr);
  assert.match(got.stdout, /^Xử lý việc đang chờ \(to: master-01\): F-001-a\/questions\/D-01\.md$/m);
  assert.match(got.stdout, /D-01\.md: status open \(mới\)/);
  assert.equal(fs.readFileSync(path.join(p.runDir, 'master-01.inbox'), 'utf8'), 'F-001-a/questions/D-01.md open\n');
  assert.equal(fs.existsSync(path.join(p.runDir, 'master-01.listen')), false);

  // Master để D-01 đó (chưa trả lời): canh lại thì không báo lại, hết giờ thì mã 3
  const quiet = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS, '--timeout', '0.01');
  assert.equal(quiet.status, EXIT_STATE, quiet.stdout);
  assert.match(quiet.stdout, /Còn ở agent khác: F-001-a\/tasks\/T-01\.md \(to: coder-01/);

  // Coder xong: T-01 về master-01 với trạng thái mới
  const back = startInbox(p, 'master-01');
  await waitFor(() => fs.existsSync(path.join(p.runDir, 'master-01.listen')), 'nhịp tim lần 2');
  p.write({ 'F-001-a/tasks/T-01.md': task({ to: 'master-01', status: 'verified' }) });
  const got2 = await back;
  assert.equal(got2.status, 0, got2.stderr);
  assert.match(got2.stdout, /T-01\.md: status verified \(mới\)/);
  assert.match(got2.stdout, /D-01\.md: status open \(đã báo\)/);
});

test('inbox: việc đã báo mà bị sửa sau lần báo (mở lại rồi quay về đúng trạng thái cũ) thì báo lại', async t => {
  const p = createProject(t);
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': task({ to: 'master-01', status: 'verified' }),
    'F-001-a/tasks/T-02.md': task({ id: 'T-02', to: 'coder-01' }),
  });
  const inboxFile = path.join(p.runDir, 'master-01.inbox');
  fs.mkdirSync(p.runDir, { recursive: true });
  fs.writeFileSync(inboxFile, 'F-001-a/tasks/T-01.md verified\n');
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(p.wf, 'F-001-a/tasks/T-01.md'), past, past);
  const quiet = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS, '--timeout', '0.01');
  assert.equal(quiet.status, EXIT_STATE, 'T-01 đã báo, chưa sửa: không báo lại');

  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(path.join(p.wf, 'F-001-a/tasks/T-01.md'), later, later);
  const again = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS, '--timeout', '0.05');
  assert.equal(again.status, 0, again.stdout);
  assert.match(again.stdout, /T-01\.md: status verified \(mới\)/);
});

// ---------- Khung trò chuyện của monitor ----------

const chatOf = (p, id) => {
  const f = path.join(p.runDir, 'chat', `${id}.jsonl`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
};

test('chat: lượt chạy ghi tin Đại ca (monitor, Telegram), mốc bắt đầu và câu trả lời; lượt do watch.sh gọi không có tin Đại ca', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }) });
  assert.equal(p.agentSh('run', 'coder-01', '--msg', 'Nhớ thêm test biên', '--from', 'Đại ca (monitor)').status, 0);
  assert.equal(p.agentSh('run', 'coder-01', '--msg', 'Làm nhanh nhé', '--from', 'Đại ca (Telegram)').status, 0);
  assert.equal(p.agentSh('run', 'coder-01').status, 0);
  const chat = chatOf(p, 'coder-01');
  const owner = chat.filter(m => m.from === 'owner');
  assert.deepEqual(owner.map(m => [m.via, m.text]), [['monitor', 'Nhớ thêm test biên'], ['telegram', 'Làm nhanh nhé']]);
  assert.equal(chat.filter(m => m.from === 'system' && m.kind === 'start').length, 3);
  const replies = chat.filter(m => m.from === 'coder-01' && m.kind === 'reply');
  assert.equal(replies.length, 3);
  assert.equal(replies[0].text, 'ok');
  assert.equal(replies[0].exit, 0);
  assert.equal(replies[0].task, 'F-001 T-01');
});

test('say: ghi câu trả lời của Master vào khung trò chuyện; ID lạ hay câu rỗng thì báo lỗi', t => {
  const p = createProject(t);
  const r = p.agentSh('say', 'master-01', '--text', 'Dạ, em làm ngay');
  assert.equal(r.status, 0, r.stderr);
  const chat = chatOf(p, 'master-01');
  assert.equal(chat.length, 1);
  assert.equal(chat[0].from, 'master-01');
  assert.equal(chat[0].text, 'Dạ, em làm ngay');
  assert.notEqual(p.agentSh('say', 'ghost-01', '--text', 'x').status, 0);
  assert.notEqual(p.agentSh('say', 'master-01', '--text', '  ').status, 0);
});

test('inbox: tin Đại ca nhắn từ monitor (.ask) được giao ngay vào phiên Master, có hướng dẫn trả lời, ghi mốc đã chuyển; --stay canh cả khi hết việc', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'none', status: 'in_test' }) });
  fs.mkdirSync(p.runDir, { recursive: true });
  // --stay: không còn việc ở agent khác vẫn canh tới hết giờ (mã 3) thay vì thoát "Không còn việc"
  const idle = p.agentSh('inbox', 'master-01', '--stay', '--poll-ms', FAST_POLL_MS, '--timeout', '0.01');
  assert.equal(idle.status, EXIT_STATE, idle.stdout);

  const askFile = path.join(p.runDir, 'master-01.ask');
  fs.writeFileSync(askFile, `${JSON.stringify({ at: Date.now(), text: 'F-001 xong chưa em?' })}\n`);
  const r = p.agentSh('inbox', 'master-01', '--stay', '--poll-ms', FAST_POLL_MS, '--timeout', '0.05');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Lời nhắn từ Đại ca \(monitor\) lúc \d\d:\d\d: F-001 xong chưa em\?/);
  assert.match(r.stdout, /sh workflow\/agent\.sh say master-01 --text/);
  assert.equal(fs.existsSync(askFile), false, 'tin đã giao thì không giao lại');
  assert.ok(chatOf(p, 'master-01').some(m => m.from === 'system' && m.kind === 'delivered'));
});

test('inbox --check: chưa có lệnh canh thì mã 1, có lệnh canh sống thì mã 0 (Master không bật thêm lệnh thừa)', async t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }) });
  const none = p.agentSh('inbox', 'master-01', '--check');
  assert.equal(none.status, 1, none.stdout);
  assert.match(none.stdout, /Chưa có lệnh canh nào cho master-01/);
  const listener = startInbox(p, 'master-01', ['--stay']);
  await waitFor(() => fs.existsSync(path.join(p.runDir, 'master-01.listen')), 'nhịp tim .listen');
  const live = p.agentSh('inbox', 'master-01', '--check');
  assert.equal(live.status, 0, live.stdout);
  assert.match(live.stdout, /Đang có lệnh canh cho master-01/);
  p.write({ 'F-001-a/questions/D-01.md': question('master-01') });
  assert.equal((await listener).status, 0);
});

test('inbox --stay: việc đã báo mà Master chưa làm gì thì giao lại một lần cho mỗi trạng thái, không gọi dậy mãi', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'master-01', status: 'verified' }) });
  fs.mkdirSync(p.runDir, { recursive: true });
  fs.writeFileSync(path.join(p.runDir, 'master-01.inbox'), 'F-001-a/tasks/T-01.md verified\n');
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(p.wf, 'F-001-a/tasks/T-01.md'), past, past);
  const first = p.agentSh('inbox', 'master-01', '--stay', '--poll-ms', FAST_POLL_MS, '--timeout', '0.02');
  assert.equal(first.status, 0, first.stdout);
  assert.match(first.stdout, /T-01\.md: status verified \(đã báo\)/);
  assert.match(first.stdout, /vẫn chạy lại inbox --stay/);
  // Master không có gì để làm (không ghi .now) rồi canh lại: cùng trạng thái thì không giao lại nữa
  const second = p.agentSh('inbox', 'master-01', '--stay', '--poll-ms', FAST_POLL_MS, '--timeout', '0.02');
  assert.equal(second.status, EXIT_STATE, second.stdout);
});

// ---------- watch.sh ----------

test('watch.sh --lint: báo người của đội khác, Master khác, dòng #team sai; làn nhanh và việc đã xong thì không', t => {
  const p = createProject(t);
  fs.appendFileSync(path.join(p.wf, 'agents.txt'), '#team master-02: tester-01 ghost-01 master-01\n#team boss-01: reviewer-01\n');
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': task({ to: 'coder-02', assignee: 'coder-02' }),
    'F-001-a/tasks/T-02.md': task({ id: 'T-02', to: 'none', status: 'in_test', tester: 'master-02' }),
    'F-001-a/tasks/T-03.md': task({ id: 'T-03', to: 'none', status: 'done', assignee: 'coder-02' }),
    'F-001-a/tasks/T-04.md': task({ id: 'T-04', to: 'master-01', status: 'in_test', tester: 'master-01' }),
    'F-001-a/questions/D-01.md': question('master-02'),
  });
  const out = p.watchSh('--lint').stdout;
  assert.match(out, /T-01\.md`: assignee: coder-02 thuộc đội master-02, tính năng do master-01 cầm/);
  assert.equal((out.match(/T-01\.md`: .*coder-02 thuộc đội/g) || []).length, 1, 'to: trùng assignee thì không báo hai lần');
  assert.match(out, /T-02\.md`: tester: master-02 là Master khác, tính năng do master-01 cầm/);
  assert.match(out, /D-01\.md`: to: master-02 là Master khác/);
  assert.doesNotMatch(out, /T-03\.md`: assignee/, 'việc đã xong không báo');
  assert.doesNotMatch(out, /T-04\.md`: tester/, 'làn nhanh: tester là chính Master cầm tính năng');
  assert.match(out, /tester-01 nằm ở cả đội master-01 và đội master-02/);
  assert.match(out, /dòng #team master-02: ghost-01 không có trong agents\.txt/);
  assert.match(out, /dòng #team master-02: master-01 là Master/);
  assert.match(out, /dòng #team boss-01: boss-01 không phải Master/);
});

test('watch.sh: Master đang canh (nhịp tim .listen) thì không báo Đại ca; nhịp tim cũ thì báo như cũ', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/questions/D-01.md': question('master-01') });
  fs.mkdirSync(p.runDir, { recursive: true });
  const listen = path.join(p.runDir, 'master-01.listen');
  const nowSec = Math.floor(Date.now() / 1000);
  fs.writeFileSync(listen, `${nowSec} 999999\n`);
  const quiet = p.watchSh('--once', '--no-monitor', '--no-telegram');
  assert.equal(quiet.status, 0, quiet.stderr);
  assert.doesNotMatch(quiet.stdout, /Có việc cho master-01/);
  assert.equal(fs.existsSync(path.join(p.runDir, 'master-01.sig')), false, 'không ghi chữ ký để vòng sau xét lại');

  fs.writeFileSync(listen, `${nowSec - 600} 999999\n`);
  const loud = p.watchSh('--once', '--no-monitor', '--no-telegram');
  assert.match(loud.stdout, /Có việc cho master-01 \(master\): F-001-a\/questions\/D-01\.md/);
});

test('watch.sh: vừa giao việc cho Master (.inbox mới) thì im; quá hạn mà không lệnh canh nào chạy lại thì báo một lần', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/questions/D-01.md': question('master-01') });
  fs.mkdirSync(p.runDir, { recursive: true });
  const inbox = path.join(p.runDir, 'master-01.inbox');
  fs.writeFileSync(inbox, 'F-001-a/questions/D-01.md open\n');
  assert.doesNotMatch(p.watchSh('--once', '--no-monitor', '--no-telegram').stdout, /Có việc cho master-01/);

  // Phiên chat chết giữa lượt (đã ghi .now, rồi không canh lại): quá hạn thì vẫn báo, kể cả .now mới hơn .inbox
  const old = new Date(Date.now() - 20 * 60_000);
  fs.utimesSync(inbox, old, old);
  fs.writeFileSync(path.join(p.runDir, 'master-01.now'), 'Đang làm: F-001 trả lời D-01\n');
  assert.match(p.watchSh('--once', '--no-monitor', '--no-telegram').stdout, /Có việc cho master-01/, 'lệnh canh giao rồi mà không ai canh lại: báo Đại ca');
  assert.doesNotMatch(p.watchSh('--once', '--no-monitor', '--no-telegram').stdout, /Có việc cho master-01/, 'việc không đổi thì không báo lặp');
});

test('watch.sh: người chung có việc của hai Master, lượt chạy không đổi gì: mỗi Master được giao một lần rồi thôi, không lặp; có gì đổi thì giao tiếp', t => {
  const p = createProject(t);
  const review = (to, extra = {}) => task({ to, status: 'in_review', extra: 'reviewer: reviewer-01\n', ...extra });
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': review('reviewer-01'),
    'F-002-b/SPEC.md': spec('F-002', 'master-02'),
    'F-002-b/tasks/T-01.md': review('reviewer-01', { assignee: 'coder-02', tester: 'master-02' }),
  });
  const tick = () => {
    const r = p.watchSh('--once', '--no-monitor', '--no-telegram');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.agentSh('wait', 'reviewer-01').status, 0);
  };
  tick();
  tick();
  tick();
  tick();
  const prompts = p.calls().map(c => c.prompt);
  assert.equal(prompts.length, 2, 'CLI giả không đổi file nào: mỗi Master một lần, rồi thôi (không lặp mỗi vòng)');
  assert.match(prompts[0], /F-001-a/);
  assert.doesNotMatch(prompts[0], /F-002-b/);
  assert.match(prompts[1], /F-002-b/, 'việc của master-02 không bị kẹt sau lượt hỏng của master-01');
  assert.doesNotMatch(prompts[1], /F-001-a/);
  assert.match(fs.readFileSync(path.join(p.wf, 'STATUS.md'), 'utf8'), /reviewer-01 .*⚠ đã đánh thức nhưng chưa xử lý xong/, 'STATUS.md vẫn cảnh báo lượt chưa xong');

  // reviewer-01 xong việc của master-01 (chuyển cho tester-01, cũng được đánh thức): còn việc của master-02, giao tiếp
  p.write({ 'F-001-a/tasks/T-01.md': task({ to: 'tester-01', status: 'in_test', extra: 'reviewer: reviewer-01\n' }) });
  tick();
  assert.equal(p.agentSh('wait', 'tester-01').status, 0);
  const reviewerCalls = p.calls().filter(c => /\(to: reviewer-01\)/.test(c.prompt));
  assert.equal(reviewerCalls.length, 3);
  assert.match(reviewerCalls[2].prompt, /F-002-b/);
  assert.equal(fs.readFileSync(path.join(p.runDir, 'reviewer-01.lastm'), 'utf8').trim(), 'master-02', 'lượt chỉ có một Master cũng ghi vào vòng luân phiên');
});

test('agent.js: Đại ca nhắn thẳng người chung (--msg, không chỉ file) thì lời nhắn liệt kê mọi việc đang chờ, không luân phiên', t => {
  const p = createProject(t);
  const review = (extra = {}) => task({ to: 'reviewer-01', status: 'in_review', extra: 'reviewer: reviewer-01\n', ...extra });
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': review(),
    'F-002-b/SPEC.md': spec('F-002', 'master-02'),
    'F-002-b/tasks/T-01.md': review({ assignee: 'coder-02', tester: 'master-02' }),
  });
  assert.equal(p.agentSh('run', 'reviewer-01', '--msg', 'review F-002 T-01 ngay').status, 0);
  assert.match(p.calls()[0].prompt, /F-001-a\/tasks\/T-01\.md F-002-b\/tasks\/T-01\.md/);
  assert.equal(fs.existsSync(path.join(p.runDir, 'reviewer-01.lastm')), false, 'không tính là lượt của Master nào');
});

test('inbox: agent đang chạy cho tính năng (dù việc tạm to: none) thì chưa coi là hết việc; hết việc mà hộp thư còn file thì giao lại', t => {
  const p = createProject(t);
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': task({ to: 'none', status: 'review', extra: 'blocked_by: [D-01]\n' }),
    'F-001-a/tasks/T-02.md': task({ id: 'T-02', to: 'master-01', status: 'verified' }),
  });
  fs.mkdirSync(p.runDir, { recursive: true });
  fs.writeFileSync(path.join(p.runDir, 'master-01.inbox'), 'F-001-a/tasks/T-02.md verified\n');
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(p.wf, 'F-001-a/tasks/T-02.md'), past, past);
  // coder-01 đang chạy cho F-001 (đóng câu hỏi xong, đang làm tiếp T-01 với to: none)
  fs.writeFileSync(path.join(p.runDir, 'coder-01.pid'), `${process.pid}\n`);
  fs.writeFileSync(path.join(p.runDir, 'coder-01.job'), 'F-001 T-01\n');
  const busy = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS, '--timeout', '0.01');
  assert.equal(busy.status, EXIT_STATE, `agent còn chạy cho F-001 thì canh tiếp tới hết giờ: ${busy.stdout}`);

  // coder-01 dừng: không còn ai làm cho master-01, hộp thư còn T-02 (đã báo, phiên trước có thể đã chết): giao lại
  fs.rmSync(path.join(p.runDir, 'coder-01.pid'));
  const handover = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS);
  assert.equal(handover.status, 0, handover.stderr);
  assert.match(handover.stdout, /^Xử lý việc đang chờ \(to: master-01\): F-001-a\/tasks\/T-02\.md$/m);
  assert.match(handover.stdout, /T-02\.md: status verified \(đã báo\)/);
  assert.match(handover.stdout, /không cần chạy lại inbox/);

  // Master đã làm sau lần giao đó (ghi .now), để T-02 chờ có chủ ý: chạy lại inbox thì không giao lại nữa
  const later = new Date(Date.now() + 5000);
  fs.writeFileSync(path.join(p.runDir, 'master-01.now'), 'Đang làm: F-001 chờ T-01\n');
  fs.utimesSync(path.join(p.runDir, 'master-01.now'), later, later);
  const settled = p.agentSh('inbox', 'master-01', '--poll-ms', FAST_POLL_MS);
  assert.equal(settled.status, 0, settled.stderr);
  assert.doesNotMatch(settled.stdout, /Xử lý việc đang chờ/);
  assert.match(settled.stdout, /Không còn việc nào của master-01 đang ở agent khác/);
});

test('inbox: việc của Master bị luật đội giữ lại (giao nhầm người đội khác) thì báo ngay, không chờ vô ích', t => {
  const p = createProject(t);
  p.write({ 'F-002-b/SPEC.md': spec('F-002', 'master-02'), 'F-002-b/tasks/T-01.md': task({ to: 'coder-01', tester: 'master-02' }) });
  const r = p.agentSh('inbox', 'master-02', '--poll-ms', FAST_POLL_MS, '--timeout', '0.05');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^Xử lý việc đang chờ \(to: master-02\): F-002-b\/tasks\/T-01\.md$/m);
  assert.match(r.stdout, /T-01\.md: giao nhầm đội, coder-01 không thuộc đội master-02 nên không ai đánh thức/);
  // Master đã xem (ghi .now, ví dụ đang hỏi Đại ca chuyển người): canh lại thì không báo nữa, và việc bị giữ không tính
  // là "còn ở agent khác" nên không chờ tới hết giờ
  const later = new Date(Date.now() + 5000);
  fs.writeFileSync(path.join(p.runDir, 'master-02.now'), 'Chờ bạn: chuyển coder-01 sang đội em (F-002)\n');
  fs.utimesSync(path.join(p.runDir, 'master-02.now'), later, later);
  const again = p.agentSh('inbox', 'master-02', '--poll-ms', FAST_POLL_MS, '--timeout', '0.05');
  assert.equal(again.status, 0, again.stdout);
  assert.match(again.stdout, /Không còn việc nào của master-02 đang ở agent khác/);
});

test('watch.sh: không đánh thức người trong đội cho việc của Master khác; người chung mỗi lượt một Master (.lastm)', t => {
  const p = createProject(t);
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'master-01'),
    'F-001-a/tasks/T-01.md': task({ to: 'reviewer-01', status: 'in_review', extra: 'reviewer: reviewer-01\n' }),
    'F-002-b/SPEC.md': spec('F-002', 'master-02'),
    'F-002-b/tasks/T-01.md': task({ to: 'coder-01', assignee: 'coder-01' }),
    'F-002-b/tasks/T-02.md': task({ id: 'T-02', to: 'reviewer-01', status: 'in_review', assignee: 'coder-02', tester: 'master-02', extra: 'reviewer: reviewer-01\n' }),
  });
  const r = p.watchSh('--once', '--no-monitor', '--no-telegram');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(p.agentSh('wait', 'reviewer-01', 'coder-01').status, 0);
  const prompts = p.calls().map(c => c.prompt);
  assert.equal(prompts.length, 1, 'chỉ reviewer-01 được đánh thức; coder-01 chỉ có việc của đội master-02');
  assert.match(prompts[0], /F-001-a\/tasks\/T-01\.md/);
  assert.doesNotMatch(prompts[0], /F-002-b/);
  assert.equal(fs.readFileSync(path.join(p.runDir, 'reviewer-01.lastm'), 'utf8').trim(), 'master-01');
});

test('watch.sh: agent.js thoát mã 3 (khoá đang bị giữ) thì không chạy lệnh thô, xoá chữ ký để vòng sau thử lại', t => {
  const p = createProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'master-01'), 'F-001-a/tasks/T-01.md': task({ to: 'coder-01' }) });
  fs.mkdirSync(p.runDir, { recursive: true });
  fs.writeFileSync(path.join(p.runDir, 'coder-01.lock'), JSON.stringify({ pid: process.pid, at: 'x' }));
  const r = p.watchSh('--once', '--no-monitor', '--no-telegram');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /coder-01 đang chạy hay đang được khởi chạy, vòng sau thử lại/);
  assert.equal(p.calls().length, 0, 'không có phiên claude thứ hai chạy bằng lệnh thô');
  assert.equal(fs.existsSync(path.join(p.runDir, 'coder-01.sig')), false);
  assert.equal(fs.readFileSync(path.join(p.runDir, 'coder-01.wakes'), 'utf8').trim(), '', 'mốc đánh thức vừa ghi được gỡ');
});
