import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DrakkenAssetLoader } from '../src/assets/assetLoader';
import type { DraxisRegistryFile } from '../src/assets/draxisTypes';
import { DraxisAnimator } from '../src/assets/draxisAnimator';
import { createFleetVisualEngine } from '../src/combat/spacecraftFactory';
import { sectorTeTerrainHeight } from '../src/sim/environmentFieldCpu';
import { computeFormationOffset, computeWingOffset } from '../src/sim/formations';
import { StellarLightRig } from '../src/visual/lightRig';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ReplayController } from '../src/replay/replayController';
import { FIXED_DT, SimulationEngine } from '../src/sim/simulationEngine';
import type { TheaterId } from '../src/sim/types';

function fingerprint(sim: SimulationEngine): string {
  const { commandHistory, replayCommands, selectedIds, controlGroups, ...world } = sim.state;
  return createHash('sha256').update(JSON.stringify({
    ...world,
    selectedIds: [...selectedIds],
    controlGroups: [...controlGroups],
  })).digest('hex');
}

describe('release replay boundaries', () => {
  it('replays settings, selection, spawn and same-tick input through the final tick', () => {
    const live = new SimulationEngine(713, 'sector-te', 'historical');
    live.reset(713, 'sector-te', 'sandbox', { envSeverity: 0.65 });
    const replay = new ReplayController();
    const checkpoints = new Map<number, string>();
    for (let tick = 0; tick <= 54; tick++) {
      if (tick === 6) {
        live.setEnvironmentalSeverity(1.65);
        const ids = live.spawnSandboxSquadron('line', 'administration', 5);
        live.assignControlGroup(5, ids);
        live.selectControlGroup(5);
        live.setFormation(ids, 'screen');
        live.issueOrder(ids, 'hold');
        live.issueOrder(ids, 'move', { x: 7, y: 1930, z: -500 });
      }
      if (tick === 29) {
        live.triggerVacuumBlossomAt({ x: 200, y: 1600, z: 720 }, 187);
        const vessel = live.state.vessels.find(v => v.vesselClass === 'capital')!;
        live.applyDirectCapitalDamage(vessel.id, 650, 'port_engine');
      }
      if (tick === 54) {
        const ids = live.selectControlGroup(5);
        live.issueOrder(ids, 'hold');
      }
      if ([0, 5, 6, 29, 53, 54].includes(tick)) checkpoints.set(tick, fingerprint(live));
      if (tick < 54) live.stepFixed(FIXED_DT);
    }
    const playback = new SimulationEngine(111, 'aureal-gate', 'tactical');
    replay.startPlayback(playback, replay.exportTape(live));
    for (let tick = 0; tick <= 54; tick++) {
      if (checkpoints.has(tick)) expect(fingerprint(playback), `tick ${tick}`).toBe(checkpoints.get(tick));
      if (tick < 54) replay.stepFixed(playback, FIXED_DT);
    }
    expect(replay.isPlaying()).toBe(false);
  });

  it.each(['victory', 'defeat'] as const)('replays a terminal Pharos %s', outcome => {
    const live = new SimulationEngine(515, 'pharos');
    const targets = outcome === 'victory'
      ? live.state.vessels.filter(v => v.vesselClass === 'defense_platform').slice(0, live.state.objective.hardpointsTarget)
      : live.state.vessels.filter(v => v.vesselClass === 'capital').slice(0, live.state.objective.maxCapitalsLost);
    for (const target of targets) live.applyDirectCapitalDamage(target.id, 9999, 'spine');
    for (let tick = 0; tick < 90; tick++) live.stepFixed(FIXED_DT);
    expect(live.getAftermath().localResult).toBe(outcome);
    const replay = new ReplayController();
    const playback = new SimulationEngine();
    replay.startPlayback(playback, replay.exportTape(live));
    while (replay.isPlaying()) replay.stepFixed(playback, FIXED_DT);
    expect(playback.getAftermath()).toEqual(live.getAftermath());
    expect(fingerprint(playback)).toBe(fingerprint(live));
  });
});

