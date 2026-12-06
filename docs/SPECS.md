# A Little Journey to Happiness — Technical Specification

**Status:** approved planning deliverable. No application code has been written yet.
**Companion document:** [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — the stack, architecture,
and phased build plan derived from this specification.
**Source:** both documents were split verbatim from a single reviewed plan; section numbering is
continuous across the pair (this file holds sections 1–14, the plan holds 15–26).

---

## Context

### Why this exists

A physical QR code will be printed and handed to friends, family, and passers-by. Scanning it
opens a public URL that must deliver, in under a few seconds on mobile data, a short interactive
animated Christmas film — nine English messages discovered by travelling through a miniature
winter world. The emotional payload is the point: the final line, _"A truly happy year."_, has to
land. The world tells the story; the words give it meaning.

### What prompted the specific shape of this plan

The brief is unusually complete and unusually demanding for a mobile target. Three tensions drive
nearly every decision below:

1. **Cinematic continuity vs. mobile GPU budget.** One continuous 3D world with a travelling camera
   is far more expensive than nine disconnected card scenes — but the continuity _is_ the
   experience, so the budget has to be found elsewhere (procedural geometry, instancing, almost no
   shadows, no post-processing).
2. **Zero-interaction opening vs. asset weight.** Scene 00 must appear and animate on its own, which
   means the critical path to first frame must be tiny. This is the single strongest argument for
   procedural geometry over downloaded models.
3. **Animation determinism vs. layered motion.** Four animation layers (camera, environment, DOM
   text, ambient) must coexist without fighting for the same properties, and rapid tapping must not
   skip scenes. This demands one owner per animated property and completion callbacks rather than
   timeout chains.

### Confirmed decisions from review

These were chosen by the user and are settled:

| Decision         | Choice                                             | Consequence                                                                                                                                                                             |
| ---------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3D assets        | **100% procedural, hybrid-ready**                  | No GLB downloads, no licensing, ~0 MB model payload. Every world object sits behind a swappable component boundary so a GLB can replace it later without touching scene or camera code. |
| Camera animation | **No GSAP — custom frame-driven tween engine**     | One dependency removed; camera has a single owner; deterministic `onComplete`. Motion is used for DOM text/UI only.                                                                     |
| Audio            | **Plain `HTMLAudioElement`, single looping track** | No Howler. Muted by default, starts only after first tap.                                                                                                                               |
| 2D fallback      | **Mandatory**                                      | A full non-WebGL CSS/SVG path carrying all 9 messages.                                                                                                                                  |
| Reduced motion   | **Mandatory**                                      | A `prefers-reduced-motion` variant with cuts/cross-fades instead of camera travel.                                                                                                      |
| Timeline         | **Urgent — start now**                             | Christmas 2026 is ~3 weeks out. §24.0 defines a fast-track ordering that always has something shippable.                                                                                |
| Test devices     | **Real mid-range Android + real iPhone available** | The Phase 0 measurement gate and criteria A15/B6 stay as hard gates rather than being softened to emulator numbers.                                                                     |
| Audio track      | **Wire it up now, supply the file later**          | `AudioController`, mute control, and the volume ramp are built and must behave correctly with the file absent. Audio can never block release.                                           |

### Repository state (verified)

`c:\Users\ADMIN\Documents\Code\VisualStudioCode\e-christmas-card` is **completely empty** — no
`package.json`, no `src/`, no lockfile, no `node_modules`.

> **Blocker to clear first:** the project folder is _not_ its own git repository. Git commands run
> there resolve to a stray repo rooted at `C:/Users/ADMIN/.git`, whose `origin` points at the
> unrelated `Kyle8Bits/React_First_App`. Any `git add`/`git commit` from the project directory would
> operate on that home-directory repo. **Task 1.0 is `git init` inside the project directory** and
> writing a `.gitignore`, before anything else.

Toolchain available: Node `v22.12.0`, npm `11.16.0`. No pnpm, no yarn — the plan uses npm.

---

## 1. Project overview

| Field               | Value                                                                         |
| ------------------- | ----------------------------------------------------------------------------- |
| Name                | A Little Journey to Happiness                                                 |
| Type                | Interactive cinematic 3D Christmas card (single-page, frontend-only)          |
| Entry               | Public URL reached by scanning a printed QR code                              |
| Audience            | Friends, family, anyone handed the QR code. No onboarding, no explanation.    |
| Primary target      | Mobile phone, portrait, full-screen                                           |
| Interaction model   | Tap anywhere to advance. 9 scenes, 1 automatic + 8 tap-triggered.             |
| Backend             | None. No database, no auth, no API. All content hardcoded.                    |
| Hosting             | Static — Vercel (recommended), Netlify, or Cloudflare Pages                   |
| Language of content | English, preserved verbatim                                                   |

### Legend used throughout

| Marker  | Meaning                                                                       |
| ------- | ----------------------------------------------------------------------------- |
| **[R]** | Confirmed requirement from the brief — not negotiable                         |
| **[D]** | Technical decision / recommendation made by this plan                         |
| **[A]** | Assumption that should be confirmed                                           |
| **[M]** | Estimate that **must be measured** on real hardware; not a verified benchmark |
| **[O]** | Optional enhancement — cut first if time is short                             |

---

## 2. Creative direction

### Core concept

**A Journey Through Christmas.** One continuous camera travel through a single, geographically
connected miniature winter diorama. The viewer is never teleported; every scene change is a
_movement along the journey_, and by the final aerial reveal they can see the whole path they
travelled. The narrative recognises the recipient's personal journey through the year — their
effort, growth, and perseverance — culminating in a heartfelt Christmas wish.

### Narrative structure — four acts **[R]**

| Act | Scenes | Theme | Emotional register |
| --- | ------ | ----- | ------------------ |
| **I — Looking Back** | 00–02 | Peaceful, reflective, welcoming, slightly nostalgic | Quiet → Reflective |
| **II — Recognising the Journey** | 03–05 | Hopeful, encouraging, increasingly warm, magical | Recognition → Hope → Warmth |
| **III — Christmas Arrives** | 06 | Festive, colourful, joyful, comforting | Celebration |
| **IV — A Beautiful Ending** | 07–08 | Magical, emotional, peaceful, optimistic | Happiness → Peace |

### Visual style **[R]**

Stylized low-poly. Handcrafted miniature diorama — the world should read like a lit model on a
table, art-directed like an animated short, not like a Three.js demo. Simplified but deliberate
geometry, soft cinematic lighting, strong silhouettes, deep atmospheric perspective.

**Explicitly not:** a generic Christmas landing page; a slideshow; disconnected cards; a particle
background with text over it; photorealism; an unpolished geometry demo; a site with buttons and
sections; a cluttered cartoon.

### Colour progression **[R]**

The palette migrates from cool/quiet to warm/comforting across the nine scenes. These are
interpolated per-scene (see §7 lighting config), never cut.

**Opening palette**

| Token         | Hex       | Use                                    |
| ------------- | --------- | -------------------------------------- |
| `midnight`    | `#081525` | Sky zenith, fog far, deepest shadow    |
| `winterDeep`  | `#12273E` | Sky horizon, distant mountains         |
| `winterMuted` | `#243B54` | Mid-ground snow in shadow, tree bodies |
| `snow`        | `#F6F1E7` | Lit snow, path, text                   |

**Later palette**

| Token   | Hex       | Use                                                     |
| ------- | --------- | ------------------------------------------------------- |
| `amber` | `#B18B58` | Wood, lantern posts, warm fill light                    |
| `gold`  | `#E8C580` | Lantern glow, window glow, magical particles, fireworks |
| `cream` | `#F4DFB1` | Warm lit snow near village, final message               |
| `pine`  | `#2A8A5E` | Christmas tree, garlands, wreaths                       |
| `red`   | `#A62938` | Ornaments, ribbons, present wrapping, door accents      |

**V2 expanded palette — new tokens**

| Token             | Hex       | Use                                                              |
| ----------------- | --------- | ---------------------------------------------------------------- |
| `softLavender`    | `#8B7AC8` | Aurora ribbons, magical atmospheric tints                        |
| `twilightPurple`  | `#7065A8` | Deep aurora, sky accents in Acts III–IV                           |
| `auroraTeal`      | `#70C4B5` | Aurora ribbons, cool magical highlights                           |
| `christmasCrimson`| `#B52B3E` | Santa's coat, festive accents, richer reds                       |
| `festiveGreen`    | `#26734D` | Richer garlands, wreaths, Christmas greenery                     |
| `ornamentGold`    | `#EBC65B` | Ornament highlights, sleigh trim, golden bells                   |
| `winterSkyBlue`   | `#8AC9E8` | Sky accents, ice reflections, cool magical particles             |

### Emotional arc **[R]**

```
Quiet  ->  Reflective  ->  Recognition  ->  Hope  ->  Warmth  ->  Celebration  ->  Happiness  ->  Peace
00         01  02          03               04        05          06               07             08
```

**Hard constraint [R]:** the opening scenes must read _beautiful and peaceful_, never horror, never
depressive, never excessively dark. Practically this means: never let the frame go below roughly 18%
average luminance; always keep at least one warm light source visible (a lantern) in scenes 00–02;
keep snow bright enough to carry a readable silhouette.

### Creative non-negotiables

1. The continuous journey is not to be downgraded to a slideshow for implementation convenience **[R]**.
2. The nine English messages are byte-for-byte preserved — no rewriting, shortening, or
   "correction" of spelling or punctuation **[R]**.
3. Visual degradation at lower quality tiers must preserve artistic identity, not uniformly reduce
   everything **[R]** — see §11.
4. The world tells the story. The words give it meaning. **[R]**
5. The narrative recognises the recipient's personal journey — never frame the message around the
   sender not knowing the recipient. **[R]**

---

## 3. Functional requirements

### F1 — Launch and initial scene **[R]**

| ID   | Requirement                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| F1.1 | Opening the URL leads directly into the experience. No start button, no welcome modal, no click-to-enter, no audio permission prompt.      |
| F1.2 | A loading state is permitted **only** while required resources are prepared, and must not look like a splash screen with a call to action. |
| F1.3 | Once ready, Scene 00 appears automatically and plays an entrance animation of the world.                                                   |
| F1.4 | The camera performs a subtle cinematic introduction with no input.                                                                         |
| F1.5 | Environmental animation (snowfall, tree sway, lantern flicker) starts automatically.                                                       |
| F1.6 | The message `Dear friend, Christmas is here again.` is revealed automatically via Motion.                                                   |
| F1.7 | A subtle tap instruction appears, after the message, delayed.                                                                              |
| F1.8 | The experience stays in Scene 00 indefinitely until the user taps. Ambient animation continues.                                            |
| F1.9 | Scene 00 is a real story scene with real world geometry — not a loading or splash screen.                                                  |

### F2 — Story progression **[R]**

| ID    | Requirement                                                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| F2.1  | Exactly 9 scenes: Scene 00 (automatic) + Scenes 01–08 (tap-triggered).                                                                    |
| F2.2  | Exactly 8 valid story-advancing taps carry the user from Scene 00 to Scene 08.                                                            |
| F2.3  | A tap anywhere on the interactive viewport advances exactly one scene.                                                                    |
| F2.4  | Rapid repeated taps must never skip a scene. Taps during a transition are ignored (not queued).                                           |
| F2.5  | The story never advances automatically. There is no timer-based progression between messages.                                             |
| F2.6  | Each message exits before / as the camera begins moving, and the next message enters only after the camera has settled or nearly settled. |
| F2.7  | Scene 08 reveals its message in four parts automatically (Phase A → B → C → D), within the same scene, with no extra tap. Earlier phases may fade out to preserve negative space before Phase D. |
| F2.8  | The experience never automatically restarts.                                                                                              |
| F2.9  | After the Scene 08 finale animation completes, an unobtrusive replay control appears.                                                     |
| F2.10 | Taps on the mute or replay controls must not also advance the scene.                                                                      |

### F3 — Content **[R]**

All nine messages, verbatim, each bound to its own scene configuration, all in one centrally located
strongly-typed module (`src/config/scenes.ts`) so they can be edited without touching logic.

| Scene | Trigger      | Message                                                                                                       |
| ----- | ------------ | ------------------------------------------------------------------------------------------------------------- |
| 00    | auto on load | `Dear friend, Christmas is here again.`                                                                       |
| 01    | tap 1        | `And just like that, you've made it through another year.`                                                    |
| 02    | tap 2        | `Some days were filled with laughter, while others may have asked a little more of you.`                      |
| 03    | tap 3        | `But take a moment to look back. Look how far you've come, how much you've grown, and how much you've overcome.` |
| 04    | tap 4        | `Be proud of everything you've accomplished, no matter how big or small. Every little step counts.`           |
| 05    | tap 5        | `And for all the effort you put in, even when no one was watching, you deserve to be celebrated.`             |
| 06    | tap 6        | `Now that Christmas is here, give yourself a little time to rest, smile, and enjoy the beautiful things around you.` |
| 07    | tap 7        | `May the coming year be kinder to you, filled with more laughter, beautiful moments, and dreams coming true.` |
| 08    | tap 8        | Phase A: `Somebody might wish you a Merry Christmas.` → Phase B: `Someone else might wish you a Happy New Year.` → Phase C: `But as for me, I wish you...` → Phase D: `A truly happy year.` |

### F4 — Replay **[R]**

Replay resets, in this order: scene index → camera director (timelines killed, transform reset to
Scene 00 start) → environment event state (lanterns/windows unlit again) → particle systems →
message overlay → audio position. It does not reload the page and does not re-download assets.

### F5 — Robustness **[R]**

| ID   | Requirement                                                                                               |
| ---- | --------------------------------------------------------------------------------------------------------- |
| F5.1 | Tab visibility change pauses rendering and ambient animation; resuming does not jump the animation.       |
| F5.2 | Viewport resize and orientation change are handled without breaking framing or losing scene state.        |
| F5.3 | WebGL context loss is caught and recovered, or degraded to the 2D fallback with story state preserved.    |
| F5.4 | All timelines, `requestAnimationFrame` loops, event listeners, and GPU resources are disposed on unmount. |
| F5.5 | If WebGL is unavailable or initialisation fails, the 2D fallback carries the complete story (§10).        |

### F6 — Audio **[D, scoped down from brief]**

| ID   | Requirement                                                                                           |
| ---- | ----------------------------------------------------------------------------------------------------- |
| F6.1 | One looping instrumental track via a plain `HTMLAudioElement`.                                        |
| F6.2 | Muted by default. Playback starts only after the first eligible user interaction (tap 1).             |
| F6.3 | No attempt to circumvent mobile autoplay policy.                                                      |
| F6.4 | A mute/unmute control is always available and does not advance the scene.                             |
| F6.5 | Audio loading never blocks Scene 00. The track is fetched lazily, after first paint.                  |
| F6.6 | The experience is fully functional and complete with audio absent, failed, or blocked.                |
| F6.7 | Playback interruption (incoming call, another app taking the audio session) is handled without error. |

> **Scope note:** the brief also proposed wind, bells, particle SFX, and a finale crescendo via
> Howler. These are deferred to **[O]**. Rationale: a layered sprite-based mix needs sourced,
> licensed, individually-mastered assets and a mixing bus; the emotional return on a single
> well-chosen instrumental loop is close to the same, at a fraction of the cost and risk. A single
> gentle volume ramp into Scene 07–08 gives the "crescendo" feeling using only the one track.

---

## 4. Non-functional requirements

| Category         | Requirement                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Platform         | iOS Safari 16+, Android Chrome 110+ **[A]** — see §12                                                                |
| Orientation      | Portrait-first. Landscape on phone shows a gentle "rotate your device" hint but keeps the experience running **[D]** |
| Desktop          | Centred portrait-ratio frame (max ~480 px wide) on a dark backdrop. No separate desktop design **[D]**               |
| Payload          | Initial compressed payload target **< 2 MB** **[R]**, realistic forecast in §9                                       |
| Time to Scene 00 | Target **< 3 s** on good 4G **[R]**, forecast and budget in §9                                                       |
| Frame rate       | 60 FPS on capable devices; ~30 FPS floor on low-tier supported devices **[R] [M]**                                   |
| Rendering        | Single persistent WebGL canvas for the whole experience **[R]**                                                      |
| React            | No React state updates on a per-frame basis **[R]**                                                                  |
| Accessibility    | Reduced motion, screen-reader-readable messages, keyboard advance on desktop, contrast — §10                         |
| Offline          | Not required **[A]**                                                                                                 |
| Analytics        | None **[A]** — no tracking, no cookies, no consent banner needed                                                     |
| i18n             | None. English only **[R]**                                                                                           |

---

## 5. User experience flow, initial scene lifecycle, and state machine

### 5.1 End-to-end flow

```mermaid
flowchart TD
    QR[Scan QR code] --> OPEN[Browser opens URL]
    OPEN --> CAP{WebGL available<br/>and capability check passes?}
    CAP -- no --> FB[2D Fallback Experience<br/>all 9 messages, 8 taps]
    CAP -- yes --> TIER[Detect quality tier<br/>high / balanced / low]
    TIER --> LOAD[LOADING<br/>build world, compile shaders,<br/>warm first frame]
    LOAD -- ready --> INTRO[INTRO: Scene 00 entrance<br/>world assembles, camera eases in,<br/>'Dear friend, Christmas is here again.' fades in]
    INTRO -- timeline onComplete --> IDLE[IDLE<br/>ambient animation only,<br/>waiting for tap]
    IDLE -- tap --> TRANS[TRANSITIONING<br/>message exits, camera travels,<br/>env events fire]
    TRANS -- timeline onComplete --> IDLE2[IDLE<br/>new message shown]
    IDLE2 -- tap x up to 8 --> TRANS
    TRANS -- arrived at Scene 08 --> FINALE[Scene 08 four-phase reveal<br/>auto, no tap]
    FINALE --> DONE[COMPLETED<br/>replay control appears]
    DONE -- replay pressed --> INTRO
    LOAD -- failure / timeout --> FB
    IDLE -- WebGL context lost --> RECOVER{Recoverable?}
    TRANS -- WebGL context lost --> RECOVER
    RECOVER -- yes --> LOAD
    RECOVER -- no --> FB
```

### 5.2 Scene 00 lifecycle — the zero-interaction requirement **[R]**

This is the highest-risk requirement in the brief, because "appears automatically and is already
beautiful" competes directly with "loads fast". The lifecycle is therefore split so that the world
is built in a prioritised order.

| Phase                       | Duration target **[M]** | What happens                                                                                                                                                                                         | What is on screen                                          |
| --------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **L0** HTML/CSS paint       | < 0.4 s                 | `index.html` inline critical CSS paints the midnight-blue backdrop immediately. Fonts begin loading with `font-display: swap`.                                                                       | Midnight gradient. No spinner yet.                         |
| **L1** JS boot              | < 1.2 s                 | React mounts, capability check runs, canvas is created.                                                                                                                                              | Gradient + a very subtle breathing glow (pure CSS, no JS). |
| **L2** Critical world build | < 1.0 s                 | Build **only** what Scene 00 can see: terrain near the forest entrance, the near pine cluster, path, 2 lanterns, snowfall, sky, lights. Compile those materials. Render one warm-up frame offscreen. | Same gradient; crossfade begins when ready.                |
| **L3** Scene 00 entrance    | 2.6 s                   | Canvas crossfades in over the gradient. World entrance animation plays. Camera eases forward. Snowfall starts.                                                                                       | The living world.                                          |
| **L4** Message reveal       | +0.9 s after L3 starts  | `Dear friend, Christmas is here again.` blur-to-sharp fade-in.                                                                                                                                       | Message.                                                   |
| **L5** Tap hint             | +2.4 s after L3 starts  | Tap instruction fades in at low opacity and breathes.                                                                                                                                                | Hint.                                                      |
| **L6** Deferred build       | background, after L3    | Build the _rest_ of the world (forest depth, bridge, village, big tree) across several frames using an idle-time chunked builder, plus lazy-fetch the audio track.                                   | Invisible to the user.                                     |

Key points:

- **L2 only builds what Scene 00 sees.** The village and big Christmas tree are ~60% of the world's
  geometry and are 150+ units away; building them before first paint would be the main cause of a
  slow start. **[D]**
- **L6 must not drop frames.** The chunked builder gets a frame-time budget (e.g. 6 ms per frame)
  and yields; it must be finished long before the user can plausibly tap through to Scene 04. If the
  user taps faster than the builder completes, the state machine blocks the transition only if the
  target scene's geometry is not yet ready, showing no visible stall because the camera travel for
  the previous scene still has to play out. **[D]**
- **No spinner, no percentage, no "tap to start".** The gradient _is_ the loading state, and it is
  the same colour as the sky it dissolves into, so the transition reads as a dawn rather than a page
  load. **[D]**
- If L2 exceeds a hard ceiling (**8 s [A]**), abandon WebGL and switch to the 2D fallback.

### 5.3 State machine **[R]**

```mermaid
stateDiagram-v2
    [*] --> LOADING
    LOADING --> INTRO: assets ready
    LOADING --> FALLBACK: no webgl / build failed / timeout
    INTRO --> IDLE: intro timeline onComplete
    INTRO --> FALLBACK: context lost, unrecoverable
    IDLE --> TRANSITIONING: ADVANCE (tap) and sceneIndex < 8
    IDLE --> COMPLETED: never (COMPLETED only via scene 08 finale)
    TRANSITIONING --> IDLE: timeline onComplete and target < 8
    TRANSITIONING --> FINALE: timeline onComplete and target == 8
    FINALE --> COMPLETED: four-phase reveal finished
    COMPLETED --> INTRO: REPLAY
    IDLE --> RECOVERING: WEBGL_LOST
    TRANSITIONING --> RECOVERING: WEBGL_LOST
    COMPLETED --> RECOVERING: WEBGL_LOST
    RECOVERING --> LOADING: restore succeeded
    RECOVERING --> FALLBACK: restore failed
    FALLBACK --> [*]
    COMPLETED --> [*]
```

**Allowed transitions — exhaustive table.** Any event/state pair not listed is a no-op and is
logged in development.

| From                                               | Event           | To              | Guard                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------- | --------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LOADING`                                          | `ASSETS_READY`  | `INTRO`         | critical (L2) build complete **and `sceneIndex === 0`** (the cold-load case)                                                                                                                                                                                                                                         |
| `LOADING`                                          | `FATAL`         | `FALLBACK`      | —                                                                                                                                                                                                                                                                                                                    |
| `LOADING`                                          | `TIMEOUT`       | `FALLBACK`      | elapsed > 8 s                                                                                                                                                                                                                                                                                                        |
| `INTRO`                                            | `TIMELINE_DONE` | `IDLE`          | —                                                                                                                                                                                                                                                                                                                    |
| `INTRO`                                            | `ADVANCE`       | _(ignored)_     | taps during the intro do nothing **[D]**                                                                                                                                                                                                                                                                             |
| `IDLE`                                             | `ADVANCE`       | `TRANSITIONING` | `sceneIndex < 8` **and** target scene geometry ready                                                                                                                                                                                                                                                                 |
| `IDLE`                                             | `ADVANCE`       | _(ignored)_     | `sceneIndex === 8`                                                                                                                                                                                                                                                                                                   |
| `TRANSITIONING`                                    | `ADVANCE`       | _(ignored)_     | **this is the rapid-tap guard**                                                                                                                                                                                                                                                                                      |
| `TRANSITIONING`                                    | `TIMELINE_DONE` | `IDLE`          | target < 8                                                                                                                                                                                                                                                                                                           |
| `TRANSITIONING`                                    | `TIMELINE_DONE` | `FINALE`        | target === 8                                                                                                                                                                                                                                                                                                         |
| `FINALE`                                           | `ADVANCE`       | _(ignored)_     | finale is automatic                                                                                                                                                                                                                                                                                                  |
| `FINALE`                                           | `FINALE_DONE`   | `COMPLETED`     | all four message phases revealed                                                                                                                                                                                                                                                                                     |
| `COMPLETED`                                        | `ADVANCE`       | _(ignored)_     | only the replay control responds                                                                                                                                                                                                                                                                                     |
| `COMPLETED`                                        | `REPLAY`        | `INTRO`         | full reset performed first                                                                                                                                                                                                                                                                                           |
| any of `INTRO/IDLE/TRANSITIONING/FINALE/COMPLETED` | `WEBGL_LOST`    | `RECOVERING`    | —                                                                                                                                                                                                                                                                                                                    |
| `RECOVERING`                                       | `RESTORED`      | `LOADING`       | `sceneIndex` preserved                                                                                                                                                                                                                                                                                               |
| `LOADING`                                          | `ASSETS_READY`  | `IDLE`          | **when `sceneIndex > 0`** — a mid-story WebGL recovery resumes at that scene instead of replaying the entrance. Without this rule the machine wedges permanently: `INTRO` only exits on `TIMELINE_DONE{sceneIndex: 0}`, which a restored scene 4 never emits. Matches §23.1: recovery re-seats, it does not restart. |
| `RECOVERING`                                       | `FATAL`         | `FALLBACK`      | —                                                                                                                                                                                                                                                                                                                    |

> **Design note on the rapid-tap guard.** The guard is the state itself, not a debounce timer. While
> `TRANSITIONING`, `ADVANCE` is structurally unrepresentable — there is no edge for it. This is
> strictly stronger than a `setTimeout`-based lockout, and it means the guarantee "rapid taps cannot
> skip scenes" holds even if a transition runs long. **[D]**

### 5.4 Interaction rules **[R]**

| Rule                         | Implementation                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tap anywhere advances        | One full-viewport transparent layer above the canvas, below the controls, handling `pointerup`.                                                                                  |
| Use `pointerup`, not `click` | Avoids the ~300 ms tap delay on some mobile browsers and gives immediate feel.                                                                                                   |
| Immediate touch feedback     | On `pointerdown`, a subtle radial ripple at the touch point plus a 60 ms message-scale nudge — fires regardless of whether the tap will be accepted, so the UI never feels dead. |
| Controls do not advance      | Mute and replay sit in a sibling layer with `stopPropagation` on `pointerdown` and `pointerup`, plus generous ≥44×44 px hit areas.                                               |
| No scrolling                 | `overscroll-behavior: none`, `touch-action: manipulation`, `overflow: hidden` on `html, body`, fixed-position canvas.                                                            |
| No text selection / callout  | `user-select: none`, `-webkit-touch-callout: none` on the overlay.                                                                                                               |
| No double-tap zoom           | `touch-action: manipulation` on the interactive layer.                                                                                                                           |
| Keyboard (desktop testing)   | `Space` / `Enter` / `ArrowRight` dispatch `ADVANCE`; `R` dispatches `REPLAY`.                                                                                                    |
| Multi-touch                  | Only the first pointer in a gesture is considered; additional simultaneous pointers are ignored.                                                                                 |

---

## 6. Complete nine-scene storyboard

Camera numbers are specified separately in §7; this section covers location, environment, text
treatment, and mood.

### Scene 00 — The Beginning _(Act I — Looking Back)_

- **Location:** entrance to a snowy pine forest; the path begins at the viewer's feet.
- **Environment:** gentle snowfall; pine trees sway slightly; two wooden lanterns already lit, warm
  amber; subtle atmospheric particles drifting; a wooden Christmas sign with red ribbons near the
  entrance; golden atmospheric particles.
- **Entrance animation:** the world assembles — terrain fades up from fog, trees scale up from 0.92
  with a short stagger along the path, lanterns ignite one after the other, snowfall begins thin and
  thickens.
- **Message:** `Dear friend, Christmas is here again.`
- **Text:** soft fade-in with blur-to-sharp (8 px → 0 px), single phrase, automatic.
- **Mood:** quiet, welcoming, peaceful.

### Scene 01 — The Journey So Far _(Act I — Looking Back)_

- **Location:** deeper inside the pine forest, following the path.
- **Environment:** snow-laden trees pass on both sides, close enough to read as foreground; small
  magical particles begin appearing along the path; lanterns flicker gently; **reindeer footprints**
  visible in the snow along the path (foreshadowing); small glowing stars; golden magical particles
  leading ahead.
- **New objects:** `ReindeerFootprints` — subtle hoof prints in the snow, revealed via `footprintsReveal` event.
- **Message:** `And just like that, you've made it through another year.`
- **Text:** staggered phrase reveal.
- **Mood:** personal, reflective, gently nostalgic.

### Scene 02 — Through Every Season _(Act I — Looking Back)_

- **Location:** wooden bridge over a frozen river.
- **Environment:** snowfall increases noticeably; a wind gust bends trees and skews snow drift
  direction; cool moonlight is the dominant key; the frozen river shows a faint anisotropic sheen
  and a few cracks; crystalline ice reflections; warm light visible beyond the bridge (new focal
  point foreshadowing the village ahead).
- **Message:** `Some days were filled with laughter, while others may have asked a little more of you.`
- **Text:** slow, highly readable fade-in with gentle upward movement — this is the longest pause of
  the first act.
- **Mood:** reflective, peaceful, empathetic.

### Scene 03 — Look How Far You've Come _(Act II — Recognising the Journey)_

- **Location:** elevated snowy path beyond the bridge, on a ridge.
- **Environment:** lanterns back along the travelled path illuminate **sequentially, receding into
  the distance**, so the viewer literally sees the road behind them light up; clouds thin; the first
  warm golden rim light appears on the snow; **decorative stars** beside the pathway; golden
  particles rising from the snow; clouds lightening.
- **New effects:** `StarParticles` — decorative star-shaped particles along the path.
- **Message:** `But take a moment to look back. Look how far you've come, how much you've grown, and how much you've overcome.`
- **Text:** gentle staggered line reveal (3 lines).
- **Mood:** hopeful, encouraging, uplifting. **First major emotional turning point** — the lighting
  shift here must be the most noticeable of the whole piece.

### Scene 04 — Little Victories _(Act II — Recognising the Journey)_

- **Location:** a forest opening; the Christmas village visible in the distance.
- **Environment:** golden magical particles appear and begin to outnumber snow particles; a single
  shooting star crosses the sky, timed to land roughly under the message; lighting warms further;
  snow particle tint lerps toward gold; **decorative stars** beside the pathway; **aurora ribbons**
  begin appearing (soft teal/lavender, `auroraIntensity` event); **first visible reindeer** — notices
  the recipient, turns its head (`reindeerAppear`, `reindeerLookAt`), then walks toward the village
  (`reindeerWalk`).
- **New characters:** Reindeer (first visible appearance). Low-poly deer body, antlers, expressive head;
  optional red scarf. Animations: idle breathing, head turn toward recipient, walking toward village.
- **New effects:** `Aurora` ribbons (slow-moving across sky); `StarParticles` along path.
- **Message:** `Be proud of everything you've accomplished, no matter how big or small. Every little step counts.`
- **Text:** staggered phrase reveal with soft blur.
- **Mood:** hope, anticipation, pride.

### Scene 05 — Someone Sees Your Efforts _(Act II — Recognising the Journey)_

- **Location:** the Christmas village street.
- **Environment:** cottage windows illuminate one by one as the camera passes; chimney smoke drifts
  upward; snowmen and wrapped presents line the street; garlands glow; small magical particles
  float through; wreaths and garlands on cottages; Christmas garlands glowing; reindeer continues
  trotting toward the village square (`reindeerTrot`); aurora ribbons continue.
- **New characters:** **Santa Claus** (first appearance) — standing near a cottage, notices the recipient,
  turns, and waves (`santaAppear`, `santaWave`). Traditional red coat, white fur trim, white beard,
  hat, black boots/belt, gift sack. Low-poly stylized. Christmas presents visible near Santa.
- **Message:** `And for all the effort you put in, even when no one was watching, you deserve to be celebrated.`
- **Text:** warm, gentle, slightly playful reveal — a touch more overshoot in the easing than
  elsewhere.
- **Mood:** comfort, warmth, recognition, celebration.

### Scene 06 — Christmas Has Arrived _(Act III — Christmas Arrives)_

- **Location:** village square, the large decorated Christmas tree.
- **Environment:** tree lights illuminate progressively from base to crown; ornaments catch
  specular glints and **sparkle** (`ornamentSparkle` event); presents ring the base; the crowning
  star begins to glow; **golden light ribbons** circle the tree (`treeMagicRibbon` event);
  colourful ornaments (richer than V1); red ribbons, golden bells, festive garlands;
  **multicoloured festive lights** (`festiveLights` event); aurora ribbons continue.
- **New characters:** **Santa's Sleigh** (first appearance) — red sleigh with gold runners, golden trim,
  presents inside, parked in the village square. Santa is in the square preparing departure
  (`santaPrepareDeparture`). **Multiple reindeer** present (up to 4 on High quality), idle animations.
- **New effects:** `MagicRibbon` (golden ribbons circling tree); `OrnamentSparkles`; festive light sequences.
- **Message:** `Now that Christmas is here, give yourself a little time to rest, smile, and enjoy the beautiful things around you.`
- **Text:** elegant cinematic reveal, centred, generous letter spacing.
- **Mood:** festive, joyful, colourful.

### Scene 07 — A Wish for Tomorrow _(Act IV — A Beautiful Ending)_

- **Location:** village square and the night sky above it.
- **Environment:** small stylized **colourful** fireworks — **deliberately restrained**, 3 bursts over
  the scene, never more than one visible at a time; magical particles rise; stars twinkle; audio
  volume ramps if unmuted; a **shooting star** crosses the sky; aurora ribbons at peak intensity.
- **New characters/actions:** **Sleigh takeoff** — Santa is seated in the sleigh; reindeer in flying
  gallop formation; the sleigh lifts off smoothly (`sleighTakeoff`); camera tilts up to reveal the
  sleigh ascending. **Magical golden trail** appears behind the sleigh (`sleighTrail` event).
- **Message:** `May the coming year be kinder to you, filled with more laughter, beautiful moments, and dreams coming true.`
- **Text:** gentle upward reveal.
- **Mood:** magical, celebration, anticipation.
- **Constraint [R]:** do not overwhelm. No screen-filling bursts, no white flashes, no screen shake.

### Scene 08 — A Year of Happiness _(Act IV — A Beautiful Ending)_

- **Location:** wide aerial view of the entire Christmas world.
- **Environment:** every village light stays lit; the tree glows warmly; gentle golden particles;
  peaceful snowfall; the warmest lighting state of the piece. **The whole travelled path — forest
  entrance, bridge, ridge, village — is visible in frame.** The sleigh is departing into the distance
  (`sleighDeparture`, `sleighFlight`), golden trail fading behind it (`sleighTrail`); fireworks
  cease; festive effects calm down (`celebrationFade` event) — a gradual transition from celebration
  to peace.
- **Text:** four automatic phases in one scene **[R]**:
  1. Phase A: `Somebody might wish you a Merry Christmas.` — normal size, fades in.
  2. Phase B: `Someone else might wish you a Happy New Year.` — after a beat, fades in. Phase A may fade out.
  3. Phase C: `But as for me, I wish you...` — after a beat, fades in. Phase B may fade out.
  4. Phase D: `A truly happy year.` — the strongest visual emphasis: larger typography, golden colour,
     blur-to-sharp, scale transition, golden glow, slow easing. **No extra tap.**
- **Mood:** emotional, peaceful, comforting, optimistic. It must feel like a conclusion, not an advertisement.
- After the finale completes, the replay control fades in at low opacity.

---

## 7. World layout and camera specification

### 7.1 Units and scale **[D]**

**1 unit = 1 metre, Y up, right-handed. The journey runs toward −Z**, so the camera's default forward
(−Z) is "onward" — this removes a whole class of sign errors when authoring camera values.

The miniature-diorama quality comes from **styling, not from shrinking units**: chunky silhouettes,
exaggerated snow caps, stubby proportions, dense fog, and a telephoto final frame. Real metres are
kept because the camera travels _through_ the world at eye height; a sub-metre world would force
absurd near-plane and FOV values.

| Object                    | Size                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| Camera eye height on foot | 1.55–1.80 m                                                         |
| Path width                | 3.5 m                                                               |
| Pine tree                 | 6.5 m (thin) / 9 m (standard) / 12.5 m (hero)                       |
| Lantern                   | 2.6 m, light head at 2.2 m                                          |
| Cottage                   | 6.0 W × 5.0 D, 5.5 to eaves, 8.5–9.5 to ridge                       |
| Bridge                    | 18 m span, 4.4 m wide, deck at y = +1.2, top rail 1.05 m above deck |
| River                     | 14 m wide, ice surface at y = −2.2                                  |
| Big Christmas tree        | 14 m tall, 9 m base diameter                                        |
| Playable world footprint  | 140 m (X) × 260 m (Z)                                               |
| Mountain ring             | radius 300–430 m, peaks 60–110 m                                    |

### 7.2 The master path — one curve, five consumers **[D]**

A single open `CatmullRomCurve3` (`tension: 0.5`) in `config/world.ts`:

```
P0  (  0.0, 0.00,    6.0)   forest entrance apron
P1  (  2.0, 0.00,   -6.0)
P2  (  7.2, 0.00,  -20.0)   deepest right-hand swing
P3  (  4.0, 0.00,  -32.0)
P4  ( -6.0, 0.05,  -45.0)   left-hand swing — the "S"
P5  (  0.0, 0.20,  -58.0)   bridge approach, re-centres
P6  (  0.0, 1.20,  -71.0)   on the bridge deck
P7  ( -2.6, 7.40,  -90.0)   ridge slope
P8  ( -3.0, 9.00, -100.0)   ridge crest
P9  ( -1.0, 8.20, -120.0)   vista lip
P10 (  1.6, 3.40, -142.0)   descent
P11 (  0.0, 0.00, -158.0)   village gate
P12 (  0.0, 0.00, -186.0)   street into square
P13 (  0.0, 0.00, -197.0)   square edge, 13 m from the tree
```

This one curve drives: the path ribbon mesh, lantern placement
(`getPointAt(u)` + lateral offset), the tree-exclusion corridor, terrain vertex-colour brightening
along the path, **and** the camera authoring reference. Reshaping the path re-derives the camera
control points rather than requiring them to be hand-fixed. **Single source of truth.**

### 7.3 Top-down world map

```
                            X=-60          X=0           X=+60
 Z=+30   open snow meadow          ▲C00.start (0, 4.2, 30)
 Z=+15   · · · pine edge · · ·     ▲C00.end   (0, 1.8, 15)   FOV 62
 Z=  0   ♠♠♠♠♠  [ FOREST ENTRANCE (0,0,0) ]  ♠♠♠♠♠
 Z=-20   ♠♠♠♠♠♠♠♠    path↷(+7.2)  ▲C01.end (7.0,1.55,-22)  ♠♠♠♠♠♠♠
 Z=-32   ♠♠♠♠♠♠♠♠♠♠      ↶              ♠♠♠♠♠♠♠♠♠♠♠♠♠
 Z=-45   ♠♠♠♠♠  path↶(-6.0)   lanterns L1..L14 along path  ♠♠♠♠♠♠
 Z=-58   ♠♠♠♠♠♠    ▲C02.end (0.6, 2.1, -58)   ♠♠♠♠♠♠♠♠
 Z=-63   ─────────────── river bank (y 0 → -2.4) ───────────────
 Z=-70   ≈≈≈≈≈ FROZEN RIVER  ice y=-2.2, 14 m wide, 120 m long ≈≈≈
         ‖‖‖  WOODEN BRIDGE  x ∈ [-2.2,+2.2]  deck y=1.2  z -62..-80
 Z=-77   ─────────────── river bank ───────────────────────────
 Z=-88   ///// RIDGE SLOPE  y: 1.4 → 7.4  (LINEAR or CONCAVE-UP) /////
 Z=-100  █████ RIDGE CREST y=9.0  ▲C03.end (-3.2, 11.4, -99) █████
 Z=-112  ████ thinning pines, |x|<12 CLEAR (sightline corridor) ████
 Z=-124  ████ VISTA / FOREST OPENING  ▲C04.end (-1.0, 9.2, -124) ███
 Z=-140  \\\\ DESCENT y 8 → 1   ◖hills x=±28..40, h 6-14◗ \\\\
 Z=-152          ╔══ village gate (fence + arch) ══╗
 Z=-163   ⌂ ⌂ ⌂ ⌂   VILLAGE STREET  cottages x=±7..±14   ⌂ ⌂ ⌂ ⌂
 Z=-171   ⌂ ⌂ ⌂  ▲C05.end (0.0, 1.7, -171)  FOV 68    ⌂ ⌂ ⌂
 Z=-186   ⌂ ⌂       ╭── SQUARE  centre (0,0,-198) r=16 ──╮     ⌂ ⌂
 Z=-200   ·      ★ BIG TREE (0,0,-200) h=14   S06 orbit r=13.5  ·
 Z=-215   ⌂ ⌂ ⌂  bandstand (6,0,-212) · skating pond (-11,0,-214)
 Z=-240   ◖ ◖ ◖  outer hills + 4 background cottages  ◖ ◖ ◖
 Z=-380   ▲▲▲▲▲ DISTANT MOUNTAIN RING (r 300-430, h 60-110) ▲▲▲▲▲

 ▲C08.end  (46, 78, +26)  →  looks at (-2, 3, -118)
           up and BEHIND the forest entrance, three-quarter angle.
```

Terrain is y = 0 on the forest and village floors; the river is a −2.4 m channel cut; the ridge is a
+9 m rise; hills are +6…+14; everything beyond |X| > 50 or Z < −250 rolls up to +8…+20 to close the
horizon so the edge of the world is never visible.

**V2 character placement landmarks:**

| Character/Object | Location | First visible | Notes |
| --- | --- | --- | --- |
| Reindeer footprints | Along path, z ≈ −10 to −35 | Scene 01 | Subtle hoof prints in snow, foreshadowing |
| Reindeer (first) | Near forest opening, z ≈ −118 to −130 | Scene 04 | Must be within camera composition at C04.end |
| Santa Claus | Near a cottage, z ≈ −165, x ≈ ±8 | Scene 05 | Within C05.end framing, sufficient negative space for message |
| Santa's Sleigh | Village square, z ≈ −195, x ≈ 8 | Scene 06 | Within orbit composition, parked near tree |
| Multiple reindeer | Village square, z ≈ −190 to −210 | Scene 06 | Idle near sleigh, within orbit framing |
| Sleigh flight path | Takeoff from square, arc upward toward +Z, +Y | Scene 07–08 | Must be visible from C07 upward tilt and C08 aerial |
| Sleigh departure | Receding toward horizon, z > 0, y > 40 | Scene 08 | Small departing element in C08.end composition |

### 7.4 Scene 03's "look back" — and the hard constraints it imposes

From the crest eye point **(−3.2, 11.4, −99)** back to the bridge midpoint **(0, 1.2, −71)**:
Δ = (3.2, −10.2, 28) → depression angle **atan(10.2 / 28.2) = 19.9°**, range 30 m. Continuing the
same ray, the forest at z = −20…−45 sits 2–6° below the horizon at 55–80 m — inside a fog far of 190.

Three **hard** constraints on the terrain generator follow, not suggestions:

1. **The ridge slope from z = −80 to z = −100 must be linear or slightly concave-up** (steeper near
   the crest, shallower at the bottom). A convex "shoulder" at the crest would occlude the bridge
   entirely and destroy the scene's whole point. Implement as `y = 9 * smoothstepConcave(t)` with a
   monotonically increasing first derivative, or a straight ramp with a 2 m fillet at the top only.
2. **A tree-exclusion wedge:** no trees inside `x ∈ [−14, +14], z ∈ [−78, −97]`. Trees stay on both
   flanks, where they usefully frame the look-back shot.
3. **Fog far ≥ 190 and fog near pushed out to 14 in Scene 03**, otherwise the bridge dissolves into
   haze and the emotional beat ("Look how far you've come") does not land.

### 7.5 Scene 08's "reveal the journey"

The naive choice — above the village looking back — is wrong, because the village is the warm payoff
and must stay in frame. Instead the camera rises **above and behind the starting point**. From
(46, 78, 26) toward (−2, 3, −118): range 166 m, pitch down **30.4°**, yaw **15.4°** off the −Z axis.
The three-quarter angle is what makes the path's S-curve read as a curve rather than a straight line.

Bottom to top in that frame: forest entrance (30–60 m, large), the winding path S, the bridge and
river catching a cold specular, the ridge, the vista gap, the descent, the village street, and the
square with the big tree at ~230 m. At **FOV 52 vertical** on a 900 px-tall portrait viewport, the
14 m tree subtends 3.49° ≈ **63 px** — small, but unmistakably the brightest warm cluster in frame.
Fog far must open to **520**, and the fog colour must be the warm horizon tone or the village reads
as haze.

Occlusion checks: the mountain ring (peaks to y = 110 at radius 300+) sits ~18° _below_ the camera
horizontal along that ray, forming a silhouette band _behind_ the village rather than hiding it. The
hills at x = ±28…40, z = −140 peak at y = 14, are 150 m out at a 26° depression, and do not occlude
the village at 230 m (height-over-distance 14/150 = 0.093 vs 75/230 = 0.33).

### 7.6 FOV convention — read before touching any number **[D]**

`PerspectiveCamera.fov` in Three.js is **vertical**. Portrait aspect is ~0.46 (1080×2340), so a
60° _vertical_ FOV gives only ~29° horizontal. That narrowness is desirable for most of this piece,
but it means **every FOV number below is vertical and must not be reinterpreted as horizontal.**

On resize, keep **vertical** framing fixed (update aspect only) — no horizontal-FOV compensation.
Clamp aspect to [0.42, 0.62]; outside that (tablet, landscape) show the rotate hint rather than
re-choreographing. Near/far: **near 0.3, far 900**. Near must stay ≥ 0.3 or the distant mountains
z-fight; 3000:1 is fine on a 24-bit depth buffer, but if the mountains flicker on a 16-bit buffer,
move them to a second render pass with its own camera rather than lowering `far`.

### 7.7 Camera spec table

`pos` = position, `tgt` = lookAt target. "live" = captured from the running transform at tap time.

| #   | Scene                    | pos start                     | pos end            | tgt start                 | tgt end            | FOV     | dur (s)       | easing                                              | path          |
| --- | ------------------------ | ----------------------------- | ------------------ | ------------------------- | ------------------ | ------- | ------------- | --------------------------------------------------- | ------------- |
| 00  | The Beginning            | (0, 4.2, 30)                  | (0, 1.80, 15)      | (0, 2.4, 6)               | (0, 1.55, 2)       | 58 → 62 | **4.5**       | `easeInOutSine`                                     | lerp          |
| 01  | The Journey So Far       | (0, 1.80, 15)                 | (7.0, 1.55, −22)   | (0, 1.55, 2)              | (4.0, 1.40, −33)   | 62 → 68 | **3.0**       | `easeInOutCubic`                                    | curve         |
| 02  | Through Every Season     | (7.0, 1.55, −22)              | (0.6, 2.10, −58)   | (4.0, 1.40, −33)          | (0.0, 1.00, −72)   | 68 → 60 | **3.0**       | `easeOutCubic`                                      | curve         |
| 03  | Look How Far You've Come | (0.6, 2.10, −58)              | (−3.2, 11.40, −99) | (0.0, 1.00, −72)          | (3.2, 1.30, −68)   | 60 → 56 | **3.2**       | pos `easeInOutSine` / tgt `easeInOutQuad`           | curve         |
| 04  | Little Victories         | (−3.2, 11.40, −99)            | (−1.0, 9.20, −124) | (3.2, 1.30, −68)          | (1.0, 3.00, −190)  | 56 → 50 | **3.4**       | `easeInOutSine`                                     | lerp          |
| 05  | Someone Sees Your Efforts| (−1.0, 9.20, −124)            | (0.0, 1.70, −171)  | (1.0, 3.00, −190)         | (0.0, 2.20, −186)  | 50 → 68 | **3.0**       | `easeInOutCubic`                                    | curve         |
| 06  | Christmas Has Arrived    | (0.0, 1.70, −171)             | orbit θ = 172°     | (0.0, 2.20, −186)         | (0, 6.0, −200)     | 68 → 62 | **2.6** entry | `easeOutCubic`                                      | curve → orbit |
| 07  | A Wish for Tomorrow      | **live** (≈ −11.5, 4.3, −192) | (−14.0, 7.0, −180) | **live** (≈ 0, 7.0, −200) | (−6.0, 34.0, −215) | 62 → 66 | **3.0**       | `easeInOutSine`                                     | lerp          |
| 08  | A Year of Happiness      | (−14.0, 7.0, −180)            | (46, 78, 26)       | (−6.0, 34.0, −215)        | (−2.0, 3.0, −118)  | 66 → 52 | **5.0**       | pos `easeInOutQuint` / tgt `easeInOutCubic` (3.2 s) | curve         |

> **Note on durations.** Scenes 00 (4.5 s) and 08 (5.0 s) exceed the brief's suggested 1.5–3 s
> window. Both are deliberate and both are _not_ tap transitions: 00 is the automatic entrance, and
> 08 is the finale whose last 1.8 s is a near-still settle. The eight tap-triggered transitions run
> 2.6–3.4 s, inside the brief's intent. **[D]**

### 7.8 Idle / ambient motion

Additive offsets on top of the settled end transform. Format: axis ± amplitude (m) @ period (s).

| #   | position offset               | target offset                | fov       | special                                      |
| --- | ----------------------------- | ---------------------------- | --------- | -------------------------------------------- |
| 00  | y ±0.07 @ 7.5, x ±0.05 @ 11.0 | y ±0.04 @ 9.0                | ±0.3 @ 14 | —                                            |
| 01  | x ±0.09 @ 9.0, y ±0.06 @ 6.5  | x ±0.10 @ 12                 | —         | gentle "walking" feel                        |
| 02  | y ±0.05 @ 10.0                | x ±0.12 @ 13.0, y ±0.05 @ 8  | —         | gaze drifts over the ice                     |
| 03  | y ±0.08 @ 11.0                | x ±0.25 @ 14.0               | —         | widest drift of the piece                    |
| 04  | y ±0.06 @ 12.0, x ±0.07 @ 15  | x ±0.30 @ 17.0               | ±0.4 @ 19 | slow, "letting go"                           |
| 05  | x ±0.10 @ 8.0, y ±0.05 @ 6.0  | x ±0.08 @ 9                  | —         | street-level sway                            |
| 06  | y ±0.12 @ 9.0 (bob)           | y ±0.10 @ 11                 | —         | **continuous orbit, 2.2°/s**                 |
| 07  | y ±0.10 @ 12.0                | x ±0.60 @ 16.0, y ±0.30 @ 13 | ±0.5 @ 18 | fireworks every 3.5–5.5 s                    |
| 08  | y ±0.25 @ 18.0                | —                            | ±0.3 @ 22 | **world-Y drift 0.35°/s about (0, 0, −100)** |

Ambient weight ramps 0 → 1 over **0.8 s** after a transition completes, so the camera visibly
_settles_ instead of snapping into a wobble, and 1 → 0 over **0.25 s** when a transition starts.

### 7.9 Path segments — control points

Straight lerps: **00, 04, 07**. Each is short or rotation-dominant; a curve would add nothing.

Curve segments use `CatmullRomCurve3` (`tension: 0.5`) sampled with **`getPointAt`** for
arc-length-uniform motion. This matters: `getPoint` gives non-uniform speed and makes the camera
visibly surge.

```
S01: [( 0.0,1.80, 15), ( 1.2,1.72,  4), ( 4.5,1.60, -8), ( 7.2,1.55,-17), ( 7.0,1.55,-22)]
S02: [( 7.0,1.55,-22), ( 5.5,1.60,-32), (-2.5,1.58,-42), (-4.0,1.70,-50), ( 0.6,2.10,-58)]
S03: [( 0.6,2.10,-58), ( 0.2,2.60,-68), ( 0.0,2.75,-78), (-1.4,5.20,-87), (-2.8,9.00,-95), (-3.2,11.40,-99)]
S05: [(-1.0,9.20,-124),( 0.5,7.40,-134),( 2.0,4.20,-144),( 0.8,2.00,-154),( 0.0,1.75,-163),( 0.0,1.70,-171)]
S06: [( 0.0,1.70,-171),(-3.5,1.90,-180),(-9.0,2.40,-189),(-13.0,3.00,-195.5)] → orbit entry @ θ=172°
S08: [(-14.0,7.0,-180),(-4.0,20.0,-170),( 6.0,34.0,-132),(22.0,56.0,-78),(38.0,70.0,-18),(46.0,78.0,26)]
```

### 7.10 Scene 06 — orbital spec

- Orbit centre **(0, 5.0, −200)** — mid-height of the tree, **not its base**. Orbiting about the base
  makes the tree look like it is falling over.
- Radius **13.5 m**; height `y = 3.0 → 4.6` (slow rise over the orbit). The start height is the
  approach curve's final y, not an independent value.
- Angle CCW from +X in the XZ plane: entry at **θ = 160.9°**, idle sweeps at **2.2°/s** (164 s per
  revolution). The entry angle is **derived**, not chosen: it is `atan2(4.5, −13.0)` for the approach
  curve's final point relative to the orbit centre. An earlier draft of this document asserted 170.4°
  and the config carried 172°; both were arithmetic errors, and a wrong entry angle shows up as a
  visible tick at the hand-off. A test now locks these numbers to the curve endpoint.
- lookAt drifts **(0, 6.0, −200) → (0, 7.5, −200)** over the first 10 s of idle, then holds — the
  gaze climbs the tree toward the star.
- Entry blend: the approach curve ends at (−13.0, 3.0, −195.5), which is **13.76 m** from the centre
  at **θ = 160.9°** — so the authored orbit radius of 13.5 m leaves a 0.26 m gap at the hand-off. **Crossfade the last 0.4 s of the entry tween into the analytic orbit** with a cubic
  blend rather than hard-switching, or the tangent discontinuity shows as a visible tick.
- If the user never taps, the orbit runs indefinitely. Keep the angle unwrapped as a float and only
  `mod 360` for display, so it wraps cleanly.

### 7.11 Scene 08 — the rise

Vertical travel **7 → 78 m** (71 m) and horizontal **(−14, −180) → (46, 26)** (214 m) in 5.0 s →
mean **45 m/s**. That sounds alarming but is not: by second 2 the camera is already 35 m up, so the
_angular_ optical flow of nearby geometry is small, and `easeInOutQuint` puts peak speed in the
middle, where everything is far away. The target tween finishes at **t = 3.2 s**, so the final 1.8 s
is a pure, slowing, almost-still drift into the closing composition — which is where the emotion is.

### 7.12 Clipping and collision risks — flagged, with fixes

1. **Scene 03 on the bridge.** Deck y = 1.2, railing top 2.3, camera eye 2.40–2.55 → only
   0.1–0.25 m clearance; a railing post would clip the near plane. **Fix (already applied to the
   control points above): mid points raised to y = 2.60 and 2.75**, and the bridge top rail is
   1.05 m above the deck, not 1.2.
2. **Scene 03 ridge slope.** The curve at z = −87 is y = 5.2 against a terrain ramp of ≈ 4.3 →
   0.9 m clearance, thin, and Catmull-Rom overshoot between control points can dip further.
   **Fix: a dev assertion sampling the camera curve at 200 points, erroring if
   `camY − terrainHeight(x,z) < 1.2 m`.** Cheap, and it catches every future re-authoring mistake.
3. **Scene 05 descent.** The curve passes (2.0, 4.2, −144); hills start at |x| > 28, so clear. The
   village gate arch at z = −152 is 5.5 m tall and the curve is at y ≈ 2.1 there, so the camera
   passes _under_ the arch — intentional and good, but the arch needs ≥ 4.5 m clear height and the
   camera must be within |x| < 1.5 at z = −152 (it is, x ≈ 0.8). Keep the assertion.
4. **Scene 06 orbit.** Radius 13.5 m vs tree base radius 4.5 m and presents out to 6 m → 7.5 m
   clearance, safe. But square lanterns sit at radius 15 m, so the orbit passes _inside_ them and
   they sweep through the near foreground. Visually lovely parallax, but **no lantern may be placed
   at radius 12.5–14.5 m on the arc θ ∈ [100°, 180°]**.
5. **Scene 08 first second.** The original second control point (−6, 16, −168) sat at y ≈ 10 near
   z ≈ −176, where west-side cottage ridges reach 9.5 m. **Fixed above** by moving it to
   (−4.0, 20.0, −170).
6. **Scene 07 upward look.** Target (−6, 34, −215) from (−14, 7, −180) → elevation
   **atan(27 / 38.5) = 35°**, comfortably away from vertical, so `lookAt` with up = (0,1,0) stays
   stable and no roll artefact appears. **Never push final elevation past 70°** or `lookAt` becomes
   degenerate and snap-rolls.

### 7.13 Comfort constraints for a phone held ~30 cm from the face

These are budgets the director asserts against in dev.

- **Angular velocity ≤ 35°/s sustained, ≤ 55°/s instantaneous.** The offenders are Scene 03 (look
  back) and Scene 04 (look forward again). A full 180° reversal in Scene 03 would peak around
  **63°/s — over budget**. **Mitigation, already in the table: Scene 03's end target is
  (3.2, 1.30, −68), a three-quarter over-the-shoulder look, not a full reversal.** That is both more
  comfortable _and_ better composition — you see the bridge _and_ a sliver of forest, rather than a
  receding corridor. Peak drops to ≈ 52°/s. Scene 04 then reverses ≈ 112° over 3.4 s → peak ≈ 49°/s.
- **Scene 04 is the single most comfort-critical transition in the piece and must be play-tested on
  a real phone before anything else is polished.** If it reads badly, **extend to 4.0 s** (peak
  ≈ 42°/s) rather than shortening the arc — the arc _is_ the meaning of the scene.
- **Zero roll, ever.** `camera.up` is hard-locked to (0,1,0) and re-set every frame before `lookAt`.
  The director never writes `camera.rotation.z`. No camera shake, no handheld noise with a roll
  channel.
- **Max dolly near geometry: 4 m/s lateral, 8 m/s forward when anything is within 6 m.** Scene 01
  covers 39 m in 3.0 s ≈ 13 m/s through dense forest — too fast for near-field parallax comfort.
  **Mitigation: keep the 3.0 s duration but widen the tree-free corridor along the path to ±5.5 m**,
  so nothing is closer than ~4 m to the lens. Dense trees stay at 6–25 m, where they read as depth
  rather than whip-pan clutter. Add 2–3 deliberate foreground trunks at 2.5 m, placed **off to the
  sides and past the midpoint** so they sweep out of frame instead of across it.
- **FOV rate ≤ 8°/s.** Scene 05's 50 → 68 over 3.0 s = 6°/s _while_ dollying forward 48 m is a
  genuine dolly-zoom and will read as a push. Intended ("arrival"), but it is the second nausea
  risk. **Fallback if it tests badly: 50 → 62, moving the remaining widening into the first 1.5 s of
  Scene 05's idle at 2°/s, which is imperceptible.**
- **No motion blur, no depth of field, no chromatic aberration.** All three are fill-rate disasters
  here and none is needed for this look.

---

## 8. Art, asset, and lighting specification

### 8.1 Material policy — the single biggest mobile decision **[D]**

- **`MeshLambertMaterial` is the default for all opaque world geometry.** With 3 lights, flat
  shading, vertex colours, and no textures anywhere, the stylized result is visually
  indistinguishable from `MeshStandardMaterial` here — there is no metal, no visible roughness
  variation, no IBL. Lambert's fragment shader is roughly half the cost (no GGX, no roughness/
  metalness sampling). This design is **fragment-bound** on mobile, so this is the right trade.
  **[M — the actual Lambert-vs-Standard delta at 3 lights must be measured; it may be smaller than
  expected.]**
