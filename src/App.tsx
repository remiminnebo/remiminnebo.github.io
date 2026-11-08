import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ChallengeRequiredError,
  createShare,
  fetchShared,
  sendFeedback,
  streamChat,
  TONES,
  type Challenge,
  type LengthPref,
  type Tone,
} from './lib/api.ts';
import { SCENES } from './lib/scenes.ts';
import { updateMetaTags } from './lib/meta.ts';
import { nextPerformanceNumber, useHistory, type HistoryItem } from './hooks/useHistory.ts';
import { Strip } from './components/Strip.tsx';
import { Stage } from './components/Stage.tsx';
import { AnswerCard } from './components/AnswerCard.tsx';
import { PromptBox } from './components/PromptBox.tsx';
import { Programme } from './components/Programme.tsx';
import { BoxOffice } from './components/BoxOffice.tsx';
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { Ticket } from './components/Ticket.tsx';
import { SnakeGame } from './components/SnakeGame.tsx';

type Phase = 'idle' | 'thinking' | 'streaming' | 'done';

/** How long the curtain takes to fall; it never rises again before it has landed. */
const CURTAIN_FALL_MS = 950;
/** The house waits this long before the first curtain rises. */
const OVERTURE_MS = 450;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** `?voice=stoic` opens the theatre on that scene. */
function initialTone(): Tone {
  const voice = new URLSearchParams(window.location.search).get('voice');
  return voice && (TONES as string[]).includes(voice) ? (voice as Tone) : 'zen';
}

