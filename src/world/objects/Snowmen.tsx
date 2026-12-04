import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import { buildSnowmanGeometry, disposePropGeometries } from '../geometry/props';
import { getMaterial } from '../materials/registry';
import { snowmanPlacements } from '../placement';

/*
 * Only three snowmen exist, so they are plain meshes, not an instanced mesh.
 * Each one has its own hat variant, which means its own geometry.
 */
export function Snowmen(): ReactElement {
  const placements = useMemo(() => snowmanPlacements(), []);
  const geometries = useMemo(() => [0, 1, 2].map((v) => buildSnowmanGeometry(v)), []);
  const material = getMaterial('snow');

  useEffect(() => {
    return () => {
      disposePropGeometries();
    };
  }, []);

  return (
    <group>
      {placements.map((p, i) => (
        <mesh
          key={i}
          geometry={geometries[p.variant]}
          material={material}
          position={p.position}
          rotation={[0, p.rotationY, 0]}
          scale={p.scale}
        />
      ))}
    </group>
  );
}
