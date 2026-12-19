import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';
import type { Mood } from '../lib/mood.ts';

/**
 * The printed world: one full-window shader.
 *
 * A sky of clouds printed as a two-colour riso on cream stock: a pale blue laid flat, a deeper blue through a fine
 * 45-degree screen that ribs like denim. Over it, drawn with a pen in blue-black ink:
 * a flat facade of square cells round the window's edge, and inside it a box one level deep whose far end is the
 * oracle's panel (the element marked `.window`; the box re-fits to it every frame, so when the panel grows the
 * walls follow). The drawing holds still. Behind it the printed sky, clouds and dots together, slides past like a
 * painted backdrop on the wind: typing gives it a gust, asking a strong one, and while the answer comes it keeps
 * moving faster.
 *
 * Only geometry and print are drawn here. The panel paints itself.
 */

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 uView;     // window, CSS px
uniform float uDpr;
uniform float uTime;
uniform vec2 uSky;      // how far the printed sky has slid, CSS px
uniform float uFlowOn;  // 1, or 0 for reduced motion: the clouds' own folding
uniform vec4 uMouthR;   // the box's mouth: x, y, w, h (CSS px)
uniform vec4 uPrint;    // the print inside its paper border: x, y, w, h (CSS px)
uniform vec2 uCells;    // how many cells across and down the mouth
uniform vec4 uWarpA;    // where a line leaving the mouth at t lands on the panel, t * scale + shift: ceiling, left wall
uniform vec4 uWarpB;    // the same for the floor and the right wall
uniform vec2 uFacadeShift; // the facade's grid slid off the mouth, in cells
uniform float uChain;   // how far the facade's blocks have stepped round the ring, like a chain, in cells
uniform float uKal;     // how far the sky has turned into a kaleidoscope, 0–1
uniform float uKalMode; // which: 0 bloom (eight folds, coarse dots), 1 deep (five folds of cells), 2 flux (six, twisting)
uniform sampler2D uSkyTex; // the sky, photographed
uniform vec2 uSkyTexSize; // its size in pixels; zero until it has loaded, and the drawn clouds stand in
uniform vec4 uWin;      // the panel: x, y, w, h (CSS px)
uniform vec3 uInk;      // the sky's riso ink
uniform vec3 uPaper;
uniform vec3 uLine;     // the drawing ink
uniform vec4 uRip[8];   // keystroke shockwaves: origin x, y (CSS px), age (s), strength (negative: an eraser)

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// Four octaves and no more: finer noise only frays the cloud edges into dots of every size.
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
  return v / 0.9375;
}

// Cumulus seen from below: big soft masses, gently folded by a warp.
float cloudField(vec2 q) {
  vec2 w = vec2(fbm(q * 0.9 + 3.1), fbm(q * 0.9 - 7.4));
  return fbm(q * 1.15 + w * 1.4);
}

// The sky is one sheet, sliding past behind the drawing. uSky is how far it has travelled (CSS px); the newsprint
// screen is laid in the same frame, so its faint dots ride with the clouds.
float sky(vec2 q) {
  vec2 uv = q / max(uView.y, 1.0) * 3.1;
  return smoothstep(0.38, 0.66, cloudField(uv));
}

// The sky as it really looks: a deep royal blue overhead, paler and softer toward the foot of the sheet, and
// cumulus lit from the upper left, bright on their sunny edges, their bellies in a cool blue-grey shade, a blush of
// warm light in the white. yFrac is how far down the window: the air is fixed to the view, the clouds travel.
vec3 skyColor(vec2 q, float yFrac) {
  vec2 uv = q / max(uView.y, 1.0) * 3.1;
  float d = cloudField(uv);
  float dens = smoothstep(0.40, 0.76, d);
  float toSun = cloudField(uv + vec2(-0.045, -0.06));
  float lit = clamp(0.5 + (d - toSun) * 7.0, 0.0, 1.0);
  vec3 top = uInk * 1.04;
  vec3 low = mix(uInk, vec3(0.93, 0.95, 0.985), 0.6);
  vec3 air = mix(top, low, smoothstep(-0.1, 1.05, yFrac));
  vec3 shade = vec3(0.60, 0.66, 0.79);
  vec3 light = vec3(1.0, 0.972, 0.958);
  vec3 cloud = mix(shade, light, lit);
  cloud *= 1.0 - 0.12 * smoothstep(0.74, 0.95, d);           // the thickest cores a little greyer
  return mix(air, cloud, dens);
}

