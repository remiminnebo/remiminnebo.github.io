// Regenerates the brand bitmaps from brand/planet-1200.png (a frame of the
// site's planet shader, transparent outside the disc):
//   api/_assets/planet.png, planet-inv.png  — for the share card
//   public/favicon.svg, favicon-16/32.png, apple-touch-icon.png
// Run from the repo root: node scripts/brand.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import opentype from 'opentype.js';

const root = process.cwd();
const SRC = path.join(root, 'brand', 'planet-1200.png');
const FILL = 1076 / 1200; // disc diameter / image width
const INK = '#0b0d13';

/** RGB inverse with the alpha kept: what white `difference` shows. */
async function inverted(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
  return sharp(data, { raw: info });
}

async function planetAssets() {
  const size = 560;
  const base = sharp(SRC).resize(size, size);
  const out = path.join(root, 'api', '_assets');
  fs.mkdirSync(out, { recursive: true });
  await base.clone().png({ compressionLevel: 9, palette: true, quality: 92, dither: 0.6 }).toFile(path.join(out, 'planet.png'));
  const inv = await inverted(await base.clone().png().toBuffer());
  await inv.png({ compressionLevel: 9, palette: true, quality: 92, dither: 0.6 }).toFile(path.join(out, 'planet-inv.png'));
}

function loadFont(file) {
  const buf = fs.readFileSync(path.join(root, 'api', '_fonts', file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

/** The icon: an "m" in Inter Black across the planet, cut by difference. */
async function iconSvg({ background = null } = {}) {
  const px = 160; // embedded raster size
  const b64 = async (s) => (await s.png({ compressionLevel: 9, palette: true }).toBuffer()).toString('base64');
  const img = await b64(sharp(SRC).resize(px, px));
  const inv = await b64(await inverted(await sharp(SRC).resize(px, px).png().toBuffer()));

  const font = loadFont('sans-black.woff');
  const g = font.charToGlyph('m');
  // 32-unit canvas: disc of radius 11.6 at the centre; the m runs past it
  const R = 11.6;
  const size = 32.5;
  const w = (g.advanceWidth / font.unitsPerEm) * size;
  const bb = g.getPath(0, 0, size).getBoundingBox();
  const x = 16 - (bb.x1 + bb.x2) / 2;
  const y = 16 - (bb.y1 + bb.y2) / 2;
  const d = g.getPath(x, y, size).toPathData(2);
  const iw = (2 * R) / FILL;
  const at = `x="${16 - iw / 2}" y="${16 - iw / 2}" width="${iw}" height="${iw}"`;
  void w;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <defs><clipPath id="m"><path d="${d}"/></clipPath></defs>
  ${background ? `<rect width="32" height="32" fill="${background}"/>` : ''}
  <image href="data:image/png;base64,${img}" ${at}/>
  <path d="${d}" fill="${INK}"/>
  <image href="data:image/png;base64,${inv}" ${at} clip-path="url(#m)"/>
</svg>
`;
}

async function favicons() {
  const pub = path.join(root, 'public');
  const svg = await iconSvg();
  fs.writeFileSync(path.join(pub, 'favicon.svg'), svg);
  for (const s of [16, 32]) {
    await sharp(Buffer.from(svg), { density: (72 * s) / 32 * 4 }).resize(s, s).png().toFile(path.join(pub, `favicon-${s}.png`));
  }
  const touch = await iconSvg({ background: '#f4f2ec' });
  await sharp(Buffer.from(touch), { density: (72 * 180) / 32 * 2 }).resize(180, 180).flatten({ background: '#f4f2ec' }).png().toFile(path.join(pub, 'apple-touch-icon.png'));
}

await planetAssets();
await favicons();
console.log('brand assets written');
