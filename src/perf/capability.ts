import type { MotionProfile, QualityTier } from '../config/types';

export interface Capability {
  webgl: boolean;
  /** true when the renderer string looks like software rasterisation. */
  software: boolean;
  maxTextureSize: number;
  renderer: string | null;
  tier: QualityTier;
  reason: string;
}

const MIN_TEXTURE_SIZE = 2048;
const SOFTWARE_RENDERER_RE = /swiftshader|software|basic render|llvmpipe|microsoft basic/i;

type AnyGl = WebGLRenderingContext | WebGL2RenderingContext;

/** Pre-canvas capability gate. Synchronous and cheap (budget under 30 ms).
 *  Never runs a benchmark: that would consume a sixth of the time-to-first-scene
 *  budget. */
export function detectCapability(): Capability {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') {
    return {
      webgl: false,
      software: false,
      maxTextureSize: 0,
      renderer: null,
      tier: 'low',
      reason: 'no DOM available',
    };
  }

  let canvas: HTMLCanvasElement | null = null;
  let gl: AnyGl | null = null;
  try {
    canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2');
    if (!gl) {
      gl = canvas.getContext('webgl');
    }
    if (!gl) {
      return {
        webgl: false,
        software: false,
        maxTextureSize: 0,
        renderer: null,
        tier: 'low',
        reason: 'no webgl context',
      };
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer: string | null = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : null;

    if (maxTextureSize < MIN_TEXTURE_SIZE) {
      return {
        webgl: false,
        software: false,
        maxTextureSize,
        renderer,
        tier: 'low',
        reason: `max texture size ${maxTextureSize} is below ${MIN_TEXTURE_SIZE}`,
      };
    }

    if (renderer !== null && SOFTWARE_RENDERER_RE.test(renderer)) {
      return {
        webgl: false,
        software: true,
        maxTextureSize,
        renderer,
        tier: 'low',
        reason: `software rendering detected (${renderer})`,
      };
    }

    const picked = pickTier();
    return {
      webgl: true,
      software: false,
      maxTextureSize,
      renderer,
      tier: picked.tier,
      reason: picked.reason,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      webgl: false,
      software: false,
      maxTextureSize: 0,
      renderer: null,
      tier: 'low',
      reason: `capability probe failed: ${message}`,
    };
  } finally {
    // Always release the probe context. Mobile browsers allow very few live
    // WebGL contexts, and the gate must not hold a second one alive.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
    canvas = null;
  }
}

/** Initial tier from cheap signals only. */
function pickTier(): { tier: QualityTier; reason: string } {
  const cores: number | undefined =
    typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : undefined;
  // deviceMemory is non-standard and absent on Safari, so it is read guarded.
  const mem: number | undefined = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;

  if (cores !== undefined && cores >= 8 && (mem === undefined || mem >= 8)) {
    return {
      tier: 'high',
      reason: `cores=${cores}, deviceMemory=${mem ?? 'unknown'}`,
    };
  }

  if ((cores !== undefined && cores <= 4) || (mem !== undefined && mem <= 3)) {
    return {
      tier: 'low',
      reason: `cores=${cores ?? 'unknown'}, deviceMemory=${mem ?? 'unknown'}`,
    };
  }

  // 'balanced' is the deliberate default when signals are missing or ambiguous.
  return {
    tier: 'balanced',
    reason: `ambiguous or missing signals: cores=${cores ?? 'unknown'}, deviceMemory=${mem ?? 'unknown'}`,
  };
}

/** Reads prefers-reduced-motion once. Live updates are handled by a hook elsewhere. */
export function detectMotionProfile(): MotionProfile {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return 'full';
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'reduced'
      : 'full';
  } catch {
    return 'full';
  }
}
