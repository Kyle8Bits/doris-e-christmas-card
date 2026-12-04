import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import { buildVillagePropsGeometry, disposePropGeometries } from '../geometry/props';
import { getMaterial } from '../materials/registry';

/*
 * Static village dressing. One unique merged geometry, world coordinates baked
 * in, so it is a plain mesh rather than an instanced one.
 */
export function VillageProps(): ReactElement {
  const geometry = useMemo(() => buildVillagePropsGeometry(), []);
  const material = getMaterial('wood');

  useEffect(() => {
    return () => {
      disposePropGeometries();
    };
  }, []);

  return <mesh geometry={geometry} material={material} />;
}
