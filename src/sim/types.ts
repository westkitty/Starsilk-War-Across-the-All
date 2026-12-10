import type { Vec3 } from './prng';

export type TheaterId = 'sector-te' | 'pharos' | 'aureal-gate';
export type GameModeId = 'historical' | 'tactical' | 'sandbox' | 'observatory';

export type VesselClass =
  | 'interceptor'
  | 'line'
  | 'capital'
  | 'evac_liner'
  | 'freighter'
  | 'defense_platform'
  | 'drakken_skirmisher';

export type Faction = 'administration' | 'civilian' | 'drakken';

export type OrderType = 'move' | 'attack' | 'escort' | 'patrol' | 'hold' | 'retreat' | 'regroup';

export type FormationType = 'line' | 'wedge' | 'screen' | 'dispersed' | 'escort';

export type CapitalComponentId =
  | 'prow'
  | 'weapons'
  | 'port_engine'
  | 'starboard_engine'
  | 'sensors'
  | 'spine';

export type DestructionStage =
  | 'nominal'
  | 'warning'
  | 'subsystem_failure'
  | 'localized_rupture'
  | 'fracture'
  | 'separated'
  | 'deleted';

export type DeletionCause = 'none' | 'conventional' | 'atmospheric' | 'vacuum_blossom';

export type ChunkPartKind =
  | 'prow'
  | 'spine_fore'
  | 'spine_aft'
  | 'port_wing'
  | 'starboard_wing'
  | 'citadel';

