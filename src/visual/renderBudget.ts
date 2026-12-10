import * as THREE from 'three';

export const MAX_ARTICULATION_NODES = 24;
const PIVOT_FLAG = 'starsilkPivot';

export function collectArticulationNodes(root: THREE.Object3D, max = MAX_ARTICULATION_NODES): THREE.Object3D[] {
  const flagged: THREE.Object3D[] = [];
  const candidates: THREE.Object3D[] = [];
  const bones: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (obj.userData?.[PIVOT_FLAG]) flagged.push(obj);
    if ((obj as THREE.Bone).isBone) bones.push(obj);
    else if ((obj as THREE.Mesh).isMesh || obj.children.length > 0) candidates.push(obj);
  });
  const source = [...new Set([...flagged, ...bones, ...(flagged.length ? [] : candidates)])];
  return source.slice(0, Math.min(max, source.length));
}

export interface ContextNodeAudit {
  found: string[];
  hidden: string[];
}

/**
 * Explicit CONTEXT_* node policy: inspect named CONTEXT_* authoring nodes before
 * toggling visibility for active battlefield vs provenance inspection, without silently
 * destroying source hierarchy.
 */
export function applyContextNodePolicy(root: THREE.Object3D, hideContext: boolean): ContextNodeAudit {
  const found: string[] = [];
  const hidden: string[] = [];
  root.traverse((o) => {
    if (/^CONTEXT_/i.test(o.name)) {
      found.push(o.name);
      o.visible = !hideContext;
      if (hideContext) hidden.push(o.name);
    }
  });
  return { found, hidden };
}

export function applyCreatureShadowPolicy(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
  });
}

let glowTexture: THREE.Texture | null = null;

export function getSoftGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const a = Math.pow(1 - d, 2.2);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.needsUpdate = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  glowTexture = tex;
  return tex;
}

export const FRAME_BUDGETS = {
  low: { drawCalls: 140, triangles: 220_000, pixelRatio: 1.0, bloom: false },
  balanced: { drawCalls: 260, triangles: 500_000, pixelRatio: 1.5, bloom: true },
  high: { drawCalls: 480, triangles: 950_000, pixelRatio: 2.0, bloom: true },
} as const;

export type QualityPresetId = keyof typeof FRAME_BUDGETS;

export const FRAME_WINDOW_MS = 2000;
const FRAME_TARGET_MS = 1000 / 60;
const STALL_MS = 50;

export interface FrameStats {
  fps: number;
  p50Ms: number;
  p95Ms: number;
  sampleCount: number;
  windowMs: number;
  stalls: number;
  estimatedDroppedFrames: number;
}

export class RenderGovernor {
  private readonly samples: number[] = [];
  private elapsedMs = 0;
  private stats: FrameStats | null = null;

  public adaptiveEnabled = false;

  constructor(public preset: QualityPresetId = 'balanced', adaptiveEnabled = false) {
    this.adaptiveEnabled = adaptiveEnabled;
  }

  public setPreset(preset: QualityPresetId): void {
    this.preset = preset;
    this.resetWindow();
  }

  public resetWindow(): void {
    this.samples.length = 0;
    this.elapsedMs = 0;
    this.stats = null;
  }

  public recordFrameMs(dtMs: number): QualityPresetId | null {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return null;
    this.samples.push(dtMs);
    this.elapsedMs += dtMs;
    if (this.elapsedMs < FRAME_WINDOW_MS) return null;

    this.samples.sort((a, b) => a - b);
    const n = this.samples.length;
    const p95Ms = this.samples[Math.ceil(n * 0.95) - 1];
    let stalls = 0;
    let estimatedDroppedFrames = 0;
    for (const ms of this.samples) {
      if (ms >= STALL_MS) stalls++;
      estimatedDroppedFrames += Math.max(0, Math.round(ms / FRAME_TARGET_MS) - 1);
    }
    this.stats = {
      fps: Number((1000 * n / this.elapsedMs).toFixed(2)),
      p50Ms: Number(this.samples[Math.ceil(n * 0.5) - 1].toFixed(2)),
      p95Ms: Number(p95Ms.toFixed(2)),
      sampleCount: n,
      windowMs: Number(this.elapsedMs.toFixed(2)),
      stalls,
      estimatedDroppedFrames,
    };
    this.samples.length = 0;
    this.elapsedMs = 0;

    if (!this.adaptiveEnabled) return null;
    if (p95Ms > 42 && this.preset === 'high') return 'balanced';
    if (p95Ms > 52 && this.preset === 'balanced') return 'low';
    if (p95Ms < 18 && this.preset === 'low') return 'balanced';
    if (p95Ms < 12 && this.preset === 'balanced') return 'high';
    return null;
  }

  public getStats(): FrameStats | null {
    return this.stats;
  }
}
