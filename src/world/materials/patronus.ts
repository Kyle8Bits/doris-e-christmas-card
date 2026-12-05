import * as THREE from 'three';
import { haloTexture } from './halo';

/*
 * Patronus materials: a creature made of moving pale light, and the soft pool
 * that light throws onto the snow beneath it.
 *
 * Both are raw ShaderMaterials, so nothing is applied for free. Fog, tone
 * mapping and output colour conversion are all wired in by hand, and the
 * comments below say where.
 */

const TAU = Math.PI * 2;
const CORE = '#CFE9FF';
const RIM = '#5FA8E8';

/* Fog for light that is only ever added. three's fog chunk mixes the fragment
 * toward fogColor, and adding a mixed colour lifts the scene at distance rather
 * than letting the light recede. So the light is scaled toward black by the same
 * factor, which is what fog means for something that only adds. */
const FOG_FADE = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogAmount = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogAmount = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb *= 1.0 - fogAmount;
#endif
`;

const CREATURE_VERT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vColor;
varying float vDrift;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  // Normalised in the fragment shader: interpolated normals are not unit length.
  vNormalV = normalMatrix * normal;
  vViewV = -mvPosition.xyz;
  vColor = color;
  // A band of brightness climbing the body. Per vertex, because it is a smooth
  // ramp and the interpolator is free; the fragment stage stays cheap.
  vDrift = 0.5 + 0.5 * sin(position.y * 3.5 - uTime * 1.1 + uSeed);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const CREATURE_FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uRim;
uniform float uGlow;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vColor;
varying float vDrift;
#include <fog_pars_fragment>
void main() {
  // abs() is what lets the rim work on DoubleSide back faces: their normal
  // points away from the viewer, so the raw dot product goes negative there.
  float edge = 1.0 - abs(dot(normalize(vNormalV), normalize(vViewV)));
  // Fresnel with p = 2, written as one multiply rather than pow().
  float rim = edge * edge;
  vec3 light = mix(uCore, uRim, rim) * vColor;
  // Base 0.7 keeps the centre pale; the rim climbs past 2.0, which only shows
  // because tone mapping is off for this material.
  float punch = 0.7 + 2.0 * rim;
  gl_FragColor = vec4(light * uGlow * punch * (0.9 + 0.2 * vDrift), 1.0);
  // Raw ShaderMaterial gets neither of these by default. Without them the
  // colour is written as linear, so the pale hexes would display too dark, and
  // toneMapped: false would mean nothing.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${FOG_FADE}
}
`;

/** The creature itself. One instance per animal, because each flickers on its
 *  own phase. Shares one compiled program across instances: three keys programs
 *  by source and defines, and only the uniforms differ. */
export function createPatronusMaterial(seed: number): THREE.ShaderMaterial {
  // The golden-ratio fraction spreads nearby seeds across the cycle, so animals
  // with close seeds still do not pulse together.
  const scaled = seed * 0.6180339887;
  const phase = (scaled - Math.floor(scaled)) * TAU;
  return new THREE.ShaderMaterial({
    vertexShader: CREATURE_VERT,
    fragmentShader: CREATURE_FRAG,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uSeed: { value: phase },
      // Starts at zero so nothing shows before the first tick. Set per frame.
      uGlow: { value: 0 },
      uCore: { value: new THREE.Color(CORE) },
      uRim: { value: new THREE.Color(RIM) },
    },
    // Read by the shader as the `color` attribute. Set here, never after.
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    // Thin legs and ears read better with the far surface contributing too. Additive
    // blending means no sorting problem.
    side: THREE.DoubleSide,
    // Required for the fog below: a raw ShaderMaterial ignores scene fog unless
    // this is true AND the fog uniforms and chunks are present.
    fog: true,
  });
}

const POOL_VERT = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const POOL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColour;
uniform float uOpacity;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float a = texture2D(uMap, vUv).a * uOpacity;
  gl_FragColor = vec4(uColour, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${FOG_FADE}
}
`;

/**
 * The pool of light on the snow under an animal. A flat quad material. The
 * caller orients the quad flat on the snow.
 *
 * WHY THIS EXISTS AS A POOL, NOT A LIGHT. A point light per animal would take
 * the scene from 3 lights to 8 and multiply the per-fragment lighting loop on a
 * renderer that is already fill-rate bound. The pool sells "it is casting light"
 * for the animals that are far away at no lighting cost.
 *
 * The caller fades it with presence by setting `uniforms.uOpacity.value`, in
 * [0, 1]. Not `material.opacity`: a raw ShaderMaterial ignores that property.
 * Starts at 1, so a caller that forgets to drive it shows the pool at full
 * strength rather than hiding it silently.
 */
export function createPatronusPoolMaterial(): THREE.Material {
  return new THREE.ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uMap: { value: haloTexture() },
      uColour: { value: new THREE.Color(CORE) },
      uOpacity: { value: 1 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    fog: true,
  });
}

/** Advance a creature material's animation. Called from one useFrame. */
export function tickPatronusMaterial(m: THREE.ShaderMaterial, elapsed: number, presence: number): void {
  const u = m.uniforms;
  const p = presence < 0 ? 0 : presence > 1 ? 1 : presence;
  const phase = u.uSeed.value as number;
  // Two incommensurate rates, so the flicker never visibly repeats. Computed on
  // the CPU once per material per frame, not per fragment in the shader.
  const pulse =
    1 + 0.05 * Math.sin(elapsed * 0.83 + phase) + 0.025 * Math.sin(elapsed * 1.91 + phase * 1.7);
  u.uTime.value = elapsed;
  u.uGlow.value = p * pulse;
  // Skips the draw entirely at zero presence. visible is not a shader flag, so
  // toggling it does not re-link the program.
  m.visible = p > 0;
}
