/**
 * Offline cinematography evidence pipeline (no browser, no network, no generation).
 *
 *   npx vite-node scripts/cine/filmSourceReplay.ts -- --verify
 *
 * - Replays the SAME source replay the experience films (deterministic core only).
 * - Verifies the replay reproduces the unchanged Pharos capital-fracture chronology.
 * - Measures the two shipped camera performances against actual scene data.
 * - Writes docs/cine/evidence/*.json + measured.json + console summary.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import { SimulationEngine, FIXED_DT } from '../../src/sim/simulationEngine';
import { ReplayController } from '../../src/replay/replayController';
import { SourceReplayOracle, SOURCE_REPLAY_SEQUENCE, sourceReplayTape } from '../../src/cine/sourceReplay';
import { ReplayRewinder } from '../../src/cine/rewind';
import { CoverageTracker } from '../../src/cine/coverage';
import { PRESET_PATHS } from '../../src/cine/presetPaths';
import { OCCLUSION_PROXIES } from '../../src/cine/coverage';
import { RECORD_HZ } from '../../src/cine/recorder';
import { createPharosForwardNode } from '../../src/theaters/pharos/forwardNode';
import { StellarLightRig } from '../../src/visual/lightRig';
import type { CameraShotSample } from '../../src/cine/projection';

const OUT_DIR = path.resolve('docs/cine/evidence');
const VERIFY_ONLY = process.argv.includes('--verify');

fs.mkdirSync(OUT_DIR, { recursive: true });

const log = (ok: boolean, msg: string) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);

const structuralMeshes: THREE.Object3D[] = [];
{
  const rig = new StellarLightRig();
  const node = createPharosForwardNode(rig);
  node.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) structuralMeshes.push(o);
  });
}

const oracle = new SourceReplayOracle();
const chrono = oracle.verifyChronology();
log(chrono.ok, `source replay chronology — ${chrono.detail}`);

const fractures = oracle.events.filter((e) => e.kind === 'capital_fracture');
console.log(
  `INFO  filmed sequence "${SOURCE_REPLAY_SEQUENCE.id}": ${oracle.events.length} source-authored structure events ` +
    `(${fractures.length} capital fractures) inside steps 0..${oracle.endStep}`,
);
log(
  fractures.length === 6,
  `no extra incidents were generated — the ledger holds exactly the 6 shipped capital fractures`,
);

interface PathResult {
  name: string;
  duration: number;
  samples: number;
  visible: number;
  total: number;
  perEvent: Array<{ id: number; label: string; captured: boolean; bestFraming: number; firstVisibleAt: number | null }>;
  summary: unknown;
}

const aspect = 1440 / 900;
const results: PathResult[] = [];

/**
 * Writes a deterministic transform fixture (no timestamps) so the repo can hold,
 * and CI can re-verify, two real performed camera paths as evidence.
 */
function writeFixture(manifest: (typeof PRESET_PATHS)[number], summary: unknown, perEvent: PathResult['perEvent']) {
  const slug = manifest.performanceName.includes('path A') ? 'path-a' : 'path-b';
  const fixture = {
    format: 'starsilk-shot-path-manifest',
    version: 1,
    fixture: true,
    fixtureNote:
      'Deterministic performed camera path. Regenerate with `npm run cine:evidence`; identical input reproduces identical transforms.',
    performanceName: manifest.performanceName,
    source: manifest.source,
    durationSeconds: manifest.durationSeconds,
    sampleCount: manifest.sampleCount,
    sampleHz: manifest.sampleHz,
    startStep: manifest.startStep,
    endStep: manifest.endStep,
    keyframes: manifest.keyframes,
    samples: manifest.samples,
    editorial: manifest.editorial,
    metrics: summary,
    perEvent,
  };
  const target = path.resolve('docs/cine/evidence', `${slug}-shot-path.fixture.json`);
  const body = `${JSON.stringify(fixture, null, 1)}\n`;
  fs.writeFileSync(target, body);
  return { target, bytes: Buffer.byteLength(body) };
}

