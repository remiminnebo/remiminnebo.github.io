interface FailedViewProps {
  question: string;
  /** Why there is no answer, in plain words. */
  reason: string;
  onRetry: () => void;
}

/** A question that got no answer: the page says so in its own voice, unsigned, and offers to ask it again. */
export function FailedView({ question, reason, onRetry }: FailedViewProps) {
  return (
    <div className="answer">
      <div className="emblem-stage emblem-stage-top" />
      <div className="answer-col">
        <p className="asked">{question}</p>
        <p className="answer-body failed" role="alert">
          {reason}
        </p>
        <div className="tray">
          <button className="word" onClick={onRetry}>
            try again
          </button>
        </div>
      </div>
    </div>
  );
}
