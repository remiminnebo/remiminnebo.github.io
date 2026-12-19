// Cuts the M's out of their backgrounds, for the living emblem. Each picture's background is found from its
// border and flooded away from the edges; whatever the flood cannot reach stays (so an eye's white inside the M is
// kept), a halftone edge keeps its dots, and loose specks of paper texture are dropped. Each M is then trimmed and
// centred on the same square, so they all stand the same size.
//
// What ships, per M (NN from 01), for the emblem's morph shader (Stamp.tsx):
//   NN.webp      the picture, opaque: its own colours inside the M, and outside it the colour of the nearest pixel
//                well inside the edge, bled out to fill the square (the morph's flow pulls colour from there)
//   NN-sdf.webp  lossless: the M's signed distance in texels, positive inside. Red: fine, 128 + 4·d (±32 px, for a
//                crisp edge). Green: coarse, 128 + d·127/192 (±192 px, so two shapes far apart still morph).
//   node scripts/build-marks.mjs              (the selection in scripts/marks.json → public/m/mark)
//   MARKS=list.txt OUT=dir node scripts/build-marks.mjs   (any list of names, for trying candidates)
//   PREVIEW=dir   also writes each cut-out as a transparent PNG there, for contact sheets
//   DECK=badge node scripts/build-marks.mjs   (the corner badge: scripts/badge.json → public/m/badge, 384 px,
//                                             counted in src/lib/badge.ts)
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SRC = process.env.DECK_SRC ?? path.join(os.homedir(), 'git/minnebo-ai');
const dirs = [SRC, ...fs.readdirSync(SRC, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(SRC, d.name))];
const find = (name) => [name, ...dirs.map((d) => path.join(d, name))].find((p) => fs.existsSync(p));
const BADGE = process.env.DECK === 'badge';
const names = process.env.MARKS
  ? fs.readFileSync(process.env.MARKS, 'utf8').split('\n').filter(Boolean)
  : JSON.parse(fs.readFileSync(new URL(BADGE ? './badge.json' : './marks.json', import.meta.url)));
const OUT = process.env.OUT ?? new URL(BADGE ? '../public/m/badge/' : '../public/m/mark/', import.meta.url).pathname;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const S = 1024;     // working size
const FINAL = Number(process.env.FINAL ?? (BADGE ? 384 : 768));  // delivered size
const FRINGE = Math.round(5 * S / 768); // how far in from the background the cut fades its edge
const FIT = 0.9;    // the M's share of the square: room round it for the morph's flow
// Pictures on a saturated backdrop (a green card, a blue sky) whose shadow or gradient the colour flood would keep:
// for these, anything of the backdrop's hue counts as backdrop too. Hue inside the M (an iris) is walled in, so stays.
const KEY_HUE = new Set([
  'pink-eyeball-m.png',
  'the_letter_M_with_a_single_open_eye_set_in_the_notch_between__be597780-3435-4285-a038-8851516dd3f4_3.png',
]);
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hue = 0;
  if (d) hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
};

