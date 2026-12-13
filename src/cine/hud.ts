/** One graded comparison row (see src/cine/challenge.ts). */
export interface HudChallengeLine {
  label: string;
  verdict: 'better' | 'tied' | 'worse';
  youText: string;
  barText: string;
}

export interface HudState {
  mode: 'film' | 'review';
  sourceTitle: string;
  sourceTicks: string;
  replayStep: number;
  replayEndStep: number;
  replayPlaying: boolean;
  recording: boolean;
  recordSeconds: number;
  recordMaxSeconds: number;
  shotCount: number;
  pathCount: number;
  paths: Array<{ name: string; kind: string; duration: number; captured: number; total: number; isLast: boolean }>;
  compositionOn: boolean;
  reducedMotion: boolean;
  discreteMode: boolean;
  stableCamera: boolean;
  sensitivity: number;
  lastShotName: string;
  visibleNow: number;
  missedNow: string[];
  status: string;
  fps: number;
  p95Ms: number;
  frameTarget: number;
  /** Graded challenge rows for the take currently on the card; null when none. */
  challenge: HudChallengeLine[] | null;
  coverage: null | {
    visibleEventCount: number;
    eventCount: number;
    visibleFraction: number;
    meanFraming: number;
    p95Jerk: number;
    occlusionFraction: number;
    longestDarkGapSeconds: number;
    biggestJumpMetres: number;
  };
  events: Array<{
    id: number;
    label: string;
    time: number;
    step: number;
    captured: boolean;
    bestScore: number;
    intended: boolean;
  }>;
}

export interface CineUiCallbacks {
  onRecordToggle: () => void;
  onReplay: () => void;
  onRestart: () => void;
  onPause: () => void;
  onReviewExit: () => void;
  onReviewSeek: (t: number) => void;
  onToggleComposition: () => void;
  onFocus: () => void;
  onNextShot: () => void;
  onPrevShot: () => void;
  onDiscreteMode: () => void;
  onPlaceHere: (index: number) => void;
  onSensitivity: (value: number) => void;
  onToggleReducedMotion: () => void;
  onToggleStableCamera: () => void;
  onExportManifest: () => void;
  onAttemptVideoExport: () => void;
  onExportEvidence: () => void;
  onSyntheticPerf: () => void;
  onAccessibility: () => void;
  onMoveStart: (dir: 'forward' | 'back' | 'left' | 'right' | 'up' | 'down') => void;
  onMoveEnd: (dir: 'forward' | 'back' | 'left' | 'right' | 'up' | 'down') => void;
  onLook: (dx: number, dy: number) => void;
  onZoom: (delta: number) => void;
}

/**
 * Minimal filming HUD: a compact top strip (source ticker, REC, coverage), a
 * right instrument column (event coverage ledger + shot list), a touch control
 * pad, large targets throughout, and no fictional camera vessel in the scene.
 */
export class CineHud {
  private readonly root: HTMLDivElement;
  private readonly tickerMain: HTMLSpanElement;
  private readonly tickerSub: HTMLSpanElement;
  private readonly tickerRight: HTMLSpanElement;
  private readonly recBtn: HTMLButtonElement;
  private readonly recDot: HTMLSpanElement;
  private readonly recTime: HTMLSpanElement;
  private readonly bar: HTMLSpanElement;
  private readonly barFill: HTMLSpanElement;
  private readonly cov: HTMLSpanElement;
  private readonly challengeEl: HTMLDivElement;
  private readonly visNow: HTMLSpanElement;
  private readonly perfEl: HTMLSpanElement;
  private readonly statusEl: HTMLDivElement;
  private readonly reviewBadge: HTMLDivElement;
  private readonly reviewPanel: HTMLDivElement;
  private readonly reviewSlider: HTMLInputElement;
  private readonly reviewTime: HTMLSpanElement;
  private readonly coverageBtn: HTMLButtonElement;
  private readonly stableBtn: HTMLButtonElement;
  private readonly reducedBtn: HTMLButtonElement;
  private readonly eventListEl: HTMLDivElement;
  private readonly shotListEl: HTMLDivElement;
  private readonly sensRange: HTMLInputElement;
  private readonly discretePanel: HTMLDivElement;
  private readonly guides: HTMLDivElement;
  private readonly focusReticle: HTMLDivElement;
  private readonly touchPad: HTMLDivElement;
  private readonly helpEl: HTMLDivElement;
  private readonly a11yEl: HTMLDivElement;
  private readonly a11yBtn: HTMLButtonElement;
  private lastEventHash = '';
  private shotSelection: ((t: number) => void) | null = null;

