#!/usr/bin/env node
// metrics.js: tổng hợp chi phí token/USD, tỉ lệ pass lần 1 (FPY), lượt hỏng và thời gian chờ theo vai từ
// workflow/.run/metrics.jsonl, workflow/.run/transitions.jsonl và các file F-*/. Không dùng thư viện ngoài.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DAYS = 7;

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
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

function readJsonlSafe(filePath) {
  const rows = [];
  for (const line of readText(filePath).split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj === 'object') rows.push(obj);
    } catch {}
  }
  return rows;
}

function readJsonlPair(runDir, baseName) {
  return [...readJsonlSafe(path.join(runDir, `${baseName}.1`)), ...readJsonlSafe(path.join(runDir, baseName))];
}

function readAgentRoles(workflowDir) {
  const roles = new Map([['owner', 'owner']]);
  for (const raw of readText(path.join(workflowDir, 'agents.txt')).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s+(\S+)\s+(\S+)/);
    if (m) roles.set(m[1], m[2]);
  }
  return roles;
}

function readTaskReopenCounters(runDir) {
  const map = new Map();
  for (const line of readText(path.join(runDir, 'counters.tsv')).split(/\r?\n/)) {
    const p = line.split('|');
    if (p.length >= 3 && p[1] === 'task_reopen') {
      const n = Number(p[2]);
      if (Number.isFinite(n)) map.set(p[0], n);
    }
  }
  return map;
}

function emptyBucket() {
  return {
    turns: 0,
    failedTurns: 0,
    rotations: 0,
    durationSec: 0,
    stepsCount: 0,
    inTokens: 0,
    outTokens: 0,
    cacheRead: 0,
    cacheWrite: 0,
    hasTokens: false,
    costUsd: 0,
    hasCost: false,
  };
}

function addMetricToBucket(b, r) {
  b.turns++;
  if (r.reason && r.reason !== 'ok') b.failedTurns++;
  if (r.rotateReason) b.rotations++;
  if (typeof r.durationSec === 'number') b.durationSec += r.durationSec;
  if (typeof r.stepsCount === 'number') b.stepsCount += r.stepsCount;
  for (const k of ['inTokens', 'outTokens', 'cacheRead', 'cacheWrite']) {
    if (typeof r[k] === 'number') {
      b[k] += r[k];
      b.hasTokens = true;
    }
  }
  if (typeof r.costUsd === 'number') {
    b.costUsd += r.costUsd;
    b.hasCost = true;
  }
}

function finalizeBucket(b) {
  const denom = b.cacheRead + b.inTokens;
  return {
    turns: b.turns,
    failedTurns: b.failedTurns,
    failureRatePct: b.turns ? Math.round((b.failedTurns * 1000) / b.turns) / 10 : 0,
    rotations: b.rotations,
    durationSec: b.durationSec,
    stepsCount: b.stepsCount,
    inTokens: b.hasTokens ? b.inTokens : null,
    outTokens: b.hasTokens ? b.outTokens : null,
    cacheRead: b.hasTokens ? b.cacheRead : null,
    cacheWrite: b.hasTokens ? b.cacheWrite : null,
    cacheHitPct: b.hasTokens && denom > 0 ? Math.round((b.cacheRead * 1000) / denom) / 10 : null,
    costUsd: b.hasCost ? Math.round(b.costUsd * 10000) / 10000 : null,
  };
}

function featureDirsOf(workflowDir) {
  const out = [];
  for (const base of [workflowDir, path.join(workflowDir, 'archive')]) {
    if (!fs.existsSync(base)) continue;
    for (const name of fs.readdirSync(base).filter(n => /^F-\d+/.test(n)).sort()) {
      const full = path.join(base, name);
      try {
        if (fs.statSync(full).isDirectory()) out.push({ name, full });
      } catch {}
    }
  }
  return out;
}

