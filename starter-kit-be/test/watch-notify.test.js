'use strict';

// Kiểm phần báo tin và xử lý lỗi lượt chạy của watch.sh:
// - .run/<ID>.turn (agent.js ghi): transient, timeout chạy lại đúng một lần mỗi chữ ký file; auth, denied tạm dừng và báo một
//   lần; quota tạm dừng mọi agent auto cùng công cụ tới giờ hồi rồi tự chạy lại; stopped, ok không làm gì; --resume;
// - việc chờ Đại ca: dòng "Chờ bạn" trong .now của Master, nhắc gộp sau OWNER_REMIND giờ;
// - lint có tiền tố "! " (chặn) và "~ " (dọn dẹp), chỉ báo khi tập dòng "!" đổi, dòng "~" gộp một tin mỗi ngày;
// - dòng lint về khoá slot mồ côi, DECISIONS.kit-new.md, agent tạm dừng.
// Mọi thứ chạy trong thư mục tạm. Tin báo đi qua workflow/notify.sh giả ghi vào .run/notify.log; CLI của agent auto là
// script giả ghi lời nhắn nhận được (watch.sh gọi thẳng lệnh trong agents.txt vì dự án tạm không có agent.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');

const KIT_WF = path.resolve(__dirname, '..', 'workflow');
const SECS_PER_HOUR = 3600;
const SECS_PER_DAY = 86400;
const FUTURE_SECS = 10;
const NOTIFY_SEPARATOR = /\n@@@\n/;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

const nowSecs = () => Math.floor(Date.now() / 1000);

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

const spec = (id, status, extra = '', body = '', to = 'none') =>
  `---\nid: ${id}\ntitle: Tính năng ${id}\nlane: full\nstatus: ${status}\nto: ${to}\nmaster: master-01\n${extra}---\n${body}`;
const task = (id, to, status = 'ready', assignee = 'coder-01') =>
  `---\nid: ${id}\ntitle: Việc ${id}\nstatus: ${status}\nto: ${to}\nassignee: ${assignee}\ntester: tester-01\n---\n`;

// Hai CLI giả: mockcli (agent dùng chung một công cụ, một tài khoản) và othercli (công cụ khác). Mỗi lần được gọi ghi
// lời nhắn (đối số cuối) vào calls-<tên>.log cạnh script.
const MOCK_CLI = name => `#!/usr/bin/env sh\nprintf '%s\\n' "$1" >> "$(dirname "$0")/../calls-${name}.log"\n`;

function agentsTxt(bin) {
  return [
    'master-01     master    manual  phiên chat chính',
    `coder-01      coder     auto    ${bin}/mockcli`,
    `tester-01     tester    auto    ${bin}/mockcli`,
    `reviewer-01   reviewer  auto    ${bin}/mockcli`,
    `coder-02      coder     auto    ${bin}/othercli`,
  ].join('\n') + '\n';
}

// makeProject: dự án một repo (nhánh chính main, giao kiểu mr, tiền tố feature/), watch.sh của kit, notify.sh giả, CLI giả
function makeProject(t, { projectConf = '', agents = null } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-notify-test-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  const wf = path.join(root, 'workflow');
  const runDir = path.join(wf, '.run');
  fs.mkdirSync(root);
  fs.mkdirSync(bin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(root, 'README.md'), '# repo\n');
  git(root, 'add', 'README.md');
  git(root, 'commit', '-q', '-m', 'init');
  fs.mkdirSync(wf);
  fs.copyFileSync(path.join(KIT_WF, 'watch.sh'), path.join(wf, 'watch.sh'));
  fs.writeFileSync(path.join(wf, 'agents.txt'), agents === null ? agentsTxt(bin) : agents.replaceAll('<bin>', bin));
  fs.writeFileSync(path.join(wf, 'project.conf'), `BASE_BRANCH=main\nWORK_BRANCH=\nDELIVERY=mr\nMR_PREFIX=feature/\n${projectConf}`);
  fs.writeFileSync(path.join(wf, 'notify.sh'), '#!/usr/bin/env sh\nmkdir -p "$(dirname "$0")/.run"\nprintf \'%s\\n@@@\\n\' "$1" >> "$(dirname "$0")/.run/notify.log"\n');
  for (const name of ['mockcli', 'othercli']) fs.writeFileSync(path.join(bin, name), MOCK_CLI(name), { mode: 0o755 });

  const p = { base, root, wf, runDir, bin };
  p.write = files => writeFiles(wf, files);
  p.runFile = name => path.join(runDir, name);
  p.readRun = name => fs.readFileSync(p.runFile(name), 'utf8');
  p.hasRun = name => fs.existsSync(p.runFile(name));
  p.watch = (...args) => run('sh', [path.join(wf, 'watch.sh'), ...args], { cwd: root });
  p.once = () => {
    const r = p.watch('--once', '--no-monitor', '--no-telegram');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r;
  };
  p.lint = () => p.watch('--lint');
  p.notifications = () => (p.hasRun('notify.log') ? p.readRun('notify.log').split(NOTIFY_SEPARATOR).filter(Boolean) : []);
  p.notificationsMatching = re => p.notifications().filter(n => re.test(n));
  p.calls = (cli = 'mockcli') => {
    const file = path.join(base, `calls-${cli}.log`);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  };
  p.turn = (id, { reason, exit = 1, retryAfter = 0, files = 1, at = nowSecs() + FUTURE_SECS }) =>
    fs.writeFileSync(p.runFile(`${id}.turn`), `at=${at} exit=${exit} reason=${reason} retry_after=${retryAfter} files=${files}\n`);
  p.touch = (file, secsAgo) => {
    const when = nowSecs() - secsAgo;
    fs.utimesSync(file, when, when);
  };
  p.status = () => fs.readFileSync(path.join(wf, 'STATUS.md'), 'utf8');
  fs.mkdirSync(runDir, { recursive: true });
  return p;
}

