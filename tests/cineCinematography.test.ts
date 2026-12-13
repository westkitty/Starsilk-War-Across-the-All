import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';

import { SOURCE_REPLAY_SEQUENCE, SourceReplayOracle, sourceReplayTape } from '../src/cine/sourceReplay';
import { SimulationEngine } from '../src/sim/simulationEngine';
import { ReplayController } from '../src/replay/replayController';
import { PRESET_PATHS } from '../src/cine/presetPaths';
import { ShotRecorder, poseAt, MAX_RECORD_SECONDS, RECORD_HZ } from '../src/cine/recorder';
import { CoverageTracker, OCCLUSION_PROXIES } from '../src/cine/coverage';
import { composeCameraMatrix, framingScore } from '../src/cine/projection';
import { createPharosForwardNode } from '../src/theaters/pharos/forwardNode';
import { StellarLightRig } from '../src/visual/lightRig';

const EVIDENCE = path.resolve('docs/cine/evidence');

/** Shared deterministic oracle — the pre-roll is the expensive part. */
const oracle = new SourceReplayOracle();

function structuralMeshes(): THREE.Object3D[] {
  const rig = new StellarLightRig();
  const node = createPharosForwardNode(rig);
  const meshes: THREE.Object3D[] = [];
  node.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o);
  });
  return meshes;
}

describe('STRINGENCY · source replay authority', () => {
  it('replays the existing Pharos sequence with an unchanged chronology', () => {
    const verification = oracle.verifyChronology();
    expect(verification.ok).toBe(true);
    const fractures = oracle.events.filter((e) => e.kind === 'capital_fracture');
    expect(fractures.map((f) => Number(f.time.toFixed(2)))).toEqual([3.12, 12.68, 12.72, 14.77, 20.12, 33]);
    expect(oracle.events).toHaveLength(6);
    expect(oracle.endStep).toBe(SOURCE_REPLAY_SEQUENCE.endStep);
  });

  it('oracle pre-roll matches a fresh ReplayController playthrough of the same tape', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    let guard = 0;
    while (replay.isPlaying() && guard++ < SOURCE_REPLAY_SEQUENCE.endStep + 8) {
      replay.stepFixed(sim, 1 / 60);
      sim.state.recentEvents.length = 0;
    }
    expect(sim.state.stepCount).toBe(SOURCE_REPLAY_SEQUENCE.endStep);
    expect(sim.state.simTime).toBeCloseTo(SOURCE_REPLAY_SEQUENCE.simSeconds, 6);
    const frame = oracle.frameAt(sim.state.stepCount);
    expect(frame).not.toBeNull();
    const byId = new Map(frame!.vessels.map((v) => [v.id, v]));
    for (const v of sim.state.vessels) {
      const o = byId.get(v.id);
      expect(o, `vessel ${v.id}`).toBeDefined();
      expect(o!.position.x).toBeCloseTo(v.position.x, 4);
      expect(o!.position.y).toBeCloseTo(v.position.y, 4);
      expect(o!.alive).toBe(v.alive);
    }
    // The showcase timeline is the authoritative one: objectives and bookmarks are untouched.
    expect(sim.state.objective.status).toBe('victory');
    expect(sim.state.objective.hardpointsSuppressed).toBe(6);
    expect(sim.state.objective.capitalsLost).toBe(0);
    expect(sim.state.bookmarks.filter((b) => b.kind === 'capital_fracture')).toHaveLength(6);
  });

  it('the filmed tape is the empty default tape (no authored incidents added)', () => {
    const tape = sourceReplayTape();
    expect(tape.commands).toEqual([]);
    expect(tape.endStep).toBe(SOURCE_REPLAY_SEQUENCE.endStep);
    expect(tape.seed).toBe(SOURCE_REPLAY_SEQUENCE.seed);
    expect(tape.theater).toBe('pharos');
    expect(tape.mode).toBe('historical');
  });
});

