#!/usr/bin/env node
// transition.js: lệnh chuyển trạng thái chuẩn cho file việc/lỗi/câu hỏi trong workflow/.
// Kiểm tra vai, tính đúng cặp (status, to) kế tiếp, chạy cổng preflight Tier-0 khi chuyển sang in_review/in_test,
// kiểm nguồn cho câu hỏi và kích watch.sh (SIGUSR1) chạy ngay sau khi ghi.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  runPreflight,
  formatPreflightText,
  updateFrontmatter,
  appendSectionEntry,
  readProjectConf,
  frontmatter,
  normalizeWorkflowRel,
  parseList,
} = require('./preflight.js');

const EXIT_OK = 0;
const EXIT_ARGS = 1;
const EXIT_PERM = 2;
const EXIT_STATE = 3;

const VALID_TRANSITIONS = {
  task: {
    reviewed: {
      from: ['review'],
      roles: ['coder'],
      nextTo: ({ spec }) => spec.master || 'master-01',
    },
    blocked: {
      from: ['review', 'reviewed', 'blocked', 'ready', 'in_progress', 'reopened', 'in_review', 'in_test'],
      roles: ['coder', 'reviewer', 'tester', 'master'],
      nextTo: () => 'none',
    },
    ready: {
      from: ['review', 'reviewed', 'blocked', 'reopened'],
      roles: ['master'],
      nextTo: ({ fm }) => fm.assignee || 'none',
    },
    suite_ready: {
      from: ['ready', 'in_progress'],
      roles: ['tester', 'master'],
      keepStatusAndTo: true,
      nextTo: ({ fm }) => fm.to || 'none',
    },
    in_progress: {
      from: ['ready', 'reopened'],
      roles: ['coder'],
      nextTo: ({ fm }) => fm.assignee || 'none',
    },
    in_verify: {
      from: ['ready', 'in_progress', 'reopened'],
      roles: ['coder', 'master'],
      validate: ({ fm }) => {
        if (!fm.reviewer || !fm.tester || fm.reviewer === fm.tester) {
          throw makeError('Không thể chuyển sang in_verify: việc cần có cả reviewer: và tester: khác nhau.', EXIT_STATE);
        }
      },
      nextTo: () => 'none',
    },
    in_review: {
      from: ['ready', 'in_progress', 'reopened', 'in_test'],
      roles: ['coder', 'tester', 'master'],
      validate: ({ fm }) => {
        if (!fm.reviewer) {
          throw makeError('Không thể chuyển sang in_review: việc không có dòng reviewer:.', EXIT_STATE);
        }
      },
      nextTo: ({ fm }) => fm.reviewer,
    },
    in_test: {
      from: ['ready', 'in_progress', 'reopened', 'in_review'],
      roles: ['coder', 'reviewer', 'master'],
      nextTo: ({ fm, spec }) => fm.tester || spec.master || 'master-01',
    },
    reopened: {
      from: ['in_review', 'in_test', 'in_verify', 'verified'],
      roles: ['reviewer', 'tester', 'master'],
      nextTo: ({ fm }) => fm.assignee || specFallbackMaster(fm),
    },
    verified: {
      from: ['in_test', 'in_verify'],
      roles: ['tester', 'master'],
      nextTo: ({ spec, actorRole }) => (spec.lane === 'quick' && (!actorRole || actorRole === 'master') ? 'none' : (spec.master || 'master-01')),
    },
    done: {
      from: ['verified'],
      roles: ['master'],
      nextTo: () => 'none',
    },
  },
  bug: {
    fixed: {
      from: ['open'],
      roles: ['coder'],
      nextTo: ({ fm, spec }) => fm.from || spec.master || 'master-01',
    },
    disputed: {
      from: ['open'],
      roles: ['coder'],
      nextTo: ({ spec }) => spec.master || 'master-01',
    },
    open: {
      from: ['fixed', 'disputed'],
      roles: ['reviewer', 'tester', 'master'],
      nextTo: ({ taskFm, fm }) => (taskFm && taskFm.assignee) || fm.to || 'none',
    },
    closed: {
      from: ['open', 'fixed', 'disputed'],
      roles: ['reviewer', 'tester', 'master'],
      nextTo: () => 'none',
    },
  },
  question: {
    answered: {
      from: ['open'],
      roles: ({ fm }) => (fm.kind === 'clarify' ? ['master', 'reviewer', 'tester'] : ['master']),
      nextTo: ({ fm }) => fm.from || 'none',
    },
    closed: {
      from: ['answered'],
      roles: ['coder', 'reviewer', 'tester', 'master'],
      nextTo: () => 'none',
    },
  },
};

