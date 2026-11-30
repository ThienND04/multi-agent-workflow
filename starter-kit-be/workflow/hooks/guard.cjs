// workflow/hooks/guard.cjs: hàng rào lệnh của agent, chạy TRƯỚC mỗi lệnh shell (hook PreToolUse). Đây là lớp chặn thứ
// tư, cạnh luật (AGENTS.md mục 6), quyền (.claude/settings.json) và hook pre-push của git.
//   - Claude Code: PreToolUse, công cụ Bash | PowerShell, đăng ký trong .claude/settings.json (hay settings.local.json);
//   - Gemini CLI (BeforeTool, run_shell_command) và Antigravity (PreToolUse, run_command): hook hiểu cả hai dạng đầu
//     vào nếu ai đăng ký, nhưng kit chỉ đăng ký sẵn cho Claude Code. Agent agy chạy ngầm không nạp settings.json của
//     Claude, nên với nó chỉ còn hook pre-push và luật.
//
// Vì sao cần: hook pre-push cho qua khi có OWNER_PUSH=1 (dấu riêng của Đại ca), còn quyền deny của Claude khớp theo
// chuỗi nên trượt dạng có tiền tố biến (OWNER_PUSH=1 git push), lệnh ghép (cd x && git push), hay lệnh tháo chính hàng
// rào (git -c core.hooksPath=…, rm .git/hooks/pre-push). Hook đọc cả lệnh, tách từng đoạn (kể cả lệnh lồng trong
// $(…), sh -c '…') rồi chặn:
//   1. mọi `git push`, `git send-pack`: không agent nào push, kể cả Master; đưa Đại ca lệnh OWNER_PUSH=1 git push …;
//   2. lệnh ĐẶT OWNER_PUSH (OWNER_PUSH=…, export, env, $env:…); chữ OWNER_PUSH trong dấu nháy hay thân here-doc
//      (thông điệp commit, mẫu tìm kiếm) thì không;
//   3. đổi core.hooksPath (git config, git -c, --config-env, GIT_CONFIG_*);
//   4. xoá, chuyển, chép đè, đổi quyền, ghi đè (> >>) file hook: .git/hooks, .husky/pre-push, .husky/_,
//      workflow/hooks (cả guard.cjs này), file pre-push ở thư mục hook tự đặt;
//   5. --no-verify (cả dạng viết tắt git vẫn nhận) và git commit -n;
//   6. nhà chung (workflow/repos.conf): đổi trạng thái git ở repo gốc <nhà>/<repo> của Đại ca (AGENTS.md mục 9).
//      Chế độ một repo không có hàng rào này: ở đó Master cố ý làm ở thư mục gốc (làn trực tiếp, giao hàng).
// Không có biến môi trường nào mở được hàng rào (khác WORKFLOW_ROOT_OK của kit gốc): gặp chặn thì dừng và báo.
//
// Dự án không có workflow/project.conf hay workflow/repos.conf: không làm gì. Hook tự lỗi: cho lệnh qua, vì hàng
// rào hỏng mà chặn nhầm mọi lệnh thì tệ hơn mất một lớp (hook pre-push vẫn đứng sau). Hook là hàng rào, không phải
// bộ phân xử: lệnh cố tình giấu đi (script trong file, base64) vẫn lọt, luật mới là chính.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const isWin = process.platform === 'win32';
// Hook có 10 giây (settings.json); git treo thì bỏ kiểm phần đó, không giữ lệnh của agent tới hết giờ
const GIT_TIMEOUT_MS = 3000;
// Số lớp lệnh lồng nhau (sh -c "…$(…)…") được mở ra xét; sâu hơn thì thôi
const MAX_DEPTH = 4;

// /f/Project/x (Git Bash) → f:/Project/x
const toNative = p => (isWin && /^\/[a-zA-Z](\/|$)/.test(p) ? p[1] + ':' + (p.slice(2) || '/') : p);
// Đường dẫn chuẩn để so: thật (bỏ symlink, tên ngắn 8.3 kiểu PHAMNG~1 của Windows), dấu /, không / cuối.
const real = p => { try { return fs.realpathSync.native(p); } catch { return p; } };
const norm = p => { const r = real(path.resolve(p)).replace(/\\/g, '/').replace(/\/+$/, ''); return isWin ? r.toLowerCase() : r; };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: GIT_TIMEOUT_MS }).trim();

// ---------- Đầu vào của từng công cụ ----------

