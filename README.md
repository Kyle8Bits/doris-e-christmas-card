# A Little Journey to Happiness

An interactive cinematic 3D Christmas card for mobile. Someone scans a printed QR code, the
experience opens straight into a snowy miniature world with no button to press, and each tap carries
them further along one continuous journey while nine Vietnamese messages are revealed.

Frontend only. No backend, no database, no auth, no API, no analytics, no cookies.

**Live:** https://wish-you-happy.vercel.app
**Printed code:** `npm run qr -- https://wish-you-happy.vercel.app 30` writes `dist-qr/qr.svg`.

## Status

Shipped and deployed. All nine scenes, the camera journey, the environment layer, typography, audio,
the 2D fallback and the reduced-motion variant are built; 191 tests pass; the production deploy is
verified end to end.

Two things are deliberately **not** done, and both are judgement calls rather than missing code:

- **No device performance measurement.** The plan gated work on a mid-range Android FPS trace. That
  gate was consciously dropped: the adaptive quality tier downgrades itself on a slow device, and the
  2D fallback catches a device that cannot render at all, so a bad phone degrades rather than fails.
- **No art-direction sign-off** on the village, the big tree and the props. They are built and they
  typecheck; nobody has judged how they look in motion on a phone.

## Running it

```bash
npm install
npm run dev          # Vite prints a Network URL - open that on a phone on the same Wi-Fi
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server, bound to all interfaces so a phone can reach it |
| `npm run build` | Typecheck, then production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run verify` | Typecheck, boundaries, tests, build, size budget - what CI runs |
| `npm run test` | Vitest, 191 tests |
| `npm run lint` | Architectural invariants (see below), not a style linter |
| `npm run audio` | Rebuild the looping track from `audio-src/` |
| `npm run qr` | Generate the printed QR, and check it will actually scan |
| `npm run og` | Regenerate the share image |
| `ANALYZE=1 npm run build` | Build plus a bundle treemap at `dist/stats.html` |

## Changing the content

**The nine messages** live in `src/config/scenes.ts`, one `SceneConfig` each. They are compared
byte-for-byte against a frozen fixture in `src/config/scenes.fixture.ts`, so editing a message fails
the test suite until you update the fixture too. That is deliberate: it is the guard against an
editor or an autocorrect quietly "fixing" Vietnamese diacritics.

Each message is also split into authored phrases for the staggered reveal, and the phrases must
rejoin to the message exactly - also asserted. Never split by regex at runtime: Vietnamese stacked
diacritics break when glyphs are transformed individually.

**The music.** Drop the new file at `audio-src/ambient.source.m4a` and run `npm run audio`. It writes
`public/audio/ambient.m4a`, which is the file the app loads - do not edit that by hand.

The script is a repair step, not a copy. It folds the end of the track over its own beginning with an
equal-power crossfade so `loop = true` has no step in level, and it trims and re-encodes to fit the
900 KB budget. Levers:

```bash
npm run audio -- [crossfadeSeconds] [kbps] [maxSeconds]
npm run audio -- 3 80 90        # what currently ships: 87 s, 878 KB
```

If it fails the budget it prints both ways out with the numbers worked out. Prefer the trim over the
bitrate: a shorter loop costs one wrap, a lower bitrate costs every second anyone hears.

## Architecture, in one screen

The story, the camera, the lighting and the choreography are **data**, in `src/config/scenes.ts`.
Components are generic and read that data, which is why the 2D fallback is one extra component tree
rather than a second application - it shares the same config, the same state machine and the same
message overlay.

Four invariants hold the thing together, and `npm run lint` fails the build on each:

| Invariant | Why |
| --- | --- |
| Only `src/camera/` writes `camera.position`, `.quaternion`, `.fov` | Two writers on one property is the classic animation bug. A runtime fingerprint tripwire catches it too |
| No React state changes per frame | Continuous values live in mutable refs and instanced attributes |
| `src/ui/` never imports three; `src/world/` never imports Motion | Motion animates DOM only, so the two animation systems cannot overlap |
| Material flags are never mutated at runtime | Each one re-links the shader, which would stall exactly on a tap |

Sequencing comes from timeline completion callbacks, never from `setTimeout` chains. Timers appear
twice in the whole app, both as watchdogs.

`docs/SPECS.md` is the specification; `docs/IMPLEMENTATION_PLAN.md` is the plan it was built from.
Both are longer than this app, and were written before any of it existed.

## Stack

React 19 · TypeScript · Vite · Tailwind v4 · Three.js · React Three Fiber · drei · Motion (DOM only)

Deliberately **not** used, with reasons in `docs/IMPLEMENTATION_PLAN.md` section 16: GSAP, Howler,
any state-management library, any post-processing pass, and any downloaded 3D model. The entire world
is procedural, so it costs zero bytes of asset download - which is why the whole card arrives in
about 428 KB.
