# The soundtrack

This directory holds one file: `ambient.m4a`, the looping instrumental.

It is **not committed**. `.gitignore` excludes `public/audio/*`, because the
track is licensed separately from the code and this repository is public. See
the deployment note at the bottom — it is the one part of this that needs a
decision rather than a command.

A missing file is a normal, fully handled state: the mute control stays hidden,
all nine scenes remain reachable, and nothing in the build downloads a track.
Audio can never block a release.

## Replacing the track

Put the file you have — any format ffmpeg reads — at `audio-src/ambient.source.m4a`,
then:

```
node scripts/prepare-audio.mjs
```

That writes `public/audio/ambient.m4a`. The source stays outside `public/` on
purpose: everything under `public/` is copied verbatim into `dist/`, so a
source file kept next to the output would be deployed and served alongside it.

The script does two things, and both are measured rather than assumed:

**It makes the loop seamless.** A track that merely ends does not loop, it
restarts. The supplied track ended at RMS −21 dB — essentially its own average
level — and began at −32 dB, so `loop = true` produced an 11 dB lurch plus a
waveform discontinuity audible as a click. The script folds the last three
seconds over the first three with an equal-power crossfade, so the end flows
into the beginning by construction. The result is three seconds shorter and the
seam measures 2.1 dB.

**It meets the size budget.** 900 KB. The supplied track was 1.38 MB at 128 kbps
stereo; the output is 867 KB at 80 kbps. Stereo is kept rather than downmixed
because the side signal is only 3.7 dB below the mid — this is real width, not
fake stereo, and throwing it away would cost more than the bitrate does.
`-movflags +faststart` puts the moov atom at the front so playback can begin
before the whole file has arrived.

The script fails if either property is not met, so re-running it with different
numbers tells you immediately whether they were worse.

## What a replacement track needs

| | |
| --- | --- |
| Format | Anything ffmpeg reads. The output is always AAC in `.m4a`, which is what iOS Safari handles most reliably. |
| Length | 60–120 s. The script shortens it by the crossfade length. |
| Content | Soft instrumental, no hard transients. The "crescendo" across scenes 07–08 is a volume ramp on this one track, not a separate stem, so the track must not fight it with dynamics of its own. |
| Loop | Does not need to loop cleanly. The script handles that. |
| Licence | Must permit use on a public web page. Pixabay Music, Free Music Archive (CC0/CC-BY), or a purchased Artlist/Epidemic licence all work. |

## Known residual

AAC carries encoder priming samples, so `HTMLAudioElement` with `loop = true`
can still drop a few tens of milliseconds at the wrap. Fixing that properly
means decoding into a Web Audio buffer, which the design deliberately avoids —
one plain `HTMLAudioElement`, no Howler, no `AudioContext`. With the two ends
now matched in level the wrap reads as a breath rather than a fault, and the
whole story runs 60–120 s, so most listeners never reach it.

## Deployment

The file is gitignored, and Vercel builds from git. So a `git push` deploy will
**not** carry the audio, and the track will 404 in production — handled
gracefully, but silent.

Three ways to resolve it, and which one is right depends on the licence:

1. **Commit it.** Simplest, and git-push deploys keep working. Only acceptable
   if the licence permits redistribution — committing it to a public repository
   publishes it.
2. **Make the repository private, then commit it.** Keeps deployment simple
   without redistributing the file publicly.
3. **Deploy from this machine with the Vercel CLI** and a `.vercelignore` that
   does not exclude `public/audio/`. Keeps the track out of git entirely, at the
   cost of every deploy being manual rather than a push.
