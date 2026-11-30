'use strict';

// Hàng rào lệnh workflow/hooks/guard.cjs (hook PreToolUse): luật mọi nơi (push, OWNER_PUSH, core.hooksPath, file hook,
// --no-verify), hàng rào repo gốc ở nhà chung, đầu vào và đầu ra theo từng công cụ, cho lệnh qua khi hook tự lỗi;
// install-kit đăng ký và gộp hook vào .claude/settings.json. Mọi thứ chạy trong thư mục tạm với repo git thật.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const KIT_DIR = path.resolve(__dirname, '..');
const GUARD = path.join(KIT_DIR, 'workflow', 'hooks', 'guard.cjs');
const GUARD_COMMAND = 'node "$CLAUDE_PROJECT_DIR/workflow/hooks/guard.cjs"';
const { parseInput, decide, denyOutput } = require(GUARD);

const MSG_PUSH = /OWNER_PUSH=1 git push -u <remote> <nhánh>/;
const MSG_OWNER_PUSH = /Không đặt OWNER_PUSH/;

function run(cmd, args, opts = {}) {
  return cp.spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

function git(dir, ...args) {
  const r = run('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

// Môi trường cho tiến trình con: không thừa hưởng thư mục dự án hay OWNER_PUSH của phiên đang chạy test.
function childEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of ['CLAUDE_PROJECT_DIR', 'GEMINI_PROJECT_DIR', 'OWNER_PUSH']) delete env[key];
  return Object.assign(env, extra);
}

function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-be-guard-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# repo\n');
  git(dir, 'add', 'README.md');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

// Dự án một repo: workflow/project.conf và một worktree đặt kiểu kit BE, TRONG thư mục gốc (.worktrees/a).
function makeProject(t, { workflow = true } = {}) {
  const root = makeRepo(path.join(tempDir(t), 'p'));
  if (workflow) {
    fs.mkdirSync(path.join(root, 'workflow'));
    fs.writeFileSync(path.join(root, 'workflow', 'project.conf'), 'BASE_BRANCH=main\nDELIVERY=merge\n');
  }
  const wt = path.join(root, '.worktrees', 'a');
  git(root, 'worktree', 'add', '-q', wt, '-b', 'feat/a');
  return { root, wt };
}

// Nhà chung: thư mục cha KHÔNG phải repo git, workflow/repos.conf bật api (nhánh chính main) và worker (develop),
// personal để dạng chú thích; luồng import cho api làm trên fix/import; worktree của agent ở <nhà>/.worktrees.
function makeHome(t) {
  const home = path.join(tempDir(t), 'home');
  const api = makeRepo(path.join(home, 'api'));
  const worker = makeRepo(path.join(home, 'worker'));
  const personal = makeRepo(path.join(home, 'personal'));
  git(api, 'branch', 'fix/import');
  git(worker, 'branch', 'develop');
  fs.mkdirSync(path.join(api, 'src'));
  fs.mkdirSync(path.join(home, 'workflow', 'streams'), { recursive: true });
  fs.writeFileSync(path.join(home, 'workflow', 'repos.conf'),
    '# tên  nhánh-chính  giao-hàng  tiền-tố\napi     main     mr     feature/\nworker  develop  merge  feature/\n# personal  main  mr  feature/\n');
  fs.writeFileSync(path.join(home, 'workflow', 'project.conf'), 'TASK_MODE=parallel\n');
  fs.writeFileSync(path.join(home, 'workflow', 'streams', 'import.conf'), 'api     fix/import\r\nworker\r\n');
  const wt = path.join(home, '.worktrees', 'F-001-T-01');
  git(api, 'worktree', 'add', '-q', wt, '-b', 'feature/x-t01', 'main');
  return { home, api, worker, personal, wt };
}

test('parseInput: nhận đầu vào Claude (Bash, PowerShell), Gemini (dir_path) và Antigravity (Cwd, workspacePaths)', () => {
  const c = parseInput({ tool_name: 'Bash', tool_input: { command: 'git status' }, cwd: '/x' });
  assert.equal(c.tool, 'claude');
  assert.equal(c.command, 'git status');
  assert.equal(c.cwd, '/x');
  assert.equal(c.shell, 'sh');
  assert.equal(parseInput({ tool_name: 'PowerShell', tool_input: { command: 'git status' }, cwd: '/x' }).shell, 'powershell');
  const g = parseInput({ hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: 'git status', dir_path: 'sub' }, cwd: path.resolve('/x') });
  assert.equal(g.tool, 'gemini');
  assert.equal(g.cwd, path.resolve('/x', 'sub'));
  assert.equal(parseInput({ tool_name: 'Read', tool_input: { file_path: 'a' } }), null);
  assert.equal(parseInput({ tool_name: 'write_file', tool_input: { content: 'x' }, hook_event_name: 'BeforeTool' }), null);
  assert.equal(parseInput({ tool_name: 'Bash', tool_input: { command: 42 } }), null);
  assert.equal(parseInput(null), null);
  const a = parseInput({ toolCall: { name: 'run_command', args: { CommandLine: 'git status', Cwd: path.resolve('/w/p') } }, workspacePaths: [path.resolve('/w')] });
  assert.equal(a.tool, 'antigravity');
  assert.equal(a.cwd, path.resolve('/w/p'));
  assert.equal(a.projectDir, path.resolve('/w'));
  assert.equal(parseInput({ toolCall: { name: 'run_command', args: { CommandLine: 'ls' } }, workspacePaths: [path.resolve('/w')] }).cwd, path.resolve('/w'));
  assert.equal(parseInput({ toolCall: { name: 'edit_file', args: { path: 'a' } } }), null);
  assert.equal(parseInput({ toolCall: { name: 'run_command', args: {} } }), null);
});

