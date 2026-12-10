# Validation Report — Starsilk: War Across the All

Honest acceptance status against R2 §21. Updated at each validated milestone.

- **Environment**: Remote Linux VM (Ubuntu 24.04 x86_64, Node v22.23.5, Playwright 1.65.1 + Chromium 1255 ANGLE SwiftShader).
- **Apple Silicon / Brave Hardware**: `NOT TESTED` (remote environment cannot execute on physical Apple Silicon hardware).

| Area | Status (M6) | Evidence / Notes |
|---|---|---|
| Environment & Repo Setup | `PASS` | `env-setup.sh` idempotent; `.agents/environment.json` verified; `npm audit`: 0 vulnerabilities; `tsc --noEmit && vite build` clean (`3.75s`); `.github/workflows/deploy-pages.yml` active. |
| Asset Intake & Provenance | `PASS` | `012_vortenbray.glb` (7,626,940 B, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`), 65-entry registry verified, `009_cloudmaw` `CONTEXT_LANDSCAPE` audited, `026_glacierthroat` comparison + audio archive clearance audit (`ASSET_INTAKE.md`). |
| Public Privacy & Canon Lint | `PASS` | `npm run validate:assets` clean across `72` repository files; zero private Drive URLs/IDs or forbidden strings. |
| Asset Reuse & Inspection Bay | `PASS` | `verifyM6Suite.mjs` + `verifySectorTe.mjs`: all 65 catalog entries exposed (`total=65, packaged=1, catalogued=64`), real `012_vortenbray.glb` loaded (`20 meshes, 80,894 tris`) with `DraxisAnimator`, `000_the_egg` cleanly rejected (`CATALOGUED_NOT_PACKAGED`), repeated load/unload bounded (`g=82/t=55 -> g=82/t=55`). |
| Sector Te (Complete Theater) | `PASS` | M6 regression (`verifySectorTe.mjs`): `314` vessels, `35` detached fracture chunks, victory/defeat/restart, mobile zero-overlap (`169 <= 175`), `0` errors. |
| Pharos (Year 121 — Ruby Eclipse) | `PASS` | M6 regression (`tests/pharosTheater.test.ts` 4/4 + `verifyPharos.mjs`): navigable Forward Node, backlit Ruby Eclipse, split crimson/indigo nebula sky, `320` vessels, zero Blood Ring/Siege Wall/Meridian, Year 121 unsettled boundary, victory/defeat/restarts, `0` errors. |
| Aureal Gate & Hal'Ven | `PASS` | M6 regression (`tests/aurealGateTheater.test.ts` 5/5 + `verifyAurealGate.mjs`): Aureal Gate + Station HV-88 deck, `324` vessels, indirect Shard God weaponization, distinct Hal'Ven extraction + photosphere collapse (`lensingPass` singularity + accretion funnel), physical starless Siege Wall, explicit `P` schematic, Year 170 `CONTAINMENT ACHIEVED`, `0` errors. |
| Fleet (≥300 Active Units) | `PASS` | Sector Te `314+` / Pharos `320` / Aureal Gate `324` active simulated vessels (`<= 480` sandbox cap); `29/29` Vitest passing across 7 suites (`11.05s`). |
| Destruction Engine | `PASS` | Sector Te atmospheric re-entry + terrain scars + vacuum blossoms (`destructionAndEnvironment.test.ts`) AND Pharos & Aureal Gate zero-gravity orbital drift (`inAtmosphere = false`, `smokeIntensity = 0`, zero-g sparks). |
| Living Sky & Environment | `PASS` | Sector Te storm clouds / blossoms, Pharos crimson/indigo eclipse sky + rubble, and Aureal/Hal'Ven 3,400-star lensing + FBM photosphere -> black-hole collapse + physical starless Siege Wall vs `P` schematic overlay; Sandbox severity `[0.25, 2.0]` verified. |
| Multi-Scale Camera & Director | `PASS` | Theater-aware `MultiScaleCameraRig` across Observatory <-> Command <-> Free <-> `[4]` Cosmo continuously; Live Cinematic Director (`KeyC`) + deduplicated live bookmarks frame events without resetting sim step (`150`); `6x` 3-theater cycle `g=79/t=34 -> g=79/t=34`; `5x` Pharos switch `g=110/t=34 -> g=110/t=34`. |
| 4 Game Modes & Seeded Replay | `PASS` | `tests/modesReplayAudioAndBay.test.ts` (5/5) + `verifyM6Suite.mjs`: `historical`, `tactical`, `sandbox` (`324 -> 330` spawned, non-canonical badge, non-locking win/loss), `observatory`, and bit-for-bit fixed-step seeded Replay (`4` cmds, `endStep=45`). |
| Procedural Audio & A11y UI | `PASS (Procedural)` | Private vocal/stem ZIPs blocked for public redistribution (`ASSET_INTAKE.md`); opt-in Procedural Web Audio (`src/audio/soundEngine.ts`, zero `Math.random()`, Music/SFX/Ambience busses, ducking, `ctx=running`), focus outlines, ARIA, sensitivity/reduced-motion/high-contrast, `390×844` zero-overlap (`169 <= 175`, `drawerWidth=374`). |
| Performance (SwiftShader) | `PASS (Remote)` | Sector Te: `62.23 FPS` (`163` draws, `294,081` tris); Pharos: `63.47 FPS` (`182` draws, `79,503` tris); Aureal Gate: `62.93 FPS` (`103` draws, `57,765` tris); `0` console/HTTP errors. Apple Silicon hardware `NOT TESTED`. |
| GitHub Pages Live Deploy | `M5 PASS / M6 PUSHING` | `M5` (`101e7a0`, workflow `48448204345`) live-verified across all 3 theaters (`--live` E2E `0` errors); pushing `M6` commit for live Pages deployment + `--live` E2E verification before `M7`. |
