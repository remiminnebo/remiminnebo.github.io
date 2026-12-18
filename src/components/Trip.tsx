import { useEffect, useRef } from 'react';
import { HISTORY, type Moment } from '../lib/history.ts';
import { computeStage } from '../lib/stage.ts';

const BASE = `${import.meta.env.BASE_URL}m/history/`;

/** A moment's still: the photograph, or a clip's graded middle frame. */
export const tripPlate = (i: number) => `${BASE}${(HISTORY[i] ?? HISTORY[0])?.id ?? '01'}.webp`;

/**
 * The trip. The moment a question is cast, the emblem bursts open across the whole print and history goes by in
 * hard cuts: real moments, photographs and film, fourteen of them drawn at random from the whole reel in no order,
 * all through the one grade. Every shot is still and full frame: no pans, zooms or drift, only the cut. It stops dead
 * on the last of them, draws in to the white panel and bleaches into its paper, where the question comes up alone;
 * then it is answered: the question takes its place at the panel's head and the story begins.
 *
 * The next run is chosen and loaded ahead, in the background: photographs decoded, clips buffered, so every cut is
 * instant. A clip that isn't ready by its cut is shown as its graded still instead.
 */

const MOMENTS = 14;
// every cut holds the same beat, photograph or film, so the reel flashes like a strobe
const BEAT = 190;
const FREEZE = 700;
const OPEN = 300;
// the way back: the frame draws in to the panel and bleaches into its paper, the question comes up, then it is answered
const CONTRACT = 580;
const BLEACH = 500;
const ASK = 1000;      // the question, alone on the paper, long enough to read
const SURFACE = 560;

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
  const clipsWanted = 3 + (Math.random() < 0.5 ? 1 : 0);
  const clips = shuffle(pool.filter((m) => m.kind === 'clip')).slice(0, clipsWanted);
  const photos = shuffle(pool.filter((m) => m.kind === 'photo')).slice(0, n - clips.length);
  const run = shuffle([...clips, ...photos]);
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
  /** The question, for the freeze-frame's title. */
  title: string;
  /** The trip is over; the moment it ended on (an index into HISTORY). */
  onDone: (picture: number | null) => void;
}