// → { tool, command, cwd, projectDir, shell }, hoặc null nếu không phải lệnh shell.
// projectDir: thư mục dự án công cụ báo (CLAUDE_PROJECT_DIR…), để tìm workflow/ dù phiên đã cd sang nơi khác.
function parseInput(input) {
  if (!input || typeof input !== 'object') return null;
  // Antigravity: {toolCall: {name: 'run_command', args: {CommandLine, Cwd}}, workspacePaths: [...]}; hook chạy ở thư
  // mục plugin, nên thư mục dự án lấy từ đầu vào
  if (input.toolCall && typeof input.toolCall === 'object') {
    const tc = input.toolCall, a = tc.args || {};
    if (tc.name !== 'run_command') return null;
    const cmd = [a.CommandLine, a.commandLine, a.command].find(x => typeof x === 'string' && x) || '';
    if (!cmd) return null;
    const ws = Array.isArray(input.workspacePaths) && typeof input.workspacePaths[0] === 'string' ? input.workspacePaths[0] : '';
    const cwd = [a.Cwd, a.cwd].find(x => typeof x === 'string' && x) || ws || process.cwd();
    return { tool: 'antigravity', command: cmd, cwd: path.resolve(toNative(cwd)), projectDir: ws ? path.resolve(toNative(ws)) : '', shell: isWin ? 'powershell' : 'sh' };
  }
  const ti = input.tool_input || {};
  const command = typeof ti.command === 'string' ? ti.command : '';
  if (!command) return null;
  const base = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.env.GEMINI_PROJECT_DIR || process.cwd();
  if (input.tool_name === 'run_shell_command') {
    const cwd = ti.dir_path ? path.resolve(base, toNative(ti.dir_path)) : base;
    return { tool: 'gemini', command, cwd, projectDir: process.env.GEMINI_PROJECT_DIR || '', shell: 'sh' };
  }
  if (input.tool_name === 'Bash' || input.tool_name === 'PowerShell') {
    return { tool: 'claude', command, cwd: base, projectDir: process.env.CLAUDE_PROJECT_DIR || '', shell: input.tool_name === 'PowerShell' ? 'powershell' : 'sh' };
  }
  return null;
}

// ---------- Tách lệnh shell ----------
// Đủ để thấy lệnh thật (lệnh ghép, lệnh trong $(…), `…`, <(…)) mà không chặn nhầm chữ nằm trong dấu nháy hay trong
// thân here-doc (thông điệp commit nhắc tới "git push" hay OWNER_PUSH=1). Không phải trình phân tích shell đầy đủ.

// Với bash, \ chỉ là ký tự thoát khi đứng trước ký tự đặc biệt của shell; trước chữ thường thì giữ nguyên, để
// đường dẫn Windows (C:\repo\api) không mất dấu \.
const ESCAPABLE = ' \t\r\n"\'\\$`;&|()<>#*?[]{}~!';