- **`MeshStandardMaterial` only twice:** the frozen river ice (needs a specular to read as ice) and
  the terrain snow (a faint sheen sells snow).
- **`MeshBasicMaterial` for everything emissive** — window panes, lantern glass, tree lights, the
  star core, fireworks, snow particles — with `fog: true` (so distant lights still recede) and
  **`toneMapped: false`** so they punch past 1.0 and read as glowing under ACES tone mapping. This
  is the cheapest bloom-like win available and costs nothing.
- Flat-shaded look via `flatShading: true` on non-indexed geometry. Colour comes from a vertex
  `color` attribute plus `vertexColors: true`. **No textures anywhere in the project** — which also
  means zero texture downloads and zero texture memory, a large mobile win, and it is what makes the
  §15.3 payload forecast hold.

### 8.2 Procedural asset recipes

| Object              | Construction                                                                                                                                                                                                                                                             | Tris       | Material                                                                                                    | Instanced       | Draws    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------- | --------------- | -------- |
| Terrain (near)      | `PlaneGeometry(64,200,32,100)` displaced by a hand-authored height fn (ridge ramp, river cut, village flat) + 2 octaves of value noise; vertex colour = snow→shadow by slope, darkened near placements (baked AO), brightened along the path curve                       | 6,400      | Standard, rough 0.95                                                                                        | no              | 1        |
| Terrain (apron)     | `PlaneGeometry(200,420,24,36)`, same height fn, rolls up at the edges to close the horizon                                                                                                                                                                               | 1,728      | Lambert                                                                                                     | no              | 1        |
| Snowy path          | ribbon from the path curve, 160 segs × 4 verts, 3.5 m wide, +0.04 m above terrain, 0.35 m darker edge band                                                                                                                                                               | 640        | Lambert, `polygonOffset` to kill z-fighting                                                                 | no              | 1        |
| Pine, standard 9 m  | 3 stacked `ConeGeometry(r,h,6,1,true)` + 5-seg trunk cylinder, merged                                                                                                                                                                                                    | 28         | Lambert flat, vertex colours (pine → lighter tip, snow cap ring)                                            | ×420            | 6 chunks |
| Pine, hero 12.5 m   | 4 cones, 7 radial segs, per-instance Y rotation + 0.85–1.2 scale                                                                                                                                                                                                         | 40         | same                                                                                                        | ×260            | 6        |
| Pine, thin 6.5 m    | 2 cones, 5 radial segs                                                                                                                                                                                                                                                   | 24         | same                                                                                                        | ×180            | 6        |
| Far forest wall     | `ConeGeometry(r,h,4,1,true)`, colour pre-blended toward scene fog                                                                                                                                                                                                        | 12         | Lambert                                                                                                     | ×300            | 1        |
| Wooden lantern      | post cylinder + head box + 4-seg roof cone + arm box, merged                                                                                                                                                                                                             | 58         | Lambert, bronze→dark vertex colours                                                                         | ×32             | 1        |
| Lantern glass       | `BoxGeometry(0.22,0.26,0.22)`                                                                                                                                                                                                                                            | 12         | **Basic**, `toneMapped:false`, per-instance colour animated `#243B54 → #E8C580` for sequential illumination | ×32             | 1        |
| Wooden bridge       | 18 deck planks + 2 railings (6 posts + 2 rails each) + 2 arch trusses, merged                                                                                                                                                                                            | ~500       | Lambert, bronze with dark crevices                                                                          | no              | 1        |
| Frozen river        | `PlaneGeometry(120,16,24,4)` at y = −2.2 + 30 instanced crack boxes                                                                                                                                                                                                      | ~430       | Standard rough 0.12, `onBeforeCompile` adding a cheap anisotropic streak — **no envMap, no textures**       | cracks ×30      | 2        |
| Ice shimmer         | 1 additive plane, procedural moving sparkle in the fragment shader                                                                                                                                                                                                       | 2          | Basic additive, `depthWrite:false`                                                                          | no              | 1        |
| Hills               | 3 × `IcosahedronGeometry(r,1)` flattened 0.35 Y, vertex-jittered, merged                                                                                                                                                                                                 | 240        | Lambert                                                                                                     | no              | 1        |
| Distant mountains   | 7 × `ConeGeometry(r,h,5)`, apex-jittered, merged; vertex colours authored as an atmospheric gradient                                                                                                                                                                     | 105        | **Basic, `fog:false`** — they _are_ the haze, so fogging them double-counts                                 | no              | 1        |
| Cottage ×3 variants | body box + gable roof + roof snow cap + chimney + door + 4 window frames + porch, merged per variant; variants differ in footprint, roof pitch, and trim colour (snow / bronze / berry)                                                                                  | ~110 ea    | Lambert flat                                                                                                | 11 + 7 + 4      | 3        |
| Glowing window      | `PlaneGeometry(0.7,0.9)` inset 0.02 m into the wall                                                                                                                                                                                                                      | 2          | **Basic**, `toneMapped:false`, per-instance colour for the illuminate sequence                              | ×70             | 1        |
| Window glow card    | `PlaneGeometry(1.9,2.3)` coplanar, 0.03 m out; `pow(1−r, 2.5)` radial falloff                                                                                                                                                                                            | 2          | Basic additive, `depthWrite:false`, **`depthTest:true`**                                                    | ×70             | 1        |
| Chimney smoke       | 8 chimneys × 6 puffs, `IcosahedronGeometry(0.25,0)`; 48 matrices updated per frame on the CPU (free)                                                                                                                                                                     | 960        | Basic, opacity 0.16, `depthWrite:false`                                                                     | ×48             | 1        |
| Snowman ×3          | 3 icospheres + carrot cone + 2 twig cylinders + hat, merged                                                                                                                                                                                                              | ~876 total | Lambert                                                                                                     | merged (only 3) | 1        |
| Present box         | box + 2 ribbon boxes                                                                                                                                                                                                                                                     | 36         | Lambert, per-instance colour from {berry, pine, gold, cream}                                                | ×30             | 1        |
| Big Christmas tree  | 7 stacked 10-seg cones + trunk + helical garland `TubeGeometry`, merged                                                                                                                                                                                                  | ~730       | Lambert flat, pine with snow dusting on each tier's upper ring                                              | no              | 1        |
| Tree lights         | 120 small icospheres on the garland curve                                                                                                                                                                                                                                | 2,400      | Basic, `toneMapped:false`, per-instance colour {gold, cream, berry}, shader-side twinkle                    | ×120            | 1        |
| Tree light glows    | 120 quads billboarded **in the vertex shader** (no CPU work)                                                                                                                                                                                                             | 240        | Basic additive, `depthWrite:false`                                                                          | ×120            | 1        |
| Tree star           | `OctahedronGeometry(0.9,0)` core + 6 tapered ray boxes                                                                                                                                                                                                                   | 80         | Basic cream, `toneMapped:false`                                                                             | no              | 1        |
| Star glow + streaks | one 7 m additive radial quad + 4 anamorphic streak quads                                                                                                                                                                                                                 | 10         | Basic additive                                                                                              | no              | 2        |
| Contact shadows     | one flat quad per tree / cottage / snowman / lantern, radial-gradient alpha                                                                                                                                                                                              | 1,900      | Basic **multiply**, `depthWrite:false`                                                                      | ×950            | 1        |
| Snowfall, near      | `Points`, 1,400 verts, **all motion in the vertex shader** from `uTime`; wraps in a 60×30×60 box that follows the camera (grid-snapped); soft circle via alpha test so no sorting is needed                                                                              | 0          | custom `ShaderMaterial`                                                                                     | n/a             | 1        |
| Snowfall, far       | `Points`, 2,500 verts, larger box, slower, 3 px cap                                                                                                                                                                                                                      | 0          | same                                                                                                        | n/a             | 1        |
| Golden motes        | `Points`, 600 verts, upward curl approximated in the vertex shader; enabled only in Scenes 05–08                                                                                                                                                                         | 0          | additive `ShaderMaterial`                                                                                   | n/a             | 1        |
| Fireworks           | **one** geometry of 6 bursts × 90 points with per-point `(burstIndex, dir, seed)`; a `uniform vec4 uBursts[6]` carries `(origin.xyz, startTime)`; the vertex shader evaluates ballistic `p = origin + dir*v0*t − 0.5*g*t²`. **Launching a burst = writing one uniform.** | 0          | additive `ShaderMaterial`, `depthWrite:false`                                                               | pooled          | 1        |
| Firework flashes    | 6 pooled additive quads                                                                                                                                                                                                                                                  | 12         | Basic additive                                                                                              | yes             | 1        |
| Sky                 | `SphereGeometry(600,32,16)`, `BackSide`; fragment shader = 3-stop vertical gradient + hash-based procedural starfield with per-scene intensity; `fog:false`, `depthWrite:false`, `renderOrder:-1`                                                                        | 1,024      | custom `ShaderMaterial`                                                                                     | no              | 1        |
| Misc props          | street fences, 3 stalls, 4 barrels, 6 wreaths, village gate arch, bandstand, skating pond                                                                                                                                                                                | ~3,000     | Lambert, merged by type                                                                                     | partly          | 5        |
| **V2 Characters**   |                                                                                                                                                                                                                                                                          |            |                                                                                                             |                 |          |
| Santa Claus         | body capsule + coat box + arms + legs + boots + belt + hat cone + beard (merged); idle breathing via vertex offset; wave via arm bone transform                                                                                                                           | ~220       | Lambert flat, vertex colours (`christmasCrimson` coat, `snow` trim/beard)                                   | no              | 1        |
| Reindeer            | torso ellipsoid + 4 leg cylinders + head + antlers (branching cones) + optional scarf/harness, merged; skeletal rig for walk/trot/gallop cycles                                                                                                                           | ~180       | Lambert flat, vertex colours (brown body, `snow` antler tips)                                               | ×4 (High)       | 1        |
| Santa's Sleigh      | sleigh body (curved box) + gold runners (tapered boxes) + seat + presents + gift sack, merged                                                                                                                                                                             | ~160       | Lambert flat, vertex colours (`christmasCrimson` body, `ornamentGold` runners/trim)                         | no              | 1        |
| Reindeer footprints | 24 instanced flat quads with hoof-print alpha, 0.02 m above terrain along path z ≈ −10 to −35                                                                                                                                                                            | 48         | Basic, opacity 0.3, `depthWrite:false`                                                                      | ×24             | 1        |
| Christmas sign      | post cylinder + sign board + 2 ribbon boxes, merged                                                                                                                                                                                                                       | ~40        | Lambert flat                                                                                                | no              | 1        |
| **V2 Effects**      |                                                                                                                                                                                                                                                                          |            |                                                                                                             |                 |          |
| Aurora ribbons      | 3 ribbon `PlaneGeometry` strips, vertex-shader-driven wave; colour from `softLavender`/`auroraTeal`; Scenes 04–08                                                                                                                                                         | 180        | custom `ShaderMaterial`, additive, `depthWrite:false`                                                        | no              | 1        |
| Sleigh trail        | `Points`, 400 verts, golden particle trail behind sleigh; Scenes 07–08                                                                                                                                                                                                    | 0          | additive `ShaderMaterial`                                                                                   | n/a             | 1        |
| Magic ribbon (tree) | `TubeGeometry` helix around tree, animated golden glow; Scene 06                                                                                                                                                                                                          | ~120       | Basic, `toneMapped:false`, additive glow                                                                     | no              | 1        |
| Ornament sparkles   | `Points`, 60 verts on ornament positions; Scene 06                                                                                                                                                                                                                        | 0          | additive `ShaderMaterial`                                                                                   | n/a             | 1        |
| Star particles      | `Points`, 200 verts, star-shaped via alpha test; Scenes 03–08                                                                                                                                                                                                             | 0          | additive `ShaderMaterial`                                                                                   | n/a             | 1        |

