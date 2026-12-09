# Starsilk: War Across the All

> **Development Build Notice (M1 — Sector Te Vertical Slice)**: Playable Sector Te vertical slice is live on GitHub Pages (`M1 DEV BUILD`). Pharos (M4), Aureal Gate / Hal'Ven (M5), full multi-mode suite & audio (M6), and final release validation (M7) follow on the shared engine.

A real-time 3D celestial warfare experience built with Three.js, TypeScript, and Vite, grounded in the Starsilk ecosystem. Command 300+ autonomous fleet vessels across atmospheric and orbital battlefields, observe battles from surface observatories to free cinematic flight, witness structural capital-ship failures, and confront Drakken environmental and cosmological warfare.

## Live Preview
- **GitHub Pages (`M1 DEV BUILD`)**: https://westkitty.github.io/Starsilk-War-Across-the-All/

## Controls (Sector Te M1)
- **Camera Modes**: `[1]` Observatory Terrace · `[2]` Fleet Command · `[3]` Free Cinematic
- **Observatory / Free**: Drag mouse (or 1-finger touch) to look · Wheel / pinch to zoom or adjust flight speed · `WASD` + `Q/E` in Free flight · `F` focus target/Vortenbray
- **Fleet Command**: Left-click or drag-marquee to select units · Right-click to order move · `G1`–`G5` select squads · Bottom bar issues 7 orders & 5 formations
- **HUD**: `H` Hide HUD · `P` Toggle Pressure Overlay · `Space` Pause simulation (camera stays live) · `R` Restart · `Shift+D` Developer Diagnostics

## Local Setup, Build & Verification
```bash
npm ci
npm run validate:assets
npm test
npm run build
npm run preview
```

See [AGENTS.md](./AGENTS.md), [OPERATIONAL_STATE.md](./OPERATIONAL_STATE.md), and [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) for architecture, provenance, and validation evidence.
