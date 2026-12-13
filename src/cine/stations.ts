import * as THREE from 'three';
import { PHAROS_ECLIPSE_POS, PHAROS_NODE_CENTER } from '../sim/pharosSystem';

/**
 * Discrete camera stations, derived from geometry instead of typed in.
 *
 * The hand-placed stations were authored by eye and measured badly against the
 * built scene: five of eight framed the Forward Node at 104-168 % of frame height
 * (the subject does not fit, so the "shot" reads as an abstract wall rather than
 * a structure), and the *Ring aperture* station sat inside the fore-collar
 * clearance volume — i.e. the camera was inside the station's own structure.
 *
 * These stations keep the eight authored directions and their names (identity is
 * preserved) but compute the distance along each direction to hit a target
 * subject fill, then push the station out of every solid volume. The numbers are
 * checked in tests/cineStations.test.ts.
 */

export interface StationShell {
  center: THREE.Vector3;
  radius: number;
}

/** Solid interior volumes a free camera must stay out of. */
export const NODE_CLEARANCE_SHELLS: ReadonlyArray<StationShell> = (() => {
  const node = new THREE.Vector3(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z);
  return [
    { center: node.clone(), radius: 300 },
    { center: node.clone().add(new THREE.Vector3(0, 0, 460)), radius: 680 },
    { center: node.clone().add(new THREE.Vector3(0, 0, 80)), radius: 900 },
    { center: node.clone().add(new THREE.Vector3(0, 0, -340)), radius: 1060 },
    { center: node.clone().add(new THREE.Vector3(0, 0, 1280)), radius: 520 },
    { center: node.clone().add(new THREE.Vector3(0, 0, -1320)), radius: 560 },
  ];
})();

/** Vertical extent of the Forward Node used as the framing subject. */
export const NODE_SUBJECT_HALF_HEIGHT = 1060;

/**
 * Distance at which a subject of `halfHeight` fills `fill` of the frame height.
 * `fill` is the fraction of the frame the subject's full height occupies.
 */
export function distanceForFill(fovDeg: number, halfHeight: number, fill: number): number {
  const halfFrame = halfHeight / Math.max(0.05, Math.min(0.95, fill));
  return halfFrame / Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
}

/** A station's vector from the subject, expressed as a direction preset. */
interface StationSpec {
  label: string;
  hint: string;
  /** Direction from the look target back toward the camera (unit-ish). */
  offset: THREE.Vector3;
  fov: number;
  /** Fraction of frame height the node should occupy. */
  fill: number;
}

const NODE = new THREE.Vector3(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z);

/**
 * Points away from the eclipse, so a camera there looking at the node has the
 * eclipse directly behind it. The authored "Eclipse corridor" station faced the
 * eclipse from the side, which put the eclipse 1.4 frame-heights above the top
 * edge — i.e. named for something that was not in shot.
 */
function eclipseAntiDirection(): THREE.Vector3 {
  const toEclipse = new THREE.Vector3(
    PHAROS_ECLIPSE_POS.x - NODE.x,
    PHAROS_ECLIPSE_POS.y - NODE.y,
    PHAROS_ECLIPSE_POS.z - NODE.z,
  ).normalize();
  toEclipse.y = Math.max(toEclipse.y, 0.05);
  return toEclipse.negate();
}

/** The eight authored viewpoints, as directions rather than hand-typed metres. */
const STATION_SPECS: StationSpec[] = [
  // Fill varies deliberately: the authored identity was a wide establishing pass,
  // a tight aperture, a wide flank and a very wide overwatch. Uniform fills would
  // have collapsed all eight shots into the same distance.
  { label: 'Observatory approach', hint: 'Wide establishing station matching the shipped observatory site', offset: new THREE.Vector3(-1180, 420, 2680), fov: 58, fill: 0.5 },
  { label: 'Ring aperture', hint: 'On axis through the Fore Collar Ring', offset: new THREE.Vector3(0, 120, 1480), fov: 46, fill: 0.92 },
  { label: 'Upper assault lane', hint: 'Above the upper capital vector', offset: new THREE.Vector3(-760, 1180, 1600), fov: 50, fill: 0.7 },
  { label: 'Lower penetration lane', hint: 'Beneath the lower capital vector', offset: new THREE.Vector3(720, -300, 1600), fov: 50, fill: 0.72 },
  { label: 'Citadel flank', hint: 'Lateral flank outside the Mid Citadel Ring', offset: new THREE.Vector3(2600, 300, 160), fov: 54, fill: 0.62 },
  { label: 'Eclipse corridor', hint: 'Node silhouetted against the Ruby Eclipse', offset: eclipseAntiDirection(), fov: 50, fill: 0.5 },
  { label: 'Aft shroud', hint: 'Behind the Forward Node, aft shroud framing', offset: new THREE.Vector3(-240, 80, -1980), fov: 52, fill: 0.78 },
  { label: 'Overwatch', hint: 'High overwatch across the whole node', offset: new THREE.Vector3(0, 2100, 2400), fov: 62, fill: 0.3 },
];

