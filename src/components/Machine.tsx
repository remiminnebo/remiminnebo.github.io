import { useEffect, useRef, type PointerEvent } from 'react';
import type { Tone } from '../lib/api.ts';
import { PROGRAMS, hexToRgb } from '../lib/programs.ts';

export type MachinePhase = 'idle' | 'thinking' | 'streaming' | 'done';

/*
 * The oracle machine. One photograph (Remi's machine, img-11) brought to life in a single fragment
 * shader. Every effect is anchored to a part of the photograph, measured in image fractions:
 *
 *   SCREEN   the little CRT, replaced by a live display that echoes the question and the answer
 *   WINDOW   the tangle of wires where the spirit lives; while the machine thinks, the matching
 *            region of Remi's clip plays there, scaled to undo the clip's slow push-in
 *   KEYS     the keyboard, whose keys light up under the visitor's typing
 *   DOTS     the two dot-matrix panels, which run data
 *   PLUME    the column between the window and the screen, where sparks rise
 *
 * The studio sweep behind the machine is divided by its own light (sweep.png, solved from the
 * photo's edges) so the backdrop turns paper-white while the machine keeps its colour.
 */

const VERT = `
attribute vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;

uniform vec2 uRes;
uniform vec4 uImgRect;
uniform float uTime;
uniform float uEnergy;
uniform float uKick;
uniform float uSeed;
uniform float uSpirit;
uniform float uVideoT;
uniform vec2 uPointer;
uniform vec3 uTint;
uniform sampler2D uImage;
uniform sampler2D uSweep;
uniform sampler2D uGlow;
uniform sampler2D uScreen;
uniform sampler2D uSpiritTex;

const vec4 WINDOW = vec4(0.489, 0.452, 0.637, 0.624);
const vec4 SCREEN = vec4(0.579, 0.199, 0.741, 0.331);
const vec4 KEYS = vec4(0.272, 0.757, 0.742, 0.838);
const vec4 DOTS_L = vec4(0.085, 0.470, 0.245, 0.830);
const vec4 DOTS_R = vec4(0.765, 0.645, 0.930, 0.770);
const vec4 PLUME = vec4(0.600, 0.300, 0.712, 0.470);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + 17.0;
    a *= 0.5;
  }
  return v;
}

float box(vec2 uv, vec4 r, float f) {
  vec2 a = smoothstep(r.xy - f, r.xy + f, uv);
  vec2 b = 1.0 - smoothstep(r.zw - f, r.zw + f, uv);
  return a.x * a.y * b.x * b.y;
}

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = (px - uImgRect.xy) / uImgRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
    gl_FragColor = vec4(1.0);
    return;
  }

  // the photograph, split a hair on every keystroke
  float split = uKick * 0.0016;
  vec3 col = vec3(
    texture2D(uImage, uv + vec2(split, 0.0)).r,
    texture2D(uImage, uv).g,
    texture2D(uImage, uv - vec2(split, 0.0)).b
  );

  // the spirit: the clip's window, mapped back onto the still
  if (uSpirit > 0.001) {
    float m = box(uv, WINDOW, 0.004) * uSpirit;
    if (m > 0.0) {
      vec2 v0 = vec2(uv.x * 1.00688 - 0.00344, uv.y);
      float s = 1.0 + 0.096 * pow(clamp(uVideoT / 5.2, 0.0, 1.0), 0.8);
      vec2 c = vec2(0.548, 0.552);
      vec2 vf = c + (v0 - c) * s;
      vec2 vt = (vf - vec2(0.4601, 0.4195)) / vec2(0.2101, 0.2404);
      col = mix(col, texture2D(uSpiritTex, vt).rgb, m);
    }
  }

  // studio sweep to paper: divide the backdrop by its own light, keep the machine's colour
  vec3 bg = texture2D(uSweep, uv).rgb;
  float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  float bgSat = max(bg.r, max(bg.g, bg.b)) - min(bg.r, min(bg.g, bg.b));
  float above = max(0.0, lum(col) - lum(bg));
  float backdrop = 1.0 - smoothstep(0.03, 0.085, abs(sat - bgSat) + above * 1.5);
  col = mix(col, min(col / max(bg, vec3(0.4)), vec3(1.0)), backdrop);
  float body = 1.0 - backdrop;

  // red lamps: each on its own clock; more of them, and faster, while it thinks
  float redness = col.r - max(col.g, col.b);
  float isRed = smoothstep(0.3, 0.48, redness) * step(col.g, col.b * 1.45 + 0.06);
  vec2 cell = floor(uv * vec2(96.0, 72.0));
  float h = hash(cell);
  float phase = fract(uTime * (0.18 + h * 0.8 + uEnergy * 1.6) + h * 7.0);
  float blinking = step(0.64 - uEnergy * 0.34, hash(cell + 3.1));
  float on = smoothstep(0.0, 0.06, phase) * (1.0 - smoothstep(0.42, 0.5, phase));
  col = mix(col, col * 0.7, isRed * blinking * (1.0 - on));
  col += isRed * blinking * on * vec3(0.34, 0.07, 0.06);

  // teal lamps answer on a slower beat
  float tealness = (col.g + col.b) * 0.5 - col.r;
  float isTeal = smoothstep(0.24, 0.38, tealness) * step(lum(col), 0.56);
  float tPhase = fract(uTime * (0.12 + h * 0.5 + uEnergy * 1.2) + h * 3.0);
  float tOn = step(0.7 - uEnergy * 0.3, hash(cell + 8.7)) * smoothstep(0.0, 0.1, tPhase) * (1.0 - smoothstep(0.3, 0.4, tPhase));
  col += isTeal * tOn * vec3(0.05, 0.3, 0.26);

  // dot-matrix panels run data
  float dots = max(box(uv, DOTS_L, 0.002), box(uv, DOTS_R, 0.002)) * smoothstep(0.12, 0.25, sat) * body;
  if (dots > 0.0) {
    vec2 dcell = floor(uv * vec2(210.0, 157.0));
    float tick = floor(uTime * (1.5 + uEnergy * 9.0));
    float data = step(0.5, hash(dcell + tick * 0.37));
    float wave = 0.5 + 0.5 * sin(uv.y * 70.0 - uTime * (1.6 + 6.0 * uEnergy) + uv.x * 24.0);
    col = mix(col, col * 0.62, dots * (1.0 - data) * 0.55);
    col += dots * data * wave * 0.16;
  }

  // keys light under the visitor's typing, snapped to the keyboard's grid
  vec2 kuv = (uv - KEYS.xy) / (KEYS.zw - KEYS.xy);
  if (uKick > 0.01 && kuv.x > 0.0 && kuv.x < 1.0 && kuv.y > 0.0 && kuv.y < 1.0) {
    vec2 grid = vec2(24.0, 4.0);
    vec2 k1 = (floor(vec2(hash(vec2(uSeed, 1.7)), hash(vec2(uSeed, 9.2))) * grid) + 0.5) / grid;
    vec2 k2 = (floor(vec2(hash(vec2(uSeed, 4.3)), hash(vec2(uSeed, 2.1))) * grid) + 0.5) / grid;
    vec2 d1 = (kuv - k1) * grid;
    vec2 d2 = (kuv - k2) * grid;
    float key = max(1.0 - smoothstep(0.25, 0.7, max(abs(d1.x), abs(d1.y))), 0.6 * (1.0 - smoothstep(0.25, 0.7, max(abs(d2.x), abs(d2.y)))));
    col += uKick * key * mix(vec3(1.0, 0.62, 0.5), uTint, 0.4) * 0.6 * body;
  }

  // the screen: a live display behind curved glass
  float scr = box(uv, SCREEN, 0.0025);
  if (scr > 0.0) {
    vec2 suv = (uv - SCREEN.xy) / (SCREEN.zw - SCREEN.xy);
    vec2 cc = suv - 0.5;
    suv = 0.5 + cc * (1.0 + 0.07 * dot(cc, cc));
    vec3 g = texture2D(uScreen, suv).rgb;
    vec3 bloom = texture2D(uScreen, suv, 3.5).rgb;
    float scan = 0.8 + 0.2 * sin(suv.y * 250.0 - uTime * 6.0);
    float flick = 0.95 + 0.05 * sin(uTime * 53.0) * sin(uTime * 17.0) + uKick * 0.15;
    vec3 phA = mix(uTint, vec3(1.0), 0.18);
    vec3 phB = vec3(1.0, 0.76, 0.34);
    vec3 crt = vec3(0.06, 0.04, 0.045);
    crt += (g.r * phA + g.g * phB) * scan * flick * 1.15;
    crt += (bloom.r * phA + bloom.g * phB) * (0.5 + 0.4 * uEnergy);
    crt += vec3(0.05, 0.06, 0.07) * smoothstep(0.75, 0.0, length(cc - vec2(-0.15, -0.2)));
    col = mix(col, crt, scr);
  }
  // the screen spills its light onto the deck beneath it
  vec2 spill = (uv - vec2(0.66, 0.345)) / vec2(0.09, 0.03);
  col += body * exp(-dot(spill, spill)) * mix(uTint, vec3(1.0, 0.8, 0.5), 0.5) * (0.06 + 0.12 * uEnergy);

  // lamps and tubes breathe
  vec3 glow = texture2D(uGlow, uv).rgb;
  float breathe = 0.65 + 0.35 * noise(vec2(uTime * 1.1, uv.x * 9.0 + uv.y * 7.0)) + uEnergy * 0.7 + uKick * 0.25;
  col += glow * breathe;

  // sparks rise from the wires into the screen
  if (uv.x > PLUME.x && uv.x < PLUME.z && uv.y > PLUME.y && uv.y < PLUME.w) {
    vec2 p = (uv - PLUME.xy) / (PLUME.zw - PLUME.xy);
    float cx = 0.55 + 0.1 * sin(p.y * 5.0 + uTime * 0.6);
    float column = exp(-pow((p.x - cx) / (0.18 + 0.2 * (1.0 - p.y)), 2.0));
    float t = uTime * (0.35 + uEnergy * 0.9);
    float smoke = smoothstep(0.5, 0.88, fbm(vec2(p.x * 4.0, p.y * 3.0 + t * 1.6))) * column;
    vec2 sp = vec2(p.x * 34.0, p.y * 22.0 + uTime * (2.4 + 7.0 * uEnergy));
    vec2 sc = floor(sp);
    vec2 sf = fract(sp) - 0.5 - (vec2(hash(sc + 1.0), hash(sc + 2.0)) - 0.5) * 0.5;
    float sh = hash(sc);
    float spark = step(0.84 - uEnergy * 0.14, sh) * smoothstep(0.26, 0.0, length(sf));
    spark *= column * (0.55 + 0.45 * sin(uTime * 9.0 + sh * 40.0));
    vec3 hue = 0.62 + 0.38 * cos(6.2831 * (p.y * 1.2 + uTime * 0.12 + vec3(0.0, 0.33, 0.67)));
    float fade = smoothstep(0.0, 0.2, p.y) * smoothstep(1.0, 0.8, p.y);
    col += (smoke * vec3(1.0, 0.93, 0.96) * (0.12 + 0.3 * uEnergy) + spark * hue * (0.55 + 0.6 * uEnergy)) * fade;
  }

  // while it thinks, a scan sweeps the cabinet
  if (uEnergy > 0.01) {
    float y0 = mix(0.06, 0.9, fract(uTime * 0.42));
    float band = exp(-pow((uv.y - y0) / 0.02, 2.0));
    float line = exp(-pow((uv.y - y0) / 0.0016, 2.0));
    col += body * uEnergy * (band * 0.14 + line * 0.45) * mix(uTint, vec3(1.0), 0.35);
  }

  // a glint crosses the cabinet now and then; the pointer carries a soft light
  float glint = uv.x * 0.8 + uv.y * 0.55 - mod(uTime * 0.1, 3.2) + 0.5;
  col += body * 0.09 * smoothstep(0.045, 0.0, abs(glint));
  vec2 dp = (uv - uPointer) * vec2(1.0, 0.75);
  col += body * 0.06 * exp(-dot(dp, dp) / 0.01);

  col += (hash(px + fract(uTime) * 61.0) - 0.5) * 0.014 * body;

  float edge = smoothstep(0.0, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  col = mix(vec3(1.0), col, max(edge, body));
  gl_FragColor = vec4(col, 1.0);
}
`;

