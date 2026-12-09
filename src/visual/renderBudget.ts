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
