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
import { PROGRAMS } from './lib/programs.ts';
import { updateMetaTags } from './lib/meta.ts';
import { nextPerformanceNumber, useHistory, type HistoryItem } from './hooks/useHistory.ts';
import { Strip } from './components/Strip.tsx';
import { Machine, type MachinePhase } from './components/Machine.tsx';
import { Printout, type Sheet } from './components/Printout.tsx';
import { PromptBox } from './components/PromptBox.tsx';
import { Programme } from './components/Programme.tsx';
import { BoxOffice } from './components/BoxOffice.tsx';
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { Ticket } from './components/Ticket.tsx';
import { SnakeGame } from './components/SnakeGame.tsx';

/**
 * However fast the API answers, the machine thinks for at least this long: long enough for the
 * scan to cross the cabinet and the spirit to rise in the window.
 */
const THINK_MIN_MS = 1700;
/** How long a torn-off sheet takes to lift away. */
const TEAR_MS = 480;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** `?voice=stoic` opens the machine on that program. */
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
  const [phase, setPhase] = useState<MachinePhase>('idle');
  const [paperOpen, setPaperOpen] = useState(false);
  const [torn, setTorn] = useState<(Sheet & { id: number }) | null>(null);
  const [tone, setTone] = useState<Tone>(initialTone);
  const [length, setLength] = useState<LengthPref>('auto');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const [showSnake, setShowSnake] = useState(false);
  const shareIdRef = useRef<string | null>(null);
  const noticeTimer = useRef(0);
  const archiveButton = useRef<HTMLButtonElement>(null);
  const history = useHistory();

  const busy = phase === 'thinking' || phase === 'streaming';
  const program = PROGRAMS[tone];
  const sheetVisible = paperOpen && !!answer && (phase === 'streaming' || phase === 'done');
  const sheet: Sheet = { no: answerNo, program: PROGRAMS[answerTone], question, answer, failed };

  /** Tear the current sheet off: it lifts away while the machine carries on. */
  const tearOff = () => {
    if (!sheetVisible) return;
    if (!reducedMotion()) {
      const id = Date.now();
      setTorn({ ...sheet, id });
      window.setTimeout(() => setTorn((t) => (t && t.id === id ? null : t)), TEAR_MS);
    }
    setPaperOpen(false);
  };

  // Esc tears the sheet off (the archive handles its own Esc).
  useEffect(() => {
    if (!sheetVisible || historyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tearOff();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // A shared answer from ?share=<uuid> prints on arrival.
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
        setPaperOpen(true);
        shareIdRef.current = shareId;
        updateMetaTags(data.question, data.answer, shareId);
        window.history.replaceState({}, document.title, window.location.pathname);
      })
      .catch(() => {
        // a broken share link just opens the idle machine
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
      notify('Copied. The printout is yours.');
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

    tearOff();
    setQuestion(message);
    setInput('');
    setAnswer('');
    setFailed(false);
    setAnswerTone(tone);
    setPhase('thinking');
    setPaperOpen(true);
    shareIdRef.current = null;

    // Text that streams in before the minimum think has passed waits for it.
    let thought = false;
    let hasText = false;
    const thinking = wait(reducedMotion() ? 0 : THINK_MIN_MS).then(() => {
      thought = true;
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
          if (thought) setPhase((p) => (p === 'thinking' ? 'streaming' : p));
        },
      });
      await thinking;
      const no = nextPerformanceNumber(history.items.length);
      setChallenge(null);
      setChallengeAnswer('');
      setAnswer(result);
      setAnswerNo(no);
      setPhase('done');
      history.add(message, result, tone, no);
      updateMetaTags(message, result, null);
    } catch (error) {
      await thinking;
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
    if (ask) window.setTimeout(() => handleSend(ask), 900);
    // run once on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectFromHistory = (item: HistoryItem) => {
    tearOff();
    setQuestion(item.question);
    setAnswer(item.answer);
    setAnswerNo(item.no ?? null);
    setFailed(false);
    if (item.tone) {
      setTone(item.tone);
      setAnswerTone(item.tone);
    }
    setPhase('done');
    setPaperOpen(true);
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
    <div className="house" style={{ '--lamp': program.lamp } as CSSProperties}>
      <Strip
        ref={archiveButton}
        program={program}
        status={busy ? 'working' : sheetVisible ? 'printed' : 'ready'}
        count={history.items.length}
        historyOpen={historyOpen}
        onHistory={() => (historyOpen ? closeHistory() : setHistoryOpen(true))}
      />

      <main className="room">
        <header className="nameplate">
          <h1>Minnebo</h1>
          <p>Oracle machine · Model V · Five programs</p>
        </header>

        <div className="stage">
          <Machine
            phase={sheetVisible || busy ? phase : 'idle'}
            tone={tone}
            input={input}
            answer={answer}
            pulse={pulse}
            no={answerNo}
          />

          {/* The printer's tray: sheets rise out of the console's slot, over the machine. */}
          <div className="tray">
            {torn && <Printout key={torn.id} {...torn} streaming={false} leaving />}
            {sheetVisible && (
              <Printout
                key={`${question}|${answerNo ?? 'live'}`}
                {...sheet}
                streaming={phase === 'streaming'}
                onCopy={() => copyText(answer)}
                onVote={async (vote) => {
                  notify(vote === 'up' ? 'Noted. The machine hums.' : 'Noted. The machine will recalibrate.');
                  const id = await ensureShareId();
                  if (id) sendFeedback(id, vote);
                }}
                onShare={async () => {
                  const id = await ensureShareId();
                  return id ? `https://minnebo-ai.vercel.app/api/redirect?share=${id}` : null;
                }}
                onRerun={() => handleSend(question)}
                onTear={tearOff}
                onNotice={notify}
              />
            )}
          </div>
        </div>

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
        <a href="https://remi.minnebo.ai">Designed and built by Remi Minnebo</a>
        <span>Set in Michroma, Archivo and Doto</span>
      </footer>

      <p className="sr-only" aria-live="polite">
        {phase === 'thinking' ? 'The machine is thinking.' : phase === 'done' && sheetVisible ? 'The printout is ready.' : ''}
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
