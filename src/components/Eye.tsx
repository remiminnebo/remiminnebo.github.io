import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';

/**
 * The eye in the corner: the painted eyeball from the pink M, sat in the print's bottom right square, blinking now and
 * then and winking when a question is cast. Its lids are the M's pink, clipped to the eyeball's own outline, so they
 * close over it like real ones.
 */

interface EyeProps {
  /** A question was just cast: wink. */
  wink: number;
  /** Hidden while the cut-show has the screen. */
  away: boolean;
}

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

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => place(el);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // a blink: the lids meet and part again; now and then a second one straight after
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const blink = (twice: boolean) => {
      el.classList.remove('is-shut');
      void el.offsetWidth;
      el.classList.add('is-shut');
      timer = window.setTimeout(() => {
        el.classList.remove('is-shut');
        if (twice) timer = window.setTimeout(() => blink(false), 170);
        else next();
      }, 150);
    };
    const next = () => {
      timer = window.setTimeout(() => blink(Math.random() < 0.22), 2600 + Math.random() * 4400);
    };
    next();
    return () => window.clearTimeout(timer);
  }, []);

  // the wink: a slower, deliberate close, held a beat
  useEffect(() => {
    const el = ref.current;
    if (!wink || !el) return;
    el.classList.add('is-wink');
    const t = window.setTimeout(() => el.classList.remove('is-wink'), 520);
    return () => window.clearTimeout(t);
  }, [wink]);

  return (
    <div ref={ref} className={`eye ${away ? 'is-away' : ''}`} aria-hidden="true">
      <div className="eye-ball" style={{ ['--eye' as string]: `url(${import.meta.env.BASE_URL}m/eye.webp)` }}>
        <span className="eye-lid eye-lid-top" />
        <span className="eye-lid eye-lid-bottom" />
      </div>
    </div>
  );
}
