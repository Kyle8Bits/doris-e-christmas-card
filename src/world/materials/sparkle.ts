import * as THREE from 'three';

/*
 * Twinkling point material for the tree's ornament sparkles.
 *
 * PointsMaterial cannot vary size or alpha per point. This shader reads both from
 * attributes (aSize, aAlpha) and a per-point colour (aColor), so the caller
 * rewrites those attributes in useFrame to animate each point independently.
 */

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Capped, so a sparkle near the lens does not become a screen-sized quad.
  gl_PointSize = min(aSize * 40.0 / -mv.z, 24.0);
}
`;

const FRAG = /* glsl */ `
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  gl_FragColor = vec4(vColor, smoothstep(0.5, 0.0, d) * vAlpha * uOpacity);
}
`;

/** Additive, depth-free sparkle material. Set `uniforms.uOpacity.value` to fade the whole set. */
export function createSparkleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
