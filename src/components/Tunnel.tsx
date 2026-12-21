import { useEffect, useRef } from 'react';
import { computeStage, stageView } from '../lib/stage.ts';
import { arrived } from '../lib/ready.ts';
import type { Mood } from '../lib/mood.ts';
import { camera, listen, opened, roomAt, step } from '../lib/hole.ts';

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
// The hole behind the oracle (src/lib/hole.ts): the room the camera is in, and the room behind its far wall.
uniform vec4 uWallB;    // the far wall of the room behind, in that room's own frame (the window, at rest)
uniform vec2 uCamC;     // the camera, falling through this room's far wall: a point p on screen is the point
uniform vec2 uCamZ;     //   c + (p - c) * z of this room
uniform vec2 uCamA;     // the room behind lies in this one's far wall at a * x + b
uniform vec2 uCamB;
uniform float uOpen;    // how much of this room's far wall has given way, 0 to 1
uniform vec3 uPaleA;    // the two riso plates this room is printed with: the pale one laid flat, the deep one screened
uniform vec3 uDeepA;
uniform vec3 uPaleB;    // and the room behind's
uniform vec3 uDeepB;
uniform float uHome;    // 1 in the oracle's own room: the keystrokes, the chain and the kaleidoscope are its alone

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

bool inRect(vec2 p, vec4 r) { return p.x > r.x && p.y > r.y && p.x < r.x + r.z && p.y < r.y + r.w; }

// A pen line in a room's own frame: as ink(), with the distance and the width in the room's px, s screen px each, so
// a line keeps its weight in the room (nearer, it is broader) and its edge stays one device pixel soft on screen.
float inkIn(float dist, float width, float s) { return ink(dist * s, width * s); }

