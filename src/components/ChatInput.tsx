import { useEffect, useRef } from 'react';

interface ChatInputProps {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** The word that sends, shown once there is something to send: "ask", or "open" while searching the past. */
  action?: string;
  label?: string;
  onEscape?: () => void;
  /** Whether the send word shows; by default, once something is typed. */
  ready?: boolean;
  /** The most characters it takes; a count shows near the end. */
  max?: number;
}

export function ChatInput({ value, placeholder, onChange, onSend, action = 'ask', label = 'Ask a question', onEscape, ready, max }: ChatInputProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="ask">
      {/* the ::after of .grow-wrap mirrors the text to auto-size the textarea */}
      <div className="grow-wrap" data-value={value || placeholder}>
        <textarea
          ref={inputRef}
          value={value}
          rows={1}
          maxLength={max}
          placeholder={placeholder}
          aria-label={label}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
            } else if (e.key === 'Escape' && onEscape) {
              onEscape();
            }
          }}
        />
      </div>
      {max !== undefined && value.length >= max * 0.9 && (
        <span className="ask-count">{`${value.length} / ${max}`}</span>
      )}
      <button
        className={`word pill ask-hint ${(ready ?? Boolean(value.trim())) ? 'visible' : ''}`}
        onClick={onSend}
        tabIndex={(ready ?? Boolean(value.trim())) ? 0 : -1}
      >
        {action}
        <span aria-hidden="true">↵</span>
      </button>
    </div>
  );
}
