import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { MotionProfile } from '../config/types';
import { getMaterial } from '../world/materials/registry';
import type { Channel, ShootingStarState } from './channels';

/*
 * One streak, scene 04. The orchestrator owns the timing: this component only
 * draws whatever `progress` it is handed, so the streak cannot drift away from
 * the camera's own clock.
 */

/* Head sprite size, in the same world units as the arc. */
const HEAD_SIZE = 1.6;
/* Tail width is a fraction of the head so the streak stays a line, not a blob. */
const TAIL_WIDTH = 0.7;
/* The tail is this share of the whole arc. A proportion rather than a fixed length
 * so the streak reads the same at any authored distance. */
const TAIL_SHARE = 0.22;
/* Fade windows as shares of progress: a quick ignition, then a long burn-out. */
const FADE_IN_END = 0.15;
const FADE_OUT_START = 0.7;
const EPS = 1e-8;

/* Module-level scratch. Nothing below is allocated inside useFrame. */
const scratchFrom = new THREE.Vector3();
const scratchSpan = new THREE.Vector3();
const scratchDir = new THREE.Vector3();
const scratchToCam = new THREE.Vector3();
const scratchNormal = new THREE.Vector3();
const scratchUp = new THREE.Vector3();
const scratchBasis = new THREE.Matrix4();

/*
 * The envelope drives scale, not alpha. haloAdditive is a shared singleton used
 * by the lanterns, windows and tree, so its opacity cannot be changed here. The
 * halo's own radial falloff is already soft, so a sprite growing from nothing
 * reads as the streak igniting and burning out.
 */
function envelope(progress: number): number {
  const fadeIn = THREE.MathUtils.smoothstep(progress, 0, FADE_IN_END);
  const fadeOut = 1 - THREE.MathUtils.smoothstep(progress, FADE_OUT_START, 1);
  return Math.min(fadeIn, fadeOut);
}

export interface ShootingStarProps {
  profile: MotionProfile;
  state: Channel<ShootingStarState>;
}

export function ShootingStar({ profile, state }: ShootingStarProps): ReactElement {
  const camera = useThree((s) => s.camera);
  const headGeometry = useMemo(() => new THREE.PlaneGeometry(HEAD_SIZE, HEAD_SIZE), []);
  const tailGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const groupRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Mesh>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  // Shared singleton. Never mutate it here: its shader flags are fixed at creation.
  const material = getMaterial('haloAdditive');

  useEffect(() => () => {
    headGeometry.dispose();
    tailGeometry.dispose();
  }, [headGeometry, tailGeometry]);

  useFrame(() => {
    // Reduced motion renders nothing at all. The authored variant omits the streak.
    if (profile === 'reduced') return;
    const group = groupRef.current;
    const head = headRef.current;
    const tail = tailRef.current;
    if (!group || !head || !tail) return;

    const s = state.current;
    scratchFrom.set(s.from[0], s.from[1], s.from[2]);
    scratchSpan.set(s.to[0], s.to[1], s.to[2]).sub(scratchFrom);
    const span = scratchSpan.length();
    if (!s.visible || span < EPS) {
      head.scale.setScalar(0);
      tail.scale.setScalar(0);
      return;
    }

    const progress = THREE.MathUtils.clamp(s.progress, 0, 1);
    const env = envelope(progress);
    scratchDir.copy(scratchSpan).divideScalar(span);
    group.position.copy(scratchFrom).addScaledVector(scratchSpan, progress);

    // Velocity-aligned billboard. Local +X runs along the travel, and the quads
    // turn to face the camera as far as that constraint allows. The basis is
    // built from the camera-facing normal with the travel direction removed, so
    // the tail never goes edge-on to the lens.
    scratchToCam.subVectors(camera.position, group.position);
    scratchNormal.copy(scratchToCam).addScaledVector(scratchDir, -scratchToCam.dot(scratchDir));
    if (scratchNormal.lengthSq() > EPS) {
      scratchNormal.normalize();
      scratchUp.crossVectors(scratchNormal, scratchDir);
      scratchBasis.makeBasis(scratchDir, scratchUp, scratchNormal);
      group.quaternion.setFromRotationMatrix(scratchBasis);
    }

    // The tail trails behind the head: its near end sits on the head, and it runs
    // back along -X.
    const trail = span * TAIL_SHARE * env;
    head.scale.setScalar(env);
    tail.position.set(-trail / 2, 0, 0);
    tail.scale.set(trail, TAIL_WIDTH * env, 1);
  });

  if (profile === 'reduced') return <group />;
  return (
    <group ref={groupRef}>
      <mesh ref={headRef} geometry={headGeometry} material={material} scale={0} />
      <mesh ref={tailRef} geometry={tailGeometry} material={material} scale={0} />
    </group>
  );
}
