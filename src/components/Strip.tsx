import { forwardRef } from 'react';
import type { Program } from '../lib/programs.ts';

interface StripProps {
  program: Program;
  status: 'ready' | 'working' | 'printed';
  count: number;
  historyOpen: boolean;
  onHistory: () => void;
}

const STATUS = { ready: 'Ready', working: 'Working', printed: 'Printed' };

/** The ruled strip across the top: the house, the machine's state, the archive. */
export const Strip = forwardRef<HTMLButtonElement, StripProps>(function Strip(
  { program, status, count, historyOpen, onHistory },
  historyRef,
) {
  return (
    <header className="strip">
      <a className="strip-brand" href="/">
        minnebo<span>.ai</span>
      </a>
      <p className="strip-now">
        <span className="led" data-status={status} aria-hidden="true" />
        <span className="strip-label">{STATUS[status]}</span>
        <span className="strip-program">
          Program {program.numeral} · {program.name}
        </span>
      </p>
      <button
        ref={historyRef}
        type="button"
        className="strip-archive"
        onClick={onHistory}
        aria-expanded={historyOpen}
        aria-controls="printouts"
      >
        Printouts <span className="count">{count}</span>
      </button>
    </header>
  );
});
