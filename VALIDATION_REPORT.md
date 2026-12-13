# Validation Report — Starsilk: War Across the All (`v1.0.0`)

Honest acceptance evidence against R2 §21 at **M7 Final Release (`v1.0.0`)**. Unexecuted hardware environments and blocked external sources are explicitly recorded as `NOT TESTED` or `BLOCKED`.

- **Remote Verification Environment**: Ubuntu 24.04 x86_64 (2 vCPU, 7.8 GiB RAM), Node v22.23.5, npm 12.2.2, Playwright `1.65.1` + Chromium `1255` (`ANGLE SwiftShader`, WebGL2).
- **Apple Silicon / Brave Hardware Performance**: `NOT TESTED` (no physical Apple Silicon GPU in remote VM; SwiftShader software FPS does not represent Metal/WebGL hardware throughput).

| R2 §21 Area | Final Status (`v1.0.0`) | Verified Evidence & Limitations |
|---|---|---|
| Environment & Repo Setup | `PASS` | Reproducible `.agents/environment.json` valid JSON; `package.json` & `package-lock.json` pinned (`1.0.0`); `npm audit`: `0` vulnerabilities; `tsc --noEmit && vite build` clean (`3.95s`); `.github/workflows/deploy-pages.yml` active. |
| Asset Intake & Provenance | `PASS` | `012_vortenbray.glb` (`7,626,940` B, SHA-256 `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829`), 65-entry registry verified, `009_cloudmaw` `CONTEXT_LANDSCAPE` audited, `026_glacierthroat` baseline vs Blender comparison logged, private audio clearance audited (`ASSET_INTAKE.md`). |
| Public Privacy & Canon Lint | `PASS` | `npm run validate:assets` clean across `73` repository files: zero private Drive URLs/IDs, `.blend` files, or forbidden strings (`WordStreamer`, `17-year`, `Dexter`, `Smudge`). |
| Asset Reuse & 65-Model Bay | `PASS (1 Packaged / 64 Explicitly Rejected)` | `verifyM6Suite.mjs` & `verifySectorTe.mjs`: real `012_vortenbray.glb` loads (`20` meshes, `80,894` tris) with live `DraxisAnimator` node articulation; all 65 catalog entries exposed in Inspection Bay; all 64 unpackaged entries (e.g. `000_the_egg`, `009_cloudmaw`) fail with explicit `CATALOGUED_NOT_PACKAGED` rejection (zero procedural stand-ins); Bay load/unload memory delta exact `0` (`g=82/t=55 -> g=82/t=55`). |
| Theater I: Sector Te (Undated) | `PASS` | `tests/destructionAndEnvironment.test.ts` + `verifySectorTe.mjs`: `315+` active vessels, canyon terrain & Observatory, continuous Vortenbray storm coupling, origami vacuum blossoms, 6-part capital ship fracture + atmospheric re-entry debris (`35` chunks), victory/defeat/restart flows, `0` errors. |
| Theater II: Pharos (Year 121 — Ruby Eclipse) | `PASS` | `tests/pharosTheater.test.ts` (4/4) + `verifyPharos.mjs`: navigable 3-ring Forward Node + Observation Deck, backlit Ruby Eclipse, split crimson/indigo nebula sky, `320` vessels, zero Blood Rings/Siege Wall/Meridian, Year 121 unsettled aftermath, victory/defeat/restart flows, `0` errors. |
| Theater III: Aureal Gate & Hal'Ven (Year 170) | `PASS` | `tests/aurealGateTheater.test.ts` (5/5) + `verifyAurealGate.mjs`: Aureal Gate + Station HV-88 deck, `324` vessels, causal weaponization -> distinct Hal'Ven extraction -> photosphere collapse (`lensingPass` singularity + accretion funnel), pure-black physical Siege Wall, explicit `P`-toggled schematic (`STRATEGIC CONTAINMENT SCHEMATIC — ANALYTICAL OVERLAY`), immutable Year 170 `CONTAINMENT ACHIEVED`, `0` errors. |
| Shard God Approval Ledger & Direct Character Art | `BLOCKED (Indirect Canon Enforced)` | `westkitty/starsilk-canon-approval-ledger` HTTP 403 (`Resource not accessible by integration`). Presented strictly indirectly in Theater III (`REVELATION · WEAPONIZED STARSILK — SHARD GOD VULNERABILITY PROVEN`) with zero fabricated models or `WordStreamer`. |
| Fleet Scale, Formations & Orders | `PASS` | `315+` (Sector Te) / `320` (Pharos) / `324` (Aureal Gate) / up to `480` (War Sandbox) real active simulated vessels (`tests/fleetCommands.test.ts`, `tests/simDeterminism.test.ts`), selection/marquee/control groups (`G1`–`G5`), all 5 formations, all 7 orders. |
| Multi-Stage Destruction Engine | `PASS` | Atmospheric re-entry + terrain impact scars + distinct vacuum-blossom deletion in Sector Te (`destructionAndEnvironment.test.ts`) and true zero-gravity orbital drift (`inAtmosphere=false`, `smokeIntensity=0`) in Pharos and Aureal Gate (`35` detached chunks). |
| 4 Game Modes, War Sandbox, Director & Replay | `PASS` | `tests/modesReplayAudioAndBay.test.ts` (5/5) + `verifyM6Suite.mjs`: `Historical Reconstruction`, `Tactical Simulation`, `War Sandbox` (`324 -> 330` spawned, `[0.25, 2.0]` severity, non-locking outcome, non-canonical badge), `Cinematic Observatory`, non-resetting Live Director (`KeyC`) + live bookmarks (`step=150` preserved), and bit-for-bit fixed-step Replay (`4` cmds, `endStep=45`). |
| Existing Music Archives vs Procedural Web Audio | `PASS (Procedural) / BLOCKED (Archive Redistribution)` | Private Starsilk vocal/stem ZIPs blocked for public web redistribution (`ASSET_INTAKE.md`). Replaced cleanly by opt-in `ProceduralSoundEngine` (`src/audio/soundEngine.ts`, zero `Math.random()`, Music/SFX/Ambience busses, ducking, vacuum sensor-sonification toggle, `ctx=running` verified in E2E). |
| Accessibility, UX & Mobile Viewport | `PASS` | Keyboard camera/command shortcuts, focus outlines, ARIA labels, sensitivity/reduced-motion/high-contrast settings, `390×844` mobile zero-overlap across all 3 theaters (`sector-te` `148 <= 154`, `pharos` `148 <= 154`, `aureal-gate` `148 <= 186`) and open drawer (`drawerWidth=374 <= 390`). |
| Quality Tiers & Sustained Lifecycle (`SwiftShader 1440×900`) | `PASS (Remote)` | `verifyM7Release.mjs`: `low` (`60.53 FPS`, `p50=21.61ms`, `183` draws, `295,528` tris), `balanced` (`60.53 FPS`, `p50=21.61ms`, `183` draws, `295,528` tris), `high` (`362.08 FPS` instantaneous sample / `p50=16.8ms`, `198` draws, `295,337` tris); Sector Te (`64.93 FPS`), Pharos (`67.63 FPS`), Aureal Gate (`64.42 FPS`). Sustained multi-theater + mode + Bay + Replay stress cycle exact `g=81/t=35 -> g=81/t=35`. |
| Local Apple Silicon / Brave Hardware Performance | `NOT TESTED` | Remote Linux sandbox cannot run on physical Apple Silicon / Brave hardware. |
| GitHub Pages Live Deployment | `PASS (M6) / VERIFYING (v1.0)` | M6 (`9f4da27`, workflow `48451997095`) verified live across M6 + all 3 theaters (`0` errors); committing, pushing, and running final `--live` verification on `https://westkitty.github.io/Starsilk-War-Across-the-All/` across all 5 suites for `v1.0.0`. |

