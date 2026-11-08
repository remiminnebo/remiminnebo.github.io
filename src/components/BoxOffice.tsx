import type { Challenge } from '../lib/api.ts';

interface BoxOfficeProps {
  challenge: Challenge;
  answer: string;
  onAnswer: (value: string) => void;
  onSubmit: () => void;
}

/** The toll the API asks for after heavy use: one sum before the next question. */
export function BoxOffice({ challenge, answer, onAnswer, onSubmit }: BoxOfficeProps) {
  return (
    <form
      className="box-office"
      onSubmit={(e) => {
        e.preventDefault();
        if (answer) onSubmit();
      }}
    >
      <p className="box-office-text">
        <span className="box-office-label">Box office</span>
        One sum before the next performance: <b>{challenge.question} = ?</b>
      </p>
      <input
        type="number"
        inputMode="numeric"
        value={answer}
        placeholder="…"
        aria-label="Your answer to the sum"
        autoFocus
        onChange={(e) => onAnswer(e.target.value)}
      />
      <button type="submit" disabled={!answer}>
        Admit
      </button>
    </form>
  );
}
