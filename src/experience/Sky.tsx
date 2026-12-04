import { useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SCENES } from '../config/scenes';
import { useExperience } from '../state/useExperience';

/**
 * A single inverted sphere with a three-stop vertical gradient and a procedural
 * starfield. One draw call, 1024 triangles, zero textures, zero downloads.
 *
 * drei's <Sky> was rejected: it is a Preetham daylight scattering model, which
 * is the wrong look for a midnight card, and it runs a scattering integral over
 * a near-full-screen surface. A cubemap was rejected too: six textures to
 * download and hold, no per-scene animation without nine sets, and visible
 * banding under compression.
 *
 * The ordered dither on the output is not decoration. A smooth three-stop
 * gradient bands badly on cheap AMOLED panels, which is exactly the hardware
 * this has to look good on.
 */
const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform float uStars;
uniform float uTime;
varying vec3 vWorld;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 dir = normalize(vWorld);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  // Two smoothsteps rather than a linear ramp: the horizon stop needs to sit
  // low and tight or the whole sky reads as a flat wash.
  vec3 col = mix(uHorizon, uMid, smoothstep(0.42, 0.62, h));
  col = mix(col, uTop, smoothstep(0.60, 0.95, h));

  // Procedural stars, denser higher up, twinkling slowly.
  if (uStars > 0.001 && dir.y > 0.02) {
    vec2 cell = floor(dir.xz * 220.0 / max(dir.y, 0.25));
    float r = hash(cell);
    if (r > 0.9972) {
      float tw = 0.65 + 0.35 * sin(uTime * 1.7 + r * 100.0);
      col += vec3(1.0, 0.98, 0.92) * uStars * tw * smoothstep(0.02, 0.35, dir.y);
    }
  }

  // Ordered dither, ~1/255, to break gradient banding on cheap panels.
  float d = hash(gl_FragCoord.xy) - 0.5;
  col += d * 0.0039;

  gl_FragColor = vec4(col, 1.0);
}
`;

export function Sky(): ReactElement {
  const { state } = useExperience();
  const target = SCENES[state.sceneIndex] ?? SCENES[0];

  const uniforms = useMemo(() => {
    const s = SCENES[0]!.lighting.sky;
    return {
      uTop: { value: new THREE.Color(s.top) },
      uMid: { value: new THREE.Color(s.mid) },
      uHorizon: { value: new THREE.Color(s.horizon) },
      uStars: { value: s.starIntensity },
      uTime: { value: 0 },
    };
  }, []);

  const scratch = useMemo(() => new THREE.Color(), []);

  useFrame((_, delta) => {
    const s = target!.lighting.sky;
    const k = 1 - Math.exp(-delta / 0.55);
    uniforms.uTime.value += delta;
    uniforms.uTop.value.lerp(scratch.set(s.top), k);
    uniforms.uMid.value.lerp(scratch.set(s.mid), k);
    uniforms.uHorizon.value.lerp(scratch.set(s.horizon), k);
    uniforms.uStars.value += (s.starIntensity - uniforms.uStars.value) * k;
  });

  const matRef = useRef<THREE.ShaderMaterial>(null);

  return (
    <mesh renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[600, 32, 16]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  );
}
