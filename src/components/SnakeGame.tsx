import { useEffect, useReducer, useRef, type TouchEvent } from 'react';

const COLS = 28;
const ROWS = 18;
const TICK_MS = 140;
const BEST_KEY = 'snakeHighScore';

interface Point {
  x: number;
  y: number;
}

interface Game {
  snake: Point[];
  dir: Point;
  /** The turn waiting for the next tick; one per tick, so a quick double turn cannot fold the snake back. */
  next: Point;
  food: Point;
  score: number;
  over: boolean;
}

type Action = { type: 'tick'; roll: number } | { type: 'turn'; dir: Point } | { type: 'reset'; roll: number };

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Pick a free cell with a roll in [0, 1), so the reducer stays pure. */
function placeFood(snake: Point[], roll: number): Point {
  const free: Point[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
    }
  }
  return free[Math.floor(roll * free.length)] ?? { x: 0, y: 0 };
}

function start(roll: number): Game {
  const snake = [
    { x: 8, y: 9 },
    { x: 7, y: 9 },
    { x: 6, y: 9 },
  ];
  return { snake, dir: { x: 1, y: 0 }, next: { x: 1, y: 0 }, food: placeFood(snake, roll), score: 0, over: false };
}

function reducer(game: Game, action: Action): Game {
  switch (action.type) {
    case 'reset':
      return start(action.roll);
    case 'turn':
      if (game.over || (action.dir.x === -game.dir.x && action.dir.y === -game.dir.y)) return game;
      return { ...game, next: action.dir };
    case 'tick': {
      if (game.over) return game;
      const dir = game.next;
      const head = { x: game.snake[0].x + dir.x, y: game.snake[0].y + dir.y };
      const eats = same(head, game.food);
      const body = eats ? game.snake : game.snake.slice(0, -1);
      const crashed = head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS || body.some((s) => same(s, head));
      if (crashed) return { ...game, dir, over: true };
      const snake = [head, ...body];
      return {
        snake,
        dir,
        next: dir,
        food: eats ? placeFood(snake, action.roll) : game.food,
        score: game.score + (eats ? 1 : 0),
        over: false,
      };
    }
  }
}

const KEYS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

function readBest(): number {
  try {
    return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  } catch {
    return 0;
  }
}

/** The interval: the hidden game, played on the stage floor between performances. */
export function SnakeGame({ onExit }: { onExit: () => void }) {
  const [game, dispatch] = useReducer(reducer, Math.random(), start);
  const bestRef = useRef(readBest());
  const touchRef = useRef<Point | null>(null);
  const best = Math.max(bestRef.current, game.score);

  useEffect(() => {
    if (game.score <= bestRef.current) return;
    bestRef.current = game.score;
    try {
      localStorage.setItem(BEST_KEY, String(game.score));
    } catch {
      // best score is a nicety
    }
  }, [game.score]);

  useEffect(() => {
    if (game.over) return;
    const loop = window.setInterval(() => dispatch({ type: 'tick', roll: Math.random() }), TICK_MS);
    return () => window.clearInterval(loop);
  }, [game.over]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit();
      else if (KEYS[e.key]) {
        e.preventDefault();
        dispatch({ type: 'turn', dir: KEYS[e.key] });
      } else if ((e.key === 'Enter' || e.key === ' ') && game.over) {
        e.preventDefault();
        dispatch({ type: 'reset', roll: Math.random() });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit, game.over]);

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touchRef.current = { x: t.clientX, y: t.clientY };
  };

  const onTouchEnd = (e: TouchEvent) => {
    const from = touchRef.current;
    const t = e.changedTouches[0];
    if (!from) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    dispatch({
      type: 'turn',
      dir: Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) },
    });
  };

  const occupied = new Set(game.snake.map((s) => s.y * COLS + s.x));
  const headIndex = game.snake[0].y * COLS + game.snake[0].x;
  const foodIndex = game.food.y * COLS + game.food.x;

  return (
    <div className="interval">
      <header className="interval-head">
        <h1>The interval</h1>
        <p>
          <span>
            Score <b>{game.score}</b>
          </span>
          <span>
            Best <b>{best}</b>
          </span>
        </p>
      </header>

      <div
        className="interval-board"
        style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, aspectRatio: `${COLS} / ${ROWS}` }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        role="img"
        aria-label={`Snake, score ${game.score}`}
      >
        {Array.from({ length: COLS * ROWS }, (_, i) => (
          <i
            key={i}
            className={i === headIndex ? 'head' : occupied.has(i) ? 'body' : i === foodIndex ? 'food' : undefined}
          />
        ))}
        {game.over && (
          <div className="interval-over">
            <p>The interval is over.</p>
            <div>
              <button type="button" onClick={() => dispatch({ type: 'reset', roll: Math.random() })}>
                Play again
              </button>
              <button type="button" onClick={onExit}>
                Back to the stage
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="interval-hint">Arrow keys or swipe to move · Esc returns to the stage</p>
    </div>
  );
}
