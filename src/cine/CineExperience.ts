import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { SimulationEngine, FIXED_DT } from '../sim/simulationEngine';
import { ReplayController } from '../replay/replayController';
import {
  PHAROS_ECLIPSE_DIR,
  PHAROS_ECLIPSE_POS,
  PHAROS_OBSERVATORY_SITE,
} from '../sim/pharosSystem';
import { StellarLightRig } from '../visual/lightRig';
import { EnvironmentField, setActiveEnvironmentField } from '../visual/environmentField';
import { BoundedBloomPass, createSafeOutputPass } from '../visual/postProcessing';
import { createLensingPass, projectLens, type ScreenLens } from '../visual/lensingPass';
import { RenderGovernor, type QualityPresetId } from '../visual/renderBudget';
import { createPharosRubyEclipseSky } from '../theaters/pharos/rubyEclipseSky';
import { createPharosForwardNode } from '../theaters/pharos/forwardNode';
import { createFleetVisualEngine } from '../combat/spacecraftFactory';
import { DrakkenAssetLoader } from '../assets/assetLoader';
import { loadDraxisCatalog, type DraxisCatalog } from '../assets/draxisCatalog';
import { DraxisEffectController } from '../assets/draxisEffects';

import { SOURCE_REPLAY_SEQUENCE, SourceReplayOracle, sourceReplayTape, type FootageEvent, type ReplayFrame } from './sourceReplay';
import { CoverageTracker } from './coverage';
import { ReplayRewinder } from './rewind';
import {
  CAMERA_BOUNDS,
  discreteStations as buildDiscreteStations,
  NODE_CLEARANCE_SHELLS,
  resolveShells,
  type DiscreteStation,
} from './stations';
import { challengeSentence, gradeChallenge, type ChallengeResult } from './challenge';
import type { CoverageSummary } from './projection';
import {
  composeCameraMatrix,
  manifestKeyframeStride,
  type CameraPathManifest,
  type CameraShotSample,
} from './projection';
import { FOV_MAX, FOV_MIN, MAX_RECORD_SECONDS, MIN_RECORD_SECONDS, ShotRecorder, poseAt, RECORD_HZ } from './recorder';
import { PRESET_PATHS } from './presetPaths';
import { BAKED_PRESET_METRICS } from './bakedPresetMetrics';
import { CineHud, type HudState } from './hud';
import './cine.css';

export type CineStatus = 'idle' | 'recording' | 'stopped' | 'review';

/** Fixed point of the eclipse in theater space; the lens centre is derived from it. */
const ECLIPSE_LENS_CENTER = new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z);
/**
 * Lensing strength at the limb. Deliberately restrained: the eclipse is a
 * background light source 9 km out, so the distortion has to read as a limb
 * glint, not as a foreground black hole (the shader only draws a shadow disk at
 * k > 0.8, which would be wrong here).
 */
const ECLIPSE_LENS_STRENGTH = 0.42;
/** Corona chromosphere ring radius (0.345 x 2,700 m) as a fraction of the 940 m limb. */
const ECLIPSE_GLINT_FRACTION = 0.991;

export class CineExperience {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly lensingPass: ShaderPass & { setLenses(lenses: ScreenLens[], aspect: number): void };
  private readonly bloomPass: BoundedBloomPass;
  private readonly governor = new RenderGovernor('balanced', false);

  private readonly lightRig = new StellarLightRig();
  private readonly envField = new EnvironmentField(20261209, 0.28, 0.002);
  private readonly sim: SimulationEngine;
  private readonly replay = new ReplayController();
  private readonly fleetVisual = createFleetVisualEngine(this.lightRig);
  private readonly sky = createPharosRubyEclipseSky(this.lightRig);
  private readonly node = createPharosForwardNode(this.lightRig);
  private readonly hud: CineHud;
  private readonly oracle = new SourceReplayOracle();
  private readonly tracker: CoverageTracker;
  /**
   * Exact checkpointed rewind for the filmable sequence. Review scrubbing used to
   * replay the take from step 0 on every input event (measured ~1.5 s per
   * backwards seek); checkpoints make it 2-4 ms and bit-identical.
   */
  private readonly rewinder = new ReplayRewinder();
  /** True when the review clock is being driven by the slider, not by playback. */
  private scrubbing = false;
  /** Evaluation pass behind the path currently in review, for the on-frame ledger. */
  private reviewTracker: CoverageTracker | null = null;
  private readonly recorder = new ShotRecorder();
  private readonly assetLoader: DrakkenAssetLoader;
  private readonly carrier = new THREE.Group();
  private readonly effects = new DraxisEffectController();

  // authored meshes used for structural occlusion evidence
  private readonly structuralMeshes: THREE.Object3D[] = [];
  /** The camera the original live performance was recorded with (review parity). */
  private referenceCamera: THREE.PerspectiveCamera | null = null;
  private referenceAspect = 16 / 9;
  // interior clearance shells, used only to keep a free camera out of solid hulls
  private readonly clearanceShells: Array<{ center: THREE.Vector3; radius: number }> = [];
  /** Derived once; positions are pure functions of the shared theater constants. */
  private readonly stations: DiscreteStation[] = buildDiscreteStations();

  // camera state
  private yaw = 0.16;
  private pitch = 0.06;
  private fov = 52;
  private focus = 1600;
  private readonly position = new THREE.Vector3(-1500, 1980, 2450);
  private readonly moveIntent = new Set<'forward' | 'back' | 'left' | 'right' | 'up' | 'down'>();
  private readonly velocity = new THREE.Vector3();
  private stableCamera = false;
  private reducedMotion = false;
  private sensitivity = 1;
  private readonly smoothLook = { x: 0, y: 0 };

  private quality: QualityPresetId = 'balanced';
  private status: CineStatus = 'idle';
  private paused = false;
  private disposed = false;
  private rafId: number | null = null;
  private lastMs: number | null = null;
  private clock = 0;
  private recClock = 0;
  private guideOn = false;
  private discreteMode = false;
  private discreteIndex = 0;
  private structuralReady = false;
  private visitedEvents = new Set<number>();
  private readonly bestScores = new Map<number, number>();
  private readonly frameTimes: number[] = [];
  private lastState: import('../sim/types').SimulationState | null = null;
  private lastHudMs = 0;
  private lastLiveEval: { visible: number; missed: string[] } = { visible: 0, missed: [] };
  private liveVisibleIds = new Set<number>();
  private catalog: DraxisCatalog | null = null;
  private vortenbrayInstance: import('../assets/assetLoader').LoadedDrakkenInstance | null = null;
  private vortenbrayStatus = 'loading';
  private readonly evidence: {
    sourceVerification: { ok: boolean; detail: string } | null;
    recorded: CameraPathManifest | null;
    presets: CameraPathManifest[];
  } = { sourceVerification: null, recorded: null, presets: [] };
  private readonly analysisCameras = new Map<string, THREE.PerspectiveCamera>();
  private readonly presetSummaries: CoverageSummary[] = [];
  private readonly ownPaths: CameraPathManifest[] = [];
  private reviewIndex = -1;
  private reviewT = 0;
  private readonly reviewStartStep = 0;
  private reviewPlaying = false;
  private reviewHoldUntil = 0;
  private videoRecorder: MediaRecorder | null = null;
  /** Set when a take ends with a live canvas recording, so its blob is delivered. */
  private videoDeliverOnStop = false;
  private videoChunks: Blob[] = [];
  private readonly cleanup: Array<() => void> = [];
  private readonly container: HTMLElement;

