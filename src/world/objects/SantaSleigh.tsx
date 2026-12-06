import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';

/*
 * Low-poly sleigh, origin at ground level under the centre of the runners.
 * Front is +z. The body is a box whose ends are bent upward, which is the only
 * curve it needs. About 240 triangles.
 */

export interface SantaSleighProps {
  quality: QualityTier;
}

const LENGTH = 2.0;
const HALF_LENGTH = LENGTH / 2;
const CURL_FRONT = 0.35;
const CURL_BACK = 0.1;

/* Box with both ends lifted. Lift grows with the square of distance from centre. */
function buildCurvedBody(): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(1.5, 0.5, LENGTH, 2, 1, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const k = z / HALF_LENGTH;
    const lift = z > 0 ? CURL_FRONT : CURL_BACK;
    pos.setY(i, pos.getY(i) + lift * k * k);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function SantaSleigh({ quality }: SantaSleighProps): ReactElement {
  const body = useMemo(() => buildCurvedBody(), []);

  useEffect(() => {
    return () => {
      body.dispose();
    };
  }, [body]);

  return (
    <group>
      {/* body: sits on the runners, top edge at y = 0.75 */}
      <mesh geometry={body} position={[0, 0.5, 0]}>
        <meshStandardMaterial color={C.crimson} flatShading />
      </mesh>

      {/* gold runners and upright front posts */}
      {[-0.8, 0.8].map((x) => (
        <mesh key={`runner-${x}`} position={[x, 0.04, 0]}>
          <boxGeometry args={[0.1, 0.08, 2.4]} />
          <meshStandardMaterial color={C.ornamentGold} flatShading />
        </mesh>
      ))}
      <mesh position={[0, 0.2, 1.22]}>
        <boxGeometry args={[0.1, 0.35, 0.1]} />
        <meshStandardMaterial color={C.ornamentGold} flatShading />
      </mesh>

      {/* gold rails along the top edge */}
      {[-0.79, 0.79].map((x) => (
        <mesh key={`rail-${x}`} position={[x, 0.77, 0]}>
          <boxGeometry args={[0.08, 0.08, LENGTH + 0.1]} />
          <meshStandardMaterial color={C.ornamentGold} flatShading />
        </mesh>
      ))}
      <mesh position={[0, 0.77, HALF_LENGTH]}>
        <boxGeometry args={[1.5, 0.08, 0.08]} />
        <meshStandardMaterial color={C.ornamentGold} flatShading />
      </mesh>
      <mesh position={[0, 0.77, -HALF_LENGTH]}>
        <boxGeometry args={[1.5, 0.08, 0.08]} />
        <meshStandardMaterial color={C.ornamentGold} flatShading />
      </mesh>

      {/* presents stacked in the back */}
      <mesh position={[0, 0.95, -0.55]}>
        <boxGeometry args={[0.5, 0.4, 0.45]} />
        <meshStandardMaterial color={C.festiveGreen} flatShading />
      </mesh>
      <mesh position={[-0.38, 0.9, -0.5]}>
        <boxGeometry args={[0.36, 0.3, 0.36]} />
        <meshStandardMaterial color={C.lavender} flatShading />
      </mesh>
      <mesh position={[0.36, 0.88, -0.6]}>
        <boxGeometry args={[0.34, 0.26, 0.34]} />
        <meshStandardMaterial color={C.cream} flatShading />
      </mesh>

      {/* gold ribbon crossing the largest present */}
      {quality !== 'low' && (
        <>
          <mesh position={[0, 1.16, -0.55]}>
            <boxGeometry args={[0.06, 0.02, 0.47]} />
            <meshStandardMaterial color={C.ornamentGold} flatShading />
          </mesh>
          <mesh position={[0, 1.16, -0.55]}>
            <boxGeometry args={[0.52, 0.02, 0.06]} />
            <meshStandardMaterial color={C.ornamentGold} flatShading />
          </mesh>
        </>
      )}
    </group>
  );
}
