import * as THREE from 'three';

export interface CameraShotSample {
  /** Recording clock, seconds from REC. */
  t: number;
  /** Source replay step at capture time (exact fixed-step index). */
  step: number;
  /** Source replay simTime at capture time (seconds). */
  simTime: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  /** Vertical field of view in degrees (focal length = fov). */
  fov: number;
  /** Focus distance in metres (renders as depth-of-field guide in review). */
  focus: number;
  /** Free-mode flight speed, metres/second (kept so a re-shoot feels identical). */
  speed: number;
}

export interface CameraPathManifest {
  format: 'starsilk-shot-path-manifest';
  version: 1;
  createdAt: string;
  performanceName: string;
  source: {
    sequenceId: string;
    label: string;
    seed: number;
    theater: string;
    mode: string;
    /** Performed range: first recorded source step. */
    startStep: number;
    /** Performed range: last recorded source step. */
    endStep: number;
    /** Full bounds of the authoritative source sequence this performance films. */
    sequenceStartStep: number;
    sequenceEndStep: number;
    sourceNote: string;
  };
  durationSeconds: number;
  sampleCount: number;
  sampleHz: number;
  startStep: number;
  endStep: number;
  /** Ordered keyframes (centre + bookends); full-rate samples ride along for fidelity. */
  keyframes: CameraShotSample[];
  samples: CameraShotSample[];
  editorial: {
    easing: 'linear';
    note: string;
  };
  metrics: CoverageSummary | null;
  /**
   * Aspect ratio the performance was analysed at. A performance shot at a
   * different aspect is re-measured rather than silently trusted.
   */
  recordedAspect?: number;
}

export interface CoverageSummary {
  heuristic: true;
  /** Aspect ratio the measurement was taken at. */
  aspect: number;
  /** 'raycast+analytic' includes authored-mesh raycasts; 'analytic' uses capsules only. */
  method: 'raycast+analytic' | 'analytic';
  visibleEventCount: number;
  eventCount: number;
  visibleFraction: number;
  meanFraming: number;
  p95Jerk: number;
  p95AngularRateDegPerSec: number;
  occlusionSamples: number;
  occlusionFraction: number;
  longestDarkGapSeconds: number;
  biggestJumpMetres: number;
}

export function manifestKeyframeStride(sampleHz: number): number {
  return Math.max(1, Math.round(sampleHz * 0.5));
}

export function composeCameraMatrix(
  position: [number, number, number],
  rotation: [number, number, number, number],
  fovDeg: number,
  aspect: number,
): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(fovDeg, aspect, 2.5, 26000);
  cam.position.set(position[0], position[1], position[2]);
  cam.quaternion.set(rotation[0], rotation[1], rotation[2], rotation[3]).normalize();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

/**
 * Re-uses one camera object across a whole path evaluation. Constructing a
 * PerspectiveCamera per sample costs ~37 us on this machine, which dominates a
 * 1,021-sample take. Same three.js math, same numbers, no allocation.
 */
export function applyCameraPose(
  cam: THREE.PerspectiveCamera,
  position: [number, number, number],
  rotation: [number, number, number, number],
  fovDeg: number,
  aspect: number,
): THREE.PerspectiveCamera {
  cam.position.set(position[0], position[1], position[2]);
  cam.quaternion.set(rotation[0], rotation[1], rotation[2], rotation[3]).normalize();
  if (cam.fov !== fovDeg) cam.fov = fovDeg;
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

/** Frustum for the current pose; built once per sample, not once per subject. */
export function frustumOf(cam: THREE.PerspectiveCamera): THREE.Frustum {
  cam.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
  );
}

export function isPointVisible(
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3,
  frustum: THREE.Frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  ),
  ndc = new THREE.Vector3(),
): boolean {
  ndc.copy(point).project(camera);
  if (ndc.z > 1 || ndc.z < -1) return false;
  return ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1 && frustum.containsPoint(point);
}

export interface FramingScore {
  /** Metres from frame centre at the subject plane. */
  offsetMetres: number;
  /** Half-width/height of the visible frame at subject distance. */
  halfWidth: number;
  halfHeight: number;
  /** Apparent subject diameter as a fraction of frame height. */
  sizeFraction: number;
  score: number;
}

/**
 * Heuristic composition score in [0,1] that rewards a subject that is on-frame,
 * near the centre third, and large enough to read. This is a measurement of the
 * performed framing, NOT an artistic judgement.
 */
export function framingScore(
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3,
  subjectRadius: number,
): FramingScore | null {
  const ndc = point.clone().project(camera);
  if (ndc.z > 1 || ndc.z < -1 || Math.abs(ndc.x) > 1.6 || Math.abs(ndc.y) > 1.6) return null;
  const dist = camera.position.distanceTo(point);
  const halfHeight = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const halfWidth = halfHeight * camera.aspect;
  const offsetX = ndc.x * halfWidth;
  const offsetY = ndc.y * halfHeight;
  const offsetMetres = Math.hypot(offsetX, offsetY);
  const sizeFraction = (subjectRadius * 2) / (halfHeight * 2);
  const centring = Math.max(0, 1 - offsetMetres / Math.max(1, Math.hypot(halfWidth, halfHeight)));
  const readability = Math.max(0, Math.min(1, sizeFraction / 0.16));
  const oversizing = sizeFraction > 0.55 ? 0.55 / sizeFraction : 1;
  const score = Math.max(0, Math.min(1, centring * (0.35 + 0.65 * readability) * oversizing));
  return { offsetMetres, halfWidth, halfHeight, sizeFraction, score };
}

export function segmentIntersectsSphere(
  from: THREE.Vector3,
  to: THREE.Vector3,
  center: THREE.Vector3,
  radius: number,
): boolean {
  const dir = new THREE.Vector3().subVectors(to, from);
  const lenSq = dir.lengthSq();
  if (lenSq < 1e-6) return from.distanceTo(center) <= radius;
  const t = THREE.MathUtils.clamp(
    new THREE.Vector3().subVectors(center, from).dot(dir) / lenSq,
    0,
    1,
  );
  const closest = from.clone().addScaledVector(dir, t);
  return closest.distanceTo(center) <= radius;
}
