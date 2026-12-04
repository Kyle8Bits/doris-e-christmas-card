import { useEffect, useRef, type ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import type { MotionProfile, QualityTier } from '../config/types';
import { useExperience } from '../state/useExperience';
import type { EnvironmentHandle } from '../state/SharedRefs';
import { resetChannels, type EnvChannels } from './channels';
import { compile, step, type EnvSchedule } from './events';
import { MagicParticles } from './MagicParticles';
import { ShootingStar } from './ShootingStar';
import { Fireworks } from './Fireworks';

export interface EnvironmentOrchestratorProps {
  channels: EnvChannels;
  tier: QualityTier;
  profile: MotionProfile;
}

/**
 * Plays each scene's authored environment events, and hosts the three particle
 * systems that only the environment layer drives.
 *
 * FRAME PRIORITY. This runs at -0.5: after the camera director at -1, before
 * every default-priority system. Both numbers are negative deliberately, and
 * both are load-bearing in opposite directions.
 *
 * The camera must go first, because the lantern, window and tree-light halos
 * billboard toward the camera and would otherwise aim at last frame's view.
 * The channels must be written before anything reads them, because a lantern
 * that reads a channel written later in the same frame renders one frame stale
 * — invisible for a single light, but across a 0.2 s stagger over 24 lanterns
 * it smears the sequence the scene exists to show.
 *
 * Only `priority > 0` makes R3F hand over the render call, so neither of these
 * disables automatic rendering; they only order the callbacks.
 *
 * WHAT THIS DOES NOT OWN. It never touches the camera, React state, or a
 * message. It writes channels, and the world reads them. That one-writer rule
 * is what lets the environment run through a camera transition without the two
 * layers competing for the same property.
 */
export function EnvironmentOrchestrator({
  channels,
  tier,
  profile,
}: EnvironmentOrchestratorProps): ReactElement {
  const { refs } = useExperience();
  const schedule = useRef<EnvSchedule | null>(null);

  useEffect(() => {
    const handle: EnvironmentHandle = {
      schedule(scene, p) {
        // Current channel values are captured inside compile(), so a scene
        // scheduled while the previous ramp was still running picks up from
        // wherever it had reached rather than snapping back.
        schedule.current = compile(scene, p, channels);
      },
      reset() {
        // Replay depends on this. Lanterns and windows lit during the first run
        // have to go dark again, or the second run opens on an already-warm
        // village and the whole cool-to-warm arc is gone.
        schedule.current = null;
        resetChannels(channels);
      },
      isBusy() {
        const live = schedule.current;
        return live !== null && live.elapsed < live.gateAt;
      },
    };
    refs.environment = handle;
    return () => {
      refs.environment = null;
    };
  }, [refs, channels]);

  useFrame((_, dt) => {
    // The shared clock every ambient animation reads (tree sway, lantern
    // flicker, star twinkle). It is advanced here, once, rather than each
    // system keeping its own, so they cannot drift apart across a tab
    // suspension.
    refs.envClock += dt;

    const live = schedule.current;
    if (live) step(live, channels, dt);

    /* The events half of the transition gate.
     *
     * Only this component can answer for that contributor, so it polls rather
     * than being called. Three of the four branches settle immediately, and
     * that is deliberate: a gate left waiting on a schedule that is missing,
     * or that belongs to a scene the story has already left, would hold the
     * card unresponsive forever. The only branch that waits is the one where
     * this scene's own events are still running, and even that is bounded by
     * gateAt. */
    const waiting = refs.transitionGate.pendingEvents();
    if (waiting !== null) {
      if (live === null || live.sceneId !== waiting || live.elapsed >= live.gateAt) {
        refs.transitionGate.settle('events', waiting);
      }
    }
  }, -0.5);

  return (
    <>
      <MagicParticles tier={tier} profile={profile} state={channels.motes} />
      <ShootingStar profile={profile} state={channels.shootingStar} />
      <Fireworks tier={tier} profile={profile} state={channels.fireworks} />
    </>
  );
}
