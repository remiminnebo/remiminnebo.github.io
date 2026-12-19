// Builds the trip's cut-show, "revolutions in intelligence": real film of the human mind at work (the launch, the
// engine on its stand, the living cell under the microscope, the machine room, the Earth seen whole), public domain or
// CC0 only, graded so it cuts together as one reel. Film only: if it doesn't move, it doesn't go in, so photographs in
// the credits are passed over. Nothing moves that the camera didn't: each clip plays as it was shot.
//
// Two grades, chosen per source by how much colour it really carries (see colourfulness below; a credits entry can
// force it with "color": true or false):
//   - colour sources stay in colour and come out vivid: a filmic contrast curve on each channel, richer saturation
//     (thin colour gains most, so loud colour never tears), the deepest shadows leaning into the house's blue-black
//     (#0b1430) and the brightest lights toward the paper (#f3efe6), with the blues and greens of the Earth kept true;
//   - black-and-white sources keep the print's duotone: shadows crushed into a blue-black, the middle in the house's
//     royal blue, highlights the warm paper.
// Both carry a soft warm halation round the lights, and each frame's levels are evened first (black and white
// points, then its middle brought to one grey, then its mean held inside one band), so the cuts never jump hard from
// dark to light.
//
//   node scripts/build-history.mjs
//
// Reads ~/git/minnebo-ai/history/credits.json ({file, moment, year, author, licence, source_page, kind,
// best_seconds, color?, trim?, balance?}); kind 'film'/'clip' is what ships (clips live in history/footage/); trim is
// [top, right, bottom, left], fractions cut from the frame's edges (a sign, a caption, an archive's mark), and
// balance: true takes a faded print's colour cast out before the grade.
// best_seconds may be a moment or a span, "7-11", and a clip ships as a short excerpt round its middle. Writes
// public/m/history/NN.mp4 (long side up to 720, muted, faststart), NN.webp (its graded middle frame, the poster the
// player preloads and falls back to), credits.json (what ships, and from where), and src/lib/history.ts (the reel,
// in time order, each moment marked colour or not). DRAFT=1 builds from unverified entries too, for local trials only.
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
// every cut is a flash, so a clip needs only a short, strong excerpt
const CLIP_SECONDS = 1.8;
const isFilm = (c) => c.kind === 'clip' || c.kind === 'film' || /\.(mp4|webm|ogv|mov|mkv|mpe?g)$/i.test(c.file);

// left out on purpose, whatever their licence: too graphic, too close to another moment, too bare to hold the
// screen at the cut's speed (the Wright film is mostly white sky), or off the reel's subject (the first cut's social
// and war history; this reel is the mind's inventions)
const OFF_SUBJECT = ['03-suffrage-amsterdam', '04-hindenburg', '06-berlin-airlift', '05-crossroads-baker'];
const SKIP = new Set(
  ['pale-blue-dot', '02-wright-onboard-flight', ...OFF_SUBJECT, ...(process.env.SKIP ?? '').split(',')]
    .map((s) => s.trim())
    .filter(Boolean),
);

const free = (lic = '') => /public domain|\bpd\b|pd-|cc0|cc-zero|no known copyright/i.test(lic);

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const lumN = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ————— colour or black and white —————
// How far each pixel's colour strays from the average colour of its own brightness (95th percentile, in 8-bit
// opponent units). A toned print, sepia or cyanotype, has one hue that follows its tone and scores near nothing; a
// colour photograph has different hues at the same brightness, even when most of the frame is black space.
const COLOUR_AT = 12;
function colourfulness(data) {
  const n = Math.floor(data.length / 3), B = 16;
  const L = new Float32Array(n), RG = new Float32Array(n), YB = new Float32Array(n);
  const sr = new Float64Array(B), sy = new Float64Array(B), cnt = new Float64Array(B);
  for (let i = 0; i < n; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    L[i] = luma(r, g, b);
    RG[i] = r - g;
    YB[i] = 0.5 * (r + g) - b;
    const k = Math.min(B - 1, Math.floor(L[i] * B));
    sr[k] += RG[i]; sy[k] += YB[i]; cnt[k]++;
  }
  const res = [];
  for (let i = 0; i < n; i++) {
    if (L[i] < 0.06 || L[i] > 0.97) continue;
    const k = Math.min(B - 1, Math.floor(L[i] * B));
    res.push(Math.hypot(RG[i] - sr[k] / cnt[k], YB[i] - sy[k] / cnt[k]));
  }
  if (!res.length) return 0;
  res.sort((a, b) => a - b);
  return res[Math.floor(res.length * 0.95)];
}

