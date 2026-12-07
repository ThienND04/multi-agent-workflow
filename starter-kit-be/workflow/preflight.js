#!/usr/bin/env node
// preflight.js: cổng kiểm tĩnh Tier-0 (0-token) trước khi đánh thức Reviewer / Tester.
// Chặn cứng 4 lỗi rõ ràng 100%: worktree bẩn / chưa commit, sửa ngoài phạm vi files: / dính file workflow/,
// dính kiểu lỏng (any/unknown trong diff thêm), và commit trailer cấm. Các mục khác chỉ cảnh báo (warns).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const EXIT_OK = 0;
const EXIT_ARGS = 1;
const EXIT_BLOCK = 3;

const MAX_LOOSE_TYPE_BLOCKS = 15;
const MAX_DIRTY_FILES = 5;

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function writeTextAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, filePath);
}

function normalizeWorkflowRel(p) {
  let rel = String(p || '').replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  if (rel.startsWith('workflow/')) rel = rel.slice('workflow/'.length);
  return rel;
}

function frontmatter(text) {
  const lines = String(text || '').split(/\r?\n/);
  if (!/^---/.test(lines[0] || '')) return {};
  const out = {};
  for (let i = 1; i < lines.length; i++) {
    if (/^---/.test(lines[i])) break;
    const m = lines[i].match(/^([A-Za-z_]+):(.*)$/);
    if (m) {
      out[m[1]] = m[2]
        .replace(/\s#(\s.*)?$/, '')
        .trim()
        .replace(/^(["'])(.*)\1$/, '$2');
    }
  }
  return out;
}

// Cập nhật các khoá trong frontmatter mà vẫn giữ nguyên thứ tự khoá cũ, chú thích cuối dòng và phần thân.
function updateFrontmatter(content, updates) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  if (!/^---\s*$/.test(lines[0] || '')) {
    const fmLines = ['---'];
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) fmLines.push(`${k}: ${v}`);
    }
    fmLines.push('---');
    return `${fmLines.join(eol)}${eol}${content}`;
  }
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^---\s*$/.test(lines[i])) {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) return content;

  const applied = new Set();
  for (let i = 1; i < endIdx; i++) {
    const m = lines[i].match(/^([A-Za-z_]+):(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (!Object.prototype.hasOwnProperty.call(updates, key) || updates[key] === undefined) continue;
    const commentMatch = m[2].match(/(\s+#.*)$/);
    const suffix = commentMatch ? commentMatch[1] : '';
    const valStr = updates[key] === '' ? '' : ` ${updates[key]}`;
    lines[i] = `${key}:${valStr}${suffix}`;
    applied.add(key);
  }
  const extraLines = [];
  for (const [k, v] of Object.entries(updates)) {
    if (!applied.has(k) && v !== undefined) {
      extraLines.push(v === '' ? `${k}:` : `${k}: ${v}`);
    }
  }
  if (extraLines.length) {
    lines.splice(endIdx, 0, ...extraLines);
  }
  return lines.join(eol);
}

function parseList(raw) {
  const s = String(raw || '').trim();
  if (!s || s === '[]') return [];
  const inner = s.startsWith('[') && s.endsWith(']') ? s.slice(1, -1) : s;
  return inner
    .split(/[\s,]+/)
    .map(tok => tok.trim().replace(/^(["'])(.*)\1$/, '$2'))
    .filter(Boolean);
}

function readProjectConf(workflowDir, key) {
  const lines = readText(path.join(workflowDir, 'project.conf')).split(/\r?\n/);
  let value = '';
  for (const line of lines) {
    if (line.startsWith(`${key}=`)) {
      value = line.slice(key.length + 1).replace(/["\r]/g, '').trim();
    }
  }
  return value;
}

function matchGlob(filePath, pattern) {
  const fp = String(filePath || '').replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const pat = String(pattern || '').replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  if (!pat) return false;

  if (!pat.includes('*') && !pat.includes('?')) {
    const dirPrefix = pat.replace(/\/+$/, '');
    return fp === dirPrefix || fp.startsWith(`${dirPrefix}/`);
  }

  let rx = '^';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '*') {
      if (pat[i + 1] === '*') {
        if (pat[i + 2] === '/') {
          rx += '(?:.+/)?';
          i += 2;
        } else {
          rx += '.*';
          i += 1;
        }
      } else {
        rx += '[^/]*';
      }
    } else if (ch === '?') {
      rx += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      rx += `\\${ch}`;
    } else {
      rx += ch;
    }
  }
  rx += '$';
  return new RegExp(rx).test(fp);
}

function runGit(gitRoot, args) {
  return cp.spawnSync('git', ['-C', gitRoot, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function resolveBaseBranch(workflowDir, homeMode, repo, taskContent, taskRel) {
  const m = taskContent.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?Nhánh gốc(?:\*\*)?\s*:\s*([`'"]?)([^\s`'"]+)\1/);
  if (m && m[2]) return m[2].trim();

  if (homeMode) {
    const featDir = taskRel.split('/')[0];
    const specFm = frontmatter(readText(path.join(workflowDir, featDir, 'SPEC.md')));
    if (specFm.stream) {
      const streamLines = readText(path.join(workflowDir, 'streams', `${specFm.stream}.conf`)).split(/\r?\n/);
      for (const raw of streamLines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const cols = line.split(/\s+/);
        if (cols[0] === repo && cols[1]) return cols[1];
      }
    }
    const repoLines = readText(path.join(workflowDir, 'repos.conf')).split(/\r?\n/);
    for (const raw of repoLines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cols = line.split(/\s+/);
      if (cols[0] === repo && cols[1]) return cols[1];
    }
    return 'main';
  }

  return readProjectConf(workflowDir, 'WORK_BRANCH') || readProjectConf(workflowDir, 'BASE_BRANCH') || 'main';
}

function findWorktreeForBranch(gitRoot, branch) {
  const res = runGit(gitRoot, ['worktree', 'list', '--porcelain']);
  if (res.status !== 0) return '';
  let curPath = '';
  for (const raw of res.stdout.split(/\r?\n/)) {
    if (raw.startsWith('worktree ')) {
      curPath = raw.slice('worktree '.length).trim();
    } else if (raw.startsWith('branch ')) {
      const ref = raw.slice('branch '.length).trim();
      if (ref === `refs/heads/${branch}` || ref === branch) return curPath;
    } else if (!raw.trim()) {
      curPath = '';
    }
  }
  return '';
}

// Xoá nội dung trong chuỗi nháy và comment trên một dòng code để tránh bắt nhầm any/unknown trong comment/string.
function stripCommentsAndStrings(line, isGo) {
  let out = '';
  let quote = null;
  let escape = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];
    if (quote) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\' && !(isGo && quote === '`')) {
        escape = true;
        continue;
      }
      if (ch === quote) {
        out += quote;
        quote = null;
      }
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      out += ' ';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function detectLooseTypeMatch(filePath, rawLine) {
  const ext = path.extname(filePath).toLowerCase();
  const isTs = ['.ts', '.tsx', '.mts', '.cts'].includes(ext);
  const isGo = ext === '.go';
  if (!isTs && !isGo) return '';

  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return '';

  const code = stripCommentsAndStrings(rawLine, isGo);
  if (!code.trim()) return '';

  if (isTs) {
    const patterns = [
      /:\s*(any|unknown)\b/,
      /\bas\s+(any|unknown)\b/,
      /<\s*(any|unknown)\s*>/,
      /\b(?:Array|Promise|Record|Set|Map|Partial|Pick|Omit)\s*<[^>\n]*\b(any|unknown)\b/,
      /:\s*(any|unknown)\[\]/,
    ];
    for (const rx of patterns) {
      const m = code.match(rx);
      if (m) return m[0].trim();
    }
  } else if (isGo) {
    const patterns = [
      /\binterface\s*\{\s*\}/,
      /(?:map\[[^\]]+\]|\[\])any\b/,
    ];
    for (const rx of patterns) {
      const m = code.match(rx);
      if (m) return m[0].trim();
    }
  }
  return '';
}

function parseAddedDiffHunks(diffText) {
  const hunks = [];
  let curFile = '';
  let curHunk = null;
  let nextLine = 0;

  for (const raw of diffText.split(/\r?\n/)) {
    if (raw.startsWith('+++ ')) {
      const target = raw.slice(4).trim();
      curFile = target === '/dev/null' ? '' : target.replace(/^b\//, '');
      curHunk = null;
      continue;
    }
    if (raw.startsWith('@@ ')) {
      const m = raw.match(/\+(\d+)(?:,\d+)?/);
      nextLine = m ? Number(m[1]) : 1;
      curHunk = { file: curFile, lines: [] };
      if (curFile) hunks.push(curHunk);
      continue;
    }
    if (raw.startsWith('+') && !raw.startsWith('+++') && curFile) {
      if (!curHunk) {
        curHunk = { file: curFile, lines: [] };
        hunks.push(curHunk);
      }
      curHunk.lines.push({ line: nextLine++, text: raw.slice(1) });
    }
  }
  return hunks;
}

function checkForbiddenTrailers(gitRoot, base, branch) {
  const blocks = [];
  const logRes = runGit(gitRoot, ['log', '--format=%H%n%B%n===END_COMMIT===', `${base}..${branch}`]);
  if (logRes.status !== 0) return blocks;

  const chunks = logRes.stdout.split('===END_COMMIT===');
  for (const chunk of chunks) {
    const lines = chunk.trim().split(/\r?\n/);
    if (!lines.length || !lines[0]) continue;
    const shortSha = lines[0].slice(0, 7);
    for (const bodyLine of lines.slice(1)) {
      const trimmed = bodyLine.trim();
      if (!trimmed) continue;
      if (
        /^(Co-Authored-By|Signed-off-by|Task|Agent-Id|Generated-by|Change-Id)\s*:/i.test(trimmed) ||
        /Generated with\b.*\b(Claude|Antigravity|Codex|ChatGPT)\b/i.test(trimmed)
      ) {
        blocks.push({
          code: 'forbidden_trailer',
          message: `Commit ${shortSha} chứa trailer/nhắc AI bị cấm: ${trimmed}`,
        });
      }
    }
  }
  return blocks;
}

function isPassingTestLog(text) {
  const src = String(text || '');
  if (!src.trim()) return false;
  if (/exit code:\s*0\b/i.test(src)) return true;
  if (/\bfail\s+0\b/.test(src) && /\bpass\s+[1-9]\d*\b/.test(src) && !/^not ok\b/m.test(src)) return true;
  if (/Tests:?\s+[^\n]*\b[1-9]\d*\s+passed\b/i.test(src) && !/\b[1-9]\d*\s+failed\b/i.test(src)) return true;
  if (/^(?:ok|PASS)\b/m.test(src) && !/^(?:FAIL|--- FAIL:)/m.test(src)) return true;
  return false;
}

function checkWarnings(hunks, worktree, taskContent) {
  const warns = [];

  for (const h of hunks) {
    if (!/dto/i.test(h.file)) continue;
    for (let i = 0; i < h.lines.length; i++) {
      const cur = h.lines[i];
      if (!/\bz\.string\s*\(/.test(cur.text)) continue;
      const windowText = h.lines.slice(i, i + 3).map(x => x.text).join('\n');
      if (!/\.(?:max|uuid|email|url|datetime|length|regex)\s*\(/.test(windowText)) {
        warns.push({
          code: 'dto_missing_max',
          file: h.file,
          line: cur.line,
          message: `DTO có z.string() chưa thấy .max()/ràng buộc độ dài tại ${h.file}:${cur.line}`,
        });
      }
    }
  }

  if (worktree) {
    const logsDir = path.join(worktree, '.run-logs');
    let testLogs = [];
    if (fs.existsSync(logsDir)) {
      testLogs = fs.readdirSync(logsDir)
        .filter(n => /^test-.*\.log$/.test(n))
        .map(n => {
          const full = path.join(logsDir, n);
          let mtimeMs = 0;
          try { mtimeMs = fs.statSync(full).mtimeMs; } catch {}
          return { name: n, full, mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    }
    if (!testLogs.length) {
      warns.push({
        code: 'missing_test_log',
        message: 'Chưa thấy log chạy test trong .run-logs/ của worktree.',
      });
    } else {
      const latestContent = readText(testLogs[0].full);
      if (!isPassingTestLog(latestContent)) {
        warns.push({
          code: 'missing_test_log',
          message: `Log test mới nhất (${testLogs[0].name}) chưa thấy dấu hiệu pass / exit code: 0.`,
        });
      }
    }
  }

  if (!/^###\s+Handoff\b/m.test(taskContent)) {
    warns.push({
      code: 'missing_handoff_or_check',
      message: 'File việc chưa có khối ### Handoff.',
    });
  }
  const checkSec = taskContent.match(/^##\s+Kiểm thật[^\n]*\n([\s\S]*?)(?=\n##\s|$)/m);
  const meaningfulCheck = checkSec
    ? checkSec[1]
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !/^\((?:Coder|Tester)\b.*\)$/.test(l))
        .join('\n')
    : '';
  if (!meaningfulCheck) {
    warns.push({
      code: 'missing_handoff_or_check',
      message: 'Mục ## Kiểm thật của file việc đang trống.',
    });
  }

  return warns;
}

function runPreflight(workflowDir, taskRel) {
  const rel = normalizeWorkflowRel(taskRel);
  const abs = path.join(workflowDir, rel);
  if (!fs.existsSync(abs)) {
    throw new Error(`Không tìm thấy file việc: ${rel}`);
  }
  const taskContent = readText(abs);
  const fm = frontmatter(taskContent);
  const branch = (fm.branch || '').trim();

  if (!branch) {
    return {
      ok: true,
      skipped: true,
      reason: 'task chưa có branch:',
      task: rel,
      branch: '',
      base: '',
      headSha: '',
      blocks: [],
      warns: [],
    };
  }

  const rootDir = path.resolve(workflowDir, '..');
  const homeMode = fs.existsSync(path.join(workflowDir, 'repos.conf'));
  const repo = parseList(fm.repo)[0] || '';
  const gitRoot = homeMode && repo ? path.join(rootDir, repo) : rootDir;
  const base = resolveBaseBranch(workflowDir, homeMode, repo, taskContent, rel);
  const blocks = [];

  const revRes = runGit(gitRoot, ['rev-parse', '--verify', `refs/heads/${branch}`]);
  if (revRes.status !== 0) {
    blocks.push({
      code: 'dirty_or_no_commit',
      message: `Không tìm thấy nhánh '${branch}' trong repo.`,
    });
    return {
      ok: false,
      skipped: false,
      task: rel,
      branch,
      base,
      headSha: '',
      blocks,
      warns: [],
    };
  }
  const headSha = revRes.stdout.trim();
  const worktree = findWorktreeForBranch(gitRoot, branch);

  if (worktree) {
    const stRes = runGit(worktree, ['status', '--porcelain']);
    const dirtyLines = stRes.status === 0
      ? stRes.stdout
          .split(/\r?\n/)
          .map(l => l.trimEnd())
          .filter(Boolean)
          .filter(l => {
            const p = l.slice(3).trim();
            return !/^\?\?\s/.test(l) || !/^(?:\.run-logs\/|\.mr-review\/|\.slot\.[^/]+\.env$)/.test(p);
          })
      : [];
    if (dirtyLines.length) {
      const sample = dirtyLines.slice(0, MAX_DIRTY_FILES).join(', ');
      const extra = dirtyLines.length > MAX_DIRTY_FILES ? ` (+${dirtyLines.length - MAX_DIRTY_FILES} file)` : '';
      blocks.push({
        code: 'dirty_or_no_commit',
        message: `Worktree còn thay đổi chưa commit: ${sample}${extra}`,
      });
    }
  }

  const cntRes = runGit(gitRoot, ['rev-list', '--count', `${base}..${branch}`]);
  const commitCount = cntRes.status === 0 ? Number(cntRes.stdout.trim()) : 0;
  if (cntRes.status !== 0 || !Number.isFinite(commitCount) || commitCount <= 0) {
    blocks.push({
      code: 'dirty_or_no_commit',
      message: `Nhánh ${branch} chưa có commit nào so với ${base}.`,
    });
  }

  const allowedFiles = parseList(fm.files);
  const diffFilesRes = runGit(gitRoot, ['diff', '--name-only', `${base}...${branch}`]);
  if (diffFilesRes.status === 0) {
    const changedFiles = diffFilesRes.stdout.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const f of changedFiles) {
      if (/^(workflow\/|\.mr-review\/)/.test(f) || /(^|\/)\.slot\.[^/]+\.env$/.test(f)) {
        blocks.push({
          code: 'scope_violation',
          file: f,
          message: `Commit chứa file cấm của workflow: ${f}`,
        });
      } else if (allowedFiles.length && !allowedFiles.some(pat => matchGlob(f, pat))) {
        blocks.push({
          code: 'scope_violation',
          file: f,
          message: `File ngoài phạm vi files: ${f}`,
        });
      }
    }
  }

  const diffRes = runGit(gitRoot, ['diff', '-U0', '--no-color', `${base}...${branch}`]);
  const hunks = diffRes.status === 0 ? parseAddedDiffHunks(diffRes.stdout) : [];
  let looseCount = 0;
  for (const h of hunks) {
    for (const item of h.lines) {
      const hit = detectLooseTypeMatch(h.file, item.text);
      if (hit) {
        looseCount++;
        if (looseCount <= MAX_LOOSE_TYPE_BLOCKS) {
          blocks.push({
            code: 'loose_type',
            file: h.file,
            line: item.line,
            message: `Dính kiểu lỏng (${hit}) tại ${h.file}:${item.line}`,
          });
        }
      }
    }
  }
  if (looseCount > MAX_LOOSE_TYPE_BLOCKS) {
    blocks.push({
      code: 'loose_type',
      message: `Còn thêm ${looseCount - MAX_LOOSE_TYPE_BLOCKS} chỗ dính kiểu lỏng khác trong diff.`,
    });
  }

  blocks.push(...checkForbiddenTrailers(gitRoot, base, branch));
  const warns = checkWarnings(hunks, worktree, taskContent);

  // Custom rules theo unit: workflow/stack/<unit>.preflight.json
  const custom = runCustomUnitRules(workflowDir, taskContent, hunks);
  blocks.push(...custom.blocks);
  warns.push(...custom.warns);

  // Kiểm nhanh xung đột sớm với các nhánh việc khác trong cùng tính năng (0-token, 0-worktree)
  const siblingConflicts = findSiblingBranchConflicts(workflowDir, rel, gitRoot, homeMode, repo, branch);
  for (const c of siblingConflicts) {
    const fileNote = c.files.length ? c.files.join(', ') : 'xung đột nội dung';
    warns.push({
      code: 'merge_conflict',
      message: `Nhánh xung đột sớm với ${c.taskB} (${c.branchB}): ${fileNote}`,
    });
  }

  return {
    ok: blocks.length === 0,
    skipped: false,
    task: rel,
    branch,
    base,
    headSha,
    blocks,
    warns,
  };
}

function inferUnitFromTask(taskContent) {
  const m = String(taskContent || '').match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?Unit(?:\*\*)?\s*:\s*([^\n]+)/i);
  if (!m) return '';
  return m[1].split(',')[0].replace(/[`*]/g, '').trim().split(/\s+/)[0] || '';
}

function runCustomUnitRules(workflowDir, taskContent, hunks) {
  const blocks = [];
  const warns = [];
  const unit = inferUnitFromTask(taskContent);
  if (!unit) return { blocks, warns };
  const ruleFile = path.join(workflowDir, 'stack', `${unit}.preflight.json`);
  if (!fs.existsSync(ruleFile)) return { blocks, warns };

  let cfg = null;
  try { cfg = JSON.parse(readText(ruleFile)); } catch { return { blocks, warns }; }
  if (!cfg || !Array.isArray(cfg.rules)) return { blocks, warns };

  for (const rule of cfg.rules) {
    if (!rule || !rule.pattern) continue;
    let rx;
    try { rx = new RegExp(rule.pattern); } catch { continue; }
    const fileGlobs = Array.isArray(rule.files)
      ? rule.files
      : (typeof rule.files === 'string' && rule.files.trim() ? parseList(rule.files) : []);
    const isBlock = String(rule.severity || 'warn').toLowerCase() === 'block';
    let hits = 0;

    for (const h of hunks) {
      if (fileGlobs.length && !fileGlobs.some(g => matchGlob(h.file, g))) continue;
      const isGo = path.extname(h.file).toLowerCase() === '.go';
      for (const item of h.lines) {
        const text = rule.raw === true ? item.text : stripCommentsAndStrings(item.text, isGo);
        if (!rx.test(text)) continue;
        hits++;
        if (hits <= 10) {
          const entry = {
            code: 'custom_rule',
            ruleId: rule.id || '',
            file: h.file,
            line: item.line,
            message: `${rule.message || rule.id || 'Vi phạm quy tắc unit'} tại ${h.file}:${item.line}`,
          };
          if (isBlock) blocks.push(entry);
          else warns.push(entry);
        }
      }
    }
  }
  return { blocks, warns };
}

function extractMergeTreeConflicts(stdout) {
  const files = new Set();
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const m = raw.match(/CONFLICT\s*\([^)]*\):.*\bin\s+(.+)$/);
    if (m && m[1]) files.add(m[1].trim());
  }
  return [...files];
}

function mergePairDryRun(gitRoot, branchA, branchB) {
  const res = runGit(gitRoot, ['merge-tree', '--write-tree', branchA, branchB]);
  if (res.status === 0) return null;
  return extractMergeTreeConflicts(res.stdout);
}

function findSiblingBranchConflicts(workflowDir, taskRel, gitRoot, homeMode, repo, branch) {
  const conflicts = [];
  const featDir = path.join(workflowDir, taskRel.split('/')[0]);
  const tasksDir = path.join(featDir, 'tasks');
  if (!fs.existsSync(tasksDir)) return conflicts;

  const selfName = path.basename(taskRel);
  for (const f of fs.readdirSync(tasksDir).filter(n => n.endsWith('.md')).sort()) {
    if (f === selfName) continue;
    const sfm = frontmatter(readText(path.join(tasksDir, f)));
    if (sfm.status === 'done' || !sfm.branch || sfm.branch === branch) continue;
    const sibRepo = homeMode ? (parseList(sfm.repo)[0] || '') : '';
    if (sibRepo !== repo) continue;
    if (runGit(gitRoot, ['rev-parse', '--verify', `refs/heads/${sfm.branch}`]).status !== 0) continue;
    const files = mergePairDryRun(gitRoot, branch, sfm.branch);
    if (files !== null) {
      conflicts.push({ taskB: sfm.id || f.slice(0, -3), branchB: sfm.branch, files });
    }
  }
  return conflicts;
}

function resolveFeatureDir(workflowDir, featureArg) {
  const clean = normalizeWorkflowRel(featureArg).replace(/\/+$/, '');
  if (!fs.existsSync(workflowDir)) return null;
  const dirs = fs.readdirSync(workflowDir).filter(n => /^F-\d+/.test(n)).sort();
  const exact = dirs.find(d => d === clean);
  if (exact) return { name: exact, full: path.join(workflowDir, exact) };
  const prefixed = dirs.find(d => d.startsWith(`${clean}-`));
  if (prefixed) return { name: prefixed, full: path.join(workflowDir, prefixed) };
  return null;
}

function mergeCheckFeature(workflowDir, featureArg) {
  const found = resolveFeatureDir(workflowDir, featureArg);
  if (!found) {
    throw new Error(`Không tìm thấy tính năng '${featureArg}' trong workflow/.`);
  }
  const tasksDir = path.join(found.full, 'tasks');
  const rootDir = path.resolve(workflowDir, '..');
  const homeMode = fs.existsSync(path.join(workflowDir, 'repos.conf'));

  const byRepo = new Map();
  if (fs.existsSync(tasksDir)) {
    for (const f of fs.readdirSync(tasksDir).filter(n => n.endsWith('.md')).sort()) {
      const fm = frontmatter(readText(path.join(tasksDir, f)));
      if (fm.status === 'done' || !fm.branch) continue;
      const repo = homeMode ? (parseList(fm.repo)[0] || '') : '';
      const gitRoot = homeMode && repo ? path.join(rootDir, repo) : rootDir;
      if (runGit(gitRoot, ['rev-parse', '--verify', `refs/heads/${fm.branch}`]).status !== 0) continue;
      if (!byRepo.has(repo)) byRepo.set(repo, { gitRoot, items: [] });
      byRepo.get(repo).items.push({ id: fm.id || f.slice(0, -3), branch: fm.branch });
    }
  }

  const conflicts = [];
  let checkedPairs = 0;
  for (const [repo, group] of byRepo.entries()) {
    const items = group.items;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (items[i].branch === items[j].branch) continue;
        checkedPairs++;
        const files = mergePairDryRun(group.gitRoot, items[i].branch, items[j].branch);
        if (files !== null) {
          conflicts.push({
            repo,
            taskA: items[i].id,
            branchA: items[i].branch,
            taskB: items[j].id,
            branchB: items[j].branch,
            files,
          });
        }
      }
    }
  }

  return {
    ok: conflicts.length === 0,
    feature: found.name,
    checkedPairs,
    conflicts,
  };
}

function formatMergeCheckText(res) {
  if (res.ok) {
    return `[merge-check] PASS ${res.feature}: không có xung đột (${res.checkedPairs} cặp nhánh).`;
  }
  const lines = [`[merge-check] CONFLICT ${res.feature}: phát hiện ${res.conflicts.length} cặp xung đột:`];
  for (const c of res.conflicts) {
    const prefix = c.repo ? `[${c.repo}] ` : '';
    const files = c.files.length ? c.files.join(', ') : '(xung đột nội dung)';
    lines.push(`- ${prefix}${c.taskA} (${c.branchA}) <-> ${c.taskB} (${c.branchB}): ${files}`);
  }
  return lines.join('\n');
}

function runMergeCheckCli(argv, workflowDir = path.resolve(__dirname)) {
  let featureArg = '';
  let asJson = false;
  for (const a of argv) {
    if (a === '--json') asJson = true;
    else if (a.startsWith('-')) {
      console.error(`[preflight.js] Tham số không hiểu: ${a}`);
      process.exit(EXIT_ARGS);
    } else if (!featureArg) {
      featureArg = a;
    } else {
      console.error(`[preflight.js] Dư tham số: ${a}`);
      process.exit(EXIT_ARGS);
    }
  }
  if (!featureArg) {
    console.error('[preflight.js] Cách dùng: sh workflow/agent.sh merge-check <F-NNN> [--json]');
    process.exit(EXIT_ARGS);
  }
  let res;
  try {
    res = mergeCheckFeature(workflowDir, featureArg);
  } catch (err) {
    console.error(`[preflight.js] Lỗi: ${err.message}`);
    process.exit(EXIT_ARGS);
  }
  if (asJson) console.log(JSON.stringify(res, null, 2));
  else console.log(formatMergeCheckText(res));
  process.exitCode = res.ok ? EXIT_OK : EXIT_BLOCK;
}

function nowMinuteStamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function appendSectionEntry(content, sectionHeading, blockText) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const rx = new RegExp(`(^##\\s+${sectionHeading}[^\\n]*\\n)([\\s\\S]*?)(?=\\n##\\s|$)`, 'm');
  if (rx.test(content)) {
    return content.replace(rx, (_, head, body) => {
      const trimmedBody = body.replace(/\s+$/, '');
      const sep = trimmedBody ? `${eol}${eol}` : '';
      return `${head}${trimmedBody}${sep}${blockText}${eol}`;
    });
  }
  const base = content.replace(/\s+$/, '');
  return `${base}${eol}${eol}## ${sectionHeading}${eol}${blockText}${eol}`;
}

function applyPreflightBlock(workflowDir, taskRel, result) {
  if (!result || result.ok) return false;
  const rel = normalizeWorkflowRel(taskRel);
  const abs = path.join(workflowDir, rel);
  const content = readText(abs);
  if (!content) return false;
  const fm = frontmatter(content);
  if (fm.status === 'reopened') return false;

  const nextTo = fm.assignee || fm.to || 'master';
  let updated = updateFrontmatter(content, {
    status: 'reopened',
    to: nextTo,
  });

  const shaShort = result.headSha ? result.headSha.slice(0, 7) : 'no-head';
  const lines = [`### Preflight FAIL ${nowMinuteStamp()} (${shaShort})`];
  for (const b of result.blocks) lines.push(`- [BLOCK:${b.code}] ${b.message}`);
  for (const w of result.warns) lines.push(`- [WARN:${w.code}] ${w.message}`);
  updated = appendSectionEntry(updated, 'Ghi chú bàn giao', lines.join('\n'));
  writeTextAtomic(abs, updated);
  return true;
}

function formatPreflightText(res) {
  if (res.skipped) {
    return `[preflight] BỎ QUA ${res.task}: ${res.reason}`;
  }
  const statusLabel = res.ok ? 'PASS' : 'FAIL';
  const lines = [`[preflight] ${statusLabel} ${res.task} (${res.branch} vs ${res.base})`];
  for (const b of res.blocks) lines.push(`- BLOCK [${b.code}]: ${b.message}`);
  for (const w of res.warns) lines.push(`- WARN  [${w.code}]: ${w.message}`);
  return lines.join('\n');
}

function runPreflightCli(argv, workflowDir = path.resolve(__dirname)) {
  let taskArg = '';
  let asJson = false;
  let applyBlock = false;
  for (const a of argv) {
    if (a === '--json') asJson = true;
    else if (a === '--apply-block') applyBlock = true;
    else if (a.startsWith('-')) {
      console.error(`[preflight.js] Tham số không hiểu: ${a}`);
      process.exit(EXIT_ARGS);
    } else if (!taskArg) {
      taskArg = a;
    } else {
      console.error(`[preflight.js] Dư tham số: ${a}`);
      process.exit(EXIT_ARGS);
    }
  }
  if (!taskArg) {
    console.error('[preflight.js] Cách dùng: sh workflow/agent.sh preflight <đường dẫn file việc> [--json] [--apply-block]');
    process.exit(EXIT_ARGS);
  }

  let res;
  try {
    res = runPreflight(workflowDir, taskArg);
  } catch (err) {
    console.error(`[preflight.js] Lỗi: ${err.message}`);
    process.exit(EXIT_ARGS);
  }

  let applied = false;
  if (!res.ok && applyBlock) {
    applied = applyPreflightBlock(workflowDir, taskArg, res);
  }

  if (asJson) {
    console.log(JSON.stringify({ ...res, appliedBlock: applied }, null, 2));
  } else {
    console.log(formatPreflightText(res));
  }

  process.exitCode = res.ok ? EXIT_OK : EXIT_BLOCK;
}

if (require.main === module) {
  runPreflightCli(process.argv.slice(2), __dirname);
}

module.exports = {
  runPreflight,
  formatPreflightText,
  applyPreflightBlock,
  mergeCheckFeature,
  formatMergeCheckText,
  runMergeCheckCli,
  matchGlob,
  updateFrontmatter,
  appendSectionEntry,
  readProjectConf,
  frontmatter,
  normalizeWorkflowRel,
  parseList,
  runPreflightCli,
};
