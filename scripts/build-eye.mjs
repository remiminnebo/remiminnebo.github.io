// Builds the eye in the corner from the eyeball film in ~/git/minnebo-ai/eye (a Midjourney Animate clip, 624x624 at
// 24 fps: a glossy eyeball on flat cream whose pupil breathes, then rolls round and back):
//   public/m/eye.mp4    the clip cropped square to the ball and scaled to 320; Eye.tsx masks it to a circle
//   public/m/eye.webp   its first frame, the poster and the resting eye
// The ball sits still in every frame, centred on (314, 313) with a radius of 206 to 211; the crop takes the circle of
// 206 so no cream is left inside the mask.
//   node scripts/build-eye.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DIR = path.join(os.homedir(), 'git/minnebo-ai/eye');
const SRC = path.join(DIR, fs.readdirSync(DIR).find((f) => f.endsWith('.mp4')));
const OUT = new URL('../public/m/', import.meta.url).pathname;
const R = 206;
const [CX, CY] = [314, 313];
const SIZE = 320;
const crop = `crop=${2 * R}:${2 * R}:${CX - R}:${CY - R},scale=${SIZE}:${SIZE}:flags=lanczos`;

execFileSync('ffmpeg', [
  '-v', 'error', '-y', '-i', SRC, '-an', '-vf', crop,
  '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'veryslow',
  '-g', '12', '-movflags', '+faststart', path.join(OUT, 'eye.mp4'),
]);
const frame = execFileSync('ffmpeg', ['-v', 'error', '-i', SRC, '-vf', crop, '-frames:v', '1', '-f', 'image2', '-c:v', 'png', '-']);
await sharp(frame).webp({ quality: 86 }).toFile(path.join(OUT, 'eye.webp'));
for (const f of ['eye.mp4', 'eye.webp']) console.log(f, `${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`);
