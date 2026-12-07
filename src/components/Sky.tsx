import { useEffect, useRef } from 'react';
import paletteUrl from '../assets/palette.png';

/**
 * The sky the planet hangs in: made of sand, grain by grain, and alive.
 *
 * It began as the sky of remi.minnebo.ai (the Painted language, see DESIGN.md): a ground of blue, clouds in it,
 * and the colour of every mark a real dab's, from the skies of the eleven painted portraits Remi supplied
 * (src/assets/palette.png, sorted out of them by the portfolio's scripts/build-paintings.mjs). There the marks
 * are round dots of paint. Here they are grains of coarse sand, as in a picture made by pouring coloured sand:
 * sharp-cornered chips, no two alike, fine ones under coarser ones, each with a flat top and flat faces falling
 * away from it, one lit and another in shade. And the sand is shiny: a chip's faces are tilted their own way and
 * never quite at rest, and when one is turned just between the light and whoever looks, it glints. The light is
 * the planet's.
 *
 * What moves:
 *  - The sand drifts slowly round the planet, the coarser grains a little faster than the fine, and lies in
 *    faint ripples that move as wind moves them. The grains glint and go dark again all the time.
 *  - The clouds are heaps of paler sand. They wheel slowly round the planet, the near ones faster, and are lit
 *    on the side that faces it.
 *  - Each voice has a sky. Choosing another pours it in from the planet outwards, the way wet paint spreads into
 *    paper: no circle, its edge no line. Asking sends such a wave out too.
 *  - Every letter typed sends a ring out from the planet, as a stone does in water: the grains it passes light
 *    up and glint, in the voice's colour, and go back. While a question is typed, and while the oracle answers,
 *    everything goes faster and the clouds nearest the planet are stirred apart. The pointer stirs it as well.
 *
 * The planet is of the same sand: a ball of it, in the voice's colour and lit, in bands that wind round it as it
 * turns, with cloud-coloured grains for its land and loose grains scattered just beyond its edge. A page can have
 * a word cut into it (mark): where a letter crosses the planet the planet's grains are left out and the sky
 * shows through, and where a letter goes on past the planet's edge it is set in the planet's palest sand.
 * minnebo.ai has no such word: its planet is whole.
 *
 * And a page can lay glass on the sand (glass): whatever it marks so, the sky paints as a thick pane with rounded
 * edges lying on it. Through the flat of a pane the sand is seen where it is, calmer and in shade enough for
 * words to be read on it; through its rounded edge it is seen bent, from further in, as through the rim of a
 * lens. The edge that faces the planet catches its light, and the pane throws a shadow away from it. Here the
 * question and the answer are written on such panes.
 *
 * WebGL, two programs, as on the portfolio: one keeps a small picture of the window (where it is stirred, how
 * much cloud, how lit, how light the blue), the other lays the grains from it. Without WebGL the page is the
 * sky's flat blue. With reduced motion it is laid once per voice and nothing moves.
 */

const COUNT = 11; // the skies in the palette
const STEPS = 32; // its steps from dark to light, and its dabs at each
const PUFFS = 64;
const WAVES = 3;
const RINGS = 4;
const GLASSES = 4; // the panes of glass it can lay at once
const MOST = 4e6; // the most canvas pixels it paints: sharp on a laptop's screen, without keeping its fans busy

/** A voice's sky: whose painting's dabs, how far their colours are turned (radians), how bright, how strong. */
type Paint = [number, number, number, number];
// No voice's sky is the colour of its planet, so the planet is always the brightest thing in it: the teal one
// hangs in the blue as painted, the blue one in a green sea, the orange one in rust, the pink one in violet, the
// yellow one in a sky with next to no colour at all.
const SKIES: Record<string, Paint> = {
  zen: [0, 0, 1, 1],
  guide: [2, -0.42, 1, 1],
  stoic: [5, 3.0, 0.92, 0.85],
  sufi: [7, 1.05, 0.92, 0.8],
  plain: [9, 0, 1.05, 0.1],
};
/** What a voice looks like: its sky, and the paint of its planet. */
type Look = { sky: Paint; body: Paint };
const rgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const BLUE = 208; // the hue of the palette's own blue, in degrees
/** How far the palette's blue has to be turned to become this colour's hue, in radians. */
const turnTo = (hex: string) => {
  const [r, g, b] = rgb(hex);
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (most === least) return 0;
  const sixth = most === r ? ((g - b) / (most - least) + 6) % 6 : most === g ? 2 + (b - r) / (most - least) : 4 + (r - g) / (most - least);
  const by = ((sixth * 60 - BLUE + 540) % 360) - 180;
  return (by * Math.PI) / 180;
};
// The planet is painted in the sky's blue dabs, turned to the voice's colour, and they are dark as painted: so
// they are made a good deal lighter, the planet being the light.
const lookOf = (voice: string, turn: number, accent: string): Look => {
  const [n, hue, bright, strong] = SKIES[voice] ?? SKIES.zen;
  return { sky: [(n + turn) % COUNT, hue, bright, strong], body: [(n + turn) % COUNT, turnTo(accent), 1.75, 1.15] };
};

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 x) { return (noise(x) + 0.5 * noise(x * 2.1) + 0.25 * noise(x * 4.3)) / 1.75; }
`;

// A wave of new paint: where it began (xy), how far it has got (z), and a number of its own (w). It is no
// circle: it gets further one way than another, in tongues, and its edge is frayed.
const WAVE = `
uniform vec4 uWave[${WAVES}];
uniform float uGrain; // the size of everything
float away(vec2 x, vec4 wave) {
  vec2 from = x - wave.xy;
  float d = length(from);
  float lobes = clamp(fbm(from / max(d, 1.0) * 0.85 + wave.w * 31.0) - 0.5, -0.3, 0.3);
  float tongues = clamp(fbm(x / (150.0 * uGrain) + wave.w * 17.0) - 0.5, -0.32, 0.32);
  float fringe = noise(x / (42.0 * uGrain) - wave.w * 5.0) - 0.5;
  return d * (1.0 + 0.9 * lobes) + (260.0 * tongues + 44.0 * fringe) * uGrain * min(1.0, d / (140.0 * uGrain));
}
float frayed(float got) { return 70.0 * uGrain + 0.08 * max(got, 0.0); }
`;

const FIELD = `
${NOISE}
${WAVE}
uniform sampler2D uWas;
uniform vec2 uSize;   // this picture of the window, px
uniform vec2 uRes;    // the window, CSS px
uniform float uFade;  // how much of the stirring is left after this frame
uniform vec4 uStroke; // the pointer since the last frame: from x, y to x, y
uniform float uBrush; // how wide it stirs; 0 when it is not there
uniform vec4 uPuff[${PUFFS}]; // the clouds: each a heap of puffs, a puff a middle and two radii, CSS px
uniform float uCount;
uniform float uReach; // how far the light is looked for, CSS px
uniform vec2 uPace[${WAVES}]; // each wave: how fast it is going (CSS px a second), and how hard it blows
uniform float uTime;
uniform vec3 uOrb;    // the planet: its middle (CSS px) and its radius
uniform float uAwake; // 0 calm, 1 while a question is typed or answered

