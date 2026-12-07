#!/usr/bin/env node
// agent.js: quản lý phiên (session) và đánh thức chạy ngầm cho Coder/Tester dùng `claude` hoặc `agy` CLI trên Linux.
// Lưu session ID vào workflow/.run/sessions/<id>.json để Master hoặc watch.sh gọi lại đúng phiên cũ,
// tự tạo phiên mới khi chưa có hoặc khi có yêu cầu (--new / lệnh `new <id>`).
// Đồng bộ .run/<id>.pid, .run/<id>.job, .run/<id>.hist và workflow/logs/ để monitor.js hiển thị chính xác.
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const EXIT_OK = 0;
const EXIT_ARGS = 1;
const EXIT_STATE = 3;
const EXIT_ENV = 4;
// inbox: phiên khác đang canh ID này, hay đây là phiên chạy ngầm không ai gọi lại: Master đừng chạy lại inbox
const EXIT_NO_LISTEN = 5;
// wake/run: file thuộc tính năng của Master khác đội (dòng #team trong agents.txt)
const EXIT_TEAM = 6;

const DEFAULT_TIMEOUT_MINUTES = 60;
const DEFAULT_WAIT_POLL_MS = 2000;
const DEFAULT_LOG_LINES = 40;
const STOP_GRACE_MS = 3000;
const WAKE_INIT_POLL_MS = 150;
// Sau khi worker đã chạy: chờ thêm chừng này để phiên mới kịp ghi sessionId trước khi trả lời Master
const WAKE_SESSION_WAIT_MS = 3500;
// Worker phải xoá payload hay tạo log trong chừng này, không thì coi như không khởi động được (sandbox của Master giết
// tiến trình nền ngay khi lệnh Bash xong). Ghi đè: biến môi trường hay khoá WAKE_INIT_WAIT_MS trong project.conf.
const DEFAULT_WAKE_INIT_WAIT_MS = 8000;
// Tiến trình ở PID namespace khác (sandbox) không kill -0 được: worker làm mới mtime của .pid mỗi phút, quá
// PID_STALE_MS không làm mới là đã chết. Khoá .lock chỉ giữ vài giây nên coi là mồ côi sớm hơn.
const PID_BEAT_MS = 60 * 1000;
const PID_STALE_MS = 5 * 60 * 1000;
const LOCK_STALE_MS = 60 * 1000;
const SANDBOX_HINT = 'chạy lại ngoài sandbox (dangerouslyDisableSandbox, hay thêm lệnh vào sandbox.excludedCommands trong ~/.claude/settings.json)';
// Lượt hỏng (.run/<ID>.turn): mẫu lỗi công cụ, chỉ so với stderr và câu trả lời/lỗi cuối, không với đầu ra công cụ.
// Ghi đè bằng FAIL_AUTH_RE, FAIL_DENIED_RE, FAIL_QUOTA_RE trong project.conf (regex, không phân biệt hoa thường).
const DEFAULT_FAIL_AUTH_RE = 'authentication required|authentication.error|not (logged|signed) in|please run /?login|invalid api key|oauth token (has )?expired|login required|unauthori[sz]ed';
const DEFAULT_FAIL_DENIED_RE = 'auto-denied|permission to use \\S+ (has been|was) denied|requested permissions? to use|haven.t granted it yet|tool use was (denied|rejected)';
const DEFAULT_FAIL_QUOTA_RE = 'usage limit|limit reached|hit your limit|rate.limit|quota|resource.exhausted|too many requests|credit balance is too low';
// Hết hạn mức mà không đọc được giờ hồi: thử lại sau chừng này giây
const QUOTA_DEFAULT_WAIT_SEC = 3600;
// Chỉ giữ phần cuối của stderr để phân loại: CLI ghi lỗi chốt ở cuối, phần đầu thường là log khởi động
const MAX_STDERR_KEEP = 64 * 1024;
const TOOL_FAILURES = new Set(['auth', 'denied', 'quota']);
// Tự mở phiên CLI mới khi ngữ cảnh đã to hay cache đã nguội (resume phải ghi lại cả ngữ cảnh vào cache).
// 0 là tắt kiểm tương ứng. Ghi đè trong project.conf.
const DEFAULT_SESSION_MAX_CTX = 150000;
const DEFAULT_SESSION_IDLE_MIN = 60;
const DEFAULT_SESSION_IDLE_CTX = 60000;
const DEFAULT_SESSION_MAX_TURNS = 8;
const DEFAULT_SESSION_IDLE_TURNS = 3;
const DEFAULT_SESSION_PER_TASK = 1;
const HANDOFF_BRIEF_MAX_CHARS = 8000;
const DEFAULT_MAX_REOPENS = 3;
const DEFAULT_MAX_BUG_ROUNDS = 2;
const METRICS_MAX_BYTES = 5 * 1024 * 1024;
const MAX_RESPONSE_PREVIEW_CHARS = 4000;
const MAX_SESSION_HISTORY = 20;
const DEFAULT_INBOX_TIMEOUT_MINUTES = 120;
const INBOX_POLL_MS = 5000;
const MIN_INBOX_POLL_MS = 50;
const ASK_SETTLE_MS = 50;
// Nhịp tim .run/<Master>.listen cũ hơn chừng này giây là lệnh canh đã chết (watch.sh dùng cùng ngưỡng)
const LISTEN_STALE_SECONDS = 60;
// agent.js đặt biến này cho mọi phiên nó chạy ngầm (Coder, Tester, Master qua Telegram hay monitor): không ai gọi lại
// các phiên đó khi một lệnh nền xong, nên inbox từ chối chạy trong đó.
const HEADLESS_ENV = 'WORKFLOW_HEADLESS';
// Khung trò chuyện của monitor: mỗi agent một file .run/chat/<ID>.jsonl, mỗi dòng một tin (Đại ca, agent, mốc hệ thống)
const MAX_CHAT_TEXT = 4000;
const CHAT_MAX_BYTES = 256 * 1024;
const CHAT_KEEP_LINES = 300;

const ROOT = resolveRoot();
const WORKFLOW_DIR = path.join(ROOT, 'workflow');
const RUN_DIR = path.join(WORKFLOW_DIR, '.run');
const SESSIONS_DIR = path.join(RUN_DIR, 'sessions');
const LOGS_DIR = path.join(WORKFLOW_DIR, 'logs');
const AGENTS_FILE = path.join(WORKFLOW_DIR, 'agents.txt');
const PROJECT_CONF = path.join(WORKFLOW_DIR, 'project.conf');
const METRICS_FILE = path.join(RUN_DIR, 'metrics.jsonl');
const COUNTERS_FILE = path.join(RUN_DIR, 'counters.tsv');
// Nhà chung nhiều repo: có workflow/repos.conf. Khi đó mỗi agent (trừ Master) giữ một session riêng cho mỗi repo.
const HOME_MODE = fs.existsSync(path.join(WORKFLOW_DIR, 'repos.conf'));
// Lệnh dùng khi gọi một agent chế độ manual (thường là Master) từ Telegram hay monitor: agents.txt của nó
// không có lệnh CLI. Ghi đè bằng CHAT_CMD=… trong workflow/project.conf.
const DEFAULT_CHAT_CMD = 'claude --permission-mode acceptEdits';

function resolveRoot() {
  // Nhà chung: gốc là thư mục cha của workflow/, không cần là repo git.
  if (fs.existsSync(path.join(__dirname, 'repos.conf'))) return path.resolve(__dirname, '..');
  try {
    const out = cp.execFileSync('git', ['-C', __dirname, 'worktree', 'list', '--porcelain'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    });
    const first = out.split(/\r?\n/).find(l => l.startsWith('worktree '));
    if (first) return first.slice('worktree '.length).trim();
  } catch { }
  try {
    return cp.execFileSync('git', ['-C', __dirname, 'rev-parse', '--show-toplevel'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim();
  } catch {
    return path.resolve(__dirname, '..');
  }
}

function nowIsoLocal() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function nowCompactHist() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function logTimestampPrefix() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function fail(message, code = EXIT_ARGS) {
  console.error(`[agent.js] Lỗi: ${message}`);
  process.exit(code);
}

function ensureDirs() {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, filePath);
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// PID namespace và mã lần khởi động máy của tiến trình này (Linux; macOS, Windows không có /proc thì rỗng). Sandbox
// của Master chạy lệnh trong PID namespace riêng: PID ghi từ đó không kill -0 được từ ngoài, và ngược lại.
let pidContextCache = null;
function pidContext() {
  if (pidContextCache) return pidContextCache;
  let ns = '';
  try { ns = fs.readlinkSync('/proc/self/ns/pid'); } catch { }
  pidContextCache = { ns, boot: readText('/proc/sys/kernel/random/boot_id').trim() };
  return pidContextCache;
}

// Một dòng "<pid> ns=<namespace> boot=<boot_id>": token đầu luôn là PID trần (watch.sh kill -0 token đầu)
function pidLine(pid) {
  const { ns, boot } = pidContext();
  return `${pid}${ns ? ` ns=${ns}` : ''}${boot ? ` boot=${boot}` : ''}\n`;
}

function writePidFile(id, pid) {
  fs.writeFileSync(path.join(RUN_DIR, `${id}.pid`), pidLine(pid), 'utf8');
}

// .pid dạng mới hay dạng cũ (chỉ một số): { pid, ns, boot, mtimeMs } hoặc null
function readPidRecord(id) {
  const file = path.join(RUN_DIR, `${id}.pid`);
  const [first, ...rest] = readText(file).trim().split(/\s+/);
  const pid = Number(first);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  const rec = { pid, ns: '', boot: '', mtimeMs: 0 };
  for (const tok of rest) {
    const m = tok.match(/^(ns|boot)=(.+)$/);
    if (m) rec[m[1]] = m[2];
  }
  try { rec.mtimeMs = fs.statSync(file).mtimeMs; } catch { }
  return rec;
}

function readPidFile(id) {
  const rec = readPidRecord(id);
  return rec ? rec.pid : null;
}

// Tiến trình ghi ở rec còn sống không. Khác boot_id: máy đã khởi động lại, chết. Khác namespace: không kiểm được
// bằng kill -0 (kết quả luôn sai), nên tin vào mtime của file (worker làm mới mỗi PID_BEAT_MS) tới staleMs.
function isRecordAlive(rec, staleMs) {
  const here = pidContext();
  if (rec.boot && here.boot && rec.boot !== here.boot) return false;
  if (rec.ns && rec.ns !== here.ns) return Date.now() - rec.mtimeMs < staleMs;
  return isPidAlive(rec.pid);
}

function isForeignRecord(rec) {
  return Boolean(rec && rec.ns && rec.ns !== pidContext().ns);
}

function isAgentRunning(id) {
  const rec = readPidRecord(id);
  if (!rec) return false;
  if (isRecordAlive(rec, PID_STALE_MS)) return true;
  // Dọn file .pid cũ nếu tiến trình đã tắt đột ngột.
  try { fs.unlinkSync(path.join(RUN_DIR, `${id}.pid`)); } catch { }
  return false;
}

// Số trong project.conf (biến môi trường cùng tên được ưu tiên, để test và Đại ca thử nhanh); sai hay trống thì mặc định
function confNumber(key, fallback) {
  const fromEnv = process.env[key];
  const raw = fromEnv !== undefined && fromEnv !== '' ? fromEnv : readProjectConf(key);
  const n = Number(raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

// Tách dòng lệnh theo shell cơ bản (hỗ trợ ngoặc đơn/kép và backslash) để giữ nguyên các tham số có khoảng trắng.
function splitShellArgs(raw) {
  const args = [];
  let cur = '';
  let quote = null;
  let escape = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escape) {
      cur += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) { args.push(cur); cur = ''; }
      continue;
    }
    cur += ch;
  }
  if (cur) args.push(cur);
  return args;
}

function readAgents() {
  if (!fs.existsSync(AGENTS_FILE)) {
    fail(`Thiếu ${AGENTS_FILE}. Hãy cài workflow trước.`, EXIT_ENV);
  }
  const lines = readText(AGENTS_FILE).split(/\r?\n/);
  const agents = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!match) continue;
    agents.push({
      id: match[1],
      role: match[2],
      mode: match[3],
      cmdLine: (match[4] || '').trim(),
    });
  }
  return agents;
}

function findAgentOrFail(id) {
  if (!id) fail('Thiếu <id> của agent.');
  const agent = readAgents().find(a => a.id === id);
  if (!agent) {
    fail(`Không tìm thấy '${id}' trong workflow/agents.txt.`, EXIT_ARGS);
  }
  return agent;
}

function readProjectConf(key) {
  const lines = readText(PROJECT_CONF).split(/\r?\n/);
  let value = '';
  for (const line of lines) {
    if (line.startsWith(`${key}=`)) value = line.slice(key.length + 1).replace(/["\r]/g, '').trim();
  }
  return value;
}

const KNOWN_CLIS = new Set(['claude', 'agy', 'opencode']);

function firstCliOf(cmdLine) {
  const tokens = splitShellArgs(cmdLine);
  let idx = tokens[0] === 'env' ? 1 : 0;
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) idx++;
  return path.basename(tokens[idx] || '');
}

// Agent manual (Master chat trong ứng dụng) không có lệnh CLI trong agents.txt: dùng CHAT_CMD để gọi được nó.
function effectiveCmdLine(agent) {
  if (agent.mode === 'manual' && !KNOWN_CLIS.has(firstCliOf(agent.cmdLine))) {
    return readProjectConf('CHAT_CMD') || DEFAULT_CHAT_CMD;
  }
  return agent.cmdLine;
}

function detectToolConfig(agent) {
  const tokens = splitShellArgs(effectiveCmdLine(agent));
  const envVars = {};
  let idx = 0;

  // Hỗ trợ khai báo env đầu lệnh như `env CLAUDE_CONFIG_DIR=... claude ...` hoặc `FOO=bar claude ...`.
  if (tokens[0] === 'env') idx = 1;
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    const eq = tokens[idx].indexOf('=');
    envVars[tokens[idx].slice(0, eq)] = tokens[idx].slice(eq + 1);
    idx++;
  }

  const bin = tokens[idx] || '';
  const baseBin = path.basename(bin);
  if (baseBin !== 'claude' && baseBin !== 'agy' && baseBin !== 'opencode') {
    fail(
      `Agent '${agent.id}' (mode: ${agent.mode}) không cấu hình CLI 'claude', 'agy' hoặc 'opencode' trong workflow/agents.txt (hiện có: '${agent.cmdLine || '(trống)'}').`,
      EXIT_ENV
    );
  }

  return {
    tool: baseBin,
    bin,
    envVars,
    rawArgs: tokens.slice(idx + 1),
  };
}

function frontmatter(text) {
  const lines = text.split(/\r?\n/);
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

function scanWaitingFiles(agentId) {
  if (!fs.existsSync(WORKFLOW_DIR)) return [];
  const results = [];
  const agent = fs.existsSync(AGENTS_FILE) ? readAgents().find(a => a.id === agentId) : null;
  const agentRole = agent ? agent.role : '';
  const entries = fs.readdirSync(WORKFLOW_DIR).filter(n => /^F-\d+/.test(n)).sort();
  for (const dir of entries) {
    const featureDir = path.join(WORKFLOW_DIR, dir);
    let stat;
    try { stat = fs.statSync(featureDir); } catch { continue; }
    if (!stat.isDirectory()) continue;

    const candidates = [path.join(featureDir, 'SPEC.md')];
    for (const sub of ['tasks', 'questions', 'bugs']) {
      const subDir = path.join(featureDir, sub);
      if (!fs.existsSync(subDir)) continue;
      for (const f of fs.readdirSync(subDir).filter(n => n.endsWith('.md')).sort()) {
        candidates.push(path.join(subDir, f));
      }
    }

    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      const fm = frontmatter(readText(filePath));
      let match = (fm.to || 'none') === agentId;
      if (!match && /\/tasks\/[^/]+\.md$/.test(filePath.replace(/\\/g, '/'))) {
        if (agentRole === 'reviewer' && fm.status === 'in_verify' && fm.reviewer === agentId && (fm.review_status || 'pending') === 'pending') {
          match = true;
        } else if (agentRole === 'tester') {
          if (fm.status === 'in_verify' && fm.tester === agentId && (fm.test_status || 'pending') === 'pending') {
            match = true;
          } else if (['ready', 'in_progress'].includes(fm.status) && fm.tester === agentId && fm.suite_status === 'pending') {
            match = true;
          }
        }
      }
      if (match) {
        results.push(toWorkflowRel(filePath));
      }
    }
  }
  return results;
}

