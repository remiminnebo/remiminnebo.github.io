import { useEffect, useRef, useState } from 'react';
import { stageView } from '../lib/stage.ts';
import {
  bound,
  camera,
  go,
  hold,
  isReduced,
  moving,
  opened,
  push,
  roomAt,
  step,
  type Rect,
} from '../lib/hole.ts';
import '../styles/hole.css';

const BASE = `${import.meta.env.BASE_URL}m/history/`;

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
const rooms = (n: number) => `${WORDS[n] ?? n} ${n === 1 ? 'room' : 'rooms'}`;

/**
 * The plates on the far walls of the hole behind the oracle (src/lib/hole.ts), and the ways down and up.
 *
 * The print draws the rooms (Tunnel.tsx); this hangs a plate on each far wall that has a moment: its film, printed in
 * the room's ink, and under it the year and what it is. Only two walls are ever in sight, the one the camera is in
 * front of and, while it falls through that one, the one behind; both plates are placed every frame on the walls the
 * print has just drawn. The oracle's sheet is the far wall of the first room, and goes the same way.
 *
 * The ways down: the wheel, a finger drawn up the glass, Page Down or the arrow, or the word "deeper". Up: the same
 * the other way, or "up", or "oracle" to go back to the top in one go. While the oracle is thinking (locked), the
 * hole waits.
 *
 * Typing anywhere down the hole is a question for the oracle: the keys go to `onType` and the hole climbs back to
 * the top, so what was typed is waiting in the field when the sheet is home.
 */
