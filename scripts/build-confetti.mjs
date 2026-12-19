// Lifts the painted confetti off the first screen's picture so it can move (Confetti.tsx).
//
// Reads public/m/landing.webp (made by build-landing.mjs) and writes:
//   public/m/landing-plate.webp  the picture with the flecks in the sky and on the pink M painted out
//   public/m/confetti.webp       every lifted fleck, cut out with soft edges, packed into one sheet
//   public/m/confetti.json       where each fleck sits in the picture and where it is on the sheet
// A fleck is a small spot that stands out from a smooth patch of sky or of the M's flat pink, with that patch
// all round it. The flecks over the palms and the trees stay painted, and so does the confetti on the road,
// which has landed.
//   node scripts/build-confetti.mjs
import sharp from 'sharp';
import fs from 'node:fs';

const DIR = new URL('../public/m/', import.meta.url).pathname;
const { data, info } = await sharp(DIR + 'landing.webp').removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;
// the picture with every fleck smoothed away: what lies behind each spot
const bg = await sharp(DIR + 'landing.webp').removeAlpha().median(15).raw().toBuffer();

const sky = (r, g, b) => g - r > 30 && b - r > 45 && b > 150 && b - g < 75 && b - g > -5;
const pink = (r, g, b) => r > 170 && r - g > 70 && r - b > 55;
const ground = (r, g, b) => sky(r, g, b) || pink(r, g, b);
const rgb = (buf, p) => [buf[p * 3], buf[p * 3 + 1], buf[p * 3 + 2]];

// 1. spots that stand out from a sky or pink patch by more than its own brush texture (which stays under 15)
const cand = new Uint8Array(N);
const diff = new Uint16Array(N);
for (let p = 0; p < N; p++) {
  const [br, bgg, bb] = rgb(bg, p);
  if (!ground(br, bgg, bb)) continue;
  const [r, g, b] = rgb(data, p);
  diff[p] = Math.abs(r - br) + Math.abs(g - bgg) + Math.abs(b - bb);
  if (diff[p] > 35) cand[p] = 1;
}

// 2. join them into flecks; keep the small ones with sky or pink all round
const lab = new Int32Array(N).fill(-1);
const flecks = [];
for (let p = 0; p < N; p++) {
  if (!cand[p] || lab[p] >= 0) continue;
  const id = flecks.length, stack = [p], pts = [];
  lab[p] = id;
  while (stack.length) {
    const q = stack.pop();
    pts.push(q);
    const x = q % W, y = (q / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (cand[n] && lab[n] < 0) { lab[n] = id; stack.push(n); }
    }
  }
  flecks.push(pts);
}
const kept = [];
for (const pts of flecks) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const q of pts) {
    const x = q % W, y = (q / W) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (pts.length > 260 || x1 - x0 > 28 || y1 - y0 > 28) continue;
  if (pts.length === 1 && diff[pts[0]] < 60) continue;
  // paper, not a bit of palm frond, lamp post or fence: bright, or coloured. Judged on the fleck's heart, not its
  // rim, where it blends into the sky
  let top = 0;
  for (const q of pts) top = Math.max(top, diff[q]);
  const heart = pts.filter((q) => diff[q] >= top * 0.7);
  let mr = 0, mg = 0, mb = 0;
  for (const q of heart) { mr += data[q * 3]; mg += data[q * 3 + 1]; mb += data[q * 3 + 2]; }
  mr /= heart.length; mg /= heart.length; mb /= heart.length;
  const lum = 0.3 * mr + 0.59 * mg + 0.11 * mb;
  const hi = Math.max(mr, mg, mb), sat = hi ? (hi - Math.min(mr, mg, mb)) / hi : 0;
  // a dark or grey fleck is confetti only out in open sky: not near a palm or a tree, not one of the fence's
  // upright bars or down by the horizon among them
  if (lum < 80 || (sat < 0.2 && lum < 190)) {
    if (y1 > 585 || (y1 - y0 > 2.5 * (x1 - x0 + 1) && y1 - y0 > 7)) continue;
    let near = false;
    for (let y = y0 - 12; y <= y1 + 12 && !near; y++) for (let x = x0 - 12; x <= x1 + 12; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (!ground(...rgb(bg, y * W + x))) { near = true; break; }
    }
    if (near) continue;
  }
  let s = 0, n = 0;
  for (let y = y0 - 3; y <= y1 + 3; y++) for (let x = x0 - 3; x <= x1 + 3; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const q = y * W + x;
    if (cand[q]) continue;
    n++;
    if (ground(...rgb(data, q))) s++;
  }
  if (!n || s / n < 0.7) continue;
  kept.push({ pts, x0, y0, x1, y1 });
}

