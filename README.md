# Starsilk: War Across the All

> **Release `v1.0.1` (`v1.0.1 RELEASE`)**: Complete three-theater real-time 3D celestial warfare release across **Theater I: Sector Te (Undated)**, **Theater II: Pharos (Year 121 — Siege of the Ruby Eclipse)**, and **Theater III: The Aureal Gate & Hal'Ven Heliocide (Year 170)**, with **all 4 game modes**, **War Sandbox**, **Seeded Replay**, **Cinematic Director**, **65-entry DRAXIS Inspection Bay (1 packaged model)**, **Opt-In Procedural Web Audio**, and **Settings & Accessibility**.

A real-time 3D celestial warfare experience built with Three.js, TypeScript, and Vite, grounded in the Starsilk ecosystem. Command 300+ autonomous fleet vessels across atmospheric, orbital, and cosmological battlefields, transition seamlessly from surface/flagship observation decks to free cinematic flight and cosmic aftermath scale, witness multi-stage capital-ship structural failures, and confront Drakken environmental warfare, orbital sieges, and the Hal'Ven Heliocide.

## Live Preview
- **GitHub Pages (`v1.0.1`)**: https://westkitty.github.io/Starsilk-War-Across-the-All/

## STRINGENCY — Cinematography Challenge

A separate Three.js cinematography experience filmed over the existing Pharos replay:
**`/cine.html`** (the game itself remains at `/`). Perform a continuous 30–60 s
camera one-take through an unaltered deterministic battle, record actual camera
transforms at 30 Hz, and review measured — never substituted — coverage.
Two shipped performed paths, a graded coverage challenge (events / framing /
smoothness against the best shipped figure), an editable shot-path manifest
export, and honest absences are documented in
[docs/cine/README.md](./docs/cine/README.md).

```bash
npm run cine:verify   # offline evidence: chronology, coverage, footage, genuine absences
```

## macOS Dock Launcher

[Build the macOS launcher](./macos/README.md) to play the bundled game offline in a dedicated Brave window.

## Controls (All Three Theaters)
- **Theater & Mode Selectors**: Top-left dropdowns switch live between `Sector Te (Undated)`, `Pharos (Year 121)`, and `Aureal Gate / Hal'Ven (Year 170)`, and between `Historical Reconstruction`, `Tactical Simulation`, `War Sandbox`, and `Cinematic Observatory`.
- **Camera Modes**: `[1]` Observatory Terrace / Flagship Deck · `[2]` Fleet Command · `[3]` Free Cinematic · `[4]` Cosmological Observation *(Aureal / Hal'Ven orbital overview)* · `[C]` Auto-Director
- **Observatory / Free / Cosmo**: Drag mouse (or 1-finger touch) to look/orbit · Wheel / pinch to zoom or adjust flight speed · `WASD` + `Q/E` to move · `F` focus selected ship / Vortenbray / Forward Node / Aureal Gate
- **Fleet Command**: Left-click or drag-marquee to select units · Right-click to order move · `G1`–`G5` select squads · Bottom bar issues 7 orders & 5 formations
- **Tools Drawer & Audio**: Click `Tools` for War Sandbox force spawning & severity sliders, Live Director event bookmarks & Seeded Replay playback, 65-entry DRAXIS Inspection Bay (Vortenbray turntable, semantic animation, provenance and `CONTEXT_*` inspection), and Audio / Sensitivity / Reduced Motion / High-Contrast controls. `Audio: Off/On` opts into the procedural Web Audio engine.
- **HUD**: `H` Hide HUD · `P` Toggle Pressure Contours / Pharos Assault Vectors / Strategic Containment Schematic *(explicitly labelled analytical overlay)* · `Space` Pause simulation (camera stays live) · `R` Restart · `Shift+D` Developer Diagnostics

## Local Setup, Build & Verification
```bash
npm ci
npm run validate:assets
npm test
npm run build
npx vite preview --port 4173 --strictPort &
npm run e2e:release -- http://localhost:4173
npm run e2e:m6 -- http://localhost:4173
npm run e2e:sector-te -- http://localhost:4173
npm run e2e:pharos -- http://localhost:4173
npm run e2e:aureal -- http://localhost:4173
```

See [AGENTS.md](./AGENTS.md), [OPERATIONAL_STATE.md](./OPERATIONAL_STATE.md), and [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) for architecture, provenance, and validation evidence.
See [docs/cine/README.md](./docs/cine/README.md) for the STRINGENCY cinematography challenge, its controls, measured coverage, acceptance evidence and limitations.
