import { useEffect, useRef } from 'react';
import { afterFirstScreen } from '../lib/ready.ts';
import { HISTORY, type Moment } from '../lib/history.ts';
import { stageRest } from '../lib/stage.ts';

const BASE = `${import.meta.env.BASE_URL}m/history/`;

/** A moment's still: the photograph, or a clip's graded middle frame. */
export const tripPlate = (i: number) => `${BASE}${(HISTORY[i] ?? HISTORY[0])?.id ?? '01'}.webp`;

/**
 * The trip. The moment a question is cast, the emblem bursts open across the whole print and history goes by in
 * hard cuts: real moments, photographs and film, fourteen of them drawn at random from the whole reel in no order,
 * all through the one grade. Every shot is still and full frame (no pans, zooms or drift), each melting into the next. It stops dead
 * on the last of them, draws in to the white panel and bleaches into its paper, and lifts away over the answer.
 *
 * Film only: every shot moves. The next run is chosen and its clips buffered ahead, in the background, so every cut
 * is instant; a clip that isn't buffered when the run starts sits that run out.
 *
 * It can be cut short: typing (the next question pushes it away, and the key lands in the field), the word "skip"
 * in the corner once the reel fills the print, a click or tap anywhere on the film, or Esc. Skipping doesn't stop it
 * dead: the way back starts at once, from the shot that is up.
 */

const MOMENTS = 14;
// every shot holds the same beat, photograph or film; each melts into the next over most of it, so the reel
// pulses rather than strobes
const BEAT = 210;
const DISSOLVE = 140;
// it opens as a drop of ink from the M, spreading to the print's edge
const OPEN = 620;
// The way back, in one breath: the frame draws in to the panel like a settling liquid while the picture, still
// running, washes into the panel's paper; the answer is handed back underneath before it lands, and the paper lifts
// off it.
const SETTLE = 560;
const HAND = 0.72;   // how far into the settle the answer and the M come back, under the paper
const LIFT = 240;
// the settle starts at speed and lands soft: it answers the moment the reel ends
const easeOut = (k: number) => 1 - Math.pow(1 - k, 4);
const smooth = (k: number) => k * k * (3 - 2 * k);

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