  constructor(parent: HTMLElement, private readonly cb: CineUiCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'cine-root';

    // ---- Framing guides + focus reticle -------------------------------------
    this.guides = document.createElement('div');
    this.guides.className = 'cine-guides';
    this.guides.innerHTML = `
      <div class="cine-guide-third v1"></div>
      <div class="cine-guide-third v2"></div>
      <div class="cine-guide-third h1"></div>
      <div class="cine-guide-third h2"></div>
      <div class="cine-guide-safe"></div>
      <div class="cine-guide-label">SAFE · 90% · RULE OF THIRDS</div>`;
    this.focusReticle = document.createElement('div');
    this.focusReticle.className = 'cine-focus-reticle';
    this.focusReticle.innerHTML = '<div class="cine-focus-bracket"></div><span>F</span>';
    this.root.append(this.guides, this.focusReticle);

    // ---- Top strip ----------------------------------------------------------
    const top = document.createElement('div');
    top.className = 'cine-top';
    const ticker = document.createElement('div');
    ticker.className = 'cine-ticker';
    const brand = document.createElement('span');
    brand.className = 'cine-brand';
    brand.textContent = 'STRINGENCY';
    const brandSub = document.createElement('span');
    brandSub.className = 'cine-brand-sub';
    brandSub.textContent = 'cinematography · the impossible one-take';
    this.tickerMain = document.createElement('span');
    this.tickerMain.className = 'cine-ticker-main';
    this.tickerMain.textContent = 'Loading source replay…';
    this.tickerSub = document.createElement('span');
    this.tickerSub.className = 'cine-ticker-sub';
    this.tickerSub.textContent = '';
    ticker.append(brand, brandSub, this.tickerMain, this.tickerSub);

    this.tickerRight = document.createElement('span');
    this.tickerRight.className = 'cine-ticker-right';
    this.tickerRight.textContent = '—';

    const actions = document.createElement('div');
    actions.className = 'cine-actions';

    this.recBtn = button('● REC', 'cine-btn cine-btn-rec', () => this.cb.onRecordToggle());
    this.recBtn.title = 'Start / stop recording a camera performance (R)';
    this.recDot = span('cine-rec-dot');
    this.recTime = span('cine-rec-time', '00.0s');
    const recWrap = document.createElement('div');
    recWrap.className = 'cine-rec-wrap';
    recWrap.append(this.recDot, this.recTime);
    this.recBtn.append(recWrap);
    const replayBtn = button('▶ Replay', 'cine-btn', () => this.cb.onReplay());
    replayBtn.title = 'Review the last recorded one-take (V)';
    const restartBtn = button('⟲ Restart', 'cine-btn', () => this.cb.onRestart());
    restartBtn.title = 'Restart the source replay from step 0 (X)';
    const pauseBtn = button('❚❚ Pause', 'cine-btn', () => this.cb.onPause());
    pauseBtn.title = 'Pause / resume the source replay clock (Space)';
    const exportManifestBtn = button('⤓ Shot path', 'cine-btn', () => this.cb.onExportManifest());
    exportManifestBtn.title = 'Export the recorded camera performance as an editable JSON shot-path manifest';

    this.coverageBtn = button('Composition', 'cine-btn toggled', () => this.cb.onToggleComposition());
    this.coverageBtn.title = 'Toggle framing guides and coverage measurement overlay (G)';
    this.stableBtn = button('Stable cam', 'cine-btn toggled', () => this.cb.onToggleStableCamera());
    this.stableBtn.title = 'Stabilised look: replaces free look with smoothed damping (K)';
    this.reducedBtn = button('Reduced motion', 'cine-btn toggled', () => this.cb.onToggleReducedMotion());
    this.reducedBtn.title = 'Reduced camera motion: slower translation and rotation (M)';

    actions.append(this.recBtn, replayBtn, restartBtn, pauseBtn, this.coverageBtn, this.stableBtn, this.reducedBtn, exportManifestBtn);
    top.append(ticker, this.tickerRight, actions);

    // ---- Right column: coverage ledger + shot list -------------------------
    const right = document.createElement('div');
    right.className = 'cine-right';
    const covCard = document.createElement('div');
    covCard.className = 'cine-card';
    const covHead = document.createElement('div');
    covHead.className = 'cine-card-head';
    covHead.innerHTML = '<span>Coverage · scene-data heuristics</span>';
    const covBody = document.createElement('div');
    covBody.className = 'cine-card-body';
    this.cov = span('cine-cov', 'No performance recorded yet.');
    this.visNow = span('cine-visnow', '');
    this.perfEl = span('cine-perf', 'Frame time: measuring…');
    // Challenge verdict: a real comparison against the shipped paths, produced by
    // src/cine/challenge.ts. Hidden until a take has been graded.
    this.challengeEl = document.createElement('div');
    this.challengeEl.className = 'cine-challenge';
    this.challengeEl.setAttribute('role', 'status');
    covBody.append(this.cov, this.visNow, this.challengeEl, this.perfEl);
    covCard.append(covHead, covBody);

    const evCard = document.createElement('div');
    evCard.className = 'cine-card cine-card-grow';
    const evHead = document.createElement('div');
    evHead.className = 'cine-card-head';
    evHead.innerHTML = '<span>Source events · capture ledger</span>';
    this.eventListEl = document.createElement('div');
    this.eventListEl.className = 'cine-event-list';
    evCard.append(evHead, this.eventListEl);

    const shotCard = document.createElement('div');
    shotCard.className = 'cine-card';
    const shotHead = document.createElement('div');
    shotHead.className = 'cine-card-head';
    shotHead.innerHTML = '<span>Performances</span>';
    this.shotListEl = document.createElement('div');
    this.shotListEl.className = 'cine-shot-list';
    shotCard.append(shotHead, this.shotListEl);

    right.append(covCard, evCard, shotCard);
    this.root.appendChild(right);

    // ---- Recording bar + status ---------------------------------------------
    const bottom = document.createElement('div');
    bottom.className = 'cine-bottom';
    this.bar = span('cine-bar');
    this.barFill = span('cine-bar-fill');
    this.bar.appendChild(this.barFill);
    this.statusEl = document.createElement('div');
    this.statusEl.className = 'cine-status';
    this.statusEl.textContent = 'Fly the source replay. Press REC, perform one continuous take, then review.';
    const hints = document.createElement('div');
    hints.className = 'cine-hints';
    hints.innerHTML =
      '<b>WASD / arrows</b> translate · <b>Q/E</b> up-down · <b>drag</b> look · <b>wheel</b> focal length · <b>[ ]</b> focus · <b>Shift</b> focus nearest event · <b>R</b> record · <b>V</b> review · <b>G</b> guides · <b>L</b> shot list · <b>M</b> reduced motion · <b>K</b> stable cam · <b>Tab</b> discrete placement · <b>H</b> help';
    bottom.append(this.bar, this.statusEl, hints);
    this.root.appendChild(bottom);

    // ---- Review overlay ------------------------------------------------------
    this.reviewBadge = document.createElement('div');
    this.reviewBadge.className = 'cine-review-badge';
    this.reviewBadge.textContent = 'REVIEW · interpolated recorded transforms · source replay locked';
    this.reviewPanel = document.createElement('div');
    this.reviewPanel.className = 'cine-review';
    const rpLeft = document.createElement('button');
    rpLeft.className = 'cine-btn cine-btn-large';
    rpLeft.textContent = '⏮ Take start';
    rpLeft.onclick = () => this.cb.onReviewSeek(0);
    this.reviewSlider = document.createElement('input');
    this.reviewSlider.type = 'range';
    this.reviewSlider.min = '0';
    this.reviewSlider.max = '60';
    this.reviewSlider.step = '0.02';
    this.reviewSlider.className = 'cine-slider cine-review-slider';
    this.reviewSlider.setAttribute('aria-label', 'Review scrub position in seconds');
    this.reviewSlider.oninput = () => this.cb.onReviewSeek(Number(this.reviewSlider.value));
    this.reviewTime = span('cine-review-time', '0.0s / 0.0s');
    const rpRight = document.createElement('button');
    rpRight.className = 'cine-btn cine-btn-large';
    rpRight.textContent = '⏭ Take end';
    rpRight.onclick = () => this.cb.onReviewSeek(Number(this.reviewSlider.max));
    const rpExit = button('Exit review (V)', 'cine-btn', () => this.cb.onReviewExit());
    this.reviewPanel.append(rpLeft, this.reviewSlider, this.reviewTime, rpRight, rpExit);
    this.root.append(this.reviewBadge, this.reviewPanel);

    // ---- Discrete placement panel -------------------------------------------
    this.discretePanel = document.createElement('div');
    this.discretePanel.className = 'cine-discrete';
    this.root.appendChild(this.discretePanel);

    // ---- Touch pad -----------------------------------------------------------
    this.touchPad = document.createElement('div');
    this.touchPad.className = 'cine-touchpad';
    const mk = (label: string, dir: 'forward' | 'back' | 'left' | 'right' | 'up' | 'down', cls: string) => {
      const b = document.createElement('button');
      b.className = `cine-touch ${cls}`;
      b.textContent = label;
      b.setAttribute('aria-label', `Move camera ${dir}`);
      const start = (e: Event) => {
        e.preventDefault();
        this.cb.onMoveStart(dir);
      };
      const end = () => this.cb.onMoveEnd(dir);
      b.addEventListener('pointerdown', start);
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      b.addEventListener('pointerleave', end);
      return b;
    };
    this.touchPad.append(
      mk('⤒', 'up', 'up'),
      mk('↑', 'forward', 'fwd'),
      mk('↓', 'back', 'back'),
      mk('←', 'left', 'left'),
      mk('→', 'right', 'right'),
      mk('⤓', 'down', 'down'),
      button('F', 'cine-touch focus', () => this.cb.onFocus()),
      button('±', 'cine-touch look', () => this.cb.onLook(0, 0)),
    );
    const zoomRow = document.createElement('div');
    zoomRow.className = 'cine-zoom-row';
    zoomRow.append(
      button('＋ focal', 'cine-btn', () => this.cb.onZoom(-1)),
      button('－ focal', 'cine-btn', () => this.cb.onZoom(1)),
    );
    const touchWrap = document.createElement('div');
    touchWrap.className = 'cine-touchwrap';
    touchWrap.append(this.touchPad, zoomRow);
    this.root.appendChild(touchWrap);

    // ---- Sensitivity / accessibility panel ----------------------------------
    this.a11yBtn = button('Accessibility', 'cine-btn cine-a11y-btn', () => this.toggleA11y());
    this.a11yBtn.setAttribute('aria-expanded', 'false');
    this.a11yEl = document.createElement('div');
    this.a11yEl.className = 'cine-a11y';
    const sensLabel = document.createElement('label');
    sensLabel.textContent = 'Look sensitivity';
    this.sensRange = document.createElement('input');
    this.sensRange.type = 'range';
    this.sensRange.min = '0.4';
    this.sensRange.max = '2';
    this.sensRange.step = '0.05';
    this.sensRange.value = '1';
    this.sensRange.className = 'cine-slider';
    this.sensRange.setAttribute('aria-label', 'Camera look sensitivity');
    this.sensRange.oninput = () => this.cb.onSensitivity(Number(this.sensRange.value));
    const a11yActions = document.createElement('div');
    a11yActions.className = 'cine-a11y-actions';
    a11yActions.append(
      button('Reduced motion', 'cine-btn', () => this.cb.onToggleReducedMotion()),
      button('Stable camera', 'cine-btn', () => this.cb.onToggleStableCamera()),
      button('Discrete placement', 'cine-btn', () => this.cb.onDiscreteMode()),
      button('Export evidence', 'cine-btn', () => this.cb.onExportEvidence()),
      button('Video export', 'cine-btn', () => this.cb.onAttemptVideoExport()),
      button('Synthetic p95 test', 'cine-btn', () => this.cb.onSyntheticPerf()),
    );
    this.a11yEl.append(sensLabel, this.sensRange, a11yActions);
    this.root.append(this.a11yBtn, this.a11yEl);

    // ---- Help ---------------------------------------------------------------
    this.helpEl = document.createElement('div');
    this.helpEl.className = 'cine-help';
    this.helpEl.innerHTML = `
      <h2>STRINGENCY — how to perform a one-take</h2>
      <ol>
        <li><b>REC</b> starts the clock. The source replay keeps its chronology; you only move the camera.</li>
        <li>Every rendered frame stores position, rotation, focal length and the exact replay step at 30 Hz.</li>
        <li>Capture what you can, honestly. Occluded and unfilmed events are marked <b>missed</b> — nothing is substituted.</li>
        <li>Stop at 60 s, or press REC again. Then <b>Replay</b> scrubs the actual recorded transforms.</li>
        <li>Two performed paths ship as a coverage challenge. Match or beat them; different paths score differently.</li>
      </ol>
      <h3>Controls</h3>
      <p><b>WASD / arrows</b> translate · <b>Q/E</b> down/up · <b>drag or touch</b> look · <b>wheel / pinch</b> focal length ·
      <b>[ ]</b> focus pull · <b>Shift+F</b> focus nearest source event · <b>R</b> record · <b>V</b> review · <b>X</b> restart ·
      <b>Space</b> pause replay clock · <b>G</b> composition overlay · <b>L</b> shot list · <b>Tab</b> discrete placement ·
      <b>M</b> reduced motion · <b>K</b> stable camera · <b>H</b> help</p>
      <h3>Honesty</h3>
      <p>Composition, framing and occlusion figures are <b>heuristics computed from scene data</b>, not objective artistic quality.
      The source replay is authoritative and unchanged: no extra vessels, incidents or outcomes are generated.</p>
      <p class="cine-help-close">Press <b>H</b> or click to dismiss.</p>`;
    this.helpEl.onclick = () => this.helpEl.classList.remove('open');
    this.root.appendChild(this.helpEl);

    parent.appendChild(this.root);
  }

