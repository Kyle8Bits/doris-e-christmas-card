import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../config/palette';
import { QUALITY } from '../config/quality';
import type { MotionProfile, QualityTier } from '../config/types';
import { haloTexture } from '../world/materials/halo';
import { mulberry32 } from '../world/placement';
import type { Channel, MotesState } from './channels';

/**
 * Golden motes: slow, sparse light drifting through the village air.
 *
 * Every mote's motion lives in the vertex shader, as in Snow.tsx. The buffer is
 * allocated once at the full tier budget and never resized. Density is a uniform
 * compared against each mote's rank, so a tap that changes density writes one
 * float instead of reallocating a buffer mid-story, which is a frame hitch at
 * exactly the moment the user is watching.
 */
const VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uTotal;
uniform float uCount;
uniform vec3 uCentre;
uniform float uRadius;
attribute float aIndex;
attribute vec3 aSeed;
varying float vAlpha;
void main() {
  // A mote fades over the unit of count it crosses, so a density change never
  // pops a whole mote on or off.
  float on = clamp(uCount - aIndex * uTotal, 0.0, 1.0);

  float speed = 0.035 + aSeed.x * 0.03;
  float phase = aSeed.y * 6.2831853;
  float rise = fract(aSeed.z + uTime * speed);

  // The horizontal radius pinches in toward the top and bottom of the volume, so
  // the field is sphere-ish. The rise wraps from top back to bottom; the edge
  // term below is zero at the wrap, so the wrap is never seen.
  float ny = rise * 2.0 - 1.0;
  float horiz = sqrt(max(0.0, 1.0 - ny * ny));
  vec3 p = uCentre + vec3(position.x * horiz, ny, position.z * horiz) * uRadius;

  float ang = uTime * (0.2 + aSeed.x * 0.1) + phase;
  p.x += sin(ang) * uRadius * 0.06;
  p.z += cos(ang) * uRadius * 0.06;

  float edge = sin(rise * 3.1415927);
  float falloff = 1.0 - smoothstep(0.6, 1.0, length(p - uCentre) / uRadius);
  vAlpha = on * edge * falloff;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // Capped at uSize. Uncapped attenuation lets a mote near the lens cover the
  // screen and turns this into a full-screen blended pass. See Snow.tsx.
  gl_PointSize = min(uSize * (300.0 / -mvPosition.z), uSize);
  if (vAlpha <= 0.0) gl_PointSize = 0.0;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  float a = tex.a * vAlpha * uOpacity;
  if (a < 0.01) discard;
  // A white-hot core over the gold, so a mote reads as light and not as paint.
  gl_FragColor = vec4(mix(uColor, vec3(1.0), tex.a * 0.25), a);
}
`;

/* Fixed seed: the visual-regression screenshots depend on where every mote starts. */
const SEED = 0x6d6f7465;
/* The centre, radius and count settle over this many seconds after a scene change. */
const EASE_SECONDS = 0.8;
/* Clamp so a backgrounded tab does not wind the motes forward on return. */
const MAX_DT = 0.1;

/* Module-level scratch: the eased centre is lerped toward this every frame. */
const scratchCentre = new THREE.Vector3();

export interface MagicParticlesProps {
  tier: QualityTier;
  profile: MotionProfile;
  state: Channel<MotesState>;
}

export function MagicParticles({ tier, profile, state }: MagicParticlesProps): ReactElement {
  const budget = QUALITY[tier].motes;

  const { geometry, material } = useMemo(() => {
    const rng = mulberry32(SEED);
    const pos = new Float32Array(budget * 3);
    const index = new Float32Array(budget);
    const seed = new Float32Array(budget * 3);
    for (let i = 0; i < budget; i++) {
      // Rejection sampling inside the unit ball. The shader scales by uRadius, so
      // the seed only has to be inside the ball, not the world volume.
      let x = 0;
      let y = 0;
      let z = 0;
      do {
        x = rng() * 2 - 1;
        y = rng() * 2 - 1;
        z = rng() * 2 - 1;
      } while (x * x + y * y + z * z > 1);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      index[i] = i / budget;
      seed[i * 3] = rng();
      seed[i * 3 + 1] = rng();
      seed[i * 3 + 2] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aIndex', new THREE.BufferAttribute(index, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));

    // Start at the channel's current values, so a mount mid-scene does not
    // sweep the field in from the default volume.
    const initial = state.current;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 6 },
        uTotal: { value: budget },
        uCount: { value: initial.density * budget },
        uCentre: { value: new THREE.Vector3(...initial.centre) },
        uRadius: { value: initial.radius },
        uColor: { value: new THREE.Color(C.gold) },
        uOpacity: { value: 0.6 },
        uMap: { value: haloTexture() },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      // Opaque geometry still rejects occluded glow fragments early.
      depthTest: true,
      toneMapped: false,
    });
    return { geometry: geo, material: mat };
  }, [budget, state]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((_, delta) => {
    const u = material.uniforms;
    const s = state.current;
    const dt = Math.min(delta, MAX_DT);
    // Reduced motion keeps the motes on screen but never advances the clock, so
    // they hang where they were placed. They are atmosphere, and removing them
    // would change the composition, not just the motion.
    if (profile !== 'reduced') u.uTime!.value += dt;

    // Exponential smoothing with tau a third of EASE_SECONDS: the value is within
    // about 5% of its target once EASE_SECONDS has passed.
    const k = 1 - Math.exp(-dt / (EASE_SECONDS / 3));
    scratchCentre.set(s.centre[0], s.centre[1], s.centre[2]);
    (u.uCentre!.value as THREE.Vector3).lerp(scratchCentre, k);
    u.uRadius!.value += (s.radius - u.uRadius!.value) * k;
    u.uCount!.value += (s.density * budget - u.uCount!.value) * k;
  });

  // The shader places every mote from uCentre and uRadius, which the CPU never
  // reads. Three's bounding sphere comes from the unit-ball seeds, so culling
  // would test the wrong volume and the field would vanish whenever the centre
  // moved out of that sphere. Culling is off, which is correct for a few hundred
  // points.
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
