import { useEffect, useRef, type ReactElement } from 'react';
import { PerspectiveCamera } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { useExperience } from '../state/useExperience';
import { CameraDirector } from './CameraDirector';

/**
 * The single camera in the scene. The camera is mounted here, not passed to
 * <Canvas camera={...}>, so ownership is structural: the R3F default camera is
 * never used, and this component's camera is the only one the director drives.
 */
export function CameraRig(): ReactElement | null {
  const { refs } = useExperience();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const directorRef = useRef<CameraDirector | null>(null);

  // Build the director once the camera exists, and install it on the shared
  // refs so the provider can drive it. The cleanup runs on unmount and under
  // StrictMode's double effect, which is safe because kill() invalidates any
  // in-flight completion.
  useEffect(() => {
    const camera = cameraRef.current;
    if (camera === null) return undefined;

    // Reports to the transition gate rather than emitting TIMELINE_DONE
    // itself. For most scenes the gate passes it straight through; for the four
    // authored as 'cameraTimelineAndEvents' it also waits on the environment
    // layer, so a tap cannot land early and skip the beat the scene exists to
    // show.
    const director = new CameraDirector(camera, (sceneIndex) => {
      refs.transitionGate.settle('camera', sceneIndex);
    });
    directorRef.current = director;
    refs.cameraDirector = director;

    return () => {
      director.kill();
      if (refs.cameraDirector === director) refs.cameraDirector = null;
      directorRef.current = null;
    };
  }, [refs]);

  // Priority -1 is the only negative priority in the app, and it is deliberate.
  // It must run before every other per-frame system and before the render, so
  // that every system reads this frame's camera and nothing sees a one-frame-
  // stale pose.
  useFrame((_, delta) => {
    directorRef.current?.update(delta);
  }, -1);

  return <PerspectiveCamera ref={cameraRef} makeDefault fov={58} near={0.3} far={900} />;
}
