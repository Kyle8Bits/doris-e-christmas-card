import { Suspense, useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { CameraRig } from '../camera/CameraRig';
import { World } from './World';
import { Lighting } from './Lighting';
import { Sky } from './Sky';
import { Snow } from './Snow';
import { RendererHealth } from './RendererHealth';

import { QualityManager } from '../perf/QualityManager';
import { EnvironmentOrchestrator } from '../environment/EnvironmentOrchestrator';
import { createChannels } from '../environment/channels';
import { lanternPlacements, windowSlots } from '../world/placement';
import { LAST_SCENE } from '../state/machine';
import { SCENES } from '../config/scenes';
import { useExperience } from '../state/useExperience';
import { useVisibility } from '../lib/useVisibility';
import { useKeyboardControls } from '../lib/useKeyboardControls';
import {
  AccessibleAdvanceButton,
  FinaleMessage,
  LoadingVeil,
  MessageOverlay,
  MuteButton,
  ProgressDots,
  ReplayButton,
  TapHint,
  TapLayer,
} from '../ui';
import { AudioController } from '../audio/AudioController';
import { useAudioAvailable } from '../audio/useAudioAvailable';
import { AudioDebug } from '../audio/AudioDebug';
import type { TextPart } from '../config/types';

export function Experience(): ReactElement {
  const { state, dispatch, settings, scene } = useExperience();
  const visible = useVisibility();

  /* The environment channels: created once, never replaced, so the imperative
   * layer can hold references into them. Sized from the placement data, so a
   * channel is always exactly as long as the thing it drives. */
  const channels = useMemo(
    () => createChannels(lanternPlacements().length, windowSlots().length),
    [],
  );

  const audio = useMemo(() => new AudioController('/audio/ambient.m4a'), []);
  useEffect(() => {
    // Paired on purpose: StrictMode runs this cleanup once immediately after
    // mount, and without the revive the controller spends the rest of the
    // session disposed. Declared before the prefetch effect so the order works
    // out on the second mount.
    audio.revive();
    return () => audio.dispose();
  }, [audio]);

  /* Audio must be unlocked inside the gesture task, so this cannot live in an
   * effect. It is the one imperative call made straight from the tap handler. */
  const unlockedRef = useRef(false);
  const onAdvance = useCallback(() => {
    if (!unlockedRef.current) {
      unlockedRef.current = true;
      audio.unlock();
      /* Start the track on the tap, not when the camera arrives.
       *
       * The per-scene cue is applied by an effect keyed on sceneIndex, and
       * sceneIndex does not change until the transition completes — so the
       * music was waiting out the whole three-second camera move before its
       * first cue with a non-zero volume even fired, and then fading in over
       * another 2.5 s on top. Scene 01's config comment says "track starts
       * here, post-gesture", and the gesture is this tap. */
      const next = SCENES[1];
      if (next) audio.rampTo(next.audio.targetVolume, next.audio.fade);
    }
    dispatch({ type: 'ADVANCE' });
  }, [audio, dispatch]);

  /* Development-only window into the audio element. Every audio call here is
   * deliberately wrapped and every rejection swallowed, so a silent track
   * leaves no trace anywhere; this is how to see why. */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as typeof window & { __audio?: () => unknown };
    w.__audio = () => audio.describe();
    return () => {
      delete w.__audio;
    };
  }, [audio]);

  const audioAvailable = useAudioAvailable(audio);
  useEffect(() => {
    audio.setMuted(state.isMuted);
  }, [audio, state.isMuted]);

  /* Start fetching the track as soon as the opening is on screen.
   *
   * This was behind a requestIdleCallback, on the reasoning that it should not
   * compete with the critical path. That reasoning was wrong twice over. The
   * critical path is already finished by the time the status leaves LOADING,
   * and more importantly a network fetch does not compete for the main thread
   * at all — while an idle callback does, and a canvas rendering at 60 fps
   * starves idle callbacks, so in practice it always waited out the full
   * 2.5 s timeout before even asking for the file.
   *
   * The track is 867 KB with its moov atom at byte 32, so playback can begin
   * after roughly 25 KB has arrived. Starting the request two and a half
   * seconds late was the entire delay. */
  useEffect(() => {
    if (state.status === 'LOADING') return;
    audio.prefetch();
  }, [audio, state.status]);

  /* Pause while the page is hidden. The render loop is already gated on this;
   * leaving the music playing over whatever the person switched to is how a
   * link gets closed rather than finished. */
  useEffect(() => {
    audio.setPageVisible(visible);
  }, [audio, visible]);

  /* The crescendo: one volume ramp across the last two scenes, which is how the
   * brief's "subtle musical crescendo" is delivered without a second stem. */
  useEffect(() => {
    const cue = scene.audio;
    audio.rampTo(cue.targetVolume, cue.fade);
  }, [audio, scene]);

  /* The message belongs to the scene being travelled TO, and it is mounted
   * while the camera is still moving.
   *
   * An earlier version rendered nothing during TRANSITIONING, so the overlay
   * only mounted once the camera timeline finished and the authored delay then
   * ran on top of it. The real wait from tap to first word was the camera
   * duration plus the delay - about 4 s on scene 01 against an authored 0.95 s.
   * That also contradicted docs/IMPLEMENTATION_PLAN.md 21.2, which puts the
   * entrance at 0.82 of the transition precisely so the words arrive with the
   * view rather than after it.
   *
   * Mounting the incoming scene here makes the authored delay mean what it
   * says: seconds from the tap. */
  const activeIndex =
    state.status === 'TRANSITIONING' && state.pendingTarget !== null
      ? state.pendingTarget
      : state.sceneIndex;
  const activeScene = SCENES[activeIndex] ?? scene;
  const isFinale = activeIndex === LAST_SCENE;
  const showMessage = state.status !== 'LOADING';
  const tapEnabled = state.status === 'IDLE' && state.sceneIndex < LAST_SCENE;

  const onReplay = useCallback(() => {
    // Part of the replay reset, alongside the camera, the environment channels
    // and the message overlay: the music starts from the top too.
    audio.seekToStart();
    dispatch({ type: 'REPLAY' });
  }, [audio, dispatch]);

  /* Space / Enter / ArrowRight advance, R replays. Routed through the same
   * onAdvance as a tap, so the audio unlock still happens inside a genuine
   * user gesture — a keydown is one. */
  useKeyboardControls({
    onAdvance,
    onReplay,
    advanceEnabled: tapEnabled,
    replayEnabled: state.status === 'COMPLETED',
  });

  const onRevealed = useCallback(() => {
    // Only the opening needs a nudge; every other scene is settled by the
    // camera director's own timeline completion.
    if (state.status === 'INTRO') {
      dispatch({ type: 'TIMELINE_DONE', sceneIndex: state.sceneIndex });
    }
  }, [dispatch, state.status, state.sceneIndex]);

  return (
    <div className="no-tap" style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      <Canvas
        dpr={[1, settings.maxDpr]}
        frameloop={visible ? 'always' : 'never'}
        gl={{
          antialias: settings.antialias,
          powerPreference: 'high-performance',
          failIfMajorPerformanceCaveat: false,
        }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = scene.lighting.exposure;
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.shadowMap.enabled = false;
        }}
        onPointerMissed={undefined}
        style={{ position: 'absolute', inset: 0 }}
      >
        <Suspense fallback={null}>
          <CameraRig />
          <Sky />
          <Lighting />
          <World channels={channels} />
          <EnvironmentOrchestrator
            channels={channels}
            tier={state.tier}
            profile={state.motionProfile}
          />
          <Snow tier={state.tier} profile={state.motionProfile} state={channels.snow} />
          {/* Neither renders anything. Both must live inside the Canvas: one
              needs the renderer's own canvas element to hear a lost context,
              the other needs the frame loop it is measuring. */}
          <RendererHealth />
          <QualityManager />
        </Suspense>
      </Canvas>

      <LoadingVeil visible={state.status === 'LOADING'} />
      {/* Development only; stripped from production builds. */}
      <AudioDebug audio={audio} />

      {showMessage
        ? isFinale
          ? (
            <FinaleMessage
              parts={activeScene.text.parts as readonly [TextPart, TextPart]}
              profile={state.motionProfile}
              onStage={(stage) => dispatch({ type: 'FINALE_STAGE', stage })}
              onDone={() => dispatch({ type: 'FINALE_DONE' })}
            />
          )
          : (
            <MessageOverlay
              part={activeScene.text.parts[0]}
              identity={`s${activeScene.id}`}
              anchor={activeScene.text.anchor}
              profile={state.motionProfile}
              exit={activeScene.text.exit}
              onRevealed={onRevealed}
            />
          )
        : null}

      <ProgressDots total={LAST_SCENE + 1} current={state.sceneIndex} />
      <TapHint visible={tapEnabled} />
      <TapLayer onAdvance={onAdvance} enabled={tapEnabled} />
      <AccessibleAdvanceButton enabled={tapEnabled} onAdvance={onAdvance} />
      <MuteButton
        muted={state.isMuted}
        available={audioAvailable}
        onToggle={() => dispatch({ type: 'TOGGLE_MUTE' })}
      />
      {state.status === 'COMPLETED' ? (
        <ReplayButton onReplay={onReplay} />
      ) : null}
    </div>
  );
}
