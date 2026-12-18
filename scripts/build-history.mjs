// Builds the trip's cut-show: real moments in human history, public domain or CC0 only, photographs and film, all
// put through one grade so they cut together as one reel. The grade belongs to the print: shadows crushed into a
// blue-black, the middle in the house's royal blue, highlights the warm paper, a soft warm halation round the lights.
// Each frame's levels are evened first (black and white points, then its middle brought to one grey), so the cuts
// never jump hard from dark to light.
//
//   node scripts/build-history.mjs
//
// Reads ~/git/minnebo-ai/history/credits.json ({file, moment, year, author, licence, source_page, kind,
// best_seconds}); kind is 'photo', or 'film'/'clip' (clips live in history/footage/; best_seconds may be a span, "7-11"). Writes public/m/history/NN.webp
// (photos, and a graded still for every clip), NN.mp4 (clips), credits.json (what ships, and from where), and
// src/lib/history.ts (the reel, in time order). DRAFT=1 builds from unverified entries too, for local trials only.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';

const SRC = process.env.HISTORY_SRC ?? path.join(os.homedir(), 'git/minnebo-ai/history');
const CREDITS = process.env.CREDITS ?? path.join(SRC, 'credits.json');
const OUT = new URL('../public/m/history/', import.meta.url).pathname;
const LIB = new URL('../src/lib/history.ts', import.meta.url).pathname;
const FFMPEG = process.env.FFMPEG ?? '/opt/homebrew/bin/ffmpeg';
const DRAFT = process.env.DRAFT === '1';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));

// left out on purpose, whatever their licence: too graphic, too close to another moment, or too small to hold the screen
const SKIP = new Set(
  ['pale-blue-dot', ...(process.env.SKIP ?? '').split(',')]
    .map((s) => s.trim())
    .filter(Boolean),
);

const free = (lic = '') => /public domain|\bpd\b|pd-|cc0|cc-zero|no known copyright/i.test(lic);

// ————— the grade —————
// tritone stops, from black to paper: [luminance, [r, g, b]]
const STOPS = [
  [0.0, [5, 7, 14]],
  [0.2, [11, 20, 44]],
  [0.42, [28, 58, 118]],
  [0.64, [104, 122, 156]],
  [0.84, [220, 211, 191]],
  [1.0, [248, 242, 229]],
];
const tone = (y) => {
  for (let i = 1; i < STOPS.length; i++) {
    const [y1, c1] = STOPS[i];
    if (y <= y1) {
      const [y0, c0] = STOPS[i - 1];
      const t = (y - y0) / (y1 - y0);
      return [0, 1, 2].map((k) => c0[k] + (c1[k] - c0[k]) * t);
    }
  }
  return STOPS[STOPS.length - 1][1];
};
const S0 = 1 / (1 + Math.exp(3.2)), S1 = 1 / (1 + Math.exp(-3.2));
const scurve = (x) => (1 / (1 + Math.exp(-6.4 * (x - 0.5))) - S0) / (S1 - S0);
const TARGET = 0.43; // every frame's middle grey, after levels

/** levels for one frame from its luminance histogram (0–255): black point, white point and gamma */
function levelsFrom(hist, total) {
  const pct = (p) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += hist[v]) >= total * p) return v / 255;
    return 1;
  };
  const bp = pct(0.006), wp = Math.max(pct(0.996), bp + 0.2);
  const med = Math.min(0.95, Math.max(0.05, (pct(0.5) - bp) / (wp - bp)));
  const gamma = Math.min(1.7, Math.max(0.55, Math.log(TARGET) / Math.log(med)));
  return { bp, wp, gamma };
}
/** one luminance (0–1) through levels, the S-curve, and on to the tritone */
const gradeY = (y, { bp, wp, gamma }) => tone(scurve(Math.pow(Math.min(1, Math.max(0, (y - bp) / (wp - bp))), gamma)));
const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// every frame's mean brightness is then held inside one band, so a night sky never cuts straight to snow
const LO = 0.27, HI = 0.55;
function fitLevels(hist, total) {
  const lv = levelsFrom(hist, total);
  const mean = (g) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) if (hist[v]) acc += hist[v] * luma(...gradeY(v / 255, { ...lv, gamma: g }));
    return acc / total;
  };
  const m = mean(lv.gamma);
  if (m >= LO && m <= HI) return lv;
  const want = m < LO ? LO : HI;
  let lo = m < LO ? 0.3 : lv.gamma, hi = m < LO ? lv.gamma : 3;   // smaller gamma lifts, larger darkens
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (mean(mid) > want) lo = mid;
    else hi = mid;
  }
  return { ...lv, gamma: (lo + hi) / 2 };
}

