import { useEffect, useRef, useState } from 'react';
import type { HistoryItem } from '../hooks/useHistory.ts';
import { SCENES } from '../lib/scenes.ts';

interface HistoryPanelProps {
  items: HistoryItem[];
  sorted: (query: string) => HistoryItem[];
  onSelect: (item: HistoryItem) => void;
  onTogglePin: (id: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onCopy: (item: HistoryItem) => void;
  onClose: () => void;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Past performances: every question asked in this browser, kept in this browser. */
export function HistoryPanel({
  items,
  sorted,
  onSelect,
  onTogglePin,
  onRemove,
  onClear,
  onCopy,
  onClose,
}: HistoryPanelProps) {
  const [query, setQuery] = useState('');
  const [closing, setClosing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const filtered = sorted(query);

  const close = () => {
    setClosing(true);
    window.setTimeout(() => closeRef.current(), reducedMotion() ? 0 : 220);
  };

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // close only reads refs and stable setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), 3200);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  return (
    <>
      <div className="scrim" data-closing={closing} onClick={close} aria-hidden="true" />
      <aside
        id="past-performances"
        className="archive"
        data-closing={closing}
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-title"
      >
        <header className="archive-head">
          <h2 id="archive-title">Past performances</h2>
          <span className="archive-count">{items.length}</span>
          <button type="button" className="archive-close" onClick={close}>
            Close
          </button>
        </header>

        <input
          ref={searchRef}
          className="archive-search"
          type="search"
          placeholder="Search past performances"
          aria-label="Search past performances"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {filtered.length === 0 ? (
          <p className="archive-empty">
            {items.length === 0 ? 'No performances yet. Ask your first question.' : 'Nothing in the archive matches.'}
          </p>
        ) : (
          <ol className="archive-list">
            {filtered.map((item) => {
              const scene = item.tone ? SCENES[item.tone] : null;
              return (
                <li key={item.id} className="archive-row">
                  <button
                    type="button"
                    className="archive-open"
                    onClick={() => {
                      onSelect(item);
                      close();
                    }}
                  >
                    <span className="archive-meta">
                      {item.pinned && <span className="archive-pin">Pinned</span>}
                      {item.no ? `No. ${String(item.no).padStart(3, '0')}` : 'Earlier'}
                      {scene && (
                        <>
                          <span className="swatch" style={{ background: scene.key }} aria-hidden="true" />
                          {scene.voice}
                        </>
                      )}
                      <span className="archive-date">{DATE.format(item.ts)}</span>
                    </span>
                    <span className="archive-q">{item.question}</span>
                    <span className="archive-a">{item.answer}</span>
                  </button>
                  <div className="archive-actions">
                    <button type="button" onClick={() => onCopy(item)}>
                      Copy
                    </button>
                    <button type="button" onClick={() => onTogglePin(item.id)} aria-pressed={!!item.pinned}>
                      {item.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button type="button" className="danger" onClick={() => onRemove(item.id)}>
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {items.length > 0 && (
          <footer className="archive-foot">
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (confirmClear) {
                  onClear();
                  setConfirmClear(false);
                } else {
                  setConfirmClear(true);
                }
              }}
            >
              {confirmClear ? 'Clear all? Press again' : 'Clear all'}
            </button>
          </footer>
        )}
      </aside>
    </>
  );
}
