import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';

/**
 * The eye in the corner: a filmed eyeball (scripts/build-eye.mjs) under pink lids, sat in the print's bottom right
 * square and masked to its own circle. It is alive:
 * - it looks: at the pointer (or a touch), at the field while you type, and when nothing happens it glances about on
 *   its own in quick saccades. The look is the film slid a little inside its circle; the upper lid rides with it.
 * - it blinks: fast to close, slower to open, every few seconds, sometimes twice, and often with a big glance.
 * - it winks, slow and held, when it comes back from the cut-show with an answer, or when a new one is asked for.
 * - now and then it rolls round and back (the film's last 1.7 s), and a blink hides the cut back to rest.
 * The film loads a few seconds in, after the first screen; the poster stands in until then. Reduced motion: a still eye.
 */

interface EyeProps {
  /** A new answer was asked for: wink. */
  wink: number;
  /** Hidden while the cut-show has the screen. */
  away: boolean;
}

// the film: the roll begins at frame 84 of 24 fps
const ROLL_FROM = 84 / 24;
// how far the eye can look, as a share of its size; the film is drawn larger so its edge never shows
const REACH = 0.06;
const ZOOM = 1.15;

function place(el: HTMLElement) {
  const v = stageView();
  const st = computeStage(v.w, v.h);
  const [cx, cy] = st.cell;
  const cell = Math.min(cx, cy);
  const s = Math.round(Math.max(44, Math.min(112, cell * (v.w < 600 ? 1.05 : 0.86))));
  el.style.width = `${s}px`;
  el.style.left = `${Math.round(Math.min(v.w - 6 - s, v.w - cx / 2 - s / 2))}px`;
  el.style.top = `${Math.round(Math.min(v.h - 6 - s, v.h - cy / 2 - s / 2))}px`;
}

export function Eye({ wink, away }: EyeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const blinkRef = useRef<(kind: 'blink' | 'wink') => void>(() => {});
  const wasAway = useRef(away);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => place(el);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const el = ref.current;
    const v = vid.current;
    if (!el || !v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    v.muted = true;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };

    // ---- the lids ----
    let shut = false;
    let lastBlink = 0;
    const blink = (kind: 'blink' | 'wink', then?: () => void) => {
      if (shut) return;
      shut = true;
      lastBlink = performance.now();
      const cls = kind === 'wink' ? 'is-wink' : 'is-shut';
      el.classList.add(cls);
      later(() => {
        then?.();
        el.classList.remove(cls);
        later(() => (shut = false), kind === 'wink' ? 260 : 170);
      }, kind === 'wink' ? 560 : 120);
    };
    blinkRef.current = (kind) => blink(kind);

    // ---- the look ----
    let gx = 0;
    let gy = 0;
    let tx = 0;
    let ty = 0;
    let pointerAt = 0;
    let typingAt = 0;
    let rolling = false;
    const lookAt = (x: number, y: number, far = 520) => {
      const r = el.getBoundingClientRect();
      let dx = (x - (r.left + r.width / 2)) / far;
      let dy = (y - (r.top + r.height / 2)) / far;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      // a big jump of the eyes often comes with a blink
      if (Math.hypot(dx - tx, dy - ty) > 0.9 && Math.random() < 0.5 && performance.now() - lastBlink > 1500) blink('blink');
      tx = dx;
      ty = dy;
    };
    const onPointer = (e: PointerEvent) => {
      pointerAt = performance.now();
      lookAt(e.clientX, e.clientY);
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
        if (Math.random() < 0.3) {
          tx = 0;
          ty = 0;
        } else {
          const a = Math.random() * Math.PI * 2;
          const d = 0.25 + Math.random() * 0.6;
          if (Math.random() < 0.35 && now - lastBlink > 1500) blink('blink');
          tx = Math.cos(a) * d;
          ty = Math.sin(a) * d * 0.7;
        }
      }
      later(wander, 900 + Math.random() * 2600);
    };
    wander();

    // ---- the blinks, every few seconds, sometimes twice ----
    const blinks = () => {
      later(() => {
        if (!rolling) {
          blink('blink');
          if (Math.random() < 0.2) later(() => blink('blink'), 340);
        }
        blinks();
      }, 2400 + Math.random() * 4800);
    };
    blinks();

    // ---- the film: loaded a few seconds in, then a roll now and then ----
    let ready = false;
    const rest = () => {
      blink('blink', () => {
        v.pause();
        v.currentTime = 0;
      });
      later(() => (rolling = false), 300);
    };
    const roll = () => {
      if (!ready || rolling || shut) return;
      rolling = true;
      tx = 0;
      ty = 0;
      v.currentTime = ROLL_FROM;
      v.play().catch(() => {
        rolling = false;
      });
    };
    const rolls = () => later(() => {
      if (performance.now() - typingAt > 4000) roll();
      rolls();
    }, 18000 + Math.random() * 22000);
    const onReady = () => {
      if (ready) return;
      ready = true;
      rolls();
    };
    v.addEventListener('ended', rest);
    v.addEventListener('canplaythrough', onReady);
    later(() => {
      v.src = `${import.meta.env.BASE_URL}m/eye.mp4`;
      v.load();
    }, 2500);

    // ---- every frame: the eyes move in quick saccades, the upper lid rides with them ----
    let raf = 0;
    const frame = () => {
      gx += (tx - gx) * 0.3;
      gy += (ty - gy) * 0.3;
      v.style.transform = `translate(${(gx * REACH * 100).toFixed(2)}%, ${(gy * REACH * 100).toFixed(2)}%) scale(${ZOOM})`;
      el.style.setProperty('--lt', `${(11 + gy * 7).toFixed(2)}%`);
      el.style.setProperty('--lb', `${(7 - gy * 3).toFixed(2)}%`);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      for (const t of timers) window.clearTimeout(t);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
      v.removeEventListener('ended', rest);
      v.removeEventListener('canplaythrough', onReady);
    };
  }, []);

  // a new answer asked for: wink (unless the cut-show has the screen; then it winks when it comes back)
  useEffect(() => {
    if (wink && !away) blinkRef.current('wink');
  }, [wink]);
  useEffect(() => {
    if (wasAway.current && !away) {
      const t = window.setTimeout(() => blinkRef.current('wink'), 450);
      wasAway.current = away;
      return () => window.clearTimeout(t);
    }
    wasAway.current = away;
  }, [away]);

  return (
    <div ref={ref} className={`eye ${away ? 'is-away' : ''}`} aria-hidden="true">
      <div className="eye-ball">
        <video
          ref={vid}
          className="eye-film"
          poster={`${import.meta.env.BASE_URL}m/eye.webp`}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
        />
        <span className="eye-lid eye-lid-top" />
        <span className="eye-lid eye-lid-bottom" />
      </div>
    </div>
  );
}
