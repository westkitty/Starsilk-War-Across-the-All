# Asset Intake & Provenance Ledger (Public-Safe)

This ledger tracks every donor source, asset comparison, verification status, `CONTEXT_*` inspection decision, and redistribution status for **Starsilk: War Across the All**. Private Drive file IDs, raw reference plates, unpublished manuscripts, and editable `.blend` masters remain strictly outside this public repository.

## 1. Status Taxonomy

- `DISCOVERED`: Located in donor repository or private archive.
- `METADATA_MATCHED`: Registry metadata and byte sizes align with source inventory.
- `BYTES_VERIFIED`: Binary download/copy checked with SHA-256 and `gltf-transform inspect`.
- `REVIEWED`: Inspected visually/structurally for geometry, hierarchy, sockets, `CONTEXT_*` nodes, and canon compliance.
- `INTEGRATED`: Imported into `public/assets/` and wired to `src/assets/assetLoader.ts`.
- `RUNTIME_PASS`: Loaded, animated, rendered, and disposed cleanly inside WebGL2 runtime tests.
- `BLOCKED` / `REJECTED`: Missing runtime files, missing distribution rights, or unverified provenance.

## 2. Verified Donor Repositories

| Donor Repository | Verified Commit SHA | License / Authority | Reused Subsystems |
|---|---|---|---|
| `westkitty/Starsilk-The-Living-All` | `eff7a04aa94de49079baf92ceade01fbf8cfa2a0` | Author-owned Starsilk project (`private` package; same owner/studio) | `012_vortenbray.glb`, `public/draxis/registry.json`, `src/visual/*`, `src/draxis/*`, `src/scene/spacecraftMeshes.ts` design language |
| `westkitty/Starsilk_Character_Dossier` | `a3f6a32dd86da4054d6dbd6334a6408e7398e84` | Author-owned governing lore | `src/canon/invariants.json`, `src/chronology/events.json` |
| `westkitty/Heliocide_Viewer` | `77199d62445f038b8eacad85639067bb0e609a37` | Author-owned Starsilk project | `CANON.md`, star collapse / lensing / starless Siege Wall concepts (integrated M5) |
| `westkitty/Heliocide_Viewer_dexgpt` | `c8190b177e279c864f4f0460a9c4f65de7aa3606` | Author-owned Starsilk project | Compact timeline/shader comparison (integrated M5) |
| `westkitty/Drakken_Lineage` | `3b4091664ef3acf6c7e9ac92f9a4f61ef9439340` | Author-owned canonical strain registry | Family/canon-tier taxonomy (58 strains + Origin entities + variants) |
| `westkitty/the-sixth-month-orbital-tomb` | `083ab8b8544fde06cc93867749e0e2b25916d3c1` | Author-owned Three.js project | Structural separation VFX & touch gesture disambiguation techniques |
| `westkitty/3js-VFX-platform` | `674d8523292a13aef843133db8d71fa6a6fe4d94` | Author-owned Three.js VFX library | Pooled multi-stage damage & beam patterns |
| `westkitty/museum-of-me-vnext` | `6d5584588afbde5a06764b092b291e9e5612479b` | Author-owned Three.js project | Elevated observatory terrace construction technique only (no museum/pet content) |
| `westkitty/Planet-Forge` | `4755edaa01992437d06f0554e0341555e1d5bf9e` | Author-owned Three.js project | Mountain terrain/surface framing technique only |
| `westkitty/starsilk-canon-approval-ledger` | *HTTP 403 (inaccessible)* | Private ledger | **BLOCKED**: direct named character visuals withheld; indirect Shard God presentation used in Theater III. |

## 3. Primary Runtime Intake (M0)

### 3.1 `012_vortenbray.glb` (Sector Te Centerpiece)
- **Source**: `Starsilk-The-Living-All@eff7a04aa94de49079baf92ceade01fbf8cfa2a0:public/models/drakken/012_vortenbray.glb`
- **Status**: `BYTES_VERIFIED` -> `RUNTIME_PASS` (verified in WebGL2 across M1–M7)
- **Bytes**: `7,626,940`
- **Source & Runtime SHA-256**: `8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829` (byte-identical)
- **glTF Inspection**: glTF 2.0 (`Khronos glTF Blender I/O v5.2.41`), root `VB_Rig`, 21 nodes, 16 skinned meshes (`VB_CloudCrown`, `VB_Core_Eye`, `VB_Core_Glow`, `VB_GoldFilament_*`, `VB_LayerA..C_Strand*`, `VB_Trumpet_Inner`, `VB_Trumpet_Outer`), 9 materials (`KHR_materials_emissive_strength`), 80,894 triangles, 0 embedded animations, 0 `CONTEXT_*` nodes.
- **Bounds**: `min [-6.24952, 0.07, -6.43195]` to `max [6.49059, 8.18055, 6.38484]`; canonical scale `950 m` (`scaleIsEstimated: true`).
- **Visual Reference Grounding**: Private Sector Te & Vortenbray reference plates inspected prior to M1; model carries golden concentric filament helices (`VB_GoldStream`), slate/teal storm crowns, and cyan emissive eye/core emitters matching the fractal-helix weather-mind design.
- **Animation Policy**: No embedded skeletal clips exist in the GLB (`embeddedAnimations: []`). Driven at runtime by `DraxisAnimator` (`vortex_column` motion profile) + `DraxisEffectController` (`barometric_vortex`) + custom geometric lightning & cloud inversion.

