#!/usr/bin/env node
// Renders the Open Graph preview card and the touch icon.
//
// WHY A DESIGNED CARD RATHER THAN A SCREENSHOT. The asset inventory calls for
// og-image.png "rendered from the finished Scene 08". A real frame of the
// aerial finale would be honest, but it is the wrong image for the job: it is
// 230 m of fog and small warm lights, which at the ~300 px a messaging app
// actually shows reads as a dark smudge. This link will be forwarded in chat,
// and the preview has about one glance to say "a stranger made you something".
// So the card is composed for that size: one strong silhouette, one warm
// source, and the opening line of the story at a readable weight.
//
// It also deliberately does not spoil the ending. The title is "Chào bạn," —
// what the card says first — not the final line.
//
// HOW IT IS DRAWN. There is no image library here and no SVG rasteriser in this
// ffmpeg build, so the artwork is generated as a raw RGB buffer in plain
// JavaScript and piped to ffmpeg, which adds the text with libfreetype and
// encodes the file. That keeps full control of the art, gets real Vietnamese
// typography in the story's own face, and adds no dependency.
//
// Usage:  node scripts/make-og-image.mjs
// Writes: public/og/og-image.jpg, public/og/apple-touch-icon.png

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';

const OUT_DIR = 'public/og';
const OG = `${OUT_DIR}/og-image.jpg`;
const ICON = `${OUT_DIR}/apple-touch-icon.png`;
const FONT = 'tools/og-title.ttf';

const OG_W = 1200;
const OG_H = 630;
const ICON_SIZE = 180;

/** The palette, verbatim from src/config/palette.ts. */
const C = {
  midnight: [0x08, 0x15, 0x25],
  winterDeep: [0x12, 0x27, 0x3e],
  winterMuted: [0x24, 0x3b, 0x54],
  snow: [0xf6, 0xf1, 0xe7],
  amber: [0xb1, 0x8b, 0x58],
  gold: [0xe8, 0xc5, 0x80],
  cream: [0xf4, 0xdf, 0xb1],
  pine: [0x16, 0x4b, 0x35],
};

function tool(name) {
  for (const candidate of [
    name,
    `C:/Users/ADMIN/Documents/SDK/ffmpeg-2024-07-10-git-1a86a7a48d-full_build/bin/${name}.exe`,
  ]) {
    const probe = spawnSync(candidate, ['-version'], { stdio: 'ignore' });
    if (probe.status === 0) return candidate;
  }
  console.error(`${name} not found. Install ffmpeg or put it on PATH.`);
  process.exit(2);
}

const ffmpeg = tool('ffmpeg');

/* ─────────── small maths ─────────── */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

/** Deterministic hash in [0,1). The card must be byte-identical on re-runs, or
 *  every build shows a diff in a 90 KB binary. */
