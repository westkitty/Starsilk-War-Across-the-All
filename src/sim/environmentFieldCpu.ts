import { clamp, dist3, smoothstep, type SeededRng, type Vec3 } from './prng';
import type { SimulationState, VacuumBlossomState } from './types';

/**
 * Shared deterministic Sector Te terrain height function (in meters).
 * Used identically by both CPU wreckage impact physics and 3D terrain mesh generation.
 * Southern promontory around (0, 2150) hosts the elevated Command Observatory terrace.
 */
export function sectorTeTerrainHeight(x: number, z: number): number {
  const rx = x * 0.00055;
  const rz = z * 0.00055;

  // Multi-octave ridged alpine waves
  const w1 = 1 - Math.abs(Math.sin(rx * 1.8 + Math.cos(rz * 1.4) * 0.7));
  const w2 = 1 - Math.abs(Math.sin(rx * 3.7 - rz * 2.9 + 1.1));
  const w3 = Math.sin(rx * 8.1 + rz * 6.4) * 0.5 + 0.5;
  let h = w1 * 210 + w2 * 95 + w3 * 28;

  // Central glacial valley channel running roughly North-South (-Z to +Z)
  const valleyDist = Math.abs(x + Math.sin(z * 0.0007) * 340);
  const valleyFactor = smoothstep(140, 1250, valleyDist);
  h = h * (0.28 + 0.72 * valleyFactor) + valleyFactor * 70;

  // Perimeter massif ring creating monumental horizon scale
  const r = Math.sqrt(x * x + z * z);
  const rim = smoothstep(1600, 3250, r);
  h += rim * (290 + 180 * Math.abs(Math.sin(Math.atan2(z, x) * 5.0 + rx * 2.0)));

  // Southern Observatory Promontory plateau centered at (0, 2120)
  const obsDx = x - 0;
  const obsDz = z - 2120;
  const obsDist = Math.sqrt(obsDx * obsDx + obsDz * obsDz);
  if (obsDist < 380) {
    const blend = 1 - smoothstep(130, 380, obsDist);
    h = h * (1 - blend) + 355 * blend;
  }

  return Math.max(12, h);
}

export const OBSERVATORY_SITE = { x: 0, y: sectorTeTerrainHeight(0, 2120), z: 2120 };

export interface PressureSample {
  wind: Vec3;
  pressure: number; // 0..1 hazard severity
  inversionLift: number;
}

/**
 * Pure CPU atmospheric pressure & barometric wind field matching Vortenbray's GPU FLUX_FIELD.
 */
export function sampleSectorTeAtmosphere(state: SimulationState, pos: Vec3): PressureSample {
  const vb = state.vortenbray;
  const dx = pos.x - vb.position.x;
  const dy = pos.y - vb.position.y;
  const dz = pos.z - vb.position.z;
  const radial = Math.sqrt(dx * dx + dz * dz);
  const distAll = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const r = vb.stormRadius;

  const falloff = Math.exp(-radial / Math.max(200, r)) * Math.exp(-Math.abs(dy) / 950);
  const invR = 1 / Math.max(40, radial);
  const tangX = -dz * invR;
  const tangZ = dx * invR;

  const vortexSpeed = (62 + 48 * vb.pressureIntensity) * falloff;
  // Stratified altitude shear + inversion updraft around Vortenbray core
  const stratBand = Math.exp(-Math.pow((pos.y - 1350) / 520, 2));
  const globalWindX = 18 * stratBand * Math.sin(state.simTime * 0.14 + pos.z * 0.0012);
  const globalWindZ = -14 * stratBand;
  const verticalLift = (vb.semantic === 'action' ? 38 : 16) * falloff * (1 - clamp(radial / 700, 0, 1));

  // Add vacuum blossom inward pull during telegraph/inversion phases
  let pullX = 0;
  let pullY = 0;
  let pullZ = 0;
  let blossomStress = 0;
  for (const b of state.blossoms) {
    const bd = dist3(pos, b.position);
    if (bd < b.maxRadius * 2.2) {
      const k = 1 - bd / (b.maxRadius * 2.2);
      const strength = b.phase === 'collapse' ? 95 : b.phase === 'inversion' ? 52 : 22;
      const invD = 1 / Math.max(15, bd);
      pullX += (b.position.x - pos.x) * invD * strength * k;
      pullY += (b.position.y - pos.y) * invD * strength * k;
      pullZ += (b.position.z - pos.z) * invD * strength * k;
      blossomStress = Math.max(blossomStress, k * (b.phase === 'collapse' ? 1 : 0.65));
    }
  }

  const pressure = clamp(falloff * 0.9 + blossomStress * 0.8 + (1 - clamp(distAll / 1500, 0, 1)) * 0.3, 0, 1);

  return {
    wind: {
      x: tangX * vortexSpeed + globalWindX + pullX,
      y: verticalLift + pullY,
      z: tangZ * vortexSpeed + globalWindZ + pullZ,
    },
    pressure,
    inversionLift: verticalLift,
  };
}