### 8.3 Budget — and which numbers are honest

|                                        | Reliable arithmetic                                  | Must be measured **[M]**                  |
| -------------------------------------- | ---------------------------------------------------- | ----------------------------------------- |
| Triangles                              | **≈ 56,800** — derived from primitive segment counts (V2: +~1,400 for characters, effects, props) | —                                         |
| Draw calls                             | **≈ 62** (V2: +~8 for characters, effects)           | will grow if instance chunking is retuned |
| Shader programs                        | 14                                                   | —                                         |
| Points                                 | 5,700 (V2: +660 for sleigh trail, ornament sparkles, star particles) | —                                         |
| Blended/additive fill cost             | —                                                    | **this is the real budget**               |
| Sky shader full-screen fragment cost   | —                                                    | **[M]**                                   |
| Lambert vs Standard delta at 3 lights  | —                                                    | **[M]**                                   |
| Startup geometry build + matrix upload | guess 150–400 ms blocking JS                         | **[M]**                                   |
| Shader link time on first render       | guess 10–120 ms × 14 programs                        | **[M]**                                   |

**55k triangles is a non-issue** — a 2018 mid-range Android pushes millions. 54 draw calls is
comfortable (the practical driver ceiling is ~150). **The entire performance story of this project is
fill rate and blended overdraw**, which is exactly why the numbers that cannot be computed on paper
are the ones that matter, and why Phase 0 measures before Phase 3 builds.

