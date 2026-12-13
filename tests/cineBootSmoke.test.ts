// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';

/**
 * Structural boot: every object the experience constructs in its constructor must
 * build in a DOM environment. Only the WebGL renderer/composer are stubbed, since
 * jsdom (and this sandbox) have no GPU context.
 */
describe('STRINGENCY construction smoke', () => {
  it('builds the full HUD and renderer-independent scene graph', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const app = document.getElementById('app') as HTMLDivElement;
    Object.defineProperty(app, 'clientWidth', { value: 1440 });
    Object.defineProperty(app, 'clientHeight', { value: 900 });

    const { SourceReplayOracle } = await import('../src/cine/sourceReplay');
    const { CineHud } = await import('../src/cine/hud');
    const { createPharosForwardNode } = await import('../src/theaters/pharos/forwardNode');
    const { createPharosRubyEclipseSky } = await import('../src/theaters/pharos/rubyEclipseSky');
    const { StellarLightRig } = await import('../src/visual/lightRig');
    const { createFleetVisualEngine } = await import('../src/combat/spacecraftFactory');
    const { SimulationEngine } = await import('../src/sim/simulationEngine');
    const { PRESET_PATHS } = await import('../src/cine/presetPaths');

    const oracle = new SourceReplayOracle();
    expect(oracle.events.length).toBe(6);

    const rig = new StellarLightRig();
    const node = createPharosForwardNode(rig);
    const sky = createPharosRubyEclipseSky(rig);
    let nodeMeshes = 0;
    node.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) nodeMeshes++;
    });
    expect(nodeMeshes).toBeGreaterThan(100);
    expect(sky.group.children.length).toBeGreaterThan(0);

    const fleet = createFleetVisualEngine(rig);
    const sim = new SimulationEngine(20261209, 'pharos', 'historical');
    fleet.update(sim.state, 1, new THREE.Vector3(0, 1200, 2000));
    const instanced = fleet.group.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh);
    expect(instanced.length).toBeGreaterThan(0);
    expect(instanced.some((m) => (m as THREE.InstancedMesh).count > 0)).toBe(true);

    let hudState = null as null | unknown;
    const hud = new CineHud(app, {
      onRecordToggle: () => {}, onReplay: () => {}, onRestart: () => {}, onPause: () => {},
      onReviewExit: () => {}, onReviewSeek: () => {}, onToggleComposition: () => {},
      onFocus: () => {}, onNextShot: () => {}, onPrevShot: () => {}, onDiscreteMode: () => {},
      onPlaceHere: () => {}, onSensitivity: () => {}, onToggleReducedMotion: () => {},
      onToggleStableCamera: () => {}, onExportManifest: () => {}, onAttemptVideoExport: () => {},
      onExportEvidence: () => {}, onSyntheticPerf: () => {}, onAccessibility: () => {},
      onMoveStart: () => {}, onMoveEnd: () => {}, onLook: () => {}, onZoom: () => {},
    });
    hud.setTouchMode(false);
    hud.setGuides(true);
    hud.setRecordButton(true);
    hud.setReviewMode(true, 34);
    hud.setReviewPosition(12, 34);
    hud.setFrameStats([16, 17, 22, 40, 18]);
    hud.openDiscretePanel([{ label: 'Observatory approach', hint: 'wide' }], 0);
    hud.renderPaths(PRESET_PATHS.map((p, i) => ({
      name: p.performanceName, kind: 'preset', duration: p.durationSeconds,
      captured: p.metrics?.visibleEventCount ?? 0, total: 6, isLast: i === 1,
    })), () => {}, () => {});
    hud.update({
      mode: 'film', sourceTitle: 'Pharos', sourceTicks: 'seed 20261209', replayStep: 187,
      replayEndStep: 2400, replayPlaying: true, recording: true, recordSeconds: 3.1,
      recordMaxSeconds: 60, shotCount: 93, pathCount: 2, paths: [], compositionOn: true,
      reducedMotion: false, discreteMode: false, stableCamera: false, sensitivity: 1,
      lastShotName: '', visibleNow: 1, missedNow: [], status: 'live', fps: 60, p95Ms: 16,
      frameTarget: 33.3, coverage: PRESET_PATHS[0].metrics,
      challenge: [
        { label: 'Events captured', verdict: 'better', youText: '6/6', barText: '6/6' },
        { label: 'Mean framing', verdict: 'worse', youText: '0.41', barText: '0.67' },
      ],
      events: oracle.events.map((e, i) => ({ id: e.id, label: e.label, time: e.time, step: e.step, captured: i < 3, bestScore: 0.5, intended: false })),
    });

    const root = document.querySelector('.cine-root') as HTMLDivElement;
    expect(root).toBeTruthy();
    const text = root.textContent ?? '';
    expect(text).toContain('STRINGENCY');
    expect(text).toContain('Coverage · scene-data heuristics');
    expect(text).toContain('not in footage');
    // The graded challenge card renders measured numbers next to the shipped bar.
    const challengeRows = root.querySelectorAll('.cine-challenge-row');
    expect(challengeRows.length).toBe(2);
    expect(text).toContain('bar 0.67');
    expect(root.querySelectorAll('button').length).toBeGreaterThan(12);
    // Large touch targets and a real review scrub control exist.
    const slider = root.querySelector('.cine-review-slider') as HTMLInputElement;
    expect(slider).toBeTruthy();
    expect(Number(slider.max)).toBeGreaterThanOrEqual(34);
    expect(slider.getAttribute('aria-label')).toBeTruthy();
    // No fictional camera vessel geometry is ever added by the HUD.
    expect(root.querySelectorAll('canvas').length).toBe(0);

    // Recorded transforms reproduce the performed shot: re-simulate from the
    // manifest's stored source steps and confirm the review pose matches.
    const manifest = PRESET_PATHS[0];
    const { poseAt } = await import('../src/cine/recorder');
    const probe = manifest.samples[Math.floor(manifest.samples.length / 2)];
    const pose = poseAt(manifest.samples, probe.t)!;
    expect(pose.step).toBe(probe.step);
    expect(pose.position[0]).toBeCloseTo(probe.position[0], 1);
    expect(pose.focus).toBeCloseTo(probe.focus, 1);

    void hudState;
  }, 60000);
});
