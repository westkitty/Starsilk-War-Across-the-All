import { SeededRng, type Vec3 } from './prng';
import { SpatialHashGrid } from './spatialHash';
import {
  spawnVacuumBlossom,
  stepVortenbrayAndBlossoms,
} from './environmentFieldCpu';
import {
  PHAROS_ECLIPSE_DIR,
  PHAROS_NODE_CENTER,
  populatePharosFleet,
} from './pharosSystem';
import {
  createInitialAurealState,
  jumpAurealPhase,
  populateAurealFleet,
  stepAurealTimeline,
} from './aurealSystem';
import { applyVesselDamage, stepDestructionAndDebris } from './destructionSystem';
import { makeVessel, populateSectorTeFleet, stepFleetSimulation } from './fleetSystem';
import type {
  AftermathSummary,
  AurealPhaseId,
  CapitalComponentId,
  Faction,
  FormationType,
  GameModeId,
  OrderType,
  SimulationState,
  TelemetrySnapshot,
  TheaterId,
  VesselClass,
} from './types';

export const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 5;

export class SimulationEngine {
  public state: SimulationState;
  private rng: SeededRng;
  private readonly grid = new SpatialHashGrid(240);
  private accumulator = 0;

  constructor(
    seed = 20261209,
    theater: TheaterId = 'sector-te',
    mode: GameModeId = 'historical',
  ) {
    this.rng = new SeededRng(seed);
    this.state = this.createInitialState(seed, theater, mode);
    this.populateTheater();
  }

  private populateTheater(): void {
    if (this.state.theater === 'pharos') {
      populatePharosFleet(this.state, this.rng, makeVessel);
    } else if (this.state.theater === 'aureal-gate') {
      populateAurealFleet(this.state, this.rng, makeVessel);
    } else {
      populateSectorTeFleet(this.state, this.rng);
      // Seed an opening vacuum blossom telegraph so the atmospheric threat is legible early in Sector Te
      spawnVacuumBlossom(this.state, { x: 260, y: 1520, z: 220 }, 260, 7.4);
    }
  }

  private createInitialState(seed: number, theater: TheaterId, mode: GameModeId): SimulationState {
    const isPharos = theater === 'pharos';
    const isAureal = theater === 'aureal-gate';
    return {
      seed,
      theater,
      mode,
      simTime: 0,
      stepCount: 0,
      vessels: [],
      chunks: [],
      blossoms: [],
      beams: [],
      scars: [],
      recentEvents: [],
      vortenbray: {
        position: { x: 0, y: 1420, z: -320 },
        prevPosition: { x: 0, y: 1420, z: -320 },
        velocity: { x: 22, y: 0, z: 12 },
        yaw: 0,
        semantic: 'prepare',
        phaseTimer: 4.5,
        pressureIntensity: 0.72,
        nextBlossomTimer: 6.5,
        stormRadius: 1150,
      },
      pharosNode: {
        center: { ...PHAROS_NODE_CENTER },
        coreRadius: 165,
        ringRadii: [540, 760, 920],
        eclipseDir: { ...PHAROS_ECLIPSE_DIR },
        rubyIntensity: 1.0,
      },
      aureal: createInitialAurealState(),
      objective: {
        evacTarget: isAureal ? 8 : isPharos ? 0 : 10,
        evacuatedCount: 0,
        lostTransports: 0,
        totalTransports: isAureal ? 18 : isPharos ? 0 : 26,
        remainingTransports: isAureal ? 18 : isPharos ? 0 : 26,
        maxAllowedLost: isAureal ? 9 : isPharos ? 99 : 11,
        hardpointsTotal: isPharos ? 6 : 0,
        hardpointsSuppressed: 0,
        hardpointsTarget: isPharos ? 4 : 0,
        capitalsLost: 0,
        maxCapitalsLost: isPharos ? 4 : 6,
        elapsedTime: 0,
        status: 'active',
        outcomeNote: isAureal
          ? 'Cover withdrawing rescue vessels past 1,950m cordon while the Aureal Gate crisis escalates.'
          : isPharos
            ? 'Suppress 4 of 6 Forward Node defense hardpoints across multi-vector assault lanes without losing 4 capital cruisers.'
            : 'Escort civilian evacuation vessels above 2,560m corridor while avoiding Vortenbray vacuum blossoms.',
      },
      selectedIds: new Set<number>(),
      controlGroups: new Map<number, number[]>(),
      commandHistory: [],
      nextId: 1,
      deletedByVacuum: 0,
      destroyedConventional: 0,
    };
  }