// ---------- Khung trò chuyện (monitor đọc .run/chat/<ID>.jsonl) ----------
// entry: { from: 'owner' | <ID agent> | 'system', kind?: 'start' | 'reply' | 'delivered', via?, task?, exit?, text }.
// File quá lớn thì chỉ giữ CHAT_KEEP_LINES dòng cuối. Lỗi ghi không làm hỏng lượt chạy (chỉ là phần hiển thị).
function appendChat(id, entry) {
  try {
    const dir = path.join(RUN_DIR, 'chat');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${id}.jsonl`);
    // Dài quá thì giữ phần cuối: câu kết luận của agent nằm ở cuối
    const full = String(entry.text || '');
    const text = full.length > MAX_CHAT_TEXT ? `…${full.slice(-(MAX_CHAT_TEXT - 1))}` : full;
    fs.appendFileSync(file, `${JSON.stringify({ at: Date.now(), ...entry, text })}\n`, 'utf8');
    if (fs.statSync(file).size > CHAT_MAX_BYTES) {
      const lines = readText(file).split('\n').filter(Boolean);
      fs.writeFileSync(file, `${lines.slice(-CHAT_KEEP_LINES).join('\n')}\n`, 'utf8');
    }
  } catch { }
}

// "Đại ca (Telegram)" → 'telegram'; "Đại ca (monitor)" → 'monitor'. Không phải Đại ca thì '' (Master gọi, watch.sh)
function ownerVia(from) {
  if (!/^Đại ca/.test(from || '')) return '';
  return /telegram/i.test(from) ? 'telegram' : /monitor/i.test(from) ? 'monitor' : 'khác';
}

// Đường dẫn tương đối với workflow/, luôn dấu "/" (Windows cũng vậy) để so được với watch.sh và .run/<ID>.inbox
function toWorkflowRel(absPath) {
  return path.relative(WORKFLOW_DIR, absPath).split(path.sep).join('/');
}

// File trao đổi Master hay watch.sh truyền vào (--task, --files): "workflow/F-…", "./workflow/F-…", đường dẫn tuyệt
// đối, dấu \ của Windows đều về dạng "F-…/tasks/T-01.md" như scanWaitingFiles trả. Không chuẩn hoá thì nhãn .job
// không ghi được (monitor không biết agent làm tính năng nào) và nhà chung không đoán được repo của lượt.
function normalizeWorkflowRel(p) {
  let rel = String(p).replace(/\\/g, '/');
  const wfAbs = `${WORKFLOW_DIR.replace(/\\/g, '/')}/`;
  if (rel.startsWith(wfAbs)) rel = rel.slice(wfAbs.length);
  rel = rel.replace(/^(\.\/)+/, '');
  if (rel.startsWith('workflow/')) rel = rel.slice('workflow/'.length);
  return rel;
}

// Đội của Master: dòng "#team master-01: coder-01 tester-01" trong agents.txt. Dòng bắt đầu bằng # nên mọi trình đọc
// agents.txt cũ bỏ qua, định dạng không đổi. Trả Map thành viên → Master; ID ở hai dòng thì lấy dòng đầu (lint báo).
function readTeams() {
  const teams = new Map();
  for (const raw of readText(AGENTS_FILE).split(/\r?\n/)) {
    const tokens = raw.replace(/,/g, ' ').trim().split(/\s+/);
    if (tokens[0] !== '#team' || tokens.length < 3) continue;
    const head = tokens[1].replace(/:$/, '');
    for (const member of tokens.slice(2)) {
      if (member !== ':' && !teams.has(member)) teams.set(member, head);
    }
  }
  return teams;
}

// Metadata năng lực/chi phí: dòng "#meta <ID>: tier=fast|strong model=<tên> cost=<1-3>" trong agents.txt.
function readAgentMeta() {
  const meta = new Map();
  for (const raw of readText(AGENTS_FILE).split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('#meta')) continue;
    const tokens = trimmed.split(/\s+/);
    if (tokens[0] !== '#meta' || tokens.length < 3) continue;
    const id = tokens[1].replace(/:$/, '');
    if (!id) continue;
    const entry = { tier: '', model: '', cost: 2 };
    for (const tok of tokens.slice(2)) {
      const eq = tok.indexOf('=');
      if (eq <= 0) continue;
      const k = tok.slice(0, eq).toLowerCase();
      const v = tok.slice(eq + 1);
      if (k === 'tier') entry.tier = v.toLowerCase();
      else if (k === 'model') entry.model = v;
      else if (k === 'cost') {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) entry.cost = n;
      }
    }
    meta.set(id, entry);
  }
  return meta;
}

function modelLabelOfAgent(agent, meta) {
  const m = meta.get(agent.id);
  if (m && m.model) return m.model;
  const flagModel = modelArgOf(splitShellArgs(agent.cmdLine));
  return flagModel || firstCliOf(agent.cmdLine) || '';
}

function riskOfTask(taskFm, specFm) {
  const rawRisk = String(taskFm.risk || '').trim().toLowerCase();
  if (rawRisk === 'low' || rawRisk === 'high') return rawRisk;
  if (rawRisk === 'med' || rawRisk === 'medium') return 'med';
  const rawScore = String(specFm.score || '');
  if (/cờ đỏ/i.test(rawScore)) return 'high';
  const sm = rawScore.match(/\d+/);
  if (sm) {
    const score = Number(sm[0]);
    if (score >= 7) return 'high';
    if (score <= 3) return 'low';
  }
  return 'med';
}

function agentHealthOf(agent) {
  if (!agent || !agent.id) {
    return { id: '', role: '', healthy: false, running: false, paused: false, toolFail: null, rank: 2, reason: '' };
  }
  const pausedFile = path.join(RUN_DIR, `${agent.id}.paused`);
  const paused = fs.existsSync(pausedFile);
  const toolFail = toolFailureOf(agent.id);
  const running = isAgentRunning(agent.id);
  const healthy = !paused && !toolFail;
  const rank = healthy ? (running ? 1 : 0) : 2;
  let reason = '';
  if (toolFail) reason = `${toolFail.reason}: ${failureHint(toolFail.reason, toolFail.retry_after)}`;
  else if (paused) reason = readText(pausedFile).trim() || 'đang tạm dừng';
  return { id: agent.id, role: agent.role, healthy, running, paused, toolFail, rank, reason };
}

function readAgentFailureRates() {
  try {
    const rep = require('./metrics.js').computeMetrics(WORKFLOW_DIR, { days: 14 });
    return rep && rep.byAgent ? rep.byAgent : {};
  } catch {
    return {};
  }
}

function findFailoverAgent(fromId, roleOverride = '', eligibleIds = null) {
  if (!fs.existsSync(AGENTS_FILE)) return null;
  const agents = readAgents();
  const fromAgent = agents.find(a => a.id === fromId);
  const targetRole = roleOverride || (fromAgent ? fromAgent.role : '');
  if (!targetRole) return null;
  const fromCli = fromAgent ? firstCliOf(fromAgent.cmdLine) : '';
  const meta = readAgentMeta();
  const costOf = a => (meta.get(a.id) ? meta.get(a.id).cost : 2);

  const cands = agents
    .filter(a => a.id !== fromId && a.role === targetRole && (!eligibleIds || eligibleIds.has(a.id)))
    .map(a => ({ agent: a, health: agentHealthOf(a), cli: firstCliOf(a.cmdLine) }))
    .filter(x => x.health.healthy);
  if (!cands.length) return null;

  cands.sort((a, b) => {
    const diffCliA = fromCli && a.cli !== fromCli ? 0 : 1;
    const diffCliB = fromCli && b.cli !== fromCli ? 0 : 1;
    if (diffCliA !== diffCliB) return diffCliA - diffCliB;
    if (a.health.rank !== b.health.rank) return a.health.rank - b.health.rank;
    return costOf(a.agent) - costOf(b.agent);
  });
  return cands[0].agent;
}

function routeTask(taskArg) {
  const rel = normalizeWorkflowRel(taskArg);
  const abs = path.join(WORKFLOW_DIR, rel);
  if (!fs.existsSync(abs)) fail(`Không tìm thấy file việc: ${rel}`, EXIT_ARGS);
  const taskFm = frontmatter(readText(abs));
  const dir = rel.split('/')[0];
  const specFm = frontmatter(readText(path.join(WORKFLOW_DIR, dir, 'SPEC.md')));
  const master = specFm.master || '';
  const lane = specFm.lane || 'full';
  const risk = riskOfTask(taskFm, specFm);

  const agents = readAgents();
  const teams = readTeams();
  const meta = readAgentMeta();
  const counters = readLoopCounters();
  const failRates = readAgentFailureRates();
  const healthMap = new Map(agents.map(a => [a.id, agentHealthOf(a)]));

  const eligible = role => agents.filter(a => {
    if (a.role !== role) return false;
    const head = teams.get(a.id);
    return !master || !head || head === master;
  });
  const healthRank = a => (healthMap.get(a.id) ? healthMap.get(a.id).rank : 0);
  const failRateOf = a => (failRates[a.id] && typeof failRates[a.id].failureRatePct === 'number' ? failRates[a.id].failureRatePct : 0);
  const teamRank = a => (master && teams.get(a.id) === master ? 0 : 1);
  const costOf = a => (meta.get(a.id) ? meta.get(a.id).cost : 2);
  const tierOf = a => (meta.get(a.id) ? meta.get(a.id).tier : '');

  const coders = eligible('coder').slice().sort((a, b) => {
    if (healthRank(a) !== healthRank(b)) return healthRank(a) - healthRank(b);
    const pref = risk === 'high' ? 'strong' : 'fast';
    const ta = tierOf(a) === pref ? 0 : 1;
    const tb = tierOf(b) === pref ? 0 : 1;
    if (ta !== tb) return ta - tb;
    if (teamRank(a) !== teamRank(b)) return teamRank(a) - teamRank(b);
    if (costOf(a) !== costOf(b)) return costOf(a) - costOf(b);
    return failRateOf(a) - failRateOf(b);
  });
  const pickedCoder = coders[0] || null;
  const coderModel = pickedCoder ? modelLabelOfAgent(pickedCoder, meta) : '';

  const pickDifferentModel = role => eligible(role).slice().sort((a, b) => {
    if (healthRank(a) !== healthRank(b)) return healthRank(a) - healthRank(b);
    const da = coderModel && modelLabelOfAgent(a, meta) === coderModel ? 1 : 0;
    const db = coderModel && modelLabelOfAgent(b, meta) === coderModel ? 1 : 0;
    if (da !== db) return da - db;
    if (teamRank(a) !== teamRank(b)) return teamRank(a) - teamRank(b);
    if (costOf(a) !== costOf(b)) return costOf(a) - costOf(b);
    return failRateOf(a) - failRateOf(b);
  })[0] || null;

  const pickedReviewer = pickDifferentModel('reviewer');
  const pickedTester = lane === 'quick' ? (master ? { id: master, role: 'master' } : null) : pickDifferentModel('tester');
  const reviewMode = risk === 'low' ? 'trực tiếp' : 'skill';

  const reopens = Math.max(Number(taskFm.reopen_count) || 0, counters.taskReopen.get(rel) || 0);
  const curAssignee = taskFm.assignee || (pickedCoder ? pickedCoder.id : '');
  const curMeta = meta.get(curAssignee);
  let escalate = null;
  if (reopens >= 2 && curMeta && curMeta.tier === 'fast') {
    const strongCoder = eligible('coder').find(a => tierOf(a) === 'strong' && a.id !== curAssignee && healthMap.get(a.id)?.healthy);
    if (strongCoder) {
      escalate = {
        from: curAssignee,
        to: strongCoder.id,
        reason: `việc đã mở lại ${reopens} lần trên bậc fast`,
      };
    }
  }

  let failover = null;
  const curHealth = healthMap.get(curAssignee);
  const longQuota = Boolean(
    curHealth && curHealth.toolFail && curHealth.toolFail.reason === 'quota' &&
    Number(curHealth.toolFail.retry_after) - nowEpochSec() >= 900
  );
  if (curHealth && (!curHealth.healthy || longQuota)) {
    const eligibleCoderIds = new Set(eligible('coder').map(a => a.id));
    const fb = findFailoverAgent(curAssignee, 'coder', eligibleCoderIds) || findFailoverAgent(curAssignee, 'coder');
    if (fb) {
      failover = {
        from: curAssignee,
        to: fb.id,
        reason: curHealth.reason || 'đang tạm dừng hoặc hết hạn mức',
      };
    }
  }

  const healthSummary = {};
  for (const a of [pickedCoder, pickedReviewer, pickedTester]) {
    if (a && a.id && healthMap.has(a.id)) {
      const h = healthMap.get(a.id);
      healthSummary[a.id] = { healthy: h.healthy, running: h.running, paused: h.paused };
    }
  }

  return {
    file: rel,
    master,
    lane,
    risk,
    assignee: pickedCoder ? pickedCoder.id : null,
    assigneeModel: coderModel || null,
    reviewer: pickedReviewer ? pickedReviewer.id : null,
    reviewerModel: pickedReviewer ? modelLabelOfAgent(pickedReviewer, meta) : null,
    reviewMode,
    tester: pickedTester ? pickedTester.id : null,
    testerModel: pickedTester && pickedTester.cmdLine ? modelLabelOfAgent(pickedTester, meta) : null,
    escalate,
    failover,
    health: healthSummary,
  };
}

function cmdRoute(argv) {
  let taskFile = '';
  let asJson = false;
  for (const a of argv) {
    if (a === '--json') asJson = true;
    else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else if (!taskFile) taskFile = a;
    else fail(`Dư tham số: ${a}`);
  }
  if (!taskFile) fail('Cách dùng: sh workflow/agent.sh route <đường dẫn file việc> [--json]');
  const res = routeTask(taskFile);
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log(`Định tuyến ${res.file} (risk=${res.risk}, lane=${res.lane}):`);
  console.log(`- assignee: ${res.assignee || '(không có)'}${res.assigneeModel ? ` [${res.assigneeModel}]` : ''}`);
  console.log(`- reviewer: ${res.reviewer || '(không có)'}${res.reviewerModel ? ` [${res.reviewerModel}]` : ''} | Cách review: ${res.reviewMode}`);
  console.log(`- tester:   ${res.tester || '(không có)'}${res.testerModel ? ` [${res.testerModel}]` : ''}`);
  if (res.escalate) {
    console.log(`! Đề xuất nâng bậc model: ${res.escalate.from} -> ${res.escalate.to} (${res.escalate.reason})`);
  }
  if (res.failover) {
    console.log(`! Đề xuất failover: ${res.failover.from} -> ${res.failover.to} (${res.failover.reason})`);
  }
}

// Master cầm tính năng chứa file (dòng master: trong SPEC.md của thư mục F-…); '' nếu chưa ghi
function featureMasterOf(rel, cache) {
  const dir = rel.split('/')[0];
  if (!cache.has(dir)) cache.set(dir, frontmatter(readText(path.join(WORKFLOW_DIR, dir, 'SPEC.md'))).master || '');
  return cache.get(dir);
}

function isAgentIdleForTeam(agentId, headMaster, cache) {
  if (isAgentRunning(agentId)) return false;
  const waiting = scanWaitingFiles(agentId);
  return !waiting.some(f => featureMasterOf(f, cache) === headMaster);
}

// Luật đội: Coder, Tester, Reviewer trong đội của một Master chỉ làm việc của tính năng Master đó cầm. Người chung
// (không thuộc đội nào) mỗi lượt chỉ làm cho một Master, luân phiên, để một phiên CLI không lẫn hai tính năng.
// Khi TEAM_BORROW=1, nếu thành viên đang rảnh (không có việc của Master chủ quản), cho phép mượn cho Master khác.
function applyTeamRules(agent, files, isExplicit, rotate) {
  if (agent.role === 'master' || !files.length) return { files, held: [] };
  const cache = new Map();
  const head = readTeams().get(agent.id);
  if (!head) return { files: rotate ? narrowToOneMaster(agent.id, files, cache) : files, held: [] };

  const borrowEnabled = confNumber('TEAM_BORROW', 0) === 1;
  const ownFiles = [];
  const foreignFiles = [];
  for (const f of files) {
    const owner = featureMasterOf(f, cache);
    if (owner && owner !== head) foreignFiles.push(f);
    else ownFiles.push(f);
  }

  if (borrowEnabled) {
    if (ownFiles.length) {
      if (isExplicit && foreignFiles.length && !isAgentIdleForTeam(agent.id, head, cache)) {
        fail(
          `${agent.id} đang bận hoặc có việc của đội ${head}, chưa mượn được cho: ${foreignFiles.join(', ')}.`,
          EXIT_TEAM
        );
      }
      return { files: ownFiles, held: [] };
    }
    if (foreignFiles.length && isAgentIdleForTeam(agent.id, head, cache)) {
      return { files: rotate ? narrowToOneMaster(agent.id, foreignFiles, cache) : foreignFiles, held: [] };
    }
  }

  if (foreignFiles.length && isExplicit) {
    fail(
      `${agent.id} thuộc đội ${head}, không nhận việc của tính năng do Master khác cầm: ${foreignFiles.join(', ')}. ` +
      `Giao người trong đội của Master đó, hay nhờ Đại ca chuyển ${agent.id} sang đội khác (dòng #team trong workflow/agents.txt).`,
      EXIT_TEAM
    );
  }
  return { files: ownFiles, held: foreignFiles };
}

// Người chung có việc của nhiều Master: lượt này làm cho Master đứng sau Master lượt trước (.run/<ID>.lastm, watch.sh
// ghi cùng file), hết vòng thì quay về đầu. File của tính năng chưa ghi master: đi cùng lượt nào cũng được.
function narrowToOneMaster(id, files, cache) {
  const byMaster = new Map();
  for (const f of files) {
    const owner = featureMasterOf(f, cache);
    if (!byMaster.has(owner)) byMaster.set(owner, []);
    byMaster.get(owner).push(f);
  }
  const masters = [...byMaster.keys()].filter(Boolean).sort();
  if (masters.length <= 1) return files;
  const lastFile = path.join(RUN_DIR, `${id}.lastm`);
  const last = readText(lastFile).trim();
  const pick = masters.find(m => m > last) || masters[0];
  fs.writeFileSync(lastFile, `${pick}\n`, 'utf8');
  return [...byMaster.get(pick), ...(byMaster.get('') || [])];
}

function jobLabelOf(files) {
  const labels = [];
  for (const rel of files) {
    const m = rel.match(/^(F-\d+)[^/]*\/[a-z]+\/([^/]+)\.md$/);
    if (m) labels.push(`${m[1]} ${m[2]}`);
    else {
      const fMatch = rel.match(/^(F-\d+)/);
      if (fMatch) labels.push(fMatch[1]);
    }
  }
  return [...new Set(labels)].join(', ');
}

// repoOfFiles <file tương đối trong workflow/>: repo của lượt làm việc nếu mọi file cùng chỉ về đúng một repo.
// Việc đọc `repo:`; lỗi và câu hỏi đọc `repo:` của việc ở dòng `task:`. Không xác định được thì trả ''.
function repoOfFiles(files) {
  const repos = new Set();
  for (const rel of files) {
    const name = repoOfFile(rel);
    if (!name) return '';
    repos.add(name);
  }
  return repos.size === 1 ? [...repos][0] : '';
}

// repoOfFile: repo của một file chờ (đúng một repo), '' nếu không có hay có nhiều repo
function repoOfFile(rel) {
  const abs = path.join(WORKFLOW_DIR, rel);
  const fm = frontmatter(readText(abs));
  let repo = fm.repo || '';
  if (!repo && fm.task && /\/(bugs|questions)\//.test(rel)) {
    const taskFile = path.join(path.dirname(path.dirname(abs)), 'tasks', `${fm.task}.md`);
    repo = frontmatter(readText(taskFile)).repo || '';
  }
  const names = repo.replace(/[[\]"']/g, '').split(/[\s,]+/).filter(Boolean);
  return names.length === 1 ? names[0] : '';
}

// Nhà chung: file chờ thuộc nhiều repo thì lượt này chỉ làm một repo (repo đầu theo tên), phần còn lại vẫn
// to: agent nên lần đánh thức sau làm tiếp; nhờ vậy mỗi lượt dùng đúng phiên của một repo.
function narrowToOneRepo(files) {
  const byRepo = new Map();
  for (const rel of files) {
    const r = repoOfFile(rel);
    if (!byRepo.has(r)) byRepo.set(r, []);
    byRepo.get(r).push(rel);
  }
  const named = [...byRepo.keys()].filter(Boolean).sort();
  // Chưa có repo nào xác định: làm cả lượt (ô phiên '*'). Có ít nhất một repo: chỉ file của repo đó, file không
  // ghi repo: để lượt sau (ô '*'), không kéo việc của repo thật sang phiên '*'
  if (!named.length) return files;
  return byRepo.get(named[0]);
}

function sessionFilePath(id) {
  return path.join(SESSIONS_DIR, `${id}.json`);
}

function loadSession(id) {
  return readJson(sessionFilePath(id));
}

function upsertSessionHistory(history, entry) {
  if (!entry || !entry.sessionId) return Array.isArray(history) ? history : [];
  const list = Array.isArray(history) ? history.filter(h => h && h.sessionId && h.sessionId !== entry.sessionId) : [];
  const prev = Array.isArray(history) ? history.find(h => h && h.sessionId === entry.sessionId) : null;
  const merged = {
    sessionId: entry.sessionId,
    tool: entry.tool || (prev && prev.tool) || '',
    createdAt: (prev && prev.createdAt) || entry.createdAt || nowIsoLocal(),
    lastUsedAt: entry.lastUsedAt || (prev && prev.lastUsedAt) || nowIsoLocal(),
    lastTask: entry.lastTask || (prev && prev.lastTask) || '',
    taskKey: entry.taskKey || (prev && prev.taskKey) || '',
    repo: entry.repo || (prev && prev.repo) || '',
    turnCount: typeof entry.turnCount === 'number' ? entry.turnCount : ((prev && prev.turnCount) || 0),
  };
  // Cỡ ngữ cảnh của lượt cuối trên phiên này: quyết định có resume tiếp không (rotationReasonOf)
  const ctx = typeof entry.lastCtxTokens === 'number' ? entry.lastCtxTokens : (prev && prev.lastCtxTokens);
  if (typeof ctx === 'number') merged.lastCtxTokens = ctx;
  return [merged, ...list].slice(0, MAX_SESSION_HISTORY);
}

function saveSession(id, patch) {
  const current = loadSession(id) || {};
  const next = { ...current, ...patch, id };
  if (next.sessionId) {
    next.history = upsertSessionHistory(current.history, {
      sessionId: next.sessionId,
      tool: next.tool,
      createdAt: next.createdAt || current.createdAt,
      lastUsedAt: next.lastUsedAt || nowIsoLocal(),
      lastTask: next.lastTask,
      taskKey: patch.taskKey || '',
      repo: patch.repo,
      turnCount: typeof patch.sessionTurnCount === 'number' ? patch.sessionTurnCount : undefined,
      lastCtxTokens: patch.lastCtxTokens,
    });
    if (patch.taskKey) {
      const prevByTask = current.byTask && typeof current.byTask === 'object' ? current.byTask : {};
      const mergedByTask = {
        ...prevByTask,
        [patch.taskKey]: {
          sessionId: next.sessionId,
          tool: next.tool || '',
          lastUsedAt: nowIsoLocal(),
          repo: patch.repo || '',
        },
      };
      const sortedTasks = Object.entries(mergedByTask)
        .sort((a, b) => Date.parse((b[1] && b[1].lastUsedAt) || '') - Date.parse((a[1] && a[1].lastUsedAt) || ''))
        .slice(0, MAX_SESSION_HISTORY);
      next.byTask = Object.fromEntries(sortedTasks);
      next.lastTaskKey = patch.taskKey;
    }
    // Nhớ session theo repo để lần sau quay lại đúng repo thì dùng lại đúng session đó.
    if (patch.repo) {
      // Lượt nhà chung đầu tiên của bản cài một repo: giữ phiên đang làm dở (và việc của nó) để sau còn gắn đúng repo
      if (!current.byRepo && current.sessionId && !current.legacySessionId) {
        next.legacySessionId = current.sessionId;
        next.legacyTask = current.lastTask || '';
      }
      next.byRepo = { ...(current.byRepo || {}), [patch.repo]: { sessionId: next.sessionId, tool: next.tool || '', lastUsedAt: nowIsoLocal() } };
      // Phiên cũ đã được gắn vào một repo: hết là phiên chờ gắn
      if (next.legacySessionId && next.legacySessionId === next.sessionId) {
        delete next.legacySessionId;
        delete next.legacyTask;
      }
    }
  }
  delete next.sessionTurnCount;
  delete next.repo;
  delete next.taskKey;
  writeJsonAtomic(sessionFilePath(id), next);
  return next;
}

function acquireAgentLock(id) {
  ensureDirs();
  const lockPath = path.join(RUN_DIR, `${id}.lock`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      const { ns, boot } = pidContext();
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: nowIsoLocal(), ns, boot }) + '\n', 'utf8');
      fs.closeSync(fd);
      // fail() gọi process.exit nên khối catch của nơi gọi không chạy tới: nhả khoá cả lúc tiến trình thoát. Chỉ xoá
      // khi khoá còn là của mình (wake nhả sớm, tiến trình khác có thể đã lấy khoá mới trước lúc này thoát).
      const release = () => {
        process.removeListener('exit', release);
        const holder = readJson(lockPath);
        if (holder && holder.pid === process.pid && (holder.ns || '') === ns) {
          try { fs.unlinkSync(lockPath); } catch { }
        }
      };
      process.on('exit', release);
      return release;
    } catch (err) {
      if (err && err.code !== 'EEXIST') throw err;
      const existing = readJson(lockPath);
      let lockMtime = 0;
      try { lockMtime = fs.statSync(lockPath).mtimeMs; } catch { }
      const lockRec = existing && { pid: existing.pid, ns: existing.ns || '', boot: existing.boot || '', mtimeMs: lockMtime };
      if (lockRec && isRecordAlive(lockRec, LOCK_STALE_MS)) {
        fail(`Agent '${id}' đang có tiến trình khởi chạy khác giữ khoá (pid ${existing.pid}).`, EXIT_STATE);
      }
      // Khoá mồ côi do tiến trình trước chết ngang: dọn rồi thử lại một lần.
      try { fs.unlinkSync(lockPath); } catch { }
    }
  }
  fail(`Không lấy được khoá cho '${id}'.`, EXIT_STATE);
}

