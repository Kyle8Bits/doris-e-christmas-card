import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { C } from '../config/palette';
import { QUALITY } from '../config/quality';
import type { MotionProfile, QualityTier } from '../config/types';
import { haloTexture } from '../world/materials/halo';
import { mulberry32 } from '../world/placement';
import type { Channel, FireworksState } from './channels';

/*
 * Restrained fireworks, scene 07 and the finale.
 *
 * One Points geometry holds every spark of every burst slot. Launching a burst
 * writes one uniform (uBursts[slot] = origin, launch time). No buffer is
 * reallocated and no geometry is created, which is what makes this affordable on
 * a phone: a launch costs a few float writes, and the shader does the ballistics.
 */

const SLOTS = 6;
/* Sparks per burst at full scale. The tier scales this by fireworkParticleScale. */
const SPARKS_PER_BURST = 90;
const SEED = 0x66697265;
/* Particle lifetime at full length. Each spark lives 0.8x to 1.2x of the
 * clamped value. */
const BASE_LIFE = 2.4;
/* Air drag, as a decay rate on launch speed. Higher means the burst stops sooner. */
const DRAG = 1.1;
const GRAVITY = 3.0;
/* Metres per second of launch speed per metre of scene spread. A scene sets its
 * burst size through `spread`, so the bursts scale with the composition. */
const SPEED_PER_SPREAD = 0.5;
const SPARK_SIZE = 6;
const OPACITY = 0.9;
/* Smallest gap the scheduler will honour. Anything shorter would fire bursts in
 * the same frame and let the loop spin on a zero interval. */
const MIN_GAP = 0.25;
/* The last spark must die before the next burst opens. The 1.25 divisor covers
 * the 1.2x upper bound on per-spark lifetime, so a gap of g gives lifetimes of at
 * most 0.96 g. */
const LIFE_HEADROOM = 1.25;
/* Start time for an idle slot. It is far enough in the past that every spark
 * reads t > life and is culled in the vertex shader. */
const IDLE_START = -1e4;
/* Glow diameter in the reduced variant, as a multiple of spread. The halo's soft
 * rim then sits at roughly the scatter radius. */