## v1.0.1 verification

The post-release branch starts from public M7 commit `cdf7304eb84da64fe941a977e8f79f8024e1117c`. The five-file Antigravity Review diff was unavailable. The fixes were reproduced independently against GitHub's M7 checkout.

| # | Change | Evidence |
|---|---|---|
| 1 | One app frame chain | Calling resume twice on M7 increased pending callbacks from 1 to 3. The candidate stayed at 1. Browser verification covered hold/resume, restart, quality, theater, mode and replay changes, actual WebGL loss/restore and disposal. Disposal left zero app callbacks and canvases. |
| 2 | Wall-clock frame metrics | The governor reports completed windows of at least 2 s with unclamped intervals, nearest-rank p50/p95, sample counts, ≥50 ms stalls and estimated misses against 60 Hz. A controlled 600 ms stall is recorded at full duration. Live simulation still uses its bounded time step. |
| 3 | Reuse previous-position vectors | Across all three seeded scenarios, 320–324 of the original vector objects survived the measured interval. The reference retained zero or one. The candidate kept all 480 at Sandbox capacity. Six paired state fingerprints matched the lifecycle checkpoint after 210 fixed steps. |
| 4 | Compute centroids only for active regroup orders | The normal 320–324-ship opening no longer builds unused centroids. Under 480-ship stress, only the regrouping group contributes. The same six state fingerprints cover regroup behavior. Timings varied by scene and load. |
| 5 | Bound post-processing resolution | Balanced bloom at 960×600 uses a 336×210 bright target versus 480×300 on M7, a 51% pixel reduction. High keeps full bloom resolution at this viewport, and Low disables bloom. One full-screen pass was removed by integrating its finite guard into output. Fixed-view images and timings are reported separately from the render-target savings. |
| 6 | Correct instanced lighting coordinates | Real SwiftShader readback on two instances of the same mesh changed from 19/19 to 255/4 with the emitter next to the first instance. The vertex injection applies batching/instance transforms before the model transform. |
| 7 | Reject invalid lens and HDR inputs | The GPU fixture read back an invalid HDR sample as opaque black while the adjacent valid sample stayed bright. Degenerate lens parameters were discarded. Bloom filters non-finite input before its blur chain. |
| 8 | Preserve the authored Vortenbray rig | Independent placement and animation roots retain the carrier offset, Bay fit scale and accumulated turntable yaw. The approved GLB has no embedded clips. Its named `BODY`, `CORE` and `VORTEX` bones each move under the existing procedural controller. |
| 9 | Share a skin inside each instance | Vortenbray uses one skeleton per instance, with independent bones and disposal between the carrier and Bay. The stress cycle stayed at 81 geometries and 16 textures before and after, versus the prior M7 fixture's 81 and 35. Independently animated materials remain isolated. |
| 10 | Reuse verified bounds and rig radius | Carrier and Bay acquire one decoded template with two bounds scans total, down from two scans per acquisition. The original GLB remains the release asset at 7,626,940 bytes with its verified SHA-256. There is one packaged model and 64 explicitly unavailable entries. |

