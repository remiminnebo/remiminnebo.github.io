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

export function computeStage(w: number, h: number, top = 0): Stage {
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
    print: [0, top, pw, ph],
    band: [cx, cy],
    mouth: [cx, top + cy, mw, mh],
    panel: { w: mw - 2 * depth, h: mh - 2 * depth, wOn: mw - 2 * on, hOn: mh - 2 * on },
  };
}

/**
 * The space the stage is laid out in: the part of the window the browser leaves clear. On a phone the sky runs on
 * under the status bar and the browser's floating bar (the page asks for the whole screen, viewport-fit=cover), but
 * the stage keeps clear of both: it starts below the status bar (the safe area's top inset) and stops at the small
 * viewport's foot, above the bar. While the keyboard is up and a field has the focus, the stage is the visible part of
 * the page above the keyboard (the visual viewport, wherever the browser has panned it), so the whole composition
 * refits there: the field sits just over the keyboard and nothing is pushed out of sight. Measured on every resize,
 * pan and focus change, and kept, so nothing reads layout per frame.
 */
export interface View {
  w: number;
  h: number;
  /** The stage's top in the page, CSS px: the status bar's inset, or the visible area's top above the keyboard. */
  top: number;
  /** The keyboard is up. */
  kb: boolean;
}
let probe: HTMLDivElement | null = null;
let inset: HTMLDivElement | null = null;
let view: View = { w: 0, h: 0, top: 0, kb: false };
let rest: View = { w: 0, h: 0, top: 0, kb: false };
function measure() {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    inset = document.createElement('div');
    inset.setAttribute('aria-hidden', 'true');
    inset.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(inset);
  }
  const root = document.documentElement;
  const w = root.clientWidth || window.innerWidth;
  const full = root.clientHeight || window.innerHeight;
  const small = probe.offsetHeight;
  const top = inset?.offsetHeight ?? 0;
  const bottom = small > 0 ? Math.min(small, full) : window.innerHeight;
  rest = { w, h: bottom - top, top, kb: false };
  view = rest;
  // the keyboard: a field has the focus and the visible part of the page is well short of the window
  const vv = window.visualViewport;
  const el = document.activeElement;
  const typing = !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'button'));
  if (vv && typing && w < 900 && vv.height < full * 0.82) {
    const t = vv.offsetTop + (vv.offsetTop < top ? top - vv.offsetTop : 0);
    view = { w, h: Math.max(160, vv.offsetTop + vv.height - t), top: t, kb: true };
  }
  return view;
}
export function stageView() {
  return view.w ? view : measure();
}
/** The stage as it is with the keyboard down. */
export function stageRest() {
  if (!rest.w) measure();
  return rest;
}

/** Size the panel for the current window. Called before the first paint and on every resize, pan and focus change. */
export function applyStage() {
  const was = view.kb;
  const { w, h, top, kb } = measure();
  const s = computeStage(w, h, top);
  const root = document.documentElement;
  const st = root.style;
  st.setProperty('--stage-h', `${h}px`);
  st.setProperty('--stage-top', `${top}px`);
  st.setProperty('--panel-w', `${s.panel.w}px`);
  st.setProperty('--panel-h', `${s.panel.h}px`);
  st.setProperty('--panel-w-on', `${s.panel.wOn}px`);
  st.setProperty('--panel-h-on', `${s.panel.hOn}px`);
  st.setProperty('--border', `${s.border}px`);
  st.setProperty('--band', `${Math.min(s.band[0], s.band[1])}px`);
  root.classList.toggle('kb', kb);
  // the keyboard came or went: for a moment the panel follows quickly, in step with it
  if (kb !== was) {
    root.classList.add('kb-move');
    window.clearTimeout(moveTimer);
    moveTimer = window.setTimeout(() => root.classList.remove('kb-move'), 700);
  }
  return s;
}
let moveTimer = 0;
