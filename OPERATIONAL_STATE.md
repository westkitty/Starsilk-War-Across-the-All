# Operational State — Starsilk: War Across the All

- **Current Milestone**: `M0` (Environment lock, repo initialization, asset intake, Pages workflow, governance baseline) — in progress -> `M1` next.
- **Target Repository**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (branch `main`, public).
- **Live GitHub Pages Target**: `https://westkitty.github.io/Starsilk-War-Across-the-All/` (workflow configured; initial deployment queued for M1).

## Verified Environment & Toolchain
- **Remote VM**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, `git-lfs 3.4.1`, `ffmpeg 6.1.1`, `@gltf-transform/cli 4.5.1`, global Node `playwright@1.65.1` (`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`, Chromium 1255).
- **Headless WebGL2**: Verified live via ANGLE SwiftShader (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`).
- **Capability Limitations**:
  - Remote software rendering (SwiftShader) is valid for functional/visual/comparative testing, NOT Apple Silicon hardware FPS performance (`NOT TESTED` until verified on MacBook/Brave).
  - `blender` is not installed in the remote VM; verified GLBs from `Starsilk-The-Living-All` are used directly without unnecessary regeneration.
  - `westkitty/starsilk-canon-approval-ledger` returned HTTP 403 (`Resource not accessible by integration`); Theater III will present Shard God events indirectly.

## Pinned Dependencies & Donor Revisions
- Runtime/Build: `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.2.0`, `vitest@3.0.7`.
- Principal Donor: `westkitty/Starsilk-The-Living-All` @ `eff7a04aa94de49079baf92ceade01fbf8cfa2a0`.
- Secondary Donors: `Starsilk_Character_Dossier@a3f6a32d`, `Heliocide_Viewer@77199d62`, `Heliocide_Viewer_dexgpt@c8190b17`, `Drakken_Lineage@3b409166`, `the-sixth-month-orbital-tomb@083ab8b8`, `museum-of-me-vnext@6d558458`, `3js-VFX-platform@674d8523`, `The-Drakken-Terraforming-Laboratory@77bb47b3`, `Starsilk_Command@e848bfdf`, `Palimpsest@db3ad234`, `Planet-Forge@4755edaa`.

## Milestone Status
- **M0 (Environment Lock & Intake)**: Completing validation, docs, and initial commit/push to `main`.
- **M1 (Sector Te Vertical Slice)**: Next — port shared visual/DRAXIS runtime, build deterministic 300+ vessel sim, Sector Te terrain/observatory/sky/Vortenbray/capital fracture, deploy to Pages, and inspect visual captures.
- **M2–M7**: Pending (`NOT STARTED`).