### 8.4 Making the swappable boundary real rather than aspirational **[D]**

Beyond the `WorldObjectProps` interface in §22.1, five rules (V2 extends these to characters):

1. Every object lives at `world/objects/<Name>/index.tsx` containing **only** a re-export:
   `export { default } from './Procedural'`. Swapping to a GLB is a one-line change in one file.
   **V2: characters follow the same pattern at `world/characters/<Name>/index.tsx`.**
2. `world/registry.ts` maps a name union → component. Scenes and the camera import **from the
   registry only**. ESLint forbids `src/config/**` and `src/camera/**` from importing
   `world/objects/**` or `world/characters/**` directly.
3. All transforms come from `config/world.ts` as pure `Placement[]` data (no `three` import), so a
   GLB inherits byte-identical placement.
4. **The GLB contract:** origin at base centre, +Z forward, 1 unit = 1 m. Asserted at load via
   `onReady(bounds)` — dev warns if `bounds.min.y` is more than 0.05 off zero or the height is
   outside the expected range for that object type.
5. `lit` (0..1) is the universal illumination channel. A procedural object maps it to per-instance
   colour; a GLB maps it to `emissiveIntensity`. Neither the scene config nor the event system knows
   which is mounted.

### 8.5 Lighting — three lights total **[D]**

