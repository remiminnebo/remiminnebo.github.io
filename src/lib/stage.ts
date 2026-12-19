/**
 * The stage: one fixed composition that scales to fit the window instead of stretching to it.
 *
 * Concentric rings, like a print in its mount:
 *   the paper border round the whole sheet;
 *   the print, ending in a black rule;
 *   the facade, a ring of cells round the mouth;
 *   the box's walls, running from the mouth in to the panel;
 *   the panel, hung at the box's far end.
 * The two rings, the facade and the walls, are one depth, the same on all four sides: the outer ring and the inner
 * ring read as equal steps into the distance, and the box's corner edges are true mitres. The mouth is divided into a
 * fixed number of cells across the window's short side and as many along the long side as come closest to square;
 * the cells give a little from square so the rings never have to. Every point on the mouth meets its own point on
 * the panel, and the whole drawing is symmetrical about the middle of the window.
 */
export interface Stage {
  nx: number;
  ny: number;
  /** One cell, across and down, CSS px: near square. */
  cell: [number, number];
  /** The depth of each ring, the facade's and the walls', CSS px. */
  ring: number;
  /** The paper border round the print, CSS px. */
  border: number;
  /** The print, inside the border: x, y, w, h in CSS px. */
  print: [number, number, number, number];
  /** The facade's band round the mouth, across and down, CSS px: the corners are its squares. */
  band: [number, number];
  /** The mouth: x, y, w, h in CSS px. */
  mouth: [number, number, number, number];
  /** The panel's size at rest and once asked. */
  panel: { w: number; h: number; wOn: number; hOn: number };
}

export function computeStage(w: number, h: number): Stage {
  const border = Math.round(Math.max(10, Math.min(w, h) * 0.022));
  const pw = w - 2 * border;
  const ph = h - 2 * border;
  const phone = w < 600;
  // one depth for both rings; phones keep it shallower, so there is room to read
  const ring = Math.max(22, Math.min(pw, ph) * (phone ? 0.075 : 0.11));
  const mw = pw - 2 * ring;
  const mh = ph - 2 * ring;
  let nx: number;
  let ny: number;
  if (mw >= mh * 0.8) {
    ny = 4;
    nx = Math.max(4, Math.round((ny * mw) / mh));
  } else {
    nx = phone ? 2 : 3;
    ny = Math.max(4, Math.round((nx * mh) / mw));
  }
  // once a question is asked the panel comes forward and the walls grow shallower
  const on = ring * 0.5;
  return {
    nx,
    ny,
    cell: [mw / nx, mh / ny],
    ring,
    border,
    print: [border, border, pw, ph],
    band: [ring, ring],
    mouth: [border + ring, border + ring, mw, mh],
    panel: { w: mw - 2 * ring, h: mh - 2 * ring, wOn: mw - 2 * on, hOn: mh - 2 * on },
  };
}

/**
 * The space the stage is laid out in. Its height is the browser's small viewport: the window as it is with the
 * browser's own bars showing. It doesn't shrink when a phone's keyboard opens, and on a phone browser whose address
 * bar floats over the page it stops short of the bar, so the print's bottom edge is never hidden under it. Below it
 * is only paper. Measured on every resize and kept, so nothing reads layout per frame.
 */
let probe: HTMLDivElement | null = null;
let view = { w: 0, h: 0 };
function measure() {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
  }
  const root = document.documentElement;
  const w = root.clientWidth || window.innerWidth;
  const full = root.clientHeight || window.innerHeight;
  const small = probe.offsetHeight;
  view = { w, h: small > 0 ? Math.min(small, full) : window.innerHeight };
  return view;
}
export function stageView() {
  return view.w ? view : measure();
}

/** Size the panel and the border for the current window. Called before the first paint and on every resize. */
export function applyStage() {
  const { w, h } = measure();
  const s = computeStage(w, h);
  const root = document.documentElement.style;
  root.setProperty('--stage-h', `${h}px`);
  root.setProperty('--panel-w', `${s.panel.w}px`);
  root.setProperty('--panel-h', `${s.panel.h}px`);
  root.setProperty('--panel-w-on', `${s.panel.wOn}px`);
  root.setProperty('--panel-h-on', `${s.panel.hOn}px`);
  root.setProperty('--border', `${s.border}px`);
  root.setProperty('--band', `${Math.min(s.band[0], s.band[1])}px`);
  return s;
}