// The sky, photographed. The photograph is laid to cover the window and drifts one way for ever, like weather (it is
// built to loop, scripts/build-sky.mjs). And the clouds live: a slow flow folds each one a little as it goes, in two
// phases crossfaded so the folding never resets, the way real cumulus boils and spreads while the wind carries it.
vec2 photoCover() {
  float aspect = uSkyTexSize.x / max(uSkyTexSize.y, 1.0);
  float h = max(uView.y * 1.06, uView.x * 1.35 / aspect);
  return vec2(h * aspect, h);
}
float photoPan(vec2 cover) {
  return floor(uSky.x * 0.55 * uDpr + 0.5) / uDpr;   // whole device pixels, so the screen's dots never shimmer
}
vec3 skyPhoto(vec2 p, vec2 cover, float pan) {
  vec2 uv = vec2((p.x + pan) / cover.x, (p.y + (cover.y - uView.y) * 0.5) / cover.y);
  vec2 flow = vec2(fbm(uv * 3.1 + vec2(1.7, uTime * 0.004)), fbm(uv * 3.1 + vec2(9.2, -uTime * 0.003))) - 0.47;
  float t = uTime * 0.021;
  float p0 = fract(t), p1 = fract(t + 0.5);
  vec2 s = flow * 0.055 * uFlowOn;
  vec3 a = texture(uSkyTex, uv + s * (p0 - 0.5)).rgb;
  vec3 b = texture(uSkyTex, uv + s * (p1 - 0.5)).rgb;
  return mix(a, b, abs(1.0 - 2.0 * p0));
}
// The blue plate's screen: fine dots at 45 degrees, a little long along one diagonal: beads in the mid tones, and
// where the tone deepens they meet into diagonal ribs, the twill of denim. k = ink coverage 0..1.
float twillDot(vec2 dev, float k, float scale) {
  float pitch = max(2.3 * uDpr, 3.2) * scale;
  const float c = 0.70710678;
  vec2 r = mat2(c, -c, c, c) * dev / pitch;
  vec2 cell = fract(r) - 0.5;
  float d = length(cell * vec2(0.86, 1.12));
  float rad = mix(sqrt(k * 0.963 / 3.14159), 0.85, smoothstep(0.78, 1.0, k));
  float aa = 0.8 / pitch;
  return 1.0 - smoothstep(rad - aa, rad + aa, d);
}

// A pen's line, not a plotter's: its edge breathes along the stroke the way ink takes to paper, a slow swell and a
// fine grit. Laid in the drawing's own frame, so a line that holds still keeps the same edge from frame to frame.
float penEdge(vec2 p) {
  return (noise(p * 0.07) - 0.5) * 0.8 + (noise(p * 0.6 + 4.1) - 0.5) * 0.5;
}

// Ink coverage at a distance (CSS px) from a line's centre: an even width, feathered over one device pixel.
float ink(float distPx, float widthPx) {
  float aa = 0.5 / uDpr;
  return 1.0 - smoothstep(widthPx * 0.5 - aa, widthPx * 0.5 + aa, distPx);
}

// Distance from p to the segment a–b.
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

// The box, one level deep: a straight line from each point of the mouth's grid to its own point on the panel's
// edge, across the ceiling and floor and down both walls; the corner edges are only the outermost of them. wa and
// wb move where a line lands on the panel (t * scale + shift): the switch's figures, one rule each.
float boxDist(vec2 p, vec2 m0, vec2 m1, vec2 r0, vec2 r1, vec2 rails, vec4 wa, vec4 wb) {
  float d = 1e9;
  for (int i = 0; i <= 24; i++) {
    if (float(i) > rails.x + 0.5) break;
    float t = float(i) / rails.x;
    float xm = mix(m0.x, m1.x, t);
    d = min(d, segDist(p, vec2(xm, m0.y), vec2(mix(r0.x, r1.x, t * wa.x + wa.y), r0.y)));
    d = min(d, segDist(p, vec2(xm, m1.y), vec2(mix(r0.x, r1.x, t * wb.x + wb.y), r1.y)));
  }
  for (int i = 0; i <= 24; i++) {
    if (float(i) > rails.y + 0.5) break;
    float t = float(i) / rails.y;
    float ym = mix(m0.y, m1.y, t);
    d = min(d, segDist(p, vec2(m0.x, ym), vec2(r0.x, mix(r0.y, r1.y, t * wa.z + wa.w))));
    d = min(d, segDist(p, vec2(m1.x, ym), vec2(r1.x, mix(r0.y, r1.y, t * wb.z + wb.w))));
  }
  return d;
}