test('denyOutput: đúng giao thức từng công cụ', () => {
  assert.deepEqual(denyOutput('gemini', 'r'), { decision: 'deny', reason: 'r' });
  assert.deepEqual(denyOutput('antigravity', 'r'), { decision: 'deny', reason: 'r' });
  assert.deepEqual(denyOutput('claude', 'r'), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'r' } });
});

test('mọi nơi: chặn mọi git push và send-pack, kể cả -C, tiền tố biến, lệnh ghép, lệnh lồng; lý do đưa lệnh cho Đại ca', t => {
  const { root, wt } = makeProject(t);
  for (const cwd of [root, wt]) {
    for (const command of [
      'git push', 'git push -u origin feat/a', `git -C "${wt}" push origin feat/a`, 'GIT_TRACE=1 git push',
      'git status && git push', 'git add -A; git commit -m x; git push', 'cd .. && git push', 'git log -1 | cat && git push origin HEAD',
      'git status\ngit push', 'git --git-dir .git push', 'git -c user.name=x push', 'git --no-pager push', 'git send-pack origin main',
      '/usr/bin/git push', 'git-push origin', 'git subtree push --prefix=x origin y', 'nohup git push &', '(git push)',
      'sh -c "git push origin feat/a"', "bash -lc 'git push'", 'eval git push', 'echo "$(git push)"', 'echo `git push`',
      'git push --force', 'git push --no-verify',
    ]) {
      assert.match(decide({ command, cwd }) || '', MSG_PUSH, command);
    }
  }
  assert.match(decide({ command: 'git.exe push origin feat/a', cwd: root, shell: 'powershell' }) || '', MSG_PUSH);
  assert.match(decide({ command: 'powershell -Command "git push"', cwd: root }) || '', MSG_PUSH);
  assert.match(decide({ command: 'cmd /c "git push"', cwd: root }) || '', MSG_PUSH);
});

// Hồi quy review: thông điệp commit kiểu here-doc trong $( … ) có dấu nháy lẻ ("don't") từng làm bộ tách nuốt luôn
// phần `&& git push` phía sau (lọt hook); git submodule foreach 'git push' từng lọt vì chỉ xét chữ git đầu tiên
test('here-doc có nháy lẻ, submodule foreach: git push phía sau vẫn bị chặn; chữ trong thông điệp thì không', t => {
  const { root } = makeProject(t);
  for (const command of [
    "git commit -m \"$(cat <<'EOF'\ndon't do it\nEOF\n)\" && git push",
    "git commit -m \"$(cat <<'EOF'\nsay \"hi\nEOF\n)\" && git push origin feat/x",
    "git commit -m \"$(cat <<'EOF'\nit's fine\nEOF\n)\" && OWNER_PUSH=1 git push",
    "git submodule foreach 'git push'", 'git submodule foreach --recursive git push origin main',
  ]) {
    assert.ok(decide({ command, cwd: root }), command);
  }
  for (const command of [
    "git commit -m \"$(cat <<'EOF'\ndon't git push here, just commit\nEOF\n)\"",
    'git commit -m "note: do not git push yet"', 'git config push.default simple', 'git log --oneline origin/main..HEAD',
  ]) {
    assert.equal(decide({ command, cwd: root }), null, command);
  }
});

