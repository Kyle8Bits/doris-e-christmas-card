import { useCallback, useContext } from 'react';
import { ExperienceContext, type ExperienceContextValue } from './ExperienceProvider';
import { LAST_SCENE } from './machine';

/** Reads the experience context. Throws if called outside `ExperienceProvider`. */
export function useExperience(): ExperienceContextValue {
  const ctx = useContext(ExperienceContext);
  if (ctx === null) {
    throw new Error('useExperience must be used inside <ExperienceProvider>.');
  }
  return ctx;
}

/** True when a tap should be accepted. */
export function useCanAdvance(): boolean {
  const { state } = useExperience();
  return (
    state.status === 'IDLE' &&
    state.sceneIndex < LAST_SCENE &&
    state.sceneIndex + 1 <= state.readyThrough
  );
}

/** Dispatches ADVANCE. Safe to call freely; the machine ignores invalid taps. */
export function useAdvance(): () => void {
  const { dispatch } = useExperience();
  return useCallback(() => dispatch({ type: 'ADVANCE' }), [dispatch]);
}
