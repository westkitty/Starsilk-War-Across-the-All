import * as THREE from 'three';
import type { DraxisCatalog } from './draxisCatalog';
import type { DraxisModelEntry, DraxisSemanticAnimation } from './draxisTypes';
import { ALL_SEMANTIC_STATES } from './draxisTypes';
import type { DrakkenAssetLoader, LoadedDrakkenInstance } from './assetLoader';
import { applyContextNodePolicy } from '../visual/renderBudget';
import type { MultiScaleCameraRig } from '../camera/cameraRig';

export interface BayLoadResult {
  ok: boolean;
  id: string;
  status: string;
  meshes: number;
  triangles: number;
}

export class InspectionBayPanel {
  public readonly el: HTMLDivElement;
  public readonly previewGroup = new THREE.Group();

  private catalog: DraxisCatalog | null = null;
  private filtered: DraxisModelEntry[] = [];
  private selectedId = '012_vortenbray';
  private previewInstance: LoadedDrakkenInstance | null = null;
  private hideContextNodes = true;
  private wireframeMode = false;
  private selectedSemantic: DraxisSemanticAnimation = 'action';
  private statusText = 'Idle — select any catalogued entry to inspect metadata or test runtime loader.';
  private statusKind: 'ok' | 'rejected' | 'idle' = 'idle';

  private searchInput!: HTMLInputElement;
  private canonSel!: HTMLSelectElement;
  private envSel!: HTMLSelectElement;
  private packagedChk!: HTMLInputElement;
  private listEl!: HTMLDivElement;
  private countEl!: HTMLSpanElement;
  private detailEl!: HTMLDivElement;
  private statusEl!: HTMLDivElement;
  private phaseSel!: HTMLSelectElement;
  private contextChk!: HTMLInputElement;
  private wireBtn!: HTMLButtonElement;