/** A drop of ink: a circle whose edge breathes, rough when small and smoothing as it spreads. */
function dropPath(cx: number, cy: number, r: number, rough: number, t: number, seed: number) {
  const N = 72;
  const pts: string[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const w =
      0.55 * Math.sin(3 * a + seed + t * 1.7) +
      0.3 * Math.sin(5 * a - seed * 1.3 - t * 2.3) +
      0.15 * Math.sin(9 * a + seed * 0.7 + t * 3.1);
    const rr = r * (1 + rough * w);
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)}px ${(cy + Math.sin(a) * rr).toFixed(1)}px`);
  }
  return `polygon(${pts.join(',')})`;
}

/**
 * A rectangle drawn in to another like a settling liquid: points along each side travel to the same place on the
 * inner rectangle's side, each a little behind or ahead of its neighbours, so the edges ripple on the way and land
 * dead straight.
 */
function settlePath(outer: number[], inner: number[], k: number, seed: number) {
  const [ox0, oy0, ox1, oy1] = outer;
  const [ix0, iy0, ix1, iy1] = inner;
  const M = 18;
  const LAG = 0.12;
  const pts: string[] = [];
  const corners = [
    [[ox0, oy0], [ox1, oy0], [ix0, iy0], [ix1, iy0]],
    [[ox1, oy0], [ox1, oy1], [ix1, iy0], [ix1, iy1]],
    [[ox1, oy1], [ox0, oy1], [ix1, iy1], [ix0, iy1]],
    [[ox0, oy1], [ox0, oy0], [ix0, iy1], [ix0, iy0]],
  ];
  corners.forEach(([a, b, c, d], side) => {
    for (let j = 0; j < M; j++) {
      const f = j / M;
      const u = (side + f) / 4;
      const lag = LAG * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 2 + seed));
      const p = easeOut(clamp01((k - lag) / (1 - LAG)));
      const x0 = a[0] + (b[0] - a[0]) * f;
      const y0 = a[1] + (b[1] - a[1]) * f;
      const x1 = c[0] + (d[0] - c[0]) * f;
      const y1 = c[1] + (d[1] - c[1]) * f;
      pts.push(`${(x0 + (x1 - x0) * p).toFixed(1)}px ${(y0 + (y1 - y0) * p).toFixed(1)}px`);
    }
  });
  return `polygon(${pts.join(',')})`;
}

type Shot = { m: Moment; index: number; el: HTMLImageElement | HTMLVideoElement; still?: HTMLImageElement; ready: () => boolean };

// moments shown in the last run sit the next one out, so the reel keeps turning over
let lastRun = new Set<string>();

/** Fourteen moments drawn at random from the whole reel, in random order, a few of them film. */
function choose(): Moment[] {
  const n = Math.min(MOMENTS, HISTORY.length);
  const shuffle = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // the last run's moments sit this one out where the reel allows, so it keeps turning over
  const fresh = HISTORY.filter((m) => !lastRun.has(m.id));
  const pool = fresh.length >= n ? fresh : HISTORY;
  // film only: every shot moves; photographs never go in
  const films = pool.filter((m) => m.kind === 'clip');
  const run = shuffle(films.length >= Math.min(n, 4) ? films : HISTORY.filter((m) => m.kind === 'clip')).slice(0, n);
  lastRun = new Set(run.map((m) => m.id));
  return run;
}

/** Load one run's shots, ready to cut to. */
function load(run: Moment[]): Shot[] {
  return run.map((m) => {
    const index = HISTORY.indexOf(m);
    const still = new Image();
    still.decoding = 'async';
    still.src = `${BASE}${m.id}.webp`;
    let decoded = false;
    still.decode().then(() => (decoded = true), () => {});
    if (m.kind === 'clip') {
      const v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.loop = true;
      v.preload = 'auto';
      v.disablePictureInPicture = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('muted', '');
      v.src = `${BASE}${m.id}.mp4`;
      v.load();
      return { m, index, el: v, still, ready: () => v.readyState >= 3 || decoded };
    }
    return { m, index, el: still, ready: () => decoded };
  });
}

interface TripProps {
  /** Bumped to play the trip once. */
  play: number;
  /** The trip is over; the moment it ended on (an index into HISTORY). */
  onDone: (picture: number | null) => void;
}

export function Trip({ play, onDone }: TripProps) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLButtonElement>(null);
  // cuts the reel short while it plays: the word, a click on the film, Esc
  const skip = useRef<(() => void) | null>(null);
  const next = useRef<Shot[] | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  const prepare = () => {
    if (!HISTORY.length) return;
    next.current = load(choose());
  };

  // the first run loads once the first screen is there and the page has settled, in the background
  useEffect(() => {
    let idle = 0;
    let t = 0;
    const w = window as unknown as {
      requestIdleCallback?: (f: () => void) => number;
      cancelIdleCallback?: (h: number) => void;
    };
    const wait = afterFirstScreen(() => {
      t = window.setTimeout(() => {
        if (w.requestIdleCallback) idle = w.requestIdleCallback(prepare);
        else prepare();
      }, 1100);
    });
    return () => {
      wait();
      window.clearTimeout(t);
      if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (play === 0) return;
    const el = root.current;
    const box = stage.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!next.current) prepare();
    const run = next.current ?? [];
    next.current = null;
    const finish = (picture: number | null) => {
      skip.current = null;
      done.current(picture);
      prepare();
    };
    // skipped before the reel was up (Esc while it buffers): it is let go unplayed
    let wanted = false;
    skip.current = () => {
      wanted = true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!skip.current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        skip.current();
        return;
      }
      // typing the next question pushes the reel away; the key itself still goes into the field
      if (e.key.length !== 1 && e.key !== 'Backspace' && e.key !== 'Enter') return;
      const field = document.querySelector<HTMLTextAreaElement>('.window-foot textarea');
      if (field && document.activeElement !== field) field.focus();
      skip.current();
    };
    window.addEventListener('keydown', onKey);
    // asked early, before the reel has arrived: it waits a beat for it rather than skip
    const t0 = performance.now();
    let poll = 0;
    let stop: (() => void) | null = null;
    const begin = () => {
      const ready = run.filter((s) => s.ready() && s.el instanceof HTMLVideoElement && s.el.readyState >= 3);
      if (ready.length < run.length && performance.now() - t0 < 1600) {
        poll = window.setTimeout(begin, 80);
        return;
      }
      stop = start(ready);
    };
    const start = (shots: Shot[]): (() => void) | null => {
    if (wanted || reduced || !el || !box || shots.length < 3) {
      finish(shots.length ? shots[shots.length - 1].index : null);
      return null;
    }

    // every shot in place and hidden; a clip not buffered by now is cut as its still
    const layers: HTMLElement[] = shots.map((s) => {
      const media = s.el;
      media.classList.add('trip-shot');
      box.appendChild(media);
      return media;
    });

    // It plays across the whole print: the panel, the box's walls and the facade's ring, right out to the heavy
    // rule round the print, which stays as the screen's frame. It opens out of the emblem as a drop of ink from its
    // centre, spreading to fill it.
    // The stage's own size, not the window's: a phone's keyboard, still up from the question, must not halve it.
    // The print is full bleed, and so is the reel: it takes the whole stage, edge to edge.
    const { w: W, h: H, top: T } = stageRest();
    // the whole screen, edge to edge: under the status bar and a phone browser's floating bar too
    const tall = document.querySelector('.print')?.clientHeight ?? 0;
    const field = new DOMRect(0, 0, W, Math.max(T + H, tall));
    const mw = field.width;
    const mh = field.height;
    // the panel's size once asked (it may still be growing to it), centred, as the stage always is
    const css = getComputedStyle(document.documentElement);
    const pw = parseFloat(css.getPropertyValue('--panel-w-on')) || mw;
    const ph = parseFloat(css.getPropertyValue('--panel-h-on')) || mh;
    const panel = new DOMRect((W - pw) / 2, T + (H - ph) / 2, pw, ph);
    // the panel, as an inset of the field
    const inPanel = [panel.top - field.top, field.right - panel.right, field.bottom - panel.bottom, panel.left - field.left];
    Object.assign(el.style, { inset: 'auto', left: `${field.left}px`, top: `${field.top}px`, width: `${field.width}px`, height: `${field.height}px` });
    const stamp = document.querySelector('.stamp')?.getBoundingClientRect();
    const cx = (stamp ? stamp.left + stamp.width / 2 : W / 2) - field.left;
    const cy = (stamp ? stamp.top + stamp.height / 2 : H / 2) - field.top;
    const r0 = stamp ? stamp.width / 2 : 0;
    const r1 = Math.hypot(Math.max(cx, field.width - cx), Math.max(cy, field.height - cy));
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    let raf = 0;
    // a shape traced frame by frame over ms, k running 0 to 1
    const trace = (ms: number, draw: (k: number, s: number) => void, then?: () => void) => {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      const step = (now: number) => {
        const k = clamp01((now - t0) / ms);
        draw(k, (now - t0) / 1000);
        if (k < 1) raf = requestAnimationFrame(step);
        else then?.();
      };
      raf = requestAnimationFrame(step);
    };
    const seed = Math.random() * 10;
    const key = word.current;
    let up: HTMLElement | null = null;
    let shown = 0;

    // Each shot melts into the next: the new one rises through the old over the dissolve, a breath of light
    // passing through as it does, and only then is the old one let go. Every shot is still and full frame; nothing
    // pans, zooms or drifts.
    const cut = (k: number) => {
      const media = layers[k];
      const prev = up;
      media.style.zIndex = String(k + 1);
      media.classList.add('is-up');
      if (media instanceof HTMLVideoElement) {
        media.currentTime = 0;
        media.play().catch(() => {});
      }
      up = media;
      shown = k;
      if (prev) {
        at(DISSOLVE + 20, () => {
          prev.classList.remove('is-up');
          if (prev instanceof HTMLVideoElement) prev.pause();
        });
      }
    };

    el.style.setProperty('--dissolve', `${DISSOLVE}ms`);
    el.style.transition = 'none';
    el.style.clipPath = dropPath(cx, cy, r0, 0.08, 0, seed);
    el.classList.add('is-on');
    const holds = shots.map(() => BEAT);
    cut(0);
    // the drop spreads from the M, its edge rough while it is small and smoothing as it reaches the print's edge;
    // once it fills the print the reel can be skipped, and a skip asked for while it was spreading is taken then
    let opened = false;
    trace(
      OPEN,
      (k, s) => {
        const e = easeInOut(k);
        el.style.clipPath = dropPath(cx, cy, r0 + (r1 * 1.12 - r0) * e, 0.09 * (1 - e * 0.85), s, seed);
      },
      () => {
        el.style.clipPath = 'none';
        opened = true;
        if (wanted) skip.current?.();
        else key?.classList.add('is-up');
      },
    );

    let t = OPEN + holds[0];
    for (let k = 1; k < shots.length; k++) {
      at(t, () => cut(k));
      t += holds[k];
    }
    const paper = el.querySelector<HTMLElement>('.trip-paper');
    const wear = Array.from(el.querySelectorAll<HTMLElement>('.trip-vignette, .trip-light, .trip-grain'));
    const tidy = () => {
      cancelAnimationFrame(raf);
      skip.current = null;
      key?.classList.remove('is-up');
      el.classList.remove('is-on', 'is-gone');
      el.style.transition = 'none';
      if (paper) paper.style.opacity = '';
      for (const n of wear) n.style.opacity = '';
      el.style.clipPath = '';
      for (const k of ['inset', 'left', 'top', 'width', 'height'] as const) el.style[k] = '';
      for (const m of layers) {
        if (m instanceof HTMLVideoElement) m.pause();
        m.classList.remove('is-up');
        m.style.zIndex = '';
        m.remove();
      }
    };
    // The way back, in one breath. The last moment keeps running as the frame draws in to the white panel's own
    // rectangle, and its picture washes into the panel's paper on the way. Before it lands the answer and the M are
    // handed back underneath, and the paper lifts off them: no stop, no wait. A skip starts it early, from the shot
    // that is up.
    let back = false;
    const wayBack = () => {
      if (back) return;
      back = true;
      key?.classList.remove('is-up');
      const outer = [0, 0, field.width, field.height];
      const inner = [inPanel[3], inPanel[0], field.width - inPanel[1], field.height - inPanel[2]];
      let handed = false;
      trace(
        SETTLE,
        (k) => {
          el.style.clipPath = settlePath(outer, inner, k, seed);
          const w = smooth(clamp01((k - 0.18) / 0.6));
          if (paper) paper.style.opacity = w.toFixed(3);
          for (const n of wear) n.style.opacity = (1 - w).toFixed(3);
          if (!handed && k >= HAND) {
            handed = true;
            skip.current = null;
            done.current(shots[shown].index);
          }
        },
        () => {
          el.style.setProperty('--lift', `${LIFT}ms`);
          el.style.transition = ''; // the opening set it to none; the lift is a transition
          el.classList.add('is-gone');
        },
      );
      at(SETTLE + LIFT + 40, () => {
        tidy();
        prepare();
      });
    };
    at(t, wayBack);
    skip.current = () => {
      if (back) return;
      if (!opened) {
        wanted = true;
        return;
      }
      // the cuts still to come are dropped; the shot that is up keeps running into the way back, and the ones
      // under it are let go once it has melted in
      timers.forEach((x) => window.clearTimeout(x));
      timers.length = 0;
      at(DISSOLVE + 20, () => {
        for (const m of layers) {
          if (m === up) continue;
          m.classList.remove('is-up');
          if (m instanceof HTMLVideoElement) m.pause();
        }
      });
      wayBack();
    };
    return () => {
      timers.forEach((x) => window.clearTimeout(x));
      tidy();
    };
    };
    begin();
    return () => {
      window.clearTimeout(poll);
      window.removeEventListener('keydown', onKey);
      skip.current = null;
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  return (
    <>
      <div className="trip" ref={root} aria-hidden="true" onClick={() => skip.current?.()}>
        <div className="trip-frame" ref={stage} />
        <div className="trip-vignette" />
        <div className="trip-light" />
        <div className="trip-grain" />
        <div className="trip-paper" />
      </div>
      <button type="button" className="word trip-skip" ref={word} aria-label="Skip to the answer" onClick={() => skip.current?.()}>
        skip
      </button>
    </>
  );
}
