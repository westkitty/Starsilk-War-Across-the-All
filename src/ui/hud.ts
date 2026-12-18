import type { FrameStats } from '../visual/renderBudget';
import type {
  AftermathSummary,
  AurealPhaseId,
  CapitalComponentId,
  EventBookmark,
  Faction,
  FormationType,
  GameModeId,
  OrderType,
  SimulationState,
  TelemetrySnapshot,
  TheaterId,
  VesselClass,
} from '../sim/types';
import type { CameraModeId, CameraSelectionBox } from '../camera/cameraRig';
import type { QualityPresetId } from '../visual/renderBudget';
import type { InspectionBayPanel } from '../assets/inspectionBay';

export type ToolsTabId = 'sandbox' | 'director' | 'bay' | 'settings';

export interface HudCallbacks {
  onTheaterChange: (theater: TheaterId) => void;
  onModeChange: (mode: GameModeId) => void;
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
  onToggleAudio: () => void;
  onAudioSettings: (opts: { music?: number; sfx?: number; ambience?: number; muted?: boolean }) => void;
  onSpawnSquadron: (vesselClass: VesselClass, faction: Faction, count: number) => void;
  onEnvSeverity: (severity: number) => void;
  onAurealPhase: (phase: AurealPhaseId) => void;
  onToggleDirector: () => void;
  onJumpBookmark: (bookmark: EventBookmark) => void;
  onStartReplay: () => void;
  onStopReplay: () => void;
  onReducedMotion: (enabled: boolean) => void;
  onSensitivity: (mult: number) => void;
  onApplySeed: (seed: number) => void;
  onToggleFullscreen: () => void;
  bayPanel: InspectionBayPanel;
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
  private readonly modeSel: HTMLSelectElement;
  private readonly theaterPillEl: HTMLSpanElement;
  private readonly witnessBannerEl: HTMLDivElement;
  private readonly camBtns = new Map<CameraModeId, HTMLButtonElement>();
  private readonly pauseBtn: HTMLButtonElement;
  private readonly overlayBtn: HTMLButtonElement;
  private readonly audioBtn: HTMLButtonElement;
  private readonly toolsBtn: HTMLButtonElement;
  private readonly drawerEl: HTMLDivElement;
  private readonly tabBtns = new Map<ToolsTabId, HTMLButtonElement>();
  private readonly tabPanels = new Map<ToolsTabId, HTMLDivElement>();
  private readonly qualitySel: HTMLSelectElement;
  private g5Btn!: HTMLButtonElement;
  private blosBtn!: HTMLButtonElement;

  private sandboxSwitchBtn!: HTMLButtonElement;
  private sevRange!: HTMLInputElement;
  private sevValEl!: HTMLSpanElement;
  private directorBtn!: HTMLButtonElement;
  private directorStatusEl!: HTMLSpanElement;
  private replayStatusEl!: HTMLSpanElement;
  private bookmarkListEl!: HTMLDivElement;
  private lastBookmarkHash = '';
  private audioEnableBtn!: HTMLButtonElement;
  private audioMuteBtn!: HTMLButtonElement;
  private reducedMotionChk!: HTMLInputElement;
  private sensRange!: HTMLInputElement;
  private sensValEl!: HTMLSpanElement;
  private seedInput!: HTMLInputElement;

  private hudHidden = false;
  private overlayActive = false;
  private toolsOpen = false;
  private activeTab: ToolsTabId = 'sandbox';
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

    // Non-overlapping flex column stack holding topbar + objective + optional help/tools drawer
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
    devPill.textContent = 'v1.0.1 RELEASE';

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

