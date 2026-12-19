// Regenerates the brand bitmaps from the site itself:
//   api/_assets/world-rest.jpg, world-on.jpg   the print, the box and the bare panel, at rest and brought forward
//   api/_assets/m-hero.png                     the M on its paper, as the first screen shows it, its eye open
//   public/og.jpg                              the default share card: the site's first screen, the M alone
//   public/favicon.svg, favicon-16.png, favicon-32.png, apple-touch-icon.png   the first M, cut out
// First render the layers (dev server on :3000): node scripts/capture-cards.mjs brand/capture
// Then, from the repo root:                      node scripts/brand.mjs brand/capture
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { W, H } from '../api/og-template.js';

const root = process.cwd();
const CAP = path.resolve(process.argv[2] || 'brand/capture');
const ASSETS = path.join(root, 'api', '_assets');
const PUB = path.join(root, 'public');
fs.mkdirSync(ASSETS, { recursive: true });

const PAPER = [243, 239, 230];
const card = (file) => sharp(path.join(CAP, file)).resize(W, H, { kernel: 'lanczos3' });

/** The first M of the series, cut out by its own signed distance (red: 128 + 4·d, positive inside). */
async function heroM(size) {
  const dir = path.join(PUB, 'm', 'mark');
  const col = await sharp(path.join(dir, '01.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const sdf = await sharp(path.join(dir, '01-sdf.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = col.info.width * col.info.height;
  const rgba = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const d = (sdf.data[i * 3] - 128) / 4;
    rgba[i * 4] = col.data[i * 3];
    rgba[i * 4 + 1] = col.data[i * 3 + 1];
    rgba[i * 4 + 2] = col.data[i * 3 + 2];
    rgba[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, d + 0.5)) * 255);
  }
  // trimmed to the M itself, then fitted square with a hair of room, so it fills the icon
  const trimmed = await sharp(rgba, { raw: { width: col.info.width, height: col.info.height, channels: 4 } })
    .trim({ threshold: 1 })
    .png()
    .toBuffer();
  const pad = Math.max(1, Math.round(size * 0.03));
  return sharp(trimmed)
    .resize(size - 2 * pad, size - 2 * pad, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } });
}

await (await card('rest.png')).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(ASSETS, 'world-rest.jpg'));
await (await card('on.png')).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(ASSETS, 'world-on.jpg'));
await (await card('card.png')).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(PUB, 'og.jpg'));
// the M as the first screen shows it, cut square from the 2× render with its paper round it
const [mx, my, mw] = JSON.parse(fs.readFileSync(path.join(CAP, 'stamp.json'), 'utf8')).map((v) => Math.round(v * 2));
await sharp(path.join(CAP, 'card.png'))
  .extract({ left: mx, top: my, width: mw, height: mw })
  .resize(420, 420, { kernel: 'lanczos3' })
  .png({ compressionLevel: 9, palette: true, quality: 92, dither: 0.6 })
  .toFile(path.join(ASSETS, 'm-hero.png'));

// the icons: the first M alone, cut out; on the paper for the home screen
for (const s of [16, 32]) {
  await (await heroM(s)).png({ compressionLevel: 9 }).toFile(path.join(PUB, `favicon-${s}.png`));
}
const fav = await (await heroM(128)).png({ compressionLevel: 9 }).toBuffer();
fs.writeFileSync(
  path.join(PUB, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image href="data:image/png;base64,${fav.toString('base64')}" width="128" height="128"/></svg>\n`,
);
const touch = await (await heroM(156)).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 3, background: { r: PAPER[0], g: PAPER[1], b: PAPER[2] } } })
  .composite([{ input: touch, left: 12, top: 12 }])
  .png({ compressionLevel: 9 })
  .toFile(path.join(PUB, 'apple-touch-icon.png'));

for (const f of ['api/_assets/world-rest.jpg', 'api/_assets/world-on.jpg', 'api/_assets/m-hero.png', 'public/og.jpg', 'public/favicon.svg']) {
  console.log(f, `${(fs.statSync(path.join(root, f)).size / 1e3).toFixed(0)} KB`);
}
