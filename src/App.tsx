import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  AskError,
  ChallengeRequiredError,
  MAX_QUESTION,
  createShare,
  fetchShared,
  streamChat,
  type Challenge,
  type Tone,
} from './lib/api.ts';
import { updateMetaTags } from './lib/meta.ts';
import { useHistory, type HistoryItem } from './hooks/useHistory.ts';
import { Tunnel } from './components/Tunnel.tsx';
import { ChatInput } from './components/ChatInput.tsx';
import { AnswerView } from './components/AnswerView.tsx';
import { FailedView } from './components/FailedView.tsx';
import { HistoryList } from './components/HistoryPanel.tsx';
import { FlashToast } from './components/FlashToast.tsx';
import { ChallengeCard } from './components/ChallengeCard.tsx';
import { SnakeGame } from './components/SnakeGame.tsx';
import { Stamp } from './components/Stamp.tsx';
import { Eye } from './components/Eye.tsx';
import { Confetti } from './components/Confetti.tsx';
import { arrived, expect } from './lib/ready.ts';
import { Trip } from './components/Trip.tsx';
import { moodOf } from './lib/mood.ts';
import { Hole } from './components/Hole.tsx';
import { go } from './lib/hole.ts';
import { go as goDown } from './lib/hole.ts';

/** The one ink the sky is printed in. Mirrors --ink in global.css. */
const INK = '#1f5fae';   // a royal blue with a trace of faded cerulean

type Phase = 'idle' | 'thinking' | 'streaming' | 'done' | 'failed';

/**
 * The oracle's greeting: one line drawn at random for each visit, always two beats so the M can stand between them.
 * Short on both sides, so the type stays large.
 */
const GREETINGS = [
  'Speak, seeker.',
  'Truth awaits.',
  'Seek within.',
  'Ask everything.',
  'Nothing hides.',
  'Stars align.',
  'Enter, wanderer.',
  'Ask boldly.',
  'Wander inward.',
  'Cosmos listens.',
  'All connects.',
  'Know thyself.',
];
const greeting = () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)];

/**
 * The greeting, parted by the emblem: every greeting is two words, and the M stands between them in the very middle
 * of the sheet ("Speak, [M] seeker."). Both words are set at one size, fitted to the longer one.
 */
function Greeting({ text }: { text: string }) {
  const at = text.indexOf(' ');
  const [a, b] = at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
  const chars = Math.max(a.length, b.length, 4);
  return (
    <h1 className="title" aria-label={text} style={{ '--chars': chars } as React.CSSProperties}>
      <span className="greet greet-a" aria-hidden="true">{a}</span>
      <span className="emblem-stage" />
      <span className="greet greet-b" aria-hidden="true">{b}</span>
    </h1>
  );
}

