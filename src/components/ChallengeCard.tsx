import type { Challenge } from '../lib/api.ts';

interface ChallengeCardProps {
  challenge: Challenge;
  answer: string;
  /** The sum before this one was answered wrongly. */
  wrong: boolean;
  onAnswer: (value: string) => void;
  onSubmit: () => void;
}

export function ChallengeCard({ challenge, answer, wrong, onAnswer, onSubmit }: ChallengeCardProps) {
  return (
    <div className="challenge-card">
      <p className="c-title">A toll at the gate.</p>
      <p className="c-q">{wrong ? 'Not quite. Try this one: ' : 'Solve to continue: '}{challenge.question} = ?</p>
      <div className="c-row">
        <input
          type="number"
          value={answer}
          placeholder="…"
          aria-label="Challenge answer"
          onChange={(e) => onAnswer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && answer) onSubmit();
          }}
        />
        <button className={`word pill ask-hint ${answer ? 'visible' : ''}`} onClick={onSubmit} disabled={!answer}>
          pass
          <span aria-hidden="true">↵</span>
        </button>
      </div>
    </div>
  );
}