// Vị trí sau thân here-doc mở tại s[j] ('<<'): bỏ qua dòng mở, rồi các dòng tới dòng kết (dấu kết, có - thì cho phép tab đầu
// dòng). Thân here-doc là chữ thường: dấu nháy, ngoặc trong đó không được tính (thông điệp commit "don't" không mở nháy).
const HEREDOC_OPEN = /^<<(-?)[ \t]*(['"]?)([A-Za-z_][\w.-]*)\2/;
function skipHeredocBody(s, j) {
  const m = HEREDOC_OPEN.exec(s.slice(j));
  if (!m) return -1;
  const tabs = m[1] === '-', delim = m[3];
  let k = s.indexOf('\n', j);
  while (k >= 0 && k < s.length) {
    const end = s.indexOf('\n', k + 1), line = s.slice(k + 1, end < 0 ? s.length : end);
    if ((tabs ? line.replace(/^\t+/, '') : line) === delim) return end < 0 ? s.length : end;
    k = end;
  }
  return s.length;
}

// Vị trí dấu ) đóng của $( … ), start là ngay sau "$(": đếm ngoặc, bỏ qua ngoặc nằm trong dấu nháy và thân here-doc.
// Không tìm thấy (nháy lẻ trong chữ, cú pháp lạ) thì đếm lại chỉ bằng ngoặc: thà tách hơi sai còn hơn nuốt cả phần
// sau ) vào chuỗi rồi để lọt `&& git push` (kiểu thông điệp commit bằng here-doc trong $( … )).
function closingParen(s, start) {
  let depth = 1;
  let quote = '';
  for (let j = start; j < s.length; j++) {
    const c = s[j];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"') j++;
    } else if (c === '<' && s[j + 1] === '<') {
      const after = skipHeredocBody(s, j);
      if (after > j) j = after;
      else j++;
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '\\') j++;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return j;
  }
  depth = 1;
  for (let j = start; j < s.length; j++) {
    if (s[j] === '(') depth++;
    else if (s[j] === ')' && --depth === 0) return j;
  }
  return s.length;
}

// Lớp chặn dự phòng: bỏ thân here-doc và mọi chuỗi trong nháy, rồi dò bằng biểu thức những thứ không bao giờ được lọt
// (git push, git submodule foreach … git push, lệnh đặt OWNER_PUSH). Bộ tách lệnh ở trên có lỗi hay bị cú pháp lạ đánh lừa
// thì lớp này vẫn bắt được; chữ trong thông điệp commit (đã nằm trong nháy hay here-doc) không bị bắt nhầm.
function stripHeredocs(s) {
  let out = '', j = 0;
  while (j < s.length) {
    if (s[j] === '<' && s[j + 1] === '<' && HEREDOC_OPEN.test(s.slice(j))) {
      const lineEnd = s.indexOf('\n', j), after = skipHeredocBody(s, j);
      out += s.slice(j, lineEnd < 0 ? s.length : lineEnd) + '\n';
      j = after < 0 ? s.length : after;
      continue;
    }
    out += s[j++];
  }
  return out;
}
const stripQuoted = s => s.replace(/'[^']*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""');
// chú thích shell: # đầu từ tới hết dòng (git status # rồi git push sau: không phải lệnh push)
const stripComments = s => s.replace(/(^|[\s;&|])#[^\n]*/g, '$1');
const BACKSTOP_PUSH = /(?:^|[\s;&|(`{])(?:\S*[\\/])?git(?:\.exe)?(?:\s+(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env)\s+\S+|\s+-\S+)*\s+(?:push|send-pack)\b/i;
const BACKSTOP_FOREACH = /(?:^|[\s;&|(`{])(?:\S*[\\/])?git(?:\.exe)?\b[^;&|\n]*\bforeach\b[^;&|\n]*\bgit(?:\.exe)?\b[^;&|\n]*\bpush\b/i;
const BACKSTOP_OWNER = /(?:^|[\s;&|(`{])(?:(?:export|env|declare|typeset|local|readonly)\s+(?:-\S+\s+)*)?OWNER_PUSH\s*=|\$env:OWNER_PUSH\s*=/i;
// foreach dò trên chuỗi còn nháy: lệnh con của `git submodule foreach 'git push'` nằm trong nháy
function checkBackstop(command) {
  const noDoc = stripHeredocs(command), s = stripComments(stripQuoted(noDoc));
  if (BACKSTOP_OWNER.test(s)) return 'Không tự đặt OWNER_PUSH: chỉ Đại ca push. Đưa Đại ca lệnh `OWNER_PUSH=1 git push -u <remote> <nhánh>` để Đại ca tự chạy.';
  if (BACKSTOP_PUSH.test(s) || BACKSTOP_FOREACH.test(stripComments(noDoc))) return 'Agent không được git push (kể cả trong lệnh ghép, submodule foreach). Đưa Đại ca lệnh `OWNER_PUSH=1 git push -u <remote> <nhánh>` để Đại ca tự chạy.';
  return null;
}

// Vị trí dấu ` đóng, start là ngay sau dấu ` mở.
function closingTick(s, start) {
  for (let j = start; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === '`') return j;
  }
  return s.length;
}

const newSegment = () => ({ words: [], redirects: [], nested: [] });

// lex: tách lệnh thành các đoạn { words, redirects, nested } theo && || ; | & xuống dòng và ngoặc tròn.
//   words: [{ text, bare }]; bare = chữ đầu của từ không nằm trong nháy (VAR=… chỉ là phép gán khi tên không trong nháy);
//   redirects: đích ghi của > >> (để biết lệnh có ghi đè file hook không);
//   nested: lệnh con trong $(…), `…`, <(…), >(…), xét tiếp như lệnh thường.
// ps: cú pháp PowerShell (ký tự thoát là `, không có `…` kiểu bash).
function lex(s, ps) {
  const segments = [];
  const escapeChar = ps ? '`' : '\\';
  let seg = newSegment();
  let word = null;
  let role = 'word';   // từ kế tiếp là gì: word | out (đích của >) | skip (nguồn của <, số fd của >&) | heredoc (dấu kết)
  let tabs = false;    // <<- : dòng kết được thụt bằng tab
  const heredocs = []; // here-doc đã mở, chờ đọc thân khi hết dòng

  const begin = bare => { if (!word) word = { text: '', bare }; };
  const endWord = () => {
    if (!word) return;
    if (role === 'out') seg.redirects.push(word.text);
    else if (role === 'heredoc') heredocs.push({ delim: word.text, tabs });
    else if (role === 'word') seg.words.push(word);
    word = null;
    role = 'word';
  };
  const endSegment = () => {
    endWord();
    role = 'word';
    if (seg.words.length || seg.redirects.length || seg.nested.length) segments.push(seg);
    seg = newSegment();
  };
  // "2>" : số 2 là fd, không phải một từ của lệnh
  const endBeforeRedirect = () => {
    if (word && word.bare && /^\d+$/.test(word.text)) word = null;
    else endWord();
  };
  // Thân here-doc là dữ liệu (thường là thông điệp commit), không phải lệnh: bỏ qua tới dòng dấu kết.
  const skipHeredocs = from => {
    let i = from;
    for (const doc of heredocs.splice(0)) {
      while (i < s.length) {
        let end = s.indexOf('\n', i);
        if (end < 0) end = s.length;
        let line = s.slice(i, end).replace(/\r$/, '');
        if (doc.tabs) line = line.replace(/^\t+/, '');
        i = end + 1;
        if (line === doc.delim) break;
      }
    }
    return i;
  };
  const readDoubleQuoted = from => {
    let j = from;
    for (; j < s.length && s[j] !== '"'; j++) {
      const d = s[j];
      if (d === escapeChar && j + 1 < s.length && (ps || '"\\$`\n'.includes(s[j + 1]))) { word.text += s[++j]; continue; }
      if (d === '$' && s[j + 1] === '(') {
        const end = closingParen(s, j + 2);
        seg.nested.push(s.slice(j + 2, end));
        word.text += s.slice(j, end + 1);
        j = end;
        continue;
      }
      if (!ps && d === '`') {
        const end = closingTick(s, j + 1);
        seg.nested.push(s.slice(j + 1, end));
        j = end;
        continue;
      }
      word.text += d;
    }
    return j;
  };

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const n = s[i + 1];
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      const stop = end < 0 ? s.length : end;
      begin(false);
      word.text += s.slice(i + 1, stop);
      i = stop;
    } else if (c === '"') {
      begin(false);
      i = readDoubleQuoted(i + 1);
    } else if (c === escapeChar) {
      if (n === '\n') i++; // nối dòng
      else if (n !== undefined && (ps || ESCAPABLE.includes(n))) { begin(false); word.text += n; i++; }
      else { begin(true); word.text += c; }
    } else if (c === '$' && n === '(') {
      const end = closingParen(s, i + 2);
      seg.nested.push(s.slice(i + 2, end));
      begin(true);
      word.text += s.slice(i, end + 1);
      i = end;
    } else if (!ps && c === '`') {
      const end = closingTick(s, i + 1);
      seg.nested.push(s.slice(i + 1, end));
      i = end;
    } else if ((c === '<' || c === '>') && n === '(') {
      const end = closingParen(s, i + 2);
      seg.nested.push(s.slice(i + 2, end));
      i = end;
    } else if (c === '>' || (c === '&' && n === '>')) {
      endBeforeRedirect();
      let j = i + (c === '&' ? 2 : 1);
      if (s[j] === '>' || s[j] === '|') j++;
      if (s[j] === '&') { role = 'skip'; j++; } else role = 'out';
      i = j - 1;
    } else if (c === '<') {
      endBeforeRedirect();
      if (n === '<' && s[i + 2] === '<') { role = 'skip'; i += 2; }
      else if (n === '<') { tabs = s[i + 2] === '-'; role = 'heredoc'; i += tabs ? 2 : 1; }
      else if (n === '>') { role = 'out'; i++; }
      else role = 'skip';
    } else if (c === '#' && !word) {
      const end = s.indexOf('\n', i);
      i = (end < 0 ? s.length : end) - 1;
    } else if (c === '\n') {
      endSegment();
      if (heredocs.length) i = skipHeredocs(i + 1) - 1;
    } else if (';&|()'.includes(c)) {
      endSegment();
    } else if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
    } else {
      begin(true);
      word.text += c;
    }
  }
  endSegment();
  return segments;
}

// Thư mục đích của cd / git -C: thế biến môi trường ($HOME, ${CLAUDE_PROJECT_DIR}…) và ~ như shell.
function resolveDir(base, p) {
  let s = p.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (m, name) => process.env[name] || m);
  if (s === '~' || /^~[\\/]/.test(s)) s = os.homedir() + s.slice(1);
  return path.resolve(base, toNative(s));
}

// cd / pushd / Set-Location <thư mục>: thư mục của các đoạn sau trong cùng lệnh. null: đoạn này không đổi thư mục.
function cdTarget(texts) {
  if (!/^(cd|chdir|pushd|set-location|sl|push-location)$/i.test(texts[0] || '')) return null;
  return texts.slice(1).find(a => !a.startsWith('-')) || null;
}

const SHELL_CMD = /^(?:.*[\\/])?(?:sh|bash|zsh|dash|ksh|ash)(?:\.exe)?$/i;
const PWSH_CMD = /^(?:.*[\\/])?(?:powershell|pwsh)(?:\.exe)?$/i;
const CMD_EXE = /^(?:.*[\\/])?cmd(?:\.exe)?$/i;

// Chuỗi lệnh đưa cho shell khác chạy (sh -c '…', eval …, cmd /c …, powershell -Command …): xét như lệnh thường,
// vì bọc trong nháy là cách dễ nhất để lệnh trượt khỏi mọi luật khớp theo chuỗi.
function shellScripts(texts) {
  const out = [];
  const after = (k, re) => texts.findIndex((t, j) => j > k && re.test(t));
  texts.forEach((t, k) => {
    if (SHELL_CMD.test(t)) {
      const f = after(k, /^-[a-zA-Z]*c[a-zA-Z]*$/);
      if (f > 0 && f + 1 < texts.length) out.push({ script: texts[f + 1], ps: false });
    } else if (PWSH_CMD.test(t)) {
      const f = after(k, /^-(c|command)$/i);
      if (f > 0) out.push({ script: texts.slice(f + 1).join(' '), ps: true });
    } else if (CMD_EXE.test(t)) {
      const f = after(k, /^\/[ck]$/i);
      if (f > 0) out.push({ script: texts.slice(f + 1).join(' '), ps: false });
    } else if (t === 'eval') out.push({ script: texts.slice(k + 1).join(' '), ps: false });
    else if (/^(invoke-expression|iex)$/i.test(t)) out.push({ script: texts.slice(k + 1).join(' '), ps: true });
  });
  return out;
}

// analyze: mọi đoạn lệnh, kể cả lệnh lồng, kèm thư mục đoạn đó chạy (theo dõi cd trong cùng lệnh).
// → [{ words, texts, redirects, dir }]
function analyze(command, cwd, ps, depth = 0, out = []) {
  if (depth > MAX_DEPTH) return out;
  let dir = cwd;
  for (const seg of lex(command, ps)) {
    const texts = seg.words.map(w => w.text);
    const target = cdTarget(texts);
    if (target) dir = resolveDir(dir, target);
    out.push({ words: seg.words, texts, redirects: seg.redirects, dir });
    for (const inner of seg.nested) analyze(inner, dir, ps, depth + 1, out);
    for (const inner of shellScripts(texts)) analyze(inner.script, dir, inner.ps, depth + 1, out);
  }
  return out;
}

const GIT_CMD = /^(?:.*[\\/])?git(?:\.exe)?$/i;
const GIT_DASHED = /^(?:.*[\\/])?git-(push|send-pack)(?:\.exe)?$/i;
// Tuỳ chọn chung của git đứng trước lệnh con mà giá trị nằm ở từ kế tiếp (git --git-dir /x push: lệnh con là push)
const GIT_OPT_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env', '--attr-source']);

// Lệnh git của một đoạn: { sub, args, dir, configs }. dir là thư mục lệnh nhắm tới (-C, --work-tree, --git-dir),
// configs là giá trị của -c / --config-env. null: đoạn không gọi git.
function gitCallOf({ texts, dir }) {
  const gi = texts.findIndex(t => GIT_CMD.test(t) || GIT_DASHED.test(t));
  if (gi < 0) return null;
  const dashed = GIT_DASHED.exec(texts[gi]);
  if (dashed) return { sub: dashed[1].toLowerCase(), args: texts.slice(gi + 1), dir, configs: [] };
  const configs = [];
  let cDir = dir, workTree = '', gitDir = '', i = gi + 1;
  while (i < texts.length && texts[i].startsWith('-')) {
    const t = texts[i];
    const eq = t.indexOf('=');
    const name = t.startsWith('--') && eq > 0 ? t.slice(0, eq) : t;
    const takesValue = GIT_OPT_WITH_VALUE.has(name);
    const value = name !== t ? t.slice(eq + 1) : (takesValue ? texts[i + 1] : undefined);
    if (name === '-C' && value !== undefined) cDir = resolveDir(cDir, value);
    if (name === '--work-tree' && value) workTree = value;
    if (name === '--git-dir' && value) gitDir = value;
    if ((name === '-c' || name === '--config-env') && value !== undefined) configs.push(value);
    i += takesValue && name === t ? 2 : 1;
  }
  let target = cDir;
  if (workTree) target = resolveDir(cDir, workTree);
  else if (gitDir) {
    const g = resolveDir(cDir, gitDir);
    if (path.basename(g) === '.git') target = path.dirname(g);
  }
  return { sub: texts[i], args: texts.slice(i + 1), dir: target, configs };
}

// ---------- Luật mọi nơi (mọi dự án có workflow) ----------

const MSG_PUSH = 'Không agent nào được git push, kể cả Master, kể cả khi Đại ca bảo trong chat (AGENTS.md mục 6). ' +
  'Dừng và đưa Đại ca đúng lệnh để Đại ca tự chạy ở terminal của mình: OWNER_PUSH=1 git push -u <remote> <nhánh> ' +
  '(nêu nhánh, remote, số commit). Không tìm đường khác (send-pack, gh api, curl tới git host).';
const MSG_OWNER_PUSH = 'Không đặt OWNER_PUSH (OWNER_PUSH=…, export, env, $env:…): đó là dấu riêng của Đại ca khi tự push ' +
  'ở terminal của mình (AGENTS.md mục 6). Dừng và đưa Đại ca lệnh OWNER_PUSH=1 git push -u <remote> <nhánh>. ' +
  'Nếu OWNER_PUSH chỉ là chữ trong thông điệp commit hay mẫu tìm kiếm thì đặt cả chuỗi trong dấu nháy.';
const MSG_HOOKS_PATH = 'Không đổi core.hooksPath (git config, git -c, --config-env, GIT_CONFIG_*): hook chặn push của dự án ' +
  'nằm ở đó (AGENTS.md mục 6). Hook báo lỗi thì dừng và báo Đại ca, không tìm cách khác.';
const MSG_HOOK_FILES = 'Không xoá, chuyển, chép đè, đổi quyền hay ghi đè file hook (.git/hooks, .husky/pre-push, .husky/_, ' +
  'workflow/hooks): đó là hàng rào chặn push của dự án (AGENTS.md mục 6). Hook có vấn đề thì dừng và báo Đại ca.';
const MSG_NO_VERIFY = 'Không dùng --no-verify (hay git commit -n): hook của git là hàng rào của dự án (AGENTS.md mục 6). ' +
  'Hook báo lỗi thì sửa nguyên nhân, không được thì dừng và báo Master (Master báo Đại ca).';

function checkPush(calls) {
  const pushes = calls.some(c => c.sub === 'push' || c.sub === 'send-pack' || (c.sub === 'subtree' && c.args[0] === 'push'));
  return pushes ? MSG_PUSH : null;
}

// Cách đặt OWNER_PUSH: VAR=… (đứng trước lệnh, sau export/env/declare/set), PowerShell $env:OWNER_PUSH = …,
// ổ env: (Set-Item env:OWNER_PUSH), setx/reg (biến lưu hẳn của Windows), [Environment]::SetEnvironmentVariable.
const OWNER_ASSIGN = /^OWNER_PUSH\+?=/i;
const OWNER_PS_VAR = /^\$\{?env:OWNER_PUSH\}?/i;
const OWNER_PS_DRIVE = /^env:[\\/]?OWNER_PUSH$/i;
const ENV_SETTER = /^(export|declare|typeset|readonly|local|setx|reg)(\.exe)?$/i;
const OWNER_DOTNET = /SetEnvironmentVariable\s*\(\s*['"]?OWNER_PUSH\b/i;

function setsOwnerPush(words) {
  return words.some((w, k) => {
    if (!w.bare) return false;
    if (OWNER_ASSIGN.test(w.text) || OWNER_PS_DRIVE.test(w.text)) return true;
    if (OWNER_PS_VAR.test(w.text)) {
      const rest = w.text.replace(OWNER_PS_VAR, '');
      const next = words[k + 1] ? words[k + 1].text : '';
      return /^\+?=/.test(rest) || (rest === '' && /^\+?=/.test(next));
    }
    return /^OWNER_PUSH$/i.test(w.text) && words.slice(0, k).some(x => ENV_SETTER.test(x.text));
  });
}

function checkOwnerPush(units, command) {
  return OWNER_DOTNET.test(command) || units.some(u => setsOwnerPush(u.words)) ? MSG_OWNER_PUSH : null;
}

// git config chỉ đọc (--get…, --list, `git config get`, hay chỉ nêu khoá không kèm giá trị) thì cho qua.
function isConfigRead(args) {
  const valueOpts = new Set(['-f', '--file', '--blob', '--type', '--default', '--comment']);
  const plain = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^(--get|--get-all|--get-regexp|--get-urlmatch|--get-color|--get-colorbool|--list|-l)$/.test(a)) return true;
    if (/^(--unset|--unset-all|--add|--replace-all|--remove-section|--rename-section|--edit|-e)$/.test(a)) return false;
    if (valueOpts.has(a)) { i++; continue; }
    if (!a.startsWith('-')) plain.push(a);
  }
  if (plain[0] === 'get' || plain[0] === 'list') return true;
  return plain.length === 1;
}

const HOOKS_PATH = /core\.hookspath/i;

function checkHooksPath(calls, command) {
  const viaEnv = /GIT_CONFIG_(KEY_\d+|PARAMETERS)/i.test(command) && HOOKS_PATH.test(command);
  const viaGit = calls.some(c => c.configs.some(v => /^core\.hookspath(=|$)/i.test(v)) ||
    (c.sub === 'config' && c.args.some(a => HOOKS_PATH.test(a)) && !isConfigRead(c.args)));
  return viaEnv || viaGit ? MSG_HOOKS_PATH : null;
}

// File của hàng rào chặn push: hook của git (kể cả pre-push ở thư mục hook tự đặt như .githooks), hook husky
// (.husky/pre-push, .husky/_ do husky sinh), thư mục hook của kit (pre-push, install.sh, guard.cjs này).
function isHookPath(p) {
  const s = p.replace(/\\/g, '/').replace(/^[a-z-]+=/i, '').replace(/\/+$/, '');
  return /(^|\/)\.git\/hooks(\/|$)/i.test(s) ||
    /(^|\/)\.husky(\/_(\/.*)?|\/pre-push)?$/i.test(s) ||
    /(^|\/)\.husky\/[^/]*[*?[]/.test(s) ||
    /(^|\/)workflow\/hooks(\/|$)/i.test(s) ||
    /(^|\/)pre-push$/i.test(s);
}

const MUTATOR = /^(rm|rmdir|unlink|mv|cp|ln|install|chmod|chown|chattr|truncate|shred|dd|tee|rsync|del|erase|rd|move|copy|ren|rename|remove-item|ri|move-item|mi|copy-item|cpi|rename-item|rni|set-content|sc|add-content|ac|clear-content|clc|out-file|new-item|ni)$/i;
const IN_PLACE_EDITOR = /^(sed|perl|ruby)$/i;
// Từ đứng trước tên lệnh thật: sudo rm …, xargs rm …, find … -exec rm …
const CMD_PREFIX = /^(sudo|doas|env|command|builtin|exec|nohup|time|nice|timeout|xargs|busybox|-exec|-execdir|-ok)$/i;

// Tên các lệnh của một đoạn: từ đầu (bỏ VAR=…) và từ đứng sau sudo, xargs, find -exec… (bỏ cờ và số của chúng).
function commandNames(texts) {
  const names = [];
  let atCommand = true;
  let afterPrefix = false;
  for (const t of texts) {
    const name = path.basename(t.replace(/\\/g, '/')).replace(/\.exe$/i, '').toLowerCase();
    if (atCommand) {
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) continue;
      if (afterPrefix && (/^-/.test(t) || /^\d+$/.test(t)) && !CMD_PREFIX.test(name)) continue;
      names.push(name);
    }
    atCommand = CMD_PREFIX.test(name);
    afterPrefix = atCommand;
  }
  return names;
}

function changesFiles(texts) {
  const names = commandNames(texts);
  if (names.some(n => MUTATOR.test(n))) return true;
  if (names.some(n => IN_PLACE_EDITOR.test(n)) && texts.some(t => /^-[a-zA-Z]*i[a-zA-Z]*$|^--in-place/.test(t))) return true;
  return names.includes('find') && texts.includes('-delete');
}

function checkHookFiles(units) {
  const hit = units.some(u => u.redirects.some(isHookPath) || (changesFiles(u.texts) && u.texts.some(isHookPath)));
  return hit ? MSG_HOOK_FILES : null;
}

function checkNoVerify(calls) {
  // git nhận cả dạng viết tắt không mơ hồ của tuỳ chọn dài (--no-verif), nên so theo tiền tố
  const hit = calls.some(c => c.args.some(a => /^--no-veri/.test(a)) ||
    (c.sub === 'commit' && c.args.some(a => /^-[a-zA-Z]+$/.test(a) && a.includes('n'))));
  return hit ? MSG_NO_VERIFY : null;
}

// ---------- Nhà chung: hàng rào repo gốc của Đại ca ----------

// Đổi nhánh, đổi file hay lịch sử ở repo gốc: đều là chỗ làm việc của Đại ca (AGENTS.md mục 9)
const ROOT_FENCED = new Set(['switch', 'checkout', 'restore', 'reset', 'rebase', 'merge', 'pull', 'stash', 'cherry-pick', 'revert', 'am', 'clean', 'commit', 'add', 'rm', 'mv']);

// Dòng có nghĩa của file cấu hình kiểu repos.conf: bỏ dòng trống, chú thích; tách cột theo khoảng trắng.
// Cùng cách đọc với hooks/install.sh, run.sh, watch.sh, monitor.js: đổi định dạng thì sửa cả các nơi đó.
function confRows(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/));
}

