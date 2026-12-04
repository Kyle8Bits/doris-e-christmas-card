import * as THREE from 'three';
import { C } from '../../config/palette';
import { haloTexture } from './halo';

/*
 * Shared material singletons. Many meshes reference one instance, so each
 * shader program compiles once.
 *
 * Shader-affecting flags (transparent, blending, vertexColors, fog, flatShading,
 * toneMapped) are fixed at creation. Never mutate them later: that re-links the
 * program at the moment the user taps. Create a second variant instead.
 */

export type MaterialKey =
  | 'snow' | 'snowLit' | 'pine' | 'wood' | 'woodDark' | 'stone'
  | 'emitterGold' | 'emitterCream' | 'emitterCold' | 'emitterWhite'
  | 'haloAdditive' | 'contactShadow' | 'mountain' | 'ice' | 'smoke';

const cache = new Map<MaterialKey, THREE.Material>();

function create(key: MaterialKey): THREE.Material {
  switch (key) {
    // The only two Standard materials in the project: a faint sheen sells snow.
    case 'snow':
      return new THREE.MeshStandardMaterial({
        roughness: 0.95,
        metalness: 0,
        vertexColors: true,
        flatShading: true,
      });

    case 'snowLit':
      // Slightly brighter than 'snow'. Also the only material with polygon
      // offset: it is used solely by the snow path ribbon, which must win the
      // depth test against the terrain it sits on.
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(1.12, 1.12, 1.12),
        roughness: 0.95,
        metalness: 0,
        vertexColors: true,
        flatShading: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });

    case 'pine':
    case 'wood':
    case 'woodDark':
    case 'stone':
      return new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
      });

    case 'mountain':
      // The distant mountains ARE the haze. Fogging them double-counts.
      return new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        fog: false,
      });

    // Emitters: unlit by tone mapping so they sit at true white-hot values
    // while everything else compresses below 1.0. This is the bloom substitute.
    case 'emitterGold':
      return new THREE.MeshBasicMaterial({ color: C.gold, toneMapped: false, fog: true });
    case 'emitterCream':
      return new THREE.MeshBasicMaterial({ color: C.cream, toneMapped: false, fog: true });
    case 'emitterCold':
      return new THREE.MeshBasicMaterial({ color: C.winterMuted, toneMapped: false, fog: true });

    case 'emitterWhite':
      // Neutral, so per-instance colour has full authority. Used by the cottage
      // window panes and the tree lights, whose colour is animated from a cold
      // unlit tone to gold: a tinted base material would multiply into that and
      // make the unlit state impossible to reach.
      return new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });

    case 'ice':
      // The second and last Standard material in the project. Ice needs a
      // specular lobe to read as ice; Lambert has none, so the frozen river
      // would look like flat grey paint.
      return new THREE.MeshStandardMaterial({
        roughness: 0.12,
        metalness: 0,
        vertexColors: true,
        flatShading: true,
      });

    case 'smoke':
      // Faint, additive-free: chimney smoke must lighten the sky behind it
      // without glowing. depthWrite off so the puffs do not sort against
      // each other.
      return new THREE.MeshBasicMaterial({
        color: C.snow,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        fog: true,
      });

    case 'haloAdditive':
      // depthTest: true is essential. It lets opaque geometry reject glow
      // fragments early, so a lantern behind a cottage does not bleed through it.
      return new THREE.MeshBasicMaterial({
        map: haloTexture(),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      });

    case 'contactShadow':
      return new THREE.MeshBasicMaterial({
        map: haloTexture(),
        color: C.winterDeep,
        blending: THREE.MultiplyBlending,
        transparent: true,
        depthWrite: false,
        // Required by MultiplyBlending since three r152, and three logs a
        // console.error every frame without it. That is not only noise: an
        // error call inside the render loop is genuinely expensive, and with
        // the browser devtools open it was firing once per frame for the whole
        // session.
        premultipliedAlpha: true,
      });
  }
}

export function getMaterial(key: MaterialKey): THREE.Material {
  let mat = cache.get(key);
  if (!mat) {
    mat = create(key);
    cache.set(key, mat);
  }
  return mat;
}

export function disposeMaterials(): void {
  for (const mat of cache.values()) mat.dispose();
  cache.clear();
}
