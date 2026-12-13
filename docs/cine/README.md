# STRINGENCY — The Impossible One-Take

A separate Three.js **cinematography experience** built on the shipped, deterministic
Pharos theater replay. You fly one continuous camera take through an authoritative
battle you cannot alter, record the actual camera transforms, and get measured —
but honest — coverage of what your footage really contains.

- **Entry point**: `cine.html` (the original game is untouched at `index.html`)
- **Challenge page (GitHub Pages)**: `…/Starsilk-War-Across-the-All/cine.html`
- **Local**: `npm ci && npm run dev` → open `/cine.html`

> Composition, framing, occlusion and continuity numbers below are **heuristics
> computed from scene data**. They are not objective artistic quality scores, and
> they never substitute a shot you did not perform.

---

## 1. The source sequence (unchanged, authoritative)

| Field | Value |
| --- | --- |
| Sequence id | `pharos-siege-20261209-historical-2400` |
| Theater | Pharos — **Year 121**, Siege of the Ruby Eclipse |
| Mode | Historical Reconstruction |
| Seed | `20261209` (the shipped default seed) |
| Bounds | step `0 → 2400` (40.000 s of simulation at a fixed 60 Hz) |
| Command tape | **empty** — the replay is the untouched deterministic run |

`SourceReplayOracle` pre-rolls that exact tape through `ReplayController`, i.e. the
same code path the game uses for replay playback, and records ground truth: every
vessel position per step plus the six source-authored capital fractures.

Verified chronology (identical to the live source replay, `npm run cine:verify`):

| event id | step | sim time |
| --- | --- | --- |
| 623 | 187 | 3.12 s |
| 1796 | 761 | 12.68 s |
| 1806 | 763 | 12.72 s |
| 2024 | 886 | 14.77 s |
| 2185 | 1207 | 20.12 s |
| 2374 | 1980 | 33.00 s |

No vessels, incidents or outcomes are generated anywhere in this experience. The
only invented things are **camera poses** and the UI.

---

## 2. What the camera actually records

Every rendered frame during REC stores one sample at a fixed 30 Hz:

```json
{
  "t": 12.4,                                  // recording clock, s
  "step": 744, "simTime": 12.4,               // exact source replay tick
  "position": [-604.2, 1502.7, 1604.1],       // metres
  "rotation": [-0.05, -0.21, -0.02, 0.976],   // quaternion
  "fov": 52.0,                                 // vertical FOV (focal length)
  "focus": 1704.9,                             // focus pull distance, m
  "speed": 420                                 // free-flight speed, m/s
}
```

- **Bounded**: hard cap `60 s → ≤ 1800 samples`. No framebuffer video is captured
  during play — review playback interpolates the recorded transforms
  (`slerp` for rotation, linear for position) and steps the real replay to each
  sample's stored `step`.
- **Reproduces the shot**: the review camera is placed from the samples themselves
  (see the parity test `interpolated review reproduces the recorded pose exactly`).
  Reviewing the same take twice yields the same frames because the sim is
  deterministic and the transform data is stored, not re-derived.
- **Editable export**: the shot-path manifest carries `keyframes` (2 Hz, the
  editable path) **and** `samples` (30 Hz, exact performed transforms) plus the
  source bounds and the measured coverage.

---

## 3. Controls

| Action | Keyboard | Touch / pointer |
| --- | --- | --- |
| Translate camera | `WASD` / arrow keys | on-screen D-pad |
| Vertical translate | `Q` / `E` | ⤒ / ⤓ pad buttons |
| Look | drag | drag / one-finger drag |
| Focal length | wheel · `[` `]` | ＋ / － focal buttons · pinch |
| Focus nearest on-frame source event | `F` | `F` pad button |
| Record one-take (start/stop) | `R` | `● REC` |
| Review last take | `V` | `▶ Replay` |
| Restart source replay | `X` | `⟲ Restart` |
| Pause replay clock (camera stays live) | `Space` | `❚❚ Pause` |
| Framing guides + guides label | `G` | `Composition` |
| Reduced camera motion | `M` | `Reduced motion` |
| Stable camera (damped look) | `K` | `Stable cam` |
| Discrete placement mode | `Tab` (cycle `1–8`) | `1.`…`8.` station buttons |
| Shot list | `L` | scroll the Performances card |
| Export shot-path manifest | `O` | `⤓ Shot path` |
| Help | `H` | — |

