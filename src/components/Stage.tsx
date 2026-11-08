import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { TONES, type Tone } from '../lib/api.ts';
import { SCENES } from '../lib/scenes.ts';
import { SceneArt } from './SceneArt.tsx';

const LAMPS = 11;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One side drape, gathered by a tie-back two fifths of the way down. */
function Drape({ side }: { side: 'left' | 'right' }) {
  return (
    <svg className={`drape drape--${side}`} viewBox="0 0 100 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="drape-cloth" d="M0 0H100C98 240 78 470 52 590C70 700 88 860 96 1000H0Z" />
      <g className="drape-pleats">
        <path d="M24 0C24 260 20 470 14 590C18 720 22 870 24 1000" />
        <path d="M50 0C48 260 38 470 30 590C38 720 46 870 50 1000" />
        <path d="M76 0C72 260 56 470 42 590C56 720 68 870 74 1000" />
      </g>
      <path className="drape-tie" d="M0 572C20 570 40 574 58 584L56 606C38 598 18 596 0 598Z" />
    </svg>
  );
}

interface StageProps {
  tone: Tone;
  /** Down before the first performance and while an answer is prepared. */
  curtainDown: boolean;
  thinking: boolean;
  /** Bumped on every keystroke: the footlights flare a little. */
  pulse: number;
  children?: ReactNode;
}

export function Stage({ tone, curtainDown, thinking, pulse, children }: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const apronRef = useRef<HTMLDivElement>(null);
  const scene = SCENES[tone];

  // Typing brings the footlights up for a moment, spreading out from the
  // centre lamp, the way the old planet woke up under the keys.
  useEffect(() => {
    if (!pulse || reducedMotion()) return;
    const lamps = apronRef.current?.querySelectorAll('i');
    lamps?.forEach((lamp, i) => {
      lamp.animate(
        [
          { opacity: 1, transform: 'scaleX(1.35)', filter: 'brightness(1.15)' },
          { opacity: 0.82, transform: 'scaleX(1)', filter: 'brightness(1)' },
        ],
        { duration: 520, delay: Math.abs(i - (LAMPS - 1) / 2) * 24, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    });
  }, [pulse]);

  // The drapes and pelmet hang nearer the audience than the painted flats, so
  // they travel further under the pointer: the paper layers read as depth.
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', ((e.clientX - rect.left) / rect.width - 0.5).toFixed(3));
    el.style.setProperty('--my', ((e.clientY - rect.top) / rect.height - 0.5).toFixed(3));
  };

  const onPointerLeave = () => {
    stageRef.current?.style.setProperty('--mx', '0');
    stageRef.current?.style.setProperty('--my', '0');
  };

  return (
    <div className="stage" ref={stageRef} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      <div className="proscenium">
        <div className="proscenium-head">
          <h1 className="marquee">Minnebo</h1>
          <p className="billing">The theatre of one question</p>
        </div>

        <div className="opening" data-curtain={curtainDown ? 'down' : 'up'} data-thinking={thinking}>
          {TONES.map((t) => (
            <SceneArt key={t} tone={t} active={t === tone} />
          ))}

          <div className="curtain" aria-hidden="true">
            <span className="monogram">M</span>
            <span className="curtain-note">One moment, please</span>
          </div>

          <Drape side="left" />
          <Drape side="right" />

          {children}

          <div className="pelmet" aria-hidden="true" />
          <div className="grain" aria-hidden="true" />
        </div>

        <div className="apron" ref={apronRef} aria-hidden="true">
          {Array.from({ length: LAMPS }, (_, i) => (
            <i key={i} style={{ '--i': Math.abs(i - (LAMPS - 1) / 2) } as CSSProperties} />
          ))}
        </div>
      </div>

      {/* A set designer's elevation: the parts of the stage, named in the margin. */}
      <div className="callouts" aria-hidden="true">
        <span className="callout callout--left callout--frame">Proscenium</span>
        <span className="callout callout--left callout--drape">Drape and tie-back</span>
        <span className="callout callout--right callout--backdrop">
          <span>
            Backdrop <b>{scene.title}</b>
          </span>
        </span>
        <span className="callout callout--right callout--lamps">Footlights</span>
      </div>
    </div>
  );
}