// Distance to a rectangle's outline.
float rectEdge(vec2 p, vec2 a, vec2 b) {
  vec2 dm = max(a - p, p - b);
  return abs(max(dm.x, dm.y));
}

void main() {
  vec2 dev = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y);
  vec2 p = dev / uDpr;                                    // CSS px, y down
  // Every keystroke sends a shockwave out from the caret through the print: a ring that bends the sheet as it
  // passes and floods the screen with ink (or, for a deletion, wipes it clean), with a fainter echo behind it.
  vec2 bend = vec2(0.0);
  float flood = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 r = uRip[i];
    if (r.w == 0.0) continue;
    float age = r.z;
    vec2 d = p - r.xy;
    float dist = length(d);
    float fade = exp(-age * 1.6) * abs(r.w);
    float width = 40.0 + age * 120.0;
    float ring = exp(-pow((dist - age * 1050.0) / width, 2.0));
    float echo = 0.45 * exp(-pow((dist - age * 640.0) / (width * 0.8), 2.0));
    float wave = (ring + echo) * fade;
    bend += d / max(dist, 1.0) * wave * 30.0;
    flood += sign(r.w) * wave;
  }

  // The drawing rides the same wave: struck, the whole box shudders, every line keeping its even weight.
  vec2 pDraw = p - bend * 0.55;

  // Every line is exact geometry, measured in CSS px: one even weight, nothing estimated from neighbouring
  // pixels, so no edge can jitter or crawl.
  const float W = 3.0;     // the pen: every bar the same weight, the dividers, the mouth and the print's edge alike
  const float WM = W;      // the mouth's rule and the print's edge

  // Rects: the mouth (M) and the panel at the far end (R), the same shape about the same centre (stage.ts).
  vec2 m0 = uMouthR.xy, m1 = uMouthR.xy + uMouthR.zw;
  vec2 r0 = uWin.xy, r1 = uWin.xy + uWin.zw;
  vec2 cellSize = (m1 - m0) / uCells;   // near-square cells: the facade's grid runs on into the box, one to one

  float line = 0.0;
  bool inFacade = pDraw.x < m0.x || pDraw.y < m0.y || pDraw.x > m1.x || pDraw.y > m1.y;
  // which strip of the facade this is, and which way its blocks travel round the ring (none in the corners)
  bool across = pDraw.x >= m0.x && pDraw.x <= m1.x, down = pDraw.y >= m0.y && pDraw.y <= m1.y;
  vec2 chainSide = !inFacade ? vec2(0.0)
    : across ? vec2(pDraw.y < m0.y ? 1.0 : -1.0, 0.0)
    : down ? vec2(0.0, pDraw.x > m1.x ? 1.0 : -1.0)
    : vec2(0.0);
  vec2 chainStep = chainSide * uChain * cellSize;    // CSS px: each block carries its piece of sky with it

  if (inFacade) {
    // The facade: a flat grid. At rest its square cells are the mouth's own, so it runs on into the box one to
    // one; switched, it is cut to another size and shifted, and no longer lines up. Now and then its blocks step
    // one place round the ring, clockwise, like the links of a chain: each strip slides along itself, the leading
    // block slips into the corner and a new one comes out of the corner behind; the corners hold still.
    vec2 g = (pDraw - m0) / cellSize - uFacadeShift - chainStep / cellSize;
    vec2 d = abs(fract(g + 0.5) - 0.5) * cellSize;
    // Each strip ends at its corner block's fixed edge. A block's line sliding up to that edge (or away from it) is
    // drawn as the edge itself until the two are a full lane apart: one line, never two side by side.
    float merge = W + 8.0;
    if (chainSide.x != 0.0) {
      float de = min(abs(pDraw.x - m0.x), abs(pDraw.x - m1.x));
      // how far the nearest sliding line is from each end's fixed edge
      float s0 = abs(fract(-uFacadeShift.x - chainStep.x / cellSize.x + 0.5) - 0.5) * cellSize.x;
      float s1 = abs(fract((m1.x - m0.x) / cellSize.x - uFacadeShift.x - chainStep.x / cellSize.x + 0.5) - 0.5) * cellSize.x;
      bool nearEdge = (abs(pDraw.x - m0.x) < merge && s0 < merge) || (abs(pDraw.x - m1.x) < merge && s1 < merge);
      if (nearEdge) d.x = 1e9;
      d.x = min(d.x, de);
    }
    if (chainSide.y != 0.0) {
      float de = min(abs(pDraw.y - m0.y), abs(pDraw.y - m1.y));
      float s0 = abs(fract(-uFacadeShift.y - chainStep.y / cellSize.y + 0.5) - 0.5) * cellSize.y;
      float s1 = abs(fract((m1.y - m0.y) / cellSize.y - uFacadeShift.y - chainStep.y / cellSize.y + 0.5) - 0.5) * cellSize.y;
      bool nearEdge = (abs(pDraw.y - m0.y) < merge && s0 < merge) || (abs(pDraw.y - m1.y) < merge && s1 < merge);
      if (nearEdge) d.y = 1e9;
      d.y = min(d.y, de);
    }
    float dg = min(d.x, d.y);
    line = ink(dg + penEdge(pDraw), W);
  } else {
    float dmin = boxDist(pDraw, m0, m1, r0, r1, uCells, uWarpA, uWarpB);
    line = ink(dmin + penEdge(pDraw), W);
  }

  // The mouth: the rule where the facade turns into the box, the same weight as every divider.
  float dmo = rectEdge(pDraw, m0, m1);
  line = max(line, ink(dmo + penEdge(pDraw), WM));
  // The panel's own edge, the same pen again. It sits just outside the paper, tucked a little under it, so the
  // whole weight shows and no sky slips between line and sheet; it is fixed to the panel, not the wave, so it hugs
  // the paper as the panel moves.
  float dpw = rectEdge(p, r0 - (W * 0.5 - 0.8), r1 + (W * 0.5 - 0.8));
  line = max(line, ink(dpw + penEdge(p), W + 1.6));
  // The print's own edge: the same rule again, fixed to the sheet, closing the frame inside its paper border.
  vec2 e0 = uPrint.xy, e1 = uPrint.xy + uPrint.zw;
  float dpe = rectEdge(p, e0, e1);
  bool outside = p.x < e0.x || p.y < e0.y || p.x > e1.x || p.y > e1.y;
  // The sky, printed as a two-colour riso on cream stock. The photograph only says where the sky is blue and where
  // the clouds are; the print does the rest. A pale blue is laid flat wherever there is sky, its edge breaking into
  // grit where it thins into cloud; over it a deeper blue runs through a fine 45-degree screen whose dots meet into
  // diagonal ribs at full tone, the twill of denim, a hair out of register. The clouds are the bare stock, touched by
  // the screen's last small dots. Everything is laid in the sheet's own frame, so it all travels with the sky.
  bool photo = uSkyTexSize.x > 0.0;
  vec2 cover = photoCover();
  float pan = photo ? photoPan(cover) : 0.0;
  vec2 q = (photo ? p + vec2(pan, 0.0) : p + uSky) - bend - chainStep;
  vec3 raw = photo ? skyPhoto(p - bend - chainStep, cover, pan) : skyColor(q, p.y / uView.y);
  float pitchScale = 1.0;
  float dusk = 0.0;
  // A strong answer folds the sky into a kaleidoscope about the panel: the same sheet, mirrored round and round.
  if (uKal > 0.001) {
    vec2 c = uWin.xy + uWin.zw * 0.5;
    vec2 d = p - bend - c;
    float r = length(d);
    float a = atan(d.y, d.x);
    float n = uKalMode < 0.5 ? 8.0 : (uKalMode < 1.5 ? 5.0 : 6.0);
    if (uKalMode > 1.5) a += r * 0.003 + uTime * 0.06;          // flux: the folds twist into a slow spiral
    float seg = 6.2831853 / n;
    a = abs(mod(a, seg) - seg * 0.5);
    vec2 f = vec2(cos(a), sin(a)) * r;
    // sampled finer than the open sky, so every wedge holds whole clouds and the mirrors have something to meet
    vec3 kc = photo ? skyPhoto(c + f * 1.3, cover, pan) : skyColor(f * 2.4 + uSky * 0.7, 0.35);
    raw = mix(raw, kc, uKal);
    if (uKalMode > 0.5 && uKalMode < 1.5) dusk = uKal;            // deep: the same sky, inked heavier
    if (uKalMode < 0.5) pitchScale = 1.0 + 1.3 * uKal;          // bloom: the screen opens into big soft dots
  }
  // how much open sky is here, 0 (cloud) to 1 (clear blue): a clear sky is blue, a cloud is not
  float sk = smoothstep(0.10, 0.42, raw.b - raw.r);
  // a keystroke's ring floods the sheet with ink as it passes, or for a deletion wipes it back to bare stock
  sk = flood > 0.0 ? mix(sk, 1.0, clamp(flood * 0.9, 0.0, 0.9)) : sk * (1.0 - clamp(-flood * 0.9, 0.0, 0.9));

  const vec3 STOCK = vec3(0.913, 0.886, 0.835);   // the clouds: bare cream stock
  const vec3 PALE = vec3(0.655, 0.820, 0.910);    // the pale blue plate, laid flat
  const vec3 DEEP = vec3(0.400, 0.600, 0.720);    // the screened blue, overprinted (multiplied) like riso ink
  // the pale plate: solid in the open sky, breaking into grit where it thins
  float grit = hash(floor(q / 1.2));
  float pale = smoothstep(grit - 0.12, grit + 0.12, sk * 1.25 - 0.08);
  // the screened plate: heavier and lighter in broad patches as a hand-inked drum prints, and streaked along the
  // ribs with slubs, the way denim's yarn is never quite even
  float mott = 0.65 * noise(q * 0.004 + 3.0) + 0.35 * noise(q * 0.028 + 7.0);
  float slub = noise(vec2(dot(q, vec2(0.7071, 0.7071)) * 0.6, dot(q, vec2(-0.7071, 0.7071)) * 0.025) + 9.0);
  float k = smoothstep(0.04, 1.0, sk) * mix(0.30, 0.74, mott) * (0.88 + 0.24 * slub);
  k = min(1.0, k + 0.3 * dusk * sk);
  float dotv = twillDot((q + vec2(0.6, -0.4)) * uDpr, k, pitchScale);
  vec3 col = mix(STOCK, PALE, pale);
  col *= mix(vec3(1.0), DEEP, dotv);
  if (dusk > 0.0) col *= mix(vec3(1.0), vec3(0.62, 0.66, 0.8), dusk * 0.7);

  // Patina, fixed to the sheet: a quiet grain, and the faintest broad fading of an old print.
  col *= 1.0 + (hash(floor(p)) - 0.5) * 0.04;
  col *= 0.985 + 0.025 * noise(p * 0.004 + 2.0);
  col = mix(col, uLine, line);
  // the border: bare sheet, nothing printed on it but the rule along the print's edge
  if (outside) col = uPaper;
  col = mix(col, uLine, ink(dpe + penEdge(p), WM));

  outColor = vec4(col, 1.0);
}
`;

/** Where the caret sits on screen, found by laying the text up to it in an invisible copy of the field. */
function caretPoint(el: HTMLTextAreaElement): [number, number] {
  const rect = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const mirror = document.createElement('div');
  for (const prop of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'whiteSpace',
    'wordWrap', 'overflowWrap', 'textIndent', 'textTransform'] as const) {
    (mirror.style as unknown as Record<string, string>)[prop] = cs[prop] as string;
  }
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top}px`,
    width: `${rect.width}px`, whiteSpace: 'pre-wrap',
  });
  mirror.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  mirror.appendChild(mark);
  document.body.appendChild(mirror);
  const m = mark.getBoundingClientRect();
  mirror.remove();
  return [m.left, m.top + m.height / 2 - el.scrollTop];
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}