  private loadGeneration = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    private readonly assetLoader: DrakkenAssetLoader,
    private readonly cameraRig: MultiScaleCameraRig,
  ) {
    this.previewGroup.name = 'INSPECTION_BAY_ANCHOR';
    this.previewGroup.position.set(3400, 2350, 420);
    this.previewGroup.visible = false;

    const ringGeo = new THREE.RingGeometry(42, 46, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x69d2ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    this.previewGroup.add(ringMesh);
    this.disposables.push(ringGeo, ringMat);

    const bayLight = new THREE.PointLight(0xdaf0ff, 2.2, 650, 1.4);
    bayLight.position.set(110, 180, 160);
    this.previewGroup.add(bayLight);

    this.el = document.createElement('div');
    this.el.className = 'bay-panel';
    this.buildDom();
  }

  private buildDom(): void {
    const header = document.createElement('div');
    header.className = 'bay-banner';
    header.textContent = 'PRODUCTION ASSET INSPECTION BAY · NON-HISTORICAL DEVELOPER TOOL';

    const filters = document.createElement('div');
    filters.className = 'bay-filters';

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'hud-input';
    this.searchInput.placeholder = 'Search 65 models (code, name, family)...';
    this.searchInput.setAttribute('aria-label', 'Search DRAXIS registry');
    this.searchInput.oninput = () => this.refreshList();

    this.canonSel = document.createElement('select');
    this.canonSel.className = 'hud-select';
    this.canonSel.setAttribute('aria-label', 'Filter by canon status');
    for (const [val, label] of [
      ['all', 'All Canon Tiers'],
      ['canon-core-35', 'canon-core-35'],
      ['canon-locked-expansion', 'canon-locked'],
      ['provisional-expansion', 'provisional'],
      ['origin-companion', 'origin-companion'],
      ['experimental-variant', 'experimental'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      this.canonSel.appendChild(opt);
    }
    this.canonSel.onchange = () => this.refreshList();

    this.envSel = document.createElement('select');
    this.envSel.className = 'hud-select';
    this.envSel.setAttribute('aria-label', 'Filter by environment');
    for (const [val, label] of [
      ['all', 'All Envs'],
      ['atmospheric_column', 'atmospheric_column'],
      ['orbital_space', 'orbital_space'],
      ['inhabited_world', 'inhabited_world'],
      ['blood_ring_orbit', 'blood_ring_orbit'],
      ['rocky_terrain', 'rocky_terrain'],
      ['cryogenic_terrain', 'cryogenic_terrain'],
      ['volcanic_terrain', 'volcanic_terrain'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      this.envSel.appendChild(opt);
    }
    this.envSel.onchange = () => this.refreshList();

    const pkgLbl = document.createElement('label');
    pkgLbl.className = 'hud-check-label';
    this.packagedChk = document.createElement('input');
    this.packagedChk.type = 'checkbox';
    this.packagedChk.onchange = () => this.refreshList();
    pkgLbl.append(this.packagedChk, document.createTextNode(' Packaged only'));

    this.countEl = document.createElement('span');
    this.countEl.className = 'bay-count';

    filters.append(this.searchInput, this.canonSel, this.envSel, pkgLbl, this.countEl);

    const body = document.createElement('div');
    body.className = 'bay-body';

    this.listEl = document.createElement('div');
    this.listEl.className = 'bay-list';
    this.listEl.setAttribute('role', 'listbox');
    this.listEl.setAttribute('aria-label', 'DRAXIS 65-model catalog');

    const rightCol = document.createElement('div');
    rightCol.className = 'bay-inspector';

    this.detailEl = document.createElement('div');
    this.detailEl.className = 'bay-detail';

    const controls = document.createElement('div');
    controls.className = 'bay-controls';

    const loadBtn = document.createElement('button');
    loadBtn.className = 'hud-btn active';
    loadBtn.textContent = 'Load into Bay';
    loadBtn.onclick = () => {
      void this.loadEntryById(this.selectedId);
    };

    const unloadBtn = document.createElement('button');
    unloadBtn.className = 'hud-btn';
    unloadBtn.textContent = 'Unload & Dispose';
    unloadBtn.onclick = () => this.unloadPreview();

    this.phaseSel = document.createElement('select');
    this.phaseSel.className = 'hud-select';
    this.phaseSel.setAttribute('aria-label', 'Inspection animation phase');
    for (const s of ALL_SEMANTIC_STATES) {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = `Phase: ${s}`;
      this.phaseSel.appendChild(opt);
    }
    this.phaseSel.value = this.selectedSemantic;
    this.phaseSel.onchange = () => {
      this.selectedSemantic = this.phaseSel.value as DraxisSemanticAnimation;
      this.previewInstance?.animator.selectSemantic(this.selectedSemantic);
    };

    this.wireBtn = document.createElement('button');
    this.wireBtn.className = 'hud-btn';
    this.wireBtn.textContent = 'Wireframe';
    this.wireBtn.onclick = () => {
      this.wireframeMode = !this.wireframeMode;
      this.wireBtn.classList.toggle('active', this.wireframeMode);
      this.applyWireframeState();
    };

    const ctxLbl = document.createElement('label');
    ctxLbl.className = 'hud-check-label';
    this.contextChk = document.createElement('input');
    this.contextChk.type = 'checkbox';
    this.contextChk.checked = true;
    this.contextChk.onchange = () => {
      this.hideContextNodes = this.contextChk.checked;
      if (this.previewInstance) {
        applyContextNodePolicy(this.previewInstance.root, this.hideContextNodes);
      }
    };
    ctxLbl.append(this.contextChk, document.createTextNode(' Hide CONTEXT_*'));

    controls.append(loadBtn, unloadBtn, this.phaseSel, this.wireBtn, ctxLbl);

    this.statusEl = document.createElement('div');
    this.statusEl.className = 'bay-status';
    this.statusEl.textContent = this.statusText;

    rightCol.append(this.detailEl, controls, this.statusEl);
    body.append(this.listEl, rightCol);
    this.el.append(header, filters, body);
  }

  public setCatalog(catalog: DraxisCatalog): void {
    this.catalog = catalog;
    this.refreshList();
    this.renderDetail();
  }

  public getCounts(): { total: number; packaged: number; catalogued: number; loadedId: string | null } {
    const entries = this.catalog?.entries ?? [];
    const packaged = entries.filter((e) => e.runtimeStatus === 'RUNTIME_PACKAGED').length;
    return {
      total: entries.length,
      packaged,
      catalogued: entries.length - packaged,
      loadedId: this.previewInstance ? this.previewInstance.entry.id : null,
    };
  }

  public selectEntry(id: string): void {
    this.selectedId = id;
    this.refreshList();
    this.renderDetail();
  }

  public refreshList(): void {
    if (!this.catalog) return;
    this.filtered = this.catalog.filter({
      query: this.searchInput.value,
      canonStatus: this.canonSel.value as DraxisModelEntry['canonStatus'] | 'all',
      environment: this.envSel.value as DraxisModelEntry['compatibleEnvironments'][number] | 'all',
      packagedOnly: this.packagedChk.checked,
    });
    this.countEl.textContent = `${this.filtered.length} / ${this.catalog.entries.length} entries`;

    this.listEl.innerHTML = '';
    for (const entry of this.filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bay-item${entry.id === this.selectedId ? ' selected' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', entry.id === this.selectedId ? 'true' : 'false');
      const badge = entry.runtimeStatus === 'RUNTIME_PACKAGED' ? 'PKG' : 'CAT';
      btn.innerHTML = `<span class="bay-code">${entry.code}</span><span class="bay-name">${entry.name}</span><span class="bay-pkg ${badge.toLowerCase()}">${badge}</span>`;
      btn.onclick = () => {
        this.selectedId = entry.id;
        this.refreshList();
        this.renderDetail();
      };
      this.listEl.appendChild(btn);
    }
  }

  private renderDetail(): void {
    const entry = this.catalog?.get(this.selectedId);
    if (!entry) {
      this.detailEl.innerHTML = '<div style="color:#8ea7c2">Registry loading...</div>';
      return;
    }
    const sockets = Object.keys(entry.sockets ?? {});
    const clips = entry.embeddedAnimations?.length ?? 0;
    const contextNote =
      entry.id === '009_cloudmaw'
        ? 'CONTEXT_LANDSCAPE node audited: preserved in source GLB, hidden by default.'
        : 'No CONTEXT_* backdrop meshes in donor GLB.';

    this.detailEl.innerHTML = `
      <div class="bay-detail-title">${entry.code} · ${entry.name} <span>(${entry.id})</span></div>
      <div class="bay-meta-grid">
        <span>Canon Status</span><strong>${entry.canonStatus}</strong>
        <span>Runtime Package</span><strong>${entry.runtimeStatus}</strong>
        <span>Family / Profile</span><strong>${entry.family} · ${entry.animationProfile}</strong>
        <span>Scale</span><strong>${entry.visualContract.canonicalScaleMeters}m${entry.visualContract.scaleIsEstimated ? ' (est.)' : ''}</strong>
        <span>Embedded Clips</span><strong>${clips} (${clips === 0 ? 'procedural DraxisAnimator' : 'GLTF clip'})</strong>
        <span>Environments</span><strong>${entry.compatibleEnvironments.join(', ')}</strong>
        <span>Sockets (${sockets.length})</span><strong>${sockets.join(', ') || 'None'}</strong>
        <span>CONTEXT_* Policy</span><strong>${contextNote}</strong>
      </div>
    `;
  }

  private applyWireframeState(): void {
    if (!this.previewInstance) return;
    this.previewInstance.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if ('wireframe' in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = this.wireframeMode;
        }
      }
    });
  }

  public async loadEntryById(id = this.selectedId): Promise<BayLoadResult> {
    this.selectedId = id;
    this.refreshList();
    this.renderDetail();

    const entry = this.catalog?.get(id);
    if (!entry) {
      this.statusKind = 'rejected';
      this.statusText = `REJECTED: Entry "${id}" not found in registry.`;
      this.syncStatusDom();
      return { ok: false, id, status: this.statusText, meshes: 0, triangles: 0 };
    }

    this.unloadPreview();
    const generation = this.loadGeneration;
    this.statusKind = 'idle';
    this.statusText = `Loading ${entry.id} via DrakkenAssetLoader...`;
    this.syncStatusDom();

    try {
      const instance = await this.assetLoader.acquire(entry, { hideContextNodes: this.hideContextNodes });
      if (generation !== this.loadGeneration) {
        instance.release();
        return { ok: false, id, status: 'Preview closed before loading completed.', meshes: 0, triangles: 0 };
      }
      this.previewInstance = instance;

      // Normalize display scale inside unobstructed sky turntable
      const size = new THREE.Vector3();
      instance.bounds.getSize(size);
      const maxDim = Math.max(0.01, size.x, size.y, size.z);
      const fitScale = 86 / maxDim;
      instance.placement.scale.setScalar(fitScale);
      instance.placement.position.set(0, 6, 0);
      instance.animator.selectSemantic(this.selectedSemantic);
      this.applyWireframeState();

      this.previewGroup.add(instance.placement);
      this.previewGroup.visible = true;

      this.cameraRig.setMode('free', true);
      this.cameraRig.focusPoint(
        new THREE.Vector3(this.previewGroup.position.x, this.previewGroup.position.y + 14, this.previewGroup.position.z),
        new THREE.Vector3(46, 20, 60),
      );
      this.cameraRig.snapToMode('free');

      this.statusKind = 'ok';
      this.statusText = `RUNTIME_PASS: Loaded ${entry.id} (${instance.meshCount} meshes, ${instance.triangleCount.toLocaleString()} tris, CONTEXT hidden: ${instance.contextAudit.hidden.length}).`;
      this.syncStatusDom();
      return {
        ok: true,
        id: entry.id,
        status: this.statusText,
        meshes: instance.meshCount,
        triangles: instance.triangleCount,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (generation !== this.loadGeneration) return { ok: false, id, status: msg, meshes: 0, triangles: 0 };
      this.statusKind = 'rejected';
      this.statusText = `EXPLICIT REJECTION (Zero stand-in): ${msg}`;
      this.syncStatusDom();
      return { ok: false, id: entry.id, status: this.statusText, meshes: 0, triangles: 0 };
    }
  }

  public unloadPreview(): void {
    this.loadGeneration++;
    if (this.previewInstance) {
      this.previewInstance.release();
      this.previewInstance = null;
    }
    this.previewGroup.visible = false;
    this.statusKind = 'idle';
    this.statusText = 'Bay cleared and GPU preview resources disposed.';
    this.syncStatusDom();
  }

  private syncStatusDom(): void {
    this.statusEl.className = `bay-status ${this.statusKind}`;
    this.statusEl.textContent = this.statusText;
  }

  public update(dt: number): void {
    if (!this.previewInstance || !this.previewGroup.visible) return;
    this.previewInstance.animator.update(dt);
    this.previewInstance.placement.rotation.y += dt * 0.25;
  }

  public dispose(): void {
    this.unloadPreview();
    this.disposables.forEach((d) => d.dispose());
  }
}