// Một việc của coder-01 đã được đánh thức một lần: có .sig, mockcli đã nhận một lời nhắn
function projectWithWokenCoder(t, options) {
  const p = makeProject(t, options);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'in_dev'), 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01') });
  const first = p.once();
  assert.match(first.stdout, /Đánh thức coder-01/);
  assert.equal(p.calls().length, 1);
  assert.ok(p.hasRun('coder-01.sig'));
  return p;
}

// ---------- .turn: chạy lại một lần ----------

for (const reason of ['transient', 'timeout']) {
  test(`watch.sh: lượt kết thúc vì ${reason} thì chạy lại đúng một lần, kèm lời nhắc kiểm trạng thái dở dang`, t => {
    const p = projectWithWokenCoder(t);
    p.turn('coder-01', { reason, exit: 1 });
    const retry = p.once();
    assert.match(retry.stdout, new RegExp(`Chạy lại coder-01 một lần: lượt trước bị ngắt \\(${reason}, mã 1\\)`));
    assert.equal(p.calls().length, 2);
    assert.match(p.calls()[1], /Lời nhắn từ watch\.sh: lượt trước bị ngắt/);
    assert.equal(p.readRun('coder-01.retried'), p.readRun('coder-01.sig'), '.retried ghi chữ ký file đã chạy lại');

    p.once();
    p.once();
    assert.equal(p.calls().length, 2, 'không file nào đổi thì không chạy lại lần nữa');
    assert.equal(p.hasRun('coder-01.paused'), false);
    assert.deepEqual(p.notificationsMatching(/Tạm dừng/), []);
  });
}

test('watch.sh: lượt ok, stopped, files=0 hay .turn cũ hơn lần đánh thức thì không chạy lại; .turn hợp lệ thì có', t => {
  const p = projectWithWokenCoder(t);
  const sigAt = Math.floor(fs.statSync(p.runFile('coder-01.sig')).mtimeMs / 1000);
  const cases = [
    ['reason=ok', { reason: 'ok', exit: 0 }],
    ['reason=stopped (agent.sh stop)', { reason: 'stopped', exit: 143 }],
    ['files=0 (lượt chỉ có lời nhắn)', { reason: 'transient', files: 0 }],
    ['.turn cũ hơn lần đánh thức', { reason: 'transient', at: sigAt - 100 }],
  ];
  for (const [label, turn] of cases) {
    p.turn('coder-01', turn);
    const r = p.once();
    assert.doesNotMatch(r.stdout, /Chạy lại/, label);
    assert.equal(p.calls().length, 1, label);
    assert.equal(p.hasRun('coder-01.paused'), false, `${label}: không tạm dừng`);
  }
  assert.deepEqual(p.notifications(), [], 'không có tin nào');

  p.turn('coder-01', { reason: 'transient' });
  p.once();
  assert.equal(p.calls().length, 2, 'cùng trạng thái, .turn hợp lệ thì chạy lại: các ca trên không chạy lại là do chính .turn');
});

