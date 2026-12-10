import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { SimulationEngine, FIXED_DT } from './sim/simulationEngine';
import type { AurealPhaseId, Faction, FormationType, GameModeId, OrderType, TheaterId, VesselClass } from './sim/types';
import { OBSERVATORY_SITE } from './sim/environmentFieldCpu';
import {
  PHAROS_ECLIPSE_POS,
  PHAROS_NODE_CENTER,
  PHAROS_OBSERVATORY_SITE,
} from './sim/pharosSystem';
import {
  AUREAL_GATE_CENTER,
  AUREAL_OBSERVATORY_SITE,
  AUREAL_STAR_POS,
} from './sim/aurealSystem';
import { StellarLightRig } from './visual/lightRig';
import { EnvironmentField, setActiveEnvironmentField } from './visual/environmentField';
import { SpatialEventBus, CameraTrauma } from './visual/eventBus';
import { createFiniteGuardPass } from './visual/finiteGuard';
import { createLensingPass, projectLens, type ScreenLens } from './visual/lensingPass';
import { FRAME_BUDGETS, RenderGovernor, type QualityPresetId } from './visual/renderBudget';
import { loadDraxisCatalog, type DraxisCatalog } from './assets/draxisCatalog';
import { DrakkenAssetLoader, type LoadedDrakkenInstance } from './assets/assetLoader';
import { DraxisEffectController } from './assets/draxisEffects';
import { InspectionBayPanel } from './assets/inspectionBay';
import { createSectorTeTerrainAndObservatory } from './theaters/sectorTe/terrainAndObservatory';
import { createSectorTeLivingSky } from './theaters/sectorTe/livingSky';
import { createPharosRubyEclipseSky } from './theaters/pharos/rubyEclipseSky';
import { createPharosForwardNode } from './theaters/pharos/forwardNode';
import { createAurealGateStructure } from './theaters/aurealGate/aurealGateStructure';
import { createHalvenHeliocideSky } from './theaters/aurealGate/halvenHeliocideSky';
import { createFleetVisualEngine } from './combat/spacecraftFactory';
import { MultiScaleCameraRig, type CameraModeId } from './camera/cameraRig';
import { CinematicDirector } from './camera/cameraDirector';
import { ReplayController } from './replay/replayController';
import { ProceduralSoundEngine } from './audio/soundEngine';
import { TacticalHud, type ToolsTabId } from './ui/hud';

