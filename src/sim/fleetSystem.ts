import {
  add3,
  clamp,
  dist3,
  len3,
  norm3,
  scale3,
  sub3,
  type SeededRng,
  type Vec3,
} from './prng';
import { computeWingOffset } from './formations';
import { sampleSectorTeAtmosphere, sectorTeTerrainHeight } from './environmentFieldCpu';
import { PHAROS_NODE_CENTER, samplePharosEnvironment } from './pharosSystem';
import { AUREAL_GATE_CENTER, AUREAL_RESCUE_CORRIDOR_Z, sampleAurealEnvironment } from './aurealSystem';
import { applyVesselDamage, createCapitalComponents } from './destructionSystem';
import type { SpatialHashGrid } from './spatialHash';
import type { Faction, FormationType, SimulationState, VesselClass, VesselState } from './types';

export function makeVessel(
  id: number,
  callsign: string,
  vesselClass: VesselClass,
  faction: Faction,
  position: Vec3,
  heading: Vec3,
  groupId: number,
  formationSlot: number,
  formation: FormationType,
  order: VesselState['order'],
  orderTarget: Vec3,
  rng: SeededRng,
): VesselState {
  const stats: Record<
    VesselClass,
    { speed: number; accel: number; hp: number; shield: number; radius: number; range: number; dmg: number; cd: number }
  > = {
    interceptor: { speed: 125, accel: 155, hp: 70, shield: 30, radius: 10, range: 520, dmg: 14, cd: 0.75 },
    line: { speed: 72, accel: 76, hp: 280, shield: 110, radius: 22, range: 780, dmg: 38, cd: 1.35 },
    capital: { speed: 34, accel: 26, hp: 1650, shield: 580, radius: 74, range: 1150, dmg: 135, cd: 2.2 },
    evac_liner: { speed: 44, accel: 34, hp: 360, shield: 140, radius: 34, range: 0, dmg: 0, cd: 99 },
    freighter: { speed: 38, accel: 28, hp: 310, shield: 80, radius: 28, range: 0, dmg: 0, cd: 99 },
    defense_platform: { speed: 4, accel: 6, hp: 920, shield: 320, radius: 44, range: 1250, dmg: 95, cd: 1.9 },
    drakken_skirmisher: { speed: 84, accel: 92, hp: 340, shield: 120, radius: 26, range: 760, dmg: 44, cd: 1.45 },
  };
  const s = stats[vesselClass];
  const fwd = norm3(heading);
  const initialSpeed = vesselClass === 'defense_platform' ? 0 : s.speed * 0.45;
  return {
    id,
    callsign,
    vesselClass,
    faction,
    position: { ...position },
    prevPosition: { ...position },
    velocity: scale3(fwd, initialSpeed),
    heading: fwd,
    roll: 0,
    yawSpin: 0,
    maxSpeed: s.speed,
    maxAccel: s.accel,
    hp: s.hp,
    maxHp: s.hp,
    shield: s.shield,
    maxShield: s.shield,
    radius: s.radius,
    weaponRange: s.range,
    weaponDamage: s.dmg,
    weaponCooldown: s.cd,
    fireTimer: rng.range(0, s.cd),
    groupId,
    formationSlot,
    formation,
    order,
    orderTarget: { ...orderTarget },
    orderTargetId: null,
    targetId: null,
    alive: true,
    evacuated: false,
    deletionCause: 'none',
    destructionStage: 'nominal',
    fractureTimer: 0,
    pressureStress: 0,
    components: vesselClass === 'capital' ? createCapitalComponents(s.hp) : undefined,
  };
}

/**
 * Spawns 324 independent autonomous simulated fleet vessels for Sector Te:
 * - 168 Administration Interceptors
 * - 92 Administration Line Frigates
 * - 6 Administration Modular Capital Cruisers
 * - 14 Civilian Evacuation Liners
 * - 12 Civilian Bulk Freighters
 * - 4 Orbital Defense Platforms
 * - 28 Drakken Atmospheric Interdiction / Weather-Relay Nodes
 */