test('watch.sh: chạy lại lỗi thoáng qua chỉ một lần cho mỗi chữ ký file; file đổi thì được thêm một lần mới', t => {
  const p = projectWithWokenCoder(t);
  p.turn('coder-01', { reason: 'transient' });
  p.once();
  assert.equal(p.calls().length, 2);

  p.turn('coder-01', { reason: 'transient', exit: 2, at: nowSecs() + FUTURE_SECS + 1 });
  const second = p.once();
  assert.doesNotMatch(second.stdout, /Chạy lại/);
  assert.equal(p.calls().length, 2, 'lần chạy lại cũng hỏng thì thôi, không lặp mãi');

  p.write({ 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01', 'in_progress') });
  const changed = p.once();
  assert.match(changed.stdout, /Đánh thức coder-01/);
  assert.doesNotMatch(changed.stdout, /Chạy lại/, 'file đổi là đánh thức thường, không phải chạy lại');
  assert.equal(p.calls().length, 3);

  p.turn('coder-01', { reason: 'timeout', exit: 124, at: nowSecs() + FUTURE_SECS + 2 });
  const again = p.once();
  assert.match(again.stdout, /Chạy lại coder-01 một lần: lượt trước bị ngắt \(timeout, mã 124\)/);
  assert.equal(p.calls().length, 4);
});

// ---------- .turn: auth, denied ----------

test('watch.sh: lỗi đăng nhập tạm dừng agent, báo một lần kèm cách sửa, không đánh thức khi đang tạm dừng; lint báo "!", lint_notify không lặp', t => {
  const p = makeProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'in_dev'), 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01') });
  p.turn('coder-01', { reason: 'auth', files: 0 });
  p.once();
  assert.match(p.readRun('coder-01.paused'), /^\d\d\/\d\d \d\d:\d\d lỗi đăng nhập mockcli/);
  assert.doesNotMatch(p.readRun('coder-01.paused'), /until=/, 'chờ Đại ca, không tự hết hạn');
  const notes = p.notifications();
  assert.equal(notes.length, 1, notes.join('\n---\n'));
  assert.match(notes[0], /^Tạm dừng coder-01: mockcli báo cần đăng nhập/);
  assert.match(notes[0], /sh workflow\/watch\.sh --resume coder-01/);
  assert.equal(p.calls().length, 0, 'đang tạm dừng thì không đánh thức dù có việc chờ');

  p.once();
  p.once();
  assert.equal(p.notifications().length, 1, 'mỗi lượt hỏng chỉ báo một lần');

  const lint = p.lint();
  assert.match(lint.stdout, /^- ! agent coder-01 đang tạm dừng: \d\d\/\d\d \d\d:\d\d lỗi đăng nhập mockcli.*--resume coder-01$/m);
  assert.match(p.status(), /tạm dừng\*\* từ .*--resume coder-01/);
  assert.match(p.readRun('lint.txt'), /^! agent coder-01 đang tạm dừng: /m);
  assert.deepEqual(p.notificationsMatching(/Bất thường/), [], 'dòng tạm dừng đã báo kèm cách sửa, lint_notify không báo lại');
});

test('watch.sh: lỗi đăng nhập ghi cách sửa theo công cụ (claude, claude có biến môi trường, agy, công cụ khác)', t => {
  const agents = [
    'master-01     master    manual  chat',
    'coder-01      coder     auto    claude --permission-mode acceptEdits',
    'coder-02      coder     auto    env CLAUDE_CONFIG_DIR=/x claude',
    'tester-01     tester    auto    agy --model x',
    'reviewer-01   reviewer  auto    <bin>/mockcli',
  ].join('\n') + '\n';
  const p = makeProject(t, { agents });
  for (const id of ['coder-01', 'coder-02', 'tester-01', 'reviewer-01']) p.turn(id, { reason: 'auth', files: 0 });
  p.once();
  const noteOf = id => p.notificationsMatching(new RegExp(`^Tạm dừng ${id}:`))[0];
  assert.match(noteOf('coder-01'), /\(claude \/login\)/);
  assert.match(noteOf('coder-02'), /\(CLAUDE_CONFIG_DIR=\/x claude \/login\)/);
  assert.match(noteOf('tester-01'), /\(agy login\)/);
  assert.match(noteOf('reviewer-01'), /\(mockcli rồi đăng nhập lại\)/);
  assert.equal(p.notifications().length, 4);
});

test('watch.sh: bị từ chối quyền (denied) tạm dừng agent và báo cách thêm quy tắc allow, một lần', t => {
  const p = makeProject(t);
  p.turn('tester-01', { reason: 'denied', files: 0 });
  p.once();
  assert.match(p.readRun('tester-01.paused'), /mockcli từ chối quyền/);
  const notes = p.notifications();
  assert.equal(notes.length, 1);
  assert.match(notes[0], /^Tạm dừng tester-01: mockcli tự từ chối quyền \(auto-denied\)/);
  assert.match(notes[0], /permissions\.allow/);
  assert.match(notes[0], /--resume tester-01/);
  p.once();
  assert.equal(p.notifications().length, 1);
});

test('watch.sh --resume: xoá .paused, .wakes, .sig, .retried, giữ .turnseen; agent chạy lại ở lần quét tới mà không bị tạm dừng lần nữa', t => {
  const p = makeProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'in_dev'), 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01') });
  p.turn('coder-01', { reason: 'auth', files: 0 });
  p.once();
  assert.ok(p.hasRun('coder-01.paused'));
  fs.writeFileSync(p.runFile('coder-01.retried'), '123\n');
  fs.writeFileSync(p.runFile('coder-01.wakes'), `${nowSecs()}\n`);
  fs.writeFileSync(p.runFile('coder-01.sig'), '123\n');

  const r = p.watch('--resume', 'coder-01');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Đã cho coder-01 chạy lại/);
  for (const gone of ['paused', 'wakes', 'sig', 'retried']) assert.equal(p.hasRun(`coder-01.${gone}`), false, `.${gone}`);
  assert.ok(p.hasRun('coder-01.turnseen'), 'lượt hỏng đã xét rồi thì không xét lại (kẻo tạm dừng ngay)');

  const after = p.once();
  assert.match(after.stdout, /Đánh thức coder-01/);
  assert.equal(p.calls().length, 1);
  assert.equal(p.hasRun('coder-01.paused'), false);
  assert.equal(p.notifications().length, 1, 'không báo lại');
  assert.equal(p.watch('--resume').status, 1, '--resume không có ID thì lỗi');
});

