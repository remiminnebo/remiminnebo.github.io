// Builds the winking eye in the corner (public/m/eye.webp): the painted eyeball lifted out of the notch of the
// pink M (~/git/minnebo-ai/extra/pink-eyeball-m.png) with macOS subject lifting (scripts/lift-subject.swift), trimmed
// to itself and set on a transparent square.
//   node scripts/build-eye.mjs
import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EXTRA = path.join(os.homedir(), 'git/minnebo-ai/extra');
const SRC = path.join(EXTRA, 'pink-eyeball-m.png');
const CROP = path.join(EXTRA, 'eyeball.png');
const OUT = new URL('../public/m/eye.webp', import.meta.url).pathname;
const SIZE = 288;

// the eyeball sits in the M's notch, centred near (930, 664) with a radius of about 180
await sharp(SRC).extract({ left: 670, top: 404, width: 520, height: 520 }).png().toFile(CROP);
execFileSync('swift', [new URL('./lift-subject.swift', import.meta.url).pathname, CROP], { stdio: 'inherit' });

const rgb = await sharp(CROP).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const mask = await sharp(`${CROP}.mask.png`).greyscale().resize(rgb.info.width, rgb.info.height).raw().toBuffer();
const { width: W, height: H } = rgb.info;
const rgba = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) {
  rgba[i * 4] = rgb.data[i * 3];
  rgba[i * 4 + 1] = rgb.data[i * 3 + 1];
  rgba[i * 4 + 2] = rgb.data[i * 3 + 2];
  rgba[i * 4 + 3] = mask[i];
}
const trimmed = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).trim({ threshold: 1 }).png().toBuffer();
await sharp(trimmed)
  .resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp({ quality: 88, alphaQuality: 100 })
  .toFile(OUT);
console.log(`eye.webp ${SIZE}x${SIZE}`);
