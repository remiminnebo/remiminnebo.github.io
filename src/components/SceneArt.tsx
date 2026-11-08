import type { ReactNode } from 'react';
import type { Tone } from '../lib/api.ts';

/*
 * The five painted scenes. Every scene is drawn on the same 1600 x 900 sheet,
 * dead-on and mirror-symmetrical about x = 800, and anchored to the bottom of
 * the stage (xMidYMax slice), so the sky is what gets cropped on a wide stage
 * and the edges are what get cropped on a phone. Everything that matters sits
 * between x = 180 and x = 1420.
 *
 * Each sheet has two flats, as in a paper theatre: the backdrop (sky and far
 * scenery) and the ground row (the cut-out in front). On a scene change the
 * ground row drops away and the next one rises into place. Fills only, no
 * outlines: these are painted flats, not drawings. Full-width shapes run from
 * x = -120 to 1720 so the pointer parallax never shows an edge.
 */

const INK = '#2b1a2f';
const RED = '#c8413a';
const RED_DEEP = '#a3312e';

/** Cloud-pruned pine: a trunk with three pads, the zen garden's lollipop tree. */
function Niwaki({ cx }: { cx: number }) {
  return (
    <g>
      <rect x={cx - 6} y={548} width={12} height={254} fill="#5b6b53" />
      <ellipse cx={cx} cy={700} rx={74} ry={34} fill="#6e9367" />
      <ellipse cx={cx} cy={628} rx={56} ry={28} fill="#6e9367" />
      <ellipse cx={cx} cy={566} rx={38} ry={22} fill="#6e9367" />
    </g>
  );
}

function MossGarden() {
  return (
    <>
      <g className="scene-back">
        <g className="scene-drift-far">
          <rect x={-120} width={1840} height={900} fill="#f5c9c9" />
          <circle cx={800} cy={610} r={150} fill="#fce6cf" />
          <path d="M-120 660C120 560 420 545 600 615C690 650 910 650 1000 615C1180 545 1480 560 1720 660V900H-120Z" fill="#c7d2ac" />
          <path d="M-120 742C160 680 470 670 640 712C720 732 880 732 960 712C1130 670 1440 680 1720 742V900H-120Z" fill="#a5bb8f" />
        </g>
      </g>
      <g className="scene-front">
        <g className="scene-drift-near">
          <path d="M-120 800C300 784 560 780 800 782C1040 780 1300 784 1720 800V900H-120Z" fill="#7f9d74" />
          <Niwaki cx={290} />
          <Niwaki cx={1310} />
          <ellipse cx={505} cy={778} rx={62} ry={38} fill="#5f855b" />
          <ellipse cx={1095} cy={778} rx={62} ry={38} fill="#5f855b" />
          <ellipse cx={800} cy={846} rx={300} ry={34} fill="#eee3d1" />
          {[236, 170, 104].map((rx) => (
            <ellipse key={rx} cx={800} cy={846} rx={rx} ry={rx * 0.115} fill="none" stroke="#d8c6a9" strokeWidth={3} />
          ))}
          <ellipse cx={800} cy={841} rx={40} ry={16} fill="#6f7e69" />
        </g>
      </g>
    </>
  );
}

/** A harbour light at the end of a pier: red to port, green to starboard. */
function PierLight({ x, colour }: { x: number; colour: string }) {
  return (
    <g>
      <circle cx={x + 30} cy={476} r={46} fill="#fff4c8" opacity={0.45} />
      <rect x={x} y={510} width={60} height={262} fill={colour} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={x} y={560 + i * 70} width={60} height={26} fill="#fff7ec" />
      ))}
      <rect x={x + 10} y={456} width={40} height={42} fill="#ffe7a3" />
      <rect x={x + 10} y={456} width={40} height={42} fill="none" stroke={INK} strokeWidth={4} />
      <rect x={x - 12} y={498} width={84} height={12} fill={INK} />
      <path d={`M${x} 456L${x + 30} 422L${x + 60} 456Z`} fill={colour} />
      <rect x={x + 28} y={404} width={4} height={20} fill={INK} />
    </g>
  );
}

