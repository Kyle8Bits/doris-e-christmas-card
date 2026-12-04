import type { EaseName } from '../config/types';

export type EaseFn = (t: number) => number;

export const clamp01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t);

/**
 * Wraps a curve so both endpoints are exact. A formula that is mathematically
 * 1 at t = 1 can still land on 0.9999999999999998 in floating point, and that
 * residue would make the next scene's hard-coded `from` disagree with where
 * the camera actually ended. The guard makes f(0) === 0 and f(1) === 1 hold by
 * construction, for every ease, without relying on each formula's rounding.
 */
function exact(f: (t: number) => number): EaseFn {
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : f(t));
}

export const EASING: Readonly<Record<EaseName, EaseFn>> = {
  linear: exact((t) => t),

  easeInQuad: exact((t) => t * t),
  easeOutQuad: exact((t) => 1 - (1 - t) * (1 - t)),
  easeInOutQuad: exact((t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)),

  easeInCubic: exact((t) => t * t * t),
  easeOutCubic: exact((t) => 1 - (1 - t) ** 3),
  easeInOutCubic: exact((t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)),

  easeOutQuart: exact((t) => 1 - (1 - t) ** 4),
  easeInOutQuint: exact((t) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2)),

  easeInOutSine: exact((t) => -(Math.cos(Math.PI * t) - 1) / 2),

  // Normalised so the raw curve reaches exactly 1 at t = 1; without this the
  // ease would finish 0.1% short of its target.
  easeOutExpo: exact((t) => (1 - 2 ** (-10 * t)) / (1 - 2 ** -10)),
};