// Chuẩn hoá cờ từ agents.txt để tránh đụng với cờ resume/session/output-format/print do script quản lý.
function stripManagedArgs(tool, rawArgs, overrides) {
  const cleaned = [];
  // Các cờ do agent.js tự quản lý, loại khỏi rawArgs của từng tool
  const skipWithVal = new Set();
  if (tool === 'claude') {
    skipWithVal.add('--output-format');
    skipWithVal.add('--resume');
    skipWithVal.add('-r');
    skipWithVal.add('--session-id');
    if (overrides.model) skipWithVal.add('--model');
    if (overrides.effort) skipWithVal.add('--effort');
  } else if (tool === 'agy') {
    skipWithVal.add('--output-format');
    skipWithVal.add('--resume');
    skipWithVal.add('-r');
    skipWithVal.add('--conversation');
    if (overrides.model) skipWithVal.add('--model');
    if (overrides.effort) skipWithVal.add('--effort');
  } else if (tool === 'opencode') {
    skipWithVal.add('--format');
    skipWithVal.add('--session');
    skipWithVal.add('-s');
    skipWithVal.add('--continue');
    skipWithVal.add('-c');
    if (overrides.model) {
      skipWithVal.add('--model');
      skipWithVal.add('-m');
    }
  }

  let hasPermFlag = false;
  let permFlagArgs = [];

  for (let i = 0; i < rawArgs.length; i++) {
    const a = rawArgs[i];

    // -c/--continue: resume do agent.js tự quản, loại với mọi tool.
    if (a === '-c' || a === '--continue') continue;

    // Cờ print/prompt chỉ có ở claude và agy; opencode dùng `run` nên không cần loại.
    if (tool !== 'opencode') {
      if (a === '-p' || a === '--print' || a === '-i' || a === '--prompt-interactive' || a === '--verbose') {
        continue;
      }
      if (a.startsWith('-p=') || a.startsWith('--print=') || a.startsWith('--prompt=')) {
        continue;
      }
    }

    if (tool === 'claude' && (a === '--permission-mode' || a === '--dangerously-skip-permissions')) {
      hasPermFlag = true;
      if (a === '--permission-mode' && i + 1 < rawArgs.length) {
        permFlagArgs = ['--permission-mode', rawArgs[++i]];
      } else if (a.startsWith('--permission-mode=')) {
        permFlagArgs = [a];
      } else {
        permFlagArgs = [a];
      }
      continue;
    }
    if (tool === 'agy' && (a === '--mode' || a === '--dangerously-skip-permissions')) {
      hasPermFlag = true;
      if (a === '--mode' && i + 1 < rawArgs.length) {
        permFlagArgs = ['--mode', rawArgs[++i]];
      } else if (a.startsWith('--mode=')) {
        permFlagArgs = [a];
      } else {
        permFlagArgs = [a];
      }
      continue;
    }

    const eqKey = a.includes('=') ? a.slice(0, a.indexOf('=')) : null;
    if (eqKey && skipWithVal.has(eqKey)) continue;
    if (skipWithVal.has(a)) {
      if (i + 1 < rawArgs.length) i++;
      continue;
    }
    cleaned.push(a);
  }

  // claude / agy: gắn cờ permission mặc định nếu user chưa khai
  if (tool === 'claude' && !hasPermFlag) {
    permFlagArgs = ['--permission-mode', 'acceptEdits'];
  } else if (tool === 'agy' && !hasPermFlag) {
    permFlagArgs = ['--mode', 'accept-edits'];
  }

  if (overrides.model) cleaned.push('--model', overrides.model);
  // opencode không có cờ --effort.
  if (overrides.effort && tool !== 'opencode') cleaned.push('--effort', overrides.effort);

  return tool === 'opencode' ? cleaned : [...permFlagArgs, ...cleaned];
}

function buildToolInvocation(toolCfg, sessionState, prompt, opts) {
  const forceNew = Boolean(opts.newSession || (sessionState && sessionState.forceNew));
  const existingId = !forceNew && sessionState && sessionState.sessionId ? sessionState.sessionId : null;
  const extraArgs = stripManagedArgs(toolCfg.tool, toolCfg.rawArgs, opts);

  if (toolCfg.tool === 'claude') {
    const args = ['-p', '--verbose', '--output-format', 'stream-json', ...extraArgs];
    let assignedSessionId = existingId;
    if (existingId) {
      args.push('--resume', existingId);
    } else {
      assignedSessionId = crypto.randomUUID();
      args.push('--session-id', assignedSessionId);
    }
    args.push(prompt);
    return { bin: toolCfg.bin, args, envVars: toolCfg.envVars, isResume: Boolean(existingId), assignedSessionId };
  }

  if (toolCfg.tool === 'opencode') {
    // opencode run --format json [--session <id>] [extra args] <prompt>
    // Session ID do opencode tự sinh (dạng ses_xxx), không thể pre-assign như claude.
    const args = ['run', '--format', 'json', ...extraArgs];
    if (existingId) {
      args.push('--session', existingId);
    }
    args.push(prompt);
    return { bin: toolCfg.bin, args, envVars: toolCfg.envVars, isResume: Boolean(existingId), assignedSessionId: existingId || null };
  }

  // agy CLI: cờ -p phải gắn liền (-p=...) để không nuốt tham số phía sau.
  const args = ['--output-format', 'stream-json', ...extraArgs];
  if (existingId) {
    args.push(`--resume=${existingId}`);
  }
  args.push(`-p=${prompt}`);
  return { bin: toolCfg.bin, args, envVars: toolCfg.envVars, isResume: Boolean(existingId), assignedSessionId: existingId };
}

function buildPrompt({ id, role, files, msg, isResume, from, repo, handoffBrief, softHint }) {
  const fileList = files.length ? files.join(' ') : '(theo chỉ dẫn bên dưới)';
  const lines = [];
  if (isResume) {
    lines.push(`[Tiếp tục phiên làm việc | ID: ${id} | Vai: ${role} | Thư mục gốc: ${ROOT}]`);
    if (files.length) lines.push(`Các file đang chờ bạn (to: ${id}): ${fileList}`);
    lines.push(`Nhắc: đọc lại trạng thái mới nhất ở ${ROOT}/workflow/ (không sửa bản workflow/ trong worktree), chỉ xử lý các file được giao, xong phần của mình thì đổi to: sang người kế tiếp. Trả lời ngắn (<15 dòng).`);
  } else {
    lines.push(`Đọc AGENTS.md và workflow/roles/${role}.md rồi làm theo.`);
    lines.push(`ID của bạn: ${id}. Vai: ${role}. Thư mục gốc dự án: ${ROOT}.`);
    if (files.length) lines.push(`Các file đang chờ bạn (to: ${id}): ${fileList}.`);
    lines.push(`Chỉ xử lý những file được giao. File trong workflow/ luôn đọc và sửa ở thư mục gốc (${ROOT}/workflow/), không sửa bản trong worktree. Xong phần của mình thì đổi to: sang người kế tiếp. Trả lời ngắn (<15 dòng).`);
  }
  if (repo && repo !== '*') lines.push(`Repo của lượt này: ${repo} (${path.join(ROOT, repo)}).`);
  if (role === 'tester' || role === 'reviewer') {
    const fms = files.map(f => ({ rel: f, fm: frontmatter(readText(path.join(WORKFLOW_DIR, f))) }));
    if (role === 'tester' && fms.some(x => ['ready', 'in_progress'].includes(x.fm.status) && x.fm.suite_status === 'pending')) {
      lines.push(`[Test-First] Viết trước ca kiểm thử API vào workflow/<thư mục tính năng>/suite/<unit>/ từ SPEC.md (chưa kiểm code của Coder). Xong chạy: sh workflow/agent.sh transition <file> suite_ready --by ${id}`);
    }
    if (fms.some(x => x.fm.status === 'in_verify')) {
      const passCmd = role === 'reviewer' ? 'review_pass' : 'test_pass';
      lines.push(`Việc đang xác minh song song (in_verify): xong phần của bạn hãy chạy sh workflow/agent.sh transition <file> ${passCmd} --by ${id} (hoặc reopened --by ${id} nếu có lỗi) để Join Gate tự tổng hợp.`);
    }
  }
  if (!isResume && handoffBrief) {
    lines.push('');
    lines.push(handoffBrief);
  }
  if (isResume && softHint) {
    lines.push('');
    lines.push(softHint);
  }
  if (msg) {
    lines.push('');
    lines.push(`Lời nhắn từ ${from || 'Master'}: ${msg}`);
  }
  return lines.join('\n');
}

function notifyOwner(message) {
  const notifyScript = path.join(WORKFLOW_DIR, 'notify.sh');
  if (!fs.existsSync(notifyScript)) return;
  try {
    cp.spawnSync('sh', [notifyScript, message], { cwd: ROOT, stdio: 'ignore', timeout: 10000 });
  } catch { }
}

// ---------- Lượt hỏng: .run/<ID>.turn (watch.sh đọc để chạy lại một lần hay tạm dừng agent) ----------
// Một dòng: "at=<giây epoch> exit=<mã> reason=<ok|transient|auth|denied|quota|stopped|timeout> retry_after=<giây epoch|0>
// files=<số file của lượt>". Ghi đè sau mỗi lượt.

function compileFailRe(key, fallback) {
  const src = readProjectConf(key) || fallback;
  try {
    return new RegExp(src, 'i');
  } catch {
    console.error(`[agent.js] ${key} trong project.conf không phải regex hợp lệ, dùng mẫu mặc định.`);
    return new RegExp(fallback, 'i');
  }
}

function failPatterns() {
  return {
    auth: compileFailRe('FAIL_AUTH_RE', DEFAULT_FAIL_AUTH_RE),
    denied: compileFailRe('FAIL_DENIED_RE', DEFAULT_FAIL_DENIED_RE),
    quota: compileFailRe('FAIL_QUOTA_RE', DEFAULT_FAIL_QUOTA_RE),
  };
}

// Giờ hồi hạn mức (giây epoch) đọc từ câu lỗi, 0 nếu không đọc được. Dạng đã gặp: "usage limit reached|1764320400",
// "try again in 15 minutes", "resets in 2 hours", "resets 3pm", "resets at 14:30" (giờ của máy).
function parseQuotaReset(text, nowSec) {
  const epoch = text.match(/\|(\d{10})\b/);
  if (epoch) return Number(epoch[1]);
  const after = text.match(/(?:try again|retry|resets?)\s+(?:after|in)\s+(\d+)\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)\b/i);
  if (after) {
    const unit = after[2][0].toLowerCase();
    return nowSec + Number(after[1]) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1);
  }
  const at = text.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  // "resets 3" (không phút, không am/pm) quá mơ hồ
  if (!at || (!at[2] && !at[3])) return 0;
  let hour = Number(at[1]) % 24;
  const ampm = (at[3] || '').toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  if (ampm === 'am' && hour === 12) hour = 0;
  const d = new Date(nowSec * 1000);
  d.setHours(hour, Number(at[2] || 0), 0, 0);
  const t = Math.floor(d.getTime() / 1000);
  return t > nowSec ? t : t + 24 * 3600;
}

// Lý do kết thúc của một lượt: { reason, exit, retryAfter }. Mẫu lỗi chỉ so với stderr và câu trả lời/lỗi cuối (đầu ra
// công cụ nằm trong JSON nên không có ở đây): khớp nhầm thì watch.sh tạm dừng agent oan. Lượt mã 0 mà stderr hay câu cuối
// báo lệnh bị từ chối (agy in "auto-denied" rồi vẫn thoát 0) là denied, mã 1.
function classifyFailure({ exitCode, timedOut = false, stopped = false, stderrText = '', finalText = '', nowSec = nowEpochSec(), patterns = failPatterns() }) {
  const text = `${stderrText}\n${finalText}`;
  const verdict = (reason, exit, retryAfter = 0) => ({ reason, exit, retryAfter });
  if (stopped) return verdict('stopped', exitCode);
  if (timedOut) return verdict('timeout', exitCode);
  if (exitCode === 0) return patterns.denied.test(text) ? verdict('denied', 1) : verdict('ok', 0);
  if (patterns.auth.test(text)) return verdict('auth', exitCode);
  if (patterns.quota.test(text)) return verdict('quota', exitCode, parseQuotaReset(text, nowSec) || nowSec + QUOTA_DEFAULT_WAIT_SEC);
  if (patterns.denied.test(text)) return verdict('denied', exitCode);
  return verdict('transient', exitCode);
}

function writeTurnFile(id, { exit, reason, retryAfter, files }) {
  const file = path.join(RUN_DIR, `${id}.turn`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `at=${nowEpochSec()} exit=${exit} reason=${reason} retry_after=${retryAfter || 0} files=${files}\n`, 'utf8');
  fs.renameSync(tmp, file);
  try { fs.unlinkSync(path.join(RUN_DIR, `${id}.stopping`)); } catch { }
}

// Lượt gần nhất của agent: { at, exit, reason, retry_after, files } (chuỗi), null nếu chưa có
function readTurn(id) {
  const turn = {};
  for (const tok of readText(path.join(RUN_DIR, `${id}.turn`)).trim().split(/\s+/)) {
    const eq = tok.indexOf('=');
    if (eq > 0) turn[tok.slice(0, eq)] = tok.slice(eq + 1);
  }
  return turn.reason ? turn : null;
}

