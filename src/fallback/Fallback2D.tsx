// The 2D fallback application. It carries the full story (nine scenes, the
// automatic opening, eight tap transitions, the two-part finale) with no WebGL.
//
// Machine choice: this component runs its OWN copy of the experience machine
// (useReducer(reduce, ...)) and ignores the outer ExperienceProvider. The
// provider reaches FALLBACK on NO_WEBGL, and FALLBACK is terminal in the
// machine, so reusing the provider's state would leave the story stuck. A local
// machine starts in LOADING with the full readyThrough, so the normal flow
// LOADING -> INTRO -> IDLE -> TRANSITIONING -> ... runs unchanged. The fallback
// then needs no provider at all, so a broken WebGL path cannot take it down.
//
// Nothing here imports three, @react-three/*, or anything under src/world.

import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from 'react';
import { C } from '../config/palette';
import { SCENES } from '../config/scenes';
import type { SceneConfig, SceneIndex, TextPart } from '../config/types';
import { useReducedMotion } from '../lib/useReducedMotion';
import { useVisibility } from '../lib/useVisibility';
import { useKeyboardControls } from '../lib/useKeyboardControls';
import { AudioController } from '../audio/AudioController';
import { useAudioUnlock } from '../audio/useAudioUnlock';
import { useAudioAvailable } from '../audio/useAudioAvailable';
import { LAST_SCENE, initialState, reduce, type ExperienceState } from '../state/machine';
import { AccessibleAdvanceButton } from '../ui/AccessibleAdvanceButton';
import { AuthorSignature } from '../ui/AuthorSignature';
import { FinaleMessage } from '../ui/FinaleMessage';
import type { FinaleStage } from '../ui/FinaleMessage';
import { MuteButton } from '../ui/MuteButton';
import { MessageOverlay } from '../ui/MessageOverlay';
import { ProgressDots } from '../ui/ProgressDots';
import { ReplayButton } from '../ui/ReplayButton';
import { TapHint } from '../ui/TapHint';
import { TapLayer } from '../ui/TapLayer';
import { CssSnowfall } from './CssSnowfall';
import { Fallback2DScene } from './Fallback2DScene';

/** The local machine's starting state. LOADING lets ASSETS_READY reach INTRO. */
const START_STATE: ExperienceState = {
  ...initialState,
  status: 'LOADING',
  readyThrough: LAST_SCENE,
};

/**
 * Plate cross-fade duration in ms. The 2D path has no animation-completion
 * callback to key off, so this timer stands in for one. It is the only place
 * a timer does so. It is cancelled on replay and on unmount, so a stale timer
 * cannot double-advance.
 */
const TRANSITION_MS = 1200;

/** How long the opening may wait on Motion's completion callback before the
 *  watchdog settles it anyway. Scene 00's authored reveal is delay 2.4 s plus
 *  0.9 s duration, so 4.5 s leaves comfortable margin for a healthy reveal to
 *  win and still rescues a dead one well before anyone taps in frustration. */
const INTRO_WATCHDOG_MS = 4500;

const SNOW_COUNT = 40;