`prefers-reduced-motion` is honoured on boot (reduced translation speed and look
gain, larger recording hysteresis). Reduced motion and stable-camera are pure
*camera response* switches: the recorded transforms are whatever you actually
performed, so the shots stay verifiable either way.

---

## 4. Coverage measurement (how the numbers are produced)

Three independent layers, all measured from scene data — never asserted:

1. **Analytic tracking** (`src/cine/coverage.ts`, live during REC and in review).
   For each source event: frustum test → readability gate (apparent subject size
   must be 5 %–160 % of frame height) → centring score → occlusion test.
   *An event is only counted after its own source step exists.*
   Occlusion = analytic capsules (the solid **Forward Node axial spine**, plus
   heavy capital hulls found in a voxel grid along the sight-line) **and**
   raycasts against the 161 authored Forward Node meshes. The rings are hollow
   tori and are deliberately *not* modelled as solid spheres.
2. **Footage rasterization** (`scripts/cine/filmSourceReplay.ts`). The performed
   take is rasterised at 10 fps with real world-space geometry — every vessel as a
   sphere at its simulated radius, the spine as true capsules — in a depth buffer.
   An event counts as **in the footage** only if its own pixels survive occlusion
   for ≥ 10 frames *and* span at least 3.5 % of a frame. This is the strict
   "was it actually in the picture" test.
3. **Continuity** — largest inter-sample camera jump, p95 angular rate (deg/s),
   p95 jerk (deg/s³ from successive key rotations), longest continuous stretch
   where no source event reads on frame.

Absences are reported, never repaired: `docs/cine/evidence/measured.json` lists
which events each performance genuinely missed and why they are absent.

---

## 5. The two performed paths (shipped, reviewed, exported)

Both are 34.0 s one-takes, expanded to 1021 samples at 30 Hz from editable
keyframes, and evaluated at the 1440×900 recording aspect.

### Performed path A — approach / aperture / aft
Establishing approach → fore-collar skim → upper-vector track → tight core push-in
→ wide ring close. Calm, measured, low jerk.

| Metric (heuristic) | Value |
| --- | --- |
| Events framed (analytic) | **6 / 6** |
| Events in footage (raster, ≥10 frames) | **6 / 6** |
| Mean framing score | 0.669 |
| p95 angular rate | 18.14 °/s |
| p95 jerk | 9.69 (deg/s³ · 10³) |
| Occluded share of checks | 0.1 % |
| Longest stretch with nothing in frame | 8.7 s |
| Biggest inter-sample jump | 30.7 m |

### Performed path B — penetration / fracture / shroud
Lower penetration lane → rise through the citadel ring → hard crane to the
fore-collar fracture → upper fracture catch → citadel skim → low aft shroud →
late crane to the 33.0 s aft fracture. Faster, punchier, and it **loses an event**.

| Metric (heuristic) | Value |
| --- | --- |
| Events framed (analytic) | **5 / 6** |
| Events in footage (raster) | **5 / 6** — 12.72 s fracture genuinely absent |
| Mean framing score | 0.607 |
| p95 angular rate | 70.40 °/s |
| p95 jerk | 202.14 (deg/s³ · 10³) |
| Occluded share of checks | 27.7 % |
| Longest stretch with nothing in frame | 4.57 s |
| Biggest inter-sample jump | 47.9 m |

**Different performances → different coverage**, both by construction and by
measurement: A captures the 12.72 s fracture (17 raster frames), B never sees it;
B catches the 33.0 s aft fracture that A's calm wide close leaves out of frame.

