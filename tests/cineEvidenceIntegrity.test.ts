import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BAKED_PRESET_METRICS } from '../src/cine/bakedPresetMetrics';
import { PRESET_PATHS } from '../src/cine/presetPaths';
import { MAX_RECORD_SECONDS, poseAt, ShotRecorder } from '../src/cine/recorder';
import { manifestKeyframeStride } from '../src/cine/projection';

/**
 * Shipped cinematography evidence has to stay shipped evidence.
 *
 * A review pass used to write the viewer's aspect and its own re-measurement
 * back into `PRESET_PATHS[i].metrics`, which meant the documented 1.6 figures
 * silently changed for the rest of the session. These tests pin the canonical
 * numbers and the review clock against that class of defect.
 */
describe('STRINGENCY · shipped evidence is immutable', () => {
  const evidenceDir = path.resolve('docs/cine/evidence');

  it('preset metrics on disk still match the baked module the runtime uses', () => {
    const file = JSON.parse(readFileSync(path.join(evidenceDir, 'preset-metrics.json'), 'utf8')) as {
      paths: Array<{ name: string; summary: { visibleEventCount: number; meanFraming: number; aspect: number } }>;
    };
    expect(file.paths).toHaveLength(BAKED_PRESET_METRICS.length);
    for (const [i, baked] of BAKED_PRESET_METRICS.entries()) {
      const onDisk = file.paths[i];
      expect(onDisk.name).toBe(baked.name);
      expect(onDisk.summary.visibleEventCount).toBe(baked.metrics.visibleEventCount);
      expect(onDisk.summary.meanFraming).toBeCloseTo(baked.metrics.meanFraming, 6);
      // The canonical analysis frame is 1.6 (1440x900) and must stay that way.
      expect(onDisk.summary.aspect).toBeCloseTo(1.6, 6);
      expect(baked.recordedAspect).toBeCloseTo(1.6, 6);
    }
  });

  it('the manifests the runtime ships carry the documented figures', () => {
    // At module load PRESET_PATHS have metrics: null; the experience applies the
    // baked evidence on boot, exactly as this does.
    const shipped = PRESET_PATHS.map((p, i) => ({
      ...p,
      metrics: BAKED_PRESET_METRICS[i].metrics,
      recordedAspect: BAKED_PRESET_METRICS[i].recordedAspect,
    }));
    for (const manifest of shipped) {
      expect(manifest.recordedAspect, manifest.performanceName).toBeCloseTo(1.6, 6);
      expect(manifest.metrics.aspect).toBeCloseTo(1.6, 6);
      expect(manifest.metrics.heuristic).toBe(true);
    }
    // A captures everything; B is honestly missing one fracture. Both facts are
    // documented, so neither may drift.
    expect(shipped[0].metrics.visibleEventCount).toBe(6);
    expect(shipped[1].metrics.visibleEventCount).toBe(5);
    // And the raw manifests must NOT be pre-populated with a different aspect.
    for (const raw of PRESET_PATHS) {
      expect(raw.metrics === null || raw.metrics.aspect === 1.6).toBe(true);
    }
  });
});

describe('STRINGENCY · recorded times describe real frames', () => {
  it('a clamped frame stretches take time, and the recorder follows it', () => {
    // Wall-clock stamps over-count when frames are clamped (tab backgrounded, a
    // long hitch): 20 nominal 16.7 ms frames of take time plus one 500 ms stall.
    const recorder = new ShotRecorder();
    let takeClock = 0;
    let frames = 0;
    for (let i = 0; i < 20; i++) {
      takeClock += 1 / 30;
      if (recorder.feed(takeClock, i, i / 60, [0, 0, 0], [0, 0, 0, 1], 52, 100, 420)) frames++;
    }
    const beforeStall = recorder.duration;
    // The stall: the frame loop clamps the step to 0.1 s, so take time advances
    // 0.1 s while wall time advanced 0.5 s.
    takeClock += 0.1;
    recorder.feed(takeClock, 20, 20 / 60, [0, 0, 0], [0, 0, 0, 1], 52, 100, 420);
    expect(recorder.duration - beforeStall).toBeCloseTo(0.1, 3);
    expect(frames).toBeGreaterThan(15);
    expect(recorder.duration).toBeLessThan(MAX_RECORD_SECONDS);
  });

  it('take time never goes backwards and never exceeds the cap', () => {
    const recorder = new ShotRecorder();
    let takeClock = 0;
    for (let i = 0; i < 90 * 60; i++) {
      takeClock += 1 / 60;
      recorder.feed(takeClock, i, i / 60, [0, 0, 0], [0, 0, 0, 1], 52, 100, 420);
    }
    expect(recorder.duration).toBeLessThanOrEqual(MAX_RECORD_SECONDS + 1e-6);
    for (let i = 1; i < recorder.samples.length; i++) {
      expect(recorder.samples[i].t).toBeGreaterThan(recorder.samples[i - 1].t);
    }
  });
});

describe('STRINGENCY · the review clock stays on the performed path', () => {
  const samples = PRESET_PATHS[0].samples;
  const duration = PRESET_PATHS[0].durationSeconds;

  it('snapping to the sampled pose does not change the displayed time', () => {
    for (const t of [0, 0.25, 3.1, 12.7, 20.1, 33.9]) {
      const pose = poseAt(samples, t)!;
      // Review writes the pose time back to its clock; that must be a fixed point.
      expect(poseAt(samples, pose.t)!.t).toBeCloseTo(pose.t, 9);
      expect(poseAt(samples, pose.t)!.position).toEqual(pose.position);
      expect(Math.abs(pose.t - t)).toBeLessThan(1 / 30);
    }
  });

  it('frame-around-the-clock does not accumulate drift', () => {
    // Simulate the real review loop: 60 fps, writing pose.t back each frame.
    let t = 0;
    const step = 1 / 60;
    const trace: number[] = [];
    while (t < duration) {
      const pose = poseAt(samples, t)!;
      expect(Math.abs(pose.t - t)).toBeLessThan(1 / 30);
      t = pose.t + step;
      trace.push(t);
    }
    // The interpolated clock must not fall behind the real one by more than half
    // a sample across a whole take.
    expect(trace[trace.length - 1]).toBeGreaterThan(duration - 1 / 30);
    // Monotonic: a review that runs forward never steps backwards.
    for (let i = 1; i < trace.length; i++) expect(trace[i]).toBeGreaterThanOrEqual(trace[i - 1]);
  });

  it('the take is replayable from the last instant back to zero', () => {
    const end = poseAt(samples, duration)!;
    const start = poseAt(samples, 0)!;
    expect(end.step).toBeGreaterThan(start.step);
    expect(poseAt(samples, 0)!.step).toBe(0);
    // Review at the end then "play" must have somewhere to go.
    expect(end.t).toBeCloseTo(duration, 6);
    expect(poseAt(samples, 0)!.t).toBe(0);
  });

  it('exported keyframes are on the same path the samples describe', () => {
    const stride = manifestKeyframeStride(30);
    const keyframes = samples.filter((_, i) => i % stride === 0 || i === samples.length - 1);
    expect(keyframes.length).toBeGreaterThan(10);
    for (const k of keyframes) {
      const pose = poseAt(samples, k.t)!;
      expect(pose.position[0]).toBeCloseTo(k.position[0], 3);
      expect(pose.position[1]).toBeCloseTo(k.position[1], 3);
      expect(pose.fov).toBeCloseTo(k.fov, 3);
    }
  });
});
