import { useEffect, useMemo, type ReactElement } from 'react';
import {
  Aurora,
  Bridge,
  ChimneySmoke,
  ChristmasTree,
  ContactShadows,
  Cottages,
  FrozenRiver,
  Hills,
  Lanterns,
  MagicRibbon,
  Mountains,
  OrnamentSparkles,
  Patronuses,
  PineForest,
  Presents,
  Reindeer,
  ReindeerFootprints,
  SleighFormation,
  SleighTrail,
  Snowmen,
  SnowPath,
  StarParticles,
  Terrain,
  VillageProps,
} from '../world';
import type { EnvChannels } from '../environment/channels';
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
export function World({ channels }: { channels: EnvChannels }): ReactElement {
  const { state, dispatch, refs } = useExperience();
  const quality = state.tier;

  /* The sleigh trail follows the lead reindeer. The position sits inside the
   * character state, which resetChannels replaces wholesale, so this is a live
   * view rather than a captured value. */
  const sleighOrigin = useMemo(
    () => ({ get current() { return channels.characters.current.reindeerPosition; } }),
    [channels],
  );

  /* ── the illumination channels ──
   *
   * Owned by the experience and written by the environment orchestrator; this
   * component only hands each world object the channel it reads.
   *
   * They are plain mutable boxes, not React state. Lighting 24 lanterns one
   * after another, or 79 windows, costs zero renders: the orchestrator mutates
   * the array and the instanced meshes read it inside useFrame. That is what
   * lets the sequential light-up in scenes 03 and 05 run through a camera
   * transition without competing with it.
   *
   * They are also published on SharedRefs so the imperative layer can reach
   * them without prop-drilling through the scene graph. */
  useEffect(() => {
    refs.lanternLit = channels.lanternLit;
    refs.windowLit = channels.windowLit;
    refs.treeLights = channels.treeLights;
    refs.starLit = channels.starLit;
    refs.smokeRate = channels.smokeRate;
    return () => {
      refs.lanternLit = null;
      refs.windowLit = null;
      refs.treeLights = null;
      refs.starLit = null;
      refs.smokeRate = null;
    };
  }, [refs, channels]);

  /* ── readiness ──
   *
   * The state machine refuses to advance into a scene whose geometry is not
   * built, which is what keeps a deferred build from showing a half-made world.
   * The whole world is now constructed synchronously on mount, so declaring the
   * full journey ready is accurate. Phase 8b replaces this with per-zone
   * reporting from a frame-budgeted builder, at which point this becomes a
   * genuine gate rather than a statement of fact. */
  const status = state.status;
  useEffect(() => {
    // Keyed on status, not just on mount. A recovered WebGL context sends the
    // machine back through LOADING, and this component is not remounted by
    // that — losing a context destroys GPU resources, not the scene graph — so
    // without re-reporting here the machine would sit in LOADING until its 8 s
    // watchdog gave up and showed the 2D card, having just successfully
    // recovered. Both dispatches are idempotent, so the extra calls on other
    // status changes cost nothing.
    if (status !== 'LOADING') return;
    dispatch({ type: 'SET_READY_THROUGH', sceneIndex: LAST_SCENE as SceneIndex });
    dispatch({ type: 'ASSETS_READY' });
  }, [dispatch, status]);

  return (
    <>
      {/* Ground, and the horizon that closes it. */}
      <Terrain quality={quality} />
      <Mountains />
      <Hills />
      <SnowPath trail={channels.pathTrail} />

      {/* Five creatures of light beside the road. Mounted unconditionally,
          light included: the tier changes what they draw, never how many
          lights the scene has. */}
      <Patronuses quality={quality} />

      {/* V2 characters and effects. Each one receives the whole channel set and
          reads the values it needs inside its own useFrame: the channels are
          mutable boxes, so passing a value would freeze it at mount.

          There is deliberately no standalone Santa on the ground. The only
          Santa in the card is the one riding the sleigh, which is what the
          scene-04 flyby and the village departure both show. */}
      <Reindeer channels={channels} quality={quality} isLead />
      <SleighFormation channels={channels} quality={quality} />
      <ReindeerFootprints channels={channels} quality={quality} />
      <Aurora intensity={channels.auroraIntensity} quality={quality} />
      <SleighTrail intensity={channels.sleighTrail} origin={sleighOrigin} quality={quality} />
      <MagicRibbon intensity={channels.magicRibbon} quality={quality} />
      <OrnamentSparkles intensity={channels.ornamentSparkle} quality={quality} />
      <StarParticles quality={quality} />

      {/* The river crossing: scenes 02 and 03 are built on this. */}
      <FrozenRiver quality={quality} shimmer={channels.riverShimmer} />
      <Bridge />

      {/* The forest half. */}
      <PineForest quality={quality} />

      {/* The village half. */}
      <VillageProps />
      <Cottages quality={quality} litRef={channels.windowLit} />
      <Snowmen />
      <Presents />
      <ChristmasTree quality={quality} lightsRef={channels.treeLights} starRef={channels.starLit} />

      {/* Blended layers last. Contact decals multiply onto the ground and are
          the only thing standing in for a shadow map, so they must be drawn
          after the terrain they darken. */}
      <ContactShadows quality={quality} />
      <Lanterns quality={quality} litRef={channels.lanternLit} />
      <ChimneySmoke quality={quality} rateRef={channels.smokeRate} />
    </>
  );
}