function HarbourLights() {
  return (
    <>
      <g className="scene-back">
        <g className="scene-drift-far">
          <rect x={-120} width={1840} height={900} fill="#a9dce3" />
          <circle cx={800} cy={640} r={140} fill="#fff1d0" />
          <rect x={-120} y={640} width={1840} height={260} fill="#5aa5bb" />
          <g fill="#fff1d0" opacity={0.85}>
            <rect x={730} y={664} width={140} height={6} rx={3} />
            <rect x={752} y={690} width={96} height={6} rx={3} />
            <rect x={774} y={716} width={52} height={6} rx={3} />
          </g>
          <g stroke="#8ccad7" strokeWidth={4} strokeLinecap="round" strokeDasharray="70 46">
            <path d="M200 676H660M940 676H1400" />
            <path d="M80 712H700M900 712H1520" strokeDashoffset={40} />
            <path d="M-60 752H1660" strokeDashoffset={18} />
          </g>
        </g>
      </g>
      <g className="scene-front">
        <g className="scene-drift-near">
          <rect x={604} y={812} width={392} height={88} fill="#4e97ad" />
          <rect x={-120} y={772} width={724} height={128} fill="#e6b24a" />
          <rect x={996} y={772} width={724} height={128} fill="#e6b24a" />
          <rect x={-120} y={772} width={724} height={12} fill="#f0c769" />
          <rect x={996} y={772} width={724} height={12} fill="#f0c769" />
          <g fill="#cf9a35">
            {[40, 150, 260, 370, 480].map((x) => (
              <rect key={x} x={x} y={784} width={4} height={116} />
            ))}
            {[40, 150, 260, 370, 480].map((x) => (
              <rect key={-x} x={1600 - x - 4} y={784} width={4} height={116} />
            ))}
          </g>
          <PierLight x={544} colour={RED} />
          <PierLight x={996} colour="#3e9468" />
        </g>
      </g>
    </>
  );
}

const COLUMNS_LEFT = [150, 262, 374, 486, 598];
const COLUMNS = [...COLUMNS_LEFT, ...COLUMNS_LEFT.map((x) => 1600 - x - 56)];

/** The Stoa Poikile, the painted porch the Stoics were named after. */
function PaintedPorch() {
  return (
    <>
      <g className="scene-back">
        <g className="scene-drift-far">
          <rect x={-120} width={1840} height={900} fill="#f2c35b" />
          <circle cx={800} cy={300} r={96} fill="#fae1a0" />
          <rect x={110} y={476} width={1380} height={290} fill="#e3a548" />
          <rect x={86} y={414} width={1428} height={30} fill="#c8653f" />
          <rect x={110} y={444} width={1380} height={34} fill="#fbf3e6" />
          <rect x={110} y={458} width={1380} height={4} fill="#e9dcc5" />
          {COLUMNS.map((x) => (
            <g key={x}>
              <rect x={x - 10} y={478} width={76} height={16} fill="#fbf3e6" />
              <rect x={x} y={494} width={56} height={254} fill="#fdf8f0" />
              <rect x={x + 17} y={500} width={4} height={242} fill="#ece1ce" />
              <rect x={x + 35} y={500} width={4} height={242} fill="#ece1ce" />
              <rect x={x - 8} y={748} width={72} height={14} fill="#fbf3e6" />
            </g>
          ))}
        </g>
      </g>
      <g className="scene-front">
        <g className="scene-drift-near">
          <rect x={62} y={762} width={1476} height={22} fill="#f4e8d2" />
          <rect x={30} y={784} width={1540} height={22} fill="#ead9bd" />
          <rect x={-120} y={806} width={1840} height={94} fill="#c45c37" />
          <g fill="#a94a2c">
            <rect x={-120} y={852} width={1840} height={3} />
            {Array.from({ length: 17 }, (_, i) => (
              <rect key={i} x={i * 100} y={806} width={3} height={94} />
            ))}
          </g>
        </g>
      </g>
    </>
  );
}

function Minaret({ x }: { x: number }) {
  return (
    <g>
      <rect x={x} y={430} width={40} height={384} fill="#f3e9dd" />
      <rect x={x - 10} y={520} width={60} height={12} fill="#2f8c8a" />
      <rect x={x - 6} y={604} width={52} height={10} fill="#2f8c8a" />
      <path d={`M${x} 430L${x + 20} 376L${x + 40} 430Z`} fill="#3fa8a3" />
      <rect x={x + 18} y={348} width={4} height={30} fill="#2f8c8a" />
    </g>
  );
}