  public reset(seed = this.state.seed, theater = this.state.theater, mode = this.state.mode): void {
    this.accumulator = 0;
    this.rng = new SeededRng(seed);
    this.state = this.createInitialState(seed, theater, mode);
    this.populateTheater();
  }

  public stepFixed(dt: number): void {
    this.state.simTime += dt;
    this.state.stepCount++;
    this.state.objective.elapsedTime = this.state.simTime;

    if (this.state.theater === 'sector-te') {
      stepVortenbrayAndBlossoms(this.state, dt, this.rng);
    } else if (this.state.theater === 'aureal-gate') {
      stepAurealTimeline(this.state, dt);
    }
    stepFleetSimulation(this.state, this.grid, dt, this.rng);
    stepDestructionAndDebris(this.state, dt, this.rng);

    const obj = this.state.objective;
    if (this.state.theater === 'sector-te') {
      const remainingTransports = this.state.vessels.filter(
        (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
      ).length;
      obj.remainingTransports = remainingTransports;

      if (obj.status === 'active') {
        if (obj.evacuatedCount >= obj.evacTarget) {
          obj.status = 'victory';
          obj.outcomeNote = `Evacuation corridor held: ${obj.evacuatedCount} civilian transports cleared the stratosphere.`;
        } else if (
          obj.lostTransports >= obj.maxAllowedLost ||
          (remainingTransports === 0 && obj.evacuatedCount < obj.evacTarget)
        ) {
          obj.status = 'defeat';
          obj.outcomeNote = `Evacuation corridor collapsed: ${obj.lostTransports} transports lost before reaching orbit.`;
        }
      }
    } else if (this.state.theater === 'pharos') {
      if (obj.status === 'active') {
        if (obj.hardpointsSuppressed >= obj.hardpointsTarget) {
          obj.status = 'victory';
          obj.outcomeNote = `Forward Node perimeter breached: ${obj.hardpointsSuppressed} of ${obj.hardpointsTotal} defense hardpoints suppressed along the Ruby Eclipse corridor.`;
        } else if (obj.capitalsLost >= obj.maxCapitalsLost) {
          obj.status = 'defeat';
          obj.outcomeNote = `Assault formation broken: ${obj.capitalsLost} capital cruisers lost before breaching the Forward Node.`;
        }
      }
    } else if (this.state.theater === 'aureal-gate') {
      const remainingRescue = this.state.vessels.filter(
        (v) =>
          (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') &&
          v.faction !== 'drakken' &&
          v.alive &&
          !v.evacuated,
      ).length;
      obj.remainingTransports = remainingRescue;
      obj.evacuatedCount = this.state.aureal.rescuedCount;
      obj.lostTransports = this.state.aureal.lostRescueShips;

      if (obj.status === 'active') {
        if (this.state.aureal.rescuedCount >= this.state.aureal.rescueTarget) {
          obj.status = 'victory';
          obj.outcomeNote = `Rescue cordon cleared: ${this.state.aureal.rescuedCount} vessels withdrew; wider containment remains immutable.`;
        } else if (
          this.state.aureal.lostRescueShips >= this.state.aureal.maxLostRescueShips ||
          (remainingRescue === 0 && this.state.aureal.rescuedCount < this.state.aureal.rescueTarget)
        ) {
          obj.status = 'defeat';
          obj.outcomeNote = `Rescue cordon lost: ${this.state.aureal.lostRescueShips} vessels destroyed before clearing the Aureal perimeter.`;
        }
      }
    }

    // Keep recentEvents bounded to a short dispatch buffer consumed by render/audio bridges
    if (this.state.recentEvents.length > 64) {
      this.state.recentEvents.splice(0, this.state.recentEvents.length - 64);
    }
  }

  public advance(frameDt: number): number {
    const clamped = Math.min(0.15, Math.max(0, frameDt));
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.stepFixed(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    return steps;
  }

  public drainEvents() {
    if (this.state.recentEvents.length === 0) return [];
    const copy = this.state.recentEvents.slice();
    this.state.recentEvents.length = 0;
    return copy;
  }

  public selectUnits(unitIds: readonly number[], additive = false): void {
    if (!additive) this.state.selectedIds.clear();
    for (const id of unitIds) {
      const v = this.state.vessels.find((u) => u.id === id);
      if (v && v.alive && !v.evacuated) {
        this.state.selectedIds.add(id);
      }
    }
    this.state.commandHistory.push({
      step: this.state.stepCount,
      type: 'select',
      unitIds: [...this.state.selectedIds],
    });
  }

  public assignControlGroup(slot: number, unitIds: readonly number[]): void {
    this.state.controlGroups.set(slot, [...unitIds]);
  }

  public selectControlGroup(slot: number): number[] {
    const ids = (this.state.controlGroups.get(slot) ?? []).filter((id) => {
      const v = this.state.vessels.find((u) => u.id === id);
      return v && v.alive && !v.evacuated;
    });
    this.selectUnits(ids, false);
    return ids;
  }

  public issueOrder(
    unitIds: readonly number[],
    order: OrderType,
    targetPos?: Vec3,
    targetId: number | null = null,
  ): number {
    const idSet = new Set(unitIds);
    let updated = 0;
    for (const v of this.state.vessels) {
      if (!idSet.has(v.id) || !v.alive || v.evacuated || v.faction === 'drakken') continue;
      v.order = order;
      v.orderTargetId = targetId;
      if (targetPos) v.orderTarget = { ...targetPos };
      updated++;
    }
    this.state.commandHistory.push({
      step: this.state.stepCount,
      type: 'order',
      unitIds: [...unitIds],
      order,
      targetPos: targetPos ? { ...targetPos } : undefined,
      targetId,
    });
    return updated;
  }

  public setFormation(unitIds: readonly number[], formation: FormationType): number {
    const idSet = new Set(unitIds);
    let updated = 0;
    for (const v of this.state.vessels) {
      if (!idSet.has(v.id) || !v.alive || v.evacuated || v.faction === 'drakken') continue;
      v.formation = formation;
      updated++;
    }
    this.state.commandHistory.push({
      step: this.state.stepCount,
      type: 'formation',
      unitIds: [...unitIds],
      formation,
    });
    return updated;
  }

  /**
   * Deterministic test/diagnostics helper driving genuine structural damage and
   * multi-section fracture through the real destruction state machine.
   */
  public applyDirectCapitalDamage(
    unitId: number,
    amount: number,
    preferredComponent?: CapitalComponentId,
  ): boolean {
    const v = this.state.vessels.find((u) => u.id === unitId);
    if (!v || !v.alive) return false;
    applyVesselDamage(this.state, v, amount, this.rng, preferredComponent);
    this.state.commandHistory.push({
      step: this.state.stepCount,
      type: 'damage_test',
      unitIds: [unitId],
    });
    return true;
  }

  public triggerVacuumBlossomAt(position: Vec3, radius = 280): number {
    const b = spawnVacuumBlossom(this.state, position, radius, 6.2);
    this.state.commandHistory.push({
      step: this.state.stepCount,
      type: 'blossom_test',
      unitIds: [],
      targetPos: { ...position },
    });
    return b.id;
  }

  public setAurealPhase(phase: AurealPhaseId): void {
    jumpAurealPhase(this.state, phase);
  }

  public getTelemetry(): TelemetrySnapshot {
    const aliveByFaction: Record<Faction, number> = { administration: 0, civilian: 0, drakken: 0 };
    const aliveByClass: Record<VesselClass, number> = {
      interceptor: 0,
      line: 0,
      capital: 0,
      evac_liner: 0,
      freighter: 0,
      defense_platform: 0,
      drakken_skirmisher: 0,
    };
    let activeSimulatedVessels = 0;
    for (const v of this.state.vessels) {
      if (!v.alive || v.evacuated) continue;
      activeSimulatedVessels++;
      aliveByFaction[v.faction]++;
      aliveByClass[v.vesselClass]++;
    }
    return {
      seed: this.state.seed,
      theater: this.state.theater,
      mode: this.state.mode,
      simTime: this.state.simTime,
      stepCount: this.state.stepCount,
      activeSimulatedVessels,
      aliveByFaction,
      aliveByClass,
      deletedByVacuum: this.state.deletedByVacuum,
      destroyedConventional: this.state.destroyedConventional,
      activeDebrisChunks: this.state.chunks.length,
      activeVacuumBlossoms: this.state.blossoms.length,
      evacuatedLiners:
        this.state.theater === 'aureal-gate'
          ? this.state.aureal.rescuedCount
          : this.state.objective.evacuatedCount,
      selectedCount: this.state.selectedIds.size,
      objectiveStatus: this.state.objective.status,
      aurealPhase: this.state.theater === 'aureal-gate' ? this.state.aureal.phase : undefined,
    };
  }

  public getAftermath(): AftermathSummary {
    const survivingVessels = this.state.vessels.filter((v) => v.alive || v.evacuated).length;
    const survivingCapitals = this.state.vessels.filter((v) => v.vesselClass === 'capital' && v.alive).length;
    const isPharos = this.state.theater === 'pharos';
    const isAureal = this.state.theater === 'aureal-gate';
    const containmentAchieved = isAureal && this.state.aureal.phase === 'siege_wall';
    return {
      theater: this.state.theater,
      mode: this.state.mode,
      historicalDateLabel:
        this.state.theater === 'sector-te'
          ? 'Undated Blood Eclipse War Incident (Date Unknown in Canon)'
          : isPharos
            ? 'Year 121 — Siege of the Ruby Eclipse'
            : "Year 170 — Aureal Gate & Hal'Ven Heliocide",
      localResult: this.state.objective.status,
      localReason: this.state.objective.outcomeNote,
      historicalBoundaryNote: isAureal
        ? `Year 170 (Aureal Gate -> Hal'Ven Heliocide): Drakken weaponized Starsilk proved the Shard God can be harmed. The Shard God responded surgically across the Hal'Ven Cluster, collapsing stars into singularities to form the Siege Wall. Local rescue does not reverse containment (${containmentAchieved ? 'CONTAINMENT ACHIEVED' : 'CONTAINMENT IMMINENT'}).`
        : isPharos
          ? 'Pharos (Year 121): Wider strategic finality remains unsettled in the historical record. Local penetration or withdrawal does not overwrite wider campaign history.'
          : 'Local tactical survival is independent of recorded Sector Te history: Vortenbray inverted the sky and deleted fleeing ships via violent vacuum blossoms.',
      elapsedSeconds: this.state.simTime,
      totalInitialVessels: this.state.vessels.length,
      survivingVessels,
      survivingCapitals,
      evacuatedTransports: isAureal ? this.state.aureal.rescuedCount : this.state.objective.evacuatedCount,
      lostTransports: isAureal ? this.state.aureal.lostRescueShips : this.state.objective.lostTransports,
      hardpointsSuppressed: this.state.objective.hardpointsSuppressed,
      hardpointsTotal: this.state.objective.hardpointsTotal,
      capitalsLost: this.state.objective.capitalsLost,
      rescuedVessels: this.state.aureal.rescuedCount,
      aurealPhase: this.state.aureal.phase,
      containmentAchieved,
      destroyedConventional: this.state.destroyedConventional,
      deletedByVacuum: this.state.deletedByVacuum,
    };
  }
}
