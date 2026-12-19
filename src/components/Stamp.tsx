import { useEffect, useRef } from 'react';
import { MARK_COUNT } from '../lib/marks.ts';
import { BADGE_COUNT } from '../lib/badge.ts';
import { computeStage, stageView } from '../lib/stage.ts';

/**
 * The emblem: the studio's mark, an M, set in the middle of the sheet. It is alive. It never cuts from one M to
 * the next: it flows. The whole series is one continuous phase: at 3.4 the emblem is four tenths of the way from
 * the fourth M into the fifth. One M re-forms into the next as if alive: the silhouettes' signed distance fields
 * blend along a soft tide that moves through the letter, and the picture changes band by band, the next M's broad
 * colour arriving first under the old one's detail, then the old detail letting go as the new one sharpens in. At
 * rest it still breathes, and its pictures stir by a pixel or two. The M's run in order of likeness
 * (scripts/order-marks.mjs), so each change is to the one most like it.
 *
 * It flows on by itself now and then, steadily while the oracle thinks, by one M for every piece of the story, and
 * a little with every keystroke (a pause lets that half-made M finish). A keystroke also squeezes it, once.
 * It stands in the space each view leaves for it (.emblem-stage), always in the middle, and the trip opens out of
 * its rectangle (Trip.tsx reads .stamp). Until the visitor's first keystroke it holds still on the first M, the
 * studio's mark; the series starts with that key.
 *
 * The same engine, with its own deck, is the badge in the corner (deck="badge"): the jelly pieces, the sun, the
 * keyhole and the pool, one flowing into the next all the time, a die-cut sticker on the print's corner square.
 */

const plate = (deck: string, i: number, kind: '' | '-sdf') =>
  `${import.meta.env.BASE_URL}m/${deck}/${String(i + 1).padStart(2, '0')}${kind}.webp`;
const mod = (i: number, n: number) => ((i % n) + n) % n;

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);   // texture space: (0,0) at the picture's top left
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uColA, uSdfA, uColB, uSdfB, uNoise;
uniform float uT;      // the way from A to B, 0–1
uniform float uTime;
uniform float uFlow;   // 1, or 0 for reduced motion
uniform float uSeed;   // each morph its own front
uniform float uTex;    // the plates' size in texels
uniform float uBase;   // the plates' level for the size drawn: past 0 when the emblem is small
uniform float uRim;    // a die-cut edge of paper round the shape, in texels (the badge); 0 for none
uniform vec3 uRimCol;

float N(vec2 p) { return texture(uNoise, p).r; }
float N2(vec2 p) { return texture(uNoise, p).g; }
float fbm(vec2 p) { return 0.55 * N(p) + 0.3 * N(p * 2.03 + 0.37) + 0.15 * N(p * 4.11 + 0.71); }
// a flow without sinks or sources: the curl of a drifting potential, so the pictures swirl rather than smear
vec2 curl(vec2 p) {
  const float e = 0.012;
  float a = N2(p + vec2(0.0, e)) - N2(p - vec2(0.0, e));
  float b = N2(p + vec2(e, 0.0)) - N2(p - vec2(e, 0.0));
  vec2 v = vec2(a, -b) / (2.0 * e) * 0.055;
  float l = length(v);
  return l > 1.6 ? v * 1.6 / l : v;
}
// the distance to the M's edge in texels, positive inside: fine near the edge, coarse far from it. Read from a
// blurrier level of the field (lod), the shape melts: its corners round off and its thin parts run together.
float sdf(sampler2D s, vec2 uv, float lod) {
  vec2 v = textureLod(s, uv, lod).rg * 255.0;
  float coarse = (v.y - 128.0) * (192.0 / 127.0);
  float fine = (v.x - 128.0) * 0.25;
  float near = abs(coarse) < 26.0 ? fine : coarse;
  return mix(near, coarse, smoothstep(0.15, 0.7, lod));
}

