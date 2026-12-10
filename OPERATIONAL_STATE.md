# Operational State — Starsilk: War Across the All

- **Current Release**: `v1.0.0` (**M0–M7 COMPLETE**) — **Implemented, Benchmarked & Release-Verified** on `main` and deploying to GitHub Pages.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M6` verified live at `9f4da27` / workflow `48451997095`; updating to `v1.0 RELEASE`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255). Reproducible cloud setup verified in `.agents/environment.json`.
- **Headless WebGL2 (ANGLE SwiftShader, `1440×900`)**:
  - **Sector Te Quality Tiers (`verifyM7Release.mjs`)**:
    - `low`: `60.53 FPS` smoothed, `p50Ms: 21.61`, `p95Ms: 100`, `183` draws, `295,528` triangles.
    - `balanced`: `60.53 FPS` smoothed, `p50Ms: 21.61`, `p95Ms: 100`, `183` draws, `295,528` triangles.
    - `high`: `362.08 FPS` instantaneous smoothed sample (`p50Ms: 16.8`, `p95Ms: 100`), `198` draws, `295,337` triangles (full Bloom + Lensing postprocessing).
  - **Theater Regression Benchmarks (`balanced`)**:
    - Sector Te (`verifySectorTe.mjs`): `64.93 FPS` smoothed, `p50Ms: 16.7`, `p95Ms: 100`, `162` draws, `294,041` triangles.
    - Pharos (`verifyPharos.mjs`): `67.63 FPS` smoothed, `p50Ms: 33.4`, `p95Ms: 100`, `182` draws, `79,503` triangles.
    - Aureal Gate (`verifyAurealGate.mjs`): `64.42 FPS` smoothed, `p50Ms: 34.71`, `p95Ms: 100`, `103` draws, `57,765` triangles.
  - **Sustained Stress & Lifecycle Stability**: `verifyM7Release.mjs` sustained multi-theater (`sector-te` -> `pharos` -> `aureal-gate`) + `sandbox` spawn + `Replay` + `65-Model Bay` cycle exact `g=81/t=35 -> g=81/t=35`; `verifyM6Suite.mjs` Bay cycle exact `g=82/t=55 -> g=82/t=55`; `6x` 3-theater cycle exact `g=79/t=34 -> g=79/t=34`; `5x` `pharos` switch exact `g=110/t=34 -> g=110/t=34`.
- **Capability Limitations & Blocked Scope**:
  - Remote software rendering (ANGLE SwiftShader) establishes deterministic functional/comparative verification ONLY — Apple Silicon / Brave hardware performance is `NOT TESTED`.
  - `blender` is not installed in the remote VM; verified runtime GLBs from `Starsilk-The-Living-All` are reused directly without unnecessary regeneration.
  - `westkitty/starsilk-canon-approval-ledger` returned HTTP 403 (`BLOCKED`); Theater III presents the Shard God strictly indirectly with zero invented character models.
  - Private Starsilk musical archive ZIPs lack public web redistribution clearance (`ASSET_INTAKE.md`, `BLOCKED FOR PUBLIC REDISTRIBUTION`); opt-in deterministic procedural Web Audio (`src/audio/soundEngine.ts`) provides the score and spatial soundscape.
  - Only `012_vortenbray.glb` is runtime-packaged in the public build; the remaining 64 entries in the 65-model `registry.json` catalog are `CATALOGUED_NOT_PACKAGED` and explicitly rejected by `DrakkenAssetLoader` without procedural stand-in substitution.

## Pinned Dependencies & Donor Revisions
- Runtime/Build: `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.4.6`, `vitest@5.1.2`, `@types/node@22.15.3` (`npm audit`: `0 vulnerabilities`).
- Principal Donor: `westkitty/Starsilk-The-Living-All` @ `eff7a04aa94de49079baf92ceade01fbf8cfa2a0`.
- Secondary Donors: `Starsilk_Character_Dossier@a3f6a32d`, `Heliocide_Viewer@77199d62`, `Heliocide_Viewer_dexgpt@c8190b17`, `Drakken_Lineage@3b409166`, `the-sixth-month-orbital-tomb@083ab8b8`, `museum-of-me-vnext@6d558458`, `3js-VFX-platform@674d8523`, `The-Drakken-Terraforming-Laboratory@77bb47b3`, `Starsilk_Command@e848bfdf`, `Palimpsest@db3ad234`, `Planet-Forge@4755edaa`.

## Milestone Status (`M0`–`M7`)
- **M0 (Environment Lock & Intake)**: `COMPLETE` (`db0b67e`).
- **M1 (Sector Te Vertical Slice)**: `COMPLETE` (`22f3a7c`).
- **M2 & M3 (Sector Te Complete, Fleet/Destruction Hardening & Visual Refinement Pass)**: `COMPLETE` (`23dd41e`).
- **M4 (Pharos — Siege of the Ruby Eclipse & Multi-Theater Lifecycle)**: `COMPLETE` (`1787e43`).
- **M5 (Theater III: Aureal Gate Year 170, Distinct Subsequent Hal'Ven Heliocide & Cosmological Observation)**: `COMPLETE` (`101e7a0`, Pages run `48448204345`).
- **M6 (4 Game Modes, War Sandbox + 65-Model Inspection Bay, Live Cinematic Director, Seeded Replay, Procedural Web Audio, Settings & Accessibility)**: `COMPLETE` (`9f4da27`, Pages run `48451997095`, live 4-suite E2E PASSED).
- **M7 (Final Integration, v1.0 Release Packaging, Quality-Tier Benchmarks & Acceptance Sign-Off)**: `COMPLETE`:
  - Version aligned to `1.0.0` (`package.json`, `package-lock.json`), HUD pill set to `v1.0 RELEASE`, complete E2E npm scripts (`e2e:sector-te`, `e2e:pharos`, `e2e:aureal`, `e2e:m6`, `e2e:release`) and `AGENTS.md` / `ASSET_INTAKE.md` / `GAME_DESIGN.md` / `README.md` / `VALIDATION_REPORT.md` / `starsilk_war_across_the_all_bible.md` finalized.
  - Added `scripts/e2e/verifyM7Release.mjs` verifying `v1.0 RELEASE` pill, `low`/`balanced`/`high` quality tiers, sustained multi-theater + mode + Bay + Replay memory stability (`g=81/t=35 -> g=81/t=35`), and `390×844` mobile zero-overlap across Sector Te (`148 <= 154`), Pharos (`148 <= 154`), and Aureal Gate (`148 <= 186`).
  - Full release verification: `npm audit` (`0` vulns), `npm run validate:assets` (`73` files clean), `29/29` Vitest passing (`12.14s`), `vite build` (`3.95s`), and all 5 Playwright E2E scripts passing (`0` console/HTTP errors).

## v1.0.1 post-release validation

- Public M7 base verified at `cdf7304eb84da64fe941a977e8f79f8024e1117c`. Checkpoint 1 is `35d8a4a8684b0ec9a15bd4a53a44af9a699c3511`. The Antigravity Review diff was unavailable.
- See [the v1.0.1 verification record](./VALIDATION_REPORT.md#v101-verification) for the ten changes, reproduced defects, fixed-view timing measurements, and targeted browser regressions.
- Verified in Linux software-rendered Chromium. Apple Silicon / Brave hardware remains unverified. The previously published M7 figures above are historical observations. Use the v1.0.1 frame-time windows for current comparisons.