export function populateSectorTeFleet(state: SimulationState, rng: SeededRng): void {
  state.vessels = [];

  // 1. Six Modular Capital Cruisers (Group 1 & Group 2)
  const capAnchors: Vec3[] = [
    { x: -160, y: 1180, z: 620 }, // ADM-CAP-01 Halcyon Spear (Hero central flagship)
    { x: 360, y: 1260, z: 480 },
    { x: -620, y: 1380, z: 220 },
    { x: 640, y: 1460, z: 160 },
    { x: -240, y: 1640, z: -40 },
    { x: 260, y: 1710, z: 120 },
  ];
  for (let i = 0; i < 6; i++) {
    const p = capAnchors[i];
    const gId = i < 3 ? 1 : 2;
    state.vessels.push(
      makeVessel(
        state.nextId++,
        i === 0 ? 'ADM-CAP-01 Halcyon Spear' : `ADM-CAP-0${i + 1}`,
        'capital',
        'administration',
        p,
        { x: 0, y: 0.08, z: -1 },
        gId,
        i % 3,
        'line',
        'attack',
        { x: 0, y: 1420, z: -320 },
        rng,
      ),
    );
  }

  // 2. 92 Administration Line Frigates (Groups 1, 2, 3)
  for (let i = 0; i < 92; i++) {
    const gId = (i % 3) + 1;
    const anchor = capAnchors[i % capAnchors.length];
    const pos = {
      x: anchor.x + rng.range(-520, 520),
      y: clamp(anchor.y + rng.range(-180, 260), 760, 2200),
      z: anchor.z + rng.range(-420, 520),
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-FRG-${String(i + 1).padStart(3, '0')}`,
        'line',
        'administration',
        pos,
        { x: rng.range(-0.2, 0.2), y: 0.05, z: -1 },
        gId,
        Math.floor(i / 3),
        gId === 3 ? 'escort' : 'wedge',
        gId === 3 ? 'escort' : 'attack',
        { x: 180, y: 1650, z: -200 },
        rng,
      ),
    );
  }

  // 3. 168 Administration Interceptors (Groups 1, 2, 3, 4)
  for (let i = 0; i < 168; i++) {
    const gId = (i % 4) + 1;
    const bandZ = gId === 4 ? 850 : 280;
    const pos = {
      x: rng.range(-1350, 1350),
      y: rng.range(820, 2050),
      z: bandZ + rng.range(-720, 620),
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ADM-INT-${String(i + 1).padStart(3, '0')}`,
        'interceptor',
        'administration',
        pos,
        { x: rng.range(-0.3, 0.3), y: 0.1, z: -1 },
        gId,
        Math.floor(i / 4),
        gId === 4 ? 'screen' : 'wedge',
        gId === 4 ? 'escort' : 'attack',
        { x: 0, y: 1450, z: -280 },
        rng,
      ),
    );
  }

  // 4. 14 Civilian Evacuation Liners ascending up the evacuation corridor (Group 5)
  for (let i = 0; i < 14; i++) {
    const laneX = 420 + (i % 3 - 1) * 260 + rng.range(-70, 70);
    const pos = {
      x: laneX,
      y: 780 + i * 95,
      z: 1120 - i * 48,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `CIV-LIN-${String(i + 1).padStart(2, '0')}`,
        'evac_liner',
        'civilian',
        pos,
        { x: 0, y: 0.65, z: -0.75 },
        5,
        i,
        'dispersed',
        'move',
        { x: laneX * 0.7, y: 2620, z: 320 },
        rng,
      ),
    );
  }

  // 5. 12 Civilian Bulk Freighters (Group 5)
  for (let i = 0; i < 12; i++) {
    const laneX = -460 + (i % 3 - 1) * 240 + rng.range(-80, 80);
    const pos = {
      x: laneX,
      y: 820 + i * 90,
      z: 1080 - i * 44,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `CIV-FRT-${String(i + 1).padStart(2, '0')}`,
        'freighter',
        'civilian',
        pos,
        { x: 0, y: 0.65, z: -0.75 },
        5,
        14 + i,
        'dispersed',
        'move',
        { x: laneX * 0.75, y: 2620, z: 340 },
        rng,
      ),
    );
  }

  // 6. 4 Orbital Defense Bastions anchoring the upper perimeter (Group 1)
  const platCoords: Vec3[] = [
    { x: -1150, y: 2220, z: 540 },
    { x: 1150, y: 2220, z: 540 },
    { x: -820, y: 2320, z: -480 },
    { x: 820, y: 2320, z: -480 },
  ];
  for (let i = 0; i < platCoords.length; i++) {
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `ORB-BST-0${i + 1}`,
        'defense_platform',
        'administration',
        platCoords[i],
        { x: 0, y: 0, z: -1 },
        1,
        i,
        'hold' as unknown as FormationType,
        'hold',
        platCoords[i],
        rng,
      ),
    );
    state.vessels[state.vessels.length - 1].formation = 'line';
  }

  // 7. 28 Drakken Atmospheric Weather-Relay / Interdiction Nodes orbiting around Vortenbray (Group 9)
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const rad = 520 + (i % 3) * 320;
    const pos = {
      x: Math.cos(ang) * rad,
      y: 1220 + ((i * 137) % 620),
      z: -320 + Math.sin(ang) * rad,
    };
    state.vessels.push(
      makeVessel(
        state.nextId++,
        `DRK-ATM-${String(i + 1).padStart(2, '0')}`,
        'drakken_skirmisher',
        'drakken',
        pos,
        { x: -Math.cos(ang), y: 0, z: -Math.sin(ang) },
        9,
        i,
        'screen',
        'patrol',
        { x: 0, y: 1450, z: -260 },
        rng,
      ),
    );
  }

  // Default control groups 1..5
  state.controlGroups.clear();
  for (const g of [1, 2, 3, 4, 5]) {
    state.controlGroups.set(
      g,
      state.vessels.filter((v) => v.groupId === g).map((v) => v.id),
    );
  }
}