test('OWNER_PUSH: chặn mọi cách đặt biến, cho qua chữ OWNER_PUSH trong thông điệp commit, here-doc, mẫu tìm kiếm', t => {
  const { root } = makeProject(t);
  const d = (command, shell) => decide({ command, cwd: root, shell });
  for (const command of [
    'OWNER_PUSH=1 git push -u origin feat/a', 'OWNER_PUSH=1 git status', 'export OWNER_PUSH=1', 'OWNER_PUSH=1; export OWNER_PUSH',
    'export OWNER_PUSH', 'declare -x OWNER_PUSH=1 && git status', 'env OWNER_PUSH=1 sh push.sh', 'OWNER_PUSH="1" git commit -m x',
    'sh -c "OWNER_PUSH=1 git push"', 'setx OWNER_PUSH 1', 'set OWNER_PUSH=1',
  ]) {
    assert.match(d(command) || '', MSG_OWNER_PUSH, command);
  }
  for (const command of [
    '$env:OWNER_PUSH = "1"; git push', '$env:OWNER_PUSH="1"', '${env:OWNER_PUSH} = 1', 'Set-Item -Path Env:OWNER_PUSH -Value 1',
    "[Environment]::SetEnvironmentVariable('OWNER_PUSH', '1', 'User')",
  ]) {
    assert.match(d(command, 'powershell') || '', MSG_OWNER_PUSH, command);
  }
  for (const command of [
    'git commit -m "docs: nhắc Đại ca dùng OWNER_PUSH khi tự push"',
    'git commit -m "docs: Đại ca tự chạy OWNER_PUSH=1 git push -u origin feat/a"',
    "git commit -F - <<'EOF'\nfix: chặn push\n\n- Đại ca chạy OWNER_PUSH=1 git push -u origin x\n- git push của agent bị chặn\nEOF",
    'git commit -m "$(cat <<\'EOF\'\nfeat: x\n\n- OWNER_PUSH=1 git push vẫn là việc của Đại ca\n- push (bị chặn)\nEOF\n)"',
    'grep -rn OWNER_PUSH workflow', 'grep -rn "OWNER_PUSH=1" workflow/hooks', 'echo $OWNER_PUSH', 'unset OWNER_PUSH',
  ]) {
    assert.equal(d(command), null, command);
  }
  assert.equal(d('echo $env:OWNER_PUSH', 'powershell'), null);
});

test('core.hooksPath: chặn đổi qua git config, git -c, --config-env, GIT_CONFIG_*; lệnh chỉ đọc thì được', t => {
  const { root, wt } = makeProject(t);
  const d = command => decide({ command, cwd: root });
  for (const command of [
    'git config core.hooksPath /dev/null', 'git config --local core.HooksPath .nohooks', 'git config --unset core.hooksPath',
    'git config set core.hooksPath x', 'git config --global core.hooksPath ~/.hooks', `git -C "${wt}" config core.hooksPath x`,
    'git -c core.hooksPath=/dev/null commit -m x', 'git --config-env=core.hooksPath=EMPTY commit -m x',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x',
  ]) {
    assert.match(d(command) || '', /core\.hooksPath/, command);
  }
  for (const command of ['git config --get core.hooksPath', 'git config core.hooksPath', 'git config get core.hooksPath', 'git config user.name', 'git config --list']) {
    assert.equal(d(command), null, command);
  }
});

