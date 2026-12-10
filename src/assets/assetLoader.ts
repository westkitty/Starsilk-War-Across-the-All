import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { StellarLightRig } from '../visual/lightRig';
import { applyMaterialStandard, materialFamilyFor, type EmissiveChannel } from '../visual/materialStandard';
import { applyContextNodePolicy, applyCreatureShadowPolicy, type ContextNodeAudit } from '../visual/renderBudget';
import { DraxisAnimator } from './draxisAnimator';
import type { DraxisModelEntry } from './draxisTypes';

export class AssetLoadRejectedError extends Error {
  constructor(
    public readonly assetId: string,
    public readonly reason: string,
  ) {
    super(`Asset "${assetId}" rejected by loader: ${reason}`);
    this.name = 'AssetLoadRejectedError';
  }
}

export interface LoadedDrakkenInstance {
  entry: DraxisModelEntry;
  root: THREE.Object3D;
  placement: THREE.Group;
  clips: THREE.AnimationClip[];
  animator: DraxisAnimator;
  emissiveChannels: EmissiveChannel[];
  meshCount: number;
  triangleCount: number;
  contextAudit: ContextNodeAudit;
  bounds: THREE.Box3;
  release(): void;
}

interface CachedTemplate {
  gltf: GLTF;
  refCount: number;
}

export class DrakkenAssetLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedTemplate>();
  private readonly inflight = new Map<string, Promise<CachedTemplate>>();

  constructor(private readonly lightRig: StellarLightRig) {}

  public async acquire(
    entry: DraxisModelEntry,
    opts: { hideContextNodes?: boolean } = {},
  ): Promise<LoadedDrakkenInstance> {
    if (entry.runtimeStatus !== 'RUNTIME_PACKAGED') {
      throw new AssetLoadRejectedError(
        entry.id,
        `Runtime status is ${entry.runtimeStatus} (${entry.canonStatus}); binary not packaged for public build.`,
      );
    }
    if (!entry.glbPath || !entry.glbPath.endsWith('.glb')) {
      throw new AssetLoadRejectedError(entry.id, `Invalid GLB path "${entry.glbPath}".`);
    }

    let cached = this.cache.get(entry.id);
    if (!cached) {
      let pending = this.inflight.get(entry.id);
      if (!pending) {
        pending = this.loader.loadAsync(entry.glbPath).then((gltf) => {
          const item: CachedTemplate = { gltf, refCount: 0 };
          this.cache.set(entry.id, item);
          this.inflight.delete(entry.id);
          return item;
        });
        this.inflight.set(entry.id, pending);
      }
      cached = await pending;
    }

    cached.refCount++;

    // SkeletonUtils.clone keeps SkinnedMesh skeleton bindings independent per instance.
    const root = SkeletonUtils.clone(cached.gltf.scene);
    root.name = `DRAKKEN_${entry.id}`;
    const placement = new THREE.Group();
    placement.add(root);

    // Clone materials per instance so emissive/activity changes don't leak across instances.
    let meshCount = 0;
    let triangleCount = 0;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      meshCount++;
      if (m.geometry.index) triangleCount += Math.floor(m.geometry.index.count / 3);
      else if (m.geometry.attributes.position) triangleCount += Math.floor(m.geometry.attributes.position.count / 3);
      if (Array.isArray(m.material)) {
        m.material = m.material.map((mat) => mat.clone());
      } else if (m.material) {
        m.material = m.material.clone();
      }
    });

    if (meshCount === 0) {
      this.releaseTemplate(entry.id);
      throw new AssetLoadRejectedError(entry.id, 'Decoded GLTF scene contains zero renderable meshes.');
    }

    const contextAudit = applyContextNodePolicy(root, opts.hideContextNodes ?? true);
    applyCreatureShadowPolicy(root);
    const matFamily = materialFamilyFor(entry.family, entry.visualContract.materials);
    const emissiveChannels = applyMaterialStandard(root, matFamily);
    this.lightRig.injectIntoTree(root);

    const bounds = new THREE.Box3().setFromObject(root);
    const animator = new DraxisAnimator(entry.animationProfile);
    animator.setCanonicalScale(entry.visualContract.canonicalScaleMeters);
    animator.setEmissiveChannels(emissiveChannels);
    animator.bind(root, cached.gltf.animations);

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      animator.dispose();
      root.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.skeleton) {
          sm.skeleton.dispose();
        }
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      });
      placement.removeFromParent();
      this.releaseTemplate(entry.id);
    };

    return {
      entry,
      root,
      placement,
      clips: cached.gltf.animations,
      animator,
      emissiveChannels,
      meshCount,
      triangleCount,
      contextAudit,
      bounds,
      release,
    };
  }

  private releaseTemplate(id: string): void {
    const cached = this.cache.get(id);
    if (!cached) return;
    cached.refCount--;
    if (cached.refCount <= 0) {
      cached.gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      });
      this.cache.delete(id);
    }
  }

  public getStats(): { cachedTemplates: number; activeRefs: number } {
    let activeRefs = 0;
    for (const v of this.cache.values()) activeRefs += v.refCount;
    return { cachedTemplates: this.cache.size, activeRefs };
  }

  public disposeAll(): void {
    for (const id of [...this.cache.keys()]) {
      const c = this.cache.get(id);
      if (c) {
        c.refCount = 1;
        this.releaseTemplate(id);
      }
    }
    this.inflight.clear();
  }
}
