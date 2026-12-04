import * as THREE from 'three';

/*
 * Radial-gradient canvas textures used as sprite maps for glows and shadows.
 * Memoised by size so repeated calls share one GPU texture.
 *
 * Returns THREE.Texture (the common base of CanvasTexture and DataTexture)
 * because the non-DOM fallback is a DataTexture.
 */

const haloCache = new Map<number, THREE.Texture>();
const flakeCache = new Map<number, THREE.Texture>();

type Stop = readonly [number, string];

function fallbackTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function radialCanvas(size: number, stops: readonly Stop[]): THREE.Texture {
  if (typeof document === 'undefined') {
    return fallbackTexture();
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return fallbackTexture();
  }
  const r = size / 2;
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, css] of stops) {
    gradient.addColorStop(at, css);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft glow: white at the centre, falling off to transparent at the rim. */
export function haloTexture(size = 128): THREE.Texture {
  const hit = haloCache.get(size);
  if (hit) return hit;
  const tex = radialCanvas(size, [
    [0, 'rgba(255,255,255,1)'],
    [0.25, 'rgba(255,255,255,0.45)'],
    [0.55, 'rgba(255,255,255,0.12)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  haloCache.set(size, tex);
  return tex;
}

/** Soft white dot for snow flakes and motes. */
export function flakeTexture(size = 64): THREE.Texture {
  const hit = flakeCache.get(size);
  if (hit) return hit;
  const tex = radialCanvas(size, [
    [0, 'rgba(255,255,255,1)'],
    [0.4, 'rgba(255,255,255,0.9)'],
    [0.75, 'rgba(255,255,255,0.35)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  flakeCache.set(size, tex);
  return tex;
}

export function disposeTextures(): void {
  for (const tex of haloCache.values()) tex.dispose();
  for (const tex of flakeCache.values()) tex.dispose();
  haloCache.clear();
  flakeCache.clear();
}
