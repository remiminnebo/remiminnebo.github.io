/**
 * The stage: one fixed composition that scales to fit the window instead of stretching to it.
 *
 * Concentric bands, each the same depth all the way round, like a print in its mount:
 *   the paper border round the whole sheet;
 *   the print, ending in a black rule;
 *   the facade, a grid of square cells round the mouth;
 *   the mouth, a block of nx by ny of those cells, where the facade turns into the box;
 *   the box's walls, one depth on all four sides, so its corner edges are true mitres;
 *   the panel, hung at the box's far end.
 * The grid keeps a fixed number of cells across the window's short side and takes as many along the long side as
 * fit most closely, so the facade's band comes out as even as square cells allow. Every point on the mouth meets its
 * own point on the panel, and the whole drawing is symmetrical about the middle of the window.
 */
export interface Stage {
  nx: number;
  ny: number;
  /** One cell, CSS px. */
  cell: number;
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
  const margin = Math.max(32, Math.min(pw, ph) * 0.095);
  const aw = pw - 2 * margin;
  const ah = ph - 2 * margin;
  const phone = w < 600;
  let nx: number;
  let ny: number;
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
  // How deep the walls are: deep at rest, shallower once a question is asked, the panel coming forward. Phones keep
  // them shallow, so there is room to read.
  const short = Math.min(mw, mh);
  const rest = short * (phone ? 0.1 : 0.16);
  const on = short * (phone ? 0.05 : 0.08);
  return {
    nx,
    ny,
    cell,
    border,
    print: [border, border, pw, ph],
    band: [(pw - mw) / 2, (ph - mh) / 2],
    mouth: [(w - mw) / 2, (h - mh) / 2, mw, mh],
    panel: { w: mw - 2 * rest, h: mh - 2 * rest, wOn: mw - 2 * on, hOn: mh - 2 * on },
  };
}

/** Size the panel and the border for the current window. Called before the first paint and on every resize. */
export function applyStage() {
  const s = computeStage(window.innerWidth, window.innerHeight);
  const root = document.documentElement.style;
  root.setProperty('--panel-w', `${s.panel.w}px`);
  root.setProperty('--panel-h', `${s.panel.h}px`);
  root.setProperty('--panel-w-on', `${s.panel.wOn}px`);
  root.setProperty('--panel-h-on', `${s.panel.hOn}px`);
  root.setProperty('--border', `${s.border}px`);
  root.setProperty('--band', `${Math.min(s.band[0], s.band[1])}px`);
  return s;
}
