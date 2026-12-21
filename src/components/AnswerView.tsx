import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '../lib/markdown.ts';
import { holdFor, piecesOf } from '../lib/pieces.ts';
import type { Tone } from '../lib/api.ts';

/** The voices, in the order the answer passes through them. The oracle's own comes first. `signed` is how an
 *  answer in that voice is signed; `ask` is the plain words for asking that voice instead. */
const VOICES: { tone: Tone; signed: string; ask: string }[] = [
  { tone: 'zen', signed: 'the oracle', ask: 'ask the oracle' },
  { tone: 'stoic', signed: 'a stoic', ask: 'ask a stoic' },
  { tone: 'sufi', signed: 'a mystic', ask: 'ask a mystic' },
  { tone: 'plain', signed: 'said plainly', ask: 'say it plainly' },
];

interface AnswerViewProps {
  question: string;
  answer: string;
  /** No answer yet: three dots where it will be told. */
  waiting: boolean;
  streaming: boolean;
  /** Who spoke this answer. */
  voice: Tone;
  onShare: () => Promise<string | null>;
  /** Hear the same question again, in the next voice. */
  onEcho: (tone: Tone) => void;
  onCopied: (message: string) => void;
  /** Each time a new piece is set, and once more when the whole answer settles. */
  onPiece: () => void;
  /** The trip has the screen: the story waits for it. */
  paused: boolean;
}

/**
 * The answer, told as a story: one piece at a time, five or six words, set in the greeting's type at the foot of
 * the sheet, each piece cutting in over the last. When the story is told, the whole answer settles in reading
 * size, signed with a seal of the voice that spoke. A click anywhere on the story moves it on.
 */
export function AnswerView({
  question,
  answer,
  waiting,
  streaming,
  voice,
  onShare,
  onEcho,
  onCopied,
  onPiece,
  paused,
}: AnswerViewProps) {
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const pieces = useMemo(() => piecesOf(answer), [answer]);
  // while it streams, the last piece may still be growing: hold it back until the sentence is done
  const ready = streaming ? Math.max(0, pieces.length - 1) : pieces.length;
  const [idx, setIdx] = useState(0);
  const [whole, setWhole] = useState(reduced);
  const shownAt = useRef(performance.now());

  const advance = () => {
    if (idx + 1 < ready) {
      setIdx(idx + 1);
    } else if (!streaming && !waiting) {
      setWhole(true);
    }
  };

  // Both clocks restart before the story's clock reads them (effects run in order): a new piece is timed from when
  // it appears, not from when the last one did, and the piece on show when the trip ends gets its full time rather
  // than the time it spent under the trip.
  useEffect(() => {
    shownAt.current = performance.now();
    if (ready > 0 || whole) onPiece();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, whole, ready > 0]);

  useEffect(() => {
    if (!paused) shownAt.current = performance.now();
  }, [paused]);

  // the story's clock: each piece held for its reading time, then the next, then the whole
  useEffect(() => {
    if (whole || waiting || paused || ready === 0) return;
    const left = Math.max(0, holdFor(pieces[idx] ?? '') - (performance.now() - shownAt.current));
    const timer = window.setTimeout(advance, left);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, ready, streaming, waiting, whole, paused]);

  const share = async () => {
    const url = await onShare();
    if (!url) {
      onCopied('The path to sharing remains clouded.');
      return;
    }
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: question, url });
        return;
      } catch {
        // dismissed: fall through to the clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onCopied('The link flows into your vessel.');
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  const at = Math.max(0, VOICES.findIndex((v) => v.tone === voice));
  const next = VOICES[(at + 1) % VOICES.length];

  if (!whole) {
    return (
      <div
        className="story"
        onClick={advance}
        role="button"
        tabIndex={0}
        aria-label="Next"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            advance();
          }
        }}
      >
        <p className="asked">{question}</p>
        <div className="story-stage emblem-stage" />
        {waiting || ready === 0 ? (
          // nothing told yet: the stamp on the stage above riffles through its pictures while the oracle thinks
          <p className="story-piece" aria-label="Thinking" />
        ) : (
          <p className="story-piece" key={idx} aria-live="polite">
            {pieces[idx]}
          </p>
        )}
        <span className="story-count" aria-hidden="true">
          {ready > 0 && `${idx + 1} / ${streaming ? '…' : pieces.length}`}
        </span>
      </div>
    );
  }

  return (
    <div className="answer">
      <div className="emblem-stage emblem-stage-top" />
      {/* one column: what was asked, the answer, and what can be done with it, all on the same left edge */}
      <div className="answer-col">
        <p className="asked">{question}</p>
        <div className="answer-body" tabIndex={0} dangerouslySetInnerHTML={{ __html: renderMarkdown(answer) }} />
        <div className="tray">
          {/* who spoke: a signature, not a button */}
          <span className="signed">— {VOICES[at].signed}</span>
          <span className="tray-acts">
            <button
              className="word"
              onClick={() => onEcho(next.tone)}
              title={`The same question, answered by ${next.signed}`}
            >
              {next.ask}
            </button>
            <button className="word" onClick={share}>
              share
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