describe('debris cloud crossing', () => {
  it.each(['sector-te', 'pharos', 'aureal-gate'] as TheaterId[])('uses the atmosphere of %s', theater => {
    const sim = new SimulationEngine(914, theater);
    const carrier = sim.state.vessels.find(v => v.vesselClass === 'capital')!;
    sim.applyDirectCapitalDamage(carrier.id, 9999, 'spine');
    for (let tick = 0; tick < 90; tick++) sim.stepFixed(FIXED_DT);
    const chunk = sim.state.chunks.find(c => c.parentVesselId === carrier.id)!;
    expect(chunk).toBeDefined();
    chunk.position = { x: 0, y: 1350.2, z: 0 };
    chunk.velocity = { x: 0, y: -110, z: 0 };
    chunk.scale = 1.5;
    chunk.impacted = false;
    chunk.cloudBurstCooldown = 0;
    sim.state.chunks = [chunk];
    sim.drainEvents();
    sim.stepFixed(FIXED_DT);
    expect(chunk.position.y).toBeLessThan(1350);
    expect(sim.drainEvents().filter(e => e.kind === 'debris_cloud_entry')).toHaveLength(theater === 'sector-te' ? 1 : 0);
    sim.stepFixed(FIXED_DT);
    expect(sim.drainEvents().filter(e => e.kind === 'debris_cloud_entry')).toHaveLength(0);
  });
});

describe('formation and terrain geometry', () => {
  it('separates horizontal slots even when a heading is vertical', () => {
    for (const formation of ['line', 'wedge', 'screen', 'dispersed'] as const) {
      const slots = Array.from({ length: 12 }, (_, i) =>
        computeFormationOffset(formation, i, 12, { x: 0, y: 1, z: 0 }),
      );
      expect(new Set(slots.map(({ x, z }) => [x, z].join(','))).size).toBe(12);
    }
  });

  it('keeps every escort slot on an ellipsoid with distinct positions', () => {
    const size = 80;
    const slots = Array.from({ length: size }, (_, i) =>
      computeFormationOffset('escort', i, size, { x: 0, y: 0, z: -1 }),
    );
    const shell = Math.abs(slots[0].y) / 0.55;
    for (const slot of slots) expect(Math.hypot(slot.x, slot.y / 0.55, slot.z)).toBeCloseTo(shell);
    expect(new Set(slots.map(({ x, y, z }) => [x, y, z].join(','))).size).toBe(size);
  });

  it('keeps later wings from collapsing onto the first formation', () => {
    const heading = { x: 0, y: 0, z: -1 };
    for (const formation of ['line', 'wedge', 'screen', 'dispersed', 'escort'] as const) {
      const slots = Array.from({ length: 80 }, (_, i) => computeWingOffset(formation, i, 80, heading, 92));
      expect(new Set(slots.map(({ x, y, z }) => [x, y, z].join(','))).size).toBe(80);
    }
  });

  it('has continuous height across the Observatory plateau joins', () => {
    expect(Math.abs(sectorTeTerrainHeight(0, 2365 - 0.01) - sectorTeTerrainHeight(0, 2365 + 0.01))).toBeLessThan(0.5);
    expect(Math.abs(sectorTeTerrainHeight(175, 2120 - 0.01) - sectorTeTerrainHeight(175, 2120 + 0.01))).toBeLessThan(0.5);
    expect(sectorTeTerrainHeight(0, 2120)).toBe(355);
  });
});

