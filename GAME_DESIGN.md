# Game Design — Starsilk: War Across the All

## 1. Core Gameplay Loop

1. **Enter Theater & Mode**: Choose theater (**Sector Te**, **Pharos**, **Aureal Gate**) and mode (**Historical Reconstruction**, **Tactical Simulation**, **War Sandbox**, **Cinematic Observatory**).
2. **Command Live 300+ Vessel Battle**: Inspect the live 3D battlefield from ground Observatory, Fleet Command, or Free Cinematic camera. Select individual units, marquee groups, formation squads, or control groups (`1–5`) and issue real-time orders (`Move`, `Attack`, `Escort`, `Patrol`, `Hold`, `Retreat`, `Regroup`) across 5 geometric formations (`Line`, `Wedge`, `Screen`, `Dispersed`, `Escort`).
3. **Adapt to Environmental & Structural Warfare**: Read pressure overlays, telegraph rings, and frontline geometry; route vulnerable convoys clear of atmospheric/stellar hazards; exploit capital-ship component weaknesses (`prow`, `weapons`, `port_engine`, `starboard_engine`, `sensors`, `spine`).
4. **Witness Emergent Spectacle**: Observe real-time multi-stage capital fractures, huge detaching hull sections, atmospheric re-entry lighting clouds and terrain, vacuum-blossom deletions, or Starsilk weaponization & Hal'Ven star collapses without leaving the live simulation.
5. **Resolve & Review**: Achieve or fail local tactical objectives (separate from immutable historical outcomes in Reconstruction), inspect the live aftermath scoreboard, replay/continue free observation, or restart cleanly.

*Zero puzzles, zero matching/unlock gates, zero RPG loot/XP filler.*

## 2. Three Distinct Theaters

| Theater | Setting & Historical Lock | Environmental Warfare | Local Objective & Resolution | Signature Moment |
|---|---|---|---|---|
| **I. Sector Te — The Airwars** | Undated incident; inhabited mountainous world, elevated command observatory, layered cloud decks, orbital corridor | Real `012_vortenbray` GLB driving CPU/GPU barometric vortex, wind shear, cloud inversion, geometric lightning, and telegraphed **Vacuum Blossoms** | Maintain evacuation corridor & escort `civ_evac_liner` convoys above stratospheric hazards (`evacTarget` survived vs transport loss defeat) | Crippled capital cruiser fractures into 6 glowing chunks descending through folded cloud decks while separate vacuum blossoms cleanly delete exposed craft |
| **II. Pharos — Siege of the Ruby Eclipse** | Year 121; Pharos Nebula & monumental navigable Drakken Forward Node (no Fallenstar Blood Ring) | Ruby Eclipse directional occlusion, orbital debris collision hazards, node suppression crossfire | Multi-vector coordinated penetration/assault & withdrawal/holding conditions; unsettled wider history preserved | Capital cruiser suffers progressive asymmetric failure; massive severed sections drift past the towering Forward Node silhouette |
| **III. Aureal Gate & Hal'Ven Heliocide** | Year 170 Aureal Gate battle transitioning explicitly to the separate Hal'Ven Cluster response | Degrading tactical sensors -> distinct Starsilk barcode-ribbon weaponization -> sequential Hal'Ven gravitational collapses & lensing | Rescue/withdrawal of surviving craft before local gate collapse; immutable historical containment (`CONTAINMENT ACHIEVED`) | Irreversible transition from fleet combat to cosmological helplessness as Hal'Ven stars collapse into black holes, carving an irregular starless **Siege Wall** |

## 3. Fleet Classes & Support Categories (≥ 300 Autonomous Vessels)

- **Interceptor** (`interceptor`): High speed/agility, tight escort & strike screening, vulnerable to sustained flak and barometric shear.
- **Line Vessel / Frigate** (`line`, derived from `adm_aegis_frigate`): Balanced rail-lance broadsides, durable screen formation anchor.
- **Capital Cruiser** (`capital`, evolved from `adm_bastion_cruiser`): High inertia, heavy batteries, 6 independently damageable structural sections (`prow`, `weapons`, `port_engine`, `starboard_engine`, `sensors`, `spine`), explicit fracture seams & multi-stage detachment.
- **Supporting Categories**: Civilian Evacuation Liner (`evac_liner`), Civilian Bulk Freighter (`freighter`), Orbital Defense Bastion (`defense_platform`), Drakken Atmospheric/Orbital Nodes (`drakken_skirmisher`) plus hero Drakken entities (`012_vortenbray`, etc.).

## 4. Camera Modes & Controls

- **`[1]` Observatory**: Ground/terrace perspective anchoring astronomical scale (mouse/touch drag look, wheel FOV zoom).
- **`[2]` Fleet Command**: High tactical camera with WASD/arrow/right-drag pan, orbit, scroll zoom, left-click & drag-marquee selection, right-click context orders.
- **`[3]` Free Cinematic**: Smooth 6-DOF free flight (`WASD`, `Q/E`, mouse look, `F` focus/follow target or wreckage chunk).
- **`[4]` Cosmological Observation** *(Aureal/Hal'Ven aftermath, M5)*: Wide galactic-scale view showing starless Siege Wall vs labelled schematic toggle.
- **HUD Shortcuts**: `H` Hide HUD, `P` Pressure/Hazard Overlay, `Space` Pause simulation (camera stays free!), `R` Restart scenario, `Shift+D` Developer Diagnostics.