function specFallbackMaster(fm) {
  return fm.to || 'master-01';
}

function makeError(message, code, extra = {}) {
  const err = new Error(message);
  err.exitCode = code;
  Object.assign(err, extra);
  return err;
}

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

function readAgentRole(workflowDir, agentId) {
  const lines = readText(path.join(workflowDir, 'agents.txt')).split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s+(\S+)\s+(\S+)/);
    if (m && m[1] === agentId) return m[2];
  }
  return '';
}

function detectFileKind(rel) {
  if (/\/tasks\/[^/]+\.md$/.test(rel)) return 'task';
  if (/\/bugs\/[^/]+\.md$/.test(rel)) return 'bug';
  if (/\/questions\/[^/]+\.md$/.test(rel)) return 'question';
  return '';
}

function findTaskFrontmatter(workflowDir, featureDirName, taskId) {
  if (!taskId) return {};
  const tasksDir = path.join(workflowDir, featureDirName, 'tasks');
  const direct = path.join(tasksDir, `${taskId}.md`);
  if (fs.existsSync(direct)) return frontmatter(readText(direct));
  if (!fs.existsSync(tasksDir)) return {};
  for (const f of fs.readdirSync(tasksDir).filter(n => n.endsWith('.md'))) {
    const fm = frontmatter(readText(path.join(tasksDir, f)));
    if (fm.id === taskId) return fm;
  }
  return {};
}

function nowMinuteStamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function insertQuestionSource(content, sourceText) {
  const line = `Nguồn: ${sourceText}`;
  if (/^##\s+Trả lời[^\n]*\n/m.test(content)) {
    return appendSectionEntry(content, 'Trả lời', line);
  }
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return `${content.replace(/\s+$/, '')}${eol}${eol}## Trả lời${eol}${line}${eol}`;
}

function appendNote(content, kind, noteText, bugId) {
  const prefix = `[${nowMinuteStamp()}]${bugId ? ` (${bugId})` : ''}`;
  const line = `- ${prefix} ${noteText}`;
  if (kind === 'task') {
    return appendSectionEntry(content, 'Ghi chú bàn giao', line);
  }
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return `${content.replace(/\s+$/, '')}${eol}${line}${eol}`;
}

function triggerWatchKick(workflowDir) {
  try {
    const { kickWatch } = require('./agent.js');
    kickWatch(path.join(workflowDir, '.run'));
  } catch {}
}

function riskOfTask(fm, spec) {
  const raw = String(fm.risk || '').trim().toLowerCase();
  if (raw === 'low' || raw === 'med' || raw === 'high') return raw;
  const rawScore = String((spec && spec.score) || '');
  if (/cờ đỏ/i.test(rawScore)) return 'high';
  const m = rawScore.match(/\d+/);
  if (m) {
    const n = Number(m[0]);
    if (n >= 7) return 'high';
    if (n <= 3) return 'low';
  }
  return 'med';
}

function shouldUseParallelVerify(workflowDir, fm, spec, requestedStatus) {
  if (!['in_review', 'in_test', 'in_verify'].includes(requestedStatus)) return false;
  if (!fm.reviewer || !fm.tester || fm.reviewer === fm.tester) return false;
  const mode = (fm.verify_mode || readProjectConf(workflowDir, 'VERIFY_MODE') || 'serial').toLowerCase();
  if (mode !== 'parallel') return false;
  if (String(fm.verify_mode || '').toLowerCase() === 'parallel') return true;
  return riskOfTask(fm, spec) !== 'high';
}

