# Validation Report — Starsilk: War Across the All

Honest acceptance status against R2 §21. Updated at each validated milestone.

- **Environment**: Remote Linux VM (Ubuntu 24.04 x86_64, Node v22.23.5, Playwright 1.65.1 + Chromium 1255 ANGLE SwiftShader).
- **Apple Silicon / Brave Hardware**: `NOT TESTED` (remote environment cannot execute on physical Apple Silicon hardware).

| Area | Status (M4) | Evidence / Notes |
|---|---|---|
| Environment & Repo Setup | `PASS` | `env-setup.sh` idempotent; `.agents/environment.json` verified; `npm audit`: 0 vulnerabilities; `tsc --noEmit && vite build` clean (`3.70s`); `.github/workflows/deploy-pages.yml` YAML validated. |
| Asset Intake & Provenance | `PASS` | `012_vortenbray.glb` (7,626,940 B, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`), 65-entry registry verified, `009_cloudmaw` `CONTEXT_LANDSCAPE` audited, `026_glacierthroat` alternative compared. |
| Public Privacy & Canon Lint | `PASS` | `npm run validate:assets` clean across repository files; zero private Drive URLs/IDs or forbidden strings. |
| Asset Reuse (Runtime) | `PASS` | `verifySectorTe.mjs`: real `012_vortenbray.glb` loaded (`20 meshes, 80,894 tris`), `DraxisAnimator` articulates nodes across frames, `testRejectUnpackagedAsset('000_the_egg')` cleanly rejects `CATALOGUED_NOT_PACKAGED`. |
| Sector Te (Complete Theater) | `PASS` | M4 regression (`verifySectorTe.mjs`): `316 -> 324` vessels, `35` detached fracture chunks, victory/defeat/restart, mobile zero-overlap (`121 <= 127`), `0` errors. |
| Pharos (Year 121 — Ruby Eclipse) | `PASS` | `tests/pharosTheater.test.ts` (4/4) + `verifyPharos.mjs` + 7-frame visual audit: navigable Forward Node (3 rings + 6 live pylons), backlit Ruby Eclipse, split crimson/indigo nebula sky, Observation Deck, `320` vessels, zero Blood Ring/Siege Wall/Meridian, Year 121 unsettled history boundary, local Victory (`5` suppressed) & Defeat (`4` capitals lost) + restarts. |
| Aureal Gate & Hal'Ven | `NOT TESTED` | Scheduled M5. |
| Fleet (≥300 Active Units) | `PASS` | Sector Te `324` vessels + Pharos `320` vessels (`6` capitals, `96` frigates, `168` interceptors, `6` tenders, `6` hardpoints, `38` defense craft); 19/19 Vitest passing across both theaters. |
| Destruction Engine | `PASS` | Sector Te atmospheric re-entry + terrain scars + vacuum blossoms (`destructionAndEnvironment.test.ts`) AND Pharos zero-gravity orbital drift (`inAtmosphere = false`, `smokeIntensity = 0`, zero-g sparks, `35` detached chunks observed in `verifyPharos.mjs`). |
| Living Sky & Environment | `PASS` | Sector Te 3-layer storm cloud deck / origami blossoms / `lensingPass` AND Pharos dual-tone crimson/indigo nebula sky + backlit Ruby Eclipse + `StellarLightRig` occlusion + 260 dark basalt/steel rubble + `P`-toggled tactical vector overlay. |
| Multi-Scale Camera & Switch | `PASS` | Theater-aware `MultiScaleCameraRig` across Observatory <-> Command <-> Free continuously in both theaters (`0.00s -> 0.45s` in Pharos; `1.10s -> 1.55s` in Sector Te); `5x` theater switch (`pharos <-> sector-te`) shows `geometries=110/textures=34 -> geometries=110/textures=34`. |
| Game Modes & Inspection Bay | `NOT TESTED` | Historical Reconstruction active in Sector Te & Pharos (M4); Tactical/Sandbox/Observatory/Inspection Bay scheduled M6. |
| Audio & UX / Accessibility | `PASS (UI)` / `NOT TESTED (Audio)` | Top-left `<select>` theater switcher, theater-adaptive objective/aftermath/command HUD, desktop & `390×844` mobile zero-overlap verified in both theaters (`topbarBottom=121 <= objectiveTop=127`); Audio & full ARIA audit scheduled M6. |
| Performance (SwiftShader) | `PASS (Remote)` | Sector Te `1440×900` `balanced`: `62.31 FPS` (`p50Ms: 33.3`, `p95Ms: 100`, `162` draws, `294,069` tris); Pharos `1440×900` `balanced`: `62.82 FPS` (`p50Ms: 33.3`, `p95Ms: 100`, `182` draws, `79,503` tris); `0` console/HTTP errors. Apple Silicon hardware `NOT TESTED`. |
| GitHub Pages Live Deploy | `VERIFYING` | Preparing M4 commit, push, workflow completion wait, and live Pages E2E check (`verifySectorTe.mjs --live` & `verifyPharos.mjs --live`). |