// ---------- .turn: quota ----------

test('watch.sh: hết hạn mức tạm dừng mọi agent auto cùng công cụ (một tin), bỏ qua agent khác công cụ hay đang tạm dừng vì lý do khác', t => {
  const p = makeProject(t);
  const preAuth = '01/01 00:00 lỗi đăng nhập mockcli: Đại ca chạy mockcli rồi đăng nhập lại\n';
  fs.writeFileSync(p.runFile('tester-01.paused'), preAuth);
  const until = nowSecs() + 2 * SECS_PER_HOUR;
  p.turn('coder-01', { reason: 'quota', retryAfter: until, files: 0 });
  p.once();

  for (const id of ['coder-01', 'reviewer-01']) {
    assert.match(p.readRun(`${id}.paused`), new RegExp(`hết hạn mức mockcli, tự chạy lại .*phút nữa until=${until}$`, 'm'), id);
  }
  assert.equal(p.readRun('tester-01.paused'), preAuth, 'tạm dừng chờ Đại ca xem thì giữ nguyên');
  assert.equal(p.hasRun('coder-02.paused'), false, 'công cụ khác, tài khoản khác thì không hết hạn mức theo');
  const notes = p.notifications();
  assert.equal(notes.length, 1, notes.join('\n---\n'));
  assert.match(notes[0], /^Hết hạn mức mockcli \(báo từ lượt của coder-01\): tạm dừng coder-01 reviewer-01 tới giờ hồi/);
  assert.doesNotMatch(notes[0], /tester-01|coder-02/);

  p.once();
  assert.equal(p.notifications().length, 1, 'không báo lại khi .turn không đổi');

  const lint = p.lint().stdout;
  assert.match(lint, /^- ! agent tester-01 đang tạm dừng/m);
  assert.doesNotMatch(lint, /agent coder-01 đang tạm dừng|agent reviewer-01 đang tạm dừng/, 'tạm dừng vì hạn mức tự hết, không báo là bất thường');
});

test('watch.sh: tới giờ hồi hạn mức thì tự cho chạy lại (một tin gộp), agent tạm dừng vì lý do khác vẫn giữ', t => {
  const p = makeProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'in_dev'), 'F-001-a/tasks/T-01.md': task('T-01', 'coder-01') });
  const until = nowSecs() + 2 * SECS_PER_HOUR;
  p.turn('coder-01', { reason: 'quota', retryAfter: until, files: 0 });
  fs.writeFileSync(p.runFile('tester-01.paused'), '01/01 00:00 lỗi đăng nhập mockcli\n');
  p.once();
  assert.equal(p.calls().length, 0, 'đang chờ hạn mức thì không đánh thức');

  const past = nowSecs() - 5;
  for (const id of ['coder-01', 'reviewer-01']) fs.writeFileSync(p.runFile(`${id}.paused`), `01/12 10:00 hết hạn mức mockcli until=${past}\n`);
  const resumed = p.once();
  assert.equal(p.hasRun('coder-01.paused'), false);
  assert.equal(p.hasRun('reviewer-01.paused'), false);
  assert.ok(p.hasRun('tester-01.paused'));
  const back = p.notificationsMatching(/^Hết giờ chờ hạn mức/);
  assert.equal(back.length, 1);
  assert.match(back[0], /watch\.sh cho chạy lại: coder-01 reviewer-01 \(/);
  assert.match(resumed.stdout, /Đánh thức coder-01/, 'việc đang chờ được giao ngay sau khi hết giờ chờ');
  assert.equal(p.calls().length, 1);
  assert.equal(p.notificationsMatching(/^Hết hạn mức/).length, 1, 'không tạm dừng lại vì .turn cũ đã xét');
});

