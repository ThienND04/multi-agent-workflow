#!/usr/bin/env node
// telegram.js: bot Telegram hai chiều. Đại ca nhắn cho bot, bot chuyển lời vào đúng phiên của agent
// (qua workflow/agent.js run) rồi gửi kết quả về. watch.sh tự bật khi workflow/.env có token và chat ID.
//
// Chỉ nhận tin từ đúng TELEGRAM_CHAT_ID (cuộc trò chuyện riêng của Đại ca với bot); tin từ chỗ khác bị bỏ qua, không
// trả lời. TELEGRAM_CHAT_ID là nhóm thì phải đặt thêm TELEGRAM_USER_ID: chỉ người đó điều khiển được agent.
// Cách nhắn:
//   /agents               danh sách agent kèm nút chọn người đang nói chuyện cùng
//   (tin thường)          gửi cho agent đang chọn
//   @coder-01 nội dung    gửi thẳng cho coder-01 (nhiều @ thì gửi cho từng agent), đồng thời chọn agent đó
//   trả lời (reply) vào tin kết quả của một agent: nói tiếp với đúng agent đó
//   /status /new <id> /stop <id> /log <id> /repos /help
// Cấu hình (chỉ workflow/.env): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TELEGRAM_CHAT=1 để bật chiều nhận (mặc định tắt);
// TELEGRAM_RUN_TIMEOUT (phút, mặc định 30) cho mỗi lượt agent chạy từ Telegram. Mỗi bot chỉ một tiến trình trên máy
// (khoá theo ID bot): dự án khác đang giữ bot thì bot này không chạy, tránh lệnh của Đại ca chạy nhầm dự án.
// Không bao giờ in token ra log.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const WORKFLOW_DIR = __dirname;
const ROOT = path.resolve(WORKFLOW_DIR, '..');
const RUN_DIR = path.join(WORKFLOW_DIR, '.run');
const STATE_FILE = path.join(RUN_DIR, 'telegram.json');
// Danh sách agent bot đang chờ kết quả; watch.sh không nạp lại bot (khi telegram.js đổi) lúc file này có nội dung,
// kẻo mất câu trả lời của lượt đang chạy.
const BUSY_FILE = path.join(RUN_DIR, 'telegram.busy');
const AGENT_JS = path.join(WORKFLOW_DIR, 'agent.js');

const EXIT_NOT_CONFIGURED = 3;
const POLL_TIMEOUT_S = 50;
const MAX_MESSAGE_CHARS = 3900; // Telegram giới hạn 4096 ký tự một tin, chừa chỗ cho tiêu đề
const TYPING_EVERY_MS = 4500;
const RETRY_MIN_MS = 2000;
const RETRY_MAX_MS = 60000;
const CONFLICT_WAIT_MS = 30000;
const MAX_REPLY_MAP = 300;
const LOG_LINES = 30;
const SENDER_LABEL = 'Đại ca (Telegram)';
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const HELP_TEXT = [
  'Chat với các agent của workflow:',
  '• /agents: danh sách agent, bấm nút để chọn người đang nói chuyện cùng',
  '• Gõ tin thường: gửi cho agent đang chọn',
  '• @coder-01 nội dung: gửi thẳng cho coder-01 (nhiều @ thì gửi từng người)',
  '• Trả lời (reply) vào tin kết quả của agent nào thì nói tiếp với agent đó',
  '• /status: việc đang chờ Đại ca (cả Master đang "Chờ bạn"), agent đang chạy, bất thường',
  '• /new <id>: lượt sau của agent đó mở phiên mới',
  '• /stop <id>: dừng agent đang chạy',
  '• /log <id>: vài dòng log cuối',
  '• /repos: repo và luồng việc (nhà chung)',
  '• /metrics [7d|F-NNN]: chi phí, tỉ lệ pass lần 1 (FPY), nút cổ chai',
  '',
  'Agent chạy với quyền như khi watch.sh đánh thức: không agent nào push được.',
].join('\n');

