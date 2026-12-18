import { useState } from 'react';
import type { HistoryItem } from '../hooks/useHistory.ts';

interface HistoryListProps {
  /** Already filtered by what is typed in the field, pinned first, newest first. */
  items: HistoryItem[];
  total: number;
  query: string;
  onSelect: (item: HistoryItem) => void;
  onTogglePin: (id: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

/** "3 days ago", "just now": a quiet relative time for the margin. */
function ago(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * What you asked before, laid out on the panel itself: one question to a line, the time in the margin. The field at
 * the foot of the panel searches it; Enter opens the first.
 */
export function HistoryList({ items, total, query, onSelect, onTogglePin, onRemove, onClear }: HistoryListProps) {
  const [sure, setSure] = useState(false);

  if (total === 0) {
    return <p className="past-empty">Nothing asked yet.</p>;
  }

  return (
    <div className="past">
      {items.length === 0 ? (
        <p className="past-empty">Nothing you asked matches “{query.trim()}”.</p>
      ) : (
        <ol className="past-list">
          {items.map((item) => (
            <li key={item.id} className={`past-item ${item.pinned ? 'pinned' : ''}`}>
              <button className="past-q" onClick={() => onSelect(item)}>
                {item.question}
              </button>
              <span className="past-meta">
                <span className="past-when">{item.pinned ? 'kept' : ago(item.ts)}</span>
                {/* in the same place as the time, shown instead of it while the line is touched */}
                <span className="past-acts">
                  <button className="word" onClick={() => onTogglePin(item.id)} aria-pressed={!!item.pinned}>
                    {item.pinned ? 'unkeep' : 'keep'}
                  </button>
                  <button className="word" onClick={() => onRemove(item.id)}>
                    remove
                  </button>
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}

      <button
        className="word past-clear"
        onClick={() => {
          if (sure) {
            onClear();
            setSure(false);
          } else {
            setSure(true);
          }
        }}
        onBlur={() => setSure(false)}
      >
        {sure ? 'forget everything — sure?' : 'forget everything'}
      </button>
    </div>
  );
}