// 3. the plate: each fleck and a 2px halo round it filled from the sky or pink beside it; only from the same
// side, so the M's edge stays crisp where a fleck crossed it
const side = (r, g, b) => (sky(r, g, b) ? 1 : pink(r, g, b) ? 2 : 0);
const hole = new Uint8Array(N);
for (const f of kept) {
  for (const q of f.pts) {
    const x = q % W, y = (q / W) | 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) hole[ny * W + nx] = 1;
    }
  }
}
const plate = Buffer.from(data);
for (let p = 0; p < N; p++) {
  if (!hole[p]) continue;
  const x = p % W, y = (p / W) | 0;
  const mine = side(...rgb(bg, p));
  for (let r = 5; r <= 20; r += 5) {
    let sr = 0, sg = 0, sb = 0, sw = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx;
      if (hole[q]) continue;
      if (mine && r < 20 && side(...rgb(data, q)) !== mine) continue;
      const w = Math.exp(-(dx * dx + dy * dy) / (r * r * 0.5));
      sr += data[q * 3] * w; sg += data[q * 3 + 1] * w; sb += data[q * 3 + 2] * w; sw += w;
    }
    if (sw > 0.5) {
      const grain = ((x * 7 + y * 13) % 5) - 2; // the paint's faint tooth, so the patch isn't flat
      plate[p * 3] = Math.round(sr / sw + grain);
      plate[p * 3 + 1] = Math.round(sg / sw + grain);
      plate[p * 3 + 2] = Math.round(sb / sw + grain);
      break;
    }
  }
}

// 4. each fleck cut out: its colour against what's behind it gives the alpha, so the edges stay soft
const PAD = 2;
const sprites = kept.map((f) => {
  const bx0 = Math.max(0, f.x0 - PAD), by0 = Math.max(0, f.y0 - PAD);
  const bx1 = Math.min(W - 1, f.x1 + PAD), by1 = Math.min(H - 1, f.y1 + PAD);
  const w = bx1 - bx0 + 1, h = by1 - by0 + 1;
  let core = 0;
  for (const q of f.pts) {
    core += Math.abs(data[q * 3] - plate[q * 3]) + Math.abs(data[q * 3 + 1] - plate[q * 3 + 1]) + Math.abs(data[q * 3 + 2] - plate[q * 3 + 2]);
  }
  core = Math.max(40, (core / f.pts.length) * 0.8);
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = (by0 + y) * W + bx0 + x;
    if (!hole[q]) continue;
    const d = Math.abs(data[q * 3] - plate[q * 3]) + Math.abs(data[q * 3 + 1] - plate[q * 3 + 1]) + Math.abs(data[q * 3 + 2] - plate[q * 3 + 2]);
    const a = Math.min(1, d / core);
    if (a < 0.04) continue;
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      px[o + c] = Math.max(0, Math.min(255, Math.round(plate[q * 3 + c] + (data[q * 3 + c] - plate[q * 3 + c]) / a)));
    }
    px[o + 3] = Math.round(a * 255);
  }
  return { cx: bx0 + w / 2, cy: by0 + h / 2, w, h, px, area: f.pts.length };
});

// 5. pack them on shelves into one sheet, 2px apart so scaling never bleeds one into the next
const SHEET = 512, GAP = 2;
const order = sprites.map((_, i) => i).sort((a, b) => sprites[b].h - sprites[a].h);
let sx = GAP, sy = GAP, shelf = 0;
for (const i of order) {
  const s = sprites[i];
  if (sx + s.w + GAP > SHEET) { sx = GAP; sy += shelf + GAP; shelf = 0; }
  s.sx = sx; s.sy = sy;
  sx += s.w + GAP;
  shelf = Math.max(shelf, s.h);
}
const SH = sy + shelf + GAP;
const sheet = Buffer.alloc(SHEET * SH * 4);
for (const s of sprites) {
  for (let y = 0; y < s.h; y++) s.px.copy(sheet, ((s.sy + y) * SHEET + s.sx) * 4, y * s.w * 4, (y + 1) * s.w * 4);
}

await sharp(plate, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 84, smartSubsample: true, effort: 6 }).toFile(DIR + 'landing-plate.webp');
await sharp(sheet, { raw: { width: SHEET, height: SH, channels: 4 } }).webp({ quality: 76, alphaQuality: 70, effort: 6 }).toFile(DIR + 'confetti.webp');
const r1 = (v) => Math.round(v * 10) / 10;
fs.writeFileSync(DIR + 'confetti.json', JSON.stringify({
  w: W, h: H,
  // per fleck: centre x, centre y, sheet x, sheet y, width, height, painted area in px
  p: sprites.flatMap((s) => [r1(s.cx), r1(s.cy), s.sx, s.sy, s.w, s.h, s.area]),
}));
console.log(`confetti: ${sprites.length} flecks lifted, sheet ${SHEET}x${SH}`);