function BlueDome() {
  const stars: [number, number, number][] = [
    [420, 182, 4], [260, 318, 3], [600, 122, 3], [180, 150, 3], [520, 252, 2.5],
  ];
  return (
    <>
      <g className="scene-back">
        <g className="scene-drift-far">
          <rect x={-120} width={1840} height={900} fill="#cbb8e2" />
          <circle cx={800} cy={300} r={110} fill="#f5b4bc" />
          <g fill="#fbf2f6">
            {stars.map(([x, y, r]) => (
              <g key={x}>
                <circle cx={x} cy={y} r={r} />
                <circle cx={1600 - x} cy={y} r={r} />
              </g>
            ))}
          </g>
          <ellipse cx={300} cy={664} rx={44} ry={168} fill="#2f6f6c" />
          <ellipse cx={1300} cy={664} rx={44} ry={168} fill="#2f6f6c" />
          <Minaret x={430} />
          <Minaret x={1130} />
          <path d="M650 600A150 150 0 0 1 950 600Z" fill="#3fa8a3" />
          <path d="M800 450V600M800 450C760 490 735 545 728 600M800 450C840 490 865 545 872 600" stroke="#2f8c8a" strokeWidth={4} fill="none" />
          <rect x={797} y={406} width={6} height={46} fill="#2f8c8a" />
          <circle cx={800} cy={400} r={8} fill="#2f8c8a" />
          <rect x={640} y={600} width={320} height={34} fill="#f3e9dd" />
          <rect x={590} y={634} width={420} height={182} fill="#f3e9dd" />
          <path d="M772 816V742A28 28 0 0 1 828 742V816Z" fill="#2f8c8a" />
          <path d="M664 764V716A18 18 0 0 1 700 716V764Z" fill="#2f8c8a" />
          <path d="M900 764V716A18 18 0 0 1 936 716V764Z" fill="#2f8c8a" />
        </g>
      </g>
      <g className="scene-front">
        <g className="scene-drift-near">
          <rect x={-120} y={814} width={1840} height={86} fill="#9c84bf" />
          <rect x={560} y={838} width={480} height={34} rx={3} fill="#4fb3ae" />
          <rect x={612} y={852} width={376} height={4} rx={2} fill="#8fd3cf" />
        </g>
      </g>
    </>
  );
}

function RoomWindow({ x }: { x: number }) {
  return (
    <g>
      <rect x={x} y={330} width={220} height={330} fill="#ffffff" />
      <rect x={x + 16} y={346} width={188} height={298} fill="#bfddee" />
      <rect x={x + 32} y={392} width={70} height={16} rx={8} fill="#e9f4fa" />
      <rect x={x + 118} y={430} width={52} height={14} rx={7} fill="#e9f4fa" />
      <rect x={x + 106} y={346} width={8} height={298} fill="#ffffff" />
      <rect x={x + 16} y={482} width={188} height={8} fill="#ffffff" />
      <rect x={x - 12} y={660} width={244} height={14} fill="#ffffff" />
      <rect x={x - 12} y={674} width={244} height={4} fill="#e2dacd" />
    </g>
  );
}

function WhiteRoom() {
  return (
    <>
      <g className="scene-back">
        <g className="scene-drift-far">
          <rect x={-120} width={1840} height={900} fill="#f4f0ea" />
          <rect x={-120} y={296} width={1840} height={6} fill="#e6dfd4" />
          <RoomWindow x={330} />
          <RoomWindow x={1050} />
        </g>
      </g>
      <g className="scene-front">
        <g className="scene-drift-near">
          <rect x={-120} y={742} width={1840} height={20} fill="#ffffff" />
          <rect x={-120} y={762} width={1840} height={138} fill="#d9c19b" />
          <rect x={-120} y={806} width={1840} height={3} fill="#c9ae85" />
          <rect x={-120} y={852} width={1840} height={3} fill="#c9ae85" />
          <ellipse cx={800} cy={808} rx={96} ry={9} fill="#c7aa80" />
          <rect x={744} y={732} width={12} height={76} fill={RED_DEEP} />
          <rect x={844} y={732} width={12} height={76} fill={RED_DEEP} />
          <rect x={736} y={716} width={128} height={18} rx={3} fill={RED} />
          <rect x={748} y={606} width={12} height={112} fill={RED} />
          <rect x={840} y={606} width={12} height={112} fill={RED} />
          <rect x={742} y={600} width={116} height={18} rx={4} fill={RED} />
          <rect x={760} y={652} width={80} height={10} fill={RED} />
        </g>
      </g>
    </>
  );
}

const ART: Record<Tone, () => ReactNode> = {
  zen: MossGarden,
  guide: HarbourLights,
  stoic: PaintedPorch,
  sufi: BlueDome,
  plain: WhiteRoom,
};

export function SceneArt({ tone, active }: { tone: Tone; active: boolean }) {
  const Art = ART[tone];
  return (
    <svg
      className="scene"
      data-active={active}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <Art />
    </svg>
  );
}