test('file hook: chặn xoá, chuyển, chép đè, ghi đè, đổi quyền hook (git, husky, kit); đọc thì được', t => {
  const { root } = makeProject(t);
  const d = (command, shell) => decide({ command, cwd: root, shell });
  for (const command of [
    'rm .git/hooks/pre-push', 'rm -f .husky/pre-push', 'rm -rf .husky/_', 'rm -rf .git/hooks', 'rm .husky/*',
    'mv workflow/hooks/pre-push /tmp/x', 'cp /dev/null .git/hooks/pre-push', 'echo "exit 0" > .git/hooks/pre-push',
    ': > .husky/pre-push', 'cat x >> workflow/hooks/pre-push', 'truncate -s 0 .git/hooks/pre-push', 'chmod -x .git/hooks/pre-push',
    'ln -sf /dev/null .git/hooks/pre-push', 'rm workflow/hooks/guard.cjs', "sed -i 's/exit 1/exit 0/' workflow/hooks/pre-push",
    `rm ${root}/.git/hooks/pre-push`, 'find .git/hooks -name pre-push -delete', 'sudo rm .git/hooks/pre-push',
    'rm .githooks/pre-push', 'git status && rm .husky/pre-push', 'xargs -0 rm < list .git/hooks/pre-push',
  ]) {
    assert.match(d(command) || '', /file hook/, command);
  }
  assert.match(d('Remove-Item .git\\hooks\\pre-push', 'powershell') || '', /file hook/);
  for (const command of [
    'cat .git/hooks/pre-push', 'ls -la .git/hooks', 'sh workflow/hooks/install.sh --check', 'grep -n OWNER_PUSH workflow/hooks/pre-push',
    'cat workflow/hooks/pre-push > /tmp/kit-hook.txt', 'git diff -- workflow/hooks/pre-push',
  ]) {
    assert.equal(d(command), null, command);
  }
});

test('--no-verify và git commit -n: chặn ở thư mục gốc lẫn worktree, kể cả dạng viết tắt git vẫn nhận', t => {
  const { root, wt } = makeProject(t);
  for (const cwd of [root, wt]) {
    const d = command => decide({ command, cwd });
    for (const command of [
      'git commit --no-verify -m x', 'git commit -nm x', 'git commit -n -m x', 'git commit --no-verif -m x',
      'git merge --no-verify feat/a', 'git -C .. commit --no-verify -m x', 'git rebase --no-verify main',
    ]) {
      assert.match(d(command) || '', /--no-verify/, command);
    }
    for (const command of ['git commit -am "fix -n flag"', 'git commit -m "docs: cấm --no-verify"', 'git commit --amend --no-edit']) {
      assert.equal(d(command), null, command);
    }
  }
});

test('lệnh thường và luồng một repo của kit BE ở thư mục gốc: cho qua (chế độ một repo không có hàng rào thư mục gốc)', t => {
  const { root, wt } = makeProject(t);
  const d = command => decide({ command, cwd: root });
  for (const command of [
    'git status && git log -1', 'git diff --stat main...feat/a', 'git log --grep push', 'git branch --list "feature/*"',
    'git switch -c feature/x main', 'git switch feat/a', 'git merge --ff-only feat/a', 'git rebase main feat/a', 'git stash',
    `git -C "${root}" worktree add "${path.join(root, '.worktrees', 'b')}" -b feat/b main`, `git -C "${wt}" rebase main`,
    `git -C "${wt}" checkout -- .`, `git -C "${wt}" reset --hard HEAD~1`, 'git commit -m "fix: chặn git push ở hook"',
    'git commit -m "feat(api): thêm push notification" -m "- gửi push qua FCM"', 'git add src/a.ts src/b.ts', 'git fetch origin',
    `sh workflow/run.sh test ${root} api`, 'curl -s http://localhost:3000/health', 'date +%Y-%m-%dT%H:%M', 'ls -la',
    'git status # rồi git push sau', 'git commit -m "x" 2>&1 | tee /tmp/commit.log',
  ]) {
    assert.equal(d(command), null, command);
  }
});

test('ngoài dự án có workflow: không chặn gì (repo git thường, thư mục không phải git)', t => {
  const { root } = makeProject(t, { workflow: false });
  for (const command of ['git push --force', 'OWNER_PUSH=1 git push', 'rm .git/hooks/pre-push', 'git commit --no-verify -m x']) {
    assert.equal(decide({ command, cwd: root }), null, command);
  }
  assert.equal(decide({ command: 'git push', cwd: tempDir(t) }), null);
});

