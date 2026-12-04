import { useEffect, useState, type ReactElement } from 'react';
import type { AudioController } from './AudioController';

/**
 * A development-only readout of the audio element's live state.
 *
 * The audio layer swallows every error by design — nothing about the story may
 * depend on sound — which also means that when it goes quiet it leaves no
 * evidence anywhere. Diagnosing that from the outside has now cost three
 * rounds of reasoning without a single measurement, and the one thing that
 * would settle it is awkward to obtain on the device where it matters most: a
 * phone has no console worth using.
 *
 * So the state goes on the screen. It is stripped from production builds by
 * `import.meta.env.DEV`, so this costs the shipped bundle nothing.
 *
 * Reading it:
 *
 *   el    is there an HTMLAudioElement at all
 *   rdy   readyState — 0 nothing, 1 metadata, 2 current, 3 future, 4 enough.
 *         Stuck at 0 means the file never arrived.
 *   net   networkState — 0 empty, 1 idle, 2 loading, 3 NO_SOURCE.
 *         3 is the interesting one: the browser gave up on the source.
 *   play  playing / PAUSED
 *   mute  MUTED / on
 *   vol   the actual element volume. 0.00 here with everything else healthy
 *         means the ramp never ran.
 *   err   a MediaError code, if the element failed
 */
export function AudioDebug({ audio }: { audio: AudioController }): ReactElement | null {
  const [snapshot, setSnapshot] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // Polled rather than event-driven: readyState and volume change without
    // firing anything useful, and this is a debug readout, not choreography.
    const tick = (): void => setSnapshot(audio.describe());
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [audio]);

  if (!import.meta.env.DEV || snapshot === null) return null;

  const err = snapshot.error as { code: number } | null;
  const volume = typeof snapshot.volume === 'number' ? snapshot.volume.toFixed(2) : '-';
  const line = [
    `el ${snapshot.hasElement ? 'Y' : 'N'}`,
    `rdy ${snapshot.readyState ?? '-'}`,
    `net ${snapshot.networkState ?? '-'}`,
    snapshot.paused === false ? 'playing' : 'PAUSED',
    snapshot.muted ? 'MUTED' : 'on',
    `vol ${volume}`,
    snapshot.failed ? 'FAILED' : '',
    err ? `err ${err.code}` : '',
  ]
    .filter(Boolean)
    .join('  ');

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        top: 'env(safe-area-inset-top, 0px)',
        zIndex: 9,
        pointerEvents: 'none',
        font: '600 11px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        letterSpacing: '0.02em',
        textAlign: 'center',
        color: snapshot.failed || err ? '#A62938' : '#E8C580',
        background: 'rgba(8,21,37,0.72)',
        textShadow: '0 1px 2px rgba(8,21,37,0.9)',
      }}
    >
      {line}
    </div>
  );
}
