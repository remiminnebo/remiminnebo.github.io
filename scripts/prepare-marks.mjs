// Prepares the M's that need work before scripts/build-marks.mjs can cut them, writing them to
// ~/git/minnebo-ai/extra (where build-marks finds them by name):
//   metamorph-m-3.png   the zebra/pink/blue M with the painter's signature taken off its blue leg: the signature's
//                       strokes are filled row by row from the blue on either side, which keeps the leg's shading.
//   sun-m-1..6.png      the six painted M's of the sun-eye family (from sun-m-N-raw.png), signatures off, each with
//                       a <name>.mask.png from scripts/lift-subject.swift, completed (see below).
//   node scripts/prepare-marks.mjs && node scripts/build-marks.mjs && node scripts/order-marks.mjs && node scripts/build-marks.mjs
import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(os.homedir(), 'git/minnebo-ai');
const EXTRA = path.join(ROOT, 'extra');
const BATCH = path.join(ROOT, '1ste batch');

// ---- the signature on the metamorph M's blue leg ----
{
  const src = path.join(BATCH, 'a_giant_heavy_geometric_capital_letter_M_caught_mid-metamorph_cfe33c3b-30ac-4507-83f6-96a30022851d_3.png');
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const box = { x0: 650, x1: 820, y0: 950, y1: 1012 };
  // the strokes: darker than the leg's blue around them (a 31 px neighbourhood's mean, which the thin strokes hardly
  // move), and still blue, so the paper and the leg's dark bottom rim below the box are left alone
  const lum = (i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  const ink = new Uint8Array(W * H);
  const N = 15;
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const i = (y * W + x) * 3;
      if (!(data[i + 2] > 60 && data[i + 2] > data[i] + 30)) continue;   // the leg, not the paper
      let s = 0, n = 0;
      for (let dy = -N; dy <= N; dy += 3) {
        for (let dx = -N; dx <= N; dx += 3) {
          const j = ((y + dy) * W + x + dx) * 3;
          if (data[j + 2] > 60 && data[j + 2] > data[j] + 30) { s += lum(j); n++; }
        }
      }
      if (n && lum(i) < s / n - 4) ink[y * W + x] = 1;
    }
  }
  // grow the strokes by 4 px, so their soft edges go too
  const grown = new Uint8Array(W * H);
  const R = 4;
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    for (let x = box.x0 - R; x <= box.x1 + R; x++) {
      let hit = 0;
      for (let dy = -R; dy <= R && !hit; dy++) for (let dx = -R; dx <= R && !hit; dx++) hit = ink[(y + dy) * W + x + dx];
      grown[y * W + x] = hit;
    }
  }
  // fill each row's run from the blue just left and right of it
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    let x = box.x0 - R;
    while (x <= box.x1 + R) {
      if (!grown[y * W + x]) { x++; continue; }
      const a = x - 1;
      let b = x;
      while (grown[y * W + b]) b++;
      for (let k = a + 1; k < b; k++) {
        const t = (k - a) / (b - a);
        for (let c = 0; c < 3; c++) {
          const l = data[(y * W + a) * 3 + c];
          const r = data[(y * W + b) * 3 + c];
          data[(y * W + k) * 3 + c] = Math.round(l * (1 - t) + r * t);
        }
      }
      x = b;
    }
  }
  // a light vertical smoothing over the filled rows, so they don't show as streaks
  const out = Buffer.from(data);
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    for (let x = box.x0 - R; x <= box.x1 + R; x++) {
      if (!grown[y * W + x]) continue;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -3; dy <= 3; dy++) s += data[((y + dy) * W + x) * 3 + c];
        out[(y * W + x) * 3 + c] = Math.round(s / 7);
      }
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(EXTRA, 'metamorph-m-3.png'));
}
// ---- the sun-eye family: six painted M's (sun-m-1..6, from sun-m-N-raw.png) ----
// The painter's signature is painted off the blue leg where it sits on the M (3 and 4; the others sign on the paper,
// which the cut drops). The cut is macOS subject lifting, plus every strongly coloured patch of some size the lifting
// missed (the suns on 2, 4 and 6 are flat orange on cream and fall out of it), with small holes closed (a sun's eye).
// The cream legs on 1 and 4 stay out: they are the paper's own colour, so on the site's paper they don't show anyway.
// On 1 the watermelon's grey cast shadow is taken out of the cut.
const lumAt = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
const isLeg = (d, i) => d[i + 2] > 80 && d[i + 2] > d[i] + 40;
function unsign(data, W, zone) {
  const ink = new Set();
  for (let y = zone.y0; y <= zone.y1; y++) {
    for (let x = zone.x0; x <= zone.x1; x++) if (lumAt(data, (y * W + x) * 3) < 48) ink.add(y * W + x);
  }
  const R = 3;
  const grown = new Set();
  for (const k of ink) {
    const x = k % W, y = (k - x) / W;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) grown.add((y + dy) * W + x + dx);
  }
  for (let y = zone.y0 - R; y <= zone.y1 + R; y++) {
    let x = zone.x0 - R;
    while (x <= zone.x1 + R) {
      if (!grown.has(y * W + x)) { x++; continue; }
      let a = x - 1;
      let b = x;
      while (grown.has(y * W + b)) b++;
      const la = isLeg(data, (y * W + a) * 3);
      const lb = isLeg(data, (y * W + b) * 3);
      for (let k = a + 1; k < b; k++) {
        const t = la && lb ? (k - a) / (b - a) : la ? 0 : 1;
        if (!la && !lb) continue;
        for (let c = 0; c < 3; c++) {
          data[(y * W + k) * 3 + c] = Math.round(data[(y * W + a) * 3 + c] * (1 - t) + data[(y * W + b) * 3 + c] * t);
        }
      }
      x = b;
    }
  }
  const src = Buffer.from(data);
  for (const k of grown) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let dy = -3; dy <= 3; dy++) s += src[(k + dy * W) * 3 + c];
      data[k * 3 + c] = Math.round(s / 7);
    }
  }
}
// regions of a mask: label 4-connected components, returning each one's pixels
function regions(on, W, H) {
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let s = 0; s < W * H; s++) {
    if (!on[s] || seen[s]) continue;
    const px = [s];
    seen[s] = 1;
    for (let q = 0; q < px.length; q++) {
      const k = px[q], x = k % W;
      for (const n of [k - W, k + W, x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1]) {
        if (n >= 0 && n < W * H && on[n] && !seen[n]) { seen[n] = 1; px.push(n); }
      }
    }
    out.push(px);
  }
  return out;
}
const signs = { 3: { x0: 760, x1: 935, y0: 890, y1: 990 }, 4: { x0: 770, x1: 950, y0: 920, y1: 1030 } };
const SUN = [1, 2, 3, 4, 5, 6];
for (const k of SUN) {
  const raw = path.join(EXTRA, `sun-m-${k}-raw.png`);
  const { data, info } = await sharp(raw).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (signs[k]) unsign(data, info.width, signs[k]);
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toFile(path.join(EXTRA, `sun-m-${k}.png`));
}
execFileSync('swift', [new URL('./lift-subject.swift', import.meta.url).pathname, ...SUN.map((k) => path.join(EXTRA, `sun-m-${k}.png`))], {
  stdio: 'inherit',
});
for (const k of SUN) {
  const file = path.join(EXTRA, `sun-m-${k}.png`);
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const lift = await sharp(`${file}.mask.png`).greyscale().resize(W, H).raw().toBuffer();
  const on = new Uint8Array(N);
  const colour = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (sat > 70) colour[i] = 1;
    on[i] = lift[i] > 110 ? 1 : 0;
    // 1: the watermelon's cast shadow, grey on the paper
    if (k === 1 && sat < 30 && lumAt(data, i * 3) > 80 && lumAt(data, i * 3) < 228) on[i] = 0;
  }
  for (const px of regions(colour, W, H)) if (px.length > N * 0.003) for (const p of px) on[p] = 1;
  // drop specks, then close small holes
  for (const px of regions(on, W, H)) if (px.length < N * 0.002) for (const p of px) on[p] = 0;
  const off = on.map((v) => 1 - v);
  for (const px of regions(off, W, H)) {
    const touches = px.some((p) => { const x = p % W, y = (p - x) / W; return x === 0 || y === 0 || x === W - 1 || y === H - 1; });
    if (!touches && px.length < N * 0.015) for (const p of px) on[p] = 1;
  }
  const mask = Buffer.alloc(N);
  for (let i = 0; i < N; i++) mask[i] = on[i] ? Math.max(lift[i], 255 * (lift[i] > 110 ? 1 : 0), on[i] * 255) : 0;
  await sharp(mask, { raw: { width: W, height: H, channels: 1 } }).png().toFile(`${file}.mask.png`);
}

console.log('prepared: metamorph-m-3 (signature off), sun-m-1..6 (signatures off, cut)');