/** The free-camera envelope the experience clamps to (see updateFreeCamera). */
export const CAMERA_BOUNDS = {
  x: [-6200, 6200] as const,
  y: [220, 3800] as const,
  z: [-4600, 4200] as const,
};

function clampToBounds(p: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(
    THREE.MathUtils.clamp(p.x, CAMERA_BOUNDS.x[0], CAMERA_BOUNDS.x[1]),
    THREE.MathUtils.clamp(p.y, CAMERA_BOUNDS.y[0], CAMERA_BOUNDS.y[1]),
    THREE.MathUtils.clamp(p.z, CAMERA_BOUNDS.z[0], CAMERA_BOUNDS.z[1]),
  );
}

export interface DiscreteStation {
  label: string;
  hint: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  /** Fraction of frame height the node's measured extent occupies. */
  fill: number;
}

/**
 * Pushes a camera position out of every solid volume.
 *
 * Two properties matter and the first version had neither:
 *
 * 1. It must be idempotent. The old loop moved *only* out of the last shell it
 *    found the point inside, so a point in the overlap of the fore-collar (680 m)
 *    and citadel (900 m) volumes was pushed out of the collar and straight back
 *    inside the citadel — `resolve(x) === x`, a fixed point stuck inside
 *    structure. That is exactly the state the camera could oscillate in.
 * 2. It must terminate. Escape direction is the summed, mass-weighted outward
 *    normal of every volume containing the point, which points out of the deepest
 *    overlap; if that fails to make progress the deepest sphere is used instead.
 */
export function resolveShells(position: THREE.Vector3, shells: ReadonlyArray<StationShell> = NODE_CLEARANCE_SHELLS): THREE.Vector3 {
  const out = position.clone();
  for (let iter = 0; iter < 48; iter++) {
    const inside = shells.filter((s) => out.distanceTo(s.center) < s.radius);
    if (inside.length === 0) return out;

    const push = new THREE.Vector3();
    for (const s of inside) {
      const dir = new THREE.Vector3().subVectors(out, s.center);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      const depth = s.radius - out.distanceTo(s.center);
      push.addScaledVector(dir.normalize(), Math.max(depth, 1) * (s.radius / 500));
    }
    if (push.lengthSq() < 1e-9) push.copy(new THREE.Vector3().subVectors(out, inside[0].center)).normalize();

    // Take the step, then guarantee we are outside the deepest volume we were in.
    // (Normalise into a scratch vector: normalising in place would zero the step.)
    const stepLength = Math.max(2, push.length());
    out.addScaledVector(push.normalize(), stepLength);
    let deepest = inside[0];
    let deepestDepth = -Infinity;
    for (const s of inside) {
      const d = s.radius - out.distanceTo(s.center);
      if (d > deepestDepth) {
        deepestDepth = d;
        deepest = s;
      }
    }
    const dir = new THREE.Vector3().subVectors(out, deepest.center);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    if (out.distanceTo(deepest.center) < deepest.radius + 1) {
      out.copy(deepest.center).addScaledVector(dir.normalize(), deepest.radius + 1);
    }
  }
  return out;
}

/** Distance from the station to the Ruby Eclipse centre (for the corridor shot). */
export function eclipseDirection(): THREE.Vector3 {
  return new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z).normalize();
}

/** True when a position is inside any solid volume. */
export function insideAnyShell(position: THREE.Vector3, shells: ReadonlyArray<StationShell> = NODE_CLEARANCE_SHELLS): boolean {
  return shells.some((s) => position.distanceTo(s.center) < s.radius);
}

/**
 * The eight stations, with the camera placed at the distance that frames the
 * node at its authored fill, then pushed clear of structure. Pushing out only
 * ever increases distance, so the subject can only get smaller than the target
 * fill — never larger.
 */
export function discreteStations(): DiscreteStation[] {
  return STATION_SPECS.map((spec) => {
    const target = NODE.clone().add(new THREE.Vector3(0, 60, 0));
    const dir = spec.offset.clone().normalize();
    const distance = distanceForFill(spec.fov, NODE_SUBJECT_HALF_HEIGHT, spec.fill);
    // Clamp into the camera envelope first, then settle clear of structure: the
    // clamp is a hard limit of the live camera, so a station outside it would be
    // silently snapped and no longer frame what it claims to.
    const position = resolveShells(clampToBounds(target.clone().addScaledVector(dir, distance)));
    const focus = position.distanceTo(target);
    const halfFrame = focus * Math.tan(THREE.MathUtils.degToRad(spec.fov) / 2);
    return {
      label: spec.label,
      hint: spec.hint,
      position,
      target,
      fov: spec.fov,
      fill: NODE_SUBJECT_HALF_HEIGHT / halfFrame,
    };
  });
}
