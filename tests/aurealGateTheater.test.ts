import { describe, expect, it } from 'vitest';
import { SimulationEngine, FIXED_DT } from '../src/sim/simulationEngine';
import { AUREAL_RESCUE_CORRIDOR_Z } from '../src/sim/aurealSystem';

describe("Aureal Gate & Hal'Ven Heliocide Theater (Year 170)", () => {
  it('spawns 324 autonomous vessels across combat, rescue, conduit relays, and zero Sector Te blossoms', () => {
    const sim = new SimulationEngine(20261209, 'aureal-gate', 'historical');
    const tel = sim.getTelemetry();

    expect(tel.theater).toBe('aureal-gate');
    expect(tel.activeSimulatedVessels).toBe(324);
    expect(tel.activeSimulatedVessels).toBeGreaterThanOrEqual(300);
    expect(tel.aliveByClass.capital).toBe(6);
    expect(tel.aliveByClass.line).toBe(96);
    expect(tel.aliveByClass.interceptor).toBe(164);
    expect(tel.aliveByClass.evac_liner).toBe(10);
    expect(tel.aliveByClass.freighter).toBe(8);
    expect(tel.aliveByClass.defense_platform).toBe(10);
    expect(tel.aliveByClass.drakken_skirmisher).toBe(30);
    expect(tel.activeVacuumBlossoms).toBe(0);
    expect(sim.state.aureal.phase).toBe('conventional');
    expect(sim.state.aureal.historicalStatusLine).toContain('YEAR 170');
  });

  it('produces identical deterministic telemetry and kinematics across seeded runs', () => {
    const a = new SimulationEngine(20261209, 'aureal-gate', 'historical');
    const b = new SimulationEngine(20261209, 'aureal-gate', 'historical');

    for (let i = 0; i < 180; i++) {
      a.stepFixed(FIXED_DT);
      b.stepFixed(FIXED_DT);
    }

    expect(a.getTelemetry()).toEqual(b.getTelemetry());
    expect(a.state.vessels.slice(0, 12).map((v) => v.position)).toEqual(
      b.state.vessels.slice(0, 12).map((v) => v.position),
    );
  });

  it('walks causal Year 170 progression from weaponization to distinct Hal\'Ven heliocide and Siege Wall containment', () => {
    const sim = new SimulationEngine(20261209, 'aureal-gate', 'historical');

    sim.state.simTime = 24;
    sim.stepFixed(FIXED_DT);
    expect(sim.state.aureal.phase).toBe('weaponization');
    expect(sim.state.aureal.historicalStatusLine).toContain('SHARD GOD');
    expect(sim.state.recentEvents.some((e) => e.kind === 'starsilk_weaponization')).toBe(true);

    sim.state.simTime = 46;
    sim.stepFixed(FIXED_DT);
    expect(sim.state.aureal.phase).toBe('halven_extraction');
    expect(sim.state.aureal.historicalStatusLine).toContain("HAL'VEN");

    sim.state.simTime = 68;
    sim.stepFixed(FIXED_DT);
    expect(sim.state.aureal.phase).toBe('heliocide_collapse');
    expect(sim.state.recentEvents.some((e) => e.kind === 'heliocide_collapse')).toBe(true);

    sim.state.simTime = 108;
    sim.stepFixed(FIXED_DT);
    expect(sim.state.aureal.phase).toBe('siege_wall');
    expect(sim.state.aureal.siegeWallProgress).toBeGreaterThanOrEqual(0.75);
    expect(sim.state.aureal.historicalStatusLine).toBe('CONTAINMENT ACHIEVED');
  });

  it('keeps fractured capital debris in zero-gravity orbital drift with zero atmospheric scars', () => {
    const sim = new SimulationEngine(20261209, 'aureal-gate', 'historical');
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
    }
  });

  it('decouples local rescue victory/defeat from Containment, upholds canon rules, and resets cleanly', () => {
    const sim = new SimulationEngine(20261209, 'aureal-gate', 'historical');
    sim.setAurealPhase('siege_wall');

    const rescuers = sim.state.vessels.filter(
      (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive,
    );
    for (const r of rescuers.slice(0, sim.state.aureal.rescueTarget)) {
      r.position.z = AUREAL_RESCUE_CORRIDOR_Z + 120;
    }
    sim.stepFixed(FIXED_DT);

    const victoryAf = sim.getAftermath();
    expect(victoryAf.localResult).toBe('victory');
    expect(victoryAf.rescuedVessels).toBeGreaterThanOrEqual(sim.state.aureal.rescueTarget);
    expect(victoryAf.containmentAchieved).toBe(true);
    expect(victoryAf.historicalDateLabel).toContain('Year 170');
    expect(victoryAf.historicalBoundaryNote).toMatch(/Hal'Ven/i);
    expect(victoryAf.historicalBoundaryNote).toMatch(/singularities/i);
    expect(victoryAf.historicalBoundaryNote).toMatch(/Siege Wall/i);

    const allCopy = `${victoryAf.historicalDateLabel} ${victoryAf.localReason} ${victoryAf.historicalBoundaryNote}`;
    expect(allCopy).not.toMatch(/blood ring|wordstreamer|tiger|starbinding|afterlife|17-year|seventeen-year|dexter|smudge/i);

    sim.reset(20261209, 'aureal-gate', 'historical');
    expect(sim.getTelemetry().activeSimulatedVessels).toBe(324);
    expect(sim.getTelemetry().objectiveStatus).toBe('active');
    expect(sim.state.aureal.phase).toBe('conventional');
    expect(sim.state.aureal.rescuedCount).toBe(0);
    expect(sim.state.chunks.length).toBe(0);

    const freshRescuers = sim.state.vessels.filter(
      (v) => (v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter') && v.alive,
    );
    for (const r of freshRescuers.slice(0, sim.state.aureal.maxLostRescueShips)) {
      sim.applyDirectCapitalDamage(r.id, 9999);
    }
    sim.stepFixed(FIXED_DT);

    const defeatAf = sim.getAftermath();
    expect(defeatAf.localResult).toBe('defeat');
  });
});
