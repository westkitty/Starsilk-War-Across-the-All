# Starsilk: War Across the All

> **Development Build Notice (M0/M1)**: Currently initializing the M0 production foundation and M1 Sector Te vertical slice. Full three-theater release spans M0–M7.

A real-time 3D celestial warfare experience built with Three.js, TypeScript, and Vite, grounded in the Starsilk ecosystem. Command 300+ autonomous fleet vessels across atmospheric and orbital battlefields, observe battles from surface observatories to free cinematic flight, witness structural capital-ship failures, and confront Drakken environmental and cosmological warfare.

## Planned Theaters & Modes
- **Theater I — The Airwars of Sector Te** *(undated incident)*: Inhabited mountain terrain, elevated observatory terrace, folded stratospheric cloud architecture, real `012_vortenbray` GLB, vacuum-blossom deletions, and evacuation corridor defense.
- **Theater II — Pharos: The Siege of the Ruby Eclipse** *(Year 121)*: Navigable Drakken forward node in the Pharos Nebula, multi-vector 3D assault, moving frontlines, and capital-ship fracture across monumental scale.
- **Theater III — The Aureal Gate & Hal'Ven Heliocide** *(Year 170 & subsequent containment)*: Conventional fleet operations escalating into Starsilk weaponization and the distinct Hal'Ven stellar collapses forming the starless physical Siege Wall.
- **Modes**: Historical Reconstruction, Tactical Simulation, War Sandbox (65-entry DRAXIS catalogue), Cinematic Observatory, plus Developer Asset Inspection Bay.

## Local Setup, Build & Verification
```bash
npm ci
npm run validate:assets
npm test
npm run build
npm run preview
```

Cloud environment reproducibility is configured in [`.agents/environment.json`](./.agents/environment.json). See [AGENTS.md](./AGENTS.md), [OPERATIONAL_STATE.md](./OPERATIONAL_STATE.md), and [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) for architecture, provenance, and current validation status.

## Live Preview Target
- GitHub Pages URL: https://westkitty.github.io/Starsilk-War-Across-the-All/ *(automated workflow configured at `.github/workflows/deploy-pages.yml`)*