// lintSummary: phần "Bất thường" cho /status từ .run/lint.txt của watch.sh. Dòng "! " chặn tiến độ thì liệt kê (tối đa
// MAX_STATUS_ANOMALIES dòng), dòng "~ " dọn dẹp chỉ đếm; bản cũ không có tiền tố thì coi là chặn. Không có gì thì ''.
const MAX_STATUS_ANOMALIES = 5;
function lintSummary() {
  let lines = [];
  try { lines = fs.readFileSync(path.join(RUN_DIR, 'lint.txt'), 'utf8').split(/\r?\n/).map(l => l.replace(/`/g, '').trim()).filter(Boolean); } catch {}
  const house = lines.filter(l => l.startsWith('~ ')).length;
  const block = lines.filter(l => !l.startsWith('~ ')).map(l => l.replace(/^! /, ''));
  const out = [];
  if (block.length) {
    out.push(`Bất thường cần xử lý (${block.length}):`);
    out.push(...block.slice(0, MAX_STATUS_ANOMALIES).map(l => `- ${l}`));
    if (block.length > MAX_STATUS_ANOMALIES) out.push(`- … và ${block.length - MAX_STATUS_ANOMALIES} dòng nữa (xem STATUS.md)`);
  }
  if (house) out.push(`Dọn dẹp, không gấp: ${house} dòng (xem STATUS.md)`);
  return out.join('\n');
}

// ---------- Cấu hình ----------

function readEnvFile(file) {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/["\r]/g, '').trim();
  }
  return out;
}

// Chỉ đọc workflow/.env (không như notify.sh, không lùi về .env ở gốc): .env ở gốc là của sản phẩm, có thể chứa
// token bot Telegram của chính sản phẩm; đọc nhầm thì bot này sẽ giành cập nhật và đổi menu lệnh của bot đó.
// Chiều nhận chỉ bật khi Đại ca ghi rõ TELEGRAM_CHAT=1 (cấu hình cũ chỉ để gửi thông báo không tự bật).
function loadConfig() {
  const env = readEnvFile(path.join(WORKFLOW_DIR, '.env')) || {};
  const timeout = Number(env.TELEGRAM_RUN_TIMEOUT);
  return {
    token: env.TELEGRAM_BOT_TOKEN || '',
    chatId: env.TELEGRAM_CHAT_ID || '',
    userId: env.TELEGRAM_USER_ID || '',
    enabled: env.TELEGRAM_CHAT === '1',
    runTimeoutMin: Number.isInteger(timeout) && timeout >= 0 ? timeout : 30,
    apiBase: process.env.TELEGRAM_API_BASE || 'https://api.telegram.org',
  };
}

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

// ---------- Trạng thái (offset, agent đang chọn, tin nào là của agent nào) ----------

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return { offset: s.offset || 0, target: s.target || '', replyMap: s.replyMap || {}, started: Boolean(s.started) };
  } catch {
    return { offset: 0, target: '', replyMap: {}, started: false };
  }
}

function saveState(state) {
  const keys = Object.keys(state.replyMap);
  if (keys.length > MAX_REPLY_MAP) {
    for (const k of keys.slice(0, keys.length - MAX_REPLY_MAP)) delete state.replyMap[k];
  }
  fs.mkdirSync(RUN_DIR, { recursive: true });
  const tmp = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

// ---------- Gọi Telegram API ----------

function createApi(cfg) {
  const base = `${cfg.apiBase}/bot${cfg.token}`;
  async function call(method, params, timeoutMs = 15000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params || {}),
        signal: ctrl.signal,
      });
      const body = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
      if (!body.ok) {
        const err = new Error(`${method}: ${body.description || 'lỗi không rõ'}`);
        err.code = body.error_code || res.status;
        throw err;
      }
      return body.result;
    } finally {
      clearTimeout(timer);
    }
  }
  return { call };
}

function splitText(text) {
  const parts = [];
  let rest = text || '';
  while (rest.length > MAX_MESSAGE_CHARS) {
    let cut = rest.lastIndexOf('\n', MAX_MESSAGE_CHARS);
    if (cut < MAX_MESSAGE_CHARS / 2) cut = MAX_MESSAGE_CHARS;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest) parts.push(rest);
  return parts.length ? parts : ['(trống)'];
}

// ---------- Agent ----------

function readAgents() {
  let text = '';
  try { text = fs.readFileSync(path.join(WORKFLOW_DIR, 'agents.txt'), 'utf8'); } catch { return []; }
  const agents = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (m) agents.push({ id: m[1], role: m[2], mode: m[3] });
  }
  return agents;
}

function runAgentJs(args, timeoutMs) {
  return new Promise(resolve => {
    const child = cp.spawn(process.execPath, [AGENT_JS, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = timeoutMs ? setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, timeoutMs) : null;
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      if (timer) clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : 1, out, err });
    });
    child.on('error', e => resolve({ code: 1, out, err: e.message }));
  });
}

function agentStatus() {
  const r = cp.spawnSync(process.execPath, [AGENT_JS, 'status', '--json'], { cwd: ROOT, encoding: 'utf8' });
  try { return JSON.parse(r.stdout); } catch { return []; }
}

function cleanError(text) {
  return (text || '').replace(/^\[agent\.js\] Lỗi: /gm, '').trim() || 'lỗi không rõ';
}

function formatDuration(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
}

// ---------- Phân tích tin nhắn ----------

// parseMentions: "@a @b nội dung" hoặc "a: nội dung" → { ids, text }. Chỉ nhận ID có trong agents.txt.
function parseMentions(text, knownIds) {
  const ids = [];
  let rest = text.trim();
  for (;;) {
    const m = rest.match(/^@([A-Za-z0-9][A-Za-z0-9_.-]*)[,:]?\s*/);
    if (!m || !knownIds.has(m[1])) break;
    if (!ids.includes(m[1])) ids.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  if (!ids.length) {
    const m = rest.match(/^([A-Za-z0-9][A-Za-z0-9_.-]*):\s+/);
    if (m && knownIds.has(m[1])) {
      ids.push(m[1]);
      rest = rest.slice(m[0].length);
    }
  }
  return { ids, text: rest.trim() };
}

function parseCommand(text) {
  const m = text.trim().match(/^\/([a-z_]+)(?:@\S+)?(?:\s+([\s\S]*))?$/i);
  return m ? { name: m[1].toLowerCase(), arg: (m[2] || '').trim() } : null;
}

// ---------- Bot ----------

function createBot(cfg, api) {
  const state = loadState();
  const busy = new Set();
  const writeBusy = () => {
    try { fs.mkdirSync(RUN_DIR, { recursive: true }); fs.writeFileSync(BUSY_FILE, [...busy].join(' ')); } catch {}
  };
  writeBusy(); // bỏ dấu bận cũ của lần chạy trước (bot bị tắt giữa chừng)

  // send: gửi (tách nhiều tin nếu dài), trả tin cuối. sendFor: như send, và nhớ MỌI tin đó là của agent id,
  // để Đại ca trả lời (reply) vào mẩu nào của câu trả lời dài cũng về đúng agent.
  const sendAll = async (text, extra = {}) => {
    const msgs = [];
    for (const part of splitText(text)) {
      msgs.push(await api.call('sendMessage', { chat_id: cfg.chatId, text: part, disable_web_page_preview: true, ...extra }));
    }
    return msgs;
  };
  const send = async (text, extra = {}) => (await sendAll(text, extra)).pop() || null;
  const sendFor = async (id, text, extra = {}) => {
    const msgs = await sendAll(text, extra);
    for (const m of msgs) if (m && m.message_id) state.replyMap[String(m.message_id)] = id;
    saveState(state);
    return msgs.pop() || null;
  };

  const knownIds = () => new Set(readAgents().map(a => a.id));

  function agentKeyboard() {
    const status = agentStatus();
    const rows = [];
    let row = [];
    for (const a of status) {
      const icon = a.running ? '🟢' : (a.waiting.length ? '🟡' : '⚪');
      const mark = state.target === a.id ? ' ✓' : '';
      row.push({ text: `${icon} ${a.id}${mark}`, callback_data: `sel:${a.id}` });
      if (row.length === 2) { rows.push(row); row = []; }
    }
    if (row.length) rows.push(row);
    rows.push([{ text: '📋 Trạng thái', callback_data: 'status' }]);
    return { inline_keyboard: rows };
  }

  async function showAgents() {
    const status = agentStatus();
    if (!status.length) return send('Chưa có agent nào trong workflow/agents.txt.');
    const lines = status.map(a => {
      const state2 = a.running ? 'đang chạy' : 'rảnh';
      const wait = a.waiting.length ? `, ${a.waiting.length} file chờ` : '';
      return `${a.id} (${a.role}, ${a.mode}): ${state2}${wait}`;
    });
    const head = state.target ? `Đang nói với: ${state.target}` : 'Chưa chọn agent nào';
    return send(`${head}\n\n${lines.join('\n')}\n\n🟢 đang chạy · 🟡 có việc chờ · ⚪ rảnh`, { reply_markup: agentKeyboard() });
  }

  function selectTarget(id) {
    state.target = id;
    saveState(state);
  }

  async function dispatch(id, text) {
    const agent = readAgents().find(a => a.id === id);
    if (!agent) return send(`Không có ${id} trong agents.txt.`);
    if (agent.mode === 'subagent') {
      return send(`${id} là subagent: chỉ Master gọi được trong phiên chat. Nhắn cho Master để giao việc.`);
    }
    if (busy.has(id)) return send(`${id} đang xử lý tin trước của Đại ca. Đợi xong, hoặc /stop ${id}.`);
    busy.add(id);
    writeBusy();
    const started = Date.now();
    let typing = null;
    let res;
    try {
      // Mạng chập chờn lúc báo "đang chạy" thì vẫn chạy tiếp; dấu bận luôn được gỡ ở finally
      await sendFor(id, `⏳ Đã gửi cho ${id}, đang chạy…`).catch(e => log(`báo đang chạy ${id}: ${e.message}`));
      typing = setInterval(() => { api.call('sendChatAction', { chat_id: cfg.chatId, action: 'typing' }).catch(() => {}); }, TYPING_EVERY_MS);
      const args = ['run', id, '--msg', text, '--json', '--from', SENDER_LABEL, '--timeout', String(cfg.runTimeoutMin)];
      res = await runAgentJs(args, cfg.runTimeoutMin > 0 ? (cfg.runTimeoutMin + 1) * 60000 : 0);
    } finally {
      if (typing) clearInterval(typing);
      busy.delete(id);
      writeBusy();
    }
    await reportResult(id, res, Date.now() - started);
  }

  async function reportResult(id, res, elapsedMs) {
    let parsed = null;
    try { parsed = JSON.parse(res.out); } catch {}
    if (!parsed) {
      return sendFor(id, `❌ ${id}: ${cleanError(res.err)}`);
    }
    const ok = parsed.exitCode === 0;
    const sid = parsed.sessionId ? parsed.sessionId.slice(0, 8) : '-';
    const how = parsed.mode === 'resumed' ? 'phiên cũ' : 'phiên mới';
    const repo = parsed.repo && parsed.repo !== '*' ? ` · repo ${parsed.repo}` : '';
    const waiting = parsed.stillWaiting && parsed.stillWaiting.length ? `\n⚠ Còn file chờ ${id}: ${parsed.stillWaiting.join(', ')}` : '';
    const head = `${ok ? '✅' : '❌'} ${id} · ${how} ${sid}${repo} · ${formatDuration(elapsedMs)}${ok ? '' : ` · mã ${parsed.exitCode}`}`;
    const body = parsed.response || (ok ? '(không có nội dung trả lời)' : `Xem log: ${parsed.logPath}`);
    const text = `${head}\n\n${body}${waiting}`;
    try {
      return await sendFor(id, text);
    } catch (e) {
      // Câu trả lời đã nằm trong log của agent: thử gửi lại một lần, không được thì chỉ đường xem log
      log(`gửi kết quả ${id}: ${e.message}; thử lại`);
      await new Promise(r => setTimeout(r, RETRY_MIN_MS));
      return sendFor(id, text).catch(() => send(`${head}\n\nKhông gửi được câu trả lời; xem: /log ${id}`).catch(() => null));
    }
  }

  async function showStatus() {
    let waitOwner = 'Không có.';
    try {
      const st = fs.readFileSync(path.join(WORKFLOW_DIR, 'STATUS.md'), 'utf8');
      const m = st.match(/## Chờ bạn\s*\n([\s\S]*?)(\n## |$)/);
      if (m && m[1].trim()) waitOwner = m[1].trim().replace(/`/g, '');
    } catch {}
    const running = agentStatus().filter(a => a.running).map(a => a.id);
    const anomalies = lintSummary();
    return send(`Chờ Đại ca:\n${waitOwner}\n\nĐang chạy: ${running.length ? running.join(', ') : 'không có'}${anomalies ? `\n\n${anomalies}` : ''}`);
  }

  async function showLog(id) {
    const r = await runAgentJs(['logs', id, '--lines', String(LOG_LINES)], 15000);
    return send(r.code === 0 ? r.out.trim() || '(trống)' : `❌ ${cleanError(r.err)}`);
  }

  async function simpleAgentCmd(cmd, id) {
    if (!ID_RE.test(id || '')) return send(`Cách dùng: /${cmd} <id>`);
    const r = await runAgentJs([cmd, id], 15000);
    return send(r.code === 0 ? r.out.trim() : `❌ ${cleanError(r.err)}`);
  }

  function showRepos() {
    const parts = [];
    try {
      const rows = fs.readFileSync(path.join(WORKFLOW_DIR, 'repos.conf'), 'utf8').split(/\r?\n/)
        .filter(l => l.trim() && !l.trim().startsWith('#'))
        .map(l => l.trim().split(/\s+/))
        .map(([name, base, delivery]) => `${name}: nhánh chính ${base || '?'}, giao ${delivery || '?'}`);
      parts.push(`Repo:\n${rows.join('\n') || '(chưa có)'}`);
    } catch {
      return send('Đây là chế độ một repo (không có workflow/repos.conf).');
    }
    const dir = path.join(WORKFLOW_DIR, 'streams');
    const streams = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.conf')).map(n => n.slice(0, -5)) : [];
    parts.push(`Luồng việc: ${streams.length ? streams.join(', ') : '(chưa có)'}`);
    return send(parts.join('\n\n'));
  }

  async function showMetrics(arg) {
    const args = ['metrics', '--short'];
    for (const tok of String(arg || '').trim().split(/\s+/).filter(Boolean)) {
      const dm = tok.match(/^(\d+)d$/i) || tok.match(/^(\d+)$/);
      if (dm) args.push('--days', dm[1]);
      else if (/^F-\d+$/i.test(tok)) args.push('--feature', tok.toUpperCase());
    }
    const r = await runAgentJs(args, 15000);
    return send(r.code === 0 ? r.out.trim() || '(chưa có dữ liệu)' : `❌ ${cleanError(r.err)}`);
  }

  async function handleCommand(cmd) {
    switch (cmd.name) {
      case 'start':
      case 'help': return send(HELP_TEXT);
      case 'agents':
      case 'to':
        if (cmd.arg && knownIds().has(cmd.arg)) {
          selectTarget(cmd.arg);
          return sendFor(cmd.arg, `Đang nói với ${cmd.arg}. Gõ tin nhắn.`);
        }
        return showAgents();
      case 'status': return showStatus();
      case 'new': return simpleAgentCmd('new', cmd.arg);
      case 'stop': return simpleAgentCmd('stop', cmd.arg);
      case 'log': return ID_RE.test(cmd.arg) ? showLog(cmd.arg) : send('Cách dùng: /log <id>');
      case 'repos': return showRepos();
      case 'metrics': return showMetrics(cmd.arg);
      default: return send(`Không hiểu lệnh /${cmd.name}. Gõ /help.`);
    }
  }

  async function handleText(message) {
    const text = message.text || '';
    const cmd = parseCommand(text);
    if (cmd) return handleCommand(cmd);
    const ids = knownIds();
    const mention = parseMentions(text, ids);
    let targets = mention.ids;
    let body = mention.text;
    if (!targets.length && message.reply_to_message) {
      const replied = state.replyMap[String(message.reply_to_message.message_id)];
      if (replied && ids.has(replied)) targets = [replied];
    }
    if (!targets.length && state.target && ids.has(state.target)) targets = [state.target];
    if (!targets.length) return send('Chưa chọn agent. Bấm một nút bên dưới, hoặc gõ @<id> nội dung.', { reply_markup: agentKeyboard() });
    if (!body) {
      selectTarget(targets[0]);
      return sendFor(targets[0], `Đang nói với ${targets[0]}. Gõ tin nhắn.`);
    }
    if (targets.length === 1 && targets[0] !== state.target) selectTarget(targets[0]);
    // Mỗi agent chạy riêng, song song; không chờ để bot vẫn nhận tin khác.
    for (const id of targets) dispatch(id, body).catch(e => log(`dispatch ${id}: ${e.message}`));
    return null;
  }

  async function handleCallback(cb) {
    await api.call('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    const data = cb.data || '';
    if (data === 'status') return showStatus();
    if (data.startsWith('sel:')) {
      const id = data.slice(4);
      if (!knownIds().has(id)) return send(`Không có ${id} trong agents.txt.`);
      selectTarget(id);
      return sendFor(id, `Đang nói với ${id}. Gõ tin nhắn.`);
    }
    return null;
  }

  // Chỉ đúng cuộc trò chuyện của Đại ca; mọi chỗ khác bỏ qua, không trả lời để không lộ bot. TELEGRAM_CHAT_ID là
  // một nhóm thì ai trong nhóm cũng nhắn được: khi đó bắt buộc TELEGRAM_USER_ID (chỉ người đó điều khiển agent).
  function senderOf(update) {
    if (update.message) return { chat: update.message.chat, from: update.message.from };
    const cb = update.callback_query;
    return cb ? { chat: cb.message ? cb.message.chat : null, from: cb.from } : { chat: null, from: null };
  }

  function rejectReason(update) {
    const { chat, from } = senderOf(update);
    if (!chat || String(chat.id) !== String(cfg.chatId)) return 'chat không phải của Đại ca';
    if (cfg.userId) return from && String(from.id) === String(cfg.userId) ? '' : 'người gửi không phải TELEGRAM_USER_ID';
    return chat.type === 'private' ? '' : 'TELEGRAM_CHAT_ID là nhóm: đặt TELEGRAM_USER_ID trong workflow/.env để chỉ Đại ca điều khiển';
  }

  async function handleUpdate(update) {
    const reason = rejectReason(update);
    if (reason) {
      log(`bỏ qua update ${update.update_id}: ${reason}`);
      return;
    }
    if (update.callback_query) await handleCallback(update.callback_query);
    else if (update.message && typeof update.message.text === 'string') await handleText(update.message);
  }

  async function skipBacklog() {
    // Lần đầu chạy: bỏ tin tồn đọng từ trước khi bật bot, để không chạy lệnh cũ ngoài ý muốn.
    const updates = await api.call('getUpdates', { offset: -1, timeout: 0 });
    if (updates.length) state.offset = updates[updates.length - 1].update_id + 1;
    state.started = true;
    saveState(state);
  }

  async function pollOnce() {
    const updates = await api.call('getUpdates', {
      offset: state.offset,
      timeout: POLL_TIMEOUT_S,
      allowed_updates: ['message', 'callback_query'],
    }, (POLL_TIMEOUT_S + 10) * 1000);
    for (const u of updates) {
      state.offset = u.update_id + 1;
      saveState(state);
      try {
        await handleUpdate(u);
      } catch (e) {
        log(`lỗi xử lý update ${u.update_id}: ${e.message}`);
      }
    }
  }

  async function registerCommands() {
    const commands = [
      ['agents', 'Danh sách agent, chọn người nói chuyện'],
      ['status', 'Việc chờ Đại ca, agent đang chạy'],
      ['new', 'Lượt sau của agent mở phiên mới: /new <id>'],
      ['stop', 'Dừng agent đang chạy: /stop <id>'],
      ['log', 'Log cuối của agent: /log <id>'],
      ['repos', 'Repo và luồng việc'],
      ['metrics', 'Chi phí, FPY, nút cổ chai: /metrics [7d|F-NNN]'],
      ['help', 'Cách dùng'],
    ].map(([command, description]) => ({ command, description }));
    await api.call('setMyCommands', { commands }).catch(e => log(`setMyCommands: ${e.message}`));
  }

  return { state, pollOnce, skipBacklog, registerCommands, handleUpdate };
}

// ---------- Khoá theo bot trên cả máy ----------
// Hai watch.sh (hai dự án, hai nhà chung) dùng chung một token thì giành nhau getUpdates, và lệnh của Đại ca rơi vào
// dự án nào đọc được trước. Khoá theo ID bot (phần trước dấu ":" của token, không bí mật) để mỗi bot chỉ một chủ.
const LOCK_DIR = process.env.TELEGRAM_LOCK_DIR || path.join(require('node:os').tmpdir(), 'workflow-telegram-locks');
const LOCK_RETRY_MS = 60000;

function lockPathOf(token) {
  const botId = String(token).split(':')[0].replace(/[^0-9A-Za-z_-]/g, '') || 'bot';
  return path.join(LOCK_DIR, `bot-${botId}.json`);
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

// tryLock: true nếu giữ được khoá (khoá mồ côi của tiến trình đã chết thì lấy lại); false kèm chủ hiện tại nếu không
function tryLock(file) {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, root: ROOT }) + '\n', { flag: 'wx' });
      return { ok: true };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let owner = null;
      try { owner = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      if (owner && owner.pid === process.pid) return { ok: true };
      if (owner && pidAlive(owner.pid)) return { ok: false, owner };
      try { fs.unlinkSync(file); } catch {}
    }
  }
  return { ok: false, owner: null };
}

