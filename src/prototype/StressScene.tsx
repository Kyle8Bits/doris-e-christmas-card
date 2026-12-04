import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { PineForest } from './PineForest';
import { Snowfall } from './Snowfall';
import { InstancedLanterns } from './Glow';

export interface StressSceneProps {
  treeCount: number;
  snowCount: number;
  lanternCount: number;
  aerial: boolean;
}

const TOUR_SECONDS = 16;

const CAMERA_PATH: THREE.Vector3[] = [
  new THREE.Vector3(0, 1.8, 15),
  new THREE.Vector3(1.2, 1.7, 4),
  new THREE.Vector3(4.5, 1.6, -8),
  new THREE.Vector3(7.2, 1.55, -17),
  new THREE.Vector3(7, 1.55, -22),
  new THREE.Vector3(5.5, 1.6, -32),
  new THREE.Vector3(-2.5, 1.6, -42),
  new THREE.Vector3(0.6, 2.1, -58),
];

const AERIAL_POS = new THREE.Vector3(46, 78, 26);
const AERIAL_LOOK = new THREE.Vector3(-2, 3, -118);
const reusableLook = new THREE.Vector3();
const reusableTangent = new THREE.Vector3();

export function StressScene({ treeCount, snowCount, lanternCount, aerial }: StressSceneProps) {
  const camera = useThree((s) => s.camera);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(CAMERA_PATH), []);
  const elapsed = useRef(0);

  const lanternPositions = useMemo<[number, number, number][]>(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < lanternCount; i++) {
      const t = lanternCount > 1 ? i / (lanternCount - 1) : 0;
      out.push([i % 2 === 0 ? -4.5 : 4.5, 2.2, -t * 120]);
    }
    return out;
  }, [lanternCount]);

  useFrame((_, delta) => {
    if (aerial) {
      camera.position.copy(AERIAL_POS);
      camera.up.set(0, 1, 0);
      camera.lookAt(AERIAL_LOOK);
      return;
    }

    elapsed.current += delta;
    // One 16 s cycle: 0 -> 1 over the first 8 s, then 1 -> 0 over the next 8 s.
    const phase = (elapsed.current / TOUR_SECONDS) % 1;
    const forward = phase < 0.5;
    const t = forward ? phase * 2 : (1 - phase) * 2;

    curve.getPointAt(t, camera.position);

    // Look along the tangent rather than at a sampled point further along the
    // curve. A sampled look-ahead clamps to the same point as the camera at
    // t = 0 and t = 1, which makes lookAt() degenerate and snaps the camera.
    // The tangent is always unit length, so this can never degenerate.
    curve.getTangentAt(t, reusableTangent);
    if (!forward) reusableTangent.negate();
    reusableLook.copy(camera.position).add(reusableTangent);
    camera.up.set(0, 1, 0);
    camera.lookAt(reusableLook);
  });

  return (
    <>
      {aerial ? (
        <fog attach="fog" args={['#E8C580', 40, 520]} />
      ) : (
        <fog attach="fog" args={['#0E1E30', 8, 120]} />
      )}
      <color attach="background" args={['#081525']} />

      <hemisphereLight args={['#243B54', '#12273E', 0.6]} />
      <directionalLight position={[-28, 34, 18]} intensity={0.55} color="#F6F1E7" castShadow={false} />
      <pointLight
        position={[0, 6, -40]}
        intensity={aerial ? 2.6 : 1.2}
        distance={48}
        decay={2}
        color="#E8C580"
      />

      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[400, 400, 1, 1]} />
        <meshLambertMaterial color="#243B54" />
      </mesh>

      <PineForest count={treeCount} spread={aerial ? 260 : 120} />
      <Snowfall count={snowCount} />
      <InstancedLanterns positions={lanternPositions} />
    </>
  );
}
