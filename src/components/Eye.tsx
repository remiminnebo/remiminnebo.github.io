import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';
import { afterFirstScreen } from '../lib/ready.ts';

/**
 * The eye in the corner: a filmed eyeball (scripts/build-eye.mjs), sat in the print's bottom right square and masked
 * to its own circle. No lids: it lives through the ball itself.
 * - it looks: at the pointer (or a touch), at the field while you type, and when nothing happens it glances about on
 *   its own in quick saccades. The look is the film slid a little inside its circle.
 * - its pupil answers: it widens as the pointer comes near and while you type, widens most when an answer is asked
 *   for, and at rest it never quite holds still. The pupil is a dark disc laid exactly over the film's own and moved
 *   with it, so it can only grow from the film's size, never shrink below it.
 * - it breathes, a slow swell, and every few seconds it twitches: a quick squash and spring back.
 * - when an answer is asked for, or it comes back from the cut-show, it rolls round and back (the film's last 1.7 s);
 *   left alone it rolls now and then too.
 * - it can be poked: hover and the pupil opens to you; click and it flinches, rolls, and takes you to the oracle's
 *   field (back up the hole first, if you are down it).
 * The film loads a few seconds in; the poster stands in until then. Reduced motion: a still eye.
 */

interface EyeProps {
  /** A new answer was asked for. */
  wink: number;
  /** Hidden while the cut-show has the screen. */
  away: boolean;
  /** The eye was clicked. */
  onPoke: () => void;
}

// the film: the roll begins at frame 84 of 24 fps
const ROLL_FROM = 84 / 24;
// how far the eye can look, as a share of its size; the film is drawn larger so its edge never shows
const REACH = 0.06;
const ZOOM = 1.15;

function place(el: HTMLElement) {
  const v = stageView();
  const st = computeStage(v.w, v.h, v.top);
  const [cx, cy] = st.cell;
  const cell = Math.min(cx, cy);
  const s = Math.round(Math.max(34, Math.min(84, cell * (v.w < 600 ? 0.8 : 0.62))));
  const foot = v.top + v.h;
  el.style.width = `${s}px`;
  el.style.left = `${Math.round(Math.min(v.w - 6 - s, v.w - cx / 2 - s / 2))}px`;
  el.style.top = `${Math.round(Math.min(foot - 6 - s, foot - cy / 2 - s / 2))}px`;
}

const f = (n: number) => n.toFixed(3);

