import { clamp, dist3, smoothstep, type SeededRng, type Vec3 } from './prng';
import type { SimulationState, VacuumBlossomState } from './types';

function hash2D(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + 1442695041;
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedMultifractal(x: number, z: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 0.00058;
  let weight = 1.0;

  for (let oct = 0; oct < 5; oct++) {
    const n = valueNoise2D(x * freq + oct * 19.7, z * freq - oct * 31.3);
    let signal = 1 - Math.abs(n * 2 - 1);
    signal = Math.pow(signal, 1.85) * weight;
    weight = clamp(signal * 1.45, 0.25, 1.0);
    sum += signal * amp;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Shared deterministic Sector Te terrain height function (in meters).
 * Uses a 5-octave domain-warped ridged multifractal so CPU debris impact physics
 * and high-resolution GPU alpine terrain match identically.
 * Southern promontory around (0, 2120) hosts the elevated Command Observatory terrace.
 */
export function sectorTeTerrainHeight(x: number, z: number): number {
  const warpX = (valueNoise2D(x * 0.00038 + 11.3, z * 0.00038 - 7.1) - 0.5) * 680;
  const warpZ = (valueNoise2D(x * 0.00038 - 23.7, z * 0.00038 + 17.9) - 0.5) * 680;
  const wx = x + warpX;
  const wz = z + warpZ;

  const ridge = ridgedMultifractal(wx, wz);
  const fineCrest = Math.pow(1 - Math.abs(valueNoise2D(wx * 0.0036, wz * 0.0036) * 2 - 1), 2.1);

  // Monumental jagged alpine range (baseline + high peaks)
  let h = 44 + ridge * 680 + fineCrest * 85;

  // Broad flat-bottomed glacial valley basin running North-South (z in [-1850, 2020]) to cliff beneath Observatory
  const valleyCenterX = Math.sin(z * 0.00055) * 260;
  const valleyDist = Math.abs(x - valleyCenterX);
  const valleyWidthMix = smoothstep(320, 1380, valleyDist);
  const valleyZone = (1 - smoothstep(1960, 2160, z)) * smoothstep(-1850, -900, z);
  const valleyCarve = valleyZone * (1 - valleyWidthMix);
  const floorUndulation = valueNoise2D(x * 0.0022, z * 0.0022) * 34;
  h = h * (1 - valleyCarve * 0.9) + (42 + floorUndulation) * (valleyCarve * 0.9);

  // Towering flanking walls and outer perimeter mountain massif (550m - 1180m peaks), open through southern canyon overlook
  const r = Math.hypot(x, z);
  const rim = smoothstep(1380, 3450, r) * (1 - valleyCarve);
  if (rim > 0.001) {
    const spurDetail = ridgedMultifractal(wx * 1.35 + 41.2, wz * 1.35 - 18.6);
    h += rim * (320 + spurDetail * 540);
  }

  // Southern Observatory Promontory plateau centered at (0, 2120) with steep northern cliff into valley basin
  const obsDx = x;
  const obsDz = z - 2120;
  const obsDist = Math.hypot(obsDx, obsDz);
  if (obsDist < 245) {
    const northBias = 1.45 - 0.6 * smoothstep(-35, 35, obsDz);
    const outerFade = 1 - smoothstep(212, 245, obsDist);
    const blend = outerFade * (1 - smoothstep(82, 245, obsDist * northBias));
    h = h * (1 - blend) + 355 * blend;
  }

  return clamp(h, 28, 1240);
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

  const sev = clamp(state.envSeverity ?? 1.0, 0.25, 2.0);
  // Cycle Vortenbray tactical phases cleanly: approach -> prepare -> action -> recovery
  const cycle = vb.phaseTimer % 22;
  if (cycle < 5) {
    vb.semantic = 'approach';
    vb.pressureIntensity = clamp(0.45 * sev, 0.15, 1.35);
  } else if (cycle < 10) {
    vb.semantic = 'prepare';
    vb.pressureIntensity = clamp(0.75 * sev, 0.25, 1.5);
  } else if (cycle < 16) {
    vb.semantic = 'action';
    vb.pressureIntensity = clamp(1.0 * sev, 0.35, 1.75);
  } else {
    vb.semantic = 'recovery';
    vb.pressureIntensity = clamp(0.55 * sev, 0.2, 1.35);
  }

  // Periodically open telegraphed Vacuum Blossoms around active flight corridors
  vb.nextBlossomTimer -= dt * sev;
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
