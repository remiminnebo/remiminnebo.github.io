import { useEffect, useRef } from 'react';
import { afterFirstScreen } from '../lib/ready.ts';

/**
 * The first screen's confetti, set free. The painting arrives still; once the plate (the painting with the sky's
 * confetti painted out) and the sheet of lifted flecks have loaded, this canvas takes over from the picture without a
 * seam: its first frame is the painting exactly, every fleck where it was painted, face on. Then the air starts to
 * move. Each fleck falls a little way and loops, tumbling as it goes (its face narrows to an edge and turns over), and
 * the loop jumps back only at the instant it's edge on, so no fleck is ever seen to blink. Bigger flecks are nearer:
 * they fall faster and sway wider. The confetti on the road has landed and stays where it is.
 *
 * Built by scripts/build-confetti.mjs. Visitors who ask for less motion keep the still painting.
 */

interface Sheet {
  w: number;
  h: number;
  /** per fleck: centre x, centre y, sheet x, sheet y, width, height, painted area */
  p: number[];
}

interface Fleck {
  cx: number; cy: number; sx: number; sy: number; w: number; h: number;
  T: number;     // seconds per loop
  D: number;     // how far it falls in a loop, in picture px
  n: number;     // half turns per loop: 1 mod 4, so it starts face on
  A: number;     // sway, in picture px
  m: number;     // sways per loop
  spin: number;  // radians per second
}

const BASE = import.meta.env.BASE_URL;
const RAMP = 1.4; // seconds for the air to get going
const WIND = 0.22; // drift sideways, as a share of the fall

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => img.decode().then(() => resolve(img), () => resolve(img));
    img.onerror = reject;
    img.src = src;
  });

/** A steady random number per fleck, so the same fleck always moves the same way. */
const rand = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let dead = false;
    let cleanup = () => {};

    // the sheets come after the first screen is there, so they don't hold it up on a slow line
    const wait = afterFirstScreen(() => Promise.all([
      load(`${BASE}m/landing-plate.webp`),
      load(`${BASE}m/confetti.webp`),
      fetch(`${BASE}m/confetti.json`).then((r) => r.json() as Promise<Sheet>),
    ]).then(([plate, sheet, map]) => {
      if (dead) return;
      const flecks: Fleck[] = [];
      for (let i = 0, j = 0; j < map.p.length; i++, j += 7) {
        const [cx, cy, sx, sy, w, h, area] = map.p.slice(j, j + 7);
        const near = Math.min(1, Math.max(0, (Math.sqrt(area) - 1.5) / 6));
        flecks.push({
          cx, cy, sx, sy, w, h,
          T: 7.5 - 2.5 * near + 2 * rand(i, 1),
          D: (36 + 120 * near) * (0.8 + 0.4 * rand(i, 2)),
          n: [9, 13, 17, 21][Math.floor(rand(i, 3) * 4)],
          A: (2 + 7 * near) * (0.6 + 0.8 * rand(i, 4)),
          m: 1 + Math.floor(rand(i, 5) * 2),
          spin: (rand(i, 6) - 0.5) * 1.4,
        });
      }

      // the picture's own crop: cover, at the object-position the stylesheet gives the img beside this canvas
      const img = canvas.parentElement?.querySelector('img');
      let k = 1, ox = 0, oy = 0, cw = 0, ch = 0;
      const fit = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const r = canvas.getBoundingClientRect();
        cw = Math.max(1, Math.round(r.width * dpr));
        ch = Math.max(1, Math.round(r.height * dpr));
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        const pos = (img ? getComputedStyle(img).objectPosition : '50% 58%').split(' ').map((v) => parseFloat(v) / 100);
        k = Math.max(cw / map.w, ch / map.h);
        ox = (cw - map.w * k) * (pos[0] ?? 0.5);
        oy = (ch - map.h * k) * (pos[1] ?? 0.58);
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(canvas);

      const t0 = performance.now();
      const frame = (now: number) => {
        const t = (now - t0) / 1000;
        // the air gets going: time runs slow at first, then at full speed
        const tau = t < RAMP ? (t * t) / (2 * RAMP) : t - RAMP / 2;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.drawImage(plate, ox, oy, map.w * k, map.h * k);
        for (const f of flecks) {
          let u = 0.5 + tau / f.T;
          u -= Math.floor(u);
          const face = Math.sin(Math.PI * f.n * u); // 1 face on, 0 edge on, -1 its back
          if (Math.abs(face) < 0.03) continue;
          const v = u - 0.5;
          const x = ox + (f.cx + f.A * Math.sin(2 * Math.PI * f.m * v) + WIND * f.D * v) * k;
          const y = oy + (f.cy + f.D * v) * k;
          const half = Math.max(f.w, f.h) * k;
          if (x < -half || y < -half || x > cw + half || y > ch + half) continue;
          const a = f.spin * tau;
          const c = Math.cos(a), s = Math.sin(a);
          ctx.globalAlpha = Math.min(1, Math.abs(face) * 4);
          ctx.setTransform(c * k, s * k, -s * face * k, c * face * k, x, y);
          ctx.drawImage(sheet, f.sx, f.sy, f.w, f.h, -f.w / 2, -f.h / 2, f.w, f.h);
        }
        if (!canvas.classList.contains('is-on')) canvas.classList.add('is-on');
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      cleanup = () => ro.disconnect();
    }).catch(() => {
      // without the plate or the sheet the painting simply stays still
    }));

    return () => {
      dead = true;
      wait();
      cancelAnimationFrame(raf);
      cleanup();
    };
  }, []);

  return <canvas ref={ref} className="landing-confetti" aria-hidden="true" />;
}
