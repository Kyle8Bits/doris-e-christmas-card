# A Little Journey to Happiness

An interactive cinematic 3D Christmas card for mobile. The viewer scans a printed QR code, the
experience opens straight into a snowy miniature world, and each tap carries them further along a
continuous journey while nine Vietnamese messages are revealed.

Frontend only. No backend, no database, no auth, no API.

## Documents

| Document | Contents |
| --- | --- |
| [docs/SPECS.md](./docs/SPECS.md) | Specification, sections 1-14: creative direction, requirements, the nine-scene storyboard, world and camera spec, art and lighting spec, performance budgets, accessibility, acceptance criteria. |
| [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) | Implementation plan, sections 15-26: stack, architecture, the full scene configuration data model, state machine, animation orchestration, phases, risks, definition of done. |

## Current status

**Phase 0 — mobile feasibility prototype.** Nothing of the real experience is built yet. What runs
today is a throwaway stress scene whose only purpose is to answer, on real hardware, whether the
planned geometry, particle, and blended-layer budget holds at 60 FPS. The plan gates Phase 1 on
those measurements, because getting the budget wrong is far more expensive than measuring first.

## Running it

```bash
npm install
npm run dev          # Vite prints a Network URL; open that on a phone on the same Wi-Fi
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server, bound to all interfaces so a phone can reach it |
| `npm run build` | Typecheck then production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run typecheck` | TypeScript only |
| `npm run test` | Vitest (test suite arrives in Phase 1) |
| `ANALYZE=1 npm run build` | Build plus a bundle treemap at `dist/stats.html` |

### Measuring on a phone

The prototype draws an overlay panel with median FPS and 1% low FPS, plus controls to toggle the
aerial finale frame, switch DPR between 1 / 1.5 / 2, toggle antialiasing, and step the tree and
snowflake counts. Read those numbers on a real device — desktop figures are not evidence, and
emulator figures are misleading.

## Stack

React 19 · TypeScript · Vite · Tailwind v4 · Three.js · React Three Fiber · drei · Motion (DOM only)

Deliberately **not** used, with reasons in `docs/IMPLEMENTATION_PLAN.md` section 16: GSAP, Howler,
any state-management library, any post-processing pass, and any downloaded 3D model — the entire
world is procedural, so it costs zero bytes of asset download.
