import { describe, expect, it } from 'vitest';
import { SimulationEngine, FIXED_DT } from '../src/sim/simulationEngine';
import { ReplayController } from '../src/replay/replayController';
import { loadDraxisCatalog } from '../src/assets/draxisCatalog';
import { ProceduralSoundEngine } from '../src/audio/soundEngine';
import type { DraxisRegistryFile } from '../src/assets/draxisTypes';
import fs from 'node:fs';
import path from 'node:path';

describe('M6 Full Game Modes, War Sandbox, Seeded Replay, 65-Model Catalog & Procedural Audio', () => {
  it('supports all 4 modes across all 3 theaters with accurate non-canonical boundary flags and >= 300 vessels', () => {
    const theaters = ['sector-te', 'pharos', 'aureal-gate'] as const;
    const modes = ['historical', 'tactical', 'sandbox', 'observatory'] as const;

    for (const theater of theaters) {
      for (const mode of modes) {
        const sim = new SimulationEngine(20261209, theater, mode);
        const tel = sim.getTelemetry();
        const af = sim.getAftermath();
        expect(tel.activeSimulatedVessels).toBeGreaterThanOrEqual(300);
        expect(tel.mode).toBe(mode);
        expect(af.isNonCanonical).toBe(mode === 'tactical' || mode === 'sandbox');
        if (af.isNonCanonical) {
          expect(af.historicalBoundaryNote).toContain('NON-CANONICAL');
        }
        expect(sim.state.bookmarks.length).toBeGreaterThanOrEqual(1);
      }
    }

    // Seeded tactical variants produce distinct deterministic deployment poses
    const tA = new SimulationEngine(1111, 'sector-te', 'tactical');
    const tB = new SimulationEngine(9999, 'sector-te', 'tactical');
    expect(tA.state.vessels[0].position).not.toEqual(tB.state.vessels[0].position);
  });

  it('spawns sandbox squadrons deterministically, scales envSeverity safely, and enforces vessel cap', () => {
    const sim = new SimulationEngine(20261209, 'sector-te', 'sandbox');
    const before = sim.getTelemetry().activeSimulatedVessels;

    const spawned = sim.spawnSandboxSquadron('line', 'administration', 8);
    expect(spawned.length).toBe(8);
    expect(sim.getTelemetry().activeSimulatedVessels).toBe(before + 8);

    sim.setEnvironmentalSeverity(1.85);
    expect(sim.state.envSeverity).toBe(1.85);
    sim.setEnvironmentalSeverity(99);
    expect(sim.state.envSeverity).toBe(2.0);
  });

  it('records and deterministically replays commands + spawns bit-for-bit identically', () => {
    const simA = new SimulationEngine(20261209, 'pharos', 'sandbox');
    const g1 = simA.selectControlGroup(1);
    expect(g1.length).toBeGreaterThan(0);

    for (let i = 0; i < 60; i++) simA.stepFixed(FIXED_DT);
    simA.issueOrder(g1, 'attack', { x: 0, y: 1200, z: -420 });
    simA.setFormation(g1, 'wedge');
    simA.spawnSandboxSquadron('interceptor', 'administration', 6);
    for (let i = 0; i < 120; i++) simA.stepFixed(FIXED_DT);

    const replay = new ReplayController();
    const tape = replay.exportTape(simA);
    expect(tape.commands.length).toBeGreaterThanOrEqual(3);
    const expectedTel = simA.getTelemetry();
    const expectedSlice = simA.state.vessels.slice(0, 16).map((v) => v.position);

    const simB = new SimulationEngine(999, 'sector-te', 'historical');
    replay.startPlayback(simB, tape);
    expect(replay.isPlaying()).toBe(true);
    while (replay.isPlaying()) {
      replay.stepFixed(simB, FIXED_DT);
    }

    const actualTel = simB.getTelemetry();
    expect({ ...actualTel, selectedCount: 0 }).toEqual({ ...expectedTel, selectedCount: 0 });
    expect(simB.state.vessels.slice(0, 16).map((v) => v.position)).toEqual(expectedSlice);
  });

  it('exposes all 65 DRAXIS entries with exact packaged vs catalogued filtering', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('public/assets/draxis/registry.json'), 'utf8'),
    ) as DraxisRegistryFile;
    // Dynamically import synchronous class via registry payload verification
    expect(raw.entries.length).toBe(65);
    const packaged = raw.entries.filter((e) => e.runtimeStatus === 'RUNTIME_PACKAGED');
    const catalogued = raw.entries.filter((e) => e.runtimeStatus === 'CATALOGUED_NOT_PACKAGED');
    expect(packaged.map((p) => p.id)).toEqual(['012_vortenbray']);
    expect(catalogued.length).toBe(64);
    expect(typeof loadDraxisCatalog).toBe('function');
  });

  it('operates ProceduralSoundEngine cleanly in headless mode without errors or auto-starting audio', () => {
    const sound = new ProceduralSoundEngine();
    expect(sound.getState().enabled).toBe(false);
    expect(sound.getState().contextState).toBe('uninitialized');

    sound.setVolumes({ music: 0.3, sfx: 0.8, ambience: 0.4 });
    sound.setMuted(true);
    sound.duckMusic(2.0);
    const sim = new SimulationEngine(20261209, 'aureal-gate', 'historical');
    sound.update(FIXED_DT, sim.state);
    sound.playOrderConfirm();
    sound.playSpatialEvent('starsilk_weaponization', { x: 0, y: 1200, z: -380 }, { x: 0, y: 1200, z: 2150 }, { x: 1, y: 0, z: 0 });

    const st = sound.getState();
    expect(st.muted).toBe(true);
    expect(st.musicVolume).toBe(0.3);
    expect(st.sfxVolume).toBe(0.8);
    expect(st.ambienceVolume).toBe(0.4);
    expect(st.ducked).toBe(true);
    sound.dispose();
  });
});
