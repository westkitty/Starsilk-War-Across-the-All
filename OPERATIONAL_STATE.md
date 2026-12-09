# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M4` (Theater II: Pharos — Siege of the Ruby Eclipse + Multi-Theater Switching & Lifecycle) — **Implemented, Tested & Verified**; `M5` (Aureal Gate & Hal'Ven Heliocide) next.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M4 MULTI-THEATER BUILD`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2 (ANGLE SwiftShader, `1440×900`, `balanced`)**:
  - Sector Te (`verifySectorTe.mjs` M4 regression): `62.31 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `162` draw calls, `294,069` triangles.
  - Pharos (`verifyPharos.mjs`): `62.82 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `182` draw calls, `79,503` triangles.
  - 5x Repeated Theater Switch (`pharos <-> sector-te`): bounded exact `geometries=110 / textures=34 -> geometries=110 / textures=34`.
- **Capability Limitations**:
  - Remote software rendering (SwiftShader) is valid for functional/visual/comparative testing, NOT Apple Silicon / Brave hardware FPS performance (`NOT TESTED`).
  - `blender` is not installed in the remote VM; verified GLBs from `Starsilk-The-Living-All` are used directly without unnecessary regeneration.
  - `westkitty/starsilk-canon-approval-ledger` returned HTTP 403 (`Resource not accessible by integration`); Theater III will present Shard God events indirectly.

## Pinned Dependencies & Donor Revisions
- Runtime/Build: `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.4.6`, `vitest@5.1.2`, `@types/node@22.15.3` (`npm audit`: 0 vulnerabilities).
- Principal Donor: `westkitty/Starsilk-The-Living-All` @ `eff7a04aa94de49079baf92ceade01fbf8cfa2a0`.
- Secondary Donors: `Starsilk_Character_Dossier@a3f6a32d`, `Heliocide_Viewer@77199d62`, `Heliocide_Viewer_dexgpt@c8190b17`, `Drakken_Lineage@3b409166`, `the-sixth-month-orbital-tomb@083ab8b8`, `museum-of-me-vnext@6d558458`, `3js-VFX-platform@674d8523`, `The-Drakken-Terraforming-Laboratory@77bb47b3`, `Starsilk_Command@e848bfdf`, `Palimpsest@db3ad234`, `Planet-Forge@4755edaa`.

## Milestone Status
- **M0 (Environment Lock & Intake)**: `COMPLETE` (`db0b67e`).
- **M1 (Sector Te Vertical Slice)**: `COMPLETE` (`22f3a7c`).
- **M2 & M3 (Sector Te Complete, Fleet/Destruction Hardening & Visual Refinement Pass)**: `COMPLETE` (`23dd41e`).
- **M4 (Pharos — Siege of the Ruby Eclipse & Multi-Theater Lifecycle)**: `COMPLETE`:
  - `320` autonomous Pharos fleet vessels (`6` capitals, `96` frigates, `168` interceptors, `6` reserve tenders, `6` unlabeled `NODE-PYLON-01..06` hardpoints, `38` unlabeled `NODE-DEF-01..38` defense craft) sharing the pure-TS 60 Hz engine (`0` Sector Te vacuum blossoms, `0` Blood Ring / Siege Wall / Meridian elements).
  - Dual-tone crimson-magenta vs indigo-violet Pharos Nebula sky, backlit dark occulting Ruby Eclipse corona (`PHAROS_ECLIPSE_POS`), 260 deterministic basalt/gunmetal orbital rubble fragments (`lightRig.injectInto`), and `P`-toggled tactical vector/reticle overlay.
  - Colossal navigable Drakken Forward Node (~2,400m axial spine with amber core + 8 biomechanical tendrils + 3 open hollow concentric rings `r=540/760/920` + 6 live-synced `NODE-PYLON` assemblies) and Administration dorsal Observation Deck (`PHAROS_OBSERVATORY_SITE`).
  - True zero-gravity orbital debris physics (`inAtmosphere = false`, `smokeIntensity = 0`, zero-g sparks, inertial 3D drift without ground impacts) and Year 121 unsettled strategic record local victory/defeat/restart flow.
  - `mountTheater()` multi-theater lifecycle disposing previous theater assets + prior `envMapRT`, clearing pooled debris, switching `MultiScaleCameraRig`, `StellarLightRig` occluders/stars, and `TacticalHud` dropdown cleanly (`19/19` Vitest passing, Sector Te regression E2E + Pharos E2E + visual audit passed).
- **Next Action**: Wave 4 — **M5: Theater III (The Aureal Gate, Year 170) & Distinct Subsequent Hal'Ven Heliocide**.
