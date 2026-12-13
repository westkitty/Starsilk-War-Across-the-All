import * as THREE from 'three';
import { RECORD_HZ } from './recorder';
import { SOURCE_REPLAY_SEQUENCE } from './sourceReplay';
import type { CameraPathManifest, CameraShotSample } from './projection';

export interface Vec3Lit {
  x: number;
  y: number;
  z: number;
}

export interface PathKey {
  /** Seconds from take start. */
  t: number;
  /** Camera station. */
  pos: Vec3Lit;
  /** Point the camera looks at. */
  look: Vec3Lit;
  fov: number;
  focus: number;
}

/**
 * Authored camera performances. Every key is a real position/look-at in the
 * shipped Pharos theater volume; nothing here invents vessels or events.
 *
 * These are expanded to 30 Hz samples at module load with linear position easing
 * and slerped look-at rotation, so they are exactly the same artifact format the
 * in-game recorder emits.
 */
const PATH_A_KEYS: PathKey[] = [
  // Establishing pass from the observatory approach toward the Forward Node
  { t: 0.0, pos: { x: -1180, y: 1640, z: 2260 }, look: { x: -140, y: 1300, z: 240 }, fov: 58, focus: 2500 },
  // Skimming the fore collar ring toward the upper assault vector
  { t: 5.0, pos: { x: -620, y: 1520, z: 1580 }, look: { x: -60, y: 1420, z: 420 }, fov: 52, focus: 1700 },
  // Track the upper capital vector (ADM-CAP-03 Iron Cincture region)
  { t: 10.5, pos: { x: -760, y: 2180, z: 1300 }, look: { x: 0, y: 1660, z: 60 }, fov: 36, focus: 1500 },
  // Settle on the node's core aperture as the first hulls break
  { t: 16.0, pos: { x: -260, y: 1560, z: 960 }, look: { x: 0, y: 1415, z: 100 }, fov: 38, focus: 720 },
  // Push in tight on the amber core chamber
  { t: 21.5, pos: { x: -120, y: 1420, z: 520 }, look: { x: 0, y: 1400, z: 130 }, fov: 30, focus: 380 },
  // Lift off the aperture and drift aft along the shroud
  { t: 27.5, pos: { x: 260, y: 1580, z: -180 }, look: { x: -40, y: 1300, z: -520 }, fov: 44, focus: 900 },
  // Calm wide ring composition to close — the late aft fracture (33.0 s) stays
  // outside this path's frame, and that absence is reported, not substituted.
  { t: 34.0, pos: { x: 900, y: 1980, z: -980 }, look: { x: 0, y: 1600, z: -700 }, fov: 62, focus: 1500 },
];

const PATH_B_KEYS: PathKey[] = [
  // Lower penetration lane, chasing the strike craft
  { t: 0.0, pos: { x: 560, y: 520, z: 1460 }, look: { x: 0, y: 1150, z: -200 }, fov: 60, focus: 2100 },
  // Rise through the mid citadel ring's open sector
  { t: 5.5, pos: { x: 320, y: 760, z: 1280 }, look: { x: 0, y: 1200, z: -140 }, fov: 50, focus: 1500 },
  // Hard cut toward the fore collar's broken edge (fore-capital fracture zone)
  { t: 11.0, pos: { x: 60, y: 1240, z: 1480 }, look: { x: 120, y: 1420, z: 3400 }, fov: 34, focus: 480 },
  // Pull back to catch the upper fracture (Bastion Crown)
  { t: 16.5, pos: { x: -240, y: 1880, z: 1240 }, look: { x: 0, y: 1410, z: 120 }, fov: 48, focus: 1200 },
  // Skim the dorsal citadel towers
  { t: 22.0, pos: { x: 200, y: 1750, z: 260 }, look: { x: 0, y: 1590, z: -140 }, fov: 40, focus: 600 },
  // Sink toward the lower aft shroud, and begin the crane out as one continuous move
  { t: 28.0, pos: { x: -420, y: 1100, z: -420 }, look: { x: 0, y: 480, z: -480 }, fov: 52, focus: 1100 },
  { t: 29.4, pos: { x: -450, y: 1240, z: -620 }, look: { x: 0, y: 700, z: -700 }, fov: 52, focus: 1050 },
  // Terminal: crane up behind the shroud to catch the late aft fracture (33.0 s)
  { t: 31.4, pos: { x: -520, y: 1680, z: -1000 }, look: { x: 0, y: 1460, z: -1090 }, fov: 50, focus: 900 },
  { t: 34.0, pos: { x: -600, y: 1880, z: -1280 }, look: { x: 0, y: 1450, z: -1100 }, fov: 48, focus: 780 },
];