const hhmmOf = epochSec => {
  const d = new Date(Number(epochSec) * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// Câu giải thích lý do và cách sửa, cho khung trò chuyện, thông báo và lời nhắn của lệnh canh
function failureHint(reason, retryAfter) {
  if (reason === 'auth') return 'công cụ chưa đăng nhập hay hết hạn đăng nhập: Đại ca đăng nhập lại CLI (agy: chạy agy rồi đăng nhập; claude: chạy claude rồi /login)';
  if (reason === 'denied') return 'lệnh bị từ chối quyền khi chạy ngầm: thêm allow rule cho lệnh đó vào settings của CLI (.claude/settings.json hay cấu hình quyền của agy)';
  if (reason === 'quota') return `hết hạn mức của tài khoản AI, thử lại sau ${hhmmOf(retryAfter)}`;
  if (reason === 'timeout') return 'chạy quá giờ nên bị dừng';
  if (reason === 'stopped') return 'bị dừng bằng agent.sh stop';
  return 'lỗi thoáng qua (mất mạng, CLI chết giữa chừng)';
}

// Agent hỏng công cụ: lượt cuối hỏng vì đăng nhập, quyền hay hạn mức (chưa tới giờ hồi) và hiện không chạy. watch.sh
// tạm dừng agent như vậy (.run/<ID>.paused), nên việc giao cho nó không tự đi tiếp.
function toolFailureOf(id) {
  const turn = readTurn(id);
  if (!turn || !TOOL_FAILURES.has(turn.reason)) return null;
  if (turn.reason === 'quota' && Number(turn.retry_after) <= nowEpochSec()) return null;
  return isAgentRunning(id) ? null : turn;
}

// ---------- Tự mở phiên mới khi ngữ cảnh to hay cache đã nguội ----------

function sessionLimits() {
  return {
    maxCtx: confNumber('SESSION_MAX_CTX', DEFAULT_SESSION_MAX_CTX),
    idleMin: confNumber('SESSION_IDLE_MIN', DEFAULT_SESSION_IDLE_MIN),
    idleCtx: confNumber('SESSION_IDLE_CTX', DEFAULT_SESSION_IDLE_CTX),
    maxTurns: confNumber('SESSION_MAX_TURNS', DEFAULT_SESSION_MAX_TURNS),
    idleTurns: confNumber('SESSION_IDLE_TURNS', DEFAULT_SESSION_IDLE_TURNS),
  };
}

// Lý do không resume phiên (chuỗi rỗng là resume được). ctxTokens: cỡ ngữ cảnh lượt cuối của phiên; không có số (agy
// không in usage) thì kiểm fallback theo số lượt (SESSION_MAX_TURNS / SESSION_IDLE_TURNS).
function sessionRotateReason({ ctxTokens, turnCount, lastUsedAt, nowMs, limits }) {
  const usedMs = Date.parse(lastUsedAt || '');
  const idleMin = Number.isFinite(usedMs) ? Math.floor((nowMs - usedMs) / 60000) : null;
  if (typeof ctxTokens === 'number') {
    if (limits.maxCtx > 0 && ctxTokens > limits.maxCtx) {
      return `ngữ cảnh ${ctxTokens} token > SESSION_MAX_CTX ${limits.maxCtx}`;
    }
    if (limits.idleMin > 0 && idleMin !== null && idleMin > limits.idleMin && ctxTokens > limits.idleCtx) {
      return `nghỉ ${idleMin} phút > SESSION_IDLE_MIN ${limits.idleMin} và ngữ cảnh ${ctxTokens} token > SESSION_IDLE_CTX ${limits.idleCtx}`;
    }
    return '';
  }
  if (typeof turnCount === 'number') {
    if (limits.maxTurns > 0 && turnCount >= limits.maxTurns) {
      return `số lượt ${turnCount} >= SESSION_MAX_TURNS ${limits.maxTurns}`;
    }
    if (limits.idleMin > 0 && limits.idleTurns > 0 && idleMin !== null && idleMin > limits.idleMin && turnCount >= limits.idleTurns) {
      return `nghỉ ${idleMin} phút > SESSION_IDLE_MIN ${limits.idleMin} và số lượt ${turnCount} >= SESSION_IDLE_TURNS ${limits.idleTurns}`;
    }
  }
  return '';
}

// Phiên sắp resume (sessionState từ sessionForRepo) có nên thay bằng phiên mới không. `agent.sh use` vừa chọn phiên này
// (noRotateOnce) thì lần tới vẫn resume đúng nó.
function rotationReasonOf(sessionState) {
  if (!sessionState || sessionState.forceNew || !sessionState.sessionId) return '';
  if (sessionState.noRotateOnce === sessionState.sessionId) return '';
  const hist = (Array.isArray(sessionState.history) ? sessionState.history : []).find(h => h && h.sessionId === sessionState.sessionId) || {};
  return sessionRotateReason({
    ctxTokens: hist.lastCtxTokens,
    turnCount: typeof hist.turnCount === 'number' ? hist.turnCount : undefined,
    lastUsedAt: hist.lastUsedAt,
    nowMs: Date.now(),
    limits: sessionLimits(),
  });
}

// Khóa việc chuẩn hoá cho SESSION_PER_TASK (ví dụ "F-001:T-01" hoặc "api::F-001:T-01").
// Trả '' nếu lượt chạy gom nhiều việc khác nhau (hoặc chỉ có --msg không gắn file việc).
function taskKeyOfFiles(files, repo = '') {
  if (!Array.isArray(files) || !files.length) return '';
  const keys = new Set();
  for (const rel of files) {
    const fMatch = String(rel || '').match(/^(F-\d+)/);
    if (!fMatch) continue;
    const abs = path.join(WORKFLOW_DIR, rel);
    const fm = frontmatter(readText(abs));
    let taskId = '';
    const tm = String(rel).match(/\/tasks\/([^/]+)\.md$/);
    if (tm) taskId = fm.id || tm[1];
    else if (/\/(bugs|questions)\//.test(rel)) taskId = fm.task || '';
    if (taskId) keys.add(`${fMatch[1]}:${taskId}`);
  }
  if (keys.size !== 1) return '';
  const only = [...keys][0];
  return repo && repo !== '*' ? `${repo}::${only}` : only;
}

function sessionForTask(state, repo, taskKey, role, enabled = true) {
  if (!enabled || role === 'master' || !taskKey) {
    return sessionForRepo(state, repo);
  }
  if (!state || state.forceNew) return state;
  if (state.noRotateOnce && state.sessionId && state.noRotateOnce === state.sessionId) {
    return { ...state, sessionId: state.sessionId };
  }
  const byTask = state.byTask && typeof state.byTask === 'object' ? state.byTask : null;
  if (byTask && byTask[taskKey] && byTask[taskKey].sessionId) {
    return { ...state, sessionId: byTask[taskKey].sessionId };
  }
  // Nâng cấp mượt từ bản chưa có byTask hoặc chuyển từ 1 repo sang nhà chung (legacySessionOf):
  const legacy = HOME_MODE && repo && repo !== '*' ? legacySessionOf(state) : null;
  if (legacy) {
    const legacyRepo = repoOfLastTask(state.legacySessionId ? state.legacyTask : state.lastTask);
    if (!legacyRepo || legacyRepo === repo) {
      return { ...state, sessionId: legacy };
    }
  } else if (!byTask && state.sessionId && !HOME_MODE) {
    const plain = taskKey.includes('::') ? taskKey.split('::')[1] : taskKey;
    const [feat, tid] = plain.split(':');
    const last = String(state.lastTask || '');
    if (!last || (feat && tid && last.includes(feat) && last.includes(tid))) {
      return { ...state, sessionId: state.sessionId };
    }
  }
  const prevSid = (repo && state.byRepo && state.byRepo[repo] && state.byRepo[repo].sessionId) || state.sessionId || '';
  return {
    ...state,
    sessionId: null,
    _taskRotatedFrom: prevSid,
    _taskRotatedReason: prevSid ? `đổi sang việc ${taskKey} (phiên trước: ${state.lastTaskKey || state.lastTask || 'khác'})` : '',
  };
}

function kickWatch(runDir = RUN_DIR) {
  try {
    const pidText = readText(path.join(runDir, 'watch.pid')).trim();
    const pid = Number(pidText.split(/\s+/)[0]);
    if (!Number.isInteger(pid) || pid <= 0) return false;
    fs.writeFileSync(path.join(runDir, 'watch.kick'), `${nowEpochSec()}\n`, 'utf8');
    if (process.platform !== 'win32') {
      process.kill(pid, 'SIGUSR1');
    }
    return true;
  } catch {
    return false;
  }
}

// Nhắc mềm khi phiên sắp chạm ngưỡng xoay để agent tự tóm tắt ### Handoff trước khi mở phiên mới ở lượt sau
function nearRotationHint(sessionState, limits = sessionLimits()) {
  if (!sessionState || !sessionState.sessionId) return '';
  const hist = (Array.isArray(sessionState.history) ? sessionState.history : []).find(h => h && h.sessionId === sessionState.sessionId) || {};
  const ctx = hist.lastCtxTokens;
  const turns = hist.turnCount;
  const nearCtx = typeof ctx === 'number' && limits.maxCtx > 0 && ctx >= Math.floor(limits.maxCtx * 0.8);
  const nearTurns = typeof ctx !== 'number' && typeof turns === 'number' && limits.maxTurns > 0 && turns >= Math.max(1, limits.maxTurns - 2);
  if (!nearCtx && !nearTurns) return '';
  return 'Lưu ý: phiên này sắp đạt giới hạn ngữ cảnh/số lượt và sẽ xoay sang phiên mới ở lượt sau — hãy ghi kỹ khối ### Handoff (Đã làm, Quyết định/Giả thuyết đã loại, Còn dở, Bước tiếp theo) vào file việc trước khi kết thúc lượt.';
}

function extractLatestHandoff(text) {
  const matches = [...text.matchAll(/^###\s+Handoff\b[^\n]*$/gm)];
  if (matches.length) {
    const start = matches[matches.length - 1].index;
    const rest = text.slice(start);
    const lines = rest.split(/\r?\n/);
    const out = [lines[0]];
    for (let i = 1; i < lines.length && out.length < 12; i++) {
      if (/^#{1,3}\s+/.test(lines[i])) break;
      out.push(lines[i]);
    }
    return out.join('\n').trim();
  }
  const sec = text.match(/^##\s+Ghi chú bàn giao[^\n]*\n([\s\S]*?)(?=\n##\s|$)/m);
  if (!sec) return '';
  const tail = sec[1].split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean).slice(-12);
  return tail.length ? tail.join('\n') : '';
}

function findWorktreeForBranch(branch, repo) {
  if (!branch) return '';
  const gitRoot = HOME_MODE && repo && repo !== '*' ? path.join(ROOT, repo) : ROOT;
  try {
    const out = cp.execFileSync('git', ['-C', gitRoot, 'worktree', 'list', '--porcelain'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
      timeout: 3000,
    });
    let curPath = '';
    for (const raw of out.split(/\r?\n/)) {
      if (raw.startsWith('worktree ')) curPath = raw.slice('worktree '.length).trim();
      else if (raw.startsWith('branch ')) {
        const ref = raw.slice('branch '.length).trim();
        if (ref === `refs/heads/${branch}` || ref === branch) return curPath;
      } else if (!raw.trim()) {
        curPath = '';
      }
    }
  } catch { }
  return '';
}

function extractSectionText(text, headingRegex, maxChars = 1200) {
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  let startIdx = -1;
  let startLevel = 2;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s+(.+)$/);
    if (m && headingRegex.test(m[2].trim())) {
      startIdx = i + 1;
      startLevel = m[1].length;
      break;
    }
  }
  if (startIdx === -1) return '';
  const body = [];
  for (let i = startIdx; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s+/);
    if (m && m[1].length <= startLevel) break;
    body.push(lines[i]);
  }
  const joined = body.join('\n').trim();
  if (!joined) return '';
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 1)}…` : joined;
}

function extractCanDocText(featureDir, rawCanDoc, maxTotalChars = 1200) {
  const s = String(rawCanDoc || '').trim();
  if (!s || s === '[]') return '';
  const items = (s.startsWith('[') && s.endsWith(']') ? s.slice(1, -1) : s)
    .split(/[\s,]+/)
    .map(x => x.trim().replace(/^(["'])(.*)\1$/, '$2'))
    .filter(Boolean);
  const specText = readText(path.join(featureDir, 'SPEC.md'));
  if (!specText) return '';
  const chunks = [];
  let used = 0;
  for (const item of items) {
    const m = item.match(/^SPEC\.md#(.+)$/i);
    if (!m) continue;
    const secId = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const secText = extractSectionText(specText, new RegExp(`^${secId}(?:[.\\s:\\-]|$)`), Math.max(200, maxTotalChars - used));
    if (!secText) continue;
    const block = `  + [${item}]:\n    ${secText.split('\n').join('\n    ')}`;
    chunks.push(block);
    used += block.length;
    if (used >= maxTotalChars) break;
  }
  return chunks.join('\n');
}

function inferUnitFromTaskText(text) {
  const m = String(text || '').match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?Unit(?:\*\*)?\s*:\s*([^\n]+)/i);
  if (!m) return '';
  const first = m[1].split(',')[0].replace(/[`*]/g, '').trim();
  return first.split(/\s+/)[0] || '';
}

