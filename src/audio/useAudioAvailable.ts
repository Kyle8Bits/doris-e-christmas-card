import { useEffect, useState } from 'react';
import type { AudioController } from './AudioController';

/**
 * Tracks whether the soundtrack is ready to play.
 *
 * The mute control is hidden until it is, because the track ships as an
 * optional asset: a dead speaker button on a card with no audio is worse than
 * no button at all. That makes this the one piece of audio state the UI
 * genuinely has to react to, which is why it is a hook rather than a read of
 * the getter during render.
 */
export function useAudioAvailable(audio: AudioController): boolean {
  const [available, setAvailable] = useState(audio.available);

  useEffect(() => {
    // Read once on subscribe as well: `canplay` may already have fired between
    // the initial render and this effect.
    setAvailable(audio.available);
    return audio.onAvailabilityChange(setAvailable);
  }, [audio]);

  return available;
}
