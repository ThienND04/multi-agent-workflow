#!/usr/bin/env node
// Trình chạy bộ script kiểm thử API (suite) cho unit web-service. Không thư viện ngoài, Node >= 20.
// Vì sao: kiểm thật bằng curl gõ tay phải làm lại từ đầu mỗi lần (Coder, Tester, mỗi lượt mở lại việc), tốn
// thời gian và token. Ca kiểm viết một lần thành file, lần sau chỉ chạy lại và đọc dòng tổng kết.
//
// Agent không gọi file này trực tiếp mà qua: sh workflow/run.sh suite <worktree> <unit> [F-NNN] [lọc]
// run.sh truyền --root, --unit, --port (SLOT_PORT của worktree). Đặc tả, cách viết ca: workflow/suites/README.md.
//
// Nguồn ca:
//   workflow/suites/<unit>/**/*.mjs                bộ chung (hồi quy), Master gộp vào khi giao hàng
//   workflow/F-NNN-…/suite/<unit>/**/*.mjs          ca của tính năng đang làm; ca trùng `code` thay ca của bộ chung
// File hay thư mục bắt đầu bằng `_` không phải file ca (`_client.mjs`: cách xác thực của unit).
//
// Mã thoát: 0 đạt hết, 1 có ca trượt hay lỗi dựng dữ liệu, 2 lỗi cấu hình (không có ca, server chưa chạy…).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const EXIT_PASSED = 0;
const EXIT_FAILED = 1;
const EXIT_CONFIG = 2;
const REQUEST_TIMEOUT_MS = 30_000;
const RAW_PREVIEW_CHARS = 300;
const RUN_ID_LENGTH = 5;
const FEATURE_RE = /^F-\d+$/;
const CLIENT_FILE = '_client.mjs';
const HOST = '127.0.0.1';

class ConfigError extends Error {}
/** Dựng dữ liệu cho ca thất bại: kết quả ca không nói gì về tính năng. */
class SetupError extends Error {}
class SkipCase extends Error {}
class CheckError extends Error {}

// ---------------------------------------------------------------------------------------------- tham số

/** @returns {{ root: string, unit: string, port: number, feature: string, filter: string }} */
function parseArgs(argv) {
  const options = { root: '', unit: '', port: 0, feature: '', filter: '' };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new ConfigError(`thiếu giá trị cho ${flag}`);
    if (flag === '--root') options.root = value;
    else if (flag === '--unit') options.unit = value;
    else if (flag === '--port') options.port = Number(value);
    else if (flag === '--feature') options.feature = value;
    else if (flag === '--filter') options.filter = value.toLowerCase();
    else throw new ConfigError(`cờ lạ: ${flag}`);
  }
  if (!options.root || !options.unit) throw new ConfigError('cần --root và --unit');
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
    throw new ConfigError(`cổng không hợp lệ: ${options.port}`);
  }
  if (options.feature && !FEATURE_RE.test(options.feature)) throw new ConfigError(`mã tính năng sai: ${options.feature}`);
  return options;
}

// ---------------------------------------------------------------------------------------------- tìm ca

/** Mọi file .mjs dưới dir, bỏ file và thư mục bắt đầu bằng `_`; thứ tự ổn định để kết quả lặp lại được. */
function listCaseFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('_')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listCaseFiles(full));
    else if (entry.name.endsWith('.mjs')) files.push(full);
  }
  return files;
}

/** Thư mục ca của tính năng: workflow/F-NNN-…/suite/<unit>. */
function featureSuiteDir(workflowDir, feature, unit) {
  const name = fs.readdirSync(workflowDir).find(n => n === feature || n.startsWith(`${feature}-`));
  if (!name) throw new ConfigError(`không có thư mục tính năng ${feature} trong workflow/`);
  return path.join(workflowDir, name, 'suite', unit);
}

function validateCase(item, file) {
  const isValid = item && typeof item.code === 'string' && item.code &&
    typeof item.title === 'string' && typeof item.run === 'function';
  if (!isValid) throw new ConfigError(`${file}: mỗi ca cần code (chuỗi), title (chuỗi), run (hàm)`);
}

/** Nạp ca của một nguồn; trùng code trong cùng nguồn là lỗi cấu hình (không biết giữ ca nào). */
async function loadCases(dir, source) {
  const cases = new Map();
  for (const file of listCaseFiles(dir)) {
    const module = await import(pathToFileURL(file).href);
    if (!Array.isArray(module.default)) throw new ConfigError(`${file}: cần export default một mảng ca`);
    const group = path.relative(dir, file).replace(/\.mjs$/, '');
    for (const item of module.default) {
      validateCase(item, file);
      if (cases.has(item.code)) throw new ConfigError(`${file}: trùng code ${item.code}`);
      cases.set(item.code, { ...item, group, source });
    }
  }
  return cases;
}

/** Ca của tính năng thay ca cùng code của bộ chung: luồng đổi thì ca cũ được viết lại ở tính năng. */
function mergeCases(shared, feature) {
  const merged = new Map(shared);
  for (const [code, item] of feature) merged.set(code, item);
  return [...merged.values()];
}

