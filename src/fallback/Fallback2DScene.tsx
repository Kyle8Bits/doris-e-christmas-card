// The 2D visual plate for the fallback. Sky, three parallax layers, ground.
//
// Lights are CSS glows (a radial div with a box-shadow), not images. Silhouettes
// come from ./silhouettes. Nothing in this folder touches three.js or the world
// modules, so this loads when WebGL is broken.

import { AnimatePresence, motion } from 'motion/react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { C } from '../config/palette';
import type { MotionProfile, SceneConfig } from '../config/types';
import {
  BIG_TREE_LIGHTS,
  BIG_TREE_STAR,
  BigTree,
  BridgeSilhouette,
  MountainRange,
  PineRidge,
  PineRidgeDense,
  RidgeLine,
  VILLAGE_WINDOW_CENTRES,
  VillageRow,
} from './silhouettes';

export interface Fallback2DSceneProps {
  scene: SceneConfig;
  previousScene: SceneConfig | null;
  profile: MotionProfile;
}

/* ─────────── timing and parallax constants ─────────── */

type Ease = [number, number, number, number];
const EASE: Ease = [0.22, 0.61, 0.36, 1];
/** Matches the 1.2 s plate cross-fade in the 3D path. */
const TRAVEL: { duration: number; ease: Ease } = { duration: 1.2, ease: EASE };

/** Largest horizontal shift of the nearest layer, in vw. Layers are 8vw wider than the screen per side. */
const MAX_PAN_VW = 6;
/** Z-distance that counts as a full pan. Scene moves are 15 to 200 units. */
const PAN_SCALE_Z = 40;

/** Depth weights. Further layers move less, which is what makes it read as depth. */
const DEPTH_FAR = 0.35;
const DEPTH_MID = 0.65;
const DEPTH_NEAR = 1;

const GLOW_SHADOW = '0 0 12px 4px rgba(232,197,128,0.5)';

/* ─────────── sky ─────────── */

function skyGradient(s: SceneConfig): string {
  const { top, mid, horizon } = s.lighting.sky;
  return `linear-gradient(180deg, ${top} 0%, ${mid} 55%, ${horizon} 100%)`;
}

/* ─────────── travel ─────────── */

/**
 * Forward travel along the journey, derived from camera.from to camera.to on the
 * z axis. The journey runs toward -Z, so a positive value means the camera moved
 * further along. A 'live' start pose has no fixed z, so it uses the previous
 * scene's end pose.
 */
function panOf(scene: SceneConfig, previous: SceneConfig | null): number {
  const fromZ =
    scene.camera.from === 'live'
      ? (previous?.camera.to[2] ?? scene.camera.to[2])
      : scene.camera.from[2];
  const dz = fromZ - scene.camera.to[2];
  return Math.max(-1, Math.min(1, dz / PAN_SCALE_Z));
}

/**
 * Horizontal offset for a layer at a given depth. Under reduced motion every
 * layer stays put, and the scene cross-fades with no translation.
 */
function layerX(pan: number, depth: number, reduced: boolean): string {
  if (reduced) return '0vw';
  return `${(-pan * depth * MAX_PAN_VW).toFixed(2)}vw`;
}

/* ─────────── primitives ─────────── */

interface BoxProps {
  style?: CSSProperties;
  children?: ReactNode;
}

/** An absolutely positioned box. Percent positions inside it map to viewBox coordinates. */
function Box({ style, children }: BoxProps): ReactElement {
  return (
    <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, ...style }}>
      {children}
    </div>
  );
}

interface GlowSpec {
  left: string;
  top: string;
  size: number;
  tone?: 'gold' | 'cream';
  dim?: number;
}

function glowStyle({ left, top, size, tone = 'gold', dim = 1 }: GlowSpec): CSSProperties {
  return {
    position: 'absolute',
    left,
    top,
    width: size,
    height: size,
    marginLeft: -size / 2,
    marginTop: -size / 2,
    borderRadius: '50%',
    background: tone === 'gold' ? C.gold : C.cream,
    boxShadow: GLOW_SHADOW,
    opacity: dim,
    pointerEvents: 'none',
  };
}