export interface CapitalComponentState {
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface VesselState {
  id: number;
  callsign: string;
  vesselClass: VesselClass;
  faction: Faction;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  heading: Vec3;
  roll: number;
  yawSpin: number;
  maxSpeed: number;
  maxAccel: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  radius: number;
  weaponRange: number;
  weaponDamage: number;
  weaponCooldown: number;
  fireTimer: number;
  groupId: number;
  formationSlot: number;
  formation: FormationType;
  order: OrderType;
  orderTarget: Vec3;
  orderTargetId: number | null;
  targetId: number | null;
  alive: boolean;
  evacuated: boolean;
  deletionCause: DeletionCause;
  destructionStage: DestructionStage;
  fractureTimer: number;
  pressureStress: number;
  components?: Record<CapitalComponentId, CapitalComponentState>;
}

export interface DebrisChunkState {
  id: number;
  parentVesselId: number;
  parentCallsign: string;
  partKind: ChunkPartKind;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  rotation: Vec3;
  angularVelocity: Vec3;
  scale: number;
  heat: number;
  smokeIntensity: number;
  age: number;
  maxAge: number;
  inAtmosphere: boolean;
  impacted: boolean;
  cloudBurstCooldown: number;
}

export type VacuumBlossomPhase = 'telegraph' | 'inversion' | 'collapse' | 'dissipate';

export interface VacuumBlossomState {
  id: number;
  position: Vec3;
  radius: number;
  maxRadius: number;
  phase: VacuumBlossomPhase;
  age: number;
  duration: number;
  deletedVesselCount: number;
  collapseTriggered: boolean;
}

export interface BeamEventState {
  id: number;
  sourceId: number;
  faction: Faction;
  from: Vec3;
  to: Vec3;
  age: number;
  duration: number;
  colorHex: number;
  width: number;
}

export interface ImpactScarState {
  id: number;
  position: Vec3;
  radius: number;
  age: number;
  intensity: number;
}

export interface SimSpatialEvent {
  id: number;
  kind:
    | 'beam_hit'
    | 'capital_critical'
    | 'capital_fracture'
    | 'debris_cloud_entry'
    | 'debris_impact'
    | 'vacuum_telegraph'
    | 'vacuum_deletion'
    | 'evac_escaped'
    | 'vortenbray_surge'
    | 'starsilk_weaponization'
    | 'heliocide_collapse';
  position: Vec3;
  energy: number;
  radius: number;
  time: number;
}

export interface VortenbraySimState {
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  yaw: number;
  semantic: 'approach' | 'prepare' | 'action' | 'recovery';
  phaseTimer: number;
  pressureIntensity: number;
  nextBlossomTimer: number;
  stormRadius: number;
}

export interface SectorTeObjectiveState {
  evacTarget: number;
  evacuatedCount: number;
  lostTransports: number;
  totalTransports: number;
  remainingTransports: number;
  maxAllowedLost: number;
  hardpointsTotal: number;
  hardpointsSuppressed: number;
  hardpointsTarget: number;
  capitalsLost: number;
  maxCapitalsLost: number;
  elapsedTime: number;
  status: 'active' | 'victory' | 'defeat';
  outcomeNote: string;
}

export type TheaterObjectiveState = SectorTeObjectiveState;

export interface PharosNodeState {
  center: Vec3;
  coreRadius: number;
  ringRadii: number[];
  eclipseDir: Vec3;
  rubyIntensity: number;
}

export type AurealPhaseId =
  | 'conventional'
  | 'weaponization'
  | 'halven_extraction'
  | 'heliocide_collapse'
  | 'siege_wall';

export interface AurealEventState {
  phase: AurealPhaseId;
  phaseTime: number;
  weaponizationProgress: number;
  extractionProgress: number;
  collapseProgress: number;
  siegeWallProgress: number;
  sensorDegradation: number;
  gateCenter: Vec3;
  starPosition: Vec3;
  historicalStatusLine: string;
  rescuedCount: number;
  rescueTarget: number;
  lostRescueShips: number;
  maxLostRescueShips: number;
  weaponizationFired: boolean;
  collapseFired: boolean;
}

export interface CommandRecord {
  step: number;
  type: 'order' | 'formation' | 'select' | 'damage_test' | 'blossom_test';
  unitIds: number[];
  order?: OrderType;
  formation?: FormationType;
  targetPos?: Vec3;
  targetId?: number | null;
}

export interface EventBookmark {
  id: number;
  time: number;
  step: number;
  theater: TheaterId;
  kind: string;
  label: string;
  position: Vec3;
}

export interface ReplayCommandEntry {
  step: number;
  kind: 'order' | 'formation' | 'spawn' | 'fracture' | 'blossom' | 'aureal_phase' | 'env_severity' | 'select' | 'assign_group';
  unitIds?: number[];
  order?: OrderType;
  formation?: FormationType;
  targetPos?: Vec3;
  targetId?: number | null;
  vesselClass?: VesselClass;
  faction?: Faction;
  count?: number;
  aurealPhase?: AurealPhaseId;
  envSeverity?: number;
  damage?: number;
  preferredComponent?: CapitalComponentId;
  radius?: number;
  groupSlot?: number;
}

export interface ReplayTape {
  version: 1;
  seed: number;
  theater: TheaterId;
  mode: GameModeId;
  envSeverity: number;
  endStep: number;
  commands: ReplayCommandEntry[];
}

export interface TelemetrySnapshot {
  seed: number;
  theater: TheaterId;
  mode: GameModeId;
  simTime: number;
  stepCount: number;
  activeSimulatedVessels: number;
  aliveByFaction: Record<Faction, number>;
  aliveByClass: Record<VesselClass, number>;
  deletedByVacuum: number;
  destroyedConventional: number;
  activeDebrisChunks: number;
  activeVacuumBlossoms: number;
  evacuatedLiners: number;
  selectedCount: number;
  objectiveStatus: 'active' | 'victory' | 'defeat';
  aurealPhase?: AurealPhaseId;
}

export interface AftermathSummary {
  theater: TheaterId;
  mode: GameModeId;
  modeLabel: string;
  isNonCanonical: boolean;
  historicalDateLabel: string;
  localResult: 'victory' | 'defeat' | 'active';
  localReason: string;
  historicalBoundaryNote: string;
  elapsedSeconds: number;
  totalInitialVessels: number;
  survivingVessels: number;
  survivingCapitals: number;
  evacuatedTransports: number;
  lostTransports: number;
  hardpointsSuppressed: number;
  hardpointsTotal: number;
  capitalsLost: number;
  rescuedVessels: number;
  aurealPhase: AurealPhaseId;
  containmentAchieved: boolean;
  destroyedConventional: number;
  deletedByVacuum: number;
}

export interface SimulationState {
  seed: number;
  theater: TheaterId;
  mode: GameModeId;
  envSeverity: number;
  simTime: number;
  stepCount: number;
  vessels: VesselState[];
  chunks: DebrisChunkState[];
  blossoms: VacuumBlossomState[];
  beams: BeamEventState[];
  scars: ImpactScarState[];
  recentEvents: SimSpatialEvent[];
  bookmarks: EventBookmark[];
  vortenbray: VortenbraySimState;
  pharosNode: PharosNodeState;
  aureal: AurealEventState;
  objective: SectorTeObjectiveState;
  selectedIds: Set<number>;
  controlGroups: Map<number, number[]>;
  commandHistory: CommandRecord[];
  replayCommands: ReplayCommandEntry[];
  nextId: number;
  deletedByVacuum: number;
  destroyedConventional: number;
}