1. **`HemisphereLight`** — sky/ground colours per scene. The workhorse: gives snow a believable
   up-lit fill for free, and is cheaper than `AmbientLight` plus a separate fill.
2. **`DirectionalLight`** — "the moon", later "warm village spill". Intensity 0.42–0.72,
   `castShadow: false`. **Its position is per-scene and animated**, and this is the main cinematic
   lever: always placed three-quarters behind-and-above the view direction so snow and roof caps get
   a rim, swinging from cool-blue-left (Scenes 00–03) to warm-front (Scenes 04–08).
3. **One `PointLight`** at (0, 6, −200), `distance: 48`, `decay: 2`, colour `#E8C580`, intensity
   ramped **0 → 2.6** across Scenes 04 → 08. The only local light in the world, and the emotional
   payoff: the village physically warms the snow and cottage walls around it.

No `AmbientLight` (the hemisphere covers it). No `SpotLight`. **No per-lantern or per-window
lights** — that would be 100+ lights and is simply not viable; §8.7 is how they glow instead.

**Critical:** the `PointLight` exists from frame 0 with `intensity: 0` rather than being mounted at
Scene 04. Changing the light _count_ mid-experience re-links every lit material and would stall at a
tap. **[D]**

Conditional 4th light: a very low-intensity second `DirectionalLight` from the opposite side as a
cold kicker for Scenes 00–03 — add only if the snow reads muddy, at the cost of one extra lighting
iteration per fragment.

