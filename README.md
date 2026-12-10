# Starsilk: War Across the All

> **Development Build Notice (M5 — Three-Theater Build)**: Playable **Theater I: Sector Te**, **Theater II: Pharos (Year 121 — Siege of the Ruby Eclipse)**, and **Theater III: The Aureal Gate & Hal'Ven Heliocide (Year 170)** are live on GitHub Pages (`M5 THREE-THEATER BUILD`). Full 4-mode suite, 65-model Inspection Bay & procedural audio (M6) and final release validation (M7) follow on the shared engine.

A real-time 3D celestial warfare experience built with Three.js, TypeScript, and Vite, grounded in the Starsilk ecosystem. Command 300+ autonomous fleet vessels across atmospheric, orbital, and cosmological battlefields, transition seamlessly from surface/flagship observation decks to free cinematic flight and cosmic aftermath scale, witness multi-stage capital-ship structural failures, and confront Drakken environmental warfare, orbital sieges, and the Hal'Ven Heliocide.

## Live Preview
- **GitHub Pages (`M5 THREE-THEATER BUILD`)**: https://westkitty.github.io/Starsilk-War-Across-the-All/

## Controls (All Three Theaters)
- **Theater Selector**: Top-left theater dropdown switches live between `Sector Te (Undated)`, `Pharos (Year 121)`, and `Aureal Gate / Hal'Ven (Year 170)`
- **Camera Modes**: `[1]` Observatory Terrace / Flagship Deck · `[2]` Fleet Command · `[3]` Free Cinematic · `[4]` Cosmological Observation *(Aureal / Hal'Ven orbital overview)*
- **Observatory / Free / Cosmo**: Drag mouse (or 1-finger touch) to look/orbit · Wheel / pinch to zoom or adjust flight speed · `WASD` + `Q/E` to move · `F` focus selected ship / Vortenbray / Forward Node / Aureal Gate
- **Fleet Command**: Left-click or drag-marquee to select units · Right-click to order move · `G1`–`G5` select squads · Bottom bar issues 7 orders & 5 formations
- **HUD**: `H` Hide HUD · `P` Toggle Pressure Contours / Pharos Assault Vectors / Strategic Containment Schematic *(explicitly labelled analytical overlay)* · `Space` Pause simulation (camera stays live) · `R` Restart · `Shift+D` Developer Diagnostics

## Local Setup, Build & Verification
```bash
npm ci
npm run validate:assets
npm test
npm run build
npm run preview
```

See [AGENTS.md](./AGENTS.md), [OPERATIONAL_STATE.md](./OPERATIONAL_STATE.md), and [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) for architecture, provenance, and validation evidence.