void main() {
  float t = uT;
  float mid = sin(3.14159265 * t);                 // 0 at rest, 1 half way
  // it breathes, and swells a hair as it changes
  float breathe = 1.0 + (0.007 * sin(uTime * 0.83) + 0.01 * mid) * uFlow;
  vec2 uv = (vUv - 0.5) / breathe + 0.5;

  // a slow stir that never stops, and a gentle current that carries one M into the next
  vec2 stir = curl(uv * 0.42 + vec2(uTime * 0.006, -uTime * 0.004));
  vec2 current = curl(uv * 0.3 + uSeed * 0.731 + vec2(0.0, uTime * 0.01));
  vec2 rest = stir * (2.2 / uTex) * uFlow;
  float amp = 0.018 * mid * uFlow;
  vec2 uvA = uv + rest - current * amp * t;
  vec2 uvB = uv + rest + current * amp * (1.0 - t);

  // the change moves through the letter as a soft tide: each point a little early or late, never all at once
  float ang = uSeed * 6.2831853;
  float across = dot(uv - 0.5, vec2(cos(ang), sin(ang))) / 0.71 * 0.5 + 0.5;
  float wet = fbm(uv * 0.34 + uSeed * 1.37 + vec2(uTime * 0.004, 0.0));
  float n = mix(0.5, clamp(0.55 * across + 0.45 * wet, 0.0, 1.0), uFlow);
  float lt = clamp((t - 0.3 * n) / 0.7, 0.0, 1.0);
  lt = lt * lt * (3.0 - 2.0 * lt);

  // the shape: one silhouette flows into the other, its corners rounding a touch half way and setting again
  float soft = uBase + 1.0 * mid * uFlow;
  float sd = mix(sdf(uSdfA, uvA, soft), sdf(uSdfB, uvB, soft), lt);
  float fw = max(fwidth(sd), 1e-4);
  float alpha = clamp((sd + uRim) / fw + 0.5, 0.0, 1.0);
  if (alpha <= 0.0) { o = vec4(0.0); return; }
  float inner = uRim > 0.0 ? clamp(sd / fw + 0.5, 0.0, 1.0) : 1.0;

  // the picture re-forms, band by band: the broad colour of the next M arrives first, under the old one's detail;
  // then the old detail lets go and the new one sharpens in. Nothing is wiped or cut.
  float b0 = uBase;
  vec3 a0 = textureLod(uColA, uvA, b0).rgb, a2 = textureLod(uColA, uvA, b0 + 2.5).rgb, a5 = textureLod(uColA, uvA, b0 + 5.0).rgb;
  vec3 c0 = textureLod(uColB, uvB, b0).rgb, c2 = textureLod(uColB, uvB, b0 + 2.5).rgb, c5 = textureLod(uColB, uvB, b0 + 5.0).rgb;
  float kc = smoothstep(0.0, 0.62, lt);
  float km = smoothstep(0.2, 0.8, lt);
  float kf = smoothstep(0.4, 1.0, lt);
  vec3 col = mix(a5, c5, kc)
    + mix(a2 - a5, c2 - c5, km) * (1.0 - 0.15 * mid * uFlow)
    + mix(a0 - a2, c0 - c2, kf) * (1.0 - 0.4 * mid * uFlow);
  col = clamp(col, 0.0, 1.0);
  if (uFlow < 0.5) col = mix(a0, c0, t);
  // a faint grain, fixed to the picture
  float g = fract(sin(dot(floor(uv * uTex * 1.5), vec2(12.9898, 78.233))) * 43758.5453);
  col *= 1.0 + (g - 0.5) * 0.03;
  col = mix(uRimCol, col, inner);
  o = vec4(col * alpha, alpha);
}`;

/** A smooth, tiling noise: random texels, blurred round the wrap. Red and green are independent. */
function noiseTexture(gl: WebGL2RenderingContext) {
  const S = 256;
  const chan = () => {
    let a: Float32Array<ArrayBuffer> = new Float32Array(S * S).map(() => Math.random());
    const blur = (src: Float32Array<ArrayBuffer>, r: number, dx: number, dy: number) => {
      const out = new Float32Array(S * S);
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += src[((y + k * dy + S) % S) * S + ((x + k * dx + S) % S)];
          out[y * S + x] = s / (2 * r + 1);
        }
      return out;
    };
    for (let i = 0; i < 3; i++) a = blur(blur(a, 5, 1, 0), 5, 0, 1);
    let lo = 1, hi = 0;
    for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return a.map((v) => (v - lo) / (hi - lo));
  };
  const r = chan(), g = chan();
  const px = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    px[i * 4] = Math.round(r[i] * 255);
    px[i * 4 + 1] = Math.round(g[i] * 255);
    px[i * 4 + 3] = 255;
  }
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

/**
 * Where the emblem stands: always in the middle of the sheet, in the space the view leaves for it (an element
 * marked .emblem-stage), so the trip is only ever one step away. How much of that stage the sheet shows decides how
 * much of the emblem shows: a view with no stage, or one scrolled out of sight, lets it fade where it stands.
 */
function stage() {
  const body = document.querySelector('.window-body')?.getBoundingClientRect();
  for (const el of document.querySelectorAll('.emblem-stage')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const s = Math.min(760, Math.min(r.width, r.height) * 0.94);
    if (s < 40) continue;
    let seen = 1;
    if (body) {
      const top = Math.max(r.top, body.top);
      const bottom = Math.min(r.bottom, body.bottom);
      seen = Math.max(0, Math.min(1, (bottom - top) / r.height));
    }
    return { x: r.left + (r.width - s) / 2, y: r.top + (r.height - s) / 2, s, seen, body };
  }
  return null;
}

export type EmblemMode = 'home' | 'think' | 'tell';

interface StampProps {
  mode: EmblemMode;
  /** Each piece of the story told carries the emblem on into the next M. */
  turns: number;
  /** Bumped on every keystroke. */
  pulse: number;
  /** Gone while the trip has the screen: the trip is the emblem, opened up. */
  away: boolean;
  /** Which pictures: the M's in the middle, or the badge in the corner. */
  deck?: 'mark' | 'badge';
  /** Holds still on the first M, the studio's mark, until it is let go (the first keystroke). */
  held?: boolean;
}

/** The badge's place: the print's bottom right corner square, a little larger than it on a phone. */
function corner() {
  const v = stageView();
  const st = computeStage(v.w, v.h);
  const [cx, cy] = st.cell;
  const s = Math.max(64, Math.min(132, Math.min(cx, cy) * 1.04));
  const x = Math.min(v.w - 6 - s, v.w - cx / 2 - s / 2);
  const y = Math.min(v.h - 6 - s, v.h - cy / 2 - s / 2);
  return { x, y, s, seen: 1, body: undefined };
}

export function Stamp({ mode, turns, pulse, away, deck = 'mark', held = false }: StampProps) {
  const COUNT = deck === 'badge' ? BADGE_COUNT : MARK_COUNT;
  const badge = deck === 'badge';
  const heldRef = useRef(held);
  heldRef.current = held;
  const wrap = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  const awayRef = useRef(away);
  awayRef.current = away;
  // the phase the emblem is flowing toward, and the moments things last happened to it
  const target = useRef(0);
  const lastKey = useRef(-1e9);
  const lastMove = useRef(0);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const was = modeRef.current;
    modeRef.current = mode;
    // done thinking: the M it was flowing into finishes
    if (was === 'think' && mode !== 'think') target.current = Math.ceil(target.current - 1e-6);
  }, [mode]);

  useEffect(() => {
    if (turns <= 0 || heldRef.current) return;
    target.current = Math.floor(target.current + 1e-6) + 1;
    lastMove.current = performance.now();
  }, [turns]);

  useEffect(() => {
    if (pulse <= 0 || heldRef.current) return;
    kick.current();
    target.current += 0.12;
    lastKey.current = lastMove.current = performance.now();
  }, [pulse]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = view.current!;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const U = {
      colA: u('uColA'), sdfA: u('uSdfA'), colB: u('uColB'), sdfB: u('uSdfB'), noise: u('uNoise'),
      t: u('uT'), time: u('uTime'), flow: u('uFlow'), seed: u('uSeed'), tex: u('uTex'), base: u('uBase'),
      rim: u('uRim'), rimCol: u('uRimCol'),
    };
    gl.uniform3f(U.rimCol, 0.953, 0.937, 0.902);
    gl.uniform1i(U.colA, 0);
    gl.uniform1i(U.sdfA, 1);
    gl.uniform1i(U.colB, 2);
    gl.uniform1i(U.sdfB, 3);
    gl.uniform1i(U.noise, 4);
    gl.uniform1f(U.flow, reduced ? 0 : 1);
    gl.activeTexture(gl.TEXTURE4);
    noiseTexture(gl);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    // the M's: two plates each, loaded as the phase comes near them, dropped once it is well past
    type Mark = { col: WebGLTexture; sdf: WebGLTexture; size: number };
    const marks = new Map<number, Mark>();
    const loading = new Set<number>();
    let alive = true;
    const upload = (im: HTMLImageElement) => {
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    };
    const ensure = (k: number) => {
      const i = mod(k, COUNT);
      if (marks.has(i) || loading.has(i)) return;
      loading.add(i);
      const col = new Image();
      const sdf = new Image();
      col.src = plate(deck, i, '');
      sdf.src = plate(deck, i, '-sdf');
      Promise.all([col.decode(), sdf.decode()]).then(
        () => {
          loading.delete(i);
          if (!alive) return;
          marks.set(i, { col: upload(col), sdf: upload(sdf), size: sdf.naturalWidth });
        },
        () => loading.delete(i),
      );
    };
    const ready = (k: number) => marks.has(mod(k, COUNT));

    // the squeeze of a keystroke: a spring across a random axis
    let sq = 0, sqV = 0, axis = 0;
    kick.current = () => {
      if (reduced) return;
      axis = Math.random() * Math.PI;
      sqV += 2.4;
    };

    const place = badge ? corner : stage;
    const start = place() ?? { x: window.innerWidth / 2 - 60, y: window.innerHeight / 2 - 60, s: 120, seen: 0 };
    let px = start.x, py = start.y, ps = start.s;
    let shown = start.seen;
    let vx = 0, vy = 0, vs = 0;
    let tilt = 0;
    let p = 0, pv = 0;          // the phase as drawn, and its speed
    let backing = 0;
    const t0 = performance.now();
    let last = t0;
    let raf = 0;
    // the badge's first change comes almost at once; the M holds until it is let go
    lastMove.current = performance.now() - (badge ? 1800 : 3600);
    const every = badge ? 3200 : 5200;   // how long each picture stays at rest before the next one flows in
    ensure(0);
    const later = window.setTimeout(() => { ensure(1); ensure(2); }, 700);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      const mode = modeRef.current;

      // where the phase is going
      const base = Math.floor(p + 1e-6);
      if (mode === 'think') target.current += dt * (reduced ? 0.3 : 1.05);
      else if (now - lastKey.current > 1200 && target.current % 1 > 1e-3) target.current = Math.ceil(target.current);
      if (heldRef.current) target.current = Math.floor(p + 1e-6);
      else if ((mode === 'home' || badge) && mode !== 'think' && now - lastMove.current > every && Math.abs(target.current - p) < 0.02) {
        target.current = Math.floor(target.current + 1e-6) + 1;
        lastMove.current = now;
      }
      // never into an M that has not arrived yet
      let reach = base;
      while (reach < base + 4 && ready(reach + 1)) reach++;
      for (let k = base; k <= base + 3; k++) ensure(k);
      const goal = Math.min(target.current, ready(base) ? reach : p);
      // critically damped: it sets off gently and settles without overshoot
      const w = reduced ? 1.6 : mode === 'think' ? 3.2 : now - lastKey.current < 1500 ? 4.2 : 2.0;
      pv += (w * w * (goal - p) - 2 * w * pv) * dt;
      p += pv * dt;
      if (p < base) { p = base; pv = Math.max(0, pv); }
      // the M's behind it are let go
      for (const i of [...marks.keys()]) {
        const ahead = mod(i - Math.floor(p), COUNT);
        if (ahead > 4 && ahead < COUNT - 1) {
          const m = marks.get(i)!;
          gl.deleteTexture(m.col);
          gl.deleteTexture(m.sdf);
          marks.delete(i);
        }
      }

      // where it stands, and how much of it shows
      const st = place();
      const at = st ?? { x: px, y: py, s: ps, seen: 0 };
      const want = awayRef.current ? 0 : at.seen;
      shown += (want - shown) * (reduced ? 1 : 1 - Math.exp(-dt / 0.12));
      if (reduced) {
        px = at.x; py = at.y; ps = at.s;
      } else {
        vx += (70 * (at.x - px) - 15 * vx) * dt; px += vx * dt;
        vy += (70 * (at.y - py) - 15 * vy) * dt; py += vy * dt;
        vs += (70 * (at.s - ps) - 15 * vs) * dt; ps += vs * dt;
        sqV += (-170 * sq - 13 * sqV) * dt;
        sq += sqV * dt;
        tilt += ((mode === 'think' ? -7 : 0) - tilt) * (1 - Math.exp(-dt / 0.25));
      }
      const wr = wrap.current;
      if (wr) {
        wr.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
        wr.style.width = `${ps.toFixed(1)}px`;
        wr.style.opacity = shown.toFixed(3);
        // it lives in the sheet: scrolled toward the head or the field, it is cut by the sheet's edge, never laid
        // over them
        const b = st?.body;
        if (b) {
          const top = Math.max(0, b.top - py);
          const bottom = Math.max(0, py + ps - b.bottom);
          wr.style.clipPath = top || bottom ? `inset(${top.toFixed(1)}px 0 ${bottom.toFixed(1)}px 0)` : '';
        } else wr.style.clipPath = '';
      }
      const s = Math.max(-0.35, Math.min(0.35, sq));
      canvas.style.transform =
        `rotate(${tilt.toFixed(2)}deg) rotate(${axis.toFixed(3)}rad) ` +
        `scale(${(1 + s).toFixed(3)}, ${(1 - s).toFixed(3)}) rotate(${(-axis).toFixed(3)}rad)`;

      if (shown < 0.005) return;
      // the canvas's own pixels follow its size on screen, in steps, so a moving emblem stays sharp
      const want_ = Math.min(1400, Math.round(ps * Math.min(window.devicePixelRatio || 1, 2.5)));
      if (Math.abs(want_ - backing) > backing * 0.06) {
        backing = want_;
        canvas.width = canvas.height = backing;
      }
      const ia = Math.floor(p + 1e-6);
      const A = marks.get(mod(ia, COUNT));
      if (!A) return;
      const B = marks.get(mod(ia + 1, COUNT)) ?? A;
      gl.viewport(0, 0, backing, backing);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.col);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, A.sdf);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, B.col);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, B.sdf);
      gl.uniform1f(U.t, B === A ? 0 : Math.min(1, Math.max(0, p - ia)));
      gl.uniform1f(U.time, (now - t0) / 1000);
      gl.uniform1f(U.seed, (Math.sin(ia * 12.9898) * 43758.5453) % 1);
      gl.uniform1f(U.tex, A.size);
      gl.uniform1f(U.base, Math.max(0, Math.log2(A.size / backing)));
      // the badge's die-cut edge: about 3 px of paper on screen, whatever its size
      gl.uniform1f(U.rim, badge ? (3 * A.size) / Math.max(ps, 1) : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(later);
    };
  }, []);

  return (
    <div ref={wrap} className={`${badge ? 'stamp-badge' : 'stamp'} is-${mode}`} aria-hidden="true">
      <canvas ref={view} width={8} height={8} />
    </div>
  );
}