const GLOW_SCALE = 1.2;
const MAX_DT = 0.1;
const TWO_PI = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uLife;
uniform float uSpeed;
uniform float uDrag;
uniform float uGravity;
uniform vec3 uGold;
uniform vec3 uCream;
uniform vec4 uBursts[${SLOTS}];
attribute float aBurst;
attribute vec3 aDir;
attribute float aSeed;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vec4 burst = uBursts[int(aBurst + 0.5)];
  float t = uTime - burst.w;
  float life = uLife * (0.8 + 0.4 * aSeed);
  if (t < 0.0 || t > life) {
    // Moved off-screen and zero-sized: idle slots and spent sparks cost no fill.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vTint = vec3(0.0);
    return;
  }

  // Each burst turns about the vertical by an angle keyed on its launch time, so
  // successive bursts do not repeat one shape. Every spark in a burst shares the
  // angle, so the burst stays a single coherent sphere.
  float spin = fract(sin(burst.w * 12.9898) * 43758.5453) * 6.2831853;
  float c = cos(spin);
  float sn = sin(spin);
  vec3 dir = vec3(c * aDir.x - sn * aDir.z, aDir.y, sn * aDir.x + c * aDir.z);

  float v0 = uSpeed * (0.85 + 0.3 * aSeed);
  // Drag decays the speed as v0 * exp(-uDrag t), so the distance travelled is the
  // integral of that, not v0 * t.
  float travel = v0 * (1.0 - exp(-uDrag * t)) / uDrag;
  vec3 p = burst.xyz + dir * travel - 0.5 * vec3(0.0, uGravity, 0.0) * t * t;

  vTint = mix(uGold, uCream, step(0.5, mod(aBurst, 2.0)));
  // Fades in over the first 80 ms so a launch does not flash at full brightness,
  // then dies with the cube of its remaining life so the sparks go out softly.
  float remaining = 1.0 - t / life;
  vAlpha = smoothstep(0.0, 0.08, t) * remaining * remaining * remaining;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // Capped at uSize. Uncapped attenuation lets a spark near the lens cover the
  // screen. See Snow.tsx.
  gl_PointSize = min(uSize * (300.0 / -mvPosition.z), uSize);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  float a = tex.a * vAlpha * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vTint, a);
}
`;

interface Schedule {
  rng: () => number;
  wasActive: boolean;
  generation: number;
  /** Bursts still to launch in the opening volley. */
  pending: number;
  loop: boolean;
  /** Seconds between volley bursts, floored at MIN_GAP. */
  gap: number;
  loopMin: number;
  loopMax: number;
  /** Clock time of the next launch. Infinity when nothing more is scheduled. */
  nextAt: number;
  slot: number;
}

export interface FireworksProps {
  tier: QualityTier;
  profile: MotionProfile;
  state: Channel<FireworksState>;
}

export function Fireworks({ tier, profile, state }: FireworksProps): ReactElement {
  const camera = useThree((s) => s.camera);
  const settings = QUALITY[tier];
  const perBurst = Math.max(1, Math.round(SPARKS_PER_BURST * settings.fireworkParticleScale));
  const maxBursts = Math.min(SLOTS, settings.fireworkBursts);

  const { geometry, material } = useMemo(() => {
    const rng = mulberry32(SEED);
    const total = SLOTS * perBurst;
    const burst = new Float32Array(total);
    const dir = new Float32Array(total * 3);
    const seed = new Float32Array(total);
    for (let b = 0; b < SLOTS; b++) {
      for (let i = 0; i < perBurst; i++) {
        const k = b * perBurst + i;
        // Fibonacci sphere: an even spread, where random directions would clump.
        const y = 1 - ((i + 0.5) / perBurst) * 2;
        const r = Math.sqrt(1 - y * y);
        const phi = i * GOLDEN_ANGLE;
        burst[k] = b;
        dir[k * 3] = Math.cos(phi) * r;
        dir[k * 3 + 1] = y;
        dir[k * 3 + 2] = Math.sin(phi) * r;
        seed[k] = rng();
      }
    }
    const geo = new THREE.BufferGeometry();
    // Unused by the shader, which places each spark itself. Three still needs it
    // to draw the points.
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    geo.setAttribute('aBurst', new THREE.BufferAttribute(burst, 1));
    geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: SPARK_SIZE },
        uLife: { value: BASE_LIFE },
        uSpeed: { value: 0 },
        uDrag: { value: DRAG },
        uGravity: { value: GRAVITY },
        uGold: { value: new THREE.Color(C.gold) },
        uCream: { value: new THREE.Color(C.cream) },
        uBursts: {
          value: Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, IDLE_START)),
        },
        uOpacity: { value: OPACITY },
        uMap: { value: haloTexture() },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    return { geometry: geo, material: mat };
  }, [perBurst]);

  // The reduced variant is a single static glow, not a particle system. Its own
  // material is used because the shared haloAdditive is white, and the authored
  // reduced glow is gold.
  const glowGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const glowMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    map: haloTexture(),
    color: C.gold,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  }), []);

  const sched = useMemo<Schedule>(() => ({
    rng: mulberry32(SEED),
    wasActive: false,
    generation: -1,
    pending: 0,
    loop: false,
    gap: 0,
    loopMin: 0,
    loopMax: 0,
    nextAt: Infinity,
    slot: 0,
  }), []);

  const pointsRef = useRef<THREE.Points>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
    glowGeometry.dispose();
    glowMaterial.dispose();
  }, [geometry, material, glowGeometry, glowMaterial]);

  useFrame((_, delta) => {
    const s = state.current;
    const points = pointsRef.current;
    const glow = glowRef.current;

    if (profile === 'reduced') {
      // No launches and no clock. The glow is placed on the origin and turned to
      // face the lens, so it reads as a light and not as a card.
      if (glow) {
        glow.visible = s.active;
        glow.position.set(s.origin[0], s.origin[1], s.origin[2]);
        glow.scale.setScalar(s.spread * GLOW_SCALE);
        glow.quaternion.copy(camera.quaternion);
      }
      if (points) points.visible = false;
      return;
    }
    if (glow) glow.visible = false;

    const u = material.uniforms;
    const bursts = u.uBursts!.value as THREE.Vector4[];
    u.uTime!.value += Math.min(delta, MAX_DT);
    const now = u.uTime!.value as number;

    if (!s.active) {
      // Draw nothing and launch nothing. Dropping the slots here means a later
      // re-activation cannot replay a burst that was in flight when the scene ended.
      if (points) points.visible = false;
      if (sched.wasActive) {
        sched.wasActive = false;
        sched.pending = 0;
        sched.loop = false;
        sched.nextAt = Infinity;
        for (const b of bursts) b.w = IDLE_START;
      }
      return;
    }
    if (points) points.visible = true;

    if (!sched.wasActive || s.generation !== sched.generation) {
      sched.wasActive = true;
      sched.generation = s.generation;
      sched.pending = Math.min(s.count, maxBursts);
      sched.gap = Math.max(s.interval, MIN_GAP);
      sched.loop = s.maxInterval > 0;
      sched.loopMin = Math.max(s.minInterval, MIN_GAP);
      sched.loopMax = Math.max(s.maxInterval, sched.loopMin);

      // The interval must exceed the particle lifetime, so one burst is always
      // gone before the next opens. The lifetime is clamped to fit the shortest
      // gap that can occur. A single-burst scene with no loop has no gap, so it
      // keeps the full lifetime.
      let shortest = Infinity;
      if (sched.pending > 1) shortest = sched.gap;
      if (sched.loop) shortest = Math.min(shortest, sched.loopMin);
      u.uLife!.value = Math.min(BASE_LIFE, shortest / LIFE_HEADROOM);
      u.uSpeed!.value = s.spread * SPEED_PER_SPREAD;

      sched.nextAt = sched.pending > 0 || sched.loop ? now : Infinity;
    }

    if (now >= sched.nextAt) {
      // One launch per frame at most. A stalled frame therefore cannot queue a
      // flurry of bursts to catch up.
      const slot = sched.slot;
      sched.slot = (slot + 1) % SLOTS;
      const angle = sched.rng() * TWO_PI;
      const reach = Math.sqrt(sched.rng()) * s.spread;
      // The launch itself: one uniform write.
      bursts[slot].set(
        s.origin[0] + Math.cos(angle) * reach,
        s.origin[1],
        s.origin[2] + Math.sin(angle) * reach,
        now,
      );

      if (sched.pending > 0) {
        sched.pending -= 1;
        if (sched.pending > 0) {
          sched.nextAt = now + sched.gap;
        } else if (sched.loop) {
          sched.nextAt = now + sched.loopMin + sched.rng() * (sched.loopMax - sched.loopMin);
        } else {
          sched.nextAt = Infinity;
        }
      } else if (sched.loop) {
        sched.nextAt = now + sched.loopMin + sched.rng() * (sched.loopMax - sched.loopMin);
      }
    }
  });

  // Sparks are displaced in the shader from each burst's origin, which the CPU
  // bounding sphere cannot see. Culling would test the wrong volume and the
  // display would vanish from some camera angles, so it is turned off.
  return (
    <>
      <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />
      <mesh ref={glowRef} geometry={glowGeometry} material={glowMaterial} visible={false} />
    </>
  );
}