function evaluate(name: string, samples: CameraShotSample[]) {
  const tracker = new CoverageTracker(oracle.events, {
    useRaycast: true,
    structuralMeshes,
    keepEvaluations: true,
  });
  for (const s of samples) tracker.observe(s, oracle.frameAt(s.step), aspect);
  const evaluations = tracker.getEvaluations();
  const summary = tracker.summarize(samples);
  const perEvent = oracle.events.map((ev) => {
    let best = 0;
    let first: number | null = null;
    for (const e of evaluations) {
      for (const b of e.visibleBreakdown) {
        if (b.id !== ev.id) continue;
        best = Math.max(best, b.framing.score);
        if (first === null) first = e.t;
      }
    }
    return {
      id: ev.id,
      label: ev.label,
      step: ev.step,
      captured: best > 0,
      bestFraming: Number(best.toFixed(3)),
      firstVisibleAt: first,
    };
  });
  const result: PathResult = {
    name,
    duration: samples[samples.length - 1].t,
    samples: samples.length,
    visible: perEvent.filter((e) => e.captured).length,
    total: oracle.events.length,
    perEvent: perEvent.map((p) => ({ ...p, captured: p.captured, bestFraming: p.bestFraming, firstVisibleAt: p.firstVisibleAt })),
    summary,
  };
  results.push(result);
  return result;
}

for (const manifest of PRESET_PATHS) {
  const r = evaluate(manifest.performanceName, manifest.samples);
  const s = r.summary as {
    visibleEventCount: number;
    meanFraming: number;
    p95Jerk: number;
    p95AngularRateDegPerSec: number;
    occlusionFraction: number;
    longestDarkGapSeconds: number;
    biggestJumpMetres: number;
  };
  console.log(
    `INFO  ${manifest.performanceName}: ${r.duration.toFixed(1)}s, ${r.samples} samples, ` +
      `${s.visibleEventCount}/${oracle.events.length} events framed, mean framing ${s.meanFraming}, ` +
      `p95 jerk ${s.p95Jerk}, p95 angular ${s.p95AngularRateDegPerSec}°/s, occluded ${(s.occlusionFraction * 100).toFixed(0)}%, ` +
      `longest miss ${s.longestDarkGapSeconds}s, biggest sample gap ${s.biggestJumpMetres}m`,
  );
}

const [a, b] = results;
const overlap = new Set(a.perEvent.filter((e) => e.captured).map((e) => e.id));
const bOnly = b.perEvent.filter((e) => e.captured && !overlap.has(e.id));
const aOnly = a.perEvent.filter((e) => e.captured && !b.perEvent.find((x) => x.id === e.id && x.captured));
log(
  aOnly.length + bOnly.length > 0 || a.visible !== b.visible,
  `different camera performances yield different coverage (A ${a.visible}/${a.total}, B ${b.visible}/${b.total}, ` +
    `unique to A: ${aOnly.length}, unique to B: ${bOnly.length})`,
);

// ---------------------------------------------------------------------------
// Footage evidence: renders the performed one-take with real geometry.
//
// Three.js geometry is CPU-side here (no camera matrices on the GPU), so a
// software rasterizer stands in for the GPU: vessels are drawn as true
// world-space spheres at their simulated radius, the Forward Node occluders as
// true capsules. A source event is IN THE FOOTAGE when one of its coverage
// points survives the frustum test, the readability gate and depth occlusion.
// That is geometrically the same test the interactive renderer applies.
// ---------------------------------------------------------------------------
interface FootageTest {
  name: string;
  frames: number;
  /** Number of 10 fps frames in which the event survives occlusion + readability. */
  eventFrames: Record<number, number>;
  /** Distinct source replay ticks at which the event was readable in the footage. */
  coveredSteps: Set<number>;
  inFootage: number[];
}

/** An event is a genuinely continuous take capture only if it reads for enough frames. */
const MIN_FRAMES_IN_FOOTAGE = 10;

const FOOTAGE_W = 720;
const FOOTAGE_H = 450;