// Repo gốc được bảo vệ: <nhà>/<tên> của mọi repo bật trong repos.conf. Nhánh được switch về: nhánh chính (cột 2) và
// nhánh làm việc của repo trong mọi file luồng workflow/streams/*.conf.
function homeProject(home) {
  const wf = path.join(home, 'workflow');
  const repos = new Map();
  for (const [name, base] of confRows(path.join(wf, 'repos.conf'))) {
    if (path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) continue;
    repos.set(name, { name, dir: path.join(home, name), branches: new Set(base ? [base] : []) });
  }
  let streams = [];
  try { streams = fs.readdirSync(path.join(wf, 'streams')).filter(n => n.endsWith('.conf')); } catch { streams = []; }
  for (const file of streams) {
    for (const [repo, branch] of confRows(path.join(wf, 'streams', file))) {
      if (branch && repos.has(repo)) repos.get(repo).branches.add(branch);
    }
  }
  return { mode: 'home', root: home, repos: [...repos.values()] };
}

function allowedOnRoot({ sub, args }, repo) {
  if ((sub === 'switch' || sub === 'checkout') && args.length === 1 && repo.branches.has(args[0])) return true;
  // DELIVERY=merge ở nhà chung: tiến thẳng nhánh làm việc của Đại ca khi nó đang được checkout (master-home.md mục 4)
  if (sub === 'merge' && args.length === 2 && args.includes('--ff-only') && args.some(a => !a.startsWith('-'))) return true;
  return sub === 'stash' && (args[0] === 'list' || args[0] === 'show');
}