describe('battlefield and asset teardown', () => {
  it('removes a sandbox-only capital rig when the live world resets', () => {
    const sim = new SimulationEngine(611, 'sector-te', 'sandbox');
    const [id] = sim.spawnSandboxSquadron('capital', 'administration', 1);
    const fleet = createFleetVisualEngine(new StellarLightRig());
    try {
      fleet.update(sim.state, 1);
      const name = `CAPITAL_RIG_${id}`;
      expect(fleet.group.getObjectByName(name)).toBeDefined();
      sim.reset();
      fleet.clearDebris();
      fleet.update(sim.state, 1);
      expect(Boolean(fleet.group.getObjectByName(name))).toBe(false);
    } finally {
      fleet.dispose();
    }
  });

  it('keeps carrier placement and bay turntable independent from the animation root', async () => {
    const entry = (JSON.parse(readFileSync('public/assets/draxis/registry.json', 'utf8')) as DraxisRegistryFile)
      .entries.find(item => item.id === '012_vortenbray')!;
    const bytes = Uint8Array.from(readFileSync('public/assets/models/drakken/012_vortenbray.glb'));
    const parsed = await new GLTFLoader().parseAsync(bytes.buffer, '');
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(parsed);
    const loader = new DrakkenAssetLoader(new StellarLightRig());
    try {
      const boundsSpy = vi.spyOn(THREE.Box3.prototype, 'setFromObject');
      const [carrier, bay] = await Promise.all([loader.acquire(entry), loader.acquire(entry)]);
      expect(boundsSpy).toHaveBeenCalledTimes(2);
      boundsSpy.mockRestore();
      const skinsFor = (group: THREE.Object3D) => {
        const skins = new Set<THREE.Skeleton>();
        group.traverse(node => {
          const mesh = node as THREE.SkinnedMesh;
          if (mesh.isSkinnedMesh) skins.add(mesh.skeleton);
        });
        return [...skins];
      };
      const sourceSkins = skinsFor(parsed.scene);
      const carrierSkins = skinsFor(carrier.root);
      const baySkins = skinsFor(bay.root);
      expect(sourceSkins).toHaveLength(1);
      expect(carrierSkins).toHaveLength(1);
      expect(baySkins).toHaveLength(1);
      expect(carrierSkins[0]).not.toBe(baySkins[0]);
      expect(carrierSkins[0].bones[0]).not.toBe(baySkins[0].bones[0]);
      const carrierDispose = vi.spyOn(carrierSkins[0], 'dispose');
      const bayDispose = vi.spyOn(baySkins[0], 'dispose');
      carrier.placement.position.set(0, -4, 0);
      bay.placement.position.set(0, 6, 0);
      bay.placement.scale.setScalar(2.5);
      bay.placement.rotation.y = 0.75;
      for (let i = 0; i < 90; i++) {
        carrier.animator.update(FIXED_DT);
        bay.animator.update(FIXED_DT);
      }
      expect(carrier.placement.position.y).toBe(-4);
      expect(bay.placement.position.y).toBe(6);
      expect(bay.placement.scale.x).toBe(2.5);
      expect(bay.placement.rotation.y).toBe(0.75);
      expect(load).toHaveBeenCalledTimes(1);
      bay.release();
      expect(bayDispose).toHaveBeenCalledTimes(1);
      expect(carrierDispose).not.toHaveBeenCalled();
      expect(loader.getStats().activeRefs).toBe(1);
      carrier.release();
      expect(carrierDispose).toHaveBeenCalledTimes(1);
      expect(loader.getStats()).toEqual({ cachedTemplates: 0, activeRefs: 0 });
    } finally {
      load.mockRestore();
      loader.disposeAll();
    }
  });

  it('moves the named Vortenbray bones in the actual GLB', async () => {
    const bytes = readFileSync('public/assets/models/drakken/012_vortenbray.glb');
    const parsed = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    const bones = ['BODY', 'CORE', 'VORTEX'].map(name => parsed.scene.getObjectByName(name) as THREE.Bone);
    expect(bones.every(bone => bone?.isBone)).toBe(true);
    const before = bones.map(bone => bone.quaternion.clone());
    const animator = new DraxisAnimator('vortex_column');
    animator.bind(parsed.scene, parsed.animations);
    for (let i = 0; i < 90; i++) animator.update(FIXED_DT);
    for (let i = 0; i < bones.length; i++) expect(bones[i].quaternion.angleTo(before[i])).toBeGreaterThan(0.01);
  });
});