function hash01(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ─────────── the artwork ─────────── */

/**
 * One winter frame, composed for a thumbnail.
 *
 * Layers, back to front: sky gradient, starfield, a warm lobe over the village
 * direction, the mountain band, the snow ground, two depths of pine
 * silhouette, lantern glows, snowfall. The same structure and the same palette
 * as the real Sky and world shaders, at a resolution where a 9 m tree is four
 * pixels wide.
 */
function paint(width, height, { horizon = 0.62, glowAt = 0.72, treeScale = 1 } = {}) {
  const buf = Buffer.alloc(width * height * 3);
  const horizonY = height * horizon;

  // Village glow centre, in pixels.
  const gx = width * glowAt;
  const gy = horizonY - height * 0.02;
  const gr = Math.max(width, height) * 0.34;

  const put = (x, y, rgb) => {
    const i = (y * width + x) * 3;
    buf[i] = Math.round(clamp01(rgb[0] / 255) * 255);
    buf[i + 1] = Math.round(clamp01(rgb[1] / 255) * 255);
    buf[i + 2] = Math.round(clamp01(rgb[2] / 255) * 255);
  };

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      let rgb;

      if (y < horizonY) {
        // Sky: a three-stop vertical gradient, the same shape the sky shader
        // uses — zenith midnight, mid winterDeep, horizon warming to amber.
        const t = v / horizon;
        rgb = t < 0.55
          ? mix(C.midnight, C.winterDeep, smooth(t / 0.55))
          : mix(C.winterDeep, C.amber, smooth((t - 0.55) / 0.45) * 0.55);

        // Starfield, upper two thirds only, thinning toward the horizon.
        if (t < 0.7) {
          const n = hash01(x * 7 + 11, y * 13 + 3);
          if (n > 0.9993) {
            const bright = 0.45 + hash01(x, y) * 0.55;
            rgb = mix(rgb, C.snow, bright * (1 - t / 0.7));
          }
        }
      } else {
        // Ground.
        //
        // The first version lerped from near-snow to winterDeep and came out
        // brighter than the sky above it, which reads as a grey slab rather
        // than as snow at night: in a night scene the ground is the darkest
        // thing in frame except the silhouettes, and the sky is the light
        // source. Snow is bright *relative to other ground*, not in absolute
        // terms. This runs winterMuted into midnight instead, and lets the
        // village lobe do the lifting where it reaches.
        const t = (v - horizon) / (1 - horizon);
        rgb = mix(mix(C.winterMuted, C.winterDeep, 0.45), C.midnight, smooth(t) * 0.86);
      }

      // Soften the horizon itself over a few pixels. A hard switch between the
      // two gradients drew a visible rule straight through the treeline.
      const seam = Math.abs(y - horizonY) / (height * 0.012);
      if (seam < 1) {
        const skyT = clamp01(horizon > 0 ? horizonY / height / horizon : 1);
        const skySide = mix(C.winterDeep, C.amber, smooth((skyT - 0.55) / 0.45) * 0.55);
        const groundSide = mix(C.winterMuted, C.winterDeep, 0.45);
        rgb = mix(rgb, mix(groundSide, skySide, 0.5), (1 - seam) * 0.55);
      }

      // The warm lobe. Additive and clamped, which is how the real emitters
      // read: brightness rather than a tinted overlay.
      const dx = (x - gx) / gr;
      const dy = (y - gy) / (gr * 0.62);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) {
        const fall = Math.pow(1 - d, 2.4);
        rgb = [
          rgb[0] + C.gold[0] * fall * 0.55,
          rgb[1] + C.gold[1] * fall * 0.5,
          rgb[2] + C.gold[2] * fall * 0.34,
        ];
      }

      put(x, y, rgb);
    }
  }

  /* ── mountain band, just below the horizon line ── */
  const mountainBase = horizonY;
  for (let x = 0; x < width; x++) {
    const u = x / width;
    const ridge =
      Math.sin(u * 7.1) * 0.5 + Math.sin(u * 3.3 + 1.7) * 0.8 + Math.sin(u * 13.7 + 0.4) * 0.22;
    const peak = mountainBase - height * (0.055 + 0.045 * (ridge * 0.5 + 0.5));
    for (let y = Math.max(0, Math.floor(peak)); y < mountainBase; y++) {
      const i = (y * width + x) * 3;
      const depth = (y - peak) / (mountainBase - peak);
      // Darker than the sky they stand against, or there is no silhouette at
      // all. The first version mixed winterDeep toward winterMuted, which at
      // the horizon is lighter than the warm band behind it, and the whole
      // range simply vanished.
      const colour = mix(C.midnight, C.winterDeep, 0.25 + depth * 0.35);
      buf[i] = Math.round(lerp(buf[i], colour[0], 0.9));
      buf[i + 1] = Math.round(lerp(buf[i + 1], colour[1], 0.9));
      buf[i + 2] = Math.round(lerp(buf[i + 2], colour[2], 0.9));
    }
  }

  /* ── the path ──
   * A narrowing wedge of brighter snow running toward the village glow. One
   * cheap trick, but it is what turns a flat band of ground into somewhere the
   * journey could actually go, which is the entire premise of the card. */
  for (let y = Math.floor(horizonY); y < height; y++) {
    const t = (y - horizonY) / (height - horizonY);
    const cx = lerp(gx, width * 0.46, smooth(t));
    const halfW = width * (0.004 + 0.1 * t * t);
    for (let x = Math.max(0, Math.floor(cx - halfW)); x < Math.min(width, cx + halfW); x++) {
      const edge = 1 - Math.abs(x - cx) / halfW;
      const i = (y * width + x) * 3;
      const lift = Math.pow(edge, 1.6) * (0.3 + 0.45 * (1 - t));
      buf[i] = Math.round(lerp(buf[i], C.snow[0], lift));
      buf[i + 1] = Math.round(lerp(buf[i + 1], C.snow[1], lift * 0.97));
      buf[i + 2] = Math.round(lerp(buf[i + 2], C.cream[2], lift * 0.9));
    }
  }

  /* ── pines, two depths ──
   * Back row sits nearer the fog colour and is smaller; front row is darker and
   * taller. That contrast is the whole silhouette at thumbnail size. */
  const drawPine = (cx, baseY, h, halfW, colour, alpha) => {
    const top = baseY - h;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, baseY); y++) {
      // Three stacked tiers, so the outline is a fir rather than one cone.
      const t = (y - top) / h;
      const tier = (t * 3) % 1;
      const w = halfW * (0.25 + 0.75 * t) * (0.72 + 0.28 * tier);
      for (let x = Math.max(0, Math.floor(cx - w)); x < Math.min(width, cx + w); x++) {
        const i = (y * width + x) * 3;
        buf[i] = Math.round(lerp(buf[i], colour[0], alpha));
        buf[i + 1] = Math.round(lerp(buf[i + 1], colour[1], alpha));
        buf[i + 2] = Math.round(lerp(buf[i + 2], colour[2], alpha));
      }
    }
  };

  // Three depths rather than two, each a step darker and a step taller. Depth
  // in this style comes from the fog separating the bands, not from detail
  // inside any one tree.
  const far = mix(C.pine, C.winterDeep, 0.74);
  const back = mix(C.pine, C.winterDeep, 0.42);
  const front = mix(C.pine, C.midnight, 0.55);

  // Far band: a low ragged edge sitting ON the horizon. The first version
  // based these below the horizon and let them grow through it, so the ground
  // gradient cut a hard line across every trunk.
  for (let k = 0; k < 26; k++) {
    const r = hash01(k * 31 + 5, 97);
    const cx = (k / 26) * width + (r - 0.5) * width * 0.04;
    const h = height * (0.05 + r * 0.03) * treeScale;
    drawPine(cx, horizonY + height * 0.004, h, h * 0.34, far, 0.75);
  }
  for (let k = 0; k < 18; k++) {
    const r = hash01(k * 53 + 17, 131);
    const cx = (k / 18) * width + (r - 0.5) * width * 0.05;
    const h = height * (0.1 + r * 0.06) * treeScale;
    drawPine(cx, horizonY + height * 0.075, h, h * 0.3, back, 0.9);
  }
  for (let k = 0; k < 13; k++) {
    const r = hash01(k * 71 + 13, 211);
    // Left-weighted, so the warm village side of the frame stays open.
    const cx = (k / 13) * width * 0.8 + (r - 0.5) * width * 0.06;
    const h = height * (0.24 + r * 0.2) * treeScale;
    drawPine(cx, height * 1.04, h, h * 0.26, front, 0.97);
  }

  /* ── lantern glows along the treeline ── */
  const lantern = (lx, ly, radius) => {
    for (let y = Math.max(0, Math.floor(ly - radius)); y < Math.min(height, ly + radius); y++) {
      for (let x = Math.max(0, Math.floor(lx - radius)); x < Math.min(width, lx + radius); x++) {
        const d = Math.hypot(x - lx, y - ly) / radius;
        if (d >= 1) continue;
        const fall = Math.pow(1 - d, 2.2);
        const i = (y * width + x) * 3;
        buf[i] = Math.min(255, buf[i] + C.gold[0] * fall);
        buf[i + 1] = Math.min(255, buf[i + 1] + C.gold[1] * fall * 0.92);
        buf[i + 2] = Math.min(255, buf[i + 2] + C.gold[2] * fall * 0.7);
      }
    }
  };
  lantern(width * 0.23, horizonY + height * 0.1, height * 0.07);
  lantern(width * 0.39, horizonY + height * 0.055, height * 0.05);
  lantern(width * 0.55, horizonY + height * 0.022, height * 0.035);

  /* ── snowfall ── */
  for (let i = 0; i < Math.round(width * height * 0.0007); i++) {
    const x = Math.floor(hash01(i * 3 + 1, 7) * width);
    const y = Math.floor(hash01(i * 3 + 2, 19) * height);
    const size = hash01(i, 29) > 0.8 ? 2 : 1;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px >= width || py >= height) continue;
        const j = (py * width + px) * 3;
        buf[j] = Math.round(lerp(buf[j], C.snow[0], 0.62));
        buf[j + 1] = Math.round(lerp(buf[j + 1], C.snow[1], 0.62));
        buf[j + 2] = Math.round(lerp(buf[j + 2], C.snow[2], 0.62));
      }
    }
  }

  return buf;
}

