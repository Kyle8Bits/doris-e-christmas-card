import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import { buildBridgeGeometry, disposeBridgeGeometry } from '../geometry/bridge';
import { getMaterial } from '../materials/registry';

export function Bridge(): ReactElement {
  const geometry = useMemo(() => buildBridgeGeometry(), []);

  useEffect(() => {
    return () => {
      disposeBridgeGeometry();
    };
  }, []);

  return <mesh geometry={geometry} material={getMaterial('wood')} />;
}