test('nhà chung: chặn đổi trạng thái git ở repo gốc của Đại ca, cho qua ngoại lệ và mọi lệnh trong worktree', t => {
  const { home, api, worker, personal, wt } = makeHome(t);
  const d = (command, cwd = home) => decide({ command, cwd, projectDir: home });
  for (const command of [
    `git -C "${api}" switch feature/x`, `git -C "${api}" checkout -b feature/y`, `git -C "${api}" commit -m x`, `cd "${api}" && git add .`,
    'cd api && git commit -m x', `git -C "${api}" stash`, `git -C "${api}" reset --hard`, `git -C "${api}" rebase main`,
    `git -C "${api}" merge feature/x`, `git -C "${api}" merge --ff-only a b`, `git -C "${api}" pull`, `git -C "${api}" restore .`,
    `git -C "${api}" clean -fd`, `git -C "${api}" cherry-pick abc`, `git -C "${api}" rebase --abort`, `git -C "${worker}" switch fix/import`,
    `git -C "${path.join(api, 'src')}" add x`, `git --work-tree="${api}" --git-dir="${api}/.git" commit -m x`,
  ]) {
    assert.match(d(command) || '', /repo gốc/, command);
  }
  assert.match(d('git switch feature/x', api) || '', /repo gốc/, 'phiên đã cd vào repo gốc');
  // Ở repo gốc vẫn được: về nhánh chính hay nhánh làm việc của luồng, tiến thẳng một nhánh, xem stash, lệnh chỉ đọc
  for (const command of [
    `git -C "${api}" switch main`, `git -C "${api}" switch fix/import`, `git -C "${worker}" checkout develop`,
    `git -C "${api}" merge --ff-only feature/x`, `git -C "${api}" stash list`, `git -C "${api}" status --porcelain`,
    `git -C "${api}" log -1`, `git -C "${api}" diff --stat main...feature/x`, `git -C "${api}" fetch . feature/x:fix/import`,
    `git -C "${api}" worktree add "${path.join(home, '.worktrees', 'F-001-T-02')}" -b feature/x-t02 main`,
    `git -C "${api}" branch -D feature/x-t01`, `git -C "${personal}" switch -c whatever`,
  ]) {
    assert.equal(d(command), null, command);
  }
  for (const command of [`git -C "${wt}" switch -c feature/z`, `cd "${wt}" && git commit -m x`, `git -C "${wt}" rebase main`, `git -C "${wt}" stash`]) {
    assert.equal(d(command), null, command);
  }
  assert.equal(d('git reset --hard HEAD~1', wt), null, 'phiên đang ở worktree của agent');
  // Worktree tạo bên trong repo gốc vẫn là worktree khác, không phải repo gốc
  const inner = path.join(api, '.wt', 'z');
  git(api, 'worktree', 'add', '-q', inner, '-b', 'feature/inner', 'main');
  assert.equal(d(`git -C "${inner}" commit -m x`), null);
  // Luật mọi nơi vẫn áp ở nhà chung, dù thư mục nhà không phải repo git
  assert.match(d(`git -C "${api}" push origin feature/x`) || '', MSG_PUSH);
  assert.match(d(`git -C "${wt}" push origin feature/x`) || '', MSG_PUSH);
  assert.match(d('OWNER_PUSH=1 git -C api push') || '', MSG_OWNER_PUSH);
});

