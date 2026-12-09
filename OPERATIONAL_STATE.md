# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M3` (Sector Te Complete + Shared Fleet/Destruction Hardening + Artistic Visual Refinement Pass) — **Implemented, Tested & Verified**; `M4` (Pharos: Siege of the Ruby Eclipse) next.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M3 SECTOR TE BUILD`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2**: Verified live via ANGLE SwiftShader (`62.23 FPS` smoothed, `p50Ms: 33.3`, `p95Ms: 100`, `163` draw calls, `294,081` triangles on `balanced` preset).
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
- **M2 & M3 (Sector Te Complete, Fleet/Destruction Hardening & Visual Refinement Pass)**: `COMPLETE`:
  - Domain-warped 5-octave ridged multifractal alpine terrain + open central chasm directly beneath the Southern Observatory glass balustrade; slope-filtered deeply-anchored valley metropolis + 2 Evacuation Spaceport cradles; magma-veined impact scars.
  - Refined Vortenbray sky cathedral: high orbital zenith crescent, camera-proximity cloud fade, seamless hyperbolic mist funnel, dual-tier 18-petal cobalt/frost-white origami vacuum blossoms + `lensingPass` subtle atmospheric refraction + `DraxisEffectController` soft ionization shader.
  - Upgraded modular 6-section naval capital cruisers, fractured gunmetal sections with glowing internal molten ribs, wispy bow-shock plasma (capital-scale), billowing soot plumes, and spark trails.
  - M2 fleet autonomy: vacuum-blossom telegraph evasion steering (respecting `hold`), coordinated Drakken raiding vs Vortenbray screening, escort counter-screening, `RenderGovernor` rolling `p50/p95` telemetry, non-overlapping responsive HUD + capital subsystem strip + controls help (`?`).
  - Fixed `.github/workflows/deploy-pages.yml` YAML colon quoting bug (`YAML OK`), verified `15/15` Vitest tests, verified full `verifySectorTe.mjs` Chromium WebGL2 E2E (victory, defeat, restarts, mobile non-overlap, 0 console/HTTP errors).
- **Next Action**: Wave 3 — **M4: Theater II (Pharos: The Siege of the Ruby Eclipse, Year 121)**.
