import type {
  AftermathSummary,
  CapitalComponentId,
  FormationType,
  OrderType,
  SimulationState,
  TelemetrySnapshot,
  TheaterId,
} from '../sim/types';
import type { CameraModeId, CameraSelectionBox } from '../camera/cameraRig';
import type { QualityPresetId } from '../visual/renderBudget';

export interface HudCallbacks {
  onTheaterChange: (theater: TheaterId) => void;
  onCameraMode: (mode: CameraModeId) => void;
  onTogglePause: () => void;
  onSpeed: (mult: number) => void;
  onRestart: () => void;
  onQuality: (preset: QualityPresetId) => void;
  onToggleAdaptive: () => void;
  onToggleOverlay: () => void;
  onSelectGroup: (slot: number) => void;
  onOrder: (order: OrderType) => void;
  onFormation: (formation: FormationType) => void;
  onTestCapitalFracture: () => void;
  onTestVacuumBlossom: () => void;
}

export class TacticalHud {
  private readonly root: HTMLDivElement;
  private readonly topbarEl: HTMLDivElement;
  private readonly marqueeEl: HTMLDivElement;
  private readonly diagEl: HTMLDivElement;
  private readonly aftermathEl: HTMLDivElement;
  private readonly objEl: HTMLDivElement;
  private readonly helpEl: HTMLDivElement;
  private readonly selStatusEl: HTMLSpanElement;
  private readonly diagBodyEl: HTMLDivElement;
  private readonly adaptiveBtn: HTMLButtonElement;
  private readonly theaterSel: HTMLSelectElement;
  private readonly theaterPillEl: HTMLSpanElement;
  private readonly witnessBannerEl: HTMLDivElement;
  private readonly camBtns = new Map<CameraModeId, HTMLButtonElement>();
  private readonly pauseBtn: HTMLButtonElement;
  private readonly overlayBtn: HTMLButtonElement;
  private readonly qualitySel: HTMLSelectElement;
  private g5Btn!: HTMLButtonElement;
  private blosBtn!: HTMLButtonElement;

  private hudHidden = false;
  private overlayActive = false;
  private diagOpen = false;
  private helpOpen = false;
  private aftermathDismissed = false;
  private lastObjectiveStatus: string = 'active';