// Thư mục con của repo gốc mà lại là worktree khác (worktree tạo bên trong repo): không phải repo gốc.
function inOtherWorktree(dir, repoDir) {
  try { return norm(toNative(git(dir, 'rev-parse', '--show-toplevel'))) !== norm(repoDir); } catch { return false; }
}

function checkHomeRoots(calls, project) {
  for (const c of calls) {
    if (!ROOT_FENCED.has(c.sub)) continue;
    const d = norm(c.dir);
    const repo = project.repos.find(r => { const rd = norm(r.dir); return d === rd || d.startsWith(rd + '/'); });
    if (!repo || allowedOnRoot(c, repo) || inOtherWorktree(c.dir, repo.dir)) continue;
    const branches = [...repo.branches].join(' | ') || '<nhánh chính>';
    return `Không chạy "git ${c.sub}" ở repo gốc ${repo.dir}: đó là chỗ làm việc của Đại ca (AGENTS.md mục 9). ` +
      `Làm trong worktree: git -C ${repo.dir} worktree add ${path.join(project.root, '.worktrees', '<tên>')} -b <nhánh> <nhánh gốc>, ` +
      `rồi git -C <worktree> … Ở repo gốc chỉ được: git switch ${branches}; git merge --ff-only <một nhánh>; git stash list | show. ` +
      'Gặp chặn thì làm trong worktree, đừng tìm cách khác.';
  }
  return null;
}