function releaseLock(file) {
  try {
    const owner = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (owner.pid === process.pid) fs.unlinkSync(file);
  } catch {}
}

async function waitForLock(file, isStopping) {
  let warned = false;
  for (;;) {
    const r = tryLock(file);
    if (r.ok) return true;
    if (!warned) {
      log(`Bot này đang được ${r.owner ? r.owner.root : 'tiến trình khác'} dùng: chờ, không đọc tin (mỗi bot chỉ phục vụ một watch.sh; dùng bot khác cho dự án này).`);
      warned = true;
    }
    await new Promise(res => setTimeout(res, LOCK_RETRY_MS));
    if (isStopping()) return false;
  }
}

async function main() {
  const cfg = loadConfig();
  if (!cfg.token || !cfg.chatId || !cfg.enabled) {
    log('Chưa bật chat hai chiều (cần TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID và TELEGRAM_CHAT=1 trong workflow/.env): không bật bot.');
    process.exit(EXIT_NOT_CONFIGURED);
  }
  const lockFile = lockPathOf(cfg.token);
  let stopping = false;
  const stop = () => { stopping = true; releaseLock(lockFile); log('dừng bot'); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  if (!await waitForLock(lockFile, () => stopping)) return;
  const api = createApi(cfg);
  const bot = createBot(cfg, api);

  await bot.registerCommands();
  let delay = RETRY_MIN_MS;
  while (!stopping) {
    try {
      if (!bot.state.started) await bot.skipBacklog();
      await bot.pollOnce();
      delay = RETRY_MIN_MS;
    } catch (e) {
      // 409: một tiến trình khác đang đọc cùng bot (nhà chung khác, hay bản cũ chưa tắt): chờ lâu hơn.
      const wait = e.code === 409 ? CONFLICT_WAIT_MS : delay;
      log(`${e.message}; thử lại sau ${Math.round(wait / 1000)}s`);
      await new Promise(r => setTimeout(r, wait));
      delay = Math.min(delay * 2, RETRY_MAX_MS);
    }
  }
}

if (require.main === module) {
  main().catch(e => { log(`lỗi: ${e.message}`); process.exit(1); });
}

module.exports = { parseMentions, parseCommand, splitText, createBot };