// ————— the black-and-white grade —————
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
const levelled = (v, { bp, wp, gamma }) => Math.pow(clamp((v - bp) / (wp - bp)), gamma);
/** one luminance (0–1) through levels, the S-curve, and on to the tritone */
const gradeY = (y, lv) => tone(scurve(levelled(y, lv)));

// ————— the colour grade —————
const DEEP = [11, 20, 48].map((v) => v / 255); // the house's blue-black, #0b1430
const PAPER = [243, 239, 230].map((v) => v / 255); // the paper, #f3efe6
const DEEP_HUE = DEEP.map((v) => v / lumN(DEEP));
const PAPER_HUE = PAPER.map((v) => v / lumN(PAPER));
// a filmic curve on each channel: a firm toe, a soft shoulder, and the colour that contrast brings with it
const F0 = 1 / (1 + Math.exp(2.6)), F1 = 1 / (1 + Math.exp(-2.6));
const film = (x) => x + ((1 / (1 + Math.exp(-5.2 * (x - 0.5))) - F0) / (F1 - F0) - x) * 0.75;
/** one sRGB pixel (0–255) through levels, the film curve, saturation and the split tone; back as 0–255 */
function gradeRGB(r, g, b, lv) {
  let c = [r, g, b].map((v) => film(levelled(v / 255, lv)));
  const y = lumN(c);
  // richer colour: thin colour gains most, so what is already loud doesn't tear
  const spread = Math.max(...c) - Math.min(...c);
  const k = 1.2 + 0.26 * (1 - smooth(0, 0.5, spread));
  c = c.map((v) => y + (v - y) * k);
  // back inside the gamut by easing toward grey, never by clipping one channel, which would twist the hue
  const hi = Math.max(...c), lo = Math.min(...c);
  let t = 1;
  if (hi > 1 && hi > y) t = Math.min(t, (1 - y) / (hi - y));
  if (lo < 0 && y > lo) t = Math.min(t, y / (y - lo));
  if (t < 1) c = c.map((v) => y + (v - y) * t);
  // the split tone, held to the ends so the Earth's blues and greens stay true: the deepest shadows lean into the
  // house's blue-black, the brightest lights toward the paper
  const ws = 0.24 * (1 - smooth(0, 0.32, y)) ** 2;
  const wh = 0.16 * smooth(0.72, 1, y);
  c = c.map((v, i) => v + ws * (y * DEEP_HUE[i] - v) + wh * (y * PAPER_HUE[i] - v));
  // and true black lifts a hair, into the blue-black
  c = c.map((v, i) => v + (1 - y) ** 8 * DEEP[i] * 0.45);
  return c.map((v) => clamp(v) * 255);
}

// ————— evening the levels —————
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
// every frame's mean brightness is then held inside one band, so a night sky never cuts straight to snow; colour
// is lifted less far (a lifted black turns to grey haze in colour) and never by a gamma under 0.62
const BAND = { bw: { lo: 0.27, hi: 0.55, floor: 0.3 }, colour: { lo: 0.24, hi: 0.55, floor: 0.62 } };
function fitLevels(hist, total, colour) {
  const lv = levelsFrom(hist, total);
  const { lo: LO, hi: HI, floor } = colour ? BAND.colour : BAND.bw;
  if (colour) lv.gamma = Math.max(floor, Math.min(1.6, lv.gamma));
  const mean = (g) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      if (!hist[v]) continue;
      const lvg = { ...lv, gamma: g };
      acc += hist[v] * (colour ? luma(...gradeRGB(v, v, v, lvg)) : luma(...gradeY(v / 255, lvg)));
    }
    return acc / total;
  };
  const m = mean(lv.gamma);
  if (m >= LO && m <= HI) return lv;
  const want = m < LO ? LO : HI;
  let lo = m < LO ? floor : lv.gamma, hi = m < LO ? lv.gamma : 3; // smaller gamma lifts, larger darkens
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (mean(mid) > want) lo = mid;
    else hi = mid;
  }
  return { ...lv, gamma: (lo + hi) / 2 };
}

