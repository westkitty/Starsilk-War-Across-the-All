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
  private recordingEnabled = true;
  public initialEnvSeverity: number;
  private lastBookmarkedEventId = 0;

  constructor(
    seed = 20261209,
    theater: TheaterId = 'sector-te',
    mode: GameModeId = 'historical',
    opts: { envSeverity?: number; recordCommands?: boolean } = {},
  ) {
    this.rng = new SeededRng(seed);
    this.recordingEnabled = opts.recordCommands ?? true;
    this.initialEnvSeverity = opts.envSeverity ?? 1.0;
    this.state = this.createInitialState(seed, theater, mode, this.initialEnvSeverity);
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

    if (this.state.mode === 'tactical') {
      const lateralShift = this.rng.range(-260, 260);
      const depthShift = this.rng.range(-180, 180);
      const formations: FormationType[] = ['wedge', 'screen', 'line', 'dispersed'];
      const pickedForm = formations[this.rng.int(0, formations.length - 1)];
      for (const v of this.state.vessels) {
        if (v.groupId >= 1 && v.groupId <= 4 && v.vesselClass !== 'defense_platform') {
          v.position.x += lateralShift * (v.groupId % 2 === 0 ? -0.6 : 0.6);
          v.position.z += depthShift;
          if (v.faction === 'administration') v.formation = pickedForm;
        }
      }
      if (this.state.theater === 'sector-te') {
        this.state.vortenbray.phaseTimer = this.rng.range(1.5, 14.0);
        this.state.vortenbray.nextBlossomTimer = this.rng.range(3.5, 7.5);
      }
    }

    const openingPos =
      this.state.theater === 'pharos'
        ? { ...PHAROS_NODE_CENTER }
        : this.state.theater === 'aureal-gate'
          ? { ...this.state.aureal.gateCenter }
          : { ...this.state.vortenbray.position };
    const openingLabel =
      this.state.theater === 'pharos'
        ? 'Pharos · Ruby Eclipse Engagement Opens'
        : this.state.theater === 'aureal-gate'
          ? 'Aureal Gate · Year 170 Engagement Opens'
          : 'Sector Te · Airwar Stratospheric Battle Opens';
    this.state.bookmarks.push({
      id: this.state.nextId++,
      time: 0,
      step: 0,
      theater: this.state.theater,
      kind: 'opening',
      label: openingLabel,
      position: openingPos,
    });
  }

  private createInitialState(
    seed: number,
    theater: TheaterId,
    mode: GameModeId,
    envSeverity: number,
  ): SimulationState {
    const isPharos = theater === 'pharos';
    const isAureal = theater === 'aureal-gate';
    const sev = Math.max(0.25, Math.min(2.0, envSeverity));
    return {
      seed,
      theater,
      mode,
      envSeverity: sev,
      simTime: 0,
      stepCount: 0,
      vessels: [],
      chunks: [],
      blossoms: [],
      beams: [],
      scars: [],
      recentEvents: [],
      bookmarks: [],
      vortenbray: {
        position: { x: 0, y: 1420, z: -320 },
        prevPosition: { x: 0, y: 1420, z: -320 },
        velocity: { x: 22, y: 0, z: 12 },
        yaw: 0,
        semantic: 'prepare',
        phaseTimer: 4.5,
        pressureIntensity: 0.72 * sev,
        nextBlossomTimer: 6.5 / sev,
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
        outcomeNote:
          mode === 'sandbox'
            ? 'NON-CANONICAL WAR SANDBOX: Free force configuration, severity control, and unrestricted observation.'
            : isAureal
              ? 'Cover withdrawing rescue vessels past 1,950m cordon while the Aureal Gate crisis escalates.'
              : isPharos
                ? 'Suppress 4 of 6 Forward Node defense hardpoints across multi-vector assault lanes without losing 4 capital cruisers.'
                : 'Escort civilian evacuation vessels above 2,560m corridor while avoiding Vortenbray vacuum blossoms.',
      },
      selectedIds: new Set<number>(),
      controlGroups: new Map<number, number[]>(),
      commandHistory: [],
      replayCommands: [],
      nextId: 1,
      deletedByVacuum: 0,
      destroyedConventional: 0,
    };
  }

  public reset(
    seed = this.state.seed,
    theater = this.state.theater,
    mode = this.state.mode,
    opts: { envSeverity?: number; recordCommands?: boolean } = {},
  ): void {
    this.accumulator = 0;
    this.lastBookmarkedEventId = 0;
    this.recordingEnabled = opts.recordCommands ?? true;
    this.initialEnvSeverity = opts.envSeverity ?? this.state.envSeverity;
    this.rng = new SeededRng(seed);
    this.state = this.createInitialState(seed, theater, mode, this.initialEnvSeverity);
    this.populateTheater();
  }

  public setRecordingEnabled(enabled: boolean): void {
    this.recordingEnabled = enabled;
  }

  public setEnvironmentalSeverity(severity: number): void {
    const clamped = Math.max(0.25, Math.min(2.0, severity));
    this.state.envSeverity = clamped;
    if (this.recordingEnabled) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'env_severity',
        envSeverity: clamped,
      });
    }
  }

  public spawnSandboxSquadron(
    vesselClass: VesselClass,
    faction: Faction,
    count: number,
    center?: Vec3,
    record = true,
  ): number[] {
    const maxCap = 480;
    const clampedCount = Math.max(1, Math.min(24, Math.floor(count)));
    const allowed = Math.max(0, Math.min(clampedCount, maxCap - this.state.vessels.length));
    if (allowed === 0) return [];

    const anchor: Vec3 = center ?? (
      this.state.theater === 'pharos'
        ? { x: 0, y: 1320, z: 960 }
        : this.state.theater === 'aureal-gate'
          ? { x: 0, y: 1320, z: 860 }
          : { x: -240, y: 1540, z: 780 }
    );
    const createdIds: number[] = [];
    const defaultTarget =
      this.state.theater === 'pharos'
        ? { ...PHAROS_NODE_CENTER }
        : this.state.theater === 'aureal-gate'
          ? { ...this.state.aureal.gateCenter }
          : { ...this.state.vortenbray.position };
    const defaultOrder: OrderType = faction === 'drakken' ? 'attack' : vesselClass === 'evac_liner' || vesselClass === 'freighter' ? 'move' : 'attack';
    const orderTgt =
      faction === 'drakken'
        ? { x: 0, y: 1300, z: 1200 }
        : defaultTarget;

    const groupId = faction === 'drakken' ? 9 : 1;
    let nextSlot = 0;
    for (const vessel of this.state.vessels) {
      if (vessel.groupId === groupId && vessel.vesselClass === vesselClass) {
        nextSlot = Math.max(nextSlot, vessel.formationSlot + 1);
      }
    }
    for (let i = 0; i < allowed; i++) {
      const col = (i % 5) - 2;
      const row = Math.floor(i / 5);
      const pos: Vec3 = {
        x: anchor.x + col * 110 + this.rng.range(-18, 18),
        y: anchor.y + row * 55 + this.rng.range(-12, 12),
        z: anchor.z + row * 95 + this.rng.range(-18, 18),
      };
      const v = makeVessel(
        this.state.nextId++,
        `SBX-${faction.slice(0, 3).toUpperCase()}-${this.state.nextId}`,
        vesselClass,
        faction,
        pos,
        { x: 0, y: 0, z: faction === 'drakken' ? 1 : -1 },
        groupId,
        nextSlot + i,
        'wedge',
        defaultOrder,
        orderTgt,
        this.rng,
      );
      this.state.vessels.push(v);
      createdIds.push(v.id);
      if (faction === 'administration') {
        const g1 = this.state.controlGroups.get(1) ?? [];
        g1.push(v.id);
        this.state.controlGroups.set(1, g1);
      }
    }

    if (record && this.recordingEnabled) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'spawn',
        vesselClass,
        faction,
        count: allowed,
        targetPos: { ...anchor },
      });
    }
    return createdIds;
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
    const isSandbox = this.state.mode === 'sandbox';

    if (this.state.theater === 'sector-te') {
      const remainingTransports = this.state.vessels.filter(
        (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
      ).length;
      obj.remainingTransports = remainingTransports;

      if (!isSandbox && obj.status === 'active') {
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
      if (!isSandbox && obj.status === 'active') {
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

      if (!isSandbox && obj.status === 'active') {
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

    // Record key causal spatial events into Director Bookmarks (deduplicated by event ID)
    for (const ev of this.state.recentEvents) {
      if (ev.id <= this.lastBookmarkedEventId) continue;
      this.lastBookmarkedEventId = ev.id;
      if (
        ev.kind === 'capital_fracture' ||
        ev.kind === 'vacuum_deletion' ||
        ev.kind === 'debris_impact' ||
        ev.kind === 'starsilk_weaponization' ||
        ev.kind === 'heliocide_collapse'
      ) {
        const label =
          ev.kind === 'capital_fracture'
            ? `Capital Fracture (${ev.time.toFixed(1)}s)`
            : ev.kind === 'vacuum_deletion'
              ? `Vacuum Blossom Deletion (${ev.time.toFixed(1)}s)`
              : ev.kind === 'debris_impact'
                ? `Debris Surface Impact (${ev.time.toFixed(1)}s)`
                : ev.kind === 'starsilk_weaponization'
                  ? `Starsilk Weaponized (${ev.time.toFixed(1)}s)`
                  : `Hal'Ven Collapse (${ev.time.toFixed(1)}s)`;
        this.state.bookmarks.push({
          id: ev.id,
          time: ev.time,
          step: this.state.stepCount,
          theater: this.state.theater,
          kind: ev.kind,
          label,
          position: { ...ev.position },
        });
        if (this.state.bookmarks.length > 48) {
          this.state.bookmarks.shift();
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
    if (this.recordingEnabled) {
      this.state.replayCommands.push({ step: this.state.stepCount, kind: 'select', unitIds: [...this.state.selectedIds] });
    }
  }

  public assignControlGroup(slot: number, unitIds: readonly number[]): void {
    this.state.controlGroups.set(slot, [...unitIds]);
    if (this.recordingEnabled) {
      this.state.replayCommands.push({ step: this.state.stepCount, kind: 'assign_group', groupSlot: slot, unitIds: [...unitIds] });
    }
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
    if (this.recordingEnabled && updated > 0) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'order',
        unitIds: [...unitIds],
        order,
        targetPos: targetPos ? { ...targetPos } : undefined,
        targetId,
      });
    }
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
    if (this.recordingEnabled && updated > 0) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'formation',
        unitIds: [...unitIds],
        formation,
      });
    }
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
    if (this.recordingEnabled) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'fracture',
        unitIds: [unitId],
        damage: amount,
        preferredComponent,
      });
    }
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
    if (this.recordingEnabled) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'blossom',
        targetPos: { ...position },
        radius,
      });
    }
    return b.id;
  }

  public setAurealPhase(phase: AurealPhaseId): void {
    jumpAurealPhase(this.state, phase);
    if (this.recordingEnabled) {
      this.state.replayCommands.push({
        step: this.state.stepCount,
        kind: 'aureal_phase',
        aurealPhase: phase,
      });
    }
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
    const isNonCanonical = this.state.mode === 'tactical' || this.state.mode === 'sandbox';
    const modeLabel =
      this.state.mode === 'tactical'
        ? 'TACTICAL SIMULATION (NON-CANONICAL VARIANT)'
        : this.state.mode === 'sandbox'
          ? 'WAR SANDBOX (NON-CANONICAL EXPERIMENTATION)'
          : this.state.mode === 'observatory'
            ? 'CINEMATIC OBSERVATORY (LIVE WITNESS)'
            : 'HISTORICAL RECONSTRUCTION';

    const canonNote = isAureal
      ? `Year 170 (Aureal Gate -> Hal'Ven Heliocide): Drakken weaponized Starsilk proved the Shard God can be harmed. The Shard God responded surgically across the Hal'Ven Cluster, collapsing stars into singularities to form the Siege Wall. Local rescue does not reverse containment (${containmentAchieved ? 'CONTAINMENT ACHIEVED' : 'CONTAINMENT IMMINENT'}).`
      : isPharos
        ? 'Pharos (Year 121): Wider strategic finality remains unsettled in the historical record. Local penetration or withdrawal does not overwrite wider campaign history.'
        : 'Local tactical survival is independent of recorded Sector Te history: Vortenbray inverted the sky and deleted fleeing ships via violent vacuum blossoms.';

    return {
      theater: this.state.theater,
      mode: this.state.mode,
      modeLabel,
      isNonCanonical,
      historicalDateLabel:
        this.state.theater === 'sector-te'
          ? 'Undated Blood Eclipse War Incident (Date Unknown in Canon)'
          : isPharos
            ? 'Year 121 — Siege of the Ruby Eclipse'
            : "Year 170 — Aureal Gate & Hal'Ven Heliocide",
      localResult: this.state.objective.status,
      localReason: this.state.objective.outcomeNote,
      historicalBoundaryNote: isNonCanonical
        ? `NON-CANONICAL RESULT (${modeLabel}): Local variations do not alter established canon. ${canonNote}`
        : canonNote,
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
