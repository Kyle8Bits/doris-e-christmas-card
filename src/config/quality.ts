import type { QualityTier } from './types';

/**
 * Per-tier rendering budget. Pure data plus one selector.
 *
 * Note: `bloom` is false on every tier by design. A Phase 0 measurement on an
 * iPhone 14 Pro confirmed that sprite-based glow already reads as emission, so
 * no post-processing pass is needed.
 *
 * `antialias` is false on every tier too: antialias: false with a higher DPR
 * is both faster and sharper than antialias with a lower DPR.
 */
export interface QualitySettings {
  maxDpr: number;
  snowNear: number;
  snowFar: number;
  motes: number;
  treeFarBandScale: number;
  distantForestBillboards: boolean;
  treeSway: 'all' | 'near' | 'off';
  lanternFlicker: 'perLantern' | 'shared';
  windowHalos: 'perWindow' | 'merged';
  chimneySmoke: 'all' | 'nearest3' | 'off';
  contactShadows: boolean;
  ornamentGlints: boolean;
  fireworkBursts: number;
  fireworkParticleScale: number;
  riverSheen: boolean;
  bloom: boolean;
  antialias: boolean;
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  high: {
    maxDpr: 2,
    snowNear: 2500,
    snowFar: 2500,
    motes: 900,
    treeFarBandScale: 1,
    distantForestBillboards: false,
    treeSway: 'all',
    lanternFlicker: 'perLantern',
    windowHalos: 'perWindow',
    chimneySmoke: 'all',
    contactShadows: true,
    ornamentGlints: true,
    fireworkBursts: 3,
    fireworkParticleScale: 1,
    riverSheen: true,
    bloom: false,
    antialias: false,
  },
  balanced: {
    maxDpr: 1.5,
    snowNear: 1400,
    snowFar: 1400,
    motes: 500,
    treeFarBandScale: 1,
    distantForestBillboards: false,
    treeSway: 'near',
    lanternFlicker: 'perLantern',
    windowHalos: 'perWindow',
    chimneySmoke: 'nearest3',
    contactShadows: true,
    ornamentGlints: false,
    fireworkBursts: 3,
    fireworkParticleScale: 0.5,
    riverSheen: true,
    bloom: false,
    antialias: false,
  },
  low: {
    maxDpr: 1,
    snowNear: 600,
    snowFar: 600,
    motes: 220,
    treeFarBandScale: 0.65,
    distantForestBillboards: true,
    treeSway: 'off',
    lanternFlicker: 'shared',
    windowHalos: 'merged',
    chimneySmoke: 'off',
    contactShadows: false,
    ornamentGlints: false,
    fireworkBursts: 1,
    fireworkParticleScale: 0.25,
    riverSheen: false,
    bloom: false,
    antialias: false,
  },
};

/** Median FPS below which `QualityManager` should consider a downgrade. */
export const FPS_FLOOR: Record<QualityTier, number> = {
  high: 55,
  balanced: 50,
  low: 28,
};

/** Downgrade path. 'low' is terminal: we never fall back to 2D for performance,
 *  only for capability failures, because swapping renderers mid-story is worse
 *  than a slow but complete journey. */
export function nextTierDown(tier: QualityTier): QualityTier {
  switch (tier) {
    case 'high':
      return 'balanced';
    case 'balanced':
      return 'low';
    case 'low':
      return 'low';
  }
}
