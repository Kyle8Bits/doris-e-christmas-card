import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { buildCottageGeometry, disposeCottageGeometries } from '../geometry/cottage';
import { WINDOW_GLOW, WINDOW_SIZE } from '../geometry/cottageSpec';
import { getMaterial } from '../materials/registry';
import { cottagePlacements, windowSlots } from '../placement';
import type { CottagePlacement } from '../placement';

/* One body mesh per variant index into COTTAGES (three variants). */
const VARIANTS = [0, 1, 2] as const;

/* Merged-halo mode: one card per cottage, centred on the facade 2.4 m up. */
const MERGED_CARD = { width: 4.5, height: 4.0, lift: 2.4 } as const;

/* The tallest chimney tops out near 9 m, so the body culling sphere must reach above it. */
const BODY_HEIGHT_MARGIN = 9;

/* Module-level scratch. Nothing below allocates inside useFrame. */
const COLD = new THREE.Color(C.winterMuted);
const GOLD = new THREE.Color(C.gold);
const HALO_OFF = new THREE.Color(0, 0, 0);
const scratchPane = new THREE.Color();
const scratchGlow = new THREE.Color();
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function writeMatrix(
  mesh: THREE.InstancedMesh,
  i: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scale: number,
): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}

function splitByVariant(all: readonly CottagePlacement[]): CottagePlacement[][] {
  const out: CottagePlacement[][] = [[], [], []];
  for (const p of all) out[p.variant].push(p);
  return out;
}