  public constructor(parent: HTMLElement) {
    this.container = parent;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.info.autoReset = false;
    this.renderer.setSize(parent.clientWidth || window.innerWidth, parent.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    parent.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x130a1e, 0.000038);
    const aspect = (parent.clientWidth || window.innerWidth) / Math.max(1, parent.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.fov, aspect, 2.5, 26000);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.lensingPass = createLensingPass();
    this.composer.addPass(this.lensingPass);
    this.bloomPass = new BoundedBloomPass();
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(createSafeOutputPass());

    setActiveEnvironmentField(this.envField);
    this.assetLoader = new DrakkenAssetLoader(this.lightRig);
    this.sim = new SimulationEngine(SOURCE_REPLAY_SEQUENCE.seed, SOURCE_REPLAY_SEQUENCE.theater, SOURCE_REPLAY_SEQUENCE.mode);

    this.buildTheater();
    this.collectStructuralMeshes();

    this.tracker = new CoverageTracker(this.oracle.events, {
      useRaycast: true,
      structuralMeshes: this.structuralMeshes,
      keepEvaluations: true,
    });
    this.applyBakedPresetMetrics();

    this.scene.add(this.fleetVisual.group, this.carrier, this.effects.creatureLocalGroup, this.effects.worldSpaceGroup);
    this.effects.setField(this.envField);
    this.effects.setParams(0.65, 0.9, 'inherit');

    this.hud = new CineHud(parent, {
      onRecordToggle: () => this.toggleRecording(),
      onReplay: () => this.toggleReview(),
      onRestart: () => this.restartPerformance(),
      onPause: () => this.togglePause(),
      onReviewExit: () => this.exitReview(),
      onReviewSeek: (t) => this.seekReview(t),
      onToggleComposition: () => this.toggleGuides(),
      onFocus: () => this.focusNearest(),
      onNextShot: () => this.cycleShot(1),
      onPrevShot: () => this.cycleShot(-1),
      onDiscreteMode: () => this.toggleDiscrete(),
      onPlaceHere: (i) => this.placeAtStation(i),
      onSensitivity: (v) => {
        this.sensitivity = v;
        this.hud.updateA11y({ sensitivity: v });
      },
      onToggleReducedMotion: () => this.toggleReducedMotion(),
      onToggleStableCamera: () => this.toggleStable(),
      onExportManifest: () => this.exportManifest(),
      onAttemptVideoExport: () => this.attemptVideoExport(),
      onExportEvidence: () => this.exportEvidence(),
      onSyntheticPerf: () => this.runSyntheticPerf(),
      onAccessibility: () => this.hud.toggleA11y(),
      onMoveStart: (d) => this.moveIntent.add(d),
      onMoveEnd: (d) => this.moveIntent.delete(d),
      onLook: (dx, dy) => {
        this.yaw += dx * 0.004 * this.sensitivity;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004 * this.sensitivity, -1.2, 1.2);
      },
      onZoom: (d) => this.applyZoom(d * 220),
    });