The two paths **are** the challenge, and the build now grades it. On a finished
take (and on any path in review) the Coverage card shows three measured rows —
events captured, mean framing, p95 jerk — each against the **strongest** shipped
figure on that dimension, with ▲ / = / ▼. Nothing is averaged into a friendly
score, and nothing is invented: the bar *is* what a performed path in this build
achieved at the same analysed aspect.

> The honest baseline: path A sets the capture and framing bar (6/6 at 0.669),
> path B sets the smoothness floor for a wide chase but its p95 jerk (202) is far
> worse than A's (9.69), so the jerk bar is A's 9.69 — a genuinely hard number
> that a free-flown take will usually miss. The HUD says so with a ▼ rather than
> hiding it.

---

## 6. Acceptance evidence

| Requirement | Evidence |
| --- | --- |
| Camera recording reproduces the performed shot | stored 30 Hz transforms; review is driven only by them; parity test at keyframe times |
| Replay events and chronology unchanged | oracle pre-roll equals a fresh `ReplayController` run, step for step; the six fractures keep their exact times; tape has no commands |
| Occlusion and missed events genuinely absent | raster footage stage + occlusion test: path B's 12.72 s event is missing from its footage, and reported as missing |
| Different performances → different coverage | A 6/6 vs B 5/6 (analytic), A 6/6 vs B 5/6 (raster), different captured sets |
| Export an editable shot-path manifest | `docs/cine/evidence/path-{a,b}-shot-path.fixture.json` (2 Hz keyframes + 30 Hz samples + per-event ledger), plus in-app `⤓ Shot path` download of your own take |
| Local video export only if verified | probe-gated at runtime (`MediaRecorder` + `canvas.captureStream`); in this Linux software-rendered verification environment it reports **NOT SUPPORTED / NOT VERIFIED** rather than pretending |
| Performance target | foreground frame time is measured live (p95 over a 240-frame window, target ≤ 33.3 ms). See §8 for what this environment can and cannot prove. |
| Challenge is actually graded | `src/cine/challenge.ts` + `tests/cineChallenge.test.ts`: per-dimension comparison against the best shipped figure, ties not counted as wins, incompatible aspects refused, and a Δ shown against the real baked metrics |
| Review scrubbing is exact and fast | `tests/cineRewind.test.ts`: 7 seeks in scrub order land bit-identical (state + PRNG + bookmark counter) to an uninterrupted playthrough; a backwards seek re-runs ≤ 120 steps instead of replaying from step 0 |
| Eclipse optics match the geometry | `tests/cineEclipseOptics.test.ts`: shadow radius and lens ring are read from the 940 m occulting sphere that `createPharosRubyEclipseSky` builds, not typed in |
| Discrete stations are actually usable | `tests/cineStations.test.ts`: all 8 frame the node (≤100 % of frame height; the hand-placed set put 5 of 8 at 104–168 %), none inside solid geometry, all inside the free-camera bounds, and the eclipse corridor shot has the eclipse in frame |
| Shipped evidence cannot be overwritten by viewing | `tests/cineEvidenceIntegrity.test.ts`: baked metrics, on-disk fixtures and the 1.6 canonical aspect stay identical; review points are fixed points of the interpolated clock |

Automated checks:

```bash
npm run cine:verify     # offline evidence pipeline: chronology, coverage, footage, absences
npx vitest run tests/cineCinematography.test.ts   # 12 focused cinematography tests
npx vitest run tests/cineRewind.test.ts tests/cineChallenge.test.ts tests/cineEclipseOptics.test.ts
npm test                # full suite (86 tests across 15 files)
npm run build           # tsc --noEmit && vite build (both entries)
```

---

## 7. Boundaries respected

- Original theater, assets, replay, history and canon are **read-only**: the
  experience imports `SimulationEngine`, `ReplayController`, the Pharos theater
  builders, the fleet visual engine and the shared light rig; nothing in
  `src/sim`, `src/replay`, `src/theaters`, `src/combat`, `src/visual` was edited.
  The one addition in `src/theaters/pharos/rubyEclipseSky.ts` is a
  **read-only exported number** (`eclipseOccultRadius`), so the rest of the UI can
  size effects from the mesh instead of duplicating a constant. No geometry,
  material, shader or timing in that file changed.
