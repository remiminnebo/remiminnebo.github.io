/**
 * The hole behind the oracle.
 *
 * The tunnel does not end at the oracle's sheet. Scroll, swipe, or press "deeper", and you go on through the paper
 * into the room behind it: the same drawing again, one level further in, with a real moment on its far wall. Each
 * room is a moment older than the one before it, from a robot welding a spacecraft in 2025 back to 1897, and each
 * is printed in another riso ink, the colour draining out as the years go back, until the last room is printed in
 * black: the Lumière brothers' train pulling into La Ciotat, the film its first audiences are said to have ducked.
 * Behind that wall is the oracle again. You can go on for ever, or go back up.
 *
 * Here: the rooms, where you are, and the geometry the print (Tunnel.tsx) and the plates on the far walls
 * (Hole.tsx) both draw from, so a wall and its plate can never part. Every room is the same drawing (stage.ts) with
 * its far wall set further back; the camera falls into a room's far wall until that wall is the whole window, and at
 * that moment the room behind it is exactly the window at rest.
 */
import { HISTORY, type Moment } from './history.ts';
import { computeStage, stageView } from './stage.ts';

type RGB = [number, number, number];

export interface Room {
  /** The moment on its far wall; none in the oracle's room, whose far wall is the oracle's sheet. */
  moment: Moment | null;
  /** The two riso plates it is printed with: the pale one laid flat, the deep one screened over it (0 to 1). */
  pale: RGB;
  deep: RGB;
  /** The ink's name, for the plate's tint (CSS). */
  ink: string;
  /** How far back its far wall stands: the wall's size as a share of the mouth. The deeper, the longer the room. */
  far: number;
}

// The moments, newest first: one a decade or so where the reel allows, from machines to life to the sky to the first
// computers, the factory floor and the first film. Each takes the next ink along, from the sea's colours through the
// warm ones to sepia and, at the bottom, black.
const PATH: [id: string, ink: string, pale: RGB, deep: RGB][] = [
  ['29', '#2a8d8a', [0.62, 0.86, 0.84], [0.3, 0.62, 0.62]],
  ['24', '#e9457f', [0.99, 0.77, 0.85], [0.96, 0.46, 0.66]],
  ['21', '#3f9a5e', [0.73, 0.88, 0.71], [0.4, 0.67, 0.45]],
  ['19', '#e0a52a', [0.99, 0.91, 0.58], [0.95, 0.76, 0.32]],
  ['16', '#ea6a2c', [0.99, 0.8, 0.63], [0.96, 0.56, 0.32]],
  ['14', '#6a55b8', [0.81, 0.77, 0.93], [0.54, 0.47, 0.78]],
  ['10', '#2d3f8f', [0.64, 0.71, 0.86], [0.3, 0.37, 0.6]],
  ['09', '#d2443e', [0.97, 0.73, 0.69], [0.88, 0.38, 0.36]],
  ['07', '#4f8a72', [0.75, 0.88, 0.8], [0.46, 0.63, 0.56]],
  ['04', '#8c3a48', [0.89, 0.74, 0.74], [0.6, 0.37, 0.41]],
  ['03', '#8a6a48', [0.9, 0.83, 0.71], [0.64, 0.52, 0.4]],
  ['02', '#6b625a', [0.85, 0.82, 0.77], [0.55, 0.51, 0.47]],
  ['01', '#2b2b2b', [0.81, 0.81, 0.79], [0.34, 0.34, 0.34]],
];

export const ROOMS: Room[] = [
  // the oracle's own room: the print as it has always been
  { moment: null, ink: '#1f5fae', pale: [0.655, 0.82, 0.91], deep: [0.4, 0.6, 0.72], far: 0 },
  ...PATH.map(([id, ink, pale, deep], i) => ({
    moment: HISTORY.find((m) => m.id === id) ?? null,
    ink,
    pale,
    deep,
    far: 0.8 - 0.18 * (i / (PATH.length - 1)),
  })),
];

/** The room at a whole depth: 0 is the oracle's, then the moments, then the oracle's again, round and round. */
export const roomAt = (n: number) => ROOMS[((n % ROOMS.length) + ROOMS.length) % ROOMS.length];

// ---- Where you are ----------------------------------------------------------------------------------------------

const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How deep you are, in rooms: 2.4 is four tenths of the way through the far wall of the room two down. */
let depth = 0;
/** Where the wheel or a finger is taking you, when they are. */
let aim = 0;
/** A journey to a whole room (a word pressed, a settle after the wheel): from, to, when it began and how long. */
let trip: { from: number; to: number; at: number; long: number } | null = null;
let idle = 0;
let held = false;
let heading = 1;
let last = 0;
const listeners = new Set<() => void>();

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/** How long a journey of so many rooms takes: about two seconds for one, faster per room for many. */
const howLong = (rooms: number) => 1500 + 950 * Math.min(rooms, 1) + 520 * Math.max(0, Math.min(rooms, 14) - 1);

function settle() {
  const frac = aim - Math.floor(aim);
  const to = heading > 0 ? (frac > 0.08 ? Math.ceil(aim) : Math.floor(aim)) : frac < 0.92 ? Math.floor(aim) : Math.ceil(aim);
  go(Math.max(0, to));
}

/**
 * Move on to this moment. Called by the print and the plates at the start of their frames; whichever comes first
 * moves things on, so both draw the same depth.
 */
