import { useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SCENES } from '../config/scenes';
import { C } from '../config/palette';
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
uniform float uAurora;
uniform float uVillage;
uniform float uTime;
uniform vec3 uAuroraCool;
uniform vec3 uAuroraViolet;
uniform vec3 uGold;
uniform vec3 uAmber;
uniform vec3 uCream;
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

  // Aurora: three soft curtains in the upper-middle sky. Gated and faded in from
  // dir.y 0.08 upward, so nothing near the fog line is touched. The horizon stop
  // must keep matching fogColor exactly, and this keeps the seam clean.
  float ay = dir.y;
  if (uAurora > 0.001 && ay > 0.08) {
    float warp = sin(dir.x * 2.1 + uTime * 0.07) * 0.035 + sin(dir.z * 3.3 - uTime * 0.05) * 0.025;
    float c1 = 1.0 - smoothstep(0.0, 0.06, abs(ay - (0.30 + warp)));
    float c2 = 1.0 - smoothstep(0.0, 0.05, abs(ay - (0.42 - warp * 0.8)));
    float c3 = 1.0 - smoothstep(0.0, 0.04, abs(ay - (0.22 + warp * 0.5)));
    // Slow streaks along azimuth give the curtains structure without a noise octave.
    float ray = 0.7 + 0.3 * sin(dir.x * 11.0 + uTime * 0.21 + warp * 20.0);
    float band = (0.9 * c1 + 0.6 * c2 + 0.4 * c3) * ray;
    // Violet creeps in toward the upper edge, cold green-cyan below it.
    vec3 aCol = mix(uAuroraCool, uAuroraViolet, smoothstep(0.36, 0.48, ay));
    float fadeH = smoothstep(0.08, 0.26, ay);
    // Additive, and the starfield is added after this so stars still read through.
    col += aCol * band * fadeH * uAurora * 0.10;
  }

  // Village glow: a warm lobe low toward -Z, where the village square sits. The
  // sky sphere is centred on the world origin, so vWorld is already a world
  // direction and the horizontal bearing is just -dir.z. The cosine is taken
  // without acos/atan, and the lobe is gated to dir.y > 0 so the horizon stop
  // is never warmed.
  if (uVillage > 0.001 && ay > 0.0) {
    float az = -dir.z * inversesqrt(max(dir.x * dir.x + dir.z * dir.z, 1e-4));
    float side = smoothstep(-0.2, 1.0, az);
    float low = 1.0 - smoothstep(0.0, 0.42, ay);
    float rise = smoothstep(0.0, 0.04, ay);
    // Light pollution is whitest at the horizon and warms as it climbs.
    vec3 warm = mix(uGold, uAmber, smoothstep(0.05, 0.3, ay));
    warm = mix(uCream, warm, smoothstep(0.0, 0.1, ay));
    col += warm * (low * low * side * rise * uVillage * 0.24);
  }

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
      uAurora: { value: s.aurora ?? 0 },
      uVillage: { value: s.villageGlow ?? 0 },
      uAuroraCool: { value: new THREE.Color('#6FB5A8') },
      uAuroraViolet: { value: new THREE.Color('#8A7BB8') },
      uGold: { value: new THREE.Color(C.gold) },
      uAmber: { value: new THREE.Color(C.amber) },
      uCream: { value: new THREE.Color(C.cream) },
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
    uniforms.uAurora.value += ((s.aurora ?? 0) - uniforms.uAurora.value) * k;
    uniforms.uVillage.value += ((s.villageGlow ?? 0) - uniforms.uVillage.value) * k;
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
