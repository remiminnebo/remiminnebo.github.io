import { useEffect, useRef, useState } from 'react';
import type { Program } from '../lib/programs.ts';
import { renderMarkdown } from '../lib/markdown.ts';
import { TextScramble } from './TextScramble.tsx';

export interface Sheet {
  /** Printout number, or null for an answer opened from a shared link. */
  no: number | null;
  program: Program;
  question: string;
  answer: string;
  /** The answer is an error message: the printout offers a retry and nothing else. */
  failed: boolean;
}

interface PrintoutProps extends Sheet {
  streaming: boolean;
  /** A sheet being torn off: it lifts away and takes no input. */
  leaving?: boolean;
  onCopy?: () => void;
  onVote?: (vote: 'up' | 'down') => void;
  onShare?: () => Promise<string | null>;
  onRerun?: () => void;
  onTear?: () => void;
  onNotice?: (message: string) => void;
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * The answer, printed upward out of the console's slot over the machine, the way paper leaves a
 * printer: the newest line appears at the slot and pushes the sheet up. It never needs the page to
 * scroll; a very long answer scrolls inside the sheet instead. The dot-matrix face is the printer's
 * own, and being fixed-width it lets the decode run without the line jumping.
 */
export function Printout({
  no,
  program,
  question,
  answer,
  failed,
  streaming,
  leaving = false,
  onCopy,
  onVote,
  onShare,
  onRerun,
  onTear,
  onNotice,
}: PrintoutProps) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [printedAt] = useState(() => TIME.format(new Date()));
  const paperRef = useRef<HTMLDivElement>(null);

  // While it prints, keep the newest line in view at the slot.
  useEffect(() => {
    if (!streaming || !paperRef.current) return;
    paperRef.current.scrollTop = paperRef.current.scrollHeight;
  }, [answer, streaming]);

  const toggleShare = async () => {
    if (shareOpen) {
      setShareOpen(false);
      return;
    }
    setShareOpen(true);
    if (!shareUrl && onShare) setShareUrl(await onShare());
  };

  const copyShareLink = async () => {
    const url = shareUrl ?? (onShare ? await onShare() : null);
    if (!url) {
      onNotice?.('The line is busy. Please try again.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotice?.('Link copied. Pass it on.');
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  const number = failed ? 'Error' : no ? `No. ${String(no).padStart(3, '0')}` : 'Shared';

  return (
    <article
      className="printout"
      data-leaving={leaving}
      aria-label="Printout"
      aria-busy={streaming}
      aria-hidden={leaving || undefined}
    >
      <div className="paper" ref={paperRef} tabIndex={-1}>
        <header className="paper-head">
          <span>{number}</span>
          <span>
            {program.numeral} · {program.name}
          </span>
          <span className="paper-time">{printedAt}</span>
          {!streaming && onTear && (
            <button type="button" className="tear" onClick={onTear} aria-label="Tear off the printout" title="Tear off (Esc)">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </button>
          )}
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
          ) : leaving ? (
            <span dangerouslySetInnerHTML={{ __html: renderMarkdown(answer) }} />
          ) : (
            <TextScramble>{answer}</TextScramble>
          )}
        </div>

        {shareOpen && !streaming && (
          <div className="printout-share">
            <input readOnly value={shareUrl ?? ''} placeholder="Making a link…" aria-label="Share link" />
            <button type="button" onClick={copyShareLink}>
              Copy link
            </button>
          </div>
        )}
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
              <button type="button" onClick={() => onVote?.('up')}>
                Agree
              </button>
              <button type="button" onClick={() => onVote?.('down')}>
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
    </article>
  );
}
