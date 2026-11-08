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
      className="calibrate"
      onSubmit={(e) => {
        e.preventDefault();
        if (answer) onSubmit();
      }}
    >
      <p className="calibrate-text">
        <span className="calibrate-label">Calibration</span>
        The machine asks one sum before the next question: <b>{challenge.question} = ?</b>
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
        Enter
      </button>
    </form>
  );
}
