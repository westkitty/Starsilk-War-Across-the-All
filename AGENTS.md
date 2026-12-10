# AGENTS.md — Operational Rules for Starsilk: War Across the All

## Repository Authority & Privacy
- **Destination**: `https://github.com/westkitty/Starsilk-War-Across-the-All` (`main`). This repository is **PUBLIC**.
- **Strict Privacy Rule**: NEVER commit or bundle private Google Drive URLs, Google Drive file/folder IDs, raw Drive reference art, unpublished manuscripts, `.blend` masters, credentials, or personal material. Run `npm run validate:assets` before every commit.
- **Read-Only Donors**: Donor repositories (`Starsilk-The-Living-All`, `Heliocide_Viewer`, `Starsilk_Character_Dossier`, etc.) are strictly read-only. Never modify donor histories or push to donor repos.

## Architecture Invariants
1. **Pure Simulation Core (`src/sim/`)**: Zero imports from `three` or DOM APIs. Fixed-step (60 Hz) deterministic PRNG simulation shared across all theaters, camera modes, and game modes.
2. **Real ≥ 300 Active Vessels**: Background decor must never be counted in `activeSimulatedVessels`.
3. **One Live World Across Cameras**: Switching Observatory <-> Fleet Command <-> Free Cinematic <-> Cosmological Observation must never reset, respawn, or duplicate the simulation.
4. **Asset Integrity**: Load verified GLBs lazily through `src/assets/assetLoader.ts` with explicit error/rejection handling for `CATALOGUED_NOT_PACKAGED` or invalid assets. Inspect `CONTEXT_*` nodes explicitly per-asset (`009_cloudmaw` only); never blindly erase authored data.
5. **Visual Determinism**: Zero `Math.random()` inside `src/visual/` or simulation code; use deterministic hashes/PRNG.

## Canonical Non-Negotiables
- Blood Eclipse War = **170 years** (never 17).
- **Sector Te** has NO established year — never invent one.
- **Pharos** = Year 121; **Aureal Gate** = Year 170; **Hal'Ven Heliocide** = distinct subsequent containment event.
- **Blood Rings**: only include where historical evidence justifies (none in Sector Te, Pharos, Aureal Gate; do not treat Fallenstar-only as blanket dogma).
- **Shard God**: indirect presentation only (approval ledger inaccessible); never use `WordStreamer` or fabricate character models/Shardlings.
- **Physical Siege Wall**: vast irregular **starless absence** (schematics only inside explicitly labelled UI overlays).
- **No Dexter, no Smudge, no unrelated mascots, no puzzles.**

## Governing Documents
- [OPERATIONAL_STATE.md](./OPERATIONAL_STATE.md) — verified milestone state, donor pins, capability limits, next actions.
- [CANON.md](./CANON.md) — lore constraints, chronology, unresolved-claim ledger.
- [GAME_DESIGN.md](./GAME_DESIGN.md) — theaters, fleet classes, formations, controls.
- [ASSET_INTAKE.md](./ASSET_INTAKE.md) & [ASSET_MANIFEST.json](./ASSET_MANIFEST.json) — asset provenance, SHA-256 hashes, `CONTEXT_*` policy.
- [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) — acceptance contract evidence (`PASS` / `FAIL` / `NOT TESTED`).
- [MASTER_BUILD_PROMPT.md](./MASTER_BUILD_PROMPT.md) — sanitized public-safe production directive.
- [starsilk_war_across_the_all_bible.md](./starsilk_war_across_the_all_bible.md) — additive engineering/production decision log.

## Standard Verification Commands
```bash
npm run validate:assets
npm test
npm run build
npx vite preview --port 4173 --strictPort &
node scripts/e2e/verifyM7Release.mjs http://localhost:4173
node scripts/e2e/verifyM6Suite.mjs http://localhost:4173
node scripts/e2e/verifySectorTe.mjs http://localhost:4173
node scripts/e2e/verifyPharos.mjs http://localhost:4173
node scripts/e2e/verifyAurealGate.mjs http://localhost:4173
```
