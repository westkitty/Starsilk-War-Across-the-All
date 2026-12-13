import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CAMERA_BOUNDS,
  discreteStations,
  distanceForFill,
  insideAnyShell,
  NODE_SUBJECT_HALF_HEIGHT,
  resolveShells,
} from '../src/cine/stations';
import { PHAROS_ECLIPSE_POS } from '../src/sim/pharosSystem';

/**
 * A camera station is only useful if the subject is actually in shot and the
 * camera is actually outside the structure. The previous hand-placed set failed
 * both, so these are measured, not asserted by eye.
 */
describe('STRINGENCY · discrete stations frame the node', () => {
  const stations = discreteStations();

  it('ships eight stations with their authored names', () => {
    expect(stations).toHaveLength(8);
    expect(new Set(stations.map((s) => s.label)).size).toBe(8);
    for (const s of stations) {
      expect(s.label.length).toBeGreaterThan(3);
      expect(s.hint.length).toBeGreaterThan(10);
      expect(s.fov).toBeGreaterThanOrEqual(18);
      expect(s.fov).toBeLessThanOrEqual(86);
    }
  });

  it('never sits inside a solid volume', () => {
    for (const s of stations) {
      expect(insideAnyShell(s.position), s.label).toBe(false);
    }
  });

  it('stays inside the free-camera envelope', () => {
    for (const s of stations) {
      const p = s.position;
      expect(p.x, s.label).toBeGreaterThanOrEqual(CAMERA_BOUNDS.x[0]);
      expect(p.x).toBeLessThanOrEqual(CAMERA_BOUNDS.x[1]);
      expect(p.y, s.label).toBeGreaterThanOrEqual(CAMERA_BOUNDS.y[0]);
      expect(p.y).toBeLessThanOrEqual(CAMERA_BOUNDS.y[1]);
      expect(p.z, s.label).toBeGreaterThanOrEqual(CAMERA_BOUNDS.z[0]);
      expect(p.z).toBeLessThanOrEqual(CAMERA_BOUNDS.z[1]);
    }
  });

  it('always frames the node — the whole structure fits the frame', () => {
    for (const s of stations) {
      // Old set: 5 of 8 put the node at 104-168 % of frame height, so the
      // "shot" was a wall of hull. Nothing may exceed 100 % now.
      expect(s.fill, s.label).toBeGreaterThan(0.2);
      expect(s.fill, s.label).toBeLessThanOrEqual(1.0);
    }
  });

  it('keeps a deliberate spread of shot sizes rather than one distance', () => {
    const fills = stations.map((s) => s.fill);
    expect(Math.min(...fills)).toBeLessThan(0.45);
    expect(Math.max(...fills)).toBeGreaterThan(0.85);
    const ranges = stations.map((s) => s.position.distanceTo(s.target));
    expect(Math.max(...ranges) / Math.min(...ranges)).toBeGreaterThan(1.4);
  });

  it('the eclipse corridor station actually has the eclipse in frame', () => {
    const corridor = stations.find((s) => s.label === 'Eclipse corridor');
    expect(corridor).toBeTruthy();
    const camera = new THREE.PerspectiveCamera(corridor!.fov, 1.6, 2.5, 26000);
    camera.position.copy(corridor!.position);
    camera.lookAt(corridor!.target);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const ndc = new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z).project(camera);
    expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    expect(ndc.z).toBeGreaterThan(-1);
    expect(ndc.z).toBeLessThan(1);
  });

  it('framing maths matches the perspective it claims', () => {
    for (const fov of [30, 46, 60, 80]) {
      const d = distanceForFill(fov, NODE_SUBJECT_HALF_HEIGHT, 0.5);
      const halfFrame = d * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
      expect(NODE_SUBJECT_HALF_HEIGHT / halfFrame).toBeCloseTo(0.5, 6);
    }
  });

  it('resolveShells settles across overlapping volumes', () => {
    // A point in the overlap of the fore collar and the citadel volumes: pushing
    // out of one must not leave it inside the other.
    const inside = new THREE.Vector3(0, 1200, 460);
    const resolved = resolveShells(inside);
    expect(insideAnyShell(resolved)).toBe(false);
    // A clear point is left exactly where it was.
    const clear = new THREE.Vector3(3000, 3000, 3000);
    expect(resolveShells(clear).distanceTo(clear)).toBeLessThan(1e-9);
  });
});
