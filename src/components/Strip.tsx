import { forwardRef } from 'react';
import type { Scene } from '../lib/scenes.ts';

interface StripProps {
  scene: Scene;
  count: number;
  historyOpen: boolean;
  onHistory: () => void;
}

/** The ruled strip across the top: the house, tonight's scene, the archive. */
export const Strip = forwardRef<HTMLButtonElement, StripProps>(function Strip(
  { scene, count, historyOpen, onHistory },
  historyRef,
) {
  return (
    <header className="strip">
      <a className="strip-brand" href="/">
        minnebo<span>.ai</span>
      </a>
      <p className="strip-now">
        <span className="strip-label">Now playing</span>
        <span className="strip-scene">
          {scene.numeral} · {scene.voice} · <i>{scene.title}</i>
        </span>
      </p>
      <button
        ref={historyRef}
        type="button"
        className="strip-archive"
        onClick={onHistory}
        aria-expanded={historyOpen}
        aria-controls="past-performances"
      >
        Past performances <span className="count">{count}</span>
      </button>
    </header>
  );
});
