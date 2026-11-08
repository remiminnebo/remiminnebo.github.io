import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { LENGTHS, TONES, type LengthPref, type Tone } from '../lib/api.ts';
import { PROGRAMS } from '../lib/programs.ts';

interface ProgrammeProps {
  tone: Tone;
  length: LengthPref;
  onTone: (tone: Tone) => void;
  onLength: (length: LengthPref) => void;
}

/**
 * Arrow keys move through a radio group and select as they go; Tab leaves it.
 * One stop per group keeps the console quick to cross with a keyboard.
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

/** The program keys: five voices, each with its lamp, and the length of the output. */
export function Programme({ tone, length, onTone, onLength }: ProgrammeProps) {
  const programs = useRadioKeys(TONES, tone, onTone);
  const lengths = useRadioKeys(LENGTHS, length, onLength);

  return (
    <div className="programme">
      <div className="programs" role="radiogroup" aria-label="Program (voice)" ref={programs.groupRef} onKeyDown={programs.onKeyDown}>
        {TONES.map((t) => {
          const p = PROGRAMS[t];
          const on = t === tone;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className="program"
              style={{ '--lamp': p.lamp } as CSSProperties}
              onClick={() => onTone(t)}
            >
              <span className="program-top">
                <span className="lamp" aria-hidden="true" />
                <span className="numeral">{p.numeral}</span>
              </span>
              <span className="program-name">{p.name}</span>
              <span className="program-line">{p.line}</span>
            </button>
          );
        })}
      </div>

      <div className="output">
        <span className="output-label" id="output-label">
          Output
        </span>
        <div
          className="output-options"
          role="radiogroup"
          aria-labelledby="output-label"
          ref={lengths.groupRef}
          onKeyDown={lengths.onKeyDown}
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