### Regression findings and limits

- Replay diverged at tick zero because export used the final severity as the initial setting. The candidate records the starting severity and input at the correct boundary, retaining same-tick order, selections, group assignment, action payloads and final-tick commands. Complete state fingerprints matched at six checkpoints across a mode reset. Pharos victory and defeat each reproduced, including outcome data.
- Sector Te cloud entry checked position before integration. A physically crossing chunk now produces exactly one emitter submission. The matched orbital fixtures produced none.
- The M7 Observatory terrain jumped 53.43 m over a 2 cm sample across the plateau join. The blended seam is continuous at the tested joins and the 355 m Observatory reference height is unchanged. Formation fixtures verify distinct horizontal slots, escort shell geometry and all five shapes across 80 slots. Vertical headings already kept distinct slots on M7 under the existing normalization fallback.
- A Sandbox-only capital rig survived reset on M7. The candidate releases world-owned capital and debris objects and their owned resources on reset. The packaged model loads and animates without requiring an embedded clip or an alternate export.
- Apple Silicon and Brave hardware behavior are unverified. Cloud browser results use Linux headless Chromium with ANGLE SwiftShader. Private source approvals and scores were outside this release. Published chronology, physical starless Siege Wall, explicit schematic and indirect Shard God presentation remain governed by `CANON.md`.

### Fixed-view software-renderer comparison

The two production builds were captured in Balanced at 960×600 with seed 20261209, the Observatory camera, 60 fixed simulation steps and then pause. The table uses actual animation-callback intervals from a separate 3 s sampling segment after warm-up. Percentiles are nearest-rank. Misses are estimates against 60 Hz. Sample sizes are small because SwiftShader is slow on this instance.

| Theater | Intervals M7 → v1.0.1 | p50 ms M7 → v1.0.1 | p95 ms M7 → v1.0.1 | Stalls M7 → v1.0.1 | Estimated misses M7 → v1.0.1 | Draws M7 → v1.0.1 |
|---|---|---|---|---|---|---|
| Sector Te | 4 → 5 | 383.3 → 483.4 | 1033.3 → 766.6 | 3 → 5 | 111 → 163 | 194 → 193 |
| Pharos | 7 → 12 | 300.0 → 233.3 | 566.6 → 466.7 | 7 → 11 | 134 → 155 | 222 → 221 |
| Aureal Gate | 12 → 17 | 183.4 → 150.0 | 333.4 → 350.0 | 11 → 16 | 144 → 152 | 152 → 151 |

The fixed-view captures retained the terrain and city silhouette, Ruby Eclipse and forward-node framing, and the Aureal Gate framing. Sector Te shows the intended Vortenbray placement offset. Mean absolute RGB-channel differences averaged under 2 levels of 255 in each paired capture. These short runs show mixed timing results and do not establish a general FPS gain.

### Release gate