- **Rewind does not touch the core.** `src/cine/rewind.ts` is additive: it clones
  the simulation state plus the two engine fields that live outside it (PRNG word
  and bookmark high-water mark) and replays at most one checkpoint spacing.
  `SimulationEngine` and `ReplayController` are used exactly as shipped — that
  was the deciding constraint, because the core has no public seek and adding one
  would have meant editing the game.
- No new historical events, vessels, objectives or canonical outcomes.
- No fictional camera vessel is added to the scene — the camera is operator-free
  and no ship, drone or rig geometry is rendered.
- Canon: Pharos / Year 121 language only; no Sector Te date; no Blood Rings; the
  Shard God is not depicted (not part of this theater's filmed material); no
  mascots.
- No paid compute, generation APIs, deployment or external uploads.

## 8. Limitations (explicit)

- **No GPU browser in this environment.** The sandbox has no runnable Chromium
  (missing NSS/NSPR libs, no package mirror access), so anything that needs a real
  WebGL context — the shaded frame, the live 30 Hz recorder under a real frame
  clock, pointer/touch input, p95 foreground frame time and `MediaRecorder` video
  export — is **NOT TESTED** here.
- **What *is* tested in a DOM environment** (`tests/cineBootSmoke.test.ts`, jsdom):
  the complete HUD builds, event/coverage ledger rows render (captured vs
  `not in footage`), the discrete-placement panel, review scrub control with
  `aria-label`, and the renderer-independent scene graph — the authored Forward
  Node (161 meshes) and Pharos sky build, and the fleet visual engine produces
  non-empty instanced fleets. Plus everything pure: simulation, replay parity,
  authored-mesh raycasts, projection, framing, occlusion, recorded transform
  replay and the exported manifests.
- Frame-time figures must be re-measured on target hardware; this environment
  could not run the renderer at all. The ≤ 33.3 ms target is instrumented in-app
  (live p95, colour-coded) so it can be verified where a GPU exists.
- **Rewind memory is real and bounded, not free.** 20 checkpoints × 0.21 MB ≈
  4.2 MB plus a 2.8 ms clone every 120 steps (twice a second of source clock).
  The 2.8 ms is inside one frame budget but it is not zero; it was accepted
  because the alternative is a 1.4 s stall on a backwards scrub. If the fleet
  grows, the spacing should grow with it — `CHECKPOINT_SPACING_STEPS` is the one
  knob and `MAX_CHECKPOINTS` caps the memory.
- **Lens and shadow changes are code-verified, not visually verified.** The radii
  now match the geometry (`tests/cineEclipseOptics.test.ts`), but whether the
  glint *reads* better on screen is **NOT TESTED** here — no GPU browser.
- The cost figures in `docs/cine/evidence/performance.json` are from Node on this
  build machine. The "before" numbers were measured on the same machine with the
  same harness immediately before the change; they are comparative, not
  absolute, and will differ on target hardware.
- Occlusion is a geometric model (capsules + authored-mesh raycasts + vessel
  voxels), not a pixel-truth test of the final shaded image.
- Coverage uses 200 m coverage radii around capital-fracture event positions and
  treats an event as captured when its centre is on frame, unoccluded and its
  apparent size is readable.
- One implementation pass plus one bounded repair pass were used, per the brief.

Machine-readable evidence lives in [`docs/cine/evidence/`](./evidence):
`source-replay.json` (verified chronology + ground-truth events),
`preset-metrics.json` (baked runtime metrics),
`measured.json` (analytic + footage + continuity + listed absences),
`path-a-shot-path.fixture.json` / `path-b-shot-path.fixture.json`
(the two performed camera performances as editable manifests).

Your own exported manifest has the same shape as those fixtures, so it can be
diffed, re-scored or replayed offline.
