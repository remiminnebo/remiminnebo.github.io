import { useEffect, useRef } from 'react';

interface PromptBoxProps {
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
}

const PLACEHOLDER = 'Your question, please.';

/** The prompter's box: the one place the visitor writes. */
export function PromptBox({ value, busy, onChange, onSend }: PromptBoxProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Focus on arrival only where a keyboard is likely; on phones a summoned
  // keyboard would cover the stage before the curtain has even risen.
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 900);
    return () => window.clearTimeout(timer);
  }, []);

  const ready = value.trim().length > 0 && !busy;

  return (
    <form
      className="prompt"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSend();
      }}
    >
      <label className="sr-only" htmlFor="question">
        Your question
      </label>
      {/* The ::after of .grow-wrap mirrors the text, so the box grows with it. */}
      <div className="grow-wrap" data-value={value || PLACEHOLDER}>
        <textarea
          id="question"
          ref={inputRef}
          value={value}
          rows={1}
          maxLength={1000}
          placeholder={PLACEHOLDER}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (ready) onSend();
            }
          }}
        />
      </div>
      <button type="submit" className="ask" disabled={!ready}>
        <span>Ask</span>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M3 10h13M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
        </svg>
      </button>
    </form>
  );
}