### 8.6 Shadows — none real, and what replaces them **[D]**

`renderer.shadowMap.enabled = false`. Three substitutes, in order of value:

1. **Baked vertex AO in the terrain colours.** At generation time, darken each terrain vertex by
   proximity to placements (trees, cottages, bridge) and by the river channel's concavity, written
   into the vertex colour. Free at runtime, and it is what makes the forest floor read as a forest
   floor.
2. **Contact-shadow decals** — 950 instanced flat quads, procedural radial-gradient alpha, multiply
   blending, `depthWrite: false`, 0.02 m above the terrain under every object. **This is the single
   highest visual-quality-per-cost item in the whole design**: it is what prevents the "everything
   is floating" look that kills unshadowed low-poly scenes. One draw call, 1,900 tris.
3. **Hand-painted vertex darkening** on the objects themselves — under roof eaves, inside the bridge
   trusses, the lower third of tree cones.

**Recommendation: do not ship a real shadow map.** A single 512² directional map confined to a 30 m
box would add a depth pass over ~30k tris plus a PCF lookup in every lit fragment — guess
**15–25% frame cost [M]**. It would improve the path corridor in Scenes 01–05 and add nothing in
06–08. The contact decals get ~80% of the read for ~5% of the cost. Keep it behind an
`ENABLE_SHADOWS` flag, default off.

### 8.7 How things glow without bloom

A three-layer stack per emitter, no post-processing:

1. **A clipped-bright core.** `MeshBasicMaterial` at or above the brightest palette tone,
   **`toneMapped: false`**. Under ACES at exposure ~1.1 everything else compresses below 1.0 while
   the emitter sits near white — the eye reads that contrast as emission. The most important and
   cheapest part.
2. **An additive falloff card.** Coplanar (windows) or vertex-shader-billboarded (tree lights,
   lanterns, star), 4–8× the emitter size, `pow(1 − r, 2.5)` radial falloff, additive,
   `depthWrite: false`, **`depthTest: true`**. The depth test is essential — it lets opaque geometry
   reject glow fragments early, so a lantern behind a cottage does not bleed through it.
3. **Hand-faked bounce.** Vertex colours on the geometry _around_ each emitter are warmed at
   generation time: the cottage wall around a window, snow under a lantern, tree tiers near a light
   cluster, the bridge deck under the two bridge lanterns. This is what makes the glow look like it
   is _lighting the world_ rather than being a sticker. Zero runtime cost.

Only the tree star additionally gets 4 thin anamorphic streak quads — one object in the whole world,
which is exactly why it reads as the hero light.

### 8.8 Bloom recommendation **[D]**

**Do not ship `EffectComposer` + `UnrealBloomPass`.** On a mid-range Android at DPR 2 on
1080×2400, a full-resolution bloom chain is ~5 down + 5 up passes plus a composite, and it forces
the whole scene through an offscreen target, losing the driver's cheap default-framebuffer path.
Estimate **3–7 ms per frame [M]** against a 16.6 ms budget — the single most likely cause of
dropping to 30 FPS. It also costs ~40 KB and undermines the `toneMapped: false` punchiness unless
carefully re-ordered.

If, after the glow-card path is built, a human reviewer still judges bloom necessary, the **only**
acceptable form is: render emitters only (via a camera layer mask) into a **1/8-resolution** target,
one 2-tap separable blur, one additive composite, no mips, no threshold pass — budget ~1.0–1.5 ms.
Gate it behind a runtime probe: enable only after the device holds > 55 FPS for 3 s, disable
immediately below 50 FPS for 1 s. **Ship with `ENABLE_BLOOM = false`.** This is the **[O]** item in
§9.2's High tier.

### 8.9 Fog **[D]**

**`THREE.Fog` (linear), not `FogExp2`.** Linear fog gives art-directable per-scene `near`/`far`,
which is load-bearing: Scene 03 _needs_ far = 190 for the look-back to be legible, Scene 01 needs
near = 6 to feel intimate, Scene 08 needs far = 520. Exponential fog cannot express that range with
one parameter.

`fogColor`, `fogNear`, `fogFar` are tween channels driven by `LightingController` reading the **same
timeline progress as the camera**, with the same easing, so fog and camera can never disagree.
Colour interpolation happens in **linear-sRGB**, not gamma space, or the cool→warm transition passes
through a muddy grey.

**Hard invariant: `fogColor === sky.horizon` in every scene.** On a gradient sky any mismatch
produces a visible horizon seam. Asserted in dev across the config array.

### 8.10 Sky **[D]**

One `SphereGeometry(600, 32, 16)` with `BackSide` and a custom shader: a 3-stop vertical gradient
(top / mid / horizon, smoothstepped, plus a tiny ordered dither on output to kill banding — very
visible on cheap AMOLED panels), a hash-based procedural starfield driven by per-scene
`uStarIntensity`, and a faint warm glow lobe over the village direction in Scenes 04–08.
`fog: false`, `depthWrite: false`, `renderOrder: -1`. One draw call, 1,024 tris, zero textures.

Rejected: **drei `<Sky>`** (a Preetham _daylight_ scattering model — wrong look for a night card, and
it runs a scattering integral over a near-full-screen surface); **cubemap skybox** (6 textures to
download and hold, no per-scene animation without 9 sets, banding under compression);
**drei `<Stars>`** (an extra draw call and 1,000+ points for what the sky shader gives free).

### 8.11 Palette gap — three derived tones **[A, needs your eye]**

The brief's nine hexes are a **light / accent / silhouette** palette. Fog and sky-top need three
darks that are not in the list, and mixing the warm tones into the navy just desaturates toward
grey. Three tones are therefore derived, and they are **art-direction guesses that must be approved
on-device**:

```ts
fogCool: "#0E1E30"; // between midnight and winterDeep
fogMid: "#1B3148"; // between winterDeep and winterMuted
fogWarm: "#2A2018"; // warm charcoal; reads warm only against #E8C580 emitters
```

### 8.12 The top five mobile performance risks, with specific mitigations

Against the confirmed reference device (§9.4), 1080×2400, 60 Hz target.

**1. Blended overdraw / fill rate — the dominant risk.**
The design stacks many blended layers: 3,900 snow points, 600 motes, 70 window glow cards, 120 tree
light glows, star glow + streaks, 950 multiply decals, 48 smoke puffs, fireworks, ice shimmer. At
DPR 2 one full-screen pass is already ~5.2 M fragments; every additive quad covering 15% of the
viewport adds ~780 k _blended_ fragments, and blending reads as well as writes. Ten such layers is a
second and third full-screen pass that the triangle count hides from you completely.
_Mitigations:_ clamp DPR to 2 (1.5 on Low — a 44% fragment reduction, nearly invisible at 400+ ppi);
every additive/multiply layer gets `depthWrite: false` **with `depthTest: true`** and renders after
all opaque geometry (`renderOrder`: sky −1, opaque 0, decals 1, glows 2, particles 3) so early-Z
rejects occluded blended fragments for free; a dev assertion summing projected quad areas enforces
**≤ 1.8× viewport of blended coverage per scene**; hard point-size caps (7 px near snow, 3 px far
snow, 5 px motes — uncapped `gl_PointSize` with attenuation is how particle systems silently become
full-screen passes); motes run at **≤ 0.15 density in Scenes 00–03** (the brief asks for subtle
atmospheric particles there, so they are thinned rather than cut, and the mote buffer is allocated
once at full size with only the active count drawn) and at full density only from Scene 04 onward;
smoke disabled whenever the camera is > 60 m from the village.

**2. The Scene 08 aerial frame — the worst frame in the app, and it is the finale.**
At (46, 78, 26) with fog far 520 looking down the whole world, **nothing culls**: all 860 near trees
across 18 instanced meshes, 22 cottages, 950 decals, 70 glow cards, all smoke, all particles. And it
is the emotional payoff, so a stutter here ruins the piece.
_Mitigation — a scene-specific LOD preset, fired as the typed `lodSwap` event at Scene 08 delay 0:_
cross-fade the 18 near-tree instanced meshes out and 4 pre-built merged canopy meshes in (~6,000
tris, 4 draws — individual tree silhouettes are 1–3 px at 80 m altitude, so nothing is lost); hide
all contact decals, all smoke, and all 70 window glow cards, replacing the last with **one** large
additive village-glow quad, which actually reads _better_ from altitude; drop snow to the far system
only. **Pre-warm the aerial preset during Scene 07** — create the meshes and run one 1×1-scissor
render to force program link and buffer upload — so the swap at Scene 08 never pays an allocation or
compile cost. This is precisely why `lodSwap` is a typed event with a delay rather than an
imperative call.

**3. Shader program linking mid-transition.**
Each unique (material × light count × fog × vertexColors × instancing × blending) permutation
triggers a compile+link on **first render of that material** — a guessed **10–120 ms each [M]**. With
14 programs, several (fireworks, the aerial canopy, the orbit-scene glows) would first render
_exactly when the user taps_, producing a ~100 ms freeze at the most emotionally loaded moment.
_Mitigations:_ during loading, add every object to the scene graph visible, call
`renderer.compile(scene, camera)`, **and** render one frame into a 1×1 scissor rect, then restore
visibility — `renderer.compile` alone does not warm programs whose state changes later.
**Never mutate `material.transparent`, `.blending`, `.vertexColors`, `.fog`, `.flatShading`, or
`.toneMapped` at runtime** — each invalidates the program and forces a fresh link; pre-create both
variants and toggle `visible` or swap the material reference instead. This is lint-enforceable by
the same `no-restricted-syntax` mechanism as §21.5. And never change the light _count_ between
scenes (§8.5).

**4. Startup: main-thread geometry build and instance-matrix upload.**
Terrain generation (9,600 verts with a per-vertex AO loop over ~1,000 placements — naively 9.6 M
distance checks), merging variants, and composing ~1,060 instance matrices is a guessed
**150–400 ms of blocking JS [M]**. On a cold load that is a frozen screen and a long-task warning.
_Mitigations:_ build inside the budgeted chunked generator of §22.2 (8 ms/frame, `function*`
yielding) so the loading veil stays animated; **spatially bucket placements into a 10 m grid before
the AO loop** so each terrain vertex checks ~8 neighbours instead of 1,000 — 9.6 M checks become
~80 k; write instance matrices directly into the `InstancedBufferAttribute`'s `Float32Array` in a
tight loop with **one** `needsUpdate` per mesh, never `setMatrixAt` with a fresh `Matrix4` per
instance; use `Float32Array` throughout, never `number[]` converted at the end. **Do not cache to
`localStorage`** — serialising 55k triangles through JSON costs more than regenerating.

**5. Per-frame allocation and GC micro-stutter — most visible exactly where it hurts.**
The camera moves are slow and smooth over 3–5 s, and **slow motion is the least forgiving content
for dropped frames** — fast motion masks a hitch, slow motion exposes it. Sources: `new Vector3()`
inside `useFrame`, `CatmullRomCurve3.getPointAt(u)` _without_ a target vector (it allocates),
`Color.clone()` in lighting interpolation, `.map()` in the smoke update, object spread in event
handling.
_Mitigations:_ the camera director, lighting controller, and every particle system hold
**module-level scratch singletons** and are strictly allocation-free in their frame path — always
pass the optional target (`getPointAt(u, _v3a)`, `lerpColors` into a pre-made `Color`); a dev-only
allocation tripwire patches the `Vector3`/`Color`/`Matrix4` constructors to count calls and warns if
the count rises during a transition frame; **zero React state changes during a transition** (env
event playback mutates instance colour arrays and uniforms directly); text animates via Motion on
`transform`/`opacity` only, with `will-change`, never `top`/`left`; `dt` clamped to 1/20 s so a
hitch produces a brief slowdown rather than a camera teleport.

**Honourable mentions, cheap to get wrong:**

- **`antialias: false` + DPR 2** is both faster and sharper than `antialias: true` + DPR 1.5. MSAA on
  the default framebuffer is a real bandwidth cost for a style of flat-shaded high-contrast
  silhouettes against fog. Measure both **[M]**.
- `powerPreference: 'high-performance'`, `failIfMajorPerformanceCaveat: false`, and detect a
  software/SwiftShader renderer via `WEBGL_debug_renderer_info` → route straight to the 2D fallback.
- `ACESFilmicToneMapping` + `outputColorSpace = SRGBColorSpace`. The tone mapping costs a handful of
  ALU ops per fragment and is what makes `toneMapped: false` emitters pop — worth it.
- Audio first-`play()` decode can hitch 50–150 ms. Call `.load()` during the loading veil so the
  first tap only unmutes and sets volume.

**V2 additional performance risks:**

**6. Character animation cost — CPU-side skeletal updates.**
The reindeer walk/trot/gallop cycles require per-frame bone matrix updates for up to 4 instances.
Each reindeer rig has ~8 bones × 4 matrix multiplications per frame = ~128 matrix ops total.
_Mitigation:_ quality-tier the reindeer count (4 High, 2–4 Balanced, 1–2 Low); use a simple
procedural animation (sine-based leg IK) rather than a full skeletal system where possible;
Santa uses vertex-offset breathing (no skeleton). Freeze animation for off-screen characters.

**7. Aurora ribbon fill cost — full-screen additive strips.**
Three aurora ribbon strips across the sky in Scenes 04–08 are large additive surfaces.
_Mitigation:_ aurora strips render at half resolution via a 1/2-scale render target composited
once; aurora intensity ramps gradually (never full intensity with other large additive surfaces);
quality-tier aurora complexity (3 strips High, 2 Balanced, 1 Low with static gradient fallback).

