// @vitest-environment happy-dom
//
// Acceptance criterion A18: "Devices without reliable WebGL can still experience
// the complete story." QR codes get opened inside messaging-app webviews where
// WebGL is unreliable or absent, so this path is not a nicety — it is how a real
// share of recipients will read the card.
//
// This suite walks the 2D fallback the way a person does: it waits for scene 00
// to appear on its own, then taps eight times, and asserts every one of the nine
// English messages reaches the DOM, in order, byte for byte.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Fallback2D from './Fallback2D';
import { CANONICAL_MESSAGES, CANONICAL_FINALE_PARTS } from '../config/scenes.fixture';

let container: HTMLDivElement;
let root: Root;

/** Visible text only.
 *
 * `textContent` on the container also picks up the <style> element CssSnowfall
 * injects for its keyframes, which is both noise and enough to make an
 * assertion failure message unreadable. Clone, strip style/script, then
 * collapse whitespace so a phrase split across spans compares cleanly. */
const textOf = (el: HTMLElement): string => {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('style, script').forEach((n) => n.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
};

const tap = async (): Promise<void> => {
  const layer = document.querySelector<HTMLElement>('[data-tap-layer]');
  expect(layer, 'tap layer must exist').toBeTruthy();
  await act(async () => {
    layer!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    layer!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  });
};

const settle = async (ms: number): Promise<void> => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

/** Wait out the opening.
 *
 * Scene 00's text reveals at 2.4 s, but INTRO only settles to IDLE on Motion's
 * completion callback, which does not fire under happy-dom, so in this
 * environment it is the 4.5 s INTRO watchdog that settles it. Tapping before
 * that lands while the machine is still in INTRO, where ADVANCE is correctly
 * ignored — so waiting too little here silently costs one tap and the suite
 * ends a scene short. */
const settleIntro = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await settle(1000);
};

/** Walk scene 08's two-phase reveal in 1 s steps. The authored schedule runs
 *  to ~7.5 s, so ten steps clear it with room to spare. */
const settleFinale = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await settle(1000);
};

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('A18 — the 2D fallback carries the complete story', () => {
  it('shows scene 00 with no interaction at all', async () => {
    await act(async () => {
      root.render(<Fallback2D />);
    });
    await settleIntro();

    // Zero taps, zero buttons pressed. The card must already be speaking.
    expect(textOf(container)).toContain(CANONICAL_MESSAGES[0]);
  });

  it('reaches all nine messages in order across exactly eight taps', async () => {
    await act(async () => {
      root.render(<Fallback2D />);
    });
    await settleIntro();

    const seen: string[] = [];
    const record = (): void => {
      const body = textOf(container);
      for (const m of CANONICAL_MESSAGES.slice(0, 8)) {
        if (body.includes(m) && !seen.includes(m)) seen.push(m);
      }
      // Scene 08 is the only message the DOM does not hold as one string: its
      // four lines render as separate elements across two boxes. First and last
      // present means the ninth message arrived.
      const last = CANONICAL_MESSAGES[8];
      const whole =
        body.includes(CANONICAL_FINALE_PARTS[0]) && body.includes(CANONICAL_FINALE_PARTS[3]);
      if (whole && last !== undefined && !seen.includes(last)) seen.push(last);
    };

    record();
    for (let i = 0; i < 8; i++) {
      await tap();
      // The plate cross-fade plus the message reveal.
      await settle(3000);
      record();
    }

    // Scene 08 reveals itself: the three wishes stagger out to ~4.5 s, then the
    // closing line lands at ~6.1 s. No ninth tap — the brief forbids one.
    // Recorded every second so the moment each part lands is captured whenever
    // React happens to flush it.
    for (let i = 0; i < 14; i++) {
      await settle(1000);
      record();
    }

    // Order matters: the story must not arrive shuffled.
    expect(seen).toEqual([...CANONICAL_MESSAGES]);
  });

  it('reveals the finale in two phases without a ninth tap', async () => {
    await act(async () => {
      root.render(<Fallback2D />);
    });
    await settleIntro();
    for (let i = 0; i < 8; i++) {
      await tap();
      await settle(3000);
    }
    // Nothing here is tapped — the brief forbids a ninth tap. Stepped rather
    // than one big jump, so React renders between the two stages.
    await settleFinale();

    const body = textOf(container);
    expect(body).toContain(CANONICAL_FINALE_PARTS[0]);
    expect(body).toContain(CANONICAL_FINALE_PARTS[1]);
    expect(body).toContain(CANONICAL_FINALE_PARTS[2]);
    expect(body).toContain(CANONICAL_FINALE_PARTS[3]);
  });

  it('exposes the message to assistive technology via a live region', async () => {
    await act(async () => {
      root.render(<Fallback2D />);
    });
    await settleIntro();

    const live = container.querySelector('[aria-live="polite"]');
    expect(live, 'messages must sit in an aria-live region').toBeTruthy();
    expect(textOf(live as HTMLElement)).toContain(CANONICAL_MESSAGES[0]);
  });

  it('does not advance past the final scene however many times it is tapped', async () => {
    await act(async () => {
      root.render(<Fallback2D />);
    });
    await settleIntro();
    for (let i = 0; i < 8; i++) {
      await tap();
      await settle(3000);
    }
    await settleFinale();

    const atFinale = textOf(container);
    for (let i = 0; i < 5; i++) {
      await tap();
      await settleIntro();
    }
    // Still the finale; nothing wrapped around or blanked.
    expect(textOf(container)).toContain(CANONICAL_FINALE_PARTS[3]);
    expect(atFinale).toContain(CANONICAL_FINALE_PARTS[3]);
  });
});