export function Trip({ play, title, onDone }: TripProps) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLSpanElement>(null);
  const askBox = useRef<HTMLParagraphElement>(null);
  const next = useRef<Shot[] | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  const prepare = () => {
    if (!HISTORY.length) return;
    next.current = load(choose());
  };

  // the first run loads once the page has settled, in the background
  useEffect(() => {
    let idle = 0;
    const w = window as unknown as {
      requestIdleCallback?: (f: () => void) => number;
      cancelIdleCallback?: (h: number) => void;
    };
    const t = window.setTimeout(() => {
      if (w.requestIdleCallback) idle = w.requestIdleCallback(prepare);
      else prepare();
    }, 1100);
    return () => {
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
      done.current(picture);
      prepare();
    };
    // asked early, before the reel has arrived: it waits a beat for it rather than skip
    const t0 = performance.now();
    let poll = 0;
    let stop: (() => void) | null = null;
    const begin = () => {
      const ready = run.filter((s) => s.ready());
      if (ready.length < run.length && performance.now() - t0 < 1600) {
        poll = window.setTimeout(begin, 80);
        return;
      }
      stop = start(ready);
    };
    const start = (shots: Shot[]): (() => void) | null => {
    if (reduced || !el || !box || shots.length < 4) {
      finish(shots.length ? shots[shots.length - 1].index : null);
      return null;
    }

    // every shot in place and hidden; a clip not buffered by now is cut as its still
    const layers: HTMLElement[] = shots.map((s) => {
      const media = s.m.kind === 'clip' && (s.el as HTMLVideoElement).readyState < 3 ? s.still! : s.el;
      media.classList.add('trip-shot');
      box.appendChild(media);
      return media;
    });

    // It plays across the whole print: the panel, the box's walls and the facade's ring, right out to the heavy
    // rule round the print, which stays as the screen's frame. It opens out of the emblem: a circle from its centre,
    // growing to fill it.
    const W = window.innerWidth;
    const H = window.innerHeight;
    const [ex, ey, ew, eh] = computeStage(W, H).print;
    const RULE = 2; // half the print's rule, left showing
    const field = new DOMRect(ex + RULE, ey + RULE, ew - 2 * RULE, eh - 2 * RULE);
    const mw = field.width;
    const mh = field.height;
    // the panel's size once asked (it may still be growing to it), centred, as the stage always is
    const css = getComputedStyle(document.documentElement);
    const pw = parseFloat(css.getPropertyValue('--panel-w-on')) || mw;
    const ph = parseFloat(css.getPropertyValue('--panel-h-on')) || mh;
    const panel = new DOMRect((W - pw) / 2, (H - ph) / 2, pw, ph);
    // the panel, as an inset of the field
    const inPanel = [panel.top - field.top, field.right - panel.right, field.bottom - panel.bottom, panel.left - field.left];
    Object.assign(el.style, { inset: 'auto', left: `${field.left}px`, top: `${field.top}px`, width: `${field.width}px`, height: `${field.height}px` });
    if (askBox.current) askBox.current.style.inset = inPanel.map((v) => `${v}px`).join(' ');
    const stamp = document.querySelector('.stamp')?.getBoundingClientRect();
    const cx = (stamp ? stamp.left + stamp.width / 2 : W / 2) - field.left;
    const cy = (stamp ? stamp.top + stamp.height / 2 : H / 2) - field.top;
    const r0 = stamp ? stamp.width / 2 : 0;
    const r1 = Math.hypot(Math.max(cx, field.width - cx), Math.max(cy, field.height - cy));
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    let up: HTMLElement | null = null;
    const lower = () => {
      if (!up) return;
      up.classList.remove('is-up');
      if (up instanceof HTMLVideoElement) up.pause();
      up = null;
    };

    // a clean cut: the shot is simply there, full frame and still; nothing pans, zooms or drifts
    const cut = (k: number) => {
      const media = layers[k];
      lower();
      media.classList.add('is-up');
      if (media instanceof HTMLVideoElement) {
        media.currentTime = 0;
        media.play().catch(() => {});
      }
      up = media;
    };

    el.style.transition = 'none';
    el.style.clipPath = `circle(${r0}px at ${cx}px ${cy}px)`;
    el.classList.add('is-on');
    if (ask.current) ask.current.textContent = title;
    const holds = shots.map(() => BEAT);
    cut(0);
    void el.offsetWidth;
    el.style.transition = `clip-path ${OPEN}ms cubic-bezier(0.7, 0, 0.84, 0)`;
    el.style.clipPath = `circle(${r1}px at ${cx}px ${cy}px)`;

    let t = OPEN + holds[0];
    for (let k = 1; k < shots.length; k++) {
      at(t, () => cut(k));
      t += holds[k];
    }
    // the freeze: the last moment stops dead where it is, a film on its frame
    at(t, () => {
      const last = layers[layers.length - 1];
      if (last instanceof HTMLVideoElement) last.pause();
      el.classList.add('is-frozen');
    });
    t += FREEZE;
    // The way back, a question and its answer. The stopped frame draws in from the print to the white panel's own
    // rectangle; the picture overexposes into the panel's paper, like a print bleaching to white, and the question
    // comes up on it, alone and large. Then it is answered: the question glides up into its place at the head of the
    // panel, the layer lifts away over the real panel (the same paper), and there are the answer's first words and
    // the M.
    at(t, () => {
      el.classList.remove('is-frozen');
      el.style.transition = 'none';
      el.style.clipPath = 'inset(0px 0px 0px 0px)';
      void el.offsetWidth;
      el.style.transition = `clip-path ${CONTRACT}ms cubic-bezier(0.76, 0, 0.24, 1)`;
      el.style.clipPath = `inset(${inPanel.map((v) => `${v}px`).join(' ')})`;
    });
    t += CONTRACT;
    at(t, () => el.classList.add('is-paper'));
    t += BLEACH + ASK;
    at(t, () => {
      const q = ask.current;
      const head = document.querySelector('.story-q');
      if (q && head) {
        const a = q.getBoundingClientRect();
        const b = head.getBoundingClientRect();
        const dx = b.left + b.width / 2 - (a.left + a.width / 2);
        const dy = b.top + b.height / 2 - (a.top + a.height / 2);
        const sc = parseFloat(getComputedStyle(head).fontSize) / parseFloat(getComputedStyle(q).fontSize);
        q.style.transition = `transform ${SURFACE}ms cubic-bezier(0.65, 0, 0.35, 1)`;
        q.style.transform = `translate(${dx}px, ${dy}px) scale(${sc})`;
      }
      // the M and the answer come back underneath while the paper lifts off them
      done.current(shots[shots.length - 1].index);
      el.classList.add('is-gone');
    });
    t += SURFACE;
    const tidy = () => {
      el.classList.remove('is-on', 'is-frozen', 'is-paper', 'is-gone');
      el.style.transition = 'none';
      for (const k of ['inset', 'left', 'top', 'width', 'height'] as const) el.style[k] = '';
      if (ask.current) {
        ask.current.style.transition = 'none';
        ask.current.style.transform = '';
      }
      for (const m of layers) {
        if (m instanceof HTMLVideoElement) m.pause();
        m.classList.remove('is-up');
        m.remove();
      }
    };
    at(t, () => {
      tidy();
      prepare();
    });
    return () => {
      timers.forEach((x) => window.clearTimeout(x));
      tidy();
    };
    };
    begin();
    return () => {
      window.clearTimeout(poll);
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  return (
    <div className="trip" ref={root} aria-hidden="true">
      <div className="trip-frame" ref={stage} />
      <div className="trip-vignette" />
      <div className="trip-grain" />
      <div className="trip-paper" />
      <p className="trip-ask" ref={askBox}>
        <span ref={ask} />
      </p>
    </div>
  );
}