function resolveInVerifyTransition(fm, spec, requestedStatus, actorRole, opts) {
  let revSt = (fm.review_status || 'pending').toLowerCase();
  let tstSt = (fm.test_status || 'pending').toLowerCase();
  let handled = false;

  if (requestedStatus === 'review_pass' || (requestedStatus === 'in_test' && actorRole === 'reviewer')) {
    if (actorRole && !['reviewer', 'master'].includes(actorRole)) {
      throw makeError(`Vai '${actorRole}' (${opts.by}) không có quyền xác nhận review đạt.`, EXIT_PERM);
    }
    revSt = 'passed';
    handled = true;
  } else if (requestedStatus === 'test_pass' || (requestedStatus === 'verified' && actorRole === 'tester')) {
    if (actorRole && !['tester', 'master'].includes(actorRole)) {
      throw makeError(`Vai '${actorRole}' (${opts.by}) không có quyền xác nhận test đạt.`, EXIT_PERM);
    }
    tstSt = 'passed';
    handled = true;
  } else if (requestedStatus === 'reopened') {
    if (actorRole && !['reviewer', 'tester', 'master'].includes(actorRole)) {
      throw makeError(`Vai '${actorRole}' (${opts.by}) không có quyền mở lại việc.`, EXIT_PERM);
    }
    if (actorRole === 'reviewer') {
      revSt = 'failed';
      handled = true;
    } else if (actorRole === 'tester') {
      tstSt = 'failed';
      handled = true;
    } else {
      return {
        status: 'reopened',
        to: opts.to || fm.assignee || spec.master || 'master-01',
        review_status: 'pending',
        test_status: 'pending',
      };
    }
  } else if (requestedStatus === 'verified' && (!actorRole || actorRole === 'master')) {
    tstSt = 'passed';
    handled = true;
  }

  if (!handled) return null;

  if (revSt !== 'pending' && tstSt !== 'pending') {
    if (revSt === 'passed' && tstSt === 'passed') {
      return {
        status: 'verified',
        to: opts.to || spec.master || 'master-01',
        review_status: revSt,
        test_status: tstSt,
      };
    }
    return {
      status: 'reopened',
      to: opts.to || fm.assignee || spec.master || 'master-01',
      review_status: revSt,
      test_status: tstSt,
    };
  }
  return {
    status: 'in_verify',
    to: opts.to || 'none',
    review_status: revSt,
    test_status: tstSt,
  };
}

