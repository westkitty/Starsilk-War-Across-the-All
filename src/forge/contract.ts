export type Vec = readonly [number, number, number];
/** Convert original Forge geometry/camera space to this project's Y-up coordinates. */
export const fromZUp = (p: Vec): Vec => [p[0], p[2], p[1] === 0 ? 0 : -p[1]];
export const gallery = [
  { id: 'gate', title: 'Research gate', code: '10-04', summary: 'Open and cross the original shutter under a real clearance rule. This is not the Aureal Gate.' },
  { id: 'fleet', title: 'Fleet silhouettes', code: '50-21', summary: 'Compare five original ship profiles, matched by size or with their true relative scales.' },
  { id: 'relay', title: 'Cinematic beacon', code: '50-22', summary: 'Inspect three relay states. The indicator is steady unless you explicitly enable the slow pulse.' },
  { id: 'pod', title: 'Archive cutaway', code: '50-23', summary: 'Lift or remove the cutaway shell while the archive core stays fixed in place.' },
  { id: 'port', title: 'Transfer starport', code: '50-24', summary: 'Inspect the gantry and isolate its cargo. Compare the same fixture at two camera stations.' },
  { id: 'board', title: 'Six-shot board', code: '50-25', summary: 'Review the original six camera compositions, run a hard-cut reel, and export native camera transforms.' },
  { id: 'light', title: 'Three lighting looks', code: '50-26', summary: 'Keep the geometry and camera fixed while changing the light, color temperature, and atmosphere.' },
] as const;
export type ExhibitId = typeof gallery[number]['id'];
export const shots = [
  { name: 'Arrival', eye: [7,-9,5.4], at: [0,0,.7], fov: 42 },
  { name: 'Walk-in', eye: [.5,-7,1.9], at: [0,.25,1], fov: 48 },
  { name: 'Gantries', eye: [5,-4,2.3], at: [.6,.5,1.55], fov: 42 },
  { name: 'Cargo detail', eye: [3,-2.7,1.15], at: [1.7,.07,.31], fov: 38 },
  { name: 'Overhead map', eye: [.25,0,12], at: [0,0,0], fov: 46 },
  { name: 'Departure', eye: [-6,7,3.1], at: [0,0,.61], fov: 42 },
] as const;
export const looks = [
  { name: 'Inspection', sky: '#304665', key: '#ffffff', ambient: .58, intensity: 2.1, direction: [.55,-1,.90] },
  { name: 'Sodium dusk', sky: '#4b2a3f', key: '#ffc387', ambient: .34, intensity: 2.6, direction: [-.9,-.2,.50] },
  { name: 'Blue hour', sky: '#15345d', key: '#8ed2ff', ambient: .38, intensity: 2.6, direction: [.18,.92,.50] },
] as const;
export const shipNames = ['Skiff','Sensor cutter','Cargo lighter','Escort','Flagship'] as const;
export const shipLengths = [11,24,65,142,280] as const;

export interface Gate {
  openness: number;
  target: 0 | 1;
  z: number;
  crossings: number;
}
export const initialGate = (): Gate => ({ openness: 0, target: 0, z: 4.2, crossings: 0 });
export function toggleGate(gate: Gate): Gate {
  // If occupied, a close request cannot reopen a collision volume around the visitor.
  if (gate.target === 1 && Math.abs(gate.z) <= .46) return gate;
  return { ...gate, target: gate.target === 1 ? 0 : 1 };
}
export const gateClear = (gate: Gate): boolean => gate.target === 1 && gate.openness >= .94;
export function advanceGate(gate: Gate, dt: number): Gate {
  const step = Math.min(.5, Math.max(0, Number.isFinite(dt) ? dt : 0)) * 1.48;
  return { ...gate, openness: gate.target === 1 ? Math.min(1, gate.openness + step) : Math.max(0, gate.openness - step) };
}
export function moveVisitor(gate: Gate, delta: number): Gate {
  if (!Number.isFinite(delta)) return gate;
  let z = Math.max(-5.1, Math.min(5.1, gate.z + delta));
  if (!gateClear(gate)) {
    if (gate.z >= .46 && z < .46) z = .46;
    if (gate.z <= -.46 && z > -.46) z = -.46;
  }
  const crossing = (gate.z >= 0 && z < 0) || (gate.z < 0 && z >= 0);
  return { ...gate, z, crossings: gate.crossings + Number(crossing) };
}