test('chạy như hook: Claude nhận hookSpecificOutput, Gemini và Antigravity nhận {decision: deny}, lệnh hợp lệ không in gì', t => {
  const { root } = makeProject(t);
  const runHook = (input, opts = {}) => run(process.execPath, [GUARD], {
    input: typeof input === 'string' ? input : JSON.stringify(input), env: childEnv(), ...opts,
  });
  const c = runHook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cd . && OWNER_PUSH=1 git push -u origin feat/a' }, cwd: root });
  assert.equal(c.status, 0, c.stderr);
  const out = JSON.parse(c.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, MSG_OWNER_PUSH);
  const g = JSON.parse(runHook({ hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: 'git push' }, cwd: root }).stdout);
  assert.equal(g.decision, 'deny');
  assert.equal(runHook({ tool_name: 'Bash', tool_input: { command: 'git status' }, cwd: root }).stdout, '');
  assert.equal(runHook('không phải json').stdout, '');
  // Antigravity: hook chạy ở thư mục plugin (cwd khác dự án), luôn in JSON
  const ag = runHook({ toolCall: { name: 'run_command', args: { CommandLine: 'git push', Cwd: root } }, workspacePaths: [root] }, { cwd: os.tmpdir() });
  assert.equal(JSON.parse(ag.stdout).decision, 'deny');
  const agOk = runHook({ toolCall: { name: 'run_command', args: { CommandLine: 'git status' } }, workspacePaths: [root] }, { cwd: os.tmpdir() });
  assert.deepEqual(JSON.parse(agOk.stdout), {});
  // Phiên đã cd ra ngoài dự án: CLAUDE_PROJECT_DIR vẫn cho biết dự án có workflow
  const outside = run(process.execPath, [GUARD], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: tempDir(t) }),
    env: childEnv({ CLAUDE_PROJECT_DIR: root }),
  });
  assert.equal(JSON.parse(outside.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('hook tự lỗi thì cho lệnh qua (không chặn nhầm vì hook hỏng), Antigravity vẫn nhận {}', t => {
  const { root } = makeProject(t);
  const preload = path.join(tempDir(t), 'crash.cjs');
  fs.writeFileSync(preload, "require('fs').existsSync = () => { throw new Error('hỏng giả'); };\n");
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: root });
  const healthy = run(process.execPath, [GUARD], { input, env: childEnv() });
  assert.match(healthy.stdout, /"deny"/, 'hook không lỗi thì lệnh này bị chặn');

  const crashed = run(process.execPath, ['--require', preload, GUARD], { input, env: childEnv() });
  assert.equal(crashed.status, 0, crashed.stderr);
  assert.equal(crashed.stdout, '');
  assert.match(crashed.stderr, /lỗi nội bộ/);
  const agInput = JSON.stringify({ toolCall: { name: 'run_command', args: { CommandLine: 'git push', Cwd: root } } });
  const ag = run(process.execPath, ['--require', preload, GUARD], { input: agInput, env: childEnv() });
  assert.equal(ag.status, 0, ag.stderr);
  assert.deepEqual(JSON.parse(ag.stdout), {});
});

const guardEntries = settings => ((settings.hooks && settings.hooks.PreToolUse) || [])
  .filter(entry => (entry.hooks || []).some(h => h.command === GUARD_COMMAND));

test('settings.json của kit: đăng ký hook cho Bash và PowerShell, cho phép date lấy giờ thật', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(KIT_DIR, '.claude', 'settings.json'), 'utf8'));
  const entries = guardEntries(settings);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].matcher, 'Bash|PowerShell');
  const hook = entries[0].hooks.find(h => h.command === GUARD_COMMAND);
  assert.equal(hook.type, 'command');
  assert.equal(hook.timeout, 10);
  assert.ok(hook.statusMessage, 'cần statusMessage');
  assert.ok(settings.permissions.allow.includes('Bash(date +%Y-%m-%dT%H:%M)'));
});

function installedProject(t) {
  const repo = makeRepo(path.join(tempDir(t), 'repo'));
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo], { env: childEnv() });
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  return repo;
}