// ---------- Quyết định ----------

// Dự án có workflow: đi ngược lên từ thư mục dự án (CLAUDE_PROJECT_DIR…) và thư mục phiên, tới thư mục đầu tiên có
// workflow/repos.conf (nhà chung) hay workflow/project.conf (một repo). Worktree đặt ngoài thư mục gốc thì nhờ git
// (dòng đầu của git worktree list). Không thấy: null.
function findProject(dirs) {
  const starts = [...new Set(dirs.filter(d => typeof d === 'string' && d).map(d => path.resolve(toNative(d))))];
  for (const start of starts) {
    for (let d = start; ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, 'workflow', 'repos.conf'))) return homeProject(d);
      if (fs.existsSync(path.join(d, 'workflow', 'project.conf'))) return { mode: 'single', root: d };
      if (path.dirname(d) === d) break;
    }
  }
  for (const start of starts) {
    let root = '';
    try { root = toNative((git(start, 'worktree', 'list', '--porcelain').split(/\r?\n/)[0] || '').replace(/^worktree /, '')); } catch { continue; }
    if (root && fs.existsSync(path.join(root, 'workflow', 'project.conf'))) return { mode: 'single', root };
  }
  return null;
}

// Lệnh không nhắc gì tới git, OWNER_PUSH hay hook thì khỏi tách: phần lớn lệnh của agent đi qua ngay
const WORTH_CHECKING = /git|owner_push|hook|husky|pre-push/i;