function transitionFile(workflowDir, fileArg, nextStatus, opts = {}) {
  const rel = normalizeWorkflowRel(fileArg);
  const abs = path.join(workflowDir, rel);
  if (!fs.existsSync(abs)) {
    throw makeError(`Không tìm thấy file: ${rel}`, EXIT_ARGS);
  }

  const kind = detectFileKind(rel);
  if (!kind) {
    throw makeError(`Không hỗ trợ transition cho loại file này: ${rel} (chỉ hỗ trợ tasks/, bugs/, questions/).`, EXIT_ARGS);
  }

  const content = readText(abs);
  const fm = frontmatter(content);
  const curStatus = (fm.status || '').trim();
  const featureDirName = rel.split('/')[0];
  const spec = frontmatter(readText(path.join(workflowDir, featureDirName, 'SPEC.md')));
  const taskFm = kind === 'bug' ? findTaskFrontmatter(workflowDir, featureDirName, fm.task) : {};

  let actorRole = '';
  if (opts.by) {
    actorRole = readAgentRole(workflowDir, opts.by);
    if (!actorRole) {
      throw makeError(`Không tìm thấy '${opts.by}' trong workflow/agents.txt.`, EXIT_PERM);
    }
  }

  // Xử lý Join Gate khi task đang ở in_verify
  if (kind === 'task' && curStatus === 'in_verify' && nextStatus !== 'blocked') {
    const joinRes = resolveInVerifyTransition(fm, spec, nextStatus, actorRole, opts);
    if (joinRes) {
      let updated = updateFrontmatter(content, joinRes);
      if (opts.note) updated = appendNote(updated, kind, opts.note, opts.bug);
      writeTextAtomic(abs, updated);
      triggerWatchKick(workflowDir);
      return {
        file: rel,
        kind,
        fromStatus: curStatus,
        toStatus: joinRes.status,
        to: joinRes.to,
        by: opts.by || '',
        role: actorRole,
        reviewStatus: joinRes.review_status,
        testStatus: joinRes.test_status,
        preflight: null,
      };
    }
  }

  let effectiveStatus = nextStatus;
  if (
    kind === 'task' &&
    ['ready', 'in_progress', 'reopened'].includes(curStatus) &&
    (!actorRole || actorRole === 'coder' || actorRole === 'master') &&
    shouldUseParallelVerify(workflowDir, fm, spec, nextStatus)
  ) {
    effectiveStatus = 'in_verify';
  }

  const rule = VALID_TRANSITIONS[kind][effectiveStatus];
  if (!rule || !rule.from.includes(curStatus)) {
    throw makeError(`Không thể chuyển ${kind} '${rel}' từ '${curStatus || '-'}' sang '${nextStatus}'.`, EXIT_STATE);
  }

  const allowedRoles = typeof rule.roles === 'function' ? rule.roles({ fm, spec }) : rule.roles;
  if (actorRole && !allowedRoles.includes(actorRole)) {
    throw makeError(`Vai '${actorRole}' (${opts.by}) không có quyền chuyển ${kind} sang '${effectiveStatus}'.`, EXIT_PERM);
  }

  if (rule.validate) {
    rule.validate({ fm, spec, actorRole });
  }

  let updated = content;

  if (kind === 'question' && effectiveStatus === 'answered') {
    const hasExistingSource = /^[-*> ]*[*_]*(?:Nguồn|NGUỒN|nguồn)[*_]*\s*:/m.test(content);
    if (!opts.source && !hasExistingSource) {
      throw makeError(`Chuyển câu hỏi '${rel}' sang answered bắt buộc có --source "<nguồn>" hoặc dòng "Nguồn:" trong file.`, EXIT_ARGS);
    }
    if (opts.source) {
      updated = insertQuestionSource(updated, opts.source);
    }
  }

  let preflightResult = null;
  if (kind === 'task' && ['in_review', 'in_test', 'in_verify'].includes(effectiveStatus) && !opts.noPreflight) {
    const mode = (readProjectConf(workflowDir, 'PREFLIGHT_MODE') || 'block').toLowerCase();
    if (mode !== 'off') {
      preflightResult = runPreflight(workflowDir, rel);
      if (!preflightResult.ok && mode === 'block') {
        throw makeError(
          `Preflight chặn chuyển '${rel}' sang '${effectiveStatus}' (${preflightResult.blocks.length} lỗi).`,
          EXIT_STATE,
          { preflight: preflightResult }
        );
      }
    }
  }

  const fmUpdates = {};
  if (rule.keepStatusAndTo) {
    if (effectiveStatus === 'suite_ready') fmUpdates.suite_status = 'ready';
  } else {
    const nextTo = opts.to || rule.nextTo({ fm, spec, taskFm, actorRole });
    fmUpdates.status = effectiveStatus;
    fmUpdates.to = nextTo;
    if (effectiveStatus === 'in_verify') {
      fmUpdates.review_status = 'pending';
      fmUpdates.test_status = 'pending';
    }
    if (
      kind === 'task' &&
      effectiveStatus === 'ready' &&
      readProjectConf(workflowDir, 'TEST_FIRST') === '1' &&
      spec.lane !== 'quick' &&
      fm.tester &&
      fm.tester !== (spec.master || 'master-01') &&
      fm.suite_status !== 'ready'
    ) {
      fmUpdates.suite_status = 'pending';
    }
  }
  if (kind === 'question' && effectiveStatus === 'answered' && fm.kind === 'clarify') {
    const curHops = Number(fm.hops) || 0;
    fmUpdates.hops = String(curHops + 1);
  }

  updated = updateFrontmatter(updated, fmUpdates);
  if (opts.note) {
    updated = appendNote(updated, kind, opts.note, opts.bug);
  }

  writeTextAtomic(abs, updated);
  triggerWatchKick(workflowDir);

  return {
    file: rel,
    kind,
    fromStatus: curStatus,
    toStatus: fmUpdates.status || curStatus,
    to: fmUpdates.to || fm.to || 'none',
    by: opts.by || '',
    role: actorRole,
    suiteStatus: fmUpdates.suite_status || fm.suite_status || '',
    preflight: preflightResult,
  };
}

