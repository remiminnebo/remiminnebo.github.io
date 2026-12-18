// Regenerates the brand bitmaps from the site's own pieces:
//   api/_assets/world-rest.jpg, world-on.jpg   the sky printed in the house blue, the black box, the paper panel
//                                              (at rest and brought forward), for the share cards
//   api/_assets/m-hero.png                     the first M of the series, cut out, for the cards
//   public/og.jpg                              the default share card (the site's first screen)
//   public/favicon.svg, favicon-16.png, favicon-32.png, apple-touch-icon.png
// Run from the repo root after scripts/build-marks.mjs: node scripts/brand.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { W, H, stageFor, buildOgSvg } from '../api/og-template.js';

const root = process.cwd();
const ASSETS = path.join(root, 'api', '_assets');
const PUB = path.join(root, 'public');
fs.mkdirSync(ASSETS, { recursive: true });

const PAPER = [243, 239, 230];
const LINE = [18, 17, 20];
const INK = [31 / 255, 95 / 255, 174 / 255];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The sky as the shader prints it: the photograph's blues drawn toward the house blue, a faint newsprint screen. */
async function sky(st) {
  const [bx, by, bw, bh] = st.print;
  const { data, info } = await sharp(path.join(PUB, 'm', 'sky.webp'))
    .resize(bw, bh, { fit: 'cover', position: 'top' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) out.set(PAPER, i * 3);
  const ang = 0.26, ca = Math.cos(ang), sa = Math.sin(ang), pitch = 4.8;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = (y * bw + x) * 3;
      let c = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      const k = smooth(0.3, 0.98, l);
      const duo = [0, 1, 2].map((j) => INK[j] * 0.85 * (1 - k) + [1, 0.975, 0.962][j] * k);
      const amt = 0.5 + (0.16 - 0.5) * smooth(0.55, 0.92, l);
      c = c.map((v, j) => v + (duo[j] - v) * amt);
      // the screen: dots on a rotated grid, as big as the tone is dark, pressed in very lightly
      const u = (x * ca - y * sa) / pitch, v = (x * sa + y * ca) / pitch;
      const fx = u - Math.floor(u) - 0.5, fy = v - Math.floor(v) - 0.5;
      const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      const r = Math.sqrt(Math.max(0, 1 - lum)) * 0.56;
      const dot = smooth(r + 0.06, r - 0.06, Math.hypot(fx, fy));
      c = c.map((val) => val * (1 - 0.07 * (dot - (1 - lum))));
      const o = ((y + by) * W + (x + bx)) * 3;
      out[o] = Math.round(Math.min(1, Math.max(0, c[0])) * 255);
      out[o + 1] = Math.round(Math.min(1, Math.max(0, c[1])) * 255);
      out[o + 2] = Math.round(Math.min(1, Math.max(0, c[2])) * 255);
    }
  }
  return out;
}

/** The drawing as SVG: the facade's grid in the band, the walls one level deep, the mouth, the print's edge, each
 *  black line on its own lane of bare paper, and the panel. */
function drawing(st, panel) {
  const [bx, by, bw, bh] = st.print;
  const [mx, my, mw, mh] = st.mouth;
  const [rx, ry, rw, rh] = panel;
  const c = st.cell;
  const segs = [];
  for (let k = -Math.ceil((mx - bx) / c); mx + k * c <= bx + bw; k++) segs.push([mx + k * c, by, mx + k * c, by + bh]);
  for (let k = -Math.ceil((my - by) / c); my + k * c <= by + bh; k++) segs.push([bx, my + k * c, bx + bw, my + k * c]);
  const walls = [];
  for (let i = 0; i <= st.nx; i++) {
    walls.push([mx + i * c, my, rx + (i * rw) / st.nx, ry]);
    walls.push([mx + i * c, my + mh, rx + (i * rw) / st.nx, ry + rh]);
  }
  for (let j = 0; j <= st.ny; j++) {
    walls.push([mx, my + j * c, rx, ry + (j * rh) / st.ny]);
    walls.push([mx + mw, my + j * c, rx + rw, ry + (j * rh) / st.ny]);
  }
  const path = (list) => list.map(([a, b, x, y]) => `M${a.toFixed(1)} ${b.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const paper = `rgb(${PAPER.join(',')})`;
  const ink = `rgb(${LINE.join(',')})`;
  const band = `M${bx} ${by}h${bw}v${bh}h${-bw}Z M${mx} ${my}v${mh}h${mw}v${-mh}Z`;
  const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><clipPath id="band"><path d="${band}" clip-rule="evenodd"/></clipPath></defs>
  <g fill="none" stroke-linecap="butt">
    <g clip-path="url(#band)"><path d="${path(segs)}" stroke="${paper}" stroke-width="8"/></g>
    <path d="${path(walls)}" stroke="${paper}" stroke-width="8"/>
    <path d="${rect(mx, my, mw, mh)} ${rect(bx, by, bw, bh)}" stroke="${paper}" stroke-width="9"/>
    <g clip-path="url(#band)"><path d="${path(segs)}" stroke="${ink}" stroke-width="3"/></g>
    <path d="${path(walls)}" stroke="${ink}" stroke-width="3"/>
    <path d="${rect(mx, my, mw, mh)} ${rect(bx, by, bw, bh)}" stroke="${ink}" stroke-width="4"/>
  </g>
  <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${paper}" stroke="#1c1b1f" stroke-width="1.2"/>
</svg>`;
}

async function world(st, panel, file) {
  const base = await sky(st);
  await sharp(base, { raw: { width: W, height: H, channels: 3 } })
    .composite([{ input: Buffer.from(drawing(st, panel)) }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(path.join(ASSETS, file));
}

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
  return sharp(rgba, { raw: { width: col.info.width, height: col.info.height, channels: 4 } }).resize(size, size);
}

const st = stageFor(W, H);
await world(st, st.rest, 'world-rest.jpg');
await world(st, st.on, 'world-on.jpg');
await (await heroM(420)).png({ compressionLevel: 9, palette: true, quality: 90, dither: 0.5 }).toFile(path.join(ASSETS, 'm-hero.png'));

await sharp(Buffer.from(buildOgSvg({}))).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(PUB, 'og.jpg'));

// the icons: the M alone, on the paper for the home screen
for (const s of [16, 32]) {
  await (await heroM(s)).png({ compressionLevel: 9 }).toFile(path.join(PUB, `favicon-${s}.png`));
}
const fav64 = await (await heroM(64)).png({ compressionLevel: 9 }).toBuffer();
fs.writeFileSync(
  path.join(PUB, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><image href="data:image/png;base64,${fav64.toString('base64')}" width="64" height="64"/></svg>\n`,
);
const touch = await (await heroM(150)).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 3, background: { r: PAPER[0], g: PAPER[1], b: PAPER[2] } } })
  .composite([{ input: touch, left: 15, top: 15 }])
  .png({ compressionLevel: 9 })
  .toFile(path.join(PUB, 'apple-touch-icon.png'));

for (const f of ['api/_assets/world-rest.jpg', 'api/_assets/world-on.jpg', 'api/_assets/m-hero.png', 'public/og.jpg']) {
  console.log(f, `${(fs.statSync(path.join(root, f)).size / 1e3).toFixed(0)} KB`);
}
