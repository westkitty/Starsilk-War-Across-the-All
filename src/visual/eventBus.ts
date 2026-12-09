import * as THREE from 'three';

/**
 * Cause and Consequence event bus — adapted from Starsilk-The-Living-All (eff7a04a).
 */

export type SpatialEventType =
  | 'star_collapse'
  | 'gate_traversal'
  | 'ring_anchor'
  | 'group_arrival'
  | 'impact'
  | 'drakken_action';

export type EventPhase = 'pending' | 'anticipation' | 'escalation' | 'climax' | 'aftermath' | 'done';

export interface EventEnvelope {
  anticipation: number;
  escalation: number;
  climax: number;
  aftermath: number;
}

export const VISUAL_TIMING: Record<SpatialEventType, EventEnvelope> = {
  star_collapse: { anticipation: 1.4, escalation: 0.9, climax: 0.6, aftermath: 6.0 },
  gate_traversal: { anticipation: 0.5, escalation: 0.3, climax: 0.25, aftermath: 1.6 },
  ring_anchor: { anticipation: 0.8, escalation: 0.6, climax: 0.4, aftermath: 3.0 },
  group_arrival: { anticipation: 1.2, escalation: 0.8, climax: 0.4, aftermath: 2.5 },
  impact: { anticipation: 0.15, escalation: 0.1, climax: 0.2, aftermath: 1.5 },
  drakken_action: { anticipation: 0.4, escalation: 0.4, climax: 0.3, aftermath: 1.2 },
};

export interface SpatialEventInput {
  type: SpatialEventType;
  origin: THREE.Vector3;
  energy: number;
  radius: number;
  propagationSpeed: number;
  color?: THREE.ColorRepresentation;
  data?: Record<string, unknown>;
}

export interface SpatialEvent extends Required<Omit<SpatialEventInput, 'data' | 'color'>> {
  id: number;
  t0: number;
  color: THREE.Color;
  envelope: EventEnvelope;
  data: Record<string, unknown>;
}

export function envelopeDuration(env: EventEnvelope): number {
  return env.anticipation + env.escalation + env.climax + env.aftermath;
}

export function envelopeAt(env: EventEnvelope, lt: number): { phase: EventPhase; intensity: number } {
  if (lt < 0) return { phase: 'pending', intensity: 0 };
  let t = lt;
  if (t < env.anticipation) return { phase: 'anticipation', intensity: 0.25 * (t / env.anticipation) };
  t -= env.anticipation;
  if (t < env.escalation) return { phase: 'escalation', intensity: 0.25 + 0.55 * (t / env.escalation) ** 2 };
  t -= env.escalation;
  if (t < env.climax) return { phase: 'climax', intensity: 1 };
  t -= env.climax;
  if (t < env.aftermath) return { phase: 'aftermath', intensity: Math.exp((-4 * t) / env.aftermath) };
  return { phase: 'done', intensity: 0 };
}

export function releaseTime(env: EventEnvelope): number {
  return env.anticipation + env.escalation;
}

export class SpatialEventBus {
  private clock = 0;
  private nextId = 1;
  private events: SpatialEvent[] = [];
  private listeners = new Set<(e: SpatialEvent) => void>();

  public now(): number {
    return this.clock;
  }

  public step(dt: number): void {
    this.clock += Math.max(0, dt);
    this.events = this.events.filter((e) => this.clock - e.t0 <= envelopeDuration(e.envelope) + this.travelTime(e));
  }

  public reset(): void {
    this.events = [];
  }

  public publish(input: SpatialEventInput): SpatialEvent {
    const ev: SpatialEvent = {
      id: this.nextId++,
      type: input.type,
      origin: input.origin.clone(),
      energy: input.energy,
      radius: input.radius,
      propagationSpeed: Math.max(1e-3, input.propagationSpeed),
      color: new THREE.Color(input.color ?? 0xbfe8ff),
      t0: this.clock,
      envelope: VISUAL_TIMING[input.type],
      data: input.data ?? {},
    };
    this.events.push(ev);
    this.listeners.forEach((l) => l(ev));
    return ev;
  }

  public subscribe(listener: (e: SpatialEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public active(): readonly SpatialEvent[] {
    return this.events;
  }

  private travelTime(e: SpatialEvent): number {
    return (e.radius * 6) / e.propagationSpeed;
  }

  public arrivalTime(e: SpatialEvent, point: THREE.Vector3): number {
    return e.t0 + releaseTime(e.envelope) + point.distanceTo(e.origin) / e.propagationSpeed;
  }

  public frontRadius(e: SpatialEvent, t = this.clock): number {
    return Math.max(0, (t - e.t0 - releaseTime(e.envelope)) * e.propagationSpeed);
  }

  public intensityAt(e: SpatialEvent, point: THREE.Vector3, t = this.clock): number {
    const d = point.distanceTo(e.origin);
    const delay = d / e.propagationSpeed;
    const lt = t - e.t0;
    const pre = lt < releaseTime(e.envelope);
    const local = envelopeAt(e.envelope, pre ? lt : lt - delay).intensity;
    const atten = (e.radius * e.radius) / (e.radius * e.radius + d * d);
    return local * e.energy * atten;
  }

  public phaseOf(e: SpatialEvent, t = this.clock): EventPhase {
    return envelopeAt(e.envelope, t - e.t0).phase;
  }
}

function smoothNoise(t: number, seed: number): number {
  return (
    Math.sin(t * 13.1 + seed) * 0.5 +
    Math.sin(t * 21.7 + seed * 2.3) * 0.3 +
    Math.sin(t * 34.3 + seed * 4.1) * 0.2
  );
}

export class CameraTrauma {
  private trauma = 0;
  private time = 0;
  private applied = new THREE.Vector3();
  private appliedRoll = 0;
  public reducedMotion = false;

  constructor(private maxOffset = 2.4, private maxRollRad = 0.016, private decayPerSecond = 0.85) {}

  public add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  public atLeast(level: number): void {
    this.trauma = Math.max(this.trauma, Math.min(1, level));
  }

  public get level(): number {
    return this.trauma;
  }

  public step(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - this.decayPerSecond * dt);
  }

  public apply(camera: THREE.Camera): void {
    const s = this.reducedMotion ? 0 : this.trauma * this.trauma;
    this.applied.set(
      smoothNoise(this.time, 1.1) * this.maxOffset * s,
      smoothNoise(this.time, 7.3) * this.maxOffset * s,
      smoothNoise(this.time, 3.7) * this.maxOffset * 0.5 * s,
    );
    this.appliedRoll = smoothNoise(this.time, 5.9) * this.maxRollRad * s;
    camera.position.add(this.applied);
    camera.rotateZ(this.appliedRoll);
  }

  public restore(camera: THREE.Camera): void {
    camera.rotateZ(-this.appliedRoll);
    camera.position.sub(this.applied);
    this.applied.set(0, 0, 0);
    this.appliedRoll = 0;
  }
}