float dense(vec2 x) {
  float keep = 1.0;
  for (int i = 0; i < ${PUFFS}; i++) {
    if (float(i) >= uCount) break;
    vec2 d = (x - uPuff[i].xy) / uPuff[i].zw;
    float f = max(0.0, 1.0 - dot(d, d));
    keep *= 1.0 - f * f;
  }
  return 1.0 - keep;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 one = 1.0 / uSize;
  float e = texture2D(uWas, uv).r * 0.6
    + (texture2D(uWas, uv + vec2(one.x, 0.0)).r + texture2D(uWas, uv - vec2(one.x, 0.0)).r
     + texture2D(uWas, uv + vec2(0.0, one.y)).r + texture2D(uWas, uv - vec2(0.0, one.y)).r) * 0.1;
  e = max(0.0, e * uFade - 0.004);
  vec2 x = vec2(uv.x, 1.0 - uv.y) * uRes;
  vec2 along = uStroke.zw - uStroke.xy;
  float t = clamp(dot(x - uStroke.xy, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
  e = max(e, step(0.5, uBrush) * (1.0 - smoothstep(0.0, uBrush, distance(x, uStroke.xy + along * t))));
  // Awake, the planet stirs the sky round it: in patches, in a band a little way off its edge.
  float from = distance(x, uOrb.xy);
  float band = smoothstep(uOrb.z * 0.9, uOrb.z * 1.15, from) * (1.0 - smoothstep(uOrb.z * 1.3, uOrb.z * 2.1, from));
  e = max(e, uAwake * band * smoothstep(0.4, 0.75, fbm(x / (110.0 * uGrain) + vec2(uTime * 0.21, -uTime * 0.16))) * 0.8);
  // Where a wave of new paint has just passed, the clouds are blown apart, and gather again in a few seconds.
  float blown = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 wave = uWave[i];
    if (wave.z < -1e5) continue;
    float lead = wave.z - away(x, wave);
    float deep = frayed(wave.z);
    float gust = smoothstep(0.28, 0.7, fbm(x / (190.0 * uGrain) + wave.w * 23.0));
    float since = max(lead, 0.0) / max(uPace[i].x, 40.0);
    blown = max(blown, smoothstep(-deep, deep * 0.5, lead) * exp(-since / 1.8) * (0.22 + 0.78 * gust) * uPace[i].y);
  }

  // The clouds: their outline pulled about a little, so no two puffs are quite round.
  vec2 pulled = x + (vec2(fbm(x / (90.0 * uGrain) + 3.0), fbm(x / (90.0 * uGrain) + 17.0)) - 0.5) * 34.0 * uGrain;
  float d = dense(pulled) * (0.55 + 0.9 * fbm(vec2(x.x / 64.0 + uTime * 0.02, x.y / 44.0 - uTime * 0.008) / uGrain)) * (1.0 - 0.88 * blown);
  // The light is the planet's: for a cloud close to it, wholly; far off, the sky's own, from above, has its share.
  vec2 planet = (uOrb.xy - x) / max(from, 1.0);
  vec2 light = normalize(mix(vec2(-0.47, -0.88), planet, 0.92 - 0.5 * smoothstep(uOrb.z * 2.0, uOrb.z * 5.5, from)));
  float over = (dense(pulled + light * uReach * 0.46) + dense(pulled + light * uReach * 1.12) + dense(pulled + light * uReach * 1.94)) / 3.0;
  float under = (dense(pulled - light * uReach * 0.5) + dense(pulled - light * uReach * 1.1)) / 2.0;
  float near = exp(-max(from - uOrb.z, 0.0) / (uOrb.z * 0.9));
  float lit = 0.98 - 0.42 * pow(over, 1.1) - 0.58 * pow(1.0 - under, 1.2) + (fbm(x / (vec2(30.0, 24.0) * uGrain)) - 0.5) * 0.42 + 0.2 * near;
  // The blue itself is lighter in some stretches and darker in others, and lightest round the planet.
  float tone = 0.4 + (fbm(x / (230.0 * uGrain) + 9.0) - 0.5) * 1.4 + 0.34 * near;
  gl_FragColor = vec4(e, min(1.0, d * 2.2), smoothstep(0.08, 0.94, lit), clamp(tone, 0.0, 1.0));
}`;

const PAINT = `
${NOISE}
${WAVE}
uniform sampler2D uField;   // the small picture of the window
uniform sampler2D uPalette; // every sky, as paint
uniform vec2 uRes;
uniform float uScale;       // canvas px to a CSS px
uniform float uTime;
uniform float uDot;         // the measure of the sand: how far apart its coarsest grains are, CSS px
uniform float uWheel;       // how far the sand has drifted round the planet, in radians
uniform vec4 uNow;          // the sky it is: whose dabs, how far turned, how bright, how strong
uniform vec4 uNext[${WAVES}]; // the sky each wave of new paint brings
uniform vec3 uOrb;
uniform vec3 uAccent;       // the voice's colour
uniform vec4 uWords;        // the box small words stand in: left, top, right, bottom
uniform sampler2D uMark;    // the word, as its letters (red), its dot (green) and the ring round the dot (blue)
uniform vec4 uMarkBox;      // where the word stands: left, top, width, height; no width, no word
uniform float uPlanet;      // 1 where the planet is painted here
uniform float uSpin;        // how far the planet has turned
uniform vec4 uBodyNow;      // the planet's paint, as uNow is the sky's
uniform vec4 uBodyNext[${WAVES}];
uniform float uRinging;     // 1 while a ring is out
uniform float uRing[${RINGS}];  // the rings a typed letter sends out: how many seconds ago each was sent; under 0, none
uniform vec4 uGlass[${GLASSES}];   // each pane of glass lying on the sand: left, top, width, height (CSS px); no width, none
uniform vec4 uGlassIs[${GLASSES}]; // its corners' radius (CSS px), and how far it has formed (0 to 1)


const float COUNT = ${COUNT}.0;
const float STEPS = ${STEPS}.0;

// Paint from a sky: sky (0) or cloud (1), how light its surroundings (0 to 1), and which of the dabs found in
// such surroundings, from the darkest (just above 0) to the lightest (1).
vec3 dab(float painting, float cloud, float light, float which) {
  float x = (cloud * STEPS + 0.5 + clamp(light, 0.0, 1.0) * (STEPS - 1.0)) / (STEPS * 2.0);
  float y = (mod(painting, COUNT) * STEPS + floor(which * (STEPS - 0.001)) + 0.5) / (STEPS * COUNT);
  return texture2D(uPalette, vec2(x, y)).rgb;
}
vec3 turnHue(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float co = cos(a);
  return c * co + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - co);
}
// A dab as a sky has it: its own painting's, part of the way (w) to the next one's, its colour turned.
vec3 paintOf(vec4 sky, float w, float cloud, float light, float which) {
  vec3 c = mix(dab(sky.x, cloud, light, which), dab(sky.x + 1.0, cloud, light, which), w);
  // Only its blue is turned: what is warm in a sky (cloud, a speck of rust) stays as it was painted.
  c = turnHue(c, sky.y * smoothstep(-0.02, 0.14, c.b - c.r));
  return clamp(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, sky.w) * sky.z, 0.0, 1.0);
}

vec2 turn(vec2 v, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}
// Four numbers of its own for a grain.
vec4 hash4(vec2 p) {
  vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
vec4 look(vec2 at) { return texture2D(uField, vec2(at.x / uRes.x, 1.0 - at.y / uRes.y)); }

// The waves of new paint here: how far past this point each one's edge is, in the depth of that edge.
float passing[${WAVES}];
// What a grain shows: the sky as it is, and over it the sky of every wave that has got to it, in the order they
// were sent. Each grain has its own moment for every wave: a few turn early, ahead of the edge, a few hold out.
vec3 shown(float own, float w, float cloud, float light, float which) {
  vec3 c = paintOf(uNow, w, cloud, light, which);
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWave[i].z < -1e5) continue;
    float moment = fract(own * (1.0 + 6.3 * float(i)) + 0.31 * float(i));
    float t = smoothstep(0.0, 1.0, passing[i] + (moment - 0.5) * 1.4);
    if (t > 0.0) c = mix(c, paintOf(uNext[i], w, cloud, light + 0.3 * 4.0 * t * (1.0 - t) * (1.0 - cloud), which), t);
  }
  return c;
}