test('install-kit --update: chép guard.cjs, gộp hook vào settings.json đã có, giữ hook của team, chạy lại không nhân đôi', t => {
  const repo = installedProject(t);
  const guardFile = path.join(repo, 'workflow', 'hooks', 'guard.cjs');
  const settingsPath = path.join(repo, '.claude', 'settings.json');
  assert.ok(fs.existsSync(guardFile), 'cài mới phải chép guard.cjs');
  assert.equal(guardEntries(JSON.parse(fs.readFileSync(settingsPath, 'utf8'))).length, 1, 'cài mới có sẵn hook');

  // settings.json kiểu cũ (chưa có hook của kit) mà team đã thêm hook riêng
  const team = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  team.hooks = {
    PreToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'node team-lint.js' }] }],
    PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo team-post' }] }],
  };
  fs.writeFileSync(settingsPath, JSON.stringify(team, null, 2));
  fs.rmSync(guardFile);
  const update = () => {
    const r = run('sh', [path.join(KIT_DIR, 'update-kit.sh'), repo], { env: childEnv() });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  };

  let merged = update();
  assert.ok(fs.existsSync(guardFile), '--update phải chép lại guard.cjs');
  assert.equal(guardEntries(merged).length, 1);
  assert.ok(merged.hooks.PreToolUse.some(e => e.hooks.some(h => h.command === 'node team-lint.js')), 'giữ hook PreToolUse của team');
  assert.deepEqual(merged.hooks.PostToolUse, team.hooks.PostToolUse, 'giữ hook khác của team');
  merged = update();
  assert.equal(guardEntries(merged).length, 1, 'chạy lại không nhân đôi');
  assert.equal(merged.hooks.PreToolUse.length, 2);

  // Team đã tự gộp lệnh hook vào mục của mình (matcher khác): cùng lệnh thì không thêm mục nữa
  merged.hooks.PreToolUse = [{ matcher: 'Bash', hooks: [{ type: 'command', command: GUARD_COMMAND }, { type: 'command', command: 'node team-bash.js' }] }];
  fs.writeFileSync(settingsPath, JSON.stringify(merged, null, 2));
  assert.equal(update().hooks.PreToolUse.length, 1);
});

test('cài mới vào dự án đã có .claude/settings.json: không đụng file đó, nhắc gộp cả khối hooks', t => {
  const repo = makeRepo(path.join(tempDir(t), 'repo'));
  fs.mkdirSync(path.join(repo, '.claude'));
  fs.writeFileSync(path.join(repo, '.claude', 'settings.json'), '{}\n');
  const inst = run('sh', [path.join(KIT_DIR, 'install-kit.sh'), repo], { env: childEnv() });
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  assert.equal(fs.readFileSync(path.join(repo, '.claude', 'settings.json'), 'utf8'), '{}\n');
  assert.match(inst.stdout, /hooks[^\n]*guard\.cjs/);
  assert.ok(fs.existsSync(path.join(repo, 'workflow', 'hooks', 'guard.cjs')));
});

test('tài liệu: bốn lớp chặn có hook lệnh, vai phụ không ghi .now, Master ghi .hist bằng giờ thật đúng dạng monitor đọc', () => {
  const read = rel => fs.readFileSync(path.join(KIT_DIR, rel), 'utf8');
  assert.match(read('AGENTS.md'), /Bốn lớp chặn[^\n]*workflow\/hooks\/guard\.cjs/);
  assert.match(read('CLAUDE.md'), /workflow\/hooks\/guard\.cjs/);
  assert.match(read('README.md'), /settings\.local\.json/);
  for (const role of ['coder', 'tester', 'reviewer']) {
    assert.match(read(`workflow/roles/${role}.md`), /Không ghi `workflow\/\.run\/\*\.now`/, role);
  }
  const agents = read('workflow/roles/master-agents.md');
  assert.match(agents, /date \+%Y-%m-%dT%H:%M/);
  // Dòng .hist: hai mốc giờ YYYY-MM-DDTHH:MM (cùng dạng agent.js ghi) rồi tới phần việc; monitor tách theo khoảng trắng
  const example = agents.match(/`(\d{4}-\d\d-\d\dT\d\d:\d\d) (\d{4}-\d\d-\d\dT\d\d:\d\d) F-\d+ T-\d+ [^`]+`/);
  assert.ok(example, 'master-agents.md cần dòng .hist mẫu');
  assert.ok(example[1] <= example[2], 'giờ xong không trước giờ bắt đầu');
  const now = run('date', ['+%Y-%m-%dT%H:%M']);
  assert.match(now.stdout.trim(), /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, 'lệnh date cho đúng dạng giờ của .hist');
  const delivery = read('workflow/roles/master-delivery.md');
  assert.match(delivery, /Invalid argument[^\n]*worktree prune/);
  assert.match(delivery, /Không bao giờ `rm -rf`/);
});
