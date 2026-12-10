# Validation Report — Starsilk: War Across the All

Honest acceptance status against R2 §21. Updated at each validated milestone.

- **Environment**: Remote Linux VM (Ubuntu 24.04 x86_64, Node v22.23.5, Playwright 1.65.1 + Chromium 1255 ANGLE SwiftShader).
- **Apple Silicon / Brave Hardware**: `NOT TESTED` (remote environment cannot execute on physical Apple Silicon hardware).

| Area | Status (M5) | Evidence / Notes |
|---|---|---|
| Environment & Repo Setup | `PASS` | `env-setup.sh` idempotent; `.agents/environment.json` verified; `npm audit`: 0 vulnerabilities; `tsc --noEmit && vite build` clean (`3.98s`); `.github/workflows/deploy-pages.yml` active. |
| Asset Intake & Provenance | `PASS` | `012_vortenbray.glb` (7,626,940 B, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`), 65-entry registry verified, `009_cloudmaw` `CONTEXT_LANDSCAPE` audited, `026_glacierthroat` alternative compared. |
| Public Privacy & Canon Lint | `PASS` | `npm run validate:assets` clean across `66` repository files; zero private Drive URLs/IDs or forbidden strings. |
| Asset Reuse (Runtime) | `PASS` | `verifySectorTe.mjs`: real `012_vortenbray.glb` loaded (`20 meshes, 80,894 tris`), `DraxisAnimator` articulates nodes across frames, `testRejectUnpackagedAsset('000_the_egg')` cleanly rejects `CATALOGUED_NOT_PACKAGED`. |
| Sector Te (Complete Theater) | `PASS` | M5 regression (`verifySectorTe.mjs`): `316 -> 324` vessels, `35` detached fracture chunks, victory/defeat/restart, mobile zero-overlap (`121 <= 127`), `0` errors. |
| Pharos (Year 121 — Ruby Eclipse) | `PASS` | M5 regression (`tests/pharosTheater.test.ts` 4/4 + `verifyPharos.mjs`): navigable Forward Node, backlit Ruby Eclipse, split crimson/indigo nebula sky, `320` vessels, zero Blood Ring/Siege Wall/Meridian, Year 121 unsettled boundary, victory/defeat/restarts, `0` errors. |
| Aureal Gate & Hal'Ven | `PASS` | `tests/aurealGateTheater.test.ts` (5/5) + `verifyAurealGate.mjs` + 8-frame polish audit: Aureal Gate (`r=560` + `r=840` + Station HV-88 deck), `324` vessels, indirect Shard God weaponization, distinct Hal'Ven extraction + FBM photosphere collapse (`lensingPass` singularity + accretion funnel), physical pure-black starless Siege Wall, explicit `P` schematic disclosure, Year 170 `CONTAINMENT ACHIEVED` + decoupled rescue Victory/Defeat, `0` errors. |
| Fleet (≥300 Active Units) | `PASS` | Sector Te `324` vessels + Pharos `320` vessels + Aureal Gate `324` vessels (`6` capitals, `96` frigates, `164` interceptors, `18` rescue ships, `4` bastions, `6` conduit relays, `30` Drakken); `24/24` Vitest passing across all three theaters. |
| Destruction Engine | `PASS` | Sector Te atmospheric re-entry + terrain scars + vacuum blossoms (`destructionAndEnvironment.test.ts`) AND Pharos & Aureal Gate zero-gravity orbital drift (`inAtmosphere = false`, `smokeIntensity = 0`, zero-g sparks). |
| Living Sky & Environment | `PASS` | Sector Te storm clouds / blossoms, Pharos crimson/indigo eclipse sky + rubble, and Aureal/Hal'Ven 3,400-star lensing + FBM photosphere -> black-hole collapse + physical starless Siege Wall vs `P` schematic overlay. |
| Multi-Scale Camera & Switch | `PASS` | Theater-aware `MultiScaleCameraRig` across Observatory <-> Command <-> Free <-> `[4]` Cosmological Observation continuously across all 3 theaters; `6x` 3-theater cycle exact `g=79/t=34 -> g=79/t=34`; `5x` Pharos switch `g=110/t=34 -> g=110/t=34`. |
| Game Modes & Inspection Bay | `NOT TESTED` | Historical Reconstruction active in all 3 theaters (M5); Tactical/Sandbox/Cinematic Observatory + 65-Model Bay scheduled M6. |
| Audio & UX / Accessibility | `PASS (UI)` / `NOT TESTED (Audio)` | Top-left 3-theater `<select>`, `[4] Cosmo` camera toggle, non-overlapping witness banner, desktop & `390×844` mobile zero-overlap across all 3 theaters (`121 <= 127` Sector Te/Pharos, `121 <= 160` Aureal Gate); Audio & full ARIA audit scheduled M6. |
| Performance (SwiftShader) | `PASS (Remote)` | Sector Te: `60.01 FPS` (`p50: 33.4`, `160` draws, `294,045` tris); Pharos: `66.5 FPS` (`p50: 33.4`, `182` draws, `79,503` tris); Aureal Gate: `64.53 FPS` (`p50: 22.18`, `103` draws, `57,765` tris); `0` console/HTTP errors. Apple Silicon hardware `NOT TESTED`. |
| GitHub Pages Live Deploy | `VERIFYING` | Preparing M5 commit, push, workflow completion wait, and live Pages E2E checks across all 3 theaters (`verifySectorTe.mjs --live`, `verifyPharos.mjs --live`, `verifyAurealGate.mjs --live`). |
