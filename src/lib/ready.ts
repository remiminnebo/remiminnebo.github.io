/**
 * When the first screen is really there. The loader in index.html covers the page until then: the app is mounted,
 * the sky photograph is in the print, and (on the first visit) the boulevard painting is decoded; for a shared link,
 * the M's first picture instead. Each part says so with arrived(); when the last one has, two frames later, so it's
 * on screen, the loader opens its eye onto the page. If something never arrives (a picture fails, the line drops),
 * the loader goes anyway after a while.
 *
 * Everything the first screen doesn't show waits for it, with afterFirstScreen(), so on a slow line the bandwidth goes
 * to what you'll see first.
 */
declare global {
  interface Window {
    __minneboLoaded?: () => void;
  }
}

const waiting = new Set<string>();
const after: (() => void)[] = [];
let there = false;

const tell = () => {
  if (there) return;
  there = true;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      // in development, ?hold keeps the loader up to look at it (window.__minneboLoaded() lets it go)
      if (!(import.meta.env.DEV && new URLSearchParams(window.location.search).has('hold'))) window.__minneboLoaded?.();
      after.splice(0).forEach((fn) => fn());
    }),
  );
};

/** Name what the first screen needs before it counts as there. */
export function expect(...keys: string[]) {
  if (!there) keys.forEach((k) => waiting.add(k));
}

/** Whether the first screen is waiting for this. */
export function expecting(key: string) {
  return waiting.has(key);
}

/** One of those has arrived (or given up). */
export function arrived(key: string) {
  if (!waiting.delete(key)) return;
  if (key === 'app') window.setTimeout(tell, 15000);
  if (!waiting.size) tell();
}

/** Run this once the first screen is there (at once, if it is). Returns a cancel. */
export function afterFirstScreen(fn: () => void) {
  let live = true;
  const run = () => live && fn();
  if (there && !after.length) queueMicrotask(run);
  else after.push(run);
  return () => { live = false; };
}