    this.hud.setTouchMode(matchMedia('(pointer: coarse)').matches);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.reducedMotion = true;
      this.hud.setReduced(true);
    }
    this.bindInputs();
    this.installDebugBridge();
    this.startReplayFromStep(0);
    this.evidence.sourceVerification = this.oracle.verifyChronology();
    this.hud.setStatus(this.evidence.sourceVerification.detail);
    this.hud.renderPaths([], () => {}, () => {});
    this.refreshPathList();
    this.setQuality(this.chooseInitialQuality());
    void this.loadVortenbray();
    this.scheduleFrame();
  }

  // ---------------------------------------------------------------------------
  // Theater + scene
  // ---------------------------------------------------------------------------
  private buildTheater(): void {
    this.lightRig.setStars([
      { position: new THREE.Vector3(-4900, 3950, -9100), color: new THREE.Color(0xff3848), radius: 1450, intensity: 1.85 },
      { position: new THREE.Vector3(5600, 2200, 4800), color: new THREE.Color(0x6c68d8), radius: 520, intensity: 0.62 },
      { position: new THREE.Vector3(0, 1200, -360), color: new THREE.Color(0xff8a3b), radius: 260, intensity: 0.55 },
    ]);
    // Shadow must match the caster: the occulting world is 940 m in this sky, so
    // a 680 m occluder volume let ~28 % of the limb stay falsely lit. The shadow
    // sphere is now read from the sky that actually builds the mesh.
    this.lightRig.setOccluders([
      {
        center: new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z),
        radius: this.sky.eclipseOccultRadius,
      },
    ]);
    this.scene.add(this.sky.group, this.node.group);
    const envRT = this.lightRig.buildEnvironment(this.renderer, new THREE.Vector3(), null);
    if (envRT) this.scene.environment = envRT.texture;
    void PHAROS_ECLIPSE_DIR;
    void PHAROS_OBSERVATORY_SITE;
  }

  private collectStructuralMeshes(): void {
    this.sky.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name !== '' && /SKY|DOME|NEBULA|DUST/i.test(m.name)) {
        // sky dome / volumetric shells never occlude in this measurement
      }
    });
    this.node.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.structuralMeshes.push(m);
    });
    // One definition of the solid volumes, shared with the discrete stations, so
    // a station can never be placed where the free camera is not allowed.
    this.clearanceShells.push(...NODE_CLEARANCE_SHELLS);
    this.structuralReady = true;
  }

  private async loadVortenbray(): Promise<void> {
    try {
      this.catalog = await loadDraxisCatalog('./assets/draxis/registry.json');
      if (this.disposed) return;
      const entry = this.catalog.get('012_vortenbray');
      if (!entry) {
        this.vortenbrayStatus = 'REJECTED: missing 012_vortenbray in registry';
        return;
      }
      const instance = await this.assetLoader.acquire(entry, { hideContextNodes: true });
      if (this.disposed) {
        instance.release();
        return;
      }
      instance.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const isFilament = /filament|ring/i.test(mesh.name);
        const cap = isFilament ? 0.95 : 0.45;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && typeof std.emissiveIntensity === 'number') {
            std.emissiveIntensity = Math.min(std.emissiveIntensity, cap);
          }
        }
      });
      this.vortenbrayInstance = instance;
      this.carrier.scale.setScalar(62);
      instance.placement.position.set(0, -4.0, 0);
      this.carrier.add(instance.placement);
      this.effects.configure(entry);
      this.vortenbrayStatus = `RUNTIME_PASS (${instance.meshCount} meshes, ${instance.triangleCount} tris)`;
    } catch (err) {
      this.vortenbrayStatus = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  // ---------------------------------------------------------------------------
  // Source replay control
  // ---------------------------------------------------------------------------
  private startReplayFromStep(_step: number): void {
    this.rewinder.reset();
    this.replay.startPlayback(this.sim, sourceReplayTape());
    this.sim.setRecordingEnabled(false);
    this.lastState = this.sim.state;
  }

  private restartPerformance(nextStatus: CineStatus = 'idle'): void {
    if (this.status === 'recording') this.finishRecording(false);
    this.exitReview(true);
    this.recorder.reset();
    this.tracker.reset();
    this.liveVisibleIds.clear();
    this.visitedEvents.clear();
    this.bestScores.clear();
    this.startReplayFromStep(0);
    this.clock = 0;
    this.recClock = 0;
    this.status = nextStatus;
    this.paused = false;
    this.hud.setRecordButton(false);
    this.hud.setReviewMode(false);
    this.hud.setStatus('Restarted: source replay returned to step 0. Previous performances stay in the list.');
    this.refreshPathList();
  }

  private togglePause(): void {
    if (this.status === 'review') {
      // In review the same key toggles the recorded performance clock. Playback
      // is the non-scrubbing mode: the source replay catches up tick by tick.
      // At the very end a "play" would be a no-op; rewind to the take start
      // instead so the button always does something.
      if (!this.reviewPlaying && this.reviewIndex >= 0) {
        const manifest = this.allPaths[this.reviewIndex];
        if (manifest && this.reviewT >= manifest.durationSeconds - 0.05) {
          this.reviewT = 0;
          this.hud.setReviewPosition(0, manifest.durationSeconds);
          this.scrubbing = true;
          this.seekSourceTo(0);
        }
      }
      this.reviewPlaying = !this.reviewPlaying;
      this.scrubbing = false;
      this.hud.setStatus(
        this.reviewPlaying
          ? 'Review playing: the source replay advances tick by tick under the recorded transforms.'
          : 'Review held: scrub the slider; the source clock is checkpointed at the recorded step.',
      );
      return;
    }
    this.paused = !this.paused;
    this.hud.setStatus(this.paused ? 'Paused: camera still live, replay clock held.' : 'Replay clock resumed.');
  }

  private advanceSource(dt: number): void {
    if (this.status === 'review') return;
    if (this.paused) {
      // A paused camera still re-anchors the source clock to step 0 on demand.
      return;
    }
    if (this.sim.state.stepCount >= SOURCE_REPLAY_SEQUENCE.endStep) {
      this.paused = true;
      this.hud.setStatus(
        `Source replay reached its bounded end (step ${SOURCE_REPLAY_SEQUENCE.endStep} / ${SOURCE_REPLAY_SEQUENCE.simSeconds.toFixed(1)} s). Restart (X) to run it again.`,
      );
      return;
    }
    this.replay.advance(this.sim, dt);
    this.rewinder.consider(this.sim);
    if (!this.replay.isPlaying() && this.sim.state.stepCount >= SOURCE_REPLAY_SEQUENCE.endStep) {
      this.paused = true;
      this.hud.setStatus(
        `Source replay reached its bounded end (step ${SOURCE_REPLAY_SEQUENCE.endStep} / ${SOURCE_REPLAY_SEQUENCE.simSeconds.toFixed(1)} s). Restart (X) to run it again.`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Recording
  // ---------------------------------------------------------------------------
  private toggleRecording(): void {
    if (this.status === 'recording') this.finishRecording(true);
    else this.beginRecording();
  }

  private beginRecording(): void {
    if (this.status === 'review') this.exitReview(true);
    this.recorder.reset();
    this.tracker.reset();
    this.liveVisibleIds.clear();
    this.visitedEvents.clear();
    this.bestScores.clear();
    this.recClock = 0;
    this.referenceAspect = this.camera.aspect;
    this.referenceCamera = this.camera.clone();
    this.referenceCamera.aspect = this.camera.aspect;
    this.referenceCamera.updateProjectionMatrix();
    this.startReplayFromStep(0);
    this.paused = false;
    this.status = 'recording';
    this.hud.setRecordButton(true);
    this.hud.setStatus('REC: perform one continuous take. 30 Hz transform samples, source replay untouched.');
    this.refreshPathList();
  }

  private finishRecording(announce: boolean): void {
    // `attemptVideoExport` starts a take AND a canvas recording in one action. If
    // the take then ends (REC again, or the 60 s cap) that recording used to be
    // stopped but its promised file never handed over, because only the explicit
    // stop path built the blob. Mark it for delivery first.
    if (this.videoRecorder && this.videoRecorder.state === 'recording') {
      this.videoDeliverOnStop = true;
      try {
        this.videoRecorder.stop();
      } catch {
        this.videoRecorder = null;
      }
    }
    const samples = [...this.recorder.samples];
    this.status = samples.length >= 2 && this.recorder.duration >= MIN_RECORD_SECONDS ? 'stopped' : 'idle';
    this.hud.setRecordButton(false);
    if (samples.length < 2 || this.recorder.duration < MIN_RECORD_SECONDS) {
      this.hud.setStatus('Take discarded: a performance needs at least 1 second of recorded camera motion.');
      return;
    }
    this.paused = true;
    const manifest = this.buildManifest(
      `My take · ${new Date().toLocaleTimeString()}`,
      'performed',
      samples,
    );
    this.ownPaths.push(manifest);
    this.evidence.recorded = manifest;
    this.lastSummaryName = manifest.performanceName;
    const bar = manifest.metrics ? this.presetBarAt(manifest.metrics.aspect) : null;
    this.lastChallenge =
      manifest.metrics && bar
        ? gradeChallenge(manifest.metrics, manifest.performanceName, this.allPaths, bar)
        : null;
    this.hud.setStatus(
      this.lastChallenge
        ? `Take stored (${manifest.durationSeconds.toFixed(1)} s). ${challengeSentence(this.lastChallenge)} Press V to review the recorded camera path.`
        : `Take stored (${manifest.durationSeconds.toFixed(1)} s). Coverage: ${manifest.metrics?.visibleEventCount ?? 0}/${manifest.metrics?.eventCount ?? 0} events captured. Press V to review the recorded camera path.`,
    );
    if (announce) this.refreshPathList();
    else this.refreshPathList();
  }

  private buildManifest(name: string, kind: 'performed' | 'preset' | 'challenge', samples: CameraShotSample[]): CameraPathManifest {
    const stride = manifestKeyframeStride(RECORD_HZ);
    const keyframes = samples.filter((_, i) => i % stride === 0 || i === samples.length - 1);
    const aspect = this.referenceAspect;
    // The live tracker already observed every sample during the take (same raycast
    // configuration, same aspect). Re-running the whole path here duplicated that
    // work: ~90 ms of blocking evaluation at take end. Re-use it when the sample
    // sets are identical; fall back to a fresh pass otherwise (e.g. loaded takes).
    const live = this.tracker;
    const canReuse = live.getEvaluations().length === samples.length && live.observedAspect === aspect;
    const metrics = canReuse
      ? live.summarize(samples)
      : (() => {
          const tracker = new CoverageTracker(this.oracle.events, {
            useRaycast: true,
            structuralMeshes: this.structuralMeshes,
            keepEvaluations: true,
          });
          for (const s of samples) tracker.observe(s, this.oracle.frameAt(s.step), aspect);
          return tracker.summarize(samples);
        })();
    metrics.biggestJumpMetres = largestGap(samples);
    return {
      format: 'starsilk-shot-path-manifest',
      version: 1,
      createdAt: new Date().toISOString(),
      performanceName: name,
      source: {
        sequenceId: SOURCE_REPLAY_SEQUENCE.id,
        label: SOURCE_REPLAY_SEQUENCE.label,
        seed: SOURCE_REPLAY_SEQUENCE.seed,
        theater: SOURCE_REPLAY_SEQUENCE.theater,
        mode: SOURCE_REPLAY_SEQUENCE.mode,
        startStep: samples[0].step,
        endStep: samples[samples.length - 1].step,
        sequenceStartStep: SOURCE_REPLAY_SEQUENCE.startStep,
        sequenceEndStep: SOURCE_REPLAY_SEQUENCE.endStep,
        sourceNote: SOURCE_REPLAY_SEQUENCE.sourceNote,
      },
      durationSeconds: samples[samples.length - 1].t,
      sampleCount: samples.length,
      sampleHz: RECORD_HZ,
      startStep: samples[0].step,
      endStep: samples[samples.length - 1].step,
      keyframes,
      samples,
      editorial: {
        easing: 'linear',
        note: 'Keyframes are the editable shot path (slerp between them with linear position easing). Full-rate samples preserve the exact performed transforms for verification.',
      },
      metrics,
    };
    void kind;
  }

  // ---------------------------------------------------------------------------
  // Review
  // ---------------------------------------------------------------------------
  public get allPaths(): CameraPathManifest[] {
    return [...PRESET_PATHS, ...this.ownPaths];
  }

  private toggleReview(): void {
    if (this.status === 'review') {
      this.exitReview();
      return;
    }
    const paths = this.allPaths;
    if (paths.length === 0) {
      this.hud.setStatus('Nothing to review yet: record a take, or load a shipped path from the Performances list.');
      return;
    }
    const index = this.ownPaths.length > 0 ? PRESET_PATHS.length + this.ownPaths.length - 1 : 0;
    this.enterReview(index);
  }

  private enterReview(index: number): void {
    const paths = this.allPaths;
    if (index < 0 || index >= paths.length) return;
    this.reviewIndex = index;
    const manifest = paths[index];
    if (this.status === 'recording') this.finishRecording(false);
    this.status = 'review';
    this.reviewT = 0;
    this.reviewPlaying = true;
    this.scrubbing = false;
    this.reviewHoldUntil = 0;
    this.hud.setReviewMode(true, manifest.durationSeconds);
    this.hud.setReviewPosition(0, manifest.durationSeconds);
    this.hud.setRecordButton(false);
    const first = manifest.samples[0];
    this.referenceAspect = this.analysisCamera(manifest.performanceName).aspect;
    this.referenceCamera = this.analysisCamera(manifest.performanceName).clone();
    this.referenceCamera.aspect = this.camera.aspect;
    this.referenceCamera.updateProjectionMatrix();
    this.recomputeVisited(manifest);
    this.lastSummary = this.displayedMetrics(manifest);
    this.lastSummaryName = manifest.performanceName;
    this.startReplayFromStep(0);
    this.sim.setRecordingEnabled(false);
    this.hud.setStatus(
      `Reviewing “${manifest.performanceName}” — recorded transforms drive the camera; the source replay clock stays authoritative.`,
    );
    void first;
    this.refreshPathList(index);
  }

  private seekReview(t: number): void {
    const manifest = this.allPaths[this.reviewIndex];
    if (!manifest) return;
    this.reviewT = THREE.MathUtils.clamp(t, 0, manifest.durationSeconds);
    this.reviewHoldUntil = this.clock + 2.2;
    const pose = poseAt(manifest.samples, this.reviewT);
    if (pose) {
      // Checkpointed seek: bit-identical state, no full replay from step 0.
      this.scrubbing = true;
      this.seekSourceTo(pose.step);
    }
    this.hud.setReviewPosition(this.reviewT, manifest.durationSeconds);
  }

  /**
   * Puts the authoritative replay clock at `step` without disturbing chronology.
   * Returns false only if the sequence bounds were hit.
   */
  private seekSourceTo(step: number): boolean {
    if (!Number.isFinite(step)) return false;
    this.rewinder.seek(this.sim, this.replay, step);
    this.sim.state.recentEvents.length = 0;
    return true;
  }

  private exitReview(silent = false): void {
    if (this.status !== 'review' && !silent) return;
    this.reviewIndex = -1;
    this.reviewPlaying = false;
    this.scrubbing = false;
    this.reviewTracker = null;
    this.liveVisibleIds.clear();
    if (this.status === 'review') this.status = this.ownPaths.length > 0 ? 'stopped' : 'idle';
    this.hud.setReviewMode(false);
    if (!silent) this.hud.setStatus('Left review. The source replay is back under your camera control.');
  }

  private updateReview(dt: number): boolean {
    const manifest = this.allPaths[this.reviewIndex];
    if (this.status !== 'review' || !manifest) return false;
    const holding = this.clock < this.reviewHoldUntil;
    if (this.reviewPlaying && !holding) {
      this.reviewT += dt;
      if (this.reviewT >= manifest.durationSeconds) {
        this.reviewT = manifest.durationSeconds;
        this.reviewPlaying = false;
      }
    }
    const pose = poseAt(manifest.samples, this.reviewT);
    if (!pose) return false;
    // The clock writes the displayed position back into reviewT, which also
    // feeds the pose lookup. Without snapping to the recorded transform the
    // per-frame rounding (3 dp metres, 6 dp quaternion) compounds and review
    // drifts from the performed path. Snapping keeps review exactly on it.
    this.reviewT = pose.t;
    this.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.camera.position.copy(this.position);
    const q = new THREE.Quaternion(pose.rotation[0], pose.rotation[1], pose.rotation[2], pose.rotation[3]);
    this.camera.quaternion.copy(q);
    const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    this.yaw = euler.y;
    this.pitch = euler.x;
    if (Math.abs(this.camera.fov - pose.fov) > 0.05) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    // The source clock is driven by the recorded step, sampled from actual sim time.
    // A held (scrubbing) clock is positioned exactly; normal playback catches up at
    // the fixed step so the replay never skips a tick.
    const targetStep = pose.step;
    if (this.scrubbing) {
      this.seekSourceTo(targetStep);
    } else {
      let guard = 0;
      while (this.sim.state.stepCount < targetStep && guard++ < 400) {
        this.replay.stepFixed(this.sim, FIXED_DT);
        this.sim.state.recentEvents.length = 0;
      }
    }
    // "On frame now" during review is measured from the evaluation whose sample
    // time is nearest the review clock — one inter-sample apart at most.
    const evals = this.reviewTracker?.getEvaluations();
    if (evals && evals.length > 0) {
      let best = evals[0];
      let bestDt = Math.abs(evals[0].t - this.reviewT);
      for (const e of evals) {
        const d = Math.abs(e.t - this.reviewT);
        if (d < bestDt) {
          bestDt = d;
          best = e;
        }
      }
      this.liveVisibleIds = new Set(best.visibleEventIds);
    } else {
      this.liveVisibleIds.clear();
    }
    this.lastSummary = this.displayedMetrics(manifest);
    this.lastSummaryName = manifest.performanceName;
    if (this.lastSummary) {
      const bar = this.presetBarAt(this.lastSummary.aspect);
      this.lastChallenge = bar
        ? gradeChallenge(this.lastSummary, manifest.performanceName, this.allPaths, bar)
        : null;
    }
    this.focus = pose.focus;
    this.hud.setReviewFeed(pose.focus, manifest.durationSeconds, pose.step);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Camera
  // ---------------------------------------------------------------------------
  private baseSpeed(): number {
    return this.reducedMotion ? 210 : 420;
  }

  private stableShake(): { x: number; y: number } {
    if (!this.stableCamera) return { x: 0, y: 0 };
    const t = this.clock;
    const amp = this.reducedMotion ? 0 : 0.0016;
    return {
      x: Math.sin(t * 0.83) * amp + Math.sin(t * 2.11 + 1.3) * amp * 0.45,
      y: Math.sin(t * 1.13 + 0.4) * amp * 0.7 + Math.sin(t * 2.73) * amp * 0.3,
    };
  }

  private updateFreeCamera(dt: number): void {
    const speed = this.baseSpeed();
    const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const desired = new THREE.Vector3();
    if (this.moveIntent.has('forward')) desired.add(fwd);
    if (this.moveIntent.has('back')) desired.sub(fwd);
    if (this.moveIntent.has('right')) desired.add(right);
    if (this.moveIntent.has('left')) desired.sub(right);
    if (this.moveIntent.has('up')) desired.y += 1;
    if (this.moveIntent.has('down')) desired.y -= 1;
    if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(speed);
    const accel = this.reducedMotion ? 2.2 : 4.2;
    this.velocity.lerp(desired, Math.min(1, dt * accel));
    this.position.addScaledVector(this.velocity, dt);
    this.position.x = THREE.MathUtils.clamp(this.position.x, CAMERA_BOUNDS.x[0], CAMERA_BOUNDS.x[1]);
    this.position.y = THREE.MathUtils.clamp(this.position.y, CAMERA_BOUNDS.y[0], CAMERA_BOUNDS.y[1]);
    this.position.z = THREE.MathUtils.clamp(this.position.z, CAMERA_BOUNDS.z[0], CAMERA_BOUNDS.z[1]);
    this.resolveClearance();

    const targetFov = this.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.position);
    const shake = this.stableShake();
    const euler = new THREE.Euler(this.pitch + this.smoothLook.y + shake.y, this.yaw + this.smoothLook.x + shake.x, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
    this.smoothLook.x *= Math.max(0, 1 - dt * 8);
    this.smoothLook.y *= Math.max(0, 1 - dt * 8);
  }

  private resolveClearance(): void {
    // Settle across ALL volumes: pushing out of one shell used to be able to push
    // straight into another, leaving the camera inside solid structure.
    this.position.copy(resolveShells(this.position, this.clearanceShells));
  }

  private applyZoom(delta: number): void {
    if (this.status === 'review') return;
    this.fov = THREE.MathUtils.clamp(this.fov + delta * 0.012, FOV_MIN, FOV_MAX);
    this.hud.setStatus(`Focal length: ${this.fov.toFixed(1)}° vertical FOV`);
  }

  private focusNearest(): void {
    let best: FootageEvent | null = null;
    let bestScore = -1;
    const cam = composeCameraMatrix(
      [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      [this.camera.quaternion.x, this.camera.quaternion.y, this.camera.quaternion.z, this.camera.quaternion.w],
      this.camera.fov,
      this.camera.aspect,
    );
    for (const ev of this.oracle.events) {
      const p = new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z);
      const ndc = p.clone().project(cam);
      if (ndc.z > 1 || ndc.z < -1) continue;
      const off = Math.hypot(ndc.x, ndc.y);
      const score = 1 - off;
      if (score > bestScore) {
        bestScore = score;
        best = ev;
      }
    }
    if (best) {
      this.focus = this.camera.position.distanceTo(new THREE.Vector3(best.position.x, best.position.y, best.position.z));
      this.hud.setStatus(`Focused ${best.label} at ${this.focus.toFixed(0)} m.`);
    } else {
      this.focus = Math.max(300, this.focus);
      this.hud.setStatus('No source event on frame to focus; focus held.');
    }
  }

  private toggleGuides(): void {
    this.guideOn = !this.guideOn;
    this.hud.setGuides(this.guideOn);
  }

  private toggleStable(): void {
    this.stableCamera = !this.stableCamera;
    this.hud.setStable(this.stableCamera);
    this.hud.setStatus(
      this.stableCamera
        ? 'Stable camera: a small deterministic smoothing gate stands in for stabilization — a cinematic response, not physical rig data.'
        : 'Direct camera look restored.',
    );
  }

  private toggleReducedMotion(): void {
    this.reducedMotion = !this.reducedMotion;
    this.hud.setReduced(this.reducedMotion);
    this.hud.setStatus(this.reducedMotion ? 'Reduced camera motion: translation and rotation scaled down.' : 'Full camera motion restored.');
  }

  // ---------------------------------------------------------------------------
  // Discrete placement
  // ---------------------------------------------------------------------------
  private discreteStations(): DiscreteStation[] {
    // Geometry-derived (see src/cine/stations.ts): each authored direction is
    // placed at the distance that actually frames the node, clamped into the free
    // camera envelope and pushed clear of solid volumes.
    return this.stations;
  }

  private placeAtStation(index: number): void {
    const stations = this.discreteStations();
    if (index < 0 || index >= stations.length) return;
    this.discreteIndex = index;
    const st = stations[index];
    this.position.copy(st.position);
    this.camera.position.copy(st.position);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(st.position, st.target, new THREE.Vector3(0, 1, 0)));
    this.camera.quaternion.copy(q);
    const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    this.yaw = euler.y;
    this.pitch = euler.x;
    this.fov = st.fov;
    this.camera.fov = st.fov;
    this.camera.updateProjectionMatrix();
    this.velocity.set(0, 0, 0);
    this.focus = this.position.distanceTo(st.target);
    this.hud.openDiscretePanel(
      stations.map((s) => ({ label: s.label, hint: s.hint })),
      index,
    );
    this.hud.setStatus(`Station ${index + 1}: ${st.label}. ${st.hint}.`);
  }

  private toggleDiscrete(): void {
    this.discreteMode = !this.discreteMode;
    if (this.discreteMode) {
      this.hud.openDiscretePanel(
        this.discreteStations().map((s) => ({ label: s.label, hint: s.hint })),
        this.discreteIndex,
      );
      this.hud.setStatus('Discrete placement: pick a station with 1–8. Look is snapped, translation off — a fully static, accessible alternative.');
    } else {
      this.hud.closeDiscretePanel();
      this.hud.setStatus('Discrete placement off: free camera restored.');
    }
  }

  private cycleShot(dir: number): void {
    const count = this.discreteStations().length;
    this.placeAtStation((this.discreteIndex + dir + count) % count);
    if (!this.discreteMode) this.toggleDiscrete();
  }

  // ---------------------------------------------------------------------------
  // Frame loop
  // ---------------------------------------------------------------------------
  private renderOnce(rawDt: number): void {
    const dt = Math.min(0.1, Math.max(0, rawDt));
    this.clock += dt;
    if (this.status === 'recording') this.recClock += dt;

    const reviewing = this.updateReview(dt);
    if (!reviewing) {
      this.advanceSource(dt);
      if (!this.discreteMode) this.updateFreeCamera(dt);
      else {
        this.camera.position.copy(this.position);
        this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      }
    }

    const state = this.sim.state;
    if (state !== this.lastState) {
      this.lastState = state;
    }
    for (const ev of this.sim.drainEvents()) {
      if (ev.kind === 'capital_fracture') {
        this.lightRig.submitEmitter(new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z), 0xff7b29, 2.6, 1500);
      } else if (ev.kind === 'debris_cloud_entry') {
        this.lightRig.submitEmitter(new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z), 0xff6e24, 2.8, 1650);
      }
    }
    this.envField.setTime(state.simTime);

    this.sky.update(state.simTime, state, this.camera.position);
    this.node.update(state.simTime, state);
    this.fleetVisual.update(state, 1.0, this.camera.position);
    this.lightRig.commitEmitters();

    if (this.vortenbrayInstance) {
      this.vortenbrayInstance.animator.update(reviewing || this.paused ? 0 : dt);
    }

    const lenses: ScreenLens[] = [];
    if (this.quality !== 'low') {
      // The corona shader peaks its chromosphere ring at r = 0.345 of a 5,400 m
      // billboard, i.e. 0.345 * 2,700 m = 931.5 m from the eclipse centre, which
      // is 0.991 of the 940 m solid limb. That is where the glint actually is.
      // Previously a typed-in 900: a ring ~31 m inside the visible edge, warping
      // empty sky instead of the limb.
      const glintRadius = this.sky.eclipseOccultRadius * ECLIPSE_GLINT_FRACTION;
      const lens = projectLens(
        this.camera,
        ECLIPSE_LENS_CENTER,
        glintRadius,
        ECLIPSE_LENS_STRENGTH,
      );
      if (lens) lenses.push(lens);
    }
    this.lensingPass.setLenses(lenses, this.camera.aspect);
    this.renderer.info.reset();
    this.composer.render();

    // Recorder + live coverage, only while a take is live.
    if (this.status === 'recording' && !reviewing) {
      // Stamp with the take clock (this.clock), not wall time: the two diverge
      // when a frame is clamped to 0.1 s or after a tab is backgrounded, and the
      // manifest must describe the frames that actually exist.
      const sample = this.recorder.feed(
        this.recClock,
        state.stepCount,
        state.simTime,
        [this.camera.position.x, this.camera.position.y, this.camera.position.z],
        [this.camera.quaternion.x, this.camera.quaternion.y, this.camera.quaternion.z, this.camera.quaternion.w],
        this.camera.fov,
        this.focus,
        this.baseSpeed(),
      );
      if (sample) {
        const evaluation = this.tracker.observe(sample, this.oracle.frameAt(sample.step), this.referenceAspect);
        evaluation.visibleBreakdown.forEach((b) => {
          this.visitedEvents.add(b.id);
          this.bestScores.set(b.id, Math.max(this.bestScores.get(b.id) ?? 0, b.framing.score));
        });
        const visibleIds = new Set(evaluation.visibleEventIds);
        const missed = this.oracle.events
          .filter((e) => e.step <= sample.step && !this.visitedEvents.has(e.id) && !visibleIds.has(e.id))
          .map((e) => e.label);
        this.lastLiveEval = { visible: evaluation.visibleBreakdown.length, missed: missed.slice(-3) };
        this.liveVisibleIds = new Set(evaluation.visibleEventIds);
        if (this.recorder.isFull()) this.finishRecording(true);
      }
    }

    const frameMs = rawDt * 1000;
    this.frameTimes.push(frameMs);
    if (this.frameTimes.length > 240) this.frameTimes.shift();
    if (this.clock - this.lastHudMs > 0.25) {
      this.lastHudMs = this.clock;
      this.hud.setFrameStats(this.frameTimes);
      this.updateHudLive();
    }
    // avoid unused warnings in strict builds
    void this.vortenbrayStatus;
    void this.structuralReady;
    void this.reviewStartStep;
    void this.videoRecorder;
  }

  private updateHudLive(): void {
    const state = this.sim.state;
    const now = this.clock;
    void now;
    // Count from the same measured set the ledger rows read, so the headline
    // "on frame now" and the rows can never disagree.
    const visibleNow = this.liveVisibleIds.size;
    // In review, "missed" is what the recorded path genuinely did not film
    // before this instant — not the live take's rolling ledger.
    const missedNow =
      this.status === 'review'
        ? this.oracle.events
            .filter((e) => e.step <= state.stepCount && !this.visitedEvents.has(e.id))
            .map((e) => e.label)
            .slice(-3)
        : this.lastLiveEval.missed;
    const paths = this.allPaths;
    const evs = this.oracle.events.map((e) => ({
      id: e.id,
      label: e.label,
      time: e.time,
      step: e.step,
      captured: this.visitedEvents.has(e.id),
      bestScore: this.bestScores.get(e.id) ?? 0,
      // "On frame now" is measured, not assumed: the live tracker's last sample
      // (or the review pose's ledger) decides it. It used to be hardcoded false,
      // which made the HUD's on-frame column permanently dead.
      intended: this.liveVisibleIds.has(e.id),
    }));
    const hudState: HudState = {
      mode: this.status === 'review' ? 'review' : 'film',
      sourceTitle: `${SOURCE_REPLAY_SEQUENCE.label} · ${SOURCE_REPLAY_SEQUENCE.subtitle}`,
      sourceTicks: `seed ${SOURCE_REPLAY_SEQUENCE.seed} · Historical Reconstruction · deterministic 60 Hz · spectrum: empty command tape`,
      replayStep: state.stepCount,
      replayEndStep: SOURCE_REPLAY_SEQUENCE.endStep,
      replayPlaying: this.replay.isPlaying() && !this.paused,
      recording: this.status === 'recording',
      recordSeconds: this.recorder.duration,
      recordMaxSeconds: MAX_RECORD_SECONDS,
      shotCount: this.recorder.count,
      pathCount: paths.length,
      paths: paths.map((p, i) => ({
        name: p.performanceName,
        kind: p.performanceName.startsWith('My take') ? 'performed' : p.source.sequenceId.startsWith('preset') ? 'preset' : 'challenge',
        duration: p.durationSeconds,
        captured: p.metrics?.visibleEventCount ?? 0,
        total: p.metrics?.eventCount ?? this.oracle.events.length,
        isLast: i === paths.length - 1,
      })),
      compositionOn: this.guideOn,
      reducedMotion: this.reducedMotion,
      discreteMode: this.discreteMode,
      stableCamera: this.stableCamera,
      sensitivity: this.sensitivity,
      lastShotName: paths[this.reviewIndex]?.performanceName ?? '',
      visibleNow,
      missedNow,
      status: this.paused ? 'paused' : this.status === 'review' ? 'review' : 'live',
      fps: 0,
      p95Ms: 0,
      frameTarget: 33.3,
      coverage: this.lastSummary,
      challenge: this.lastChallenge
        ? this.lastChallenge.lines.map((l) => ({
            label: l.label,
            verdict: l.verdict,
            youText: l.youText,
            barText: l.barText,
          }))
        : null,
      events: evs,
    };
    this.hud.update(hudState);
  }

  private lastSummary: CoverageSummary | null = null;
  /** Result of the last graded comparison; drives the HUD challenge card. */
  private lastChallenge: ChallengeResult | null = null;
  /**
   * Shipped-path metrics re-measured at a given analysed aspect.
   *
   * The baked preset metrics are analysed at 1.6; a take is analysed at the
   * viewer's actual aspect. Grading 1.78-against-1.6 would compare a wider frame
   * to a narrower one, which flatters the take. So the bar is re-measured at the
   * take's aspect — deferred, because measuring both paths costs ~0.18 s, and a
   * take end must not stall.
   */
  private readonly presetBarCache = new Map<string, CameraPathManifest[]>();
  private readonly pendingBars = new Set<string>();
  /** Viewer-aspect re-measurements of a single path; never written into shipped data. */
  private readonly remeasureCache = new Map<string, CoverageSummary>();
  private readonly pendingRemeasures = new Set<string>();
  /** Performance name attached to the summary currently on the card. */
  private lastSummaryName = '';

  // ---------------------------------------------------------------------------
  // Export + evidence
  // ---------------------------------------------------------------------------
  private refreshPathList(activeIndex = this.reviewIndex): void {
    const paths = this.allPaths;
    this.hud.renderPaths(
      paths.map((p, i) => ({
        name: p.performanceName,
        kind: p.performanceName.startsWith('My take') ? 'performed' : p.source.sequenceId.startsWith('challenge') ? 'challenge' : 'preset',
        duration: p.durationSeconds,
        captured: p.metrics?.visibleEventCount ?? 0,
        total: p.metrics?.eventCount ?? this.oracle.events.length,
        isLast: i === paths.length - 1 && activeIndex !== i,
      })),
      (i) => this.enterReview(i),
      (i) => this.loadTake(i),
    );
  }

  private loadTake(index: number): void {
    const manifest = this.allPaths[index];
    if (!manifest) return;
    if (this.status === 'recording') this.finishRecording(false);
    this.recorder.reset();
    for (const s of manifest.samples) this.recorder.samples.push({ ...s });
    this.recomputeVisited(manifest);
    this.status = 'stopped';
    this.startReplayFromStep(manifest.startStep);
    this.paused = true;
    this.hud.setStatus(`Loaded “${manifest.performanceName}” into the recorder: ${manifest.samples.length} samples. Press V to review or REC to overwrite with a new take.`);
    this.refreshPathList(index);
  }

  /**
   * Fills the capture ledger from the same measurement the headline number uses.
   *
   * It used to run an analytic-only pass while the metrics were raycast, so a
   * path could read "5/6 captured" in the card and light 6 rows in the ledger.
   * One pass, one method, one answer.
   */
  private recomputeVisited(manifest: CameraPathManifest): void {
    this.visitedEvents.clear();
    this.bestScores.clear();
    const aspect = manifest.recordedAspect ?? this.camera.aspect;
    const { tracker, summary } = this.evaluatePath(manifest.samples, aspect, true);
    this.reviewTracker = tracker;
    for (const e of tracker.getEvaluations()) {
      for (const b of e.visibleBreakdown) {
        this.visitedEvents.add(b.id);
        this.bestScores.set(b.id, Math.max(this.bestScores.get(b.id) ?? 0, b.framing.score));
      }
    }
    // If we measured the path at the aspect it was analysed at, that result IS
    // the metric — no second pass needed.
    if (manifest.recordedAspect === undefined || Math.abs(manifest.recordedAspect - aspect) < 1e-9) {
      manifest.metrics = summary;
    }
  }

  /** Single measurement entry point shared by review, load and export. */
  private evaluatePath(
    samples: CameraShotSample[],
    aspect: number,
    useRaycast: boolean,
  ): { tracker: CoverageTracker; summary: CoverageSummary } {
    const tracker = new CoverageTracker(this.oracle.events, {
      useRaycast,
      structuralMeshes: useRaycast ? this.structuralMeshes : [],
      keepEvaluations: true,
    });
    for (const s of samples) tracker.observe(s, this.oracle.frameAt(s.step), aspect);
    const summary = tracker.summarize(samples);
    summary.biggestJumpMetres = largestGap(samples);
    return { tracker, summary };
  }

  private downloadJson(name: string, data: unknown): boolean {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch {
      return false;
    }
  }

  private exportManifest(): void {
    const latest = this.ownPaths[this.ownPaths.length - 1];
    let payload = latest ?? this.evidence.recorded;
    if (!payload && this.recorder.samples.length > 1) {
      payload = this.buildManifest('My take (live recorder)', 'performed', [...this.recorder.samples]);
    }
    if (!payload) {
      this.hud.setStatus('Nothing to export yet: record a take, or load a shipped path into the recorder.');
      return;
    }
    if (this.downloadJson('starsilk-shot-path-manifest.json', payload)) {
      this.hud.setStatus('Shot-path manifest downloaded (editable JSON: keyframes, samples, source bounds, coverage metrics).');
    } else {
      this.hud.setStatus('Manifest export failed in this environment.');
    }
  }

  private exportEvidence(): void {
    const bundle = {
      format: 'starsilk-cinematography-evidence',
      version: 1,
      generatedAt: new Date().toISOString(),
      source: {
        ...SOURCE_REPLAY_SEQUENCE,
        verification: this.oracle.verifyChronology(),
        events: this.oracle.events,
        liveBookmarks: this.sim.state.bookmarks.map((b) => ({ ...b })),
      },
      performances: {
        presets: PRESET_PATHS.map((p) => ({
          name: p.performanceName,
          duration: p.durationSeconds,
          samples: p.samples.length,
          recordedAspect: p.recordedAspect,
          metrics: p.metrics,
        })),
        recorded: this.evidence.recorded,
        own: this.ownPaths,
      },
      limitations: [
        'Composition, framing and occlusion metrics are heuristics computed from scene data, not objective artistic quality.',
        'Occlusion uses conservative analytic proxies plus authored Forward Node raycasts; it is a model of the scene, not a pixel-truth test.',
        'Coverage uses 200 m coverage radii around source event positions; an event counts as captured when it is on frame, unoccluded, and its centre is within the formal frame bounds.',
        'Frame-time figures are software-rendered Chromium measurements used for comparative verification only.',
      ],
    };
    if (this.downloadJson('starsilk-cinematography-evidence.json', bundle)) {
      this.hud.setStatus('Evidence bundle downloaded: source chronology, event ledger, per-path coverage and heuristic limitations.');
    } else {
      this.hud.setStatus('Evidence export failed in this environment.');
    }
  }

  private attemptVideoExport(): void {
    // One render first: canvas.captureStream before the first present captures a
    // black frame into the exported clip.
    this.renderOnce(0);
    const canvas = this.renderer.domElement;
    const streamApi = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
    if (typeof MediaRecorder === 'undefined' || typeof streamApi !== 'function') {
      this.hud.setStatus('Local video export NOT SUPPORTED in this browser: MediaRecorder or canvas.captureStream is unavailable. The shot-path manifest remains the authoritative export.');
      return;
    }
    if (this.status !== 'recording') this.beginRecording();
    this.hud.setStatus('REC with local video export: recording the canvas during play (separate from transform sampling).');
    if (!this.videoRecorder) {
      try {
        const stream = streamApi.apply(canvas, [RECORD_HZ]);
        this.videoRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
        this.videoChunks = [];
        this.videoRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) this.videoChunks.push(e.data);
        };
        this.videoRecorder.onstop = () => {
          const deliver = this.videoDeliverOnStop;
          this.videoDeliverOnStop = false;
          this.videoRecorder = null;
          if (deliver && this.videoChunks.length > 0) {
            const blob = new Blob(this.videoChunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'starsilk-performed-take.webm';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            this.hud.setStatus('Local video exported (WebM). Transform-sample recording is still the authoritative artifact.');
          }
          this.videoChunks = [];
        };
        // Every stop path delivers the file: an explicit video-export stop as
        // well as a take that ends early (REC again or the 60 s cap).
        this.videoDeliverOnStop = true;
        this.videoRecorder.start();
        console.log('[cine] video export started');
      } catch (err) {
        this.videoDeliverOnStop = false;
        this.videoChunks = [];
        this.hud.setStatus(`Video export start failed: ${err instanceof Error ? err.message : String(err)}`);
        this.videoRecorder = null;
      }
    }
  }

  private runSyntheticPerf(): void {
    const times = [...this.frameTimes];
    if (times.length === 0) {
      this.hud.setStatus('No frame samples yet.');
      return;
    }
    const sorted = [...times].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
    this.hud.setStatus(
      `Foreground frame time over the last ${times.length} frames: p95 ${p95.toFixed(1)} ms (${p95 <= 33.3 ? 'meets' : 'over'} ≤33.3 ms). Software-rendered comparative measurement only.`,
    );
  }

  // ---------------------------------------------------------------------------
  // Input + lifecycle
  // ---------------------------------------------------------------------------
  private bindInputs(): void {
    const el = this.renderer.domElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pinchDist = 0;

    const applyLook = (dx: number, dy: number, sens = 1) => {
      if (this.status === 'review') return;
      const k = 0.0034 * this.sensitivity * sens * (this.reducedMotion ? 0.45 : 1);
      this.yaw -= dx * k;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.25, 1.25);
      if (this.stableCamera) {
        this.smoothLook.x += dx * 0.0006;
        this.smoothLook.y -= dy * 0.0006;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        this.togglePause();
        return;
      }
      if (code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        this.toggleRecording();
        return;
      }
      if (code === 'KeyV') {
        this.toggleReview();
        return;
      }
      if (code === 'KeyX') {
        this.restartPerformance();
        return;
      }
      if (code === 'KeyG') {
        this.toggleGuides();
        return;
      }
      if (code === 'KeyM') {
        this.toggleReducedMotion();
        return;
      }
      if (code === 'KeyK') {
        this.toggleStable();
        return;
      }
      if (code === 'KeyH') {
        this.hud.toggleHelp();
        return;
      }
      if (code === 'KeyL') {
        this.hud.toggleShotList();
        return;
      }
      if (code === 'KeyO' && !e.shiftKey) {
        this.exportManifest();
        return;
      }
      if (code === 'Tab') {
        e.preventDefault();
        if (this.discreteMode && !e.shiftKey) this.cycleShot(1);
        else if (this.discreteMode) this.cycleShot(-1);
        else this.toggleDiscrete();
        return;
      }
      if (code === 'Escape') {
        if (this.status === 'review') this.exitReview();
        else if (this.discreteMode) this.toggleDiscrete();
        return;
      }
      const digits = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];
      const di = digits.indexOf(code);
      if (di >= 0) {
        this.placeAtStation(di);
        if (!this.discreteMode) this.toggleDiscrete();
        return;
      }
      if (code === 'BracketRight') {
        this.focus = Math.max(120, this.focus * 0.9);
        return;
      }
      if (code === 'BracketLeft') {
        this.focus = Math.min(9000, this.focus * 1.1);
        return;
      }
      if (code === 'KeyF') {
        this.focusNearest();
        return;
      }
      const intent = this.intentForCode(code);
      if (intent) {
        e.preventDefault();
        if (this.status === 'review') this.exitReview();
        this.moveIntent.add(intent);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const intent = this.intentForCode(e.code);
      if (intent) this.moveIntent.delete(intent);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.status === 'review') return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (this.discreteMode) this.toggleDiscrete();
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging || this.status === 'review') return;
      applyLook(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMouseUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (this.status === 'review') return;
      this.applyZoom(e.deltaY * 0.5);
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        dragging = true;
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && dragging) {
        applyLook(e.touches[0].clientX - lastX, e.touches[0].clientY - lastY, 1.2);
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        const nd = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        this.applyZoom((pinchDist - nd) * 2);
        pinchDist = nd;
      }
    };
    const onTouchEnd = () => {
      dragging = false;
    };

    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    this.cleanup.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => el.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => el.removeEventListener('wheel', onWheel),
      () => el.removeEventListener('touchstart', onTouchStart),
      () => el.removeEventListener('touchmove', onTouchMove),
      () => el.removeEventListener('touchend', onTouchEnd),
      () => el.removeEventListener('contextmenu', onContextMenu),
      () => window.removeEventListener('resize', onResize),
    );
  }

  private intentForCode(code: string): 'forward' | 'back' | 'left' | 'right' | 'up' | 'down' | null {
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        return 'forward';
      case 'KeyS':
      case 'ArrowDown':
        return 'back';
      case 'KeyA':
      case 'ArrowLeft':
        return 'left';
      case 'KeyD':
      case 'ArrowRight':
        return 'right';
      case 'KeyE':
        return 'up';
      case 'KeyQ':
        return 'down';
      default:
        return null;
    }
  }

  private analysisCamera(name: string): THREE.PerspectiveCamera {
    const existing = this.analysisCameras.get(name);
    if (existing) return existing;
    const cam = new THREE.PerspectiveCamera(52, this.camera.aspect, 2.5, 26000);
    this.analysisCameras.set(name, cam);
    return cam;
  }

  /**
   * Applies the metrics computed offline by scripts/cine/filmSourceReplay.ts
   * (full raycast evaluation, 1440x900). Nothing is recomputed at startup, so
   * loading the experience stays fast; live re-measurement is available on demand.
   */
  private applyBakedPresetMetrics(): void {
    PRESET_PATHS.forEach((manifest, i) => {
      const baked = BAKED_PRESET_METRICS[i];
      if (!baked) return;
      manifest.metrics = baked.metrics;
      manifest.recordedAspect = baked.recordedAspect;
      this.presetSummaries[i] = baked.metrics;
    });
    this.evidence.presets = PRESET_PATHS.map((p) => ({ ...p }));
    this.lastSummary = this.presetSummaries[0] ?? null;
    this.seedPresetBar();
  }

  public getPresetSummaries(): CoverageSummary[] {
    return this.presetSummaries;
  }

  public setQuality(preset: QualityPresetId): void {
    this.quality = preset;
    this.governor.setPreset(preset);
    this.bloomPass.quality = preset;
    const ratio = Math.min(window.devicePixelRatio || 1, preset === 'low' ? 1 : preset === 'balanced' ? 1.5 : 1.75);
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.bloomPass.enabled = preset !== 'low';
    this.lightRig.setQuality(preset);
    this.camera.updateProjectionMatrix();
  }

  private chooseInitialQuality(): QualityPresetId {
    const coarse = matchMedia('(pointer: coarse)').matches;
    return coarse ? 'low' : 'balanced';
  }

  private scheduleFrame(): void {
    if (this.rafId !== null || this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private readonly loop = (now: number): void => {
    this.rafId = null;
    if (this.disposed) return;
    const frameMs = this.lastMs === null ? 0 : now - this.lastMs;
    this.lastMs = now;
    this.governor.recordFrameMs(frameMs);
    this.renderOnce(frameMs / 1000);
    this.scheduleFrame();
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.cleanup.forEach((fn) => fn());
    this.cleanup.length = 0;
    this.videoRecorder?.stop();
    this.vortenbrayInstance?.release();
    this.effects.clearEffects();
    this.assetLoader.disposeAll();
    this.fleetVisual.dispose();
    this.sky.dispose();
    this.node.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private installDebugBridge(): void {
    const win = window as unknown as Record<string, unknown>;
    const bridge = {
      getState: () => ({
        status: this.status,
        paused: this.paused,
        step: this.sim.state.stepCount,
        simTime: this.sim.state.simTime,
        replayPlaying: this.replay.isPlaying(),
        recorderSamples: this.recorder.count,
        recorderDuration: this.recorder.duration,
        reviewIndex: this.reviewIndex,
        reviewT: this.reviewT,
        paths: this.allPaths.map((p) => p.performanceName),
        events: this.oracle.events,
        source: SOURCE_REPLAY_SEQUENCE,
        sourceVerification: this.oracle.verifyChronology(),
      }),
      getCamera: () => ({
        position: this.camera.position.toArray(),
        quaternion: this.camera.quaternion.toArray(),
        fov: this.camera.fov,
        focus: this.focus,
      }),
      record: () => {
        if (this.status !== 'recording') this.beginRecording();
        return this.status;
      },
      stop: () => {
        if (this.status === 'recording') this.finishRecording(true);
        return this.status;
      },
      review: (index?: number) => {
        if (index === undefined) this.toggleReview();
        else this.enterReview(index);
        return this.status;
      },
      loadTake: (index: number) => this.loadTake(index),
      restart: () => this.restartPerformance(),
      setMove: (intent: 'forward' | 'back' | 'left' | 'right' | 'up' | 'down', on: boolean) => {
        if (on) this.moveIntent.add(intent);
        else this.moveIntent.delete(intent);
      },
      look: (dx: number, dy: number) => {
        this.yaw -= dx * 0.0034 * this.sensitivity;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0034 * this.sensitivity, -1.25, 1.25);
      },
      setLook: (yaw: number, pitch: number) => {
        this.yaw = yaw;
        this.pitch = pitch;
      },
      setFov: (fov: number) => {
        this.fov = THREE.MathUtils.clamp(fov, FOV_MIN, FOV_MAX);
      },
      setFocus: (m: number) => {
        this.focus = m;
      },
      toggleGuides: () => this.toggleGuides(),
      toggleReducedMotion: () => this.toggleReducedMotion(),
      toggleStable: () => this.toggleStable(),
      toggleDiscrete: () => this.toggleDiscrete(),
      placeAtStation: (i: number) => this.placeAtStation(i),
      pause: (on: boolean) => {
        this.paused = on;
      },
      getSummary: () => this.lastSummary,
      getPaths: () => this.allPaths,
      exportManifest: () => {
        this.exportManifest();
        return this.allPaths[this.allPaths.length - 1] ?? this.evidence.recorded;
      },
      exportEvidence: (): unknown => {
        return {
          source: { ...SOURCE_REPLAY_SEQUENCE, verification: this.oracle.verifyChronology(), events: this.oracle.events },
          paths: this.allPaths,
          liveBookmarks: this.sim.state.bookmarks.map((b) => ({ ...b })),
        };
      },
      getFrameTimes: () => [...this.frameTimes],
      getCoverage: (index: number) => this.allPaths[index]?.metrics ?? null,
      /** Last graded comparison (or null before any grading resolved). */
      getChallenge: () => this.lastChallenge,
      /** Seeks the review clock through the checkpointed rewinder; returns cost. */
      seekReview: (t: number) => {
        if (this.status !== 'review') return null;
        const started = performance.now();
        this.seekReview(t);
        return { t, ms: performance.now() - started, step: this.sim.state.stepCount };
      },
      getRewind: () => ({ checkpoints: this.rewinder.count, scrubbing: this.scrubbing }),
      runPresetEvaluation: (index: number) => this.evaluatePreset(index),
      startVideoExport: () => this.attemptVideoExport(),
      getVideoStatus: () => (this.videoRecorder ? this.videoRecorder.state : 'idle'),
      getVortenbrayStatus: () => this.vortenbrayStatus,
      setQuality: (preset: QualityPresetId) => this.setQuality(preset),
      dispose: () => this.dispose(),
    };
    win.__STARSILK_CINE__ = bridge;
    this.cleanup.push(() => {
      if (win.__STARSILK_CINE__ === bridge) delete win.__STARSILK_CINE__;
    });
  }

  /**
   * The summary the card should show for a path, at the viewer's aspect.
   *
   * Shipped evidence (the baked metrics and the exported fixtures) is measured at
   * 1.6. When the viewer's frame differs meaningfully, this re-measures at the
   * viewer's aspect in the background and shows the canonical figures meanwhile.
   * It never writes the viewer's aspect back into the shipped manifest: doing so
   * used to permanently overwrite `PRESET_PATHS[i].metrics` for the session, so
   * the documented 6/6, 0.669 @1.6 figures silently became something else after
   * the first review on a wide window.
   */
  private displayedMetrics(manifest: CameraPathManifest): CoverageSummary | null {
    if (!manifest.metrics) return null;
    const canonical = manifest.recordedAspect;
    const measured = this.camera.aspect;
    if (canonical === undefined || Math.abs(canonical - measured) <= 0.12) return manifest.metrics;

    const key = `${manifest.performanceName}@${measured.toFixed(3)}`;
    const exact = this.remeasureCache.get(key);
    if (exact) return exact;
    if (!this.pendingRemeasures.has(key)) {
      this.pendingRemeasures.add(key);
      setTimeout(() => {
        this.pendingRemeasures.delete(key);
        if (this.disposed) return;
        const { summary } = this.evaluatePath(manifest.samples, measured, true);
        this.remeasureCache.set(key, summary);
        this.regrade();
      }, 80);
    }
    return manifest.metrics;
  }

  /**
   * The shipped paths measured at `aspect`, or null while that measurement is
   * being prepared in the background (the caller then simply shows no grade).
   */
  private presetBarAt(aspect: number): CameraPathManifest[] | null {
    const key = aspect.toFixed(3);
    const cached = this.presetBarCache.get(key);
    if (cached) return cached;
    if (this.pendingBars.has(key)) return null;
    this.pendingBars.add(key);
    setTimeout(() => {
      this.pendingBars.delete(key);
      if (this.disposed) return;
      const measured = PRESET_PATHS.map((p) => ({ ...p }));
      for (const p of measured) {
        const { summary } = this.evaluatePath(p.samples, aspect, true);
        p.metrics = summary;
        p.recordedAspect = aspect;
      }
      this.presetBarCache.set(key, measured);
      // Re-grade whatever is on the card now that a comparable bar exists.
      this.regrade();
    }, 60);
    return null;
  }

  /** Regrades the current summary against the bar at its own analysed aspect. */
  private regrade(): void {
    if (!this.lastSummary) return;
    const bar = this.presetBarAt(this.lastSummary.aspect);
    if (!bar) return;
    this.lastChallenge = gradeChallenge(this.lastSummary, this.lastSummaryName, this.allPaths, bar);
  }

  /** Seeds the bar cache with the baked metrics so a 1.6 frame grades instantly. */
  private seedPresetBar(): void {
    const aspects = new Set(PRESET_PATHS.map((p) => p.recordedAspect).filter((a): a is number => typeof a === 'number'));
    for (const a of aspects) {
      if (PRESET_PATHS.every((p) => p.metrics && Math.abs((p.metrics.aspect ?? -1) - a) < 1e-9)) {
        this.presetBarCache.set(a.toFixed(3), PRESET_PATHS);
      }
    }
  }

  /** Re-evaluates a shipped preset path against the live scene data and caches the metrics. */
  /**
   * Re-measures a path at its own canonical aspect and caches the result.
   *
   * For your own takes (which carry no shipped evidence) this defines the
   * metrics. For the two shipped paths it must NOT overwrite the baked evidence:
   * rewriting `PRESET_PATHS[i].metrics` replaced the documented 1.6 numbers with
   * whatever aspect the viewer happened to be using, which is how the shipped
   * coverage figure could silently stop matching the docs.
   */
  public evaluatePreset(index: number, useRaycast = true): CoverageSummary | null {
    const manifest = this.allPaths[index];
    if (!manifest) return null;
    const shipped = PRESET_PATHS.includes(manifest);
    const aspect = manifest.recordedAspect ?? this.analysisCamera(manifest.performanceName).aspect;
    if (shipped) {
      const key = `${manifest.performanceName}@${aspect.toFixed(3)}`;
      const cached = this.remeasureCache.get(key);
      if (cached) return cached;
    }
    const { summary } = this.evaluatePath(manifest.samples, aspect, useRaycast);
    if (shipped) {
      this.remeasureCache.set(`${manifest.performanceName}@${aspect.toFixed(3)}`, summary);
    } else {
      manifest.recordedAspect = aspect;
      manifest.metrics = summary;
    }
    if (this.status !== 'review') {
      this.lastSummary = summary;
      this.lastSummaryName = manifest.performanceName;
    }
    return summary;
  }

  public getOracle(): SourceReplayOracle {
    return this.oracle;
  }

  public getPresets(): CameraPathManifest[] {
    return PRESET_PATHS;
  }

  public getSimFrame(step: number): ReplayFrame | null {
    return this.oracle.frameAt(step);
  }

  public getSimState(): import('../sim/types').SimulationState {
    return this.sim.state;
  }

  public getStructuralMeshes(): THREE.Object3D[] {
    return this.structuralMeshes;
  }

  public getRecordedManifest(): CameraPathManifest | null {
    return this.evidence.recorded;
  }

  public setEvidencePresets(paths: CameraPathManifest[]): void {
    this.evidence.presets = paths;
  }

  public getPanels(): { camera: THREE.PerspectiveCamera } {
    return { camera: this.camera };
  }
}

function largestGap(samples: CameraShotSample[]): number {
  let max = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    max = Math.max(
      max,
      Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]),
    );
  }
  return Number(max.toFixed(1));
}