function resolveBaseBranchForBrief(taskContent, repo) {
  const m = taskContent.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?Nhánh gốc(?:\*\*)?\s*:\s*([`'"]?)([^\s`'"]+)\1/);
  if (m && m[2]) return m[2].trim();
  if (HOME_MODE && repo) {
    for (const raw of readText(path.join(WORKFLOW_DIR, 'repos.conf')).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cols = line.split(/\s+/);
      if (cols[0] === repo && cols[1]) return cols[1];
    }
  }
  return readProjectConf('WORK_BRANCH') || readProjectConf('BASE_BRANCH') || 'main';
}

function stripFrontmatterBody(text) {
  const lines = String(text || '').split(/\r?\n/);
  if (!/^---/.test(lines[0] || '')) return String(text || '').trim();
  for (let i = 1; i < lines.length; i++) {
    if (/^---/.test(lines[i])) return lines.slice(i + 1).join('\n').trim();
  }
  return String(text || '').trim();
}

// Dựng bản tóm tắt ngữ cảnh (0 token) khi mở phiên mới: Handoff gần nhất, bug/câu hỏi mở, git worktree và gói ngữ cảnh theo vai
function buildHandoffBrief(files, repo = '', role = '') {
  if (!Array.isArray(files) || !files.length) return '';
  const parts = [];
  for (const rel of files) {
    const abs = path.join(WORKFLOW_DIR, rel);
    const content = readText(abs);
    if (!content) continue;
    const fm = frontmatter(content);
    const itemLines = [`- File ${rel} (status: ${fm.status || '-'}):`];
    let hasDetail = false;
    const handoff = extractLatestHandoff(content);
    if (handoff) {
      itemLines.push(handoff);
      hasDetail = true;
    }
    if (/\/tasks\//.test(rel) && fm.id) {
      const featureDir = path.dirname(path.dirname(abs));
      const canDocText = extractCanDocText(featureDir, fm.can_doc, 1200);
      if (canDocText) {
        itemLines.push(canDocText);
        hasDetail = true;
      }

      const openBugs = [];
      for (const [sub, allowed] of [['bugs', new Set(['open', 'disputed'])], ['questions', new Set(['open', 'answered'])]]) {
        const subDir = path.join(featureDir, sub);
        if (!fs.existsSync(subDir)) continue;
        for (const f of fs.readdirSync(subDir).filter(n => n.endsWith('.md')).sort()) {
          const bugContent = readText(path.join(subDir, f));
          const sfm = frontmatter(bugContent);
          if (sfm.task === fm.id && allowed.has(sfm.status)) {
            itemLines.push(`  + ${sub === 'bugs' ? 'Lỗi' : 'Câu hỏi'} ${sfm.id || f} (${sfm.status}): ${sfm.title || ''}`.trimEnd());
            hasDetail = true;
            if (sub === 'bugs') openBugs.push({ id: sfm.id || f, body: stripFrontmatterBody(bugContent) });
          }
        }
      }

      if (role === 'coder' && openBugs.length) {
        for (const b of openBugs.slice(0, 3)) {
          if (!b.body) continue;
          const bodySnippet = b.body.length > 600 ? `${b.body.slice(0, 599)}…` : b.body;
          itemLines.push(`  + Chi tiết lỗi ${b.id}:\n    ${bodySnippet.split('\n').join('\n    ')}`);
          hasDetail = true;
        }
      }

      const effRepo = repoOfFile(rel) || repo;
      if (role === 'reviewer') {
        const unit = inferUnitFromTaskText(content);
        if (unit) {
          const stackText = readText(path.join(WORKFLOW_DIR, 'stack', `${unit}.md`));
          if (stackText) {
            const lensB = extractSectionText(stackText, /^b\.\s*/i, 750);
            const lensE = extractSectionText(stackText, /^e\.\s*/i, 750);
            const combinedLens = [lensB ? `[b. Lens]\n${lensB}` : '', lensE ? `[e. Luật Đại ca]\n${lensE}` : ''].filter(Boolean).join('\n');
            if (combinedLens) {
              itemLines.push(`  + Quy chuẩn unit '${unit}':\n    ${combinedLens.split('\n').join('\n    ')}`);
              hasDetail = true;
            }
          }
        }
        if (fm.branch) {
          const gitRoot = HOME_MODE && effRepo && effRepo !== '*' ? path.join(ROOT, effRepo) : ROOT;
          const base = resolveBaseBranchForBrief(content, effRepo);
          try {
            const statOut = cp.execFileSync('git', ['-C', gitRoot, 'diff', '--stat', `${base}...${fm.branch}`], {
              stdio: ['ignore', 'pipe', 'ignore'],
              encoding: 'utf8',
              timeout: 3000,
            }).trim();
            if (statOut) {
              const statLines = statOut.split('\n').slice(0, 30).join('\n    ');
              itemLines.push(`  + Diff stat (${base}...${fm.branch}):\n    ${statLines}`);
              hasDetail = true;
            }
          } catch { }
        }
      }

      if (role === 'tester') {
        const reviewSec = extractSectionText(content, /^Nhận xét code\b/i, 800);
        if (reviewSec && !/^\(Reviewer;/.test(reviewSec)) {
          itemLines.push(`  + Nhận xét code:\n    ${reviewSec.split('\n').join('\n    ')}`);
          hasDetail = true;
        }
        const checkSec = extractSectionText(content, /^Kiểm thật\b/i, 800);
        if (checkSec && !/^\(Coder, Tester điền/.test(checkSec)) {
          itemLines.push(`  + Kiểm thật:\n    ${checkSec.split('\n').join('\n    ')}`);
          hasDetail = true;
        }
      }

      if (fm.branch) {
        const wt = findWorktreeForBranch(fm.branch, effRepo);
        if (wt) {
          try {
            const logOut = cp.execFileSync('git', ['-C', wt, 'log', '-n', '5', '--oneline'], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 3000 }).trim();
            const stOut = cp.execFileSync('git', ['-C', wt, 'status', '--short'], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 3000 }).trim();
            if (logOut) { itemLines.push(`  + Commit gần nhất (${fm.branch}):\n    ${logOut.split('\n').join('\n    ')}`); hasDetail = true; }
            if (stOut) { itemLines.push(`  + Thay đổi chưa commit:\n    ${stOut.split('\n').slice(0, 10).join('\n    ')}`); hasDetail = true; }
          } catch { }
        }
      }
    } else if (/\/bugs\//.test(rel) && role === 'coder') {
      const bugBody = stripFrontmatterBody(content);
      if (bugBody) {
        const snippet = bugBody.length > 600 ? `${bugBody.slice(0, 599)}…` : bugBody;
        itemLines.push(`  + Chi tiết lỗi:\n    ${snippet.split('\n').join('\n    ')}`);
        hasDetail = true;
      }
    }
    if (hasDetail) parts.push(itemLines.join('\n'));
  }
  if (!parts.length) return '';
  const body = `[NGỮ CẢNH BÀN GIAO TỪ PHIÊN CŨ]\n${parts.join('\n')}`;
  return body.length > HANDOFF_BRIEF_MAX_CHARS ? `${body.slice(0, HANDOFF_BRIEF_MAX_CHARS - 1)}…` : body;
}

function appendMetrics(entry) {
  try {
    ensureDirs();
    if (fs.existsSync(METRICS_FILE) && fs.statSync(METRICS_FILE).size > METRICS_MAX_BYTES) {
      try { fs.renameSync(METRICS_FILE, `${METRICS_FILE}.1`); } catch { }
    }
    fs.appendFileSync(METRICS_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch { }
}

function modelArgOf(args) {
  if (!Array.isArray(args)) return '';
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--model' || args[i] === '-m') && i + 1 < args.length) return String(args[i + 1]);
    if (typeof args[i] === 'string' && args[i].startsWith('--model=')) return args[i].slice('--model='.length);
  }
  return '';
}

function featureCodeOf(jobLabel, files) {
  const m = String(jobLabel || '').match(/\b(F-\d+)\b/);
  if (m) return m[1];
  for (const rel of files || []) {
    const fm = String(rel).match(/^(F-\d+)/);
    if (fm) return fm[1];
  }
  return '';
}

function taskCodeOf(jobLabel, files) {
  const m = String(jobLabel || '').match(/\b([TBD]-\d+[\w-]*)\b/);
  if (m) return m[1];
  for (const rel of files || []) {
    const fm = String(rel).match(/\/([^/]+)\.md$/);
    if (fm && fm[1] !== 'SPEC') return fm[1];
  }
  return '';
}

// Đọc .run/counters.tsv: mỗi dòng "<rel>|<kind>|<count>" (task_reopen | bug_round)
function readLoopCounters(countersPath = COUNTERS_FILE) {
  const taskReopen = new Map();
  const bugRound = new Map();
  for (const line of readText(countersPath).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('|');
    if (parts.length < 3) continue;
    const [rel, kind, rawCount] = parts;
    const n = Number(rawCount);
    if (!Number.isFinite(n) || n < 0) continue;
    if (kind === 'task_reopen') taskReopen.set(rel, n);
    else if (kind === 'bug_round') bugRound.set(rel, n);
  }
  return { taskReopen, bugRound };
}

function clearCountersForFiles(files) {
  if (!Array.isArray(files) || !files.length || !fs.existsSync(COUNTERS_FILE)) return;
  const targets = new Set(files);
  const taskIdsByDir = new Map();
  for (const rel of files) {
    if (/\/tasks\//.test(rel)) {
      const dir = rel.split('/')[0];
      const fm = frontmatter(readText(path.join(WORKFLOW_DIR, rel)));
      if (fm.id) {
        if (!taskIdsByDir.has(dir)) taskIdsByDir.set(dir, new Set());
        taskIdsByDir.get(dir).add(fm.id);
      }
    }
  }
  const kept = [];
  for (const line of readText(COUNTERS_FILE).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const rel = line.split('|')[0];
    if (targets.has(rel)) continue;
    if (/\/bugs\//.test(rel)) {
      const dir = rel.split('/')[0];
      const ids = taskIdsByDir.get(dir);
      if (ids) {
        const bfm = frontmatter(readText(path.join(WORKFLOW_DIR, rel)));
        if (bfm.task && ids.has(bfm.task)) continue;
      }
    }
    kept.push(line);
  }
  fs.writeFileSync(COUNTERS_FILE, kept.length ? `${kept.join('\n')}\n` : '', 'utf8');
}

function loopLimits() {
  return {
    maxReopens: confNumber('MAX_REOPENS', DEFAULT_MAX_REOPENS),
    maxBugRounds: confNumber('MAX_BUG_ROUNDS', DEFAULT_MAX_BUG_ROUNDS),
  };
}

// Kiểm task có bị ngắt mạch ping-pong không; trả { reason } hoặc null. Không tính reopen do bug kind: acceptance.
function loopTrippedInfo(fileRec, allFiles, counters = readLoopCounters(), limits = loopLimits()) {
  if (!fileRec || !/\/tasks\//.test(fileRec.rel) || fileRec.fm.status !== 'reopened') return null;
  const tid = fileRec.fm.id || path.basename(fileRec.rel, '.md');
  const siblingBugs = (allFiles || []).filter(b => b.dir === fileRec.dir && /\/bugs\//.test(b.rel) && b.fm.task === tid);
  if (siblingBugs.some(b => b.fm.kind === 'acceptance' && b.fm.status === 'open')) return null;

  const reopens = Math.max(Number(fileRec.fm.reopen_count) || 0, counters.taskReopen.get(fileRec.rel) || 0);
  if (limits.maxReopens > 0 && reopens >= limits.maxReopens) {
    return { reason: `mở lại ${reopens}/${limits.maxReopens} lần` };
  }
  for (const b of siblingBugs) {
    if (b.fm.status !== 'open' || b.fm.kind === 'acceptance') continue;
    const fmRounds = Number(b.fm.reopen_rounds) || (Number(b.fm.round) > 1 ? Number(b.fm.round) - 1 : 0);
    const rounds = Math.max(fmRounds, counters.bugRound.get(b.rel) || 0);
    if (limits.maxBugRounds > 0 && rounds >= limits.maxBugRounds) {
      return { reason: `lỗi ${b.fm.id || path.basename(b.rel)} sửa trượt ${rounds}/${limits.maxBugRounds} lần` };
    }
  }
  return null;
}

// Cỡ ngữ cảnh của một lần gọi model: phần vào (kể cả phần ghi và đọc cache), null nếu không có số
function ctxTokensOf(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const num = v => (typeof v === 'number' && v > 0 ? v : 0);
  const total = num(usage.input_tokens) + num(usage.cache_creation_input_tokens) + num(usage.cache_read_input_tokens)
    + num(usage.prompt_token_count) + num(usage.promptTokenCount);
  return total > 0 ? total : null;
}

function tokenBreakdownOf(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const num = v => (typeof v === 'number' && v >= 0 ? v : 0);
  const inTokens = num(usage.input_tokens) || num(usage.prompt_token_count) || num(usage.promptTokenCount);
  const outTokens = num(usage.output_tokens) || num(usage.candidates_token_count) || num(usage.candidatesTokenCount);
  const cacheRead = num(usage.cache_read_input_tokens) || num(usage.cached_content_token_count) || num(usage.cachedContentTokenCount);
  const cacheWrite = num(usage.cache_creation_input_tokens);
  if (inTokens + outTokens + cacheRead + cacheWrite === 0) return null;
  return { inTokens, outTokens, cacheRead, cacheWrite };
}

// handlers: { onSessionId, onText, onResult, onUsage(cỡ ngữ cảnh của lần gọi model mới nhất), onErrorText }
function createStreamParser(tool, handlers, logStream) {
  const { onSessionId, onText, onResult } = handlers;
  const onUsage = handlers.onUsage || (() => { });
  const onErrorText = handlers.onErrorText || (() => { });
  let buffer = '';
  let lastWasDelta = false;
  // Tin assistant có usage thì lấy số của tin cuối; usage của sự kiện result là tổng cả lượt (lớn hơn ngữ cảnh thật)
  // nên chỉ dùng khi không có tin assistant nào kèm usage
  let sawAssistantUsage = false;
  let stepsCount = 0;
  let sumIn = 0;
  let sumOut = 0;
  let sumCacheRead = 0;
  let sumCacheWrite = 0;
  let sawBreakdown = false;

  const addBreakdown = u => {
    const b = tokenBreakdownOf(u);
    if (!b) return;
    sawBreakdown = true;
    sumIn += b.inTokens;
    sumOut += b.outTokens;
    sumCacheRead += b.cacheRead;
    sumCacheWrite += b.cacheWrite;
  };

  const metricsPayload = explicitUsage => {
    const b = tokenBreakdownOf(explicitUsage);
    if (b) return { ...b, stepsCount };
    return {
      inTokens: sawBreakdown ? sumIn : null,
      outTokens: sawBreakdown ? sumOut : null,
      cacheRead: sawBreakdown ? sumCacheRead : null,
      cacheWrite: sawBreakdown ? sumCacheWrite : null,
      stepsCount,
    };
  };

  const writeLine = text => {
    if (lastWasDelta) {
      logStream.write('\n');
      lastWasDelta = false;
    }
    logStream.write(text + '\n');
  };

  const handleClaudeLine = obj => {
    if (obj.session_id) onSessionId(obj.session_id);
    if (obj.type === 'system' && obj.subtype === 'init') {
      writeLine(`[init claude session=${obj.session_id || ''}]`);
      return;
    }
    if (obj.type === 'assistant' && obj.message && Array.isArray(obj.message.content)) {
      const ctx = ctxTokensOf(obj.message.usage);
      if (ctx) {
        sawAssistantUsage = true;
        onUsage(ctx);
      }
      addBreakdown(obj.message.usage);
      for (const block of obj.message.content) {
        if (block.type === 'text' && block.text) {
          onText(block.text);
          writeLine(block.text);
        } else if (block.type === 'tool_use') {
          stepsCount++;
          writeLine(`[tool] ${block.name}`);
        }
      }
      return;
    }
    if (obj.type === 'result') {
      const ctx = sawAssistantUsage ? null : ctxTokensOf(obj.usage);
      if (ctx) onUsage(ctx);
      onResult({
        sessionId: obj.session_id || null,
        response: typeof obj.result === 'string' ? obj.result : '',
        isError: Boolean(obj.is_error),
        costUsd: typeof obj.total_cost_usd === 'number' ? obj.total_cost_usd : null,
        metrics: metricsPayload(obj.usage),
      });
    }
  };

  const handleAgyLine = obj => {
    if (obj.conversation_id) onSessionId(obj.conversation_id);
    if (obj.event === 'init') {
      writeLine(`[init agy session=${obj.conversation_id || ''}]`);
      return;
    }
    if (obj.event === 'step_update' && obj.step_update) {
      const su = obj.step_update;
      if (su.conversation_id) onSessionId(su.conversation_id);
      if (su.step_type === 'agent_response' && su.text_delta) {
        onText(su.text_delta);
        logStream.write(su.text_delta);
        lastWasDelta = true;
      } else if (su.step_type && su.step_type !== 'agent_response' && su.step_type !== 'user_input' && su.step_type !== 'system_message' && su.state === 'ACTIVE') {
        stepsCount++;
        writeLine(`[step] ${su.step_type}`);
      }
      return;
    }
    if (obj.event === 'result' && obj.result) {
      if (obj.result.conversation_id) onSessionId(obj.result.conversation_id);
      const u = obj.result.usage || obj.result.usage_metadata || obj.result.usageMetadata;
      const ctx = ctxTokensOf(u);
      if (ctx) onUsage(ctx);
      onResult({
        sessionId: obj.result.conversation_id || null,
        response: typeof obj.result.response === 'string' ? obj.result.response : '',
        isError: obj.result.status !== 'SUCCESS',
        costUsd: null,
        metrics: metricsPayload(u),
      });
    }
  };

  // opencode run --format json: mỗi dòng là { type, timestamp, sessionID, part | error }.
  // type: text | reasoning | tool_use | step_start | step_finish | error. Không có event "kết thúc" riêng:
  // step_finish cuối cùng (kèm part.cost) là mốc xong, error là lỗi.
  let opencodeCostUsd = 0;
  let opencodeSawError = false;
  let opencodeSessionId = null;
  // Chữ của bước đang chạy: câu trả lời cuối là chữ của bước cuối, không phải mọi chữ nối từ đầu lượt
  let opencodeStepText = '';

  const handleOpencodeLine = obj => {
    if (typeof obj.sessionID === 'string' && obj.sessionID.startsWith('ses_')) {
      if (obj.sessionID !== opencodeSessionId) writeLine(`[init opencode session=${obj.sessionID}]`);
      opencodeSessionId = obj.sessionID;
      onSessionId(obj.sessionID);
    }
    const part = obj.part || {};

    if (obj.type === 'step_start') {
      opencodeStepText = '';
      return;
    }
    if (obj.type === 'text') {
      if (typeof part.text === 'string' && part.text) {
        onText(part.text);
        opencodeStepText += part.text;
        logStream.write(part.text);
        lastWasDelta = true;
      }
      return;
    }
    if (obj.type === 'tool_use') {
      stepsCount++;
      writeLine(`[tool] ${part.tool || part.name || ''}`);
      return;
    }
    if (obj.type === 'error') {
      opencodeSawError = true;
      const err = obj.error || {};
      const errText = (err.data && err.data.message) || err.message || err.name || 'không rõ';
      onErrorText(errText);
      writeLine(`[lỗi opencode] ${errText}`);
      onResult({ sessionId: opencodeSessionId, response: '', isError: true, costUsd: opencodeCostUsd || null, metrics: metricsPayload(null) });
      return;
    }
    if (obj.type === 'step_finish') {
      if (typeof part.cost === 'number') opencodeCostUsd += part.cost;
      // part.tokens: { input, output, reasoning, cache: { read, write } } của bước vừa xong
      const tk = part.tokens || {};
      const cache = tk.cache || {};
      const mapped = {
        input_tokens: tk.input,
        output_tokens: tk.output,
        cache_read_input_tokens: cache.read,
        cache_creation_input_tokens: cache.write,
      };
      const ctx = ctxTokensOf(mapped);
      if (ctx) onUsage(ctx);
      addBreakdown(mapped);
      onResult({
        sessionId: opencodeSessionId,
        response: opencodeStepText.trim(),
        isError: opencodeSawError,
        costUsd: opencodeCostUsd || null,
        metrics: metricsPayload(null),
      });
    }
  };

  // Dòng không phải JSON là lời của chính CLI (lỗi đăng nhập, hạn mức…), không phải đầu ra công cụ (nằm trong JSON):
  // giữ lại để phân loại lượt hỏng
  const handleRaw = raw => {
    let obj = null;
    try { obj = JSON.parse(raw); } catch { }
    if (!obj || typeof obj !== 'object') {
      onErrorText(raw);
      writeLine(raw);
      return;
    }
    try {
      if (tool === 'claude') handleClaudeLine(obj);
      else if (tool === 'opencode') handleOpencodeLine(obj);
      else handleAgyLine(obj);
    } catch {
      writeLine(raw);
    }
  };

  return {
    push(chunk) {
      buffer += chunk;
      let nl = buffer.indexOf('\n');
      while (nl !== -1) {
        const raw = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf('\n');
        if (raw) handleRaw(raw);
      }
    },
    flush() {
      const rem = buffer.trim();
      buffer = '';
      if (rem) handleRaw(rem);
      if (lastWasDelta) {
        logStream.write('\n');
        lastWasDelta = false;
      }
    },
  };
}

async function executeWorker(payload) {
  ensureDirs();
  const { id, role, tool, bin, envVars, args, isResume, assignedSessionId, files, jobLabel, timeoutMin, logPath } = payload;
  const repo = payload.repo || '';
  const startMs = Date.now();
  const startIso = nowIsoLocal();
  const startHist = nowCompactHist();
  const pidFile = path.join(RUN_DIR, `${id}.pid`);
  const jobFile = path.join(RUN_DIR, `${id}.job`);
  const histFile = path.join(RUN_DIR, `${id}.hist`);

  writePidFile(id, process.pid);
  if (jobLabel) fs.writeFileSync(jobFile, `${jobLabel}\n`, 'utf8');
  // Dấu dừng còn sót từ lượt trước bị giết ngang (SIGKILL): lượt này hỏng thì không được tính là bị dừng
  try { fs.unlinkSync(path.join(RUN_DIR, `${id}.stopping`)); } catch { }

  const logStream = fs.createWriteStream(logPath, { flags: 'a', encoding: 'utf8' });
  logStream.write(`[bắt đầu ${startIso}, id=${id}, tool=${tool}, mode=${isResume ? 'resume' : 'new'}, session=${assignedSessionId || '(chờ init)'}]\n`);
  if (payload.rotateReason) {
    logStream.write(`[phiên mới thay phiên ${String(payload.rotatedFrom || '').slice(0, 8)}: ${payload.rotateReason}; quay lại phiên cũ: sh workflow/agent.sh use ${id} ${payload.rotatedFrom || '<sessionId>'}]\n`);
  }

  let capturedSessionId = assignedSessionId || null;
  let capturedResult = null;
  let streamedText = '';
  let timedOut = false;

  const persistSessionId = sid => {
    if (!sid || sid === capturedSessionId && loadSession(id)?.sessionId === sid) return;
    capturedSessionId = sid;
    saveSession(id, {
      role,
      tool,
      sessionId: sid,
      forceNew: false,
      lastLog: path.relative(ROOT, logPath),
      lastTask: jobLabel || loadSession(id)?.lastTask || '',
      lastPid: process.pid,
      lastRunAt: startIso,
      repo,
    });
  };

  // Nếu là claude với UUID sinh sẵn, lưu ngay từ đầu để tiến trình khác biết phiên đang được tạo.
  if (capturedSessionId) persistSessionId(capturedSessionId);

  // Lời của chính CLI (stderr, dòng không phải JSON, lỗi cuối): chỉ giữ phần cuối, để phân loại lượt hỏng
  let cliText = '';
  const keepCliText = text => {
    cliText = `${cliText}${text}\n`.slice(-MAX_STDERR_KEEP);
  };
  let lastCtxTokens = null;
  const parser = createStreamParser(tool, {
    onSessionId: persistSessionId,
    onText: text => { streamedText += text; },
    onResult: res => { capturedResult = res; },
    onUsage: n => { lastCtxTokens = n; },
    onErrorText: keepCliText,
  }, logStream);

  const childEnv = { ...process.env, ...envVars };
  // OWNER_PUSH=1 là cách duy nhất để Đại ca lách hook chặn push (workflow/hooks/pre-push). Agent không bao giờ
  // được thừa hưởng nó, dù shell của Đại ca có export sẵn hay agents.txt có khai.
  delete childEnv.OWNER_PUSH;
  childEnv[HEADLESS_ENV] = '1';
  const child = cp.spawn(bin, args, {
    cwd: ROOT,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Cập nhật .pid sang PID tiến trình con (hoặc giữ supervisor PID — cả hai đều sống trong suốt lượt chạy).
  if (child.pid) writePidFile(id, child.pid);
  // Nhịp tim: làm mới mtime của .pid để tiến trình ở PID namespace khác vẫn biết lượt này còn sống (isRecordAlive).
  // Chỉ đổi mtime: .pid đã bị stop hay watch.sh xoá thì không tạo lại.
  const pidBeat = setInterval(() => {
    const t = new Date();
    try { fs.utimesSync(pidFile, t, t); } catch { }
  }, PID_BEAT_MS);
  pidBeat.unref();

  let killTimer = null;
  let forceKillTimer = null;
  if (timeoutMin > 0) {
    killTimer = setTimeout(() => {
      timedOut = true;
      logStream.write(`\n[hết giờ: chạy quá ${timeoutMin} phút nên dừng tiến trình]\n`);
      try { child.kill('SIGTERM'); } catch { }
      forceKillTimer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { }
      }, STOP_GRACE_MS);
    }, timeoutMin * 60 * 1000);
  }

  const forwardSignal = () => {
    try { child.kill('SIGTERM'); } catch { }
  };
  process.on('SIGTERM', forwardSignal);
  process.on('SIGINT', forwardSignal);

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => parser.push(chunk));
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => {
    keepCliText(chunk);
    logStream.write(`[stderr] ${chunk}`);
  });

  const exitCode = await new Promise(resolve => {
    child.on('error', err => {
      logStream.write(`[lỗi chạy lệnh ${bin}: ${err.message}]\n`);
      resolve(EXIT_ENV);
    });
    child.on('close', code => resolve(typeof code === 'number' ? code : 1));
  });

  if (killTimer) clearTimeout(killTimer);
  if (forceKillTimer) clearTimeout(forceKillTimer);
  clearInterval(pidBeat);
  process.removeListener('SIGTERM', forwardSignal);
  process.removeListener('SIGINT', forwardSignal);

  parser.flush();

  const finalSessionId = (capturedResult && capturedResult.sessionId) || capturedSessionId;
  const rawCode = timedOut ? 124 : (capturedResult && capturedResult.isError && exitCode === 0 ? 1 : exitCode);
  const reply = ((capturedResult && capturedResult.response) || streamedText).trim();
  // agent.sh stop đánh dấu .stopping trước khi dừng: lượt bị dừng chủ ý, watch.sh không chạy lại
  const turn = classifyFailure({
    exitCode: rawCode,
    timedOut,
    stopped: fs.existsSync(path.join(RUN_DIR, `${id}.stopping`)),
    stderrText: cliText,
    finalText: (capturedResult && capturedResult.response) || '',
  });
  const finalCode = turn.exit;
  const endHist = nowCompactHist();

  if (turn.reason !== 'ok') logStream.write(`\n[lượt hỏng: ${turn.reason}, ${failureHint(turn.reason, turn.retryAfter)}]`);
  logStream.write(`\n[kết thúc, mã ${finalCode}]\n`);
  await new Promise(resolve => logStream.end(resolve));

  // Khung trò chuyện: câu trả lời cuối của lượt (vai nào cũng trả lời ngắn khi xong), kèm lý do khi lượt hỏng
  const replyText = reply || (timedOut ? `Hết giờ (${timeoutMin} phút), bị dừng.` : '(không có câu trả lời, xem log)');
  appendChat(id, {
    from: id,
    kind: 'reply',
    task: jobLabel || '',
    exit: finalCode,
    reason: turn.reason,
    text: turn.reason === 'ok' ? replyText : `[Lượt hỏng: ${turn.reason}, ${failureHint(turn.reason, turn.retryAfter)}]\n${replyText}`,
  });

  const prev = loadSession(id) || {};
  const activeSid = finalSessionId || prev.sessionId || null;
  const prevHistEntry = Array.isArray(prev.history) ? prev.history.find(h => h && h.sessionId === activeSid) : null;
  // Không đọc được usage ở lượt này (lỗi sớm, CLI không in): giữ số cũ của phiên
  const ctxTokens = typeof lastCtxTokens === 'number' ? lastCtxTokens : (prevHistEntry && typeof prevHistEntry.lastCtxTokens === 'number' ? prevHistEntry.lastCtxTokens : null);
  const rotation = payload.rotateReason
    ? { lastRotateReason: payload.rotateReason, lastRotateAt: startIso, lastRotateFrom: payload.rotatedFrom || '' }
    : {};
  saveSession(id, {
    ...rotation,
    lastCtxTokens: ctxTokens,
    lastTurnReason: turn.reason,
    noRotateOnce: prev.noRotateOnce && prev.noRotateOnce !== activeSid ? prev.noRotateOnce : null,
    role,
    tool,
    sessionId: activeSid,
    forceNew: false,
    createdAt: (prevHistEntry && prevHistEntry.createdAt) || prev.createdAt || startIso,
    lastUsedAt: nowIsoLocal(),
    lastTask: jobLabel || prev.lastTask || '',
    lastExitCode: finalCode,
    lastLog: path.relative(ROOT, logPath),
    turnCount: (prev.turnCount || 0) + 1,
    sessionTurnCount: ((prevHistEntry && prevHistEntry.turnCount) || 0) + 1,
    lastPid: null,
    // Không bắt được session ID (CLI lỗi trước khi in): không gắn phiên cũ của repo khác vào repo này.
    repo: finalSessionId ? repo : '',
    taskKey: finalSessionId ? (payload.taskKey || '') : '',
  });

  const histSummary = `${startHist} ${endHist} ${jobLabel || '-'} exit=${finalCode}${finalSessionId ? ` session=${finalSessionId.slice(0, 8)}` : ''}\n`;
  fs.appendFileSync(histFile, histSummary, 'utf8');

  const m = (capturedResult && capturedResult.metrics) || {};
  appendMetrics({
    ts: nowEpochSec(),
    agent: id,
    role,
    tool,
    model: modelArgOf(args),
    feature: featureCodeOf(jobLabel, files),
    task: taskCodeOf(jobLabel, files),
    repo,
    mode: isResume ? 'resumed' : 'new',
    rotateReason: payload.rotateReason || '',
    durationSec: Math.max(0, Math.round((Date.now() - startMs) / 1000)),
    ctxTokens,
    inTokens: typeof m.inTokens === 'number' ? m.inTokens : null,
    outTokens: typeof m.outTokens === 'number' ? m.outTokens : null,
    cacheRead: typeof m.cacheRead === 'number' ? m.cacheRead : null,
    cacheWrite: typeof m.cacheWrite === 'number' ? m.cacheWrite : null,
    stepsCount: typeof m.stepsCount === 'number' ? m.stepsCount : 0,
    costUsd: capturedResult ? capturedResult.costUsd : null,
    exit: finalCode,
    reason: turn.reason,
  });

  // .turn ghi trước khi xoá .pid: watch.sh thấy agent hết chạy là đã có lý do của lượt
  try {
    writeTurnFile(id, { exit: finalCode, reason: turn.reason, retryAfter: turn.retryAfter, files: (files || []).length });
  } catch (err) {
    console.error(`[agent.js] Không ghi được .run/${id}.turn: ${err.message}`);
  }
  try { fs.unlinkSync(pidFile); } catch { }
  try { fs.unlinkSync(jobFile); } catch { }
  kickWatch();

  const logRel = path.relative(ROOT, logPath);
  if (timedOut) {
    notifyOwner(`${id} (${role}) chạy quá ${timeoutMin} phút nên bị dừng. Xem log ${logRel}`);
  } else if (TOOL_FAILURES.has(turn.reason)) {
    notifyOwner(`${id} (${role}) hỏng vì ${failureHint(turn.reason, turn.retryAfter)}. Sửa xong: sh workflow/watch.sh --resume ${id}. Xem log ${logRel}`);
  } else if (finalCode !== 0 && turn.reason !== 'stopped') {
    notifyOwner(`${id} (${role}) kết thúc với lỗi (mã ${finalCode}). Xem log ${logRel}`);
  }

  return {
    id,
    role,
    tool,
    mode: isResume ? 'resumed' : 'new',
    sessionId: finalSessionId,
    exitCode: finalCode,
    reason: turn.reason,
    rotateReason: payload.rotateReason || '',
    logPath: path.relative(ROOT, logPath),
    repo,
    response: (capturedResult && capturedResult.response) || streamedText.trim(),
    costUsd: capturedResult ? capturedResult.costUsd : null,
  };
}

function parseActionFlags(argv) {
  const opts = {
    id: '',
    newSession: false,
    msg: '',
    msgFile: '',
    files: [],
    timeoutMin: DEFAULT_TIMEOUT_MINUTES,
    model: '',
    effort: '',
    json: false,
    force: false,
    repo: '',
    from: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--new') opts.newSession = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--repo') opts.repo = argv[++i] ?? fail('--repo thiếu tên repo.');
    else if (a === '--from') opts.from = argv[++i] ?? fail('--from thiếu tên người gửi.');
    else if (a === '--msg') opts.msg = argv[++i] ?? fail('--msg thiếu nội dung.');
    else if (a === '--msg-file') opts.msgFile = argv[++i] ?? fail('--msg-file thiếu đường dẫn.');
    else if (a === '--files') {
      const val = argv[++i] ?? fail('--files thiếu danh sách.');
      opts.files.push(...val.split(/[\s,]+/).filter(Boolean).map(normalizeWorkflowRel));
    } else if (a === '--task') {
      const val = argv[++i] ?? fail('--task thiếu đường dẫn.');
      opts.files.push(normalizeWorkflowRel(val));
    } else if (a === '--timeout') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 0) fail('--timeout phải là số nguyên >= 0.');
      opts.timeoutMin = n;
    } else if (a === '--model') opts.model = argv[++i] ?? fail('--model thiếu tên model.');
    else if (a === '--effort') opts.effort = argv[++i] ?? fail('--effort thiếu mức.');
    else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else if (!opts.id) opts.id = a;
    else fail(`Dư tham số: ${a}`);
  }
  return opts;
}

