import { ReplayController } from '../replay/replayController';
import { SimulationEngine, FIXED_DT } from '../sim/simulationEngine';
import type { ReplayTape, SimSpatialEvent, TheaterId } from '../sim/types';

/**
 * The single existing source-supported replay sequence filmed by STRINGENCY.
 *
 * Pharos — Year 121, Siege of the Ruby Eclipse, Historical Reconstruction mode,
 * seed 20261209 (the shipped default seed) for a fixed 2,400 fixed-step window
 * (40.000 s of simulation). No commands are injected: the tape is empty except
 * for its bounds, so chronology is exactly the untouched deterministic run.
 *
 * Verified (see scripts/cine/filmSourceReplay.mjs --verify): replaying this tape
 * reproduces the same six capital fractures the live run produces; nothing is
 * generated, reordered, or embellished.
 */
export const SOURCE_REPLAY_SEQUENCE = {
  id: 'pharos-siege-20261209-historical-2400',
  seed: 20261209,
  theater: 'pharos' as TheaterId,
  mode: 'historical' as const,
  label: 'Pharos · Year 121 · Siege of the Ruby Eclipse',
  subtitle: 'Administration assault on the Drakken Forward Node',
  startStep: 0,
  endStep: 2400,
  simSeconds: 40,
  sourceNote:
    'Existing deterministic theater replay (Historical Reconstruction, empty command tape). No new events, vessels, or outcomes are introduced.',
} as const;

export function sourceReplayTape(): ReplayTape {
  return {
    version: 1,
    seed: SOURCE_REPLAY_SEQUENCE.seed,
    theater: SOURCE_REPLAY_SEQUENCE.theater,
    mode: SOURCE_REPLAY_SEQUENCE.mode,
    envSeverity: 1,
    endStep: SOURCE_REPLAY_SEQUENCE.endStep,
    commands: [],
  };
}

/**
 * Bookmark -> ground-truth event position. Capital fracture bookmarks are emitted
 * with the fractured hull position; the Director bookmark id equals the event id.
 */
export interface FootageEvent {
  id: number;
  kind: SimSpatialEvent['kind'];
  label: string;
  time: number;
  step: number;
  position: { x: number; y: number; z: number };
  /** Coverage radius used for visibility scoring (metres). */
  coverageRadius: number;
  /**
   * True when the source event is an authored structural break (a capital hull
   * fracture) as opposed to an incidental weapons-exchange hit.
   */
  structural: boolean;
}

const COVERAGE_RADIUS: Partial<Record<SimSpatialEvent['kind'], number>> = {
  capital_fracture: 200,
  debris_cloud_entry: 150,
  debris_impact: 150,
  starsilk_weaponization: 320,
  heliocide_collapse: 320,
  vacuum_deletion: 220,
  evac_escaped: 120,
};

export interface ReplayFrame {
  step: number;
  simTime: number;
  vessels: Array<{
    id: number;
    position: { x: number; y: number; z: number };
    radius: number;
    alive: boolean;
    vesselClass: string;
    callsign: string;
    destructionStage: string;
  }>;
  chunks: Array<{ id: number; position: { x: number; y: number; z: number }; scale: number }>;
}

/**
 * Deterministic pre-roll of the source replay. This drives only the simulation
 * core (no renderer), and is reused for ground-truth evidence and for offline
 * shot-path validation. The interactive experience runs the identical replay
 * live through ReplayController.
 */
export class SourceReplayOracle {
  public readonly events: FootageEvent[] = [];
  private readonly frames: ReplayFrame[] = [];
  private readonly byStep = new Map<number, ReplayFrame>();

  constructor() {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    this.capture(sim, 0);
    let guard = 0;
    while (replay.isPlaying() && guard++ < SOURCE_REPLAY_SEQUENCE.endStep + 8) {
      replay.stepFixed(sim, FIXED_DT);
      for (const ev of sim.state.recentEvents) {
        if (
          ev.kind === 'capital_fracture' ||
          ev.kind === 'debris_cloud_entry' ||
          ev.kind === 'debris_impact' ||
          ev.kind === 'starsilk_weaponization' ||
          ev.kind === 'heliocide_collapse' ||
          ev.kind === 'vacuum_deletion'
        ) {
          this.events.push({
            id: ev.id,
            kind: ev.kind,
            label: labelFor(ev.kind, ev.time),
            time: ev.time,
            step: sim.state.stepCount,
            position: { ...ev.position },
            coverageRadius: COVERAGE_RADIUS[ev.kind] ?? 180,
            structural: ev.kind === 'capital_fracture',
          });
        }
      }
      sim.state.recentEvents.length = 0;
      this.capture(sim, sim.state.stepCount);
    }
  }

  private capture(sim: SimulationEngine, step: number): void {
    const frame: ReplayFrame = {
      step,
      simTime: sim.state.simTime,
      vessels: sim.state.vessels.map((v) => ({
        id: v.id,
        position: { ...v.position },
        radius: v.radius,
        alive: v.alive,
        vesselClass: v.vesselClass,
        callsign: v.callsign,
        destructionStage: v.destructionStage,
      })),
      chunks: sim.state.chunks.map((c) => ({ id: c.id, position: { ...c.position }, scale: c.scale })),
    };
    this.frames.push(frame);
    this.byStep.set(step, frame);
  }

  public get endStep(): number {
    return SOURCE_REPLAY_SEQUENCE.endStep;
  }

  public frameAt(step: number): ReplayFrame | null {
    const clamped = Math.max(0, Math.min(SOURCE_REPLAY_SEQUENCE.endStep, Math.round(step)));
    return this.byStep.get(clamped) ?? this.frames[this.frames.length - 1] ?? null;
  }

  public eventById(id: number): FootageEvent | undefined {
    return this.events.find((e) => e.id === id);
  }

  /** Checks the pre-roll reproduces the canonical Pharos capital-fracture chronology. */
  public verifyChronology(): { ok: boolean; detail: string } {
    const fractures = this.events.filter((e) => e.kind === 'capital_fracture').map((e) => e.time);
    const expected = [3.1166666666666605, 12.683333333333543, 12.716666666666878, 14.76666666666698, 20.116666666666806, 32.99999999999941];
    const ok =
      fractures.length === expected.length &&
      fractures.every((t, i) => Math.abs(t - expected[i]) < 1e-6);
    return {
      ok,
      detail: ok
        ? `${fractures.length} capital fractures at ${fractures.map((t) => t.toFixed(2)).join(', ')} s — identical to the live source replay`
        : `fracture chronology changed: ${JSON.stringify(fractures)}`,
    };
  }
}

function labelFor(kind: SimSpatialEvent['kind'], time: number): string {
  const t = `${time.toFixed(1)}s`;
  switch (kind) {
    case 'capital_fracture':
      return `Capital Fracture (${t})`;
    case 'debris_cloud_entry':
      return `Debris Cloud Entry (${t})`;
    case 'debris_impact':
      return `Debris Surface Impact (${t})`;
    case 'starsilk_weaponization':
      return `Starsilk Weaponized (${t})`;
    case 'heliocide_collapse':
      return `Hal'Ven Collapse (${t})`;
    case 'vacuum_deletion':
      return `Vacuum Blossom Deletion (${t})`;
    default:
      return `${kind} (${t})`;
  }
}
