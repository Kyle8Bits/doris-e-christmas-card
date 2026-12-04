import { Color } from 'three';

// Module-level scratch colours, so the lerp allocates nothing per call.
const scratchFrom = new Color();
const scratchTo = new Color();

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/**
 * Writes the colour at `t` between two hex colours into `out` and returns it.
 *
 * Interpolation happens in linear working space. `Color.set(hex)` converts the
 * sRGB hex value to linear-sRGB (three's colour management is enabled by
 * default), and `lerp` operates on those linear components, then the result
 * is converted back for display. Lerping the raw gamma-encoded hex values
 * instead would pass through a muddy, too-dark grey at the midpoint of
 * warm/cool pairs such as the amber-to-winter-blue transitions.
 */
export function lerpColorInto(out: Color, fromHex: string, toHex: string, t: number): Color {
  scratchFrom.set(fromHex);
  scratchTo.set(toHex);
  return out.copy(scratchFrom).lerp(scratchTo, clamp01(t));
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}
