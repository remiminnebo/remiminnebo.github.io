import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { LENGTHS, TONES, type LengthPref, type Tone } from '../lib/api.ts';
import { SCENES } from '../lib/scenes.ts';

interface ProgrammeProps {
  tone: Tone;
  length: LengthPref;
  onTone: (tone: Tone) => void;
  onLength: (length: LengthPref) => void;
}

/**
 * Arrow keys move through a radio group and select as they go; Tab leaves it.
 * One stop per group keeps the programme quick to cross with a keyboard.
 */
function useRadioKeys<T extends string>(values: readonly T[], current: T, select: (value: T) => void) {
  const groupRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = values[(values.indexOf(current) + step + values.length) % values.length];
    select(next);
    const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons?.[values.indexOf(next)]?.focus();
  };
  return { groupRef, onKeyDown };
}

/** The playbill: five scenes, one per voice, and the running time. */
export function Programme({ tone, length, onTone, onLength }: ProgrammeProps) {
  const voices = useRadioKeys(TONES, tone, onTone);
  const times = useRadioKeys(LENGTHS, length, onLength);

  return (
    <div className="programme">
      <div className="voices" role="radiogroup" aria-label="Voice" ref={voices.groupRef} onKeyDown={voices.onKeyDown}>
        {TONES.map((t) => {
          const scene = SCENES[t];
          const on = t === tone;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className="voice"
              style={{ '--key': scene.key } as CSSProperties}
              onClick={() => onTone(t)}
            >
              <span className="voice-line">
                <span className="swatch" aria-hidden="true" />
                <span className="numeral">{scene.numeral}</span>
                <span className="voice-name">{scene.voice}</span>
              </span>
              <span className="voice-scene">{scene.title}</span>
            </button>
          );
        })}
      </div>

      <div className="runtime">
        <span className="runtime-label" id="runtime-label">
          Running time
        </span>
        <div
          className="runtime-options"
          role="radiogroup"
          aria-labelledby="runtime-label"
          ref={times.groupRef}
          onKeyDown={times.onKeyDown}
        >
          {LENGTHS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={l === length}
              tabIndex={l === length ? 0 : -1}
              onClick={() => onLength(l)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
