# Validation Report — Starsilk: War Across the All

Honest acceptance status against R2 §21. Updated at each validated milestone.

- **Environment**: Remote Linux VM (Ubuntu 24.04 x86_64, Node v22.23.5, Playwright 1.65.1 + Chromium 1255 ANGLE SwiftShader).
- **Apple Silicon / Brave Hardware**: `NOT TESTED` (remote environment cannot execute on physical Apple Silicon hardware).

| Area | Status (M3) | Evidence / Notes |
|---|---|---|
| Environment & Repo Setup | `PASS` | `env-setup.sh` idempotent; `.agents/environment.json` verified; `npm audit`: 0 vulnerabilities; `tsc --noEmit && vite build` clean (`3.86s`); `.github/workflows/deploy-pages.yml` YAML validated. |
| Asset Intake & Provenance | `PASS` | `012_vortenbray.glb` (7,626,940 B, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`), 65-entry registry verified, `009_cloudmaw` `CONTEXT_LANDSCAPE` audited, `026_glacierthroat` alternative compared. |
| Public Privacy & Canon Lint | `PASS` | `npm run validate:assets` clean across 56 repo files; zero private Drive URLs/IDs or forbidden strings. |
| Asset Reuse (Runtime) | `PASS` | `verifySectorTe.mjs`: real `012_vortenbray.glb` loaded (`20 meshes, 80,894 tris`), `DraxisAnimator` articulates nodes across frames, `testRejectUnpackagedAsset('000_the_egg')` cleanly rejects `CATALOGUED_NOT_PACKAGED`. |
| Sector Te (Complete Theater) | `PASS` | Domain-warped craggy alpine ridges over valley basin, anchored city towers + 2 spaceport cradles, cantilevered Observatory glass balustrade, Vortenbray, 324 vessels, evacuation objective, local Victory & Defeat aftermath, clean Restarts, and full 8-frame visual audit passed. |
| Pharos | `NOT TESTED` | Scheduled M4. |
| Aureal Gate & Hal'Ven | `NOT TESTED` | Scheduled M5. |
| Fleet (≥300 Active Units) | `PASS` | 324 independent vessels (`168` interceptors, `92` frigates, `6` modular capitals, `14` evac liners, `12` freighters, `4` defense bastions, `28` Drakken nodes); M2 blossom evasion, Drakken raid/screen split, escort counter-screening; `15/15` Vitest passing + `verifySectorTe.mjs` (`314 -> 324` on restart). |
| Destruction Engine | `PASS` | `tests/destructionAndEnvironment.test.ts` + `verifySectorTe.mjs`: modular subsystem damage -> 6 detached gunmetal warship sections (`35` chunks observed) with molten ribs, bow-shock plasma, billowing soot smoke, sparks, & magma-vein terrain scars; vacuum blossoms delete non-holding vessels without fiery debris. |
| Living Sky & Environment | `PASS` | Three-layer storm cloud deck with localized debris lighting, high orbital crescent, seamless hyperbolic mist funnel, geometric lightning, dual-tier origami vacuum blossoms + `lensingPass` distortion, dashed pressure/evac contours, CPU/GPU barometric coupling verified. |
| Multi-Scale Camera | `PASS` | Observatory <-> Command <-> Free transitions verified continuously (`1.23s -> 1.68s` sim progression across transition, selection preserved). Director & Cosmological mode scheduled M5–M6. |
| Game Modes & Inspection Bay | `NOT TESTED` | Historical Sector Te active in M3; Tactical/Sandbox/Observatory/Inspection Bay scheduled M6. |
| Audio & UX / Accessibility | `PASS (UI)` / `NOT TESTED (Audio)` | Non-overlapping desktop & `390×844` mobile HUD (`topbarBottom=120 <= objectiveTop=126`), controls help popover (`?`), focus rings, hide-HUD (`H`), capital subsystem strip, pause, quality presets verified; Audio & full ARIA audit scheduled M6. |
| Performance (SwiftShader) | `PASS (Remote)` | `1440×900` `balanced`: `62.23 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `163` draw calls, `294,081` triangles, `0` console/page errors, `0` failed requests. Apple Silicon hardware `NOT TESTED`. |
| GitHub Pages Live Deploy | `DEPLOYING / VERIFYING` | Workflow YAML colon syntax fixed and pushed; verifying live `https://westkitty.github.io/Starsilk-War-Across-the-All/` in headless Chromium immediately after Actions deploy. |
