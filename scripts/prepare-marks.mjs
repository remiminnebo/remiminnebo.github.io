// Prepares the M's that need work before scripts/build-marks.mjs can cut them, writing them to
// ~/git/minnebo-ai/extra (where build-marks finds them by name):
//   stamp-m-0, -2, -3   the postage-stamp M's, cropped just inside their perforation, then their M lifted out with
//                       scripts/lift-subject.swift (<name>.mask.png beside each). stamp-m-3 is then cut off at its
//                       base line, so the outline's legs below it and the scraps of sea at its foot go.
//   metamorph-m-3.png   the zebra/pink/blue M with the painter's signature taken off its blue leg: the signature's
//                       strokes are filled row by row from the blue on either side, which keeps the leg's shading.
//   node scripts/prepare-marks.mjs && node scripts/build-marks.mjs && node scripts/order-marks.mjs && node scripts/build-marks.mjs
import sharp from 'sharp';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(os.homedir(), 'git/minnebo-ai');
const EXTRA = path.join(ROOT, 'extra');
const BATCH = path.join(ROOT, '1ste batch');

// ---- the stamps ----
const STAMP = 'a_heavy_geometric_capital_letter_M_on_a_perforated_postage_st_c11322f8-752a-489c-9420-016c7f4e1a3a_';
const stamps = [0, 2, 3];
for (const n of stamps) {
  const src = path.join(BATCH, `${STAMP}${n}.png`);
  const m = await sharp(src).metadata();
  const p = Math.round(m.width * 0.09);
  await sharp(src)
    .extract({ left: p, top: p, width: m.width - 2 * p, height: m.height - 2 * p })
    .png()
    .toFile(path.join(EXTRA, `stamp-m-${n}.png`));
}
execFileSync('swift', [new URL('./lift-subject.swift', import.meta.url).pathname, ...stamps.map((n) => path.join(EXTRA, `stamp-m-${n}.png`))], {
  stdio: 'inherit',
});

// stamp-m-3: everything below the base line goes (the line itself runs from row 612 to 625)
{
  const BASE = 626;
  const file = path.join(EXTRA, 'stamp-m-3.png');
  for (const f of [file, `${file}.mask.png`]) {
    const buf = await sharp(f).toBuffer();
    const m = await sharp(buf).metadata();
    await sharp(buf).extract({ left: 0, top: 0, width: m.width, height: BASE }).png().toFile(f);
  }
}

// ---- the signature on the metamorph M's blue leg ----
{
  const src = path.join(BATCH, 'a_giant_heavy_geometric_capital_letter_M_caught_mid-metamorph_cfe33c3b-30ac-4507-83f6-96a30022851d_3.png');
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const box = { x0: 650, x1: 820, y0: 950, y1: 1012 };
  // the strokes: darker than the leg's blue around them (a 31 px neighbourhood's mean, which the thin strokes hardly
  // move), and still blue, so the paper and the leg's dark bottom rim below the box are left alone
  const lum = (i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  const ink = new Uint8Array(W * H);
  const N = 15;
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const i = (y * W + x) * 3;
      if (!(data[i + 2] > 60 && data[i + 2] > data[i] + 30)) continue;   // the leg, not the paper
      let s = 0, n = 0;
      for (let dy = -N; dy <= N; dy += 3) {
        for (let dx = -N; dx <= N; dx += 3) {
          const j = ((y + dy) * W + x + dx) * 3;
          if (data[j + 2] > 60 && data[j + 2] > data[j] + 30) { s += lum(j); n++; }
        }
      }
      if (n && lum(i) < s / n - 4) ink[y * W + x] = 1;
    }
  }
  // grow the strokes by 4 px, so their soft edges go too
  const grown = new Uint8Array(W * H);
  const R = 4;
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    for (let x = box.x0 - R; x <= box.x1 + R; x++) {
      let hit = 0;
      for (let dy = -R; dy <= R && !hit; dy++) for (let dx = -R; dx <= R && !hit; dx++) hit = ink[(y + dy) * W + x + dx];
      grown[y * W + x] = hit;
    }
  }
  // fill each row's run from the blue just left and right of it
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    let x = box.x0 - R;
    while (x <= box.x1 + R) {
      if (!grown[y * W + x]) { x++; continue; }
      const a = x - 1;
      let b = x;
      while (grown[y * W + b]) b++;
      for (let k = a + 1; k < b; k++) {
        const t = (k - a) / (b - a);
        for (let c = 0; c < 3; c++) {
          const l = data[(y * W + a) * 3 + c];
          const r = data[(y * W + b) * 3 + c];
          data[(y * W + k) * 3 + c] = Math.round(l * (1 - t) + r * t);
        }
      }
      x = b;
    }
  }
  // a light vertical smoothing over the filled rows, so they don't show as streaks
  const out = Buffer.from(data);
  for (let y = box.y0 - R; y <= box.y1 + R; y++) {
    for (let x = box.x0 - R; x <= box.x1 + R; x++) {
      if (!grown[y * W + x]) continue;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -3; dy <= 3; dy++) s += data[((y + dy) * W + x) * 3 + c];
        out[(y * W + x) * 3 + c] = Math.round(s / 7);
      }
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(EXTRA, 'metamorph-m-3.png'));
}
console.log('prepared: stamp-m-0, stamp-m-2, stamp-m-3 (cut at its base), metamorph-m-3 (signature off)');
