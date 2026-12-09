import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/simulationEngine';
import { computeFormationOffset } from '../src/sim/formations';
import type { FormationType, OrderType } from '../src/sim/types';

describe('Fleet Simulation & Tactical Orders', () => {
  it('starts with >= 300 active autonomous simulated vessels across three core classes plus civilian & defense craft', () => {
    const sim = new SimulationEngine(20261209);
    const tel = sim.getTelemetry();
    expect(tel.activeSimulatedVessels).toBeGreaterThanOrEqual(300);
    expect(tel.aliveByClass.interceptor).toBeGreaterThanOrEqual(100);
    expect(tel.aliveByClass.line).toBeGreaterThanOrEqual(50);
    expect(tel.aliveByClass.capital).toBeGreaterThanOrEqual(4);
    expect(tel.aliveByClass.evac_liner).toBeGreaterThanOrEqual(10);
    expect(tel.aliveByClass.drakken_skirmisher).toBeGreaterThanOrEqual(20);
  });

  it('supports selection, control groups, all 5 formations, and all 7 tactical orders', () => {
    const sim = new SimulationEngine(20261209);
    const groupIds = sim.selectControlGroup(1);
    expect(groupIds.length).toBeGreaterThan(10);
    expect(sim.getTelemetry().selectedCount).toBe(groupIds.length);

    const formations: FormationType[] = ['line', 'wedge', 'screen', 'dispersed', 'escort'];
    const offsets = formations.map((f) => computeFormationOffset(f, 3, 12, { x: 0, y: 0, z: -1 }));
    // Distinct formations yield distinct geometry
    const uniqueSerialized = new Set(offsets.map((o) => `${o.x.toFixed(2)},${o.y.toFixed(2)},${o.z.toFixed(2)}`));
    expect(uniqueSerialized.size).toBe(5);

    const sampleShip = sim.state.vessels.find(
      (v) => v.groupId === 1 && v.vesselClass === 'line',
    )!;
    const beforePos = { ...sampleShip.position };

    const orders: OrderType[] = ['move', 'attack', 'escort', 'patrol', 'hold', 'retreat', 'regroup'];
    for (const ord of orders) {
      const n = sim.issueOrder([sampleShip.id], ord, { x: 650, y: 1500, z: 220 });
      expect(n).toBe(1);
      expect(sampleShip.order).toBe(ord);
    }

    sim.setFormation([sampleShip.id], 'wedge');
    expect(sampleShip.formation).toBe('wedge');

    sim.issueOrder([sampleShip.id], 'move', { x: 1200, y: 1750, z: -200 });
    for (let i = 0; i < 120; i++) sim.stepFixed(1 / 60);
    const moved =
      Math.hypot(
        sampleShip.position.x - beforePos.x,
        sampleShip.position.y - beforePos.y,
        sampleShip.position.z - beforePos.z,
      );
    expect(moved).toBeGreaterThan(20);
  });

  it('prevents destroyed vessels from continuing to fight', () => {
    const sim = new SimulationEngine(42);
    const frigate = sim.state.vessels.find((v) => v.vesselClass === 'line')!;
    const beforeBeams = sim.state.beams.length;
    sim.applyDirectCapitalDamage(frigate.id, 9999);
    expect(frigate.alive).toBe(false);
    for (let i = 0; i < 180; i++) sim.stepFixed(1 / 60);
    const firedByDead = sim.state.beams.filter((b) => b.sourceId === frigate.id);
    expect(firedByDead.length).toBe(0);
    expect(beforeBeams).toBeGreaterThanOrEqual(0);
  });
});
