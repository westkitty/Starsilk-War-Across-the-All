import * as THREE from 'three';
import {
  applyCameraPose,
  framingScore,
  frustumOf,
  isPointVisible,
  type CameraShotSample,
  type CoverageSummary,
  type FramingScore,
} from './projection';
import type { FootageEvent, ReplayFrame } from './sourceReplay';

/**
 * Solid ocular occluders as analytic capsules (axis segments + radius).
 *
 * The Forward Node rings are hollow tori, so they are NOT modelled as spheres —
 * doing so would report a camera sitting inside a ring as "occluded" when it can
 * see straight out. Ring/strut occlusion is measured by raycasting the authored
 * meshes instead. Only the solid axial spine and heavy capital hulls are capsules.
 */
export interface OccluderCapsule {
  name: string;
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
}

export const OCCLUSION_PROXIES: ReadonlyArray<OccluderCapsule> = (() => {
  const node = new THREE.Vector3(0, 1200, -420);
  return [
    {
      name: 'Forward Node axial spine',
      a: node.clone().add(new THREE.Vector3(0, 0, -1320)),
      b: node.clone().add(new THREE.Vector3(0, 0, 1280)),
      radius: 150,
    },
  ];
})();

function segmentSegmentDistance(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3): number {
  const d1 = new THREE.Vector3().subVectors(q1, p1);
  const d2 = new THREE.Vector3().subVectors(q2, p2);
  const r = new THREE.Vector3().subVectors(p1, p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  const c = d1.dot(r);
  const b = d1.dot(d2);
  const denom = a * e - b * b;
  let s = denom > 1e-6 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
  let t = (b * s + f) / Math.max(1e-6, e);
  if (t < 0) {
    t = 0;
    s = THREE.MathUtils.clamp(-c / Math.max(1e-6, a), 0, 1);
  } else if (t > 1) {
    t = 1;
    s = THREE.MathUtils.clamp((b - c) / Math.max(1e-6, a), 0, 1);
  }
  const closest1 = p1.clone().addScaledVector(d1, s);
  const closest2 = p2.clone().addScaledVector(d2, t);
  return closest1.distanceTo(closest2);
}

function capsuleOccludes(
  capsule: OccluderCapsule,
  camera: THREE.Vector3,
  target: THREE.Vector3,
  targetRadius: number,
): boolean {
  const distance = segmentSegmentDistance(camera, target, capsule.a, capsule.b);
  if (distance > capsule.radius) return false;
  // A subject whose centre sits inside the capsule's own volume is not occluded by
  // it (it is embedded in the structure, so it is never separately visible anyway).
  const targetToAxis = segmentSegmentDistance(target, target, capsule.a, capsule.b);
  void targetRadius;
  return targetToAxis > capsule.radius;
}

const GRID_SIZE_XZ = 64;
const GRID_SIZE_Y = 32;
const FIELD_MIN = new THREE.Vector3(-3600, 0, -2600);
const FIELD_MAX = new THREE.Vector3(3600, 2600, 2600);

interface VesselCell {
  center: THREE.Vector3;
  radius: number;
}

/** Coarse voxel grid over the filmed volume so occlusion stays cheap per sample. */
export class OccluderVoxelGrid {
  private cells = new Map<number, VesselCell[]>();

  constructor(frame: ReplayFrame | null) {
    if (!frame) return;
    for (const v of frame.vessels) {
      if (!v.alive) continue;
      if (v.radius < 60) continue;
      const key = this.keyOf(v.position.x, v.position.y, v.position.z);
      if (key === null) continue;
      const list = this.cells.get(key) ?? [];
      list.push({ center: new THREE.Vector3(v.position.x, v.position.y, v.position.z), radius: v.radius * 1.6 });
      this.cells.set(key, list);
    }
  }

  private keyOf(x: number, y: number, z: number): number | null {
    const tx = Math.floor(((x - FIELD_MIN.x) / (FIELD_MAX.x - FIELD_MIN.x)) * GRID_SIZE_XZ);
    const tz = Math.floor(((z - FIELD_MIN.z) / (FIELD_MAX.z - FIELD_MIN.z)) * GRID_SIZE_XZ);
    const ty = Math.floor(((y - FIELD_MIN.y) / (FIELD_MAX.y - FIELD_MIN.y)) * GRID_SIZE_Y);
    if (tx < 0 || tx >= GRID_SIZE_XZ || tz < 0 || tz >= GRID_SIZE_XZ || ty < 0 || ty >= GRID_SIZE_Y) return null;
    return (ty * GRID_SIZE_XZ + tz) * GRID_SIZE_XZ + tx;
  }

  /** True when the straight sight-line to the subject passes through scene geometry. */
  public occluded(
    camera: THREE.Vector3,
    target: THREE.Vector3,
    targetRadius: number,
    structuralMeshes: THREE.Object3D[],
  ): boolean {
    for (const proxy of OCCLUSION_PROXIES) {
      if (capsuleOccludes(proxy, camera, target, targetRadius)) return true;
    }

    const steps = 6;
    const tmp = new THREE.Vector3();
    for (let s = 1; s < steps; s++) {
      tmp.copy(camera).lerp(target, s / steps);
      const key = this.keyOf(tmp.x, tmp.y, tmp.z);
      if (key === null) continue;
      const local = this.cells.get(key);
      if (!local) continue;
      for (const cell of local) {
        if (tmp.distanceTo(cell.center) <= cell.radius) {
          if (cell.center.distanceTo(target) > targetRadius + cell.radius) return true;
        }
      }
    }

    if (structuralMeshes.length > 0 && this.rayHitsStructure(camera, target, structuralMeshes)) return true;
    return false;
  }

  private readonly ray = new THREE.Raycaster();
  private readonly rayDir = new THREE.Vector3();

  private rayHitsStructure(camera: THREE.Vector3, target: THREE.Vector3, meshes: THREE.Object3D[]): boolean {
    this.rayDir.subVectors(target, camera).normalize();
    this.ray.set(camera, this.rayDir);
    this.ray.near = 0;
    this.ray.far = 12000;
    const hits = this.ray.intersectObjects(meshes, false);
    return hits.length > 0;
  }
}

export type { CoverageSummary, CameraShotSample, CameraPathManifest } from './projection';

export interface EvaluatedSample {
  t: number;
  step: number;
  visibleEventIds: number[];
  visibleBreakdown: Array<{ id: number; label: string; framing: FramingScore }>;
  occlusionChecks: number;
  occlusionHits: number;
  angularRateDegPerSec: number;
  jerk: number;
  focusError: number;
}

/** Readability gates for an event to count as "in the footage". */
export const MIN_SUBJECT_FRACTION = 0.05;
export const MAX_SUBJECT_FRACTION = 1.6;
export const MIN_FRAMING_SCORE = 0.22;

export interface TrackerOptions {
  /** Raycast against authored structure in addition to the analytic proxies. */
  useRaycast: boolean;
  structuralMeshes: THREE.Object3D[];
  /** Retain per-sample evaluations (offline evidence); live sessions keep the tail only. */
  keepEvaluations: boolean;
}

/**
 * Measures what a camera path actually captured against ground truth.
 * Every number is a scene-data heuristic; none of it asserts artistic quality.
 */
export class CoverageTracker {
  private readonly evaluations: EvaluatedSample[] = [];
  private prevQuat: THREE.Quaternion | null = null;
  private prevPrevQuat: THREE.Quaternion | null = null;
  private prevTime = 0;
  private prevPrevTime = 0;

  constructor(
    public readonly events: FootageEvent[],
    private readonly options: TrackerOptions,
  ) {}

  /** Clears per-sample evaluations and angular derivatives between performances. */
  public reset(): void {
    this.evaluations.length = 0;
    this.prevQuat = null;
    this.prevPrevQuat = null;
    this.prevTime = 0;
    this.prevPrevTime = 0;
  }

  private lastAspect = 0;

  /** Aspect ratio of the most recent observation (lets a live pass be re-used). */
  public get observedAspect(): number {
    return this.lastAspect;
  }

  /**
   * One camera, one frustum, one voxel grid per sample. The previous version
   * allocated a PerspectiveCamera (and a Frustum) for every subject on every
   * sample: ~37 us of the ~94 us per-sample budget went to object construction.
   * The maths is untouched — same projection matrix, same gates, same output.
   */
  private readonly evalCamera = new THREE.PerspectiveCamera(52, 1, 2.5, 26000);
  private readonly cameraPos = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  private readonly ndcScratch = new THREE.Vector3();

  public observe(sample: CameraShotSample, frame: ReplayFrame | null, aspect: number): EvaluatedSample {
    this.lastAspect = aspect;
    const cam = applyCameraPose(this.evalCamera, sample.position, sample.rotation, sample.fov, aspect);
    const frustum = frustumOf(cam);
    const cameraPos = this.cameraPos.set(sample.position[0], sample.position[1], sample.position[2]);
    const grid = new OccluderVoxelGrid(frame);
    const visibleBreakdown: Array<{ id: number; label: string; framing: FramingScore }> = [];
    let occlusionChecks = 0;
    let occlusionHits = 0;

    for (const ev of this.events) {
      const point = this.probe.set(ev.position.x, ev.position.y, ev.position.z);
      if (!isPointVisible(cam, point, frustum, this.ndcScratch)) continue;
      const framing = framingScore(cam, point, ev.coverageRadius);
      // Only count an event once it actually exists, and only when it reads on frame.
      if (sample.step < ev.step - 3) continue;
      if (!framing || framing.offsetMetres > Math.hypot(framing.halfWidth, framing.halfHeight)) continue;
      if (framing.sizeFraction < MIN_SUBJECT_FRACTION || framing.sizeFraction > MAX_SUBJECT_FRACTION) continue;
      if (framing.score < MIN_FRAMING_SCORE) continue;
      occlusionChecks++;
      const blocked = grid.occluded(
        cameraPos,
        point,
        ev.coverageRadius,
        this.options.useRaycast ? this.options.structuralMeshes : [],
      );
      if (blocked) {
        occlusionHits++;
        continue;
      }
      visibleBreakdown.push({ id: ev.id, label: ev.label, framing });
    }

    const quat = new THREE.Quaternion(sample.rotation[0], sample.rotation[1], sample.rotation[2], sample.rotation[3]).normalize();
    let angularRate = -1;
    let jerk = -1;
    if (this.prevQuat) {
      const dt = Math.max(1e-3, sample.t - this.prevTime);
      const angle = this.prevQuat.angleTo(quat);
      angularRate = THREE.MathUtils.radToDeg(angle) / dt;
      if (this.prevPrevQuat) {
        const prevAngle = this.prevPrevQuat.angleTo(this.prevQuat);
        const prevDt = Math.max(1e-3, this.prevTime - this.prevPrevTime);
        const rateNow = THREE.MathUtils.radToDeg(angle) / dt;
        const ratePrev = THREE.MathUtils.radToDeg(prevAngle) / prevDt;
        // Deg/s^3. Kept in deg/s^3 so editorial keys and hand-flown takes compare directly.
        jerk = (Math.abs(rateNow - ratePrev) / dt);
      }
    }
    if (this.prevQuat) this.prevPrevQuat = this.prevQuat.clone();
    this.prevQuat = quat;
    this.prevPrevTime = this.prevTime;
    this.prevTime = sample.t;

    const focusError = Math.abs(cam.position.distanceTo(nearestSubjectTarget(cam, this.events)) - sample.focus);
    const evaluated: EvaluatedSample = {
      t: sample.t,
      step: sample.step,
      visibleEventIds: visibleBreakdown.map((b) => b.id),
      visibleBreakdown,
      occlusionChecks,
      occlusionHits,
      angularRateDegPerSec: angularRate < 0 ? -1 : Number(angularRate.toFixed(2)),
      jerk: jerk < 0 ? -1 : Number(jerk.toFixed(3)),
      focusError: Number.isFinite(focusError) ? Number(focusError.toFixed(1)) : 0,
    };
    if (this.options.keepEvaluations) this.evaluations.push(evaluated);
    return evaluated;
  }

  public getEvaluations(): readonly EvaluatedSample[] {
    return this.evaluations;
  }

  public summarize(samples: CameraShotSample[]): CoverageSummary {
    const visibleIds = new Set<number>();
    let occlusionChecks = 0;
    let occlusionHits = 0;
    let framingSum = 0;
    let framingCount = 0;
    let lastVisibleTime: number | null = null;
    let longestDarkGap = 0;
    const angular: number[] = [];
    const jerks: number[] = [];

    for (const ev of this.evaluations) {
      ev.visibleEventIds.forEach((id) => visibleIds.add(id));
      occlusionChecks += ev.occlusionChecks;
      occlusionHits += ev.occlusionHits;
      for (const b of ev.visibleBreakdown) {
        framingSum += b.framing.score;
        framingCount++;
      }
      if (ev.visibleEventIds.length > 0) {
        lastVisibleTime = ev.t;
      } else if (lastVisibleTime !== null) {
        longestDarkGap = Math.max(longestDarkGap, ev.t - lastVisibleTime);
      }
      if (ev.angularRateDegPerSec >= 0) angular.push(ev.angularRateDegPerSec);
      if (ev.jerk >= 0) jerks.push(ev.jerk);
    }

    const step = Math.max(1, Math.round(samples.length / 400));
    let biggestJump = 0;
    for (let i = step; i < samples.length; i += step) {
      const a = samples[i - step];
      const b = samples[i];
      biggestJump = Math.max(
        biggestJump,
        Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]),
      );
    }

    return {
      heuristic: true,
      aspect: Number(this.lastAspect.toFixed(4)),
      method: this.options.useRaycast ? 'raycast+analytic' : 'analytic',
      visibleEventCount: visibleIds.size,
      eventCount: this.events.length,
      visibleFraction: this.events.length === 0 ? 0 : Number((visibleIds.size / this.events.length).toFixed(3)),
      meanFraming: framingCount === 0 ? 0 : Number((framingSum / framingCount).toFixed(3)),
      p95Jerk: percentile(jerks, 0.95),
      p95AngularRateDegPerSec: percentile(angular, 0.95),
      occlusionSamples: occlusionChecks,
      occlusionFraction: occlusionChecks === 0 ? 0 : Number((occlusionHits / occlusionChecks).toFixed(3)),
      longestDarkGapSeconds: Number(longestDarkGap.toFixed(2)),
      biggestJumpMetres: Number(biggestJump.toFixed(1)),
    };
  }
}

function nearestSubjectTarget(cam: THREE.PerspectiveCamera, events: FootageEvent[]): THREE.Vector3 {
  let best: THREE.Vector3 | null = null;
  let bestD = Infinity;
  const ndc = new THREE.Vector3();
  for (const ev of events) {
    const p = new THREE.Vector3(ev.position.x, ev.position.y, ev.position.z);
    ndc.copy(p).project(cam);
    if (ndc.z > 1 || ndc.z < -1 || Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue;
    const d = cam.position.distanceTo(p);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best ?? new THREE.Vector3(0, 1200, -420);
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Number(sorted[idx].toFixed(3));
}