// ---------------------------------------------------------------------------------------------- HTTP

class Response {
  constructor(status, raw) {
    this.status = status;
    this.raw = raw;
    try {
      this.body = raw ? JSON.parse(raw) : null;
    } catch {
      this.body = null;
    }
  }

  get data() {
    return this.body && typeof this.body === 'object' ? this.body.data : undefined;
  }

  get isOk() {
    return this.status >= 200 && this.status < 300;
  }

  describe() {
    return `HTTP ${this.status} ${String(this.raw).slice(0, RAW_PREVIEW_CHARS)}`;
  }
}

/** Chỉ gọi tiến trình localhost của slot (DECISIONS.md mục 3): đường dẫn phải là đường dẫn tương đối bắt đầu bằng "/". */
function buildUrl(baseUrl, basePath, pathname, query) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//')) {
    throw new CheckError(`đường dẫn phải bắt đầu bằng "/" (chỉ gọi server của slot): ${pathname}`);
  }
  const url = new URL(`${baseUrl}${basePath}${pathname}`);
  if (url.origin !== baseUrl) throw new CheckError(`không được gọi ra ngoài ${baseUrl}: ${url.origin}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value === undefined || value === null) continue;
    for (const one of Array.isArray(value) ? value : [value]) url.searchParams.append(key, String(one));
  }
  return url;
}

async function sendRequest(url, { method, body, headers }) {
  const init = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };
  try {
    const response = await fetch(url, init);
    return new Response(response.status, await response.text());
  } catch (error) {
    return new Response(0, `${error.name}: ${error.cause ? error.cause.code || error.cause.message : error.message}`);
  }
}

class Api {
  constructor({ baseUrl, basePath, headers }) {
    this.baseUrl = baseUrl;
    this.basePath = basePath;
    this.headers = headers;
  }

  call(method, pathname, { body, query, headers } = {}) {
    const url = buildUrl(this.baseUrl, this.basePath, pathname, query);
    return sendRequest(url, { method, body, headers: { ...this.headers, ...headers } });
  }

  get(pathname, query) { return this.call('GET', pathname, { query }); }
  post(pathname, body) { return this.call('POST', pathname, { body }); }
  put(pathname, body) { return this.call('PUT', pathname, { body }); }
  patch(pathname, body) { return this.call('PATCH', pathname, { body }); }
  delete(pathname, body) { return this.call('DELETE', pathname, { body }); }

  /** Client khác header (tenant khác, không đăng nhập…): giá trị null là bỏ header đó. */
  withHeaders(overrides) {
    const headers = { ...this.headers, ...overrides };
    for (const [key, value] of Object.entries(headers)) if (value === null) delete headers[key];
    return new Api({ baseUrl: this.baseUrl, basePath: this.basePath, headers });
  }
}

/** Cách xác thực của unit nằm ở workflow/suites/<unit>/_client.mjs (Master viết); thiếu file thì không header. */
async function createApi(sharedDir, baseUrl) {
  const clientFile = path.join(sharedDir, CLIENT_FILE);
  const client = fs.existsSync(clientFile) ? await import(pathToFileURL(clientFile).href) : {};
  const basePath = client.basePath || '';
  const rawApi = new Api({ baseUrl, basePath, headers: {} });
  const headers = typeof client.headers === 'function' ? await client.headers({ api: rawApi }) : {};
  return new Api({ baseUrl, basePath, headers: headers || {} });
}

/** Server chưa chạy thì mọi ca đều trượt cùng một lý do: báo một lần, mã 2. */
async function ensureServerUp(baseUrl, port) {
  const probe = await sendRequest(new URL(`${baseUrl}/`), { method: 'GET', headers: {} });
  if (probe.status === 0) {
    throw new ConfigError(`không kết nối được ${baseUrl} (${probe.raw}); chạy sh workflow/run.sh serve trước, cổng ${port}`);
  }
}

// ---------------------------------------------------------------------------------------------- chạy ca

function createContext(api, runId, counter) {
  const cleanups = [];
  const check = (condition, message) => { if (!condition) throw new CheckError(message); };
  return {
    api,
    cleanups,
    uid: (label = 'r') => `AT-${runId}-${label}-${++counter.value}`,
    check,
    equal: (actual, expected, what) =>
      check(JSON.stringify(actual) === JSON.stringify(expected), `${what}: mong đợi ${JSON.stringify(expected)}, nhận ${JSON.stringify(actual)}`),
    expectStatus: (response, ...statuses) =>
      check(statuses.includes(response.status), `mong đợi HTTP ${statuses.join('/')}, nhận ${response.describe()}`),
    expectOk: response => {
      check(response.isOk, `mong đợi 2xx, nhận ${response.describe()}`);
      return response.data;
    },
    need: (response, what) => {
      if (!response.isOk) throw new SetupError(`${what}: ${response.describe()}`);
      return response.data;
    },
    skip: reason => { throw new SkipCase(reason); },
    cleanup: fn => cleanups.push(fn),
    parallel: fns => Promise.all(fns.map(fn => fn())),
  };
}

const OUTCOME_BY_ERROR = [[SkipCase, 'SKIP'], [SetupError, 'SETUP'], [CheckError, 'FAIL']];

function outcomeOf(error) {
  if (!error) return 'PASS';
  const match = OUTCOME_BY_ERROR.find(([type]) => error instanceof type);
  return match ? match[1] : 'ERROR';
}

/** Dọn theo thứ tự ngược; lỗi dọn chỉ cảnh báo, không đổi kết quả ca. */
async function runCleanups(cleanups, label, warnings) {
  for (const fn of cleanups.reverse()) {
    try {
      await fn();
    } catch (error) {
      warnings.push(`${label}: dọn lỗi ${error.message}`);
    }
  }
}

async function runCase(item, api, runId, counter, warnings) {
  const context = createContext(api, runId, counter);
  const label = `${item.code}${item.criteria ? ` [${item.criteria}]` : ''} ${item.title}`;
  let error = null;
  try {
    await item.run(context);
  } catch (caught) {
    error = caught;
  }
  await runCleanups(context.cleanups, label, warnings);
  return { item, label, outcome: outcomeOf(error), message: error ? error.message : '' };
}

function matchesFilter(item, filter) {
  if (!filter) return true;
  return `${item.group} ${item.code} ${item.criteria || ''} ${item.title}`.toLowerCase().includes(filter);
}

// ---------------------------------------------------------------------------------------------- báo cáo

/** In ngắn để đỡ token: chỉ ca không đạt, bảng theo tiêu chí, dòng tổng kết. */
function printReport(results, warnings) {
  for (const r of results.filter(r => r.outcome !== 'PASS')) {
    console.log(`  ${r.outcome.padEnd(5)} ${r.item.group} ${r.label}${r.item.source === 'feature' ? ' (tính năng)' : ''}`);
    if (r.message) console.log(`        ${r.message}`);
  }
  const byCriteria = new Map();
  for (const r of results.filter(r => r.item.criteria)) {
    const entry = byCriteria.get(r.item.criteria) || { passed: 0, total: 0 };
    entry.total += 1;
    if (r.outcome === 'PASS') entry.passed += 1;
    byCriteria.set(r.item.criteria, entry);
  }
  if (byCriteria.size) console.log('\n  tiêu chí | ca đạt/tổng | đạt');
  for (const [criteria, { passed, total }] of byCriteria) {
    console.log(`  ${criteria} | ${passed}/${total} | ${passed === total ? 'đạt' : 'KHÔNG'}`);
  }
  const count = outcome => results.filter(r => r.outcome === outcome).length;
  console.log(`\npassed=${count('PASS')} failed=${count('FAIL') + count('ERROR')} setup_errors=${count('SETUP')} skipped=${count('SKIP')}`);
  for (const warning of warnings) console.log(`  cảnh_báo: ${warning}`);
  return count('FAIL') + count('ERROR') + count('SETUP') === 0;
}

// ---------------------------------------------------------------------------------------------- main

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const workflowDir = path.join(options.root, 'workflow');
  const sharedDir = path.join(workflowDir, 'suites', options.unit);
  const featureDir = options.feature ? featureSuiteDir(workflowDir, options.feature, options.unit) : '';
  const shared = await loadCases(sharedDir, 'shared');
  const feature = featureDir ? await loadCases(featureDir, 'feature') : new Map();
  const cases = mergeCases(shared, feature).filter(item => matchesFilter(item, options.filter));
  if (!cases.length) {
    throw new ConfigError(`không có ca nào (bộ chung ${sharedDir}${featureDir ? `, tính năng ${featureDir}` : ''}${options.filter ? `, lọc "${options.filter}"` : ''}); cách viết: workflow/suites/README.md`);
  }

  const baseUrl = `http://${HOST}:${options.port}`;
  await ensureServerUp(baseUrl, options.port);
  const api = await createApi(sharedDir, baseUrl);
  const runId = Math.random().toString(36).slice(2, 2 + RUN_ID_LENGTH);
  console.log(`=== suite unit=${options.unit} tính_năng=${options.feature || '-'} cổng=${options.port} ca=${cases.length} run=${runId} ===`);

  const counter = { value: 0 };
  const warnings = [];
  const results = [];
  // Tuần tự: ca dùng chung DB của slot, chạy song song dễ giẫm dữ liệu của nhau.
  for (const item of cases) results.push(await runCase(item, api, runId, counter, warnings));
  return printReport(results, warnings) ? EXIT_PASSED : EXIT_FAILED;
}

main().then(
  code => process.exit(code),
  error => {
    const isConfig = error instanceof ConfigError;
    console.error(`[suite] lỗi=${error.message}${isConfig ? '' : `\n${error.stack}`}`);
    process.exit(EXIT_CONFIG);
  },
);
