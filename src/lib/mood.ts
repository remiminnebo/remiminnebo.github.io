/**
 * The mood of an answer, read from its words. Most answers have none strong enough to show; the few that do turn
 * the sky into a kaleidoscope of their own kind. Stems match the start of a word ("celebrat" → celebrate, -ion).
 */
export type Mood = 'bloom' | 'deep' | 'flux';

const STEMS: Record<Mood, string[]> = {
  bloom: [
    'joy', 'love', 'light', 'sun', 'warm', 'bloom', 'flower', 'laugh', 'delight', 'gift', 'heart', 'hope', 'spring',
    'dawn', 'bright', 'gold', 'sweet', 'play', 'danc', 'celebrat', 'grace', 'beaut', 'gentle', 'kind', 'glow', 'smil',
  ],
  deep: [
    'dark', 'death', 'dead', 'dying', 'fear', 'loss', 'grief', 'griev', 'night', 'shadow', 'alone', 'lonel', 'void',
    'pain', 'sorrow', 'tear', 'grave', 'abyss', 'silen', 'empt', 'cold', 'wound', 'mourn', 'despair', 'ache',
  ],
  flux: [
    'time', 'change', 'river', 'wave', 'cycle', 'return', 'becom', 'storm', 'wind', 'tide', 'season', 'spiral',
    'circle', 'motion', 'shift', 'journey', 'ocean', 'sea', 'current', 'chaos', 'rhythm', 'orbit', 'endless',
  ],
};

export function moodOf(text: string): Mood | null {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.length < 8) return null;
  const score = (m: Mood) => words.filter((w) => STEMS[m].some((s) => w.startsWith(s))).length;
  const ranked = (Object.keys(STEMS) as Mood[]).map((m) => [m, score(m)] as const).sort((a, b) => b[1] - a[1]);
  const [best, n] = ranked[0];
  // strong, and clearly one mood rather than another
  return n >= 3 && n >= ranked[1][1] * 2 ? best : null;
}
