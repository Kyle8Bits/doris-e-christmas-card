import * as THREE from 'three';

type Stop = [offset: number, alpha: number];

const haloCache = new Map<number, THREE.CanvasTexture>();
const snowflakeCache = new Map<number, THREE.CanvasTexture>();

function makeRadialTexture(size: number, stops: Stop[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
    for (const [offset, alpha] of stops) {
      gradient.addColorStop(offset, `rgba(255,255,255,${alpha})`);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createHaloTexture(size = 128): THREE.CanvasTexture {
  const cached = haloCache.get(size);
  if (cached) return cached;
  const texture = makeRadialTexture(size, [
    [0, 1],
    [0.25, 0.45],
    [0.55, 0.12],
    [1, 0],
  ]);
  haloCache.set(size, texture);
  return texture;
}

export function createSnowflakeTexture(size = 64): THREE.CanvasTexture {
  const cached = snowflakeCache.get(size);
  if (cached) return cached;
  const texture = makeRadialTexture(size, [
    [0, 1],
    [0.4, 0.7],
    [1, 0],
  ]);
  snowflakeCache.set(size, texture);
  return texture;
}
