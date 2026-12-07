/**
 * The sky, packed for the Painted design system: node scripts/build-painted.mjs <folder>
 *
 * Painted is the design language Remi's projects share; it is kept as a design system on claude.ai, and its first
 * component is this page's sky. This writes that component as the system wants it, into <folder>/project/components:
 *
 *   bundle.js    one plain script that sets window.Painted = { Sky }, made from src/components/Sky.tsx as it is,
 *                with the palette of real dabs (src/assets/palette.png) inside it
 *   bundle.css   where the sky's canvas lies: behind the page, filling the window
 *   index.d.ts   what Sky takes
 *
 * Run it again when Sky.tsx changes, and send the three files to the system.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const root = new URL('../', import.meta.url).pathname;
const out = process.argv[2];
if (!out) throw new Error('build-painted: say which folder to write to');
const dir = join(out, 'project/components');
mkdirSync(dir, { recursive: true });

const source = readFileSync(join(root, 'src/components/Sky.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React, esModuleInterop: true },
});
const palette = `data:image/png;base64,${readFileSync(join(root, 'src/assets/palette.png')).toString('base64')}`;
const bundle = `/* @ds-bundle: {"format":4,"namespace":"Painted","components":[{"name":"Sky"}]} */
/* Made from minnebo.ai's src/components/Sky.tsx by scripts/build-painted.mjs: change that file, not this one. */
(function () {
  var React = window.React;
  var has = { react: React, '../assets/palette.png': { __esModule: true, default: ${JSON.stringify(palette)} } };
  var require = function (name) { if (!(name in has)) throw new Error('Painted: no ' + name); return has[name]; };
  var exports = {};
${outputText}
  window.Painted = { Sky: exports.Sky };
})();
`;
if (/<\/script|<!--/i.test(bundle)) throw new Error('build-painted: the script holds text that would end the element it is put in');
writeFileSync(join(dir, 'bundle.js'), bundle);
writeFileSync(join(dir, 'bundle.css'), `/* The painted sky lies behind the page and fills the window. The page's own ground must let it through: give
   html the colour "sky" and leave body without a background. */
.sky { position: fixed; inset: 0; z-index: -1; display: block; width: 100%; height: 100%; pointer-events: none; }
`);
writeFileSync(join(dir, 'index.d.ts'), `/** The painted sky: fills the window behind the page, and paints the planet that hangs in it and the word cut into the planet. */
export interface SkyProps {
  /** Which sky: 'zen' (the blue as painted), 'guide' (a green sea), 'stoic' (rust), 'sufi' (violet), 'plain' (next to no colour). Changing it paints the new sky in from the subject outwards. */
  voice: 'zen' | 'guide' | 'stoic' | 'sufi' | 'plain';
  /** The colour of the subject, as #rrggbb: the planet is painted in it, and dots near it and the rings take a little of it. */
  accent: string;
  /** Raise it by one for every letter typed: each sends a ring out from the subject. */
  pulse: number;
  /** True while the page is working on an answer: the sky wheels faster and is stirred round the subject. */
  excited: boolean;
  /** Raise it by one for every question asked: a wave of new paint goes out. */
  asked: number;
  /** A selector for the box of what hangs in the sky and lights it: an empty box, in which the sky paints a planet. Default '.planet-canvas'. */
  subject?: string;
  /** How much of that box's width the planet's disc takes. Default 0.9. */
  disc?: number;
  /** A selector for the box of small words standing on the sky, which is put in shade. Default '.tones'. */
  words?: string;
  /** Whether the sky paints the subject, as a planet of its own dots. False when the page shows something of its own in that box. Default true. */
  planet?: boolean;
  /** A selector for the heading whose word is cut into the planet. The sky paints its letters where the heading has them, and sets the class is-marked on html once it has, for the page to hide its own type. An empty child of the heading is painted as the word's dot, in the accent. Default '.wordmark'. */
  mark?: string;
  /** A selector for what is made of glass: the sky lays a pane of clear glass under each such box (up to four), with the box's own rounded corners. Give the boxes no ground of their own, and cream words. Default '.glass'. */
  glass?: string;
}
export declare function Sky(props: SkyProps): JSX.Element;
`);
console.log(`wrote bundle.js (${Math.round(bundle.length / 1000)} kB), bundle.css and index.d.ts to ${dir}`);