export function step(now: number) {
  if (now === last) return depth;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  const was = depth;
  if (trip) {
    const k = Math.min(1, (now - trip.at) / trip.long);
    depth = trip.from + (trip.to - trip.from) * easeInOut(k);
    if (k >= 1) {
      depth = aim = trip.to;
      trip = null;
    }
  } else if (depth !== aim) {
    depth += (aim - depth) * (1 - Math.exp(-dt / 0.14));
    if (Math.abs(aim - depth) < 1e-4) depth = aim;
  }
  if (!trip && !held) {
    idle += dt;
    if (idle > 0.22 && Math.abs(aim - Math.round(aim)) > 1e-6) settle();
  }
  if (depth !== was) listeners.forEach((fn) => fn());
  return depth;
}

/** Go to a whole room. */
export function go(to: number) {
  to = Math.max(0, Math.round(to));
  idle = 0;
  if (reduced) {
    depth = aim = to;
    trip = null;
    listeners.forEach((fn) => fn());
    return;
  }
  if (to === depth && !trip) return;
  heading = Math.sign(to - depth) || heading;
  trip = { from: depth, to, at: performance.now(), long: howLong(Math.abs(to - depth)) };
  aim = to;
}

/** Push the way the wheel or a finger does: by so much of a room. */
export function push(by: number) {
  if (reduced) {
    // with no motion asked for, a push is a step once it is big enough
    pushed += by;
    if (Math.abs(pushed) > 0.25) {
      go(Math.round(depth) + Math.sign(pushed));
      pushed = 0;
    }
    return;
  }
  if (trip) {
    aim = depth;
    trip = null;
  }
  idle = 0;
  heading = Math.sign(by) || heading;
  aim = Math.max(0, Math.min(depth + 2.5, Math.max(depth - 2.5, aim + by)));
}
let pushed = 0;

/** A finger is on the glass: nothing settles until it lifts. */
export function hold(on: boolean) {
  held = on;
  idle = 0;
}

export const where = () => depth;
/** Where you are going: the room you will stop in. */
export const bound = () => (trip ? trip.to : Math.round(aim));
export const moving = () => trip !== null || Math.abs(aim - depth) > 1e-4 || Math.abs(depth - Math.round(depth)) > 1e-4;
export const isReduced = () => reduced;

export function listen(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

// ---- The geometry -----------------------------------------------------------------------------------------------

export type Rect = [x: number, y: number, w: number, h: number];

/** The oracle's sheet where it rests (its size without any transform; its middle is the stage's middle). */
function sheet(): Rect | null {
  const el = document.querySelector<HTMLElement>('.window');
  if (!el) return null;
  const v = stageView();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  return [v.w / 2 - w / 2, v.top + v.h / 2 - h / 2, w, h];
}

/** A room's far wall, in the room's own frame (which is the window, at rest). */
export function farWall(n: number, view = stageView()): Rect {
  const room = roomAt(n);
  const st = computeStage(view.w, view.h, view.top);
  if (!room.moment) {
    const s = sheet();
    if (s) return s;
    return [view.w / 2 - st.panel.w / 2, view.top + view.h / 2 - st.panel.h / 2, st.panel.w, st.panel.h];
  }
  const [mx, my, mw, mh] = st.mouth;
  // the wall keeps a whole cell's border inside the mouth at least, so the walls always show
  const inset = Math.min(st.cell[0], st.cell[1]) * 0.55;
  const w = Math.min(mw - 2 * inset, mw * room.far);
  const h = Math.min(mh - 2 * inset, mh * room.far);
  return [mx + (mw - w) / 2, my + (mh - h) / 2, w, h];
}

/**
 * The camera at a depth. Room n's frame is the window; the room behind it, n + 1, is laid into n's far wall by
 * scaling the window down to the wall, each way on its own (a: how much, b: where). Falling through a wall is
 * scaling about the point that map leaves where it is (c), by a^t: at t = 1 the wall is the window and the room
 * behind it is the window at rest.
 */
export interface Camera {
  /** The room the camera is in (a whole depth) and how far through its far wall (0 to 1). */
  n: number;
  t: number;
  /** A point on screen p is the point c + (p - c) * z of room n. */
  c: [number, number];
  z: [number, number];
  /** Room n + 1 lies in room n at a * x + b. */
  a: [number, number];
  b: [number, number];
  /** Room n's far wall, and room n + 1's, in their own frames. */
  wallA: Rect;
  wallB: Rect;
  /** The same two, on screen. */
  onA: Rect;
  onB: Rect;
}

export function camera(d = depth, view = stageView()): Camera {
  const n = Math.floor(d + 1e-6);
  const t = Math.max(0, d - n);
  const wallA = farWall(n, view);
  const wallB = farWall(n + 1, view);
  const px = 0;
  const py = view.top;
  const a: [number, number] = [wallA[2] / view.w, wallA[3] / view.h];
  const b: [number, number] = [wallA[0] - a[0] * px, wallA[1] - a[1] * py];
  const c: [number, number] = [b[0] / (1 - a[0]), b[1] / (1 - a[1])];
  const z: [number, number] = [Math.pow(a[0], t), Math.pow(a[1], t)];
  // room n's frame to the screen, and room n + 1's
  const outA = (r: Rect): Rect => [c[0] + (r[0] - c[0]) / z[0], c[1] + (r[1] - c[1]) / z[1], r[2] / z[0], r[3] / z[1]];
  const inB = (r: Rect): Rect => [a[0] * r[0] + b[0], a[1] * r[1] + b[1], a[0] * r[2], a[1] * r[3]];
  return { n, t, c, z, a, b, wallA, wallB, onA: outA(wallA), onB: outA(inB(wallB)) };
}

/** How far the paper of the wall being fallen through has gone, 0 to 1: it is gone in the first fifth. */
export const opened = (t: number) => Math.min(1, Math.max(0, t / 0.2));
