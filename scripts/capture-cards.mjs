// Renders the site itself, in headless Chrome over the DevTools protocol, at 1200×630 (2× pixels) and saves the
// layers the share cards are made of, so the cards are the site and never drift from it:
//   card.png    the first screen with the M alone and large on the panel (its living eye held open)
//   rest.png    the panel at rest, bare      on.png   the panel brought forward, as asking does, bare
//   stamp.json  where the M sits in card.png, CSS px
// Needs the dev server on :3000 (npm run dev) and Google Chrome. Then: node scripts/brand.mjs <dir>
//   node scripts/capture-cards.mjs <dir>
import { spawn } from 'child_process';
import fs from 'fs';
const OUT = process.argv[2] || 'brand/capture';
fs.mkdirSync(OUT, { recursive: true });
const URL_ = 'http://localhost:3000/?share=x';
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${OUT}/prof`, '--window-size=1200,630',
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required',
  'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(250);
  try { target = (await (await fetch('http://127.0.0.1:9333/json/list')).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result;
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${OUT}/${file}`, Buffer.from(r.result.data, 'base64'));
};
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 2, mobile: false });
await send('Page.enable');
await send('Page.navigate', { url: URL_ });
await sleep(7000);
// the first screen, awake, with nothing but the M on the panel, set large: no words, no field, no corner eye
await evalJs(`(() => {
  const st = document.createElement('style'); st.id = 'cap';
  st.textContent = '.greet { visibility: hidden !important; } .window-head, .window-foot, .eye { display: none !important; } .window-body { padding: 0 !important; } .title { padding: 0 !important; --m: min(94cqh, 60cqw) !important; } textarea { caret-color: transparent !important; }';
  document.head.appendChild(st); document.activeElement?.blur(); window.__mEye?.lid(0); return 'ok';
})()`);
await sleep(2500);
await shot('card.png');
const m = await evalJs(`(() => { const r = document.querySelector('.stamp').getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.width, r.height]); })()`);
fs.writeFileSync(`${OUT}/stamp.json`, m.value);
// the same, bare: the panel alone at rest
await evalJs(`(() => { document.getElementById('cap').textContent += ' .stamp, .window-body { visibility: hidden !important; }'; return 'ok'; })()`);
await sleep(800);
await shot('rest.png');
// brought forward, as asking does
await evalJs(`(() => { document.querySelector('.window').classList.add('is-active'); return 'ok'; })()`);
await sleep(2200);
await shot('on.png');
fs.rmSync(`${OUT}/prof`, { recursive: true, force: true });
console.log('captured into', OUT);
ws.close();
chrome.kill();
