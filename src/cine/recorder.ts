import type { CameraShotSample } from './projection';

export const RECORD_HZ = 30;
/** Focal length range shared by the HUD, wheel/pinch and keyboard controls. */
export const FOV_MIN = 18;
export const FOV_MAX = 86;
const SAMPLE_INTERVAL = 1 / RECORD_HZ;
export const MAX_RECORD_SECONDS = 60;
export const MIN_RECORD_SECONDS = 1;

/**
 * Bounded transform recorder. Stores camera pose + focal length + replay step at
 * a fixed 30 Hz (at most 1,800 samples for the 60 s cap). No framebuffer video is
 * captured during play — review playback interpolates the recorded transforms.
 */
export class ShotRecorder {
  public readonly samples: CameraShotSample[] = [];
  private carry = 0;
  private startTime = -1;
  private lastTime = -1;

  public get count(): number {
    return this.samples.length;
  }

  public get duration(): number {
    if (this.samples.length === 0) return 0;
    return this.samples[this.samples.length - 1].t;
  }

  public isFull(): boolean {
    return this.duration >= MAX_RECORD_SECONDS - 1e-6;
  }

  public reset(): void {
    this.samples.length = 0;
    this.carry = 0;
    this.startTime = -1;
    this.lastTime = -1;
  }

  /**
   * Feed the live camera once per rendered frame. Returns the sample if one was
   * stored this frame (so callers can react to the 60 s cap being reached).
   */
  public feed(
    nowSeconds: number,
    step: number,
    simTime: number,
    position: readonly [number, number, number],
    rotation: readonly [number, number, number, number],
    fov: number,
    focus: number,
    speed: number,
  ): CameraShotSample | null {
    if (this.startTime < 0) this.startTime = nowSeconds;
    const t = nowSeconds - this.startTime;
    if (t > MAX_RECORD_SECONDS) {
      return null;
    }
    this.carry += nowSeconds - Math.max(this.lastTime, this.startTime);
    this.lastTime = nowSeconds;
    if (this.samples.length > 0 && this.carry < SAMPLE_INTERVAL) return null;
    this.carry = Math.min(this.carry % SAMPLE_INTERVAL, SAMPLE_INTERVAL);

    const sample: CameraShotSample = {
      t: Number(t.toFixed(4)),
      step,
      simTime: Number(simTime.toFixed(4)),
      position: [round3(position[0]), round3(position[1]), round3(position[2])],
      rotation: [round6(rotation[0]), round6(rotation[1]), round6(rotation[2]), round6(rotation[3])],
      fov: round3(fov),
      focus: round3(focus),
      speed: round3(speed),
    };
    this.samples.push(sample);
    return sample;
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Applies a recorded pose to a camera for interpolated review playback. */
export function poseAt(samples: CameraShotSample[], t: number): CameraShotSample | null {
  if (samples.length === 0) return null;
  if (t <= samples[0].t) return samples[0];
  if (t >= samples[samples.length - 1].t) return samples[samples.length - 1];
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  return {
    t,
    step: u < 0.5 ? a.step : b.step,
    simTime: a.simTime + (b.simTime - a.simTime) * u,
    position: [
      a.position[0] + (b.position[0] - a.position[0]) * u,
      a.position[1] + (b.position[1] - a.position[1]) * u,
      a.position[2] + (b.position[2] - a.position[2]) * u,
    ],
    rotation: slerp(a.rotation, b.rotation, u),
    fov: a.fov + (b.fov - a.fov) * u,
    focus: a.focus + (b.focus - a.focus) * u,
    speed: a.speed + (b.speed - a.speed) * u,
  };
}

function slerp(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
  u: number,
): [number, number, number, number] {
  let [ax, ay, az, aw] = a;
  let [bx, by, bz, bw] = b;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  if (dot > 0.9995) {
    const x = ax + (bx - ax) * u;
    const y = ay + (by - ay) * u;
    const z = az + (bz - az) * u;
    const w = aw + (bw - aw) * u;
    const len = Math.hypot(x, y, z, w) || 1;
    return [x / len, y / len, z / len, w / len];
  }
  const theta0 = Math.acos(Math.min(1, dot));
  const sin0 = Math.sin(theta0);
  const s0 = Math.sin((1 - u) * theta0) / sin0;
  const s1 = Math.sin(u * theta0) / sin0;
  const x = ax * s0 + bx * s1;
  const y = ay * s0 + by * s1;
  const z = az * s0 + bz * s1;
  const w = aw * s0 + bw * s1;
  const len = Math.hypot(x, y, z, w) || 1;
  return [x / len, y / len, z / len, w / len];
}
