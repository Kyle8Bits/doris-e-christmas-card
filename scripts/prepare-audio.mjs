#!/usr/bin/env node
// Turns a supplied instrumental into a seamlessly looping, budget-sized track.
//
// Two problems, both measured rather than assumed, and both fatal to the thing
// the brief actually asks for ("one looping instrumental … seamless loop").
//
// THE LOOP. A track that simply ends does not loop; it restarts. The supplied
// file ended at RMS -21 dB — essentially its own average level — and began at
// -32 dB, so `loop = true` produced an 11 dB lurch, plus a waveform
// discontinuity at the splice that a listener hears as a click. No amount of
// care in the player can fix that: it is a property of the file.
//
// The fix is to fold the end of the track over its own beginning. Writing T for
// the original of length L and d for the crossfade:
//
//     N = crossfade(T[L-d .. L] fading out, T[0 .. d] fading in) ++ T[d .. L-d]
//
// N ends on the audio at T[L-d], and N *begins* with that same audio at full
// level, so the join is continuous by construction rather than by luck. The
// crossfade then hands over to T[d] and the piece continues normally. N is d
// seconds shorter than T, which is the whole cost.
//
// The fade curve is `qsin`, not `tri`. A linear crossfade of two uncorrelated
// passages dips about 3 dB in the middle — audible here, because the two
// passages being mixed come from opposite ends of the piece and share nothing.
// Quarter-sine is equal-power and does not dip.
//
// THE SIZE. 128 kbps stereo over 89 s is 1.38 MB against a 900 KB budget. The
// track is not fake stereo (the side signal is only 3.7 dB below the mid), so
// downmixing to mono would throw away real width; the bitrate comes down
// instead. 80 kbps AAC-LC is a generational re-encode and does lose a little,
// which for soft sustained instrumental material is the right thing to spend.
//
// Audio is fetched after first paint and never blocks Scene 00, so this budget
// is about respecting a stranger's mobile data, not about load time.
//
// THE LENGTH. The third lever, and usually the right one. A track longer than
// the experience cannot be heard to its end, let alone heard to loop: the nine
// scenes total ~31 s of camera movement plus ~30 s of authored dwell, so an
// unhurried read of the nine messages lands somewhere around 100 s. Trimming a
// 120 s source to 90 s therefore costs at most one wrap late in a long read -
// and the wrap is the thing the crossfade above already made seamless. Taking
// the same 25% out of the bitrate instead would degrade every second anyone
// hears. Prefer the trim.
//
// Usage:  node scripts/prepare-audio.mjs [crossfadeSeconds] [kbps] [maxSeconds]
// Reads   audio-src/ambient.source.m4a      (the file as supplied)
// Writes  public/audio/ambient.m4a          (what the app loads)
//
// The source is kept so this is repeatable and non-destructive: re-running with
// different numbers never compounds a re-encode.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';

// Outside public/, deliberately. Anything under public/ is copied verbatim
// into dist/, so keeping the source next to the output would have deployed and
// served the original 1.4 MB file alongside the 867 KB one the app actually
// loads - paying for the track twice, and the larger time.
const SOURCE = 'audio-src/ambient.source.m4a';
const OUTPUT = 'public/audio/ambient.m4a';

const CROSSFADE = Number(process.argv[2] ?? 3);
const KBPS = Number(process.argv[3] ?? 80);
// No default truncation: silently shortening someone's music would be the wrong
// kind of helpful. Omitted means "use all of it", and the budget check below
// says what would fit if that turns out to be too much.
const MAX_SECONDS = process.argv[4] === undefined ? Infinity : Number(process.argv[4]);
const BUDGET_KB = 900;

/** ffmpeg and ffprobe, from PATH or from the local SDK checkout. */
function tool(name) {
  const candidates = [
    name,
    `C:/Users/ADMIN/Documents/SDK/ffmpeg-2024-07-10-git-1a86a7a48d-full_build/bin/${name}.exe`,
  ];
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['-version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      /* try the next one */
    }
  }
  console.error(`${name} not found. Install ffmpeg or put it on PATH.`);
  process.exit(2);
}

const ffmpeg = tool('ffmpeg');
const ffprobe = tool('ffprobe');

if (!existsSync(SOURCE)) {
  console.error(`No ${SOURCE}.`);
  console.error('Put the licensed track there (any format ffmpeg reads) and re-run.');
  process.exit(2);
}

const probe = (path, entries) =>
  execFileSync(ffprobe, [
    '-v', 'error',
    '-show_entries', entries,
    '-of', 'default=noprint_wrappers=1:nokey=1',
    path,
  ])
    .toString()
    .trim()
    .split('\n');

const sourceDuration = Number(probe(SOURCE, 'format=duration')[0]);
if (!Number.isFinite(sourceDuration)) {
  console.error(`Could not read a duration from ${SOURCE}.`);
  process.exit(2);
}

// The trim happens first and the fold is computed from the trimmed length, so
// the loop still closes on itself rather than on a point 30 s past the cut.
const duration = Math.min(sourceDuration, MAX_SECONDS);
if (duration <= CROSSFADE * 2) {
  console.error(`Working length is ${duration}s, too short for a ${CROSSFADE}s crossfade.`);
  process.exit(2);
}