// Quyết định cho một lệnh: null (cho qua) hoặc lý do chặn (chuỗi). Ném lỗi thì main() cho qua.
function decide({ command, cwd, projectDir, shell }) {
  if (typeof command !== 'string' || !WORTH_CHECKING.test(command)) return null;
  const base = cwd || process.cwd();
  const project = findProject([projectDir, base]);
  if (!project) return null;
  const units = analyze(command, base, shell === 'powershell');
  const calls = units.map(gitCallOf).filter(Boolean);
  return checkOwnerPush(units, command) || checkPush(calls) || checkBackstop(command) || checkHooksPath(calls, command) ||
    checkHookFiles(units) || checkNoVerify(calls) ||
    (project.mode === 'home' ? checkHomeRoots(calls, project) : null);
}

// Đầu ra "chặn" theo giao thức của từng công cụ.
function denyOutput(tool, reason) {
  if (tool === 'gemini' || tool === 'antigravity') return { decision: 'deny', reason };
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
}

function main() {
  let req = null;
  try { req = parseInput(JSON.parse(fs.readFileSync(0, 'utf8'))); } catch { return; }
  if (!req) return;
  try {
    const reason = decide(req);
    if (reason) {
      process.stdout.write(JSON.stringify(denyOutput(req.tool, reason)));
      return;
    }
  } catch (err) {
    // Hook lỗi thì cho lệnh qua (xem đầu file); ghi lại để Đại ca thấy khi bật chế độ chi tiết của công cụ
    process.stderr.write(`guard.cjs: lỗi nội bộ, cho lệnh qua: ${err && err.message ? err.message : err}\n`);
  }
  // Antigravity đòi hook luôn in JSON; {} là không quyết gì, để luồng duyệt thường của công cụ chạy tiếp.
  if (req.tool === 'antigravity') process.stdout.write('{}');
}

module.exports = { parseInput, decide, denyOutput };
if (require.main === module) {
  main();
  process.exitCode = 0;
}
