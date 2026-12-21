// Builds the first screen's picture (public/m/landing.avif, and landing.webp for browsers without AVIF) from ~/git/minnebo-ai/extra/landing-boulevard.webp:
// the pink M on the palm boulevard, with its writing taken out. The street sign's letters are painted over in the
// plate's own blue and MINNEBO is painted on it instead, in white, a little uneven, like the rest of the picture;
// the signature in the bottom right corner is covered with a patch of the asphalt beside it, feathered in.
//   node scripts/build-landing.mjs && node scripts/build-confetti.mjs   (the second lifts the confetti so it can move)
import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';

const SRC = path.join(os.homedir(), 'git/minnebo-ai/extra/landing-boulevard.webp');
const OUT = new URL('../public/m/landing.webp', import.meta.url).pathname;

const { data, info } = await sharp(SRC).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const at = (x, y) => (y * W + x) * 3;

// a soft-edged rectangle: 1 inside, falling to 0 over `feather` px
const weight = (x, y, r, feather) => {
  const dx = Math.max(r.x0 - x, x - r.x1, 0);
  const dy = Math.max(r.y0 - y, y - r.y1, 0);
  const d = Math.hypot(dx, dy);
  return d >= feather ? 0 : 1 - d / feather;
};

// the street sign: the letters sit inside the plate's border; fill them with the plate's median blue, and a faint
// grain from the plate itself so the fill isn't flat
const sign = { x0: 1048, y0: 382, x1: 1097, y1: 398 };
const plate = [];
for (let y = 380; y <= 400; y++) for (const x of [1044, 1045, 1099, 1100]) plate.push(at(x, y));
for (let x = 1046; x <= 1098; x++) for (const y of [380, 399]) plate.push(at(x, y));
const med = [0, 1, 2].map((c) => plate.map((i) => data[i + c]).sort((a, b) => a - b)[plate.length >> 1]);
for (let y = sign.y0 - 3; y <= sign.y1 + 3; y++) {
  for (let x = sign.x0 - 3; x <= sign.x1 + 3; x++) {
    const w = weight(x, y, sign, 3);
    if (!w) continue;
    const i = at(x, y);
    const g = ((x * 7 + y * 13) % 5) - 2;
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - w) + (med[c] + g) * w);
  }
}

// the signature: copy the asphalt from just left of it, feathered in
const sig = { x0: 1396, y0: 772, x1: W - 1, y1: 813 };
const shift = 66; // px to the left: plain road, no confetti
for (let y = sig.y0 - 6; y <= Math.min(info.height - 1, sig.y1 + 6); y++) {
  for (let x = sig.x0 - 6; x < W; x++) {
    const w = weight(x, y, sig, 6);
    if (!w) continue;
    const i = at(x, y);
    const j = at(x - shift, y);
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - w) + data[j + c] * w);
  }
}

// MINNEBO on the sign: drawn at 8x in a condensed sign face, each letter tilted and lifted a hair, then brought
// down to size with a little softness and a streaky brush texture in the white
const K = 8;
const box = { x: 1046, y: 381, w: 53, h: 18 };
const tilt = [-1.6, 0.9, -0.6, 1.4, -1.1, 0.7, -0.9];
const lift = [0.3, -0.4, 0.2, -0.2, 0.4, -0.3, 0.1].map((v) => v * K);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w * K}" height="${box.h * K}">
  <text x="${(box.w * K) / 2}" y="${13.6 * K}" text-anchor="middle" font-family="Arial Narrow" font-weight="bold"
    font-size="${12.4 * K}" letter-spacing="${0.35 * K}" fill="#f2efe6" rotate="${tilt.join(' ')}"
    dy="${lift.map((v, i) => (i ? v - lift[i - 1] : v)).join(' ')}">MINNEBO</text>
</svg>`;
const big = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
// the brush: the white thins in streaks along the stroke direction, and here and there the blue shows through
const bw = big.info.width, bh = big.info.height;
for (let y = 0; y < bh; y++) {
  const streak = 0.84 + 0.16 * Math.sin(y * 0.9 + Math.sin(y * 0.23) * 2.0);
  for (let x = 0; x < bw; x++) {
    const i = (y * bw + x) * 4 + 3;
    const grain = 0.9 + 0.1 * Math.sin(x * 0.37 + y * 0.11) * Math.sin(x * 0.07 - y * 0.29);
    big.data[i] = Math.round(big.data[i] * Math.min(1, streak * grain));
  }
}
const letters = await sharp(big.data, { raw: { width: bw, height: bh, channels: 4 } })
  .resize(box.w, box.h, { kernel: 'lanczos3' })
  .blur(0.35)
  .png()
  .toBuffer();

// flattened once, then written twice: AVIF for the page (half the bytes, it's what the first screen waits for on a
// slow line) and WebP for browsers without AVIF
const flat = await sharp(data, { raw: { width: W, height: info.height, channels: 3 } })
  .composite([{ input: letters, left: box.x, top: box.y }])
  .png()
  .toBuffer();
await sharp(flat).webp({ quality: 84, smartSubsample: true }).toFile(OUT);
await sharp(flat).avif({ quality: 45, effort: 6 }).toFile(OUT.replace(/\.webp$/, '.avif'));
console.log(`landing.webp + landing.avif ${W}x${info.height}`);
