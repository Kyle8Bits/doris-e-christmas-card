import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { QUALITY } from '../../config/quality';
import { LANDMARKS } from '../../config/world';
import type { QualityTier } from '../../config/types';
import type { Channel } from '../../environment/channels';
import { getMaterial } from '../materials/registry';
import { mulberry32 } from '../placement';

/* The channel floor is -2.4 for z in [-77, -64] (see terrainHeight), and the ice
 * sits 0.2 m above it. A 13 m deep sheet centred on z -70.5 spans exactly that
 * band, so the ice never floats past the banks where the channel is carved. */
const ICE_Y = LANDMARKS.riverIceY;
const ICE_W = 140;
const ICE_D = 13;
const ICE_CENTRE_Z = -70.5;

const CRACK_COUNT = 30;
const CRACK_SEED = 0x1f3c;
/* The crack box is 0.03 m tall, so its base sits on the ice. Its centre is
 * still above the ice, which keeps the top faces from z-fighting. */
const CRACK_Y = ICE_Y + 0.015;
/* Cracks spread x in +-50 with z in +-5.5 about the centre. A radius of 51
 * bounds them, including the 0.5 m half-length of each crack. */
const CRACK_BOUNDS = new THREE.Sphere(new THREE.Vector3(0, CRACK_Y, ICE_CENTRE_Z), 51);

/* Sits just above the crack tops, so the sheen never z-fights the ice or cracks. */
const SHEEN_Y = -2.17;
const SHEEN_W = 120;
const SHEEN_D = 11;

const DEEP = new THREE.Color(C.winterDeep);
const MUTED = new THREE.Color(C.winterMuted);
const SNOW = new THREE.Color(C.snow);
const scratch = new THREE.Color();
const dummy = new THREE.Object3D();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Cheap integer hash to [0, 1). Patchy tone without a noise function. */
function hash01(n: number): number {
  let h = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

function buildIce(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(ICE_W, ICE_D, 28, 4);
  g.rotateX(-Math.PI / 2);
  g.translate(0, ICE_Y, ICE_CENTRE_Z);

  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    scratch.copy(DEEP).lerp(MUTED, hash01(i));
    // A cold highlight under the bridge, which crosses the river at x = 0.
    const centre = clamp01(1 - Math.abs(pos.getX(i)) / 12);
    scratch.lerp(SNOW, 0.2 * centre);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

const SHEEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Two sine bands multiplied and raised to a power give sparse glints. Alpha
// fades to zero at the plane edges, so no rectangle shows.
const SHEEN_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColour;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  float a = 0.5 + 0.5 * sin(vUv.x * 46.0 + uTime * 0.35 + 2.0 * sin(vUv.y * 9.0 - uTime * 0.2));
  float b = 0.5 + 0.5 * sin(vUv.y * 17.0 - uTime * 0.28 + vUv.x * 5.0);
  float glint = pow(a * b, 10.0);
  float edgeX = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
  float edgeY = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.8, 1.0, vUv.y));
  // a and b are already the two sine bands above, hence the name alpha.
  float alpha = glint * edgeX * edgeY * 0.5 * uIntensity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColour, alpha);
}
`;

/* Only mounted on tiers with riverSheen, so its useFrame never runs elsewhere. */
function RiverSheen({ intensity }: { intensity: Channel<number> }): ReactElement {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(SHEEN_W, SHEEN_D);
    g.rotateX(-Math.PI / 2);
    g.translate(0, SHEEN_Y, ICE_CENTRE_Z);
    return g;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SHEEN_VERT,
        fragmentShader: SHEEN_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uColour: { value: new THREE.Color(C.cream) },
          // Ramped by the environment layer from scene 02's riverShimmer
          // event: the ice is dull until the camera is on the bridge, then the
          // sheen comes up under it. A constant would make the one scene that
          // is about the frozen river look the same as every other.
          uIntensity: { value: 0 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
        fog: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uIntensity.value = intensity.current;
  });

  return <mesh geometry={geometry} material={material} />;
}

export function FrozenRiver({
  quality,
  shimmer,
}: {
  quality: QualityTier;
  shimmer: Channel<number>;
}): ReactElement {
  const ice = useMemo(() => buildIce(), []);
  const crackGeo = useMemo(() => new THREE.BoxGeometry(0.06, 0.03, 1.0), []);

  useEffect(() => {
    return () => {
      ice.dispose();
      crackGeo.dispose();
    };
  }, [ice, crackGeo]);

  const cracksRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const cracks = cracksRef.current;
    if (!cracks) return;

    const rng = mulberry32(CRACK_SEED);
    for (let i = 0; i < CRACK_COUNT; i++) {
      const x = (rng() * 2 - 1) * 50;
      const z = -76 + rng() * 11;
      const yaw = rng() * Math.PI * 2;
      dummy.position.set(x, CRACK_Y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      cracks.setMatrixAt(i, dummy.matrix);
    }
    cracks.instanceMatrix.needsUpdate = true;
    cracks.boundingSphere = CRACK_BOUNDS;
  }, []);

  return (
    <group>
      <mesh geometry={ice} material={getMaterial('ice')} />
      <instancedMesh
        ref={cracksRef}
        args={[crackGeo, getMaterial('emitterCold'), CRACK_COUNT]}
      />
      {QUALITY[quality].riverSheen && <RiverSheen intensity={shimmer} />}
    </group>
  );
}