function preparePayload(opts) {
  ensureDirs();
  const agent = findAgentOrFail(opts.id);
  const toolCfg = detectToolConfig(agent);

  if (isAgentRunning(agent.id)) {
    const pid = readPidFile(agent.id);
    fail(`Agent '${agent.id}' đang chạy (pid ${pid}). Dùng 'sh workflow/agent.sh status ${agent.id}' hoặc 'stop ${agent.id}'.`, EXIT_STATE);
  }

  let msg = opts.msg;
  if (opts.msgFile) {
    const fileContent = readText(path.resolve(ROOT, opts.msgFile)).trim();
    if (!fileContent) fail(`File lời nhắn rỗng hoặc không đọc được: ${opts.msgFile}`);
    msg = msg ? `${msg}\n${fileContent}` : fileContent;
  }

  // watch.sh truyền mọi file chờ qua --files: cũng phải tách theo đội, theo repo
  const splitByRepo = HOME_MODE && agent.role !== 'master' && !opts.repo;
  const isExplicit = opts.files.length > 0;
  const team = applyTeamRules(agent, isExplicit ? opts.files : scanWaitingFiles(agent.id), isExplicit, isExplicit || !msg);
  const waitingFiles = splitByRepo ? narrowToOneRepo(team.files) : team.files;
  if (!waitingFiles.length && !msg) {
    if (team.held.length) {
      fail(`${agent.id} chỉ còn việc của tính năng do Master khác đội cầm, không đánh thức: ${team.held.join(', ')}.`, EXIT_TEAM);
    }
    fail(`Không có file nào đang có 'to: ${agent.id}' và cũng không có --msg.`, EXIT_ARGS);
  }

  // --force: Master chủ động mở lại sau khi xử lý nguyên nhân gốc -> xoá bộ đếm ping-pong của các file lượt này
  if (opts.force) clearCountersForFiles(waitingFiles);

  // Nhà chung: Coder, Tester, Reviewer giữ một session cho mỗi repo (Master làm việc trên nhiều repo nên giữ một).
  // Không xác định được repo (lời nhắn không kèm việc, file không ghi repo:): dùng ô phiên riêng '*', không lấy nhầm
  // phiên của repo làm gần nhất
  const repo = HOME_MODE && agent.role !== 'master' ? (opts.repo || repoOfFiles(waitingFiles) || '*') : '';
  const taskKey = taskKeyOfFiles(waitingFiles, repo);
  const perTaskEnabled = confNumber('SESSION_PER_TASK', DEFAULT_SESSION_PER_TASK) !== 0;
  const sessionState = sessionForTask(loadSession(agent.id), repo, taskKey, agent.role, perTaskEnabled);
  // --new, `agent.sh new` đã ép phiên mới thì không cần xét; `agent.sh use` vừa chọn phiên thì rotationReasonOf bỏ qua
  const rotateReason = opts.newSession
    ? ''
    : ((sessionState && sessionState._taskRotatedReason) || rotationReasonOf(sessionState));
  const willResume = Boolean(!opts.newSession && !rotateReason && sessionState && !sessionState.forceNew && sessionState.sessionId);
  const handoffBrief = willResume ? '' : buildHandoffBrief(waitingFiles, repo, agent.role);
  const softHint = willResume ? nearRotationHint(sessionState, sessionLimits()) : '';
  const prompt = buildPrompt({
    id: agent.id,
    role: agent.role,
    files: waitingFiles,
    msg,
    isResume: willResume,
    from: opts.from,
    repo,
    handoffBrief,
    softHint,
  });

  const invocation = buildToolInvocation(toolCfg, sessionState, prompt, rotateReason ? { ...opts, newSession: true } : opts);
  const logPath = path.join(LOGS_DIR, `${logTimestampPrefix()}-${agent.id}.log`);
  const jobLabel = jobLabelOf(waitingFiles);

  // Khung trò chuyện: lời nhắn của Đại ca (monitor, Telegram) và mốc bắt đầu lượt. Ghi ngay lúc này (trước khi chạy
  // tiến trình), để monitor vừa gửi xong đã thấy tin của mình
  const via = ownerVia(opts.from);
  if (msg && via) appendChat(agent.id, { from: 'owner', via, text: msg });
  appendChat(agent.id, { from: 'system', kind: 'start', task: jobLabel || '', text: jobLabel ? `Bắt đầu ${jobLabel}` : 'Bắt đầu lượt' });

  return {
    id: agent.id,
    role: agent.role,
    tool: toolCfg.tool,
    bin: invocation.bin,
    envVars: invocation.envVars,
    args: invocation.args,
    isResume: invocation.isResume,
    assignedSessionId: invocation.assignedSessionId,
    files: waitingFiles,
    jobLabel,
    msg,
    from: opts.from,
    timeoutMin: opts.timeoutMin,
    logPath,
    repo,
    taskKey,
    rotateReason,
    rotatedFrom: (sessionState && sessionState._taskRotatedFrom) || (rotateReason && sessionState ? sessionState.sessionId : ''),
  };
}

// sessionForRepo: trạng thái phiên dùng cho lượt này. Không có repo thì là phiên chính như cũ. Có repo thì
// chỉ dùng lại phiên đã gắn với repo đó (byRepo); repo mới thì tạo phiên mới để không lẫn ngữ cảnh hai repo.
function sessionForRepo(state, repo) {
  if (!repo || !state) return state;
  if (state.forceNew) return state;
  const entry = state.byRepo && state.byRepo[repo];
  if (entry && entry.sessionId) return { ...state, sessionId: entry.sessionId };
  // Vừa chuyển từ một repo sang nhà chung: phiên đang làm dở (legacySessionId) chỉ dùng tiếp cho đúng repo của việc
  // nó đang làm (lastTask); không rõ repo thì cho repo đầu tiên cần đến. Ô '*' không bao giờ lấy phiên này.
  const legacy = legacySessionOf(state);
  if (legacy && repo !== '*') {
    const legacyRepo = repoOfLastTask(state.legacySessionId ? state.legacyTask : state.lastTask);
    if (!legacyRepo || legacyRepo === repo) return { ...state, sessionId: legacy };
  }
  return { ...state, sessionId: null };
}

// Phiên của bản cài một repo còn chờ gắn vào repo: chưa từng có byRepo thì là sessionId chung; sau lượt nhà chung
// đầu tiên thì nằm ở legacySessionId (saveSession giữ lại)
function legacySessionOf(state) {
  if (state.legacySessionId) return state.legacySessionId;
  return state.byRepo ? null : (state.sessionId || null);
}

// repoOfLastTask("F-001 T-02, …"): repo của file đầu tiên trong nhãn lastTask (việc T-, lỗi B-, câu hỏi D-; lỗi và
// câu hỏi lấy repo của việc ở dòng task:), '' nếu không tìm được
const LABEL_DIRS = { T: 'tasks', B: 'bugs', D: 'questions' };
function repoOfLastTask(lastTask) {
  const m = String(lastTask || '').match(/(F-\d+)\s+([TBD])(-[\w-]+)/);
  if (!m) return '';
  let dirs = [];
  try { dirs = fs.readdirSync(WORKFLOW_DIR).filter(n => n === m[1] || n.startsWith(`${m[1]}-`)); } catch { return ''; }
  for (const d of dirs) {
    const rel = path.join(d, LABEL_DIRS[m[2]], `${m[2]}${m[3]}.md`);
    if (fs.existsSync(path.join(WORKFLOW_DIR, rel))) return repoOfFile(rel);
  }
  return '';
}

function printSummary(res, asJson) {
  const afterWaiting = scanWaitingFiles(res.id);
  if (asJson) {
    console.log(JSON.stringify({ ...res, stillWaiting: afterWaiting }, null, 2));
    return;
  }
  console.log(`Agent: ${res.id} (${res.role}, ${res.tool})`);
  console.log(`Phiên: ${res.sessionId || '(chưa có)'} [${res.mode === 'resumed' ? 'dùng lại phiên cũ' : 'tạo phiên mới'}]`);
  console.log(`Mã thoát: ${res.exitCode} | Log: ${res.logPath}`);
  if (afterWaiting.length) {
    console.log(`Cảnh báo: vẫn còn file có to: ${res.id}: ${afterWaiting.join(', ')}`);
  }
  if (res.response) {
    console.log('--- Phản hồi ---');
    console.log(res.response.slice(0, MAX_RESPONSE_PREVIEW_CHARS));
  }
}

async function cmdRun(argv) {
  const opts = parseActionFlags(argv);
  const release = acquireAgentLock(opts.id);
  let payload;
  try {
    payload = preparePayload(opts);
  } catch (err) {
    release();
    throw err;
  }
  release();
  const res = await executeWorker(payload);
  printSummary(res, opts.json);
  // Đặt mã thoát thay vì process.exit: stdout qua pipe (telegram.js đọc JSON) được xả hết trước khi thoát.
  process.exitCode = res.exitCode;
}

// Chờ worker vừa tách nền thật sự chạy: nó xoá payload ngay khi đọc xong, rồi tạo log. Trả true nếu đã chạy, false nếu
// chết trước đó hay quá hạn (sandbox của Master giết tiến trình nền, node không khởi động được).
async function waitWorkerStarted(worker, payloadFile, logPath) {
  let exited = false;
  worker.once('exit', () => { exited = true; });
  const deadline = Date.now() + confNumber('WAKE_INIT_WAIT_MS', DEFAULT_WAKE_INIT_WAIT_MS);
  while (true) {
    if (!fs.existsSync(payloadFile) || fs.existsSync(logPath)) return true;
    if (exited || Date.now() >= deadline) return false;
    await sleepMs(WAKE_INIT_POLL_MS);
  }
}

// Worker không khởi động được: dọn .pid (nếu còn là của nó), payload, rồi báo rõ cách chạy lại
function abortWake(payload, worker, payloadFile) {
  try { process.kill(worker.pid, 'SIGKILL'); } catch { }
  const rec = readPidRecord(payload.id);
  if (rec && rec.pid === worker.pid) {
    try { fs.unlinkSync(path.join(RUN_DIR, `${payload.id}.pid`)); } catch { }
  }
  try { fs.unlinkSync(payloadFile); } catch { }
  try { fs.unlinkSync(path.join(RUN_DIR, `${payload.id}.job`)); } catch { }
  appendChat(payload.id, { from: 'system', kind: 'reply', exit: EXIT_ENV, text: 'Không đánh thức được: worker không khởi động (có thể do chạy trong sandbox).' });
  fail(`${payload.id}: worker không khởi động được, có thể do chạy trong sandbox: ${SANDBOX_HINT}.`, EXIT_ENV);
}

async function cmdWake(argv) {
  const opts = parseActionFlags(argv);
  // Sandbox của Claude Code (biến SANDBOX_RUNTIME=1) giết mọi tiến trình nền khi lệnh Bash xong, và chặn ghi ngoài thư
  // mục dự án (agy không ghi được ~/.gemini): worker tách nền ở đó chết ngay hay hỏng cả lượt
  if (process.env.SANDBOX_RUNTIME === '1') {
    fail(`không đánh thức ${opts.id || 'agent'} từ trong sandbox (tiến trình nền bị giết khi lệnh xong): ${SANDBOX_HINT}.`, EXIT_ENV);
  }
  const release = acquireAgentLock(opts.id);
  let payload;
  try {
    payload = preparePayload(opts);
  } catch (err) {
    release();
    throw err;
  }

  const payloadFile = path.join(RUN_DIR, `${payload.id}.payload.${process.pid}.json`);
  writeJsonAtomic(payloadFile, payload);

  const beforeTurnCount = (loadSession(payload.id) && loadSession(payload.id).turnCount) || 0;
  // Chụp phiên trước khi khởi chạy, để biết phiên nào là của lượt này
  const repoSidOf = s => (s && s.byRepo && s.byRepo[payload.repo] && s.byRepo[payload.repo].sessionId) || null;
  const before = loadSession(payload.id) || {};
  const worker = cp.spawn(process.execPath, [__filename, '_worker', payloadFile], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
  });
  // Ghi tạm PID của supervisor trước khi nhả khoá để chặn đánh thức trùng trong lúc tiến trình con đang khởi động.
  if (worker.pid) writePidFile(payload.id, worker.pid);
  worker.on('error', () => { });
  worker.unref();
  release();

  // Chỉ báo "Đã đánh thức" khi worker đã thật sự chạy: trước đây .pid do chính lệnh này vừa ghi làm vòng chờ thoát
  // ngay, worker chết trong sandbox mà Master vẫn tưởng đã giao việc
  if (!worker.pid || !(await waitWorkerStarted(worker, payloadFile, payload.logPath))) {
    abortWake(payload, worker, payloadFile);
  }

  // Chờ ngắn để phiên mới kịp ghi sessionId (hoặc hoàn tất sớm) trước khi trả lời Master.
  // Phiên của lượt này: claude có ID gán trước; agy/opencode thì chờ ID mới xuất hiện (nhà chung: trong byRepo của
  // đúng repo), không lấy nhầm ID cũ của repo khác còn nằm ở sessionId chung.
  const beforeSid = payload.repo ? repoSidOf(before) : (before.sessionId || null);
  // Phiên mới (kể cả --new khi repo đã có phiên): chỉ nhận ID khác ID trước lúc đánh thức
  const sidOf = s => {
    if (payload.assignedSessionId) return payload.assignedSessionId;
    if (!s) return null;
    const sid = payload.repo ? repoSidOf(s) : s.sessionId;
    return payload.isResume || sid !== beforeSid ? sid : null;
  };
  const deadline = Date.now() + WAKE_SESSION_WAIT_MS;
  while (Date.now() < deadline) {
    const s = loadSession(payload.id);
    const pid = readPidFile(payload.id);
    const finishedTurn = Boolean(s && (s.turnCount || 0) > beforeTurnCount);
    if (finishedTurn || (pid && sidOf(s))) break;
    await new Promise(r => setTimeout(r, WAKE_INIT_POLL_MS));
  }

  const session = loadSession(payload.id);
  const pid = readPidFile(payload.id);
  const info = {
    id: payload.id,
    role: payload.role,
    tool: payload.tool,
    mode: payload.isResume ? 'resumed' : 'new',
    sessionId: sidOf(session),
    pid: pid || worker.pid,
    files: payload.files,
    logPath: path.relative(ROOT, payload.logPath),
    rotateReason: payload.rotateReason || '',
  };

  if (opts.json) {
    console.log(JSON.stringify(info, null, 2));
  } else {
    console.log(`Đã đánh thức ${info.id} (${info.role}, ${info.tool}, ${info.mode === 'resumed' ? 'resume phiên cũ' : 'tạo phiên mới'})`);
    if (info.rotateReason) console.log(`Phiên mới thay phiên ${payload.rotatedFrom}: ${info.rotateReason}`);
    console.log(`Session: ${info.sessionId || '(đang khởi tạo)'} | PID: ${info.pid} | Log: ${info.logPath}`);
  }
}