const IMG_W = 1800;
const IMG_H = 1347;

interface MachineProps {
  phase: MachinePhase;
  tone: Tone;
  input: string;
  answer: string;
  pulse: number;
  no: number | null;
}

interface ScreenState {
  phase: MachinePhase;
  tone: Tone;
  input: string;
  answer: string;
  no: number | null;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Wrap upper-case text into lines of at most n characters, keeping the last ones. */
function tail(text: string, n: number, lines: number): string[] {
  const words = text.toUpperCase().replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const word = w.length > n ? w.slice(0, n) : w;
    if ((line + ' ' + word).trim().length > n) {
      out.push(line);
      line = word;
    } else {
      line = (line + ' ' + word).trim();
    }
  }
  if (line) out.push(line);
  return out.slice(-lines);
}

/**
 * Draws the machine's display into a 512 x 256 canvas: red channel for the title line (lit in the
 * program's colour), green for the body (amber), in Doto, a dot-matrix face. The screen is 1.64:1
 * on the photograph, so glyphs are drawn 1.22 times wider to come out true.
 */
function drawScreen(ctx: CanvasRenderingContext2D, s: ScreenState, blink: boolean) {
  const p = PROGRAMS[s.tone];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 256);
  ctx.setTransform(1.22, 0, 0, 1, 0, 0);
  const W = 512 / 1.22;
  const font = (size: number) => `800 ${size}px "Doto Variable", ui-monospace, monospace`;
  ctx.textBaseline = 'alphabetic';

  let title = `${p.numeral} ${p.name.toUpperCase()}`;
  let body: string[] = [];
  const cursor = blink ? '_' : ' ';

  if (s.phase === 'thinking') {
    title = 'THINKING';
    const dots = '.'.repeat(1 + (Math.floor(Date.now() / 400) % 3));
    body = ['THE SPIRIT', `IS AWAKE${dots}`];
  } else if (s.phase === 'streaming') {
    body = tail(s.answer, 13, 2);
  } else if (s.input.trim()) {
    body = tail(s.input + cursor, 13, 2);
  } else if (s.phase === 'done' && s.no) {
    title = `NO.${String(s.no).padStart(3, '0')}`;
    body = ['PRINTED', `READY${cursor}`];
  } else {
    body = ['MINNEBO V', `READY${cursor}`];
  }

  ctx.font = font(58);
  ctx.fillStyle = 'rgb(255,0,0)';
  ctx.fillText(title, 18, 70, W - 36);
  ctx.font = font(52);
  ctx.fillStyle = 'rgb(0,255,0)';
  body.forEach((line, i) => ctx.fillText(line, 18, 146 + i * 64, W - 36));
}