### 3.2 DRAXIS 65-Entry Registry (`public/assets/draxis/registry.json`)
- Preserves all **65** entries from `Starsilk-The-Living-All@eff7a04aa94de49079baf92ceade01fbf8cfa2a0`:
  - `canon-core-35`: 35
  - `canon-locked-expansion`: 2 (`029_ringthroat`, `044_gorevault`)
  - `origin-companion`: 2 (`000_the_egg`, `059_mother`)
  - `provisional-expansion`: 21
  - `experimental-variant`: 5
- Every entry carries an explicit `runtimeStatus`:
  - `RUNTIME_PACKAGED` (`012_vortenbray` in M0/M1)
  - `CATALOGUED_NOT_PACKAGED` (remaining 64 entries until needed in later milestones/Sandbox; loader explicitly rejects un-packaged runtime loads rather than substituting generic stand-ins).

## 4. `CONTEXT_*` Node Audit Across All 65 Donor GLBs

Before deciding any node stripping/hiding policy, all 65 `.glb` binaries in `Starsilk-The-Living-All@eff7a04aa94de49079baf92ceade01fbf8cfa2a0` were parsed directly via GLB JSON chunk inspection:

| Model File | `CONTEXT_*` Nodes Found | Actual Node Purpose | Runtime Policy |
|---|---|---|---|
| `009_cloudmaw.glb` | `CONTEXT_LANDSCAPE` (`CONTEXT_LANDSCAPE_mesh`) | 6 km authoring terrain backdrop used only during original studio staging | **Preserve in source GLB**; hide by default during active battlefield/airspace placement (`hideContextNodes: true`), allow Inspection Bay toggle for provenance inspection. |
| All other 64 GLBs (including `012_vortenbray.glb`) | None (`[]`) | N/A | Loaded verbatim with all authored geometry intact. |

## 5. Authored Alternative Comparison (Quarantined)

Per R2 §6, authored alternatives from private production archives must never silently overwrite Living All runtime assets. A side-by-side binary and glTF inspection was conducted in private quarantine for **026 Glacierthroat**:

| Metric | Living All Runtime (`026_glacierthroat.glb`) | Quarantined Archive Master (`DRK_026_Glacierthroat.glb`) |
|---|---|---|
| Byte Size | `158,800` bytes | `2,687,128` bytes |
| SHA-256 | `77341acb08ff9529a5aeb57429b4e2e5ee72ed2bfc9f2ee5b761eb13ba372d33` | `4a56b0b475a6c0a4a5316caa077f96a76fa5f48cb8a25b84938d6286494beca1` |
| Generator | `THREE.GLTFExporter r174` | `Khronos glTF Blender I/O v5.2.41` |
| Root / Topology | `026_GLACIERTHROAT`, 41 nodes, 25 meshes, 3,380 triangles | `GT_Rig`, 20 nodes, 14 skinned meshes, 24,632 triangles |
| Materials / Textures | 4 materials, 0 textures | 7 materials, 2 embedded textures |
| Sockets / Clips | `SOCKET_intake`, `SOCKET_discharge`, `SOCKET_contact`; 0 clips | `GT_Rig` armature bones; 0 clips |

**Decision**: Keep both separate in provenance records. `026_glacierthroat.glb` remains the lightweight Living All runtime baseline; `DRK_026_Glacierthroat.glb` is held in private quarantine and would only be packaged as a named alternate Sandbox variant if a cryogenic theater/mode explicitly requires its higher-detail Blender rig and embedded textures.

## 6. Unavailable / Blocked / Deferred Assets

- **Character Art / Shard God Visuals (`starsilk-canon-approval-ledger`)**: `BLOCKED` (HTTP 403). Indirect presentation active in Theater III.
- **Third-Party Crew / Unrelated Donor Meshes** (`the-sixth-month-orbital-tomb` crew GLBs, `Shardling_Gallery`): `REJECTED` (unrequired / outside theater canon).
- **Starsilk Musical Score Packages & Donor Audio Repositories**: `AUDITED — BLOCKED FOR PUBLIC REDISTRIBUTION`:
  - Audited `STARSILK_MUSICAL_ASSET_INDEX.md` covering eight archived source packages (`STARSILK_MUSICAL_01_CORE_SCORE_2026-10-27.zip` through `05_REFERENCES_AND_LYRICS`, stored privately outside Git): full-mix entries contain complete vocal performances; `musical_motifs_and_themes/audition_candidates/*.wav` are documented as 18-second full-mix excerpts rather than isolated instrumental stems; the single exported instrumental WAV (`not_yours_to_take_instrumental.wav`) carries an explicit caveat regarding unverified residual vocal bleed; and no isolated public web-redistribution license clears packaging these recordings into public `dist/`.
  - Audited public donor repositories: `westkitty/Starsilk_Leitmotif_Genome` (`README.md` documents zero ingested corpus / zero confirmed musical genes) and `westkitty/audiodrama_heliocide` (`license: null`, screenplay dialogue unsuitable as score).
  - **Resolution**: Adopted original opt-in procedural Web Audio API synthesis and spatialized sensor sonification in `src/audio/soundEngine.ts` (zero `Math.random()`, separate Music / SFX / Ambience gains, alert ducking, and graceful silent playback), aligned with `westkitty/Heliocide_Viewer/src/audio/SoundSystem.ts`.
