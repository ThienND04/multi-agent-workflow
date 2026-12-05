#!/usr/bin/env node
// learn.js: tổng hợp vòng học từ workflow/F-*/bugs/*.md (không tốn token LLM).
// Phát hiện mẫu lỗi lặp, lỗi kind: acceptance chưa đưa vào lens và kiểm tra trần 10 dòng lens/unit.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LENS_CAP = 10;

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

function inferUnitFromTask(featureDir, taskId) {
  if (!taskId) return '';
  const taskPath = path.join(featureDir, 'tasks', `${taskId}.md`);
  const content = readText(taskPath);
  if (!content) return '';
  const m = content.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?Unit(?:\*\*)?\s*:\s*([^\n]+)/i);
  if (!m) return '';
  const first = m[1].split(',')[0].replace(/[`*]/g, '').trim();
  return first.split(/\s+/)[0] || '';
}

function normalizePattern(rawPattern, title) {
  if (rawPattern && rawPattern.trim()) return rawPattern.trim().toLowerCase();
  const norm = String(title || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return norm || '(không tiêu đề)';
}

function readStackLenses(workflowDir) {
  const stackDir = path.join(workflowDir, 'stack');
  const out = {};
  if (!fs.existsSync(stackDir)) return out;
  for (const name of fs.readdirSync(stackDir).sort()) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    const unit = name.slice(0, -3);
    const lines = readText(path.join(stackDir, name)).split(/\r?\n/);
    const coveredRefs = new Set();
    let count = 0;
    for (const line of lines) {
      const refs = [...line.matchAll(/\b(F-\d+)\s+(B-\d+[\w-]*)\b/g)];
      if (refs.length) {
        count++;
        for (const r of refs) coveredRefs.add(`${r[1]} ${r[2]}`);
      }
    }
    out[unit] = { count, cap: LENS_CAP, atCap: count >= LENS_CAP, coveredRefs };
  }
  return out;
}

function analyzeLearning(workflowDir, opts = {}) {
  const filterUnit = opts.unit ? String(opts.unit).trim() : '';
  const stackLenses = readStackLenses(workflowDir);
  const bugs = [];

  if (fs.existsSync(workflowDir)) {
    for (const dir of fs.readdirSync(workflowDir).filter(n => /^F-\d+/.test(n)).sort()) {
      const featureDir = path.join(workflowDir, dir);
      const bugsDir = path.join(featureDir, 'bugs');
      if (!fs.existsSync(bugsDir)) continue;
      const fMatch = dir.match(/^(F-\d+)/);
      const feature = fMatch ? fMatch[1] : dir;

      for (const f of fs.readdirSync(bugsDir).filter(n => n.endsWith('.md')).sort()) {
        const content = readText(path.join(bugsDir, f));
        const fm = frontmatter(content);
        const bugId = fm.id || f.slice(0, -3);
        const unit = (fm.unit || '').trim() || inferUnitFromTask(featureDir, fm.task) || 'chung';
        if (filterUnit && unit !== filterUnit) continue;

        const kind = (fm.kind || 'bug').trim() || 'bug';
        const missedAt = (fm.missed_at || '').trim();
        const pattern = normalizePattern(fm.pattern, fm.title);
        const ref = `${feature} ${bugId}`;
        const lensInfo = stackLenses[unit];
        const covered = Boolean(lensInfo && lensInfo.coveredRefs.has(ref));

        bugs.push({
          ref,
          feature,
          id: bugId,
          title: fm.title || '',
          task: fm.task || '',
          unit,
          kind,
          missedAt,
          status: fm.status || '',
          pattern,
          covered,
        });
      }
    }
  }

  const byKind = {};
  const byMissedAt = { spec: 0, review: 0, test: 0, other: 0 };
  const byUnit = {};
  const patternMap = new Map();

  for (const b of bugs) {
    byKind[b.kind] = (byKind[b.kind] || 0) + 1;
    if (b.missedAt === 'spec' || b.missedAt === 'review' || b.missedAt === 'test') {
      byMissedAt[b.missedAt]++;
    } else if (b.missedAt) {
      byMissedAt.other++;
    }
    if (!byUnit[b.unit]) byUnit[b.unit] = { total: 0, acceptance: 0, uncoveredAcceptance: 0 };
    byUnit[b.unit].total++;
    if (b.kind === 'acceptance') {
      byUnit[b.unit].acceptance++;
      if (!b.covered) byUnit[b.unit].uncoveredAcceptance++;
    }

    const pKey = `${b.unit}::${b.pattern}`;
    if (!patternMap.has(pKey)) {
      patternMap.set(pKey, { unit: b.unit, pattern: b.pattern, count: 0, refs: [], uncoveredRefs: [] });
    }
    const pEntry = patternMap.get(pKey);
    pEntry.count++;
    pEntry.refs.push(b.ref);
    if (!b.covered) pEntry.uncoveredRefs.push(b.ref);
  }

  const repeatedPatterns = [...patternMap.values()]
    .filter(p => p.count >= 2)
    .sort((a, b) => b.count - a.count || a.unit.localeCompare(b.unit));

  const repeatedSet = new Set(repeatedPatterns.map(p => `${p.unit}::${p.pattern}`));
  const candidates = bugs.filter(b => !b.covered && (b.kind === 'acceptance' || repeatedSet.has(`${b.unit}::${b.pattern}`)));

  const lensCounts = {};
  for (const unit of new Set([...Object.keys(stackLenses), ...Object.keys(byUnit)])) {
    if (filterUnit && unit !== filterUnit) continue;
    const info = stackLenses[unit] || { count: 0, cap: LENS_CAP, atCap: false };
    lensCounts[unit] = { count: info.count, cap: info.cap, atCap: info.atCap };
  }

  return {
    totalBugs: bugs.length,
    byKind,
    byMissedAt,
    byUnit,
    repeatedPatterns,
    candidates,
    lensCounts,
  };
}

function formatLearnPropose(report, unit) {
  const target = unit || Object.keys(report.byUnit)[0] || '';
  if (!target) return 'Chưa có dữ liệu lỗi nào để đề xuất lens.';
  const lc = report.lensCounts[target] || { count: 0, cap: LENS_CAP, atCap: false };
  const cands = report.candidates.filter(c => c.unit === target);
  const reps = report.repeatedPatterns.filter(r => r.unit === target);

  const lines = [`=== Đề xuất vòng học lens cho unit '${target}' (hiện ${lc.count}/${lc.cap} dòng lens nghiệm thu) ===`];
  if (lc.atCap) lines.push(`! Unit '${target}' đã chạm trần ${lc.cap} dòng: cần gộp hoặc bỏ dòng cũ khi thêm dòng mới.`);
  if (!cands.length && !reps.length) {
    lines.push('Không có ứng viên mới (mọi lỗi acceptance/lặp đều đã có trong lens).');
    return lines.join('\n');
  }
  if (reps.length) {
    lines.push('Mẫu lặp >= 2 lần:');
    for (const r of reps.slice(0, 6)) {
      lines.push(`- [${r.count}x] ${r.pattern} (${r.refs.join(', ')})`);
    }
  }
  if (cands.length) {
    lines.push('Lỗi chưa đưa vào lens:');
    for (const c of cands.slice(0, 12)) {
      lines.push(`- ${c.ref} [${c.kind}${c.missedAt ? `/${c.missedAt}` : ''}]: ${c.title || c.pattern}`);
    }
  }
  lines.push('Gợi ý bước 12: Master chọn tối đa 0-2 dòng lens súc tích (nguồn `F-NNN B-xx`) trình Đại ca duyệt.');
  return lines.slice(0, 24).join('\n');
}

function formatLearnLint(report) {
  const lines = [];
  for (const [unit, stat] of Object.entries(report.byUnit).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (stat.uncoveredAcceptance >= 2) {
      const refs = report.candidates.filter(c => c.unit === unit && c.kind === 'acceptance').map(c => c.ref).slice(0, 4).join(', ');
      lines.push(`~ learn (${unit}): có ${stat.uncoveredAcceptance} lỗi acceptance chưa đưa vào lens (${refs}); xem bằng: sh workflow/agent.sh learn --propose ${unit}`);
    }
  }
  for (const [unit, lc] of Object.entries(report.lensCounts).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (lc.atCap) {
      lines.push(`~ learn (${unit}): đã chạm trần ${lc.count}/${lc.cap} dòng lens nghiệm thu, cần gộp/bỏ bớt khi thêm mới`);
    }
  }
  return lines.join('\n');
}

function formatLearnText(report) {
  const lines = [
    `Tổng lỗi đã quét: ${report.totalBugs}`,
    `Theo loại: ${Object.entries(report.byKind).map(([k, v]) => `${k}=${v}`).join(', ') || '(không)'}`,
    `Lọt lưới (missed_at): spec=${report.byMissedAt.spec}, review=${report.byMissedAt.review}, test=${report.byMissedAt.test}`,
  ];
  const units = Object.keys(report.lensCounts).sort();
  if (units.length) {
    lines.push('Theo unit:');
    for (const u of units) {
      const s = report.byUnit[u] || { total: 0, acceptance: 0, uncoveredAcceptance: 0 };
      const lc = report.lensCounts[u];
      lines.push(`- ${u}: ${s.total} lỗi (${s.acceptance} acceptance, ${s.uncoveredAcceptance} chưa vào lens), lens ${lc.count}/${lc.cap}${lc.atCap ? ' [ĐỦ TRẦN]' : ''}`);
    }
  }
  if (report.repeatedPatterns.length) {
    lines.push('Mẫu lặp >= 2 lần:');
    for (const r of report.repeatedPatterns.slice(0, 8)) {
      lines.push(`- [${r.unit}] ${r.pattern}: ${r.count} lần (${r.refs.join(', ')})`);
    }
  }
  return lines.join('\n');
}

function runLearnCli(argv, workflowDir = path.resolve(__dirname)) {
  let asJson = false;
  let asLint = false;
  let proposeUnit = '';
  let filterUnit = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') asJson = true;
    else if (a === '--lint') asLint = true;
    else if (a === '--propose') {
      proposeUnit = argv[++i] || '';
      if (!proposeUnit) { console.error('[learn.js] --propose cần <unit>.'); process.exit(1); }
    } else if (a === '--unit') {
      filterUnit = argv[++i] || '';
      if (!filterUnit) { console.error('[learn.js] --unit cần <unit>.'); process.exit(1); }
    } else {
      console.error(`[learn.js] Tham số không hiểu: ${a}`);
      process.exit(1);
    }
  }
  const report = analyzeLearning(workflowDir, { unit: filterUnit || proposeUnit });
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (asLint) {
    const out = formatLearnLint(report);
    if (out) console.log(out);
  } else if (proposeUnit) {
    console.log(formatLearnPropose(report, proposeUnit));
  } else {
    console.log(formatLearnText(report));
  }
}

if (require.main === module) {
  runLearnCli(process.argv.slice(2), __dirname);
}

module.exports = { analyzeLearning, formatLearnText, formatLearnPropose, formatLearnLint, runLearnCli };
