import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { flakeTexture } from '../world/materials/halo';
import { QUALITY } from '../config/quality';
import type { MotionProfile, QualityTier } from '../config/types';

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
 */
const VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uBox;
uniform float uWind;
uniform vec3 uOrigin;
attribute float aSpeed;
attribute float aPhase;
#include <fog_pars_vertex>
void main() {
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
  /** 0..1, from the scene's snowfall event. */
  density: number;
  windX: number;
  box?: number;
  size?: number;
}

export function Snow({ tier, profile, density, windX, box = 70, size = 7 }: SnowProps): ReactElement | null {
  const camera = useThree((s) => s.camera);
  const budget = QUALITY[tier].snowNear;
  const count = Math.max(0, Math.round(budget * density));

  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * box;
      pos[i * 3 + 1] = Math.random() * box;
      pos[i * 3 + 2] = (Math.random() - 0.5) * box;
      speed[i] = 0.5 + Math.random();
      phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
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
        uWind: { value: windX },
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
  }, [count, box, size, windX]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((_, delta) => {
    // Reduced motion keeps snow present but still: the world should look like
    // winter, not like nothing is there.
    if (profile !== 'reduced') material.uniforms.uTime!.value += delta;
    const origin = material.uniforms.uOrigin!.value as THREE.Vector3;
    const snap = box * 0.5;
    origin.set(
      Math.round(camera.position.x / snap) * snap,
      Math.round((camera.position.y - box * 0.35) / snap) * snap,
      Math.round(camera.position.z / snap) * snap,
    );
  });

  if (count === 0) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