function isQuestionClosed(featureDir, qId) {
  const qDir = path.join(featureDir, 'questions');
  if (!fs.existsSync(qDir)) return false;
  for (const name of fs.readdirSync(qDir).filter(n => n.endsWith('.md'))) {
    if (name === `${qId}.md` || name.startsWith(`${qId}-`)) {
      const qfm = frontmatter(readText(path.join(qDir, name)));
      return qfm.status === 'closed';
    }
  }
  return false;
}

function autoUnblockTasks(workflowDir) {
  if (!fs.existsSync(workflowDir)) return [];
  const defaultSequential = readProjectConf(workflowDir, 'TASK_MODE').toLowerCase() === 'sequential';
  const testFirst = readProjectConf(workflowDir, 'TEST_FIRST') === '1';
  const unlocked = [];

  for (const dir of fs.readdirSync(workflowDir).filter(n => /^F-\d+/.test(n)).sort()) {
    const featureDir = path.join(workflowDir, dir);
    let stat;
    try { stat = fs.statSync(featureDir); } catch { continue; }
    if (!stat.isDirectory()) continue;

    const spec = frontmatter(readText(path.join(featureDir, 'SPEC.md')));
    if (['draft', 'done'].includes((spec.status || '').toLowerCase())) continue;
    const isSequential = spec.mode ? spec.mode.toLowerCase() === 'sequential' : defaultSequential;
    if (isSequential) continue;

    const tasksDir = path.join(featureDir, 'tasks');
    if (!fs.existsSync(tasksDir)) continue;

    const taskRecords = [];
    const statusMap = new Map();
    for (const f of fs.readdirSync(tasksDir).filter(n => n.endsWith('.md')).sort()) {
      const full = path.join(tasksDir, f);
      const content = readText(full);
      const fm = frontmatter(content);
      const tid = fm.id || f.slice(0, -3);
      statusMap.set(tid, (fm.status || '').trim());
      taskRecords.push({ file: f, rel: `${dir}/tasks/${f}`, full, content, fm, tid });
    }

    for (const rec of taskRecords) {
      if (rec.fm.status !== 'blocked' || (rec.fm.to || 'none') !== 'none' || !rec.fm.assignee) continue;
      const deps = parseList(rec.fm.depends_on);
      if (!deps.length) continue;

      const depsDone = deps.every(d => ['verified', 'done'].includes(statusMap.get(d)));
      if (!depsDone) continue;

      const blockedBy = parseList(rec.fm.blocked_by);
      const blockersClear = blockedBy.every(b => {
        if (/^T-/.test(b)) return ['verified', 'done'].includes(statusMap.get(b));
        if (/^D-/.test(b)) return isQuestionClosed(featureDir, b);
        return false;
      });
      if (!blockersClear) continue;

      const remaining = blockedBy.filter(b => !/^T-/.test(b));
      const updates = {
        status: 'ready',
        to: rec.fm.assignee,
        blocked_by: remaining.length ? `[${remaining.join(', ')}]` : '[]',
      };
      if (
        testFirst &&
        spec.lane !== 'quick' &&
        rec.fm.tester &&
        rec.fm.tester !== (spec.master || 'master-01') &&
        rec.fm.suite_status !== 'ready'
      ) {
        updates.suite_status = 'pending';
      }
      const nextContent = updateFrontmatter(rec.content, updates);
      writeTextAtomic(rec.full, nextContent);
      unlocked.push({ file: rec.rel, id: rec.tid, to: rec.fm.assignee });
    }
  }

  if (unlocked.length) triggerWatchKick(workflowDir);
  return unlocked;
}