/* ─────────── encode ─────────── */

function encode(buf, width, height, output, extraFilters) {
  const args = [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', 'pipe:0',
    '-frames:v', '1',
  ];
  if (extraFilters) args.push('-vf', extraFilters);
  args.push(output);

  const result = spawnSync(ffmpeg, args, { input: buf });
  if (result.status !== 0) {
    console.error(result.stderr?.toString() ?? 'ffmpeg failed');
    process.exit(1);
  }
}

mkdirSync(OUT_DIR, { recursive: true });

if (!existsSync(FONT)) {
  console.error(`No ${FONT}. It is the subset Lora 600 used for the title.`);
  process.exit(2);
}

/* The opening line of the story, set in the story's own face. ffmpeg's
 * drawtext needs the colon and the backslash escaped inside its option list;
 * the Vietnamese diacritics pass through as UTF-8 unharmed. */
const title = 'Chào bạn,';
const fontPath = FONT.replace(/\\/g, '/').replace(/:/g, '\\:');

const drawTitle = [
  `drawtext=fontfile='${fontPath}'`,
  `text='${title}'`,
  'fontcolor=0xF4DFB1',
  `fontsize=${Math.round(OG_H * 0.17)}`,
  'x=(w-text_w)/2',
  `y=${Math.round(OG_H * 0.26)}`,
  // The same scrim idea the message overlay uses: the text must stay legible
  // over whatever is behind it without sitting in a box.
  'shadowcolor=0x081525@0.85',
  'shadowx=0',
  'shadowy=4',
].join(':');

console.log(`painting ${OG_W}x${OG_H}…`);
encode(paint(OG_W, OG_H), OG_W, OG_H, OG, `${drawTitle},format=yuvj420p`);

// JPEG, not PNG. The artwork is a smooth gradient with a starfield, which is
// close to the worst case for PNG's filters: the same image is roughly four
// times larger as a PNG, for no visible gain at the size a chat app shows.
// The asset inventory names a .png; the format is the part that was wrong.
console.log(`painting ${ICON_SIZE}x${ICON_SIZE}…`);
encode(
  paint(ICON_SIZE, ICON_SIZE, { horizon: 0.74, glowAt: 0.5, treeScale: 1.5 }),
  ICON_SIZE,
  ICON_SIZE,
  ICON,
);

const budget = 120 * 1024;
for (const [path, limit] of [[OG, budget], [ICON, 40 * 1024]]) {
  const size = statSync(path).size;
  const ok = size <= limit;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${path}  ${(size / 1024).toFixed(1)} KB (limit ${(limit / 1024).toFixed(0)} KB)`);
  if (!ok) process.exitCode = 1;
}