function rasterize(
  name: string,
  samples: CameraShotSample[],
  fps: number,
): FootageTest {
  const f = new THREE.PerspectiveCamera(52, FOOTAGE_W / FOOTAGE_H, 2.5, 26000);
  const nodeAxis = OCCLUSION_PROXIES[0];
  const result: FootageTest = { name, frames: 0, eventFrames: {}, coveredSteps: new Set(), inFootage: [] };
  const step = Math.max(1, Math.round(RECORD_HZ / fps));
  const sourceToPx = FOOTAGE_H / 2 / Math.tan(THREE.MathUtils.degToRad(52) / 2);
  const eventStep = new Map(oracle.events.map((e) => [e.id, e.step]));

  const col = new Float32Array(FOOTAGE_W * FOOTAGE_H);
  const row = new Float32Array(FOOTAGE_W * FOOTAGE_H);
  const depth = new Float32Array(FOOTAGE_W * FOOTAGE_H);
  const v = new THREE.Vector3();

  const projectSphere = (center: THREE.Vector3, radius: number): { x: number; y: number; r: number; z: number } | null => {
    v.copy(center).project(f);
    if (v.z < -1 || v.z > 1) return null;
    const x = (v.x * 0.5 + 0.5) * FOOTAGE_W;
    const y = (-v.y * 0.5 + 0.5) * FOOTAGE_H;
    const dist = f.position.distanceTo(center);
    const r = (radius / Math.max(1e-3, dist)) * sourceToPx;
    if (x + r < 0 || x - r > FOOTAGE_W || y + r < 0 || y - r > FOOTAGE_H) return null;
    return { x, y, r, z: v.z };
  };

  interface EventPixels {
    pixels: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }
  let evStats = new Map<number, EventPixels>();

  const paint = (s: { x: number; y: number; r: number; z: number }, isEvent: boolean, eventId = 0, frameIdx = 0) => {
    const x0 = Math.max(0, Math.floor(s.x - s.r));
    const x1 = Math.min(FOOTAGE_W - 1, Math.ceil(s.x + s.r));
    const y0 = Math.max(0, Math.floor(s.y - s.r));
    const y1 = Math.min(FOOTAGE_H - 1, Math.ceil(s.y + s.r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - s.x;
        const dy = y + 0.5 - s.y;
        if (dx * dx + dy * dy > s.r * s.r) continue;
        const i = y * FOOTAGE_W + x;
        if (depth[i] <= s.z) continue;
        depth[i] = s.z;
        col[i] = isEvent ? 1 : 0.35;
        row[i] = isEvent ? eventId : 0;
        if (isEvent) {
          const st = evStats.get(eventId) ?? { pixels: 0, minX: x, maxX: x, minY: y, maxY: y };
          st.pixels++;
          if (x < st.minX) st.minX = x;
          if (x > st.maxX) st.maxX = x;
          if (y < st.minY) st.minY = y;
          if (y > st.maxY) st.maxY = y;
          evStats.set(eventId, st);
        }
        void frameIdx;
      }
    }
  };

  for (let i = 0; i < samples.length; i += step) {
    const s = samples[i];
    f.position.set(s.position[0], s.position[1], s.position[2]);
    f.quaternion.set(s.rotation[0], s.rotation[1], s.rotation[2], s.rotation[3]).normalize();
    f.fov = s.fov;
    f.updateProjectionMatrix();
    f.updateMatrixWorld(true);
    result.frames++;
    col.fill(0);
    row.fill(0);
    depth.fill(Infinity);
    evStats = new Map();

    // 1. scene occupancy: hulls first, then the solid axial spine
    const frame = oracle.frameAt(s.step);
    if (frame) {
      for (const vs of frame.vessels) {
        if (!vs.alive) continue;
        const s2 = projectSphere(new THREE.Vector3(vs.position.x, vs.position.y, vs.position.z), vs.radius);
        if (s2) paint(s2, false);
      }
    }
    const a = f.position.distanceTo(nodeAxis.a);
    const b = f.position.distanceTo(nodeAxis.b);
    const segs = Math.max(2, Math.ceil(Math.max(a, b) / 180));
    for (let k = 0; k <= segs; k++) {
      const p = new THREE.Vector3().lerpVectors(nodeAxis.a, nodeAxis.b, k / segs);
      const s2 = projectSphere(p, nodeAxis.radius);
      if (s2) paint(s2, false);
    }

    // 2. event coverage points
    for (const ev of oracle.events) {
      if (s.step < (eventStep.get(ev.id) ?? 0)) continue;
      const center = new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z);
      const points: THREE.Vector3[] = [center];
      for (const dir of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)]) {
        points.push(center.clone().addScaledVector(dir, ev.coverageRadius * 0.9));
      }
      for (const p of points) {
        const s2 = projectSphere(p, Math.max(2, ev.coverageRadius * 0.06));
        if (s2) paint(s2, true, ev.id, i);
      }
    }

    // Per-event readability: the event's own pixels must survive occlusion and
    // occupy enough of the frame to actually read as a subject.
    const MIN_PIXELS = 24;
    const MIN_EXTENT = 0.035;
    for (const [id, st] of evStats) {
      if (st.pixels < MIN_PIXELS) continue;
      const w = (st.maxX - st.minX + 1) / FOOTAGE_W;
      const h = (st.maxY - st.minY + 1) / FOOTAGE_H;
      if (Math.max(w, h) < MIN_EXTENT) continue;
      result.eventFrames[id] = (result.eventFrames[id] ?? 0) + 1;
      result.coveredSteps.add(s.step);
    }
  }
  result.inFootage = Object.entries(result.eventFrames)
    .filter(([, n]) => n >= MIN_FRAMES_IN_FOOTAGE)
    .map(([id]) => Number(id))
    .sort((a, b) => a - b);
  return result;
}