async function cut(file) {
  const keyHue = KEY_HUE.has(path.basename(file));
  // a picture that isn't square is set in the middle of a square of its own background, never cropped
  const edge = await sharp(file).resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const rim = [];
  for (let i = 0; i < 32; i++) for (const k of [i, 31 * 32 + i, i * 32, i * 32 + 31]) rim.push(k);
  const [er, eg, eb] = [0, 1, 2].map((c) => rim.map((k) => edge[k * 3 + c]).sort((a, b) => a - b)[rim.length >> 1]);
  const { data } = await sharp(file)
    .resize(S, S, { fit: 'contain', background: { r: er, g: eg, b: eb } })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const n = S * S;
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];

  // a subject mask made by scripts/lift-subject.swift, when there is one: it knows a cream bell from cream paper
  if (fs.existsSync(`${file}.mask.png`)) {
    const mask = await sharp(`${file}.mask.png`)
      .resize(S, S, { fit: 'contain', background: { r: 0, g: 0, b: 0 } })
      .greyscale()
      .raw()
      .toBuffer();
    const out = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) {
      out[i * 4] = data[i * 3]; out[i * 4 + 1] = data[i * 3 + 1]; out[i * 4 + 2] = data[i * 3 + 2];
      // the mask's soft edge, tightened a little so no paper rides along on it
      const e = Math.min(1, Math.max(0, (mask[i] / 255 - 0.3) / 0.5));
      out[i * 4 + 3] = Math.round(e * e * (3 - 2 * e) * 255);
    }
    cut.last = 'mask';
    return fitSquare(out);
  }

  // the background: the median colour of a ring round the edge
  const ring = [];
  for (let i = 0; i < S; i++) for (const [x, y] of [[i, 2], [i, S - 3], [2, i], [S - 3, i]]) ring.push(px(y * S + x));
  const med = [0, 1, 2].map((c) => ring.map((p) => p[c]).sort((a, b) => a - b)[ring.length >> 1]);
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = px(i);
    const rm = (r + med[0]) / 2;
    const dr = r - med[0], dg = g - med[1], db = b - med[2];
    dist[i] = Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3;
  }
  const ringD = ring.map(([r, g, b]) => {
    const rm = (r + med[0]) / 2, dr = r - med[0], dg = g - med[1], db = b - med[2];
    return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3;
  }).sort((a, b) => a - b);
  const T = Math.max(26, ringD[Math.floor(ringD.length * 0.95)] * 1.6);
  if (keyHue) {
    const [mh] = hsv(...med);
    for (let i = 0; i < n; i++) {
      const [hh, ss, vv] = hsv(...px(i));
      const dh = Math.abs(((hh - mh + 540) % 360) - 180);
      if (ss > 0.18 && vv > 0.06 && dh < 44) dist[i] = 0;
    }
  }

  // ink, thickened a little so the gaps between halftone dots hold the flood back
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = dist[i] >= T ? 1 : 0;
  const wall = new Uint8Array(n);
  const R = Math.round(3 * S / 768);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!ink[y * S + x]) continue;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < S && yy < S && dx * dx + dy * dy <= R * R) wall[yy * S + xx] = 1;
    }
  }
  // flood the background in from the edges
  const bg = new Uint8Array(n);
  const q = new Int32Array(n);
  let h = 0, t = 0;
  const push = (i) => { if (!bg[i] && !wall[i]) { bg[i] = 1; q[t++] = i; } };
  for (let i = 0; i < S; i++) { push(i); push((S - 1) * S + i); push(i * S); push(i * S + S - 1); }
  while (h < t) {
    const i = q[h++], x = i % S, y = (i / S) | 0;
    if (x > 0) push(i - 1); if (x < S - 1) push(i + 1); if (y > 0) push(i - S); if (y < S - 1) push(i + S);
  }
  // keep the large shapes only: specks of paper texture fall away
  const comp = new Int32Array(n).fill(-1);
  const sizes = [];
  for (let s = 0; s < n; s++) {
    if (bg[s] || comp[s] >= 0) continue;
    const id = sizes.length; let size = 0; h = 0; t = 0; q[t++] = s; comp[s] = id;
    while (h < t) {
      const i = q[h++]; size++; const x = i % S, y = (i / S) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, y > 0 ? i - S : -1, y < S - 1 ? i + S : -1]) {
        if (j >= 0 && !bg[j] && comp[j] < 0) { comp[j] = id; q[t++] = j; }
      }
    }
    sizes.push(size);
  }
  const keep = sizes.map((sz) => sz > n * 0.004);
  // distance from the background, up to a few px: the fringe fades by how far its colour is from the paper
  const near = new Uint8Array(n).fill(255);
  h = 0; t = 0;
  for (let i = 0; i < n; i++) if (bg[i]) { near[i] = 0; q[t++] = i; }
  while (h < t) {
    const i = q[h++], d = near[i];
    if (d >= FRINGE) continue;
    const x = i % S, y = (i / S) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, y > 0 ? i - S : -1, y < S - 1 ? i + S : -1]) {
      if (j >= 0 && near[j] > d + 1) { near[j] = d + 1; q[t++] = j; }
    }
  }
  const out = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    let a = 0;
    if (!bg[i] && keep[comp[i]]) {
      const e = Math.min(1, Math.max(0, (dist[i] - T * 0.55) / (T * 0.7)));
      a = near[i] <= FRINGE ? e * e * (3 - 2 * e) : 1;
    }
    out[i * 4] = data[i * 3]; out[i * 4 + 1] = data[i * 3 + 1]; out[i * 4 + 2] = data[i * 3 + 2];
    out[i * 4 + 3] = Math.round(a * 255);
  }
  cut.last = `T=${T.toFixed(0)}`;
  return fitSquare(out);
}

