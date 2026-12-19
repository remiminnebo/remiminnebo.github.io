// Orders the M's so each morphs into the one most like it: the first three stay where they are (the series opens on
// them), the rest follow as one loop whose every step is as short as it can be made. Likeness is the shape (how much
// two silhouettes overlap) and the colour (what the inside of each is made of). Reads the plates built by
// scripts/build-marks.mjs, rewrites scripts/marks.json; build the marks again after it.
//   node scripts/build-marks.mjs && node scripts/order-marks.mjs && node scripts/build-marks.mjs
//   DECK=badge … the same for the corner badge (scripts/badge.json; only its first stays where it is)
import sharp from 'sharp';
import fs from 'node:fs';

const BADGE = process.env.DECK === 'badge';
const DIR = new URL(BADGE ? '../public/m/badge/' : '../public/m/mark/', import.meta.url).pathname;
const LIST = new URL(BADGE ? './badge.json' : './marks.json', import.meta.url);
const names = JSON.parse(fs.readFileSync(LIST));
const G = 48;
// the series opens on the main M (held until the first key), then the two the series was asked to start with
const FIXED = BADGE ? 1 : 3;

const feats = [];
for (let i = 0; i < names.length; i++) {
  const nn = String(i + 1).padStart(2, '0');
  const sdf = await sharp(`${DIR}${nn}-sdf.webp`).resize(G, G).removeAlpha().raw().toBuffer();
  const col = await sharp(`${DIR}${nn}.webp`).resize(G, G).removeAlpha().raw().toBuffer();
  const mask = new Uint8Array(G * G);
  const hist = new Float32Array(64);
  let inside = 0;
  for (let k = 0; k < G * G; k++) {
    if (sdf[k * 3] <= 128) continue;
    mask[k] = 1;
    inside++;
    const b = (v) => Math.min(3, v >> 6);
    hist[b(col[k * 3]) * 16 + b(col[k * 3 + 1]) * 4 + b(col[k * 3 + 2])]++;
  }
  for (let j = 0; j < 64; j++) hist[j] /= Math.max(1, inside);
  feats.push({ mask, hist });
}
const n = feats.length;
const D = Array.from({ length: n }, () => new Float32Array(n));
for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
  let inter = 0, uni = 0, h = 0;
  for (let k = 0; k < G * G; k++) { inter += feats[a].mask[k] & feats[b].mask[k]; uni += feats[a].mask[k] | feats[b].mask[k]; }
  for (let j = 0; j < 64; j++) h += Math.abs(feats[a].hist[j] - feats[b].hist[j]);
  D[a][b] = D[b][a] = 0.45 * (1 - inter / Math.max(1, uni)) + 0.55 * (h / 2);
}
// greedy from the fixed opening, then 2-opt over the loop (the last M flows back into the first)
const order = [...Array(FIXED).keys()];
const left = new Set([...Array(n).keys()].slice(FIXED));
while (left.size) {
  const last = order[order.length - 1];
  let best = -1;
  for (const c of left) if (best < 0 || D[last][c] < D[last][best]) best = c;
  order.push(best);
  left.delete(best);
}
const cost = (o) => o.reduce((s, v, i) => s + D[v][o[(i + 1) % o.length]], 0);
let improved = true;
while (improved) {
  improved = false;
  for (let i = FIXED; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
    const a = order[i - 1], b = order[i], c = order[j], d = order[(j + 1) % n];
    if (D[a][c] + D[b][d] < D[a][b] + D[c][d] - 1e-6) {
      order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse());
      improved = true;
    }
  }
}
const steps = order.map((v, i) => D[v][order[(i + 1) % n]]);
console.log(`loop ${cost(order).toFixed(2)}, worst step ${Math.max(...steps).toFixed(2)}, mean ${(cost(order) / n).toFixed(2)}`);
fs.writeFileSync(LIST, JSON.stringify(order.map((i) => names[i]), null, 1));
