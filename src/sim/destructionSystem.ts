import { clamp, type SeededRng, type Vec3 } from './prng';
import { sectorTeTerrainHeight } from './environmentFieldCpu';
import type {
  CapitalComponentId,
  CapitalComponentState,
  ChunkPartKind,
  DebrisChunkState,
  SimulationState,
  VesselState,
} from './types';

const MAX_DEBRIS_CHUNKS = 96;
const MAX_IMPACT_SCARS = 24;

export function createCapitalComponents(maxHp: number): Record<CapitalComponentId, CapitalComponentState> {
  return {
    prow: { hp: maxHp * 0.25, maxHp: maxHp * 0.25, destroyed: false },
    weapons: { hp: maxHp * 0.22, maxHp: maxHp * 0.22, destroyed: false },
    port_engine: { hp: maxHp * 0.18, maxHp: maxHp * 0.18, destroyed: false },
    starboard_engine: { hp: maxHp * 0.18, maxHp: maxHp * 0.18, destroyed: false },
    sensors: { hp: maxHp * 0.15, maxHp: maxHp * 0.15, destroyed: false },
    spine: { hp: maxHp * 0.4, maxHp: maxHp * 0.4, destroyed: false },
  };
}

export function applyVesselDamage(
  state: SimulationState,
  vessel: VesselState,
  amount: number,
  rng: SeededRng,
  preferredComponent?: CapitalComponentId,
): void {
  if (!vessel.alive || vessel.evacuated || vessel.deletionCause === 'vacuum_blossom') return;
  if (vessel.destructionStage === 'fracture' || vessel.destructionStage === 'separated') return;

  let remaining = amount;
  if (vessel.shield > 0) {
    const absorbed = Math.min(vessel.shield, remaining);
    vessel.shield -= absorbed;
    remaining -= absorbed;
  }
  if (remaining <= 0) return;

  vessel.hp = Math.max(0, vessel.hp - remaining);

  if (vessel.vesselClass === 'capital' && vessel.components) {
    const keys: CapitalComponentId[] = [
      'prow',
      'weapons',
      'port_engine',
      'starboard_engine',
      'sensors',
      'spine',
    ];
    const targetComp =
      preferredComponent ?? keys[rng.int(0, keys.length - 1)];
    const comp = vessel.components[targetComp];
    if (!comp.destroyed) {
      comp.hp = Math.max(0, comp.hp - remaining * 0.85);
      if (comp.hp <= 0) {
        comp.destroyed = true;
      }
    }

    // Also trickle spine degradation from heavy hull trauma
    if (targetComp !== 'spine' && !vessel.components.spine.destroyed) {
      vessel.components.spine.hp = Math.max(0, vessel.components.spine.hp - remaining * 0.35);
      if (vessel.components.spine.hp <= 0) {
        vessel.components.spine.destroyed = true;
      }
    }

    const destroyedCount = keys.filter((k) => vessel.components![k].destroyed).length;
    if (vessel.hp <= 0 || vessel.components.spine.destroyed) {
      vessel.destructionStage = 'fracture';
      vessel.fractureTimer = 1.25;
      state.recentEvents.push({
        id: state.nextId++,
        kind: 'capital_critical',
        position: { ...vessel.position },
        energy: 1.0,
        radius: 450,
        time: state.simTime,
      });
    } else if (vessel.hp < vessel.maxHp * 0.35 || destroyedCount >= 2) {
      vessel.destructionStage = 'localized_rupture';
    } else if (destroyedCount >= 1) {
      vessel.destructionStage = 'subsystem_failure';
    } else if (vessel.hp < vessel.maxHp * 0.78) {
      vessel.destructionStage = 'warning';
    }
    return;
  }

  // Non-capital conventional destruction
  if (vessel.hp <= 0) {
    vessel.alive = false;
    vessel.destructionStage = 'separated';
    vessel.deletionCause = 'conventional';
    state.destroyedConventional++;
    if (vessel.vesselClass === 'evac_liner' || vessel.vesselClass === 'freighter') {
      if (state.theater === 'aureal-gate') {
        state.aureal.lostRescueShips++;
      } else {
        state.objective.lostTransports++;
      }
    }
    if (
      (state.theater === 'pharos' || state.theater === 'aureal-gate') &&
      vessel.vesselClass === 'defense_platform' &&
      vessel.faction === 'drakken'
    ) {
      if (state.theater === 'pharos') {
        state.objective.hardpointsSuppressed++;
      }
      spawnChunksForVessel(state, vessel, ['spine_aft', 'citadel'], rng, 0.95);
      state.recentEvents.push({
        id: state.nextId++,
        kind: 'capital_fracture',
        position: { ...vessel.position },
        energy: 1.35,
        radius: 580,
        time: state.simTime,
      });
      return;
    }
    // Larger frigates/liners detach 2 major hull chunks; tiny interceptors break up quickly as 1 small chunk
    const parts: ChunkPartKind[] =
      vessel.vesselClass === 'line' || vessel.vesselClass === 'evac_liner' || vessel.vesselClass === 'freighter'
        ? ['spine_fore', 'spine_aft']
        : ['prow'];
    spawnChunksForVessel(state, vessel, parts, rng, vessel.vesselClass === 'interceptor' ? 0.45 : 0.78);
  }
}