const queryScratch: number[] = [];

export function stepFleetSimulation(
  state: SimulationState,
  grid: SpatialHashGrid,
  dt: number,
  rng: SeededRng,
): void {
  grid.rebuild(state.vessels);

  // Build quick map of alive vessel IDs, faction index lists, and group centroids/sizes
  const byId = new Map<number, VesselState>();
  const groupCounts = new Map<number, number>();
  const groupCenters = new Map<number, Vec3>();
  const liveGroupCounts = new Map<number, number>();
  const regrouping = new Set<number>();
  const escortTargets: VesselState[] = [];
  const drakkenIndices: number[] = [];
  const nonDrakkenIndices: number[] = [];

  for (let i = 0; i < state.vessels.length; i++) {
    const v = state.vessels[i];
    byId.set(v.id, v);
    groupCounts.set(v.groupId, (groupCounts.get(v.groupId) ?? 0) + 1);
    if (!v.alive || v.evacuated) continue;
    if (v.faction === 'drakken') drakkenIndices.push(i);
    else nonDrakkenIndices.push(i);
    if (v.order === 'regroup') regrouping.add(v.groupId);
    if (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') {
      escortTargets.push(v);
    }
  }
  if (regrouping.size > 0) {
    for (const v of state.vessels) {
      if (!regrouping.has(v.groupId) || !v.alive || v.evacuated) continue;
      liveGroupCounts.set(v.groupId, (liveGroupCounts.get(v.groupId) ?? 0) + 1);
      let center = groupCenters.get(v.groupId);
      if (!center) {
        center = { x: 0, y: 0, z: 0 };
        groupCenters.set(v.groupId, center);
      }
      center.x += v.position.x;
      center.y += v.position.y;
      center.z += v.position.z;
    }
    for (const [group, center] of groupCenters) {
      const count = liveGroupCounts.get(group)!;
      center.x /= count;
      center.y /= count;
      center.z /= count;
    }
  }

  const isPharos = state.theater === 'pharos';
  const isAureal = state.theater === 'aureal-gate';
  const isOrbital = isPharos || isAureal;

  // Step each autonomous vessel
  for (let i = 0; i < state.vessels.length; i++) {
    const v = state.vessels[i];
    if (!v.alive || v.evacuated) continue;
    v.prevPosition.x = v.position.x;
    v.prevPosition.y = v.position.y;
    v.prevPosition.z = v.position.z;

    // 1. Sample theater environment field & evacuation / rescue corridor
    let windX = 0;
    let windY = 0;
    let windZ = 0;
    let repX = 0;
    let repY = 0;
    let repZ = 0;
    let envPressure = 0;

    if (!isOrbital) {
      const atmo = sampleSectorTeAtmosphere(state, v.position);
      v.pressureStress = atmo.pressure;
      envPressure = atmo.pressure;
      windX = atmo.wind.x * 0.42;
      windY = atmo.wind.y * 0.42;
      windZ = atmo.wind.z * 0.42;

      // Check evacuation objective corridor completion
      if ((v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.position.y >= 2560) {
        v.evacuated = true;
        state.objective.evacuatedCount++;
        state.recentEvents.push({
          id: state.nextId++,
          kind: 'evac_escaped',
          position: { ...v.position },
          energy: 0.45,
          radius: 220,
          time: state.simTime,
        });
        continue;
      }
    } else if (isPharos) {
      const phEnv = samplePharosEnvironment(state, v.position);
      v.pressureStress = phEnv.rubyExposure;
      envPressure = phEnv.rubyExposure;
      repX = phEnv.repulsion.x;
      repY = phEnv.repulsion.y;
      repZ = phEnv.repulsion.z;
    } else {
      const auEnv = sampleAurealEnvironment(state, v.position);
      v.pressureStress = auEnv.shearStress;
      envPressure = auEnv.shearStress;
      repX = auEnv.repulsion.x;
      repY = auEnv.repulsion.y;
      repZ = auEnv.repulsion.z;

      if (
        (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') &&
        v.faction !== 'drakken' &&
        v.position.z >= AUREAL_RESCUE_CORRIDOR_Z
      ) {
        v.evacuated = true;
        state.aureal.rescuedCount++;
        state.recentEvents.push({
          id: state.nextId++,
          kind: 'evac_escaped',
          position: { ...v.position },
          energy: 0.5,
          radius: 240,
          time: state.simTime,
        });
        continue;
      }
    }

    // 3. Determine operational capabilities (e.g. capital component damage)
    let speedMul = isOrbital ? 1 - envPressure * 0.14 : 1 - envPressure * 0.32;
    let rangeMul = 1.0;
    let cdMul = 1.0;
    let engineSpin = 0;

    if (v.vesselClass === 'capital' && v.components) {
      const portDead = v.components.port_engine.destroyed;
      const stbdDead = v.components.starboard_engine.destroyed;
      if (portDead && !stbdDead) {
        speedMul *= 0.6;
        engineSpin = -0.35;
      } else if (stbdDead && !portDead) {
        speedMul *= 0.6;
        engineSpin = 0.35;
      } else if (portDead && stbdDead) {
        speedMul *= 0.2;
      }
      if (v.components.weapons.destroyed) cdMul = 2.2;
      if (v.components.sensors.destroyed) rangeMul = 0.55;
    }

    if (v.destructionStage === 'fracture') {
      // Failing capital ship drifts and spins uncontrollably while awaiting structural separation
      v.position.x += v.velocity.x * dt;
      v.position.y += (v.velocity.y - (isOrbital ? 0 : 18)) * dt;
      v.position.z += v.velocity.z * dt;
      continue;
    }

    // 4. Local SpatialHashGrid query strictly for neighbor boid separation (150m radius -> <= 2x2x2 cells)
    grid.queryRadius(v.position.x, v.position.y, v.position.z, 150, queryScratch);

    let sepX = repX;
    let sepY = repY;
    let sepZ = repZ;

    for (let k = 0; k < queryScratch.length; k++) {
      const idx = queryScratch[k];
      if (idx === i) continue;
      const other = state.vessels[idx];
      if (!other.alive || other.evacuated) continue;
      const dx = v.position.x - other.position.x;
      const dy = v.position.y - other.position.y;
      const dz = v.position.z - other.position.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      // Boid separation prevents overlapping hulls
      const minSep = (v.radius + other.radius) * 1.8;
      if (dSq > 1e-4 && dSq < minSep * minSep) {
        const d = Math.sqrt(dSq);
        const push = (minSep - d) / minSep;
        sepX += (dx / d) * push * 95;
        sepY += (dy / d) * push * 95;
        sepZ += (dz / d) * push * 95;
      }
    }

    // Staggered hostile target acquisition against faction index arrays
    const searchR = Math.max(260, v.weaponRange * rangeMul);
    let bestTarget: VesselState | null = null;
    let bestDistSq = Infinity;

    const currentTarget = v.targetId !== null ? byId.get(v.targetId) : undefined;
    if (currentTarget && currentTarget.alive && !currentTarget.evacuated) {
      const d = dist3(v.position, currentTarget.position);
      if (d <= searchR * 1.15) {
        bestTarget = currentTarget;
        bestDistSq = isOrbital && currentTarget.vesselClass === 'defense_platform' ? d * d * 0.72 : d * d;
      }
    }

    if (v.weaponDamage > 0 && (bestTarget === null || (state.stepCount + i) % 8 === 0)) {
      const hostiles = v.faction === 'administration' ? drakkenIndices : v.faction === 'drakken' ? nonDrakkenIndices : [];
      const searchRSq = searchR * searchR;
      for (let h = 0; h < hostiles.length; h++) {
        const other = state.vessels[hostiles[h]];
        if (!other.alive || other.evacuated) continue;
        const dx = v.position.x - other.position.x;
        const dy = v.position.y - other.position.y;
        const dz = v.position.z - other.position.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        const effDistSq = isOrbital && other.vesselClass === 'defense_platform' ? dSq * 0.72 : dSq;
        if (dSq < searchRSq && effDistSq < bestDistSq) {
          bestDistSq = effDistSq;
          bestTarget = other;
        }
      }
    }

    // Urgent vacuum-blossom telegraph evasion steering (Sector Te only, unless explicitly holding position)
    let evadeX = 0;
    let evadeY = 0;
    let evadeZ = 0;
    if (!isOrbital && v.faction !== 'drakken' && v.vesselClass !== 'defense_platform' && v.order !== 'hold') {
      for (let bIdx = 0; bIdx < state.blossoms.length; bIdx++) {
        const b = state.blossoms[bIdx];
        if (b.phase !== 'telegraph' && b.phase !== 'inversion') continue;
        const dx = v.position.x - b.position.x;
        const dy = v.position.y - b.position.y;
        const dz = v.position.z - b.position.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        const warnR = b.maxRadius * 1.45;
        if (dSq > 1e-4 && dSq < warnR * warnR) {
          const d = Math.sqrt(dSq);
          const urgency = (warnR - d) / warnR;
          const strength = (b.phase === 'inversion' ? 165 : 115) * urgency;
          evadeX += (dx / d) * strength;
          evadeY += (dy / d) * strength;
          evadeZ += (dz / d) * strength;
        }
      }
    }

    // Avoid large falling/drifting capital-ship debris chunks
    for (let cIdx = 0; cIdx < state.chunks.length; cIdx++) {
      const ch = state.chunks[cIdx];
      if (ch.impacted) continue;
      const dx = v.position.x - ch.position.x;
      const dy = v.position.y - ch.position.y;
      const dz = v.position.z - ch.position.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      const avoidR = 110 * ch.scale + v.radius;
      if (dSq > 1e-4 && dSq < avoidR * avoidR) {
        const d = Math.sqrt(dSq);
        const push = (avoidR - d) / avoidR;
        sepX += (dx / d) * push * 165;
        sepY += (dy / d) * push * 165;
        sepZ += (dz / d) * push * 165;
      }
    }

    v.targetId = bestTarget ? bestTarget.id : null;

    // 5. Compute desired goal point from active order & 5-formation slot
    let goal: Vec3 = { ...v.orderTarget };
    const grpCount = groupCounts.get(v.groupId) ?? 1;

    if (v.faction === 'drakken') {
      if (v.vesselClass === 'defense_platform') {
        goal = v.position;
      } else if (isPharos) {
        // Unlabeled Pharos Node Defense Craft orbit the concentric rings and execute coordinated counter-sorties
        const ringAng = state.simTime * 0.28 + v.formationSlot * 0.42;
        const ringR = 540 + (v.formationSlot % 3) * 180;
        const patrolPt: Vec3 = {
          x: PHAROS_NODE_CENTER.x + Math.cos(ringAng) * ringR,
          y: PHAROS_NODE_CENTER.y + Math.sin(ringAng) * ringR,
          z: PHAROS_NODE_CENTER.z + Math.sin(ringAng * 1.3 + v.formationSlot) * 260,
        };
        const isInterceptorSortie = v.formationSlot % 2 === 1;
        goal =
          isInterceptorSortie && bestTarget && dist3(v.position, PHAROS_NODE_CENTER) < 1350
            ? bestTarget.position
            : patrolPt;
      } else if (isAureal) {
        const ringAng = state.simTime * 0.25 + v.formationSlot * 0.48;
        const ringR = 460 + (v.formationSlot % 3) * 190;
        const patrolPt: Vec3 = {
          x: AUREAL_GATE_CENTER.x + Math.cos(ringAng) * ringR,
          y: AUREAL_GATE_CENTER.y + Math.sin(ringAng) * ringR * 0.72,
          z: AUREAL_GATE_CENTER.z + Math.sin(ringAng * 1.1 + v.formationSlot) * 240,
        };
        const isRaider = v.formationSlot % 2 === 0;
        goal =
          isRaider && bestTarget && dist3(v.position, AUREAL_GATE_CENTER) < 1450
            ? bestTarget.position
            : patrolPt;
      } else {
        // Coordinated Sector Te Drakken tactical split: half raid elevated evacuation lanes, half screen Vortenbray
        const isRaider = v.formationSlot % 2 === 0;
        if (isRaider && escortTargets.length > 0) {
          const prey = escortTargets[Math.floor(v.formationSlot / 2) % escortTargets.length];
          const raidAng = state.simTime * 0.32 + v.formationSlot * 0.7;
          const raidOffset = {
            x: Math.cos(raidAng) * 280,
            y: Math.sin(raidAng * 1.2) * 90,
            z: Math.sin(raidAng) * 280,
          };
          goal =
            bestTarget && dist3(v.position, bestTarget.position) < 820
              ? bestTarget.position
              : add3(prey.position, raidOffset);
        } else {
          const orbAng = state.simTime * 0.22 + v.formationSlot * 0.45;
          const orbR = 460 + (v.formationSlot % 4) * 230;
          const baseAnchor = {
            x: state.vortenbray.position.x + Math.cos(orbAng) * orbR,
            y: clamp(state.vortenbray.position.y + Math.sin(orbAng * 1.4) * 220, 920, 2150),
            z: state.vortenbray.position.z + Math.sin(orbAng) * orbR,
          };
          goal = bestTarget && dist3(v.position, bestTarget.position) < 900 ? bestTarget.position : baseAnchor;
        }
      }
    } else if (v.order === 'hold') {
      goal = v.position;
    } else if (v.order === 'retreat') {
      goal = isAureal
        ? { x: 0, y: 1240, z: 2100 }
        : isPharos
          ? { x: -320, y: 1380, z: 2250 }
          : { x: v.position.x * 0.85, y: 2680, z: Math.max(900, v.position.z + 400) };
    } else if (v.order === 'escort') {
      const targetUnit =
        v.orderTargetId !== null
          ? byId.get(v.orderTargetId)
          : escortTargets.length > 0
            ? escortTargets[v.formationSlot % escortTargets.length]
            : undefined;
      const anchor = targetUnit && targetUnit.alive && !targetUnit.evacuated ? targetUnit.position : v.orderTarget;
      const offset = computeWingOffset('escort', v.formationSlot, grpCount, v.heading, 78);
      const escortPos = add3(anchor, offset);

      let threatIntercept: VesselState | null = null;
      let threatDistSq = 760 * 760;
      for (let h = 0; h < drakkenIndices.length; h++) {
        const drk = state.vessels[drakkenIndices[h]];
        if (!drk.alive) continue;
        const dx = drk.position.x - anchor.x;
        const dy = drk.position.y - anchor.y;
        const dz = drk.position.z - anchor.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < threatDistSq) {
          threatDistSq = dSq;
          threatIntercept = drk;
        }
      }
      goal =
        threatIntercept && dist3(v.position, anchor) < 680
          ? threatIntercept.position
          : escortPos;
    } else if (v.order === 'attack') {
      const targetUnit = v.orderTargetId !== null ? byId.get(v.orderTargetId) : bestTarget;
      const anchor = targetUnit && targetUnit.alive ? targetUnit.position : v.orderTarget;
      const offset = computeWingOffset(
        v.formation,
        v.formationSlot,
        grpCount,
        sub3(anchor, v.position),
        v.vesselClass === 'capital' ? 190 : 84,
      );
      goal = add3(anchor, offset);
    } else if (v.order === 'patrol') {
      const pAng = state.simTime * 0.18 + v.groupId * 1.1;
      const patrolAnchor = {
        x: v.orderTarget.x + Math.cos(pAng) * 480,
        y: v.orderTarget.y + Math.sin(pAng * 0.7) * 90,
        z: v.orderTarget.z + Math.sin(pAng) * 480,
      };
      const offset = computeWingOffset(v.formation, v.formationSlot, grpCount, v.heading, 82);
      goal = add3(patrolAnchor, offset);
    } else if (v.order === 'regroup') {
      const gc = groupCenters.get(v.groupId) ?? v.orderTarget;
      const offset = computeWingOffset(v.formation, v.formationSlot, grpCount, v.heading, 75);
      goal = add3(gc, offset);
    } else {
      // 'move'
      const offset = computeWingOffset(
        v.formation,
        v.formationSlot,
        grpCount,
        sub3(v.orderTarget, v.position),
        v.vesselClass === 'capital' ? 185 : 85,
      );
      goal = add3(v.orderTarget, offset);
    }

    // 6. Steering acceleration + environmental drift integration
    if (v.vesselClass !== 'defense_platform') {
      const toGoal = sub3(goal, v.position);
      const distGoal = len3(toGoal);
      let desiredVel: Vec3;
      if (v.order === 'hold' || distGoal < 18) {
        desiredVel = scale3(v.velocity, 0.2);
      } else {
        const dir = scale3(toGoal, 1 / distGoal);
        const approachFactor = v.order === 'attack' && distGoal < 260 ? 0.5 : clamp(distGoal / 120, 0.25, 1);
        desiredVel = scale3(dir, v.maxSpeed * speedMul * approachFactor);
      }

      const steerX = clamp(desiredVel.x - v.velocity.x + sepX + evadeX + windX, -v.maxAccel, v.maxAccel);
      const steerY = clamp(desiredVel.y - v.velocity.y + sepY + evadeY + windY, -v.maxAccel, v.maxAccel);
      const steerZ = clamp(desiredVel.z - v.velocity.z + sepZ + evadeZ + windZ, -v.maxAccel, v.maxAccel);

      v.velocity.x += steerX * dt;
      v.velocity.y += steerY * dt;
      v.velocity.z += steerZ * dt;

      const curSpeed = len3(v.velocity);
      const maxS = v.maxSpeed * Math.max(0.35, speedMul);
      if (curSpeed > maxS) {
        v.velocity = scale3(v.velocity, maxS / curSpeed);
      }

      v.position.x += v.velocity.x * dt;
      v.position.y += v.velocity.y * dt;
      v.position.z += v.velocity.z * dt;

      // Terrain clearance safety floor (Sector Te only)
      if (!isOrbital && v.position.y < 1310) {
        const floorY = sectorTeTerrainHeight(v.position.x, v.position.z) + 55;
        if (v.position.y < floorY) {
          v.position.y = floorY;
          if (v.velocity.y < 0) v.velocity.y = Math.abs(v.velocity.y) * 0.35 + 12;
        }
      }

      if (curSpeed > 4) {
        const targetHeading = norm3(v.velocity);
        v.heading = norm3({
          x: v.heading.x + (targetHeading.x - v.heading.x) * clamp(dt * 3.5, 0, 1),
          y: v.heading.y + (targetHeading.y - v.heading.y) * clamp(dt * 3.5, 0, 1),
          z: v.heading.z + (targetHeading.z - v.heading.z) * clamp(dt * 3.5, 0, 1),
        });
      }
      v.roll = clamp(engineSpin + v.pressureStress * 0.25 * Math.sin(state.simTime * 2 + v.id), -0.65, 0.65);
    }

    // 7. Combat firing (only while alive and not in fracture)
    if (v.weaponDamage > 0) {
      v.fireTimer -= dt;
      if (v.fireTimer <= 0 && bestTarget && bestTarget.alive) {
        const effRange = v.weaponRange * rangeMul;
        const d = dist3(v.position, bestTarget.position);
        if (d <= effRange) {
          v.fireTimer = v.weaponCooldown * cdMul * rng.range(0.85, 1.15);
          applyVesselDamage(state, bestTarget, v.weaponDamage, rng);

          if (state.beams.length < 72) {
            const beamCol =
              v.faction === 'drakken'
                ? isAureal
                  ? state.aureal.weaponizationProgress > 0.05
                    ? 0x00f0ff
                    : 0xff5a6c
                  : isPharos
                    ? 0xff4b5c
                    : 0x69d2ff
                : v.vesselClass === 'capital'
                  ? isOrbital
                    ? 0xffb65c
                    : 0xff9a44
                  : 0x73c2ff;
            const beamW =
              isOrbital && v.vesselClass === 'defense_platform'
                ? 5.5
                : v.vesselClass === 'capital'
                  ? 6.5
                  : v.vesselClass === 'line'
                    ? 3.2
                    : v.faction === 'drakken'
                      ? 2.8
                      : 1.7;
            state.beams.push({
              id: state.nextId++,
              sourceId: v.id,
              faction: v.faction,
              from: { ...v.position },
              to: { ...bestTarget.position },
              age: 0,
              duration: v.vesselClass === 'capital' || (isOrbital && v.vesselClass === 'defense_platform') ? 0.32 : 0.18,
              colorHex: beamCol,
              width: beamW,
            });
          }
          if (v.vesselClass === 'capital' || bestTarget.vesselClass === 'capital' || bestTarget.vesselClass === 'defense_platform') {
            state.recentEvents.push({
              id: state.nextId++,
              kind: 'beam_hit',
              position: { ...bestTarget.position },
              energy: v.vesselClass === 'capital' ? 0.7 : 0.35,
              radius: 260,
              time: state.simTime,
            });
          }
        } else {
          v.fireTimer = 0.2;
        }
      }
    }
  }

  // Age active beam visuals cleanly
  for (let i = state.beams.length - 1; i >= 0; i--) {
    state.beams[i].age += dt;
    if (state.beams[i].age >= state.beams[i].duration) {
      state.beams.splice(i, 1);
    }
  }
}
