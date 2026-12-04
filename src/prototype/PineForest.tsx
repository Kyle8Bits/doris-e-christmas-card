import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PINE = new THREE.Color('#164B35');
const SNOW = new THREE.Color('#F6F1E7');
const TRUNK = new THREE.Color('#B18B58').multiplyScalar(0.5);
const CORRIDOR = 5.5;

/** Colour a cone: pine green, lerping to snow over the top 25% of its height. Uses local (pre-translate) y. */
function paintCone(geo: THREE.BufferGeometry, height: number): void {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const snowStart = height / 2 - height * 0.25;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const f = THREE.MathUtils.clamp((pos.getY(i) - snowStart) / (height * 0.25), 0, 1);
    c.copy(PINE).lerp(SNOW, f);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function paintSolid(geo: THREE.BufferGeometry, color: THREE.Color): void {
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function buildTreeGeometry(): THREE.BufferGeometry {
  const tiers = [
    { r: 1.6, h: 3.2, y: 1.6 },
    { r: 1.2, h: 2.8, y: 3.4 },
    { r: 0.8, h: 2.4, y: 5.2 },
  ];
  const parts: THREE.BufferGeometry[] = tiers.map(({ r, h, y }) => {
    const cone = new THREE.ConeGeometry(r, h, 6, 1, true);
    paintCone(cone, h);
    cone.translate(0, y, 0);
    return cone;
  });

  const trunk = new THREE.CylinderGeometry(0.12, 0.16, 1.4, 5);
  paintSolid(trunk, TRUNK);
  trunk.translate(0, 0.7, 0);
  parts.push(trunk);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('PineForest: mergeGeometries failed');
  return merged;
}

export function PineForest({ count, spread }: { count: number; spread: number }) {
  const geometry = useMemo(buildTreeGeometry, []);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    // Clamp so the corridor rejection below always terminates.
    const s = Math.max(spread, CORRIDOR * 2 + 1);
    let i = 0;
    while (i < count) {
      const x = (Math.random() - 0.5) * s;
      const z = (Math.random() - 0.5) * s;
      if (Math.abs(x) < CORRIDOR) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.85 + Math.random() * 0.4);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      i++;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count, spread]);

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, count]}>
      <meshLambertMaterial vertexColors flatShading />
    </instancedMesh>
  );
}