interface TunnelProps {
  ink: string;
  /** Bumped on every keystroke. */
  pulse: number;
  /** Bumped on every question sent. */
  asked: number;
  /** True while the oracle thinks or writes. */
  travelling: boolean;
  /** An answer is on the sheet: the drawing is switched out of its symmetry. */
  wild: boolean;
  /** Bumped to cut the drawing into a new shape: each piece of the story, each click. */
  cut: number;
  /** The answer's mood, when it has a strong one: the sky turns into its kaleidoscope. */
  mood: Mood | null;
}

export function Tunnel({ ink, pulse, asked, travelling, wild, cut, mood }: TunnelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef(ink);
  const travelRef = useRef(travelling);
  const boostRef = useRef(0);

  useEffect(() => { inkRef.current = ink; }, [ink]);
  useEffect(() => { travelRef.current = travelling; }, [travelling]);
  useEffect(() => { if (pulse > 0) boostRef.current = Math.min(boostRef.current + 0.6, 3); }, [pulse]);
  useEffect(() => { if (asked > 0) boostRef.current = 9; }, [asked]);
  const moodRef = useRef(mood);
  useEffect(() => { moodRef.current = mood; }, [mood]);
  const wildRef = useRef(wild);
  const cutRef = useRef<() => void>(() => {});
  useEffect(() => { wildRef.current = wild; cutRef.current(); }, [wild]);
  useEffect(() => { if (cut > 0) cutRef.current(); }, [cut]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) {
      document.documentElement.classList.add('no-print');
      return;
    }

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
      view: u('uView'), dpr: u('uDpr'), time: u('uTime'), sky: u('uSky'), mouthR: u('uMouthR'), print: u('uPrint'), cells: u('uCells'),
      flowOn: u('uFlowOn'), kal: u('uKal'), kalMode: u('uKalMode'), skyTex: u('uSkyTex'), skyTexSize: u('uSkyTexSize'),
      warpA: u('uWarpA'), warpB: u('uWarpB'), facadeShift: u('uFacadeShift'), chain: u('uChain'),
      win: u('uWin'), ink: u('uInk'), paper: u('uPaper'), line: u('uLine'), rip: u('uRip'),
    };
    gl.uniform3f(U.paper, 0.953, 0.937, 0.902);


    // the sky's photograph, on the second unit: the drawn clouds stand in until it has loaded
    const skyTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, skyTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([31, 95, 174, 255]));
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(U.skyTex, 1);
    gl.uniform2f(U.skyTexSize, 0, 0);
    const skyIm = new Image();
    skyIm.src = `${import.meta.env.BASE_URL}m/sky.webp`;
    skyIm.decode().then(() => {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, skyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, skyIm);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(U.skyTexSize, skyIm.naturalWidth, skyIm.naturalHeight);
    }, () => {});
    gl.uniform3f(U.line, 0.035, 0.075, 0.11);   // a blue-black ink, not a flat black

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    gl.uniform1f(U.flowOn, reduced ? 0 : 1);
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round((canvas.clientWidth || window.innerWidth) * dpr);
      canvas.height = Math.round((canvas.clientHeight || window.innerHeight) * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    const curInk = rgb(inkRef.current);
    // the wind: the sky slides this way, a little uphill
    const wind = [0.976, -0.217];
    let skyX = 0;
    let skyY = 0;
    // the chain: now and then the facade's blocks step one place round the ring, a crisp mechanical tick that
    // lands exactly, with no overshoot to leave a line wobbling beside its neighbour
    let chain = 0;
    let chainFrom = 0;
    let chainAt = -1;
    const TICK = 460;
    let chainNext = performance.now() + (window.location.search.includes('chain') ? 1500 : 6000 + Math.random() * 5000);
    let speed = 0.12;
    let last = performance.now();
    const start = last;
    let raf = 0;

    // Keystrokes. Each one fires a shockwave from the caret and kicks the panel back into the box on a spring, so
    // the whole drawing flexes; a run of fast typing builds a streak that makes every hit harder.
    const rips = new Float32Array(32);
    let ripNext = 0;
    let kal = 0;
    let kalMode = 0;
    let depth = 0;      // how far the panel has been knocked back, as a fraction of its size
    let depthV = 0;
    let streak = 0;
    let lastKey = 0;
    const onInput = (e: Event) => {
      const el = e.target as HTMLTextAreaElement;
      if (reduced || !el.closest?.('.window')) return;
      const now = performance.now();
      streak = now - lastKey < 260 ? Math.min(streak + 1, 14) : 0;
      lastKey = now;
      const erase = (e as InputEvent).inputType?.startsWith('delete');
      const space = (e as InputEvent).data === ' ';
      const power = (0.55 + streak * 0.05) * (space ? 1.5 : 1);
      const [x, y] = caretPoint(el);
      rips.set([x, y, 0, erase ? -power : power], ripNext * 4);
      ripNext = (ripNext + 1) % 8;
      depthV += (erase ? -1 : 1) * (0.32 + streak * 0.035) * (space ? 1.4 : 1);
    };
    document.addEventListener('input', onInput);
    const panel = () => document.querySelector<HTMLElement>('.window');

    // The switch. At rest the drawing is symmetrical: facade, mouth and panel one to one. With an answer on the
    // sheet it is switched into one other figure, and only one: the same lines, one rule changed. Each change
    // happens as a switch, two hard cuts through other figures before it lands.
    //   where the lines land on the panel, t * scale + shift: a = ceiling, left wall; b = floor, right wall
    type Figure = { a: number[]; b: number[]; facade: [number, number] };
    const FIGURES: Figure[] = [
      // crossed: every line lands on its mirror, so each wall is drawn as one big X
      { a: [-1, 1, -1, 1], b: [-1, 1, -1, 1], facade: [0, 0] },
      // a fan: every line of a wall lands on the middle of the panel's edge
      { a: [0, 0.5, 0, 0.5], b: [0, 0.5, 0, 0.5], facade: [0, 0] },
      // twisted: ceiling and floor land shifted opposite ways, the walls too, as if the far end had turned
      { a: [1, 0.3, 1, -0.3], b: [1, -0.3, 1, 0.3], facade: [0, 0] },
      // pinched: ceiling and floor gather into the middle third, the walls stay true
      { a: [0.34, 0.33, 1, 0], b: [0.34, 0.33, 1, 0], facade: [0, 0] },
      // slipped: the box is true, but the facade has slid half a cell and no longer meets the mouth
      { a: [1, 0, 1, 0], b: [1, 0, 1, 0], facade: [0.5, 0.5] },
    ];
    let settled = Math.floor(Math.random() * FIGURES.length);
    const other = (not: number) => (not + 1 + Math.floor(Math.random() * (FIGURES.length - 1))) % FIGURES.length;
    let flashes: { figure: number; until: number }[] = [];
    cutRef.current = () => {
      if (reduced) return;
      const t = performance.now();
      const next = wildRef.current ? other(settled) : settled;
      const f1 = other(next);
      flashes = [
        { figure: f1, until: t + 80 },
        { figure: other(f1), until: t + 160 },
      ];
      settled = next;
      depthV += 0.1;
    };
    // a click on anything on the sheet switches the drawing too
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest?.('.window button, .window [role="button"]')) cutRef.current();
    };
    document.addEventListener('click', onClick);

    const geometry = (now: number) => {
      while (flashes.length && now > flashes[0].until) flashes.shift();
      const f = flashes.length ? FIGURES[flashes[0].figure] : wildRef.current ? FIGURES[settled] : null;
      gl.uniform4fv(U.warpA, f ? f.a : [1, 0, 1, 0]);
      gl.uniform4fv(U.warpB, f ? f.b : [1, 0, 1, 0]);
      gl.uniform2fv(U.facadeShift, f ? f.facade : [0, 0]);
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      for (let i = 0; i < 8; i++) {
        if (rips[i * 4 + 3] === 0) continue;
        rips[i * 4 + 2] += dt;
        if (rips[i * 4 + 2] > 2.2) rips[i * 4 + 3] = 0;
      }
      // the panel on its spring: knocked back, it overshoots towards you and settles
      depthV += (-210 * depth - 13 * depthV) * dt;
      depth = Math.max(-0.05, Math.min(0.09, depth + depthV * dt));
      const el = panel();
      if (el) el.style.transform = Math.abs(depth) < 1e-4 && Math.abs(depthV) < 1e-3 ? '' : `scale(${1 - depth})`;

      // speed eases toward its target; a question kicks it hard and it settles back
      boostRef.current *= Math.exp(-dt / 0.7);
      const target = (travelRef.current ? 0.9 : 0.12) + boostRef.current;
      speed += (target - speed) * (1 - Math.exp(-dt / 0.35));
      // the sky drifts on its own and is pulled along faster as the tunnel travels
      const drift = 14 + speed * 90;
      skyX += wind[0] * drift * dt;
      skyY += wind[1] * drift * dt;
      if (!reduced && now > chainNext) {
        chainFrom = Math.round(chain);
        chainAt = now;
        chainNext = now + 10000 + Math.random() * 15000;
      }
      if (chainAt >= 0) {
        const k = Math.min(1, (now - chainAt) / TICK);
        // ease in and out: it gathers, slides, and seats
        chain = chainFrom + (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
        if (k >= 1) {
          chain = chainFrom + 1;
          chainAt = -1;
        }
      }

      const [r, g, b] = rgb(inkRef.current);
      const k = 1 - Math.exp(-dt / 0.4);
      curInk[0] += (r - curInk[0]) * k;
      curInk[1] += (g - curInk[1]) * k;
      curInk[2] += (b - curInk[2]) * k;

      // the canvas covers the whole window; the stage sits in the part of it the browser leaves clear
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const sv = stageView();
      const win = document.querySelector('.window')?.getBoundingClientRect();
      gl.uniform2f(U.view, w, h);
      gl.uniform1f(U.dpr, dpr);
      gl.uniform1f(U.time, (now - start) / 1000);
      // whole device pixels only: a sub-pixel slide re-blends every dot's edge each frame and the screen shimmers
      gl.uniform2f(U.sky, Math.round(skyX * dpr) / dpr, Math.round(skyY * dpr) / dpr);
      gl.uniform1f(U.chain, chain);
      const st = computeStage(sv.w, sv.h);
      gl.uniform4f(U.mouthR, st.mouth[0], st.mouth[1], st.mouth[2], st.mouth[3]);
      gl.uniform4f(U.print, st.print[0], st.print[1], st.print[2], st.print[3]);
      gl.uniform2f(U.cells, st.nx, st.ny);
      geometry(now);
      // the kaleidoscope turns in slowly and out a little faster; it keeps its kind while it fades
      const m = moodRef.current;
      if (m) kalMode = m === 'bloom' ? 0 : m === 'deep' ? 1 : 2;
      kal += ((m ? 1 : 0) - kal) * (1 - Math.exp(-dt / (m ? 1.4 : 0.6)));
      gl.uniform1f(U.kal, reduced ? (m ? 1 : 0) : kal);
      gl.uniform1f(U.kalMode, kalMode);
      if (win) gl.uniform4f(U.win, win.left, win.top, win.width, win.height);
      else gl.uniform4f(U.win, w / 2 - 1, h / 2 - 1, 2, 2);
      gl.uniform3f(U.ink, curInk[0], curInk[1], curInk[2]);
      gl.uniform4fv(U.rip, rips);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    if (reduced) {
      // Printed once, still; reprinted only when the panel or the window changes size (and when the ink changes,
      // which the next resize-free frame below picks up).
      const reprint = () => { raf = requestAnimationFrame((t) => { last = t; frame(t); }); };
      const ro = new ResizeObserver(reprint);
      const el = document.querySelector('.window');
      if (el) ro.observe(el);
      window.addEventListener('resize', reprint);
      const inkTimer = window.setInterval(() => {
        const [r, g, b] = rgb(inkRef.current);
        if (Math.abs(r - curInk[0]) + Math.abs(g - curInk[1]) + Math.abs(b - curInk[2]) > 0.01) {
          curInk[0] = r; curInk[1] = g; curInk[2] = b;
          reprint();
        }
      }, 250);
      return () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        window.clearInterval(inkTimer);
        window.removeEventListener('resize', reprint);
        window.removeEventListener('resize', resize);
      };
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('input', onInput);
      document.removeEventListener('click', onClick);
      const el = panel();
      if (el) el.style.transform = '';
    };
  }, []);

  return <canvas ref={canvasRef} className="print" aria-hidden="true" />;
}