// ————— film —————
/** a level-8 Hald CLUT (512 × 512) that carries one clip's whole grade */
async function haldFor(lv, colour, out, gain = [1, 1, 1]) {
  const N = 64, W = 512;
  const buf = Buffer.alloc(W * W * 3);
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const i = r + g * N + b * N * N;
    const [R, G, B] = [r, g, b].map((v, k) => Math.min(255, (v / (N - 1)) * 255 * gain[k]));
    const c = colour ? gradeRGB(R, G, B, lv) : gradeY(luma(R, G, B), lv);
    buf[i * 3] = c[0]; buf[i * 3 + 1] = c[1]; buf[i * 3 + 2] = c[2];
  }
  await sharp(buf, { raw: { width: W, height: W, channels: 3 } }).png().toFile(out);
}

const ff = (args) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });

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
  // only a real border is cut, and never most of the picture; a border is even on both sides (a letterbox or
  // pillarbox), so the black of space above a planet's limb stays in the picture
  if (w * h < W * H * 0.55 || (w >= W - 4 && h >= H - 4)) return '';
  if (Math.abs(x - (W - w - x)) > W * 0.04 || Math.abs(y - (H - h - y)) > H * 0.04) return '';
  return `crop=${w}:${h}:${x}:${y},`;
}

/** grey-world gains for a faded print: each channel's mean brought to the frame's mean luminance, within reason */
function balanceFrom(px) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i + 2 < px.length; i += 3) {
    const y = luma(px[i], px[i + 1], px[i + 2]);
    if (y < 0.08 || y > 0.95) continue;
    sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; n++;
  }
  if (!n) return [1, 1, 1];
  const m = sum.map((v) => v / n), y = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]);
  return m.map((v) => Math.min(1.35, Math.max(0.75, y / v)));
}

