import { useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SCENES } from '../config/scenes';
import { useExperience } from '../state/useExperience';
import { lerpColorInto } from '../lib/lerpColor';

/**
 * The lighting layer. Sole owner of every light, and of fog colour and range.
 *
 * Four lights, for the reasons in docs/SPECS.md 8.5:
 *   - a HemisphereLight, which gives snow a believable up-lit fill for free;
 *   - one DirectionalLight, the moon early and the village spill later, whose
 *     animated position is the main cinematic lever;
 *   - one PointLight at the village, ramped 0 -> 2.6 across scenes 04-08. It is
 *     the emotional payoff: the village physically warms the snow around it;
 *   - one blue PointLight owned by Patronuses, which follows whichever creature
 *     is nearest. It lives there rather than here because its position is
 *     driven by their positions, but it obeys the same rule as the village
 *     light: mounted from frame zero at intensity 0, at every quality tier.
 *
 * The PointLight is mounted from frame zero at intensity 0 rather than being
 * added at scene 04. Changing the light *count* mid-experience re-links every
 * lit material in the scene, which would stall for tens of milliseconds at
 * exactly the moment the user taps.
 *
 * No shadow maps. Contact shadows are decals and ambient occlusion is baked
 * into vertex colours at generation time.
 */
export function Lighting(): ReactElement {
  const { state } = useExperience();
  const target = SCENES[state.sceneIndex] ?? SCENES[0];

  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const pointRef = useRef<THREE.PointLight>(null);
  const fogRef = useRef<THREE.Fog>(null);

  /* Live values, lerped toward the target scene's lighting every frame. Kept in
   * a ref so a colour transition never triggers a React render. */
  const live = useMemo(
    () => ({
      fog: new THREE.Color(SCENES[0]!.lighting.fogColor),
      fogNear: SCENES[0]!.lighting.fogNear,
      fogFar: SCENES[0]!.lighting.fogFar,
      hemiSky: new THREE.Color(SCENES[0]!.lighting.hemi.sky),
      hemiGround: new THREE.Color(SCENES[0]!.lighting.hemi.ground),
      hemiIntensity: SCENES[0]!.lighting.hemi.intensity,
      dirColor: new THREE.Color(SCENES[0]!.lighting.dir.color),
      dirIntensity: SCENES[0]!.lighting.dir.intensity,
      dirPos: new THREE.Vector3(...SCENES[0]!.lighting.dir.position),
      pointIntensity: SCENES[0]!.lighting.villageLight.intensity,
    }),
    [],
  );

  const scratchTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const L = target!.lighting;
    // Frame-rate-independent approach, ~1.1 s to close most of the gap. Slower
    // than the camera on purpose: light should feel like weather, not a switch.
    const k = 1 - Math.exp(-delta / 0.55);

    lerpColorInto(live.fog, `#${live.fog.getHexString()}`, L.fogColor, k);
    live.fogNear += (L.fogNear - live.fogNear) * k;
    live.fogFar += (L.fogFar - live.fogFar) * k;

    lerpColorInto(live.hemiSky, `#${live.hemiSky.getHexString()}`, L.hemi.sky, k);
    lerpColorInto(live.hemiGround, `#${live.hemiGround.getHexString()}`, L.hemi.ground, k);
    live.hemiIntensity += (L.hemi.intensity - live.hemiIntensity) * k;

    lerpColorInto(live.dirColor, `#${live.dirColor.getHexString()}`, L.dir.color, k);
    live.dirIntensity += (L.dir.intensity - live.dirIntensity) * k;
    scratchTarget.set(...L.dir.position);
    live.dirPos.lerp(scratchTarget, k);

    live.pointIntensity += (L.villageLight.intensity - live.pointIntensity) * k;

    const fog = fogRef.current;
    if (fog) {
      fog.color.copy(live.fog);
      fog.near = live.fogNear;
      fog.far = live.fogFar;
    }
    const hemi = hemiRef.current;
    if (hemi) {
      hemi.color.copy(live.hemiSky);
      hemi.groundColor.copy(live.hemiGround);
      hemi.intensity = live.hemiIntensity;
    }
    const dir = dirRef.current;
    if (dir) {
      dir.color.copy(live.dirColor);
      dir.intensity = live.dirIntensity;
      dir.position.copy(live.dirPos);
    }
    const point = pointRef.current;
    if (point) point.intensity = live.pointIntensity;
  });

  const first = SCENES[0]!.lighting;

  return (
    <>
      <fog ref={fogRef} attach="fog" args={[first.fogColor, first.fogNear, first.fogFar]} />
      <hemisphereLight
        ref={hemiRef}
        args={[first.hemi.sky, first.hemi.ground, first.hemi.intensity]}
      />
      <directionalLight
        ref={dirRef}
        position={first.dir.position}
        color={first.dir.color}
        intensity={first.dir.intensity}
        castShadow={false}
      />
      <pointLight
        ref={pointRef}
        position={[0, 6, -200]}
        color="#E8C580"
        intensity={first.villageLight.intensity}
        distance={48}
        decay={2}
      />
    </>
  );
}