// The word at a point: its letters, its dot, and the ring round the dot.
vec3 mark(vec2 at) {
  vec2 uv = (at - uMarkBox.xy) / max(uMarkBox.zw, vec2(1.0));
  if (uMarkBox.z < 1.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
  vec3 m = texture2D(uMark, uv).rgb;
  return vec3(m.r, m.g, m.b * (1.0 - step(0.5, m.g)));
}
// How much a point is in the rows the word stands in (0 above and below them, 1 in them).
float rows(float y) {
  float v = (y - uMarkBox.y) / max(uMarkBox.w, 1.0);
  return step(1.0, uMarkBox.z) * smoothstep(-0.12, 0.1, v) * (1.0 - smoothstep(0.9, 1.12, v));
}
// A dab of the planet, as shown() is of the sky: its paint as it is, and that of every wave that has got to it.
vec3 bodied(float own, float cloud, float light, float which) {
  vec3 c = paintOf(uBodyNow, 0.0, cloud, light, which);
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWave[i].z < -1e5) continue;
    float moment = fract(own * (1.0 + 6.3 * float(i)) + 0.31 * float(i));
    float t = smoothstep(0.0, 1.0, passing[i] + (moment - 0.5) * 1.4);
    if (t > 0.0) c = mix(c, paintOf(uBodyNext[i], 0.0, cloud, light, which), t);
  }
  return c;
}
// The planet's paint at a point of its disc (q: 0 at its middle, 1 at its edge), for a grain with numbers of its
// own. It is a ball, lit from the upper left; bands wind round it, and it turns. Its seas are the sky's blue dabs
// turned to the voice's colour, its land the dabs of cloud. A letter of the word that stands beyond its edge is
// painted in its lightest paint, the dabs of cloud, as words on the sky are cream. Across the rows the word stands
// in, the planet has one plain belt of its colour, lighter than the rest, so the letters cut into it can be read.
// The word's dot is the voice's colour itself, in a ring of the lightest paint.
vec3 planet(vec2 q, vec4 own, vec3 m) {
  float d2 = dot(q, q);
  vec2 on = d2 > 1.0 ? q / sqrt(d2) : q;
  vec3 n = vec3(on, sqrt(max(1.0 - dot(on, on), 0.0)));
  float lam = max(dot(n, vec3(-0.46, -0.58, 0.67)), 0.0);
  vec2 s = vec2((atan(n.x, n.z + 0.0001) + uSpin) * 1.15, asin(clamp(n.y, -1.0, 1.0)) * 2.3);
  float warp = fbm(s * 1.4 + 5.0);
  float band = fbm(vec2(s.x * 0.9 + 1.5 * warp, s.y * 1.6 + 0.9 * warp) + 20.0);
  float beyond = max(step(1.0, d2), step(0.5, m.b));
  float belt = rows(uOrb.y + q.y * uOrb.z);
  float land = max(beyond, step(fract(own.w * 31.7), smoothstep(0.45, 0.67, band) * (1.0 - 0.92 * belt)));
  float pick = fract(own.x * 91.7);
  float l = clamp(0.26 + 0.86 * lam + (own.z - 0.5) * 0.3, 0.0, 1.0);
  l = max(l, belt * (0.72 + (own.z - 0.5) * 0.2));
  l = mix(l, 0.88 + (own.z - 0.5) * 0.2, beyond);
  float mine = fract(own.z * 43.7);
  vec3 c = mix(bodied(mine, 0.0, l, 0.14 + 0.5 * pick), bodied(mine, 1.0, l * 0.9 + 0.1, 0.3 + 0.7 * pick), land);
  return mix(c, uAccent * (0.8 + 0.3 * pick), step(0.5, m.g));
}

// How lit a grain is by the rings going out from the planet. A ring is not quite round (how far out of round,
// this way from the planet, is worked out once for the point being painted), and fades as it goes.
float ringed;
float rings(vec2 at) {
  if (uRinging < 0.5) return 0.0;
  float d = distance(at, uOrb.xy) * ringed;
  float lit = 0.0;
  for (int i = 0; i < ${RINGS}; i++) {
    if (uRing[i] < 0.0) continue;
    float off = (d - uOrb.z * 0.96 - uRing[i] * 430.0 * uGrain) / (15.0 * uGrain + 9.0 * uRing[i] * uGrain);
    lit += exp(-off * off) * exp(-uRing[i] / 0.85);
  }
  return min(lit, 1.0);
}

// How much of a pane's flat lies over the point being painted (0 none, 1 all of it).
float glassy;

