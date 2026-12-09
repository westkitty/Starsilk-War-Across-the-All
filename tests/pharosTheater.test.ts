import { describe, expect, it } from 'vitest';
import { SimulationEngine, FIXED_DT } from '../src/sim/simulationEngine';

describe('Pharos Theater — Siege of the Ruby Eclipse (Year 121)', () => {
  it('spawns 320 autonomous vessels with unlabeled defenders and zero Sector Te vacuum blossoms', () => {
    const sim = new SimulationEngine(20261209, 'pharos', 'historical');
    const tel = sim.getTelemetry();

    expect(tel.theater).toBe('pharos');
    expect(tel.activeSimulatedVessels).toBe(320);
    expect(tel.activeSimulatedVessels).toBeGreaterThanOrEqual(300);
    expect(tel.aliveByClass.capital).toBe(6);
    expect(tel.aliveByClass.defense_platform).toBe(6);
    expect(tel.aliveByClass.drakken_skirmisher).toBe(38);
    expect(tel.activeVacuumBlossoms).toBe(0);

    const pylonNames = sim.state.vessels
      .filter((v) => v.faction === 'drakken' && v.vesselClass === 'defense_platform')
      .map((v) => v.callsign);
    expect(pylonNames).toEqual([
      'NODE-PYLON-01',
      'NODE-PYLON-02',
      'NODE-PYLON-03',
      'NODE-PYLON-04',
      'NODE-PYLON-05',
      'NODE-PYLON-06',
    ]);

    const defenderNames = sim.state.vessels
      .filter((v) => v.faction === 'drakken' && v.vesselClass === 'drakken_skirmisher')
      .map((v) => v.callsign);
    expect(defenderNames.every((n) => /^NODE-DEF-\d{2}$/.test(n))).toBe(true);
  });

  it('produces identical deterministic telemetry and vessel kinematics across replays', () => {
    const a = new SimulationEngine(20261209, 'pharos', 'historical');
    const b = new SimulationEngine(20261209, 'pharos', 'historical');

    for (let i = 0; i < 180; i++) {
      a.stepFixed(FIXED_DT);
      b.stepFixed(FIXED_DT);
    }

    expect(a.getTelemetry()).toEqual(b.getTelemetry());
    expect(a.state.vessels.slice(0, 12).map((v) => v.position)).toEqual(
      b.state.vessels.slice(0, 12).map((v) => v.position),
    );
  });

  it('keeps fractured capital debris in true zero-gravity orbital drift with zero atmospheric smoke', () => {
    const sim = new SimulationEngine(20261209, 'pharos', 'historical');
    const cap = sim.state.vessels.find((v) => v.vesselClass === 'capital' && v.alive);
    expect(cap).toBeDefined();

    sim.applyDirectCapitalDamage(cap!.id, 4500, 'spine');
    for (let i = 0; i < 180; i++) {
      sim.stepFixed(FIXED_DT);
    }

    expect(sim.state.chunks.length).toBeGreaterThanOrEqual(4);
    expect(sim.state.scars.length).toBe(0);
    expect(sim.state.blossoms.length).toBe(0);

    for (const chunk of sim.state.chunks) {
      expect(chunk.inAtmosphere).toBe(false);
      expect(chunk.impacted).toBe(false);
      expect(chunk.smokeIntensity).toBe(0);
      const speed = Math.hypot(chunk.velocity.x, chunk.velocity.y, chunk.velocity.z);
      expect(speed).toBeGreaterThan(5);
    }
  });

  it('enforces local victory, defeat, Year 121 unsettled aftermath boundaries, zero invented canon, and clean reset', () => {
    const sim = new SimulationEngine(20261209, 'pharos', 'historical');
    const pylons = sim.state.vessels.filter(
      (v) => v.faction === 'drakken' && v.vesselClass === 'defense_platform' && v.alive,
    );
    expect(pylons.length).toBe(6);

    for (const p of pylons.slice(0, 4)) {
      sim.applyDirectCapitalDamage(p.id, 9999);
    }
    sim.stepFixed(FIXED_DT);

    const victoryAf = sim.getAftermath();
    expect(victoryAf.localResult).toBe('victory');
    expect(victoryAf.hardpointsSuppressed).toBe(4);
    expect(victoryAf.historicalDateLabel).toContain('Year 121');
    expect(victoryAf.historicalBoundaryNote).toMatch(/unsettled/i);

    const allCopy = `${victoryAf.historicalDateLabel} ${victoryAf.localReason} ${victoryAf.historicalBoundaryNote}`;
    expect(allCopy).not.toMatch(/blood ring|siege wall|meridian/i);

    sim.reset(20261209, 'pharos', 'historical');
    expect(sim.getTelemetry().objectiveStatus).toBe('active');
    expect(sim.getTelemetry().activeSimulatedVessels).toBe(320);
    expect(sim.state.objective.hardpointsSuppressed).toBe(0);
    expect(sim.state.chunks.length).toBe(0);

    const caps = sim.state.vessels.filter((v) => v.vesselClass === 'capital' && v.alive);
    for (const c of caps.slice(0, 4)) {
      sim.applyDirectCapitalDamage(c.id, 9999, 'spine');
    }
    for (let i = 0; i < 90; i++) {
      sim.stepFixed(FIXED_DT);
    }

    const defeatAf = sim.getAftermath();
    expect(defeatAf.localResult).toBe('defeat');
    expect(defeatAf.capitalsLost).toBeGreaterThanOrEqual(4);
  });
});
