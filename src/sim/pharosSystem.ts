import { clamp, norm3, type SeededRng, type Vec3 } from './prng';
import type { FormationType, OrderType, SimulationState, VesselClass, Faction, VesselState } from './types';

export const PHAROS_NODE_CENTER: Vec3 = { x: 0, y: 1200, z: -420 };
export const PHAROS_OBSERVATORY_SITE: Vec3 = { x: -420, y: 1380, z: 2050 };
export const PHAROS_ECLIPSE_POS: Vec3 = { x: -4200, y: 3400, z: -7800 };
export const PHAROS_ECLIPSE_DIR: Vec3 = norm3(PHAROS_ECLIPSE_POS);

export const PHAROS_HARDPOINT_OFFSETS: readonly { label: string; offset: Vec3 }[] = [
  { label: 'NODE-PYLON-01', offset: { x: 0, y: 760, z: 120 } },
  { label: 'NODE-PYLON-02', offset: { x: -760, y: 40, z: 80 } },
  { label: 'NODE-PYLON-03', offset: { x: 760, y: -40, z: 80 } },
  { label: 'NODE-PYLON-04', offset: { x: 0, y: -740, z: -60 } },
  { label: 'NODE-PYLON-05', offset: { x: 0, y: 210, z: 540 } },
  { label: 'NODE-PYLON-06', offset: { x: 0, y: 240, z: -680 } },
];

export type VesselBuilderFn = (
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

/**
 * Spawns 320 independently simulated vessels for Pharos — Siege of the Ruby Eclipse (Year 121):
 * - 6 Administration Modular Capital Cruisers (Upper & Lower penetration vectors)
 * - 96 Administration Line Frigates
 * - 168 Administration Interceptors
 * - 6 Heavy Assault / Reserve Tenders
 * - 6 Unlabeled Functional Node Defense Hardpoints (NODE-PYLON-01..06)
 * - 38 Unlabeled Functional Node Defense Craft (NODE-DEF-01..38)
 */
export function populatePharosFleet(
  state: SimulationState,
  rng: SeededRng,
  makeVessel: VesselBuilderFn,
): void {
  state.vessels = [];

  const hardpointWorldPositions = PHAROS_HARDPOINT_OFFSETS.map((h) => ({
    x: PHAROS_NODE_CENTER.x + h.offset.x,
    y: PHAROS_NODE_CENTER.y + h.offset.y,
    z: PHAROS_NODE_CENTER.z + h.offset.z,
  }));

  // 1. Six Modular Capital Cruisers split between Upper Assault (Group 1) and Lower Penetration (Group 2)
  const capAnchors: Array<{ pos: Vec3; target: Vec3; gId: number; name: string }> = [
    { pos: { x: -240, y: 1680, z: 860 }, target: hardpointWorldPositions[0], gId: 1, name: 'ADM-CAP-01 Pharos Spear' },
    { pos: { x: 260, y: 1760, z: 960 }, target: hardpointWorldPositions[4], gId: 1, name: 'ADM-CAP-02 Bastion Crown' },
    { pos: { x: 0, y: 1850, z: 1120 }, target: hardpointWorldPositions[0], gId: 1, name: 'ADM-CAP-03 Iron Cincture' },
    { pos: { x: -320, y: 740, z: 880 }, target: hardpointWorldPositions[1], gId: 2, name: 'ADM-CAP-04 Vesper Lance' },
    { pos: { x: 340, y: 690, z: 920 }, target: hardpointWorldPositions[2], gId: 2, name: 'ADM-CAP-05 Aegis Forge' },
    { pos: { x: 20, y: 820, z: 1080 }, target: hardpointWorldPositions[3], gId: 2, name: 'ADM-CAP-06 Redoubt' },
  ];

  for (let i = 0; i < capAnchors.length; i++) {
    const a = capAnchors[i];
    state.vessels.push(
      makeVessel(
        state.nextId++,
        a.name,
        'capital',
        'administration',
        a.pos,
        { x: (a.target.x - a.pos.x) * 0.001, y: (a.target.y - a.pos.y) * 0.001, z: -1 },
        a.gId,
        i % 3,
        'wedge',
        'attack',
        a.target,
        rng,
      ),
    );
  }

  // 2. 96 Administration Line Frigates across Groups 1, 2, 3
  for (let i = 0; i < 96; i++) {
    const gId = (i % 3) + 1;
    const anchor = capAnchors[i % capAnchors.length];
    const spreadX = gId === 3 ? (i % 2 === 0 ? -780 : 780) + rng.range(-260, 260) : anchor.pos.x + rng.range(-480, 480);
    const pos: Vec3 = {
      x: spreadX,
      y: clamp(anchor.pos.y + rng.range(-220, 220), 420, 2120),
      z: anchor.pos.z + rng.range(-380, 420),
    };
    const tgt = hardpointWorldPositions[i % 5];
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
        gId === 3 ? 'screen' : 'wedge',
        'attack',
        tgt,
        rng,
      ),
    );
  }

  // 3. 168 Administration Interceptors across Groups 1..4
  for (let i = 0; i < 168; i++) {
    const gId = (i % 4) + 1;
    const pos: Vec3 = {
      x: rng.range(-1280, 1280),
      y: rng.range(480, 2050),
      z: rng.range(180, 1340),
    };
    const tgt = hardpointWorldPositions[i % hardpointWorldPositions.length];
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-INT-${String(i + 1).padStart(3, '0')}`,
        'interceptor',
        'administration',
        pos,
        { x: rng.range(-0.25, 0.25), y: rng.range(-0.1, 0.1), z: -1 },
        gId,
        Math.floor(i / 4),
        gId === 4 ? 'screen' : 'wedge',
        'attack',
        tgt,
        rng,
      ),
    );
  }

  // 4. 6 Heavy Assault Reserve Tenders (Group 5) anchoring rear withdrawal/command vector
  for (let i = 0; i < 6; i++) {
    const isLiner = i < 4;
    const pos: Vec3 = {
      x: -420 + (i - 2.5) * 180,
      y: 1220 + (i % 2) * 140,
      z: 1480 + (i % 3) * 110,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-SUP-${String(i + 1).padStart(2, '0')}`,
        isLiner ? 'evac_liner' : 'freighter',
        'administration',
        pos,
        { x: 0, y: 0, z: -1 },
        5,
        i,
        'line',
        'patrol',
        { x: -160, y: 1260, z: 1420 },
        rng,
      ),
    );
  }

  // 5. 6 Unlabeled Functional Forward Node Defense Hardpoints (NODE-PYLON-01..06, Group 9)
  for (let i = 0; i < PHAROS_HARDPOINT_OFFSETS.length; i++) {
    const hpSpec = PHAROS_HARDPOINT_OFFSETS[i];
    const worldPos = hardpointWorldPositions[i];
    const v = makeVessel(
      state.nextId++,
      hpSpec.label,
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
    v.hp = 1600;
    v.maxHp = 1600;
    v.shield = 650;
    v.maxShield = 650;
    v.weaponRange = 1480;
    v.weaponDamage = 115;
    v.weaponCooldown = 1.65;
    v.radius = 58;
    state.vessels.push(v);
  }

  // 6. 38 Unlabeled Functional Node Defense Craft (NODE-DEF-01..38, Group 9)
  for (let i = 0; i < 38; i++) {
    const ang = (i / 38) * Math.PI * 2;
    const ringR = 540 + (i % 4) * 140;
    const pos: Vec3 = {
      x: PHAROS_NODE_CENTER.x + Math.cos(ang) * ringR,
      y: PHAROS_NODE_CENTER.y + Math.sin(ang) * ringR,
      z: PHAROS_NODE_CENTER.z + ((i % 5) - 2) * 160,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `NODE-DEF-${String(i + 1).padStart(2, '0')}`,
        'drakken_skirmisher',
        'drakken',
        pos,
        { x: 0, y: 0, z: 1 },
        9,
        i,
        'screen',
        'patrol',
        { ...PHAROS_NODE_CENTER },
        rng,
      ),
    );
  }

  // Default Control Groups 1..5
  state.controlGroups.clear();
  for (const g of [1, 2, 3, 4, 5]) {
    state.controlGroups.set(
      g,
      state.vessels.filter((v) => v.groupId === g).map((v) => v.id),
    );
  }
}