/** A lantern, a light in a window, or a tree light. The 2D path's glow. */
function Glow(spec: GlowSpec): ReactElement {
  return <div aria-hidden="true" style={glowStyle(spec)} />;
}

/** Glows on every lit window of a VillageRow drawn in the same box. */
function LitWindows({ size, dim = 0.95 }: { size: number; dim?: number }): ReactElement {
  return (
    <>
      {VILLAGE_WINDOW_CENTRES.map((w, i) => (
        <Glow key={i} left={`${w.x / 12}%`} top={`${w.y / 4}%`} size={size} dim={dim} />
      ))}
    </>
  );
}

/**
 * One firework spark. Under full motion it scales 0 to 1 while fading out, on a
 * loop with a stagger. Under reduced motion it is a static glow.
 */
function Spark({ left, top, size, delay, reduced }: GlowSpec & { delay: number; reduced: boolean }): ReactElement {
  const style = glowStyle({ left, top, size, tone: 'cream' });
  if (reduced) {
    return <div aria-hidden="true" style={{ ...style, opacity: 0.6 }} />;
  }
  return (
    <motion.div
      aria-hidden="true"
      style={style}
      initial={{ scale: 0, opacity: 1 }}
      animate={{ scale: 1, opacity: 0 }}
      transition={{ duration: 2, ease: 'easeOut', repeat: Infinity, repeatDelay: 1.4, delay }}
    />
  );
}

const SPARKS_PER_BURST = 6;
const SPARK_RADIUS_PX = 34;

/** A firework burst: sparks arranged in a ring around a centre point (in % of the plate). */
function Burst({ cx, cy, delay, reduced }: { cx: number; cy: number; delay: number; reduced: boolean }): ReactElement {
  return (
    <>
      {Array.from({ length: SPARKS_PER_BURST }, (_, k) => {
        const a = (k / SPARKS_PER_BURST) * Math.PI * 2;
        const left = `calc(${cx}% + ${(Math.cos(a) * SPARK_RADIUS_PX).toFixed(1)}px)`;
        const top = `calc(${cy}% + ${(Math.sin(a) * SPARK_RADIUS_PX).toFixed(1)}px)`;
        return <Spark key={k} left={left} top={top} size={6} delay={delay} reduced={reduced} />;
      })}
    </>
  );
}

/** A pale ice band across the river, above the ground. */
function IceBand(): ReactElement {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: '-8vw',
        right: '-8vw',
        bottom: '13%',
        height: '3.5%',
        borderRadius: 999,
        background:
          'linear-gradient(90deg, transparent, rgba(246, 241, 231, 0.35) 22%, rgba(246, 241, 231, 0.35) 78%, transparent)',
        pointerEvents: 'none',
      }}
    />
  );
}

/** The snow-coloured ground band with a soft top edge. */
function Ground(): ReactElement {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: '14%',
        background: `linear-gradient(180deg, transparent 0%, ${C.snow} 45%)`,
        opacity: 0.9,
        pointerEvents: 'none',
      }}
    />
  );
}

/** A parallax layer. Its colour is set here so the silhouettes can use currentColor. */
interface LayerProps {
  x: string;
  fromX: string;
  height: string;
  color: string;
  opacity?: number;
  children?: ReactNode;
}

function Layer({ x, fromX, height, color, opacity = 1, children }: LayerProps): ReactElement {
  return (
    <motion.div
      initial={{ x: fromX }}
      animate={{ x }}
      transition={TRAVEL}
      style={{
        position: 'absolute',
        left: '-8vw',
        right: '-8vw',
        bottom: 0,
        height,
        color,
        opacity,
        pointerEvents: 'none',
      }}
    >
      {children}
    </motion.div>
  );
}