async function cmdWorker(argv) {
  const payloadFile = argv[0];
  if (!payloadFile || !fs.existsSync(payloadFile)) {
    fail(`Thiếu payload file cho _worker: ${payloadFile}`, EXIT_ENV);
  }
  const payload = readJson(payloadFile);
  try { fs.unlinkSync(payloadFile); } catch { }
  if (!payload) fail('Payload file hỏng.', EXIT_ENV);
  const res = await executeWorker(payload);
  process.exit(res.exitCode);
}

function cmdNew(argv) {
  ensureDirs();
  const id = argv[0];
  findAgentOrFail(id);
  if (isAgentRunning(id)) {
    fail(`Agent '${id}' đang chạy; hãy 'stop ${id}' trước khi đặt lại phiên.`, EXIT_STATE);
  }
  const prev = loadSession(id) || {};
  saveSession(id, {
    ...prev,
    sessionId: null,
    byRepo: {},
    byTask: {},
    lastTaskKey: '',
    legacySessionId: null,
    legacyTask: '',
    forceNew: true,
    resetAt: nowIsoLocal(),
  });
  console.log(`Đã đánh dấu tạo phiên mới cho ${id} ở lần gọi/đánh thức tiếp theo.`);
}

// Tên repo đang bật trong workflow/repos.conf (rỗng ở chế độ một repo).
function homeRepoNames() {
  return readText(path.join(WORKFLOW_DIR, 'repos.conf')).split(/\r?\n/)
    .map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)[0]);
}

function cmdUse(argv) {
  ensureDirs();
  const positional = [];
  let repoArg = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') repoArg = argv[++i] ?? fail('--repo thiếu tên repo.');
    else if (argv[i].startsWith('-')) fail(`Tham số không hiểu: ${argv[i]}`);
    else positional.push(argv[i]);
  }
  const [id, targetSessionId] = positional;
  const agent = findAgentOrFail(id);
  if (!targetSessionId) fail('Thiếu <sessionId> cho lệnh use.');
  if (isAgentRunning(id)) {
    fail(`Agent '${id}' đang chạy; hãy 'stop ${id}' trước khi đổi phiên.`, EXIT_STATE);
  }
  const prev = loadSession(id) || {};
  const found = Array.isArray(prev.history) ? prev.history.find(h => h && h.sessionId === targetSessionId) : null;
  // Phiên cũ từng gắn với một repo thì gắn lại, để lượt sau ở repo đó dùng đúng phiên này.
  const repo = repoArg || (found && found.repo) || '';
  if (repo && repo !== '*' && HOME_MODE && !homeRepoNames().includes(repo)) fail(`Repo '${repo}' không có trong workflow/repos.conf.`);
  // Nhà chung: Coder, Tester, Reviewer chọn phiên theo repo; không biết repo thì lượt sau sẽ không dùng phiên này.
  if (HOME_MODE && agent.role !== 'master' && !repo) {
    fail(`Nhà chung: cần --repo <tên> để biết phiên ${targetSessionId} dùng cho repo nào (sh workflow/agent.sh use ${id} ${targetSessionId} --repo <tên>).`);
  }
  saveSession(id, {
    ...prev,
    sessionId: targetSessionId,
    tool: (found && found.tool) || prev.tool || '',
    forceNew: false,
    lastUsedAt: nowIsoLocal(),
    // Đại ca chủ ý chọn phiên này: lần chạy tới resume đúng nó dù ngữ cảnh đã to (không tự mở phiên mới)
    noRotateOnce: targetSessionId,
    repo,
  });
  console.log(`Đã chuyển phiên hoạt động của ${id} sang ${targetSessionId}${repo ? ` (repo ${repo})` : ''}.`);
}

function cmdStop(argv) {
  const id = argv[0];
  findAgentOrFail(id);
  const rec = readPidRecord(id);
  if (isForeignRecord(rec) && isRecordAlive(rec, PID_STALE_MS)) {
    fail(`${id} đang chạy ở PID namespace khác (pid ${rec.pid}, ${rec.ns}), không dừng được từ đây: ${SANDBOX_HINT}.`, EXIT_ENV);
  }
  const pid = rec && !isForeignRecord(rec) ? rec.pid : null;
  if (!pid || !isPidAlive(pid)) {
    try { fs.unlinkSync(path.join(RUN_DIR, `${id}.pid`)); } catch { }
    console.log(`${id} hiện không chạy.`);
    return;
  }
  // Đánh dấu dừng chủ ý trước khi gửi tín hiệu: worker ghi reason=stopped vào .turn, watch.sh không chạy lại lượt này
  fs.writeFileSync(path.join(RUN_DIR, `${id}.stopping`), `${nowEpochSec()}\n`, 'utf8');
  try {
    process.kill(pid, 'SIGTERM');
  } catch (err) {
    try { fs.unlinkSync(path.join(RUN_DIR, `${id}.stopping`)); } catch { }
    fail(`Không gửi được SIGTERM tới ${id} (pid ${pid}): ${err.message}`, EXIT_ENV);
  }
  const deadline = Date.now() + STOP_GRACE_MS;
  while (Date.now() < deadline && isPidAlive(pid)) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  if (isPidAlive(pid)) {
    try { process.kill(pid, 'SIGKILL'); } catch { }
  }
  try { fs.unlinkSync(path.join(RUN_DIR, `${id}.pid`)); } catch { }
  try { fs.unlinkSync(path.join(RUN_DIR, `${id}.job`)); } catch { }
  console.log(`Đã dừng ${id} (pid ${pid}). Session ID vẫn được giữ lại để resume nếu cần.`);
}

function lastLogOf(id) {
  if (!fs.existsSync(LOGS_DIR)) return null;
  const names = fs.readdirSync(LOGS_DIR).filter(n => n.endsWith(`-${id}.log`)).sort();
  return names.length ? path.join(LOGS_DIR, names[names.length - 1]) : null;
}

function cmdLogs(argv) {
  let id = '';
  let linesCount = DEFAULT_LOG_LINES;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--lines') {
      linesCount = Number(argv[++i]);
      if (!Number.isInteger(linesCount) || linesCount <= 0) fail('--lines phải > 0.');
    } else if (!id) {
      id = argv[i];
    } else {
      fail(`Tham số thừa: ${argv[i]}`);
    }
  }
  findAgentOrFail(id);
  const lp = lastLogOf(id);
  if (!lp) {
    console.log(`Chưa có log nào cho ${id}.`);
    return;
  }
  const all = readText(lp).trimEnd().split(/\r?\n/);
  console.log(`=== ${path.relative(ROOT, lp)} (${all.length} dòng) ===`);
  console.log(all.slice(-linesCount).join('\n'));
}

function cmdStatus(argv) {
  let targetId = '';
  let asJson = false;
  for (const a of argv) {
    if (a === '--json') asJson = true;
    else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else if (!targetId) targetId = a;
    else fail(`Tham số thừa: ${a}`);
  }
  const agents = readAgents().filter(a => !targetId || a.id === targetId);
  if (targetId && !agents.length) findAgentOrFail(targetId);

  const rows = agents.map(a => {
    const sess = loadSession(a.id);
    const running = isAgentRunning(a.id);
    const pid = running ? readPidFile(a.id) : null;
    const waiting = scanWaitingFiles(a.id);
    return {
      id: a.id,
      role: a.role,
      mode: a.mode,
      running,
      pid,
      tool: (sess && sess.tool) || (a.mode === 'auto'
        ? (splitShellArgs(a.cmdLine).map(t => path.basename(t)).find(b => b === 'claude' || b === 'agy' || b === 'opencode') || '')
        : ''),
      sessionId: (sess && sess.sessionId) || null,
      forceNew: Boolean(sess && sess.forceNew),
      turnCount: (sess && sess.turnCount) || 0,
      lastExitCode: sess ? sess.lastExitCode : null,
      lastUsedAt: (sess && sess.lastUsedAt) || null,
      lastLog: (sess && sess.lastLog) || null,
      lastCtxTokens: sess && typeof sess.lastCtxTokens === 'number' ? sess.lastCtxTokens : null,
      lastRotateReason: (sess && sess.lastRotateReason) || null,
      lastTurn: readTurn(a.id),
      history: Array.isArray(sess && sess.history) ? sess.history : [],
      waiting,
    };
  });

  if (asJson) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  for (const r of rows) {
    const state = r.running ? `ĐANG CHẠY (pid ${r.pid})` : 'rảnh';
    const sessText = r.forceNew
      ? 'sẽ tạo mới'
      : (r.sessionId ? `${r.sessionId} (${r.turnCount} lượt)` : 'chưa có');
    const waitText = r.waiting.length ? r.waiting.join(', ') : '-';
    console.log(`${r.id} [${r.role}/${r.mode}] | ${state} | session: ${sessText} | chờ: ${waitText}`);
  }
}

async function cmdWait(argv) {
  const ids = [];
  let timeoutMin = DEFAULT_TIMEOUT_MINUTES;
  let asJson = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') asJson = true;
    else if (a === '--timeout') {
      timeoutMin = Number(argv[++i]);
      if (!Number.isInteger(timeoutMin) || timeoutMin < 0) fail('--timeout phải >= 0.');
    } else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else ids.push(a);
  }
  if (!ids.length) fail('Thiếu ít nhất một <id> cho lệnh wait.');
  for (const id of ids) findAgentOrFail(id);

  const deadline = timeoutMin > 0 ? Date.now() + timeoutMin * 60 * 1000 : Infinity;
  while (true) {
    const alive = ids.filter(id => isAgentRunning(id));
    if (!alive.length) break;
    if (Date.now() >= deadline) {
      fail(`Hết giờ chờ (${timeoutMin} phút), vẫn còn đang chạy: ${alive.join(', ')}`, EXIT_STATE);
    }
    await new Promise(r => setTimeout(r, DEFAULT_WAIT_POLL_MS));
  }

  const results = ids.map(id => {
    const s = loadSession(id) || {};
    return {
      id,
      sessionId: s.sessionId || null,
      exitCode: typeof s.lastExitCode === 'number' ? s.lastExitCode : null,
      logPath: s.lastLog || null,
      waiting: scanWaitingFiles(id),
    };
  });

  if (asJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      console.log(`${r.id}: mã=${r.exitCode ?? '?'} | session=${r.sessionId || '-'} | log=${r.logPath || '-'} | còn chờ=${r.waiting.join(', ') || '-'}`);
    }
  }
  const hasFailed = results.some(r => r.exitCode && r.exitCode !== 0);
  if (hasFailed) process.exit(1);
}

// ---------- inbox: Master tự làm tiếp khi agent xong ----------
// Master chạy `sh workflow/agent.sh inbox <ID>` bằng Bash run_in_background ở cuối lượt còn việc ở agent khác. Lệnh chờ
// tới khi có file `to: <ID>` mới, hay đổi trạng thái so với lần báo trước, thì in lời nhắn "Xử lý việc đang chờ …" và
// thoát: Claude Code gọi lại Master ngay trong phiên chat, Master làm tiếp mà Đại ca không phải gõ. Trong lúc canh,
// nhịp tim .run/<ID>.listen báo watch.sh đừng báo Đại ca; .run/<ID>.inbox nhớ những gì đã giao cho Master.

function parseInboxFlags(argv) {
  const opts = { id: '', timeoutMin: null, pollMs: INBOX_POLL_MS, stay: false, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--stay') opts.stay = true;
    else if (a === '--check') opts.check = true;
    else if (a === '--timeout') {
      opts.timeoutMin = Number(argv[++i]);
      if (!Number.isFinite(opts.timeoutMin) || opts.timeoutMin < 0) fail('--timeout phải là số phút >= 0 (0 là không giới hạn).');
    } else if (a === '--poll-ms') {
      opts.pollMs = Number(argv[++i]);
      if (!Number.isInteger(opts.pollMs) || opts.pollMs < MIN_INBOX_POLL_MS) fail(`--poll-ms phải là số nguyên >= ${MIN_INBOX_POLL_MS}.`);
    } else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else if (!opts.id) opts.id = a;
    else fail(`Dư tham số: ${a}`);
  }
  if (!opts.id) fail('Thiếu <ID của Master> cho lệnh inbox.');
  // --stay canh suốt (không tự hết giờ, tránh mỗi 2 tiếng gọi Master dậy một lượt vô ích); không --stay thì 120 phút
  if (opts.timeoutMin === null) opts.timeoutMin = opts.stay ? 0 : DEFAULT_INBOX_TIMEOUT_MINUTES;
  return opts;
}

// Lệnh canh của ID đang sống: nhịp tim mới và tiến trình còn chạy
function liveListener(listenFile) {
  const holder = readListen(listenFile);
  return holder && nowEpochSec() - holder.epoch < LISTEN_STALE_SECONDS && isPidAlive(holder.pid) ? holder : null;
}

const nowEpochSec = () => Math.floor(Date.now() / 1000);
const sleepMs = ms => new Promise(r => setTimeout(r, ms));

// .run/<ID>.listen: "<giây epoch> <pid>" của lệnh canh đang chạy, null nếu không có hay hỏng
function readListen(listenFile) {
  const [epoch, pid] = readText(listenFile).trim().split(/\s+/).map(Number);
  return Number.isInteger(epoch) && Number.isInteger(pid) ? { epoch, pid } : null;
}

// Mọi file trao đổi của các tính năng: [{ rel, fm, dir }], đọc phần đầu một lần
function listExchangeFiles() {
  if (!fs.existsSync(WORKFLOW_DIR)) return [];
  const out = [];
  for (const dir of fs.readdirSync(WORKFLOW_DIR).filter(n => /^F-\d+/.test(n)).sort()) {
    const featureDir = path.join(WORKFLOW_DIR, dir);
    const candidates = [path.join(featureDir, 'SPEC.md')];
    for (const sub of ['tasks', 'questions', 'bugs']) {
      const subDir = path.join(featureDir, sub);
      if (!fs.existsSync(subDir)) continue;
      for (const f of fs.readdirSync(subDir).filter(n => n.endsWith('.md')).sort()) candidates.push(path.join(subDir, f));
    }
    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      out.push({ rel: toWorkflowRel(filePath), fm: frontmatter(readText(filePath)), dir });
    }
  }
  return out;
}

// Hộp thư của Master: Map đường dẫn → trạng thái của mọi file đang `to: <ID>`
function inboxOf(id, files) {
  return new Map(files.filter(f => (f.fm.to || 'none') === id).map(f => [f.rel, f.fm.status || '']));
}

// Việc của Master bị luật đội giữ lại: file trong tính năng Master cầm mà to: là người thuộc đội Master khác. watch.sh,
// agent.sh không đánh thức người đó cho việc này, nên nó không bao giờ tự về: phải báo Master giao lại
function heldByTeams(id, files, teams) {
  const owned = new Set(files.filter(f => f.rel.endsWith('/SPEC.md') && f.fm.master === id).map(f => f.dir));
  return files.filter(f => owned.has(f.dir) && teams.has(f.fm.to || '') && teams.get(f.fm.to) !== id);
}

// Việc của Master đang nằm ở agent khác: file trong tính năng Master cầm mà to: không phải none, owner hay chính nó
// (trừ việc bị luật đội giữ lại: không ai làm). Hết việc như vậy thì không còn gì để canh (việc chờ Đại ca thì Đại ca
// trả lời trong phiên chat).
function withAgents(id, files, teams) {
  const owned = new Set(files.filter(f => f.rel.endsWith('/SPEC.md') && f.fm.master === id).map(f => f.dir));
  const held = new Set(heldByTeams(id, files, teams).map(f => f.rel));
  return files.filter(f => {
    if (!owned.has(f.dir) || held.has(f.rel)) return false;
    if (!['none', 'owner', id].includes(f.fm.to || 'none')) return true;
    return /\/tasks\//.test(f.rel) && f.fm.status === 'in_verify' &&
      ((f.fm.review_status || 'pending') === 'pending' || (f.fm.test_status || 'pending') === 'pending');
  });
}

// Việc của Master nằm ở agent hỏng công cụ (lượt cuối hỏng vì đăng nhập, quyền, hạn mức; watch.sh tạm dừng nó): không
// tự đi tiếp, phải báo Master giao lại hay nhờ Đại ca sửa công cụ
function deadWithAgents(id, files, teams) {
  const failed = new Map();
  const isDead = to => {
    if (!failed.has(to)) failed.set(to, Boolean(toolFailureOf(to)));
    return failed.get(to);
  };
  return withAgents(id, files, teams).filter(f => isDead(f.fm.to));
}

// Việc của Master đang bị ngắt mạch ping-pong: watch.sh không đánh thức tiếp, Master phải xem lại SPEC hoặc đổi người
function pingpongWithAgents(id, files, teams) {
  const counters = readLoopCounters();
  const limits = loopLimits();
  const out = [];
  for (const f of withAgents(id, files, teams)) {
    const info = loopTrippedInfo(f, files, counters, limits);
    if (info) out.push({ file: f, reason: info.reason });
  }
  return out;
}

