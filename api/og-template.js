// The share card, drawn as the site looks: the photographed sky printed in the house blue, the black box drawn one
// level deep into it, the paper panel at its far end, and on the panel the living M. A shared conversation's card
// brings the panel forward, as asking does on the site, and sets the question under a smaller M.
//
// The sky and the box are pre-rendered (scripts/brand.mjs → api/_assets/world-rest.jpg, world-on.jpg), and so is the
// M (m-hero.png). Text is turned into vector outlines with opentype.js, so the card renders the same on Vercel,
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
const font = () => (FONT ??= loadFont('sans-black.woff'));
const ASSETS = {};
const asset = (file, mime) =>
  (ASSETS[file] ??= `data:${mime};base64,${fs.readFileSync(path.join(ASSET_DIR, file)).toString('base64')}`);

/**
 * The stage, as src/lib/stage.ts lays it out for a window of w × h: the paper border, the print, the mouth of square
 * cells and the panel at rest and asked. Kept in step with that file by hand.
 */
export function stageFor(w, h) {
  const border = Math.round(Math.max(10, Math.min(w, h) * 0.022));
  const pw = w - 2 * border;
  const ph = h - 2 * border;
  const margin = Math.max(32, Math.min(pw, ph) * 0.095);
  const aw = pw - 2 * margin;
  const ah = ph - 2 * margin;
  const phone = w < 600;
  let nx;
  let ny;
  if (aw >= ah * 0.8) {
    ny = 4;
    nx = Math.max(4, Math.round(aw / (ah / ny)));
  } else {
    nx = phone ? 2 : 3;
    ny = Math.max(4, Math.round(ah / (aw / nx)));
  }
  const cell = Math.min(aw / nx, ah / ny);
  const mw = cell * nx;
  const mh = cell * ny;
  const short = Math.min(mw, mh);
  const rest = short * (phone ? 0.1 : 0.16);
  const on = short * (phone ? 0.05 : 0.08);
  const centred = (pw2, ph2) => [(w - pw2) / 2, (h - ph2) / 2, pw2, ph2];
  return {
    nx,
    ny,
    cell,
    border,
    print: [border, border, pw, ph],
    mouth: [(w - mw) / 2, (h - mh) / 2, mw, mh],
    rest: centred(mw - 2 * rest, mh - 2 * rest),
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
 * the panel brought forward, the M above, the question set under it in the heavy display weight.
 */
export function buildOgSvg({ question = '' } = {}) {
  const st = stageFor(W, H);
  const q = String(question || '').trim();
  const [px, py, pw, ph] = q ? st.on : st.rest;
  const world = asset(q ? 'world-on.jpg' : 'world-rest.jpg', 'image/jpeg');
  const m = asset('m-hero.png', 'image/png');
  const parts = [`<image href="${world}" x="0" y="0" width="${W}" height="${H}"/>`];

  if (!q) {
    const s = ph * 0.86;
    parts.push(`<image href="${m}" x="${px + (pw - s) / 2}" y="${py + (ph - s) / 2}" width="${s}" height="${s}"/>`);
  } else {
    const f = font();
    const s = Math.min(150, ph * 0.38);
    const top = py + ph * 0.09;
    parts.push(`<image href="${m}" x="${px + (pw - s) / 2}" y="${top}" width="${s}" height="${s}"/>`);
    const maxW = pw * 0.84;
    const room = py + ph - (top + s) - ph * 0.08;
    let size = 54;
    let lines = wrap(f, q, size, maxW, 3, -0.03);
    while (size > 30 && lines.length * size * 1.02 > room) {
      size -= 2;
      lines = wrap(f, q, size, maxW, 3, -0.03);
    }
    const lh = size * 1.02;
    const blockTop = top + s + (room - lines.length * lh) / 2 + ph * 0.04;
    lines.forEach((line, i) => {
      parts.push(`<g fill="#1c1b1f">${textCentred(f, line, W / 2, blockTop + (i + 0.8) * lh, size, -0.03)}</g>`);
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}