function App() {
  const [input, setInput] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [answerTone, setAnswerTone] = useState<Tone>('zen');
  const [answerNo, setAnswerNo] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [tone, setTone] = useState<Tone>(initialTone);
  const [length, setLength] = useState<LengthPref>('auto');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const [showSnake, setShowSnake] = useState(false);
  const [raised, setRaised] = useState(reducedMotion);
  const shareIdRef = useRef<string | null>(null);
  const noticeTimer = useRef(0);
  const archiveButton = useRef<HTMLButtonElement>(null);
  const history = useHistory();

  const busy = phase === 'thinking' || phase === 'streaming';
  const scene = SCENES[tone];

  // The overture: the curtain is down when the page opens and rises once.
  useEffect(() => {
    if (raised) return;
    const timer = window.setTimeout(() => setRaised(true), OVERTURE_MS);
    return () => window.clearTimeout(timer);
  }, [raised]);

  // A shared answer from ?share=<uuid> opens on the stage.
  useEffect(() => {
    const shareId = new URLSearchParams(window.location.search).get('share');
    if (!shareId) return;
    fetchShared(shareId)
      .then((data) => {
        if (!data) return;
        setQuestion(data.question);
        setAnswer(data.answer);
        setAnswerNo(null);
        setPhase('done');
        shareIdRef.current = shareId;
        updateMetaTags(data.question, data.answer, shareId);
        window.history.replaceState({}, document.title, window.location.pathname);
      })
      .catch(() => {
        // a broken share link just opens the empty stage
      });
  }, []);

  const notify = (text: string) => {
    window.clearTimeout(noticeTimer.current);
    setNotice({ id: Date.now(), text });
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2600);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied.\nThe lines are yours.');
    } catch {
      window.prompt('Copy this:', text);
    }
  };

  const ensureShareId = async (): Promise<string | null> => {
    if (shareIdRef.current) return shareIdRef.current;
    try {
      const { id } = await createShare(question, answer);
      shareIdRef.current = id;
      return id;
    } catch {
      return null;
    }
  };

  const handleSend = async (override?: string) => {
    const message = (override ?? input).trim();
    if (!message || busy) return;

    if (message.toLowerCase() === 'snake') {
      setShowSnake(true);
      setInput('');
      return;
    }

    setQuestion(message);
    setInput('');
    setAnswer('');
    setFailed(false);
    setAnswerTone(tone);
    setPhase('thinking');
    shareIdRef.current = null;

    // The curtain must land before it rises on the answer, however fast the
    // answer arrives; text that streams in meanwhile waits behind it.
    let landed = false;
    let hasText = false;
    const curtain = wait(reducedMotion() ? 0 : CURTAIN_FALL_MS).then(() => {
      landed = true;
      if (hasText) setPhase((p) => (p === 'thinking' ? 'streaming' : p));
    });

    try {
      const result = await streamChat({
        message,
        tone,
        length,
        challenge:
          challenge && challengeAnswer ? { challengeId: challenge.challengeId, challengeAnswer } : undefined,
        onChunk: (full) => {
          setAnswer(full);
          hasText = true;
          if (landed) setPhase((p) => (p === 'thinking' ? 'streaming' : p));
        },
      });
      await curtain;
      const no = nextPerformanceNumber(history.items.length);
      setChallenge(null);
      setChallengeAnswer('');
      setAnswer(result);
      setAnswerNo(no);
      setPhase('done');
      history.add(message, result, tone, no);
      updateMetaTags(message, result, null);
    } catch (error) {
      await curtain;
      if (error instanceof ChallengeRequiredError) {
        setChallenge(error.challenge);
        setPhase('idle');
        return;
      }
      setAnswer(error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.');
      setFailed(true);
      setPhase('done');
    }
  };

  // Development only: ?ask=<question> asks on arrival, for screenshots.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const ask = new URLSearchParams(window.location.search).get('ask');
    if (ask) window.setTimeout(() => handleSend(ask), OVERTURE_MS + 900);
    // run once on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectFromHistory = (item: HistoryItem) => {
    setQuestion(item.question);
    setAnswer(item.answer);
    setAnswerNo(item.no ?? null);
    setFailed(false);
    if (item.tone) {
      setTone(item.tone);
      setAnswerTone(item.tone);
    }
    setPhase('done');
    shareIdRef.current = null;
    updateMetaTags(item.question, item.answer);
  };

  const closeHistory = () => {
    setHistoryOpen(false);
    archiveButton.current?.focus();
  };

  if (showSnake) {
    return <SnakeGame onExit={() => setShowSnake(false)} />;
  }

  return (
    <div className="house" style={{ '--scene-key': scene.key } as CSSProperties}>
      <div className="house-lights" data-dim={busy} aria-hidden="true" />

      <Strip
        ref={archiveButton}
        scene={scene}
        count={history.items.length}
        historyOpen={historyOpen}
        onHistory={() => (historyOpen ? closeHistory() : setHistoryOpen(true))}
      />

      <main className="theatre">
        <Stage tone={tone} curtainDown={!raised || phase === 'thinking'} thinking={phase === 'thinking'} pulse={pulse}>
          {answer && (phase === 'streaming' || phase === 'done') && (
            <AnswerCard
              key={`${question}|${answerNo ?? 'shared'}`}
              no={answerNo}
              scene={SCENES[answerTone]}
              question={question}
              answer={answer}
              streaming={phase === 'streaming'}
              failed={failed}
              onCopy={() => copyText(answer)}
              onVote={async (vote) => {
                notify(vote === 'up' ? 'Bravo received.\nThe company bows.' : 'Noted.\nThe company will rehearse.');
                const id = await ensureShareId();
                if (id) sendFeedback(id, vote);
              }}
              onShare={async () => {
                const id = await ensureShareId();
                return id ? `https://minnebo-ai.vercel.app/api/redirect?share=${id}` : null;
              }}
              onEncore={() => handleSend(question)}
              onNotice={notify}
            />
          )}
        </Stage>

        <section className="console" aria-label="Ask a question">
          <PromptBox
            value={input}
            busy={busy}
            onChange={(value) => {
              setInput(value);
              setPulse((p) => p + 1);
            }}
            onSend={() => handleSend()}
          />
          {challenge && (
            <BoxOffice
              challenge={challenge}
              answer={challengeAnswer}
              onAnswer={setChallengeAnswer}
              onSubmit={() => handleSend(question)}
            />
          )}
          <Programme tone={tone} length={length} onTone={setTone} onLength={setLength} />
        </section>
      </main>

      <footer className="colophon">
        <a href="https://remi.minnebo.ai">A Remi Minnebo production</a>
        <span>Set in Besley and Archivo</span>
      </footer>

      <p className="sr-only" aria-live="polite">
        {phase === 'thinking' ? 'The curtain is down while the answer is prepared.' : phase === 'done' ? 'The answer is on stage.' : ''}
      </p>

      {historyOpen && (
        <HistoryPanel
          items={history.items}
          sorted={history.sorted}
          onSelect={selectFromHistory}
          onTogglePin={history.togglePin}
          onRemove={history.remove}
          onClear={history.clear}
          onCopy={(item) => copyText(`Q: ${item.question}\n\nA: ${item.answer}`)}
          onClose={closeHistory}
        />
      )}

      {notice && <Ticket key={notice.id} message={notice.text} />}
    </div>
  );
}

export default App;