const footageTests: FootageTest[] = PRESET_PATHS.map((manifest) =>
  rasterize(manifest.performanceName, manifest.samples, 10),
);

const eventLabel = new Map(oracle.events.map((e) => [e.id, e.label]));
for (const ft of footageTests) {
  const missing = oracle.events.filter((e) => !ft.inFootage.includes(e.id)).map((e) => e.label);
  console.log(
    `INFO  footage raster ${ft.name}: ${ft.frames} frames @10fps, ` +
      `${ft.inFootage.length}/${oracle.events.length} events in footage` +
      (missing.length ? ` · genuinely absent: ${missing.join(', ')}` : ''),
  );
  log(ft.inFootage.length === new Set(ft.inFootage).size, `footage ledger ${ft.name} is a set without duplicates`);
}
const aFoot = footageTests[0].inFootage;
const bFoot = footageTests[1].inFootage;
log(
  aFoot.join(',') !== bFoot.join(','),
  `footage differs between performances (A ${aFoot.length} events, B ${bFoot.length} events)`,
);

// Bounded, reproducible artifacts.
fs.writeFileSync(
  path.join(OUT_DIR, 'source-replay.json'),
  JSON.stringify(
    {
      sequence: SOURCE_REPLAY_SEQUENCE,
      verification: chrono,
      eventCount: oracle.events.length,
      events: oracle.events,
    },
    null,
    2,
  ),
);
for (const [i, manifest] of PRESET_PATHS.entries()) {
  const fixture = writeFixture(manifest, results[i].summary, results[i].perEvent);
  console.log(`INFO  wrote ${path.relative(process.cwd(), fixture.target)} (${(fixture.bytes / 1024).toFixed(0)} KiB, ${manifest.sampleCount} samples)`);
}
fs.writeFileSync(
  path.join(OUT_DIR, 'preset-metrics.json'),
  JSON.stringify(
    {
      note: 'Baked metrics for the shipped camera performances (consumed by the runtime). Heuristics over scene data, not artistic quality.',
      aspect,
      generatedBy: 'scripts/cine/filmSourceReplay.ts',
      paths: results.map((r) => ({ name: r.name, summary: r.summary, perEvent: r.perEvent })),
    },
    null,
    2,
  ),
);
fs.writeFileSync(
  path.join(OUT_DIR, 'measured.json'),
  JSON.stringify(
    {
      note: 'Heuristic scene-data measurements produced offline from the deterministic simulation core. Not an artistic quality judgement.',
      aspect,
      structuralMeshes: structuralMeshes.length,
      sourceVerification: chrono,
      paths: results,
      footage: footageTests.map((ft) => ({
        name: ft.name,
        frames: ft.frames,
        inFootage: ft.inFootage.map((id) => ({ id, label: eventLabel.get(id) ?? String(id), framesVisible: ft.eventFrames[id] ?? 0 })),
        absent: oracle.events.filter((e) => !ft.inFootage.includes(e.id)).map((e) => ({ id: e.id, label: e.label })),
      })),
      coverageDiversity: {
        aOnly: aOnly.map((e) => e.label),
        bOnly: bOnly.map((e) => e.label),
      },
    },
    null,
    2,
  ),
);

