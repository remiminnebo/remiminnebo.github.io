// Shared Open Graph card renderer — matches the live minnebo.ai design:
// warm paper, the marbled planet, and the wordmark cut into it: heavy
// lowercase letters that show the planet inverted where they cross it and
// go black on the paper, with a tone-coloured dot.
//
// All text is rasterized to vector <path> outlines with opentype.js so the
// card renders identically everywhere, including serverless environments
// (Vercel) that ship no system fonts for librsvg/sharp to fall back on.

import fs from 'fs';
import path from 'path';
import opentype from 'opentype.js';

const FONT_DIR = path.join(process.cwd(), 'api', '_fonts');

function loadFont(file) {
  const buf = fs.readFileSync(path.join(FONT_DIR, file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

// Loaded once per warm lambda.
const FONTS = {
  serif: loadFont('serif-italic.woff'),
  sans: loadFont('sans-regular.woff'),
  sansBold: loadFont('sans-bold.woff'),
  black: loadFont('sans-black.woff'),
};

// The planet, rendered from the site's own shader (see scripts/brand.mjs),
// and its RGB inverse, which is what `difference` with white shows through
// the letters. The disc fills PLANET_FILL of the image's width.
const ASSET_DIR = path.join(process.cwd(), 'api', '_assets');
const dataUri = (file) =>
  `data:image/png;base64,${fs.readFileSync(path.join(ASSET_DIR, file)).toString('base64')}`;
const PLANET = { img: dataUri('planet.png'), inv: dataUri('planet-inv.png') };
export const PLANET_FILL = 1076 / 1200;

const INK = '#0b0d13'; // white "difference" over the paper

/** Measure a string's advance width at a given size (with optional tracking). */
function measure(font, text, size, tracking = 0) {
  const scale = size / font.unitsPerEm;
  let w = 0;
  let prev = null;
  for (const ch of text) {
    const g = font.charToGlyph(ch);
    if (prev) w += font.getKerningValue(prev, g) * scale + tracking * size;
    w += g.advanceWidth * scale;
    prev = g;
  }
  return w;
}

/**
 * Render text as vector paths. One <path> per glyph (via charToGlyph) — this
 * bypasses opentype.js's feature engine, which throws on some ccmp lookups in
 * these fonts, and keeps adjacent glyph counters from being cross-filled.
 * `tracking` (fraction of em) adds letter spacing; the slanted display serif
 * needs a touch of it so italic bowls (b+o) don't collide at large sizes.
 * anchor: 'start' | 'middle' | 'end'
 */
function text(font, str, x, y, size, { fill = '#17161a', anchor = 'start', tracking = 0 } = {}) {
  const scale = size / font.unitsPerEm;
  let cx = x;
  if (anchor !== 'start') {
    const w = measure(font, str, size, tracking);
    cx = anchor === 'middle' ? x - w / 2 : x - w;
  }
  const parts = [];
  let prev = null;
  for (const ch of str) {
    const g = font.charToGlyph(ch);
    if (prev) cx += font.getKerningValue(prev, g) * scale + tracking * size;
    const d = g.getPath(cx, y, size).toPathData(2);
    if (d) parts.push(`<path d="${d}"/>`);
    cx += g.advanceWidth * scale;
    prev = g;
  }
  return `<g fill="${fill}" fill-rule="nonzero">${parts.join('')}</g>`;
}

function wrapToLines(str, font, size, maxWidth, maxLines, tracking = 0) {
  const words = String(str).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim().split(/\s+/);
  const lines = [];
  let line = '';
  let truncated = false;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (measure(font, trial, size, tracking) > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) { truncated = true; break; }
    } else {
      line = trial;
    }
  }
  if (line && !truncated) {
    if (lines.length < maxLines) lines.push(line);
    else truncated = true;
  }
  if (truncated) {
    let last = lines[maxLines - 1].replace(/[.,;:\s]*$/, '');
    while (last && measure(font, last + '…', size, tracking) > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

// Slight tracking keeps the slanted display serif's bowls from colliding
// and its counters (e, o) from filling at librsvg's scanline precision.
const SERIF_TRACK = 0.06;

/** The planet image placed so its disc has centre (cx, cy) and radius r. */
function planetImage(href, cx, cy, r, extra = '') {
  const w = (2 * r) / PLANET_FILL;
  return `<image href="${href}" x="${cx - w / 2}" y="${cy - w / 2}" width="${w}" height="${w}" ${extra}/>`;
}

export function planet(cx, cy, r) {
  return planetImage(PLANET.img, cx, cy, r);
}

/** Glyph outlines for a run, positioned with CSS-style tracking. */
function glyphPaths(font, str, x, y, size, tracking) {
  const scale = size / font.unitsPerEm;
  const parts = [];
  let cx = x;
  for (const ch of str) {
    const g = font.charToGlyph(ch);
    const d = g.getPath(cx, y, size).toPathData(2);
    if (d) parts.push(`<path d="${d}"/>`);
    cx += g.advanceWidth * scale + tracking * size;
  }
  return { paths: parts.join(''), end: cx };
}

// Mirrors .wordmark / .wm-dot in src/styles/global.css (all in em).
const WM = { track: -0.06, dotGap: 0.03 + 0.06, dot: 0.22, ring: 0.035, dotAfter: 0.07 };

function wordmarkWidth(size) {
  const f = FONTS.black;
  const run = (str) =>
    [...str].reduce((w, ch) => w + (f.charToGlyph(ch).advanceWidth / f.unitsPerEm + WM.track) * size, 0);
  return run('minnebo') + (WM.dotGap + WM.dot + WM.dotAfter) * size + run('ai');
}

/**
 * The wordmark, centred on cx with its baseline at y. Where it crosses the
 * planet (centre pcx, pcy, radius pr) the letters show the inverted planet.
 */
export const wordmarkWidthFor = (size) => wordmarkWidth(size);

export function wordmark(cx, y, size, { accent = '#12d7c6', planetAt = null, id = 'wm' } = {}) {
  let x = cx - wordmarkWidth(size) / 2;
  const a = glyphPaths(FONTS.black, 'minnebo', x, y, size, WM.track);
  const dotR = (WM.dot / 2) * size;
  const dotCx = a.end + WM.dotGap * size + dotR;
  const b = glyphPaths(FONTS.black, 'ai', dotCx + dotR + WM.dotAfter * size, y, size, WM.track);
  const glyphs = a.paths + b.paths;
  const cut = planetAt
    ? `<clipPath id="${id}">${glyphs}</clipPath>
       ${planetImage(PLANET.inv, planetAt[0], planetAt[1], planetAt[2], `clip-path="url(#${id})"`)}`
    : '';
  return `
  <g fill="${INK}">${glyphs}</g>
  ${cut}
  <circle cx="${dotCx}" cy="${y - dotR}" r="${dotR + WM.ring * size}" fill="#ffffff"/>
  <circle cx="${dotCx}" cy="${y - dotR}" r="${dotR}" fill="${accent}"/>`;
}

/**
 * @param {{question?: string, answer?: string, accent?: string}} opts
 * @returns {string} 1200x630 SVG markup
 */
export function buildOgSvg({ question = '', answer = '', accent = '#12d7c6' } = {}) {
  const hasQ = Boolean(question);
  const defs = `
  <defs>
    <radialGradient id="ogHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#26124a" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#26124a" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#26124a" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

  if (!hasQ) {
    // Default card: the planet, with the wordmark cut across it — the same
    // proportions as the site (type ≈ 0.24 × the disc's diameter).
    const R = 238;
    const size = 0.24 * 2 * R;
    return `
    <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
      ${defs}
      <rect width="1200" height="630" fill="#f4f2ec"/>
      <ellipse cx="600" cy="335" rx="420" ry="330" fill="url(#ogHalo)"/>
      ${planet(600, 315, R)}
      ${wordmark(600, 315 + size * 0.27, size, { accent, planetAt: [600, 315, R] })}
    </svg>`;
  }

  // Shared-conversation card: planet medallion + wordmark header, then the
  // question in serif and the answer in clean sans.
  const qLines = wrapToLines(question, FONTS.serif, 42, 880, 2, SERIF_TRACK);
  const aLines = wrapToLines(answer, FONTS.sans, 26, 900, 4);
  const qMarkup = qLines
    .map((l, i) => text(FONTS.serif, l, 116, 266 + i * 52, 42, { tracking: SERIF_TRACK }))
    .join('');
  const aStartY = 266 + qLines.length * 52 + 34;
  const aMarkup = aLines
    .map((l, i) => text(FONTS.sans, l, 96, aStartY + i * 40, 26, { fill: '#4a4852' }))
    .join('');

  return `
  <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    ${defs}
    <rect width="1200" height="630" fill="#f4f2ec"/>
    ${planet(1056, 112, 150)}
    ${wordmark(96 + wordmarkWidthFor(64) / 2, 146, 64, { accent, planetAt: [1056, 112, 150] })}
    <line x1="96" y1="196" x2="860" y2="196" stroke="#17161a" stroke-opacity="0.14" stroke-width="2"/>
    <rect x="96" y="230" width="6" height="${qLines.length * 52 - 8}" fill="${accent}"/>
    ${qMarkup}
    ${aMarkup}
  </svg>`;
}