export function Eye({ wink, away, onPoke }: EyeProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const look = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const pupil = useRef<HTMLSpanElement>(null);
  const cueRef = useRef<() => void>(() => {});
  const pokeRef = useRef<() => void>(() => {});
  const wasAway = useRef(away);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => place(el);
    fit();
    // the stage moves with a phone's keyboard as well as with the window
    const vv = window.visualViewport;
    window.addEventListener('resize', fit);
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('focusin', fit);
    window.addEventListener('focusout', fit);
    return () => {
      window.removeEventListener('resize', fit);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('focusin', fit);
      window.removeEventListener('focusout', fit);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    const box = look.current;
    const v = vid.current;
    const pu = pupil.current;
    if (!el || !box || !v || !pu || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    v.muted = true;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };

    // ---- the twitch: a quick squash and spring back ----
    let lastTwitch = 0;
    const twitch = () => {
      if (rolling) return;
      lastTwitch = performance.now();
      el.classList.remove('is-twitch');
      void el.offsetWidth;
      el.classList.add('is-twitch');
    };
    el.addEventListener('animationend', (e) => {
      if (e.animationName === 'eye-twitch') el.classList.remove('is-twitch');
    });

    // ---- the look ----
    let gx = 0;
    let gy = 0;
    let tx = 0;
    let ty = 0;
    let pointerAt = 0;
    let typingAt = 0;
    let near = 0;
    let rolling = false;
    const lookAt = (x: number, y: number, far = 520) => {
      const r = el.getBoundingClientRect();
      const ddx = x - (r.left + r.width / 2);
      const ddy = y - (r.top + r.height / 2);
      let dx = ddx / far;
      let dy = ddy / far;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      // a big jump of the eyes now and then comes with a twitch
      if (Math.hypot(dx - tx, dy - ty) > 0.9 && Math.random() < 0.35 && performance.now() - lastTwitch > 1500) twitch();
      tx = dx;
      ty = dy;
      return Math.hypot(ddx, ddy);
    };
    const onPointer = (e: PointerEvent) => {
      pointerAt = performance.now();
      const d = lookAt(e.clientX, e.clientY);
      near = Math.max(0, 1 - d / 320);
    };
    const onKey = (e: KeyboardEvent) => {
      const field = (e.target as HTMLElement | null)?.closest?.('.ask');
      if (!field) return;
      typingAt = performance.now();
      const r = field.getBoundingClientRect();
      lookAt(r.left + r.width / 2 + (Math.random() - 0.5) * r.width * 0.3, r.top + r.height / 2);
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    window.addEventListener('keydown', onKey);

    // left alone, it glances about on its own
    const wander = () => {
      const now = performance.now();
      if (!rolling && now - pointerAt > 3500 && now - typingAt > 2500) {
        near *= 0.5;
        if (Math.random() < 0.28) {
          tx = 0;
          ty = 0;
        } else {
          const a = Math.random() * Math.PI * 2;
          const d = 0.25 + Math.random() * 0.6;
          tx = Math.cos(a) * d;
          ty = Math.sin(a) * d * 0.7;
        }
      }
      later(wander, 900 + Math.random() * 2600);
    };
    wander();

    // every few seconds a twitch, sometimes two
    const twitches = () => {
      later(() => {
        if (!rolling) {
          twitch();
          if (Math.random() < 0.18) later(twitch, 330);
        }
        twitches();
      }, 3200 + Math.random() * 5600);
    };
    twitches();

    // ---- the pupil: a surge when an answer is asked for ----
    let surge = 0;

    // ---- the film: loaded a few seconds in, then a roll now and then ----
    let ready = false;
    const rest = () => {
      v.pause();
      v.currentTime = 0;
      later(() => {
        rolling = false;
        el.classList.remove('is-rolling');
        twitch();
      }, 60);
    };
    const roll = () => {
      if (!ready || rolling) return;
      rolling = true;
      el.classList.add('is-rolling');
      tx = 0;
      ty = 0;
      v.currentTime = ROLL_FROM;
      v.play().catch(() => {
        rolling = false;
        el.classList.remove('is-rolling');
      });
    };
    cueRef.current = () => {
      surge = 1;
      later(roll, 700);
    };
    // poked: a flinch, the pupil flares, and a roll right away
    let hover = 0;
    pokeRef.current = () => {
      surge = 1.2;
      twitch();
      later(roll, 180);
    };
    el.addEventListener('pointerenter', () => (hover = 1));
    el.addEventListener('pointerleave', () => (hover = 0));
    const rolls = () =>
      later(() => {
        if (performance.now() - typingAt > 4000) roll();
        rolls();
      }, 22000 + Math.random() * 24000);
    const onReady = () => {
      if (ready) return;
      ready = true;
      rolls();
    };
    v.addEventListener('ended', rest);
    v.addEventListener('canplaythrough', onReady);
    // the film waits until the first screen is there, so it doesn't hold it up on a slow line
    const filmWait = afterFirstScreen(() =>
      later(() => {
        v.src = `${import.meta.env.BASE_URL}m/eye.mp4`;
        v.load();
      }, 2500),
    );

    // ---- every frame: quick saccades, and a pupil that is never quite still ----
    let raf = 0;
    let p = 1;
    const frame = (now: number) => {
      gx += (tx - gx) * 0.3;
      gy += (ty - gy) * 0.3;
      box.style.transform = `translate(${f(gx * REACH * 100)}%, ${f(gy * REACH * 100)}%) scale(${ZOOM})`;
      const typing = Math.max(0, 1 - (now - typingAt) / 2200);
      surge *= 0.985;
      const target =
        1 + 0.06 + 0.04 * Math.sin(now / 900) * Math.sin(now / 2300) + near * 0.28 + typing * 0.3 + surge * 0.5 + hover * 0.35;
      p += (target - p) * 0.06;
      pu.style.transform = `translate(-50%, -50%) scale(${f(p)})`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      filmWait();
      for (const t of timers) window.clearTimeout(t);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
      v.removeEventListener('ended', rest);
      v.removeEventListener('canplaythrough', onReady);
    };
  }, []);

  // a new answer asked for: the pupil surges and the eye rolls (once it is back from the cut-show, if that is on)
  useEffect(() => {
    if (wink && !away) cueRef.current();
  }, [wink]);
  useEffect(() => {
    if (wasAway.current && !away) {
      const t = window.setTimeout(() => cueRef.current(), 450);
      wasAway.current = away;
      return () => window.clearTimeout(t);
    }
    wasAway.current = away;
  }, [away]);

  return (
    <button
      ref={ref}
      type="button"
      className={`eye ${away ? 'is-away' : ''}`}
      aria-label="Ask the oracle"
      title="Ask the oracle"
      tabIndex={away ? -1 : 0}
      onClick={() => {
        pokeRef.current();
        onPoke();
      }}
    >
      <div className="eye-ball">
        <div ref={look} className="eye-look">
          <video
            ref={vid}
            className="eye-film"
            poster={`${import.meta.env.BASE_URL}m/eye.webp`}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
          />
          <span ref={pupil} className="eye-pupil" />
        </div>
      </div>
    </button>
  );
}