export class StarsilkApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly lensingPass: ShaderPass & { setLenses(lenses: ScreenLens[], aspect: number): void };
  private readonly bloomPass: UnrealBloomPass;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly lightRig = new StellarLightRig();
  private readonly envField = new EnvironmentField(20261209, 0.28, 0.002);
  private readonly eventBus = new SpatialEventBus();
  private readonly trauma = new CameraTrauma();
  private readonly sim = new SimulationEngine(20261209, 'sector-te', 'historical');
  private readonly replay = new ReplayController();
  private readonly sound = new ProceduralSoundEngine();
  private readonly assetLoader: DrakkenAssetLoader;
  private readonly vortenbrayCarrier = new THREE.Group();
  private readonly vortenbrayEffects = new DraxisEffectController();

  private terrain: ReturnType<typeof createSectorTeTerrainAndObservatory> | null = null;
  private sky: ReturnType<typeof createSectorTeLivingSky> | null = null;
  private pharosSky: ReturnType<typeof createPharosRubyEclipseSky> | null = null;
  private pharosNode: ReturnType<typeof createPharosForwardNode> | null = null;
  private aurealGate: ReturnType<typeof createAurealGateStructure> | null = null;
  private aurealSky: ReturnType<typeof createHalvenHeliocideSky> | null = null;
  private readonly fleetVisual: ReturnType<typeof createFleetVisualEngine>;
  private readonly cameraRig: MultiScaleCameraRig;
  private readonly director: CinematicDirector;
  private readonly bayPanel: InspectionBayPanel;
  private readonly hud: TacticalHud;
  private readonly governor = new RenderGovernor('balanced', false);

  private catalog: DraxisCatalog | null = null;
  private vortenbrayInstance: LoadedDrakkenInstance | null = null;
  private vortenbrayStatus = 'loading';
  private envMapRT: THREE.WebGLRenderTarget | null = null;
  private activeTheater: TheaterId = 'sector-te';

  private quality: QualityPresetId = 'balanced';
  private paused = false;
  private simSpeed = 1.0;
  private pressureOverlayVisible = false;
  private rafId: number | null = null;
  private lastTimeMs: number | null = null;
  private contextLost = false;
  private disposed = false;
  private holdCapture = false;
  private activeFlashIntensity = 0;
  private activeFlashColor = new THREE.Color(0x69d2ff);
  private activeWaveRadius = 0;
  private activeWaveOrigin = new THREE.Vector3();
  private activeWaveIntensity = 0;
  private activeWaveColor = new THREE.Color(0x69d2ff);

  private readonly cleanupHandlers: Array<() => void> = [];

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, FRAME_BUDGETS[this.quality].pixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x101c2f, 0.000105);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 2.5, 26000);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.lensingPass = createLensingPass();
    this.composer.addPass(this.lensingPass);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight),
      0.22,
      0.38,
      0.98,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(createFiniteGuardPass());
    this.composer.addPass(new OutputPass());

    this.lightRig.setQuality(this.quality);

    this.sunLight = new THREE.DirectionalLight(0xdbeeff, 1.85);
    this.sunLight.position.set(4200, 4800, -3600);
    this.hemiLight = new THREE.HemisphereLight(0x6da4dd, 0x162235, 0.82);
    this.rimLight = new THREE.DirectionalLight(0xffca8a, 0.45);
    this.rimLight.position.set(-2200, 1200, 3200);
    this.scene.add(this.sunLight, this.hemiLight, this.rimLight);

    setActiveEnvironmentField(this.envField);
    this.assetLoader = new DrakkenAssetLoader(this.lightRig);

    this.fleetVisual = createFleetVisualEngine(this.lightRig);

    this.vortenbrayCarrier.name = 'VORTENBRAY_CARRIER';
    this.vortenbrayEffects.setField(this.envField);
    this.vortenbrayEffects.setParams(0.65, 0.9, 'inherit');

    this.scene.add(
      this.fleetVisual.group,
      this.vortenbrayCarrier,
      this.vortenbrayEffects.creatureLocalGroup,
      this.vortenbrayEffects.worldSpaceGroup,
    );

    this.cameraRig = new MultiScaleCameraRig(this.camera, this.renderer.domElement);
    this.director = new CinematicDirector(this.cameraRig);
    this.bayPanel = new InspectionBayPanel(this.assetLoader, this.cameraRig);
    this.scene.add(this.bayPanel.previewGroup);

    this.cameraRig.onManualInput = () => this.director.notifyManualInput();
    this.cameraRig.onClickSelect = (nx, ny, additive) => this.handleClickSelect(nx, ny, additive);
    this.cameraRig.onMarqueeSelect = (rect, additive) => this.handleMarqueeSelect(rect, additive);
    this.cameraRig.onRightOrder = (nx, ny) => {
      this.handleRightOrder(nx, ny);
      this.sound.playOrderConfirm();
    };

    const sysReduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.trauma.reducedMotion = sysReduced;
    this.cameraRig.setReducedMotion(sysReduced);

    this.hud = new TacticalHud(container, {
      onTheaterChange: (t) => this.mountTheater(t),
      onModeChange: (m) => this.setMode(m),
      onCameraMode: (m) => this.cameraRig.setMode(m),
      onTogglePause: () => {
        this.paused = !this.paused;
      },
      onSpeed: (mult) => {
        this.simSpeed = mult;
        this.paused = false;
      },
      onRestart: () => this.restart(),
      onQuality: (q) => this.setQuality(q),
      onToggleAdaptive: () => {
        this.governor.adaptiveEnabled = !this.governor.adaptiveEnabled;
        this.hud.setAdaptiveState(this.governor.adaptiveEnabled);
      },
      onToggleOverlay: () => this.setOverlayVisible(!this.pressureOverlayVisible),
      onSelectGroup: (slot) => {
        if (this.replay.isPlaying()) return;
        this.sim.selectControlGroup(slot);
      },
      onOrder: (order) => {
        this.issueOrderToSelected(order);
        this.sound.playOrderConfirm();
      },
      onFormation: (formation) => {
        this.setFormationOnSelected(formation);
        this.sound.playOrderConfirm();
      },
      onTestCapitalFracture: () => this.triggerTestCapitalFracture(),
      onTestVacuumBlossom: () => this.triggerTestVacuumBlossom(),
      onToggleAudio: () => {
        this.sound.toggleEnabled();
        this.syncHudSettings();
      },
      onAudioSettings: (opts) => {
        this.sound.setVolumes(opts);
        if (opts.muted !== undefined) this.sound.setMuted(opts.muted);
        this.syncHudSettings();
      },
      onSpawnSquadron: (vc, fac, cnt) => {
        if (this.replay.isPlaying()) return;
        this.sim.spawnSandboxSquadron(vc, fac, cnt);
        this.sound.playOrderConfirm();
      },
      onEnvSeverity: (sev) => {
        if (this.replay.isPlaying()) return;
        this.sim.setEnvironmentalSeverity(sev);
        this.syncHudSettings();
      },
      onAurealPhase: (ph) => {
        if (this.replay.isPlaying()) return;
        if (this.activeTheater !== 'aureal-gate') this.mountTheater('aureal-gate');
        this.sim.setAurealPhase(ph);
      },
      onToggleDirector: () => {
        this.director.toggle();
      },
      onJumpBookmark: (bm) => {
        this.director.jumpToBookmark(bm);
      },
      onStartReplay: () => {
        this.startReplay();
      },
      onStopReplay: () => {
        this.replay.stopPlayback(this.sim);
      },
      onReducedMotion: (en) => {
        this.setReducedMotion(en);
      },
      onSensitivity: (m) => {
        this.cameraRig.setSensitivity(m);
        this.syncHudSettings();
      },
      onApplySeed: (s) => {
        this.restart(s);
      },
      onToggleFullscreen: () => {
        if (!document.fullscreenElement) {
          void this.container.requestFullscreen?.().catch(() => {});
        } else {
          void document.exitFullscreen?.().catch(() => {});
        }
      },
      bayPanel: this.bayPanel,
    });

    this.mountTheater('sector-te', 20261209);
    this.bindGlobalHandlers();
    this.installDebugBridge();
    void this.loadVortenbray();

    this.scheduleFrame();
  }

  private async loadVortenbray(): Promise<void> {
    try {
      this.catalog = await loadDraxisCatalog('./assets/draxis/registry.json');
      if (this.disposed) return;
      this.bayPanel.setCatalog(this.catalog);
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
      // Cap extreme authored emissive intensities cleanly so golden filaments & cyan core eye read cleanly without whiteout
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
      const vbScale = 62;
      this.vortenbrayCarrier.scale.setScalar(vbScale);
      instance.placement.position.set(0, -4.0, 0);
      this.vortenbrayCarrier.add(instance.placement);
      this.vortenbrayEffects.configure(entry);
      this.vortenbrayStatus = `RUNTIME_PASS (${instance.meshCount} meshes, ${instance.triangleCount} tris)`;
    } catch (err) {
      this.vortenbrayStatus = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
      console.error('Failed to load Vortenbray:', err);
    }
  }

  private bindGlobalHandlers(): void {
    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(w, h);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Digit1' && !e.shiftKey) this.cameraRig.setMode('observatory');
      else if (e.code === 'Digit2' && !e.shiftKey) this.cameraRig.setMode('command');
      else if (e.code === 'Digit3' && !e.shiftKey) this.cameraRig.setMode('free');
      else if (e.code === 'Digit4' && !e.shiftKey) this.cameraRig.setMode('cosmological');
      else if (e.code === 'KeyC' && !e.shiftKey) this.director.toggle();
      else if (e.code === 'Space') {
        e.preventDefault();
        this.paused = !this.paused;
      } else if (e.code === 'KeyH') this.hud.setHudHidden(!this.hud.isHudHidden());
      else if (e.code === 'KeyP') this.setOverlayVisible(!this.pressureOverlayVisible);
      else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) this.restart();
      else if (e.code === 'KeyF') this.focusSelectionOrVortenbray();
      else if (e.code === 'KeyD' && e.shiftKey) this.hud.toggleDiagnostics();
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.stopFrame();
    };
    const onContextRestored = () => {
      this.contextLost = false;
      this.resumeFrame();
    };
    const onVisibilityChange = () => {
      if (document.hidden) this.stopFrame();
      else this.resumeFrame();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    this.renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupHandlers.push(
      () => window.removeEventListener('resize', onResize),
      () => window.removeEventListener('keydown', onKeyDown),
      () => this.renderer.domElement.removeEventListener('webglcontextlost', onContextLost),
      () => this.renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored),
      () => document.removeEventListener('visibilitychange', onVisibilityChange),
    );
  }

  private focusSelectionOrVortenbray(): void {
    const firstId = this.sim.state.selectedIds.values().next().value as number | undefined;
    if (firstId !== undefined) {
      const v = this.sim.state.vessels.find((u) => u.id === firstId && u.alive);
      if (v) {
        this.cameraRig.focusPoint(new THREE.Vector3(v.position.x, v.position.y, v.position.z), new THREE.Vector3(220, 90, 260));
        return;
      }
    }
    if (this.activeTheater === 'pharos') {
      this.cameraRig.focusPoint(
        new THREE.Vector3(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z),
        new THREE.Vector3(720, 220, 1180),
      );
      return;
    }
    if (this.activeTheater === 'aureal-gate') {
      this.cameraRig.focusPoint(
        new THREE.Vector3(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z),
        new THREE.Vector3(680, 260, 1280),
      );
      return;
    }
    const vb = this.sim.state.vortenbray.position;
    this.cameraRig.focusPoint(new THREE.Vector3(vb.x, vb.y, vb.z), new THREE.Vector3(560, 140, 780));
  }

  private handleClickSelect(nx: number, ny: number, additive: boolean): void {
    if (this.replay.isPlaying()) return;
    const proj = new THREE.Vector3();
    let bestId: number | null = null;
    let bestDist = 0.08;
    for (const v of this.sim.state.vessels) {
      if (!v.alive || v.evacuated || v.faction === 'drakken') continue;
      proj.set(v.position.x, v.position.y, v.position.z).project(this.camera);
      if (proj.z > 1 || proj.z < -1) continue;
      const d = Math.hypot(proj.x - nx, proj.y - ny);
      if (d < bestDist) {
        bestDist = d;
        bestId = v.id;
      }
    }
    this.sim.selectUnits(bestId !== null ? [bestId] : [], additive);
  }

  private handleMarqueeSelect(rect: { x0: number; y0: number; x1: number; y1: number }, additive: boolean): void {
    if (this.replay.isPlaying()) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const proj = new THREE.Vector3();
    const hits: number[] = [];
    for (const v of this.sim.state.vessels) {
      if (!v.alive || v.evacuated || v.faction === 'drakken') continue;
      proj.set(v.position.x, v.position.y, v.position.z).project(this.camera);
      if (proj.z > 1 || proj.z < -1) continue;
      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      if (sx >= rect.x0 && sx <= rect.x1 && sy >= rect.y0 && sy <= rect.y1) {
        hits.push(v.id);
      }
    }
    this.sim.selectUnits(hits, additive);
  }

  private handleRightOrder(nx: number, ny: number): void {
    if (this.replay.isPlaying()) return;
    if (this.sim.state.selectedIds.size === 0) return;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1320);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, hit)) {
      this.sim.issueOrder([...this.sim.state.selectedIds], 'move', {
        x: THREE.MathUtils.clamp(hit.x, -2600, 2600),
        y: 1320,
        z: THREE.MathUtils.clamp(hit.z, -2400, 2200),
      });
    }
  }

  private issueOrderToSelected(order: OrderType): void {
    if (this.replay.isPlaying()) return;
    const ids = [...this.sim.state.selectedIds];
    if (ids.length === 0) {
      this.sim.selectControlGroup(1);
    }
    const finalIds = [...this.sim.state.selectedIds];
    if (this.activeTheater === 'aureal-gate') {
      let target = { x: 0, y: 1200, z: 320 };
      if (order === 'attack') {
        const refVessel = this.sim.state.vessels.find((v) => v.id === finalIds[0]);
        let bestTarget = null;
        let bestDSq = Infinity;
        for (const v of this.sim.state.vessels) {
          if (v.faction === 'drakken' && v.alive) {
            const dx = v.position.x - (refVessel?.position.x ?? 0);
            const dy = v.position.y - (refVessel?.position.y ?? 1200);
            const dz = v.position.z - (refVessel?.position.z ?? 600);
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < bestDSq) {
              bestDSq = dSq;
              bestTarget = v;
            }
          }
        }
        target = bestTarget ? { ...bestTarget.position } : { ...AUREAL_GATE_CENTER };
      } else if (order === 'retreat') {
        target = { x: 0, y: 1220, z: 2040 };
      }
      this.sim.issueOrder(finalIds, order, target);
      return;
    }
    if (this.activeTheater === 'pharos') {
      let target = { x: 0, y: 1240, z: 480 };
      if (order === 'attack') {
        const refVessel = this.sim.state.vessels.find((v) => v.id === finalIds[0]);
        let bestPylon = null;
        let bestDSq = Infinity;
        for (const v of this.sim.state.vessels) {
          if (v.faction === 'drakken' && v.vesselClass === 'defense_platform' && v.alive) {
            const dx = v.position.x - (refVessel?.position.x ?? 0);
            const dy = v.position.y - (refVessel?.position.y ?? 1200);
            const dz = v.position.z - (refVessel?.position.z ?? 600);
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < bestDSq) {
              bestDSq = dSq;
              bestPylon = v;
            }
          }
        }
        target = bestPylon ? { ...bestPylon.position } : { ...PHAROS_NODE_CENTER };
      } else if (order === 'retreat') {
        target = { x: -240, y: 1280, z: 1520 };
      }
      this.sim.issueOrder(finalIds, order, target);
      return;
    }

    const vb = this.sim.state.vortenbray.position;
    const target =
      order === 'attack'
        ? { x: vb.x, y: vb.y, z: vb.z }
        : order === 'retreat'
          ? { x: 0, y: 2620, z: 900 }
          : { x: 240, y: 1580, z: 180 };
    this.sim.issueOrder(finalIds, order, target);
  }

  private setFormationOnSelected(formation: FormationType): void {
    if (this.replay.isPlaying()) return;
    if (this.sim.state.selectedIds.size === 0) this.sim.selectControlGroup(1);
    this.sim.setFormation([...this.sim.state.selectedIds], formation);
  }

  public mountTheater(theater: TheaterId, seed = this.sim.state.seed): void {
    if (this.terrain) {
      this.scene.remove(this.terrain.group);
      this.terrain.dispose();
      this.terrain = null;
    }
    if (this.sky) {
      this.scene.remove(this.sky.group);
      this.sky.dispose();
      this.sky = null;
    }
    if (this.pharosSky) {
      this.scene.remove(this.pharosSky.group);
      this.pharosSky.dispose();
      this.pharosSky = null;
    }
    if (this.pharosNode) {
      this.scene.remove(this.pharosNode.group);
      this.pharosNode.dispose();
      this.pharosNode = null;
    }
    if (this.aurealGate) {
      this.scene.remove(this.aurealGate.group);
      this.aurealGate.dispose();
      this.aurealGate = null;
    }
    if (this.aurealSky) {
      this.scene.remove(this.aurealSky.group);
      this.aurealSky.dispose();
      this.aurealSky = null;
    }

    this.activeTheater = theater;
    this.replay.stopPlayback(this.sim);
    this.bayPanel.unloadPreview();
    this.director.reset();
    this.sim.reset(seed, theater, this.sim.state.mode);
    this.fleetVisual.clearDebris();
    this.eventBus.reset();
    this.activeFlashIntensity = 0;
    this.activeWaveIntensity = 0;
    this.hud.resetAftermath();
    this.hud.setTheaterValue(theater);
    this.hud.setModeValue(this.sim.state.mode);
    this.syncHudSettings();

    if (theater === 'aureal-gate') {
      this.vortenbrayCarrier.visible = false;
      this.vortenbrayEffects.creatureLocalGroup.visible = false;
      this.vortenbrayEffects.worldSpaceGroup.visible = false;
      this.scene.fog = new THREE.FogExp2(0x040712, 0.000018);

      this.lightRig.setStars([
        {
          position: new THREE.Vector3(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z),
          color: new THREE.Color(0xffe4ad),
          radius: 620,
          intensity: 2.0,
        },
        {
          position: new THREE.Vector3(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z),
          color: new THREE.Color(0x52c8ff),
          radius: 340,
          intensity: 0.72,
        },
        {
          position: new THREE.Vector3(4600, 2900, 3400),
          color: new THREE.Color(0x7ca6ff),
          radius: 420,
          intensity: 0.52,
        },
      ]);
      this.lightRig.setOccluders([]);

      this.sunLight.color.setHex(0xffe7b8);
      this.sunLight.intensity = 1.9;
      this.sunLight.position.set(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z);
      this.hemiLight.color.setHex(0x5c80cc);
      this.hemiLight.groundColor.setHex(0x0c1124);
      this.hemiLight.intensity = 0.78;
      this.rimLight.color.setHex(0x58c6ff);
      this.rimLight.intensity = 0.62;
      this.rimLight.position.set(-1600, 1400, 2600);

      this.aurealSky = createHalvenHeliocideSky();
      this.aurealGate = createAurealGateStructure(this.lightRig);
      this.aurealSky.setSchematicVisible(this.pressureOverlayVisible);
      this.scene.add(this.aurealSky.group, this.aurealGate.group);
      this.cameraRig.setTheater('aureal-gate', AUREAL_OBSERVATORY_SITE);
    } else if (theater === 'pharos') {
      this.vortenbrayCarrier.visible = false;
      this.vortenbrayEffects.creatureLocalGroup.visible = false;
      this.vortenbrayEffects.worldSpaceGroup.visible = false;
      this.scene.fog = new THREE.FogExp2(0x130a1e, 0.000038);

      this.lightRig.setStars([
        { position: new THREE.Vector3(-4900, 3950, -9100), color: new THREE.Color(0xff3848), radius: 1450, intensity: 1.85 },
        { position: new THREE.Vector3(5600, 2200, 4800), color: new THREE.Color(0x6c68d8), radius: 520, intensity: 0.62 },
        { position: new THREE.Vector3(0, 1200, -360), color: new THREE.Color(0xff8a3b), radius: 260, intensity: 0.55 },
      ]);
      this.lightRig.setOccluders([
        {
          center: new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z),
          radius: 680,
        },
      ]);

      this.sunLight.color.setHex(0xff5260);
      this.sunLight.intensity = 1.85;
      this.sunLight.position.set(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z);
      this.hemiLight.color.setHex(0x7c58c4);
      this.hemiLight.groundColor.setHex(0x201028);
      this.hemiLight.intensity = 0.95;
      this.rimLight.color.setHex(0xffaa64);
      this.rimLight.intensity = 0.78;
      this.rimLight.position.set(1800, 1600, 2600);

      this.pharosSky = createPharosRubyEclipseSky(this.lightRig);
      this.pharosNode = createPharosForwardNode(this.lightRig);
      this.pharosSky.setOverlayVisible(this.pressureOverlayVisible);
      this.scene.add(this.pharosSky.group, this.pharosNode.group);
      this.cameraRig.setTheater('pharos', PHAROS_OBSERVATORY_SITE);
    } else {
      this.vortenbrayCarrier.visible = true;
      this.vortenbrayEffects.creatureLocalGroup.visible = true;
      this.vortenbrayEffects.worldSpaceGroup.visible = true;
      this.scene.fog = new THREE.FogExp2(0x101c2f, 0.000105);

      this.lightRig.setStars([
        { position: new THREE.Vector3(4200, 4800, -3600), color: new THREE.Color(0xd8ecff), radius: 420, intensity: 1.55 },
        { position: new THREE.Vector3(-3400, 2600, 2800), color: new THREE.Color(0x69a4e8), radius: 260, intensity: 0.5 },
      ]);
      this.lightRig.setOccluders([]);

      this.sunLight.color.setHex(0xdbeeff);
      this.sunLight.intensity = 1.85;
      this.sunLight.position.set(4200, 4800, -3600);
      this.hemiLight.color.setHex(0x6da4dd);
      this.hemiLight.groundColor.setHex(0x162235);
      this.hemiLight.intensity = 0.82;
      this.rimLight.color.setHex(0xffca8a);
      this.rimLight.intensity = 0.45;
      this.rimLight.position.set(-2200, 1200, 3200);

      this.terrain = createSectorTeTerrainAndObservatory(this.lightRig);
      this.sky = createSectorTeLivingSky(this.lightRig);
      this.sky.setPressureOverlayVisible(this.pressureOverlayVisible);
      this.scene.add(this.sky.group, this.terrain.group);
      this.cameraRig.setTheater('sector-te', OBSERVATORY_SITE);
    }

    const nextEnv = this.lightRig.buildEnvironment(this.renderer, new THREE.Vector3(), this.envMapRT);
    if (nextEnv) {
      this.envMapRT?.dispose();
      this.envMapRT = nextEnv;
      this.scene.environment = nextEnv.texture;
    }
  }

  public setQuality(preset: QualityPresetId): void {
    this.quality = preset;
    this.governor.setPreset(preset);
    const b = FRAME_BUDGETS[preset];
    const ratio = Math.min(window.devicePixelRatio || 1, b.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.bloomPass.enabled = b.bloom;
    this.lightRig.setQuality(preset);
    this.hud.setQualityValue(preset);
    if (this.vortenbrayInstance) {
      this.vortenbrayInstance.animator.setAnimationLod(
        preset === 'low' ? 'low_resource' : preset === 'high' ? 'high_fidelity' : 'balanced',
      );
    }
  }

  public setOverlayVisible(visible: boolean): void {
    this.pressureOverlayVisible = visible;
    this.sky?.setPressureOverlayVisible(visible);
    this.pharosSky?.setOverlayVisible(visible);
    this.aurealSky?.setSchematicVisible(visible);
    this.hud.setOverlayActive(visible);
  }

  public triggerTestCapitalFracture(unitId?: number): number | null {
    const cap =
      unitId !== undefined
        ? this.sim.state.vessels.find((v) => v.id === unitId && v.alive)
        : this.sim.state.vessels.find((v) => v.vesselClass === 'capital' && v.alive);
    if (!cap) return null;
    this.sim.applyDirectCapitalDamage(cap.id, 4500, 'spine');
    return cap.id;
  }

  public triggerTestVacuumBlossom(pos?: { x: number; y: number; z: number }, radius = 290): number {
    const target = pos ?? {
      x: this.sim.state.vortenbray.position.x + 180,
      y: 1380,
      z: this.sim.state.vortenbray.position.z + 420,
    };
    return this.sim.triggerVacuumBlossomAt(target, radius);
  }

  public restart(seed = this.sim.state.seed): void {
    this.replay.stopPlayback(this.sim);
    this.bayPanel.unloadPreview();
    this.director.reset();
    this.sim.reset(seed, this.activeTheater, this.sim.state.mode);
    this.fleetVisual.clearDebris();
    this.eventBus.reset();
    this.activeFlashIntensity = 0;
    this.activeWaveIntensity = 0;
    this.hud.resetAftermath();
    this.hud.setModeValue(this.sim.state.mode);
    this.syncHudSettings();
  }

  public setMode(mode: GameModeId): void {
    this.replay.stopPlayback(this.sim);
    this.bayPanel.unloadPreview();
    this.director.reset();
    if (mode === 'observatory') {
      this.director.setEnabled(true);
    }
    this.sim.reset(this.sim.state.seed, this.activeTheater, mode);
    this.fleetVisual.clearDebris();
    this.eventBus.reset();
    this.activeFlashIntensity = 0;
    this.activeWaveIntensity = 0;
    this.hud.resetAftermath();
    this.hud.setModeValue(mode);
    this.syncHudSettings();
  }

  public setReducedMotion(enabled: boolean): void {
    this.trauma.reducedMotion = enabled;
    this.cameraRig.setReducedMotion(enabled);
    this.syncHudSettings();
  }

  private syncHudSettings(): void {
    this.hud.syncSettingsValues({
      audioEnabled: this.sound.getState().enabled,
      reducedMotion: this.cameraRig.reducedMotion,
      sensitivity: this.cameraRig.sensitivity,
      envSeverity: this.sim.state.envSeverity,
      seed: this.sim.state.seed,
    });
  }

  public startReplay(): void {
    const tape = this.replay.exportTape(this.sim);
    this.paused = false;
    this.bayPanel.unloadPreview();
    this.fleetVisual.clearDebris();
    this.eventBus.reset();
    this.director.reset();
    this.hud.resetAftermath();
    this.replay.startPlayback(this.sim, tape);
  }

  private renderOnce(rawDt: number): void {
    if (!this.paused) {
      if (this.replay.isPlaying()) {
        this.replay.advance(this.sim, rawDt * this.simSpeed);
      } else {
        this.sim.advance(rawDt * this.simSpeed);
      }
      this.eventBus.step(rawDt * this.simSpeed);
    }
    this.trauma.step(rawDt);

    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    for (const ev of this.sim.drainEvents()) {
      const origin = new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z);
      if (ev.kind === 'capital_fracture' || ev.kind === 'debris_impact') {
        const col = 0xff7b29;
        this.eventBus.publish({ type: 'impact', origin, energy: ev.energy, radius: ev.radius, propagationSpeed: 1800, color: col });
        this.activeFlashColor.setHex(col);
        this.activeFlashIntensity = Math.min(0.14, Math.max(this.activeFlashIntensity, 0.14));
        this.activeWaveOrigin.copy(origin);
        this.activeWaveRadius = 10;
        this.activeWaveColor.setHex(col);
        this.activeWaveIntensity = 0.85;
        this.trauma.add(ev.kind === 'capital_fracture' ? 0.32 : 0.38);
        this.sound.playSpatialEvent(ev.kind, ev.position, this.camera.position, camRight);
      } else if (ev.kind === 'vacuum_deletion') {
        const col = 0x70d8ff;
        this.eventBus.publish({ type: 'drakken_action', origin, energy: ev.energy, radius: ev.radius, propagationSpeed: 2200, color: col });
        this.activeFlashColor.setHex(col);
        this.activeFlashIntensity = Math.min(0.14, Math.max(this.activeFlashIntensity, 0.12));
        this.activeWaveOrigin.copy(origin);
        this.activeWaveRadius = 10;
        this.activeWaveColor.setHex(col);
        this.activeWaveIntensity = 0.85;
        this.trauma.add(0.2);
        this.sound.playSpatialEvent(ev.kind, ev.position, this.camera.position, camRight);
      } else if (ev.kind === 'starsilk_weaponization' || ev.kind === 'heliocide_collapse') {
        const col = ev.kind === 'starsilk_weaponization' ? 0x00f0ff : 0xffaa33;
        this.eventBus.publish({ type: 'drakken_action', origin, energy: ev.energy, radius: ev.radius, propagationSpeed: 2800, color: col });
        this.activeFlashColor.setHex(col);
        this.activeFlashIntensity = Math.min(0.14, Math.max(this.activeFlashIntensity, 0.13));
        this.activeWaveOrigin.copy(origin);
        this.activeWaveRadius = 10;
        this.activeWaveColor.setHex(col);
        this.activeWaveIntensity = 0.85;
        this.trauma.add(ev.kind === 'heliocide_collapse' ? 0.34 : 0.24);
        this.sound.playSpatialEvent(ev.kind, ev.position, this.camera.position, camRight);
      } else if (ev.kind === 'debris_cloud_entry') {
        this.lightRig.submitEmitter(origin, 0xff6e24, 2.8, 1650);
      }
    }

    this.activeFlashIntensity = Math.max(0, this.activeFlashIntensity - rawDt * 2.2);
    this.lightRig.setFlash(this.activeFlashColor, this.activeFlashIntensity);
    if (this.activeWaveIntensity > 0.01) {
      this.activeWaveRadius += rawDt * 1750;
      this.activeWaveIntensity = Math.max(0, this.activeWaveIntensity - rawDt * 0.85);
      this.lightRig.setWave(this.activeWaveOrigin, this.activeWaveRadius, 320, this.activeWaveColor, this.activeWaveIntensity);
    } else {
      this.lightRig.setWave(this.activeWaveOrigin, 0, 0, 0x000000, 0);
    }

    if (!this.paused) {
      this.director.update(rawDt, this.sim.state);
    }
    this.cameraRig.update(rawDt);
    this.bayPanel.update(this.paused ? 0 : rawDt);
    this.sound.setPaused(this.paused);
    this.sound.update(rawDt, this.sim.state);

    const lenses: ScreenLens[] = [];
    if (this.activeTheater === 'aureal-gate') {
      const a = this.sim.state.aureal;
      this.aurealSky?.update(this.sim.state.simTime, this.sim.state, this.camera.position);
      this.aurealGate?.update(this.sim.state.simTime, this.sim.state);

      const collapseFade = 1 - a.collapseProgress * 0.72 - a.siegeWallProgress * 0.16;
      this.sunLight.intensity = Math.max(0.28, 1.9 * collapseFade + a.weaponizationProgress * 0.18);
      if (a.phase === 'weaponization') {
        this.sunLight.color.setHex(0xbbe8ff);
      } else if (a.phase === 'halven_extraction' || a.phase === 'heliocide_collapse') {
        this.sunLight.color.setHex(0xffbe6b);
      } else if (a.phase === 'siege_wall') {
        this.sunLight.color.setHex(0x6c88b8);
      } else {
        this.sunLight.color.setHex(0xffe7b8);
      }

      if (this.quality !== 'low' && (a.collapseProgress > 0.25 || a.siegeWallProgress > 0)) {
        const lensStrength = 0.55 * Math.max(a.collapseProgress, a.siegeWallProgress > 0 ? 1 : 0);
        const starLens = projectLens(
          this.camera,
          new THREE.Vector3(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z),
          220,
          lensStrength,
        );
        if (starLens) lenses.push(starLens);
      }
    } else if (this.activeTheater === 'pharos') {
      this.pharosSky?.update(this.sim.state.simTime, this.sim.state, this.camera.position);
      this.pharosNode?.update(this.sim.state.simTime, this.sim.state);
    } else {
      const vb = this.sim.state.vortenbray;
      this.envField.setTime(this.sim.state.simTime);
      this.envField.setSourcesWithEvents(
        [
          {
            kind: 'vortex',
            position: new THREE.Vector3(vb.position.x, vb.position.y, vb.position.z),
            strength: 60 + vb.pressureIntensity * 50,
            radius: vb.stormRadius,
            axis: new THREE.Vector3(0, 1, 0),
          },
        ],
        this.eventBus,
      );

      this.vortenbrayCarrier.position.set(vb.position.x, vb.position.y, vb.position.z);
      if (this.vortenbrayInstance) {
        if (this.vortenbrayInstance.animator.getState() !== vb.semantic) {
          this.vortenbrayInstance.animator.selectSemantic(vb.semantic);
        }
        this.vortenbrayInstance.animator.update(this.paused ? 0 : rawDt * this.simSpeed);
        this.vortenbrayEffects.update(
          this.paused ? 0 : rawDt * this.simSpeed,
          this.sim.state.simTime,
          vb.semantic,
          this.vortenbrayInstance.root,
          62,
        );
      }

      const cloudDetail = this.quality === 'low' ? 2.0 : this.quality === 'balanced' ? 3.0 : 4.0;
      this.terrain?.update(this.sim.state.simTime, this.sim.state.scars, vb.pressureIntensity);
      this.sky?.update(this.sim.state.simTime, vb, this.sim.state.blossoms, cloudDetail, this.camera.position);

      // Subtle atmospheric refraction lensing around active unfolding/collapsing vacuum blossoms (k < 0.8 -> no black-hole disk)
      if (this.quality !== 'low') {
        for (const b of this.sim.state.blossoms) {
          if (b.phase !== 'inversion' && b.phase !== 'collapse') continue;
          const visualR = Math.min(b.radius * 0.44, 112);
          const lens = projectLens(
            this.camera,
            new THREE.Vector3(b.position.x, b.position.y, b.position.z),
            visualR * 0.65,
            0.45,
          );
          if (lens) lenses.push(lens);
          if (lenses.length >= 4) break;
        }
      }
    }

    this.fleetVisual.update(this.sim.state, 1.0, this.camera.position);
    this.lightRig.commitEmitters();
    this.lensingPass.setLenses(lenses, this.camera.aspect);

    this.trauma.apply(this.camera);
    this.renderer.info.reset();
    this.composer.render();
    this.trauma.restore(this.camera);

    const tel = this.sim.getTelemetry();
    const aftermath = this.sim.getAftermath();
    const dirStatus = this.director.getStatus();
    const repState = this.replay.getState(this.sim);
    this.hud.update(this.sim.state, tel, aftermath, this.cameraRig.mode, this.paused, this.cameraRig.marquee, {
      frames: this.governor.getStats(),
      draws: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      vortenbrayStatus: this.vortenbrayStatus,
      directorEnabled: dirStatus.enabled,
      directorLabel: dirStatus.currentLabel,
      replayPlaying: repState.playing,
      replayStep: repState.step,
      replayEndStep: repState.endStep,
      replayCmds: repState.commandCount,
    });
  }

  private scheduleFrame(): void {
    if (this.rafId !== null || this.disposed || this.holdCapture || this.contextLost || document.hidden) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private stopFrame(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.lastTimeMs = null;
  }

  private resumeFrame(): void {
    this.governor.resetWindow();
    this.scheduleFrame();
  }

  private readonly loop = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed || this.holdCapture || this.contextLost || document.hidden) return;
    const frameMs = this.lastTimeMs === null ? 0 : nowMs - this.lastTimeMs;
    this.lastTimeMs = nowMs;
    const adapted = this.governor.recordFrameMs(frameMs);
    if (adapted) this.setQuality(adapted);
    this.renderOnce(Math.min(0.1, Math.max(0, frameMs / 1000)));
    this.scheduleFrame();
  };

  private installDebugBridge(): void {
    const win = window as unknown as Record<string, unknown>;
    const bridge = {
      holdForScreenshot: (hold: boolean) => {
        const changed = this.holdCapture !== hold;
        this.holdCapture = hold;
        if (hold) {
          this.stopFrame();
          if (!this.disposed && !this.contextLost) this.renderOnce(0);
        } else if (changed) {
          this.resumeFrame();
        }
      },
      dispose: () => this.dispose(),
      getTelemetry: () => this.sim.getTelemetry(),
      getAftermath: () => this.sim.getAftermath(),
      getHudLayoutRects: () => this.hud.getLayoutRects(),
      getRenderStats: () => ({
        ...this.governor.getStats(),
        adaptiveEnabled: this.governor.adaptiveEnabled,
        draws: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        quality: this.quality,
        cameraMode: this.cameraRig.mode,
        paused: this.paused,
      }),
      getVortenbrayStatus: () => {
        const inst = this.vortenbrayInstance;
        let sampleNodePos: [number, number, number] | null = null;
        if (inst) {
          const child = inst.root.getObjectByName('VB_GoldFilament_A0') ?? inst.root.children[0];
          if (child) {
            const wp = new THREE.Vector3();
            child.getWorldPosition(wp);
            sampleNodePos = [wp.x, wp.y, wp.z];
          }
        }
        return {
          status: this.vortenbrayStatus,
          loaded: inst !== null,
          meshCount: inst?.meshCount ?? 0,
          triangleCount: inst?.triangleCount ?? 0,
          contextAudit: inst?.contextAudit ?? null,
          rigReport: inst?.animator.getRigCapabilityReport() ?? null,
          carrierPosition: this.vortenbrayCarrier.position.toArray(),
          sampleNodeWorldPos: sampleNodePos,
        };
      },
      setCameraMode: (mode: CameraModeId, immediate = true) => this.cameraRig.setMode(mode, immediate),
      setObservatoryAngles: (yaw: number, pitch: number, fov = 58) => this.cameraRig.setObservatoryAngles(yaw, pitch, fov),
      focusVortenbray: () => {
        this.cameraRig.setMode('free', true);
        const vb = this.sim.state.vortenbray.position;
        const target = new THREE.Vector3(vb.x, vb.y, vb.z);
        const baseOff = new THREE.Vector3(-480, -110, 780);
        const bestOff = baseOff.clone();
        for (let step = 0; step < 10; step++) {
          const ang = step * 0.6;
          const rotOff = new THREE.Vector3(
            baseOff.x * Math.cos(ang) - baseOff.z * Math.sin(ang),
            baseOff.y,
            baseOff.x * Math.sin(ang) + baseOff.z * Math.cos(ang),
          );
          const candidate = target.clone().add(rotOff);
          const clear = this.sim.state.blossoms.every(
            (b) => candidate.distanceTo(new THREE.Vector3(b.position.x, b.position.y, b.position.z)) >= b.maxRadius * 1.35,
          );
          if (clear) {
            bestOff.copy(rotOff);
            break;
          }
        }
        this.cameraRig.focusPoint(target, bestOff);
        this.cameraRig.snapToMode('free');
      },
      focusCapital: (id?: number) => {
        const cap =
          id !== undefined
            ? this.sim.state.vessels.find((v) => v.id === id)
            : this.sim.state.vessels.find((v) => v.vesselClass === 'capital' && v.alive);
        if (!cap) return false;
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(new THREE.Vector3(cap.position.x, cap.position.y, cap.position.z), new THREE.Vector3(160, 75, 220));
        this.cameraRig.snapToMode('free');
        return true;
      },
      focusCapitalFracture: (capId?: number) => {
        const chunks = this.sim.state.chunks.filter(
          (c) => !c.impacted && (capId !== undefined ? c.parentVesselId === capId : c.scale >= 1.0),
        );
        if (chunks.length === 0) return false;
        const centroid = new THREE.Vector3();
        for (const c of chunks) {
          centroid.x += c.position.x;
          centroid.y += c.position.y;
          centroid.z += c.position.z;
        }
        centroid.divideScalar(chunks.length);
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(centroid, new THREE.Vector3(210, 85, 290));
        this.cameraRig.snapToMode('free');
        return true;
      },
      focusActiveDebris: () => {
        const ch = this.sim.state.chunks.find((c) => !c.impacted && c.scale >= 1.0) ?? this.sim.state.chunks[0];
        if (!ch) return false;
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(new THREE.Vector3(ch.position.x, ch.position.y, ch.position.z), new THREE.Vector3(160, 70, 220));
        this.cameraRig.snapToMode('free');
        return true;
      },
      focusVacuumBlossom: () => {
        const inv = [...this.sim.state.blossoms].reverse().find((b) => b.phase === 'inversion');
        const b = inv ?? this.sim.state.blossoms[this.sim.state.blossoms.length - 1];
        if (!b) return false;
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(new THREE.Vector3(b.position.x, b.position.y, b.position.z), new THREE.Vector3(210, 55, 240));
        this.cameraRig.snapToMode('free');
        return true;
      },
      focusActiveBlossom: () => {
        const b = this.sim.state.blossoms[0];
        if (!b) return false;
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(new THREE.Vector3(b.position.x, b.position.y, b.position.z), new THREE.Vector3(210, 55, 240));
        this.cameraRig.snapToMode('free');
        return true;
      },
      selectGroup: (slot: number) => this.sim.selectControlGroup(slot),
      issueOrder: (order: OrderType, targetPos?: { x: number; y: number; z: number }) =>
        this.sim.issueOrder([...this.sim.state.selectedIds], order, targetPos),
      setFormation: (formation: FormationType) => this.sim.setFormation([...this.sim.state.selectedIds], formation),
      triggerCapitalFracture: (id?: number) => this.triggerTestCapitalFracture(id),
      triggerVacuumBlossom: (pos?: { x: number; y: number; z: number }, radius?: number) =>
        this.triggerTestVacuumBlossom(pos, radius),
      setHudHidden: (hidden: boolean) => this.hud.setHudHidden(hidden),
      setOverlayVisible: (visible: boolean) => this.setOverlayVisible(visible),
      setQuality: (preset: QualityPresetId) => this.setQuality(preset),
      setPaused: (paused: boolean) => {
        this.paused = paused;
      },
      advanceSimSteps: (n: number) => {
        for (let i = 0; i < n; i++) {
          if (this.replay.isPlaying()) {
            this.replay.stepFixed(this.sim, FIXED_DT);
          } else {
            this.sim.stepFixed(FIXED_DT);
          }
        }
      },
      forceVictoryCheckState: () => {
        const liners = this.sim.state.vessels.filter(
          (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
        );
        for (const l of liners.slice(0, this.sim.state.objective.evacTarget)) {
          l.position.y = 2580;
        }
        this.sim.stepFixed(FIXED_DT);
      },
      forceDefeatCheckState: () => {
        const liners = this.sim.state.vessels.filter(
          (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
        );
        for (const l of liners.slice(0, this.sim.state.objective.maxAllowedLost)) {
          this.sim.applyDirectCapitalDamage(l.id, 9999);
        }
        this.sim.stepFixed(FIXED_DT);
      },
      restart: (seed?: number) => this.restart(seed),
      setTheater: (theater: TheaterId, seed?: number) => this.mountTheater(theater, seed),
      getTheater: () => this.activeTheater,
      setMode: (mode: GameModeId) => this.setMode(mode),
      getMode: () => this.sim.state.mode,
      spawnSandboxSquadron: (vesselClass: VesselClass, faction: Faction, count: number) =>
        this.sim.spawnSandboxSquadron(vesselClass, faction, count),
      setEnvSeverity: (severity: number) => {
        this.sim.setEnvironmentalSeverity(severity);
        this.syncHudSettings();
      },
      openToolsTab: (tab: ToolsTabId) => this.hud.openToolsTab(tab),
      closeToolsDrawer: () => this.hud.setToolsOpen(false),
      getBayCounts: () => this.bayPanel.getCounts(),
      bayLoadEntry: (id?: string) => this.bayPanel.loadEntryById(id),
      bayUnload: () => this.bayPanel.unloadPreview(),
      setDirectorEnabled: (enabled: boolean) => this.director.setEnabled(enabled),
      getBookmarks: () => this.sim.state.bookmarks.map((b) => ({ ...b })),
      jumpToBookmark: (index = 0) => {
        const bm = this.sim.state.bookmarks[index];
        if (bm) this.director.jumpToBookmark(bm);
        return Boolean(bm);
      },
      startReplay: () => this.startReplay(),
      getReplayState: () => this.replay.getState(this.sim),
      setAudioEnabled: (enabled: boolean) => {
        this.sound.setEnabled(enabled);
        this.syncHudSettings();
      },
      getAudioState: () => this.sound.getState(),
      setReducedMotion: (enabled: boolean) => this.setReducedMotion(enabled),
      setCameraSensitivity: (mult: number) => {
        this.cameraRig.setSensitivity(mult);
        this.syncHudSettings();
      },
      setSeed: (seed: number) => this.restart(seed),
      getMemoryInfo: () => ({
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        programs: this.renderer.info.programs?.length ?? 0,
      }),
      getWitnessBannerText: () => this.hud.getWitnessBannerText(),
      setAurealPhase: (phase: AurealPhaseId) => this.sim.setAurealPhase(phase),
      focusAurealGate: () => {
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(
          new THREE.Vector3(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z),
          new THREE.Vector3(680, 260, 1280),
        );
        this.cameraRig.snapToMode('free');
      },
      focusHalvenStar: () => {
        this.cameraRig.setMode('cosmological', true);
        this.cameraRig.focusPoint(
          new THREE.Vector3(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y + 180, AUREAL_STAR_POS.z + 1800),
          new THREE.Vector3(1400, 620, 2600),
        );
        this.cameraRig.snapToMode('cosmological');
      },
      forceAurealVictory: () => {
        const rescuers = this.sim.state.vessels.filter(
          (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
        );
        for (const r of rescuers.slice(0, this.sim.state.aureal.rescueTarget)) {
          r.position.z = 2120;
        }
        this.sim.stepFixed(FIXED_DT);
      },
      forceAurealDefeat: () => {
        const rescuers = this.sim.state.vessels.filter(
          (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive && !v.evacuated,
        );
        for (const r of rescuers.slice(0, this.sim.state.aureal.maxLostRescueShips)) {
          this.sim.applyDirectCapitalDamage(r.id, 9999);
        }
        this.sim.stepFixed(FIXED_DT);
      },
      focusForwardNode: () => {
        this.cameraRig.setMode('free', true);
        this.cameraRig.focusPoint(
          new THREE.Vector3(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z),
          new THREE.Vector3(980, 320, 1520),
        );
        this.cameraRig.snapToMode('free');
      },
      forcePharosVictory: () => {
        const pylons = this.sim.state.vessels.filter(
          (v) => v.faction === 'drakken' && v.vesselClass === 'defense_platform' && v.alive,
        );
        for (const p of pylons.slice(0, this.sim.state.objective.hardpointsTarget)) {
          this.sim.applyDirectCapitalDamage(p.id, 9999);
        }
        this.sim.stepFixed(FIXED_DT);
      },
      forcePharosDefeat: () => {
        const caps = this.sim.state.vessels.filter((v) => v.vesselClass === 'capital' && v.alive);
        for (const c of caps.slice(0, this.sim.state.objective.maxCapitalsLost)) {
          this.sim.applyDirectCapitalDamage(c.id, 9999, 'spine');
        }
        for (let i = 0; i < 90; i++) {
          this.sim.stepFixed(FIXED_DT);
        }
      },
      testRejectUnpackagedAsset: async (id = '000_the_egg') => {
        if (!this.catalog) return { rejected: false, message: 'catalog not loaded' };
        const entry = this.catalog.get(id);
        if (!entry) return { rejected: false, message: 'entry missing' };
        try {
          await this.assetLoader.acquire(entry);
          return { rejected: false, message: 'unexpectedly succeeded' };
        } catch (err) {
          return { rejected: true, message: err instanceof Error ? err.message : String(err) };
        }
      },
    };
    win.__STARSILK_DEBUG__ = bridge;
    this.cleanupHandlers.push(() => {
      if (win.__STARSILK_DEBUG__ === bridge) delete win.__STARSILK_DEBUG__;
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopFrame();
    this.cleanupHandlers.forEach((fn) => fn());
    this.cameraRig.dispose();
    this.hud.dispose();
    this.bayPanel.dispose();
    this.sound.dispose();
    this.vortenbrayInstance?.release();
    this.vortenbrayEffects.clearEffects();
    this.assetLoader.disposeAll();
    this.terrain?.dispose();
    this.sky?.dispose();
    this.pharosSky?.dispose();
    this.pharosNode?.dispose();
    this.aurealGate?.dispose();
    this.aurealSky?.dispose();
    this.fleetVisual.dispose();
    this.envMapRT?.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