// The page at a point.
//
// It is made of sand: coarse grains of it, every one its own colour, lying on finer sand. The grains are laid in
// three goes one over the other, fine ones first, then coarser, and of the coarsest not every place holds one.
// Each go is a lattice, turned so no two line up, and each place of a lattice holds one grain, which may reach
// past its own place: so a point looks at the four places round it, and the grain that lies on top there is the
// one it shows. A grain is a chip of stone, not a pebble: four or five straight sides and sharp corners, no two
// chips the same, some of them splinters, and a top cut in three flat faces. Each face is lit by how it is
// turned to the light, and when it is turned just so, it glints. The light is the planet's.
vec3 sky(vec2 px, float edge) {
  vec4 here = look(px);
  float clear = 1.0 - 0.85 * here.r; // where it is stirred, the clouds part
  // The weather: in some stretches the sky is its own painting's, in others the next one's.
  float w = clamp(smoothstep(0.32, 0.68, fbm(px / uRes.y * 1.3 + vec2(uTime * 0.011, uTime * 0.008) + 40.0)) * 0.85 + 0.6 * here.r, 0.0, 1.0);
  // What the grains lie on: sand too fine to tell one grain from the next, a little darker than they are.
  float fine = hash(floor(px / (uDot * 0.21)));
  vec3 col = mix(shown(0.5, w, 0.0, here.a, 0.3), shown(0.5, w, 1.0, here.b, 0.0), smoothstep(0.5, 1.0, here.g * clear) * 0.85) * (0.7 + 0.34 * fine);
  vec2 rel = px - uOrb.xy;
  float dist = length(rel);
  float off = dist / uOrb.z;
  // Under the grains, the plain shapes of the planet and of the word cut into it: where a letter crosses the
  // planet it is left out, and beyond the planet it stands in the planet's sand.
  vec3 word = vec3(0.0);
  if (uPlanet > 0.5) {
    float within = 1.0 - smoothstep(1.0 - 1.5 / uOrb.z, 1.0 + 1.5 / uOrb.z, off);
    word = mark(px);
    // (Where a letter is cut out, the sky seen through it is in shade.)
    col *= 1.0 - 0.42 * within * word.r;
    float body = max(within + word.r - 2.0 * within * word.r, max(word.g, word.b));
    if (body > 0.001) col = mix(col, planet(rel / uOrb.z, vec4(0.5), word) * (0.72 + 0.26 * fine), body);
  }
  ringed = uRinging < 0.5 ? 1.0 : 1.0 + 0.16 * (fbm(rel / max(dist, 1.0) * 1.7 + 11.0) - 0.5);

  // The light: the planet's, low over the sand. (The planet itself is lit from the upper left, as a ball.)
  float ball = uPlanet * (1.0 - smoothstep(0.92, 1.12, off));
  vec3 lamp = normalize(vec3(mix(-rel / max(dist, 1.0) * 0.8, vec2(-0.46, -0.58), ball), 0.62));
  vec3 halfway = normalize(lamp + vec3(0.0, 0.0, 1.0));

  // The sand lies in ripples, as wind leaves it: round the planet, none of them quite a ring, and slowly moving.
  float sway = sin(dot(px, vec2(0.0062, 0.0101)) / uGrain + uTime * 0.13) + sin(dot(px, vec2(-0.0113, 0.0047)) / uGrain - uTime * 0.097 + 1.7);
  float ripple = cos(dist / (5.2 * uGrain) + 3.3 * sway - uTime * 0.16) * smoothstep(1.06, 1.5, off) * (1.0 - 0.7 * smoothstep(0.3, 0.8, here.g))
    * smoothstep(0.25, 0.7, noise(px / (150.0 * uGrain) + vec2(7.0, uTime * 0.02)));
  col *= 1.0 - 0.07 * ripple;

  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float coarse = l == 0 ? 0.5 : l == 1 ? 0.78 : 1.15;
    float cell = uDot * coarse;
    float often = l == 0 ? 1.0 : l == 1 ? 0.8 : 0.55;
    // The whole go drifts slowly round the planet, the coarser grains a little faster: the sand is never still.
    float a = 0.35 + fl * 0.77 + uWheel * (0.55 + 0.35 * fl);
    vec2 shift = vec2(fl * 13.7, fl * 7.3);
    vec2 q = turn(rel, a) / cell + shift;
    vec2 base = floor(q - 0.5);
    float best = 0.0;
    float cover = 0.0;
    float reach = 0.0;
    vec2 middle = vec2(0.0);
    vec2 across = vec2(0.0);
    vec4 own = vec4(0.0);
    for (int k = 0; k < 4; k++) {
      vec2 id = base + vec2(mod(float(k), 2.0), floor(float(k) * 0.5));
      vec4 o = hash4(id + fl * 57.0);
      float size = mix(0.55, 1.0, o.x) * step(fract(o.w * 57.3), often);
      if (size < 0.05) continue;
      vec2 c = id + 0.5 + (o.yz - 0.5) * 0.4;
      vec2 v = (q - c) / (0.7 * size);
      // (No chip reaches further from its middle than this: most of the four places are out of reach.)
      if (dot(v, v) > 1.5) continue;
      // Some are splinters: narrower one way than the other.
      vec2 e = (o.xy - 0.5) * 1.6;
      float thin = fract(o.z * 29.3);
      v += e * dot(v, e) * 1.2 * thin * thin * thin;
      // Its sides are straight and its corners sharp: four sides at uneven angles (80, 100, 84 and 96 degrees
      // on from one another), each as near the middle as it happens to be, and of some the corner between the
      // first two is knocked off.
      vec2 n = o.zw - 0.5 + 0.0007;
      vec2 n5 = vec2(n.x * 0.766 - n.y * 0.6428, n.x * 0.6428 + n.y * 0.766);
      float d = dot(v, n) * (1.3 + 0.62 * fract(o.x * 13.1));
      n = vec2(n.x * 0.1736 - n.y * 0.9848, n.x * 0.9848 + n.y * 0.1736);
      d = max(d, dot(v, n) * (1.3 + 0.62 * fract(o.y * 17.3)));
      n = vec2(-n.x * 0.1736 - n.y * 0.9848, n.x * 0.9848 - n.y * 0.1736);
      d = max(d, dot(v, n) * (1.3 + 0.62 * fract(o.z * 19.7)));
      n = vec2(n.x * 0.1045 - n.y * 0.9945, n.x * 0.9945 + n.y * 0.1045);
      d = max(d, dot(v, n) * (1.3 + 0.62 * fract(o.w * 23.9)));
      d = max(d, dot(v, n5) * (0.8 + 1.4 * fract(o.w * 47.1))) * inversesqrt(dot(n, n));
      float soft = edge / (0.4 * size * cell);
      float al = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, d);
      float score = al > 0.5 ? 1.0 + fract(o.y * 71.3) : al;
      if (score > best) {
        best = score;
        cover = al;
        reach = d;
        middle = c;
        across = v;
        own = o;
      }
    }
    if (cover < 0.004) continue;
    middle = uOrb.xy + turn((middle - shift) * cell, -a);
    // Its top is flat, and three flat faces fall away from it to its sides, each leaning its own way: so a chip
    // shows one face lit and another in shade, with a straight line between them.
    vec2 from = across - (own.wy - 0.5) * 0.5;
    vec2 t1 = normalize(own.yx - 0.5 + 0.0007);
    vec2 t2 = vec2(-t1.x * 0.5 - t1.y * 0.866, t1.x * 0.866 - t1.y * 0.5);
    vec2 t3 = -(t1 + t2);
    float h1 = dot(from, t1);
    float h2 = dot(from, t2);
    float h3 = dot(from, t3);
    vec2 lean = turn(h1 > h2 ? (h1 > h3 ? t1 : t3) : (h2 > h3 ? t2 : t3), -a) * (0.45 + 0.6 * fract(own.z * 37.1))
      * step(0.12 + 0.2 * fract(own.x * 53.9), max(h1, max(h2, h3)));

    vec4 f = look(middle);
    float cloud = step(own.w, pow(f.g * (1.0 - 0.85 * f.r), 1.15));
    // Sand is a mix of grains, but not an even one: which dab a grain is goes in patches as well as grain by grain.
    float load = noise(middle / (uDot * 12.0) + fl * 13.7 + uTime * 0.012);
    float pick = clamp(load * 1.2 - 0.1 + (fract(own.x * 91.7) - 0.5) * 0.9, 0.0, 1.0);
    // Which dab: of a cloud, any; of the sky, most are of the darker, and some are clear grains, of the lighter.
    float mine = fract(own.z * 43.7);
    float pale = step(fract(own.w * 31.9), 0.26 + 0.1 * fl);
    float which = mix(mix(0.06 + 0.5 * pick, 0.5 + 0.46 * pick, pale), 0.04 + 0.96 * pick, cloud);
    // The face of the grain: tilted its own way, and never quite at rest; where the sky is stirred, less so.
    vec3 face = normalize(vec3((own.xy - 0.5) * 0.7 + lean + (0.22 + 0.5 * f.r) * vec2(sin(uTime * (0.5 + own.z) + own.w * 40.0), cos(uTime * (0.4 + own.x) + own.y * 31.0)), 1.0));
    float ring = rings(middle) * step(fract(own.w * 23.9), 0.7);
    float light = mix(f.a + (own.z - 0.5) * 0.22, f.b + (own.z - 0.5) * 0.2, cloud) + (dot(face, lamp) - 0.56) * 0.5 - 0.06 * ripple + 0.45 * ring;
    vec3 c = shown(mine, clamp(w + (mine - 0.5) * 0.25, 0.0, 1.0), cloud, light, mix(which, 1.0, 0.7 * ring));
    c = mix(c, c * 0.55 + uAccent * 0.75, 0.55 * ring * (1.0 - cloud));
    // Close to the planet a grain catches a little of the voice's colour.
    float near = exp(-max(distance(middle, uOrb.xy) - uOrb.z, 0.0) / (uOrb.z * 0.7));
    c += uAccent * near * (0.05 + 0.1 * cloud) * (0.5 + own.x);
    // A grain of the planet, or of the word. A few loose ones lie just beyond the planet's edge.
    float solid = 0.0;
    if (uPlanet > 0.5) {
      vec2 on = (middle - uOrb.xy) / uOrb.z;
      float d = length(on);
      vec3 m = mark(middle);
      float inside = step(d + (own.y - 0.5) * 0.045, 1.0);
      float letter = step(0.5, m.r);
      // (No loose ones in the rows of the word: they would blur its letters.)
      float loose = (1.0 - inside) * (1.0 - letter) * step(0.5, fl) * (1.0 - rows(middle.y)) * step(fract(own.w * 77.1), 0.5 * (1.0 - smoothstep(1.0, 1.13, d)));
      solid = max(max(abs(inside - letter), step(0.5, max(m.g, m.b))), loose);
      if (solid > 0.5) c = planet(on, own, m) * (1.0 + (dot(face, lamp) - 0.56) * 0.62) + uAccent * 0.1 * ring;
      else c *= 1.0 - 0.42 * inside * letter;
      // No grain lies across the outline of a letter: the word is cut clean, as sand is poured through a stencil.
      vec3 other = abs(smoothstep(0.3, 0.7, word) - step(0.5, m));
      cover *= 1.0 - max(other.r, max(other.g, other.b));
    }
    // A face glints when it is turned just between the light and whoever looks: the clear grains most. A ring going out
    // sets them glinting as it passes.
    float clearness = fract(own.x * 13.7);
    // (Under glass the sand is calmer: it hardly glints, and its coarse grains stand out less.)
    float glint = pow(max(dot(face, halfway), 0.0), 48.0) * (0.45 + 1.9 * clearness * clearness + 1.2 * ring) * (1.0 - 0.55 * glassy);
    c += (vec3(1.0, 0.97, 0.9) * 0.6 + c * 0.6) * glint;
    // A warm speck in the blue is a small one.
    cover *= 1.0 - (1.0 - cloud) * (1.0 - solid) * step(c.b, c.r + 0.03) * smoothstep(0.5, 0.62, reach);
    col = mix(col, c, cover * mix(0.94, 0.98, max(cloud, solid)) * (1.0 - 0.16 * glassy));
  }
  return col;
}