/* ─────────── plate art, one builder per fallbackPlate ─────────── */

interface PlateArt {
  /** Layer 2, drawn in winterMuted. */
  mid: ReactNode;
  /** Layer 1, drawn in midnight. */
  near: ReactNode;
  /** Full-plate, unparallaxed extras such as the ice band and sky fireworks. */
  ambient: ReactNode;
}

type PlateBuilder = (reduced: boolean) => PlateArt;

const forestEntrance: PlateBuilder = () => ({
  mid: (
    <>
      <Box><PineRidge /></Box>
      <Glow left="22%" top="38%" size={7} />
      <Glow left="78%" top="44%" size={7} />
    </>
  ),
  near: <Box><PineRidge /></Box>,
  ambient: null,
});

const forestDeep: PlateBuilder = () => ({
  mid: (
    <>
      <Box><PineRidgeDense /></Box>
      <Glow left="18%" top="36%" size={7} />
      <Glow left="50%" top="28%" size={7} />
      <Glow left="82%" top="40%" size={7} />
    </>
  ),
  near: <Box><PineRidgeDense /></Box>,
  ambient: null,
});

const bridgeRiver: PlateBuilder = () => ({
  mid: <Box><PineRidge /></Box>,
  near: <Box><BridgeSilhouette /></Box>,
  ambient: <Box><IceBand /></Box>,
});

const ridgeLookback: PlateBuilder = () => ({
  mid: (
    <>
      <Box><PineRidge /></Box>
      {/* Receding lanterns: smaller and dimmer toward the left. */}
      {[0, 1, 2, 3, 4].map((i) => (
        <Glow key={i} left={`${8 + 16 * i}%`} top={`${52 - 2 * i}%`} size={4 + i} dim={0.35 + 0.16 * i} />
      ))}
    </>
  ),
  near: <Box><RidgeLine /></Box>,
  ambient: null,
});

const vistaVillage: PlateBuilder = () => ({
  mid: (
    <>
      {/* Warm glow behind the distant village. It sits earlier in the DOM, so the art paints over it. */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '18%',
          right: '18%',
          top: '26%',
          bottom: '6%',
          background:
            'radial-gradient(ellipse at 50% 65%, rgba(232, 197, 128, 0.45), rgba(232, 197, 128, 0) 65%)',
          pointerEvents: 'none',
        }}
      />
      <Box style={{ left: '28%', right: '28%', top: '34%' }}>
        <VillageRow />
        <LitWindows size={3.5} />
      </Box>
    </>
  ),
  near: <Box><RidgeLine /></Box>,
  ambient: null,
});

const villageStreet: PlateBuilder = () => ({
  mid: (
    <Box style={{ left: '2%', right: '2%', top: '30%' }}>
      <VillageRow />
      <LitWindows size={4} />
    </Box>
  ),
  near: (
    <Box>
      <VillageRow />
      <LitWindows size={6} />
    </Box>
  ),
  ambient: null,
});

const squareTree: PlateBuilder = () => ({
  mid: (
    <Box style={{ left: '2%', right: '2%', top: '30%' }}>
      <VillageRow />
      <LitWindows size={4} />
    </Box>
  ),
  near: (
    <Box style={{ left: '30%', right: '30%' }}>
      <BigTree />
      {BIG_TREE_LIGHTS.map((p, i) => (
        <Glow key={i} left={`${p.x / 12}%`} top={`${p.y / 4}%`} size={5} tone="cream" />
      ))}
      <Glow left={`${BIG_TREE_STAR.x / 12}%`} top={`${BIG_TREE_STAR.y / 4}%`} size={14} />
    </Box>
  ),
  ambient: null,
});

