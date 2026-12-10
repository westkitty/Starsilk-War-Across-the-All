import { clamp, type SeededRng, type Vec3 } from './prng';
import type {
  AurealEventState,
  AurealPhaseId,
  Faction,
  FormationType,
  OrderType,
  SimulationState,
  VesselClass,
  VesselState,
} from './types';

export const AUREAL_GATE_CENTER: Vec3 = { x: 0, y: 1200, z: -380 };
export const AUREAL_STAR_POS: Vec3 = { x: 0, y: 1260, z: -5600 };
export const AUREAL_OBSERVATORY_SITE: Vec3 = { x: 0, y: 1240, z: 2150 };
export const AUREAL_RESCUE_CORRIDOR_Z = 1950;

export const AUREAL_CONDUIT_OFFSETS: readonly { label: string; offset: Vec3 }[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
  return {
    label: `GATE-CONDUIT-0${i + 1}`,
    offset: {
      x: Math.cos(ang) * 520,
      y: Math.sin(ang) * 520,
      z: 0,
    },
  };
});

export type AurealVesselBuilderFn = (
  id: number,
  callsign: string,
  vesselClass: VesselClass,
  faction: Faction,
  position: Vec3,
  heading: Vec3,
  groupId: number,
  formationSlot: number,
  formation: FormationType,
  order: OrderType,
  orderTarget: Vec3,
  rng: SeededRng,
) => VesselState;

export function createInitialAurealState(): AurealEventState {
  return {
    phase: 'conventional',
    phaseTime: 0,
    weaponizationProgress: 0,
    extractionProgress: 0,
    collapseProgress: 0,
    siegeWallProgress: 0,
    sensorDegradation: 0,
    gateCenter: { ...AUREAL_GATE_CENTER },
    starPosition: { ...AUREAL_STAR_POS },
    historicalStatusLine: 'YEAR 170 · AUREAL GATE ENGAGEMENT',
    rescuedCount: 0,
    rescueTarget: 8,
    lostRescueShips: 0,
    maxLostRescueShips: 9,
    weaponizationFired: false,
    collapseFired: false,
  };
}

/**
 * Spawns 324 autonomously simulated vessels for Year 170 Aureal Gate:
 * - 6 Administration Modular Capital Cruisers (Groups 1 & 2)
 * - 96 Administration Line Frigates (Groups 1..3)
 * - 164 Administration Interceptors (Groups 1..4)
 * - 18 Emergency Rescue / Command-Courier Vessels (10 evac_liner + 8 freighter, Group 5)
 * - 4 Administration Gate Defense Bastions (Group 1)
 * - 6 Drakken Starsilk Conduit Relays (GATE-CONDUIT-01..06, Group 9)
 * - 30 Drakken Assault Elements (AUR-DRK-01..30, Group 9)
 */
