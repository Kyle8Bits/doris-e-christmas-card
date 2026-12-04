import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';

export type FrameReport = { fps: number; min1: number; frames: number };

const RING_SIZE = 180;
const REPORT_EVERY = 60;

interface MonitorState {
  ring: Float32Array;
  scratch: Float32Array;
  head: number;
  filled: number;
  frames: number;
}

/** Samples frame deltas into a preallocated ring buffer and reports median and 1%-low FPS every 60 frames. Renders nothing. */
export function FrameMonitor({ onReport }: { onReport: (r: FrameReport) => void }) {
  const state = useMemo<MonitorState>(
    () => ({
      ring: new Float32Array(RING_SIZE),
      scratch: new Float32Array(RING_SIZE),
      head: 0,
      filled: 0,
      frames: 0,
    }),
    [],
  );

  useFrame((_, delta) => {
    const s = state;
    s.ring[s.head] = delta;
    s.head = (s.head + 1) % RING_SIZE;
    if (s.filled < RING_SIZE) s.filled++;
    s.frames++;

    if (s.frames % REPORT_EVERY !== 0) return;

    const n = s.filled;
    const sorted = s.scratch.subarray(0, n);
    sorted.set(s.ring.subarray(0, n));
    sorted.sort();

    const medianDelta = sorted[Math.floor(n / 2)];
    const p99Delta = sorted[Math.min(n - 1, Math.floor(n * 0.99))];

    onReport({
      fps: medianDelta > 0 ? 1 / medianDelta : 0,
      min1: p99Delta > 0 ? 1 / p99Delta : 0,
      frames: s.frames,
    });
  });

  return null;
}