test('watch.sh: quota không nói giờ hồi thì chờ một giờ; giờ hồi đã qua thì không tạm dừng mà chạy lại một lần như lỗi thoáng qua', t => {
  const noTime = makeProject(t);
  noTime.turn('coder-01', { reason: 'quota', retryAfter: 0, files: 0 });
  const before = nowSecs();
  noTime.once();
  const until = Number(/until=(\d+)/.exec(noTime.readRun('coder-01.paused'))[1]);
  assert.ok(until >= before + SECS_PER_HOUR && until <= nowSecs() + SECS_PER_HOUR, `until=${until}`);

  const past = projectWithWokenCoder(t);
  past.turn('coder-01', { reason: 'quota', retryAfter: nowSecs() - 100, exit: 1 });
  const r = past.once();
  assert.equal(past.hasRun('coder-01.paused'), false);
  assert.deepEqual(past.notificationsMatching(/Hết hạn mức/), []);
  assert.match(r.stdout, /Chạy lại coder-01 một lần: lượt trước bị ngắt \(quota, mã 1\)/);
  assert.equal(past.calls().length, 2);
});

// ---------- Việc chờ Đại ca: dòng "Chờ bạn" của Master ----------

const WAIT_LINE = 'Chờ bạn: chọn phương án A hay B cho F-007';

