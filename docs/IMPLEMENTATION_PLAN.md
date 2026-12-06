# A Little Journey to Happiness — Implementation Plan

**Status:** approved planning deliverable. No application code has been written yet.
**Companion document:** [SPECS.md](./SPECS.md) — the specification this plan implements.
**Source:** both documents were split verbatim from a single reviewed plan; section numbering is
continuous across the pair (the spec holds sections 1–14, this file holds 15–26).

**Marker legend** (used throughout both documents):

| Marker  | Meaning                                                                       |
| ------- | ----------------------------------------------------------------------------- |
| **[R]** | Confirmed requirement from the brief — not negotiable                         |
| **[D]** | Technical decision / recommendation made by this plan                         |
| **[A]** | Assumption that should be confirmed                                           |
| **[M]** | Estimate that **must be measured** on real hardware; not a verified benchmark |
| **[O]** | Optional enhancement — cut first if time is short                             |

---

## Build status — 2026-12-05

Kept here rather than in a chat log so it survives. Update it as phases land.

> **V2 scope (added 2026-12-06).** The V1 implementation below is the baseline.
> V2 changes: all nine messages from Vietnamese to English; three new characters
> (Santa Claus, Reindeer, Santa's Sleigh); Scene 08 finale expanded from 2-part
> to 4-part automatic reveal; new visual effects (aurora ribbons, sleigh trail,
> magic ribbons, ornament sparkles, star particles, reindeer footprints);
> 7 new palette colours; narrative reframed from "anonymous stranger" to
> "recognizing personal journey". All V1 architecture preserved. See §24
> V2 phases for the incremental work plan.

### Done

| Phase                      | State                                                                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — feasibility prototype  | Built and measured. **Gate still open**: iPhone 14 Pro was vsync-bound (59 FPS at every setting), which proves headroom on high-end iOS and nothing about the mid-range Android floor. See "Phase 0 results".                                                        |
| 1 — foundation             | `src/config` extracted verbatim from §19 so the nine messages cannot drift. Fixture + byte-equality test.                                                                                                                                                 |
| 2 — state machine          | Pure reducer, rapid-tap guard is the absence of an edge.                                                                                                                                                                                                             |
| 3a — forest half           | Terrain, snow path, instanced pines, lanterns, shared material registry, procedural halo textures.                                                                                                                                                                   |
| 4 — camera                 | Tween engine replacing GSAP, ambient oscillators and generators, fingerprint tripwire.                                                                                                                                                                               |
| 5 — UI                     | Message overlay with phrase staggering, two-part finale (V1), tap layer, controls, self-hosted Latin-subset fonts, keyboard and an accessible advance control.                                                                                                       |
| 8a — 2D fallback           | Shares the machine, the config and the overlay. Acceptance test A18 passing.                                                                                                                                                                                         |
| Integration                | Capability-gated router, error boundary to 2D, lighting controller, procedural sky, camera-following snow.                                                                                                                                                           |
| 3b — village half          | Bridge, frozen river, hills, mountain ring, 22 cottages with 79 lit windows, chimney smoke, snowmen, presents, village dressing, the 14 m Christmas tree with garland and star, 804 contact-shadow decals. Structural assertions in `geometry.test.ts`.              |
| 6 — environment layer      | `channels.ts` (the mutable channels the world reads), `events.ts` (the frame-driven scheduler), `EnvironmentOrchestrator`, plus golden motes, the shooting star and the fireworks. Every authored `EnvEvent` type now reaches a handler.                             |
| 7 — completion gate        | `TransitionGate`: the single place that decides a transition is over, so the four `cameraTimelineAndEvents` scenes wait for their beat instead of settling on the camera alone. Event timings retuned against the real zone sizes. **Audio file still outstanding.** |
| 8b — tiers and robustness  | `FrameMonitor` (median, not mean), `QualityManager` (downgrade-only ratchet, never mid-transition), WebGL context-loss recovery, bundle budget gate, architectural boundary checker, CI workflow.                                                                    |
| 7 — audio                  | Track supplied, loop-repaired and re-encoded by `scripts/prepare-audio.mjs`, committed. Prefetch on idle, pause while hidden, seek-to-start on replay.                                                                                                               |
| 9 (part) — share and print | English title and meta, Open Graph card and touch icon generated by `scripts/make-og-image.mjs`, star favicon, `vercel.json`, and `scripts/make-qr.mjs` which checks the printed module size rather than assuming it.                                             |

Measured: **412 KB** for everything that must arrive before Scene 00 — the
HTML, the 388 KB gzipped entry chunk (304 KB Brotli, which is what a phone
actually downloads), the stylesheet, and the one preloaded font face — against
a 900 KB gate, with 487 KB of headroom. 166 tests passing.

`npm run verify` runs the whole gate: typecheck, architectural boundaries, the
test suite, the build, and the bundle budget. The same five steps run in CI on
every push and pull request.

### Gaps outside any phase label

1. ~~Fonts~~ — **done.** Lora 400/600 and Be Vietnam Pro 400, self-hosted and
   subset to Latin (V2: Vietnamese diacritics no longer required; subset
   reduced from Latin + Vietnamese to Latin-only, saving ~15 KB).
   `scripts/subset_fonts.py` verifies the subset against the nine canonical
   messages. A metric-matched
   `Lora Fallback` face computed from the real Lora and Georgia tables stops
   `font-display: swap` reflowing the text, and the reveal waits on
   `document.fonts.ready` behind a 1.2 s cap.
2. ~~Keyboard and accessible advance~~ — **done.** Space/Enter/ArrowRight
   advance, `R` replays, on both renderers; a visually hidden but focusable
   `<button aria-label="Tap to continue">` gives assistive technology the control the
   `aria-hidden` tap layer cannot. The 2D fallback also gained the soundtrack
   and its mute button, which it was missing.
3. **The soundtrack needed repair, not just dropping in.** Worth recording
   because the failure was in the asset and invisible from the code: the
   supplied track ended at RMS -21 dB and began at -32 dB, so `loop = true`
   produced an 11 dB drop plus a click, and at 1.38 MB it was 53% over budget.
   `scripts/prepare-audio.mjs` folds the tail over the head with an equal-power
   crossfade and re-encodes at 80 kbps; the seam is now 2.1 dB and the file is
   867 KB. The script fails if either property regresses, so a replacement
   track is checked rather than trusted.
4. ~~Lint and CI were never installed~~ — **partly done, and the gap was worse
   than "not configured".** `package.json` had a `lint` script but no ESLint in
   `devDependencies`, so it did not fail cleanly, it errored with "eslint is not
   recognized" — and every claim in §21.5 and §17 about these invariants being
   "enforced structurally, not by convention" was therefore false.

   ESLint still cannot run here: typescript-eslint refuses to load against
   TypeScript 7.0 (`typescript-eslint#10940`), and without a TS parser ESLint
   cannot read a single file in the project. The choice was to downgrade a
   compiler that builds cleanly in order to satisfy a linter, or to check the
   invariants directly. `scripts/check-boundaries.mjs` does the latter: the
   import boundaries, single ownership of the camera (criterion B2), the drei
   camera-control ban, the runtime material-flag mutation ban, and `any`. It is
   dependency-free, it runs in CI, and it was verified by planting one of each
   violation and confirming all eight were caught. Switch back to
   typescript-eslint when it supports TS 7, and keep these rules — a
   general-purpose config will not give you them.

5. `src/lib/useCanvasResize.ts` is written but unreferenced.
6. `src/prototype/` is retained as the measurement harness but is no longer
   reachable from the app, so it will rot unless given a dev-only route.
7. **The scene 08 aerial LOD preset is recorded but not applied.** `events.ts`
   sets `schedule.lodPreset = 'aerial'` and nothing consumes it. This is
   deliberate rather than forgotten: §8.12 calls it mandatory, but the only
   evidence for it is that the aerial frame was the one iPhone reading whose 1%
   low dropped, and the preset changes how the finale — the emotional payoff —
   looks. Building a speculative visual change to the last shot against no
   measurement is the wrong order. It wants an Android trace first.
8. `SceneConfig.advanceLockout` still has no consumer. It is authored ≤ the
   camera duration on every scene, so it would add nothing beyond the gate and
   the state machine's structural guard; it is kept in the config as the
   belt-and-braces value the plan describes.

### Remaining phases

- **8b (rest) — the aerial LOD preset** (gap 6), and leak verification. The
  disposal paths are written but `renderer.info` returning to baseline across
  twenty mount/unmount cycles needs a real WebGL context, so it is a device
  check rather than a unit test.
- **9 (rest) — devices and deployment.** What is left all needs something from
  outside this repository:
  - a real mid-range Android and at least one in-app webview (Zalo or Facebook)
    to complete a playthrough, with `window.__frames()` read off the device;
  - a screen-reader read-through reaching all nine messages in order;
  - a deploy target. `vercel.json` is written and the build is static, so this
    is `vercel --prod` once a project exists;
  - the QR generated against the production URL, printed, and scanned from the
    actual print at the actual size. `npm run qr <url> [mm]` emits print-ready
    SVG and fails if the module size drops below what a phone camera resolves.

### Open on the art direction

- The three derived fog tones (`fogCool`, `fogMid`, `fogWarm`) are invented, not
  from the brief. They need approval on a real device — §8.11.
- Every §9.2 tier value is still `[M]`. The Phase 0 gate is open until a
  mid-range Android has been measured. In a development build,
  `window.__frames()` now returns `{ tier, medianFps, worstFps, medianMs, dpr }`
  from the live `FrameMonitor`, so that measurement can be read straight off the
  console on the device instead of being inferred from a trace.
- The scene 04 and scene 05 window staggers were retuned from the authored
  values once the real zone sizes were known (41 street / 26 square / 12
  background windows, not the ~70 evenly spread the config assumed). They are
  now timed to land just behind their camera moves, and
  `events.test.ts` fails if a future change pushes a held scene past
  `MAX_EVENT_HOLD`.

### Timing note

The authored `text.parts[].delay` means **seconds from the tap**. That only
became true once the message overlay was mounted during the transition rather
than after it; before that the real wait was the camera duration plus the delay
(about 4 s on scene 01 against an authored 0.95 s). Add ~0.32 s for the outgoing
message's exit, because the overlay's `AnimatePresence` runs in `mode="wait"`.
Current delays are ~36% below the original authored values at the owner's
request.

---

## 15. Recommended stack and dependency versions

All versions below were **checked against the npm registry on 2026-12-04** and chosen to be mutually
peer-compatible and at least ~3 weeks old, so none is a day-one release.

### 15.1 Runtime dependencies

| Package              | Version   | Why this version                                                                                                                                          |
| -------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`              | `19.3.1`  | Published 2026-10-14. Required by R3F 9's peer range `>=19 <19.4`.                                                                                        |
| `react-dom`          | `19.3.1`  | Must match `react`.                                                                                                                                       |
| `three`              | `0.187.0` | Published 2026-10-30. Satisfies R3F (`>=0.156`) and drei (`>=0.159`).                                                                                     |
| `@react-three/fiber` | `9.8.2`   | Published 2026-10-14. Latest 9.x; needs React 19.                                                                                                         |
| `@react-three/drei`  | `10.7.9`  | Published 2026-09-25. Peer `@react-three/fiber ^9.0.0`, `react ^19`.                                                                                      |
| `motion`             | `14.14.0` | Published 2026-11-13. **Deliberately not `15.0.0`** — that was published _today_ (2026-12-04) and is a major bump; not appropriate to adopt sight-unseen. |

> **Deliberately excluded:** `gsap` (user decision — custom tween engine instead), `howler`
> (single `HTMLAudioElement` instead), `zustand`/`jotai`/`valtio` (§20 explains why
> `useReducer` + context + refs is sufficient), `@react-three/postprocessing` (§8 explains the
> bloom decision), `leva`, `three-stdlib`, any physics engine.

### 15.2 Dev dependencies

| Package                                                      | Version                  | Note                                                                                                                                                           |
| ------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite`                                                       | `8.3.8`                  | Published 2026-11-11. **Not `8.4.1`** — only 2 days old at planning time.                                                                                      |
| `@vitejs/plugin-react`                                       | `6.3.1`                  |                                                                                                                                                                |
| `typescript`                                                 | `7.0.2`                  | Published 2026-07-08; GA for ~5 months. **Escape hatch:** if any tooling in the chain misbehaves, pin `5.9.3` — nothing in this plan depends on TS 7 features. |
| `tailwindcss`                                                | `4.3.5`                  | Published 2026-11-06. Tailwind v4, configured via CSS, not `tailwind.config.js`.                                                                               |
| `@tailwindcss/vite`                                          | `4.3.5`                  | v4's first-party Vite plugin; replaces the PostCSS setup.                                                                                                      |
| `@types/react`, `@types/react-dom`                           | matching 19.x            |                                                                                                                                                                |
| `eslint` + `typescript-eslint` + `eslint-plugin-react-hooks` | latest stable at install | Plus the custom rules for B2 (§21.5)                                                                                                                           |
| `prettier`                                                   | latest stable            |                                                                                                                                                                |
| `vitest` + `@testing-library/react` + `jsdom`                | latest stable            | Unit/integration                                                                                                                                               |
| `@playwright/test`                                           | latest stable            | E2E, incl. mobile emulation and the WebGL-failure test                                                                                                         |
| `rollup-plugin-visualizer`                                   | latest stable            | Bundle budget enforcement                                                                                                                                      |

#### As actually installed, 2026-12-04

`npm install` resolved cleanly with 0 vulnerabilities. Four versions in the table above were
planning guesses and are corrected here to what the registry actually offers — the `@types/*`
packages and the test tooling version independently of the libraries they describe:

| Package                    | Planned     | **Installed** | Why                                                                |
| -------------------------- | ----------- | ------------- | ------------------------------------------------------------------ |
| `@types/react`             | 19.3.1      | **19.3.0**    | 19.3.1–19.3.3 are all 9 days old; 19.3.0 (2026-09-09) is seasoned  |
| `@types/react-dom`         | 19.3.1      | **19.3.0**    | 19.3.1 does not exist                                              |
| `vitest`                   | 4.0.18      | **5.1.1**     | 4.x is superseded; 5.1.1 (2026-11-18) is 16 days old, 5.1.2 only 9 |
| `jsdom`                    | 28.0.1      | **31.0.1**    | 28.x is superseded                                                 |
| `rollup-plugin-visualizer` | 0.5.x / 6.x | **7.1.3**     | 7.1.3 (2026-11-08) is 26 days old; 7.3.0 only 10                   |

`@playwright/test` and `@testing-library/react` are **not yet installed** — they arrive in Phase 1.7
with the test harness, not in the Phase 0 prototype.

**Node:** `v22.12.0` (already installed). Pin via `.nvmrc` and `engines`.
**Package manager:** npm (the only one available).

### 15.3 Expected bundle composition **[M — forecast, not measured]**

| Chunk                                       | Est. gzipped       | Notes                                                                                                   |
| ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------- |
| `three` (tree-shaken)                       | 330–420 KB         | **The dominant cost.** Must be verified with the visualizer; drei imports are the main regression risk. |
| `react` + `react-dom`                       | ~45 KB             |                                                                                                         |
| `@react-three/fiber`                        | ~35 KB             |                                                                                                         |
| `@react-three/drei` (selected imports only) | 15–40 KB           | Highly dependent on which helpers are used; budget is enforced, see §22                                 |
| `motion`                                    | ~35 KB             | Using the `motion/react` subpath, not the full package                                                  |
| App code (world, camera, config, UI)        | 45–70 KB           |                                                                                                         |
| CSS (Tailwind, purged)                      | ~8 KB              |                                                                                                         |
| Fonts (4 subset faces)                      | ~140 KB            | Only Lora 400 is on the critical path                                                                   |
| **Total initial**                           | **≈ 0.65–0.80 MB** | Comfortably inside the 2 MB target because there are no 3D model downloads                              |
| Audio (deferred, not initial)               | ≤ 900 KB           | Fetched after first paint                                                                               |

This forecast is the strongest practical argument for the procedural-asset decision: **the entire
3D world costs zero bytes of download.**

#### Measured, Phase 0 prototype, 2026-12-04

`npm run build` on the Phase 0 stress prototype produced, gzip -9:

| Asset                                                               | Raw         | **Gzipped**             |
| ------------------------------------------------------------------- | ----------- | ----------------------- |
| `index-*.js` (react + react-dom + three + fiber + drei + prototype) | 1,152,238 B | **310,812 B**           |
| `index-*.css` (Tailwind v4, purged)                                 | 11,015 B    | **2,761 B**             |
| `index.html`                                                        | 674 B       | **441 B**               |
| **Total**                                                           | 1.16 MB     | **314,014 B ≈ 0.31 MB** |

This is **well inside** the §9.1 gate of 600 KB gzipped JS and the brief's 2 MB payload target, and
below the low end of the 0.65–0.80 MB forecast above. Brotli, which is what a CDN actually serves,
will be smaller again.

**What this number does not yet include**, so do not treat it as the final figure: the four subset
font faces (~140 KB, only Lora 400 on the critical path), `motion` (~35 KB — the prototype has no
DOM text layer yet), and the real application code (world objects, camera director, state machine,
2D fallback — §15.3 budgets 45–70 KB). A realistic projection for the finished experience is
therefore **≈ 480–530 KB gzipped**, still comfortably inside budget. Re-measure at the end of
Phase 8 and replace this paragraph with the shipped figure.

Vite warns that the JS chunk exceeds its 500 KB _raw_ advisory threshold. That warning is expected
and is not acted on: `three` is required before anything renders at all, so splitting it out would
only add a round trip on mobile data. The budget that matters is the compressed figure above.

---

## 16. Architectural decisions and trade-offs

### 16.1 Decision register

| #   | Decision                                                             | Alternative rejected                                   | Trade-off accepted                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | **One continuous world, one persistent canvas, one camera**          | Nine separate scenes swapped in/out                    | Higher peak geometry in memory, and the whole world must be budgeted at once. Accepted because the continuous journey is the product.                                                                                    |
| D2  | **100% procedural geometry behind swappable component boundaries**   | Imported GLBs; hybrid                                  | Lower organic-detail ceiling, more code. Gains: zero model payload, zero licensing risk, no asset-sourcing blocker, and every object is tweakable from code during art direction.                                        |
| D3  | **Custom frame-driven tween engine; no GSAP**                        | GSAP timelines                                         | We own ~200 lines of tween/easing code and its tests. Gains: one dependency fewer, a single RAF loop (R3F's), deterministic completion inside the render loop, and structurally-enforced single ownership of the camera. |
| D4  | **Motion only for DOM; never for 3D**                                | `motion/three`, drei `<Float>` etc. driving transforms | Two animation systems exist, but with a hard, non-overlapping boundary: Motion touches only DOM nodes; nothing in `src/world/` imports Motion.                                                                           |
| D5  | **Scene config is data; components are generic**                     | Per-scene bespoke components                           | The config file is large. Gains: the whole story is editable in one typed file, the 2D fallback reuses it unchanged, and scene logic cannot leak into unrelated components.                                              |
| D6  | **`useReducer` + context + refs; no state library**                  | Zustand / Jotai                                        | Slightly more boilerplate for cross-tree reads. Gains: no dependency, and the discipline that _animated_ values live in refs (never state) falls out naturally. See §20.                                                 |
| D7  | **Shared state machine + shared config between 3D and 2D renderers** | A separate standalone fallback page                    | The abstraction boundary must be respected. Gains: the fallback is one component tree, not a second app, and A6/A18 are nearly free.                                                                                     |
| D8  | **No post-processing pass by default**                               | `EffectComposer` + selective bloom                     | Glow must be faked with sprites/geometry (§8). Gains: avoids a full-screen render target, which is the single most reliable way to halve frame rate on a mid-range Android. Bloom is a tier-gated **[O]**.               |
| D9  | **Baked/simulated lighting; ≤ 1 shadow-casting light, likely zero**  | Real-time shadow maps                                  | Flatter contact shadows. Gains: large. Replaced with cheap blob-shadow decals and vertex-colour ambient occlusion.                                                                                                       |
| D10 | **Chunked deferred world build (L2/L6)**                             | Build everything before first paint                    | Added complexity in the builder and a readiness guard in the state machine. Gains: this is what makes the zero-interaction Scene 00 requirement achievable on mobile data.                                               |
| D11 | **Single plain `HTMLAudioElement`**                                  | Howler                                                 | No sprite mixing, no layered ambience. Gains: ~10 KB and a whole category of iOS audio-session bugs avoided.                                                                                                             |
| D12 | **Adaptive runtime quality tier, not a boot benchmark**              | 250 ms boot benchmark                                  | First few seconds may run a tier too high. Gains: the boot benchmark would consume a sixth of the time-to-Scene-00 budget.                                                                                               |

### 16.2 The two trade-offs worth arguing about

**(a) Procedural vs. imported models — the honest cost.**
Procedural geometry is clearly right for everything _repeated_ (trees, lanterns, planks, presents,
cottages) because instancing is free and the parametric variation is what sells a hand-made
diorama. It is weakest for _hero_ silhouettes: the snowman, the cottage roof trim, the
decorated Christmas tree, and **V2's three new characters** (Santa, Reindeer, Sleigh). Mitigation
**[D]**: concentrate art-direction effort on these, and accept a more graphic/abstract treatment
(which suits the style) rather than chasing modelled detail. Phase V2-A is a dedicated PoC gate
for characters. Because of D2's swappable boundary, substituting a GLB later for any one of them
is a localized change with no effect on camera, state, or config.

**(b) Zero post-processing vs. "golden magical particles" and "glowing windows".**
The brief's atmosphere leans heavily on glow, which is normally bloom. Rejecting bloom means glow is
built from additive sprites, emissive-looking `MeshBasicMaterial` cores with soft radial-gradient
billboard halos, and a touch of fog scattering. This is a _stylistic_ choice as much as a
performance one — sprite-based glow is what stylized games actually do, and it reads cleanly at
phone resolution. Residual risk: it can look cheap if the halo textures are poor. Mitigation:
generate the radial-gradient halo texture procedurally on a canvas at boot (no download, perfectly
tuned), and validate in Phase 0 **[M]**.

### 16.3 Alternatives considered and rejected outright

| Alternative                                  | Why rejected                                                                                                                                                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-rendered video with tap-synced overlays  | Would trivially hit the visual bar, but kills interactivity, breaks the "tap controls progression" requirement's feel, costs far more than 2 MB, and has poor iOS inline-playback and seeking behaviour. |
| Scroll-driven camera                         | Explicitly forbidden (no scrolling).                                                                                                                                                                     |
| Nine independent dioramas cross-faded        | Explicitly forbidden (the brief calls this out as the thing not to do).                                                                                                                                  |
| `drei/<ScrollControls>` / `<CameraControls>` | Both would contend for camera ownership, violating B2.                                                                                                                                                   |
| React Spring for camera                      | Same ownership problem as GSAP, plus another dependency.                                                                                                                                                 |
| 3D text via `troika`/`<Text3D>`              | Explicitly forbidden — accessibility and responsive positioning demand DOM text.                                                                                                                        |
| Server-side anything                         | No backend permitted.                                                                                                                                                                                    |

---

## 17. Proposed directory structure

```
e-christmas-card/
├── .nvmrc
├── .gitignore
├── index.html                        # inline critical CSS: midnight gradient, no spinner
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vercel.json                       # SPA rewrite + cache headers
├── docs/
│   ├── SPECS.md                      # Part A of this document
│   └── IMPLEMENTATION_PLAN.md        # Part B of this document
├── public/
│   ├── audio/ambient.m4a             # deferred fetch; licensing per §24
│   ├── fonts/                        # self-hosted subset woff2
│   └── og/                           # share image, favicon
└── src/
    ├── main.tsx
    ├── App.tsx                       # capability gate -> Experience | Fallback2D
    ├── index.css                     # tailwind entry + @theme palette tokens
    │
    ├── config/                       # ── DATA, no logic, no imports from runtime
    │   ├── scenes.ts                 # THE 9 SCENES. Single source of truth.
    │   ├── world.ts                  # world-space landmark coordinates
    │   ├── palette.ts                # the two palettes as typed tokens
    │   ├── quality.ts                # the 4 quality tiers
    │   └── types.ts                  # all scene/camera/env/text config types
    │
    ├── state/                        # ── THE BRAIN, zero rendering concerns
    │   ├── machine.ts                # pure reducer: (State, Event) => State
    │   ├── machine.test.ts
    │   ├── ExperienceProvider.tsx     # context + dispatch + refs
    │   └── useExperience.ts
    │
    ├── camera/                       # ── SOLE OWNER OF THE CAMERA
    │   ├── CameraDirector.ts         # the class; no React
    │   ├── tween.ts                  # Tween/Timeline primitives
    │   ├── easing.ts
    │   ├── paths.ts                  # CatmullRomCurve3 construction from config
    │   ├── ambient.ts                # additive breathing/drift offsets
    │   ├── tween.test.ts
    │   └── CameraRig.tsx             # the ONE component that calls director.tick()
    │
    ├── world/                        # ── 3D, no Motion, no app state
    │   ├── World.tsx                 # composes zones; owns the chunked builder
    │   ├── builder.ts                # frame-budgeted deferred build (L2/L6)
    │   ├── zones/
    │   │   ├── ForestZone.tsx
    │   │   ├── BridgeZone.tsx
    │   │   ├── RidgeZone.tsx
    │   │   ├── VistaZone.tsx
    │   │   └── VillageZone.tsx
    │   ├── objects/                  # each implements WorldObjectProps (§22)
    │   │   ├── Terrain.tsx
    │   │   ├── PineTrees.tsx         # instanced
    │   │   ├── Lanterns.tsx          # instanced + sequential illumination
    │   │   ├── Bridge.tsx
    │   │   ├── FrozenRiver.tsx
    │   │   ├── Mountains.tsx
    │   │   ├── Cottages.tsx          # instanced bodies + per-window glow
    │   │   ├── ChimneySmoke.tsx
    │   │   ├── Snowman.tsx
    │   │   ├── Presents.tsx          # instanced
    │   │   ├── ChristmasTree.tsx
    │   │   ├── ChristmasDecorations.tsx  # V2: wreaths, garlands, bells, ribbons
    │   │   ├── SantaSleigh.tsx           # V2: red sleigh with gold runners
    │   │   ├── ReindeerFootprints.tsx    # V2: snow footprints foreshadowing
    │   │   └── Glow.tsx              # the shared billboard halo
    │   ├── characters/               # V2: animated character components
    │   │   ├── Santa.tsx             # idle breathing, waving, seated pose
    │   │   ├── Reindeer.tsx          # idle, walk, trot, flying gallop
    │   │   ├── ReindeerRig.tsx       # shared locomotion rig for all reindeer
    │   │   └── SleighFormation.tsx   # Santa + sleigh + reindeer transform hierarchy
    │   ├── effects/                  # V2: scene-scoped visual effects
    │   │   ├── Aurora.tsx            # slow-moving teal/lavender sky ribbons
    │   │   ├── SleighTrail.tsx       # golden particle trail behind sleigh
    │   │   ├── MagicRibbon.tsx       # golden light ribbons circling tree
    │   │   └── OrnamentSparkles.tsx  # sparkling ornaments on tree
    │   ├── particles/
    │   │   ├── Snowfall.tsx
    │   │   ├── MagicParticles.tsx
    │   │   ├── Fireworks.tsx
    │   │   ├── ShootingStar.tsx
    │   │   └── StarParticles.tsx     # V2: decorative star-shaped particles
    │   ├── lighting/
    │   │   ├── LightingController.tsx # interpolates per-scene light config
    │   │   └── Sky.tsx
    │   └── materials/
    │       ├── registry.ts           # shared material singletons
    │       └── halo.ts               # procedural canvas gradient texture
    │
    ├── environment/                  # ── env event scheduling, reads config
    │   ├── EnvironmentOrchestrator.tsx
    │   └── events.ts
    │
    ├── ui/                           # ── DOM only; Motion lives here
    │   ├── MessageOverlay.tsx
    │   ├── FinaleMessage.tsx
    │   ├── TapHint.tsx
    │   ├── ProgressDots.tsx
    │   ├── MuteButton.tsx
    │   ├── ReplayButton.tsx
    │   ├── TapLayer.tsx
    │   ├── AccessibleAdvanceButton.tsx
    │   └── LoadingVeil.tsx
    │
    ├── fallback/                     # ── the 2D experience
    │   ├── Fallback2D.tsx
    │   ├── Fallback2DScene.tsx
    │   ├── CssSnowfall.tsx
    │   └── silhouettes/*.tsx         # inline SVG
    │
    ├── audio/
    │   └── AudioController.ts
    │
    ├── perf/
    │   ├── capability.ts             # the §12.1 gate
    │   ├── QualityManager.ts         # adaptive tier + DPR
    │   └── FrameMonitor.ts
    │
    └── lib/
        ├── useReducedMotion.ts
        ├── useVisibility.ts
        ├── useResizeCanvas.ts
        └── lerpColor.ts
```

**The import rules that keep this honest** (enforced by an ESLint `no-restricted-imports` boundary
config, §21.5):

- `src/config/**` imports nothing from the app (only `three` for types).
- `src/world/**` must not import `motion`, `src/ui/**`, or `src/state/machine`.
- `src/ui/**` must not import `three` or `src/world/**`.
- Only `src/camera/**` may import `CameraDirector`'s mutating methods.
- `src/fallback/**` may import `src/config/**`, `src/state/**`, and `src/ui/**` — never `src/world/**`.

---

## 18. Component architecture and dependency diagram

### 18.1 Module responsibilities

| Module                    | Owns                                                                                                  | Must never                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `App`                     | Capability gate; chooses 3D or 2D renderer                                                            | Know anything about scenes                                               |
| `ExperienceProvider`      | The state machine instance, dispatch, and the shared mutable refs                                     | Hold animated values in React state                                      |
| `Experience`              | Composes canvas + world + camera rig + UI                                                             | Contain scene-specific logic                                             |
| `CameraRig`               | The **only** `useFrame` that advances the camera director                                             | Be mounted more than once                                                |
| `CameraDirector`          | `camera.position`, `camera.quaternion`, `camera.fov`; timelines; ambient offsets                      | Touch React, DOM, or any mesh                                            |
| `World`                   | Zone composition; the chunked builder; readiness reporting                                            | Read `sceneIndex` directly for anything other than visibility/activation |
| `LightingController`      | All light colours/intensities/positions; fog colour & density                                         | Animate anything that is not a light or fog                              |
| `EnvironmentOrchestrator` | Scheduling scene-scoped env events (lantern sequences, shooting star, fireworks, window illumination) | Move the camera or mutate messages                                       |
| Particle systems          | Their own buffer geometries and per-frame updates                                                     | Allocate per frame                                                       |
| `MessageOverlay`          | DOM message text, entrance/exit via Motion, `aria-live`                                               | Know about three.js                                                      |
| `AudioController`         | The single `HTMLAudioElement`                                                                         | Gate any state transition                                                |
| `QualityManager`          | DPR, tier, feature flags                                                                              | Change tier more than once every 3 s (avoid oscillation)                 |
| `Santa`                   | Santa's mesh, idle breathing, waving gesture, seated pose (V2)                                        | Move the camera or mutate messages; animate outside scenes 05–08         |
| `Reindeer` / `ReindeerRig` | Reindeer mesh + locomotion (idle, walk, trot, flying gallop) (V2)                                   | Animate outside scenes 04–08; allocate per frame                         |
| `SleighFormation`         | Coordinated transform hierarchy: Santa (seated) + sleigh + harnessed reindeer (V2)                   | Move independently of the shared flight path; contend for camera         |
| `Aurora`                  | Sky aurora ribbon effect (V2)                                                                         | Interfere with `Sky` or `LightingController` outputs                     |
| `Fallback2D`              | The whole 2D renderer                                                                                 | Import anything from `src/world/`                                        |

### 18.2 Dependency diagram

```mermaid
graph TD
    subgraph data["config/ — pure data"]
        SCENES["scenes.ts<br/>9 SceneConfig entries"]
        WORLDCFG["world.ts<br/>landmark coords"]
        PAL["palette.ts"]
        QCFG["quality.ts"]
        TYPES["types.ts"]
    end

    subgraph brain["state/ — pure logic"]
        MACHINE["machine.ts<br/>pure reducer"]
        PROVIDER["ExperienceProvider<br/>context + dispatch + refs"]
    end

    APP["App.tsx<br/>capability gate"]
    CAP["perf/capability.ts"]

    subgraph three3d["3D renderer"]
        EXP["Experience.tsx"]
        CANVAS["R3F Canvas<br/>single persistent"]
        RIG["CameraRig<br/>the only camera useFrame"]
        DIR["CameraDirector<br/>+ tween/timeline"]
        WORLD["World.tsx<br/>+ builder"]
        ZONES["zones/*"]
        OBJ["objects/*"]
        CHAR["characters/*<br/>Santa, Reindeer,<br/>SleighFormation"]
        FX["effects/*<br/>Aurora, SleighTrail,<br/>MagicRibbon, Sparkles"]
        PART["particles/*<br/>+ StarParticles"]
        LIGHT["LightingController"]
        ENVO["EnvironmentOrchestrator"]
        QM["QualityManager<br/>+ FrameMonitor"]
    end

    subgraph dom["ui/ — DOM + Motion"]
        MSG["MessageOverlay<br/>FinaleMessage"]
        TAP["TapLayer"]
        CTRL["MuteButton<br/>ReplayButton<br/>ProgressDots<br/>TapHint"]
        VEIL["LoadingVeil"]
    end

    subgraph fb["fallback/ — 2D"]
        FB2D["Fallback2D"]
    end

    AUD["audio/AudioController"]

    APP --> CAP
    APP --> PROVIDER
    PROVIDER --> MACHINE
    MACHINE --> SCENES
    APP -->|webgl ok| EXP
    APP -->|webgl fail| FB2D

    EXP --> CANVAS
    EXP --> MSG
    EXP --> TAP
    EXP --> CTRL
    EXP --> VEIL
    CANVAS --> RIG
    CANVAS --> WORLD
    CANVAS --> LIGHT
    CANVAS --> ENVO
    CANVAS --> QM
    RIG --> DIR
    WORLD --> ZONES
    ZONES --> OBJ
    ZONES --> CHAR
    ZONES --> FX
    ZONES --> PART
    DIR --> SCENES
    DIR --> WORLDCFG
    LIGHT --> SCENES
    LIGHT --> PAL
    ENVO --> SCENES
    MSG --> SCENES
    QM --> QCFG
    FB2D --> SCENES
    FB2D --> MSG
    FB2D --> MACHINE

    TAP -->|dispatch ADVANCE| PROVIDER
    CTRL -->|dispatch REPLAY / toggle| PROVIDER
    DIR -->|onComplete: TIMELINE_DONE| PROVIDER
    MSG -->|FINALE_DONE| PROVIDER
    PROVIDER --> AUD
    SCENES --> TYPES
```

### 18.3 How the modules communicate

Three distinct channels, deliberately kept separate:

1. **React context, for discrete state.** `ExperienceProvider` exposes `{ status, sceneIndex,
motionProfile, tier, isMuted }` and `dispatch`. These change at most ~20 times in the whole
   session, so context re-renders are harmless.
2. **Mutable refs, for continuous values.** A single `SharedRefs` object (created once, never
   replaced) carries `cameraDirector`, `envClock`, `tierRef`, `readyZones`, and per-system
   scratch state. Anything that changes per frame lives here. **Nothing per-frame goes through
   context or state.** This is how B1 (no per-frame re-render) is achieved.
3. **Completion callbacks, for sequencing.** `CameraDirector` timelines call `onComplete`, which
   dispatches `TIMELINE_DONE`. The message overlay's finale calls `onComplete`, dispatching
   `FINALE_DONE`. **No `setTimeout` chain is the primary orchestration mechanism [R]** — timers
   appear only as _watchdogs_ (see §21.5).

### 18.4 Animation ownership matrix

This table is the contract that prevents systems fighting over the same property.

| Property                                           | Sole owner                                          | Notes                                                              |
| -------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------ |
| `camera.position`                                  | `CameraDirector`                                    | base tween + additive ambient offset, composed inside the director |
| `camera.quaternion`                                | `CameraDirector`                                    | derived from a tweened lookAt target; roll locked to 0             |
| `camera.fov`                                       | `CameraDirector`                                    | `updateProjectionMatrix` called only when it actually changes      |
| Ambient/directional/point light colour & intensity | `LightingController`                                | interpolates between adjacent scene configs                        |
| `fog.color`, `fog.near/far`                        | `LightingController`                                |                                                                    |
| Tree sway, lantern flicker                         | the owning instanced object, via its own `useFrame` | reads `envClock`, never `sceneIndex`                               |
| Lantern/window "lit" state                         | `EnvironmentOrchestrator`                           | writes into an instanced attribute                                 |
| Snow / magic / firework particle buffers           | each particle system                                | pre-allocated `Float32Array`s                                      |
| Message DOM opacity/transform/blur                 | Motion, inside `MessageOverlay`                     |                                                                    |
| Santa mesh transforms + pose                       | `Santa` (V2)                                        | driven by `EnvironmentOrchestrator` events; never touches camera   |
| Reindeer mesh transforms + locomotion              | `Reindeer` / `ReindeerRig` (V2)                     | driven by env events; never touches camera                         |
| Sleigh formation flight path                       | `SleighFormation` (V2)                               | follows a predefined flight curve; never touches camera            |
| Aurora ribbon geometry + opacity                   | `Aurora` (V2)                                        | reads `auroraIntensity` from env events; never touches lights      |
| Sleigh trail particle buffer                       | `SleighTrail` (V2)                                   | pre-allocated buffer, same as other particle systems               |
| Magic ribbon around tree                           | `MagicRibbon` (V2)                                   | reads `treeMagicRibbon` env event                                  |
| Ornament sparkle emitters                          | `OrnamentSparkles` (V2)                               | reads `ornamentSparkle` env event                                  |
| Canvas DPR                                         | `QualityManager`                                    |                                                                    |
| `audio.volume`                                     | `AudioController`                                   |                                                                    |

Any property with two writers is a bug. §21.5 describes how this is enforced beyond convention.

---

## 19. Scene configuration data model

This is the single most important artefact in the plan: the whole story, camera, lighting, and
choreography as one typed, reviewable data file.

### 19.1 Types — `src/config/types.ts`

```ts
import type { Box3 } from "three";

export type SceneIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type TriggerType = "auto" | "tap";
export type Hex = `#${string}`;
export type Vec3T = readonly [number, number, number];
export type QualityTier = "high" | "balanced" | "low";
export type MotionProfile = "full" | "reduced";

/* ─────────── easing ─────────── */
export type EaseName =
  | "linear"
  | "easeInQuad"
  | "easeOutQuad"
  | "easeInOutQuad"
  | "easeInCubic"
  | "easeOutCubic"
  | "easeInOutCubic"
  | "easeOutQuart"
  | "easeInOutQuint"
  | "easeInOutSine"
  | "easeOutExpo";

/* ─────────── camera ───────────
 * 'live' = capture the running post-ambient value at play() time.
 * Required for Scene 07, which starts wherever the Scene 06 orbit happens to be. */
export interface CameraSceneSpec {
  readonly from: Vec3T | "live";
  readonly to: Vec3T;
  /** arc-length-uniform Catmull-Rom; omit for a straight lerp.
   *  points[0] must equal `from` and points.at(-1) must equal `to`. */
  readonly points?: readonly Vec3T[];
  readonly ease: EaseName;
  readonly duration: number;

  readonly lookFrom: Vec3T | "live";
  readonly lookTo: Vec3T;
  readonly lookDelay?: number; // default 0
  readonly lookDuration?: number; // default = duration
  readonly lookEase?: EaseName; // default = ease

  readonly fovFrom: number | "live";
  readonly fovTo: number;

  /** Scene 06 only; the entry tween crossfades into this analytic orbit. */
  readonly orbit?: {
    readonly centre: Vec3T;
    readonly radius: number;
    readonly entryAngleDeg: number;
    readonly heightFrom: number;
    readonly heightTo: number;
  };
}

/* ─────────── ambient (additive or generative) ─────────── */
export interface Osc {
  readonly amplitude: number;
  readonly period: number;
  readonly phase?: number;
}

export interface AmbientSpec {
  /** Additive oscillators — offsets only, mathematically cannot fight the base. */
  readonly position?: { x?: Osc; y?: Osc; z?: Osc };
  readonly target?: { x?: Osc; y?: Osc; z?: Osc };
  readonly fov?: Osc;
  /** Generative: Scene 06's continuous orbit IS its idle. Replaces the base. */
  readonly orbit?: {
    readonly centre: Vec3T;
    readonly radius: number;
    readonly degPerSec: number;
    readonly lookAt: Vec3T;
    readonly heightBob?: Osc;
    readonly lookAtDrift?: { readonly to: Vec3T; readonly duration: number };
  };
  /** Generative: Scene 08's very slow world-Y yaw about a pivot. */
  readonly drift?: { readonly pivot: Vec3T; readonly degPerSec: number };
  readonly fadeIn: number; // s, base → base+ambient blend after completion
}

/* ─────────── lighting ───────────
 * INVARIANT: fogColor === sky.horizon, always. Dev-asserted; any mismatch
 * produces a visible horizon seam against the gradient sky. */
export interface LightingSpec {
  readonly fogColor: Hex;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly sky: {
    readonly top: Hex;
    readonly mid: Hex;
    readonly horizon: Hex;
    readonly starIntensity: number;
  };
  readonly hemi: {
    readonly sky: Hex;
    readonly ground: Hex;
    readonly intensity: number;
  };
  readonly dir: {
    readonly color: Hex;
    readonly intensity: number;
    readonly position: Vec3T;
  };
  readonly villageLight: { readonly intensity: number }; // the one PointLight
  readonly exposure: number; // toneMappingExposure
  readonly emissiveGain: number; // scales every emitter
}

/* ─────────── environment events ─────────── */
export type EnvEvent =
  | {
      readonly type: "lanterns";
      readonly zone: "forest" | "street" | "square";
      readonly delay: number;
      readonly stagger: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "windows";
      readonly zone: "street" | "square" | "background" | "all";
      readonly delay: number;
      readonly stagger: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "treeLights";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "starIgnite";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "shootingStar";
      readonly delay: number;
      readonly duration: number;
      readonly from: Vec3T;
      readonly to: Vec3T;
    }
  | {
      readonly type: "fireworks";
      readonly delay: number;
      readonly count: number;
      readonly interval: number;
      readonly origin: Vec3T;
      readonly spread: number;
      readonly palette: readonly Hex[];
      readonly loop?: {
        readonly minInterval: number;
        readonly maxInterval: number;
      };
    }
  | {
      readonly type: "snowfall";
      readonly delay: number;
      readonly ramp: number;
      readonly density: number;
      readonly windX: number;
    }
  | {
      readonly type: "motes";
      readonly delay: number;
      readonly ramp: number;
      readonly density: number;
      readonly centre: Vec3T;
      readonly radius: number;
    }
  | {
      readonly type: "riverShimmer";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "chimneySmoke";
      readonly delay: number;
      readonly ramp: number;
      readonly rate: number;
    }
  | {
      readonly type: "lodSwap";
      readonly delay: number;
      readonly preset: "near" | "aerial";
    }
  /* ── V2 character & effect events ── */
  | {
      readonly type: "footprintsReveal";
      readonly delay: number;
      readonly ramp: number;
    }
  | {
      readonly type: "reindeerAppear";
      readonly delay: number;
    }
  | {
      readonly type: "reindeerLookAt";
      readonly delay: number;
      readonly duration: number;
    }
  | {
      readonly type: "reindeerWalk";
      readonly delay: number;
      readonly duration: number;
      readonly to: Vec3T;
    }
  | {
      readonly type: "reindeerTrot";
      readonly delay: number;
      readonly duration: number;
      readonly to: Vec3T;
    }
  | {
      readonly type: "santaAppear";
      readonly delay: number;
      readonly position: Vec3T;
    }
  | {
      readonly type: "santaWave";
      readonly delay: number;
      readonly duration: number;
    }
  | {
      readonly type: "santaPrepareDeparture";
      readonly delay: number;
      readonly duration: number;
    }
  | {
      readonly type: "festiveLights";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "ornamentSparkle";
      readonly delay: number;
      readonly ramp: number;
      readonly density: number;
    }
  | {
      readonly type: "auroraIntensity";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "treeMagicRibbon";
      readonly delay: number;
      readonly ramp: number;
      readonly to: number;
    }
  | {
      readonly type: "sleighTakeoff";
      readonly delay: number;
      readonly duration: number;
    }
  | {
      readonly type: "sleighFlight";
      readonly delay: number;
      readonly duration: number;
      readonly path: readonly Vec3T[];
    }
  | {
      readonly type: "sleighTrail";
      readonly delay: number;
      readonly ramp: number;
      readonly density: number;
    }
  | {
      readonly type: "sleighDeparture";
      readonly delay: number;
      readonly duration: number;
      readonly to: Vec3T;
    }
  | {
      readonly type: "celebrationFade";
      readonly delay: number;
      readonly ramp: number;
    };

/* ─────────── text ───────────
 * NOTE: there is deliberately NO per-character reveal style. The per-phrase
 * approach is the design choice for clean text animation (§10.3). The type
 * system enforces this constraint structurally. */
export type RevealStyle = "phraseFade" | "phraseRise" | "maskWipe";

export interface TextPart {
  /** Authored phrase split. phrases.join(' ') MUST equal the canonical message.
   *  Dev-asserted and covered by the A6 fixture test. */
  readonly phrases: readonly string[];
  readonly reveal: RevealStyle;
  readonly delay: number; // s from transition start (or from part 1 for part 2)
  readonly stagger: number; // s between phrases
  readonly duration: number; // s per phrase
  readonly emphasis?: "normal" | "finale";
  readonly scaleRem: number;
}

export interface TextSpec {
  /** 1 part normally; 4 for Scene 08's automatic four-phase finale (V2). */
  readonly parts:
    | readonly [TextPart]
    | readonly [TextPart, TextPart, TextPart, TextPart];
  readonly exit: "fadeOut" | "riseOut";
  readonly holdBeforeHint: number; // s until the tap hint fades in
  readonly anchor: "upper" | "centre" | "lower";
}

/* ─────────── audio, completion ─────────── */
export interface AudioCue {
  readonly targetVolume: number; // 0..1 of the single looping track
  readonly fade: number; // s
}

export type CompletionCondition =
  | { readonly kind: "cameraTimeline" }
  | { readonly kind: "cameraTimelineAndEvents" }
  | { readonly kind: "minDwell"; readonly seconds: number };

/* ─────────── the scene ─────────── */
export interface SceneConfig {
  readonly id: SceneIndex;
  readonly name: string;
  readonly trigger: TriggerType;
  /** The canonical message, verbatim from the brief. Never rendered directly —
   *  rendering uses text.parts[].phrases — but it is the fixture-tested source
   *  of truth and what the aria-live region announces. */
  readonly message: string;
  readonly camera: CameraSceneSpec;
  readonly lighting: LightingSpec;
  readonly ambient: AmbientSpec | null;
  readonly events: readonly EnvEvent[];
  readonly text: TextSpec;
  readonly audio: AudioCue;
  readonly completion: CompletionCondition;
  /** s from transition start during which taps are ignored (belt-and-braces
   *  behind the state-machine guard, which is the real protection). */
  readonly advanceLockout: number;
  /** 2D fallback: which layered CSS/SVG plate this scene maps to. */
  readonly fallbackPlate: string;
}

export interface WorldObjectProps {
  readonly position?: Vec3T;
  readonly rotation?: Vec3T;
  readonly scale?: number | Vec3T;
  readonly variant?: number;
  readonly seed?: number;
  /** 0..1 illumination, driven by EnvEvent playback. A procedural object maps it
   *  to per-instance colour; a GLB maps it to emissiveIntensity. */
  readonly lit?: number;
  readonly quality: QualityTier;
  readonly onReady?: (bounds: Box3) => void;
}
```

### 19.2 Palette — `src/config/palette.ts`

```ts
export const C = {
  // opening palette — from the brief, verbatim
  midnight: "#081525",
  winterDeep: "#12273E",
  winterMuted: "#243B54",
  snow: "#F6F1E7",
  // later palette — from the brief, verbatim
  amber: "#B18B58",
  gold: "#E8C580",
  cream: "#F4DFB1",
  pine: "#164B35",
  red: "#A62938",
  // derived darks — NOT in the brief; see §8.11. Must be approved on-device.
  fogCool: "#0E1E30",
  fogMid: "#1B3148",
  fogWarm: "#2A2018",
  // V2 expanded palette — new colours for characters, aurora, and festive elements
  lavender: "#8B7AC8",       // Soft Lavender — aurora, magical effects
  twilight: "#7065A8",       // Twilight Purple — deep sky accents
  auroraTeal: "#70C4B5",    // Aurora Teal — aurora ribbons
  crimson: "#B52B3E",        // Christmas Crimson — Santa, ribbons, festive
  festiveGreen: "#26734D",   // Festive Green — wreaths, garlands
  ornamentGold: "#EBC65B",   // Ornament Gold — ornaments, bells, sleigh trim
  winterSky: "#8AC9E8",      // Winter Sky Blue — sky highlights, ice
} as const;
```

### 19.3 The config array — `src/config/scenes.ts`

All nine messages are **verbatim from the V2 brief** (English). The phrase splits are authored for
meaning and are asserted to re-join to the canonical string.

```ts
import { C } from "./palette";
import type { SceneConfig } from "./types";

export const SCENES: readonly SceneConfig[] = [
  /* ══════════════ 00 — The Beginning ══════════════ */ {
    id: 0,
    name: "The Beginning",
    trigger: "auto",
    message: "Dear friend, Christmas is here again.",
    camera: {
      from: [0, 4.2, 30],
      to: [0, 1.8, 15],
      ease: "easeInOutSine",
      duration: 4.5,
      lookFrom: [0, 2.4, 6],
      lookTo: [0, 1.55, 2],
      lookEase: "easeInOutSine",
      fovFrom: 58,
      fovTo: 62,
    },
    lighting: {
      fogColor: C.fogCool,
      fogNear: 12,
      fogFar: 95,
      sky: {
        top: C.midnight,
        mid: C.winterDeep,
        horizon: C.fogCool,
        starIntensity: 0.85,
      },
      hemi: { sky: C.winterMuted, ground: C.winterDeep, intensity: 0.55 },
      dir: { color: C.snow, intensity: 0.5, position: [-28, 34, 18] },
      villageLight: { intensity: 0 },
      exposure: 1.05,
      emissiveGain: 0.9,
    },
    ambient: {
      position: {
        y: { amplitude: 0.07, period: 7.5 },
        x: { amplitude: 0.05, period: 11.0, phase: 1.1 },
      },
      target: { y: { amplitude: 0.04, period: 9.0 } },
      fov: { amplitude: 0.3, period: 14.0 },
      fadeIn: 0.8,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 3.0, density: 0.55, windX: -0.25 },
      {
        type: "lanterns",
        zone: "forest",
        delay: 1.6,
        stagger: 0.28,
        ramp: 1.2,
        to: 1.0,
      },
      // brief §8: "subtle atmospheric particles" — deliberately very sparse here
      {
        type: "motes",
        delay: 2.0,
        ramp: 3.0,
        density: 0.08,
        centre: [0, 2, 8],
        radius: 12,
      },
    ],
    text: {
      parts: [
        {
          phrases: ["Dear friend,", "Christmas is here again."],
          reveal: "phraseFade",
          delay: 1.5,
          stagger: 0,
          duration: 0.9,
          scaleRem: 2.0,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 2.2,
      anchor: "centre",
    },
    audio: { targetVolume: 0.0, fade: 0.0 }, // silent until the first tap
    completion: { kind: "cameraTimelineAndEvents" },
    advanceLockout: 3.0,
    fallbackPlate: "forest-entrance",
  },

  /* ══════════════ 01 — The Journey So Far ══════════════ */ {
    id: 1,
    name: "The Journey So Far",
    trigger: "tap",
    message: "And just like that, you've made it through another year.",
    camera: {
      from: [0, 1.8, 15],
      to: [7.0, 1.55, -22],
      ease: "easeInOutCubic",
      duration: 3.0,
      points: [
        [0, 1.8, 15],
        [1.2, 1.72, 4],
        [4.5, 1.6, -8],
        [7.2, 1.55, -17],
        [7.0, 1.55, -22],
      ],
      lookFrom: [0, 1.55, 2],
      lookTo: [4.0, 1.4, -33],
      lookEase: "easeInOutSine",
      fovFrom: 62,
      fovTo: 68,
    },
    lighting: {
      fogColor: C.fogCool,
      fogNear: 6,
      fogFar: 70,
      sky: {
        top: C.midnight,
        mid: C.winterDeep,
        horizon: C.fogCool,
        starIntensity: 0.7,
      },
      hemi: { sky: C.winterMuted, ground: C.winterDeep, intensity: 0.6 },
      dir: { color: C.snow, intensity: 0.55, position: [-24, 30, 10] },
      villageLight: { intensity: 0 },
      exposure: 1.05,
      emissiveGain: 1.0,
    },
    ambient: {
      position: {
        x: { amplitude: 0.09, period: 9.0 },
        y: { amplitude: 0.06, period: 6.5, phase: 0.6 },
      },
      target: { x: { amplitude: 0.1, period: 12.0 } },
      fadeIn: 0.8,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 1.5, density: 0.7, windX: -0.35 },
      {
        type: "lanterns",
        zone: "forest",
        delay: 0.4,
        stagger: 0.22,
        ramp: 0.9,
        to: 1.0,
      },
      {
        type: "motes",
        delay: 1.2,
        ramp: 2.0,
        density: 0.15,
        centre: [5, 2, -25],
        radius: 14,
      },
      // V2: reindeer footprints foreshadowing in the snow
      { type: "footprintsReveal", delay: 0.8, ramp: 1.5 },
    ],
    text: {
      parts: [
        {
          phrases: ["And just like that,", "you've made it through another year."],
          reveal: "phraseRise",
          delay: 0.95,
          stagger: 0,
          duration: 0.95,
          scaleRem: 1.7,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 2.0,
      anchor: "lower",
    },
    audio: { targetVolume: 0.45, fade: 2.5 }, // track starts here, post-gesture
    completion: { kind: "cameraTimeline" },
    advanceLockout: 2.2,
    fallbackPlate: "forest-deep",
  },

  /* ══════════════ 02 — Through Every Season ══════════════ */ {
    id: 2,
    name: "Through Every Season",
    trigger: "tap",
    message:
      "Some days were filled with laughter, while others may have asked a little more of you.",
    camera: {
      from: [7.0, 1.55, -22],
      to: [0.6, 2.1, -58],
      ease: "easeOutCubic",
      duration: 3.0,
      points: [
        [7.0, 1.55, -22],
        [5.5, 1.6, -32],
        [-2.5, 1.58, -42],
        [-4.0, 1.7, -50],
        [0.6, 2.1, -58],
      ],
      lookFrom: [4.0, 1.4, -33],
      lookTo: [0.0, 1.0, -72],
      lookDelay: 0.3,
      lookDuration: 2.7,
      lookEase: "easeInOutSine",
      fovFrom: 68,
      fovTo: 60,
    },
    lighting: {
      fogColor: C.fogMid,
      fogNear: 10,
      fogFar: 110,
      sky: {
        top: C.midnight,
        mid: C.winterDeep,
        horizon: C.fogMid,
        starIntensity: 0.75,
      },
      hemi: { sky: C.winterMuted, ground: C.fogMid, intensity: 0.65 },
      dir: { color: C.snow, intensity: 0.62, position: [-18, 26, -4] },
      villageLight: { intensity: 0 },
      exposure: 1.06,
      emissiveGain: 1.0,
    },
    ambient: {
      position: { y: { amplitude: 0.05, period: 10.0 } },
      target: {
        x: { amplitude: 0.12, period: 13.0 },
        y: { amplitude: 0.05, period: 8.0, phase: 2.0 },
      },
      fadeIn: 1.0,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 1.5, density: 0.5, windX: -0.15 },
      { type: "riverShimmer", delay: 1.0, ramp: 2.2, to: 1.0 },
      {
        type: "lanterns",
        zone: "forest",
        delay: 0,
        stagger: 0,
        ramp: 0.5,
        to: 1.0,
      },
    ],
    text: {
      parts: [
        {
          phrases: [
            "Some days were filled with laughter,",
            "while others may have asked a little more of you.",
          ],
          reveal: "phraseFade",
          delay: 1.15,
          stagger: 0.42,
          duration: 1.0,
          scaleRem: 1.45,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 3.0,
      anchor: "lower",
    },
    audio: { targetVolume: 0.42, fade: 1.5 },
    completion: { kind: "cameraTimeline" },
    advanceLockout: 2.4,
    fallbackPlate: "bridge-river",
  },

  /* ══════════════ 03 — Look How Far You've Come ══════════════ */ {
    id: 3,
    name: "Look How Far You've Come",
    trigger: "tap",
    message:
      "But take a moment to look back. Look how far you've come, how much you've grown, and how much you've overcome.",
    camera: {
      from: [0.6, 2.1, -58],
      to: [-3.2, 11.4, -99],
      ease: "easeInOutSine",
      duration: 3.2,
      points: [
        [0.6, 2.1, -58],
        [0.2, 2.6, -68],
        [0.0, 2.75, -78],
        [-1.4, 5.2, -87],
        [-2.8, 9.0, -95],
        [-3.2, 11.4, -99],
      ],
      lookFrom: [0.0, 1.0, -72],
      lookTo: [3.2, 1.3, -68], // three-quarter look BACK
      lookDelay: 0.9,
      lookDuration: 2.3,
      lookEase: "easeInOutQuad",
      fovFrom: 60,
      fovTo: 56,
    },
    lighting: {
      fogColor: C.fogMid,
      fogNear: 14,
      fogFar: 190, // far, so the journey reads
      sky: {
        top: C.winterDeep,
        mid: C.winterMuted,
        horizon: C.fogMid,
        starIntensity: 0.6,
      },
      hemi: { sky: C.winterMuted, ground: C.fogMid, intensity: 0.7 },
      dir: { color: C.snow, intensity: 0.72, position: [-10, 28, -30] },
      villageLight: { intensity: 0 },
      exposure: 1.08,
      emissiveGain: 1.15,
    },
    ambient: {
      position: { y: { amplitude: 0.08, period: 11.0 } },
      target: { x: { amplitude: 0.25, period: 14.0 } },
      fadeIn: 1.0,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 2.0, density: 0.4, windX: -0.1 },
      // the road behind you lights up, receding into the distance
      {
        type: "lanterns",
        zone: "forest",
        delay: 1.1,
        stagger: 0.2,
        ramp: 0.8,
        to: 1.0,
      },
    ],
    text: {
      parts: [
        {
          phrases: [
            "But take a moment to look back.",
            "Look how far you've come,",
            "how much you've grown, and how much you've overcome.",
          ],
          reveal: "phraseRise",
          delay: 1.4,
          stagger: 0.34,
          duration: 0.95,
          scaleRem: 1.45,
        },
      ],
      exit: "riseOut",
      holdBeforeHint: 3.5,
      anchor: "upper",
    },
    audio: { targetVolume: 0.55, fade: 2.0 },
    completion: { kind: "cameraTimeline" },
    advanceLockout: 2.8,
    fallbackPlate: "ridge-lookback",
  },

  /* ══════════════ 04 — Little Victories ══════════════ */ {
    id: 4,
    name: "Little Victories",
    trigger: "tap",
    message:
      "Be proud of everything you've accomplished, no matter how big or small. Every little step counts.",
    camera: {
      // straight lerp: short translation; the ~112° view rotation IS the content
      from: [-3.2, 11.4, -99],
      to: [-1.0, 9.2, -124],
      ease: "easeInOutSine",
      duration: 3.4,
      lookFrom: [3.2, 1.3, -68],
      lookTo: [1.0, 3.0, -190],
      lookDelay: 0.25,
      lookDuration: 3.0,
      lookEase: "easeInOutSine",
      fovFrom: 56,
      fovTo: 50,
    },
    lighting: {
      fogColor: C.amber,
      fogNear: 20,
      fogFar: 320, // first warm horizon
      sky: {
        top: C.winterDeep,
        mid: C.winterMuted,
        horizon: C.amber,
        starIntensity: 0.5,
      },
      hemi: { sky: C.winterMuted, ground: C.amber, intensity: 0.75 },
      dir: { color: C.cream, intensity: 0.7, position: [6, 24, -70] },
      villageLight: { intensity: 1.1 },
      exposure: 1.1,
      emissiveGain: 1.3,
    },
    ambient: {
      position: {
        y: { amplitude: 0.06, period: 12.0 },
        x: { amplitude: 0.07, period: 15.0 },
      },
      target: { x: { amplitude: 0.3, period: 17.0 } },
      fov: { amplitude: 0.4, period: 19.0 },
      fadeIn: 1.2,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 2.0, density: 0.32, windX: -0.08 },
      {
        type: "shootingStar",
        delay: 1.9,
        duration: 1.6,
        from: [60, 95, -60],
        to: [-55, 45, -160],
      },
      {
        type: "windows",
        zone: "street",
        delay: 1.4,
        stagger: 0.16,
        ramp: 1.4,
        to: 1.0,
      },
      {
        type: "windows",
        zone: "square",
        delay: 2.2,
        stagger: 0.14,
        ramp: 1.4,
        to: 1.0,
      },
      {
        type: "windows",
        zone: "background",
        delay: 2.8,
        stagger: 0.1,
        ramp: 1.2,
        to: 0.8,
      },
      { type: "treeLights", delay: 3.0, ramp: 1.8, to: 0.7 },
      { type: "chimneySmoke", delay: 1.0, ramp: 2.5, rate: 1.0 },
      {
        type: "motes",
        delay: 1.6,
        ramp: 2.4,
        density: 0.3,
        centre: [0, 6, -150],
        radius: 40,
      },
      // V2: first visible reindeer + aurora ribbons
      { type: "reindeerAppear", delay: 1.2 },
      { type: "reindeerLookAt", delay: 1.8, duration: 1.0 },
      { type: "reindeerWalk", delay: 2.5, duration: 2.0, to: [0, 1.5, -160] },
      { type: "auroraIntensity", delay: 0.5, ramp: 3.0, to: 0.3 },
    ],
    text: {
      parts: [
        {
          phrases: [
            "Be proud of everything you've accomplished,",
            "no matter how big or small.",
            "Every little step counts.",
          ],
          reveal: "phraseFade",
          delay: 1.35,
          stagger: 0.4,
          duration: 1.0,
          scaleRem: 1.45,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 3.0,
      anchor: "lower",
    },
    audio: { targetVolume: 0.6, fade: 2.5 },
    completion: { kind: "cameraTimelineAndEvents" },
    advanceLockout: 3.0,
    fallbackPlate: "vista-village",
  },

  /* ══════════════ 05 — Someone Sees Your Efforts ══════════════ */ {
    id: 5,
    name: "Someone Sees Your Efforts",
    trigger: "tap",
    message:
      "And for all the effort you put in, even when no one was watching, you deserve to be celebrated.",
    camera: {
      from: [-1.0, 9.2, -124],
      to: [0.0, 1.7, -171],
      ease: "easeInOutCubic",
      duration: 3.0,
      points: [
        [-1.0, 9.2, -124],
        [0.5, 7.4, -134],
        [2.0, 4.2, -144],
        [0.8, 2.0, -154],
        [0.0, 1.75, -163],
        [0.0, 1.7, -171],
      ],
      lookFrom: [1.0, 3.0, -190],
      lookTo: [0.0, 2.2, -186],
      lookEase: "easeInOutSine",
      fovFrom: 50,
      fovTo: 68, // deliberate dolly-zoom; fallback 62 — see §7.13
    },
    lighting: {
      fogColor: C.amber,
      fogNear: 8,
      fogFar: 90,
      sky: {
        top: C.winterDeep,
        mid: C.amber,
        horizon: C.amber,
        starIntensity: 0.35,
      },
      hemi: { sky: C.winterMuted, ground: C.amber, intensity: 0.8 },
      dir: { color: C.cream, intensity: 0.6, position: [12, 20, -140] },
      villageLight: { intensity: 1.8 },
      exposure: 1.12,
      emissiveGain: 1.5,
    },
    ambient: {
      position: {
        x: { amplitude: 0.1, period: 8.0 },
        y: { amplitude: 0.05, period: 6.0, phase: 1.4 },
      },
      target: { x: { amplitude: 0.08, period: 9.0 } },
      fadeIn: 0.8,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 1.5, density: 0.6, windX: 0.15 },
      {
        type: "lanterns",
        zone: "street",
        delay: 0.2,
        stagger: 0.18,
        ramp: 0.9,
        to: 1.0,
      },
      {
        type: "windows",
        zone: "street",
        delay: 0.5,
        stagger: 0.22,
        ramp: 1.0,
        to: 1.0,
      },
      {
        type: "motes",
        delay: 0.8,
        ramp: 2.0,
        density: 0.55,
        centre: [0, 3, -180],
        radius: 34,
      },
      { type: "chimneySmoke", delay: 0, ramp: 1.0, rate: 1.0 },
      // V2: Santa appears, reindeer continues toward village
      { type: "reindeerTrot", delay: 0.3, duration: 2.5, to: [0, 1.5, -185] },
      { type: "santaAppear", delay: 1.0, position: [3, 1.5, -178] },
      { type: "santaWave", delay: 1.8, duration: 1.5 },
      { type: "auroraIntensity", delay: 0.3, ramp: 2.0, to: 0.45 },
    ],
    text: {
      parts: [
        {
          phrases: [
            "And for all the effort you put in,",
            "even when no one was watching,",
            "you deserve to be celebrated.",
          ],
          reveal: "phraseRise",
          delay: 1.05,
          stagger: 0.32,
          duration: 0.9,
          scaleRem: 1.35,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 2.6,
      anchor: "lower",
    },
    audio: { targetVolume: 0.65, fade: 2.0 },
    completion: { kind: "cameraTimeline" },
    advanceLockout: 2.4,
    fallbackPlate: "village-street",
  },

  /* ══════════════ 06 — Christmas Has Arrived ══════════════ */ {
    id: 6,
    name: "Christmas Has Arrived",
    trigger: "tap",
    message: "Now that Christmas is here, give yourself a little time to rest, smile, and enjoy the beautiful things around you.",
    camera: {
      from: [0.0, 1.7, -171],
      to: [-13.0, 3.0, -195.5],
      ease: "easeOutCubic",
      duration: 2.6,
      points: [
        [0.0, 1.7, -171],
        [-3.5, 1.9, -180],
        [-9.0, 2.4, -189],
        [-13.0, 3.0, -195.5],
      ],
      lookFrom: [0.0, 2.2, -186],
      lookTo: [0.0, 6.0, -200],
      lookEase: "easeInOutSine",
      fovFrom: 68,
      fovTo: 62,
      // derived from the approach curve's end point; see scenes.ts and the test
      orbit: {
        centre: [0, 5.0, -200],
        radius: 13.5,
        entryAngleDeg: 160.9,
        heightFrom: 3.0,
        heightTo: 4.6,
      },
    },
    lighting: {
      fogColor: C.fogWarm,
      fogNear: 10,
      fogFar: 110,
      sky: {
        top: C.midnight,
        mid: C.amber,
        horizon: C.fogWarm,
        starIntensity: 0.45,
      },
      hemi: { sky: C.winterMuted, ground: C.amber, intensity: 0.85 },
      dir: { color: C.cream, intensity: 0.5, position: [16, 22, -170] },
      villageLight: { intensity: 2.2 },
      exposure: 1.14,
      emissiveGain: 1.7,
    },
    ambient: {
      orbit: {
        centre: [0, 5.0, -200],
        radius: 13.5,
        degPerSec: 2.2,
        lookAt: [0, 6.0, -200],
        heightBob: { amplitude: 0.12, period: 9.0 },
        lookAtDrift: { to: [0, 7.5, -200], duration: 10.0 },
      },
      target: { y: { amplitude: 0.1, period: 11.0 } },
      fadeIn: 0.6,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 1.5, density: 0.65, windX: 0.1 },
      {
        type: "lanterns",
        zone: "square",
        delay: 0.3,
        stagger: 0.15,
        ramp: 0.8,
        to: 1.0,
      },
      { type: "treeLights", delay: 0.6, ramp: 1.6, to: 1.0 }, // base → crown
      { type: "starIgnite", delay: 1.8, ramp: 1.2, to: 1.0 },
      {
        type: "motes",
        delay: 0.5,
        ramp: 1.5,
        density: 1.0,
        centre: [0, 6, -200],
        radius: 22,
      },
      // V2: festive decorations, sleigh on ground, magic ribbon, aurora
      { type: "santaPrepareDeparture", delay: 1.5, duration: 2.0 },
      { type: "festiveLights", delay: 0.8, ramp: 1.5, to: 1.0 },
      { type: "ornamentSparkle", delay: 1.0, ramp: 2.0, density: 0.6 },
      { type: "treeMagicRibbon", delay: 2.0, ramp: 2.5, to: 1.0 },
      { type: "auroraIntensity", delay: 0.3, ramp: 2.0, to: 0.5 },
    ],
    text: {
      parts: [
        {
          phrases: [
            "Now that Christmas is here,",
            "give yourself a little time to rest, smile,",
            "and enjoy the beautiful things around you.",
          ],
          reveal: "maskWipe",
          delay: 1.2,
          stagger: 0,
          duration: 1.2,
          scaleRem: 1.75,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 3.2,
      anchor: "lower", // low: clears the tree
    },
    audio: { targetVolume: 0.75, fade: 1.5 },
    completion: { kind: "cameraTimelineAndEvents" },
    advanceLockout: 2.6,
    fallbackPlate: "square-tree",
  },

  /* ══════════════ 07 — A Wish for Tomorrow ══════════════ */ {
    id: 7,
    name: "A Wish for Tomorrow",
    trigger: "tap",
    message: "May the coming year be kinder to you, filled with more laughter, beautiful moments, and dreams coming true.",
    camera: {
      // 'live': Scene 06's orbit means the start pose is wherever the orbit reached
      from: "live",
      to: [-14.0, 7.0, -180.0],
      ease: "easeInOutSine",
      duration: 3.0,
      lookFrom: "live",
      lookTo: [-6.0, 34.0, -215.0],
      lookDelay: 0.2,
      lookDuration: 2.8,
      lookEase: "easeInOutSine",
      fovFrom: "live",
      fovTo: 66,
    },
    lighting: {
      fogColor: C.fogWarm,
      fogNear: 12,
      fogFar: 160,
      sky: {
        top: C.midnight,
        mid: C.winterDeep,
        horizon: C.fogWarm,
        starIntensity: 0.95,
      },
      hemi: { sky: C.winterDeep, ground: C.amber, intensity: 0.7 },
      dir: { color: C.cream, intensity: 0.42, position: [20, 30, -200] },
      villageLight: { intensity: 2.0 },
      exposure: 1.16,
      emissiveGain: 1.8,
    },
    ambient: {
      position: { y: { amplitude: 0.1, period: 12.0 } },
      target: {
        x: { amplitude: 0.6, period: 16.0 },
        y: { amplitude: 0.3, period: 13.0 },
      },
      fov: { amplitude: 0.5, period: 18.0 },
      fadeIn: 1.2,
    },
    events: [
      { type: "snowfall", delay: 0, ramp: 1.5, density: 0.45, windX: 0.05 },
      // restrained: 3 bursts, never more than one visible at a time
      {
        type: "fireworks",
        delay: 0.8,
        count: 3,
        interval: 1.4,
        origin: [-6, 30, -218],
        spread: 26,
        palette: [C.gold, C.cream, C.amber],
        loop: { minInterval: 3.5, maxInterval: 5.5 },
      },
      {
        type: "motes",
        delay: 0,
        ramp: 1.0,
        density: 0.7,
        centre: [0, 8, -200],
        radius: 28,
      },
      // V2: sleigh takeoff + magical trail + aurora
      { type: "sleighTakeoff", delay: 0.5, duration: 2.0 },
      { type: "sleighFlight", delay: 2.5, duration: 4.0, path: [
        [0, 10, -200], [10, 20, -210], [20, 35, -200], [30, 50, -180],
      ] },
      { type: "sleighTrail", delay: 2.5, ramp: 1.0, density: 0.8 },
      { type: "auroraIntensity", delay: 0.3, ramp: 2.0, to: 0.6 },
    ],
    text: {
      parts: [
        {
          phrases: [
            "May the coming year be kinder to you,",
            "filled with more laughter, beautiful moments,",
            "and dreams coming true.",
          ],
          reveal: "phraseRise",
          delay: 1.3,
          stagger: 0,
          duration: 1.1,
          scaleRem: 1.75,
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 4.0,
      anchor: "lower",
    },
    audio: { targetVolume: 0.8, fade: 1.2 },
    completion: { kind: "cameraTimelineAndEvents" },
    advanceLockout: 3.0,
    fallbackPlate: "sky-fireworks",
  },

  /* ══════════════ 08 — A Year of Happiness ══════════════ */ {
    id: 8,
    name: "A Year of Happiness",
    trigger: "tap",
    message: "Somebody might wish you a Merry Christmas. Someone else might wish you a Happy New Year. But as for me, I wish you... A truly happy year.",
    camera: {
      from: [-14.0, 7.0, -180.0],
      to: [46.0, 78.0, 26.0],
      ease: "easeInOutQuint",
      duration: 5.0,
      points: [
        [-14.0, 7.0, -180],
        [-4.0, 20.0, -170],
        [6.0, 34.0, -132],
        [22.0, 56.0, -78],
        [38.0, 70.0, -18],
        [46.0, 78.0, 26],
      ],
      lookFrom: [-6.0, 34.0, -215.0],
      lookTo: [-2.0, 3.0, -118.0],
      lookDelay: 0.0,
      lookDuration: 3.2,
      lookEase: "easeInOutCubic",
      fovFrom: 66,
      fovTo: 52,
    },
    lighting: {
      fogColor: C.gold,
      fogNear: 40,
      fogFar: 520,
      sky: {
        top: C.midnight,
        mid: C.winterDeep,
        horizon: C.gold,
        starIntensity: 0.9,
      },
      hemi: { sky: C.winterDeep, ground: C.amber, intensity: 0.8 },
      dir: { color: C.cream, intensity: 0.55, position: [60, 70, -40] },
      villageLight: { intensity: 2.6 },
      exposure: 1.18,
      emissiveGain: 2.2,
    },
    ambient: {
      drift: { pivot: [0, 0, -100], degPerSec: 0.35 },
      position: { y: { amplitude: 0.25, period: 18.0 } },
      fov: { amplitude: 0.3, period: 22.0 },
      fadeIn: 1.5,
    },
    events: [
      { type: "lodSwap", delay: 0.0, preset: "aerial" }, // pre-warmed during Scene 07
      {
        type: "windows",
        zone: "all",
        delay: 0,
        stagger: 0,
        ramp: 0.5,
        to: 1.0,
      },
      { type: "snowfall", delay: 0, ramp: 2.5, density: 0.25, windX: 0.0 },
      {
        type: "fireworks",
        delay: 2.4,
        count: 4,
        interval: 1.8,
        origin: [0, 34, -205],
        spread: 34,
        palette: [C.gold, C.cream],
        loop: { minInterval: 4.5, maxInterval: 7.0 },
      },
      {
        type: "motes",
        delay: 1.0,
        ramp: 3.0,
        density: 0.35,
        centre: [0, 10, -190],
        radius: 60,
      },
      { type: "chimneySmoke", delay: 0, ramp: 1.0, rate: 0.0 }, // off: invisible at 80 m
      // V2: sleigh departing + trail fading + celebration calming + aurora
      { type: "sleighDeparture", delay: 1.0, duration: 4.0, to: [80, 120, -100] },
      { type: "sleighTrail", delay: 1.0, ramp: 3.0, density: 0.3 }, // fading trail
      { type: "celebrationFade", delay: 4.0, ramp: 3.0 },
      { type: "auroraIntensity", delay: 0.5, ramp: 2.0, to: 0.4 },
    ],
    /* The four-phase automatic finale (V2). NO extra tap. */
    text: {
      parts: [
        /* Phase A */ {
          phrases: ["Somebody might wish you a Merry Christmas."],
          reveal: "phraseFade",
          delay: 2.2,
          stagger: 0,
          duration: 1.1,
          emphasis: "normal",
          scaleRem: 1.5,
        },
        /* Phase B */ {
          phrases: ["Someone else might wish you a Happy New Year."],
          reveal: "phraseFade",
          delay: 1.4, // after Phase A completes
          stagger: 0,
          duration: 1.1,
          emphasis: "normal",
          scaleRem: 1.5,
        },
        /* Phase C */ {
          phrases: ["But as for me, I wish you..."],
          reveal: "phraseFade",
          delay: 1.4, // after Phase B completes
          stagger: 0,
          duration: 1.2,
          emphasis: "normal",
          scaleRem: 1.6,
        },
        /* Phase D — the emotional payoff */ {
          phrases: ["A truly happy year."],
          reveal: "phraseRise",
          delay: 1.6, // longer pause before the finale phrase
          stagger: 0,
          duration: 2.2, // revealed more slowly, with golden glow
          emphasis: "finale",
          scaleRem: 2.8, // largest text, golden colour, blur-to-sharp
        },
      ],
      exit: "fadeOut",
      holdBeforeHint: 7.0,
      anchor: "centre",
    },
    audio: { targetVolume: 0.85, fade: 3.0 },
    completion: { kind: "minDwell", seconds: 8.0 }, // terminal; hint becomes Replay
    advanceLockout: 5.0,
    fallbackPlate: "aerial-world",
  },
] as const;
```

### 19.4 Dev-time assertions over the config array **[D]**

Run once at boot in dev, and as Vitest cases in CI (§23.2):

| Assertion                                                                                                                   | Catches                                            |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `SCENES.length === 9` and ids are `0..8` in order                                                                           | structural drift                                   |
| `SCENES[0].trigger === 'auto'`, all others `'tap'`                                                                          | F2.1                                               |
| **`part.phrases.join(' ') === message`** for single-part scenes; for Scene 08, all four parts' phrases joined equal the message | **the phrase split silently corrupting a message** |
| `message` byte-equals the frozen fixture                                                                                    | A6                                                 |
| `fogColor === sky.horizon` for every scene                                                                                  | visible horizon seam (§8.9)                        |
| `points[0] === from` and `points.at(-1) === to`                                                                             | a curve that jumps at its endpoints                |
| `lookDelay + lookDuration <= duration`                                                                                      | a look tween still running after completion fires  |
| scene _n_'s `camera.from` equals scene _n−1_'s `camera.to`, unless `'live'`                                                 | **a camera pop between scenes**                    |
| no camera curve sample within **1.2 m** of `terrainHeight(x, z)`, over 200 samples                                          | clipping (§7.12)                                   |
| peak angular velocity ≤ 55°/s over 200 samples                                                                              | motion sickness (§7.13)                            |
| `advanceLockout <= duration`                                                                                                | a lockout outliving its transition                 |
| every `EnvEvent` type has a registered handler                                                                              | a config-only event that silently does nothing     |
| Scene 08 has exactly 4 text parts; every other scene exactly 1                                                              | F2.7                                               |

### 19.5 How one config feeds all three renderers **[D]**

| Variant                 | How it consumes `SCENES`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **3D (full motion)**    | As authored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **3D (reduced motion)** | A single pure transform over `SCENES`: every camera `duration` → 0.35 s, every `points` dropped (straight lerps), every `ambient` → `null`, every `reveal` → `'phraseFade'` with `stagger: 0`, particle `density` → 0, `fireworks` → a static flash. **Same director, same machine, same config, one transform function — no forked code path to rot.**                                                                                                                                                                                                                                    |
| **2D fallback**         | Same array. `fallbackPlate` names a layered CSS/SVG still (3–4 parallax layers, inline SVG silhouettes); `text.parts` drives the _identical_ Motion overlay; `lighting.fogColor` / `sky` drive the CSS backdrop gradient; `events` are filtered to the CSS-expressible subset (`windows`, `lanterns`, `treeLights`, `fireworks` → keyframed opacity/transform); camera motion becomes a Ken Burns `scale` + `translate` whose direction is derived from `camera.from → camera.to`. **Narrative, text, timing, and colour progression are preserved exactly; only dimensionality is lost.** |

---

## 20. State management strategy

### 20.1 Why no state library **[D]**

The entire discrete state of this application is:

```ts
type ExperienceState = {
  status:
    | "LOADING"
    | "INTRO"
    | "IDLE"
    | "TRANSITIONING"
    | "FINALE"
    | "COMPLETED"
    | "RECOVERING"
    | "FALLBACK";
  sceneIndex: SceneIndex; // 0..8
  pendingTarget: SceneIndex | null; // set while TRANSITIONING
  motionProfile: "full" | "reduced";
  tier: QualityTier;
  isMuted: boolean;
  finaleStage: 0 | 1 | 2 | 3 | 4;
  error: ExperienceError | null;
};
```

That is one object, mutated by ~10 event types, read by a handful of components. A state library
would add a dependency and, worse, would make it _tempting_ to put animated values in the store.
`useReducer` + context, with a hard rule that continuous values live in refs, is both smaller and
more disciplined. **[D6]**

### 20.2 The reducer is pure and separately testable

`src/state/machine.ts` exports:

```ts
export type ExperienceEvent =
  | { type: "ASSETS_READY" }
  | { type: "ADVANCE" }
  | { type: "TIMELINE_DONE"; sceneIndex: SceneIndex }
  | { type: "FINALE_STAGE"; stage: 1 | 2 | 3 | 4 }
  | { type: "FINALE_DONE" }
  | { type: "REPLAY" }
  | { type: "WEBGL_LOST" }
  | { type: "RESTORED" }
  | { type: "SET_TIER"; tier: QualityTier }
  | { type: "SET_MOTION_PROFILE"; profile: "full" | "reduced" }
  | { type: "TOGGLE_MUTE" }
  | { type: "FATAL"; error: ExperienceError }
  | { type: "TIMEOUT" };

export function reduce(
  state: ExperienceState,
  event: ExperienceEvent,
): ExperienceState;
```

No side effects, no `Date.now()`, no randomness. Every row of the §5.3 transition table becomes a
test case, including every ignored pair — which is how A9 (rapid tapping) is proven rather than
hoped for.

`TIMELINE_DONE` carries its `sceneIndex` so a late callback from a killed timeline can be discarded
(`if (event.sceneIndex !== state.pendingTarget) return state`). This is the defence against the
classic replay bug where a stale timeline from the previous run resolves after reset. **[D]**

### 20.3 Side effects

Effects live in `ExperienceProvider`, keyed on `(status, sceneIndex)`, and are the only place that
touches the imperative world:

| On entering        | Effect                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `INTRO`            | `director.playIntro(scenes[0])`; `env.reset()`; `env.schedule(scenes[0])`                |
| `TRANSITIONING`    | `director.transitionTo(scenes[target], from)`; `env.schedule(scenes[target])`            |
| `IDLE`             | `director.startAmbient(scenes[sceneIndex].ambient)`                                      |
| `FINALE`           | nothing imperative — the overlay drives its own four-phase reveal (V2) and reports back  |
| `COMPLETED`        | `audio.rampVolume(...)` already done in 07; reveal replay control                        |
| `REPLAY` → `INTRO` | `director.reset()`; `env.reset()`; `particles.reset()`; `audio.seek(0)`; then as `INTRO` |
| `RECOVERING`       | attempt `renderer.forceContextRestore()`-equivalent; watchdog → `FATAL`                  |

First tap additionally calls `audio.unlock()` **synchronously inside the pointer handler**, because
it must run inside the user-gesture task to satisfy mobile autoplay policy. This is the one effect
that cannot be deferred to `useEffect`. **[D]**

---

## 21. Animation orchestration strategy

### 21.1 The four layers and their boundaries **[R]**

| Layer                   | Owner                                                                                                   | Driven by                                            | Reads                                                      | Writes                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **1. Cinematic camera** | `CameraDirector`                                                                                        | R3F `useFrame` in `CameraRig` (the single call site) | `scenes[i].camera`                                         | `camera.position`, `camera.quaternion`, `camera.fov` — **nothing else in the app may** |
| **2. Environmental**    | each world object + `EnvironmentOrchestrator` + `LightingController`                                    | their own `useFrame`s                                | `envClock`, per-scene event schedule, `scenes[i].lighting` | instance attributes, light/fog properties, particle buffers                            |
| **3. Text & UI**        | Motion, inside `src/ui/**`                                                                              | Motion's own DOM animation loop                      | `scenes[i].text`, `status`, `sceneIndex`                   | DOM style only                                                                         |
| **4. Ambient**          | split by property: camera ambient lives **inside** `CameraDirector`; world ambient lives in each object | same loops as layers 1 and 2                         | `envClock`                                                 | additive offsets only                                                                  |

**V2 animation classification** (each new animation falls into one of three categories):
- **Blocking narrative:** finale phase reveals (Phases A–D auto-sequence; completion barrier)
- **Non-blocking scene:** Santa wave, reindeer walk/trot, sleigh takeoff, sleigh flight (play during transition but do not block progression)
- **Continuous ambient:** aurora ribbons, character idle breathing, ornament sparkles, star particles, sleigh trail (loop, never block)

**Layer 4 is deliberately not a separate system.** Making ambient motion its own module is the
classic cause of two writers on one property. Instead, each owner composes its own ambient term:

```
finalCameraPosition = tweenedBasePosition + ambientOffset(t)
```

The director computes both and writes once. Nothing outside it can see or touch either term. **[D]**

### 21.2 The tap-transition sequence

The brief's suggested sequence, made concrete with real triggers rather than timeouts:

```mermaid
sequenceDiagram
    participant U as User
    participant T as TapLayer
    participant P as ExperienceProvider
    participant M as machine.ts
    participant D as CameraDirector
    participant E as EnvironmentOrchestrator
    participant O as MessageOverlay

    U->>T: pointerdown
    T->>T: ripple + scale nudge (immediate, always)
    U->>T: pointerup
    T->>P: dispatch ADVANCE
    P->>M: reduce(state, ADVANCE)
    Note over M: guard: status === IDLE<br/>and sceneIndex < 8<br/>and target geometry ready
    M-->>P: status = TRANSITIONING, pendingTarget = i+1
    P->>O: status change -> exit animation
    P->>D: transitionTo(scenes[i+1], from: scenes[i])
    P->>E: schedule(scenes[i+1])
    D->>D: build timeline, kill ambient, start travel
    E->>E: fire env events at their configured offsets
    Note over D: useFrame ticks the timeline
    D->>P: onComplete -> dispatch TIMELINE_DONE { sceneIndex: i+1 }
    P->>M: reduce
    M-->>P: status = IDLE, sceneIndex = i+1
    P->>O: mount new message -> entrance animation
    P->>D: startAmbient(scenes[i+1].ambient)
    Note over U,O: waits indefinitely for the next tap
```

Timing within the window is expressed as **fractions of the transition duration**, not absolute
milliseconds, so retuning a scene's duration does not desynchronise its choreography **[D]**:

| Beat                   | When                              | Note                                                                                                                 |
| ---------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Touch feedback         | `pointerdown`, 0 ms               | Fires even if the tap will be rejected — the UI is never dead                                                        |
| Message exit           | `0.00 → 0.18` of duration         | 320 ms fade+drift; overlaps the start of camera travel                                                               |
| Camera travel          | `0.00 → 1.00`                     | Eased; the bulk of the time                                                                                          |
| Env events             | per-event `at` fraction in config | e.g. Scene 03's lantern sequence starts at `0.35`                                                                    |
| Lighting interpolation | `0.00 → 1.00`                     | Continuous lerp between the two scenes' lighting configs                                                             |
| Message entrance       | `0.82`                            | Starts slightly **before** the camera settles, so the words feel like they arrive with the view rather than after it |
| Ambient resume         | on `onComplete`                   |                                                                                                                      |

### 21.3 Why not timeout chains **[R]**

The brief forbids arbitrary timeout chains as the primary mechanism, and the reasons are concrete
here: a backgrounded tab throttles timers but not necessarily the render loop; a slow frame makes a
timer fire before the animation it was supposed to follow; and on replay, timers from the previous
run resolve into the new run. All sequencing therefore comes from:

1. **Timeline progress**, advanced by accumulated `delta` inside `useFrame` — so it is frame-time
   based and automatically correct when the tab is hidden (R3F stops the loop; the timeline simply
   does not advance).
2. **`onComplete` callbacks**, which fire exactly once and carry the scene index they belong to, so
   stale callbacks are rejected by the reducer (§20.2).

Timers appear in exactly two places, both as **watchdogs, never as choreography**: the 8 s loading
timeout and the 4 s context-restore timeout.

### 21.4 Preventing competing timelines **[R]**

Four mechanisms, in increasing strength:

1. **The state machine guard.** `ADVANCE` has no edge out of `TRANSITIONING`, so a second transition
   cannot be requested while one runs (§5.3).
2. **`kill()` before `start()`.** `CameraDirector.transitionTo` unconditionally kills any live
   timeline and the ambient tween before building a new one. A killed timeline's `onComplete` never
   fires.
3. **Generation counter.** Every timeline is stamped with a monotonically increasing generation. A
   callback whose generation is not current is discarded. This covers the replay case, where a
   timeline is killed and a new one starts within the same frame.
4. **Single ownership, structurally enforced** — §21.5.

### 21.5 Enforcing single ownership of the camera (criterion B2) **[D]**

Convention is not enough. Four mechanisms, two of which are real code rather than policy:

1. **Ownership by construction.** `<Canvas>` does **not** receive a `camera` prop. A single
   `<PerspectiveCamera makeDefault ref={…} />` is mounted inside `CameraRig`; its ref goes to the
   `CameraDirector` constructor and is then held in a **module-private** variable. The director is
   exposed to the rest of the app only through a narrow interface
   (`{ transitionTo, playIntro, startAmbient, reset, kill }`) — none of whose methods accept or
   return a camera. No other module can obtain the camera object except via `useThree(s => s.camera)`,
   which mechanism 2 forbids.
2. **Lint, as a CI-blocking gate.** ESLint `no-restricted-syntax` and `no-restricted-imports`:
   - ban any `MemberExpression` of the form `*.camera.position`, `*.camera.quaternion`,
     `*.camera.rotation`, `*.camera.fov`, `*.camera.lookAt` outside `src/camera/**`;
   - ban `useThree` selectors that pick `camera` outside `src/camera/**`;
   - restrict drei's `OrbitControls`, `CameraControls`, `CameraShake`, `ScrollControls`,
     `PresentationControls`, `PerspectiveCamera`, and `useScroll` to `src/camera/**`;
   - ban assignment to `material.transparent`, `.blending`, `.vertexColors`, `.fog`, `.flatShading`,
     and `.toneMapped` outside module initialisation, because each triggers a shader re-link
     (§8.12, risk 3);
   - plus the §17 import boundaries (`motion` out of `src/world/**`, `three` out of `src/ui/**`).
3. **A runtime fingerprint tripwire — the one that actually catches bugs.** At the end of each
   `update()` the director writes the camera's 7 authored scalars into a module-level
   `Float32Array(7)`. At the **start** of the next `update()`, it compares the camera's live values
   against that fingerprint. Any mismatch beyond `1e-5` means something outside the director mutated
   the camera between frames: in dev, `console.error` with the diff and throw; in production,
   silently re-assert the director's value, so the experience degrades to "the rogue write is
   ignored" rather than "the camera is broken". This is exact, immediate, and names the frame it
   happened on — it is the reason the invariant will still hold six weeks into development.
4. **Frame priority.** `useFrame(cb, -1)`, the only negative priority in the app (§21.6).

This is what turns "don't let animation systems fight over the camera" from a hope into a property
of the build.

### 21.6 The director's per-frame order of operations **[D]**

`CameraDirector.update(dtRaw)` is called from exactly one `useFrame(cb, -1)` — the only
negative-priority frame callback in the app, so it runs before every other per-frame system
(particles, smoke, lighting) and before R3F's render. Nothing can observe a half-updated camera.

```
1. dt = clamp(dtRaw, 0, 1/20)              // tab-restore / long-task protection
2. if (phase === 'transition') {
     elapsed += dt
     for (const tw of active) {
       const local = clamp01((elapsed - tw.delay) / tw.duration)
       writeChannel(base, tw, EASING[tw.ease](local))   // each tween writes ONLY
     }                                                   // its own channel, in place
     if (elapsed >= timeline.duration) {
       snapTweensToExactEndValues(base)   // no float drift, so the next scene's
                                          // hard-coded `from` stays valid
       phase = 'idle'; ambientClock = 0; ambientWeight = 0
       const cb = pendingComplete; pendingComplete = null
       cb?.(timeline.id)                  // fires here, exactly once, deterministically
     }
   }
3. ambientWeight = approach(ambientWeight, phase === 'idle' ? 1 : 0,
                            dt / (phase === 'idle' ? spec.fadeIn : 0.25))
4. ambientClock += dt
   out.copy(base)
   if (spec.orbit) applyOrbitGenerator(out, ambientClock, ambientWeight)   // generative
   if (spec.drift) applyYawDrift(out, ambientClock, ambientWeight)         // generative
   applyOscillators(out, spec, ambientClock, ambientWeight)                // additive
5. cam.position.copy(out.position)
   cam.up.set(0, 1, 0)                    // the no-roll guarantee, every frame, free
   cam.lookAt(out.target)
   if (|cam.fov - out.fov| > 0.01) { cam.fov = out.fov; cam.updateProjectionMatrix() }
6. recordFingerprint()                     // dev-only tripwire, §21.5
```

**Additive vs. generative ambient — the real answer to "how do the two layers not fight":**
_oscillators_ are pure functions of a clock applied as offsets, so they are mathematically incapable
of conflicting with the base; _generators_ (`orbit`, `drift`) **replace** the base position, and are
therefore only legal when the preceding tween ended exactly on the generator's own t = 0 state.
That hand-off is dev-asserted with a 1 cm / 0.5° tolerance.

**Allocation-free by construction.** Scratch objects (`_v3a`, `_v3b`, `_curve`, `_fingerprint`) are
module-level singletons created once. The trap is curve sampling: `CatmullRomCurve3.getPointAt(u)`
allocates unless a target vector is passed — **always pass the target**. A dev-only wrapper counts
`Vector3`/`Color`/`Matrix4` constructions during a frame and warns if the count rises while
transitioning (§8.12, risk 5).

**Interruption.** Advancing is only possible from `IDLE`, so mid-transition interruption is not
reachable through normal play — but the engine still handles it correctly, because replay,
reduced-motion, and QA scene-jumping all need it. `play()` while transitioning: capture the live
post-ambient state into the new timeline's `'live'` slots, null out `pendingComplete` (so a stale
completion can **never** double-advance the story — the one bug class that would silently break the
narrative), reset `elapsed`, ramp ambient weight down over 0.25 s.

### 21.7 Reduced-motion orchestration

The same machinery, different timeline construction. `CameraDirector.transitionTo` branches on
`motionProfile`: under `reduced` it builds a 450 ms timeline that sets the end pose on frame 1 and
drives only a DOM cross-fade veil's opacity, with ambient offsets disabled. The state machine,
callbacks, and env event scheduling are identical, so there is no second code path to keep in
sync. **[D]**

---

## 22. World construction, asset inventory, and loading strategy

### 22.1 The swappable component boundary (D2) **[D]**

Every object in `src/world/objects/` implements one prop interface, so a procedural implementation
and a future GLB implementation are interchangeable at the call site:

```ts
export type WorldObjectProps = {
  /** Placement in world space. */
  position: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  /** Deterministic variation seed — the same seed must always yield the same object. */
  seed?: number;
  /** Current quality tier; implementations reduce density/detail, never identity. */
  tier: QualityTier;
  /** Optional per-object animated state, written by EnvironmentOrchestrator. */
  litRef?: React.MutableRefObject<number>;
  /** Reports completion so the chunked builder can account for it. */
  onBuilt?: (stats: { triangles: number; drawCalls: number }) => void;
};
```

Instanced objects take `instances: InstanceTransform[]` instead of a single `position`. The rule:
**zone components decide _where_ things go (from `config/world.ts`); object components decide _what_
they look like.** Replacing `ProceduralCottage` with `GlbCottage` touches one import.

### 22.2 Chunked deferred build (L2/L6) **[D]**

```ts
type BuildChunk = {
  id: string;
  zone: ZoneId;
  /** Scenes that cannot start until this chunk exists. */
  requiredBy: SceneIndex[];
  priority: number; // lower builds first
  estimatedMs: number; // [M] measured in Phase 3, used for scheduling
  build: () => void;
};
```

- Chunks are sorted by `priority`; everything `requiredBy` Scene 0 is **L2** (blocks `ASSETS_READY`).
- The remainder is **L6**, consumed from a queue inside a `useFrame` with a **6 ms budget per
  frame**, measured with `performance.now()` and yielding mid-queue.
- `World` publishes `readyZones` into `SharedRefs`. The machine's `ADVANCE` guard consults it; in
  practice the queue finishes during Scene 00's idle, long before the user can tap to Scene 04.
- **V2 character chunks:** Santa, Reindeer, ReindeerRig, SleighFormation, and SantaSleigh are
  deferred (L6) — not needed until Scene 04 at the earliest. Aurora and other effects are likewise
  L6, built during early-scene idle time. The loading priority is: Scene 00–03 world objects first,
  then characters and effects before Scene 04 becomes reachable.
- Geometry and material creation is the expensive part, so materials come from a **shared registry
  of singletons** (`world/materials/registry.ts`) — e.g. one snow material instance used by terrain,
  path, and tree caps. Shader compilation happens once, during L2's warm-up frame, by rendering one
  instance of every material offscreen.

### 22.3 Asset inventory **[R: required asset inventory]**

**External 3D assets required: none.** This is the direct consequence of D2 and the main reason the
payload forecast in §15.3 is comfortable.

| Asset                    | Type                                                     | Source                                 | Size                | Blocker?                            |
| ------------------------ | -------------------------------------------------------- | -------------------------------------- | ------------------- | ----------------------------------- |
| All world geometry       | Procedural, in code                                      | Written in Phase 3                     | 0 bytes downloaded  | No                                  |
| Glow halo texture        | Procedural `<canvas>` radial gradient, generated at boot | `world/materials/halo.ts`              | 0 bytes             | No                                  |
| Snowflake sprite         | Procedural canvas, 32×32                                 | `world/materials/`                     | 0 bytes             | No                                  |
| Santa Claus (V2)         | Procedural, behind swappable boundary (D2)               | `world/characters/Santa.tsx`           | 0 bytes             | No                                  |
| Reindeer (V2)            | Procedural, behind swappable boundary (D2)               | `world/characters/Reindeer.tsx`        | 0 bytes             | No                                  |
| Santa's Sleigh (V2)      | Procedural, behind swappable boundary (D2)               | `world/objects/SantaSleigh.tsx`        | 0 bytes             | No                                  |
| Aurora ribbons (V2)      | Procedural vertex shader animation                       | `world/effects/Aurora.tsx`             | 0 bytes             | No                                  |
| Sleigh trail (V2)        | Procedural particle buffer                               | `world/effects/SleighTrail.tsx`        | 0 bytes             | No                                  |
| `Lora` 400/500/600       | Font (woff2, Latin subset)                               | Google Fonts, **self-hosted**, SIL OFL | ~30 KB/face **[M]** | No                                  |
| `Be Vietnam Pro` 300/400 | Font (woff2, Latin subset)                               | Google Fonts, **self-hosted**, SIL OFL | ~20 KB/face **[M]** | No                                  |
| `ambient.m4a`            | Audio                                                    | **Supplied by you later**              | ≤ 900 KB            | **No** — absence is a handled state |
| `og-image.png`           | Static image                                             | Rendered from the finished Scene 08    | ≤ 120 KB            | No                                  |
| Favicon                  | Static                                                   | Derived from the tree star             | < 5 KB              | No                                  |

**Licensing summary:** both fonts are SIL OFL, which permits web embedding and self-hosting with the
licence retained — a copy of each `OFL.txt` ships in `public/fonts/`. There are no model licences to
track. The only unresolved licensing item is the audio file, and it is yours to choose and cannot
block release.

### 22.4 Loading and preloading strategy

| Resource                           | Strategy                                                                                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html` + inline critical CSS | Render-blocking by design, but tiny — paints the midnight gradient immediately                                                            |
| Main JS bundle                     | Normal `<script type="module">`; this is the critical path                                                                                |
| `three`                            | In the main chunk — splitting it out would only add a round trip, since nothing renders without it                                        |
| Lora 400                           | `<link rel="preload" as="font" crossorigin>`                                                                                              |
| Other font faces                   | Normal load, `font-display: swap`                                                                                                         |
| World geometry                     | Built, not loaded — L2/L6 (§22.2)                                                                                                         |
| Audio                              | `preload="none"`; `fetch` initiated on the first `requestIdleCallback` after Scene 00 is visible, or on the first tap, whichever is first |
| `Fallback2D`                       | **Lazily imported** (`React.lazy`) so its SVG silhouettes never enter the 3D critical path                                                |
| OG image / favicon                 | Normal, non-blocking                                                                                                                      |

**No preloading of anything the user may never see.** There is no prefetch of the audio before first
paint, and no eager import of the fallback — both would spend critical-path bandwidth on mobile
data for no benefit. **[D]**

---

## 23. Error handling, testing, and deployment

### 23.1 Error handling strategy

| Failure                                      | Detection                                                              | Response                                                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| No WebGL / context creation fails            | §12.1 gate                                                             | Route to `Fallback2D` immediately; no error shown to the user                                                              |
| WebGL context **lost**                       | `webglcontextlost` on the canvas (`preventDefault()` to allow restore) | `WEBGL_LOST` → `RECOVERING`; keep `sceneIndex`; 4 s watchdog → `FATAL` → fallback                                          |
| WebGL context **restored**                   | `webglcontextrestored`                                                 | Rebuild materials/geometries, re-run L2, re-seat the camera at the **current** scene's end pose (do not restart the story) |
| Renderer reports success but renders nothing | One-pixel `readPixels` sanity check after the warm-up frame            | Treat as `FATAL` → fallback                                                                                                |
| World build throws                           | `try/catch` in the chunked builder                                     | `FATAL` → fallback                                                                                                         |
| L2 exceeds 8 s                               | Timer in `LOADING`                                                     | `TIMEOUT` → fallback                                                                                                       |
| React render error anywhere in the 3D tree   | `ErrorBoundary` wrapping `Experience` only                             | Swap to `Fallback2D`, preserving `sceneIndex`                                                                              |
| Font load fails/slow                         | `document.fonts.ready` race with a 1.2 s cap                           | Render in the metric-matched fallback serif                                                                                |
| Audio fetch/decode/play fails                | Rejected promise + `error` event                                       | Silent; control reflects muted state; story unaffected                                                                     |
| Device runs below the FPS floor              | `FrameMonitor` rolling median                                          | `QualityManager` downgrades tier (≥ 3 s apart, one step at a time, never upgrades back within a session)                   |
| Memory pressure (iOS)                        | `webglcontextlost` is the practical signal                             | As context loss                                                                                                            |

**Principle:** no error ever produces a dead end or a visible error message. Every path either
recovers or lands in the 2D fallback with the story intact. There is no user-facing error UI at all.
**[D]**

### 23.2 Testing strategy

| Level                         | Tool                                                                                      | What is covered                                                                                                                                                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit — state machine**      | Vitest                                                                                    | Every row of §5.3, including all ignored pairs. The rapid-tap guard (A9) is a first-class test: 20 `ADVANCE`s in one tick advance by exactly 1. Stale-`TIMELINE_DONE` rejection. Replay reset.                                                              |
| **Unit — tween engine**       | Vitest                                                                                    | Easing boundary values (`f(0)=0`, `f(1)=1`), timeline sequencing, `onComplete` fires exactly once, `kill()` prevents later `onComplete`, deterministic output for a fixed dt sequence.                                                                      |
| **Unit — content integrity**  | Vitest                                                                                    | **A6:** all 9 English messages compared byte-for-byte against a frozen fixture (`scenes.fixture.ts`), asserting exact punctuation and the four-phase finale split (V2). This test guards against accidental message corruption.                              |
| **Unit — config validity**    | Vitest                                                                                    | Every scene has a non-zero camera delta (A7); durations within 1.2–3.5 s; every referenced env event type is handled; palette hex strings valid; phrase arrays non-empty.                                                                                   |
| **Unit — camera path sanity** | Vitest                                                                                    | Sample each path at 60 points and assert: Y never below the terrain height function + 0.4 m clearance; no segment's angular velocity exceeds the comfort cap; roll is always 0. **This catches clipping and motion sickness before a device ever sees it.** |
| **Integration**               | Vitest + Testing Library                                                                  | `ExperienceProvider` effects fire in the right order; message mount/unmount ordering (A8); finale four-phase sequencing with fake timers (A12). R3F is mocked — the 3D tree is not rendered here.                                                           |
| **E2E — happy path**          | Playwright, iPhone 13 + Pixel 7 emulation                                                 | Load → Scene 00 auto-appears with `Dear friend, Christmas is here again.` (A1–A3) → 8 taps reach Scene 08 (A4, A5) → finale four phases → replay (A14).                                                                                                      |
| **E2E — fallback**            | Playwright with `HTMLCanvasElement.prototype.getContext` stubbed to return null for webgl | All 9 messages reachable; 8 taps; finale (A18).                                                                                                                                                                                                             |
| **E2E — audio blocked**       | Playwright route-abort on the audio file                                                  | All scenes still reachable (A17).                                                                                                                                                                                                                           |
| **E2E — reduced motion**      | Playwright `reducedMotion: 'reduce'`                                                      | Reduced profile selected; story completes (A16).                                                                                                                                                                                                            |
| **Visual regression**         | Playwright screenshots at each scene's settled pose                                       | Guards framing and the colour progression against accidental regression. Tolerance must be loose — particles are stochastic; **seed the RNG in test mode** to make this viable. **[D]**                                                                     |
| **Performance**               | Manual + Chrome DevTools remote debugging                                                 | Real mid-range Android and a real iPhone. Captured traces attached to Phase 0 and Phase 8 reports (B6). **No automated perf gate — emulator numbers would be misleading [M].**                                                                              |
| **Leak check**                | Vitest + manual                                                                           | Mount/unmount 20×; assert `renderer.info.memory` returns to baseline and no RAF loops remain (B3).                                                                                                                                                          |

**Explicitly not tested:** pixel-accurate 3D output, shader correctness, cross-device GPU behaviour.
These are validated by eye on real devices.

### 23.3 Deployment strategy

| Item                     | Decision                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Host                     | **Vercel** (recommended) — zero-config static, global CDN, automatic Brotli, preview URLs per commit which are genuinely useful for device testing via QR                                        |
| Build                    | `vite build` → `dist/`. Fully static; no serverless functions, no env vars needed                                                                                                                |
| Routing                  | Single route. `vercel.json` rewrites everything to `/index.html`                                                                                                                                 |
| Caching                  | `index.html`: `no-cache`. Hashed JS/CSS: `public, max-age=31536000, immutable`. Fonts: `immutable`. Audio: `public, max-age=604800`                                                              |
| Compression              | Brotli (host-provided). Verify the real transfer size of the three-containing chunk post-deploy **[M]**                                                                                          |
| HTTPS                    | Required — WebGL and audio behave best on secure origins; also needed for any future device APIs                                                                                                 |
| **QR code**              | Generated **last**, pointing at the production domain, not a preview URL. Must be tested by scanning the actual print, at the actual size, under the actual lighting **[R-adjacent, practical]** |
| Open Graph               | `og:image`, `og:title` in English, `twitter:card` — the link will be forwarded in chat apps, so the preview matters                                                                              |
| Domain                   | **Open question — see §25.** A short domain scans more reliably from a small printed QR                                                                                                          |
| Rollback                 | Vercel instant rollback to the previous deployment                                                                                                                                               |
| Budget enforcement in CI | `rollup-plugin-visualizer` output + a size check that fails the build if the initial JS chunk exceeds **600 KB gzipped** **[D]**                                                                 |

---

## 24. Implementation phases

Phases are ordered so that the **riskiest unknown is tested first** and so that each phase ends with
something demonstrable on a real phone. Effort is in relative units, not calendar time.

### 24.0 Fast-track ordering (urgent timeline) **[D]**

You asked to start now, with Christmas ~3 weeks away. The phase _contents_ below do not change, but
the order and the descope rules do. The governing principle: **be shippable from the end of Phase 2
onward, and improve from there.**

```mermaid
gantt
    dateFormat X
    axisFormat %s
    section Must ship
    P0 feasibility (compressed)      :p0, 0, 1
    P1 foundation + config           :p1, after p0, 1
    P2 state machine + interaction   :p2, after p1, 1
    P8a 2D fallback (pulled early)   :p8a, after p2, 1
    section Shippable milestone 1
    P3a forest + bridge zones        :p3a, after p8a, 2
    P4 camera director + paths       :p4, after p3a, 2
    P5 typography + UI               :p5, after p4, 1
    section Shippable milestone 2
    P3b village + tree zones         :p3b, after p5, 2
    P6 environment + lighting        :p6, after p3b, 2
    section Finish
    P7 audio wiring + finale         :p7, after p6, 1
    P8b tiers + perf + robustness    :p8b, after p7, 1
    P9 devices + deploy + QR         :p9, after p8b, 1
```

Four changes from the default order:

1. **The 2D fallback (8.3–8.4) moves to immediately after Phase 2.** It is cheap once the state
   machine exists, and it means that **from day one there is a complete, deployable, genuinely
   pretty Christmas card** carrying all nine messages. If the 3D work runs out of time, you still
   have something to put behind the QR code. This is the single most valuable schedule insurance in
   the plan.
2. **Phase 3 splits into 3a (forest, bridge, ridge — Scenes 00–03) and 3b (vista, village, tree —
   Scenes 04–08).** 3a plus Phase 4 and 5 gives a complete journey through the first four scenes
   with real camera work; 3b extends it. Scenes 04–08 temporarily reuse the ridge vista with
   lighting-only progression if 3b is not done.
3. **Phase 0 compresses to tasks 0.1–0.4, 0.6, 0.7, 0.9, 0.10** — the stress scene, the glow test,
   the aerial-frame stress, and the device measurement. 0.5 (prototype camera travel) folds into
   Phase 4, and 0.8 (webview testing) moves to Phase 9. **The device measurement gate is not
   dropped**, because getting the budget wrong is far more expensive than the hour it costs.
4. **Descope order, if time runs short** — cut strictly in this sequence, top first:
   §24's "Optional **[O]**" column → "Visual polish" column → Phase 3b's village detail (snowmen,
   presents, chimney smoke) → fireworks reduced to a sky glow → Scene 06's orbital move reduced to a
   slow push-in → tier system reduced to a fixed Balanced tier. **Never cut:** the nine English messages, the
   automatic Scene 00, the 8-tap rule, the four-phase finale (V2), the three characters (Santa, Reindeer, Sleigh), replay, the 2D fallback, reduced motion.

> **Assumption to correct if wrong [A]:** "bây giờ" is read as _start immediately, ship as early as
> possible, Christmas 2026 at the latest_. If the real deadline is a fixed date, say which — it
> changes where the descope line gets drawn, not the plan's structure.

### Phase 0 — Mobile feasibility prototype **(highest priority, do not skip)**

**Objective:** prove the rendering approach on real mid-range hardware _before_ investing in world
construction. This phase exists to kill bad assumptions cheaply.

| Task    | Detail                                                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1     | `git init` in the project directory + `.gitignore` (clears the §Context blocker)                                                                                                                                                            |
| 0.2     | Vite + React 19 + TS + Tailwind v4 scaffold; `.nvmrc`; deploy an empty page to Vercel to establish the device-testing loop                                                                                                                  |
| 0.3     | Single R3F canvas, portrait, `dvh`, safe areas, no-scroll CSS lockdown                                                                                                                                                                      |
| 0.4     | **Stress scene:** instanced pine forest at the _planned_ final triangle and draw-call budget (§8), plus snowfall at planned particle count, plus the planned light count, plus fog — in the real target palette                             |
| 0.5     | Minimal tween engine + a single CatmullRomCurve3 camera travel through it                                                                                                                                                                   |
| 0.6     | Sprite-based glow test: does procedurally-generated halo + `MeshBasicMaterial` core read as "glowing lantern/window" at phone resolution and in motion? **This validates D8.**                                                              |
| 0.7     | Measure on the real reference Android and the real iPhone: FPS median and 1% low, frame time, memory, time-to-first-frame, transfer size                                                                                                    |
| 0.8     | Test inside Facebook/Zalo in-app webviews (§13 risk)                                                                                                                                                                                        |
| **0.9** | **Stress the Scene 08 aerial frame specifically** (R19): everything in frustum at fog far 520, plus the blended-layer stack. This is the heaviest frame in the app _and_ the finale, so it is measured before anything is built, not after. |
| 0.10    | Verify the blended-overdraw budget (≤ 1.8× viewport, §8.12 risk 1) and compare `antialias:false`+DPR 2 against `antialias:true`+DPR 1.5                                                                                                     |

**Required modules:** `camera/tween.ts`, `camera/paths.ts`, a throwaway `prototype/` folder,
`world/materials/halo.ts`, `perf/FrameMonitor.ts`.
**Dependencies:** none.
**Output:** a deployed prototype URL + a written measurement report with real numbers.
**Testing:** manual on devices; `tween.test.ts` starts here.
**Acceptance:** ≥ 50 FPS median on the mid-range Android at the planned budget with headroom, **or** a
documented, revised budget that the rest of the plan is then re-based on. Glow reads convincingly.
Webview behaviour documented.
**Risks:** the budget may prove too ambitious → revise §8/§9 _now_, not in Phase 8. Glow may look
cheap → reconsider the tier-gated bloom **[O]**.

> **Gate:** Phase 1 does not start until 0.7 produces real numbers. Everything downstream is sized
> by them.

### Phase 0 results — measured 2026-12-05

**Device: iPhone 14 Pro (A16), iOS Safari.** Prototype at 860 trees / 1400 snowflakes unless noted.
Readings are median FPS / 1%-low FPS.

| Reading                               | Result                                  |
| ------------------------------------- | --------------------------------------- |
| 1. Forest travel, DPR 2, AA off       | **59 / 59**                             |
| 2. **Aerial finale frame**            | **59 / 50-56**                          |
| 3. DPR 1 / 1.5 / 2                    | 59/59 · 59/56 · 59/56                   |
| 4. Antialias on, DPR 2                | 59 / 56                                 |
| 5. Snow 600 / 1400 / 2500             | 59/59 · 59/56 · 59/56                   |
| 6. Trees 400 / 860 / 1400             | 59/56 · 59/56 · 59/56                   |
| 8. Does sprite glow read as emission? | **Yes**                                 |
| 9. Visible jank                       | Only at the prototype's path turnaround |

**Interpretation — read this before trusting the numbers.**

The A16 is **vsync-bound here, not GPU-bound**. DPR 1 and DPR 2 give the same median; antialias is
free; 600 and 2500 snowflakes are indistinguishable; 400 and 1400 trees are indistinguishable. When
every load lever moves the number by nothing, the device is idle, not saturated. So this run proves
**substantial headroom on high-end iOS** and proves nothing whatsoever about the low-tier floor.

| Conclusion                                                                                                                                                                                                            | Status                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **D8 confirmed — ship no bloom.** Sprite-based glow (`toneMapped:false` core + additive halo + hand-painted bounce) reads as real emission on a retina phone. This is the cheapest major win in the design.           | **Settled**                                  |
| **The §8.12 aerial LOD preset is mandatory, not optional.** Even on an idle A16 the finale frame is the only reading whose 1%-low drops (59 → 50-56). It is the heaviest frame in the app and it is the closing shot. | **Settled**                                  |
| DPR, antialias, and particle-count tier values                                                                                                                                                                        | **Still unmeasured** — needs the Android run |
| Whether the far forest needs billboard cards at Low                                                                                                                                                                   | **Still unmeasured**                         |
| Phase 0 acceptance gate (≥50 FPS median on a real mid-range Android)                                                                                                                                                  | **NOT YET MET**                              |

**Standing caveat for Phases 1-7.** Work proceeds on the §8/§9 budget as authored. If the Android
run later falls short, the remedies are density and tier values — snowflake and mote counts, the
far-forest billboard swap, DPR clamping — none of which touch the architecture. The exposure is
polish effort, not a rewrite. Every number in §9.2 that is still a guess remains marked **[M]**.

The prototype's turnaround jank (reading 9) was a defect in the prototype's own camera code, not a
performance symptom: the ping-pong negated the curve tangent in a single frame, flipping the view
180° instantly. Fixed with a cosine ping-pong (zero velocity at the turnaround) plus a
frame-rate-independent damped look direction. The real experience never reverses along its path, so
this code does not survive into Phase 4.

### Phase 1 — Foundation and architecture

**Objective:** the skeleton, the data model, and the import boundaries — no visuals yet.

| Task | Detail                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------- |
| 1.1  | Full directory structure from §17                                                                 |
| 1.2  | `config/types.ts` — the complete type system (§19)                                                |
| 1.3  | `config/scenes.ts` — all 9 scenes, verbatim from §19.3 (real messages **and** real camera values) |
| 1.4  | `config/scenes.fixture.ts` + the A6 byte-equality test                                            |
| 1.5  | `config/palette.ts`, `config/world.ts`, `config/quality.ts`                                       |
| 1.6  | ESLint import-boundary rules (§17) + Prettier + `strict: true` tsconfig                           |
| 1.7  | Vitest + Playwright harness; CI workflow running typecheck, lint, unit tests                      |
| 1.8  | `perf/capability.ts` gate                                                                         |

**Dependencies:** Phase 0 scaffold.
**Output:** `npm run build` clean; content-integrity and config-validity tests green.
**Acceptance:** A6 test passes; import-boundary violations fail lint; zero TS errors.
**Risks:** low. Over-designing the type system — keep it to what §19 specifies.

### Phase 2 — State machine and interaction

**Objective:** the complete story flow, provable, with no 3D at all.

| Task | Detail                                                                                         |
| ---- | ---------------------------------------------------------------------------------------------- |
| 2.1  | `state/machine.ts` pure reducer implementing §5.3 exactly                                      |
| 2.2  | Exhaustive reducer tests including every ignored event/state pair                              |
| 2.3  | `ExperienceProvider` with context + `SharedRefs` + the §20.3 effect table                      |
| 2.4  | `ui/TapLayer` (`pointerup`, touch feedback, `stopPropagation` discipline)                      |
| 2.5  | `ui/AccessibleAdvanceButton`, keyboard handling                                                |
| 2.6  | `lib/useReducedMotion`, `useVisibility`, `useResizeCanvas`                                     |
| 2.7  | A temporary debug renderer: plain text showing `status`, `sceneIndex`, and the current message |

**Dependencies:** Phase 1.
**Output:** a tappable text-only build where 8 taps walk 00 → 08 and the finale self-reveals.
**Testing:** reducer unit tests; E2E A4/A5/A9/A12/A13/A14 run **here**, against the debug renderer.
**Acceptance:** A4, A5, A9, A12, A13, A14 pass before any 3D exists.
**Risks:** low — and this is the point. Proving the story logic without 3D makes later debugging
dramatically cheaper.

> **This phase is also the 2D fallback's foundation**, which is why it comes before Phase 3.

### Phase 3 — 3D world construction

**Objective:** build the world from §7/§8 — static, no camera travel yet.

| Task | Detail                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- |
| 3.1  | `world/materials/registry.ts` — shared material singletons; `halo.ts` procedural texture                                        |
| 3.2  | `Terrain` + path, from the §7 world layout, with the shared height function used by both geometry and the camera-clearance test |
| 3.3  | `PineTrees` instanced, variants                                                                                                 |
| 3.4  | `Lanterns` instanced, with a per-instance "lit" attribute                                                                       |
| 3.5  | `Bridge`, `FrozenRiver`                                                                                                         |
| 3.6  | `Mountains`, hills, `Sky`                                                                                                       |
| 3.7  | `Cottages` instanced + window glow; `ChimneySmoke`                                                                              |
| 3.8  | `Snowman`, `Presents`                                                                                                           |
| 3.9  | `ChristmasTree` + star                                                                                                          |
| 3.10 | Zone composition; `WorldObjectProps` boundary applied to every object (D2)                                                      |
| 3.11 | `builder.ts` — the L2/L6 chunked frame-budgeted build                                                                           |
| 3.12 | A free-fly debug camera (dev only) to art-direct the world                                                                      |

**Dependencies:** Phase 0 numbers, Phase 1 config.
**Output:** the full world, explorable with the debug camera, within the Phase 0 budget.
**Testing:** draw-call and triangle-count assertions against the budget; device FPS spot-check at
each scene's end pose; leak check.
**Acceptance:** world matches the art direction at every one of the 9 settled compositions; budget
respected; L2 build time within the §5.2 target on a real device.
**Risks:** **this is the largest and most uncertain phase.** Art direction is iterative and hard to
estimate. Mitigation: build in zone order (forest → bridge → ridge → vista → village) so Scene 00–02
can be reviewed and signed off before the village is built.

### Phase 4 — Camera director and transitions

**Objective:** the cinematic journey.

| Task     | Detail                                                                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1      | `camera/tween.ts`, `easing.ts` promoted from the prototype, fully tested                                                                                                                |
| 4.2      | `CameraDirector` with base + additive ambient composition, `kill()`, `reset()`                                                                                                          |
| 4.3      | `camera/paths.ts` building curves from config                                                                                                                                           |
| 4.4      | `CameraRig` — the single `useFrame`; the B2 ownership enforcement (§21.6)                                                                                                               |
| 4.5      | Tune the §19.3 camera values on a real device; the fingerprint tripwire (§21.5)                                                                                                         |
| 4.6      | `TIMELINE_DONE` wiring; stale-callback rejection; generation counter                                                                                                                    |
| 4.7      | Ambient oscillators + the two generators (Scene 06 orbit, Scene 08 drift), incl. the orbit entry crossfade                                                                              |
| 4.8      | Reduced-motion camera variant — the §19.5 config transform, not a second code path                                                                                                      |
| 4.9      | Path clearance (1.2 m) + angular-velocity (55°/s) + no-roll assertions                                                                                                                  |
| **4.10** | **Play-test Scene 04 on a real phone first (§7.13).** Its ~112° view reversal is the single biggest comfort gamble in the piece. If it fails, extend to 4.0 s — do not shorten the arc. |
| 4.11     | Play-test Scene 05's 50 → 68 dolly-zoom; fall back to 50 → 62 with the remainder moved into idle if it reads badly                                                                      |

**Dependencies:** Phases 2, 3.
**Output:** tapping through all 9 scenes with full cinematic camera movement.
**Testing:** path sanity tests; B1 profiler check; A7, A16.
**Acceptance:** no clipping, no roll, no discomfort on a phone held at reading distance; the eight
tap transitions land in 2.6–3.4 s; Scene 03's look-back and Scene 08's journey reveal are both
legible.
**Risks:** motion sickness and clipping. Mitigation: the automated clearance/velocity assertions,
plus mandatory review on a real phone held at reading distance — **never judged on a desktop
monitor**, where every one of these moves feels fine.

### Phase 5 — Motion typography and UI

**Objective:** the words.

| Task | Detail                                                                                       |
| ---- | -------------------------------------------------------------------------------------------- |
| 5.1  | Self-host and subset Lora + Be Vietnam Pro; `font-display`, metric-matched fallback, preload |
| 5.2  | `MessageOverlay` with phrase staggering from config, `aria-live` region                      |
| 5.3  | `FinaleMessage` — the four-phase automatic reveal (V2) + `FINALE_DONE`                       |
| 5.4  | `TapHint`, `ProgressDots`, `MuteButton`, `ReplayButton`, `LoadingVeil`                       |
| 5.5  | Per-scene vertical anchoring so text clears focal points                                     |
| 5.6  | Scrim gradient + text shadow; contrast verification                                          |
| 5.7  | Reduced-motion text variant                                                                  |

**Dependencies:** Phases 2, 4.
**Output:** the complete read-through experience.
**Testing:** A8, A12, A16; contrast measurement; the longest message checked on a 360 px screen;
English text inspected at every scene on a real device.
**Acceptance:** all 9 messages readable, correctly rendered, never overlapping a focal point, never
exceeding 42% viewport height.
**Risks:** blur performance. Measurable here.

### Phase 6 — Environmental animation and lighting

**Objective:** make the world feel alive and carry the emotional arc.

| Task | Detail                                                            |
| ---- | ----------------------------------------------------------------- |
| 6.1  | `LightingController` interpolating the per-scene light/fog config |
| 6.2  | `Snowfall` — density, drift, wind response                        |
| 6.3  | `MagicParticles` + the snow→gold tint transition                  |
| 6.4  | `EnvironmentOrchestrator` + typed env events                      |
| 6.5  | Sequential lantern illumination (Scene 03's look-back moment)     |
| 6.6  | Sequential window illumination (Scene 05)                         |
| 6.7  | `ShootingStar` (Scene 04)                                         |
| 6.8  | Christmas tree progressive light-up + star glow (Scene 06)        |
| 6.9  | `Fireworks` — restrained, 3 bursts (Scene 07)                     |
| 6.10 | Tree sway, lantern flicker, star twinkle, chimney smoke           |
| 6.11 | Reduced-motion variants for all of the above                      |

**Dependencies:** Phases 3, 4.
**Output:** the full emotional colour and lighting arc.
**Testing:** A11; visual regression at each scene; device FPS re-check (particles are the main cost).
**Acceptance:** the Scene 03 turning point reads as the clearest lighting shift in the piece; the
cool→warm progression is continuous, never a cut; Scene 07 is not overwhelming.
**Risks:** particle counts are the most likely frame-rate regression — re-measure after this phase,
not at the end.

### Phase 7 — Audio and finale polish

| Task | Detail                                                                                                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7.1  | `public/audio/` ships **empty**; you supply the licensed file when ready. Nothing here downloads or bundles a track.                                                                                                                  |
| 7.2  | `AudioController` — lazy fetch, gesture-gated start, mute persistence, failure swallowing. **Must be fully correct with the file absent:** a 404 is a normal state, the mute control stays hidden, and all 9 scenes remain reachable. |
| 7.3  | Volume ramp across Scenes 07–08                                                                                                                                                                                                       |
| 7.4  | Finale choreography: camera settle, particle calm, light warmth, four-phase text (V2), replay reveal — timed together                                                                                                                        |
| 7.5  | Replay full-reset correctness                                                                                                                                                                                                         |

**Dependencies:** Phases 4, 5, 6.
**Output:** the complete experience with optional sound.
**Testing:** A17; replay E2E (A14) re-run with audio present; interruption handling on a real phone.
**Acceptance:** audio never blocks or errors visibly; finale feels like an ending.
**Risks:** licensing is an external blocker — start 7.1 during Phase 3, not Phase 7.

### Phase 8 — Performance, quality tiers, and the 2D fallback

> **Fast-track note:** tasks **8.3 and 8.4 run immediately after Phase 2** (§24.0), not here. They
> are listed in this phase for completeness of the module inventory.

| Task | Detail                                                                                                      |
| ---- | ----------------------------------------------------------------------------------------------------------- |
| 8.1  | `QualityManager` + adaptive DPR + the 4 tiers (§9)                                                          |
| 8.2  | Per-tier feature reduction, preserving artistic identity                                                    |
| 8.3  | `Fallback2D` — sky gradients, SVG silhouette parallax, CSS snowfall, CSS tree **(pulled to after Phase 2)** |
| 8.4  | Fallback reuses `machine.ts`, `scenes.ts`, `MessageOverlay` unchanged **(pulled to after Phase 2)**         |
| 8.5  | Context-loss handling and recovery                                                                          |
| 8.6  | Visibility pause/resume; resize/orientation                                                                 |
| 8.7  | Disposal and leak verification                                                                              |
| 8.8  | Bundle analysis; CI size gate; real-device trace capture                                                    |

**Dependencies:** Phases 2, 6.
**Output:** the experience is robust and runs acceptably across the device range.
**Testing:** A18, B3, B5, B6; FPS on the lowest supported device; fallback E2E.
**Acceptance:** 2D fallback delivers the complete story; low tier holds ~30 FPS; no leaks; initial
chunk within budget.
**Risks:** the fallback can quietly drift out of sync with the 3D story — prevented structurally by
sharing the machine and config (D7).

### Phase 9 — Device testing, polish, deployment

| Task | Detail                                                                                        |
| ---- | --------------------------------------------------------------------------------------------- |
| 9.1  | Real-device matrix pass (§13), including in-app webviews                                      |
| 9.2  | Accessibility pass: screen reader read-through, keyboard, contrast, touch targets             |
| 9.3  | Final art-direction polish across all 9 scenes                                                |
| 9.4  | Open Graph, favicon, English `<title>` and meta                                               |
| 9.5  | Production deploy; cache headers; domain                                                      |
| 9.6  | **QR code generated against the production domain and physically test-scanned at print size** |
| 9.7  | Write `docs/` final state; README                                                             |

**Dependencies:** all.
**Output:** a live URL and a working printed QR code.
**Acceptance:** every criterion in §14 verified and recorded.
**Risks:** last-minute device-specific bugs. Mitigation: devices were tested from Phase 0 onward, so
Phase 9 should hold no surprises.

### V2 implementation phases

> These phases are incremental on top of the V1 baseline. Each builds on V1
> infrastructure (architecture, state machine, world construction, camera
> system). No V1 architecture changes are required.

#### Phase V2-A — Character Visual PoC

**Objective:** prove that procedural Santa and Reindeer read convincingly at
phone resolution before investing in animation and formation logic.

| Task   | Detail                                                                      |
| ------ | --------------------------------------------------------------------------- |
| V2-A.1 | Procedural Santa geometry: body, coat, hat, beard, boots, belt — low-poly   |
| V2-A.2 | Procedural Reindeer geometry: body, antlers, legs, optional red scarf       |
| V2-A.3 | Procedural Sleigh geometry: body, runners, gold trim, seat                  |
| V2-A.4 | Art-direction review on a real device: do they read as characters?          |
| V2-A.5 | Decision gate: proceed procedural, or source GLBs via swappable boundary   |

**Dependencies:** V1 Phases 3, 4 (world + camera exist).
**Acceptance:** characters are recognisable at the camera distances of scenes 05–08.
**Risks:** procedural characters may look too abstract → GLB fallback via D2.

#### Phase V2-B — Character System

**Objective:** animated characters integrated into the world and env event system.

| Task   | Detail                                                                            |
| ------ | --------------------------------------------------------------------------------- |
| V2-B.1 | `Santa.tsx`: idle breathing, head/body rotation, waving gesture, seated pose      |
| V2-B.2 | `Reindeer.tsx` + `ReindeerRig.tsx`: idle, walk, trot, flying gallop              |
| V2-B.3 | `SleighFormation.tsx`: shared transform hierarchy (Santa seated + sleigh + reindeer) |
| V2-B.4 | `ReindeerFootprints.tsx`: snow imprints visible in scenes 01–03                   |
| V2-B.5 | Register all character env events in `EnvironmentOrchestrator`                    |
| V2-B.6 | Per-tier character detail: high (4 reindeer), balanced (2–4), low (1–2)          |

**Dependencies:** V2-A, V1 Phase 6 (env orchestrator).
**Acceptance:** Santa appears scene 05, reindeer scene 04, sleigh scene 06, formation flies scene 07–08.

#### Phase V2-C — New Visual Effects

**Objective:** aurora, sleigh trail, magic ribbons, ornament sparkles, star particles.

| Task   | Detail                                                                      |
| ------ | --------------------------------------------------------------------------- |
| V2-C.1 | `Aurora.tsx`: slow-moving teal/lavender ribbons, vertex shader animation    |
| V2-C.2 | `SleighTrail.tsx`: golden particle trail behind sleigh during flight        |
| V2-C.3 | `MagicRibbon.tsx`: golden light ribbons circling the Christmas tree         |
| V2-C.4 | `OrnamentSparkles.tsx`: sparkling ornaments on tree                         |
| V2-C.5 | `StarParticles.tsx`: decorative star-shaped particles along path            |
| V2-C.6 | Register all effect env events in `EnvironmentOrchestrator`                 |
| V2-C.7 | Reduced-motion variants: aurora → static gradient, trails → disabled       |

**Dependencies:** V1 Phase 6 (env orchestrator, particle systems).
**Acceptance:** all effects visible at authored scenes; reduced-motion graceful.

#### Phase V2-D — 4-Phase Finale

**Objective:** expand Scene 08 from 2-part to 4-part automatic reveal.

| Task   | Detail                                                                                |
| ------ | ------------------------------------------------------------------------------------- |
| V2-D.1 | Update `FinaleMessage.tsx`: 4-phase auto-sequencing (A → B → C → D)                  |
| V2-D.2 | Update state machine: `finaleStage: 0|1|2|3|4`, `FINALE_STAGE stage: 1|2|3|4`       |
| V2-D.3 | Phase D emphasis: larger typography, golden colour, blur-to-sharp, scale, golden glow |
| V2-D.4 | Earlier phases fade out to preserve negative space                                    |
| V2-D.5 | `FINALE_DONE` fires after all four phases revealed                                   |
| V2-D.6 | Integration test: 4-phase timing with fake timers                                    |

**Dependencies:** V1 Phase 5 (UI + message overlay).
**Acceptance:** all four phases auto-reveal; Phase D is the strongest visual emphasis; replay resets all four.

#### Phase V2-E — Content Migration

**Objective:** swap all Vietnamese content to English; expand palette.

| Task   | Detail                                                                            |
| ------ | --------------------------------------------------------------------------------- |
| V2-E.1 | Replace all 9 messages in `scenes.ts` (Vietnamese → English)                      |
| V2-E.2 | Update `scenes.fixture.ts` frozen fixture (English messages)                      |
| V2-E.3 | Add 7 new palette tokens to `palette.ts`                                          |
| V2-E.4 | Update `html lang="vi"` → `lang="en"`                                            |
| V2-E.5 | Update all aria-labels, UI strings, `og:title`, `<title>` to English             |
| V2-E.6 | Update font subsetting: drop Vietnamese diacritics subset, Latin-only sufficient  |
| V2-E.7 | Update scene names where changed (01, 02, 04, 05, 06, 07)                        |

**Dependencies:** V1 Phase 1 (config exists).
**Acceptance:** A6 fixture test passes with English messages; no Vietnamese strings remain in the app.

#### Phase V2-F — Quality Tier Updates

**Objective:** extend the quality tier system for new V2 elements.

| Task   | Detail                                                                             |
| ------ | ---------------------------------------------------------------------------------- |
| V2-F.1 | Reindeer count per tier: high (4), balanced (2–4), low (1–2)                       |
| V2-F.2 | Santa detail per tier: high (full), balanced (simplified), low (silhouette-level)  |
| V2-F.3 | Aurora complexity per tier: high (animated ribbons), balanced (simplified), low (off) |
| V2-F.4 | Sleigh trail per tier: high (full particles), balanced (reduced), low (off)        |
| V2-F.5 | Character animation per tier: high (full), balanced (key poses), low (static)      |
| V2-F.6 | Update performance budgets: add character triangles, draw calls, memory overhead   |

**Dependencies:** V2-A, V2-B, V2-C.
**Acceptance:** all tiers hold frame rate targets with new elements.

#### Phase V2-G — 2D Fallback & Reduced Motion Updates

**Objective:** add V2 element representations to 2D fallback and reduced-motion profiles.

| Task   | Detail                                                                                    |
| ------ | ----------------------------------------------------------------------------------------- |
| V2-G.1 | 2D fallback: add Santa silhouette (scenes 05–08), reindeer silhouette (scenes 04–08)    |
| V2-G.2 | 2D fallback: add sleigh silhouette (scenes 06–08), footprint marks (scenes 01–03)        |
| V2-G.3 | 2D fallback: add aurora gradient layer, star decorations                                 |
| V2-G.4 | 2D fallback: sleigh departure as fading silhouette in scene 08                           |
| V2-G.5 | Reduced motion: characters → static poses; aurora → static gradient; sleigh → gentle path |
| V2-G.6 | 4-phase finale reduced-motion variant: instant reveals with cross-fades                  |

**Dependencies:** V2-B, V2-C, V2-D, V1 Phase 8a (fallback exists).
**Acceptance:** A18 E2E passes with new elements; reduced-motion completes all 9 scenes.

#### Phase V2-H — Integration Testing & Polish

**Objective:** full integration, art direction, and device testing for all V2 additions.

| Task   | Detail                                                                                 |
| ------ | -------------------------------------------------------------------------------------- |
| V2-H.1 | Full playthrough with all V2 elements on real devices                                 |
| V2-H.2 | Character placement art direction: verify framing at each scene's camera composition  |
| V2-H.3 | 4-phase finale timing polish: pacing feels natural, Phase D emotional payoff lands    |
| V2-H.4 | Sleigh formation flight path art direction: smooth, cinematic, visible but not dominant |
| V2-H.5 | Performance re-measurement: verify frame rates with all new elements on mid-range Android |
| V2-H.6 | Update content-integrity fixture for English; run full test suite                      |
| V2-H.7 | Update `scenes.fixture.ts` and all E2E tests                                          |

**Dependencies:** all V2 phases.
**Acceptance:** all §14 acceptance criteria verified with V2 content; device traces captured.

### Feature classification **[R: distinguish essential / polish / optional]**

| Essential (must ship)                | Visual polish (ship if time)     | Optional **[O]**               |
| ------------------------------------ | -------------------------------- | ------------------------------ |
| 9 scenes, exact English messages     | Chimney smoke                    | Layered audio (wind/bells/SFX) |
| Automatic Scene 00                   | Snowmen, presents                | Selective bloom on high tier   |
| 8-tap progression, no skipping       | Shooting star                    | Mute preference persistence    |
| Continuous camera journey            | Fireworks (can reduce to a glow) | Progress dots                  |
| Four-phase finale (V2)               | Ornament specular glints         | Landscape-specific framing     |
| Santa, Reindeer, Sleigh (V2)        | Ice sheen on the river           | Share button                   |
| Replay                               | Sequential window illumination   | Device-motion parallax         |
| 2D fallback                          | Tree sway, lantern flicker       | Snow accumulation over time    |
| Reduced motion                       | Snow→gold particle transition    | Reindeer glowing red nose      |
| Single audio track, muted by default | Aurora ribbons (V2)              |                                |
| Reindeer footprints (V2)            | Ornament sparkles (V2)           |                                |
| Sleigh trail (V2)                    | Magic ribbon around tree (V2)    |                                |
|                                      | Star particles (V2)              |                                |

---

## 25. Technical risks, open questions, and definition of done

### 25.1 Risk register

Ordered by expected impact × likelihood.

| #   | Risk                                                                                                                                                      | Likelihood | Impact                       | Mitigation                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Art direction under-delivers.** Procedural low-poly looks like a geometry demo rather than a handcrafted diorama — the brief's single clearest "do not" | Medium     | **Severe** (the whole point) | Phase 0 glow test; zone-by-zone sign-off in Phase 3; concentrate effort on silhouette, fog depth, and lighting rather than detail; the D2 swappable boundary keeps a GLB upgrade path open for the three hero objects |
| R2  | **`three` bundle size dominates the payload**                                                                                                             | High       | Medium                       | Audit drei imports individually; CI size gate at 600 KB gzipped; prefer hand-written helpers over drei where a helper pulls a large subtree                                                                           |
| R3  | **Mid-range Android cannot hold 30 FPS with the full world + particles**                                                                                  | Medium     | High                         | Phase 0 measures _before_ building; adaptive tiers; particle counts are the first lever; re-measure after Phase 6 rather than Phase 8                                                                                 |
| R4  | **iOS Safari discards the WebGL context** under memory pressure, mid-story                                                                                | Medium     | High                         | Context-loss recovery that resumes at the current scene (§23.1); keep total GPU memory modest; the fallback as a last resort                                                                                          |
| R5  | **In-app webviews (Zalo/Facebook) render poorly or not at all** — and QR links are usually opened there                                                   | **High**   | High                         | Tested from Phase 0; this is the primary justification for the mandatory 2D fallback                                                                                                                                  |
| R6  | **Camera motion causes discomfort** on a phone held close to the face                                                                                     | Medium     | High                         | Automated angular-velocity and clearance tests; no roll ever; review on-device not on-desktop; reduced-motion variant                                                                                                 |
| R7  | **Camera clips through terrain or trees** on a curve segment                                                                                              | Medium     | Medium                       | Shared terrain height function used by both geometry and the automated clearance test (Phase 4.9); keep paths above a clearance envelope                                                                              |
| R8  | **Audio licensing blocks release**                                                                                                                        | Medium     | Medium                       | Start sourcing in Phase 3; the experience is fully functional with no audio, so this can never block launch                                                                                                           |
| R9  | ~~Vietnamese diacritics clip or render incorrectly~~ **V2: resolved — messages are now English.** Typography risk reduced to standard Latin rendering     | Low        | Low                          | 1.45+ line heights retained for readability; metric-matched fallback                                                                                                                                                  |
| R10 | **L6 deferred build stalls frames** or is not finished when the user taps ahead                                                                           | Medium     | Medium                       | Frame-budgeted builder; readiness guard in the state machine; measure with a fast-tapping test                                                                                                                        |
| R11 | **The 2D fallback drifts out of sync** with the real story                                                                                                | Low        | Medium                       | Structural: shares `machine.ts`, `scenes.ts`, and `MessageOverlay`; A18 E2E in CI                                                                                                                                     |
| R12 | **Phase 3 overruns** — world construction is the least estimable work                                                                                     | High       | Medium                       | Zone ordering so partial completion is still demonstrable; the polish/optional split in §24 gives a clean descope path                                                                                                |
| R13 | Two systems write the same property despite the §18.4 matrix                                                                                              | Low        | Medium                       | Enforced structurally (§21.6), not by convention                                                                                                                                                                      |
| R14 | Replay leaves stale state (a timeline resolving after reset)                                                                                              | Medium     | Low                          | `TIMELINE_DONE` carries `sceneIndex`; stale callbacks rejected; generation counter; explicit reset ordering in F4; dedicated test                                                                                     |
| R15 | **Scene 04's ~112° view reversal causes discomfort** — the biggest single comfort gamble                                                                  | Medium     | High                         | Already reduced from a 180° reversal to a three-quarter look (§7.13). Play-tested first in Phase 4.10. Fix is a longer duration, never a shorter arc.                                                                 |
| R16 | **Scene 05's deliberate dolly-zoom** (50 → 68 FOV during a 48 m dolly) reads as nausea rather than arrival                                                | Medium     | Medium                       | Specified fallback: 50 → 62, remainder moved into idle at 2°/s (§7.13). Phase 4.11.                                                                                                                                   |
| R17 | **The three derived dark tones** (`fogCool`/`fogMid`/`fogWarm`) are not in the brief's palette and may read wrong                                         | Medium     | Medium                       | Flagged **[A]** in §8.11; needs your eye in-engine during Phase 3a, early enough to re-derive                                                                                                                         |
| R18 | Shader program link stalls land exactly on a tap                                                                                                          | Medium     | High                         | Full warm-up render during loading; the ban on runtime material-flag mutation; constant light count (§8.12, risk 3)                                                                                                   |
| R19 | The Scene 08 aerial frame — the finale — is the heaviest frame in the app and nothing culls                                                               | **High**   | **High**                     | The `lodSwap` aerial preset, pre-warmed during Scene 07 (§8.12, risk 2). Measure this specific frame in Phase 0.                                                                                                      |
| R20 | **V2: Procedural character art quality.** Santa and Reindeer built from procedural geometry may not achieve intended visual quality at phone resolution      | Medium     | **High**                     | Phase V2-A PoC on real device before investing in animation; D2 swappable boundary keeps GLB upgrade path open                                                                                                         |
| R21 | **V2: Character animation performance cost.** Additional draw calls, vertex animation, and formation hierarchy add GPU load                                 | Medium     | High                         | Per-tier character detail reduction; characters deferred to L6 build; re-measure after V2-B on real Android                                                                                                            |
| R22 | **V2: Sleigh formation complexity.** Coordinating Santa + sleigh + multiple reindeer in a shared transform hierarchy with individual locomotion               | Medium     | Medium                       | Build in stages: static formation first, then add individual animation; flight path is a single shared curve                                                                                                           |
| R23 | **V2: 4-phase finale timing.** Balancing the auto-reveal pacing across 4 phases so the emotional build-up feels natural, not rushed or dragging              | Medium     | Medium                       | Phase V2-D dedicated to timing polish; each phase duration configurable; test on real devices                                                                                                                           |
| R24 | **V2: Budget impact.** New characters, effects, and particles add triangles, draw calls, and memory beyond V1 budget                                         | Medium     | High                         | Per-tier reduction for all new elements; budget targets updated in V2-F; re-measure on mid-range Android after V2-H                                                                                                    |

### 25.2 Resolved by your review

| #   | Question             | Answer                                                                                                        |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| ✔   | Asset strategy       | 100% procedural, behind swappable boundaries (D2)                                                             |
| ✔   | GSAP                 | Not used; custom tween engine (D3)                                                                            |
| ✔   | Audio engine         | Plain `HTMLAudioElement` (D11)                                                                                |
| ✔   | Audio track sourcing | Wire the system now; you supply the licensed file later. Never a release blocker.                             |
| ✔   | 2D fallback          | Mandatory — and **pulled forward to right after Phase 2** as schedule insurance (§24.0)                       |
| ✔   | Reduced motion       | Mandatory                                                                                                     |
| ✔   | Test hardware        | Real mid-range Android **and** real iPhone available → Phase 0 measurement gate and A15/B6 stay as hard gates |
| ✔   | Timeline             | Start now; fast-track ordering in §24.0                                                                       |

### 25.3 Open questions — still need your answer

None of these block starting work; each has a stated default.

| #   | Question                                                                  | Why it matters                                                          | Default if unanswered  |
| --- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------- |
| Q1  | **Domain:** a custom domain, or is `*.vercel.app` fine?                   | A shorter URL scans more reliably from a small printed QR               | `*.vercel.app`         |
| Q2  | **Print context for the QR:** card, poster, or sticker, and at what size? | Affects QR error-correction level and how much the URL length matters   | A small card, ~3 cm QR |
| Q3  | Do you want a share button on the final scene?                            | Listed **[O]**; it would be the only outward-facing action in the piece | No                     |
| Q4  | Is landscape worth a designed treatment, or is the rotate hint enough?    | Some people will scan and hold the phone sideways                       | Rotate hint only       |

**Also resolved in review:** the reference Android is a **Snapdragon 7-series / Dimensity 900-class
device (2023+)** — e.g. Redmi Note 13 Pro, Galaxy A54, Pixel 7a class. This is a meaningfully
capable GPU, so §9.4 revises the tier strategy accordingly. **Scene 08 carries no attribution,
signature, or "from" line** — the piece stays personal but unsigned, matching the V2 "dear friend" tone.

### 25.4 Assumptions **[A]** — correct me if wrong

1. The QR code will most often be scanned and opened **inside a messaging app's in-app browser**,
   not a standalone browser. This drives R5 and the fallback's priority.
2. No analytics, no cookie consent, no privacy policy is required.
3. The experience is single-session; no state persists between visits (beyond the optional mute
   preference).
4. English only; no language switch (V2: changed from Vietnamese).
5. One-time use — the recipient reads it once, maybe replays once. This justifies optimising for
   first-load speed over repeat-visit caching.
6. "Start now" means ship as early as possible, Christmas 2026 at the latest — §24.0.
7. No requirement to support landscape as a designed orientation.

### 25.5 Definition of done

The project is done when **all** of the following hold:

1. Every criterion in §14.1 (A1–A19) and §14.2 (B1–B6) is verified, with the verification method
   recorded.
2. The full test suite passes in CI: typecheck, lint (including import boundaries), unit,
   integration, and E2E including the WebGL-failure, audio-blocked, and reduced-motion paths.
3. A real mid-range Android and a real iPhone have each completed a full playthrough, with
   performance traces captured and attached.
4. At least one in-app webview (Zalo or Facebook) has completed a full playthrough, in 3D or via the
   documented fallback.
5. A screen-reader read-through reaches all 9 messages in order.
6. The production build is deployed, cache headers verified, and the initial transfer size measured
   and recorded.
7. The printed QR code has been physically scanned at final print size and lands on the production
   URL.
8. `docs/SPECS.md` and `docs/IMPLEMENTATION_PLAN.md` reflect the shipped system, with every **[M]**
   estimate replaced by a measured value.
9. All nine English messages are byte-identical to this specification — confirmed by the
   automated fixture test, and read once by a human.
10. All three V2 characters (Santa, Reindeer, Sleigh) are visible at their authored scenes
    and frame correctly within the camera composition.
11. The four-phase finale auto-reveals completely, with Phase D as the strongest visual emphasis.

---

## 26. Traceability — brief section → this document

| Brief request                          | Covered in          |
| -------------------------------------- | ------------------- |
| SPECS 1 Project overview               | §1                  |
| SPECS 2 Creative direction             | §2                  |
| SPECS 3 Functional requirements        | §3                  |
| SPECS 4 Non-functional requirements    | §4                  |
| SPECS 5 UX flow                        | §5.1                |
| SPECS 6 Initial scene lifecycle        | §5.2                |
| SPECS 7 Nine-scene storyboard          | §6                  |
| SPECS 8 Camera specifications          | §7                  |
| SPECS 9 Animation specifications       | §7, §8              |
| SPECS 10 Environmental design          | §6, §8              |
| SPECS 11 Art and asset specifications  | §8                  |
| SPECS 12 Typography and UI             | §10                 |
| SPECS 13 Audio                         | §11                 |
| SPECS 14 Interaction rules             | §5.4                |
| SPECS 15 State machine                 | §5.3                |
| SPECS 16 Performance budgets           | §9                  |
| SPECS 17 Quality tiers                 | §9                  |
| SPECS 18 Accessibility                 | §12.3, §12.4        |
| SPECS 19 Fallback behaviour            | §12.1, §12.2        |
| SPECS 20 Browser compatibility         | §13                 |
| SPECS 21 Acceptance criteria           | §14                 |
| PLAN 1 Stack and versions              | §15                 |
| PLAN 2 Architectural decisions         | §16.1               |
| PLAN 3 Alternatives and trade-offs     | §16.2, §16.3        |
| PLAN 4 Directory structure             | §17                 |
| PLAN 5 Component architecture          | §18.1               |
| PLAN 6 Dependency diagram              | §18.2               |
| PLAN 7 Scene configuration data model  | §19                 |
| PLAN 8 State management strategy       | §20                 |
| PLAN 9 State transition diagram        | §5.3                |
| PLAN 10 Animation orchestration        | §21                 |
| PLAN 11 Camera path implementation     | §21, §7             |
| PLAN 12 World layout and construction  | §7.1, §22           |
| PLAN 13 Asset strategy                 | §8, §22             |
| PLAN 14 Asset inventory                | §22                 |
| PLAN 15 Loading and preloading         | §5.2, §22           |
| PLAN 16 Mobile optimization            | §9                  |
| PLAN 17 Error handling                 | §23.1               |
| PLAN 18 Testing strategy               | §23.2               |
| PLAN 19 Deployment strategy            | §23.3               |
| PLAN 20 Implementation phases          | §24                 |
| PLAN 21 Tasks and dependencies         | §24                 |
| PLAN 22 Phase acceptance criteria      | §24                 |
| PLAN 23 Risks and mitigation           | §25.1               |
| PLAN 24 Open questions and assumptions | §25.2, §25.3, §25.4 |
| PLAN 25 Definition of done             | §25.5               |
| **V2 Change Request**                  |                     |
| V2 §3 English messages                 | §19.3, §19.4        |
| V2 §4 Narrative structure              | §19.3               |
| V2 §5 Scene 08 four-phase finale       | §19.1, §19.3, §20   |
| V2 §6 New characters                   | §17, §18.1, §22     |
| V2 §7 Character animation              | §18.4, §21          |
| V2 §8 New visual effects               | §17, §18.4          |
| V2 §9 Expanded palette                 | §19.2               |
| V2 §10 Camera reframing                | §19.3               |
| V2 §12 New components                  | §17                 |
| V2 §14 Quality tiers                   | §24 V2-F            |
| V2 §15 2D fallback updates             | §24 V2-G            |
| V2 §16 Reduced motion updates          | §24 V2-G            |
| V2 §17 Acceptance criteria             | §25.5               |
| V2 Risks (R20–R24)                     | §25.1               |
| V2 Implementation phases (V2-A–V2-H)  | §24                 |

---

## Verification plan for the implementation (once approved)

End-to-end, in the order it becomes possible:

1. **`npm run dev`** → open on a phone over LAN (or the Vercel preview URL via QR) and confirm Scene
   00 appears with no interaction.
2. **`npm run test`** → reducer, tween, content-integrity, config-validity, camera-path sanity.
3. **`npm run test:e2e`** → the five Playwright suites (happy path, fallback, audio-blocked,
   reduced-motion, visual regression).
4. **`npm run build && npx serve dist`** → confirm the static build works with no server, then check
   the bundle report against the size gate.
5. **Real devices:** full playthrough on a mid-range Android and an iPhone, with a DevTools
   performance trace captured on each; repeat inside Zalo's in-app browser.
6. **Failure injection:** block the audio request; stub `getContext('webgl')` to null; call
   `loseContext()` mid-transition — confirm the story remains completable in each case.
7. **Accessibility:** VoiceOver/TalkBack read-through; OS reduced-motion enabled; keyboard-only on
   desktop.
8. **Final:** deploy, generate the QR against the production URL, print it, scan it.