// The pen's drawing of one room: the facade, the box and the far wall's edge, at P, a point of the room's own frame
// (CSS px of the window at rest), Pd the same point as the keystrokes' wave has pushed it. s: screen px per px of
// the frame just now. wall: the room's far wall. chainOn: its facade's blocks step round the ring. edgeOn: the
// print's own edge is drawn (not for the room seen through a wall: there the wall's edge is that line). Gives how
// much ink, and how far the chain has carried the sky's blocks here.
float drawing(vec2 P, vec2 Pd, vec4 wall, float s, float chainOn, float edgeOn, out vec2 chainStep) {
  const float W = 3.0;     // the pen: every bar the same weight, the dividers, the mouth and the print's edge alike
  const float WM = W;      // the mouth's rule and the print's edge

  // Rects: the mouth (M) and the far wall (R).
  vec2 m0 = uMouthR.xy, m1 = uMouthR.xy + uMouthR.zw;
  float e0x = uPrint.x, e0y = uPrint.y, e1x = uPrint.x + uPrint.z, e1y = uPrint.y + uPrint.w;
  vec2 r0 = wall.xy, r1 = wall.xy + wall.zw;
  vec2 cellSize = (m1 - m0) / uCells;   // near-square cells: the facade's grid runs on into the box, one to one

  float line = 0.0;
  bool inFacade = Pd.x < m0.x || Pd.y < m0.y || Pd.x > m1.x || Pd.y > m1.y;
  // which strip of the facade this is, and which way its blocks travel round the ring (none in the corners)
  bool across = Pd.x >= m0.x && Pd.x <= m1.x, down = Pd.y >= m0.y && Pd.y <= m1.y;
  vec2 chainSide = !inFacade ? vec2(0.0)
    : across ? vec2(Pd.y < m0.y ? 1.0 : -1.0, 0.0)
    : down ? vec2(0.0, Pd.x > m1.x ? 1.0 : -1.0)
    : vec2(0.0);
  float chain = uChain * chainOn;
  chainStep = chainSide * chain * cellSize;    // CSS px: each block carries its piece of sky with it

  if (inFacade) {
    // The facade: a flat grid. At rest its square cells are the mouth's own, so it runs on into the box one to
    // one. Now and then its blocks step one place round the ring, clockwise, like the links of a chain: each strip
    // slides along itself, the leading block slips into the corner and a new one comes out of the corner behind;
    // the corners hold still.
    vec2 g = (Pd - m0) / cellSize - uFacadeShift - chainStep / cellSize;
    vec2 d = abs(fract(g + 0.5) - 0.5) * cellSize;
    // Each strip ends at its corner block's fixed edge. A block's line sliding up to that edge (or away from it) is
    // drawn as the edge itself until the two are a full lane apart: one line, never two side by side.
    float merge = W + 8.0;
    if (chainSide.x != 0.0) {
      float de = min(abs(Pd.x - m0.x), abs(Pd.x - m1.x));
      float s0 = abs(fract(-uFacadeShift.x - chainStep.x / cellSize.x + 0.5) - 0.5) * cellSize.x;
      float s1 = abs(fract((m1.x - m0.x) / cellSize.x - uFacadeShift.x - chainStep.x / cellSize.x + 0.5) - 0.5) * cellSize.x;
      bool nearEdge = (abs(Pd.x - m0.x) < merge && s0 < merge) || (abs(Pd.x - m1.x) < merge && s1 < merge);
      if (nearEdge) d.x = 1e9;
      d.x = min(d.x, de);
    }
    if (chainSide.y != 0.0) {
      float de = min(abs(Pd.y - m0.y), abs(Pd.y - m1.y));
      float s0 = abs(fract(-uFacadeShift.y - chainStep.y / cellSize.y + 0.5) - 0.5) * cellSize.y;
      float s1 = abs(fract((m1.y - m0.y) / cellSize.y - uFacadeShift.y - chainStep.y / cellSize.y + 0.5) - 0.5) * cellSize.y;
      bool nearEdge = (abs(Pd.y - m0.y) < merge && s0 < merge) || (abs(Pd.y - m1.y) < merge && s1 < merge);
      if (nearEdge) d.y = 1e9;
      d.y = min(d.y, de);
    }
    // full bleed: the grid's own lines along the window's edge are not drawn, so no half line frames the sheet
    if (min(P.x - e0x, e1x - P.x) < W) d.x = 1e9;
    if (min(P.y - e0y, e1y - P.y) < W) d.y = 1e9;
    float dg = min(d.x, d.y);
    line = inkIn(dg + penEdge(Pd), W, s);
  } else {
    float dmin = boxDist(Pd, m0, m1, r0, r1, uCells, uWarpA, uWarpB);
    line = inkIn(dmin + penEdge(Pd), W, s);
  }

  // The mouth: the rule where the facade turns into the box, the same weight as every divider.
  float dmo = rectEdge(Pd, m0, m1);
  line = max(line, inkIn(dmo + penEdge(Pd), WM, s));
  // The far wall's own edge, the same pen again. It sits just outside the paper, tucked a little under it, so the
  // whole weight shows and no sky slips between line and sheet; it is fixed to the wall, not the wave, so it hugs
  // the paper as the panel moves.
  float dpw = rectEdge(P, r0 - (W * 0.5 - 0.8), r1 + (W * 0.5 - 0.8));
  line = max(line, inkIn(dpw + penEdge(P), W + 1.6, s));
  // The print's edge: one rule round the stage, just inside it, so the grid's outer row is closed on every side.
  // Beyond it (under a phone's status bar and floating bar) the sky runs on, bare of lines.
  vec2 e0 = uPrint.xy, e1 = uPrint.xy + uPrint.zw;
  bool outside = P.x < e0.x || P.y < e0.y || P.x > e1.x || P.y > e1.y;
  if (outside) line = 0.0;
  if (edgeOn > 0.5) line = max(line, inkIn(rectEdge(P, e0 + W * 0.5, e1 - W * 0.5) + penEdge(P), W, s));
  return line;
}