    this.modeSel = document.createElement('select');
    this.modeSel.className = 'hud-select';
    this.modeSel.setAttribute('aria-label', 'Game mode');
    for (const [val, label] of [
      ['historical', 'Historical Reconstruction'],
      ['tactical', 'Tactical Simulation'],
      ['sandbox', 'War Sandbox'],
      ['observatory', 'Cinematic Observatory'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      this.modeSel.appendChild(opt);
    }
    this.modeSel.onchange = () => cb.onModeChange(this.modeSel.value as GameModeId);

    this.theaterPillEl = document.createElement('span');
    this.theaterPillEl.className = 'theater-pill';
    this.theaterPillEl.textContent = 'Sector Te · Undated Incident';

    leftStrip.append(brandSpan, devPill, this.theaterSel, this.modeSel, this.theaterPillEl);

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

    this.audioBtn = document.createElement('button');
    this.audioBtn.className = 'hud-btn';
    this.audioBtn.textContent = 'Audio: Off';
    this.audioBtn.setAttribute('aria-label', 'Toggle procedural audio');
    this.audioBtn.setAttribute('aria-pressed', 'false');
    this.audioBtn.onclick = () => cb.onToggleAudio();
    rightStrip.appendChild(this.audioBtn);

    this.toolsBtn = document.createElement('button');
    this.toolsBtn.className = 'hud-btn';
    this.toolsBtn.textContent = 'Tools';
    this.toolsBtn.setAttribute('aria-label', 'Open Sandbox, Director, 65-Model Bay, and Audio/A11y drawer');
    this.toolsBtn.setAttribute('aria-expanded', 'false');
    this.toolsBtn.onclick = () => {
      this.setToolsOpen(!this.toolsOpen);
    };
    rightStrip.appendChild(this.toolsBtn);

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

    // Restrained Tabbed Tools Drawer (Sandbox, Director & Replay, 65-Model Bay, Audio & A11y)
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'hud-tools-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Campaign tools and settings drawer');
    this.buildToolsDrawer();
    topStack.appendChild(this.drawerEl);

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
        <span class="help-key">P / H / F / C</span><span>Overlay / Hide HUD / Focus / Auto-Director</span>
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

  public getLayoutRects(): {
    topbarBottom: number;
    objectiveTop: number;
    drawerOpen: boolean;
    drawerWidth: number;
    drawerRight: number;
  } {
    const dr = this.drawerEl.getBoundingClientRect();
    return {
      topbarBottom: this.topbarEl.getBoundingClientRect().bottom,
      objectiveTop: this.objEl.getBoundingClientRect().top,
      drawerOpen: this.toolsOpen,
      drawerWidth: Math.round(dr.width),
      drawerRight: Math.round(dr.right),
    };
  }

  private buildToolsDrawer(): void {
    const tabBar = document.createElement('div');
    tabBar.className = 'tools-tabs';
    tabBar.setAttribute('role', 'tablist');

    const tabs: Array<{ id: ToolsTabId; label: string }> = [
      { id: 'sandbox', label: 'Sandbox' },
      { id: 'director', label: 'Director & Replay' },
      { id: 'bay', label: '65-Model Bay' },
      { id: 'settings', label: 'Audio & A11y' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', t.id === this.activeTab ? 'true' : 'false');
      btn.textContent = t.label;
      btn.onclick = () => this.selectToolsTab(t.id);
      this.tabBtns.set(t.id, btn);
      tabBar.appendChild(btn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hud-btn tools-close';
    closeBtn.textContent = 'Close';
    closeBtn.onclick = () => this.setToolsOpen(false);
    tabBar.appendChild(closeBtn);
    this.drawerEl.appendChild(tabBar);

    const body = document.createElement('div');
    body.className = 'tools-body';

    // 1. Sandbox Tab
    const sbPanel = document.createElement('div');
    sbPanel.setAttribute('role', 'tabpanel');
    const sbBanner = document.createElement('div');
    sbBanner.className = 'tools-section-banner';
    sbBanner.textContent = 'NON-CANONICAL WAR SANDBOX — DOES NOT ALTER HISTORICAL CANON';

    this.sandboxSwitchBtn = document.createElement('button');
    this.sandboxSwitchBtn.className = 'hud-btn active';
    this.sandboxSwitchBtn.textContent = 'Switch to War Sandbox Mode';
    this.sandboxSwitchBtn.onclick = () => this.cb.onModeChange('sandbox');

    const spawnRow = document.createElement('div');
    spawnRow.className = 'tools-row';
    const classSel = document.createElement('select');
    classSel.className = 'hud-select';
    classSel.setAttribute('aria-label', 'Sandbox spawn vessel class');
    for (const [val, lbl] of [
      ['interceptor', 'Interceptor'],
      ['line', 'Line Frigate'],
      ['capital', 'Capital Cruiser'],
      ['evac_liner', 'Evac Liner'],
      ['freighter', 'Freighter'],
      ['drakken_skirmisher', 'Drakken Element'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      classSel.appendChild(opt);
    }
    const facSel = document.createElement('select');
    facSel.className = 'hud-select';
    facSel.setAttribute('aria-label', 'Sandbox spawn faction');
    for (const [val, lbl] of [
      ['administration', 'Administration'],
      ['civilian', 'Civilian'],
      ['drakken', 'Drakken'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      facSel.appendChild(opt);
    }
    const cntSel = document.createElement('select');
    cntSel.className = 'hud-select';
    cntSel.setAttribute('aria-label', 'Sandbox spawn count');
    for (const n of ['4', '8', '12']) {
      const opt = document.createElement('option');
      opt.value = n;
      opt.textContent = `${n} ships`;
      cntSel.appendChild(opt);
    }
    const spawnBtn = document.createElement('button');
    spawnBtn.className = 'hud-btn active';
    spawnBtn.textContent = 'Spawn Squadron';
    spawnBtn.onclick = () =>
      this.cb.onSpawnSquadron(
        classSel.value as VesselClass,
        facSel.value as Faction,
        Number(cntSel.value),
      );
    spawnRow.append(classSel, facSel, cntSel, spawnBtn);

    const sevRow = document.createElement('div');
    sevRow.className = 'slider-row';
    const sevLbl = document.createElement('span');
    sevLbl.textContent = 'Env Severity';
    this.sevRange = document.createElement('input');
    this.sevRange.type = 'range';
    this.sevRange.min = '0.25';
    this.sevRange.max = '2.0';
    this.sevRange.step = '0.05';
    this.sevRange.value = '1.0';
    this.sevRange.setAttribute('aria-label', 'Environmental severity multiplier');
    this.sevValEl = document.createElement('span');
    this.sevValEl.textContent = '1.00x';
    this.sevRange.oninput = () => {
      const v = Number(this.sevRange.value);
      this.sevValEl.textContent = `${v.toFixed(2)}x`;
      this.cb.onEnvSeverity(v);
    };
    sevRow.append(sevLbl, this.sevRange, this.sevValEl);

    const spdRow = document.createElement('div');
    spdRow.className = 'tools-row';
    const spdLbl = document.createElement('span');
    spdLbl.className = 'cmd-label';
    spdLbl.textContent = 'Time:';
    spdRow.appendChild(spdLbl);
    for (const mult of [0.25, 0.5, 1, 2, 4]) {
      const b = document.createElement('button');
      b.className = 'hud-btn';
      b.textContent = `${mult}x`;
      b.onclick = () => this.cb.onSpeed(mult);
      spdRow.appendChild(b);
    }

    const trigRow = document.createElement('div');
    trigRow.className = 'tools-row';
    const fracB = document.createElement('button');
    fracB.className = 'hud-btn';
    fracB.textContent = 'Fracture Capital';
    fracB.onclick = () => this.cb.onTestCapitalFracture();
    const blosB = document.createElement('button');
    blosB.className = 'hud-btn';
    blosB.textContent = 'Vacuum Blossom';
    blosB.onclick = () => this.cb.onTestVacuumBlossom();
    trigRow.append(fracB, blosB);
    for (const [ph, lbl] of [
      ['weaponization', 'Aureal: Weaponize'],
      ['halven_extraction', "Hal'Ven Extract"],
      ['heliocide_collapse', 'Collapse'],
      ['siege_wall', 'Siege Wall'],
    ] as const) {
      const b = document.createElement('button');
      b.className = 'hud-btn';
      b.textContent = lbl;
      b.onclick = () => this.cb.onAurealPhase(ph);
      trigRow.appendChild(b);
    }

    sbPanel.append(sbBanner, this.sandboxSwitchBtn, spawnRow, sevRow, spdRow, trigRow);
    sbPanel.style.display = 'flex';
    sbPanel.style.flexDirection = 'column';
    sbPanel.style.gap = '8px';

    // 2. Director & Replay Tab
    const dirPanel = document.createElement('div');
    dirPanel.setAttribute('role', 'tabpanel');
    dirPanel.style.display = 'none';
    dirPanel.style.flexDirection = 'column';
    dirPanel.style.gap = '8px';

    const dirTop = document.createElement('div');
    dirTop.className = 'tools-row';
    this.directorBtn = document.createElement('button');
    this.directorBtn.className = 'hud-btn';
    this.directorBtn.textContent = 'Auto-Director (C): Off';
    this.directorBtn.onclick = () => this.cb.onToggleDirector();
    const retCmd = document.createElement('button');
    retCmd.className = 'hud-btn';
    retCmd.textContent = 'Return to Command [2]';
    retCmd.onclick = () => this.cb.onCameraMode('command');
    const photoBtn = document.createElement('button');
    photoBtn.className = 'hud-btn';
    photoBtn.textContent = 'Photo Mode (H)';
    photoBtn.onclick = () => this.setHudHidden(true);
    this.directorStatusEl = document.createElement('span');
    this.directorStatusEl.style.color = '#8ea7c2';
    this.directorStatusEl.textContent = 'Manual control';
    dirTop.append(this.directorBtn, retCmd, photoBtn, this.directorStatusEl);

    const repRow = document.createElement('div');
    repRow.className = 'tools-row';
    const repStart = document.createElement('button');
    repStart.className = 'hud-btn active';
    repStart.textContent = 'Replay Current Run';
    repStart.onclick = () => this.cb.onStartReplay();
    const repStop = document.createElement('button');
    repStop.className = 'hud-btn';
    repStop.textContent = 'Stop Replay';
    repStop.onclick = () => this.cb.onStopReplay();
    this.replayStatusEl = document.createElement('span');
    this.replayStatusEl.style.color = '#69d2ff';
    this.replayStatusEl.textContent = 'Recording live run';
    repRow.append(repStart, repStop, this.replayStatusEl);

    const bmTitle = document.createElement('div');
    bmTitle.className = 'cmd-label';
    bmTitle.textContent = 'Live Event Bookmarks (click to frame camera cleanly):';
    this.bookmarkListEl = document.createElement('div');
    this.bookmarkListEl.className = 'bookmark-list';

    const observationLab = document.createElement('a');
    observationLab.href = './forgelab.html';
    observationLab.target = '_blank';
    observationLab.rel = 'noopener';
    observationLab.className = 'hud-forge-link';
    observationLab.textContent = 'Forge Observation Lab ↗';
    observationLab.title = 'Opens a noncanonical asset workshop in a new tab';
    dirPanel.append(dirTop, repRow, bmTitle, this.bookmarkListEl, observationLab);

    // 3. 65-Model Inspection Bay Tab
    const bayPanel = document.createElement('div');
    bayPanel.setAttribute('role', 'tabpanel');
    bayPanel.style.display = 'none';
    bayPanel.appendChild(this.cb.bayPanel.el);

    // 4. Audio & Accessibility Tab
    const setPanel = document.createElement('div');
    setPanel.setAttribute('role', 'tabpanel');
    setPanel.style.display = 'none';
    setPanel.style.flexDirection = 'column';
    setPanel.style.gap = '7px';

    const audioNotice = document.createElement('div');
    audioNotice.className = 'bay-banner';
    audioNotice.textContent =
      'Procedural Web Audio · Opt-in only. Vacuum cues are stylized orbital sensor sonification.';

    const audBtns = document.createElement('div');
    audBtns.className = 'tools-row';
    this.audioEnableBtn = document.createElement('button');
    this.audioEnableBtn.className = 'hud-btn';
    this.audioEnableBtn.textContent = 'Enable Audio';
    this.audioEnableBtn.onclick = () => this.cb.onToggleAudio();
    this.audioMuteBtn = document.createElement('button');
    this.audioMuteBtn.className = 'hud-btn';
    this.audioMuteBtn.textContent = 'Mute: Off';
    let localMuted = false;
    this.audioMuteBtn.onclick = () => {
      localMuted = !localMuted;
      this.audioMuteBtn.classList.toggle('active', localMuted);
      this.audioMuteBtn.textContent = `Mute: ${localMuted ? 'On' : 'Off'}`;
      this.cb.onAudioSettings({ muted: localMuted });
    };
    audBtns.append(this.audioEnableBtn, this.audioMuteBtn);

    const makeVolSlider = (label: string, initial: number, key: 'music' | 'sfx' | 'ambience') => {
      const row = document.createElement('div');
      row.className = 'slider-row';
      const l = document.createElement('span');
      l.textContent = label;
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = '0';
      inp.max = '1';
      inp.step = '0.05';
      inp.value = String(initial);
      inp.setAttribute('aria-label', `${label} volume`);
      const v = document.createElement('span');
      v.textContent = `${Math.round(initial * 100)}%`;
      inp.oninput = () => {
        const val = Number(inp.value);
        v.textContent = `${Math.round(val * 100)}%`;
        this.cb.onAudioSettings({ [key]: val });
      };
      row.append(l, inp, v);
      return row;
    };

    const redLbl = document.createElement('label');
    redLbl.className = 'hud-check-label';
    this.reducedMotionChk = document.createElement('input');
    this.reducedMotionChk.type = 'checkbox';
    this.reducedMotionChk.checked =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.reducedMotionChk.onchange = () => this.cb.onReducedMotion(this.reducedMotionChk.checked);
    redLbl.append(this.reducedMotionChk, document.createTextNode(' Reduced Motion (disable camera shake & transition sweeps)'));

    const sensRow = document.createElement('div');
    sensRow.className = 'slider-row';
    const sensLbl = document.createElement('span');
    sensLbl.textContent = 'Cam Sensitivity';
    this.sensRange = document.createElement('input');
    this.sensRange.type = 'range';
    this.sensRange.min = '0.4';
    this.sensRange.max = '2.0';
    this.sensRange.step = '0.1';
    this.sensRange.value = '1.0';
    this.sensRange.setAttribute('aria-label', 'Camera sensitivity');
    this.sensValEl = document.createElement('span');
    this.sensValEl.textContent = '1.0x';
    this.sensRange.oninput = () => {
      const val = Number(this.sensRange.value);
      this.sensValEl.textContent = `${val.toFixed(1)}x`;
      this.cb.onSensitivity(val);
    };
    sensRow.append(sensLbl, this.sensRange, this.sensValEl);

    const seedRow = document.createElement('div');
    seedRow.className = 'tools-row';
    const seedLbl = document.createElement('span');
    seedLbl.textContent = 'Seed:';
    this.seedInput = document.createElement('input');
    this.seedInput.type = 'number';
    this.seedInput.className = 'hud-input';
    this.seedInput.value = '20261209';
    this.seedInput.setAttribute('aria-label', 'Deterministic scenario seed');
    const applySeedBtn = document.createElement('button');
    applySeedBtn.className = 'hud-btn';
    applySeedBtn.textContent = 'Apply Seed';
    applySeedBtn.onclick = () => {
      const s = Number(this.seedInput.value) || 20261209;
      this.cb.onApplySeed(Math.floor(s));
    };
    const fsBtn = document.createElement('button');
    fsBtn.className = 'hud-btn';
    fsBtn.textContent = 'Fullscreen';
    fsBtn.onclick = () => this.cb.onToggleFullscreen();
    seedRow.append(seedLbl, this.seedInput, applySeedBtn, fsBtn);

    setPanel.append(
      audioNotice,
      audBtns,
      makeVolSlider('Music Volume', 0.48, 'music'),
      makeVolSlider('SFX Volume', 0.68, 'sfx'),
      makeVolSlider('Ambience Volume', 0.45, 'ambience'),
      redLbl,
      sensRow,
      seedRow,
    );

    this.tabPanels.set('sandbox', sbPanel);
    this.tabPanels.set('director', dirPanel);
    this.tabPanels.set('bay', bayPanel);
    this.tabPanels.set('settings', setPanel);
    body.append(sbPanel, dirPanel, bayPanel, setPanel);
    this.drawerEl.appendChild(body);
    this.selectToolsTab('sandbox');
  }

  public setToolsOpen(open: boolean): void {
    this.toolsOpen = open;
    this.drawerEl.classList.toggle('open', open);
    this.toolsBtn.classList.toggle('active', open);
    this.toolsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  public selectToolsTab(tab: ToolsTabId): void {
    this.activeTab = tab;
    for (const [id, btn] of this.tabBtns.entries()) {
      const sel = id === tab;
      btn.classList.toggle('active', sel);
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    }
    for (const [id, panel] of this.tabPanels.entries()) {
      panel.style.display = id === tab ? 'flex' : 'none';
      if (id === 'bay' && id === tab) panel.style.display = 'block';
    }
  }

  public openToolsTab(tab: ToolsTabId): void {
    this.selectToolsTab(tab);
    this.setToolsOpen(true);
  }

  public isToolsOpen(): boolean {
    return this.toolsOpen;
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

  public setModeValue(mode: GameModeId): void {
    this.modeSel.value = mode;
    this.sandboxSwitchBtn.style.display = mode === 'sandbox' ? 'none' : '';
  }

  public syncSettingsValues(opts: {
    audioEnabled: boolean;
    reducedMotion: boolean;
    sensitivity: number;
    envSeverity: number;
    seed: number;
  }): void {
    this.audioBtn.textContent = opts.audioEnabled ? 'Audio: On' : 'Audio: Off';
    this.audioBtn.classList.toggle('active', opts.audioEnabled);
    this.audioBtn.setAttribute('aria-pressed', opts.audioEnabled ? 'true' : 'false');
    this.audioEnableBtn.textContent = opts.audioEnabled ? 'Disable Audio' : 'Enable Audio';
    this.audioEnableBtn.classList.toggle('active', opts.audioEnabled);
    this.reducedMotionChk.checked = opts.reducedMotion;
    this.sensRange.value = String(opts.sensitivity);
    this.sensValEl.textContent = `${opts.sensitivity.toFixed(1)}x`;
    this.sevRange.value = String(opts.envSeverity);
    this.sevValEl.textContent = `${opts.envSeverity.toFixed(2)}x`;
    this.seedInput.value = String(opts.seed);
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
      frames: FrameStats | null;
      draws: number;
      triangles: number;
      vortenbrayStatus: string;
      directorEnabled?: boolean;
      directorLabel?: string;
      replayPlaying?: boolean;
      replayStep?: number;
      replayEndStep?: number;
      replayCmds?: number;
    },
  ): void {
    if (this.modeSel.value !== sim.mode) {
      this.setModeValue(sim.mode);
    }
    this.directorBtn.textContent = `Auto-Director (C): ${renderStats.directorEnabled ? 'On' : 'Off'}`;
    this.directorBtn.classList.toggle('active', Boolean(renderStats.directorEnabled));
    this.directorStatusEl.textContent = renderStats.directorLabel ?? 'Manual control';
    this.replayStatusEl.textContent = renderStats.replayPlaying
      ? `Replaying ${renderStats.replayStep ?? 0} / ${renderStats.replayEndStep ?? 0}`
      : `Recording (${renderStats.replayCmds ?? sim.replayCommands.length} cmds)`;

    const newestId = sim.bookmarks[sim.bookmarks.length - 1]?.id ?? 0;
    const bmHash = `${sim.bookmarks.length}:${newestId}`;
    if (bmHash !== this.lastBookmarkHash) {
      this.lastBookmarkHash = bmHash;
      this.bookmarkListEl.innerHTML = '';
      for (const bm of [...sim.bookmarks].reverse().slice(0, 14)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bookmark-item';
        btn.innerHTML = `<span>${bm.label}</span><span style="color:#69d2ff;">t=${bm.time.toFixed(1)}s</span>`;
        btn.onclick = () => this.cb.onJumpBookmark(bm);
        this.bookmarkListEl.appendChild(btn);
      }
    }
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
        <span>Frames / second</span><span>${renderStats.frames?.fps.toFixed(1) ?? 'Measuring'}</span>
        <span>Frame p50 / p95</span><span>${renderStats.frames ? `${renderStats.frames.p50Ms} / ${renderStats.frames.p95Ms} ms` : '—'}</span>
        <span>Stalls (≥50 ms)</span><span>${renderStats.frames?.stalls ?? '—'}</span>
        <span>Estimated missed 60 Hz frames</span><span>${renderStats.frames?.estimatedDroppedFrames ?? '—'}</span>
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
      const modeBadgeHtml = aftermath.isNonCanonical
        ? `<div style="color:#ffbe5c;font-size:10.5px;font-weight:700;margin-bottom:4px;">${aftermath.modeLabel}</div>`
        : '';
      this.aftermathEl.innerHTML = `
        <div class="aftermath-title ${aftermath.localResult}">
          LOCAL TACTICAL RESULT: ${aftermath.localResult.toUpperCase()}
        </div>
        ${modeBadgeHtml}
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