const tailStart = duration - CROSSFADE;
const midEnd = tailStart;

// asetpts after each atrim: the trimmed segments keep their original
// timestamps otherwise, and concat would then place them at the wrong times
// and emit a file full of silence.
const filter = [
  '[0:a]asplit=3[a][b][c]',
  `[a]atrim=0:${CROSSFADE},asetpts=N/SR/TB,afade=t=in:st=0:d=${CROSSFADE}:curve=qsin[head]`,
  // Bounded at `duration`, not left open: with a trim in play an open-ended
  // atrim would hand amix the real tail of the file and the loop would close on
  // audio the output never contains.
  `[b]atrim=${tailStart}:${duration},asetpts=N/SR/TB,afade=t=out:st=0:d=${CROSSFADE}:curve=qsin[tail]`,
  `[c]atrim=${CROSSFADE}:${midEnd},asetpts=N/SR/TB[mid]`,
  // normalize=0 or amix halves the level of both inputs and the crossfade
  // comes out 6 dB quieter than the rest of the track.
  '[tail][head]amix=inputs=2:normalize=0[joined]',
  '[joined][mid]concat=n=2:v=0:a=1[out]',
].join(';');

const trimmed = duration < sourceDuration;
console.log(`source   ${sourceDuration.toFixed(2)}s, ${(statSync(SOURCE).size / 1024).toFixed(0)} KB`);
if (trimmed) console.log(`trim     to ${duration.toFixed(2)}s, then fold`);
console.log(`crossfade ${CROSSFADE}s (equal-power), re-encoding at ${KBPS} kbps`);

execFileSync(
  ffmpeg,
  [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', SOURCE,
    '-filter_complex', filter,
    '-map', '[out]',
    '-c:a', 'aac',
    '-b:a', `${KBPS}k`,
    '-ar', '44100',
    // faststart moves the moov atom to the front, so playback can begin before
    // the whole file has arrived. Without it a 900 KB track on mobile data has
    // to download completely before the first sample plays.
    '-movflags', '+faststart',
    OUTPUT,
  ],
  { stdio: 'inherit' },
);

const outDuration = Number(probe(OUTPUT, 'format=duration')[0]);
const outSize = statSync(OUTPUT).size;

/** RMS of a window, as the mean of both channels. */
function rms(args) {
  // astats reports on stderr, not stdout, so this needs spawnSync: execFileSync
  // returns stdout only, which here is empty.
  const result = spawnSync(
    ffmpeg,
    ['-hide_banner', '-nostats', ...args, '-i', OUTPUT, '-af', 'astats', '-f', 'null', '-'],
    { encoding: 'utf8' },
  );
  const levels = [...(result.stderr ?? '').matchAll(/RMS level dB: (-?[\d.]+)/g)].map((m) =>
    Number(m[1]),
  );
  // astats prints per channel then an overall block; the first two are L and R.
  const channels = levels.slice(0, 2);
  return channels.reduce((a, b) => a + b, 0) / channels.length;
}

const head = rms(['-t', '0.25']);
const tail = rms(['-sseof', '-0.25']);
const seam = Math.abs(head - tail);

console.log('');
console.log(`output   ${outDuration.toFixed(2)}s, ${(outSize / 1024).toFixed(0)} KB`);
console.log(`seam     head ${head.toFixed(1)} dB, tail ${tail.toFixed(1)} dB, mismatch ${seam.toFixed(1)} dB`);

const problems = [];
if (outSize > BUDGET_KB * 1024) {
  problems.push(`${(outSize / 1024).toFixed(0)} KB exceeds the ${BUDGET_KB} KB budget`);

  // Knowing the overage is not the same as knowing what to do about it, so work
  // both levers out from the rate this encode actually achieved rather than
  // from the nominal bitrate, which AAC does not hit exactly.
  const kbPerSec = outSize / 1024 / outDuration;
  const fitsSeconds = Math.floor((BUDGET_KB / kbPerSec) * 0.98);
  const fitsKbps = Math.floor(((BUDGET_KB * 1024 * 8) / outDuration / 1000) * 0.98);
  problems.push(
    `either trim to ~${fitsSeconds}s at ${KBPS} kbps:  npm run audio -- ${CROSSFADE} ${KBPS} ${fitsSeconds + CROSSFADE}`,
  );
  problems.push(
    `or drop to ~${fitsKbps} kbps at this length:  npm run audio -- ${CROSSFADE} ${fitsKbps}`,
  );
  problems.push('the trim is usually right: it costs one wrap, not every second');
}
// The point of the crossfade. Above a few dB the restart is audible as a step
// change in level, which is exactly the defect this script exists to remove.
if (seam > 3) {
  problems.push(`loop seam still mismatched by ${seam.toFixed(1)} dB`);
}

if (problems.length > 0) {
  console.error('');
  for (const p of problems) console.error(`  FAIL  ${p}`);
  process.exit(1);
}

console.log('  ok    seamless within 3 dB, inside the size budget');
console.log('');
console.log('Residual: AAC carries encoder priming samples, so HTMLAudioElement');
console.log('loop can still drop a few tens of milliseconds at the wrap. With the');
console.log('ends now matched in level it reads as a breath, not a lurch.');
