import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/simulationEngine';
import { sampleSectorTeAtmosphere } from '../src/sim/environmentFieldCpu';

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

  it('couples Vortenbray CPU pressure field to spatial hazard intensity and wind velocity', () => {
    const sim = new SimulationEngine(20261209);
    const vb = sim.state.vortenbray.position;
    const near = sampleSectorTeAtmosphere(sim.state, { x: vb.x + 120, y: vb.y, z: vb.z });
    const far = sampleSectorTeAtmosphere(sim.state, { x: vb.x + 2800, y: vb.y, z: vb.z });
    expect(near.pressure).toBeGreaterThan(far.pressure);
    expect(Math.hypot(near.wind.x, near.wind.z)).toBeGreaterThan(Math.hypot(far.wind.x, far.wind.z));
  });
});