/** Culling sphere for one body mesh. Three cannot infer it from instances. */
function bodyBounds(list: readonly CottagePlacement[]): THREE.Sphere | null {
  if (list.length === 0) return null;
  const box = new THREE.Box3();
  for (const p of list) {
    const [x, y, z] = p.position;
    box.expandByPoint(boundsTmp.set(x, y, z));
    box.expandByPoint(boundsTmp.set(x, y + BODY_HEIGHT_MARGIN, z));
  }
  box.expandByScalar(4);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

interface Track {
  /** Last written illumination per window pane; -1 forces the first write. */
  readonly paneV: Float32Array;
  /** Last written merged-card brightness per cottage. */
  readonly cardV: Float32Array;
  /** Last written merged-card yaw per cottage; a huge sentinel forces the first write. */
  readonly cardYaw: Float32Array;
  /** Scratch: summed lit value per cottage, reset each frame. */
  readonly cardSum: Float32Array;
}

export function Cottages({
  quality,
  litRef,
}: {
  quality: QualityTier;
  litRef: { current: Float32Array };
}): ReactElement {
  const placements = useMemo(() => cottagePlacements(), []);
  const slots = useMemo(() => windowSlots(), []);
  const groups = useMemo(() => splitByVariant(placements), [placements]);
  const bodyGeos = useMemo(() => VARIANTS.map((v) => buildCottageGeometry(v)), []);

  const geos = useMemo(
    () => ({
      pane: new THREE.PlaneGeometry(WINDOW_SIZE.width, WINDOW_SIZE.height),
      glow: new THREE.PlaneGeometry(WINDOW_GLOW.width, WINDOW_GLOW.height),
      card: new THREE.PlaneGeometry(MERGED_CARD.width, MERGED_CARD.height),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      geos.pane.dispose();
      geos.glow.dispose();
      geos.card.dispose();
      disposeCottageGeometries();
    };
  }, [geos]);

  const slotCount = slots.length;
  const cardCount = placements.length;

  // Windows per cottage, for the merged-card mean. Slot.cottage indexes placements.
  const windowsPerCottage = useMemo(() => {
    const n = new Uint16Array(cardCount);
    for (const s of slots) n[s.cottage]++;
    return n;
  }, [slots, cardCount]);

  const track = useMemo<Track>(
    () => ({
      paneV: new Float32Array(slotCount).fill(-1),
      cardV: new Float32Array(cardCount).fill(-1),
      cardYaw: new Float32Array(cardCount).fill(1e9),
      cardSum: new Float32Array(cardCount),
    }),
    [slotCount, cardCount],
  );

  const bodyRefs = [
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
  ];
  const paneRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);
  const cardRef = useRef<THREE.InstancedMesh>(null);

  const merged = QUALITY[quality].windowHalos === 'merged';

  // Matrices and instanceColor buffers are created before the first render, so
  // the shader compiles with instancing colour already enabled.
  useLayoutEffect(() => {
    groups.forEach((list, v) => {
      const mesh = bodyRefs[v].current;
      if (!mesh) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        writeMatrix(mesh, i, p.position[0], p.position[1], p.position[2], p.rotationY, p.scale);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = bodyBounds(list);
    });

    const panes = paneRef.current;
    const glow = glowRef.current;
    const card = cardRef.current;

    if (panes) {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const [x, y, z] = s.position;
        writeMatrix(panes, i, x, y, z, s.yaw, 1);
        panes.setColorAt(i, COLD);
      }
      panes.instanceMatrix.needsUpdate = true;
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
    }

    if (glow) {
      // Pushed out along the facing normal, so the card stays coplanar with its wall.
      const off = WINDOW_GLOW.offset;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const [x, y, z] = s.position;
        writeMatrix(
          glow,
          i,
          x + Math.sin(s.yaw) * off,
          y,
          z + Math.cos(s.yaw) * off,
          s.yaw,
          1,
        );
        glow.setColorAt(i, HALO_OFF);
      }
      glow.instanceMatrix.needsUpdate = true;
      if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
    }

    if (card) {
      for (let ci = 0; ci < placements.length; ci++) {
        const [x, y, z] = placements[ci].position;
        writeMatrix(card, ci, x, y + MERGED_CARD.lift, z, 0, 1);
        card.setColorAt(ci, HALO_OFF);
      }
      card.instanceMatrix.needsUpdate = true;
      if (card.instanceColor) card.instanceColor.needsUpdate = true;
    }
  }, [groups, slots, placements, merged]);

  useFrame((state) => {
    const panes = paneRef.current;
    const glow = glowRef.current;
    const card = cardRef.current;
    if (!panes) return;

    const lit = litRef.current;
    const cam = state.camera.position;

    let colourDirty = false;
    let matrixDirty = false;

    // One lit value per window drives both the pane and its glow card.
    for (let i = 0; i < slotCount; i++) {
      // Read defensively: the caller's array may be shorter than the window count.
      const v = clamp01(i < lit.length ? lit[i] : 0);
      if (Math.abs(v - track.paneV[i]) > 1e-4) {
        track.paneV[i] = v;
        scratchPane.copy(COLD).lerp(GOLD, v);
        panes.setColorAt(i, scratchPane);
        if (glow) {
          scratchGlow.copy(GOLD).multiplyScalar(v); // additive: unlit = black = invisible
          glow.setColorAt(i, scratchGlow);
        }
        colourDirty = true;
      }
    }

    // Merged mode: one billboarded card per cottage, brightness = mean of its windows.
    if (card) {
      track.cardSum.fill(0);
      for (let i = 0; i < slotCount; i++) {
        track.cardSum[slots[i].cottage] += clamp01(i < lit.length ? lit[i] : 0);
      }
      for (let ci = 0; ci < cardCount; ci++) {
        const n = windowsPerCottage[ci];
        const mean = n > 0 ? track.cardSum[ci] / n : 0;
        if (Math.abs(mean - track.cardV[ci]) > 1e-4) {
          track.cardV[ci] = mean;
          scratchGlow.copy(GOLD).multiplyScalar(mean);
          card.setColorAt(ci, scratchGlow);
          colourDirty = true;
        }

        const [x, y, z] = placements[ci].position;
        const yaw = Math.atan2(cam.x - x, cam.z - z);
        if (Math.abs(yaw - track.cardYaw[ci]) > 0.002) {
          track.cardYaw[ci] = yaw;
          writeMatrix(card, ci, x, y + MERGED_CARD.lift, z, yaw, 1);
          matrixDirty = true;
        }
      }
    }

    if (colourDirty) {
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
      if (glow?.instanceColor) glow.instanceColor.needsUpdate = true;
      if (card?.instanceColor) card.instanceColor.needsUpdate = true;
    }
    if (matrixDirty && card) {
      card.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {VARIANTS.map((v) => (
        <instancedMesh
          key={v}
          ref={bodyRefs[v]}
          args={[bodyGeos[v], getMaterial('wood'), groups[v].length]}
        />
      ))}
      <instancedMesh ref={paneRef} args={[geos.pane, getMaterial('emitterWhite'), slotCount]} />
      {merged ? (
        <instancedMesh ref={cardRef} args={[geos.card, getMaterial('haloAdditive'), cardCount]} />
      ) : (
        <instancedMesh ref={glowRef} args={[geos.glow, getMaterial('haloAdditive'), slotCount]} />
      )}
    </group>
  );
}
