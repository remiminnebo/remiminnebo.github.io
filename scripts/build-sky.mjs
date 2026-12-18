// Builds the sky behind the print: a real photograph (CC0, see ~/git/minnebo-ai/sky/credits.json), cropped to a
// landscape band of cloud and open blue and made to loop: its last fifth is faded into its first, so the shader can
// drift it one way for ever, like weather, with no seam and no turning back.
//   node scripts/build-sky.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SRC = path.join(process.env.DECK_SRC ?? path.join(os.homedir(), 'git/minnebo-ai'), 'sky');
const out = new URL('../public/m/sky.webp', import.meta.url).pathname;
const img = sharp(path.join(SRC, 'sky.jpg'));
const { width, height } = await img.metadata();
const band = Math.round(width / 1.45);
const { data, info } = await img
  .extract({ left: 0, top: Math.round(height * 0.02), width, height: band })
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const B = Math.round(W * 0.22);
const W2 = W - B;
const loop = Buffer.alloc(W2 * H * 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W2; x++) {
    const o = (y * W2 + x) * 3, a = (y * W + x) * 3;
    if (x >= B) { data.copy(loop, o, a, a + 3); continue; }
    const t = x / B, w = t * t * (3 - 2 * t);
    const b = (y * W + x + W2) * 3;
    for (let c = 0; c < 3; c++) loop[o + c] = Math.round(data[b + c] * (1 - w) + data[a + c] * w);
  }
}
await sharp(loop, { raw: { width: W2, height: H, channels: 3 } }).resize(2560).webp({ quality: 80 }).toFile(out);
fs.copyFileSync(path.join(SRC, 'credits.json'), new URL('../public/m/sky-credits.json', import.meta.url).pathname);
console.log(`sky ${(fs.statSync(out).size / 1e3).toFixed(0)} KB, a ${W2}x${H} loop`);
