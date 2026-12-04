#!/usr/bin/env node
// Architectural invariant checker.
//
// WHY THIS IS NOT ESLINT. The plan specifies these invariants as ESLint
// no-restricted-imports / no-restricted-syntax rules, and that was the right
// call when it was written. It cannot be done today: typescript-eslint refuses
// to load against TypeScript 7.0 ("typescript-eslint does not support TS 7.0",
// tracked at typescript-eslint#10940), and with no TS parser ESLint cannot read
// a single file in this project. The alternatives were to downgrade a compiler
// that builds cleanly in order to satisfy a linter, or to check the invariants
// directly. Downgrading a working toolchain to appease tooling is the wrong
// trade, so these are checked directly.
//
// It is deliberately narrow. Every rule below corresponds to a claim the
// implementation plan makes about this codebase being "enforced structurally,
// not by convention", and those claims were simply false while the `lint`
// script existed but errored out. Nothing here is about style.
//
// Switch back to typescript-eslint the moment it supports TS 7, and keep these
// rules — they are not something a general-purpose config would give you.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = 'src';

/** Source files, excluding tests: a test may reach anywhere, that is the job. */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path, out);
    } else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

/** Posix-style path relative to the repo root, for matching. */
const rel = (path) => relative('.', path).split(sep).join('/');

