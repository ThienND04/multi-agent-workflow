'use strict';

// sandbox.excludedCommands của .claude/settings.json: agent.sh và watch.sh phải chạy ngoài sandbox của Claude Code
// (worker nền spawn trong sandbox bị giết khi lệnh kết thúc). Kiểm file của kit và việc update-kit gộp khoá này vào
// dự án đã cài mà không đụng cấu hình sandbox riêng của dự án.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const KIT_EXCLUDED = ['sh workflow/agent.sh *', 'sh workflow/watch.sh *'];

function run(cmd, args) {
  const env = { ...process.env };
  for (const key of ['CLAUDE_PROJECT_DIR', 'GEMINI_PROJECT_DIR', 'OWNER_PUSH']) delete env[key];
  return cp.spawnSync(cmd, args, { encoding: 'utf8', env });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

function installedProject(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-sandbox-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo]);
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  return { repo, settingsPath: path.join(repo, '.claude', 'settings.json') };
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function updateKit(repo, settingsPath) {
  const r = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repo]);
  assert.equal(r.status, 0, r.stderr);
  return readJson(settingsPath);
}

test('settings.json của kit: sandbox.excludedCommands có agent.sh và watch.sh, không bật hay tắt sandbox', () => {
  const settings = readJson(path.join(KIT_DIR, '.claude', 'settings.json'));
  assert.deepEqual(settings.sandbox.excludedCommands, KIT_EXCLUDED);
  assert.deepEqual(Object.keys(settings.sandbox), ['excludedCommands']);
  assert.ok(settings.permissions.allow.includes('Bash(sh workflow/run.sh slot-free *)'), 'permissions.allow phải cho phép run.sh slot-free');
});

test('update-kit: dự án cũ chưa có khối sandbox nhận excludedCommands của kit, chạy lại không nhân đôi', t => {
  const { repo, settingsPath } = installedProject(t);
  const old = readJson(settingsPath);
  delete old.sandbox;
  fs.writeFileSync(settingsPath, JSON.stringify(old, null, 2));

  let merged = updateKit(repo, settingsPath);
  assert.deepEqual(merged.sandbox.excludedCommands, KIT_EXCLUDED);
  const afterFirst = fs.readFileSync(settingsPath, 'utf8');
  merged = updateKit(repo, settingsPath);
  assert.deepEqual(merged.sandbox.excludedCommands, KIT_EXCLUDED);
  assert.equal(fs.readFileSync(settingsPath, 'utf8'), afterFirst, 'chạy lại không đổi file');
});

test('update-kit: giữ khoá sandbox riêng của dự án và mục excludedCommands của team, chỉ thêm mục còn thiếu', t => {
  const { repo, settingsPath } = installedProject(t);
  const team = readJson(settingsPath);
  team.sandbox = {
    enabled: true,
    allowUnsandboxedCommands: false,
    network: { allowedDomains: ['example.com'] },
    excludedCommands: ['docker *', 'sh workflow/agent.sh *'],
  };
  fs.writeFileSync(settingsPath, JSON.stringify(team, null, 2));

  const merged = updateKit(repo, settingsPath);
  assert.deepEqual(merged.sandbox.excludedCommands, ['docker *', 'sh workflow/agent.sh *', 'sh workflow/watch.sh *']);
  assert.equal(merged.sandbox.enabled, true);
  assert.equal(merged.sandbox.allowUnsandboxedCommands, false);
  assert.deepEqual(merged.sandbox.network, { allowedDomains: ['example.com'] });
});

test('update-kit: khối sandbox của dự án có khoá khác nhưng chưa có excludedCommands thì thêm mảng, giữ khoá đó', t => {
  const { repo, settingsPath } = installedProject(t);
  const team = readJson(settingsPath);
  team.sandbox = { enabled: true };
  fs.writeFileSync(settingsPath, JSON.stringify(team, null, 2));

  const merged = updateKit(repo, settingsPath);
  assert.equal(merged.sandbox.enabled, true);
  assert.deepEqual(merged.sandbox.excludedCommands, KIT_EXCLUDED);
});

test('update-kit: khối sandbox hỏng (không phải object) thì để nguyên cho người gộp tay', t => {
  const { repo, settingsPath } = installedProject(t);
  const team = readJson(settingsPath);
  team.sandbox = 'bad';
  fs.writeFileSync(settingsPath, JSON.stringify(team, null, 2));

  assert.equal(updateKit(repo, settingsPath).sandbox, 'bad');
});