export function Hole({
  locked,
  onAway,
  onType,
}: {
  locked: boolean;
  onAway: (away: boolean) => void;
  /** A key typed while away from the oracle's sheet: a character, or 'Backspace'. */
  onType: (key: string) => void;
}) {
  // which room the near plate is in (the far one is the next); and the room you are resting in, when you are
  const [near, setNear] = useState(0);
  const [resting, setResting] = useState<number | null>(0);
  const plates = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const awayRef = useRef(onAway);
  awayRef.current = onAway;
  const typeRef = useRef(onType);
  typeRef.current = onType;
  // whether the sheet is away right now, for the keys
  const isAwayRef = useRef(false);

  // ---- The frame: both plates and the oracle's sheet, on the walls the print draws -----------------------------
  useEffect(() => {
    let raf = 0;
    let nearNow = 0;
    let restNow: number | null = 0;
    let away = false;
    let sheetDriven = false;

    const place = (el: HTMLDivElement | null, on: Rect | null, wall: Rect, shown: number) => {
      if (!el) return;
      if (!on || shown <= 0.001) {
        el.style.visibility = 'hidden';
        return;
      }
      el.style.visibility = '';
      el.style.left = `${on[0]}px`;
      el.style.top = `${on[1]}px`;
      el.style.width = `${on[2]}px`;
      el.style.height = `${on[3]}px`;
      el.style.opacity = shown >= 0.999 ? '' : `${shown}`;
      // everything on the plate is sized from this: 1 at rest, larger as you near it
      el.style.setProperty('--z', `${Math.sqrt((on[2] / wall[2]) * (on[3] / wall[3]))}`);
      // and from the wall's own size at rest, so a plate on a far wall far back keeps its film large
      el.style.setProperty('--wall', `${Math.min(wall[2], wall[3] * 1.6)}`);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const view = stageView();
      const cam = camera(step(now), view);
      const A = roomAt(cam.n);
      const B = roomAt(cam.n + 1);
      const open = cam.t > 0 ? opened(cam.t) : 0;

      if (cam.n !== nearNow) {
        nearNow = cam.n;
        setNear(cam.n);
      }
      place(plates[0].current, A.moment ? cam.onA : null, cam.wallA, 1 - open);
      place(plates[1].current, B.moment && cam.t > 0 ? cam.onB : null, cam.wallB, open);

      // The oracle's sheet: at home it is left to itself (the print's spring moves it); falling through it, or
      // seeing it at the bottom of the hole, it is laid on its wall like a plate.
      const sheet = document.querySelector<HTMLElement>('.window');
      if (sheet) {
        const home = !A.moment && cam.t === 0;
        const target: [Rect, Rect, number] | null = !A.moment ? [cam.wallA, cam.onA, 1 - open] : !B.moment && cam.t > 0 ? [cam.wallB, cam.onB, open] : null;
        if (home) {
          if (sheetDriven) {
            sheet.style.transform = '';
            sheet.style.opacity = '';
            sheet.style.visibility = '';
            sheet.inert = false;
            sheetDriven = false;
          }
        } else {
          sheetDriven = true;
          sheet.inert = true;
          if (!target || target[2] <= 0.001) {
            sheet.style.visibility = 'hidden';
          } else {
            const [rest, on, shown] = target;
            const dx = on[0] + on[2] / 2 - (rest[0] + rest[2] / 2);
            const dy = on[1] + on[3] / 2 - (rest[1] + rest[3] / 2);
            sheet.style.visibility = '';
            sheet.style.transform = `translate(${dx}px, ${dy}px) scale(${on[2] / rest[2]}, ${on[3] / rest[3]})`;
            sheet.style.opacity = `${shown}`;
          }
        }
        const isAway = !home;
        isAwayRef.current = isAway;
        if (isAway !== away) {
          away = isAway;
          awayRef.current(away);
        }
      }

      const rest = moving() ? null : Math.round(cam.n + cam.t);
      if (rest !== restNow) {
        restNow = rest;
        setResting(rest);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- The ways down and up -------------------------------------------------------------------------------------
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable);
    };
    // Something under the wheel that scrolls that way itself (the answer, the history) keeps the wheel.
    const scrolls = (t: EventTarget | null, dy: number) => {
      for (let el = t as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (!/(auto|scroll)/.test(style.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
        if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
      }
      return false;
    };
    const onWheel = (e: WheelEvent) => {
      if (lockedRef.current || e.ctrlKey) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (Math.abs(dy) < Math.abs(e.deltaX) || scrolls(e.target, dy)) return;
      push(Math.max(-0.6, Math.min(0.6, dy / 700)));
    };
    // A finger drawn up the glass goes down, as a page would scroll; on the oracle's sheet it is the sheet's.
    let finger: { id: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || lockedRef.current) return;
      const t = e.target as HTMLElement;
      if (t.closest('.window, button, a, textarea, input')) return;
      finger = { id: e.pointerId, y: e.clientY };
      hold(true);
    };
    const onMove = (e: PointerEvent) => {
      if (!finger || e.pointerId !== finger.id) return;
      push((finger.y - e.clientY) / (window.innerHeight * 0.6));
      finger.y = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (!finger || e.pointerId !== finger.id) return;
      finger = null;
      hold(false);
    };
    let climbing = false;
    const onFocus = (e: FocusEvent) => {
      if (typing(e.target)) climbing = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (lockedRef.current || e.metaKey || e.ctrlKey || e.altKey) return;
      // Down the hole the sheet is out of reach (inert), so typing would go nowhere: send it to the field and climb.
      // Keys keep going there while it climbs, until the field has the caret, so a quick typist loses nothing.
      if ((isAwayRef.current || climbing) && !typing(e.target) && (e.key.length === 1 || e.key === 'Backspace')) {
        e.preventDefault();
        climbing = true;
        go(0);
        typeRef.current(e.key);
        return;
      }
      // The oracle's field holds focus on arrival; an empty field has no use for the page keys, so they still fall.
      const page = e.key === 'PageDown' || e.key === 'PageUp';
      if (typing(e.target) && !(page && !(e.target as HTMLTextAreaElement).value)) return;
      const here = bound();
      if (e.key === 'PageDown' || e.key === 'ArrowDown') go(here + 1);
      else if ((e.key === 'PageUp' || e.key === 'ArrowUp') && here > 0) go(here - 1);
      else if (e.key === 'Home' && here > 0) go(0);
      else return;
      e.preventDefault();
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('focusin', onFocus);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // only the plate you are resting in front of can be reached; the other is in passing
  useEffect(() => {
    plates.forEach((p, slot) => {
      if (p.current) p.current.inert = !(slot === 0 && resting === near);
    });
  });

  const here = resting !== null ? roomAt(resting) : null;
  return (
    <>
      {[near, near + 1].map((n, slot) => {
        const room = roomAt(n);
        const m = room.moment;
        const front = slot === 0 && resting === n;
        return (
          <div
            key={slot}
            ref={plates[slot]}
            className={`plate ${front ? 'is-front' : ''}`}
            style={{ visibility: 'hidden', '--room-ink': room.ink } as React.CSSProperties}
            aria-hidden={!front}
          >
            {m && (
              <>
                <div className="plate-head">
                  <span className="plate-words">
                    <button className="word" onClick={() => go(n - 1)}>
                      up
                    </button>
                    {n > 1 && (
                      <button className="word" onClick={() => go(0)}>
                        oracle
                      </button>
                    )}
                  </span>
                  <button className="word" onClick={() => go(n + 1)}>
                    deeper
                  </button>
                </div>
                <div className="plate-film">
                  <video
                    key={m.id}
                    src={`${BASE}${m.id}.mp4`}
                    poster={`${BASE}${m.id}.webp`}
                    muted
                    loop
                    playsInline
                    autoPlay={!isReduced()}
                    preload="auto"
                    disablePictureInPicture
                    aria-hidden="true"
                  />
                  <span className="plate-tint" />
                </div>
                <p className="plate-label">
                  <span className="plate-year">{m.year}</span>
                  <span className="plate-what">{m.moment}</span>
                </p>
              </>
            )}
          </div>
        );
      })}
      <p className="unseen" aria-live="polite">
        {resting === null || !here
          ? ''
          : here.moment
            ? `${here.moment.year}. ${here.moment.moment}. ${rooms(resting)} down.`
            : resting > 0
              ? `Back at the oracle, ${rooms(resting)} down.`
              : ''}
      </p>
    </>
  );
}
