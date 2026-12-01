'use strict';
// Chụp phóng to một vùng của trang bằng Chrome DevTools Protocol (không cần thư viện).
// Dùng: node cdp-shot.js <url> <out.png> <x> <y> <w> <h> [scale=3] [waitMs=2500] [js-trước-khi-chụp]
const cp = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');

const [url, out, x, y, w, h, scale = '3', waitMs = '2500', preArg = '', scheme = ''] = process.argv.slice(2);
const preJs = preArg.startsWith('@') ? fs.readFileSync(preArg.slice(1), 'utf8') : preArg;
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = cp.spawn('google-chrome-stable', ['--headless=new', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${port}`,
  '--window-size=1280,2400', `--user-data-dir=/tmp/claude-1000/cdp-${port}`, 'about:blank'], { stdio: 'ignore' });

const getJson = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
  let b = ''; r.on('data', d => { b += d; }); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
}).on('error', rej));

(async () => {
  let targets;
  for (let i = 0; i < 50; i++) { try { targets = await getJson('/json'); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise(r => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 2400, deviceScaleFactor: Number(scale), mobile: false });
  if (scheme) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.enable');
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, Number(waitMs)));
  if (preJs) { await send('Runtime.evaluate', { expression: preJs }); await new Promise(r => setTimeout(r, 800)); }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: Number(x), y: Number(y), width: Number(w), height: Number(h), scale: 1 } });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('ok', out);
  ws.close(); chrome.kill('SIGTERM');
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill('SIGTERM'); process.exit(1); });