  constructor(
    parent: HTMLElement,
    private readonly cb: HudCallbacks,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    // Restore HUD button shown only when H hides the HUD
    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'hud-restore-btn';
    restoreBtn.textContent = 'Show HUD (H)';
    restoreBtn.onclick = () => this.setHudHidden(false);
    this.root.appendChild(restoreBtn);

    // Non-overlapping flex column stack holding topbar + objective + optional help popover
    const topStack = document.createElement('div');
    topStack.className = 'hud-top-stack hud-panel';

    // Top Bar
    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';
    this.topbarEl = topbar;

    const leftStrip = document.createElement('div');
    leftStrip.className = 'hud-strip';

    const brandSpan = document.createElement('span');
    brandSpan.className = 'brand-title';
    brandSpan.textContent = 'STARSILK: WAR ACROSS THE ALL';
    const devPill = document.createElement('span');
    devPill.className = 'dev-pill';
    devPill.textContent = 'M5 THREE-THEATER BUILD';

    this.theaterSel = document.createElement('select');
    this.theaterSel.className = 'hud-select';
    this.theaterSel.setAttribute('aria-label', 'Active historical theater');
    for (const [val, label] of [
      ['sector-te', 'Sector Te (Undated)'],
      ['pharos', 'Pharos (Year 121)'],
      ['aureal-gate', "Aureal Gate / Hal'Ven (Year 170)"],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      this.theaterSel.appendChild(opt);
    }
    this.theaterSel.onchange = () => cb.onTheaterChange(this.theaterSel.value as TheaterId);

    this.theaterPillEl = document.createElement('span');
    this.theaterPillEl.className = 'theater-pill';
    this.theaterPillEl.textContent = 'Sector Te · Undated Incident';

    leftStrip.append(brandSpan, devPill, this.theaterSel, this.theaterPillEl);

    const rightStrip = document.createElement('div');
    rightStrip.className = 'hud-strip';

    const camModes: Array<{ id: CameraModeId; label: string }> = [
      { id: 'observatory', label: '[1] Observatory' },
      { id: 'command', label: '[2] Command' },
      { id: 'free', label: '[3] Free' },
      { id: 'cosmological', label: '[4] Cosmo' },
    ];
    for (const cm of camModes) {
      const btn = document.createElement('button');
      btn.className = 'hud-btn';
      btn.textContent = cm.label;
      btn.onclick = () => cb.onCameraMode(cm.id);
      this.camBtns.set(cm.id, btn);
      rightStrip.appendChild(btn);
    }

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.className = 'hud-btn';
    this.pauseBtn.textContent = 'Pause';
    this.pauseBtn.onclick = () => cb.onTogglePause();
    rightStrip.appendChild(this.pauseBtn);

    for (const spd of [1, 2]) {
      const btn = document.createElement('button');
      btn.className = 'hud-btn';
      btn.textContent = `${spd}x`;
      btn.onclick = () => cb.onSpeed(spd);
      rightStrip.appendChild(btn);
    }

    this.qualitySel = document.createElement('select');
    this.qualitySel.className = 'hud-select';
    this.qualitySel.setAttribute('aria-label', 'Graphics quality preset');
    for (const [val, label] of [
      ['low', 'Low'],
      ['balanced', 'Balanced'],
      ['high', 'High'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (val === 'balanced') opt.selected = true;
      this.qualitySel.appendChild(opt);
    }
    this.qualitySel.onchange = () => cb.onQuality(this.qualitySel.value as QualityPresetId);
    rightStrip.appendChild(this.qualitySel);

    this.overlayBtn = document.createElement('button');
    this.overlayBtn.className = 'hud-btn';
    this.overlayBtn.textContent = 'Pressure (P)';
    this.overlayBtn.onclick = () => cb.onToggleOverlay();
    rightStrip.appendChild(this.overlayBtn);

    const helpBtn = document.createElement('button');
    helpBtn.className = 'hud-btn';
    helpBtn.textContent = '?';
    helpBtn.setAttribute('aria-label', 'Toggle controls help');
    helpBtn.onclick = () => {
      this.helpOpen = !this.helpOpen;
      this.helpEl.classList.toggle('open', this.helpOpen);
    };
    rightStrip.appendChild(helpBtn);

    const hideBtn = document.createElement('button');
    hideBtn.className = 'hud-btn';
    hideBtn.textContent = 'Hide (H)';
    hideBtn.onclick = () => this.setHudHidden(true);
    rightStrip.appendChild(hideBtn);

    const restartBtn = document.createElement('button');
    restartBtn.className = 'hud-btn';
    restartBtn.textContent = 'Restart';
    restartBtn.onclick = () => cb.onRestart();
    rightStrip.appendChild(restartBtn);

    topbar.append(leftStrip, rightStrip);
    topStack.appendChild(topbar);

    this.witnessBannerEl = document.createElement('div');
    this.witnessBannerEl.className = 'hud-witness-banner';
    topStack.appendChild(this.witnessBannerEl);

    // Objective & Telemetry Card (flows directly beneath topbar — never overlaps)
    this.objEl = document.createElement('div');
    this.objEl.className = 'hud-objective';
    topStack.appendChild(this.objEl);

    // Compact Controls Help Popover
    this.helpEl = document.createElement('div');
    this.helpEl.className = 'hud-help-popover';
    this.helpEl.innerHTML = `
      <div style="font-weight:700;color:#69d2ff;">CONTROLS &amp; COMMANDS</div>
      <div class="help-list">
        <span class="help-key">1 / 2 / 3 / 4</span><span>Observatory / Command / Free / Cosmological</span>
        <span class="help-key">WASD / QE</span><span>Pan / Ascend &amp; Descend</span>
        <span class="help-key">LMB Drag</span><span>Select / Marquee Squadron (Shift+LMB Add)</span>
        <span class="help-key">RMB</span><span>Order Selected Units / Orbit Command Cam</span>
        <span class="help-key">P / H / F</span><span>Overlay (Pressure/Vectors/Schematic) / Hide HUD / Focus Unit</span>
        <span class="help-key">Space / R</span><span>Pause Sim (Cameras stay live) / Restart</span>
        <span class="help-key">Shift+D</span><span>Open Performance &amp; Fracture Diagnostics</span>
      </div>
    `;
    topStack.appendChild(this.helpEl);
    this.root.appendChild(topStack);

    // Bottom Command Bar
    const cmdBar = document.createElement('div');
    cmdBar.className = 'hud-commandbar hud-panel';

    const grpRow = document.createElement('div');
    grpRow.className = 'cmd-row';
    const grpLabel = document.createElement('span');
    grpLabel.className = 'cmd-label';
    grpLabel.textContent = 'Squads:';
    grpRow.appendChild(grpLabel);
    for (const slot of [1, 2, 3, 4, 5]) {
      const b = document.createElement('button');
      b.className = 'hud-btn';
      b.textContent = slot === 5 ? 'G5 Evac' : `G${slot}`;
      b.onclick = () => cb.onSelectGroup(slot);
      if (slot === 5) this.g5Btn = b;
      grpRow.appendChild(b);
    }
    this.selStatusEl = document.createElement('span');
    this.selStatusEl.style.color = '#69d2ff';
    this.selStatusEl.style.marginLeft = '6px';
    this.selStatusEl.textContent = '0 selected';
    grpRow.appendChild(this.selStatusEl);

    const ordRow = document.createElement('div');
    ordRow.className = 'cmd-row';
    const ordLabel = document.createElement('span');
    ordLabel.className = 'cmd-label';
    ordLabel.textContent = 'Orders:';
    ordRow.appendChild(ordLabel);
    for (const ord of ['move', 'attack', 'escort', 'patrol', 'hold', 'retreat', 'regroup'] as OrderType[]) {
      const b = document.createElement('button');
      b.className = 'hud-btn';
      b.textContent = ord[0].toUpperCase() + ord.slice(1);
      b.onclick = () => cb.onOrder(ord);
      ordRow.appendChild(b);
    }

    const formRow = document.createElement('div');
    formRow.className = 'cmd-row';
    const formLabel = document.createElement('span');
    formLabel.className = 'cmd-label';
    formLabel.textContent = 'Formation:';
    formRow.appendChild(formLabel);
    for (const f of ['line', 'wedge', 'screen', 'dispersed', 'escort'] as FormationType[]) {
      const b = document.createElement('button');
      b.className = 'hud-btn';
      b.textContent = f[0].toUpperCase() + f.slice(1);
      b.onclick = () => cb.onFormation(f);
      formRow.appendChild(b);
    }

    cmdBar.append(grpRow, ordRow, formRow);
    this.root.appendChild(cmdBar);

    // Developer Diagnostics Drawer (Shift+D)
    this.diagEl = document.createElement('div');
    this.diagEl.className = 'hud-diagnostics hud-panel';
    this.diagEl.innerHTML = `<div style="font-weight:700;color:#69d2ff;margin-bottom:4px;">DEV DIAGNOSTICS (Shift+D)</div>`;
    this.diagBodyEl = document.createElement('div');
    this.diagBodyEl.className = 'diag-grid';
    this.diagEl.appendChild(this.diagBodyEl);

    const diagBtns = document.createElement('div');
    diagBtns.className = 'cmd-row';
    const fracBtn = document.createElement('button');
    fracBtn.className = 'hud-btn';
    fracBtn.textContent = 'Fracture Capital';
    fracBtn.onclick = () => cb.onTestCapitalFracture();
    this.blosBtn = document.createElement('button');
    this.blosBtn.className = 'hud-btn';
    this.blosBtn.textContent = 'Spawn Blossom';
    this.blosBtn.onclick = () => cb.onTestVacuumBlossom();
    this.adaptiveBtn = document.createElement('button');
    this.adaptiveBtn.className = 'hud-btn';
    this.adaptiveBtn.textContent = 'Adaptive: Off';
    this.adaptiveBtn.onclick = () => cb.onToggleAdaptive();
    diagBtns.append(fracBtn, this.blosBtn, this.adaptiveBtn);
    this.diagEl.appendChild(diagBtns);
    this.root.appendChild(this.diagEl);

    // Aftermath Modal
    this.aftermathEl = document.createElement('div');
    this.aftermathEl.className = 'aftermath-modal';
    this.root.appendChild(this.aftermathEl);

    // Marquee Box
    this.marqueeEl = document.createElement('div');
    this.marqueeEl.className = 'marquee-box';
    this.root.appendChild(this.marqueeEl);

    parent.appendChild(this.root);
  }

  public getLayoutRects(): { topbarBottom: number; objectiveTop: number } {
    return {
      topbarBottom: this.topbarEl.getBoundingClientRect().bottom,
      objectiveTop: this.objEl.getBoundingClientRect().top,
    };
  }

  public setHudHidden(hidden: boolean): void {
    this.hudHidden = hidden;
    this.root.classList.toggle('hud-hidden', hidden);
  }

  public isHudHidden(): boolean {
    return this.hudHidden;
  }

  public toggleDiagnostics(): void {
    this.diagOpen = !this.diagOpen;
    this.diagEl.classList.toggle('open', this.diagOpen);
  }

  public setOverlayActive(active: boolean): void {
    this.overlayActive = active;
    this.overlayBtn.classList.toggle('active', active);
  }

  public getWitnessBannerText(): string {
    return this.witnessBannerEl.classList.contains('visible') ? (this.witnessBannerEl.textContent ?? '') : '';
  }

  public setTheaterValue(theater: TheaterId): void {
    this.theaterSel.value = theater;
    this.theaterPillEl.textContent =
      theater === 'pharos'
        ? 'Pharos · Year 121 · Ruby Eclipse'
        : theater === 'aureal-gate'
          ? "Aureal Gate · Hal'Ven · Year 170"
          : 'Sector Te · Undated Incident';
    this.overlayBtn.textContent =
      theater === 'pharos' ? 'Vectors (P)' : theater === 'aureal-gate' ? 'Schematic (P)' : 'Pressure (P)';
    this.g5Btn.textContent =
      theater === 'pharos' ? 'G5 Reserve' : theater === 'aureal-gate' ? 'G5 Rescue' : 'G5 Evac';
    this.blosBtn.style.display = theater === 'sector-te' ? '' : 'none';
  }

  public setQualityValue(preset: QualityPresetId): void {
    this.qualitySel.value = preset;
  }

  public setAdaptiveState(enabled: boolean): void {
    this.adaptiveBtn.textContent = `Adaptive: ${enabled ? 'On' : 'Off'}`;
    this.adaptiveBtn.classList.toggle('active', enabled);
  }

  public resetAftermath(): void {
    this.aftermathDismissed = false;
    this.lastObjectiveStatus = 'active';
    this.aftermathEl.classList.remove('open');
  }

  public update(
    sim: SimulationState,
    tel: TelemetrySnapshot,
    aftermath: AftermathSummary,
    cameraMode: CameraModeId,
    paused: boolean,
    marquee: CameraSelectionBox,
    renderStats: {
      fps: number;
      p50Ms: number;
      p95Ms: number;
      draws: number;
      triangles: number;
      vortenbrayStatus: string;
    },
  ): void {
    for (const [m, btn] of this.camBtns.entries()) {
      btn.classList.toggle('active', m === cameraMode);
    }
    this.pauseBtn.classList.toggle('active', paused);
    this.pauseBtn.textContent = paused ? 'Resume' : 'Pause';

    this.selStatusEl.textContent = `${tel.selectedCount} selected`;

    // Compact capital subsystem strip when selected OR critical fracture occurs
    const alertCap =
      sim.vessels.find(
        (v) =>
          v.vesselClass === 'capital' &&
          v.alive &&
          (v.destructionStage === 'fracture' || v.destructionStage === 'localized_rupture'),
      ) ??
      sim.vessels.find((v) => v.vesselClass === 'capital' && v.alive && sim.selectedIds.has(v.id));

    let capStripHtml = '';
    if (alertCap && alertCap.components) {
      const hullPct = Math.round((alertCap.hp / alertCap.maxHp) * 100);
      const subNames: Array<[CapitalComponentId, string]> = [
        ['prow', 'Prow'],
        ['weapons', 'Weap'],
        ['port_engine', 'Port'],
        ['starboard_engine', 'Stbd'],
        ['sensors', 'Sens'],
        ['spine', 'Spine'],
      ];
      const tags = subNames
        .map(([key, label]) => {
          const dead = alertCap.components![key].destroyed;
          return `<span class="cap-sub-tag${dead ? ' dead' : ''}">${label}</span>`;
        })
        .join('');
      capStripHtml = `
        <div class="cap-strip">
          <div class="cap-strip-title"><span>${alertCap.callsign}</span><span>${hullPct}% (${alertCap.destructionStage})</span></div>
          <div class="cap-subs">${tags}</div>
        </div>
      `;
    }

    const aurealPhaseLabel =
      sim.aureal.phase === 'conventional'
        ? 'CONVENTIONAL'
        : sim.aureal.phase === 'weaponization'
          ? 'STARSILK WEAPONIZED'
          : sim.aureal.phase === 'halven_extraction'
            ? "HAL'VEN EXTRACTION"
            : sim.aureal.phase === 'heliocide_collapse'
              ? 'HELIOCIDE COLLAPSE'
              : sim.aureal.siegeWallProgress >= 0.75
                ? 'CONTAINMENT ACHIEVED'
                : 'SIEGE WALL';

    if (sim.theater === 'aureal-gate') {
      if (this.overlayActive) {
        this.witnessBannerEl.textContent = 'STRATEGIC CONTAINMENT SCHEMATIC — ANALYTICAL OVERLAY (NOT PHYSICAL SPACE)';
        this.witnessBannerEl.className = 'hud-witness-banner visible schematic';
      } else {
        this.witnessBannerEl.textContent = sim.aureal.historicalStatusLine;
        this.witnessBannerEl.className = 'hud-witness-banner visible';
      }
    } else {
      this.witnessBannerEl.textContent = '';
      this.witnessBannerEl.className = 'hud-witness-banner';
    }

    const vbPhase = sim.vortenbray.semantic.toUpperCase();
    if (sim.theater === 'aureal-gate') {
      const lossColor = sim.aureal.lostRescueShips > 5 ? '#ff6b57' : '#ffbe5c';
      const sensorPct = Math.round((1 - sim.aureal.sensorDegradation) * 100);
      const sensorColor = sensorPct < 45 ? '#ffbe5c' : '#69d2ff';
      this.objEl.innerHTML = `
        <div class="obj-grid">
          <div class="obj-row"><span>Emergency Rescue</span><span class="obj-val">${sim.aureal.rescuedCount} / ${sim.aureal.rescueTarget}</span></div>
          <div class="obj-row"><span>Rescue Lost</span><span class="obj-val" style="color:${lossColor}">${sim.aureal.lostRescueShips} / ${sim.aureal.maxLostRescueShips}</span></div>
          <div class="obj-row"><span>Active Sim Vessels</span><span class="obj-val">${tel.activeSimulatedVessels}</span></div>
          <div class="obj-row"><span>Phase</span><span class="obj-val">${aurealPhaseLabel}</span></div>
          <div class="obj-row"><span>Sensor Integrity</span><span class="obj-val" style="color:${sensorColor}">${sensorPct}%</span></div>
        </div>
        ${capStripHtml}
        <div class="obj-note">${sim.objective.outcomeNote}</div>
      `;
    } else if (sim.theater === 'pharos') {
      const capLossColor = sim.objective.capitalsLost >= 3 ? '#ff6b57' : '#ffbe5c';
      this.objEl.innerHTML = `
        <div class="obj-grid">
          <div class="obj-row"><span>Node Hardpoints</span><span class="obj-val">${sim.objective.hardpointsSuppressed} / ${sim.objective.hardpointsTarget}</span></div>
          <div class="obj-row"><span>Capitals Lost</span><span class="obj-val" style="color:${capLossColor}">${sim.objective.capitalsLost} / ${sim.objective.maxCapitalsLost}</span></div>
          <div class="obj-row"><span>Active Sim Vessels</span><span class="obj-val">${tel.activeSimulatedVessels}</span></div>
          <div class="obj-row"><span>Zero-G Debris</span><span class="obj-val">${tel.activeDebrisChunks}</span></div>
          <div class="obj-row"><span>Theater Era</span><span class="obj-val">Year 121</span></div>
        </div>
        ${capStripHtml}
        <div class="obj-note">${sim.objective.outcomeNote}</div>
      `;
    } else {
      this.objEl.innerHTML = `
        <div class="obj-grid">
          <div class="obj-row"><span>Evacuation Corridor</span><span class="obj-val">${sim.objective.evacuatedCount} / ${sim.objective.evacTarget}</span></div>
          <div class="obj-row"><span>Transports Lost</span><span class="obj-val" style="color:${sim.objective.lostTransports > 5 ? '#ff6b57' : '#ffbe5c'}">${sim.objective.lostTransports} / ${sim.objective.maxAllowedLost}</span></div>
          <div class="obj-row"><span>Active Sim Vessels</span><span class="obj-val">${tel.activeSimulatedVessels}</span></div>
          <div class="obj-row"><span>Vacuum Deleted / Debris</span><span class="obj-val">${tel.deletedByVacuum} / ${tel.activeDebrisChunks}</span></div>
          <div class="obj-row"><span>Vortenbray State</span><span class="obj-val">${vbPhase}</span></div>
        </div>
        ${capStripHtml}
        <div class="obj-note">${sim.objective.outcomeNote}</div>
      `;
    }

    if (this.diagOpen) {
      const diagTheaterRow =
        sim.theater === 'aureal-gate'
          ? `<span>Hal'Ven / Wall</span><span>${aurealPhaseLabel} · ${Math.round(sim.aureal.siegeWallProgress * 100)}%</span>`
          : sim.theater === 'pharos'
            ? `<span>Forward Node</span><span>Active · Year 121</span>`
            : `<span>Vortenbray</span><span>${renderStats.vortenbrayStatus}</span>`;
      this.diagBodyEl.innerHTML = `
        <span>FPS</span><span>${renderStats.fps.toFixed(1)}</span>
        <span>Frame p50 / p95</span><span>${renderStats.p50Ms} / ${renderStats.p95Ms} ms</span>
        <span>Draw Calls</span><span>${renderStats.draws}</span>
        <span>Triangles</span><span>${renderStats.triangles.toLocaleString()}</span>
        <span>Sim Time</span><span>${sim.simTime.toFixed(1)}s</span>
        <span>Seed</span><span>${sim.seed}</span>
        ${diagTheaterRow}
      `;
    }

    if (marquee.active) {
      const left = Math.min(marquee.x0, marquee.x1);
      const top = Math.min(marquee.y0, marquee.y1);
      const width = Math.abs(marquee.x1 - marquee.x0);
      const height = Math.abs(marquee.y1 - marquee.y0);
      this.marqueeEl.style.display = 'block';
      this.marqueeEl.style.left = `${left}px`;
      this.marqueeEl.style.top = `${top}px`;
      this.marqueeEl.style.width = `${width}px`;
      this.marqueeEl.style.height = `${height}px`;
    } else {
      this.marqueeEl.style.display = 'none';
    }

    if (sim.objective.status !== 'active' && this.lastObjectiveStatus === 'active') {
      this.aftermathDismissed = false;
    }
    this.lastObjectiveStatus = sim.objective.status;

    if (sim.objective.status !== 'active' && !this.aftermathDismissed) {
      this.aftermathEl.classList.add('open');
      const statsHtml =
        aftermath.theater === 'aureal-gate'
          ? `
          <span>Emergency Rescued</span><strong>${aftermath.rescuedVessels}</strong>
          <span>Rescue Lost</span><strong>${sim.aureal.lostRescueShips} / ${sim.aureal.maxLostRescueShips}</strong>
          <span>Surviving Vessels</span><strong>${aftermath.survivingVessels} / ${aftermath.totalInitialVessels}</strong>
          <span>Surviving Capitals</span><strong>${aftermath.survivingCapitals}</strong>
          <span>Conventional Destroyed</span><strong>${aftermath.destroyedConventional}</strong>
          <span>Containment Status</span><strong>${aftermath.containmentAchieved ? 'CONTAINMENT ACHIEVED' : 'IN PROGRESS'}</strong>
          <span>Elapsed Time</span><strong>${aftermath.elapsedSeconds.toFixed(1)}s</strong>
          <span>Historical Era</span><strong>${aftermath.historicalDateLabel}</strong>
        `
          : aftermath.theater === 'pharos'
            ? `
          <span>Hardpoints Suppressed</span><strong>${aftermath.hardpointsSuppressed} / ${aftermath.hardpointsTotal}</strong>
          <span>Capitals Lost</span><strong>${aftermath.capitalsLost}</strong>
          <span>Surviving Vessels</span><strong>${aftermath.survivingVessels} / ${aftermath.totalInitialVessels}</strong>
          <span>Surviving Capitals</span><strong>${aftermath.survivingCapitals}</strong>
          <span>Conventional Destroyed</span><strong>${aftermath.destroyedConventional}</strong>
          <span>Zero-G Debris Sections</span><strong>${tel.activeDebrisChunks}</strong>
          <span>Elapsed Time</span><strong>${aftermath.elapsedSeconds.toFixed(1)}s</strong>
          <span>Historical Era</span><strong>${aftermath.historicalDateLabel}</strong>
        `
            : `
          <span>Evacuated Transports</span><strong>${aftermath.evacuatedTransports}</strong>
          <span>Transports Lost</span><strong>${aftermath.lostTransports}</strong>
          <span>Surviving Vessels</span><strong>${aftermath.survivingVessels} / ${aftermath.totalInitialVessels}</strong>
          <span>Surviving Capitals</span><strong>${aftermath.survivingCapitals}</strong>
          <span>Conventional Destroyed</span><strong>${aftermath.destroyedConventional}</strong>
          <span>Vacuum Deleted</span><strong>${aftermath.deletedByVacuum}</strong>
          <span>Elapsed Time</span><strong>${aftermath.elapsedSeconds.toFixed(1)}s</strong>
          <span>Classification</span><strong>${aftermath.historicalDateLabel}</strong>
        `;
      this.aftermathEl.innerHTML = `
        <div class="aftermath-title ${aftermath.localResult}">
          LOCAL TACTICAL RESULT: ${aftermath.localResult.toUpperCase()}
        </div>
        <div style="font-size:12px;">${aftermath.localReason}</div>
        <div class="aftermath-stats">
          ${statsHtml}
        </div>
        <div class="aftermath-history">${aftermath.historicalBoundaryNote}</div>
        <div class="cmd-row">
          <button class="hud-btn active" id="af-restart">Restart Scenario</button>
          <button class="hud-btn" id="af-observe">Continue Observing</button>
        </div>
      `;
      this.aftermathEl.querySelector('#af-restart')?.addEventListener('click', () => this.cb.onRestart());
      this.aftermathEl.querySelector('#af-observe')?.addEventListener('click', () => {
        this.aftermathDismissed = true;
        this.aftermathEl.classList.remove('open');
      });
    } else if (sim.objective.status === 'active') {
      this.aftermathEl.classList.remove('open');
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