function App() {
  const [hello] = useState(greeting);
  const [input, setInput] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  // Who spoke the answer on the panel. A question from the field always goes to the oracle in
  // its own voice; the other voices are offered only once there is an answer to hear again.
  const [voice, setVoice] = useState<Tone>('zen');
  // a new story starts each time an answer is asked for, opened from history or arrives by a shared link
  const [story, setStory] = useState(0);
  // each piece of the story, and each click on the sheet, cuts the box into a new shape
  // how many pieces of the current story have been told
  const [told, setTold] = useState(0);
  // the trip: bumped to play it; while it plays the story waits
  const [trip, setTrip] = useState(0);
  const [tripping, setTripping] = useState(false);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [challengeWrong, setChallengeWrong] = useState(false);
  // why the last question got no answer, while phase is 'failed'
  const [failure, setFailure] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // The first screen is only the box, the sheet and the living M. The visitor's first key or tap wakes the page:
  // the greeting parts round the M and the field appears, already holding the key they pressed. A shared link
  // arrives awake.
  const [awake, setAwake] = useState(() => new URLSearchParams(window.location.search).has('share'));
  // the first screen's picture: mounted until its dissolve has finished
  const [picture, setPicture] = useState(() => {
    // the first screen counts as there only once its painting is, or for a shared link the M (the loader waits)
    if (!awake) expect('picture');
    else expect('mark');
    return !awake;
  });
  const [pulse, setPulse] = useState(0);
  // the main M holds still until the visitor's first keystroke
  const [typed, setTyped] = useState(false);
  const [asked, setAsked] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [showSnake, setShowSnake] = useState(false);
  // somewhere down the hole behind the sheet (Hole.tsx): the emblem stays home
  const [deep, setDeep] = useState(false);
  // something was typed down the hole: the field takes the caret once the sheet is home
  const typedAway = useRef(false);
  const shareIdRef = useRef<string | null>(null);
  // the question being answered: let go when another takes its place or the page starts over
  const asking = useRef<AbortController | null>(null);
  const history = useHistory();

  // mounted: one of the things the loader waits for
  useEffect(() => arrived('app'), []);

  // Load a shared conversation from ?share=<uuid>
  useEffect(() => {
    const shareId = new URLSearchParams(window.location.search).get('share');
    if (!shareId) return;
    fetchShared(shareId)
      .then((data) => {
        if (!data) return;
        setQuestion(data.question);
        setAnswer(data.answer);
        setPhase('done');
        startTrip();
        setStory((n) => n + 1);
        setTold(0);
        shareIdRef.current = shareId;
        updateMetaTags(data.question, data.answer, shareId);
        window.history.replaceState({}, document.title, window.location.pathname);
      })
      .catch(() => {
        // fail silently, as before
      });
  }, []);

  useEffect(() => {
    if (awake) return;
    const wake = (e: KeyboardEvent | PointerEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape') return;
        if (e.key.length === 1) {
          e.preventDefault();
          setInput(e.key);
          setTyped(true);
        }
      }
      setPulse((n) => n + 1);
      setAwake(true);
    };
    window.addEventListener('keydown', wake);
    window.addEventListener('pointerdown', wake);
    return () => {
      window.removeEventListener('keydown', wake);
      window.removeEventListener('pointerdown', wake);
    };
  }, [awake]);

  // awake: straight into the field, the caret after the key that woke it
  useEffect(() => {
    if (!awake) return;
    const field = document.querySelector<HTMLTextAreaElement>('.window-foot textarea');
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [awake]);

  useEffect(() => {
    if (deep || !typedAway.current) return;
    typedAway.current = false;
    // a beat later: the sheet has only just stopped being inert, and focus is refused until that has settled
    const t = window.setTimeout(() => {
      const field = document.querySelector<HTMLTextAreaElement>('.window-foot textarea');
      if (!field) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    }, 60);
    return () => window.clearTimeout(t);
  }, [deep]);

  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2000);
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

  const startTrip = () => {
    setTrip((n) => n + 1);
    setTripping(true);
  };

  const handleSend = async (override?: string, how: { tone?: Tone } = {}) => {
    const message = (override ?? input).trim();
    const tone = how.tone ?? 'zen';
    if (!message) return;

    if (message.toLowerCase() === 'snake') {
      setShowSnake(true);
      setInput('');
      return;
    }

    setQuestion(message);
    setVoice(tone);
    setStory((n) => n + 1);
    setTold(0);
    if (override === undefined) setInput('');
    setAnswer('');
    setPhase('thinking');
    // on a touch screen the keyboard goes down as the question is cast, so the cut-show has the whole screen
    if (window.matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur?.();
    setAsked((n) => n + 1);
    shareIdRef.current = null;
    asking.current?.abort();
    const mine = new AbortController();
    asking.current = mine;
    // the moment the question is cast, history goes by: the cut-show is the oracle thinking
    startTrip();
    try {
      const result = await streamChat({
        message,
        tone,
        length: 'auto',
        challenge:
          challenge && challengeAnswer
            ? { challengeId: challenge.challengeId, challengeAnswer }
            : undefined,
        signal: mine.signal,
        onChunk: (full) => {
          if (mine.signal.aborted) return;
          setPhase('streaming');
          setAnswer(full);
        },
      });
      if (mine.signal.aborted) return;
      setChallenge(null);
      setChallengeAnswer('');
      setPhase('done');
      history.add(message, result);
      updateMetaTags(message, result, shareIdRef.current);
    } catch (error) {
      if (mine.signal.aborted) return;
      if (error instanceof ChallengeRequiredError) {
        setChallenge(error.challenge);
        setChallengeAnswer('');
        setChallengeWrong(error.wrong);
        setPhase('idle');
        return;
      }
      setChallenge(null);
      setAnswer('');
      setFailure(error instanceof AskError ? error.message : 'The connection was lost. Please try again.');
      setPhase('failed');
    }
  };

  const selectFromHistory = (item: HistoryItem) => {
    asking.current?.abort();
    setQuestion(item.question);
    setAnswer(item.answer);
    setPhase('done');
    setVoice('zen');
    startTrip();
    setStory((n) => n + 1);
    setTold(0);
    shareIdRef.current = null;
    updateMetaTags(item.question, item.answer);
  };

  if (showSnake) {
    return <SnakeGame onExit={() => setShowSnake(false)} />;
  }

  const active = phase !== 'idle' || Boolean(challenge) || historyOpen;
  const mood = phase === 'done' && !historyOpen ? moodOf(answer) : null;
  // the emblem: at home in its corner while the page waits, turning fast while the oracle thinks, then telling
  const emblem = historyOpen || phase === 'idle' || phase === 'failed' ? 'home' : phase === 'thinking' ? 'think' : 'tell';
  const past = historyOpen ? history.sorted(input) : [];

  return (
    <>
      <Tunnel
        ink={INK}
        pulse={pulse}
        asked={asked}
        travelling={phase === 'thinking' || phase === 'streaming'}
        mood={mood}
      />

      <Stamp mode={emblem} turns={told} pulse={pulse} away={tripping || deep} held={!typed} />
      <Eye
        wink={story}
        away={tripping}
        onPoke={() => {
          // the eye always leads back to the oracle's field: up the hole if you are down it, awake if asleep
          if (!awake) return; // the landing's own listener wakes the page on this click
          if (deep) {
            typedAway.current = true;
            go(0);
            return;
          }
          setHistoryOpen(false);
          const field = document.querySelector<HTMLTextAreaElement>('.window-foot textarea');
          field?.focus();
          field?.setSelectionRange(field.value.length, field.value.length);
        }}
      />
      <Trip
        play={trip}
        onDone={() => setTripping(false)}
      />
      <Hole
        locked={tripping || phase === 'thinking'}
        onAway={setDeep}
        onType={(key) => {
          if (!awake) return; // the landing's own listener wakes the page with this key
          setInput((v) => (key === 'Backspace' ? v.slice(0, -1) : (v + key).slice(0, MAX_QUESTION)));
          setTyped(true);
          setPulse((p) => p + 1);
          typedAway.current = true;
        }}
      />

      {/* The panel at the far end of the tunnel. The tunnel fits itself to this box every frame. */}
      <main className={`window ${active ? 'is-active' : ''} ${awake ? '' : 'is-landing'}`} aria-label="minnebo.ai">
        {/* The first screen: the sheet filled with the boulevard and its pink M. The first key or tap dissolves it
            into the paper, and the chat is underneath. A shared link arrives awake and never sees it. */}
        {picture && (
          <div
            className={`landing-picture ${awake ? 'is-gone' : ''}`}
            onTransitionEnd={(e) => e.target === e.currentTarget && awake && setPicture(false)}
          >
            <picture>
              <source srcSet={`${import.meta.env.BASE_URL}m/landing.avif`} type="image/avif" />
              <img
                src={`${import.meta.env.BASE_URL}m/landing.webp`}
                alt=""
                decoding="async"
                onLoad={(e) => e.currentTarget.decode().then(() => arrived('picture'), () => arrived('picture'))}
                onError={() => arrived('picture')}
              />
            </picture>
            <Confetti />
          </div>
        )}
        {!awake && (
          <div className="landing">
            <span className="sr-only">Press any key or tap to ask the oracle.</span>
          </div>
        )}
        {awake && (
        <header className="window-head">
          <button
            className={`word ${historyOpen ? 'on' : ''}`}
            onClick={() => {
              setHistoryOpen(!historyOpen);
              setInput('');
            }}
            aria-pressed={historyOpen}
          >
            {historyOpen ? 'close' : 'history'}
          </button>
          {toast && <FlashToast message={toast} />}
          {phase === 'idle' && !historyOpen && (
            <button className="word" onClick={() => goDown(1)}>
              deeper
            </button>
          )}
          {phase !== 'idle' && !historyOpen && (
            <button
              className="word"
              onClick={() => {
                asking.current?.abort();
                setPhase('idle');
                setTripping(false);
                setQuestion('');
                setAnswer('');
                setChallenge(null);
              }}
            >
              start over
            </button>
          )}
        </header>
        )}

        {awake && (
        <div className="window-body">
          {historyOpen && (
            <HistoryList
              items={past}
              total={history.items.length}
              query={input}
              onSelect={(item) => {
                selectFromHistory(item);
                setHistoryOpen(false);
                setInput('');
              }}
              onTogglePin={history.togglePin}
              onRemove={history.remove}
              onClear={history.clear}
            />
          )}

          {!active && (
            <Greeting text={hello} />
          )}

          {challenge && !historyOpen && (
            <ChallengeCard
              challenge={challenge}
              answer={challengeAnswer}
              wrong={challengeWrong}
              onAnswer={setChallengeAnswer}
              onSubmit={() => handleSend(question, { tone: voice })}
            />
          )}

          {!historyOpen && phase === 'failed' && (
            <FailedView question={question} reason={failure} onRetry={() => handleSend(question, { tone: voice })} />
          )}

          {!historyOpen && (phase === 'thinking' || (answer && phase !== 'idle')) && (
            <AnswerView
              key={story}
              question={question}
              answer={answer}
              waiting={phase === 'thinking'}
              streaming={phase === 'streaming'}
              onShare={async () => {
                const id = await ensureShareId();
                return id ? `https://minnebo-ai.vercel.app/api/redirect?share=${id}` : null;
              }}
              voice={voice}
              paused={tripping}
              onEcho={(tone) => handleSend(question, { tone })}
              onCopied={flash}
              onPiece={() => setTold((n) => n + 1)}
            />
          )}
        </div>
        )}

        {awake && (
        <footer className="window-foot">
          <ChatInput
            value={input}
            placeholder={
              historyOpen ? 'Search what you asked…' : phase !== 'idle' ? 'Ask again…' : 'Cast your question into the flow…'
            }
            label={historyOpen ? 'Search what you asked' : 'Ask a question'}
            action={historyOpen ? 'open' : 'ask'}
            max={historyOpen ? undefined : MAX_QUESTION}
            ready={historyOpen ? Boolean(input.trim()) && past.length > 0 : undefined}
            onChange={(value) => {
              setInput(value);
              setTyped(true);
              setPulse((p) => p + 1);
            }}
            onSend={() => {
              if (!historyOpen) return handleSend();
              if (past[0]) {
                selectFromHistory(past[0]);
                setHistoryOpen(false);
                setInput('');
              }
            }}
            onEscape={() => {
              if (historyOpen) {
                setHistoryOpen(false);
                setInput('');
              }
            }}
          />
        </footer>
        )}
      </main>


    </>
  );
}

export default App;