function computeQuality(workflowDir, runDir, filterFeature) {
  const reopenMap = readTaskReopenCounters(runDir);
  let totalTasks = 0;
  let passedFirst = 0;
  let acceptanceCount = 0;
  const byMissedAt = { spec: 0, review: 0, test: 0, other: 0 };

  for (const { name: dir, full: featureDir } of featureDirsOf(workflowDir)) {
    const fMatch = dir.match(/^(F-\d+)/);
    const feature = fMatch ? fMatch[1] : dir;
    if (filterFeature && feature !== filterFeature) continue;

    const tasksDir = path.join(featureDir, 'tasks');
    if (fs.existsSync(tasksDir)) {
      for (const f of fs.readdirSync(tasksDir).filter(n => n.endsWith('.md')).sort()) {
        const fm = frontmatter(readText(path.join(tasksDir, f)));
        if (fm.status === 'verified' || fm.status === 'done') {
          totalTasks++;
          const rel = `${dir}/tasks/${f}`;
          const reopens = Math.max(Number(fm.reopen_count) || 0, reopenMap.get(rel) || 0);
          if (reopens === 0) passedFirst++;
        }
      }
    }

    const bugsDir = path.join(featureDir, 'bugs');
    if (fs.existsSync(bugsDir)) {
      for (const f of fs.readdirSync(bugsDir).filter(n => n.endsWith('.md')).sort()) {
        const fm = frontmatter(readText(path.join(bugsDir, f)));
        if (fm.kind === 'acceptance') {
          acceptanceCount++;
          if (fm.missed_at === 'spec' || fm.missed_at === 'review' || fm.missed_at === 'test') {
            byMissedAt[fm.missed_at]++;
          } else if (fm.missed_at) {
            byMissedAt.other++;
          }
        }
      }
    }
  }

  return {
    fpy: {
      passedFirst,
      total: totalTasks,
      pct: totalTasks ? Math.round((passedFirst * 1000) / totalTasks) / 10 : null,
    },
    acceptance: { total: acceptanceCount, byMissedAt },
  };
}

function computeMetrics(workflowDir, opts = {}) {
  const runDir = path.join(workflowDir, '.run');
  const days = typeof opts.days === 'number' ? opts.days : DEFAULT_DAYS;
  const filterFeature = opts.feature ? String(opts.feature).trim() : '';
  const nowSec = typeof opts.nowSec === 'number' ? opts.nowSec : Math.floor(Date.now() / 1000);
  const cutoff = days > 0 ? nowSec - days * 86400 : 0;

  const rawMetrics = readJsonlPair(runDir, 'metrics.jsonl').filter(r => {
    if (cutoff && (typeof r.ts !== 'number' || r.ts < cutoff)) return false;
    if (filterFeature && r.feature !== filterFeature) return false;
    return true;
  });

  const totalsB = emptyBucket();
  const byAgentB = new Map();
  const byFeatureB = new Map();
  for (const r of rawMetrics) {
    addMetricToBucket(totalsB, r);
    const aid = r.agent || '(khác)';
    if (!byAgentB.has(aid)) byAgentB.set(aid, emptyBucket());
    addMetricToBucket(byAgentB.get(aid), r);
    if (r.feature) {
      if (!byFeatureB.has(r.feature)) byFeatureB.set(r.feature, emptyBucket());
      addMetricToBucket(byFeatureB.get(r.feature), r);
    }
  }

  const byAgent = {};
  for (const [k, b] of [...byAgentB.entries()].sort((a, b) => b[1].turns - a[1].turns)) byAgent[k] = finalizeBucket(b);
  const byFeature = {};
  for (const [k, b] of [...byFeatureB.entries()].sort((a, b) => b[1].turns - a[1].turns)) byFeature[k] = finalizeBucket(b);

  const roles = readAgentRoles(workflowDir);
  const rawTransitions = readJsonlPair(runDir, 'transitions.jsonl').filter(r => {
    if (cutoff && (typeof r.ts !== 'number' || r.ts < cutoff)) return false;
    if (filterFeature && r.feature !== filterFeature) return false;
    return true;
  });

  const waitMap = new Map();
  for (const tr of rawTransitions) {
    const holder = tr.fromTo || '';
    if (!holder || holder === 'none') continue;
    const role = roles.get(holder) || (holder === 'owner' ? 'owner' : 'other');
    const sec = typeof tr.waitSec === 'number' && tr.waitSec >= 0 ? tr.waitSec : 0;
    if (!waitMap.has(role)) waitMap.set(role, { totalWaitSec: 0, count: 0 });
    const w = waitMap.get(role);
    w.totalWaitSec += sec;
    w.count++;
  }

  const waitByRole = {};
  let bottleneck = null;
  for (const [role, w] of [...waitMap.entries()].sort((a, b) => b[1].totalWaitSec - a[1].totalWaitSec)) {
    const avgWaitSec = w.count ? Math.round(w.totalWaitSec / w.count) : 0;
    waitByRole[role] = { totalWaitSec: w.totalWaitSec, count: w.count, avgWaitSec };
    if (!bottleneck) bottleneck = { role, ...waitByRole[role] };
  }

  return {
    days,
    feature: filterFeature || null,
    totals: finalizeBucket(totalsB),
    byAgent,
    byFeature,
    quality: computeQuality(workflowDir, runDir, filterFeature),
    waitByRole,
    bottleneck,
  };
}

