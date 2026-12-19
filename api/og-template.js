// The share card, as the site looks: the sky printed as a two-colour riso, the box drawn one step deep into it, the
// paper panel at its far end, and on the panel the living M. A shared conversation's card brings the panel forward,
// as asking does on the site, and sets the question under a smaller M.
//
// The sky, the box and the M are the site itself, rendered in a browser (scripts/capture-cards.mjs) and cut up by
// scripts/brand.mjs into api/_assets/world-rest.jpg, world-on.jpg and m-hero.png. Text is turned into vector outlines
// with opentype.js, in the site's display face (Host Grotesk at 800, OFL), so the card renders the same on Vercel,
// which ships no system fonts.

import fs from 'fs';
import path from 'path';
import opentype from 'opentype.js';

const root = process.cwd();
const FONT_DIR = path.join(root, 'api', '_fonts');
const ASSET_DIR = path.join(root, 'api', '_assets');

export const W = 1200;
export const H = 630;

function loadFont(file) {
  const buf = fs.readFileSync(path.join(FONT_DIR, file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

// Loaded once per warm lambda.
let FONT;
const font = () => (FONT ??= loadFont('display-800.ttf'));
const ASSETS = {};
const asset = (file, mime) =>
  (ASSETS[file] ??= `data:${mime};base64,${fs.readFileSync(path.join(ASSET_DIR, file)).toString('base64')}`);

/**
 * The stage, as src/lib/stage.ts lays it out for a window of w × h: full bleed, one even grid of near-square cells,
 * the facade one cell deep round the mouth, the walls a little over half a cell deep to the panel, at rest and asked.
 * Kept in step with that file by hand.
 */
export function stageFor(w, h) {
  const phone = w < 600;
  const target = Math.min(w, h) * (phone ? 0.11 : 0.13);
  let tx;
  let ty;
  if (w <= h) {
    tx = Math.max(5, Math.round(w / target));
    ty = Math.max(5, Math.round(h / (w / tx)));
  } else {
    ty = Math.max(5, Math.round(h / target));
    tx = Math.max(5, Math.round(w / (h / ty)));
  }
  const cx = w / tx;
  const cy = h / ty;
  const mw = (tx - 2) * cx;
  const mh = (ty - 2) * cy;
  const depth = Math.min(cx, cy) * 0.55;
  const on = depth * 0.88;
  const centred = (pw2, ph2) => [(w - pw2) / 2, (h - ph2) / 2, pw2, ph2];
  return {
    mouth: [cx, cy, mw, mh],
    rest: centred(mw - 2 * depth, mh - 2 * depth),
    on: centred(mw - 2 * on, mh - 2 * on),
  };
}

/** Advance width of a run, with tracking in em. */
function measure(f, str, size, tracking = 0) {
  const scale = size / f.unitsPerEm;
  let w = 0;
  let prev = null;
  for (const ch of str) {
    const g = f.charToGlyph(ch);
    if (prev) w += f.getKerningValue(prev, g) * scale + tracking * size;
    w += g.advanceWidth * scale;
    prev = g;
  }
  return w;
}

/** A run as vector outlines, centred on x. One path per glyph keeps neighbouring counters from cross-filling. */
function textCentred(f, str, x, y, size, tracking = 0) {
  const scale = size / f.unitsPerEm;
  let cx = x - measure(f, str, size, tracking) / 2;
  const parts = [];
  let prev = null;
  for (const ch of str) {
    const g = f.charToGlyph(ch);
    if (prev) cx += f.getKerningValue(prev, g) * scale + tracking * size;
    const d = g.getPath(cx, y, size).toPathData(2);
    if (d) parts.push(`<path d="${d}"/>`);
    cx += g.advanceWidth * scale;
    prev = g;
  }
  return parts.join('');
}

function wrap(f, str, size, maxWidth, maxLines, tracking) {
  const words = String(str).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  let cut = false;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (measure(f, trial, size, tracking) > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) { cut = true; break; }
    } else {
      line = trial;
    }
  }
  if (line && !cut) {
    if (lines.length < maxLines) lines.push(line);
    else cut = true;
  }
  if (cut) {
    let last = lines[maxLines - 1].replace(/[.,;:\s]*$/, '');
    while (last && measure(f, `${last}…`, size, tracking) > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/**
 * The card as SVG. With no question: the first screen of the site, the M alone and large on the panel. With one:
 * the panel brought forward, the M above, the question set under it in the display face, as the site sets its words.
 */
export function buildOgSvg({ question = '' } = {}) {
  const st = stageFor(W, H);
  const q = String(question || '').trim();
  const [px, py, pw, ph] = q ? st.on : st.rest;
  const world = asset(q ? 'world-on.jpg' : 'world-rest.jpg', 'image/jpeg');
  const m = asset('m-hero.png', 'image/png');
  const parts = [`<image href="${world}" x="0" y="0" width="${W}" height="${H}"/>`];

  if (!q) {
    const s = ph * 0.884;   // as the M sits on the site's first screen
    parts.push(`<image href="${m}" x="${px + (pw - s) / 2}" y="${py + (ph - s) / 2}" width="${s}" height="${s}"/>`);
  } else {
    const f = font();
    const TRACK = -0.04;
    const s = Math.min(150, ph * 0.36);
    const gap = ph * 0.06;
    // the question gets what the M and the margins leave; then the M and the words are centred together
    const maxW = pw * 0.86;
    const room = ph * 0.88 - s - gap;
    let size = 58;
    let lines = wrap(f, q, size, maxW, 3, TRACK);
    while (size > 30 && lines.length * size * 0.98 > room) {
      size -= 2;
      lines = wrap(f, q, size, maxW, 3, TRACK);
    }
    const lh = size * 0.98;
    const top = py + (ph - (s + gap + lines.length * lh)) / 2;
    parts.push(`<image href="${m}" x="${px + (pw - s) / 2}" y="${top}" width="${s}" height="${s}"/>`);
    lines.forEach((line, i) => {
      parts.push(`<g fill="#1c1b1f">${textCentred(f, line, W / 2, top + s + gap + (i + 0.78) * lh, size, TRACK)}</g>`);
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}
