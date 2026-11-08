import type { Tone } from './api.ts';

/**
 * The five voices are the machine's five programs. Each has a lamp colour:
 * the program key on the console, the title line on the machine's screen, the
 * scan that sweeps the cabinet while it thinks, the swatch in the archive.
 * The one-line descriptions come from the voice instructions in api/chat.ts.
 */
export interface Program {
  tone: Tone;
  numeral: string;
  name: string;
  line: string;
  /** Lamp colour. Ink (#13302c) reads at 6:1 or better on every lamp. */
  lamp: string;
}

export const PROGRAMS: Record<Tone, Program> = {
  zen: { tone: 'zen', numeral: 'I', name: 'Zen', line: 'An ancient sage', lamp: '#7fd1b6' },
  guide: { tone: 'guide', numeral: 'II', name: 'Guide', line: 'A serene teacher', lamp: '#8fb4ee' },
  stoic: { tone: 'stoic', numeral: 'III', name: 'Stoic', line: 'Marcus Aurelius, Seneca', lamp: '#f2b24a' },
  sufi: { tone: 'sufi', numeral: 'IV', name: 'Sufi', line: 'In the spirit of Rumi', lamp: '#f08fa1' },
  plain: { tone: 'plain', numeral: 'V', name: 'Plain', line: 'No poetry, just clarity', lamp: '#f3eee4' },
};

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
