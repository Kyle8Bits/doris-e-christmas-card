import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { flakeTexture } from '../world/materials/halo';
import { QUALITY } from '../config/quality';
import type { MotionProfile, QualityTier } from '../config/types';
import type { Channel, SnowState } from '../environment/channels';

/**
 * Snowfall. Every flake's motion lives in the vertex shader, so the CPU cost is
 * one uniform write per frame regardless of count.
 *
 * The gl_PointSize cap is the important line. Size attenuation without a cap is
 * how a particle system silently turns into two extra full-screen passes: a
 * flake a metre from the lens covers a quarter of the viewport, and blending
 * reads as well as writes. Fill rate, not triangle count, is what this design
 * spends its mobile budget on.
 *
 * The emission box follows the camera on a grid snap so the field never runs
 * out ahead of a 200 m journey, and snapping rather than tracking continuously
 * keeps flakes from appearing to swim with the camera.
 *
 * DENSITY IS A UNIFORM, NOT A BUFFER LENGTH. The buffer is allocated once at
 * the tier's full budget and `uFill` hides the tail of it. An earlier version
 * sized the buffer to `budget * density` and rebuilt it whenever density
 * changed, which was survivable only while density was a constant per scene:
 * once the environment layer began ramping it over seconds, that memo would
 * have reallocated three buffers and relinked nothing-changed geometry on every
 * single frame of every transition. Sizing a GPU buffer from an animated value
 * is the bug; the fix is to animate a uniform instead.
 */
const VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uBox;
uniform float uWind;
uniform float uFill;
uniform vec3 uOrigin;
attribute float aSpeed;
attribute float aPhase;
attribute float aIndex;
#include <fog_pars_vertex>
void main() {
  // Above the fill line this flake does not exist. Collapsing it to a
  // degenerate point outside clip space is the cheapest way to drop a vertex:
  // no branchy fragment work, and nothing is rasterised.
  if (aIndex > uFill) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float span = uBox;
  float fall = mod(position.y - uTime * aSpeed * 2.2, span);
  float sway = sin(uTime * 0.5 + aPhase) * 0.6 + uWind * uTime * 0.8;
  vec3 p = vec3(
    mod(position.x + sway + uOrigin.x + span * 0.5, span) - span * 0.5 + uOrigin.x,
    fall + uOrigin.y,
    mod(position.z + uOrigin.z + span * 0.5, span) - span * 0.5 + uOrigin.z
  );
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = min(uSize * (300.0 / -mvPosition.z), uSize);
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
#include <fog_pars_fragment>
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  float a = tex.a * uOpacity;
  if (a < 0.05) discard;
  gl_FragColor = vec4(tex.rgb * uColor, a);
  #include <fog_fragment>
}
`;

export interface SnowProps {
  tier: QualityTier;
  profile: MotionProfile;
  /** Density (0..1 of the tier budget) and lateral wind, ramped by the
   *  environment layer from each scene's authored snowfall event. */
  state: Channel<SnowState>;
  box?: number;
  size?: number;
}

/** Deterministic, so the visual-regression screenshots are comparable. */
function hash01(i: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function Snow({
  tier,
  profile,
  state,
  box = 70,
  size = 7,
}: SnowProps): ReactElement {
  const camera = useThree((s) => s.camera);
  const budget = QUALITY[tier].snowNear;

  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(budget * 3);
    const speed = new Float32Array(budget);
    const phase = new Float32Array(budget);
    const index = new Float32Array(budget);
    for (let i = 0; i < budget; i++) {
      pos[i * 3] = (hash01(i * 4 + 1) - 0.5) * box;
      pos[i * 3 + 1] = hash01(i * 4 + 2) * box;
      pos[i * 3 + 2] = (hash01(i * 4 + 3) - 0.5) * box;
      speed[i] = 0.5 + hash01(i * 4 + 4);
      phase[i] = hash01(i * 4 + 5) * Math.PI * 2;
      // Normalised position in the buffer. The flakes are already in a
      // random spatial order, so hiding the tail thins the field evenly
      // rather than emptying one corner of it.
      index[i] = budget > 1 ? i / (budget - 1) : 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aIndex', new THREE.BufferAttribute(index, 1));
    // Instance-independent: the shader wraps everything, so a fixed, generous
    // sphere stops three from culling the field when the camera looks up.
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), box * 1.5);

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uTime: { value: 0 },
        uSize: { value: size },
        uBox: { value: box },
        uWind: { value: 0 },
        uFill: { value: 0 },
        uOrigin: { value: new THREE.Vector3() },
        uMap: { value: flakeTexture() },
        uColor: { value: new THREE.Color('#F6F1E7') },
        uOpacity: { value: 0.85 },
      },
      fog: true,
      transparent: true,
      depthWrite: false,
    });
    return { geometry: geo, material: mat };
  }, [budget, box, size]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((_, delta) => {
    // Reduced motion keeps snow present but still: the world should look like
    // winter, not like nothing is there.
    if (profile !== 'reduced') material.uniforms.uTime!.value += delta;

    const snow = state.current;
    material.uniforms.uFill!.value = snow.density;
    material.uniforms.uWind!.value = snow.windX;

    const origin = material.uniforms.uOrigin!.value as THREE.Vector3;
    const snap = box * 0.5;
    origin.set(
      Math.round(camera.position.x / snap) * snap,
      Math.round((camera.position.y - box * 0.35) / snap) * snap,
      Math.round(camera.position.z / snap) * snap,
    );
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