**8. Scene 08 aerial with departing sleigh — additional draw calls and trail particles.**
The sleigh, Santa, reindeer formation, and 400-point golden trail add to the already-worst frame.
_Mitigation:_ sleigh formation uses one merged mesh at aerial distance; trail particle count
drops to 100 at Scene 08; reindeer become a single merged silhouette mesh (LOD swap with the
existing aerial preset from risk #2).

---

## 9. Mobile performance budgets and quality tiers

### 9.1 Budgets

Every number here is a **target to validate in Phase 0 [M]**, not a verified benchmark.

| Budget                                             | Target        | Hard ceiling     | Notes                                                                             |
| -------------------------------------------------- | ------------- | ---------------- | --------------------------------------------------------------------------------- |
| Initial compressed transfer (to first world frame) | **≤ 900 KB**  | 2 MB **[R]**     | Forecast ≈ 0.65–0.80 MB (§15.3). Zero model downloads is what buys this headroom. |
| JS chunk, gzipped                                  | ≤ 550 KB      | 600 KB (CI gate) | `three` dominates; drei imports are the regression risk                           |
| Fonts on the critical path                         | ≤ 40 KB       | 60 KB            | Lora 400 only                                                                     |
| Audio                                              | ≤ 900 KB      | —                | **Not** on the critical path; fetched after first paint                           |
| Time to Scene 00 visible, good 4G, cold cache      | **≤ 3 s [R]** | 8 s → fallback   | Broken down in §5.2                                                               |
| Time to first paint (the gradient)                 | ≤ 0.5 s       | —                | Inline critical CSS only                                                          |
| L2 critical world build (main thread)              | ≤ 1.0 s       | —                | Scene-00-visible geometry only                                                    |
| L6 deferred build, per frame                       | ≤ 6 ms        | 10 ms            | Frame-budgeted; must not drop below 50 FPS while building                         |
| Sustained FPS, capable device                      | 60 **[R]**    | —                |                                                                                   |
| Sustained FPS, low-tier supported device           | ≥ 30 **[R]**  | —                | 1% low ≥ 24                                                                       |
| Longest main-thread task after boot                | ≤ 50 ms       | 120 ms           | No long tasks during a transition                                                 |
| JS heap, steady state                              | ≤ 120 MB      | 200 MB           | iOS Safari discards contexts well below desktop limits                            |
| GPU memory                                         | ≤ 80 MB       | —                | Few textures; procedural halo atlas is tiny                                       |

Triangle counts, draw calls, and per-system particle counts are specified in §8 and feed directly
into these budgets.

### 9.2 Quality tiers **[R]**

Four tiers. The governing rule from the brief: **do not uniformly reduce quality — preserve the
artistic identity and the emotional storytelling [R]**. Concretely, that means the things that are
_never_ cut are: the continuous camera journey, fog-based atmospheric depth, the cool→warm colour
progression, the warm glow sources, and all nine messages. What _is_ cut is density, resolution, and
secondary motion.

| Feature                  | **High**                 | **Balanced** (default)   | **Low**                                   | **2D fallback**                |
| ------------------------ | ------------------------ | ------------------------ | ----------------------------------------- | ------------------------------ |
| Device pixel ratio       | min(DPR, 2.0)            | min(DPR, 1.5)            | min(DPR, 1.0)                             | n/a                            |
| Camera journey           | full                     | full                     | full                                      | parallax + gradient cross-fade |
| Fog / atmospheric depth  | full                     | full                     | full                                      | CSS gradient haze              |
| Colour progression       | full                     | full                     | full                                      | full                           |
| Snowfall particles       | 2 500                    | 1 400                    | 600                                       | ~40 CSS nodes                  |
| Magical particles        | 900                      | 500                      | 220                                       | ~12 CSS nodes                  |
| Pine tree instances      | full set                 | full set                 | **−35% in the far band only**             | SVG silhouettes                |
| Distant forest           | instanced geometry       | instanced geometry       | **billboard cards**                       | SVG                            |
| Tree sway                | all trees                | near trees only          | **off** (fog hides it)                    | off                            |
| Lantern flicker          | per-lantern noise        | per-lantern noise        | shared single flicker curve               | CSS pulse                      |
| Window glow halos        | per-window billboard     | per-window billboard     | **one merged halo per cottage**           | `box-shadow`                   |
| Chimney smoke            | all cottages             | 3 nearest                | **off**                                   | off                            |
| Blob contact shadows     | yes                      | yes                      | **off**                                   | off                            |
| Ornament specular glints | yes                      | reduced                  | off                                       | off                            |
| Fireworks                | 3 bursts, full particles | 3 bursts, −50% particles | **1 burst + golden sky glow**             | CSS glow                       |
| Shooting star            | yes                      | yes                      | yes (cheap, keep it — it is a story beat) | yes                            |
| Frozen-river sheen       | yes                      | yes                      | flat colour                               | flat                           |
| Selective bloom **[O]**  | optional, high only      | off                      | off                                       | n/a                            |
| Text animation           | full                     | full                     | full                                      | full                           |
| **V2 additions**         |                          |                          |                                           |                                |
| Reindeer count           | 4                        | 2–4                      | 1–2                                       | CSS silhouette                 |
| Santa detail             | full procedural          | full procedural          | simplified (fewer merged parts)           | CSS silhouette                 |
| Sleigh + formation       | full, merged hierarchy   | full                     | simplified single mesh                    | CSS silhouette                 |
| Aurora ribbons           | 3 strips, animated       | 2 strips, animated       | 1 strip, static gradient fallback         | CSS gradient                   |
| Sleigh trail particles   | 400 points               | 200 points               | 100 points                                | off                            |
| Star particles           | 200 points               | 120 points               | 60 points                                 | CSS twinkle dots               |
| Ornament sparkles        | 60 points                | 30 points                | off                                       | off                            |
| Magic ribbon (tree)      | animated tube            | animated tube             | static glow                               | CSS glow ring                  |
| Character animation      | full procedural cycles   | full procedural cycles   | static posed, no locomotion               | static                         |
| Reindeer footprints      | 24 instances             | 16 instances             | 8 instances                               | subtle path marks              |

**Rationale for the specific cuts:** the far band of trees and the distant forest are the cheapest
visual savings because fog already obscures them; tree sway and chimney smoke are secondary motion
the viewer does not consciously register; shadows and specular glints are the most expensive per
pixel of visual return. By contrast, snowfall density is cut only moderately at each step because
snow _is_ the atmosphere — cutting it to zero would read as a different, emptier world.

### 9.3 Tier selection and adaptation **[D]**

- **Initial tier:** chosen from cheap signals only — `navigator.hardwareConcurrency`,
  `navigator.deviceMemory` where available, `devicePixelRatio`, and a renderer-string heuristic.
  Default to **Balanced** when signals are unavailable or ambiguous. No boot benchmark (D12).
- **Adaptation:** `FrameMonitor` keeps a rolling 90-frame median frame time. If the median stays
  above the tier's threshold for 3 consecutive seconds, downgrade one step.
- **Downgrade only, never upgrade** within a session — oscillating quality is far more noticeable
  and unpleasant than a consistently lower tier. **[D]**
- Downgrades never occur mid-transition; they are applied at the next `IDLE`, so a tier change is
  never visible as a hitch during camera movement. **[D]**
- Below Low with sustained sub-24 FPS, the experience does **not** fall back to 2D — switching
  renderers mid-story would be more jarring than a slow-but-complete journey. The 2D fallback is for
  _capability_ failures, not performance. **[D]**

### 9.4 Reference device and what it changes **[D]**

The confirmed test Android is a **Snapdragon 7-series / Dimensity 900-class phone (2023+)** —
Redmi Note 13 Pro, Galaxy A54, Pixel 7a class — alongside a real iPhone. That is a capable GPU, and
it changes three things:

1. **Balanced becomes the realistic ship target, and it can be ambitious.** The §9.2 Balanced column
   is set at densities this class of device should handle with headroom. Phase 0 will confirm.
2. **Low tier is a safety net, not the design centre.** It exists for older phones and for in-app
   webviews, which is where it will actually be exercised.
3. **A risk this introduces [M]:** the reference device is _above_ the likely floor of the real
   audience. QR codes get scanned on whatever phone someone happens to own, including 2019-era
   budget hardware. Testing only on a 2023 mid-ranger will make Balanced look fine while Low goes
   unvalidated. **Mitigation:** in Phase 0 and Phase 8, measure the reference Android with
   **4× CPU throttling and the Low tier forced**, as a stand-in for weaker hardware, and label those
   numbers as a proxy rather than a real-device result.

## 10. Typography and mobile UI specification

### 10.1 Fonts **[R] fonts, [D] loading strategy**

| Role                               | Family             | Weights                       | Why                                                                                                                |
| ---------------------------------- | ------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Story messages                     | **Lora**           | 400, 500, 600 italic optional | Serif with real warmth; full Latin coverage; reads as "letter" rather than "UI". |
| UI chrome (tap hint, replay, mute) | **Inter** or equivalent | 300, 400                 | Clean low-contrast sans that disappears next to Lora.                            |

**Loading strategy [D]** — this directly affects the §5.2 time-to-Scene-00 budget:

- **Self-host, do not use the Google Fonts CDN.** Saves a third-party DNS + TLS handshake on mobile
  data and removes a third-party dependency from the critical path.
- Subset to Latin only, `woff2`. Expected ~20–30 KB per weight **[M]**; budget 4 faces
  ≈ **120 KB** total.
- `<link rel="preload" as="font" crossorigin>` for **Lora 400 only** — the one face Scene 00 needs.
  All others load normally.
- `font-display: swap` with a metric-adjusted fallback (`size-adjust`, `ascent-override`) against a
  local serif, so the swap does not cause a visible reflow of the message.
- Scene 00's message reveal waits on `document.fonts.ready` **with a 1.2 s cap** — if the font is
  slow we show the fallback rather than delaying the story. **[D]**

### 10.2 Responsive type scale

Fluid via `clamp()` against `100dvw`. Target: the longest message (Scene 06, 101 characters) must fit
in at most 5 lines on a 360 px-wide screen without the text block exceeding 42% of viewport height.

| Element                        | Size                               | Line height | Max width     | Notes                                            |
| ------------------------------ | ---------------------------------- | ----------- | ------------- | ------------------------------------------------ |
| Standard message               | `clamp(1.25rem, 5.2vw, 1.75rem)`   | 1.55        | `20ch`–`24ch` | centred, balanced wrapping                       |
| Short message (00, 01, 06, 07) | `clamp(1.5rem, 6.4vw, 2.25rem)`    | 1.45        | `18ch`        |                                                  |
| Finale phase A–C               | `clamp(1.375rem, 5.6vw, 1.875rem)` | 1.5         | `20ch`        | earlier phases may fade to preserve negative space |
| **Finale phase D**             | `clamp(2rem, 8.5vw, 3rem)`         | 1.3         | `16ch`        | weight 600, letter-spacing `0.01em`, golden glow, blur-to-sharp, scale transition |
| Tap hint                       | `clamp(0.75rem, 3.2vw, 0.875rem)`  | 1.4         | —             | opacity 0.45, `letter-spacing: 0.08em`           |

`text-wrap: balance` on messages **[D]** — it meaningfully improves English line breaks; falls
back harmlessly where unsupported.

### 10.3 Text animation constraints **[R]**

- **Never animate per-character.** Long messages (up to 101 characters) would take far too long with
  per-character animation, and staggered character transforms look jittery on mobile.
- **Stagger by phrase or by line.** Phrases are authored in the config as explicit arrays — the
  split is a _content_ decision, not a runtime regex, so the breaks land on meaning:
  `["Some days were filled with laughter,", "while others may have asked a little more of you."]`
- Each phrase animates `opacity`, `translateY` (≤ 14 px), and `filter: blur()` (6 px → 0). **These
  are the only three properties** — all compositor-friendly except blur, which is the one deliberate
  exception and is capped at 6 px and only on ≤ 5 elements at a time **[D] [M]**.
- **One documented exception: `maskWipe`** (used only by Scene 06, one short phrase) animates
  `clip-path: inset(0 100% 0 0)` → `inset(0 0% 0 0)`. `clip-path` is not in the compositor-friendly
  set above, so this is a deliberate carve-out for a cinematic wipe effect. The cost is one repaint
  per frame on a single element roughly 300 px wide, on one scene. **[M — confirm on device; if it
  costs measurable frame time, the fallback is `phraseRise`.]**
- Total reveal for a long message ≤ 1.3 s; the user must never wait on typography.
- Exit: single-block fade + 8 px downward drift, 320 ms, no blur, no stagger — exits should be quick.

### 10.4 Layout

| Requirement               | Implementation                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Canvas fills viewport     | `position: fixed; inset: 0;` canvas; UI in a sibling fixed layer                                                                                                                                                                                       |
| Dynamic viewport height   | `height: 100dvh` with `100vh` fallback; never `vh` alone for the text block                                                                                                                                                                            |
| Address-bar resize        | Canvas resizes via `ResizeObserver` on the container, not `window.resize` — avoids iOS Safari's mid-scroll resize storms                                                                                                                               |
| Safe-area insets          | `padding: env(safe-area-inset-*)` on the UI layer; message block bottom ≥ `calc(env(safe-area-inset-bottom) + 2rem)`                                                                                                                                   |
| Message placement         | Lower third, anchored bottom. Scene configs may override vertical anchor per scene so the text never sits over the focal point (e.g. Scene 06 anchors **low** so it clears the Christmas tree; Scene 08 anchors **centre-low** over empty sky) **[D]** |
| Readability without a box | A `radial-gradient` / `linear-gradient` scrim behind the lower third, from `rgba(8,21,37,0.55)` to transparent, plus `text-shadow: 0 1px 12px rgba(8,21,37,0.8)`. No opaque card **[R]**                                                               |
| Contrast                  | Snow-white text on scrimmed midnight: ≥ 7:1. Finale cream-on-warm: verify ≥ 4.5:1 at implementation **[M]**                                                                                                                                            |
| Progress indicator        | 9 small dots, or a 1 px hairline arc, at ~0.3 opacity, top-centre inside the safe area. Non-interactive **[D]**                                                                                                                                        |

### 10.5 Desktop behaviour **[D]**

Render the experience in a centred portrait frame (aspect 9:19.5, max 480 px wide, full height) on a
`#081525` backdrop with a faint vignette. Keyboard advance is enabled. No bespoke desktop art
direction and no responsive 3D re-framing — explicitly out of scope per the brief.

---

## 11. Audio specification

| Item              | Decision                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine            | Plain `HTMLAudioElement`, one instance **[D]**                                                                                                                                                                                                                                                                                           |
| Track             | One soft Christmas instrumental, seamless loop, 60–120 s                                                                                                                                                                                                                                                                                 |
| Format            | `.m4a`/AAC primary (best iOS Safari support), `.ogg` secondary **[D]**                                                                                                                                                                                                                                                                   |
| Size budget       | ≤ 900 KB at 96 kbps mono **[D]** — not counted in the 2 MB _initial_ budget because it is fetched after first paint                                                                                                                                                                                                                      |
| Default           | `muted = true`, `loop = true`, `preload = "none"`                                                                                                                                                                                                                                                                                        |
| Start             | `.play()` is called inside the **first tap's** event handler (the user gesture), then unmuted only if the user has opted in via the control                                                                                                                                                                                              |
| Mute control      | Bottom-right, inside safe area, ≥ 44×44 px, `stopPropagation`, `aria-label` in English (`"Mute"` / `"Unmute"`), persists choice in `sessionStorage` **[O]**                                                                                                                                                                                                   |
| Crescendo         | Volume ramps 0.45 → 0.7 across Scenes 07–08 via a tween on `audio.volume` **[D]** — satisfies §12 of the brief without extra assets                                                                                                                                                                                                      |
| Failure           | Every audio call wrapped; a rejected `play()` promise is swallowed and the control shows the muted state. Audio never gates a state transition **[R]**                                                                                                                                                                                   |
| Interruption      | Listen for `pause`, `stalled`, `error`; on `visibilitychange` hidden → pause, visible → resume only if the user had it unmuted                                                                                                                                                                                                           |
| Licensing **[R]** | **Confirmed approach:** the audio system is built now and the file is supplied later by you. `public/audio/` ships empty; a missing file is a normal, fully-handled state (the mute control simply stays hidden). Licensing for public web use remains your call — no asset is assumed to exist, and nothing in the build downloads one. |

**Deferred to [O]:** wind bed, bells, particle SFX, separate finale stem (would require Howler or a
small `AudioContext` mixer).

---

## 12. Accessibility, graceful degradation, and the 2D fallback

### 12.1 Capability gate **[D]**

Before creating the canvas, run a synchronous check (budget < 30 ms):

1. `WebGLRenderingContext` present and a context can actually be acquired (not merely the
   constructor existing).
2. `MAX_TEXTURE_SIZE ≥ 2048` and non-software renderer heuristics via
   `WEBGL_debug_renderer_info` where exposed.
3. `navigator.deviceMemory` / `hardwareConcurrency` heuristics for tier selection only — never to
   deny the 3D path outright.
4. A 250 ms micro-benchmark is **not** run at boot (it would eat the time-to-Scene-00 budget).
   Instead, tier **downgrade happens adaptively at runtime** (§9).

Gate failure, a thrown error during world build, an 8 s timeout, or unrecoverable context loss all
route to the 2D fallback.

### 12.2 The 2D fallback experience **[R, mandatory]**

Not a text dump. A deliberately designed 2D Christmas card that preserves the story structure.

| Preserved                     | How                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All 9 messages, verbatim      | Same `scenes.ts` config — **one source of truth**, consumed by both renderers **[D]**                                                                                                                                                                                                                      |
| Automatic Scene 00            | Same lifecycle; no WebGL wait, so it is _faster_                                                                                                                                                                                                                                                           |
| 8 tap-triggered transitions   | Same state machine, reused unchanged **[D]**                                                                                                                                                                                                                                                               |
| Christmas atmosphere          | Layered CSS: a 3-stop sky gradient per scene (interpolating the same palette), inline SVG pine-tree and cottage silhouettes in 3 parallax depths, CSS-animated snowfall (~40 `div`s, `transform` only), glowing window dots with `box-shadow`, a CSS Christmas tree with twinkling lights for Scenes 06–08 |
| Animated message presentation | The **same** Motion overlay component, unchanged **[D]**                                                                                                                                                                                                                                                   |
| Scene-to-scene motion         | Parallax layers slide horizontally + the sky gradient cross-fades, 1.2 s — reads as travel, not as a slide change                                                                                                                                                                                          |
| Final message emphasis        | Identical four-phase automatic reveal                                                                                                                                                                                                                                                                      |
| Replay                        | Identical                                                                                                                                                                                                                                                                                                  |
| **V2 2D representations**     |                                                                                                                                                                                                                                                                                                            |
| Reindeer footprints           | Subtle path marks (CSS dots or SVG hoof shapes) along the forest path in Scenes 01–03                                                                                                                                                                                                                     |
| Reindeer                      | SVG silhouette, positioned near path; static CSS animation (gentle head bob) if motion allowed                                                                                                                                                                                                             |
| Santa Claus                   | SVG silhouette near cottage; static wave pose                                                                                                                                                                                                                                                              |
| Santa's Sleigh                | SVG silhouette in square (Scene 06), departing upward (Scenes 07–08) with CSS transform                                                                                                                                                                                                                   |
| Aurora                        | CSS gradient band across sky in Scenes 04–08, `softLavender` → `auroraTeal` tones                                                                                                                                                                                                                         |
| Decorative stars              | CSS twinkle dots along the path in Scenes 03–08                                                                                                                                                                                                                                                            |

Because the state machine, scene config, and message overlay are shared, the fallback is roughly
**one additional component tree**, not a second application. This is the main architectural reason
for the module boundaries in §18.

### 12.3 Reduced motion **[R, mandatory]**

On `prefers-reduced-motion: reduce`, a distinct variant — **not** a disabling of the experience:

| Layer                                  | Reduced-motion behaviour                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Camera                                 | **No travel.** Each scene snaps to its _end_ pose, with a 450 ms full-screen cross-fade between poses. The composition of every scene is still seen. |
| Camera ambient breathing               | Off entirely                                                                                                                                         |
| Snowfall                               | Reduced to ~15% density and nearly static (very slow drift), or fully static                                                                         |
| Particles                              | Static, no motion                                                                                                                                    |
| Tree sway / wind                       | Off                                                                                                                                                  |
| Sequential lantern/window illumination | Becomes an instant state change, no stagger                                                                                                          |
| Fireworks                              | Replaced with a soft static golden glow                                                                                                              |
| Shooting star                          | Omitted                                                                                                                                              |
| Text                                   | Fade only — no `translateY`, no blur, no stagger                                                                                                     |
| Audio                                  | Unaffected                                                                                                                                           |
| **V2 additions**                       |                                                                                                                                                      |
| Character animations (Santa, reindeer) | Static posed — no walking, waving, or locomotion. Characters visible in resting pose.                                                                |
| Aurora ribbons                         | Static gradient — no wave animation, no movement. Colour tint only.                                                                                 |
| Sleigh takeoff/flight                  | Static or gentle position — sleigh at destination without animated travel; trail omitted.                                                            |
| Ornament sparkles                      | Off                                                                                                                                                  |
| Star particles                         | Static, no motion                                                                                                                                    |
| Magic ribbon (tree)                    | Static glow ring — no animated circling                                                                                                              |
| Celebration fade                       | Instant state change to peaceful                                                                                                                     |

Implemented as a `motionProfile: 'full' | 'reduced'` value threaded through the scene config
consumers, re-evaluated live on media-query change **[D]**.

### 12.4 Other accessibility requirements **[R]**

| Requirement                   | Implementation                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screen reader reads the story | The message overlay is a `<div role="region" aria-live="polite" aria-atomic="true">` containing the real message text in the DOM — **this is why messages are HTML, not 3D text [R]**. The canvas is `aria-hidden`. |
| Advance is discoverable to AT | A visually-hidden but focusable `<button>` with `aria-label="Continue"` that dispatches `ADVANCE`; the full-screen tap layer is `aria-hidden`.                                                                      |
| Touch targets                 | Mute and replay ≥ 44×44 px with ≥ 8 px separation.                                                                                                                                                                  |
| Contrast                      | §10.4.                                                                                                                                                                                                              |
| Keyboard                      | §5.4.                                                                                                                                                                                                               |
| Semantic controls             | Real `<button>` elements for mute and replay, with English `aria-label`s and visible focus rings.                                                                                                                |
| No motion trap                | The experience never moves on its own after a scene settles, so there is no unavoidable animation.                                                                                                                  |
| Failure recovery              | §5.3 / §12.1 — three independent routes to the fallback.                                                                                                                                                            |

**Non-goal [A]:** full WCAG 2.2 AA conformance for a 3D artistic experience is not claimed. The
commitment is the one the brief states: _no user is prevented from reading the card._

---

## 13. Browser compatibility

| Browser                                     | Support level                          | Notes                                                                                                                                                                                       |
| ------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS Safari 16.4+                            | **Full, primary target**               | 16.4 is the baseline for reliable `dvh` and `Intl` behaviour **[A]**                                                                                                                        |
| iOS Safari 15.x–16.3                        | Full 3D, degraded units                | `100vh` fallback; verify safe-area handling on iPhone 11/SE **[M]**                                                                                                                         |
| Android Chrome 110+                         | **Full, primary target**               |                                                                                                                                                                                             |
| Samsung Internet 21+                        | Full, untested                         | **[M]**                                                                                                                                                                                     |
| Firefox Android                             | Full, untested                         | **[M]**                                                                                                                                                                                     |
| Desktop Chrome/Edge/Safari/Firefox (last 2) | Centred portrait frame                 | For testing and incidental desktop visitors                                                                                                                                                 |
| In-app webviews (Facebook, Zalo, Instagram) | **Explicit risk — must be tested [M]** | QR codes are frequently opened from inside messaging apps. These webviews have inconsistent WebGL support and aggressive memory limits. The 2D fallback exists substantially for this case. |
| IE / pre-WebGL                              | 2D fallback                            |                                                                                                                                                                                             |

**Known platform constraints to design around:**

- iOS Safari discards WebGL contexts aggressively under memory pressure — context-loss handling is
  not optional **[R]**.
- iOS Safari ignores `audio.volume` assignment on some versions; the crescendo must degrade silently
  **[M]**.
- Android webview WebGL can report success and then render nothing; a one-frame pixel read-back
  sanity check after the warm-up frame is the cheapest detection **[D]**.

---

## 14. Acceptance criteria

### 14.1 Mandatory — from the brief §18 **[R]**

| #   | Criterion                                                     | How it is verified                                                                                                                    |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | The website opens directly into the experience                | Manual: no button, modal, or gate between URL and world                                                                               |
| A2  | Scene 00 appears automatically with zero interaction          | Manual on a cold cache, airplane-mode-off 4G                                                                                          |
| A3  | `Dear friend, Christmas is here again.` displays automatically                            | Manual + unit test on the scene config                                                                                                |
| A4  | The first tap advances to Scene 01                            | E2E test                                                                                                                              |
| A5  | Exactly 8 valid story-advancing taps reach Scene 08           | E2E test asserting `sceneIndex` after each tap                                                                                        |
| A6  | All 9 English messages preserved exactly                      | **Automated snapshot test comparing `scenes.ts` strings against a frozen fixture, byte for byte** |
| A7  | Every scene has meaningful camera or environmental animation  | Review against the §7 table; no scene may have a null camera delta                                                                    |
| A8  | Messages have synchronised entrance and exit animations       | E2E: assert the outgoing message is removed before the incoming one mounts                                                            |
| A9  | Rapid tapping cannot skip scenes                              | **Automated: dispatch 20 `ADVANCE` events in 200 ms, assert `sceneIndex` advanced by exactly 1**                                      |
| A10 | The user controls progression                                 | No timer anywhere dispatches `ADVANCE`; enforced by a lint rule / code review                                                         |
| A11 | Ambient animation continues between interactions              | Manual + frame-delta assertion while `IDLE`                                                                                           |
| A12 | The finale reveals automatically in four phases inside Scene 08 | E2E with fake timers                                                                                                                  |
| A13 | The experience never auto-restarts                            | No transition from `COMPLETED` except `REPLAY`                                                                                        |
| A14 | Replay works correctly                                        | E2E: replay, then re-run A5; assert camera pose and env state match a fresh load                                                      |
| A15 | Usable on iOS Safari and Android Chrome                       | Manual on real devices — **required, not optional**                                                                                   |
| A16 | Reduced-motion preference respected                           | Manual with the OS setting on + automated check that the reduced profile is selected                                                  |
| A17 | Audio is optional and non-blocking                            | E2E with audio fetch blocked; assert all 9 scenes still reachable                                                                     |
| A18 | Devices without reliable WebGL still get the complete story   | E2E with WebGL stubbed to fail; assert all 9 messages reachable in the fallback                                                       |
| A19 | Deployable with no backend                                    | `npm run build` produces a static `dist/` that works from a plain file server                                                         |

### 14.2 Additional engineering criteria **[D]**

| #   | Criterion                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | No React re-render occurs on a per-frame basis — verified with React DevTools profiler during a full playthrough                                                                    |
| B2  | Only `CameraDirector` writes to `camera.position`, `camera.quaternion`, and `camera.fov` — enforced structurally (§21)                                                              |
| B3  | Unmounting the experience leaves zero live `requestAnimationFrame` loops, timers, or event listeners, and disposes all geometries/materials/textures (verified via `renderer.info`) |
| B4  | `npm run build` emits no TypeScript errors with `strict: true`                                                                                                                      |
| B5  | Initial compressed transfer for first meaningful frame is measured and reported; if it exceeds 2 MB the overage is explicitly justified **[M]**                                     |
| B6  | A performance trace from a real mid-range Android is captured and attached to the Phase 0 and Phase 8 reports **[M]**                                                               |

### 14.3 V2-specific acceptance criteria **[R]**

| #    | Criterion                                                                                                     | How it is verified                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| V2.1 | Reindeer footprints visible in Scenes 01–03                                                                   | Manual on real device; unit test on scene config events                                            |
| V2.2 | Reindeer first visible in Scene 04, present through Scene 08                                                  | Manual + config assertion: `reindeerAppear` event exists in Scene 04                               |
| V2.3 | Santa Claus first visible in Scene 05, present through Scene 08                                               | Manual + config assertion: `santaAppear` event exists in Scene 05                                  |
| V2.4 | Santa's Sleigh visible from Scene 06; takeoff in Scene 07; departing in Scene 08                               | Manual + config assertion: sleigh events in Scenes 06–08                                           |
| V2.5 | Aurora ribbons visible in Scenes 04–08                                                                        | Manual + config assertion: `auroraIntensity` events in Scenes 04–08                                |
| V2.6 | Scene 08 finale reveals exactly 4 phases automatically with no extra tap                                       | E2E with fake timers; assert `finaleStage` advances 0 → 1 → 2 → 3 → 4                             |
| V2.7 | Phase D (`A truly happy year.`) has the strongest visual emphasis (larger, golden, blur-to-sharp)               | Manual review on real device                                                                       |
| V2.8 | All characters respect quality tiers (reindeer count varies by tier)                                           | Unit test on quality config; manual verification at each tier                                      |
| V2.9 | Characters have lightweight 2D fallback representations                                                        | E2E with WebGL stubbed to fail; assert SVG silhouettes rendered                                    |
| V2.10| Characters have reduced-motion variants (static poses)                                                         | Manual with `prefers-reduced-motion: reduce`; assert no locomotion animation                       |
| V2.11| `html lang="en"` on the document                                                                              | Automated assertion                                                                                |
| V2.12| All UI strings in English (tap hint, mute, replay, loading, rotate)                                            | Manual review + unit test on UI string constants                                                   |

---
