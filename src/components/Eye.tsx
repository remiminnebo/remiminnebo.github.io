import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';

/**
 * The eye in the corner: a filmed eyeball (scripts/build-eye.mjs), sat in the print's bottom right square and masked to
 * its own circle. At rest it holds its first frame. Now and then it rolls round and back (the film's last 1.7 s); when
 * an answer has been told it plays the whole film, the pupil breathing before the roll. The film itself loads a few
 * seconds in, after the first screen has what it needs; the poster stands in until then.
 */

interface EyeProps {
  /** An answer was just told: the whole film plays. */
  wink: number;
  /** Hidden while the cut-show has the screen. */
  away: boolean;
}

// the film: the pupil breathes from the start, the roll begins at frame 84 of 24 fps
const ROLL_FROM = 84 / 24;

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
  const busy = useRef(false);
  const ready = useRef(false);
  const roll = useRef<(from: number) => void>(() => {});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => place(el);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // the film: loaded a few seconds in, then a roll now and then
  useEffect(() => {
    const v = vid.current;
    if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    v.muted = true;
    let timer = 0;
    const rest = () => {
      busy.current = false;
      v.pause();
      v.currentTime = 0;
    };
    roll.current = (from: number) => {
      if (!ready.current || busy.current) return;
      busy.current = true;
      v.currentTime = from;
      v.play().catch(rest);
    };
    const next = () => {
      timer = window.setTimeout(() => {
        roll.current(ROLL_FROM);
        next();
      }, 8000 + Math.random() * 8000);
    };
    const onReady = () => {
      if (ready.current) return;
      ready.current = true;
      next();
    };
    v.addEventListener('ended', rest);
    v.addEventListener('canplaythrough', onReady);
    const load = window.setTimeout(() => {
      v.src = `${import.meta.env.BASE_URL}m/eye.mp4`;
      v.load();
    }, 2500);
    return () => {
      window.clearTimeout(load);
      window.clearTimeout(timer);
      v.removeEventListener('ended', rest);
      v.removeEventListener('canplaythrough', onReady);
    };
  }, []);

  // an answer told: the whole film, the pupil breathing, then the roll
  useEffect(() => {
    if (wink) roll.current(0);
  }, [wink]);

  return (
    <div ref={ref} className={`eye ${away ? 'is-away' : ''}`} aria-hidden="true">
      <video
        ref={vid}
        className="eye-ball"
        poster={`${import.meta.env.BASE_URL}m/eye.webp`}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
      />
    </div>
  );
}
