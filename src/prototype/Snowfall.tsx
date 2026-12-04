import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { createSnowflakeTexture } from './halo';

// Motion lives entirely in the vertex shader. Point size is capped at uSize so
// near flakes cannot grow into full-screen overdraw.
const VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uBox;
attribute float aSpeed;
attribute float aPhase;
#include <fog_pars_vertex>
void main() {
  float y = mod(position.y - uTime * aSpeed * 2.0, uBox * 0.5);
  float x = position.x + sin(uTime * 0.5 + aPhase) * 0.6;
  vec4 mvPosition = modelViewMatrix * vec4(x, y, position.z, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = uSize * (300.0 / -mvPosition.z);
  gl_PointSize = min(gl_PointSize, uSize);
  #include <fog_vertex>
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
#include <fog_pars_fragment>
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(tex.rgb * uColor, tex.a * uOpacity);
  if (gl_FragColor.a < 0.05) discard;
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

export function Snowfall({ count, boxSize = 60 }: { count: number; boxSize?: number }) {
  const { geometry, material } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * boxSize;
      positions[i * 3 + 1] = Math.random() * (boxSize / 2);
      positions[i * 3 + 2] = (Math.random() - 0.5) * boxSize;
      speeds[i] = 0.5 + Math.random();
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      // Fog uniforms must exist on a ShaderMaterial with fog: true, or three crashes refreshing them.
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uTime: { value: 0 },
        uSize: { value: 7.0 },
        uBox: { value: boxSize },
        uMap: { value: createSnowflakeTexture() },
        uColor: { value: new THREE.Color('#F6F1E7') },
        uOpacity: { value: 0.85 },
      },
      fog: true,
      transparent: true,
      depthWrite: false,
    });

    return { geometry: geo, material: mat };
  }, [count, boxSize]);

  // The count/boxSize steppers in the prototype panel re-run the useMemo above.
  // Without this the previous BufferGeometry and ShaderMaterial, and their GPU
  // buffers, leak on every toggle — which would corrupt the memory readings this
  // prototype exists to produce.
  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
  });

  return <points geometry={geometry} material={material} />;
}
