import type { Tone } from './api.ts';

/**
 * The five voices are the five scenes of the Minnebo theatre. Each scene is an
 * imaginary place, painted as a flat toy-theatre backdrop. Its key colour (the
 * sky of the backdrop) stands for the voice everywhere else: the programme
 * cell, the text selection, the swatch in the archive. Choosing a voice
 * re-stages the whole page at once.
 */
export interface Scene {
  tone: Tone;
  numeral: string;
  voice: string;
  title: string;
  /** The backdrop's sky. Ink (#2b1a2f) reads at 8.9:1 or better on every key. */
  key: string;
}

export const SCENES: Record<Tone, Scene> = {
  zen: { tone: 'zen', numeral: 'I', voice: 'Zen', title: 'The Moss Garden', key: '#f5c9c9' },
  guide: { tone: 'guide', numeral: 'II', voice: 'Guide', title: 'The Harbour Lights', key: '#a9dce3' },
  stoic: { tone: 'stoic', numeral: 'III', voice: 'Stoic', title: 'The Painted Porch', key: '#f2c35b' },
  sufi: { tone: 'sufi', numeral: 'IV', voice: 'Sufi', title: 'The Blue Dome', key: '#cbb8e2' },
  plain: { tone: 'plain', numeral: 'V', voice: 'Plain', title: 'The White Room', key: '#f4f0ea' },
};
