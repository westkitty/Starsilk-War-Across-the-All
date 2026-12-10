import { cross3, norm3, scale3, add3, type Vec3 } from './prng';
import type { FormationType } from './types';

/**
 * Computes deterministic 3D world-space formation offset for `slotIndex` within `groupSize`.
 * Supports all 5 canonical fleet formations: line, wedge, screen, dispersed, escort.
 */
export function computeFormationOffset(
  formation: FormationType,
  slotIndex: number,
  groupSize: number,
  heading: Vec3,
  spacing = 92,
): Vec3 {
  const fwd = norm3({ x: heading.x, y: 0, z: heading.z });
  const up = { x: 0, y: 1, z: 0 };
  const right = norm3(cross3(fwd, up));
  const half = (groupSize - 1) * 0.5;
  const centered = slotIndex - half;

  switch (formation) {
    case 'line': {
      // Broadside line perpendicular to heading with slight staggered elevation
      const tier = (slotIndex % 3) - 1;
      return add3(scale3(right, centered * spacing * 0.9), { x: 0, y: tier * 36, z: 0 });
    }
    case 'wedge': {
      // Layered 3D arrowhead spearhead
      const row = Math.floor((slotIndex + 1) / 2);
      const side = slotIndex === 0 ? 0 : slotIndex % 2 === 1 ? -1 : 1;
      const yOff = (row % 3 - 1) * 34;
      return add3(
        add3(scale3(fwd, -row * spacing * 0.88), scale3(right, side * row * spacing * 0.85)),
        { x: 0, y: yOff, z: 0 },
      );
    }
    case 'screen': {
      // Curved forward protective arc
      const frac = groupSize > 1 ? centered / Math.max(1, half) : 0;
      const angle = frac * 1.15;
      const rad = spacing * Math.max(2.2, groupSize * 0.25);
      const tier = ((slotIndex % 3) - 1) * 44;
      return {
        x: fwd.x * Math.cos(angle) * rad + right.x * Math.sin(angle) * rad,
        y: tier,
        z: fwd.z * Math.cos(angle) * rad + right.z * Math.sin(angle) * rad,
      };
    }
    case 'dispersed': {
      // Wide anti-blossom grid dispersal across horizontal & vertical bands
      const cols = Math.max(3, Math.ceil(Math.sqrt(groupSize)));
      const col = (slotIndex % cols) - (cols - 1) * 0.5;
      const row = Math.floor(slotIndex / cols) - (Math.ceil(groupSize / cols) - 1) * 0.5;
      const elev = ((slotIndex * 7) % 5 - 2) * 58;
      const wide = spacing * 1.75;
      return add3(
        add3(scale3(right, col * wide), scale3(fwd, row * wide)),
        { x: 0, y: elev, z: 0 },
      );
    }
    case 'escort': {
      // Spherical protective shell around the target / convoy anchor
      const goldenAngle = 2.39996323;
      const theta = slotIndex * goldenAngle;
      const yFrac = groupSize > 1 ? 1 - (2 * slotIndex) / (groupSize - 1) : 0;
      const ringR = Math.sqrt(Math.max(0, 1 - yFrac * yFrac));
      const shellR = spacing * 1.6 * Math.sqrt(Math.max(1, groupSize / 12));
      return {
        x: Math.cos(theta) * ringR * shellR,
        y: yFrac * shellR * 0.55,
        z: Math.sin(theta) * ringR * shellR,
      };
    }
  }
}

/** Larger wings use vertically separated passes through the same local shape. */
export function computeWingOffset(
  formation: FormationType,
  slot: number,
  groupSize: number,
  heading: Vec3,
  spacing: number,
): Vec3 {
  if (formation === 'escort') {
    return computeFormationOffset(formation, slot, Math.max(groupSize, slot + 1), heading, spacing);
  }
  const perWing = 18;
  const wing = Math.floor(slot / perWing);
  const size = Math.max(1, Math.min(perWing, groupSize - wing * perWing));
  const offset = computeFormationOffset(formation, slot % perWing, size, heading, spacing);
  if (wing > 0) {
    const tier = Math.ceil(wing * 0.5);
    offset.y += tier * (wing % 2 === 0 ? -1 : 1) * 170;
  }
  return offset;
}
