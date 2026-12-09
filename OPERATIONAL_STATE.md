# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M1` (Representative Playable Sector Te Vertical Slice) — **Implemented, Tested & Verified**; Artistic Visual Refinement Pass + Wave 2 (`M2`–`M4`) next.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (`M1 DEV BUILD`).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2**: Verified live via ANGLE SwiftShader (`63.23 FPS` smoothed, `146` draw calls, `259,501` triangles on `balanced` preset).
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
- **M1 (Sector Te Vertical Slice)**: `COMPLETE` — 324-vessel pure TS sim, real `012_vortenbray.glb` with `DraxisAnimator`, terrain + observatory, living sky + clouds + geometric lightning + origami vacuum blossoms, 6-section capital fracture & atmospheric re-entry, 3 connected camera modes, HUD + aftermath + restart, 11/11 Vitest passing, Chromium WebGL2 E2E passing, GitHub Pages deployed.
- **Next Action**: Artistic Visual Refinement Pass on Sector Te (sharp alpine ridges, rooted mountain settlements, cleaner cloud/funnel silhouettes, faceted origami petal shading, mobile header gap) followed by Wave 2 (`M2` hardened combat/destruction, `M3` complete Sector Te, `M4` Pharos forward node).