async function gradePhoto(file, out, maxSide = 1280) {
  const img = sharp(file).rotate().resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true });
  const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.round(luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) * 255)]++;
  const lv = fitLevels(hist, n);
  const lut = Array.from({ length: 256 }, (_, v) => gradeY(v / 255, lv));
  const rgb = Buffer.alloc(n * 3);
  const glow = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const v = Math.round(luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) * 255);
    const c = lut[v];
    rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2];
    // halation: the brightest lights bleed a warm glow into their surroundings
    const h = Math.max(0, (c[0] / 255 - 0.78) / 0.22);
    glow[i * 3] = 255 * h * 0.62; glow[i * 3 + 1] = 255 * h * 0.36; glow[i * 3 + 2] = 255 * h * 0.18;
  }
  const blurred = await sharp(glow, { raw: { width: info.width, height: info.height, channels: 3 } })
    .blur(Math.max(4, info.width / 90))
    .png()
    .toBuffer();
  await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } })
    .composite([{ input: blurred, blend: 'screen' }])
    .webp({ quality: 62, effort: 6 })
    .toFile(out);
  return { width: info.width, height: info.height };
}

/** a level-8 Hald CLUT (512 × 512) that carries one clip's whole grade */
async function haldFor(lv, out) {
  const N = 64, W = 512;
  const buf = Buffer.alloc(W * W * 3);
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const i = r + g * N + b * N * N;
    const c = gradeY(luma((r / (N - 1)) * 255, (g / (N - 1)) * 255, (b / (N - 1)) * 255), lv);
    buf[i * 3] = c[0]; buf[i * 3 + 1] = c[1]; buf[i * 3 + 2] = c[2];
  }
  await sharp(buf, { raw: { width: W, height: W, channels: 3 } }).png().toFile(out);
}

const ff = (args) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });

