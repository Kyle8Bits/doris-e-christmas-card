export { Terrain, groundHeight } from './objects/Terrain';
export { SnowPath } from './objects/SnowPath';
export { PineForest } from './objects/PineForest';
export { Lanterns } from './objects/Lanterns';
export { Bridge } from './objects/Bridge';
export { FrozenRiver } from './objects/FrozenRiver';
export { Hills } from './objects/Hills';
export { Mountains } from './objects/Mountains';
export { Cottages } from './objects/Cottages';
export { ChimneySmoke } from './objects/ChimneySmoke';
export { ChristmasTree } from './objects/ChristmasTree';
export { Snowmen } from './objects/Snowmen';
export { Presents } from './objects/Presents';
export { Patronuses } from './objects/Patronuses';
export { VillageProps } from './objects/VillageProps';
export { ContactShadows } from './objects/ContactShadows';

// V2 characters, sleigh and magic. Each reads EnvChannels inside useFrame.
export { Santa } from './characters/Santa';
export { Reindeer } from './characters/Reindeer';
export { SleighFormation } from './characters/SleighFormation';
export { ReindeerFootprints } from './objects/ReindeerFootprints';
export { Aurora } from './effects/Aurora';
export { SleighTrail } from './effects/SleighTrail';
export { MagicRibbon } from './effects/MagicRibbon';
export { OrnamentSparkles } from './effects/OrnamentSparkles';
export { StarParticles } from './particles/StarParticles';

export { haloTexture, flakeTexture, disposeTextures } from './materials/halo';
export { getMaterial, disposeMaterials } from './materials/registry';
export type { MaterialKey } from './materials/registry';

export { buildPineGeometry, disposePineGeometries } from './geometry/pine';
export type { PineVariant } from './geometry/pine';
export { COTTAGES, WINDOW_SIZE, WINDOW_GLOW } from './geometry/cottageSpec';
export type { CottageSpec, WindowAnchor } from './geometry/cottageSpec';

export type { Placement } from './placement';
export { windowSlots, smokeSlots, cottagePlacements } from './placement';
export type { CottagePlacement, CottageZone, WindowSlot, SmokeSlot, ShadowDecal } from './placement';
