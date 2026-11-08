import { useState } from 'react';
import type { Scene } from '../lib/scenes.ts';
import { renderMarkdown } from '../lib/markdown.ts';
import { TextScramble } from './TextScramble.tsx';

interface AnswerCardProps {
  /** Performance number, or null for an answer opened from a shared link. */
  no: number | null;
  scene: Scene;
  question: string;
  answer: string;
  streaming: boolean;
  /** The answer is an error message: the card offers a retry and nothing else. */
  failed: boolean;
  onCopy: () => void;
  onVote: (vote: 'up' | 'down') => void;
  onShare: () => Promise<string | null>;
  onEncore: () => void;
  onNotice: (message: string) => void;
}

/**
 * The answer, lowered from the flies on two lines like a painted cloth. It
 * reads as a title card: the visitor's question small, the voice's answer
 * large, and the programme's controls ruled along the bottom.
 */
export function AnswerCard({
  no,
  scene,
  question,
  answer,
  streaming,
  failed,
  onCopy,
  onVote,
  onShare,
  onEncore,
  onNotice,
}: AnswerCardProps) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const toggleShare = async () => {
    if (shareOpen) {
      setShareOpen(false);
      return;
    }
    setShareOpen(true);
    if (!shareUrl) setShareUrl(await onShare());
  };

  const copyShareLink = async () => {
    const url = shareUrl ?? (await onShare());
    if (!url) {
      onNotice('The box office is closed.\nPlease try again.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotice('Ticket copied.\nPass it on.');
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  const label = failed ? 'Intermission' : no ? `No. ${String(no).padStart(3, '0')}` : 'From the archive';

  return (
    <article className="drop" aria-label="Answer" aria-busy={streaming}>
      <header className="drop-head">
        <span>{label}</span>
        <span>
          {scene.numeral} · {scene.voice}
        </span>
      </header>

      <p className="drop-question">{question}</p>

      <div className="drop-answer">
        {streaming ? (
          <>
            <span dangerouslySetInnerHTML={{ __html: renderMarkdown(answer) }} />
            <span className="caret" aria-hidden="true" />
          </>
        ) : (
          // Once the stream ends, the final text decodes into place.
          <TextScramble>{answer}</TextScramble>
        )}
      </div>

      {!streaming && (
        <div className="drop-actions">
          {failed ? (
            <button type="button" onClick={onEncore}>
              Try again
            </button>
          ) : (
            <>
              <button type="button" onClick={onCopy}>
                Copy
              </button>
              <button type="button" onClick={() => onVote('up')}>
                Bravo
              </button>
              <button type="button" onClick={() => onVote('down')}>
                Not quite
              </button>
              <button type="button" onClick={toggleShare} aria-expanded={shareOpen}>
                Share
              </button>
              <button type="button" onClick={onEncore} title="Ask the same question again">
                Encore
              </button>
            </>
          )}
        </div>
      )}

      {shareOpen && !streaming && (
        <div className="drop-share">
          <input readOnly value={shareUrl ?? ''} placeholder="Printing your ticket…" aria-label="Share link" />
          <button type="button" onClick={copyShareLink}>
            Copy link
          </button>
        </div>
      )}
    </article>
  );
}