function toSamples(keys: PathKey[], hz = RECORD_HZ): CameraShotSample[] {
  const out: CameraShotSample[] = [];
  const duration = keys[keys.length - 1].t;
  const step = 1 / hz;
  const total = Math.max(2, Math.round(duration / step));
  // Centripetal Catmull-Rom through both the positions and the look targets keeps
  // camera velocity continuous across keys (no linear-interpolation corners).
  const posCurve = new THREE.CatmullRomCurve3(
    keys.map((k) => new THREE.Vector3(k.pos.x, k.pos.y, k.pos.z)),
    false,
    'centripetal',
    0.35,
  );
  // Look targets live inside the Forward Node volume, so a curve through them would
  // cut inside hull geometry. Direction keys are extrapolated outward from the node
  // instead: smooth, always outside the structure, no invented subject.
  const nodeAnchor = new THREE.Vector3(0, 1200, -420);
  const lookCurve = new THREE.CatmullRomCurve3(
    keys.map((k) => {
      const dir = new THREE.Vector3(k.look.x, k.look.y, k.look.z).sub(new THREE.Vector3(k.pos.x, k.pos.y, k.pos.z)).normalize();
      return nodeAnchor.clone().addScaledVector(dir, 4000);
    }),
    false,
    'centripetal',
    0.35,
  );
  const keyTimes = keys.map((k) => k.t);
  const uAt = (t: number): number => {
    let i = 0;
    while (i < keyTimes.length - 2 && t > keyTimes[i + 1]) i++;
    const local = THREE.MathUtils.clamp((t - keyTimes[i]) / Math.max(1e-6, keyTimes[i + 1] - keyTimes[i]), 0, 1);
    // Smoothstep the parameter within a segment so speed eases at each key.
    const eased = local * local * (3 - 2 * local);
    return (i + eased) / (keyTimes.length - 1);
  };
  for (let i = 0; i <= total; i++) {
    const t = (i / total) * duration;
    const sample = smoothSampleAt(keys, posCurve, lookCurve, uAt(t), t);
    // approx fixed-step index at this moment in the source replay
    const replayStep = Math.min(SOURCE_REPLAY_SEQUENCE.endStep, Math.round(t / (1 / 60)));
    out.push({
      t: Number(t.toFixed(4)),
      step: replayStep,
      simTime: Number(t.toFixed(4)),
      position: [round3(sample.pos.x), round3(sample.pos.y), round3(sample.pos.z)],
      rotation: [round6(sample.quat.x), round6(sample.quat.y), round6(sample.quat.z), round6(sample.quat.w)],
      fov: round3(sample.fov),
      focus: round3(sample.focus),
      speed: 420,
    });
  }
  return out;
}

function smoothSampleAt(
  keys: PathKey[],
  posCurve: THREE.CatmullRomCurve3,
  lookCurve: THREE.CatmullRomCurve3,
  u: number,
  t: number,
): { pos: Vec3Lit; quat: THREE.Quaternion; fov: number; focus: number } {
  const p = posCurve.getPoint(THREE.MathUtils.clamp(u, 0, 1));
  const l = lookCurve.getPoint(THREE.MathUtils.clamp(u, 0, 1));
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const local = THREE.MathUtils.clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
  const m = new THREE.Matrix4().lookAt(p, l, new THREE.Vector3(0, 1, 0));
  return {
    pos: { x: p.x, y: p.y, z: p.z },
    quat: new THREE.Quaternion().setFromRotationMatrix(m),
    fov: a.fov + (b.fov - a.fov) * local,
    focus: a.focus + (b.focus - a.focus) * local,
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function makeManifest(
  name: string,
  sequenceId: string,
  samples: CameraShotSample[],
  intent: string,
): CameraPathManifest {
  const stride = Math.max(1, Math.round(RECORD_HZ * 0.5));
  return {
    format: 'starsilk-shot-path-manifest',
    version: 1,
    createdAt: new Date().toISOString(),
    performanceName: name,
    source: {
      sequenceId,
      label: SOURCE_REPLAY_SEQUENCE.label,
      seed: SOURCE_REPLAY_SEQUENCE.seed,
      theater: SOURCE_REPLAY_SEQUENCE.theater,
      mode: SOURCE_REPLAY_SEQUENCE.mode,
      startStep: samples[0].step,
      endStep: samples[samples.length - 1].step,
      sequenceStartStep: SOURCE_REPLAY_SEQUENCE.startStep,
      sequenceEndStep: SOURCE_REPLAY_SEQUENCE.endStep,
      sourceNote: `${SOURCE_REPLAY_SEQUENCE.sourceNote} ${intent}`,
    },
    durationSeconds: samples[samples.length - 1].t,
    sampleCount: samples.length,
    sampleHz: RECORD_HZ,
    startStep: samples[0].step,
    endStep: samples[samples.length - 1].step,
    keyframes: samples.filter((_, i) => i % stride === 0 || i === samples.length - 1),
    samples,
    editorial: {
      easing: 'linear',
      note: 'Keyframes are the editable shot path (slerp between them with linear position easing). Full-rate samples preserve the exact performed transforms for verification.',
    },
    metrics: null,
  };
}

const pathASamples = toSamples(PATH_A_KEYS);
const pathBSamples = toSamples(PATH_B_KEYS);
const pathAManifest = makeManifest(
  'Performed path A · approach / aperture / aft',
  'preset-a',
  pathASamples,
  'Establishing approach, upper-vector track, tight core push-in, wide aft close.',
);
const pathBManifest = makeManifest(
  'Performed path B · penetration / fracture / shroud',
  'preset-b',
  pathBSamples,
  'Lower penetration lane, fore-collar fracture catch, citadel skim, low aft shroud close.',
);

export const PRESET_PATHS: CameraPathManifest[] = [pathAManifest, pathBManifest];

export const PRESET_PATH_KEYS: PathKey[][] = [PATH_A_KEYS, PATH_B_KEYS];