/** Trims a cut-out to its subject and centres it on the delivered square, at the share FIT leaves it. */
async function fitSquare(out) {
  const n = S * S;
  let x0 = S, y0 = S, x1 = 0, y1 = 0;
  for (let i = 0; i < n; i++) {
    if (out[i * 4 + 3] > 127) { const x = i % S, y = (i / S) | 0; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  if (x1 < x0) return null;
  const w = x1 - x0 + 1, hgt = y1 - y0 + 1;
  cut.last += ` kept=${((w * hgt) / n * 100).toFixed(0)}%`;
  const inner = Math.round(FINAL * FIT);
  const fitted = await sharp(out, { raw: { width: S, height: S, channels: 4 } })
    .extract({ left: x0, top: y0, width: w, height: hgt })
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const fw = fitted.info.width, fh = fitted.info.height;
  const rgba = Buffer.alloc(FINAL * FINAL * 4);
  const ox = (FINAL - fw) >> 1, oy = (FINAL - fh) >> 1;
  for (let y = 0; y < fh; y++) fitted.data.copy(rgba, ((y + oy) * FINAL + ox) * 4, y * fw * 4, (y + 1) * fw * 4);
  return rgba;
}

// Felzenszwalb & Huttenlocher's squared distance transform, one line at a time, keeping where each nearest is.
const BIG = 1e20;
function edt1d(f, n, d, arg, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    arg[q] = v[k];
  }
}
/** Squared distance from every texel to the nearest source texel, and that texel's index. */
function edt(src, N) {
  const n = N * N;
  const col = new Float64Array(n), colArg = new Int32Array(n);
  const f = new Float64Array(N), d = new Float64Array(N), arg = new Int32Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) f[y] = src[y * N + x] ? 0 : BIG;
    edt1d(f, N, d, arg, v, z);
    for (let y = 0; y < N; y++) { col[y * N + x] = d[y]; colArg[y * N + x] = arg[y]; }
  }
  const dist = new Float64Array(n), near = new Int32Array(n);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) f[x] = col[y * N + x];
    edt1d(f, N, d, arg, v, z);
    for (let x = 0; x < N; x++) {
      dist[y * N + x] = d[x];
      const ax = arg[x];
      near[y * N + x] = colArg[y * N + ax] * N + ax;
    }
  }
  return { dist, near };
}

