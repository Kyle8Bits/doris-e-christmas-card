#!/usr/bin/env node
// Bundle budget gate. Run after `vite build`.
//
// The brief sets a hard 2 MB ceiling on the initial compressed payload and a
// 3 s target to the first world frame on good 4G. Neither is checkable here —
// time-to-first-frame needs a device — but the thing that silently eats both is
// checkable, and it is the one number that drifts without anyone noticing: the
// size of the JavaScript chunk that has to arrive before anything renders.
//
// `three` dominates it. The realistic way this budget gets blown is not a
// deliberate decision but one convenient import from @react-three/drei
// dragging in a subtree nobody looked at, which is exactly the kind of change
// that passes review.
//
// What counts as "initial" here is what the browser must have before Scene 00
// can appear: the HTML, the entry JS chunk, the stylesheet, and the one
// preloaded font face. The lazily-imported 2D fallback and the other two font
// faces are reported but excluded, because a device that renders in 3D never
// fetches the first and does not need the others to read the opening message.

import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const ASSETS = join(DIST, 'assets');

/** Hard gates. Exceeding any of these fails the build. */
const LIMITS = {
  /** The entry chunk, gzipped. */
  entryJs: 600 * 1024,
  /** Everything needed before the first frame, gzipped. */
  initialTotal: 900 * 1024,
  /** Font faces on the critical path (the preloaded one only). */
  criticalFonts: 60 * 1024,
};

/** Softer targets. Exceeding one is reported, not fatal. */
const TARGETS = {
  entryJs: 550 * 1024,
  criticalFonts: 40 * 1024,
};

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function sizes(path) {
  const raw = readFileSync(path);
  return {
    raw: raw.length,
    gzip: gzipSync(raw, { level: 9 }).length,
    // Reported because every recommended host serves Brotli, so this is closer
    // to what a phone actually downloads. The gate is still on gzip: it is the
    // pessimistic number and the one that does not depend on host config.
    brotli: brotliCompressSync(raw, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

function listAssets() {
  try {
    return readdirSync(ASSETS).filter((f) => statSync(join(ASSETS, f)).isFile());
  } catch {
    console.error(`No ${ASSETS}. Run \`npm run build\` first.`);
    process.exit(2);
  }
}

const assets = listAssets();
const js = assets.filter((f) => f.endsWith('.js'));
const css = assets.filter((f) => f.endsWith('.css'));

if (js.length === 0) {
  console.error('No JavaScript emitted. Something is wrong with the build.');
  process.exit(2);
}

// The entry chunk is the largest one. Vite names lazy chunks after their
// source module, but matching on names would break the moment a chunk is
// renamed, and "largest" has been the entry for every build of this project.
const entry = js
  .map((f) => ({ file: f, ...sizes(join(ASSETS, f)) }))
  .sort((a, b) => b.gzip - a.gzip);

const html = sizes(join(DIST, 'index.html'));
const cssTotal = css
  .map((f) => sizes(join(ASSETS, f)))
  .reduce((acc, s) => ({ raw: acc.raw + s.raw, gzip: acc.gzip + s.gzip, brotli: acc.brotli + s.brotli }), {
    raw: 0,
    gzip: 0,
    brotli: 0,
  });

// woff2 is already Brotli-compressed internally; gzipping it again saves
// nothing, so the raw size is the transfer size.
const fontDir = join(DIST, 'fonts');
let criticalFonts = 0;
let otherFonts = 0;
try {
  for (const f of readdirSync(fontDir)) {
    if (!f.endsWith('.woff2')) continue;
    const bytes = statSync(join(fontDir, f)).size;
    // Only lora-400 is preloaded; see the <link rel="preload"> in index.html.
    if (f.includes('lora-400')) criticalFonts += bytes;
    else otherFonts += bytes;
  }
} catch {
  console.warn('No dist/fonts — fonts are not being emitted.');
}

const initialTotal = html.gzip + entry[0].gzip + cssTotal.gzip + criticalFonts;

console.log('Initial payload (what must arrive before Scene 00)');
console.log('');
console.log(`  index.html        ${kb(html.gzip).padStart(10)} gzip`);
console.log(
  `  ${entry[0].file.padEnd(28)}${kb(entry[0].gzip).padStart(10)} gzip   (${kb(entry[0].brotli)} brotli, ${kb(entry[0].raw)} raw)`,
);
console.log(`  stylesheet        ${kb(cssTotal.gzip).padStart(10)} gzip`);
console.log(`  lora-400.woff2    ${kb(criticalFonts).padStart(10)}`);
console.log(`  ${'─'.repeat(44)}`);
console.log(`  total             ${kb(initialTotal).padStart(10)}`);
console.log('');

if (entry.length > 1) {
  console.log('Deferred (not on the critical path)');
  for (const chunk of entry.slice(1)) {
    console.log(`  ${chunk.file.padEnd(28)}${kb(chunk.gzip).padStart(10)} gzip`);
  }
  if (otherFonts > 0) console.log(`  other font faces  ${kb(otherFonts).padStart(10)}`);
  console.log('');
}

const failures = [];
const warnings = [];

const check = (name, actual, limit, target) => {
  if (actual > limit) failures.push(`${name}: ${kb(actual)} exceeds the ${kb(limit)} gate`);
  else if (target !== undefined && actual > target) {
    warnings.push(`${name}: ${kb(actual)} is over the ${kb(target)} target (gate is ${kb(limit)})`);
  }
};

check('entry chunk', entry[0].gzip, LIMITS.entryJs, TARGETS.entryJs);
check('initial total', initialTotal, LIMITS.initialTotal);
check('critical fonts', criticalFonts, LIMITS.criticalFonts, TARGETS.criticalFonts);

// A single lazy chunk is expected: the 2D fallback. More than that means
// something on the critical path has been split by accident, which trades one
// request for two on a mobile connection.
if (js.length > 2) {
  warnings.push(`${js.length} JS chunks emitted; only the 2D fallback should be split out`);
}

for (const w of warnings) console.log(`  warn  ${w}`);
for (const f of failures) console.error(`  FAIL  ${f}`);

if (failures.length > 0) {
  console.error('');
  console.error('Bundle budget exceeded. Check the drei and three imports first.');
  process.exit(1);
}

console.log(`  ok    every budget met (${kb(LIMITS.initialTotal - initialTotal)} of headroom)`);