function spawnChunksForVessel(
  state: SimulationState,
  vessel: VesselState,
  parts: readonly ChunkPartKind[],
  rng: SeededRng,
  baseScale: number,
): void {
  const offsets: Record<ChunkPartKind, Vec3> = {
    prow: { x: 0, y: 2, z: 32 },
    spine_fore: { x: 0, y: 3, z: 12 },
    spine_aft: { x: 0, y: 2, z: -18 },
    port_wing: { x: -24, y: 0, z: -6 },
    starboard_wing: { x: 24, y: 0, z: -6 },
    citadel: { x: 0, y: 9, z: -2 },
  };

  for (const partKind of parts) {
    if (state.chunks.length >= MAX_DEBRIS_CHUNKS) {
      // Evict oldest impacted or oldest chunk cleanly to keep resource pool strictly bounded
      const idx = state.chunks.findIndex((c) => c.impacted);
      state.chunks.splice(idx >= 0 ? idx : 0, 1);
    }

    const off = offsets[partKind];
    const worldPos = {
      x: vessel.position.x + off.x * baseScale,
      y: vessel.position.y + off.y * baseScale,
      z: vessel.position.z + off.z * baseScale,
    };

    const kickSpeed = rng.range(18, 42);
    const dirLen = Math.max(1, Math.hypot(off.x, off.y + 4, off.z));
    const isOrbital = state.theater !== 'sector-te';
    const chunk: DebrisChunkState = {
      id: state.nextId++,
      parentVesselId: vessel.id,
      parentCallsign: vessel.callsign,
      partKind,
      position: { ...worldPos },
      prevPosition: { ...worldPos },
      velocity: {
        x: vessel.velocity.x + (off.x / dirLen) * kickSpeed + rng.range(-10, 10),
        y: vessel.velocity.y + rng.range(-12, isOrbital ? 12 : 6),
        z: vessel.velocity.z + (off.z / dirLen) * kickSpeed + rng.range(-10, 10),
      },
      rotation: { x: rng.range(-0.2, 0.2), y: Math.atan2(vessel.heading.x, vessel.heading.z), z: vessel.roll },
      angularVelocity: {
        x: rng.range(-0.48, 0.48),
        y: rng.range(-0.42, 0.42),
        z: rng.range(-0.55, 0.55),
      },
      scale: baseScale,
      heat: vessel.vesselClass === 'capital' ? 0.68 : 0.45,
      smokeIntensity: isOrbital ? 0.0 : 0.9,
      age: 0,
      maxAge: vessel.vesselClass === 'capital' ? (isOrbital ? 46 : 38) : 16,
      inAtmosphere: state.theater === 'sector-te' && worldPos.y < 2350,
      impacted: false,
      cloudBurstCooldown: 0,
    };
    state.chunks.push(chunk);
  }
}