describe('STRINGENCY · recording reproduces the performed shot', () => {
  it('stores bounded 30 Hz transform samples and never exceeds the 60 s cap', () => {
    const recorder = new ShotRecorder();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.2, 0));
    let now = 1000;
    let sample = null as ReturnType<ShotRecorder['feed']>;
    for (let f = 0; f < 60 * 90; f++) {
      now += 1 / 60;
      const s = recorder.feed(now, Math.round(f * 1), f / 60, [f, 2, 3], [q.x, q.y, q.z, q.w], 50, 700, 420);
      if (s) sample = s;
    }
    expect(sample).not.toBeNull();
    expect(recorder.duration).toBeLessThanOrEqual(MAX_RECORD_SECONDS + 1e-6);
    expect(recorder.samples.length).toBeLessThanOrEqual(Math.ceil(MAX_RECORD_SECONDS * RECORD_HZ) + 2);
    expect(recorder.samples.length).toBeGreaterThan(RECORD_HZ * 55);
    for (let i = 1; i < recorder.samples.length; i++) {
      expect(recorder.samples[i].t).toBeGreaterThan(recorder.samples[i - 1].t);
    }
  });

  it('interpolated review reproduces the recorded pose exactly at the keyframe times', () => {
    const samples = PRESET_PATHS[0].samples;
    for (const idx of [0, 77, 300, samples.length - 1]) {
      const target = samples[idx];
      const pose = poseAt(samples, target.t)!;
      expect(pose.position[0]).toBeCloseTo(target.position[0], 1);
      expect(pose.position[1]).toBeCloseTo(target.position[1], 1);
      expect(pose.fov).toBeCloseTo(target.fov, 1);
      const a = new THREE.Quaternion(...target.rotation).normalize();
      const b = new THREE.Quaternion(...pose.rotation).normalize();
      expect((a.angleTo(b) * 180) / Math.PI).toBeLessThan(0.01);
    }
    // Mid-sample interpolation stays inside the performed envelope.
    const mid = poseAt(samples, samples[100].t + 0.01)!;
    expect(mid.position[0]).toBeGreaterThan(-2000);
    expect(mid.position[1]).toBeGreaterThan(0);
  });

  it('a re-shot path re-derives the same evidence numbers (deterministic evaluation)', () => {
    const meshes = structuralMeshes();
    const run = (samples: typeof PRESET_PATHS[number]['samples']) => {
      const tracker = new CoverageTracker(oracle.events, { useRaycast: true, structuralMeshes: meshes, keepEvaluations: true });
      for (const s of samples) tracker.observe(s, oracle.frameAt(s.step), 1440 / 900);
      return tracker.summarize(samples);
    };
    const a = run(PRESET_PATHS[0].samples);
    const b = run(PRESET_PATHS[0].samples);
    expect(b).toEqual(a);
  });
});

describe('STRINGENCY · coverage is genuine and performance-dependent', () => {
  const meshes = structuralMeshes();
  const evaluate = (samples: typeof PRESET_PATHS[number]['samples']) => {
    const tracker = new CoverageTracker(oracle.events, { useRaycast: true, structuralMeshes: meshes, keepEvaluations: true });
    for (const s of samples) tracker.observe(s, oracle.frameAt(s.step), 1440 / 900);
    return tracker;
  };

  it('different camera performances yield different coverage', () => {
    const a = evaluate(PRESET_PATHS[0].samples);
    const b = evaluate(PRESET_PATHS[1].samples);
    const aIds = new Set(a.getEvaluations().flatMap((e) => e.visibleEventIds));
    const bIds = new Set(b.getEvaluations().flatMap((e) => e.visibleEventIds));
    expect(aIds.size).not.toBe(bIds.size);
    expect([...aIds].sort()).not.toEqual([...bIds].sort());
  });

  it('an event is only visible once it exists in the source replay', () => {
    const trackers = [evaluate(PRESET_PATHS[0].samples), evaluate(PRESET_PATHS[1].samples)];
    for (const tracker of trackers) {
      for (const e of tracker.getEvaluations()) {
        for (const id of e.visibleEventIds) {
          const ev = oracle.events.find((x) => x.id === id)!;
          expect(e.step).toBeGreaterThanOrEqual(ev.step - 3);
        }
      }
    }
  });

  it('occlusion really removes events from the footage', () => {
    // Camera behind the aft shroud looking up the Forward Node spine at a far-side
    // capital fracture: the fracture is on frame but the solid spine blocks it.
    const ev = oracle.events.find((e) => e.id === 623)!; // fore capital fracture (3.1 s)
    expect(ev).toBeDefined();
    const target = new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z);
    const camera = new THREE.Vector3(0, 1200, -4000);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(camera, target, new THREE.Vector3(0, 1, 0)),
    );
    const sample = {
      t: 0,
      step: ev.step + 30,
      simTime: 0,
      position: [camera.x, camera.y, camera.z] as [number, number, number],
      rotation: [q.x, q.y, q.z, q.w] as [number, number, number, number],
      fov: 60,
      focus: 2000,
      speed: 420,
    };
    const frame = oracle.frameAt(sample.step);
    const analyticOnly = new CoverageTracker([ev], { useRaycast: false, structuralMeshes: meshes, keepEvaluations: true });
    const occluded = analyticOnly.observe(sample, frame, 1440 / 900);
    expect(occluded.occlusionChecks).toBeGreaterThan(0);
    expect(occluded.occlusionHits).toBe(occluded.occlusionChecks);
    expect(occluded.visibleEventIds).toHaveLength(0);

    // Control: with the occlusion proxies removed the same on-frame event reads.
    const proxies = OCCLUSION_PROXIES as { length: number } & unknown[];
    const saved = proxies.splice(0, proxies.length);
    try {
      const clear = new CoverageTracker([ev], { useRaycast: false, structuralMeshes: [], keepEvaluations: true });
      const visible = clear.observe(sample, frame, 1440 / 900);
      expect(visible.visibleEventIds).toEqual([ev.id]);
    } finally {
      proxies.push(...saved);
    }
  });

  it('framing heuristic rewards a centred, readable subject', () => {
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 2.5, 26000);
    cam.position.set(0, 0, 1000);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const centred = framingScore(cam, new THREE.Vector3(0, 0, 0), 200)!;
    const corner = framingScore(cam, new THREE.Vector3(500, 300, 0), 200)!;
    expect(centred.score).toBeGreaterThan(corner.score);
    expect(centred.score).toBeLessThanOrEqual(1);
  });
});

