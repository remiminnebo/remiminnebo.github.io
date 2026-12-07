# minnebo.ai, in Painted

minnebo.ai takes its look from Painted, the design language Remi's projects share: a surface made grain by grain
in the colours of real dabs of paint, one lit thing hanging in it, a few quiet words. The language itself (its
rules, its tokens, the paint, the sky as a component) is kept as a design system at
https://claude.ai/artifact/Bmzq7JTAXZawxPYoKndjcF, which only Remi can open until he shares it. Read that first.
This file says only what is this page's own. The system still describes round dots: this page has gone on to
sand, and the system follows once that is settled.

## What this page takes from Painted

- The ground is the painted sky (`src/components/Sky.tsx`), made of `src/assets/palette.png`. Where it cannot be
  painted the ground is the flat `--sky`.
- Words on the sky are cream with a soft shade, and the sky keeps the patch under the voices in shade.
- Panels and notices dim the sky, they do not whiten it. The history and a notice are on paper, with ink.
- With reduced motion each sky is painted once and nothing moves. No sound.

## What is its own

- **It is sand, coarse and shiny.** Everything in the sky is grains in three sizes over a ground of fine sand:
  each a sharp-cornered chip with four or five straight sides, some of them splinters, no two alike. No round
  dots and no pebbles. A chip has a flat top and flat faces falling away from it, each leaning its own way and
  rocking a little, so one face is lit, another in shade, and now and then one glints brightly in the planet's
  light. The whole bed turns slowly round the
  planet, the coarse grains faster than the fine, and faint ripples cross it. Nothing is drawn as a brush stroke.
- **The light is the planet, and it is sand too.** The sky makes it of its own grains: the sky's blue dabs turned
  to the voice's colour, in bands that wind round it as it turns, with dabs of cloud for its land. The clouds
  wheel round it instead of drifting across, the near ones faster, pass behind it, and are lit on the side that
  faces it. `Planet.tsx` is only the box that says where it hangs.
- **No word on the planet.** The name "minnebo.ai" was cut into the planet and has been taken out: the planet
  is whole, and the page's heading is there for a screen reader only (`.unseen`).
- **A sky for each voice**, none the colour of its own planet: zen hangs in the blue as painted, guide in a
  green sea, stoic in rust, sufi in violet, plain in a sky with next to no colour. They are `SKIES` in `Sky.tsx`.
  Choosing a voice paints its sky in from the planet outwards.
- **The question and the answer are on glass, not on paper.** The field and the answer are panes of clear glass
  lying on the sand, and the sky paints them itself (`glass` in `Sky.tsx`; a box marked `.glass` says where a
  pane lies and how round its corners are). Through the flat of a pane the sand is seen where it is, a little
  calmer; at its rounded rim it is seen bent, with what lies just outside drawn in under the edge. The edge that
  faces the planet catches its light, in the voice's colour, and the pane throws a soft shadow away from the
  planet. Where something light lies under a pane (a cloud passing, the planet's edge under the field) the glass
  is smoked there, by as much as the words need: cream on it never falls under 4.5 to 1. No blur is used, and no
  white. Without WebGL a pane is dark glass by itself. The field lies across the foot of the planet, so the
  planet's edge is seen through it.
- **Where the answer is.** On a wide window (1200 px and wider, and wider than high) the answer stands beside the
  planet, to its right and level with it, where it is always in view. On a narrow one the planet, the field and
  the voices stand near the top and the answer is under them. One pane holds the question, the answer and what
  can be done with it; it grows downward only, as far as the window reaches, and a longer answer scrolls inside
  it, fading out at its foot.
- **Nothing moves when a question is sent.** Where the planet, the field and the voices stand is worked out from
  the window alone (`--orb`, `--top`), so nothing re-centres when the field grows a line or an answer comes; what
  comes after a question (`.below`) is no part of their height. The pane for the answer is there at once, with
  the question in it and three dots where the first line will be. Nothing slides in: a pane forms where it lies.
- **Typing sends rings.** Every letter sends a ring of lit grains out from the planet. Asking sends a wave of new
  paint. While the oracle answers, the sky wheels faster.
- **Type**: Inter for the interface, Instrument Serif italic for the question echoed above its answer.
- **How sharp.** The sky paints at up to twice the window's size, to at most four million pixels, and paints
  coarser of itself, down to half as sharp each way, when it falls behind and coarser paint helps; it goes back
  to sharper when it can keep up again.
- Nothing follows the pointer but the sky. No eyes, faces or other pictures form in the sand: that was tried
  three ways and taken out. Where the sky cannot be painted, the planet is a plain disc in the
  voice's colour.

## Keeping the system in step

`node scripts/build-painted.mjs <folder>` packs `Sky.tsx` as the design system's `Sky` component. Run it when
`Sky.tsx` changes and send the three files it writes to the system.