/** The two images the shader needs, from one cut-out. */
async function plates(rgba, base, preview) {
  const N = FINAL, n = N * N;
  const inside = new Uint8Array(n), outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) { inside[i] = rgba[i * 4 + 3] >= 128 ? 1 : 0; outside[i] = 1 - inside[i]; }
  const toIn = edt(inside, N).dist;    // for texels outside: how far in the M is
  const toOut = edt(outside, N).dist;  // for texels inside: how far out the edge is
  const sd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // half a texel each side, so the edge falls between the last texel in and the first out; then the cut's own
    // soft alpha nudges it the last fraction of a texel
    const raw = inside[i] ? Math.sqrt(toOut[i]) - 0.5 : -(Math.sqrt(toIn[i]) - 0.5);
    const a = rgba[i * 4 + 3] / 255;
    sd[i] = Math.abs(raw) < 1.2 ? raw * 0.5 + (a - 0.5) * 0.5 : raw;
  }
  const sdfBuf = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    sdfBuf[i * 3] = Math.max(0, Math.min(255, Math.round(128 + sd[i] * 4)));
    sdfBuf[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(128 + (sd[i] * 127) / 192)));
  }
  // colour: true inside, from well within the edge (the cut's fringe holds the old background); bled out beyond
  const core = new Uint8Array(n);
  let cores = 0;
  for (let i = 0; i < n; i++) if (sd[i] > 1.6 && rgba[i * 4 + 3] > 245) { core[i] = 1; cores++; }
  if (!cores) for (let i = 0; i < n; i++) core[i] = inside[i];
  const { near } = edt(core, N);
  const col = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const j = core[i] ? i : near[i];
    col[i * 3] = rgba[j * 4]; col[i * 3 + 1] = rgba[j * 4 + 1]; col[i * 3 + 2] = rgba[j * 4 + 2];
  }
  // the bled colour outside is smoothed, so the flow drags soft colour, not the streaks of nearest-texel fill
  const soft = await sharp(col, { raw: { width: N, height: N, channels: 3 } }).blur(6).raw().toBuffer();
  for (let i = 0; i < n; i++) {
    if (core[i]) continue;
    const k = Math.min(1, Math.max(0, -sd[i] / 10));
    for (let c = 0; c < 3; c++) col[i * 3 + c] = Math.round(col[i * 3 + c] * (1 - k) + soft[i * 3 + c] * k);
  }
  await sharp(col, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 82, smartSubsample: true }).toFile(`${base}.webp`);
  await sharp(sdfBuf, { raw: { width: N, height: N, channels: 3 } }).webp({ lossless: true, effort: 6 }).toFile(`${base}-sdf.webp`);
  if (preview) await sharp(rgba, { raw: { width: N, height: N, channels: 4 } }).resize(256).png().toFile(preview);
}

const PREVIEW = process.env.PREVIEW;
if (PREVIEW) fs.mkdirSync(PREVIEW, { recursive: true });
let bytes = 0;
let made = 0;
for (const [i, name] of names.entries()) {
  const file = find(name);
  if (!file) throw new Error(`missing ${name}`);
  const nn = String(made + 1).padStart(2, '0');
  const rgba = await cut(file);
  if (!rgba) {
    console.log(`-- nothing left: ${name}`);
    continue;
  }
  const base = path.join(OUT, nn);
  await plates(rgba, base, PREVIEW && path.join(PREVIEW, `${nn}.png`));
  made++;
  const size = fs.statSync(`${base}.webp`).size + fs.statSync(`${base}-sdf.webp`).size;
  bytes += size;
  console.log(`${nn} ${cut.last} ${(size / 1e3).toFixed(0)} KB ${name.slice(0, 60)}`);
}
if (!process.env.OUT && BADGE) {
  fs.writeFileSync(
    new URL('../src/lib/badge.ts', import.meta.url),
    `// Generated by DECK=badge scripts/build-marks.mjs: the corner badge's pictures, cut out, in the order it flows\n` +
      `// through them (public/m/badge/NN.webp and NN-sdf.webp).\nexport const BADGE_COUNT = ${made};\n`,
  );
} else if (!process.env.OUT) {
  fs.writeFileSync(
    new URL('../src/lib/marks.ts', import.meta.url),
    `// Generated by scripts/build-marks.mjs: the M's cut out of their pictures, in the order the emblem goes through them.\n` +
      `// Each ships as NN.webp (colour, bled past the edge) and NN-sdf.webp (signed distance: red fine, green coarse).\n` +
      `export const MARK_COUNT = ${made};\nexport const MARK_SIZE = ${FINAL};\n`,
  );
}
console.log(`${made} marks, ${(bytes / 1e6).toFixed(2)} MB`);