describe('STRINGENCY · exported shot-path manifests', () => {
  it('shipped evidence files exist and are internally consistent', () => {
    for (const file of ['path-a-shot-path.fixture.json', 'path-b-shot-path.fixture.json', 'source-replay.json', 'measured.json', 'preset-metrics.json', 'performance.json']) {
      const abs = path.join(EVIDENCE, file);
      expect(fs.existsSync(abs), file).toBe(true);
    }
    for (const file of ['path-a-shot-path.fixture.json', 'path-b-shot-path.fixture.json']) {
      const manifest = JSON.parse(fs.readFileSync(path.join(EVIDENCE, file), 'utf8'));
      expect(manifest.format).toBe('starsilk-shot-path-manifest');
      expect(manifest.version).toBe(1);
      expect(manifest.source.seed).toBe(SOURCE_REPLAY_SEQUENCE.seed);
      expect(manifest.source.sequenceEndStep).toBe(SOURCE_REPLAY_SEQUENCE.endStep);
      expect(manifest.source.sequenceStartStep).toBe(SOURCE_REPLAY_SEQUENCE.startStep);
      expect(manifest.source.endStep).toBeLessThanOrEqual(SOURCE_REPLAY_SEQUENCE.endStep);
      expect(manifest.sampleCount).toBe(manifest.samples.length);
      expect(manifest.durationSeconds).toBeGreaterThanOrEqual(30);
      expect(manifest.durationSeconds).toBeLessThanOrEqual(60);
      expect(manifest.keyframes.length).toBeGreaterThan(0);
      expect(manifest.metrics.heuristic).toBe(true);
      expect(manifest.metrics.eventCount).toBe(6);
      expect(manifest.perEvent).toHaveLength(6);
      expect(manifest.fixture).toBe(true);
      // editable keyframes: every keyframe is a well-formed transform
      for (const k of manifest.keyframes) {
        expect(k.position).toHaveLength(3);
        expect(k.rotation).toHaveLength(4);
        expect(k.fov).toBeGreaterThan(10);
      }
    }
    // The measured cost record must stay attached to a real comparison, not a claim.
    const perf = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'performance.json'), 'utf8'));
    expect(perf.evaluation.samples).toBeGreaterThan(1000);
    expect(perf.evaluation.beforeMsPerSample).toBeGreaterThan(perf.evaluation.afterMsPerSample);
    expect(perf.rewind.backwardsSeekMs).toBeLessThan(perf.rewind.beforeFullReplayMs);
    expect(perf.rewind.checkpoints).toBeGreaterThan(0);
    expect(perf.provenance).toMatch(/before/i);
    const measured = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'measured.json'), 'utf8'));
    expect(measured.note).toMatch(/heuristic/i);
    expect(measured.paths).toHaveLength(2);
    expect(measured.footage).toHaveLength(2);
    // Honest absences: at least one performance genuinely misses a source fracture.
    const absentCounts = measured.footage.map((f: { absent: unknown[] }) => f.absent.length);
    expect(Math.max(...absentCounts)).toBeGreaterThan(0);
  });

  it('a path manifest round-trips to a camera path without losing the performance', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'path-a-shot-path.fixture.json'), 'utf8'));
    const keyframes = manifest.keyframes as Array<{
      t: number;
      position: [number, number, number];
      rotation: [number, number, number, number];
      fov: number;
    }>;
    const cam = composeCameraMatrix(keyframes[0].position, keyframes[0].rotation, keyframes[0].fov, 16 / 9);
    expect(Number.isFinite(cam.fov)).toBe(true);
    expect(cam.fov).toBeCloseTo(keyframes[0].fov, 6);
    // The exported keyframes preserve the performed trajectory shape.
    const span = keyframes[keyframes.length - 1].t - keyframes[0].t;
    expect(span).toBeCloseTo(manifest.durationSeconds, 0);
  });
});