test('watch.sh: dòng "Chờ bạn" của Master để yên từ 60 giây mới tính là chờ Đại ca (báo một lần, STATUS.md có mục)', t => {
  const p = makeProject(t);
  const now = p.runFile('master-01.now');
  fs.writeFileSync(now, `${WAIT_LINE}\n`);
  p.once();
  assert.deepEqual(p.notificationsMatching(/Cần bạn/), [], 'mới ghi: Master có thể đang chuyển bước');
  assert.match(p.status(), /## Chờ bạn\n\nKhông có\./);

  p.touch(now, 120);
  p.once();
  const notes = p.notificationsMatching(/^Cần bạn:/);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /\n- \[master-01\] Chờ bạn: chọn phương án A hay B cho F-007 \(Master đang chờ, trả lời trong phiên chat của master-01\)/);
  assert.match(p.status(), /## Chờ bạn\n\n- \[master-01\] Chờ bạn: chọn phương án A/);
  assert.doesNotMatch(p.status(), /## Chờ bạn\n\nKhông có\./);

  p.once();
  assert.equal(p.notificationsMatching(/^Cần bạn:/).length, 1, 'cùng nội dung thì không báo lại');
  fs.writeFileSync(now, `${WAIT_LINE}\n`);
  p.touch(now, 120);
  p.once();
  assert.equal(p.notificationsMatching(/^Cần bạn:/).length, 1, 'ghi lại đúng dòng cũ (đổi giờ sửa) cũng không báo lại');

  fs.writeFileSync(now, 'Chờ bạn: duyệt SPEC F-008\n');
  p.touch(now, 120);
  p.once();
  assert.equal(p.notificationsMatching(/^Cần bạn:/).length, 2, 'nội dung đổi thì báo');

  fs.rmSync(now);
  p.once();
  assert.equal(p.hasRun('owner.sig'), false, 'hết chờ thì xoá chữ ký, lần chờ sau báo lại');
  assert.match(p.status(), /## Chờ bạn\n\nKhông có\./);
});

test('watch.sh: chỉ .now của Master, dòng đầu bắt đầu bằng "Chờ bạn" (không phân biệt hoa thường); dòng khác thì không tính', t => {
  const p = makeProject(t);
  const files = {
    'master-01.now': 'CHỜ BẠN: chọn nhánh\n',
    'coder-01.now': 'Chờ bạn: tôi là Coder\n',
    'tester-01.now': 'chờ Bạn: tôi là Tester\n',
  };
  p.write(Object.fromEntries(Object.entries(files).map(([name, text]) => [`.run/${name}`, text])));
  for (const name of Object.keys(files)) p.touch(p.runFile(name), 300);
  p.once();
  const notes = p.notificationsMatching(/^Cần bạn:/);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /\[master-01\] CHỜ BẠN: chọn nhánh/);
  assert.doesNotMatch(notes[0], /Coder|Tester/);

  fs.writeFileSync(p.runFile('master-01.now'), 'Đang làm rõ yêu cầu, chờ bạn trả lời sau\n');
  p.touch(p.runFile('master-01.now'), 300);
  p.once();
  assert.equal(p.hasRun('owner.sig'), false, 'chữ "chờ bạn" không ở đầu dòng thì không phải tín hiệu');
});

test('watch.sh: .now nhắc tính năng đã có file to: owner thì không tính trùng; nhắc tính năng khác thì vẫn tính', t => {
  const p = makeProject(t);
  p.write({ 'F-001-a/SPEC.md': spec('F-001', 'acceptance', '', '', 'owner') });
  const now = p.runFile('master-01.now');
  fs.writeFileSync(now, 'Chờ bạn: nghiệm thu F-001\n');
  p.touch(now, 300);
  p.once();
  let notes = p.notificationsMatching(/^Cần bạn:/);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Xong, chờ bạn nghiệm thu/);
  assert.doesNotMatch(notes[0], /Master đang chờ/, 'file to: owner đã nói hộ dòng .now');

  fs.writeFileSync(now, 'Chờ bạn: nghiệm thu F-001 và chọn hướng cho F-002\n');
  p.touch(now, 300);
  p.once();
  notes = p.notificationsMatching(/^Cần bạn:/);
  assert.equal(notes.length, 2);
  assert.match(notes[1], /Master đang chờ/, 'F-002 chưa có file to: owner nào');
  assert.match(notes[1], /Xong, chờ bạn nghiệm thu/);
});

// ---------- Nhắc việc chờ Đại ca lâu ----------

test('OWNER_REMIND=1: việc chờ quá 1 giờ thì nhắc một tin gộp kèm số giờ đã chờ, chờ thêm 1 giờ mới nhắc lại, hết chờ thì xoá mốc', t => {
  const p = makeProject(t, { projectConf: 'OWNER_REMIND=1\n' });
  const now = p.runFile('master-01.now');
  fs.writeFileSync(now, `${WAIT_LINE}\n`);
  p.touch(now, 2 * SECS_PER_HOUR + 60);
  p.once();
  assert.equal(p.notificationsMatching(/^Cần bạn:/).length, 1);
  const reminders = p.notificationsMatching(/^Nhắc: việc chờ Đại ca đã quá 1 giờ/);
  assert.equal(reminders.length, 1, p.notifications().join('\n---\n'));
  assert.match(reminders[0], /- \[master-01\] Chờ bạn: chọn phương án A hay B cho F-007 .*\(đã chờ 2 giờ\)/);
  assert.match(p.readRun('owner.remind'), /^\d+\n$/);

  p.once();
  assert.equal(p.notificationsMatching(/^Nhắc:/).length, 1, 'chưa tới OWNER_REMIND giờ kể từ lần nhắc');

  fs.writeFileSync(p.runFile('owner.remind'), `${nowSecs() - SECS_PER_HOUR - 60}\n`);
  p.once();
  assert.equal(p.notificationsMatching(/^Nhắc:/).length, 2, 'đủ một giờ kể từ lần nhắc thì nhắc lại');

  fs.rmSync(now);
  p.once();
  assert.equal(p.hasRun('owner.remind'), false);
});

test('OWNER_REMIND: mặc định 4 giờ (project.conf không có khoá); file to: owner cũng được nhắc; 0 là tắt', t => {
  const defaults = makeProject(t);
  const now = defaults.runFile('master-01.now');
  fs.writeFileSync(now, `${WAIT_LINE}\n`);
  defaults.touch(now, 2 * SECS_PER_HOUR);
  defaults.once();
  assert.deepEqual(defaults.notificationsMatching(/^Nhắc:/), [], 'mới 2 giờ, dưới mức mặc định 4 giờ');
  defaults.touch(now, 5 * SECS_PER_HOUR);
  defaults.once();
  const reminders = defaults.notificationsMatching(/^Nhắc: việc chờ Đại ca đã quá 4 giờ/);
  assert.equal(reminders.length, 1);
  assert.match(reminders[0], /\(đã chờ 5 giờ\)/);

  const files = makeProject(t, { projectConf: 'OWNER_REMIND=1\n' });
  files.write({ 'F-001-a/SPEC.md': spec('F-001', 'review', '', '', 'owner') });
  files.touch(path.join(files.wf, 'F-001-a', 'SPEC.md'), 3 * SECS_PER_HOUR);
  files.once();
  const fileRemind = files.notificationsMatching(/^Nhắc:/);
  assert.equal(fileRemind.length, 1);
  assert.match(fileRemind[0], /\[F-001\] Tài liệu chờ bạn duyệt .*\(đã chờ 3 giờ\)/);

  const off = makeProject(t, { projectConf: 'OWNER_REMIND=0\n' });
  fs.writeFileSync(off.runFile('master-01.now'), `${WAIT_LINE}\n`);
  off.touch(off.runFile('master-01.now'), 10 * SECS_PER_HOUR);
  fs.writeFileSync(off.runFile('owner.remind'), '1\n');
  off.once();
  assert.deepEqual(off.notificationsMatching(/^Nhắc:/), []);
  assert.equal(off.hasRun('owner.remind'), false, 'tắt nhắc thì xoá mốc cũ');
  assert.equal(off.notificationsMatching(/^Cần bạn:/).length, 1, 'tắt nhắc không tắt báo lần đầu');
});

// ---------- lint: mức độ "!" và "~" ----------

function mergeBranch(root, branch) {
  git(root, 'switch', '-q', '-c', branch, 'main');
  fs.writeFileSync(path.join(root, `${branch.replace(/\W/g, '-')}.txt`), `${branch}\n`);
  git(root, 'add', '-A', '--', ':!workflow');
  git(root, 'commit', '-q', '-m', branch);
  git(root, 'switch', '-q', 'main');
  git(root, 'merge', '--no-ff', '-q', '-m', `Merge ${branch}`, branch);
}

// Một dòng "~" (việc treo) và một nhánh đã merge ("~"), cộng một việc giao cho ID lạ ("!")
function projectWithMixedLint(t) {
  const p = makeProject(t);
  mergeBranch(p.root, 'feature/x');
  p.write({
    'F-001-a/SPEC.md': spec('F-001', 'in_dev', '', '## Việc treo\n- chờ feature/x: dọn cờ tạm\n'),
    'F-001-a/tasks/T-01.md': task('T-01', 'ghost-99'),
  });
  return p;
}

test('watch.sh --lint: dòng "!" in trước dòng "~" dù sinh ra sau; mã thoát 1 cả khi chỉ có dòng "~"', t => {
  const p = projectWithMixedLint(t);
  const r = p.lint();
  assert.equal(r.status, 1);
  const lines = r.stdout.split('\n').filter(l => l.startsWith('- '));
  const blocking = lines.filter(l => l.startsWith('- ! '));
  const housekeeping = lines.filter(l => l.startsWith('- ~ '));
  assert.equal(blocking.length, 1, r.stdout);
  assert.match(blocking[0], /T-01\.md`: to: ghost-99 không có trong agents\.txt/);
  assert.equal(housekeeping.length, 2, r.stdout);
  assert.ok(housekeeping.some(l => /việc treo tới lúc làm, feature\/x đã vào main/.test(l)));
  assert.ok(housekeeping.some(l => /nhánh feature\/x đã merge vào main/.test(l)));
  assert.ok(lines.lastIndexOf(blocking[0]) < lines.indexOf(housekeeping[0]), '"!" trước "~"');
  assert.equal(lines.length, 3, 'không dòng nào thiếu tiền tố');

  fs.rmSync(path.join(p.wf, 'F-001-a', 'tasks', 'T-01.md'));
  const onlyHouse = p.lint();
  assert.equal(onlyHouse.status, 1, 'như bản cũ: có dòng nào cũng mã 1');
  assert.doesNotMatch(onlyHouse.stdout, /- ! /);

  fs.rmSync(path.join(p.wf, 'F-001-a'), { recursive: true });
  git(p.root, 'branch', '-q', '-D', 'feature/x');
  const clean = p.lint();
  assert.equal(clean.status, 0, clean.stdout);
  assert.match(clean.stdout, /Không có gì bất thường/);
});

test('watch.sh: lint.txt và STATUS.md tách "!" (chặn) với "~" (dọn dẹp, gom một mục); dòng lint chưa có tiền tố coi là "!"', t => {
  const p = projectWithMixedLint(t);
  p.once();
  const lintLines = p.readRun('lint.txt').split('\n').filter(Boolean);
  assert.match(lintLines[0], /^! `F-001-a\/tasks\/T-01\.md`: to: ghost-99/);
  assert.ok(lintLines.slice(1).every(l => l.startsWith('~ ')));
  const status = p.status();
  assert.match(status, /## Bất thường\n\n- `F-001-a\/tasks\/T-01\.md`: to: ghost-99.*\n- Dọn dẹp, không gấp \(2 dòng\):\n  - /);
});

test('watch.sh: chỉ báo "Bất thường cần xử lý" khi tập dòng "!" đổi; dòng "~" không vào tin đó; hết "!" thì xoá chữ ký', t => {
  const p = projectWithMixedLint(t);
  p.once();
  let notes = p.notificationsMatching(/^Bất thường cần xử lý/);
  assert.equal(notes.length, 1, p.notifications().join('\n---\n'));
  assert.match(notes[0], /\n- F-001-a\/tasks\/T-01\.md: to: ghost-99 không có trong agents\.txt/);
  assert.doesNotMatch(notes[0], /việc treo|feature\/x/, 'dòng dọn dẹp không nằm trong tin chặn tiến độ');

  p.once();
  p.once();
  assert.equal(p.notificationsMatching(/^Bất thường cần xử lý/).length, 1, 'tập "!" không đổi thì không báo lại');

  p.write({ 'F-001-a/tasks/T-02.md': task('T-02', 'ghost-98') });
  p.once();
  notes = p.notificationsMatching(/^Bất thường cần xử lý/);
  assert.equal(notes.length, 2);
  assert.match(notes[1], /ghost-99[\s\S]*ghost-98|ghost-98[\s\S]*ghost-99/);

  fs.rmSync(path.join(p.wf, 'F-001-a', 'tasks', 'T-01.md'));
  fs.rmSync(path.join(p.wf, 'F-001-a', 'tasks', 'T-02.md'));
  p.once();
  assert.equal(p.hasRun('lint.sig'), false);
  assert.equal(p.notificationsMatching(/^Bất thường cần xử lý/).length, 2, 'hết "!" thì không báo gì thêm');

  p.write({ 'F-001-a/tasks/T-03.md': task('T-03', 'ghost-99') });
  p.once();
  assert.equal(p.notificationsMatching(/^Bất thường cần xử lý/).length, 3, 'lỗi quay lại thì báo lại');
});

test('watch.sh: dòng "~" chỉ báo bằng số dòng, tối đa một lần mỗi ngày (.run/lint.house)', t => {
  const p = projectWithMixedLint(t);
  p.once();
  let house = p.notificationsMatching(/^Dọn dẹp:/);
  assert.equal(house.length, 1);
  assert.match(house[0], /^Dọn dẹp: 2 dòng \(nhánh đã merge, việc treo tới lúc làm, khoá slot mồ côi…\), không gấp\./);
  assert.doesNotMatch(house[0], /feature\/x/, 'chỉ báo số, không gửi lại cả danh sách');
  assert.match(p.readRun('lint.house'), /^\d{8}\n$/);

  mergeBranch(p.root, 'feature/y');
  p.once();
  assert.equal(p.notificationsMatching(/^Dọn dẹp:/).length, 1, 'thêm dòng "~" trong cùng ngày không báo lại');
  assert.match(p.readRun('lint.txt'), /feature\/y/);

  fs.writeFileSync(p.runFile('lint.house'), '20000101\n');
  p.once();
  house = p.notificationsMatching(/^Dọn dẹp:/);
  assert.equal(house.length, 2, 'sang ngày khác thì báo lại');
  assert.match(house[1], /^Dọn dẹp: 3 dòng/);
  assert.equal(p.notificationsMatching(/^Bất thường cần xử lý/).length, 1, 'dòng "~" không kéo theo tin "!"');
});

test('watch.sh: chỉ có dòng "~" thì không báo "Bất thường cần xử lý", chỉ có tin dọn dẹp', t => {
  const p = makeProject(t);
  p.write({ 'DECISIONS.kit-new.md': '# bản mới\n' });
  p.once();
  assert.deepEqual(p.notificationsMatching(/^Bất thường cần xử lý/), []);
  assert.equal(p.notificationsMatching(/^Dọn dẹp: 1 dòng/).length, 1);
  assert.equal(p.hasRun('lint.sig'), false);
});

// ---------- lint: khoá slot mồ côi, DECISIONS.kit-new.md, agent tạm dừng ----------

test('watch.sh --lint: khoá slot mà worktree giữ không còn là dòng "~" (chỉ báo, không xoá); khoá còn worktree thì im', t => {
  const p = makeProject(t);
  const gone = path.join(p.base, 'worktree-da-xoa');
  p.write({
    '.run/slots/3/holder': `worktree=${gone}\nunit=api\nat=1000\n`,
    '.run/slots/4/holder': `worktree=${p.root}\nunit=api\nat=1000\n`,
    '.run/slots/5/holder': '',
    '.run/slots/6/holder': `worktree=${gone}\nshared=${p.root}\nunit=api\nat=1000\n`,
  });
  const r = p.lint();
  assert.equal(r.status, 1);
  assert.match(r.stdout, new RegExp(`^- ~ slot 3: khoá mồ côi \\(worktree ${gone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} không còn\\), run\\.sh slot sẽ tự lấy lại$`, 'm'));
  assert.doesNotMatch(r.stdout, /slot 4|slot 5|slot 6/);
  assert.ok(p.hasRun('slots/3/holder'), 'lint không xoá khoá');
  assert.doesNotMatch(r.stdout, /^- ! /m);
});

test('watch.sh --lint: có DECISIONS.kit-new.md thì thêm dòng "~" nhắc Master tách luật chung rồi xoá file; không có thì im', t => {
  const p = makeProject(t);
  assert.match(p.lint().stdout, /Không có gì bất thường/);
  p.write({ 'DECISIONS.kit-new.md': '# bản mới\n' });
  const r = p.lint();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^- ~ DECISIONS\.kit-new\.md: bản cài theo khuôn cũ, Master tách luật chung theo KIT-CHANGES\.md rồi xoá file này$/m);
  assert.doesNotMatch(r.stdout, /^- ! /m);
});

test('watch.sh --lint: agent tạm dừng chờ Đại ca là "!"; tạm dừng vì hạn mức (có until=) và ID lạ thì im', t => {
  const p = makeProject(t);
  p.write({
    '.run/coder-01.paused': '01/12 09:00 đánh thức 6 lần trong 1 giờ mà vẫn còn việc chờ\n',
    '.run/tester-01.paused': `01/12 09:00 hết hạn mức mockcli until=${nowSecs() + SECS_PER_DAY}\n`,
    '.run/ghost-77.paused': '01/12 09:00 không ai biết\n',
  });
  const r = p.lint();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^- ! agent coder-01 đang tạm dừng: 01\/12 09:00 đánh thức 6 lần trong 1 giờ mà vẫn còn việc chờ; xong thì chạy: sh workflow\/watch\.sh --resume coder-01$/m);
  assert.doesNotMatch(r.stdout, /tester-01|ghost-77/);
});