/** The module specifier of every static and dynamic import in a file. */
function imports(source) {
  const found = [];
  const patterns = [
    /\bimport\s+type\s+[^'"]*?from\s*['"]([^'"]+)['"]/g,
    /\bimport\s+[^'"]*?from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bexport\s+[^'"]*?from\s*['"]([^'"]+)['"]/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(source)) !== null) found.push(m[1]);
  }
  return found;
}

/* ─────────── the rules ─────────── */

/** Matches a bare package or a relative path that lands in a given directory. */
const hits = (spec, needles) =>
  needles.some((n) => spec === n || spec.startsWith(`${n}/`) || spec.includes(`/${n}/`));

const IMPORT_RULES = [
  {
    where: /^src\/config\//,
    forbid: (spec) =>
      hits(spec, [
        'state',
        'world',
        'ui',
        'camera',
        'experience',
        'environment',
        'perf',
        'audio',
        'fallback',
      ]) ||
      spec === 'react' ||
      spec === 'react-dom' ||
      spec.startsWith('motion') ||
      spec.startsWith('@react-three/'),
    why:
      'src/config is pure data. The 3D path, the reduced-motion transform and the 2D fallback all consume the same array, so it may import nothing from the app (three is allowed, for type positions only).',
  },
  {
    where: /^src\/world\//,
    forbid: (spec) =>
      spec === 'motion' ||
      spec.startsWith('motion/') ||
      spec.startsWith('framer-motion') ||
      hits(spec, ['ui', 'fallback']) ||
      /\/state\/machine$/.test(spec),
    why:
      'Motion animates DOM nodes. The hard, non-overlapping boundary between the two animation systems is what stops them claiming the same property. World objects also must not know about the UI, the fallback, or the state machine.',
  },
  {
    where: /^src\/ui\//,
    forbid: (spec) =>
      spec === 'three' ||
      spec.startsWith('three/') ||
      spec.startsWith('@react-three/') ||
      hits(spec, ['world', 'camera']),
    why:
      'src/ui is DOM only, which is the whole reason the messages are HTML rather than 3D text: typography, Vietnamese stacked diacritics and the aria-live region all need the DOM.',
  },
  {
    where: /^src\/fallback\//,
    forbid: (spec) =>
      spec === 'three' ||
      spec.startsWith('three/') ||
      spec.startsWith('@react-three/') ||
      hits(spec, ['world', 'camera', 'experience']),
    why:
      'The 2D fallback exists for devices where WebGL is absent or unreliable, which is most of the in-app-webview audience. Importing three here — even for a type, even transitively — puts the thing it replaces on its critical path.',
  },
];

/** drei exports that take ownership of the camera. */
const CAMERA_OWNERS = [
  'OrbitControls',
  'CameraControls',
  'CameraShake',
  'ScrollControls',
  'PresentationControls',
  'PerspectiveCamera',
  'useScroll',
];

const SYNTAX_RULES = [
  {
    name: 'camera write',
    // `x.camera.fov = …`, `x.camera.position = …`
    re: /\.camera\.(position|quaternion|rotation|fov|up|zoom|near|far)\s*=[^=]/g,
    where: (path) => !/^src\/(camera|prototype)\//.test(path),
    why:
      'Only CameraDirector writes the camera (criterion B2). Reading it to billboard toward the view is fine; writing it is what the runtime fingerprint tripwire exists to catch, and this is the cheaper half of the same check.',
  },
  {
    name: 'camera orient',
    re: /\.camera\.(lookAt|updateProjectionMatrix)\s*\(/g,
    where: (path) => !/^src\/(camera|prototype)\//.test(path),
    why:
      'Only CameraDirector orients the camera. It re-sets `up` and calls lookAt every frame, so a second caller produces a fight that reads as a one-frame flick.',
  },
  {
    name: 'camera transform mutate',
    re: /\.camera\.(position|quaternion|up)\.(set|copy|add|addScaledVector|sub|lerp|lerpVectors|applyQuaternion|setFromEuler|setFromUnitVectors)\s*\(/g,
    where: (path) => !/^src\/(camera|prototype)\//.test(path),
    why:
      'Mutating the camera transform in place is the same violation as assigning to it.',
  },
  {
    name: 'material flag mutation',
    // `mat.transparent = …` and friends. Creation uses object literals, so
    // this only fires on a real runtime mutation.
    re: /\.(transparent|blending|vertexColors|flatShading|toneMapped|depthWrite|depthTest)\s*=[^=]/g,
    where: () => true,
    why:
      'Shader-affecting material flags are fixed at creation. Changing one re-links the program on that material next render — which during play is the frame the user just tapped, a ~100 ms freeze at the most emotionally loaded moment in the piece. Pre-create both variants and swap the reference, or toggle `visible`.',
  },
  {
    name: 'explicit any',
    re: /(:\s*any\b|\bas\s+any\b)/g,
    where: () => true,
    why:
      'The config type system is what keeps the nine Vietnamese messages and the camera authoring honest. An `any` is where that stops applying.',
  },
];

/* ─────────── run ─────────── */

const files = walk(ROOT);
const problems = [];

for (const path of files) {
  const name = rel(path);
  const source = readFileSync(path, 'utf8');

  for (const rule of IMPORT_RULES) {
    if (!rule.where.test(name)) continue;
    for (const spec of imports(source)) {
      if (rule.forbid(spec)) {
        problems.push({ file: name, what: `imports "${spec}"`, why: rule.why });
      }
    }
  }

  for (const rule of SYNTAX_RULES) {
    if (!rule.where(name)) continue;
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(source)) !== null) {
      const line = source.slice(0, m.index).split('\n').length;
      problems.push({
        file: `${name}:${line}`,
        what: `${rule.name}: ${m[0].trim()}`,
        why: rule.why,
      });
    }
  }

  // drei camera owners, checked on the imported names rather than the path.
  if (!/^src\/camera\//.test(name) && source.includes('@react-three/drei')) {
    const block = /import\s*\{([^}]*)\}\s*from\s*['"]@react-three\/drei['"]/g;
    let m;
    while ((m = block.exec(source)) !== null) {
      for (const raw of m[1].split(',')) {
        const imported = raw.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '').trim();
        if (CAMERA_OWNERS.includes(imported)) {
          problems.push({
            file: name,
            what: `imports drei ${imported}`,
            why: 'Every one of these takes ownership of the camera. Only src/camera may mount a camera or a control that moves one.',
          });
        }
      }
    }
  }
}

console.log(`Checked ${files.length} source files for architectural invariants.`);

if (problems.length === 0) {
  console.log('  ok    every boundary holds');
  process.exit(0);
}

const byWhy = new Map();
for (const p of problems) {
  if (!byWhy.has(p.why)) byWhy.set(p.why, []);
  byWhy.get(p.why).push(p);
}

console.error('');
for (const [why, group] of byWhy) {
  for (const p of group) console.error(`  FAIL  ${p.file}  ${p.what}`);
  console.error(`        ${why}`);
  console.error('');
}
console.error(`${problems.length} violation${problems.length === 1 ? '' : 's'}.`);
process.exit(1);
