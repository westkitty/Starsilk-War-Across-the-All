import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StellarLightRig } from '../visual/lightRig';
import { applyMaterialStandard, materialFamilyFor, type EmissiveChannel } from '../visual/materialStandard';
import { applyContextNodePolicy, applyCreatureShadowPolicy, type ContextNodeAudit } from '../visual/renderBudget';
import { DraxisAnimator } from './draxisAnimator';
import { localBoundingRadius } from '../visual/creatureMotion';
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
  bounds: THREE.Box3;
  motionRadius: number;
}

function cloneRig(source: THREE.Object3D): { root: THREE.Object3D; skeletons: Set<THREE.Skeleton> } {
  const root = source.clone();
  const clones = new Map<THREE.Object3D, THREE.Object3D>();
  const skinnedMeshes: Array<[THREE.SkinnedMesh, THREE.SkinnedMesh]> = [];

  function pair(original: THREE.Object3D, clone: THREE.Object3D): void {
    clones.set(original, clone);
    if ((original as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshes.push([original as THREE.SkinnedMesh, clone as THREE.SkinnedMesh]);
    }
    original.children.forEach((child, i) => pair(child, clone.children[i]));
  }

  pair(source, root);
  const skeletons = new Map<THREE.Skeleton, THREE.Skeleton>();
  for (const [original, clone] of skinnedMeshes) {
    let skeleton = skeletons.get(original.skeleton);
    if (!skeleton) {
      skeleton = original.skeleton.clone();
      skeleton.bones = original.skeleton.bones.map(bone => clones.get(bone) as THREE.Bone);
      skeletons.set(original.skeleton, skeleton);
    }
    clone.bind(skeleton, original.bindMatrix);
  }
  return { root, skeletons: new Set(skeletons.values()) };
}

function disposeTemplate(gltf: GLTF): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  for (const scene of new Set([gltf.scene, ...gltf.scenes])) {
    scene.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      const skinned = mesh as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) skeletons.add(skinned.skeleton);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
  }
  geometries.forEach(geometry => geometry.dispose());
  skeletons.forEach(skeleton => skeleton.dispose());
  materials.forEach(material => material.dispose());
  textures.forEach(texture => texture.dispose());
}

export class DrakkenAssetLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedTemplate>();
  private readonly inflight = new Map<string, Promise<CachedTemplate>>();

  private disposed = false;
  private readonly activeReleases = new Set<() => void>();

  constructor(private readonly lightRig: StellarLightRig) {}

  public async acquire(
    entry: DraxisModelEntry,
    opts: { hideContextNodes?: boolean } = {},
  ): Promise<LoadedDrakkenInstance> {
    if (this.disposed) throw new AssetLoadRejectedError(entry.id, 'Loader disposed.');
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
          if (this.disposed) {
            disposeTemplate(gltf);
            throw new AssetLoadRejectedError(entry.id, 'Loader disposed during decode.');
          }
          const item: CachedTemplate = {
            gltf,
            refCount: 0,
            bounds: new THREE.Box3().setFromObject(gltf.scene),
            motionRadius: localBoundingRadius(gltf.scene),
          };
          this.cache.set(entry.id, item);
          return item;
        }).finally(() => this.inflight.delete(entry.id));
        this.inflight.set(entry.id, pending);
      }
      cached = await pending;
    }

    if (this.disposed) throw new AssetLoadRejectedError(entry.id, 'Loader disposed before acquisition.');
    cached.refCount++;

    // Each instance owns its bones and skeletons. Meshes sharing a source skin share its clone.
    const { root, skeletons } = cloneRig(cached.gltf.scene);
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

    const bounds = cached.bounds.clone();
    const animator = new DraxisAnimator(entry.animationProfile);
    animator.setCanonicalScale(entry.visualContract.canonicalScaleMeters);
    animator.setEmissiveChannels(emissiveChannels);
    animator.bind(root, cached.gltf.animations, cached.motionRadius);

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.activeReleases.delete(release);
      animator.dispose();
      skeletons.forEach(skeleton => skeleton.dispose());
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      });
      placement.removeFromParent();
      this.releaseTemplate(entry.id);
    };

    this.activeReleases.add(release);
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
      disposeTemplate(cached.gltf);
      this.cache.delete(id);
    }
  }

  public getStats(): { cachedTemplates: number; activeRefs: number } {
    let activeRefs = 0;
    for (const v of this.cache.values()) activeRefs += v.refCount;
    return { cachedTemplates: this.cache.size, activeRefs };
  }

  public disposeAll(): void {
    this.disposed = true;
    for (const release of this.activeReleases) release();
    for (const cached of this.cache.values()) disposeTemplate(cached.gltf);
    this.cache.clear();
    this.inflight.clear();
  }
}

/** Separate, static workshop fixture. Never enters a DRAXIS or campaign registry. */
export interface ForgeFixture {
  root: THREE.Object3D;
  meshCount: number;
  release(): void;
}
export async function loadForgeFixture(
  filename: string,
  bytesExpected: number,
  signal?: AbortSignal,
): Promise<ForgeFixture> {
  if (!/^[a-z0-9-]+\.glb$/.test(filename) || !Number.isInteger(bytesExpected) || bytesExpected < 20) {
    throw new AssetLoadRejectedError(filename, 'Invalid allowlisted workshop model record.');
  }
  const response = await fetch(new URL('./assets/forge/' + filename, document.baseURI), { signal });
  if (!response.ok) throw new AssetLoadRejectedError(filename, 'Model request failed (' + response.status + ').');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== bytesExpected) {
    throw new AssetLoadRejectedError(filename, 'Byte length differs from the verified workshop manifest.');
  }
  const header = new DataView(bytes);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytesExpected ||
      header.getUint32(16, true) !== 0x4e4f534a || 20 + header.getUint32(12, true) > bytesExpected) {
    throw new AssetLoadRejectedError(filename, 'Model does not have the expected GLB 2.0 header.');
  }
  const spec = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true)))) as {
    buffers?: { uri?: string }[];
    images?: { uri?: string }[];
  };
  if (spec.buffers?.some(buffer => buffer.uri) || spec.images?.some(image => image.uri)) {
    throw new AssetLoadRejectedError(filename, 'Workshop fixtures must not request external resources.');
  }
  const gltf = await new GLTFLoader().parseAsync(bytes, '');
  let meshCount = 0;
  gltf.scene.traverse(node => { if ((node as THREE.Mesh).isMesh) meshCount++; });
  if (!meshCount || signal?.aborted) {
    disposeTemplate(gltf);
    throw new AssetLoadRejectedError(filename, !meshCount ? 'No renderable meshes.' : 'Acquisition was cancelled.');
  }
  let released = false;
  return {
    root: gltf.scene,
    meshCount,
    release() {
      if (released) return;
      released = true;
      gltf.scene.removeFromParent();
      disposeTemplate(gltf);
    },
  };
}
