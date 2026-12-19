/**
 * The stage: one fixed composition that scales to fit the window instead of stretching to it.
 *
 * The print runs to the window's edge, full bleed. Over it lies one even grid: every cell the same size, near square,
 * across the whole print. The facade is the grid's outer ring, exactly one cell deep on every side, so the cells
 * round the edge match the cells along it. Inside the ring is the mouth, and from the mouth the box's walls run a
 * little over half a cell deep to the panel hung at its far end. Every point on the mouth meets its own point on the panel, and the
 * whole drawing is symmetrical about the middle of the window.
 */
export interface Stage {
  nx: number;
  ny: number;
  /** One cell, across and down, CSS px: near square. */
  cell: [number, number];
  /** The depth of the box's walls at rest, CSS px. */
  ring: number;
  /** The paper border round the print, CSS px: none, the print is full bleed. */
  border: number;
  /** The print, inside the border: x, y, w, h in CSS px. */
  print: [number, number, number, number];
  /** The facade's band round the mouth, across and down, CSS px: one cell. */
  band: [number, number];
  /** The mouth: x, y, w, h in CSS px. */
  mouth: [number, number, number, number];
  /** The panel's size at rest and once asked. */
  panel: { w: number; h: number; wOn: number; hOn: number };
}

export function computeStage(w: number, h: number): Stage {
  const border = 0;
  const pw = w;
  const ph = h;
  const phone = w < 600;
  // The grid: cells counted along the short side first, then as many along the long side as come closest to square.
  // Phones take smaller cells, so the facade stays a thin ring and the panel keeps room to read.
  const target = Math.min(pw, ph) * (phone ? 0.11 : 0.13);
  let tx: number;
  let ty: number;
  if (pw <= ph) {
    tx = Math.max(5, Math.round(pw / target));
    ty = Math.max(5, Math.round(ph / (pw / tx)));
  } else {
    ty = Math.max(5, Math.round(ph / target));
    tx = Math.max(5, Math.round(pw / (ph / ty)));
  }
  const cx = pw / tx;
  const cy = ph / ty;
  const nx = tx - 2;
  const ny = ty - 2;
  const mw = nx * cx;
  const mh = ny * cy;
  // the walls: a little over half a cell deep, so the box reads as a shallow step back from the facade; once a
  // question is asked the panel comes forward only a touch, so the walls never thin to slivers
  const depth = Math.min(cx, cy) * 0.55;
  const on = depth * 0.88;
  return {
    nx,
    ny,
    cell: [cx, cy],
    ring: depth,
    border,
    print: [0, 0, pw, ph],
    band: [cx, cy],
    mouth: [cx, cy, mw, mh],
    panel: { w: mw - 2 * depth, h: mh - 2 * depth, wOn: mw - 2 * on, hOn: mh - 2 * on },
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