export default function Fallback2D(): ReactElement {
  const [state, dispatch] = useReducer(reduce, START_STATE);
  const { status, sceneIndex, motionProfile } = state;
  /* `scene` is where the plate currently is; `activeScene` is where the story
   * currently is. They differ only during a transition, when sceneIndex still
   * points at the outgoing scene and pendingTarget holds the incoming one. The
   * message belongs to the incoming scene and mounts while the plate is still
   * cross-fading, so its authored delay is measured from the tap. */
  const scene: SceneConfig = SCENES[sceneIndex];
  const activeIndex =
    status === 'TRANSITIONING' && state.pendingTarget !== null ? state.pendingTarget : sceneIndex;
  const activeScene: SceneConfig = SCENES[activeIndex] ?? scene;
  const isFinale = activeIndex === LAST_SCENE;

  /* ── audio ──
   * The fallback gets the music too. This path is not a consolation prize: it
   * is what runs inside messaging-app webviews, which is where a large share of
   * QR scans actually land, so it carries the same soundtrack on the same
   * terms. A missing or blocked track stays a fully handled state. */
  const audio = useMemo(() => new AudioController('/audio/ambient.m4a'), []);
  useEffect(() => {
    // Paired on purpose: StrictMode runs this cleanup once immediately after
    // mount, and without the revive the controller spends the rest of the
    // session disposed. Declared before the prefetch effect so the order works
    // out on the second mount.
    audio.revive();
    return () => audio.dispose();
  }, [audio]);
  const audioAvailable = useAudioAvailable(audio);
  useEffect(() => {
    audio.setMuted(state.isMuted);
  }, [audio, state.isMuted]);
  useEffect(() => {
    audio.rampTo(activeScene.audio.targetVolume, activeScene.audio.fade);
  }, [audio, activeScene]);
  /* Same contract as the 3D path: fetch once the opening is up, pause while
   * hidden, and start from the top on replay. */
  useEffect(() => {
    if (status === 'LOADING') return;
    audio.prefetch();
  }, [audio, status]);
  const pageVisible = useVisibility();
  useEffect(() => {
    audio.setPageVisible(pageVisible);
  }, [audio, pageVisible]);

  /* ── motion preference, live ── */
  const liveProfile = useReducedMotion();
  useEffect(() => {
    dispatch({ type: 'SET_MOTION_PROFILE', profile: liveProfile });
  }, [liveProfile]);

  /* ── opening ──
   * There is no geometry to build, so the whole story is ready. ASSETS_READY
   * moves LOADING to INTRO, and the scene-0 text's reveal then settles it to
   * IDLE through onRevealed. Both dispatches are idempotent, so the double
   * invocation in StrictMode development is harmless. */
  useEffect(() => {
    dispatch({ type: 'SET_READY_THROUGH', sceneIndex: LAST_SCENE });
    dispatch({ type: 'ASSETS_READY' });
  }, []);

  /* ── latest status and scene for callbacks that outlive a render ──
   * The reveal and the transition timer fire later, from closures created in an
   * earlier render. Reading this ref avoids a stale status (for example,
   * LOADING captured at mount). */
  const liveRef = useRef({ status, sceneIndex });
  useEffect(() => {
    liveRef.current = { status, sceneIndex };
  }, [status, sceneIndex]);

  /* ── the single pending transition timer ── */
  const timerRef = useRef<number | null>(null);
  const cancelPending = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  useEffect(() => cancelPending, [cancelPending]);

  /* ── tap: ADVANCE, then the matching TIMELINE_DONE after the plate cross-fade ──
   * The machine's own guards decide whether ADVANCE is accepted. A rejected
   * ADVANCE leaves pendingTarget null, so the timer's TIMELINE_DONE is ignored.
   * Only one timer is ever pending, because each tap clears the last. */
  const unlockedRef = useRef(false);
  const unlockAudio = useCallback((): void => {
    // Must run inside the gesture task to satisfy mobile autoplay policy, so it
    // cannot be deferred to an effect.
    if (unlockedRef.current) return;
    unlockedRef.current = true;
    audio.unlock();
  }, [audio]);

  /* Every gesture counts, not only an accepted tap — see useAudioUnlock. */
  useAudioUnlock(unlockAudio);

  const onAdvance = useCallback((): void => {
    unlockAudio();
    const { status: s, sceneIndex: i } = liveRef.current;
    if (s !== 'IDLE' || i >= LAST_SCENE) return;
    const target = (i + 1) as SceneIndex;
    dispatch({ type: 'ADVANCE' });
    cancelPending();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      dispatch({ type: 'TIMELINE_DONE', sceneIndex: target });
    }, TRANSITION_MS);
  }, [unlockAudio, cancelPending]);

  /* ── opening settle: the scene-0 text has revealed ── */
  const onRevealed = useCallback((): void => {
    const { status: s, sceneIndex: i } = liveRef.current;
    if (s === 'INTRO') dispatch({ type: 'TIMELINE_DONE', sceneIndex: i });
  }, []);

  /* ── INTRO watchdog ──
   *
   * onRevealed above is Motion's onAnimationComplete. If that callback never
   * arrives, the machine stays in INTRO forever, every tap is ignored, and the
   * recipient is left staring at "Dear friend," on a card that does nothing. That
   * is the worst possible failure for this path, and it is not hypothetical:
   * the animation can be cancelled by a remount, a zero-duration reduced-motion
   * variant may not fire a completion at all, and this fallback exists
   * specifically to run inside in-app webviews with unusual WAAPI behaviour.
   *
   * So the callback is treated as the fast path, not the only path. The
   * watchdog is a safety net, never the choreography: it fires late enough that
   * a healthy reveal always wins the race. */
  useEffect(() => {
    if (status !== 'INTRO') return;
    const timer = window.setTimeout(() => {
      const { status: s, sceneIndex: i } = liveRef.current;
      if (s === 'INTRO') dispatch({ type: 'TIMELINE_DONE', sceneIndex: i });
    }, INTRO_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  /* ── finale stages ── */
  const onStage = useCallback((stage: FinaleStage): void => {
    dispatch({ type: 'FINALE_STAGE', stage });
  }, []);
  const onDone = useCallback((): void => {
    dispatch({ type: 'FINALE_DONE' });
  }, []);

  /* ── replay: cancel any pending tap timer first, so it cannot fire into the new run ── */
  const onReplay = useCallback((): void => {
    cancelPending();
    audio.seekToStart();
    dispatch({ type: 'REPLAY' });
  }, [audio, cancelPending]);

  /* ── keyboard: the same contract as the 3D path ── */
  useKeyboardControls({
    onAdvance,
    onReplay,
    advanceEnabled: status === 'IDLE' && sceneIndex < LAST_SCENE,
    replayEnabled: status === 'COMPLETED',
  });

  /* ── the previous scene, so the plate can slide and cross-fade from it ──
   * Adjusting state during render is React's documented pattern for deriving
   * state from a prop. The re-render is immediate and the first output is discarded. */
  const [track, setTrack] = useState<{ current: SceneConfig; previous: SceneConfig | null }>(() => ({
    current: scene,
    previous: null,
  }));
  let previousScene = track.previous;
  if (track.current.id !== scene.id) {
    setTrack({ current: scene, previous: track.current });
    previousScene = track.current;
  }

  /* ── derived UI rules, mirroring the 3D path ── */
  const tapEnabled = status === 'IDLE' && sceneIndex < LAST_SCENE;
  const hintVisible = status === 'IDLE' && sceneIndex < LAST_SCENE;
  /* Same correction as the 3D path: the incoming scene's message mounts while
   * the plate is still cross-fading, so the authored delay is measured from the
   * tap rather than from the moment the transition ends. */
  const showMessage = status !== 'LOADING';
  const replayVisible = isFinale && status === 'COMPLETED';

  return (
    <div
      className="no-tap"
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        background: C.midnight,
      }}
    >
      <Fallback2DScene scene={scene} previousScene={previousScene} profile={motionProfile} />

      <CssSnowfall count={SNOW_COUNT} profile={motionProfile} />

      <AnimatePresence mode="wait">
        {showMessage
          ? isFinale
            ? (
              <FinaleMessage
                key="s8"
                parts={activeScene.text.parts as readonly [TextPart, TextPart]}
                profile={motionProfile}
                onStage={onStage}
                onDone={onDone}
              />
            )
            : (
              <MessageOverlay
                key={`s${activeScene.id}`}
                part={activeScene.text.parts[0]}
                identity={`s${activeScene.id}`}
                anchor={activeScene.text.anchor}
                profile={motionProfile}
                exit={activeScene.text.exit}
                onRevealed={onRevealed}
              />
            )
          : null}
      </AnimatePresence>

      <ProgressDots total={LAST_SCENE + 1} current={sceneIndex} />
      <TapHint visible={hintVisible} />
      <TapLayer enabled={tapEnabled} onAdvance={onAdvance} />
      <AccessibleAdvanceButton enabled={tapEnabled} onAdvance={onAdvance} />
      <MuteButton
        muted={state.isMuted}
        available={audioAvailable}
        onToggle={() => dispatch({ type: 'TOGGLE_MUTE' })}
      />
      <AuthorSignature visible={replayVisible} />
      {replayVisible ? <ReplayButton onReplay={onReplay} /> : null}
    </div>
  );
}