  // ---------------------------------------------------------------------------
  public setFrameStats(frameMs: number[]): void {
    const n = frameMs.length;
    if (n === 0) return;
    const sorted = [...frameMs].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(n * 0.95) - 1];
    const fps = n / (frameMs.reduce((a, b) => a + b, 0) / 1000);
    const target = 33.3;
    const verdict = p95 <= target ? 'meets' : 'over';
    this.perfEl.textContent = `Foreground frame time p95 ${p95.toFixed(1)} ms · ${verdict} ≤33.3 ms target · ${fps.toFixed(1)} fps · n=${n}`;
    this.perfEl.className = `cine-perf ${p95 <= target ? 'ok' : 'warn'}`;
  }

  public updateA11y(state: { sensitivity: number }): void {
    this.sensRange.value = String(state.sensitivity);
  }

  public setTouchMode(on: boolean): void {
    this.root.classList.toggle('touch', on);
  }

  public toggleHelp(): void {
    this.helpEl.classList.toggle('open');
  }

  public toggleA11y(force?: boolean): void {
    const next = force ?? !this.a11yEl.classList.contains('open');
    this.a11yEl.classList.toggle('open', next);
    this.a11yBtn.setAttribute('aria-expanded', String(next));
  }

  private shotListVisible = false;

  public toggleShotList(): void {
    this.shotListVisible = !this.shotListVisible;
    this.root.classList.toggle('shotlist-open', this.shotListVisible);
  }

  public openDiscretePanel(entries: Array<{ label: string; hint: string }>, current: number): void {
    this.discretePanel.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'cine-card-head';
    head.innerHTML = '<span>Discrete camera placement · 1–8 / Tab to cycle</span>';
    this.discretePanel.appendChild(head);
    entries.forEach((entry, i) => {
      const b = button(`${i + 1}. ${entry.label}`, `cine-btn cine-discrete-btn${i === current ? ' current' : ''}`, () =>
        this.cb.onPlaceHere(i),
      );
      b.title = entry.hint;
      this.discretePanel.appendChild(b);
    });
    this.discretePanel.classList.add('open');
  }

  public closeDiscretePanel(): void {
    this.discretePanel.classList.remove('open');
  }

  public setRecordButton(recording: boolean): void {
    this.recBtn.classList.toggle('active', recording);
    this.recBtn.firstChild?.replaceWith(document.createTextNode(recording ? '■ Stop' : '● REC'));
    this.root.classList.toggle('recording', recording);
  }

  public setReviewMode(on: boolean, duration = 0): void {
    this.root.classList.toggle('review', on);
    this.reviewBadge.classList.toggle('open', on);
    this.reviewPanel.classList.toggle('open', on);
    this.reviewSlider.max = String(Math.max(0.1, duration));
  }

  public setReviewFeed(focus: number, duration: number, step: number): void {
    this.reviewTime.textContent = `${this.reviewSlider.value}s / ${duration.toFixed(1)}s · focus ${focus.toFixed(0)} m · source step ${step}`;
  }

  public setReviewPosition(t: number, duration: number): void {
    this.reviewSlider.value = String(Math.min(duration, Math.max(0, t)));
    this.reviewTime.textContent = `${t.toFixed(1)}s / ${duration.toFixed(1)}s`;
  }

  public setGuides(on: boolean): void {
    this.guides.classList.toggle('open', on);
    this.coverageBtn.classList.toggle('active', on);
  }

  public setStable(on: boolean): void {
    this.stableBtn.classList.toggle('active', on);
  }

  public setReduced(on: boolean): void {
    this.reducedBtn.classList.toggle('active', on);
  }

  public setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  public onFramingGuideToggle(fn: () => void): void {
    this.coverageBtn.onclick = fn;
  }

  public setShotSelectionHandler(fn: (t: number) => void): void {
    this.shotSelection = fn;
  }

  public update(state: HudState): void {
    this.tickerMain.textContent = state.sourceTitle;
    this.tickerSub.textContent = state.sourceTicks;
    this.tickerRight.textContent = state.replayPlaying
      ? `source step ${state.replayStep} / ${state.replayEndStep}`
      : `source step ${state.replayStep} / ${state.replayEndStep} · ${state.status}`;
    this.tickerRight.classList.toggle('warn', !state.replayPlaying);

    this.recTime.textContent = `${state.recordSeconds.toFixed(1)}s / ${state.recordMaxSeconds.toFixed(0)}s`;
    const pct = Math.min(1, state.recordSeconds / state.recordMaxSeconds);
    this.barFill.style.width = `${(pct * 100).toFixed(1)}%`;
    this.bar.classList.toggle('armed', !state.recording && state.shotCount === 0);

    this.cov.textContent = state.coverage
      ? `Events captured ${state.coverage.visibleEventCount}/${state.coverage.eventCount} (${(state.coverage.visibleFraction * 100).toFixed(0)}%) · mean framing ${state.coverage.meanFraming.toFixed(2)} · p95 jerk ${state.coverage.p95Jerk.toFixed(2)} · occluded ${(state.coverage.occlusionFraction * 100).toFixed(0)}% of checks · longest miss ${state.coverage.longestDarkGapSeconds.toFixed(1)}s · biggest jump ${state.coverage.biggestJumpMetres.toFixed(0)} m`
      : 'No performance recorded yet. Press REC to perform the one-take.';
    this.renderChallenge(state.challenge);
    this.visNow.textContent =
      `On frame now: ${state.visibleNow}` + (state.missedNow.length ? ` · MISSED: ${state.missedNow.join(', ')}` : ' · nothing on frame');

    const hash = `${state.events.map((e) => `${e.id}:${e.captured ? 1 : 0}`).join(',')}|${state.events.length}|${state.pathCount}`;
    if (hash !== this.lastEventHash) {
      this.lastEventHash = hash;
      this.renderEvents(state);
    }

    this.reducedBtn.classList.toggle('active', state.reducedMotion);
    this.stableBtn.classList.toggle('active', state.stableCamera);
    this.coverageBtn.classList.toggle('active', state.compositionOn);
    this.root.classList.toggle('discrete', state.discreteMode);
    this.root.classList.toggle('shotlist-open', this.shotListVisible);
    this.root.classList.toggle('stable', state.stableCamera);
    this.root.classList.toggle('reduced', state.reducedMotion);
    this.focusReticle.classList.toggle('open', state.compositionOn);
    this.updateA11y({ sensitivity: state.sensitivity });
  }

  private renderEvents(state: HudState): void {
    this.eventListEl.innerHTML = '';
    for (const ev of state.events) {
      const row = document.createElement('div');
      const onFrameNow = ev.intended === true;
      row.className = `cine-event${ev.captured ? ' captured' : ' missed'}${onFrameNow ? ' intended' : ''}`;
      const mark = ev.captured ? '●' : '○';
      const detail = ev.captured
        ? `framing ${ev.bestScore.toFixed(2)}${onFrameNow ? ' · on frame now' : ''}`
        : 'not in footage';
      row.innerHTML = `<span class="cine-event-mark">${mark}</span>
        <span class="cine-event-label">${ev.label}</span>
        <span class="cine-event-step">step ${ev.step} · ${ev.time.toFixed(1)}s</span>
        <span class="cine-event-score">${detail}</span>`;
      row.title = ev.captured
        ? `Captured with best framing heuristic ${ev.bestScore.toFixed(2)}`
        : 'Missed: the event happened outside frame or was occluded in your performance. It is genuinely absent from the footage.';
      this.eventListEl.appendChild(row);
    }
    if (state.events.length === 0) {
      this.eventListEl.innerHTML = '<div class="cine-event"><span>Waiting for source replay…</span></div>';
    }
  }

  /**
   * Renders the graded challenge as a compact three-line comparison. Each line is
   * a measured number next to the shipped bar; the mark says better/tied/worse.
   */
  private renderChallenge(lines: HudChallengeLine[] | null): void {
    if (!lines || lines.length === 0) {
      this.challengeEl.classList.remove('open');
      this.challengeEl.innerHTML = '';
      return;
    }
    this.challengeEl.classList.add('open');
    this.challengeEl.innerHTML = lines
      .map((l) => {
        const mark = l.verdict === 'better' ? '▲' : l.verdict === 'worse' ? '▼' : '=';
        const label = l.label.split(' (')[0];
        return `<div class="cine-challenge-row ${l.verdict}"><span class="cine-challenge-mark">${mark}</span>` +
          `<span class="cine-challenge-label">${label}</span>` +
          `<span class="cine-challenge-num">${l.youText}</span>` +
          `<span class="cine-challenge-bar">bar ${l.barText}</span></div>`;
      })
      .join('');
  }

  public renderPaths(
    paths: Array<{ name: string; kind: string; duration: number; captured: number; total: number; isLast: boolean }>,
    onSelect: (index: number) => void,
    onLoad: (index: number) => void,
  ): void {
    this.shotListEl.innerHTML = '';
    paths.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = `cine-shot${p.isLast ? ' latest' : ''}`;
      const tag = p.kind === 'performed' ? 'MY TAKE' : p.kind === 'preset' ? 'SHIPPED PATH' : 'CHALLENGE';
      row.innerHTML = `<div class="cine-shot-top"><b>${p.name}</b><span class="cine-shot-tag">${tag}</span></div>
        <div class="cine-shot-sub">${p.duration.toFixed(1)}s · ${p.captured}/${p.total} events captured</div>`;
      const b = document.createElement('button');
      b.className = 'cine-btn cine-btn-small';
      b.textContent = 'Review';
      b.onclick = () => onSelect(i);
      const l = document.createElement('button');
      l.className = 'cine-btn cine-btn-small';
      l.textContent = 'Load take';
      l.onclick = () => onLoad(i);
      const act = document.createElement('div');
      act.className = 'cine-shot-actions';
      act.append(b, l);
      row.appendChild(act);
      this.shotListEl.appendChild(row);
    });
    void this.shotSelection;
  }
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = cls;
  b.type = 'button';
  b.textContent = label;
  b.onclick = onClick;
  return b;
}

function span(cls: string, text = ''): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  return s;
}