export interface PharosEnvSample {
  rubyExposure: number;
  repulsion: Vec3;
}

/**
 * Pure CPU orbital environment for Pharos:
 * - Exposes Ruby Eclipse crossfire corridor intensity ahead of Forward Node
 * - Computes smooth structural collision avoidance around the Forward Node's central axial core
 *   so autonomous squadrons weave naturally through the colossal concentric rings rather than clipping.
 */
export function samplePharosEnvironment(state: SimulationState, pos: Vec3): PharosEnvSample {
  const c = state.pharosNode.center;
  const dx = pos.x - c.x;
  const dy = pos.y - c.y;
  const dz = pos.z - c.z;
  const radialAxis = Math.hypot(dx, dy);

  let repX = 0;
  let repY = 0;
  let repZ = 0;

  // Keep autonomous vessels outside the solid 145m-radius central axial spine along z in [-1550, +680]
  if (Math.abs(dz) < 1120 && radialAxis < 165) {
    const push = (165 - radialAxis) / 165;
    const inv = 1 / Math.max(8, radialAxis);
    repX += dx * inv * push * 220;
    repY += dy * inv * push * 220;
  }

  // Exposure peaks inside the central eclipse aperture approach corridor (in front of node)
  const apertureDist = Math.hypot(dx, dy, dz - 360);
  const rubyExposure = clamp(
    0.85 * Math.exp(-apertureDist / 1450) + (pos.x < 100 && pos.z < 500 ? 0.15 : 0.05),
    0.05,
    1.0,
  );

  void repZ;
  return {
    rubyExposure,
    repulsion: { x: repX, y: repY, z: repZ },
  };
}