async function gradeClip(file, outBase, best = 0, force, trim, balance, len = CLIP_SECONDS) {
  const total = probeDuration(file);
  const dur = Math.min(len, total || len);
  const start = Math.max(0, Math.min(Math.max(0, (best || 0) - dur / 2), Math.max(0, total - dur)));
  const crop = trim
    ? `crop=iw*${1 - trim[1] - trim[3]}:ih*${1 - trim[0] - trim[2]}:iw*${trim[3]}:ih*${trim[0]},`
    : cropFor(file, start, dur);
  // the excerpt, sampled small: its colour, then its luminance for the levels
  const raw = path.join(TMP, 'probe.rgb');
  ff(['-ss', `${start}`, '-t', `${dur}`, '-i', file, '-vf', `${crop}fps=6,scale=160:-2`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', raw]);
  const px = fs.readFileSync(raw);
  const colour = force ?? colourfulness(px) >= COLOUR_AT;
  // a faded print (the old Eastmancolor gone pink) can ask for its cast to be taken out first
  const gain = colour && balance ? balanceFrom(px) : [1, 1, 1];
  const hist = new Uint32Array(256);
  const n = Math.floor(px.length / 3);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [0, 1, 2].map((k) => Math.min(255, px[i * 3 + k] * gain[k]));
    hist[Math.round(luma(r, g, b) * 255)]++;
  }
  const lv = fitLevels(hist, n, colour);
  const hald = path.join(TMP, 'hald.png');
  await haldFor(lv, colour, hald, gain);
  // halation: the duotone glows from its warm channel; colour glows from its luminance, tinted warm, so a red
  // never bleeds red
  const glow = colour
    ? "[b]format=gray,lut=y='max(0,(val-204)*5)',format=gbrp,colorchannelmixer=rr=0.5:gg=0.3:bb=0.15,gblur=sigma=9,format=gbrp[h];"
    : "[b]lutrgb=r='max(0,(val-200)*4.6)':g='max(0,(val-200)*2.7)':b='max(0,(val-200)*1.3)',format=gbrp,gblur=sigma=9,format=gbrp[h];";
  const chain =
    // the picture alone: the archive's watermark or the film's black bars cut away
    `[0:v]${crop}` +
    // long side up to 720, and never blown up past one and a half times: old film has no more to give
    "fps=24,scale=w='if(gte(iw,ih),min(720,iw*1.5),-2)':h='if(gte(iw,ih),-2,min(720,ih*1.5))':flags=lanczos," +
    'scale=trunc(iw/2)*2:trunc(ih/2)*2,' +
    'deflicker=size=7:mode=am,format=rgb24[v];[v][1:v]haldclut=interp=tetrahedral,format=gbrp[g];' +
    // planar RGB on both sides of the blend: mixed formats there scramble the channels
    `[g]split[a][b];${glow}` +
    '[a][h]blend=all_mode=screen,format=yuv420p[o]';
  const mp4 = `${outBase}.mp4`;
  // no clip over ~350 KB: grainy film costs bits, so it gives a little quality back until it fits
  for (const crf of [23, 26, 29, 32, 35, 38]) {
    ff([
      '-ss', `${start}`, '-t', `${dur}`, '-i', file, '-i', hald, '-filter_complex', chain, '-map', '[o]', '-an',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', `${crf}`, '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', mp4,
    ]);
    if (fs.statSync(mp4).size <= 350e3) break;
  }
  // the still it falls back to: the excerpt's middle frame, through the same grade
  const still = path.join(TMP, 'still.png');
  ff(['-ss', `${dur / 2}`, '-i', mp4, '-frames:v', '1', still]);
  await sharp(still).webp(colour ? { quality: 64, smartSubsample: true } : { quality: 62 }).toFile(`${outBase}.webp`);
  return { colour, start: +start.toFixed(2), dur: +dur.toFixed(2) };
}

// ————— the reel —————
const credits = JSON.parse(fs.readFileSync(CREDITS, 'utf8'));
const entries = credits
  .filter((c) => isFilm(c) && (DRAFT || free(c.licence)) && !SKIP.has(c.file) && !SKIP.has(path.parse(c.file).name))
  .map((c) => ({ ...c, year: +String(c.year).match(/-?\d{3,4}/)?.[0] }))
  .filter((c) => Number.isFinite(c.year))
  .sort((a, b) => a.year - b.year);
const dropped = credits.filter(isFilm).length - entries.length;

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
  const force = typeof c.color === 'boolean' ? c.color : undefined;
  const base = path.join(OUT, id);
  let extra = {};
  try {
    // best_seconds is a moment ("12") or a span ("7-11"): the excerpt centres on its middle
    const span = String(c.best_seconds ?? '0').match(/[\d.]+/g)?.map(Number) ?? [0];
    extra = await gradeClip(src, base, span.reduce((a, b) => a + b, 0) / span.length, force, c.trim, c.balance);
  } catch (e) {
    console.log(`failed ${c.file}: ${String(e.stderr ?? e.message).slice(0, 200)}`);
    continue;
  }
  const files = [`${id}.mp4`, `${id}.webp`];
  // how light the frame reads, so the edit can keep neighbouring cuts close in brightness
  const st = await sharp(path.join(OUT, `${id}.webp`)).greyscale().stats();
  extra.lum = +(st.channels[0].mean / 255).toFixed(3);
  const size = files.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
  bytes += size;
  shipped.push({ id, kind: 'clip', year: c.year, moment: c.moment, ...extra, from: c.file, author: c.author, licence: c.licence, source: c.source_page });
  console.log(`${id} ${extra.colour ? 'colour' : 'b&w   '} ${c.year} ${(size / 1e3).toFixed(0).padStart(4)} KB  ${c.moment}`);
}

fs.writeFileSync(
  path.join(OUT, 'credits.json'),
  JSON.stringify(shipped.map(({ id, kind, year, moment, from, author, licence, source }) => ({ id, kind, year, moment, from, author, licence, source })), null, 1),
);
fs.writeFileSync(
  LIB,
  `// Generated by scripts/build-history.mjs: the trip's reel, real moments in time order, each in colour or the duotone (credits: public/m/history/credits.json).\n` +
    `export type Moment = { id: string; kind: 'photo' | 'clip'; year: number; moment: string; lum: number; color: boolean };\n` +
    `export const HISTORY: Moment[] = ${JSON.stringify(shipped.map(({ id, kind, year, moment, lum, colour }) => ({ id, kind, year, moment, lum, color: colour })), null, 1)};\n`,
);
fs.rmSync(TMP, { recursive: true, force: true });
const nColour = shipped.filter((s) => s.colour).length;
console.log(
  `${shipped.length} clips (${nColour} colour, ${shipped.length - nColour} b&w), ` +
    `${(bytes / 1e6).toFixed(2)} MB; ${dropped} left out`,
);
