export { Terrain, groundHeight } from './objects/Terrain';
export { SnowPath } from './objects/SnowPath';
export { PineForest } from './objects/PineForest';
export { Lanterns } from './objects/Lanterns';

export { haloTexture, flakeTexture, disposeTextures } from './materials/halo';
export { getMaterial, disposeMaterials } from './materials/registry';
export type { MaterialKey } from './materials/registry';

export { buildPineGeometry, disposePineGeometries } from './geometry/pine';
export type { PineVariant } from './geometry/pine';

export type { Placement } from './placement';