// The sky, printed as a two-colour riso on cream stock, at P in a room's own frame, in that room's two plates. The
// photograph only says where the sky is blue and where the clouds are; the print does the rest. A pale plate is laid
// flat wherever there is sky, its edge breaking into grit where it thins into cloud; over it a deeper plate runs
// through a fine 45-degree screen whose dots meet into diagonal ribs at full tone, the twill of denim, a hair out of
// register. The clouds are the bare stock, touched by the screen's last small dots. Everything is laid in the sheet's
// own frame, so it all travels with the sky. shift: how far the wave and the chain push the sheet here. home: the
// oracle's room, where the kaleidoscope can open. flood: a keystroke's ink.
vec3 printed(vec2 P, vec2 shift, vec3 PALE, vec3 DEEP, float home, float flood) {
  bool photo = uSkyTexSize.x > 0.0;
  vec2 cover = photoCover();
  float pan = photo ? photoPan(cover) : 0.0;
  vec2 q = (photo ? P + vec2(pan, 0.0) : P + uSky) - shift;
  vec3 raw = photo ? skyPhoto(P - shift, cover, pan) : skyColor(q, P.y / uView.y);
  float pitchScale = 1.0;
  float dusk = 0.0;
  float kal = uKal * home;
  // A strong answer folds the sky into a kaleidoscope about the panel: the same sheet, mirrored round and round.
  if (kal > 0.001) {
    vec2 c = uWin.xy + uWin.zw * 0.5;
    vec2 d = P - shift - c;
    float r = length(d);
    float a = atan(d.y, d.x);
    float n = uKalMode < 0.5 ? 8.0 : (uKalMode < 1.5 ? 5.0 : 6.0);
    if (uKalMode > 1.5) a += r * 0.003 + uTime * 0.06;          // flux: the folds twist into a slow spiral
    float seg = 6.2831853 / n;
    a = abs(mod(a, seg) - seg * 0.5);
    vec2 f = vec2(cos(a), sin(a)) * r;
    // sampled finer than the open sky, so every wedge holds whole clouds and the mirrors have something to meet
    vec3 kc = photo ? skyPhoto(c + f * 1.3, cover, pan) : skyColor(f * 2.4 + uSky * 0.7, 0.35);
    raw = mix(raw, kc, kal);
    if (uKalMode > 0.5 && uKalMode < 1.5) dusk = kal;            // deep: the same sky, inked heavier
    if (uKalMode < 0.5) pitchScale = 1.0 + 1.3 * kal;          // bloom: the screen opens into big soft dots
  }
  // how much open sky is here, 0 (cloud) to 1 (clear blue): a clear sky is blue, a cloud is not
  float sk = smoothstep(0.10, 0.42, raw.b - raw.r);
  // a keystroke's ring floods the sheet with ink as it passes, or for a deletion wipes it back to bare stock
  sk = flood > 0.0 ? mix(sk, 1.0, clamp(flood * 0.9, 0.0, 0.9)) : sk * (1.0 - clamp(-flood * 0.9, 0.0, 0.9));

  const vec3 STOCK = vec3(0.913, 0.886, 0.835);   // the clouds: bare cream stock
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
  return col;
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

  // The room the camera is in. At rest it is the window, point for point; falling through its far wall, it grows
  // about the one point the fall leaves where it is, until the wall is the whole window.
  vec2 P = uCamC + (p - uCamC) * uCamZ;
  float sA = inversesqrt(uCamZ.x * uCamZ.y);           // screen px per px of the room
  vec2 bendP = bend * uCamZ;
  // The drawing rides the keystrokes' wave: struck, the whole box shudders, every line keeping its even weight.
  vec2 chainA;
  float line = drawing(P, P - bendP * 0.55, uWin, sA, uHome, 1.0, chainA);

  vec3 col;
  if (inRect(P, uWin)) {
    // Its far wall is paper (where the oracle's sheet or a moment hangs). Falling through it, the paper gives way in
    // a screen of holes, and through them is the room behind: the same drawing again, printed in its own inks, with
    // its own far wall, still paper, further back.
    col = uPaper;
    if (uOpen > 0.0) {
      vec2 Q = (P - uCamB) / uCamA;
      float sB = sA * sqrt(uCamA.x * uCamA.y);
      vec2 chainB;
      float lineB = drawing(Q, Q, uWallB, sB, 0.0, 0.0, chainB);
      vec3 back = inRect(Q, uWallB) ? uPaper : printed(Q, vec2(0.0), uPaleB, uDeepB, 0.0, 0.0);
      back = mix(back, uLine, lineB);
      float holes = uOpen > 0.995 ? 1.0 : twillDot(dev, uOpen, 2.6);
      col = mix(col, back, holes);
    }
  } else {
    col = printed(P, bendP + chainA, uPaleA, uDeepA, uHome, flood);
  }

  // Patina, fixed to the sheet: a quiet grain, and the faintest broad fading of an old print.
  col *= 1.0 + (hash(floor(p)) - 0.5) * 0.04;
  col *= 0.985 + 0.025 * noise(p * 0.004 + 2.0);
  col = mix(col, uLine, line);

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
  /** The answer's mood, when it has a strong one: the sky turns into its kaleidoscope. */
  mood: Mood | null;
}