function fmtDur(sec) {
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  return `${(sec / 3600).toFixed(1)}h`;
}

function fmtTok(n) {
  if (typeof n !== 'number') return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function formatMetricsShort(r) {
  const t = r.totals;
  const scope = `${r.days > 0 ? `${r.days} ngày` : 'toàn bộ'}${r.feature ? ` (${r.feature})` : ''}`;
  const costStr = t.costUsd !== null ? `$${t.costUsd.toFixed(2)}` : '—';
  const tokStr = t.inTokens !== null ? `in=${fmtTok(t.inTokens)} out=${fmtTok(t.outTokens)} cache=${t.cacheHitPct !== null ? `${t.cacheHitPct}%` : '—'}` : 'token=—';
  const fpy = r.quality.fpy;
  const fpyStr = fpy.total ? `${fpy.pct}% (${fpy.passedFirst}/${fpy.total})` : '—';
  const acc = r.quality.acceptance;
  const bnStr = r.bottleneck ? `${r.bottleneck.role} (TB ${fmtDur(r.bottleneck.avgWaitSec)}, tổng ${fmtDur(r.bottleneck.totalWaitSec)})` : '—';

  const lines = [
    `Hiệu năng đội (${scope}):`,
    `• Lượt chạy: ${t.turns} (hỏng ${t.failedTurns} = ${t.failureRatePct}%, xoay phiên ${t.rotations})`,
    `• Chi phí: ${costStr} | ${tokStr}`,
    `• Chất lượng: FPY ${fpyStr} | Lọt nghiệm thu: ${acc.total} (spec=${acc.byMissedAt.spec}, rev=${acc.byMissedAt.review}, test=${acc.byMissedAt.test})`,
    `• Nút cổ chai chờ: ${bnStr}`,
  ];
  const topAgents = Object.entries(r.byAgent).slice(0, 4);
  for (const [aid, a] of topAgents) {
    const ac = a.costUsd !== null ? `$${a.costUsd.toFixed(2)}` : `${a.stepsCount} bước`;
    lines.push(`  - ${aid}: ${a.turns} lượt, lỗi ${a.failedTurns}, ${fmtDur(a.durationSec)}, ${ac}`);
  }
  return lines.slice(0, 14).join('\n');
}

function formatMetricsText(r) {
  const lines = [formatMetricsShort(r)];
  const feats = Object.entries(r.byFeature);
  if (feats.length) {
    lines.push('Theo tính năng:');
    for (const [f, b] of feats.slice(0, 8)) {
      lines.push(`- ${f}: ${b.turns} lượt, lỗi ${b.failedTurns}, ${fmtDur(b.durationSec)}, cost=${b.costUsd !== null ? `$${b.costUsd.toFixed(2)}` : '—'}`);
    }
  }
  const waits = Object.entries(r.waitByRole);
  if (waits.length) {
    lines.push('Thời gian chờ theo vai:');
    for (const [role, w] of waits) {
      lines.push(`- ${role}: ${w.count} lần chuyển, TB ${fmtDur(w.avgWaitSec)}, tổng ${fmtDur(w.totalWaitSec)}`);
    }
  }
  return lines.join('\n');
}

function runMetricsCli(argv, workflowDir = path.resolve(__dirname)) {
  let days = DEFAULT_DAYS;
  let feature = '';
  let asJson = false;
  let asShort = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') asJson = true;
    else if (a === '--short') asShort = true;
    else if (a === '--days') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 0) { console.error('[metrics.js] --days phải là số nguyên >= 0.'); process.exit(1); }
      days = n;
    } else if (a === '--feature') {
      feature = argv[++i] || '';
      if (!feature) { console.error('[metrics.js] --feature cần mã tính năng.'); process.exit(1); }
    } else {
      console.error(`[metrics.js] Tham số không hiểu: ${a}`);
      process.exit(1);
    }
  }
  const report = computeMetrics(workflowDir, { days, feature });
  if (asJson) console.log(JSON.stringify(report, null, 2));
  else if (asShort) console.log(formatMetricsShort(report));
  else console.log(formatMetricsText(report));
}

if (require.main === module) {
  runMetricsCli(process.argv.slice(2), __dirname);
}

module.exports = { computeMetrics, formatMetricsText, formatMetricsShort, runMetricsCli };
