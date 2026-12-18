import { useEffect, useRef } from 'react';
import { HISTORY, type Moment } from '../lib/history.ts';

const BASE = `${import.meta.env.BASE_URL}m/history/`;

/** A moment's still: the photograph, or a clip's graded middle frame. */
export const tripPlate = (i: number) => `${BASE}${(HISTORY[i] ?? HISTORY[0])?.id ?? '01'}.webp`;

/**
 * The trip. The moment a question is cast, the emblem bursts open over the whole screen and history goes by in
 * hard cuts: real moments, photographs and film, fourteen of them drawn at random from the whole reel in no order,
 * all through the one grade (blue-black shadows, the royal blue in the middle, the paper in the lights), each punched
 * in and gone. It stops dead on the last of them, a freeze frame with the question slammed across it, and falls back
 * into the emblem; then the story begins.
 *
 * The next run is chosen and loaded ahead, in the background: photographs decoded, clips buffered, so every cut is
 * instant. A clip that isn't ready by its cut is shown as its graded still instead.
 */

const MOMENTS = 14;
// how long each cut holds, in ms: a hard run that quickens to a blur in the middle, then breathes out toward the
// freeze. Film holds longer.
const BEATS = [420, 330, 270, 220, 180, 150, 130, 120, 130, 160, 210, 280, 380, 520];
const FILM = 820;
const FREEZE = 1400;
const OPEN = 300;
const CLOSE = 380;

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
  const caption = useRef<HTMLSpanElement>(null);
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

    // it opens out of the emblem: a circle from its centre, growing to cover the screen
    const stamp = document.querySelector('.stamp')?.getBoundingClientRect();
    const cx = stamp ? stamp.left + stamp.width / 2 : window.innerWidth / 2;
    const cy = stamp ? stamp.top + stamp.height / 2 : window.innerHeight / 2;
    const r0 = stamp ? stamp.width / 2 : 0;
    const r1 = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    let up: HTMLElement | null = null;
    const lower = () => {
      if (!up) return;
      up.classList.remove('is-up');
      if (up instanceof HTMLVideoElement) up.pause();
      up = null;
    };

    const cut = (k: number, hold: number) => {
      const media = layers[k];
      lower();
      // each shot its own punch: pushed in or pulled back, a little off centre
      const push = Math.random() < 0.55;
      const ox = (Math.random() - 0.5) * 5;
      const oy = (Math.random() - 0.5) * 5;
      media.style.transition = 'none';
      media.style.transform = `translate(${ox}%, ${oy}%) scale(${push ? 1.0 : 1.12})`;
      media.classList.add('is-up');
      if (media instanceof HTMLVideoElement) {
        media.currentTime = 0;
        media.play().catch(() => {});
      }
      void media.offsetWidth;
      media.style.transition = `transform ${hold}ms cubic-bezier(0.2, 0.6, 0.35, 1)`;
      media.style.transform = `translate(${ox * 0.3}%, ${oy * 0.3}%) scale(${push ? 1.1 : 1.02})`;
      up = media;
    };

    el.style.transition = 'none';
    el.style.clipPath = `circle(${r0}px at ${cx}px ${cy}px)`;
    el.classList.add('is-on');
    if (caption.current) caption.current.textContent = title;
    const holds = shots.map((s, k) => Math.max(BEATS[k] ?? 240, s.m.kind === 'clip' && layers[k] === s.el ? FILM : 0));
    cut(0, OPEN + holds[0]);
    void el.offsetWidth;
    el.style.transition = `clip-path ${OPEN}ms cubic-bezier(0.7, 0, 0.84, 0)`;
    el.style.clipPath = `circle(${r1}px at ${cx}px ${cy}px)`;

    let t = OPEN + holds[0];
    for (let k = 1; k < shots.length; k++) {
      at(t, () => cut(k, holds[k]));
      t += holds[k];
    }
    // the freeze: the last moment stops dead where it is, a film on its frame, and the question slams across it
    at(t, () => {
      const last = layers[layers.length - 1];
      if (last instanceof HTMLVideoElement) last.pause();
      const m = getComputedStyle(last).transform;
      last.style.transition = 'none';
      last.style.transform = m === 'none' ? '' : m;
      el.classList.add('is-frozen');
    });
    t += FREEZE;
    at(t, () => {
      el.style.transition = `clip-path ${CLOSE}ms cubic-bezier(0.16, 1, 0.3, 1)`;
      el.style.clipPath = `circle(${r0}px at ${cx}px ${cy}px)`;
    });
    const tidy = () => {
      el.classList.remove('is-on', 'is-frozen');
      el.style.transition = 'none';
      for (const m of layers) {
        if (m instanceof HTMLVideoElement) m.pause();
        m.classList.remove('is-up');
        m.remove();
      }
    };
    at(t + CLOSE, () => {
      tidy();
      finish(shots[shots.length - 1].index);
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
      <p className="trip-title">
        <span ref={caption} />
      </p>
    </div>
  );
}
