export type DraxisCanonStatus =
  | 'canon-core-35'
  | 'canon-locked-expansion'
  | 'provisional-expansion'
  | 'origin-companion'
  | 'experimental-variant';

export type DraxisEntryKind = 'strain' | 'origin_companion' | 'experimental_variant';

export type DraxisAnimationProfile =
  | 'mineral_quadruped'
  | 'vortex_column'
  | 'winged_chorister'
  | 'serpentine_wyrm'
  | 'orbital_titan'
  | 'ring_serpent'
  | 'gantry_leviathan'
  | 'furnace_crucible'
  | 'extrusion_engine';

export type DraxisSemanticAnimation =
  | 'idle'
  | 'transit'
  | 'turn'
  | 'approach'
  | 'prepare'
  | 'action'
  | 'recovery'
  | 'disengage';

export const ALL_SEMANTIC_STATES: readonly DraxisSemanticAnimation[] = [
  'idle',
  'transit',
  'turn',
  'approach',
  'prepare',
  'action',
  'recovery',
  'disengage',
];

export type DraxisEnvironmentId =
  | 'neutral_chamber'
  | 'rocky_terrain'
  | 'geological_cross_section'
  | 'volcanic_terrain'
  | 'cryogenic_terrain'
  | 'oceanic_surface'
  | 'atmospheric_column'
  | 'gas_giant'
  | 'orbital_space'
  | 'planetary_surface'
  | 'inhabited_world'
  | 'blood_ring_orbit';

export type DraxisCoordSpace =
  | 'creature-local'
  | 'environment-local'
  | 'world-space'
  | 'orbital-space';

export type DraxisScalePolicy = 'inherit' | 'fixed-world' | 'env-relative';

export type RuntimePackageStatus = 'RUNTIME_PACKAGED' | 'CATALOGUED_NOT_PACKAGED' | 'BLOCKED';

export interface DraxisSocketDef {
  position: [number, number, number];
  direction: [number, number, number];
  policy: DraxisScalePolicy;
}

export interface DraxisVisualContract {
  silhouette: string;
  anatomy: string;
  segmentation: string;
  symmetry: string;
  materials: string;
  colors: { primary: string; secondary: string; emissive: string };
  luminescence: string;
  locomotion: string;
  functionalAnatomy: string;
  terraformingBehavior: string;
  compatibleEnvironments: DraxisEnvironmentId[];
  canonicalScaleMeters: number;
  scaleIsEstimated: boolean;
  unknowns: string[];
  forbiddenInterpretations: string[];
}

export interface DraxisEffectProfile {
  kind:
    | 'seismic_fracture'
    | 'barometric_vortex'
    | 'spore_colonization'
    | 'hydrological_surge'
    | 'gravitational_lensing'
    | 'structural_assimilation'
    | 'harmonic_resonance'
    | 'reality_glitch'
    | 'orbital_extrusion'
    | 'biomass_crucible'
    | 'genesis_pulse';
  primaryColor: string;
  secondaryColor: string;
  particleBudget: number;
  coordSpace: DraxisCoordSpace;
  description: string;
}

export interface DraxisModelEntry {
  id: string;
  code: string;
  name: string;
  slug: string;
  entryKind: DraxisEntryKind;
  family: string;
  archetypeId: string;
  subtype: string;
  affinity: string;
  threat: string;
  timescale: string;
  canonStatus: DraxisCanonStatus;
  catalogTier: string;
  sourceBacked: boolean;
  inFallenstarCampaign: boolean;
  glbPath: string;
  donorGlbPath?: string;
  donorCommit?: string;
  runtimeStatus: RuntimePackageStatus;
  animationProfile: DraxisAnimationProfile;
  rigType: string;
  semanticAnimations: DraxisSemanticAnimation[];
  visualContract: DraxisVisualContract;
  sockets: Record<string, DraxisSocketDef>;
  effectProfile: DraxisEffectProfile;
  compatibleEnvironments: DraxisEnvironmentId[];
  defaultInspectionSize: number;
  provenance: string;
  sourceLine: number;
  evidence: string;
  lore: string;
  terraforming: string;
  combat: string;
  tactical: string;
  assetBytes?: number;
  sha256?: string;
  meshCount?: number;
  triangleCount?: number;
  embeddedAnimations?: string[];
  bounds?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  previewPath?: string;
  validationStatus?: string;
}

export interface DraxisRegistryFile {
  version: string;
  sourceRepo?: string;
  sourceCommit?: string;
  totalModels: number;
  totalBytes: number;
  entries: DraxisModelEntry[];
}

export type AnimationLodTier = 'high_fidelity' | 'balanced' | 'low_resource';
export type AnimationSourceKind = 'authored_clip' | 'procedural' | 'hybrid' | 'neutral_external';

export interface RigCapabilityReport {
  topology: string;
  animationSource: AnimationSourceKind;
  clipNames: string[];
  supportedSemantics: DraxisSemanticAnimation[];
  articulatedNodeCount: number;
  hasSkinnedMesh: boolean;
  lodTier: AnimationLodTier;
  knownLimitations: string[];
}

export interface EntityAnimatorHandle {
  update(dt: number): void;
  selectSemantic(semantic: DraxisSemanticAnimation): void;
  getState(): DraxisSemanticAnimation;
  setPlaying(playing: boolean): void;
  getPlaying(): boolean;
  setSpeed(speed: number): void;
  getSpeed(): number;
  restart(): void;
  scrub(normalized01: number): void;
  getNormalizedTime(): number;
  resetToRestPose(): void;
  setAnimationLod(lod: AnimationLodTier): void;
  getAnimationLod(): AnimationLodTier;
  getRigCapabilityReport(): RigCapabilityReport;
  dispose(): void;
}
