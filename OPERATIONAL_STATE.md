# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M5` (Theater III: Aureal Gate Year 170, Distinct Hal'Ven Heliocide & Cosmological Observation) — **Implemented, Tested & Verified**; `M6` (4 Modes, War Sandbox + 65-Model Bay, Cinematic Director, Replay, Audio, A11y) next.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M5 THREE-THEATER BUILD`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2 (ANGLE SwiftShader, `1440×900`, `balanced`)**:
  - Sector Te (`verifySectorTe.mjs` M5 regression): `60.01 FPS` smoothed, `p50Ms: 33.4`, `p95Ms: 100`, `160` draw calls, `294,045` triangles.
  - Pharos (`verifyPharos.mjs` M5 regression): `66.5 FPS` smoothed, `p50Ms: 33.4`, `p95Ms: 100`, `182` draw calls, `79,503` triangles.
  - Aureal Gate (`verifyAurealGate.mjs`): `64.53 FPS` smoothed, `p50Ms: 22.18`, `p95Ms: 100`, `103` draw calls, `57,765` triangles.
  - Repeated Multi-Theater Switching: `6x` 3-theater cycle (`sector-te -> pharos -> aureal-gate`) exact `geometries=79 / textures=34 -> geometries=79 / textures=34`; `5x` `pharos` switch exact `geometries=110 / textures=34 -> geometries=110 / textures=34`.
- **Capability Limitations**:
  - Remote software rendering (SwiftShader) is valid for functional/visual/comparative testing, NOT Apple Silicon / Brave hardware FPS performance (`NOT TESTED`).
  - `blender` is not installed in the remote VM; verified GLBs from `Starsilk-The-Living-All` are used directly without unnecessary regeneration.
  - `westkitty/starsilk-canon-approval-ledger` returned HTTP 403 (`Resource not accessible by integration`); Theater III presents the Shard God indirectly.

## Pinned Dependencies & Donor Revisions
- Runtime/Build: `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.4.6`, `vitest@5.1.2`, `@types/node@22.15.3` (`npm audit`: 0 vulnerabilities).
- Principal Donor: `westkitty/Starsilk-The-Living-All` @ `eff7a04aa94de49079baf92ceade01fbf8cfa2a0`.
- Secondary Donors: `Starsilk_Character_Dossier@a3f6a32d`, `Heliocide_Viewer@77199d62`, `Heliocide_Viewer_dexgpt@c8190b17`, `Drakken_Lineage@3b409166`, `the-sixth-month-orbital-tomb@083ab8b8`, `museum-of-me-vnext@6d558458`, `3js-VFX-platform@674d8523`, `The-Drakken-Terraforming-Laboratory@77bb47b3`, `Starsilk_Command@e848bfdf`, `Palimpsest@db3ad234`, `Planet-Forge@4755edaa`.

## Milestone Status
- **M0 (Environment Lock & Intake)**: `COMPLETE` (`db0b67e`).
- **M1 (Sector Te Vertical Slice)**: `COMPLETE` (`22f3a7c`).
- **M2 & M3 (Sector Te Complete, Fleet/Destruction Hardening & Visual Refinement Pass)**: `COMPLETE` (`23dd41e`).
- **M4 (Pharos — Siege of the Ruby Eclipse & Multi-Theater Lifecycle)**: `COMPLETE` (`1787e43`).
- **M5 (Theater III: Aureal Gate Year 170, Distinct Subsequent Hal'Ven Heliocide & Cosmological Observation)**: `COMPLETE`:
  - `324` autonomous Aureal Gate vessels (`6` capitals, `96` frigates, `164` interceptors, `18` Group 5 emergency rescue craft, `4` Admin bastions, `6` `GATE-CONDUIT-01..06`, `30` `AUR-DRK-01..30`) sharing the `60 Hz` deterministic simulation (`0` Sector Te vacuum blossoms, `0` Blood Rings).
  - Causal Year 170 progression (`src/sim/aurealSystem.ts`): conventional engagement -> Drakken Starsilk weaponization (proving Shard God vulnerability indirectly, crimson -> cyan conduit beams + barcode ribbons) -> distinct subsequent Hal'Ven Cluster stellar extraction ("Star-Knife" curved ribbons) -> gravitational collapse (`0x00f0ff` photon ring + molten accretion vortex + `lensingPass` Einstein distortion + 3,400-star causal extinction) -> **physical Siege Wall** rendered strictly as vast irregular **starless blackness void** (zero glowing net/grid/wireframe in physical space).
  - Explicit `P`-toggled strategic containment schematic (`STRATEGIC CONTAINMENT SCHEMATIC — ANALYTICAL OVERLAY (NOT PHYSICAL SPACE)`) and non-overlapping `.hud-witness-banner`.
  - `[4]` / `Digit4` **Cosmological Observation** mode in `cameraRig.ts`, matte slate Station HV-88 Observatory deck, local rescue Victory/Defeat decoupled from immutable `CONTAINMENT ACHIEVED`, `24/24` Vitest passing (`10.90s`), all 3 Playwright E2E scripts + 8-frame visual polish audit passed (`0` errors).
- **Next Action**: Wave 5 — **M6: All 4 Game Modes, War Sandbox + 65-Model Inspection Bay, Live Cinematic Director, Replay, Procedural Audio, Settings & Accessibility**.
