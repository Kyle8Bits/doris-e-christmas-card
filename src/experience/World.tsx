import { useEffect, useMemo, type ReactElement } from 'react';
import {
  Bridge,
  ChimneySmoke,
  ChristmasTree,
  ContactShadows,
  Cottages,
  FrozenRiver,
  Hills,
  Lanterns,
  Mountains,
  PineForest,
  Presents,
  Snowmen,
  SnowPath,
  Terrain,
  VillageProps,
} from '../world';
import { lanternPlacements, windowSlots } from '../world/placement';
import { useExperience } from '../state/useExperience';
import { LAST_SCENE } from '../state/machine';
import type { SceneIndex } from '../config/types';

/**
 * Scene graph composition for the 3D path: one continuous world containing
 * every location in the story, from the forest entrance at z = +6 to the
 * village square at z = -198.
 *
 * Draw order is left to three's own opaque-then-transparent sort rather than
 * explicit renderOrder values. Every additive and multiply layer in here is
 * already `depthWrite: false` with `depthTest: true`, so opaque geometry
 * rejects occluded blended fragments for free; tightening the ordering further
 * is a Phase 8b fill-rate task, to be done against a real device measurement
 * rather than guessed at here.
 */
export function World(): ReactElement {
  const { state, dispatch, refs } = useExperience();
  const quality = state.tier;

  /* ── the illumination channels ──
   *
   * These are plain mutable refs, not React state. The environment layer writes
   * into them and the instanced meshes read them inside useFrame, so a
   * sequential light-up of 24 lanterns or 79 windows never passes through a
   * render. That is what keeps the "no React state updates per frame" rule
   * true during the two scenes that are most visually busy.
   *
   * They are created with useMemo rather than in an effect so they exist on the
   * first render: creating them in an effect would mount the lit objects one
   * render late, which showed up as the lanterns popping in a frame after the
   * forest.
   *
   * Until Phase 6 installs the orchestrator, everything is simply lit, so the
   * village and the tree are visible and can be art-directed. The authored
   * events in scenes.ts are already typed and waiting for a consumer. */
  const lit = useMemo(
    () => ({
      lanterns: { current: new Float32Array(lanternPlacements().length).fill(1) },
      windows: { current: new Float32Array(windowSlots().length).fill(1) },
      treeLights: { current: 1 },
      star: { current: 1 },
      smokeRate: { current: 1 },
    }),
    [],
  );

  useEffect(() => {
    refs.lanternLit = lit.lanterns;
    refs.windowLit = lit.windows;
    refs.treeLights = lit.treeLights;
    refs.starLit = lit.star;
    refs.smokeRate = lit.smokeRate;
    return () => {
      refs.lanternLit = null;
      refs.windowLit = null;
      refs.treeLights = null;
      refs.starLit = null;
      refs.smokeRate = null;
    };
  }, [refs, lit]);

  /* ── readiness ──
   *
   * The state machine refuses to advance into a scene whose geometry is not
   * built, which is what keeps a deferred build from showing a half-made world.
   * The whole world is now constructed synchronously on mount, so declaring the
   * full journey ready is accurate. Phase 8b replaces this with per-zone
   * reporting from a frame-budgeted builder, at which point this becomes a
   * genuine gate rather than a statement of fact. */
  useEffect(() => {
    dispatch({ type: 'SET_READY_THROUGH', sceneIndex: LAST_SCENE as SceneIndex });
    dispatch({ type: 'ASSETS_READY' });
  }, [dispatch]);

  return (
    <>
      {/* Ground, and the horizon that closes it. */}
      <Terrain quality={quality} />
      <Mountains />
      <Hills />
      <SnowPath />

      {/* The river crossing: scenes 02 and 03 are built on this. */}
      <FrozenRiver quality={quality} />
      <Bridge />

      {/* The forest half. */}
      <PineForest quality={quality} />

      {/* The village half. */}
      <VillageProps />
      <Cottages quality={quality} litRef={lit.windows} />
      <Snowmen />
      <Presents />
      <ChristmasTree quality={quality} lightsRef={lit.treeLights} starRef={lit.star} />

      {/* Blended layers last. Contact decals multiply onto the ground and are
          the only thing standing in for a shadow map, so they must be drawn
          after the terrain they darken. */}
      <ContactShadows quality={quality} />
      <Lanterns quality={quality} litRef={lit.lanterns} />
      <ChimneySmoke quality={quality} rateRef={lit.smokeRate} />
    </>
  );
}