export function stepDestructionAndDebris(
  state: SimulationState,
  dt: number,
  rng: SeededRng,
): void {
  // 1. Advance capital ships currently in critical fracture countdown -> section separation
  for (const vessel of state.vessels) {
    if (!vessel.alive || vessel.destructionStage !== 'fracture') continue;
    vessel.fractureTimer -= dt;
    vessel.roll += (vessel.components?.port_engine.destroyed ? -0.45 : 0.38) * dt;
    if (vessel.fractureTimer <= 0) {
      vessel.alive = false;
      vessel.hp = 0;
      vessel.destructionStage = 'separated';
      vessel.deletionCause = 'conventional';
      state.destroyedConventional++;
      if (state.theater === 'pharos' && vessel.faction === 'administration') {
        state.objective.capitalsLost++;
      }
      spawnChunksForVessel(
        state,
        vessel,
        ['prow', 'spine_fore', 'spine_aft', 'port_wing', 'starboard_wing', 'citadel'],
        rng,
        1.25,
      );
      state.recentEvents.push({
        id: state.nextId++,
        kind: 'capital_fracture',
        position: { ...vessel.position },
        energy: 1.5,
        radius: 680,
        time: state.simTime,
      });
    }
  }

  // 2. Step falling/drifting structural chunks with conditional atmospheric entry & terrain impact
  for (let i = state.chunks.length - 1; i >= 0; i--) {
    const c = state.chunks[i];
    c.prevPosition.x = c.position.x;
    c.prevPosition.y = c.position.y;
    c.prevPosition.z = c.position.z;
    c.age += dt;
    c.cloudBurstCooldown = Math.max(0, c.cloudBurstCooldown - dt);

    if (c.age >= c.maxAge) {
      state.chunks.splice(i, 1);
      continue;
    }

    if (!c.impacted) {
      const inAtmo = state.theater === 'sector-te' && c.position.y < 2350;
      c.inAtmosphere = inAtmo;
      if (inAtmo) {
        const altDensity = clamp(1 - (c.position.y - 200) / 2200, 0.08, 1.0);
        // Gravity + atmospheric drag
        c.velocity.y -= 29 * dt;
        const speed = Math.hypot(c.velocity.x, c.velocity.y, c.velocity.z);
        const drag = 0.00055 * altDensity * speed * dt;
        const damp = Math.max(0.85, 1 - drag);
        c.velocity.x *= damp;
        c.velocity.y *= damp;
        c.velocity.z *= damp;

        // Luminous atmospheric re-entry heating through upper & lower cloud layers
        const thermalGain = clamp((speed - 35) / 140, 0, 1) * altDensity * 0.95;
        c.heat = clamp(c.heat * (1 - 0.16 * dt) + thermalGain * dt * 1.8, 0.12, 1.0);
        c.smokeIntensity = clamp(0.45 + altDensity * 0.55, 0, 1);
      } else {
        // Above atmosphere or orbital theater: inertial drift with gradual cooling
        c.heat = Math.max(0.05, c.heat - 0.12 * dt);
        c.smokeIntensity =
          state.theater === 'sector-te' ? Math.max(0.1, c.smokeIntensity - 0.15 * dt) : 0;
      }

      c.position.x += c.velocity.x * dt;
      c.position.y += c.velocity.y * dt;
      c.position.z += c.velocity.z * dt;
      c.rotation.x += c.angularVelocity.x * dt;
      c.rotation.y += c.angularVelocity.y * dt;
      c.rotation.z += c.angularVelocity.z * dt;

      if (inAtmo) {
        // Emit cloud-layer flash when a large section tears through cloud decks (1350m or 780m)
        const crossedUpperCloud = c.prevPosition.y >= 1350 && c.position.y < 1350;
        const crossedLowerCloud = c.prevPosition.y >= 780 && c.position.y < 780;
        if ((crossedUpperCloud || crossedLowerCloud) && c.scale >= 1.0 && c.cloudBurstCooldown <= 0) {
          c.cloudBurstCooldown = 1.5;
          state.recentEvents.push({
            id: state.nextId++,
            kind: 'debris_cloud_entry',
            position: { ...c.position },
            energy: 0.95,
            radius: 420,
            time: state.simTime,
          });
        }
      }

      // Ground impact check against shared Sector Te terrain elevation
      if (state.theater === 'sector-te' && c.position.y < 1260) {
        const groundY = sectorTeTerrainHeight(c.position.x, c.position.z);
        if (c.position.y <= groundY + 7) {
          c.position.y = groundY + 4;
          c.velocity.x = 0;
          c.velocity.y = 0;
          c.velocity.z = 0;
          c.angularVelocity.x = 0;
          c.angularVelocity.y = 0;
          c.angularVelocity.z = 0;
          c.impacted = true;
          c.heat = 0.85;
          if (state.scars.length >= MAX_IMPACT_SCARS) state.scars.shift();
          state.scars.push({
            id: state.nextId++,
            position: { x: c.position.x, y: groundY, z: c.position.z },
            radius: 95 * c.scale,
            age: 0,
            intensity: 1.0,
          });
          state.recentEvents.push({
            id: state.nextId++,
            kind: 'debris_impact',
            position: { x: c.position.x, y: groundY, z: c.position.z },
            energy: 1.35,
            radius: 520,
            time: state.simTime,
          });
        }
      }
    } else {
      // Cooldown on impacted terrain
      c.heat = Math.max(0.08, c.heat - 0.08 * dt);
      c.smokeIntensity = Math.max(0.25, c.smokeIntensity - 0.04 * dt);
    }
  }

  for (const scar of state.scars) {
    scar.age += dt;
    scar.intensity = Math.max(0.25, 1.0 - scar.age * 0.02);
  }
}
