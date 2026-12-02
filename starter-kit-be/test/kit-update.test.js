'use strict';

// update-kit: in các mục KIT-CHANGES mới hơn bản đã cài, ghi workflow/.kit-version, để DECISIONS.kit-new.md khi
// DECISIONS.md còn khuôn cũ; tài liệu tham chiếu đúng mục DECISIONS.md, số động từ của run.sh khớp tài liệu.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const OLD_LAYOUT_MARK = 'Nguồn duy nhất; file vai chỉ trỏ về đây';

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function installedProject(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-kitupd-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = (...args) => run('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# p\n');
  g('add', 'README.md');
  g('commit', '-q', '-m', 'init');
  const res = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), dir]);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  return dir;
}

const update = dir => run('sh', [path.join(KIT_DIR, 'update-kit.sh'), dir]);
const kitVersion = () => fs.readFileSync(path.join(KIT_DIR, 'workflow', '.kit-version'), 'utf8').trim();

test('KIT-CHANGES: mục mới nhất khớp workflow/.kit-version, mỗi mục có "Việc cho dự án"', () => {
  const changes = fs.readFileSync(path.join(KIT_DIR, 'KIT-CHANGES.md'), 'utf8');
  const headings = changes.split('\n').filter(l => l.startsWith('## '));
  assert.ok(headings.length >= 2);
  assert.equal(headings[0].split(' ')[1], kitVersion());
  const versions = headings.map(h => h.split(' ')[1]);
  assert.deepEqual([...versions].sort().reverse(), versions, 'mục phải xếp mới nhất trước');
  for (const part of changes.split(/^## /m).slice(1)) assert.match(part, /Việc cho dự án/);
});

test('cài mới có .kit-version; update-kit bản đã mới thì không in lại thay đổi', t => {
  const dir = installedProject(t);
  const ver = path.join(dir, 'workflow', '.kit-version');
  assert.equal(fs.readFileSync(ver, 'utf8').trim(), kitVersion());
  const res = update(dir);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.doesNotMatch(res.stdout, /Thay đổi của kit từ bản/);
});

test('update-kit bản cũ: in đúng các mục mới hơn, rồi ghi .kit-version mới', t => {
  const dir = installedProject(t);
  const ver = path.join(dir, 'workflow', '.kit-version');
  fs.writeFileSync(ver, '2026.12.01.03\n');
  const res = update(dir);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /Thay đổi của kit từ bản 2026\.12\.01\.03 tới /);
  assert.match(res.stdout, /## 2026\.12\.02\.03 /);
  assert.match(res.stdout, /## 2026\.12\.02\.02 /);
  assert.doesNotMatch(res.stdout, /## 2026\.12\.01\.03 /);
  assert.doesNotMatch(res.stdout, /## 2026\.12\.01\.01 /);
  assert.equal(fs.readFileSync(ver, 'utf8').trim(), kitVersion());
});

test('update-kit bản chưa từng ghi phiên bản: in hết các mục', t => {
  const dir = installedProject(t);
  fs.rmSync(path.join(dir, 'workflow', '.kit-version'));
  const res = update(dir);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /từ bản chưa ghi/);
  assert.match(res.stdout, /## 2026\.12\.01\.01 /);
});

test('--dry-run: in thay đổi nhưng không ghi .kit-version', t => {
  const dir = installedProject(t);
  const ver = path.join(dir, 'workflow', '.kit-version');
  fs.writeFileSync(ver, '2026.12.01.01\n');
  const res = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), dir, '--dry-run']);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /## 2026\.12\.02\.03 /);
  assert.equal(fs.readFileSync(ver, 'utf8').trim(), '2026.12.01.01');
});

test('DECISIONS.md khuôn cũ: update để DECISIONS.kit-new.md, không ghi đè; khuôn mới thì không để', t => {
  const dir = installedProject(t);
  const decisions = path.join(dir, 'workflow', 'DECISIONS.md');
  const kitNew = path.join(dir, 'workflow', 'DECISIONS.kit-new.md');
  assert.equal(fs.existsSync(kitNew), false);

  fs.writeFileSync(decisions, `# Quyết định\n\n## 3. Kiểm thật\n\n${OLD_LAYOUT_MARK}. Dữ liệu riêng của dự án.\n`);
  const res = update(dir);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /DECISIONS\.md của dự án còn khuôn cũ/);
  assert.match(fs.readFileSync(decisions, 'utf8'), /Dữ liệu riêng của dự án/);
  assert.equal(fs.readFileSync(kitNew, 'utf8'), fs.readFileSync(path.join(KIT_DIR, 'workflow', 'DECISIONS.md'), 'utf8'));

  fs.rmSync(kitNew);
  fs.copyFileSync(path.join(KIT_DIR, 'workflow', 'DECISIONS.md'), decisions);
  update(dir);
  assert.equal(fs.existsSync(kitNew), false);
});

test('watch.sh --lint nhắc DECISIONS.kit-new.md bằng dòng "~" (dọn dẹp, không chặn)', t => {
  const dir = installedProject(t);
  fs.writeFileSync(path.join(dir, 'workflow', 'DECISIONS.kit-new.md'), '# mới\n');
  const res = run('sh', [path.join(dir, 'workflow', 'watch.sh'), '--lint'], { cwd: dir });
  assert.match(res.stdout, /~ DECISIONS\.kit-new\.md/);
});

test('tài liệu: tham chiếu "DECISIONS.md mục N" trỏ tới mục có thật, không còn mục đã chuyển sang checks.md', () => {
  const decisions = fs.readFileSync(path.join(KIT_DIR, 'workflow', 'DECISIONS.md'), 'utf8');
  const sections = new Set([...decisions.matchAll(/^## (\d+)\./gm)].map(m => m[1]));
  const files = [path.join(KIT_DIR, 'AGENTS.md'), path.join(KIT_DIR, 'README.md')];
  for (const dir of ['roles', 'stack']) {
    const base = path.join(KIT_DIR, 'workflow', dir);
    for (const f of fs.readdirSync(base)) if (f.endsWith('.md')) files.push(path.join(base, f));
  }
  const moved = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/DECISIONS\.md[^\n]{0,12}?mục (\d+)/g)) {
      if (!sections.has(m[1])) moved.push(`${path.relative(KIT_DIR, f)}: ${m[0]}`);
    }
  }
  assert.deepEqual(moved, []);
  // Mục 3 (kiểm thật) và 6 (review) đã chuyển: DECISIONS.md không còn mang luật chung
  assert.doesNotMatch(decisions, new RegExp(OLD_LAYOUT_MARK));
});

test('tài liệu: số và danh sách động từ của run.sh khớp check_verb', () => {
  const runSh = fs.readFileSync(path.join(KIT_DIR, 'workflow', 'run.sh'), 'utf8');
  const verbs = runSh.match(/check_verb\(\) \{\n\s+case \$1 in\n\s+([a-z0-9|-]+)\)/)[1].split('|');
  assert.ok(verbs.includes('slot-free') && verbs.includes('suite'));
  const count = verbs.length;
  const docs = ['README.md', 'AGENTS.md', 'workflow/roles/checks.md', 'workflow/stack/README.md', 'workflow/DECISIONS.md']
    .map(f => [f, fs.readFileSync(path.join(KIT_DIR, f), 'utf8')]);
  for (const [f, text] of docs) {
    for (const m of text.matchAll(/(\d+) động từ/g)) assert.equal(Number(m[1]), count, `${f}: "${m[0]}" lệch ${count} động từ của run.sh`);
  }
  const readme = docs[0][1];
  for (const v of verbs) assert.ok(readme.includes('`' + v + '`'), `README.md thiếu động từ ${v}`);
});
