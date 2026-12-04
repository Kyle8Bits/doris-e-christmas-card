import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { StressScene } from './StressScene';
import { FrameMonitor } from './FrameMonitor';
import type { FrameReport } from './FrameMonitor';

const DPR_STEPS = [1, 1.5, 2];
const TREE_STEPS = [400, 860, 1400];
const SNOW_STEPS = [600, 1400, 2500];

function nextStep(steps: number[], current: number): number {
  const i = steps.indexOf(current);
  return steps[(i + 1) % steps.length];
}

function fpsColor(fps: number): string {
  if (fps >= 55) return '#7BE495';
  if (fps >= 30) return '#B18B58';
  return '#E5534B';
}

const panelStyle: CSSProperties = {
  position: 'absolute',
  top: 'calc(env(safe-area-inset-top, 0px) + 8px)',
  left: 8,
  width: 'min(300px, calc(100vw - 16px))',
  padding: 10,
  borderRadius: 8,
  background: 'rgba(8,21,37,0.78)',
  border: '1px solid rgba(232,197,128,0.25)',
  color: '#F4DFB1',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.5,
  pointerEvents: 'auto',
  zIndex: 10,
};

const buttonStyle: CSSProperties = {
  fontFamily: 'inherit',
  fontSize: 12,
  padding: '8px 10px',
  borderRadius: 6,
  border: '1px solid rgba(232,197,128,0.4)',
  background: 'rgba(36,59,84,0.9)',
  color: '#F6F1E7',
  cursor: 'pointer',
};

export default function PrototypeApp() {
  const [treeCount, setTreeCount] = useState(860);
  const [snowCount, setSnowCount] = useState(1400);
  const [lanternCount] = useState(14);
  const [aerial, setAerial] = useState(false);
  const [dpr, setDpr] = useState(2);
  const [antialias, setAntialias] = useState(false);
  const [report, setReport] = useState<FrameReport | null>(null);

  const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio : dpr;
  const effectiveDpr = Math.min(dpr, deviceDpr);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#081525' }}>
      <Canvas
        // Antialias is a renderer-creation option, so remount to apply a change.
        key={antialias ? 'aa' : 'noaa'}
        dpr={effectiveDpr}
        gl={{ antialias, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false }}
        camera={{ fov: 62, near: 0.3, far: 900, position: [0, 1.8, 15] }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.shadowMap.enabled = false;
        }}
      >
        <StressScene treeCount={treeCount} snowCount={snowCount} lanternCount={lanternCount} aerial={aerial} />
        <FrameMonitor onReport={setReport} />
      </Canvas>

      <div className="safe-area" style={panelStyle}>
        <div style={{ fontSize: 22, fontWeight: 700, color: report ? fpsColor(report.fps) : '#F6F1E7' }}>
          {report ? report.fps.toFixed(0) : '--'}
          <span style={{ fontSize: 11, fontWeight: 400, marginLeft: 6 }}>fps median</span>
        </div>
        <div>1% low: {report ? report.min1.toFixed(0) : '--'} fps</div>
        <div>frames: {report ? report.frames : 0}</div>
        <div>
          trees {treeCount} · snow {snowCount} · lanterns {lanternCount}
        </div>
        <div>
          dpr {effectiveDpr} · aa {antialias ? 'on' : 'off'} · aerial {aerial ? 'on' : 'off'}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          <button style={buttonStyle} onClick={() => setAerial((v) => !v)}>
            aerial: {aerial ? 'on' : 'off'}
          </button>
          <button style={buttonStyle} onClick={() => setAntialias((v) => !v)}>
            aa: {antialias ? 'on' : 'off'}
          </button>
          <button style={buttonStyle} onClick={() => setDpr((d) => nextStep(DPR_STEPS, d))}>
            dpr: {dpr}
          </button>
          <button style={buttonStyle} onClick={() => setTreeCount((c) => nextStep(TREE_STEPS, c))}>
            trees: {treeCount}
          </button>
          <button style={buttonStyle} onClick={() => setSnowCount((c) => nextStep(SNOW_STEPS, c))}>
            snow: {snowCount}
          </button>
        </div>
      </div>
    </div>
  );
}