export function spawnVacuumBlossom(
  state: SimulationState,
  position: Vec3,
  maxRadius: number,
  duration = 7.4,
): VacuumBlossomState {
  const blossom: VacuumBlossomState = {
    id: state.nextId++,
    position: { ...position },
    radius: maxRadius * 0.25,
    maxRadius,
    phase: 'telegraph',
    age: 0,
    duration,
    deletedVesselCount: 0,
    collapseTriggered: false,
  };
  state.blossoms.push(blossom);
  state.recentEvents.push({
    id: state.nextId++,
    kind: 'vacuum_telegraph',
    position: { ...position },
    energy: 0.75,
    radius: maxRadius,
    time: state.simTime,
  });
  return blossom;
}

export function stepVortenbrayAndBlossoms(
  state: SimulationState,
  dt: number,
  rng: SeededRng,
): void {
  const vb = state.vortenbray;
  vb.prevPosition = { ...vb.position };
  vb.phaseTimer += dt;

  // Vortenbray patrols the upper stratospheric rift in a monumental figure-eight sweep
  const t = state.simTime;
  const targetX = Math.sin(t * 0.055) * 820;
  const targetY = 1420 + Math.sin(t * 0.09) * 140;
  const targetZ = -320 + Math.sin(t * 0.11) * 380;

  vb.velocity.x = (targetX - vb.position.x) * 0.35;
  vb.velocity.y = (targetY - vb.position.y) * 0.35;
  vb.velocity.z = (targetZ - vb.position.z) * 0.35;
  vb.position.x += vb.velocity.x * dt;
  vb.position.y += vb.velocity.y * dt;
  vb.position.z += vb.velocity.z * dt;
  vb.yaw = Math.atan2(vb.velocity.x, vb.velocity.z);

  // Cycle Vortenbray tactical phases cleanly: approach -> prepare -> action -> recovery
  const cycle = vb.phaseTimer % 22;
  if (cycle < 5) {
    vb.semantic = 'approach';
    vb.pressureIntensity = 0.45;
  } else if (cycle < 10) {
    vb.semantic = 'prepare';
    vb.pressureIntensity = 0.75;
  } else if (cycle < 16) {
    vb.semantic = 'action';
    vb.pressureIntensity = 1.0;
  } else {
    vb.semantic = 'recovery';
    vb.pressureIntensity = 0.55;
  }

  // Periodically open telegraphed Vacuum Blossoms around active flight corridors
  vb.nextBlossomTimer -= dt;
  if (vb.nextBlossomTimer <= 0 && state.blossoms.length < 4) {
    vb.nextBlossomTimer = rng.range(7.5, 11.5);
    // Bias toward clusters of elevated ships or stratospheric flight lanes near Vortenbray
    const highAltCandidates = state.vessels.filter(
      (v) => v.alive && !v.evacuated && v.faction !== 'drakken' && v.position.y > 1050,
    );
    let spawnPos: Vec3;
    if (highAltCandidates.length > 0 && rng.next() < 0.75) {
      const pick = highAltCandidates[rng.int(0, highAltCandidates.length - 1)];
      spawnPos = {
        x: pick.position.x + rng.range(-110, 110),
        y: clamp(pick.position.y + rng.range(-70, 70), 1080, 2150),
        z: pick.position.z + rng.range(-110, 110),
      };
    } else {
      spawnPos = {
        x: vb.position.x + rng.range(-650, 650),
        y: rng.range(1150, 1950),
        z: vb.position.z + rng.range(-480, 520),
      };
    }
    spawnVacuumBlossom(state, spawnPos, rng.range(230, 310), 7.4);
  }

  // Advance active Vacuum Blossoms and execute non-fiery vacuum deletion on collapse
  for (let i = state.blossoms.length - 1; i >= 0; i--) {
    const b = state.blossoms[i];
    b.age += dt;
    const p = b.age / b.duration;
    if (p < 0.43) {
      b.phase = 'telegraph';
      b.radius = b.maxRadius * (0.28 + 0.32 * (p / 0.43));
    } else if (p < 0.65) {
      b.phase = 'inversion';
      const u = (p - 0.43) / 0.22;
      b.radius = b.maxRadius * (0.6 + 0.4 * u);
    } else if (p < 0.82) {
      b.phase = 'collapse';
      const u = (p - 0.65) / 0.17;
      b.radius = b.maxRadius * (1.0 - 0.75 * u);

      if (!b.collapseTriggered) {
        b.collapseTriggered = true;
        const killR = b.maxRadius * 0.72;
        for (const v of state.vessels) {
          if (!v.alive || v.evacuated || v.faction === 'drakken') continue;
          if (v.vesselClass === 'defense_platform') continue;
          const d = dist3(v.position, b.position);
          if (d <= killR) {
            // Canonical vacuum deletion: ships disappear cleanly without invented fiery debris
            v.alive = false;
            v.hp = 0;
            v.deletionCause = 'vacuum_blossom';
            v.destructionStage = 'deleted';
            b.deletedVesselCount++;
            state.deletedByVacuum++;
            if (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') {
              state.objective.lostTransports++;
            }
          }
        }
        state.recentEvents.push({
          id: state.nextId++,
          kind: 'vacuum_deletion',
          position: { ...b.position },
          energy: 1.25,
          radius: b.maxRadius * 2.0,
          time: state.simTime,
        });
      }
    } else if (p < 1.0) {
      b.phase = 'dissipate';
      b.radius = b.maxRadius * 0.25 * (1 - (p - 0.82) / 0.18);
    } else {
      state.blossoms.splice(i, 1);
    }
  }
}