Node 22.23.5, npm 12.2.2, pinned dependencies from `npm ci`, Playwright 1.65.1 with standalone Chromium 158 and ANGLE SwiftShader. Asset validation, all 42 unit tests, TypeScript/Vite build, and all five documented browser suites passed. Explicit browser fixtures also passed for WebGL recovery and teardown, instanced lighting and invalid HDR, and continuous rendered terrain with a single consumed atmospheric crossing. The clean install produced byte-identical HTML, CSS, and JavaScript to the browser-tested build. The mobile checks used 390×844.

## STRINGENCY Cinematography Challenge (separate experience, `cine.html`)

Scope: a new, additive cinematography layer on the existing Pharos replay. The
original theater, assets, replay, history and canon are read-only — no file under
`src/sim/`, `src/replay/`, `src/theaters/`, `src/combat/` or `src/visual/` was
modified for this work.

| Item | Status | Evidence |
| --- | --- | --- |
| Source replay chronology unchanged | `PASS` | `npm run cine:verify` → 6 capital fractures at 3.12 / 12.68 / 12.72 / 14.77 / 20.12 / 33.00 s; `SourceReplayOracle` pre-roll equals a fresh `ReplayController` playthrough step for step |
| No generated vessels / incidents / outcomes | `PASS` | filmed tape has an empty command list; ledger holds exactly the 6 shipped fractures |
| Camera recording reproduces the performed shot | `PASS` | 30 Hz transform samples; review pose is driven only by stored samples; parity test at keyframes (rotation error < 0.01°) |
| Different performances → different coverage | `PASS` | path A 6/6 vs path B 5/6 (analytic); A 6/6 vs B 5/6 (10 fps footage raster) |
| Occlusion / missed events genuinely absent | `PASS` | footprint raster stage: path B's 12.72 s fracture never survives occlusion for ≥10 frames — reported, not substituted |
| Occlusion model really removes an on-frame event | `PASS` | unit test: fracture on frame behind the Forward Node spine → 0 visible, all checks occluded; control without proxies → visible |
| Editable shot-path manifest export | `PASS` | `docs/cine/evidence/path-{a,b}-shot-path.json` (2 Hz keyframes + 30 Hz samples + source bounds + metrics) and in-app `⤓ Shot path` |
| Bounded recording | `PASS` | ≤ 60 s / ≤ 1800 samples enforced and unit-tested |
| Challenge actually graded | `PASS` | `src/cine/challenge.ts`; best-shipped-figure bar per dimension, ties ≠ wins, cross-aspect grading refused (5 tests) |
| Review seek exact + bounded | `PASS` | 7 seeks in scrub order bit-identical to an uninterrupted playthrough; backwards seek re-runs ≤120 steps instead of 1,400+; end-of-replay state never cached; repeat seeks are no-ops (7 tests) |
| Eclipse optics match geometry | `PASS` | shadow radius = lens ring source = the 940 m sphere the sky builds (3 tests) |
| Discrete stations frame the subject | `PASS` | 8 stations derived from perspective maths; ≤100 % frame fill, outside all solid volumes, inside camera bounds (8 tests) |
| Shipped evidence immutable under review | `PASS` | baked metrics / disk fixtures / 1.6 aspect pinned; review clock is a fixed point (8 tests) |
| Evaluation hot path | `PASS` | 93.5 → 37–42 µs/sample on the 1,021-sample take, identical coverage output (`docs/cine/evidence/performance.json`) |
| Full regression suite | `PASS` | `npm test` → 86/86 (15 files) |
| HUD + renderer-independent scene graph boot | `PASS` | `tests/cineBootSmoke.test.ts` (jsdom): full HUD, coverage ledger, discrete panel, 161-mesh Forward Node, non-empty instanced fleet |
| Production build (two entries) | `PASS` | `npm run build` → `dist/index.html` + `dist/cine.html` |
| Asset / privacy validation | `PASS` | `npm run validate:assets` → 105 files clean |
| Foreground frame time p95 ≤ 33.3 ms | `NOT TESTED` | no runnable Chromium in this environment (missing NSS/NSPR libs, no mirror access). In-app live p95 instrumentation is implemented for verification on real hardware |
| In-browser interaction / review scrub / touch | `NOT TESTED` | HUD construction and control wiring are covered in jsdom; the rewind itself is bit-exact in Node tests, but real pointer/touch and WebGL frames need a browser |
| Eclipse glint / shadow read better on screen | `NOT TESTED` | radii now provably match the mesh; whether that reads better needs a GPU browser |
| Local video export (`MediaRecorder`) | `NOT TESTED` | runtime probe implemented; cannot be exercised without a browser here |