function parseTransitionArgs(argv) {
  const opts = {
    file: '',
    nextStatus: '',
    by: '',
    to: '',
    bug: '',
    source: '',
    note: '',
    noPreflight: false,
    json: false,
  };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--by') opts.by = argv[++i] ?? failArg('--by thiếu ID agent.');
    else if (a === '--to') opts.to = argv[++i] ?? failArg('--to thiếu đích.');
    else if (a === '--bug') opts.bug = argv[++i] ?? failArg('--bug thiếu mã lỗi.');
    else if (a === '--source') opts.source = argv[++i] ?? failArg('--source thiếu nguồn.');
    else if (a === '--note') opts.note = argv[++i] ?? failArg('--note thiếu nội dung.');
    else if (a === '--no-preflight') opts.noPreflight = true;
    else if (a === '--json') opts.json = true;
    else if (a.startsWith('-')) failArg(`Tham số không hiểu: ${a}`);
    else pos.push(a);
  }
  opts.file = pos[0] || '';
  opts.nextStatus = pos[1] || '';
  if (pos.length > 2) failArg(`Dư tham số: ${pos.slice(2).join(' ')}`);
  if (!opts.file || !opts.nextStatus) {
    failArg('Cách dùng: sh workflow/agent.sh transition <file> <next_status> [--by <ID>] [--to <ID>] [--bug <B-xx>] [--source <nguồn>] [--note "<ghi chú>"] [--no-preflight] [--json]');
  }
  return opts;
}

function failArg(msg) {
  throw makeError(msg, EXIT_ARGS);
}

function runTransitionCli(argv, workflowDir = path.resolve(__dirname)) {
  if (argv.includes('--auto-unblock')) {
    const asJson = argv.includes('--json');
    for (const a of argv) {
      if (a !== '--auto-unblock' && a !== '--json') {
        console.error(`[transition.js] Tham số không hiểu: ${a}`);
        process.exit(EXIT_ARGS);
      }
    }
    const unlocked = autoUnblockTasks(workflowDir);
    if (asJson) console.log(JSON.stringify({ unlocked }, null, 2));
    else if (unlocked.length) {
      for (const u of unlocked) console.log(`Đã tự mở khoá ${u.file} -> ready (to: ${u.to})`);
    } else {
      console.log('Không có việc nào đủ điều kiện mở khoá.');
    }
    process.exitCode = EXIT_OK;
    return;
  }
  let opts;
  try {
    opts = parseTransitionArgs(argv);
    const res = transitionFile(workflowDir, opts.file, opts.nextStatus, opts);
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Đã chuyển ${res.file}: ${res.fromStatus} -> ${res.toStatus} (to: ${res.to})`);
      if (res.preflight && !res.preflight.skipped) {
        if (!res.preflight.ok || res.preflight.warns.length) {
          console.log(formatPreflightText(res.preflight));
        }
      }
    }
    process.exitCode = EXIT_OK;
  } catch (err) {
    const code = err && Number.isInteger(err.exitCode) ? err.exitCode : EXIT_ARGS;
    if (opts && opts.json) {
      console.log(JSON.stringify({
        error: err.message,
        code,
        preflight: err.preflight || null,
      }, null, 2));
    } else {
      console.error(`[transition.js] Lỗi: ${err.message}`);
      if (err.preflight) console.error(formatPreflightText(err.preflight));
    }
    process.exit(code);
  }
}

if (require.main === module) {
  runTransitionCli(process.argv.slice(2), __dirname);
}

module.exports = {
  transitionFile,
  autoUnblockTasks,
  updateFrontmatter,
  VALID_TRANSITIONS,
  runTransitionCli,
};