export function populateAurealFleet(
  state: SimulationState,
  rng: SeededRng,
  makeVessel: AurealVesselBuilderFn,
): void {
  state.vessels = [];

  const conduitWorldPositions = AUREAL_CONDUIT_OFFSETS.map((c) => ({
    x: AUREAL_GATE_CENTER.x + c.offset.x,
    y: AUREAL_GATE_CENTER.y + c.offset.y,
    z: AUREAL_GATE_CENTER.z + c.offset.z,
  }));

  // 1. 6 Administration Modular Capital Cruisers flanking the Gate approach
  const capSpecs: Array<{ pos: Vec3; target: Vec3; gId: number; name: string }> = [
    { pos: { x: -420, y: 1460, z: 680 }, target: conduitWorldPositions[2], gId: 1, name: 'ADM-AUR-01 Sovereign Veil' },
    { pos: { x: 420, y: 1460, z: 720 }, target: conduitWorldPositions[0], gId: 1, name: 'ADM-AUR-02 Solstice' },
    { pos: { x: 0, y: 1680, z: 960 }, target: conduitWorldPositions[1], gId: 1, name: 'ADM-AUR-03 Aureal Spire' },
    { pos: { x: -460, y: 940, z: 760 }, target: conduitWorldPositions[3], gId: 2, name: 'ADM-AUR-04 Cordon Watch' },
    { pos: { x: 460, y: 920, z: 800 }, target: conduitWorldPositions[5], gId: 2, name: 'ADM-AUR-05 Iron Accord' },
    { pos: { x: 0, y: 840, z: 1020 }, target: conduitWorldPositions[4], gId: 2, name: 'ADM-AUR-06 Sanctuary Gate' },
  ];

  for (let i = 0; i < capSpecs.length; i++) {
    const spec = capSpecs[i];
    state.vessels.push(
      makeVessel(
        state.nextId++,
        spec.name,
        'capital',
        'administration',
        spec.pos,
        { x: (spec.target.x - spec.pos.x) * 0.001, y: (spec.target.y - spec.pos.y) * 0.001, z: -1 },
        spec.gId,
        i % 3,
        'wedge',
        'attack',
        spec.target,
        rng,
      ),
    );
  }

  // 2. 96 Administration Line Frigates across Groups 1..3
  for (let i = 0; i < 96; i++) {
    const gId = (i % 3) + 1;
    const capAnchor = capSpecs[i % capSpecs.length];
    const spreadX =
      gId === 3 ? (i % 2 === 0 ? -760 : 760) + rng.range(-240, 240) : capAnchor.pos.x + rng.range(-460, 460);
    const pos: Vec3 = {
      x: spreadX,
      y: clamp(capAnchor.pos.y + rng.range(-240, 240), 540, 1920),
      z: capAnchor.pos.z + rng.range(-360, 420),
    };
    const tgt = conduitWorldPositions[i % conduitWorldPositions.length];
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-FRG-${String(i + 1).padStart(3, '0')}`,
        'line',
        'administration',
        pos,
        { x: rng.range(-0.15, 0.15), y: 0, z: -1 },
        gId,
        Math.floor(i / 3),
        gId === 3 ? 'screen' : 'line',
        gId === 3 ? 'escort' : 'attack',
        tgt,
        rng,
      ),
    );
  }

  // 3. 164 Administration Interceptors across Groups 1..4
  for (let i = 0; i < 164; i++) {
    const gId = (i % 4) + 1;
    const pos: Vec3 = {
      x: rng.range(-1240, 1240),
      y: rng.range(580, 1880),
      z: rng.range(60, 1360),
    };
    const tgt = conduitWorldPositions[i % conduitWorldPositions.length];
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-INT-${String(i + 1).padStart(3, '0')}`,
        'interceptor',
        'administration',
        pos,
        { x: rng.range(-0.22, 0.22), y: rng.range(-0.08, 0.08), z: -1 },
        gId,
        Math.floor(i / 4),
        gId === 4 ? 'screen' : 'wedge',
        gId === 4 ? 'escort' : 'attack',
        tgt,
        rng,
      ),
    );
  }

  // 4. 18 Emergency Rescue & Command-Courier Vessels (10 evac_liner + 8 freighter, Group 5)
  for (let i = 0; i < 18; i++) {
    const isLiner = i < 10;
    const laneX = -520 + (i % 5) * 260 + rng.range(-65, 65);
    const pos: Vec3 = {
      x: laneX,
      y: 1020 + (i % 4) * 140 + rng.range(-35, 35),
      z: 360 + (i % 6) * 145,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-RSC-${String(i + 1).padStart(2, '0')}`,
        isLiner ? 'evac_liner' : 'freighter',
        'administration',
        pos,
        { x: 0, y: 0, z: 1 },
        5,
        i,
        'dispersed',
        'move',
        { x: laneX * 0.72, y: 1220, z: AUREAL_RESCUE_CORRIDOR_Z + 180 },
        rng,
      ),
    );
  }

  // 5. 4 Administration Gate Defense Bastions (Group 1)
  const bastionOffsets: Vec3[] = [
    { x: -690, y: 1420, z: 180 },
    { x: 690, y: 1420, z: 180 },
    { x: -690, y: 980, z: 220 },
    { x: 690, y: 980, z: 220 },
  ];
  for (let i = 0; i < bastionOffsets.length; i++) {
    const bPos = bastionOffsets[i];
    const b = makeVessel(
      state.nextId++,
      `AUR-BST-0${i + 1}`,
      'defense_platform',
      'administration',
      bPos,
      { x: 0, y: 0, z: -1 },
      1,
      i,
      'line',
      'hold',
      bPos,
      rng,
    );
    state.vessels.push(b);
  }

  // 6. 6 Drakken Starsilk Conduit Relays (GATE-CONDUIT-01..06, Group 9)
  for (let i = 0; i < AUREAL_CONDUIT_OFFSETS.length; i++) {
    const spec = AUREAL_CONDUIT_OFFSETS[i];
    const worldPos = conduitWorldPositions[i];
    const c = makeVessel(
      state.nextId++,
      spec.label,
      'defense_platform',
      'drakken',
      worldPos,
      { x: 0, y: 0, z: 1 },
      9,
      i,
      'line',
      'hold',
      worldPos,
      rng,
    );
    c.hp = 1750;
    c.maxHp = 1750;
    c.shield = 700;
    c.maxShield = 700;
    c.weaponRange = 1480;
    c.weaponDamage = 105;
    c.weaponCooldown = 1.6;
    c.radius = 52;
    state.vessels.push(c);
  }

  // 7. 30 Drakken Assault Elements (AUR-DRK-01..30, Group 9)
  for (let i = 0; i < 30; i++) {
    const ang = (i / 30) * Math.PI * 2;
    const rad = 520 + (i % 3) * 190;
    const pos: Vec3 = {
      x: AUREAL_GATE_CENTER.x + Math.cos(ang) * rad,
      y: AUREAL_GATE_CENTER.y + Math.sin(ang) * rad * 0.72,
      z: AUREAL_GATE_CENTER.z + ((i % 5) - 2) * 140,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `AUR-DRK-${String(i + 1).padStart(2, '0')}`,
        'drakken_skirmisher',
        'drakken',
        pos,
        { x: 0, y: 0, z: 1 },
        9,
        i,
        'screen',
        'patrol',
        { ...AUREAL_GATE_CENTER },
        rng,
      ),
    );
  }

  state.controlGroups.clear();
  for (const g of [1, 2, 3, 4, 5]) {
    state.controlGroups.set(
      g,
      state.vessels.filter((v) => v.groupId === g).map((v) => v.id),
    );
  }
}

function syncAurealFieldsFromSimTime(state: SimulationState, emitEvents: boolean): void {
  const a = state.aureal;
  const t = state.simTime;

  if (t < 22) {
    a.phase = 'conventional';
    a.phaseTime = t;
    a.weaponizationProgress = 0;
    a.extractionProgress = 0;
    a.collapseProgress = 0;
    a.siegeWallProgress = 0;
    a.sensorDegradation = 0;
    a.historicalStatusLine = 'YEAR 170 · AUREAL GATE ENGAGEMENT';
  } else if (t < 42) {
    a.phase = 'weaponization';
    a.phaseTime = t - 22;
    a.weaponizationProgress = clamp((t - 22) / 18, 0, 1);
    a.extractionProgress = 0;
    a.collapseProgress = 0;
    a.siegeWallProgress = 0;
    a.sensorDegradation = clamp((t - 22) / 14, 0, 0.85);
    a.historicalStatusLine = 'REVELATION · WEAPONIZED STARSILK — SHARD GOD VULNERABILITY PROVEN';
    if (emitEvents && !a.weaponizationFired) {
      a.weaponizationFired = true;
      state.recentEvents.push({
        id: state.nextId++,
        kind: 'starsilk_weaponization',
        position: { ...a.gateCenter },
        energy: 1.65,
        radius: 1600,
        time: state.simTime,
      });
    }
  } else if (t < 64) {
    a.phase = 'halven_extraction';
    a.phaseTime = t - 42;
    a.weaponizationProgress = 1;
    a.extractionProgress = clamp((t - 42) / 20, 0, 1);
    a.collapseProgress = 0;
    a.siegeWallProgress = 0;
    a.sensorDegradation = 0.65;
    a.historicalStatusLine = "SUBSEQUENT EVENT · HAL'VEN CLUSTER — STELLAR STARSILK EXTRACTION";
    a.weaponizationFired = true;
  } else if (t < 86) {
    a.phase = 'heliocide_collapse';
    a.phaseTime = t - 64;
    a.weaponizationProgress = 1;
    a.extractionProgress = 1;
    a.collapseProgress = clamp((t - 64) / 20, 0, 1);
    a.siegeWallProgress = 0;
    a.sensorDegradation = 0.78;
    a.historicalStatusLine = "HAL'VEN HELIOCIDE · GRAVITATIONAL COLLAPSE INTO SINGULARITY";
    a.weaponizationFired = true;
    if (emitEvents && !a.collapseFired) {
      a.collapseFired = true;
      state.recentEvents.push({
        id: state.nextId++,
        kind: 'heliocide_collapse',
        position: { ...a.starPosition },
        energy: 2.0,
        radius: 3200,
        time: state.simTime,
      });
    }
  } else {
    a.phase = 'siege_wall';
    a.phaseTime = t - 86;
    a.weaponizationProgress = 1;
    a.extractionProgress = 1;
    a.collapseProgress = 1;
    a.siegeWallProgress = clamp((t - 86) / 24, 0, 1);
    a.sensorDegradation = clamp(0.78 - a.siegeWallProgress * 0.45, 0.3, 0.78);
    a.historicalStatusLine =
      a.siegeWallProgress >= 0.75
        ? 'CONTAINMENT ACHIEVED'
        : "HAL'VEN CLUSTER · SIEGE WALL EXPANSION (STARLESS ABSENCE)";
    a.weaponizationFired = true;
    a.collapseFired = true;
  }
}

export function stepAurealTimeline(state: SimulationState, _dt: number): void {
  syncAurealFieldsFromSimTime(state, true);
}

export function jumpAurealPhase(state: SimulationState, phase: AurealPhaseId): void {
  const timeByPhase: Record<AurealPhaseId, number> = {
    conventional: 4,
    weaponization: 34,
    halven_extraction: 56,
    heliocide_collapse: 78,
    siege_wall: 108,
  };
  state.simTime = timeByPhase[phase];
  state.aureal.weaponizationFired = phase !== 'conventional';
  state.aureal.collapseFired = phase === 'heliocide_collapse' || phase === 'siege_wall';
  syncAurealFieldsFromSimTime(state, false);
}

export interface AurealEnvSample {
  shearStress: number;
  repulsion: Vec3;
}

/**
 * Pure CPU environment coupling for Aureal Gate:
 * - Repels spacecraft smoothly from the Gate's solid structural ring annulus (r in 500..620 at z ~ -380)
 * - Injects metric shear turbulence during Starsilk weaponization and Hal'Ven collapse
 */
export function sampleAurealEnvironment(state: SimulationState, pos: Vec3): AurealEnvSample {
  const c = state.aureal.gateCenter;
  const dx = pos.x - c.x;
  const dy = pos.y - c.y;
  const dz = pos.z - c.z;
  const radial = Math.hypot(dx, dy);

  let repX = 0;
  let repY = 0;
  let repZ = 0;

  if (Math.abs(dz) < 120 && radial > 480 && radial < 635) {
    const mid = 555;
    const awaySign = radial < mid ? -1 : 1;
    const safeR = Math.max(1, radial);
    const push = 90;
    repX = (dx / safeR) * awaySign * push;
    repY = (dy / safeR) * awaySign * push;
    repZ = (dz >= 0 ? 1 : -1) * 45;
  }

  const sev = clamp(state.envSeverity ?? 1.0, 0.25, 2.0);
  const shearStress = clamp(
    (state.aureal.weaponizationProgress * 0.35 + state.aureal.collapseProgress * 0.45) * sev,
    0,
    1.15,
  );
  if (shearStress > 0.05) {
    const wave = Math.sin(state.simTime * 1.6 + pos.z * 0.012);
    repX += wave * shearStress * 14;
    repY += Math.cos(state.simTime * 1.3 + pos.x * 0.012) * shearStress * 10;
  }

  return {
    shearStress,
    repulsion: { x: repX, y: repY, z: repZ },
  };
}
