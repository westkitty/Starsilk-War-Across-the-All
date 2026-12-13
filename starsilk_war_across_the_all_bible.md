# Starsilk: War Across the All — Production Bible

An additive engineering, visual, and canonical log for the production of **Starsilk: War Across the All**. Donor bibles (`Starsilk-The-Living-All/docs/`) remain unmodified in their source repositories.

## Milestone 0 — Source Lock, Privacy Boundary & Asset Intake (2026-12-09)
- **Target Repository Verification**: Confirmed `westkitty/Starsilk-War-Across-the-All` is a public repository initially containing 0 commits on `main`. Established strict public-safe hygiene so private Google Drive file/folder IDs, raw reference plates, `.blend` masters, and private manuscripts stay outside Git and `dist/`.
- **Tech Stack Pinning**: Locked `three@0.174.0`, `@types/three@0.174.0`, `typescript@5.7.3`, `vite@6.4.6`, `vitest@5.1.2`, and `@types/node@22.15.3` with 0 `npm audit` vulnerabilities (`base: './'` for static & GitHub Pages portability).
- **Vortenbray Intake & Visual Grounding**: Verified `012_vortenbray.glb` (`7,626,940` bytes, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`, 80,894 tris, 16 skinned meshes, 0 embedded clips). Inspected private Sector Te and Vortenbray reference plates: Sector Te's visual grammar demands deep cobalt/slate cloud banks, spiral tornado architecture, crisp faceted/origami-petal pale vacuum blossoms inside cobalt vortices (distinct from burning debris), golden filament ribbons + cyan emissive data ports on Vortenbray, and angular geometric atmospheric lightning.
- **`CONTEXT_*` Node Inspection**: Scanned all 65 GLBs in `Starsilk-The-Living-All` before deciding stripping rules. Only `009_cloudmaw.glb` carries a `CONTEXT_LANDSCAPE` authoring plane; all other 64 GLBs (including Vortenbray) have zero `CONTEXT_*` nodes. Our loader hides `CONTEXT_*` selectively per asset rather than stripping blindly.
- **Quarantined Alternative Comparison (`026_glacierthroat`)**: Compared Living All runtime (`158,800` B, 3,380 tris, `GLTFExporter r174`) against quarantined Blender export (`2,687,128` B, 24,632 tris, `GT_Rig` skeletal meshes + 2 embedded textures). Retained Living All runtime as baseline and preserved both records without silent overwriting.
- **Canon Clarifications Integrated**: Undated Sector Te incident; 170-year war duration; Blood Rings gated strictly by theater historical evidence rather than a blanket rule; indirect Shard God presentation due to inaccessible approval ledger (`HTTP 403`); distinct mechanisms between Aureal Gate Starsilk weaponization and Hal'Ven stellar extraction/heliocide; physical Siege Wall strictly starless absence.

## Milestone 1 — Playable Sector Te Vertical Slice (2026-12-09)
- **Shared Core Simulation (`src/sim/`)**: Pure TypeScript fixed-step (`60 Hz`) simulation engine with zero Three.js/DOM dependencies (`tests/simDeterminism.test.ts` enforced). Manages **324 autonomous fleet vessels** (`168` interceptors, `92` frigates, `6` modular 6-part capital cruisers, `14` evac liners, `12` bulk freighters, `4` orbital defense platforms, `28` Drakken atmospheric weather-relays) + Vortenbray.
- **Performance Optimization**: Initial `180m` SpatialHashGrid queries across `1250m` weapon radii triggered >5s delays in 300-tick batch tests. Splitting neighbor boid separation (`150m` spatial hash query) from staggered faction target scans (`% 8` ticks over 28-element faction index list) dropped 300-tick runs to ~1.1s and preserved full simulation fidelity.
- **Visual & Asset Reuse**: Ported `StellarLightRig`, `EnvironmentField`, `SpatialEventBus`, `StarsilkFx`, `CreatureMotion`, `materialStandard`, `renderBudget`, `finiteGuard`, `lensingPass`, `DraxisAnimator`, and `DraxisEffectController` from `Starsilk-The-Living-All@eff7a04a`. Verified real `012_vortenbray.glb` loading via `SkeletonUtils.clone` and live procedural bone/node articulation.
- **M1 Visual Inspection Findings (Queued for Deliberate Refinement Pass before M4)**:
  1. Some hillside settlement clusters show corner overhang on steep mountain slopes — root deeper into terrain slope footprint.
  2. `SECTOR_TE_INVERTED_FUNNEL` cylinder edges and `DraxisEffectController` halo ring read visibly as sharp circular edges at oblique angles — soften radial alpha falloff and refine funnel turbulence shader.
  3. Mountain terrain ridges use smooth periodic trig waves — add sharper fBM domain-warped crags/ridges for geological monumentality.
  4. Frame `04-capital-fracture` and `03-vortenbray-closeup` free-camera viewpoints so origami vacuum blossoms and Vortenbray's core eye glow cleanly without bloom blowout or lens clipping.
  5. Mobile narrow viewport (`390×844`) had minor topbar wrap overlap; adjusted `.hud-objective` placement (`top: 112px`) and targeted `124px` clearance.

## Milestones 2 & 3 — Sector Te Visual Refinement, Shared Fleet AI Hardening & Pages Fix (2026-12-09)
- **Sector Te Artistic Visual Refinement Pass (Pre-M4 Gate)**:
  - Upgraded `sectorTeTerrainHeight` to a 5-octave domain-warped ridged multifractal with an open central glacial canyon extending cleanly down beneath the Southern Observatory cliff (`OBSERVATORY_SITE`), revealing a grounded valley metropolis, twin spaceport evacuation cradles, and snow-dusted craggy horizon peaks. Added altitude/radius guards so high-altitude vessels and falling chunks skip terrain queries (`tests/destructionAndEnvironment.test.ts` dropped from >5s timeout to 2.4s).
  - Eliminated foreground grid textures (`LinearFilter` + smooth rock roughness map), removed stray protruding under-deck ribs on the Observatory, pushed the orbital companion crescent high above storm clouds, added camera-altitude cloud plane fade, replaced cylindrical seams with seamless hyperbolic mist walls, rebuilt dual-tier 18-petal cobalt/frost-white origami vacuum blossoms + `lensingPass` subtle refraction, upgraded 6-section naval cruisers + dark gunmetal debris hulls + wispy bow-shock/smoke/spark re-entry trails, and restrained Vortenbray core emissives (`0.45`/`0.95`) so sculptural filaments read without whiteout.
- **M2 Autonomy & UI Hardening**:
  - Added vacuum-blossom telegraph evasion steering (strictly preserving player `hold` orders), split Drakken raiding vs Vortenbray screening, escort counter-interception, `RenderGovernor` rolling `p50/p95` tracking, non-overlapping `.hud-top-stack` layout (`topbarBottom=120 <= objectiveTop=126` on `390×844` mobile), capital subsystem strip, and controls help popover (`?`).
- **GitHub Pages CI Fix**: Quoted workflow `name:` colon in `.github/workflows/deploy-pages.yml` (`YAML OK`) resolving 0s Actions parse failures.

## Milestone 4 — Theater II: Pharos (Siege of the Ruby Eclipse, Year 121) & Multi-Theater Lifecycle (2026-12-09)
- **Canonical Lock Compliance**: Strictly preserved Pharos as a Year 121 assault on an orbital Drakken Forward Node inside the Pharos Nebula with zero Fallenstar Blood Rings, zero Siege Wall geometry, zero Meridian transplants, unlabeled defense elements (`NODE-PYLON-01..06` and `NODE-DEF-01..38`), and unsettled strategic historical finality in Reconstruction aftermath.
- **Pure-TS Orbital Fleet & Zero-G Destruction**: `src/sim/pharosSystem.ts` spawns **320 autonomous vessels** (`6` Administration modular capitals, `96` frigates, `168` interceptors, `6` reserve tenders, `6` hardpoints, `38` node defense craft) running on the shared `60 Hz` deterministic simulation. Fixed `destructionSystem.ts` so orbital theaters maintain `inAtmosphere = false` and `smokeIntensity = 0`, keeping fractured capital chunks in zero-g inertial drift with zero ground impacts, craters, or vacuum blossoms. Caught and fixed `DebrisChunkState.velocity` zero-g sparks in `spacecraftFactory.ts` and multi-tick capital fracture completion in `forcePharosDefeat`.
- **Visual Direction & Polish Pass**: Built `src/theaters/pharos/rubyEclipseSky.ts` (split crimson-ruby vs indigo-violet nebula sky dome, backlit dark occulting Ruby Eclipse corona, 260 basalt/gunmetal orbital fragments, `P`-toggled tactical vector/reticle overlay) and `src/theaters/pharos/forwardNode.ts` (~2,400m axial spine, molten core, 8 biomechanical tendrils, 3 open concentric navigable rings `r=540/760/920`, live hardpoint pylons, and Administration dorsal Observation Deck). During visual inspection of all 7 rendered PNGs, caught and fixed oversized clay-red foreground boulders overlapping the eclipse sightline, oversized far-left observation deck mast clipping, and wrapped mobile HUD text — verified re-rendered PNGs cleanly (`62.82 FPS` SwiftShader, `0` errors).
- **Multi-Theater Lifecycle & Resource Disposal**: Added `mountTheater()` in `src/app.ts` and `setTheater()` in `cameraRig.ts`, cleanly disposing prior theater groups and prior `envMapRT`, clearing pooled debris, and switching lights/occluders/HUD callbacks without memory growth across 5x repeated switches (`geometries=110/textures=34 -> geometries=110/textures=34`).

## Milestone 5 — Theater III: The Aureal Gate (Year 170), Distinct Subsequent Hal'Ven Heliocide & Cosmological Observation (2026-12-09)
- **Canonical Chronology & Shard God Lock**: Enforced Year 170 causal escalation in `src/sim/aurealSystem.ts`: conventional engagement -> Drakken Starsilk weaponization (indirect presentation of the `Shard God` with zero forbidden names or stand-in models) -> distinct subsequent surgical **Hal'Ven Cluster Heliocide** -> `CONTAINMENT ACHIEVED`. Preserved zero Blood Rings, zero Starbinding, and decoupled local rescue Victory/Defeat from immutable cosmic containment.
- **Physical Siege Wall vs Explicit Schematic**: Implemented `src/theaters/aurealGate/aurealGateStructure.ts` (r=560 primary ring + broken outer r=840 crescents + cardinal spires + live `GATE-CONDUIT-01..06` + azure-cyan vertical barcode ribbons + Station HV-88 Observatory deck) and `src/theaters/aurealGate/halvenHeliocideSky.ts` (3,400-star Einstein-deflected extinguishing starfield, primary star collapse + `lensingPass` singularity distortion, molten accretion funnel, curved Star-Knife extraction arcs, and pure-black starless `SiegeWallVoid` with `renderOrder = -18`). Analytical nodes/vectors appear strictly on `P` toggle alongside the explicit `.hud-witness-banner` (`STRATEGIC CONTAINMENT SCHEMATIC — ANALYTICAL OVERLAY (NOT PHYSICAL SPACE)`).
- **Cosmological Observation & Visual Polish Pass**: Added `[4]` / `Digit4` `cosmological` camera mode in `src/camera/cameraRig.ts`. Following E2E visual inspection of 8 rendered PNGs, caught and fixed a regular sinusoidal photosphere checkerboard (upgraded to 3D FBM granulation), straight extraction stems (reshaped to curved helical Star-Knife arcs), sharp distant well edges, bright metallic glare on the HV-88 deck floor, and Playwright HUD DOM sync before banner assertions — verified cleanly across all three theater E2E suites (`24/24` Vitest, `64.53 FPS` Aureal Gate SwiftShader, exact `6x` 3-theater cycle `g=79/t=34 -> g=79/t=34`, `0` errors).

## Milestone 6 — Full Game Modes, War Sandbox + 65-Model Bay, Cinematic Director, Seeded Replay, Procedural Web Audio & Accessibility (2026-12-09)
- **Four Canonical Modes & War Sandbox (`src/sim/simulationEngine.ts`)**: Differentiated `Historical Reconstruction` (canon outcomes), `Tactical Simulation` (deterministic seeded alternative deployments), `War Sandbox` (live squadron spawning up to 480 active vessels, `[0.25, 2.0]` environmental severity scaling across Vortenbray pressure/blossoms and Aureal metric shear, non-locking win/loss evaluation), and `Cinematic Observatory`, clearly labelling every non-canonical run and mode in the HUD & aftermath banner.
- **Seeded Replay & Live Cinematic Director (`src/replay/replayController.ts`, `src/camera/cameraDirector.ts`)**: Built a pure-TS atomic replay tape (`exportTape`, `startPlayback`, command + sandbox-spawn replay) verified bit-for-bit across deterministic seeds (`tests/modesReplayAudioAndBay.test.ts`), alongside a non-resetting Live Director (`KeyC`, `6.5s` shot dwell, `5s` yield on manual input) with deduplicated `EventBookmark` triggers (`lastBookmarkedEventId`) so camera cuts never reset the running simulation.
- **65-Model DRAXIS Inspection Bay & GPU Disposal Fix (`src/assets/inspectionBay.ts`, `src/assets/assetLoader.ts`)**: Exposed all 65 catalog entries with search, canon-tier, environment, and packaged filters, `DraxisAnimator` semantic state selection, wireframe & `Hide CONTEXT_*` inspection toggles, explicit `AssetLoadRejectedError` reporting for all 64 unpackaged entries (zero procedural substitutes), and elevated sky turntable framing (`y=2350`). Fixed a real `+20 textures/cycle` GPU `SkinnedMesh.skeleton.boneTexture` leak in `assetLoader.release()`, dropping Bay load/unload memory delta to exact zero (`g=82/t=55 -> g=82/t=55`).
- **Audio Rights Audit, Procedural Web Audio & Accessibility (`src/audio/soundEngine.ts`, `src/ui/hud.ts`)**: Audited private Starsilk musical ZIPs (`ASSET_INTAKE.md`) and established missing public web redistribution clearance; implemented an opt-in procedural Web Audio score & spatial soundscape (`AudioContext` gated on user gesture, zero `Math.random()`, Music/SFX/Ambience busses, alert ducking, and explicit vacuum sensor-sonification control). Added ARIA labels, keyboard focus rings, sensitivity/reduced-motion/high-contrast settings, and verified 4-tab drawer & `390×844` mobile layout (`29/29` Vitest, `verifyM6Suite.mjs` + all 3 theater regressions `0` errors).

## Milestone 7 — Final Integration, v1.0 Release Packaging, Quality-Tier Benchmarks & Verification (2026-12-09)
- **v1.0 Release Alignment**: Bumped `package.json` and `package-lock.json` to `1.0.0` (`npm audit`: `0` vulnerabilities), updated HUD release pill to `v1.0 RELEASE`, added unified E2E npm scripts (`e2e:sector-te`, `e2e:pharos`, `e2e:aureal`, `e2e:m6`, `e2e:release`), aligned `AGENTS.md`, `ASSET_INTAKE.md`, `GAME_DESIGN.md`, `README.md`, `OPERATIONAL_STATE.md`, and `VALIDATION_REPORT.md` to observed workspace artifacts (removing stale pre-M5 notices and non-existent `env-setup.sh` references; keeping `.agents/environment.json`).
- **Release Benchmark & Sustained Stress Suite (`scripts/e2e/verifyM7Release.mjs`)**: Verified `v1.0 RELEASE` pill, exercised quality tiers in Sector Te under Chromium ANGLE SwiftShader `1440×900` (`low`: `60.53 FPS`, `p50=21.61ms`, `183` draws, `295,528` tris; `balanced`: `60.53 FPS`, `p50=21.61ms`, `183` draws, `295,528` tris; `high`: `p50=16.8ms`, `198` draws, `295,337` tris), confirmed exact `0` GPU leak (`g=81/t=35 -> g=81/t=35`) across sustained multi-theater + mode + Bay + Replay cycles, verified `390×844` mobile zero-overlap across all 3 theaters (`148 <= 154/186`), and re-passed `validate:assets` (`73` files), `29/29` Vitest (`12.14s`), `vite build` (`3.95s`), and all 5 E2E scripts (`0` errors) while keeping `Apple Silicon / Brave` hardware honestly marked `NOT TESTED`.




## STRINGENCY — Cinematography Challenge (`cine.html`)

**Decision.** Ship the cinematography brief as a *separate* Three.js entry point
rather than a fifth game mode, so the shipped theater, HUD, replay and canon stay
byte-identical. `vite.config.ts` gains a second rollup input (`cine.html`).

**Filmed material.** One source-supported sequence only: Pharos, Historical
Reconstruction, seed `20261209`, steps `0 → 2400` of the untouched deterministic
replay (empty command tape). `src/cine/sourceReplay.ts` pre-rolls it through the
shipped `ReplayController` to derive ground truth and verifies that the six
capital fractures keep their exact chronology.

**Recording.** Camera transforms (`position`, quaternion, vertical FOV, focus
distance, flight speed, exact replay step) at a fixed 30 Hz, hard-capped at 60 s
(≤ 1800 samples). No framebuffer video during play; review interpolates the
recorded transforms and steps the authoritative replay to each sample's `step`.
The manifest exports 2 Hz keyframes (editable path) plus the full-rate samples.

**Measurement.** Three layers, all scene data: analytic frustum + readability
gates + occlusion (solid-spine capsules, heavy-hull voxels, authored-mesh
raycasts — never a naive sphere around the hollow rings); a 10 fps footprint
rasterizer with real world-space vessel spheres and depth; and continuity
(jump / p95 angular rate / p95 jerk / longest empty stretch). Every figure is
labelled a heuristic. Absences are reported, never substituted.

**Shipped performances.** Path A (approach / aperture / aft, calm, 6/6) and path
B (penetration / fracture / shroud, punchy, 5/6 with a genuinely absent 12.72 s
fracture) double as the coverage challenge. They differ in coverage by
construction and are re-verified on every `npm run cine:verify`.

**Grading (OMNIPROMPT pass).** The challenge is now computed, not just printed.
On a finished take and on any path in review, three measured dimensions — events
captured, mean framing, p95 jerk — are compared against the *strongest* shipped
figure on each dimension at the same analysed aspect, with ▲ / = / ▼. Ties are
not wins; incompatible aspects are refused rather than compared. The bar for a
take measured at the viewer's aspect is re-measured in the background (~0.18 s
of work deferred off the take-end frame) instead of comparing a 1.78 frame to a
1.6 measurement.

**Stations derived from geometry.** The eight discrete camera stations keep their
authored names and directions but are now placed by perspective maths
(`src/cine/stations.ts`): distance for a target frame fill, clamped into the free
camera envelope, then settled clear of every solid volume. The hand-placed set
framed the Forward Node at 104–168 % of frame height in five of eight stations —
the subject did not fit — and put the "Ring aperture" camera inside the
fore-collar clearance volume. The eclipse-corridor station was renamed honestly
in intent and now has the eclipse 0.00/0.02 NDC away from frame centre, i.e.
actually in shot. `resolveShells` is a fixed point: `resolve(resolve(x))` equals
`resolve(x)`, which the first version was not (it could return a point stuck
inside structure).

**Deterministic rewind.** The core still has no seek, and the cine layer still
does not add one. `src/cine/rewind.ts` checkpoints the simulation state *plus*
the two engine fields that live outside it (PRNG word, bookmark high-water mark)
every 120 steps; restore-then-step is bit-identical to an uninterrupted run,
proved across seven seeks in scrub order. A backwards review seek went from a
full replay from step 0 (~1.4–1.6 s measured) to ~0.12 s, and repeated seeks are
no-ops. Cloning state alone was **not** sufficient: without the PRNG word the
replay diverged.

**Boundaries honoured.** No edits to the game core; no generated events; no
fictional camera vessel in the scene; no deployment, paid compute or generation
APIs. Browser-dependent claims (frame-time p95, `MediaRecorder`, touch input) are
explicitly `NOT TESTED` in this environment, which cannot run Chromium.