// Câu hỏi clarify (hỏi kỹ thuật ngang hàng Coder <-> Reviewer/Tester) đã hết max_hops mà vẫn chưa về Master
function clarifyExhaustedInfo(fileRec, masterId) {
  if (!fileRec || !/\/questions\//.test(fileRec.rel)) return null;
  const fm = fileRec.fm || {};
  if (fm.kind !== 'clarify' || !['open', 'answered'].includes(fm.status)) return null;
  const hops = Number(fm.hops) || 0;
  const maxHops = fm.max_hops !== undefined && fm.max_hops !== '' ? Number(fm.max_hops) : 1;
  const to = fm.to || 'none';
  if (!Number.isFinite(maxHops) || hops < maxHops || to === 'none' || to === masterId) return null;
  return { to, hops, maxHops };
}

function clarifyOverWithAgents(id, files, teams) {
  const out = [];
  for (const f of withAgents(id, files, teams)) {
    const info = clarifyExhaustedInfo(f, id);
    if (info) out.push({ file: f, ...info });
  }
  return out;
}

// Việc đang có người làm thật: trừ việc bị luật đội giữ lại, việc ở agent hỏng công cụ, việc bị ngắt mạch và clarify quá vòng
function outWithAgents(id, files, teams) {
  const dead = new Set(deadWithAgents(id, files, teams).map(f => f.rel));
  const trippedList = pingpongWithAgents(id, files, teams).map(p => p.file);
  const tripped = new Set(trippedList.map(f => f.rel));
  const trippedTasks = new Set(trippedList.map(f => `${f.dir}|${f.fm.id || path.basename(f.rel, '.md')}`));
  const clarifyOver = new Set(clarifyOverWithAgents(id, files, teams).map(c => c.file.rel));
  return withAgents(id, files, teams).filter(f => {
    if (dead.has(f.rel) || tripped.has(f.rel) || clarifyOver.has(f.rel)) return false;
    if (/\/bugs\//.test(f.rel) && f.fm.task && trippedTasks.has(`${f.dir}|${f.fm.task}`)) return false;
    return true;
  });
}

// Những gì cần báo Master: file to: Master (trạng thái của nó), việc bị luật đội giữ lại ("held:<người>"),
// việc nằm ở agent hỏng công cụ ("dead:<agent>"), việc bị ngắt mạch ping-pong ("pingpong:<lý do>") và clarify hết vòng
function alertsOf(id, files, teams) {
  const alerts = inboxOf(id, files);
  for (const f of heldByTeams(id, files, teams)) alerts.set(f.rel, `held:${f.fm.to}`);
  for (const f of deadWithAgents(id, files, teams)) alerts.set(f.rel, `dead:${f.fm.to}`);
  for (const p of pingpongWithAgents(id, files, teams)) alerts.set(p.file.rel, `pingpong:${p.reason}`);
  for (const c of clarifyOverWithAgents(id, files, teams)) alerts.set(c.file.rel, `clarify:${c.to}`);
  return alerts;
}

// Agent đang chạy cho tính năng Master cầm (nhãn .run/<agent>.job có mã F-NNN đó). Agent đang làm dở có thể đã đặt việc
// to: none giữa chừng (hỏi câu, vừa đóng câu hỏi), nên không có file nào trỏ tới nó mà việc vẫn chưa về Master.
function busyAgentsFor(id, files) {
  const owned = new Set(
    files.filter(f => f.rel.endsWith('/SPEC.md') && f.fm.master === id).map(f => (f.dir.match(/^F-\d+/) || [''])[0])
  );
  return readAgents()
    .filter(a => a.role !== 'master' && isAgentRunning(a.id))
    .filter(a => (readText(path.join(RUN_DIR, `${a.id}.job`)).match(/F-\d+/g) || []).some(f => owned.has(f)))
    .map(a => a.id);
}

// Lần báo trước (.run/<ID>.inbox, mỗi dòng "<đường dẫn> <trạng thái>"). File sửa sau lần báo đó (việc bị mở lại rồi
// quay về đúng trạng thái cũ) không còn tính là đã báo, để Master không lỡ việc quay lại.
function readKnownInbox(inboxFile) {
  const known = new Map();
  let reportedAt = 0;
  try { reportedAt = fs.statSync(inboxFile).mtimeMs; } catch { return known; }
  for (const line of readText(inboxFile).split(/\r?\n/)) {
    const m = line.match(/^(\S+)\s+(\S*)$/);
    if (!m) continue;
    let changedAt = Infinity;
    try { changedAt = fs.statSync(path.join(WORKFLOW_DIR, m[1])).mtimeMs; } catch { }
    if (changedAt <= reportedAt) known.set(m[1], m[2]);
  }
  return known;
}

function writeKnownInbox(inboxFile, inbox) {
  fs.writeFileSync(inboxFile, [...inbox].map(([rel, st]) => `${rel} ${st}\n`).join(''), 'utf8');
}

// Mục mới so với lần báo trước: file mới tới, hay cùng file mà trạng thái khác
function freshEntries(inbox, known) {
  return [...inbox].filter(([rel, st]) => known.get(rel) !== st);
}

function printInboxPrompt(id, alerts, known) {
  console.log(`Xử lý việc đang chờ (to: ${id}): ${[...alerts.keys()].join(' ')}`);
  for (const [rel, st] of alerts) {
    const seen = known.get(rel) === st ? 'đã báo' : 'mới';
    if (st.startsWith('held:')) {
      const who = st.slice('held:'.length);
      console.log(`- ${rel}: giao nhầm đội, ${who} không thuộc đội ${id} nên không ai đánh thức; giao lại người trong đội bạn hay người chung (${seen})`);
    } else if (st.startsWith('dead:')) {
      const who = st.slice('dead:'.length);
      const turn = readTurn(who) || {};
      const fb = findFailoverAgent(who);
      const fbNote = fb ? ` — gợi ý failover sang ${fb.id}` : '';
      console.log(`- ${rel}: ${who} dừng vì lỗi công cụ (${turn.reason || '?'}: ${failureHint(turn.reason, turn.retry_after)}), watch.sh tạm dừng nó; giao lại người khác hay nhờ Đại ca sửa công cụ rồi chạy sh workflow/watch.sh --resume ${who}${fbNote} (${seen})`);
    } else if (st.startsWith('pingpong:')) {
      const reason = st.slice('pingpong:'.length);
      console.log(`- ${rel}: ngắt vòng lặp sửa lỗi (${reason}), watch.sh tạm dừng đánh thức Coder; kiểm tra lại SPEC/đổi model/tách việc rồi chạy sh workflow/watch.sh --reset-loop ${rel} (hoặc wake --force) (${seen})`);
    } else if (st.startsWith('clarify:')) {
      const who = st.slice('clarify:'.length);
      console.log(`- ${rel}: câu hỏi clarify đã hết 1 hop nhưng vẫn to: ${who}; Master đọc và trả lời hoặc chuyển to: về Master (${seen})`);
    } else console.log(`- ${rel}: status ${st || '-'} (${seen})`);
  }
}

// Lời nhắn Đại ca gửi Master từ monitor: monitor ghi thêm từng dòng JSON { at, text } vào .run/<ID>.ask. Đổi tên file
// trước khi đọc, để tin monitor ghi thêm đúng lúc này vào file mới, không mất. Trả mảng tin (rỗng nếu không có).
async function takeAsks(id) {
  const askFile = path.join(RUN_DIR, `${id}.ask`);
  if (!readText(askFile).trim()) return [];
  const taking = `${askFile}.${process.pid}.taking`;
  try { fs.renameSync(askFile, taking); } catch { return []; }
  // monitor có thể đang ghi dở đúng file vừa đổi tên (đã mở trước lúc đổi): chờ một chút rồi mới đọc
  await sleepMs(ASK_SETTLE_MS);
  const asks = readText(taking).split('\n').filter(Boolean).map(line => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(a => a && typeof a.text === 'string' && a.text.trim());
  try { fs.unlinkSync(taking); } catch { }
  return asks;
}

function printAsks(id, asks) {
  const hhmm = at => { const d = new Date(Number(at) || Date.now()); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  for (const a of asks) console.log(`Lời nhắn từ Đại ca (monitor) lúc ${hhmm(a.at)}: ${a.text.trim()}`);
  console.log(`Trả lời như Đại ca gõ trong phiên chat, rồi ghi câu trả lời ngắn vào khung chat của monitor: sh workflow/agent.sh say ${id} --text '<câu trả lời>'`);
}

// Master đã làm gì đó (ghi .now) sau lần lệnh canh giao việc gần nhất
function masterActedSince(id, inboxFile) {
  try {
    return fs.statSync(path.join(RUN_DIR, `${id}.now`)).mtimeMs > fs.statSync(inboxFile).mtimeMs;
  } catch {
    return false;
  }
}

async function cmdInbox(argv) {
  const opts = parseInboxFlags(argv);
  const agent = findAgentOrFail(opts.id);
  if (agent.role !== 'master') fail(`inbox chỉ dành cho Master; ${agent.id} là ${agent.role}.`);
  if (process.env[HEADLESS_ENV] === '1') {
    fail('Phiên chạy ngầm (Telegram, monitor, agent.sh) không canh hộp thư: không ai gọi lại phiên này khi lệnh xong. Đừng chạy lại inbox.', EXIT_NO_LISTEN);
  }
  ensureDirs();
  const listenFile = path.join(RUN_DIR, `${agent.id}.listen`);
  const inboxFile = path.join(RUN_DIR, `${agent.id}.inbox`);
  const holder = liveListener(listenFile);
  // --check (chạy thường, không nền): cuối lượt Master hỏi trước, có lệnh canh sống rồi thì không bật thêm. Bật thêm thì
  // lệnh mới thoát ngay (mã 5) và công cụ gọi Master dậy thêm một lượt vô ích
  if (opts.check) {
    if (holder) console.log(`Đang có lệnh canh cho ${agent.id} (pid ${holder.pid}): không cần chạy thêm.`);
    else {
      console.log(`Chưa có lệnh canh nào cho ${agent.id}: chạy sh workflow/agent.sh inbox ${agent.id} --stay ở nền.`);
      process.exitCode = 1;
    }
    return;
  }
  if (holder && holder.pid !== process.pid) {
    // Người đến trước giữ: hai phiên cùng ID mà thay nhau giành thì sẽ gọi nhau dậy mãi
    fail(`Đã có lệnh canh cho ${agent.id} đang chạy (pid ${holder.pid}): đừng chạy thêm, đừng chạy lại.`, EXIT_NO_LISTEN);
  }
  const beat = () => fs.writeFileSync(listenFile, `${nowEpochSec()} ${process.pid}\n`, 'utf8');
  const stopListening = () => {
    const h = readListen(listenFile);
    if (h && h.pid === process.pid) { try { fs.unlinkSync(listenFile); } catch { } }
  };
  process.on('exit', stopListening);
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => process.exit(EXIT_STATE));
  beat();

  let known = readKnownInbox(inboxFile);
  const deadline = opts.timeoutMin > 0 ? Date.now() + opts.timeoutMin * 60 * 1000 : Infinity;
  // Số nhịp liền nhau không còn việc nào ở agent khác: một nhịp có thể rơi đúng lúc agent đang chuyển to: giữa hai file
  let idlePolls = 0;
  while (true) {
    // Phiên chat đã đóng (tiến trình cha mất, lệnh canh thành mồ côi): thôi canh, kẻo nuốt tin Đại ca mà không ai nhận
    if (opts.stay && process.ppid === 1) {
      process.exitCode = EXIT_NO_LISTEN;
      return;
    }
    let files = listExchangeFiles();
    let teams = readTeams();
    let alerts = alertsOf(agent.id, files, teams);
    // Bỏ khỏi "đã báo" những file đã rời hộp thư: lần sau quay về (kể cả đúng trạng thái cũ) là việc mới
    known = new Map([...known].filter(([rel]) => alerts.has(rel)));
    // Đại ca nhắn từ monitor: giao ngay (kèm việc mới về nếu có), không chờ thêm nhịp
    const asks = await takeAsks(agent.id);
    if (asks.length) {
      if (freshEntries(alerts, known).length) {
        writeKnownInbox(inboxFile, alerts);
        printInboxPrompt(agent.id, alerts, known);
      }
      printAsks(agent.id, asks);
      appendChat(agent.id, { from: 'system', kind: 'delivered', text: `Đã chuyển ${asks.length} tin vào phiên chat của ${agent.id}` });
      return;
    }
    if (freshEntries(alerts, known).length) {
      // Chờ thêm một nhịp: việc đổi trạng thái và câu hỏi đi kèm thường tới sát nhau, gom một lần gọi Master
      await sleepMs(opts.pollMs);
      files = listExchangeFiles();
      teams = readTeams();
      alerts = alertsOf(agent.id, files, teams);
      if (freshEntries(alerts, known).length) {
        writeKnownInbox(inboxFile, alerts);
        printInboxPrompt(agent.id, alerts, known);
        return;
      }
    }
    idlePolls = outWithAgents(agent.id, files, teams).length || busyAgentsFor(agent.id, files).length ? 0 : idlePolls + 1;
    if (idlePolls >= 2) {
      // Không còn ai làm cho Master mà hộp thư vẫn có việc đã báo, và từ lần báo đó Master chưa làm gì (chưa ghi .now):
      // phiên trước có thể đã chết giữa lượt, giao lại. Mỗi trạng thái hộp thư chỉ giao lại một lần (.run/<ID>.rehand),
      // kẻo Master không có gì để ghi .now thì mỗi lần canh lại bị gọi dậy vì đúng việc đó. Không ghi .inbox: ghi là báo
      // watch.sh "vừa giao việc cho Master", nó sẽ im thêm MASTER_GRACE_MIN phút
      const rehandFile = path.join(RUN_DIR, `${agent.id}.rehand`);
      const state = JSON.stringify([...alerts].sort());
      if (alerts.size && !masterActedSince(agent.id, inboxFile) && readText(rehandFile) !== state) {
        fs.writeFileSync(rehandFile, state, 'utf8');
        // Chưa từng giao (chưa có .inbox): ghi lại lần giao này, để sau khi Master làm (.now mới hơn) thì thôi giao lại
        if (!fs.existsSync(inboxFile)) writeKnownInbox(inboxFile, alerts);
        printInboxPrompt(agent.id, alerts, known);
        console.log(`Không còn việc nào của ${agent.id} ở agent khác: xử lý xong thì không cần chạy lại inbox${opts.stay ? ' (vẫn chạy lại inbox --stay để nhận tin từ monitor)' : ''}.`);
        return;
      }
      // --stay: Master canh cả khi không còn việc ở agent khác, để tin Đại ca nhắn từ monitor tới được phiên chat
      if (!opts.stay) {
        console.log(`Không còn việc nào của ${agent.id} đang ở agent khác: không cần chạy lại inbox.`);
        return;
      }
    }
    if (Date.now() >= deadline) {
      const open = outWithAgents(agent.id, files, teams).map(f => `${f.rel} (to: ${f.fm.to}, status: ${f.fm.status || '-'})`);
      console.log(`Hết ${opts.timeoutMin} phút canh, chưa có gì về ${agent.id}. Còn ở agent khác: ${open.join(', ') || '-'}. Chạy lại inbox để canh tiếp.`);
      process.exitCode = EXIT_STATE;
      return;
    }
    await sleepMs(opts.pollMs);
    beat();
  }
}

// say <ID> --text "…" | --file <đường dẫn>: ghi một câu trả lời của agent vào khung trò chuyện của monitor. Master
// (phiên chat trong ứng dụng) dùng để trả lời tin Đại ca nhắn từ monitor; agent chạy qua agent.js thì tự ghi.
function cmdSay(argv) {
  let id = '';
  let text = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--text') text = argv[++i] ?? fail('--text thiếu nội dung.');
    else if (a === '--file') {
      const file = argv[++i] ?? fail('--file thiếu đường dẫn.');
      text = readText(path.resolve(ROOT, file));
    } else if (a.startsWith('-')) fail(`Tham số không hiểu: ${a}`);
    else if (!id) id = a;
    else fail(`Dư tham số: ${a}`);
  }
  const agent = findAgentOrFail(id);
  if (!text.trim()) fail('Câu trả lời rỗng: dùng --text "…" hay --file <đường dẫn>.');
  ensureDirs();
  appendChat(agent.id, { from: agent.id, kind: 'reply', via: 'chat', text: text.trim() });
  console.log(`Đã ghi câu trả lời của ${agent.id} vào khung trò chuyện của monitor.`);
}

function printHelp() {
  console.log(`Dùng: sh workflow/agent.sh <lệnh> [tuỳ chọn]

Các lệnh:
  wake <id> [--new] [--msg "..."] [--files "a,b"] [--timeout <phút>]
      Đánh thức agent chạy ngầm (-p). Dùng lại session cũ trong workflow/.run/sessions/<id>.json;
      chưa có hoặc có --new thì tạo session mới và lưu lại ID.
  run <id> [--new] [--msg "..."] [--files "a,b"] [--timeout <phút>]
      Như wake nhưng chạy đồng bộ (chờ xong) và in phản hồi + session ID.
  Tuỳ chọn thêm cho wake/run:
      --repo <tên>   nhà chung: chọn session của agent gắn với repo này (mặc định đoán từ repo: của việc)
      --from <ai>    người gửi lời nhắn, ghi vào prompt (mặc định Master), ví dụ "Đại ca (Telegram)"
  Agent chế độ manual (Master chat trong ứng dụng) được gọi bằng CHAT_CMD trong workflow/project.conf
  (mặc định: ${DEFAULT_CHAT_CMD}).
  new <id>
      Đánh dấu tạo session mới ở lần wake/run tiếp theo (kể cả khi watch.sh đánh thức).
  use <id> <sessionId> [--repo <tên>]
      Chuyển session hoạt động của agent về một session ID cũ đã lưu.
  wait <id...> [--timeout <phút>]
      Chờ một hoặc nhiều agent đang chạy ngầm hoàn thành.
  inbox <ID của Master> [--stay] [--timeout <phút>] | inbox <ID> --check
      Master chạy ở nền (Bash run_in_background) cuối mỗi lượt: chờ tới khi có file to: <ID> mới hay đổi trạng thái,
      hay Đại ca nhắn từ monitor, in "Xử lý việc đang chờ …" / "Lời nhắn từ Đại ca …" rồi thoát để công cụ gọi lại
      Master. --stay: canh cả khi không còn việc ở agent khác, không tự hết giờ (trừ khi có --timeout), thôi canh khi
      phiên chat cha đã mất. Không --stay: canh ${DEFAULT_INBOX_TIMEOUT_MINUTES} phút. --check: chỉ hỏi đã có lệnh canh sống chưa
      (mã 0 có rồi, 1 chưa). Mã thoát: 0 có việc (hay không còn gì để canh), 3 hết giờ (chạy lại), 5 đừng chạy lại
      (phiên khác đang canh, hay đây là phiên chạy ngầm).
  say <ID> --text "…" | --file <đường dẫn>
      Ghi câu trả lời của agent vào khung trò chuyện của monitor (Master trả lời tin Đại ca nhắn từ monitor).
  Agent thuộc đội của một Master (dòng "#team master-01: coder-01 tester-01" trong agents.txt) chỉ nhận việc của
  tính năng Master đó cầm; wake/run --task file của đội khác thì thoát mã ${EXIT_TEAM}.
  status [id] [--json]
      Xem trạng thái chạy, session ID và các file đang chờ (to: <id>).
  logs <id> [--lines <n>]
      Xem các dòng log gần nhất của agent.
  stop <id>
      Dừng tiến trình đang chạy của agent (giữ nguyên session ID).
  route <file việc> [--json]
      Gợi ý assignee, reviewer, tester và Cách review theo risk + #meta trong agents.txt.
  preflight <file việc> [--json] [--apply-block]
      Kiểm tĩnh Tier-0 (0-token): sạch worktree, phạm vi files:, kiểu lỏng, commit trailer.
  transition <file> <next_status> [--by <ID>] [--source <nguồn>] [--note "<ghi chú>"] [--no-preflight] [--json]
      Chuyển trạng thái chuẩn, tự tính to:, hỗ trợ in_verify Join Gate / suite_ready / --auto-unblock và đánh thức watch.sh ngay.
  merge-check <F-NNN> [--json]
      Kiểm xung đột sớm giữa các nhánh việc của tính năng bằng git merge-tree (0-token, 0-worktree).
  learn [--unit <u>] [--propose <u>] [--lint] [--json]
      Tổng hợp vòng học từ bugs/, phát hiện mẫu lỗi lặp và ứng viên lens.
  metrics [--days <n>] [--feature <F-NNN>] [--short] [--json]
      Thống kê lượt chạy, chi phí token/USD, FPY và nút cổ chai theo vai.`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    printHelp();
    return;
  }
  if (cmd === 'run') await cmdRun(rest);
  else if (cmd === 'wake') await cmdWake(rest);
  else if (cmd === '_worker') await cmdWorker(rest);
  else if (cmd === 'new') cmdNew(rest);
  else if (cmd === 'use') cmdUse(rest);
  else if (cmd === 'stop') cmdStop(rest);
  else if (cmd === 'logs') cmdLogs(rest);
  else if (cmd === 'status') cmdStatus(rest);
  else if (cmd === 'wait') await cmdWait(rest);
  else if (cmd === 'inbox') await cmdInbox(rest);
  else if (cmd === 'say') cmdSay(rest);
  else if (cmd === 'route') cmdRoute(rest);
  else if (cmd === 'preflight') require('./preflight.js').runPreflightCli(rest, WORKFLOW_DIR);
  else if (cmd === 'merge-check') require('./preflight.js').runMergeCheckCli(rest, WORKFLOW_DIR);
  else if (cmd === 'transition') require('./transition.js').runTransitionCli(rest, WORKFLOW_DIR);
  else if (cmd === 'learn') require('./learn.js').runLearnCli(rest, WORKFLOW_DIR);
  else if (cmd === 'metrics') require('./metrics.js').runMetricsCli(rest, WORKFLOW_DIR);
  else fail(`Lệnh không hợp lệ: '${cmd}'. Chạy 'sh workflow/agent.sh --help' để xem cách dùng.`);
}

module.exports = {
  classifyFailure,
  parseQuotaReset,
  sessionRotateReason,
  nearRotationHint,
  buildHandoffBrief,
  loopTrippedInfo,
  readLoopCounters,
  readAgentMeta,
  routeTask,
  clarifyExhaustedInfo,
  ctxTokensOf,
  failPatterns,
  taskKeyOfFiles,
  sessionForTask,
  kickWatch,
  agentHealthOf,
};

// Chạy như lệnh (agent.sh, worker tách nền); require từ test thì chỉ lấy các hàm thuần để kiểm riêng
if (require.main === module) {
  main().catch(err => {
    fail(err && err.message ? err.message : String(err), EXIT_ENV);
  });
}
