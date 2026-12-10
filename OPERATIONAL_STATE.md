# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M6` (All 4 Game Modes, War Sandbox + 65-Model Inspection Bay, Live Cinematic Director, Seeded Replay, Procedural Web Audio, Settings & Accessibility) — **Implemented, Tested & Locally Verified**; committing/pushing for live Pages check before `M7` (Final Release Validation).
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M5` verified live at `101e7a0` / workflow `48448204345`; updating to `M6 FULL-SUITE BUILD`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2 (ANGLE SwiftShader, `1440×900`, `balanced`)**:
  - Sector Te (`verifySectorTe.mjs` M6 regression): `62.23 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `163` draw calls, `294,081` triangles.
  - Pharos (`verifyPharos.mjs` M6 regression): `63.47 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `182` draw calls, `79,503` triangles.
  - Aureal Gate (`verifyAurealGate.mjs`): `62.93 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `103` draw calls, `57,765` triangles.
  - Repeated Multi-Theater & Inspection Bay Cycles: `6x` 3-theater cycle (`g=79/t=34 -> g=79/t=34`), `5x` `pharos` switch (`g=110/t=34 -> g=110/t=34`), `2x` Inspection Bay `012_vortenbray.glb` load/unload/dispose cycle exact `g=82/t=55 -> g=82/t=55`.
- **Capability Limitations**:
  - Remote software rendering (SwiftShader) is valid for functional/visual/comparative testing, NOT Apple Silicon / Brave hardware FPS performance (`NOT TESTED`).
  - `blender` is not installed in the remote VM; verified GLBs from `Starsilk-The-Living-All` are used directly without unnecessary regeneration.
  - `westkitty/starsilk-canon-approval-ledger` returned HTTP 403 (`Resource not accessible by integration`); Theater III presents the Shard God indirectly.
  - Private Starsilk musical archive ZIPs lack public web redistribution clearance (`ASSET_INTAKE.md`); original deterministic procedural Web Audio (`src/audio/soundEngine.ts`) used instead.

## Pinned Dependencies & Donor Revisions
- Runtime/Build: `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.4.6`, `vitest@5.1.2`, `@types/node@22.15.3` (`npm audit`: 0 vulnerabilities).
- Principal Donor: `westkitty/Starsilk-The-Living-All` @ `eff7a04aa94de49079baf92ceade01fbf8cfa2a0`.
- Secondary Donors: `Starsilk_Character_Dossier@a3f6a32d`, `Heliocide_Viewer@77199d62`, `Heliocide_Viewer_dexgpt@c8190b17`, `Drakken_Lineage@3b409166`, `the-sixth-month-orbital-tomb@083ab8b8`, `museum-of-me-vnext@6d558458`, `3js-VFX-platform@674d8523`, `The-Drakken-Terraforming-Laboratory@77bb47b3`, `Starsilk_Command@e848bfdf`, `Palimpsest@db3ad234`, `Planet-Forge@4755edaa`.

## Milestone Status
- **M0 (Environment Lock & Intake)**: `COMPLETE` (`db0b67e`).
- **M1 (Sector Te Vertical Slice)**: `COMPLETE` (`22f3a7c`).
- **M2 & M3 (Sector Te Complete, Fleet/Destruction Hardening & Visual Refinement Pass)**: `COMPLETE` (`23dd41e`).
- **M4 (Pharos — Siege of the Ruby Eclipse & Multi-Theater Lifecycle)**: `COMPLETE` (`1787e43`).
- **M5 (Theater III: Aureal Gate Year 170, Distinct Subsequent Hal'Ven Heliocide & Cosmological Observation)**: `COMPLETE` (`101e7a0`, live Pages workflow `48448204345` + live 3-theater E2E PASSED).
- **M6 (4 Game Modes, War Sandbox + 65-Model Inspection Bay, Live Cinematic Director, Seeded Replay, Procedural Web Audio, Settings & Accessibility)**: `COMPLETE`:
  - **4 Game Modes (`src/sim/simulationEngine.ts`)**: `Historical Reconstruction`, `Tactical Simulation` (seeded alternative deployments), `War Sandbox` (live squadron spawning up to 480 active vessels, environmental severity `[0.25, 2.0]`, non-locking outcomes), and `Cinematic Observatory`, clearly flagging non-canonical states in aftermath & HUD.
  - **Seeded Replay & Live Director (`src/replay/replayController.ts`, `src/camera/cameraDirector.ts`)**: Fixed-step atomic deterministic replay (`exportTape`, `startPlayback`) verified bit-for-bit across commands/spawns (`tests/modesReplayAudioAndBay.test.ts`), paired with non-resetting Live Cinematic Director (`KeyC`, `6.5s` dwell, `5s` manual yield) and deduplicated Live Event Bookmarks.
  - **65-Model DRAXIS Inspection Bay (`src/assets/inspectionBay.ts`)**: Exposes all 65 catalog entries (`1` runtime-packaged, `64` explicitly rejected `CATALOGUED_NOT_PACKAGED` without procedural substitution), sky-elevated turntable anchor, semantic animation clip selector, wireframe toggle, `Hide CONTEXT_*` inspection toggle, and fixed `SkinnedMesh.skeleton.boneTexture` disposal in `src/assets/assetLoader.ts` (`g=82/t=55 -> g=82/t=55`).
  - **Procedural Web Audio & A11y (`src/audio/soundEngine.ts`, `src/ui/hud.ts`)**: Opt-in `AudioContext` strictly gated on user interaction with zero `Math.random()`, Music/SFX/Ambience busses, alert ducking, vacuum sensor-sonification toggle, sensitivity/reduced-motion/high-contrast settings, ARIA landmarks, and `0`-overlap `390×844` mobile drawer (`topbarBottom=169 <= objectiveTop=175`, `drawerWidth=374`).
  - **Verification**: `npm run validate:assets` clean across `72` files; `29/29` Vitest passing (`11.05s`); `verifyM6Suite.mjs` + all 3 theater E2E suites passed (`0` console/HTTP errors).
- **Next Action**: Commit, push, and live-verify **M6** on GitHub Pages, then proceed to **M7 (Final Release v1.0 Packaging, Quality-Tier Benchmarks & Acceptance Sign-Off)**.