const skyFireworks: PlateBuilder = (reduced) => ({
  mid: (
    <Box style={{ left: '2%', right: '2%', top: '30%' }}>
      <VillageRow />
      <LitWindows size={4} />
    </Box>
  ),
  near: (
    <Box style={{ left: '30%', right: '30%' }}>
      <BigTree />
      <Glow left={`${BIG_TREE_STAR.x / 12}%`} top={`${BIG_TREE_STAR.y / 4}%`} size={14} />
    </Box>
  ),
  ambient: (
    <Box>
      <Burst cx={24} cy={20} delay={0} reduced={reduced} />
      <Burst cx={50} cy={12} delay={1.1} reduced={reduced} />
      <Burst cx={76} cy={22} delay={2.2} reduced={reduced} />
    </Box>
  ),
});

const aerialWorld: PlateBuilder = () => ({
  mid: (
    <>
      <Box style={{ top: 0, bottom: '46%' }}><MountainRange /></Box>
      <Box style={{ top: '44%' }}><PineRidge /></Box>
      <Box style={{ left: '30%', right: '30%', top: '66%' }}>
        <VillageRow />
        <LitWindows size={3.5} />
      </Box>
      {/* Everything lit, wide and calm. */}
      <Glow left="30%" top="70%" size={6} />
      <Glow left="60%" top="62%" size={6} />
      <Glow left="84%" top="74%" size={6} />
    </>
  ),
  near: null,
  ambient: null,
});

const PLATES: Readonly<Record<string, PlateBuilder>> = {
  'forest-entrance': forestEntrance,
  'forest-deep': forestDeep,
  'bridge-river': bridgeRiver,
  'ridge-lookback': ridgeLookback,
  'vista-village': vistaVillage,
  'village-street': villageStreet,
  'square-tree': squareTree,
  'sky-fireworks': skyFireworks,
  'aerial-world': aerialWorld,
};

/* ─────────── the plate ─────────── */

export function Fallback2DScene({ scene, previousScene, profile }: Fallback2DSceneProps): ReactElement {
  const reduced = profile === 'reduced';

  // Sky: the previous gradient sits underneath, and the new one fades in on top.
  // The outgoing layer holds at full opacity while the incoming one fades in, so
  // the two gradients cross-fade without a dip to black.
  const underlay = previousScene ?? scene;

  // Parallax: the resting pan for this scene, and the pan it slides from.
  const pan = panOf(scene, previousScene);
  const startPan = previousScene ? panOf(previousScene, null) : pan;

  const build = PLATES[scene.fallbackPlate] ?? PLATES['forest-entrance'];
  const art = build(reduced);

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 0, background: skyGradient(underlay) }} />
      <AnimatePresence initial={false}>
        <motion.div
          key={`sky-${scene.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1 }}
          transition={TRAVEL}
          style={{ position: 'absolute', inset: 0, background: skyGradient(scene) }}
        />
      </AnimatePresence>

      <AnimatePresence initial={false}>
        <motion.div
          key={`plate-${scene.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1 }}
          transition={TRAVEL}
          style={{ position: 'absolute', inset: 0 }}
        >
          {/* Far: the least travel. Colour is winterDeep at 0.55 opacity, as the brief asks. */}
          <Layer
            x={layerX(pan, DEPTH_FAR, reduced)}
            fromX={layerX(startPan, DEPTH_FAR, reduced)}
            height="60%"
            color={C.winterDeep}
            opacity={0.55}
          >
            <Box><MountainRange /></Box>
          </Layer>

          {/* Mid: plate-specific. */}
          <Layer
            x={layerX(pan, DEPTH_MID, reduced)}
            fromX={layerX(startPan, DEPTH_MID, reduced)}
            height="44%"
            color={C.winterMuted}
          >
            {art.mid}
          </Layer>

          {/* Near: the most travel. */}
          <Layer
            x={layerX(pan, DEPTH_NEAR, reduced)}
            fromX={layerX(startPan, DEPTH_NEAR, reduced)}
            height="32%"
            color={C.midnight}
          >
            {art.near}
          </Layer>

          {art.ambient}
          <Ground />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
