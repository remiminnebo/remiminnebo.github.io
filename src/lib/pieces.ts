/**
 * An answer, told in pieces: each sentence cut at its natural breaks (commas, colons, dashes) into runs of five or
 * six words, so it can be set one piece at a time in the greeting's type.
 */
/** Words a piece should not end on: it would leave the thought hanging on a hinge. */
const WEAK = new Set(
  'a an the and or but nor so of to in on at by for with from into onto as than that which who whom whose where when while if is are was were be been your my our their its his her this these those not no'.split(' '),
);

export function piecesOf(text: string): string[] {
  const clean = text.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*["'”’)\]]*\s*/g) ?? [clean];
  const out: string[] = [];
  for (const sentence of sentences) {
    const clauses = sentence.trim().split(/(?<=[,;:—–])\s+/);
    let run: string[] = [];
    for (const clause of clauses) {
      const words = clause.split(' ').filter(Boolean);
      if (run.length && run.length + words.length > 7) {
        out.push(run.join(' '));
        run = [];
      }
      if (words.length > 7) {
        // a long clause, cut into even runs of about five words, never leaving a small word hanging at a cut
        let i = 0;
        while (words.length - i > 7) {
          let cut = i + Math.min(6, Math.ceil((words.length - i) / Math.ceil((words.length - i) / 6)));
          while (cut > i + 3 && WEAK.has(words[cut - 1].toLowerCase())) cut--;
          out.push(words.slice(i, cut).join(' '));
          i = cut;
        }
        run = words.slice(i);
      } else {
        run.push(...words);
      }
    }
    if (run.length) out.push(run.join(' '));
  }
  return out;
}

/** How long a piece stays up: long enough to read it twice, slowly. */
export function holdFor(piece: string) {
  const words = piece.split(' ').length;
  return Math.min(3400, 900 + words * 330);
}