export function Tunnel({ ink, pulse, asked, travelling, mood }: TunnelProps) {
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) {
      arrived('sky');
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
      wallB: u('uWallB'), camC: u('uCamC'), camZ: u('uCamZ'), camA: u('uCamA'), camB: u('uCamB'), open: u('uOpen'),
      paleA: u('uPaleA'), deepA: u('uDeepA'), paleB: u('uPaleB'), deepB: u('uDeepB'), home: u('uHome'),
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
      arrived('sky');
    }, () => arrived('sky'));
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

    // The drawing is always the plain box: facade, mouth and panel one to one, every line landing on its own point.
    gl.uniform4fv(U.warpA, [1, 0, 1, 0]);
    gl.uniform4fv(U.warpB, [1, 0, 1, 0]);
    gl.uniform2fv(U.facadeShift, [0, 0]);

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      for (let i = 0; i < 8; i++) {
        if (rips[i * 4 + 3] === 0) continue;
        rips[i * 4 + 2] += dt;
        if (rips[i * 4 + 2] > 2.2) rips[i * 4 + 3] = 0;
      }
      // Where in the hole behind the oracle the camera is (src/lib/hole.ts): the room it is in, and how far through
      // that room's far wall. Home is the oracle's room, at rest: only there is the panel the oracle's live sheet.
      const sv = stageView();
      const cam = camera(step(now), sv);
      const roomA = roomAt(cam.n);
      const roomB = roomAt(cam.n + 1);
      const home = !roomA.moment && cam.t === 0;

      // the panel on its spring: knocked back, it overshoots towards you and settles (at home only: away from it,
      // the plates' frames place the sheet, Hole.tsx)
      depthV += (-210 * depth - 13 * depthV) * dt;
      depth = Math.max(-0.05, Math.min(0.09, depth + depthV * dt));
      const el = panel();
      if (el && home) el.style.transform = Math.abs(depth) < 1e-4 && Math.abs(depthV) < 1e-3 ? '' : `scale(${1 - depth})`;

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
      const win = home ? document.querySelector('.window')?.getBoundingClientRect() : null;
      gl.uniform2f(U.view, w, h);
      gl.uniform1f(U.dpr, dpr);
      gl.uniform1f(U.time, (now - start) / 1000);
      // whole device pixels only: a sub-pixel slide re-blends every dot's edge each frame and the screen shimmers
      gl.uniform2f(U.sky, Math.round(skyX * dpr) / dpr, Math.round(skyY * dpr) / dpr);
      gl.uniform1f(U.chain, chain);
      const st = computeStage(sv.w, sv.h, sv.top);
      gl.uniform4f(U.mouthR, st.mouth[0], st.mouth[1], st.mouth[2], st.mouth[3]);
      gl.uniform4f(U.print, st.print[0], st.print[1], st.print[2], st.print[3]);
      gl.uniform2f(U.cells, st.nx, st.ny);
      // the kaleidoscope turns in slowly and out a little faster; it keeps its kind while it fades
      const m = moodRef.current;
      if (m) kalMode = m === 'bloom' ? 0 : m === 'deep' ? 1 : 2;
      kal += ((m ? 1 : 0) - kal) * (1 - Math.exp(-dt / (m ? 1.4 : 0.6)));
      gl.uniform1f(U.kal, reduced ? (m ? 1 : 0) : kal);
      gl.uniform1f(U.kalMode, kalMode);
      if (win) gl.uniform4f(U.win, win.left, win.top, win.width, win.height);
      else gl.uniform4f(U.win, cam.wallA[0], cam.wallA[1], cam.wallA[2], cam.wallA[3]);
      gl.uniform4f(U.wallB, cam.wallB[0], cam.wallB[1], cam.wallB[2], cam.wallB[3]);
      gl.uniform2f(U.camC, cam.c[0], cam.c[1]);
      gl.uniform2f(U.camZ, cam.z[0], cam.z[1]);
      gl.uniform2f(U.camA, cam.a[0], cam.a[1]);
      gl.uniform2f(U.camB, cam.b[0], cam.b[1]);
      gl.uniform1f(U.open, cam.t > 0 ? opened(cam.t) : 0);
      gl.uniform3f(U.paleA, roomA.pale[0], roomA.pale[1], roomA.pale[2]);
      gl.uniform3f(U.deepA, roomA.deep[0], roomA.deep[1], roomA.deep[2]);
      gl.uniform3f(U.paleB, roomB.pale[0], roomB.pale[1], roomB.pale[2]);
      gl.uniform3f(U.deepB, roomB.deep[0], roomB.deep[1], roomB.deep[2]);
      gl.uniform1f(U.home, roomA.moment ? 0 : 1);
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
      const offHole = listen(reprint);
      const inkTimer = window.setInterval(() => {
        const [r, g, b] = rgb(inkRef.current);
        if (Math.abs(r - curInk[0]) + Math.abs(g - curInk[1]) + Math.abs(b - curInk[2]) > 0.01) {
          curInk[0] = r; curInk[1] = g; curInk[2] = b;
          reprint();
        }
      }, 250);
      return () => {
        cancelAnimationFrame(raf);
        offHole();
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
      const el = panel();
      if (el) el.style.transform = '';
    };
  }, []);

  return <canvas ref={canvasRef} className="print" aria-hidden="true" />;
}
