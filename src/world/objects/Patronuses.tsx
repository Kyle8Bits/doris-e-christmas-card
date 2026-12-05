import { useEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { buildPatronus } from '../geometry/patronus';
import {
  createPatronusMaterial,
  createPatronusPoolMaterial,
  tickPatronusMaterial,
} from '../materials/patronus';
import { patronusPlacements } from '../placement';

/* Distance band over which a creature manifests. It is wide on purpose: the
 * point is that you see it standing there as you come down the road, not that
 * it appears when you arrive. */
const FADE_FAR = 72;
const FADE_NEAR = 44;

/** How far the head drops to graze, radians. */
const GRAZE_PITCH = 0.95;
/** Fraction of the graze cycle spent with the head down. */
const GRAZE_HOLD = 0.42;

/* An animal turns its head, not its whole neck. Past this it would have to
 * turn its body, and a head that swivels further reads as a doll rather than a
 * creature. */
const MAX_HEAD_YAW = 1.15;

/* How fast the head settles toward its target. Slow enough to read as a
 * decision rather than a snap, fast enough that you catch it noticing you. */
const HEAD_EASE = 3.2;

/* The single blue light. One, not five: a point light per creature would take
 * the scene from three lights to eight and multiply the per-fragment lighting
 * loop on a renderer that is already fill-rate bound. Because the five are
 * spread along the whole journey, never two of them are near at once, so one
 * light that follows whichever is closest is indistinguishable from five. The
 * creatures further off are sold by their ground pool instead. */
const LIGHT_COLOUR = '#8FD0FF';
const LIGHT_DISTANCE = 17;
const LIGHT_MAX = 2.6;
/** Beyond this the light contributes nothing worth the shader cost. */
const LIGHT_RANGE = 15;

const _toCam = new THREE.Vector3();
const _headWorld = new THREE.Vector3();

interface Built {
  parts: ReturnType<typeof buildPatronus>;
  material: THREE.ShaderMaterial;
  pool: THREE.Material;
  poolSize: number;
  phase: number;
  grazePeriod: number;
  noticeRange: number;
  position: readonly [number, number, number];
  rotationY: number;
  scale: number;
}

/**
 * Five creatures of light beside the road, grazing and lifting their heads to
 * watch whoever is passing.
 *
 * One `useFrame` drives all five rather than one each. That is not only cheaper
 * — it is what makes "whichever is nearest" a single comparison instead of five
 * components negotiating over one shared light.
 *
 * Mounted unconditionally, including its light, at every quality tier. The tier
 * may change mid-session when the frame monitor downgrades, and changing the
 * *number* of lights in a scene re-links every lit material in it, which would
 * stall exactly when the device is already struggling. So the tier reduces what
 * is drawn, never how many lights exist.
 */
export function Patronuses({ quality }: { quality: QualityTier }): ReactElement {
  const built = useMemo<Built[]>(
    () =>
      patronusPlacements().map((p) => {
        const parts = buildPatronus(p.species);
        return {
          parts,
          material: createPatronusMaterial(p.seed),
          pool: createPatronusPoolMaterial(),
          // Wide enough to read as spill rather than a disc under the feet.
          poolSize: parts.length * p.scale * 2.6,
          // Spread by seed so the five never graze in step.
          phase: ((p.seed % 997) / 997) * p.grazePeriod,
          grazePeriod: p.grazePeriod,
          noticeRange: p.noticeRange,
          position: p.position,
          rotationY: p.rotationY,
          scale: p.scale,
        };
      }),
    [],
  );

  const groups = useRef<(THREE.Group | null)[]>([]);
  const heads = useRef<(THREE.Group | null)[]>([]);
  const light = useRef<THREE.PointLight>(null);
  /* Current head angles, eased toward their targets. Kept here rather than read
   * back off the Object3D so the easing cannot drift with render order. */
  const yaw = useRef<Float32Array>(new Float32Array(built.length));
  const pitch = useRef<Float32Array>(new Float32Array(built.length));

  useEffect(
    () => () => {
      /* Materials only. The geometries are cached per species inside
       * buildPatronus and shared by every mount, so disposing them here would
       * hand the next mount a dead buffer - and StrictMode runs this cleanup
       * once immediately after the first mount, so "the next mount" is always.
       * The same shape of bug once left the card silent on every device. */
      for (const b of built) {
        b.material.dispose();
        b.pool.dispose();
      }
    },
    [built],
  );

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    // A long frame must not let the head jump; the director clamps dt for the
    // same reason.
    const dt = Math.min(delta, 1 / 20);

    let bestIndex = -1;
    let bestDist = Infinity;
    let bestPresence = 0;

    for (let i = 0; i < built.length; i++) {
      const b = built[i]!;
      const group = groups.current[i];
      const head = heads.current[i];
      if (!group || !head) continue;

      _toCam.copy(state.camera.position).sub(group.position);
      const dist = _toCam.length();

      // 1 inside FADE_NEAR, 0 beyond FADE_FAR.
      const presence =
        dist <= FADE_NEAR ? 1 : dist >= FADE_FAR ? 0 : (FADE_FAR - dist) / (FADE_FAR - FADE_NEAR);

      tickPatronusMaterial(b.material, t, presence);
      group.visible = presence > 0;
      if (presence <= 0) continue;

      /* ── graze, or watch ──
       *
       * The cycle runs whether or not anyone is looking, so a creature is
       * already mid-graze when it comes into view rather than starting its
       * performance on cue. Being noticed interrupts it. */
      const watching = dist < b.noticeRange;
      const cycle = ((t + b.phase) % b.grazePeriod) / b.grazePeriod;
      const down = cycle < GRAZE_HOLD ? Math.sin((cycle / GRAZE_HOLD) * Math.PI) : 0;

      const targetPitch = watching ? 0 : down * GRAZE_PITCH;

      let targetYaw = 0;
      if (watching) {
        // Bearing to the camera in the animal's own frame. The body stays put:
        // only the head turns, which is why it is clamped.
        const bearing = Math.atan2(_toCam.x, _toCam.z) - b.rotationY;
        const wrapped = Math.atan2(Math.sin(bearing), Math.cos(bearing));
        targetYaw = Math.max(-MAX_HEAD_YAW, Math.min(MAX_HEAD_YAW, wrapped));
      }

      const k = 1 - Math.exp(-HEAD_EASE * dt);
      yaw.current[i] += (targetYaw - yaw.current[i]!) * k;
      pitch.current[i] += (targetPitch - pitch.current[i]!) * k;
      head.rotation.set(pitch.current[i]!, yaw.current[i]!, 0);

      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
        bestPresence = presence;
      }
    }

    const lamp = light.current;
    if (!lamp) return;
    if (bestIndex < 0 || bestDist > LIGHT_RANGE) {
      lamp.intensity = 0;
      return;
    }
    const group = groups.current[bestIndex]!;
    const b = built[bestIndex]!;
    // At the chest rather than the feet, so the snow brightens under the body
    // and the legs cast the spill outward.
    _headWorld.set(0, b.parts.height * b.scale * 0.55, 0).add(group.position);
    lamp.position.copy(_headWorld);
    // Falls off with distance as well as presence, so walking away dims it
    // rather than switching it off.
    lamp.intensity = LIGHT_MAX * bestPresence * (1 - bestDist / LIGHT_RANGE);
  });

  const showPools = QUALITY[quality].contactShadows;

  return (
    <>
      {built.map((b, i) => (
        <group
          key={i}
          ref={(el) => {
            groups.current[i] = el;
          }}
          position={b.position as unknown as [number, number, number]}
          rotation={[0, b.rotationY, 0]}
          scale={b.scale}
        >
          <mesh geometry={b.parts.body} material={b.material} />
          <group
            ref={(el) => {
              heads.current[i] = el;
            }}
            position={b.parts.headPivot as unknown as [number, number, number]}
          >
            <mesh geometry={b.parts.head} material={b.material} />
          </group>

          {showPools ? (
            <mesh material={b.pool} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
              <planeGeometry args={[b.poolSize, b.poolSize]} />
            </mesh>
          ) : null}
        </group>
      ))}

      {/* Never inside a tier conditional — see the component comment. */}
      <pointLight
        ref={light}
        color={LIGHT_COLOUR}
        distance={LIGHT_DISTANCE}
        decay={2}
        intensity={0}
      />
    </>
  );
}