// A pane of glass at a point: how far the point is from the pane's edge (under 0, inside it), and which way is
// out of it there. A pane is a box with round corners.
float pane(vec2 at, vec4 box, float r, out vec2 n) {
  vec2 mid = box.zw * 0.5;
  vec2 p = at - box.xy - mid;
  vec2 q = abs(p) - mid + r;
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  n = (q.x > 0.0 && q.y > 0.0) ? normalize(q) * s : (q.x > q.y ? vec2(s.x, 0.0) : vec2(0.0, s.y));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 px = gl_FragCoord.xy / uScale;
  px.y = uRes.y - px.y;
  // Glass. A pane lies on the sand as a thick slab with rounded edges. Through its flat the sand is seen where
  // it is; through its rounded edge it is seen squeezed together, with what lies just outside the pane drawn in
  // under its rim, the more so the nearer the edge: bent, as through the rim of a lens. Beside a pane, away from
  // the planet, lies its shadow.
  vec2 seen = px;       // where the sand shown at this point lies
  vec2 lit = normalize(uOrb.xy - px + 0.001); // which way the planet is from here
  float under = 0.0;    // how much glass is over this point
  float flat_ = 0.0;    // 0 at a pane's edge, 1 where it is flat
  float inner = 0.0;    // how far in from the edge, CSS px
  vec2 outward = vec2(0.0);
  float shadow = 0.0;
  for (int i = 0; i < ${GLASSES}; i++) {
    vec4 box = uGlass[i];
    if (box.z < 1.0) continue;
    float r = uGlassIs[i].x;
    float formed = uGlassIs[i].y;
    vec2 n;
    float d = pane(px, box, r, n);
    if (d < 0.0) {
      float bevel = clamp(r * 0.62, 6.0, 16.0);
      float t = clamp(-d / bevel, 0.0, 1.0);
      seen = px + n * (1.0 - t) * (1.0 - t) * bevel * 1.5 * formed;
      under = formed;
      flat_ = t;
      inner = -d;
      outward = n;
    } else {
      shadow = max(shadow, formed * exp(-d / 15.0) * (0.25 + 0.75 * max(dot(n, -lit), 0.0)));
    }
  }
  glassy = under * smoothstep(0.0, 1.0, flat_);
  for (int i = 0; i < ${WAVES}; i++) passing[i] = uWave[i].z < -1e5 ? -1e6 : (uWave[i].z - away(seen, uWave[i])) / frayed(uWave[i].z);
  vec3 col = sky(seen, 0.75 / uScale);
  // Round the small words, and only there, it is in shade, so they can be read.
  vec2 away_ = max(max(uWords.xy - px, px - uWords.zw), 0.0);
  col *= mix(0.56, 1.0, smoothstep(0.0, 1.0, length(away_) / (uDot * 20.0)));
  col *= 1.0 - 0.5 * shadow * (1.0 - under);
  if (under > 0.0) {
    // The glass is clear where what lies under it is dark, as the sand of the sky is, and smoked where it is
    // light: a cloud may pass under a pane, or the planet's edge lie under it, and the words on it can still be
    // read. It is smoked by what lies there (a cloud, the planet), not grain by grain, so a cloud under glass is
    // still a heap of grains; only a grain that would still be too light is held back by itself. And the glass
    // has a faint bloom of its own, as glass has.
    float body = under * smoothstep(0.0, 0.8, flat_);
    vec4 there = look(seen);
    float pale = max(smoothstep(0.12, 0.7, there.g * (1.0 - 0.85 * there.r)), uPlanet * (1.0 - smoothstep(0.96, 1.1, distance(seen, uOrb.xy) / uOrb.z)));
    col *= mix(1.0, mix(0.94, 0.42, pale), body);
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float held = lum < 0.28 ? lum : 0.28 + 0.14 * (1.0 - exp(-(lum - 0.28) / 0.14));
    col *= mix(1.0, held / max(lum, 0.001), body);
    col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.0 + 0.3 * body);
    col += vec3(0.62, 0.78, 1.0) * 0.03 * body;
    // Its edge catches the planet's light where it faces the planet, and lets a little of it out again on the
    // far side, just inside the edge.
    float face = max(dot(outward, lit), 0.0);
    float back = max(dot(outward, -lit), 0.0);
    float line = 1.0 - smoothstep(0.0, 1.7, inner);
    float rise = (1.0 - flat_) * (1.0 - flat_);
    vec3 glow = mix(vec3(1.0, 0.96, 0.88), uAccent, 0.4);
    float through = (inner - 4.5) / 2.6;
    col += glow * under * (line * (0.1 + 0.8 * face * face) + rise * 0.17 * face + exp(-through * through) * 0.1 * back);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// ---- The clouds: heaps of puffs, each on its own round of the planet ------------------------------------------
type Cloud = { far: number; w: number; h: number; at: number; tilt: number; seed: number };
const seeded = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// How far out (in planet radii), how wide and how high (in the sky's own measure), where on its round it starts.
const CLOUDS: Cloud[] = Array.from({ length: 16 }, (_, k) => {
  const r = seeded(k * 7 + 3);
  const h = 0.085 + 0.15 * r() * (0.55 + 0.45 * Math.min(1, k / 8));
  return { far: 1.22 + 0.25 * k + 0.1 * r(), w: h * (2.4 + 1.6 * r()), h, at: k * 2.399 + r() * 0.8, tilt: (r() - 0.5) * 0.08, seed: k * 13 + 5 };
});
function heap(c: Cloud) {
  const r = seeded(c.seed);
  const n = Math.max(3, Math.round((c.w / c.h) * 0.95));
  const line = (u: number) => c.tilt * (u - 0.5) * c.w;
  const puffs: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const env = Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * u)), 0.9);
    const ry = c.h * (0.2 + 0.8 * env * (0.42 + 0.58 * r()));
    const rx = ry * (1.25 + 0.7 * r());
    const x = (u - 0.5) * c.w + (r() - 0.5) * (c.w / n) * 0.6;
    puffs.push([x, line(u) - ry * 0.8, rx, ry]);
    if (r() < 0.45) {
      const s = ry * (0.34 + 0.3 * r());
      puffs.push([x + (r() - 0.5) * rx * 1.5, line(u) - ry * 1.42, s * 1.45, s]);
    }
  }
  puffs.push([-c.w * 0.6, line(-0.1) - c.h * 0.1, c.w * 0.2, c.h * 0.1]);
  puffs.push([c.w * 0.6, line(1.1) - c.h * 0.12, c.w * 0.22, c.h * 0.11]);
  return puffs;
}
const HEAPS = CLOUDS.map((cloud) => ({ cloud, puffs: heap(cloud) }));

