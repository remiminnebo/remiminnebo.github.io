import { useState } from 'react';
import type { Program } from '../lib/programs.ts';
import { renderMarkdown } from '../lib/markdown.ts';
import { TextScramble } from './TextScramble.tsx';

interface PrintoutProps {
  /** Printout number, or null for an answer opened from a shared link. */
  no: number | null;
  program: Program;
  question: string;
  answer: string;
  streaming: boolean;
  /** The answer is an error message: the printout offers a retry and nothing else. */
  failed: boolean;
  onCopy: () => void;
  onVote: (vote: 'up' | 'down') => void;
  onShare: () => Promise<string | null>;
  onRerun: () => void;
  onNotice: (message: string) => void;
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * The answer, fed out of the machine on continuous green-bar paper. The dot-matrix face is the
 * printer's own; being fixed-width, it also lets the decode run without the line jumping.
 */
export function Printout({
  no,
  program,
  question,
  answer,
  streaming,
  failed,
  onCopy,
  onVote,
  onShare,
  onRerun,
  onNotice,
}: PrintoutProps) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [printedAt] = useState(() => TIME.format(new Date()));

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
      onNotice('The line is busy. Please try again.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotice('Link copied. Pass it on.');
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  const number = failed ? 'Error' : no ? `No. ${String(no).padStart(3, '0')}` : 'Shared';

  return (
    <article className="printout" aria-label="Printout" aria-busy={streaming}>
      <div className="paper">
        <header className="paper-head">
          <span>Minnebo model V</span>
          <span>{number}</span>
          <span>
            Program {program.numeral} · {program.name}
          </span>
          <span>{printedAt}</span>
        </header>

        <p className="paper-question">
          <span aria-hidden="true">Q. </span>
          {question}
        </p>

        <div className="paper-answer">
          {streaming ? (
            <>
              <span dangerouslySetInnerHTML={{ __html: renderMarkdown(answer) }} />
              <span className="print-head" aria-hidden="true" />
            </>
          ) : (
            <TextScramble>{answer}</TextScramble>
          )}
        </div>

        {!streaming && <p className="paper-end">End of printout</p>}
      </div>

      {!streaming && (
        <div className="printout-keys">
          {failed ? (
            <button type="button" onClick={onRerun}>
              Try again
            </button>
          ) : (
            <>
              <button type="button" onClick={onCopy}>
                Copy
              </button>
              <button type="button" onClick={() => onVote('up')}>
                Agree
              </button>
              <button type="button" onClick={() => onVote('down')}>
                Disagree
              </button>
              <button type="button" onClick={toggleShare} aria-expanded={shareOpen}>
                Share
              </button>
              <button type="button" onClick={onRerun} title="Ask the same question again">
                Run again
              </button>
            </>
          )}
        </div>
      )}

      {shareOpen && !streaming && (
        <div className="printout-share">
          <input readOnly value={shareUrl ?? ''} placeholder="Making a link…" aria-label="Share link" />
          <button type="button" onClick={copyShareLink}>
            Copy link
          </button>
        </div>
      )}
    </article>
  );
}