function duration(file) {
  const out = execFileSync(FFMPEG, ['-hide_banner', '-i', file], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(out);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
}
function probeDuration(file) {
  try {
    return duration(file);
  } catch (e) {
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(String(e.stderr ?? ''));
    return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
  }
}

/** Hand cuts for prints that carry an archive's mark; the rest lose their black bars by cropdetect. */
const CROPS = {
  '03-suffrage-amsterdam': 'crop=600:346:132:76',   // the "eye" bug top right and "eyefilm.nl" bottom left fall outside
};
function cropFor(file, start, dur) {
  const hand = CROPS[path.parse(file).name];
  if (hand) return `${hand},`;
  const r = spawnSync(FFMPEG, ['-hide_banner', '-ss', `${start}`, '-t', `${dur}`, '-i', file, '-vf', 'cropdetect=limit=24:round=2:reset=0', '-f', 'null', '-'], { encoding: 'utf8' });
  const all = [...String(r.stderr).matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!all.length) return '';
  const [, w, h, x, y] = all[all.length - 1].map(Number);
  const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const m = String(probe.stderr).match(/Video:.*?(\d{2,5})x(\d{2,5})/);
  if (!m) return '';
  const [W, H] = [+m[1], +m[2]];
  // only a real border is cut, and never most of the picture
  if (w * h < W * H * 0.55 || (w >= W - 4 && h >= H - 4)) return '';
  return `crop=${w}:${h}:${x}:${y},`;
}

async function gradeClip(file, outBase, best = 0, len = 3) {
  const total = probeDuration(file);
  const dur = Math.min(len, total || len);
  const start = Math.max(0, Math.min(Math.max(0, (best || 0) - dur / 2), Math.max(0, total - dur)));
  // the excerpt's luminance, sampled small, for its levels
  const raw = path.join(TMP, 'probe.gray');
  ff(['-ss', `${start}`, '-t', `${dur}`, '-i', file, '-vf', 'fps=6,scale=160:-2,format=gray', '-f', 'rawvideo', raw]);
  const px = fs.readFileSync(raw);
  const hist = new Uint32Array(256);
  for (const v of px) hist[v]++;
  const lv = fitLevels(hist, px.length);
  const hald = path.join(TMP, 'hald.png');
  await haldFor(lv, hald);
  const chain =
    // the picture alone: the archive's watermark or the film's black bars cut away
    `[0:v]${cropFor(file, start, dur)}` +
    // at most 960 wide, and never blown up past one and a half times: old film has no more to give
    'fps=24,scale=w=\'min(960,iw*1.5)\':h=-2:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2,' +
    'deflicker=size=7:mode=am,format=rgb24[v];[v][1:v]haldclut=interp=tetrahedral,format=gbrp[g];' +
    // planar RGB on both sides of the blend: mixed formats there scramble the channels
    '[g]split[a][b];[b]lutrgb=r=\'max(0,(val-200)*4.6)\':g=\'max(0,(val-200)*2.7)\':b=\'max(0,(val-200)*1.3)\',format=gbrp,gblur=sigma=9,format=gbrp[h];' +
    '[a][h]blend=all_mode=screen,format=yuv420p[o]';
  const mp4 = `${outBase}.mp4`;
  // no clip over ~400 KB: grainy film costs bits, so it gives a little quality back until it fits
  for (const crf of [27, 30, 33]) {
    ff([
      '-ss', `${start}`, '-t', `${dur}`, '-i', file, '-i', hald, '-filter_complex', chain, '-map', '[o]', '-an',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', `${crf}`, '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', mp4,
    ]);
    if (fs.statSync(mp4).size <= 410e3) break;
  }
  // the still it falls back to: the excerpt's middle frame, through the same grade
  const still = path.join(TMP, 'still.png');
  ff(['-ss', `${dur / 2}`, '-i', mp4, '-frames:v', '1', still]);
  await sharp(still).webp({ quality: 62 }).toFile(`${outBase}.webp`);
  return { start: +start.toFixed(2), dur: +dur.toFixed(2) };
}

// ————— the reel —————
const credits = JSON.parse(fs.readFileSync(CREDITS, 'utf8'));
const entries = credits
  .filter((c) => (DRAFT || free(c.licence)) && !SKIP.has(c.file) && !SKIP.has(path.parse(c.file).name))
  .map((c) => ({ ...c, year: +String(c.year).match(/-?\d{3,4}/)?.[0] }))
  .filter((c) => Number.isFinite(c.year))
  .sort((a, b) => a.year - b.year);
const dropped = credits.length - entries.length;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const shipped = [];
let bytes = 0;
for (const [i, c] of entries.entries()) {
  const id = String(i + 1).padStart(2, '0');
  const src = [path.join(SRC, c.file), path.join(SRC, 'footage', c.file)].find((p) => fs.existsSync(p));
  if (!src) {
    console.log(`missing ${c.file}`);
    continue;
  }
  const isClip = c.kind === 'clip' || c.kind === 'film' || /\.(mp4|webm|ogv|mov|mkv|mpe?g)$/i.test(src);
  const base = path.join(OUT, id);
  let extra = {};
  try {
    // best_seconds is a moment ("12") or a span ("7-11"): the excerpt centres on its middle
    const span = String(c.best_seconds ?? '0').match(/[\d.]+/g)?.map(Number) ?? [0];
    if (isClip) extra = await gradeClip(src, base, span.reduce((a, b) => a + b, 0) / span.length);
    else await gradePhoto(src, `${base}.webp`);
  } catch (e) {
    console.log(`failed ${c.file}: ${String(e.stderr ?? e.message).slice(0, 200)}`);
    continue;
  }
  const files = isClip ? [`${id}.mp4`, `${id}.webp`] : [`${id}.webp`];
  // how light the frame reads, so the edit can keep neighbouring cuts close in brightness
  const st = await sharp(path.join(OUT, `${id}.webp`)).greyscale().stats();
  extra.lum = +(st.channels[0].mean / 255).toFixed(3);
  const size = files.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
  bytes += size;
  shipped.push({ id, kind: isClip ? 'clip' : 'photo', year: c.year, moment: c.moment, ...extra, from: c.file, author: c.author, licence: c.licence, source: c.source_page });
  console.log(`${id} ${isClip ? 'clip ' : 'photo'} ${c.year} ${(size / 1e3).toFixed(0).padStart(4)} KB  ${c.moment}`);
}



fs.writeFileSync(
  path.join(OUT, 'credits.json'),
  JSON.stringify(shipped.map(({ id, kind, year, moment, from, author, licence, source }) => ({ id, kind, year, moment, from, author, licence, source })), null, 1),
);
fs.writeFileSync(
  LIB,
  `// Generated by scripts/build-history.mjs: the trip's reel, real moments in time order (credits: public/m/history/credits.json).\n` +
    `export type Moment = { id: string; kind: 'photo' | 'clip'; year: number; moment: string; lum: number };\n` +
    `export const HISTORY: Moment[] = ${JSON.stringify(shipped.map(({ id, kind, year, moment, lum }) => ({ id, kind, year, moment, lum })), null, 1)};\n`,
);
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${shipped.length} moments (${shipped.filter((s) => s.kind === 'clip').length} clips), ${(bytes / 1e6).toFixed(2)} MB; ${dropped} left out`);
