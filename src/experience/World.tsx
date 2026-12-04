import { useEffect, type ReactElement } from 'react';
import { Terrain, SnowPath, PineForest, Lanterns } from '../world';
import { lanternPlacements } from '../world/placement';
import { useExperience } from '../state/useExperience';
import { LAST_SCENE } from '../state/machine';
import type { SceneIndex } from '../config/types';

/**
 * Scene graph composition for the 3D path.
 *
 * Phase 3a only: the forest half of the world exists (terrain, path, pines,
 * lanterns). The bridge, ridge detail, village and the big tree are Phase 3b.
 * Until those land, scenes 04-08 travel through the same geometry and carry the
 * story on camera movement, lighting and text alone — which is why the camera
 * and lighting layers were built against the full world layout from the start
 * rather than against what happens to be modelled today.
 */
export function World(): ReactElement {
  const { state, dispatch, refs } = useExperience();
  const quality = state.tier;

  /* The lantern illumination buffer. EnvironmentOrchestrator writes into it and
   * Lanterns reads it inside useFrame, so the sequential light-up never passes
   * through React state. Phase 6 installs the writer; for now the path lanterns
   * are simply lit. */
  const lanternCount = lanternPlacements().length;

  useEffect(() => {
    const lit = new Float32Array(lanternCount).fill(1);
    refs.lanternLit = { current: lit };
    return () => {
      refs.lanternLit = null;
    };
  }, [refs, lanternCount]);

  /* Readiness.
   *
   * The state machine refuses to advance into a scene whose geometry is not
   * built, which is what keeps the deferred build from showing a half-made
   * world. Phase 3b replaces this with real per-zone reporting from the chunked
   * builder; declaring the whole journey ready here is honest only because
   * every scene currently draws the same geometry. */
  useEffect(() => {
    dispatch({ type: 'SET_READY_THROUGH', sceneIndex: LAST_SCENE as SceneIndex });
    dispatch({ type: 'ASSETS_READY' });
  }, [dispatch]);

  return (
    <>
      <Terrain quality={quality} />
      <SnowPath />
      <PineForest quality={quality} />
      {refs.lanternLit ? <Lanterns quality={quality} litRef={refs.lanternLit} /> : null}
    </>
  );
}
