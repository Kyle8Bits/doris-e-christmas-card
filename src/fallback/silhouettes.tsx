// Inline SVG scenery for the 2D fallback. No external assets, no WebGL.
//
// Every shape is generated from fixed numbers (a seeded LCG for the pine rows),
// so a re-render or a reload draws exactly the same scenery.
//
// All silhouettes share one viewBox (1200 x 400) and stretch to fill their
// parent (preserveAspectRatio="none"). Overlays such as lit windows or tree
// lights are placed by converting the exported viewBox coordinates to
// percentages of the same box, so they stay on the art at every aspect ratio.

import type { CSSProperties, ReactElement } from 'react';

export interface SilhouetteProps {
  className?: string;
  style?: CSSProperties;
}

interface PathSpec {
  readonly d: string;
  /** Use even-odd fill so sub-paths become holes (windows, the bridge arch). */
  readonly evenodd?: boolean;
}

/* ─────────── deterministic geometry helpers ─────────── */

/** Small seeded LCG. Same seed, same sequence, so the scenery never reshuffles. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A row of triangular pines along the baseline (y = 400). */
function pineRow(opts: {
  count: number;
  x0: number;
  x1: number;
  minH: number;
  maxH: number;
  halfWidthRatio: number;
  seed: number;
}): string {
  const rnd = lcg(opts.seed);
  const step = (opts.x1 - opts.x0) / (opts.count - 1);
  let d = '';
  for (let i = 0; i < opts.count; i++) {
    const cx = opts.x0 + i * step + (rnd() - 0.5) * step * 0.3;
    const h = opts.minH + rnd() * (opts.maxH - opts.minH);
    const hw = h * opts.halfWidthRatio;
    const tip = 400 - h;
    d += `M${cx.toFixed(1)} ${tip.toFixed(1)}L${(cx + hw).toFixed(1)} 400L${(cx - hw).toFixed(1)} 400Z`;
  }
  return d;
}

/* ─────────── village geometry (shared with lit-window overlays) ─────────── */

const COTTAGE_X = [30, 228, 412, 604, 792, 990] as const;
const COTTAGE_W = 120;
const BODY_TOP = 332;
const ROOF_APEX = 282;

/** Window top-left corners, relative to a cottage's left edge. */
const WINDOW_DX = [16, 68] as const;
const WINDOW_SIZE = 18;
const WINDOW_TOP = 352;

/** Centre of every window in viewBox units. Used to place lit-window glows. */
export const VILLAGE_WINDOW_CENTRES: readonly { readonly x: number; readonly y: number }[] =
  COTTAGE_X.flatMap((x) =>
    WINDOW_DX.map((dx) => ({ x: x + dx + WINDOW_SIZE / 2, y: WINDOW_TOP + WINDOW_SIZE / 2 })),
  );

function villageBodies(): string {
  let d = '';
  for (const x of COTTAGE_X) {
    d += `M${x} ${BODY_TOP}H${x + COTTAGE_W}V400H${x}Z`;
    for (const dx of WINDOW_DX) {
      const wx = x + dx;
      d += `M${wx} ${WINDOW_TOP}H${wx + WINDOW_SIZE}V${WINDOW_TOP + WINDOW_SIZE}H${wx}Z`;
    }
  }
  return d;
}

function villageRoofs(): string {
  let d = '';
  for (const x of COTTAGE_X) {
    d += `M${x - 12} ${BODY_TOP}L${x + COTTAGE_W / 2} ${ROOF_APEX}L${x + COTTAGE_W + 12} ${BODY_TOP}Z`;
  }
  return d;
}

/* ─────────── big tree geometry (shared with tree-light overlays) ─────────── */

const TREE_TIERS = [
  { apex: 46, base: 170, halfWidth: 120 },
  { apex: 120, base: 262, halfWidth: 170 },
  { apex: 200, base: 350, halfWidth: 220 },
] as const;

/** Star position in viewBox units, centred on the tree's apex. */
export const BIG_TREE_STAR = { x: 600, y: 30 } as const;

