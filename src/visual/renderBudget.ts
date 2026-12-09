import * as THREE from 'three';

export const MAX_ARTICULATION_NODES = 24;
const PIVOT_FLAG = 'starsilkPivot';

export function collectArticulationNodes(root: THREE.Object3D, max = MAX_ARTICULATION_NODES): THREE.Object3D[] {
  const flagged: THREE.Object3D[] = [];
  const candidates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (obj.userData?.[PIVOT_FLAG]) flagged.push(obj);
    if ((obj as THREE.Mesh).isMesh || obj.children.length > 0) candidates.push(obj);
  });
  const source = flagged.length > 0 ? flagged : candidates;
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

export class RenderGovernor {
  private readonly samples = new Float32Array(120);
  private sampleCount = 0;
  private sampleCursor = 0;
  private cooldownFrames = 0;

  public preset: QualityPresetId;
  public adaptiveEnabled = false;

  constructor(initialPreset: QualityPresetId = 'balanced', adaptiveEnabled = false) {
    this.preset = initialPreset;
    this.adaptiveEnabled = adaptiveEnabled;
  }

  public setPreset(preset: QualityPresetId): void {
    this.preset = preset;
    this.cooldownFrames = 45;
  }

  public recordFrameMs(dtMs: number): QualityPresetId | null {
    const clamped = Math.min(250, Math.max(0.5, dtMs));
    this.samples[this.sampleCursor] = clamped;
    this.sampleCursor = (this.sampleCursor + 1) % this.samples.length;
    if (this.sampleCount < this.samples.length) this.sampleCount++;

    if (!this.adaptiveEnabled) return null;
    if (this.cooldownFrames > 0) {
      this.cooldownFrames--;
      return null;
    }
    if (this.sampleCount < 45) return null;

    const { p95Ms } = this.getPercentiles();
    if (p95Ms > 42 && this.preset === 'high') {
      this.preset = 'balanced';
      this.cooldownFrames = 90;
      return this.preset;
    }
    if (p95Ms > 52 && this.preset === 'balanced') {
      this.preset = 'low';
      this.cooldownFrames = 90;
      return this.preset;
    }
    if (p95Ms < 18 && this.preset === 'low') {
      this.preset = 'balanced';
      this.cooldownFrames = 120;
      return this.preset;
    }
    if (p95Ms < 12 && this.preset === 'balanced') {
      this.preset = 'high';
      this.cooldownFrames = 120;
      return this.preset;
    }
    return null;
  }

  public getPercentiles(): { p50Ms: number; p95Ms: number } {
    if (this.sampleCount === 0) return { p50Ms: 16.67, p95Ms: 16.67 };
    const arr = Array.from(this.samples.subarray(0, this.sampleCount)).sort((a, b) => a - b);
    const p50Idx = Math.min(arr.length - 1, Math.floor(arr.length * 0.5));
    const p95Idx = Math.min(arr.length - 1, Math.floor(arr.length * 0.95));
    return {
      p50Ms: Number(arr[p50Idx].toFixed(2)),
      p95Ms: Number(arr[p95Idx].toFixed(2)),
    };
  }
}
