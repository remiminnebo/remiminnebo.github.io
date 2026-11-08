import { useEffect, useState } from 'react';
import type { Tone } from '../lib/api.ts';

export interface HistoryItem {
  id: string;
  question: string;
  answer: string;
  /** Voice the question was asked in; absent on items saved before the theatre. */
  tone?: Tone;
  /** Performance number shown on the card. */
  no?: number;
  pinned?: boolean;
  ts: number;
}

const STORAGE_KEY = 'minnebo_history';
const COUNTER_KEY = 'minnebo_performances';
const MAX_ITEMS = 50;

function load(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * The next performance number. Counts every question this browser has asked,
 * so numbers keep rising after the archive is cleared.
 */
export function nextPerformanceNumber(fallback: number): number {
  try {
    const current = parseInt(localStorage.getItem(COUNTER_KEY) || '', 10);
    const next = (Number.isFinite(current) ? current : fallback) + 1;
    localStorage.setItem(COUNTER_KEY, String(next));
    return next;
  } catch {
    return fallback + 1;
  }
}

export function useHistory() {
  const [items, setItems] = useState<HistoryItem[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
    } catch {
      // storage full or unavailable; the in-memory list still works
    }
  }, [items]);

  // Updates are functional so an answer that lands after a long stream never
  // restores items deleted while it was streaming.
  const add = (question: string, answer: string, tone: Tone, no: number) =>
    setItems((prev) =>
      [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, question, answer, tone, no, ts: Date.now() },
        ...prev,
      ].slice(0, MAX_ITEMS),
    );

  const togglePin = (id: string) =>
    setItems((prev) => prev.map((h) => (h.id === id ? { ...h, pinned: !h.pinned } : h)));

  const remove = (id: string) => setItems((prev) => prev.filter((h) => h.id !== id));

  const clear = () => setItems([]);

  /** Pinned first, then newest first, optionally filtered. */
  const sorted = (query = '') => {
    const q = query.trim().toLowerCase();
    return items
      .slice()
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.ts - a.ts)
      .filter(
        (item) => !q || item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q),
      );
  };

  return { items, add, togglePin, remove, clear, sorted };
}
