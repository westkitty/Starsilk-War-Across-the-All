import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/simulationEngine';
import {
  OBSERVATORY_SITE,
  sampleSectorTeAtmosphere,
  sectorTeTerrainHeight,
} from '../src/sim/environmentFieldCpu';
import { RenderGovernor } from '../src/visual/renderBudget';

describe('Capital Ship Destruction vs Vacuum Blossom Deletion & Atmospheric Coupling', () => {
  it('breaks critically damaged capital ships into 6 inherited-velocity descending chunks that ignite in atmosphere and impact terrain', () => {
    const sim = new SimulationEngine(20261209);
    const cap = sim.state.vessels.find((v) => v.vesselClass === 'capital')!;
    expect(cap).toBeDefined();

    // First test shield absorption (capital has 580 shield), then breach shield & destroy port_engine
    sim.applyDirectCapitalDamage(cap.id, 450, 'port_engine');
    expect(cap.shield).toBeLessThan(580);
    expect(cap.components?.port_engine.destroyed).toBe(false);

    sim.applyDirectCapitalDamage(cap.id, 650, 'port_engine');
    expect(cap.components?.port_engine.destroyed).toBe(true);
    expect(cap.destructionStage).toBe('subsystem_failure');

    // Now breach spine -> fracture -> 6 separated structural chunks
    sim.applyDirectCapitalDamage(cap.id, 3000, 'spine');
    expect(cap.destructionStage).toBe('fracture');

    for (let i = 0; i < 120; i++) sim.stepFixed(1 / 60);
    expect(cap.alive).toBe(false);
    expect(cap.destructionStage).toBe('separated');

    const capChunks = sim.state.chunks.filter((c) => c.parentVesselId === cap.id);
    expect(capChunks.length).toBe(6);
    expect(capChunks.some((c) => c.inAtmosphere && c.heat > 0.3)).toBe(true);

    // Run until chunks descend to terrain
    for (let i = 0; i < 1200; i++) sim.stepFixed(1 / 60);
    expect(sim.state.scars.length).toBeGreaterThan(0);
  });

  it('deletes exposed vessels cleanly via vacuum blossoms WITHOUT spawning burning debris', () => {
    const sim = new SimulationEngine(777);
    const liner = sim.state.vessels.find((v) => v.vesselClass === 'evac_liner')!;
    const beforeChunks = sim.state.chunks.length;
    const beforeVacuum = sim.state.deletedByVacuum;

    sim.triggerVacuumBlossomAt({ ...liner.position }, 320);
    // Freeze liner in place so it stays inside the blossom radius during collapse
    sim.issueOrder([liner.id], 'hold');
    for (let i = 0; i < 350; i++) sim.stepFixed(1 / 60);

    expect(liner.alive).toBe(false);
    expect(liner.deletionCause).toBe('vacuum_blossom');
    expect(sim.state.deletedByVacuum).toBeGreaterThan(beforeVacuum);
    // Vacuum deletion must not spawn burning chunks for that vessel
    const linerChunks = sim.state.chunks.filter((c) => c.parentVesselId === liner.id);
    expect(linerChunks.length).toBe(0);
    expect(beforeChunks).toBeGreaterThanOrEqual(0);
  });

  it('steers non-holding vessels outward from telegraphed vacuum blossoms while holding vessels remain stationary', () => {
    const sim = new SimulationEngine(515);
    const interceptor = sim.state.vessels.find((v) => v.vesselClass === 'interceptor')!;
    const blossomOrigin = {
      x: interceptor.position.x + 15,
      y: interceptor.position.y,
      z: interceptor.position.z + 15,
    };
    const startDist = Math.hypot(
      interceptor.position.x - blossomOrigin.x,
      interceptor.position.y - blossomOrigin.y,
      interceptor.position.z - blossomOrigin.z,
    );
    sim.issueOrder([interceptor.id], 'move', blossomOrigin);
    sim.triggerVacuumBlossomAt(blossomOrigin, 300);
    for (let i = 0; i < 60; i++) sim.stepFixed(1 / 60);
    const afterDist = Math.hypot(
      interceptor.position.x - blossomOrigin.x,
      interceptor.position.y - blossomOrigin.y,
      interceptor.position.z - blossomOrigin.z,
    );
    expect(afterDist).toBeGreaterThan(startDist);
  });

  it('couples Vortenbray CPU pressure field to spatial hazard intensity and wind velocity', () => {
    const sim = new SimulationEngine(20261209);
    const vb = sim.state.vortenbray.position;
    const near = sampleSectorTeAtmosphere(sim.state, { x: vb.x + 120, y: vb.y, z: vb.z });
    const far = sampleSectorTeAtmosphere(sim.state, { x: vb.x + 2800, y: vb.y, z: vb.z });
    expect(near.pressure).toBeGreaterThan(far.pressure);
    expect(Math.hypot(near.wind.x, near.wind.z)).toBeGreaterThan(Math.hypot(far.wind.x, far.wind.z));
  });

  it('guarantees continuous finite craggy terrain matching OBSERVATORY_SITE.y', () => {
    expect(Number.isFinite(OBSERVATORY_SITE.y)).toBe(true);
    expect(sectorTeTerrainHeight(OBSERVATORY_SITE.x, OBSERVATORY_SITE.z)).toBeCloseTo(OBSERVATORY_SITE.y, 4);
    for (let x = -3000; x <= 3000; x += 600) {
      for (let z = -3000; z <= 3000; z += 600) {
        const y = sectorTeTerrainHeight(x, z);
        const ny = sectorTeTerrainHeight(x + 1, z + 1);
        expect(Number.isFinite(y)).toBe(true);
        expect(y).toBeGreaterThanOrEqual(28);
        expect(y).toBeLessThanOrEqual(1240);
        expect(Math.abs(ny - y)).toBeLessThan(12);
      }
    }
  });

  it('triggers local defeat when transport losses reach threshold and restores cleanly on reset()', () => {
    const sim = new SimulationEngine(20261209);
    const transports = sim.state.vessels.filter(
      (v) => v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter',
    );
    for (const t of transports.slice(0, sim.state.objective.maxAllowedLost)) {
      sim.applyDirectCapitalDamage(t.id, 9999);
    }
    sim.stepFixed(1 / 60);
    expect(sim.state.objective.status).toBe('defeat');
    expect(sim.getAftermath().localResult).toBe('defeat');

    sim.reset(20261209);
    expect(sim.state.objective.status).toBe('active');
    expect(sim.state.objective.lostTransports).toBe(0);
    expect(sim.getTelemetry().activeSimulatedVessels).toBeGreaterThanOrEqual(300);
  });

  it('reports a completed frame-time window and counts long stalls at full duration', () => {
    const gov = new RenderGovernor('balanced', false);
    for (let i = 0; i < 90; i++) gov.recordFrameMs(1000 / 60);
    expect(gov.getStats()).toBeNull();
    gov.recordFrameMs(600);
    expect(gov.getStats()).toEqual({
      fps: 43.33,
      p50Ms: 16.67,
      p95Ms: 16.67,
      stalls: 1,
      estimatedDroppedFrames: 35,
      sampleCount: 91,
      windowMs: 2100,
    });
    gov.setPreset('high');
    expect(gov.getStats()).toBeNull();
  });
});