export function Machine({ phase, tone, input, answer, pulse, no }: MachineProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({
    phase,
    tone,
    kick: 0,
    seed: 0,
    pointer: [-10, -10] as [number, number],
    screenDirty: true,
    redraw: () => {},
  });
  const screen = useRef<ScreenState>({ phase, tone, input, answer, no });

  // Keep the display in step with the page.
  useEffect(() => {
    screen.current = { phase, tone, input, answer, no };
    live.current.phase = phase;
    live.current.tone = tone;
    live.current.screenDirty = true;
    live.current.redraw();
  }, [phase, tone, input, answer, no]);

  // Every keystroke kicks the machine: keys light, the screen flares, the image splits a hair.
  useEffect(() => {
    if (!pulse) return;
    live.current.kick = 1;
    live.current.seed = Math.random() * 100;
  }, [pulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl) {
      wrap.dataset.fallback = 'true';
      return;
    }

    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      wrap.dataset.fallback = 'true';
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPosition = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program, name);
    const uRes = u('uRes');
    const uImgRect = u('uImgRect');
    const uTime = u('uTime');
    const uEnergy = u('uEnergy');
    const uKick = u('uKick');
    const uSeed = u('uSeed');
    const uSpirit = u('uSpirit');
    const uVideoT = u('uVideoT');
    const uPointer = u('uPointer');
    const uTint = u('uTint');

    const makeTexture = (unit: number, name: string, mipmap = false) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.uniform1i(u(name), unit);
      return tex;
    };
    const upload = (unit: number, tex: WebGLTexture | null, source: TexImageSource, mipmap = false) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    };

    const texImage = makeTexture(0, 'uImage');
    const texSweep = makeTexture(1, 'uSweep');
    const texGlow = makeTexture(2, 'uGlow');
    const texScreen = makeTexture(3, 'uScreen', true);
    const texSpirit = makeTexture(4, 'uSpiritTex');

    let loaded = 0;
    const loadImage = (src: string, unit: number, tex: WebGLTexture | null) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        upload(unit, tex, img);
        loaded += 1;
        if (loaded === 3) {
          wrap.dataset.ready = 'true';
          draw(performance.now());
        }
      };
      img.src = src;
    };
    loadImage('/machine/machine.webp', 0, texImage);
    loadImage('/machine/sweep.png', 1, texSweep);
    loadImage('/machine/glow.webp', 2, texGlow);

    // The display: redrawn when the page changes, and twice a second for the cursor.
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 512;
    screenCanvas.height = 256;
    const sctx = screenCanvas.getContext('2d')!;
    let blink = true;
    const paintScreen = () => {
      drawScreen(sctx, screen.current, blink);
      upload(3, texScreen, screenCanvas, true);
      live.current.screenDirty = false;
    };
    document.fonts?.load('800 52px "Doto Variable"').then(() => {
      live.current.screenDirty = true;
      live.current.redraw();
    });
    const blinkTimer = window.setInterval(() => {
      if (reducedMotion()) return;
      blink = !blink;
      live.current.screenDirty = true;
      if (still) live.current.redraw();
    }, 480);

    // The spirit's clip; only the window region of it is ever shown.
    const video = document.createElement('video');
    video.src = '/machine/spirit.mp4';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.loop = false;

    const still = reducedMotion();
    let rect = [0, 0, 1, 1];
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      // The machine fills about nine tenths of the height, never wider than the page.
      let imgH = h * 1.16;
      let imgW = imgH * (IMG_W / IMG_H);
      const maxW = (w * 0.98) / 0.88;
      if (imgW > maxW) {
        imgW = maxW;
        imgH = imgW / (IMG_W / IMG_H);
      }
      const x = (w - imgW) / 2;
      const y = h / 2 - 0.485 * imgH;
      rect = [x * dpr, y * dpr, imgW * dpr, imgH * dpr];
      if (still) draw(performance.now());
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    // Pointer, in image fractions, for the soft light.
    const onMove = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = canvas.getBoundingClientRect();
      const dpr = canvas.width / r.width;
      live.current.pointer = [
        ((e.clientX - r.left) * dpr - rect[0]) / rect[2],
        ((e.clientY - r.top) * dpr - rect[1]) / rect[3],
      ];
    };
    const onLeave = () => {
      live.current.pointer = [-10, -10];
    };
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerleave', onLeave);

    let energy = 0;
    let spirit = 0;
    let tint = hexToRgb(PROGRAMS[live.current.tone].lamp);
    let last = performance.now();
    const start = last;
    let raf = 0;
    let visible = true;
    let wasBusy = false;
    let spiritFrame = false; // no clip frame uploaded yet: blending would paint the window white

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const L = live.current;
      const busy = L.phase === 'thinking' || L.phase === 'streaming';

      if (busy && !wasBusy && !still) {
        video.currentTime = 0;
        video.play().catch(() => {});
      }
      if (busy && video.ended) {
        video.currentTime = 0;
        video.play().catch(() => {});
      }
      wasBusy = busy;

      energy += ((busy ? 1 : 0) - energy) * (1 - Math.exp(-dt / (busy ? 0.5 : 1.2)));
      spirit += ((busy ? 1 : 0) - spirit) * (1 - Math.exp(-dt / (busy ? 0.45 : 1.4)));
      L.kick *= Math.exp(-dt / 0.32);
      const target = hexToRgb(PROGRAMS[L.tone].lamp);
      const k = 1 - Math.exp(-dt / 0.3);
      tint = [tint[0] + (target[0] - tint[0]) * k, tint[1] + (target[1] - tint[1]) * k, tint[2] + (target[2] - tint[2]) * k];

      if (L.screenDirty) paintScreen();
      if (spirit > 0.002 && video.readyState >= 2) {
        upload(4, texSpirit, video);
        spiritFrame = true;
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform4f(uImgRect, rect[0], rect[1], rect[2], rect[3]);
      gl.uniform1f(uTime, (now - start) / 1000 + 12);
      gl.uniform1f(uEnergy, still ? 0 : energy);
      gl.uniform1f(uKick, still ? 0 : L.kick);
      gl.uniform1f(uSeed, L.seed);
      gl.uniform1f(uSpirit, still || !spiritFrame ? 0 : spirit);
      gl.uniform1f(uVideoT, video.currentTime || 0);
      gl.uniform2f(uPointer, L.pointer[0], L.pointer[1]);
      gl.uniform3f(uTint, tint[0], tint[1], tint[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = (now: number) => {
      draw(now);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (!raf && visible && !document.hidden && !still) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    live.current.redraw = () => {
      if (still) draw(performance.now());
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    io.observe(wrap);
    document.addEventListener('visibilitychange', wake);
    resize();
    if (!still) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(blinkTimer);
      observer.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', wake);
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerleave', onLeave);
      video.pause();
      video.removeAttribute('src');
      live.current.redraw = () => {};
    };
  }, []);

  // A slight turn toward the pointer: the machine is an object in the room, not a picture.
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--tx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    el.style.setProperty('--ty', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };
  const onPointerLeave = () => {
    wrapRef.current?.style.setProperty('--tx', '0');
    wrapRef.current?.style.setProperty('--ty', '0');
  };

  return (
    <div
      className="machine"
      ref={wrapRef}
      data-phase={phase}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      role="img"
      aria-label="The Minnebo oracle machine: a pastel mint and coral computer with a little screen, glowing tubes and a window of tangled wires."
    >
      <img className="machine-poster" src="/machine/machine.webp" alt="" aria-hidden="true" />
      <canvas ref={canvasRef} className="machine-canvas" aria-hidden="true" />
    </div>
  );
}