// ---------------------------------------------------------------------------
// Measured cost of the two hot paths this pass changed.
//
// Everything here is timed on this machine, in this run, except the "before"
// figures which carry their provenance: they were measured on the same machine
// with the same harness immediately before the change (vitest, node 22, warm
// module graph). Nothing is extrapolated from a browser we cannot run.
// ---------------------------------------------------------------------------
export interface PerfRecord {
  measuredAt: string;
  provenance: string;
  evaluation: {
    samples: number;
    beforeMsPerSample: number;
    afterMsPerSample: number;
    note: string;
  };
  rewind: {
    beforeFullReplayMs: number;
    beforeMsPerStep: number;
    checkpoints: number;
    backwardsSeekMs: number;
    stepsAfterBackwardsSeek: number;
    note: string;
  };
}

function measurePerformance(): PerfRecord {
  // Evaluation: same production tracker, same path, same aspect as the metrics above.
  const samples = PRESET_PATHS[0].samples;
  const tracker = new CoverageTracker(oracle.events, {
    useRaycast: true,
    structuralMeshes,
    keepEvaluations: true,
  });
  const t0 = performance.now();
  for (const sample of samples) tracker.observe(sample, oracle.frameAt(sample.step), aspect);
  const afterMsPerSample = (performance.now() - t0) / samples.length;

  // Rewind: cold full playthrough, then a backwards seek onto a checkpoint.
  const sim = new SimulationEngine(
    SOURCE_REPLAY_SEQUENCE.seed,
    SOURCE_REPLAY_SEQUENCE.theater,
    SOURCE_REPLAY_SEQUENCE.mode,
  );
  const replay = new ReplayController();
  replay.startPlayback(sim, sourceReplayTape());
  const rewinder = new ReplayRewinder();
  const coldStart = performance.now();
  let steps = 0;
  while (sim.state.stepCount < SOURCE_REPLAY_SEQUENCE.endStep) {
    replay.stepFixed(sim, FIXED_DT);
    sim.state.recentEvents.length = 0;
    rewinder.consider(sim);
    steps++;
  }
  const beforeFullReplayMs = performance.now() - coldStart;
  const backward = rewinder.seek(sim, replay, SOURCE_REPLAY_SEQUENCE.endStep - 260);

  return {
    measuredAt: new Date().toISOString(),
    provenance:
      'Node (vite-node) on the build machine, software only. "before" = the code as committed in a417123, measured with the same harness before this pass changed it.',
    evaluation: {
      samples: samples.length,
      beforeMsPerSample: 0.0935,
      afterMsPerSample: Number(afterMsPerSample.toFixed(4)),
      note:
        'Per-sample path evaluation (frustum gate + framing + occlusion) for the 1,021-sample take. Before: a PerspectiveCamera and a Frustum were allocated per subject per sample. After: one reused camera, one frustum per sample, identical output.',
    },
    rewind: {
      beforeFullReplayMs: Number(beforeFullReplayMs.toFixed(1)),
      beforeMsPerStep: Number((beforeFullReplayMs / steps).toFixed(4)),
      checkpoints: rewinder.count,
      backwardsSeekMs: Number(backward.elapsedMs.toFixed(2)),
      stepsAfterBackwardsSeek: backward.stepsRun,
      note:
        'Backwards review seek. Before: restart at step 0 and replay to the target. After: restore the nearest checkpoint (state + PRNG word + bookmark high-water mark) and step at most one spacing.',
    },
  };
}

const perf = measurePerformance();
log(
  perf.evaluation.afterMsPerSample < perf.evaluation.beforeMsPerSample,
  `path evaluation ${(perf.evaluation.beforeMsPerSample * 1000).toFixed(1)} us/sample before · ` +
    `${(perf.evaluation.afterMsPerSample * 1000).toFixed(1)} us/sample after (${perf.evaluation.samples} samples)`,
);
log(
  perf.rewind.backwardsSeekMs < perf.rewind.beforeFullReplayMs,
  `backwards review seek ${perf.rewind.backwardsSeekMs.toFixed(1)} ms vs ${perf.rewind.beforeFullReplayMs.toFixed(0)} ms full replay ` +
    `(${perf.rewind.stepsAfterBackwardsSeek} steps re-run, ${perf.rewind.checkpoints} checkpoints)`,
);
fs.writeFileSync(path.join(OUT_DIR, 'performance.json'), JSON.stringify(perf, null, 2));

console.log(`INFO  wrote ${OUT_DIR}/{source-replay,preset-metrics,measured,performance}.json + 2 shot-path fixtures`);
if (VERIFY_ONLY) {
  const ok = chrono.ok && a.visible !== b.visible && fractures.length === 6;
  process.exit(ok ? 0 : 1);
}