type Props = {
  /** The voice the oracle answers in: its sky. */
  voice: string;
  /** That voice's colour. */
  accent: string;
  /** Goes up with every keystroke. */
  pulse: number;
  /** The oracle is thinking or answering. */
  excited: boolean;
  /** Goes up with every question asked. */
  asked: number;
  /** What hangs in the sky and lights it: a selector for its box. Here, the planet. */
  subject?: string;
  /** How much of that box's width its disc takes. The planet's takes nine tenths. */
  disc?: number;
  /** Small words that stand on the sky: a selector for their box, which is put in shade. Here, the voices. */
  words?: string;
  /** Whether the subject is painted here, as a planet. (If not, the page shows something of its own there.) */
  planet?: boolean;
  /** The word cut into the planet: a selector for the heading whose letters it is. Here, the wordmark. */
  mark?: string;
  /** What is made of glass: a selector for the boxes the sky lays panes under, up to four. Here, the field and the answer. */
  glass?: string;
};

export function Sky({ voice, accent, pulse, excited, asked, subject = '.planet-canvas', disc = 0.9, words: small = '.tones', planet = true, mark = '.wordmark', glass = '.glass' }: Props) {
  const surface = useRef<HTMLCanvasElement>(null);
  const live = useRef({ voice, accent, excited, asked, subject, disc, small, planet, mark, glass });
  const act = useRef<{ paint: (to: Look) => void; bump: () => void } | null>(null);
  live.current = { voice, accent, excited, asked, subject, disc, small, planet, mark, glass };

  useEffect(() => act.current?.paint(lookOf(voice, asked, accent)), [voice, asked, accent]);
  useEffect(() => act.current?.bump(), [pulse]);

  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = el.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return;

    const sharp = (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) > 0;
    const build = (frag: string) => {
      const program = gl.createProgram()!;
      for (const [type, src] of [
        [gl.VERTEX_SHADER, VERT],
        [gl.FRAGMENT_SHADER, `precision ${sharp ? 'highp' : 'mediump'} float;\n${frag}`],
      ] as const) {
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
        gl.attachShader(program, sh);
      }
      gl.bindAttribLocation(program, 0, 'p');
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
      const at = new Map<string, WebGLUniformLocation | null>();
      return { program, u: (name: string) => at.get(name) ?? (at.set(name, gl.getUniformLocation(program, name)), at.get(name)!) };
    };
    let field: ReturnType<typeof build>;
    let paint: ReturnType<typeof build>;
    try {
      field = build(FIELD);
      paint = build(PAINT);
    } catch (err) {
      // It cannot be painted here: the page keeps its flat blue.
      console.warn('sky: left flat,', err);
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Unit 0: the palette. Unit 1: the small picture of the window (two of them, taking turns).
    const texture = (unit: number) => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return t;
    };
    texture(0);
    const written = texture(2);
    const small = [0, 1].map(() => {
      const tex = texture(1);
      const frame = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, frame };
    });

    // ---- The window ------------------------------------------------------------------------------------------
    let w = 1;
    let h = 1;
    let sw = 1;
    let sh = 1;
    let measure = 600; // the sky's own measure: what a painting's width would be here
    let dot = 6;
    let quality = 1; // lowered if this machine cannot keep up
    let was = 0;
    const place = () => {
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST / (w * h))) * quality;
      el.width = Math.round(w * scale);
      el.height = Math.round(h * scale);
      measure = Math.max(380, Math.min(880, h * 0.82, w * 1.15));
      dot = Math.max(4, Math.min(10, measure * 0.0092));
      sw = Math.ceil(w / 4);
      sh = Math.ceil(h / 4);
      gl.activeTexture(gl.TEXTURE1);
      for (const s of small) {
        gl.bindTexture(gl.TEXTURE_2D, s.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
    };
    // Where the planet is, and the small words under it: read off the page, so the two cannot disagree.
    const orb = [0, 0, 100];
    let words = [-1e4, -1e4, -1e4, -1e4];
    const find = () => {
      const planet = document.querySelector(live.current.subject)?.getBoundingClientRect();
      if (planet && planet.width) orb.splice(0, 3, planet.left + planet.width / 2, planet.top + planet.height / 2, (planet.width / 2) * live.current.disc);
      else orb.splice(0, 3, w / 2, h * 0.42, Math.min(w, h) * 0.24);
      const tones = document.querySelector(live.current.small)?.getBoundingClientRect();
      words = tones && tones.width ? [tones.left, tones.top, tones.right, tones.bottom] : [-1e4, -1e4, -1e4, -1e4];
      const heading = marked ? document.querySelector(live.current.mark)?.getBoundingClientRect() : null;
      markBox = heading && heading.width ? [heading.left, heading.top, heading.width, heading.height] : [0, 0, 0, 0];
      // The panes of glass: where each box is now, how round its corners, and how long it has been there. A
      // pane forms in half a second or so, where nothing is asked to keep still.
      panes.fill(0);
      paneIs.fill(0);
      const at = performance.now();
      let n = 0;
      for (const box of document.querySelectorAll<HTMLElement>(live.current.glass)) {
        if (n === GLASSES) break;
        const is = box.getBoundingClientRect();
        if (is.width < 2 || is.height < 2 || is.bottom < 0 || is.top > h) continue;
        let known = laid.get(box);
        if (!known || known.wide !== is.width) {
          known = { since: known?.since ?? at, wide: is.width, round: parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0 };
          laid.set(box, known);
        }
        const age = calm ? 1 : Math.min(1, (at - known.since) / 550);
        panes.set([is.left, is.top, is.width, is.height], n * 4);
        paneIs.set([Math.min(known.round, is.width / 2, is.height / 2), 1 - (1 - age) ** 3, 0, 0], n * 4);
        n++;
      }
    };
    const panes = new Float32Array(GLASSES * 4);
    const paneIs = new Float32Array(GLASSES * 4);
    const laid = new WeakMap<Element, { since: number; wide: number; round: number }>();

    // ---- What it is doing --------------------------------------------------------------------------------------
    let now = lookOf(live.current.voice, live.current.asked, live.current.accent); // what it looks like now
    let waves: { x: number; y: number; age: number; long: number; far: number; seed: number; to: Look }[] = [];
    let spin = 0; // how far the planet has turned
    let energy = 0;
    let rings: number[] = []; // how long ago each was sent, in seconds
    let flow = 0; // the time the clouds wheel by: it runs faster while the sky is awake
    let stroke: number[] | null = null;
    let pointer = { x: 0, y: 0, at: -1e9 };
    const tint = rgb(live.current.accent);
    const same = (a: Look, b: Look) => a.sky.every((v, i) => v === b.sky[i]) && a.body.every((v, i) => v === b.body[i]);
    const send = (to: Look) => {
      const latest = waves.length ? waves[waves.length - 1].to : now;
      if (same(latest, to)) return;
      if (calm || !painted) {
        now = to;
        waves = [];
        if (painted) draw(0, 0);
        return;
      }
      // Three out already: the last one brings this sky instead.
      if (waves.length >= WAVES) return void (waves[waves.length - 1].to = to);
      find();
      const grain = measure / 672;
      const corner = Math.max(Math.hypot(orb[0], orb[1]), Math.hypot(w - orb[0], orb[1]), Math.hypot(orb[0], h - orb[1]), Math.hypot(w - orb[0], h - orb[1]));
      const far = (1.27 * corner + 205 * grain) / 0.87;
      waves.push({ x: orb[0], y: orb[1], age: 0, far, long: 2.6 + far / (560 * Math.max(0.6, grain)), seed: Math.random(), to });
    };
    // It sets off quickly, from the planet's middle (from under its edge, if the planet is not painted here), and
    // slows, but never quite stops.
    const reached = (wave: (typeof waves)[number]) => {
      const u = Math.min(1, wave.age / wave.long);
      const start = live.current.planet ? 0 : orb[2] * 0.6;
      return start + (wave.far - start) * (0.5 * u + 0.5 * (1 - Math.pow(1 - u, 3)));
    };
    // The word. Its letters are drawn once, each where the page's own heading has it, into a small picture of the
    // heading's box; the painting is told every frame where that box is.
    const ink = document.createElement('canvas');
    let marked = false;
    const write = () => {
      const heading = live.current.planet ? document.querySelector<HTMLElement>(live.current.mark) : null;
      const box = heading?.getBoundingClientRect();
      const ctx = ink.getContext('2d');
      marked = false;
      if (!heading || !box || box.width < 2 || !ctx) return document.documentElement.classList.remove('is-marked');
      // (The box may be shown a little smaller or larger than it is laid out, while the page opens: the letters
      // are drawn as laid out.)
      const [wide, high] = [heading.offsetWidth, heading.offsetHeight];
      const shown = box.width / wide;
      const k = Math.min(2, 1400 / wide);
      ink.width = Math.ceil(wide * k);
      ink.height = Math.ceil(high * k);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, wide, high);
      ctx.globalCompositeOperation = 'lighter';
      const letters = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = letters.nextNode(); node; node = letters.nextNode()) {
        const style = getComputedStyle(node.parentElement!);
        // (A canvas takes a face's width by name only.)
        const wide = parseFloat(style.fontStretch) || 100;
        const width = wide >= 150 ? 'extra-expanded' : wide >= 125 ? 'expanded' : wide >= 112 ? 'semi-expanded' : wide <= 63 ? 'extra-condensed' : wide <= 75 ? 'condensed' : wide <= 88 ? 'semi-condensed' : 'normal';
        ctx.font = `${style.fontStyle} ${style.fontWeight} ${width} ${style.fontSize} ${style.fontFamily}`;
        const up = ctx.measureText('x').fontBoundingBoxAscent || parseFloat(style.fontSize) * 0.93;
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#f00';
        const text = node.textContent ?? '';
        for (let i = 0; i < text.length; i++) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const at = range.getBoundingClientRect();
          ctx.fillText(text[i], (at.left - box.left) / shown, (at.top - box.top) / shown + up);
        }
      }
      // Its dot: whatever in the heading is as wide as it is high and holds no letters.
      for (const part of heading.querySelectorAll<HTMLElement>(':scope > :empty')) {
        const at = part.getBoundingClientRect();
        ctx.fillStyle = '#00f';
        ctx.beginPath();
        ctx.arc((at.left - box.left + at.width / 2) / shown, (at.top - box.top + at.height / 2) / shown, (Math.min(at.width, at.height) / 2 / shown) * 1.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f0';
        ctx.beginPath();
        ctx.arc((at.left - box.left + at.width / 2) / shown, (at.top - box.top + at.height / 2) / shown, Math.min(at.width, at.height) / 2 / shown, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, written);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, ink);
      marked = true;
      document.documentElement.classList.add('is-marked');
    };
    let markBox = [0, 0, 0, 0];
    const move = (e: PointerEvent) => {
      const at = performance.now();
      const start = stroke ? [stroke[0], stroke[1]] : at - pointer.at < 120 ? [pointer.x, pointer.y] : [e.clientX, e.clientY];
      stroke = [start[0], start[1], e.clientX, e.clientY];
      pointer = { x: e.clientX, y: e.clientY, at };
    };

    // ---- A frame --------------------------------------------------------------------------------------------
    const puffs = new Float32Array(PUFFS * 4);
    const wavy = new Float32Array(WAVES * 4);
    const next = new Float32Array(WAVES * 4);
    const pace = new Float32Array(WAVES * 2);
    const ringing = new Float32Array(RINGS);
    const bodies = new Float32Array(WAVES * 4);
    const draw = (t: number, dt: number) => {
      find();
      const grain = measure / 672;
      // The clouds, each somewhere on its round of the planet: the near ones go round faster. The round has the
      // window's shape: wider than high on a desk, higher than wide on a phone.
      let count = 0;
      let high = 0;
      let seen = 0;
      const across = Math.max(0.8, Math.min(1.25, Math.sqrt(w / h)));
      HEAPS.forEach(({ cloud, puffs: own }, k) => {
        const angle = cloud.at + (0.02 * flow) / Math.pow(cloud.far, 1.4);
        const cx = orb[0] + Math.cos(angle) * cloud.far * orb[2] * across;
        const cy = orb[1] + (Math.sin(angle) * cloud.far * orb[2]) / across;
        const reach = (cloud.w * 0.85 + cloud.h) * measure;
        if (cx + reach < 0 || cx - reach > w || cy - cloud.h * 2.2 * measure > h || cy + cloud.h * measure < 0) return;
        // A cloud that comes near the word shrinks away, so no letter ever stands on one.
        let full = 1;
        if (markBox[2] > 0) {
          const [l, r, top, foot] = [cx - cloud.w * 0.62 * measure, cx + cloud.w * 0.62 * measure, cy - cloud.h * 1.7 * measure, cy + cloud.h * 0.4 * measure];
          const gap = Math.hypot(Math.max(markBox[0] - r, l - markBox[0] - markBox[2], 0), Math.max(markBox[1] - foot, top - markBox[1] - markBox[3], 0));
          const near = 1 - Math.min(1, gap / (measure * 0.1));
          full = 1 - near * near * (3 - 2 * near);
          if (full < 0.04) return;
        }
        high += cloud.h;
        seen++;
        own.forEach(([x, y, rx, ry], j) => {
          if (count >= PUFFS) return;
          const swell = 1 + 0.05 * Math.sin(t * 0.17 + j * 1.7 + k);
          puffs.set([cx + x * measure * full, cy + y * measure * full, rx * measure * full, ry * measure * swell * full], count * 4);
          count++;
        });
      });
      for (let i = 0; i < WAVES; i++) {
        const wave = waves[i];
        wavy.set(wave ? [wave.x, wave.y, reached(wave), wave.seed] : [0, 0, -1e6, 0], i * 4);
        next.set(wave ? wave.to.sky : now.sky, i * 4);
        bodies.set(wave ? wave.to.body : now.body, i * 4);
        if (!wave) continue;
        const u = Math.min(1, wave.age / wave.long);
        const fade = 1 - Math.min(1, Math.max(0, (u - 0.7) / 0.3)) ** 2;
        pace.set([((wave.far + 60 * grain) / wave.long) * (0.5 + 1.5 * (1 - u) ** 2), fade * (0.55 + 0.45 * Math.exp(-Math.max(0, reached(wave)) / (900 * grain)))], i * 2);
      }

      // The small picture of the window.
      const to = small[1 - was];
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
      gl.viewport(0, 0, sw, sh);
      gl.useProgram(field.program);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, small[was].tex);
      gl.uniform1i(field.u('uWas'), 1);
      gl.uniform2f(field.u('uSize'), sw, sh);
      gl.uniform2f(field.u('uRes'), w, h);
      gl.uniform1f(field.u('uFade'), Math.exp(-dt / 2.4));
      gl.uniform4f(field.u('uStroke'), stroke?.[0] ?? 0, stroke?.[1] ?? 0, stroke?.[2] ?? 0, stroke?.[3] ?? 0);
      gl.uniform1f(field.u('uBrush'), stroke ? dot * 9 : 0);
      gl.uniform4fv(field.u('uWave[0]'), wavy);
      gl.uniform2fv(field.u('uPace[0]'), pace);
      gl.uniform4fv(field.u('uPuff[0]'), puffs);
      gl.uniform1f(field.u('uCount'), count);
      gl.uniform1f(field.u('uReach'), (seen ? high / seen : 0.15) * measure * 0.62);
      gl.uniform1f(field.u('uGrain'), grain);
      gl.uniform1f(field.u('uTime'), t);
      gl.uniform3f(field.u('uOrb'), orb[0], orb[1], orb[2]);
      gl.uniform1f(field.u('uAwake'), energy);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      was = 1 - was;
      stroke = null;

      // The page.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, el.width, el.height);
      gl.useProgram(paint.program);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, small[was].tex);
      gl.uniform1i(paint.u('uField'), 1);
      gl.uniform1i(paint.u('uPalette'), 0);
      gl.uniform2f(paint.u('uRes'), w, h);
      gl.uniform1f(paint.u('uScale'), el.width / w);
      gl.uniform1f(paint.u('uTime'), t);
      gl.uniform1f(paint.u('uDot'), dot);
      gl.uniform1f(paint.u('uWheel'), 0.0042 * flow);
      gl.uniform1f(paint.u('uGrain'), grain);
      gl.uniform4fv(paint.u('uWave[0]'), wavy);
      gl.uniform4f(paint.u('uNow'), now.sky[0], now.sky[1], now.sky[2], now.sky[3]);
      gl.uniform4fv(paint.u('uNext[0]'), next);
      gl.uniform4f(paint.u('uBodyNow'), now.body[0], now.body[1], now.body[2], now.body[3]);
      gl.uniform4fv(paint.u('uBodyNext[0]'), bodies);
      gl.uniform1f(paint.u('uPlanet'), live.current.planet ? 1 : 0);
      gl.uniform1f(paint.u('uSpin'), spin);
      gl.uniform1i(paint.u('uMark'), 2);
      gl.uniform4f(paint.u('uMarkBox'), markBox[0], markBox[1], markBox[2], markBox[3]);
      gl.uniform3f(paint.u('uOrb'), orb[0], orb[1], orb[2]);
      gl.uniform3f(paint.u('uAccent'), tint[0], tint[1], tint[2]);
      gl.uniform4f(paint.u('uWords'), words[0], words[1], words[2], words[3]);
      for (let i = 0; i < RINGS; i++) ringing[i] = rings[i] ?? -1;
      gl.uniform1fv(paint.u('uRing[0]'), ringing);
      gl.uniform1f(paint.u('uRinging'), rings.length ? 1 : 0);
      gl.uniform4fv(paint.u('uGlass[0]'), panes);
      gl.uniform4fv(paint.u('uGlassIs[0]'), paneIs);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const began = performance.now();
    let last = began;
    let frameId = 0;
    let spent = 0;
    let counted = 0;
    let slow = 0; // how many stretches in a row it has fallen behind
    let well = 0; // how many in a row it has kept up, while painting coarser than it might
    let trial: { was: number; each: number; sharper: boolean; fewer: number } | null = null; // a change of sharpness being tried
    let rest = 0; // until when it leaves its sharpness alone
    let patience = 12; // how many good stretches before it tries sharper again
    let painted = false;
    let gone = false;
    const tick = (at: number) => {
      frameId = requestAnimationFrame(tick);
      const took = at - last;
      const dt = Math.min(0.05, took / 1000);
      last = at;
      // Awake while it is typed to, and while the oracle answers; calm again within a second or so.
      const floor = live.current.excited ? 0.7 : 0;
      energy = Math.max(floor, floor + (energy - floor) * Math.exp(-dt / 0.9));
      flow += dt * (1 + 5 * energy);
      spin += dt * (0.03 + 0.2 * energy);
      const want = rgb(live.current.accent);
      for (let i = 0; i < 3; i++) tint[i] += (want[i] - tint[i]) * (1 - Math.exp(-dt / 0.5));
      for (const wave of waves) wave.age += dt;
      rings = rings.map((age) => age + dt).filter((age) => age < 3.2);
      // A wave that has turned everything: that is the sky now.
      while (waves.length && waves[0].age >= waves[0].long) now = waves.shift()!.to;
      draw((at - began) / 1000, dt);

      // A machine that cannot keep up gets a coarser canvas: as much coarser as it is slow, and again if need be.
      // It watches how long its frames take, the whole time, a stretch of a second or so at once. Falling behind
      // (under some 48 frames a second) for two stretches running, it tries painting coarser, down to half as
      // sharp each way: a sky that stutters is worse than a sky a little less sharp. But only if that helps, by
      // at least half of what so many fewer pixels should save: when frames are slow for some other reason (a
      // busy machine, a busy page), coarser paint buys nothing, so it goes back to what it was and leaves it
      // alone for a minute. And when it has kept up for a good while at a
      // coarser size, it tries one step sharper again, and waits twice as long next time if that was too much.
      if (took < 200) {
        counted++;
        if (counted > 20) spent += took;
        if (counted === 80) {
          const each = spent / 60;
          counted = 0;
          spent = 0;
          if (trial) {
            const failed = trial.sharper ? each > 21 : each > trial.each * (1 - 0.5 * (1 - trial.fewer));
            if (failed) {
              quality = trial.was;
              place();
              if (trial.sharper) patience = Math.min(96, patience * 2);
              else rest = at + 60000;
            }
            trial = null;
            slow = 0;
            well = 0;
          } else if (at < rest) {
            slow = 0;
          } else if (each > 21) {
            well = 0;
            if (++slow >= 2 && quality > 0.52) {
              const to = Math.max(0.5, quality * Math.sqrt(16.7 / each) * 0.94);
              trial = { was: quality, each, sharper: false, fewer: (to / quality) ** 2 };
              quality = to;
              place();
              slow = 0;
            }
          } else {
            slow = 0;
            if (quality < 1 && each < 18.5 && ++well >= patience) {
              trial = { was: quality, each, sharper: true, fewer: 1 };
              quality = Math.min(1, quality * 1.2);
              place();
              well = 0;
            }
          }
        }
      }
    };
    const resized = () => {
      if (gone || !painted) return;
      place();
      write();
      if (calm) draw(0, 0);
    };
    // The word is drawn again when its heading changes size, and once its typeface has arrived.
    const rewrite = () => {
      if (gone || !painted) return;
      write();
      if (calm) draw(0, 0);
    };
    const watcher = new ResizeObserver(rewrite);
    const lost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      painted = false;
      document.documentElement.classList.remove('is-painted', 'is-marked');
    };
    el.addEventListener('webglcontextlost', lost);

    // It starts once the palette is here.
    const picture = new Image();
    picture.onload = () => {
      if (gone) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
      place();
      painted = true;
      now = lookOf(live.current.voice, live.current.asked, live.current.accent);
      tint.splice(0, 3, ...rgb(live.current.accent));
      document.documentElement.classList.add('is-painted');
      write();
      const heading = document.querySelector(live.current.mark);
      if (heading) watcher.observe(heading);
      document.fonts?.ready.then(rewrite);
      window.addEventListener('resize', resized);
      act.current = {
        paint: send,
        bump: () => {
          energy = 1;
          // A letter sends a ring out; letters typed in a run share one, sent a little apart.
          if (calm || (rings.length && rings[rings.length - 1] < 0.14)) return;
          rings = [...rings, 0].slice(-RINGS);
        },
      };
      if (calm) {
        // Nothing moves. But a pane of glass may come, go or grow (an answer does): it is painted again then,
        // and only then.
        let before = '';
        const watch = () => {
          frameId = requestAnimationFrame(watch);
          let boxes = '';
          for (const box of document.querySelectorAll(live.current.glass)) {
            const is = box.getBoundingClientRect();
            boxes += `${Math.round(is.left)},${Math.round(is.top)},${Math.round(is.width)},${Math.round(is.height)};`;
          }
          if (boxes !== before) draw(0, 0);
          before = boxes;
        };
        return watch();
      }
      window.addEventListener('pointermove', move, { passive: true });
      window.addEventListener('pointerdown', move, { passive: true });
      last = performance.now();
      frameId = requestAnimationFrame(tick);
    };
    picture.src = paletteUrl;

    return () => {
      gone = true;
      act.current = null;
      cancelAnimationFrame(frameId);
      el.removeEventListener('webglcontextlost', lost);
      window.removeEventListener('resize', resized);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move);
      watcher.disconnect();
      document.documentElement.classList.remove('is-painted', 'is-marked');
    };
  }, []);

  return <canvas ref={surface} className="sky" aria-hidden="true" />;
}