/** Tree light positions in viewBox units, all inside the stacked tiers. */
export const BIG_TREE_LIGHTS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 560, y: 96 }, { x: 640, y: 100 },
  { x: 520, y: 170 }, { x: 600, y: 160 }, { x: 680, y: 172 },
  { x: 500, y: 246 }, { x: 580, y: 236 }, { x: 640, y: 252 }, { x: 700, y: 246 },
  { x: 540, y: 330 }, { x: 620, y: 330 },
];

function bigTreeD(): string {
  let d = '';
  for (const t of TREE_TIERS) {
    d += `M600 ${t.apex}L${600 + t.halfWidth} ${t.base}L${600 - t.halfWidth} ${t.base}Z`;
  }
  // Trunk. Same winding as the tiers, so the union fills under nonzero.
  d += 'M588 350H612V400H588Z';
  return d;
}

/* ─────────── precomputed path data ─────────── */

const PINE_RIDGE_D = pineRow({ count: 14, x0: -10, x1: 1210, minH: 120, maxH: 210, halfWidthRatio: 0.32, seed: 3 });
const PINE_RIDGE_DENSE_D = pineRow({ count: 22, x0: -20, x1: 1220, minH: 170, maxH: 300, halfWidthRatio: 0.3, seed: 7 });

const BRIDGE_D = (() => {
  // Deck, railing, abutments and an arch opening underneath.
  let d = 'M0 280H1200V296H0Z';
  d += 'M0 262H1200V268H0Z';
  for (let x = 0; x < 1200; x += 60) d += `M${x} 268H${x + 6}V280H${x}Z`;
  d += 'M0 296H1200V400H0Z';
  d += 'M120 400Q600 220 1080 400Z'; // evenodd turns this into the arch opening
  return d;
})();

const RIDGE_LINE_D =
  'M0 120L150 136L300 168L450 200L600 226L750 246L900 266L1050 284L1200 302V400H0Z';

const MOUNTAIN_D =
  'M0 400V262L160 120L262 196L420 40L560 190L700 92L860 222L1000 62L1140 200L1200 150V400Z';

const VILLAGE_BODIES_D = villageBodies();
const VILLAGE_ROOFS_D = villageRoofs();
const BIG_TREE_D = bigTreeD();

/* ─────────── shared renderer ─────────── */

function Silhouette({
  className,
  style,
  paths,
}: SilhouetteProps & { readonly paths: readonly PathSpec[] }): ReactElement {
  return (
    <svg
      className={className}
      style={{ display: 'block', ...style }}
      viewBox="0 0 1200 400"
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((p, i) => (
        <path key={i} d={p.d} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} />
      ))}
    </svg>
  );
}

/* ─────────── the silhouettes ─────────── */

/** ~14 triangular pines of varying height along the bottom. */
export function PineRidge(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: PINE_RIDGE_D }]} />;
}

/** ~22 overlapping, taller pines. Overlap is fine under nonzero fill. */
export function PineRidgeDense(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: PINE_RIDGE_DENSE_D }]} />;
}

/** Flat deck, railing posts, and a shallow arch opening under the deck. */
export function BridgeSilhouette(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: BRIDGE_D, evenodd: true }]} />;
}

/** A single rising hill profile, higher on the left. */
export function RidgeLine(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: RIDGE_LINE_D }]} />;
}

/** Five overlapping jagged peaks. */
export function MountainRange(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: MOUNTAIN_D }]} />;
}

/** Six cottages: a body, a triangular roof and two window holes each. */
export function VillageRow(props: SilhouetteProps): ReactElement {
  return (
    <Silhouette
      {...props}
      paths={[
        { d: VILLAGE_BODIES_D, evenodd: true },
        { d: VILLAGE_ROOFS_D },
      ]}
    />
  );
}

/** A stacked-triangle conifer. The star is a glow overlay at BIG_TREE_STAR. */
export function BigTree(props: SilhouetteProps): ReactElement {
  return <Silhouette {...props} paths={[{ d: BIG_TREE_D }]} />;
}
