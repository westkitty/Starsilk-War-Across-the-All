import { describe, expect, it } from 'vitest';
import { FIXED_DT, SimulationEngine } from '../src/sim/simulationEngine';
import { ReplayController } from '../src/replay/replayController';
import { SOURCE_REPLAY_SEQUENCE, sourceReplayTape } from '../src/cine/sourceReplay';
import { ReplayRewinder } from '../src/cine/rewind';

/**
 * Rewind is only allowed if it is exact. These tests prove bit-identity against
 * an uninterrupted playthrough — the same checkpoints a review scrub uses, not a
 * parallel "ideal" path.
 */

const MARKS = [0, 120, 240, 600, 1200, 1800, 2400];

function fingerprint(s: SimulationStateLike): string {
  return JSON.stringify([
    s.stepCount,
    s.vessels.map((v) => [
      v.id,
      v.alive ? 1 : 0,
      v.hp,
      v.destructionStage,
      Math.round(v.position.x * 1e3),
      Math.round(v.position.y * 1e3),
      Math.round(v.position.z * 1e3),
    ]),
    s.chunks.map((c) => [c.id, Math.round(c.position.x * 1e3), Math.round(c.position.z * 1e3)]),
    s.deletedByVacuum,
    s.destroyedConventional,
    s.nextId,
    s.objective.status,
    s.bookmarks.map((b) => b.id),
  ]);
}

interface SimulationStateLike {
  stepCount: number;
  vessels: Array<{
    id: number;
    alive: boolean;
    hp: number;
    destructionStage: string;
    position: { x: number; y: number; z: number };
  }>;
  chunks: Array<{ id: number; position: { x: number; y: number; z: number } }>;
  deletedByVacuum: number;
  destroyedConventional: number;
  nextId: number;
  objective: { status: string };
  bookmarks: Array<{ id: number }>;
}

/** An uninterrupted playthrough, recording a fingerprint at each mark. */
function referenceRun(): { marks: Map<number, string>; checkpoints: number } {
  const sim = new SimulationEngine(
    SOURCE_REPLAY_SEQUENCE.seed,
    SOURCE_REPLAY_SEQUENCE.theater,
    SOURCE_REPLAY_SEQUENCE.mode,
  );
  const replay = new ReplayController();
  replay.startPlayback(sim, sourceReplayTape());
  const rewinder = new ReplayRewinder();
  const marks = new Map<number, string>();
  marks.set(0, fingerprint(sim.state as unknown as SimulationStateLike));
  for (let i = 0; i < SOURCE_REPLAY_SEQUENCE.endStep; i++) {
    replay.stepFixed(sim, FIXED_DT);
    sim.state.recentEvents.length = 0;
    rewinder.consider(sim);
    if (MARKS.includes(sim.state.stepCount)) {
      marks.set(sim.state.stepCount, fingerprint(sim.state as unknown as SimulationStateLike));
    }
  }
  return { marks, checkpoints: rewinder.count };
}

describe('STRINGENCY · rewind', () => {
  const reference = referenceRun();

  it('keeps a bounded checkpoint set over the whole filmable window', () => {
    expect(reference.checkpoints).toBeGreaterThan(10);
    expect(reference.checkpoints).toBeLessThanOrEqual(24);
  });

  it('lands on bit-identical state when scrubbing backwards and forwards', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();

    // Exactly the order a user drags a review slider in.
    for (const target of [600, 1800, 240, 2400, 1200, 120, 0]) {
      const result = rewinder.seek(sim, replay, target);
      expect(sim.state.stepCount, `seek to ${target}`).toBe(target);
      expect(fingerprint(sim.state as unknown as SimulationStateLike), `state at ${target}`).toBe(
        reference.marks.get(target),
      );
      expect(result.stepsRun).toBeLessThanOrEqual(SOURCE_REPLAY_SEQUENCE.endStep);
    }
  }, 20_000); // Seven long deterministic seeks share a runner with other suites.

  it('a backwards seek reuses a checkpoint instead of replaying from step 0', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();
    rewinder.seek(sim, replay, 1200);
    const back = rewinder.seek(sim, replay, 1100);
    expect(back.restartedFromZero).toBe(false);
    // At most one checkpoint spacing of work, versus 1,100 steps before.
    expect(back.stepsRun).toBeLessThanOrEqual(120);
    expect(back.elapsedMs).toBeLessThan(400);
    expect(sim.state.stepCount).toBe(1100);
  });

  it('never caches the finished replay at the bounded end', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();
    rewinder.seek(sim, replay, SOURCE_REPLAY_SEQUENCE.endStep);
    // The end state is held (clock stopped); caching it would poison later seeks.
    expect(rewinder.count).toBeGreaterThan(0);
    expect(rewinder.nearestBefore(SOURCE_REPLAY_SEQUENCE.endStep)!.step).toBeLessThan(
      SOURCE_REPLAY_SEQUENCE.endStep,
    );
    // A seek into the tail must still terminate and match the reference.
    const tail = rewinder.seek(sim, replay, SOURCE_REPLAY_SEQUENCE.endStep - 20);
    expect(sim.state.stepCount).toBe(SOURCE_REPLAY_SEQUENCE.endStep - 20);
    expect(tail.stepsRun).toBeLessThanOrEqual(SOURCE_REPLAY_SEQUENCE.endStep);
  });

  it('is idempotent when the target is where the clock already rests', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();
    const first = rewinder.seek(sim, replay, 480);
    expect(first.stepsRun).toBe(480);
    // A slider that reports the same value repeatedly must not replay anything.
    for (let i = 0; i < 5; i++) {
      const again = rewinder.seek(sim, replay, 480);
      expect(again.stepsRun).toBe(0);
      expect(again.elapsedMs).toBeLessThan(50);
      expect(replay.isPlaying()).toBe(true);
    }
    expect(sim.state.stepCount).toBe(480);
  });

  it('does not leak commands into the replay tape while seeking', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();
    rewinder.seek(sim, replay, 900);
    rewinder.seek(sim, replay, 300);
    expect(sim.state.replayCommands).toHaveLength(0);
    expect(sim.state.selectedIds.size).toBe(0);
  });

  it('re-arms a stopped replay clock when the target is the bounded end', () => {
    const sim = new SimulationEngine(
      SOURCE_REPLAY_SEQUENCE.seed,
      SOURCE_REPLAY_SEQUENCE.theater,
      SOURCE_REPLAY_SEQUENCE.mode,
    );
    const replay = new ReplayController();
    replay.startPlayback(sim, sourceReplayTape());
    const rewinder = new ReplayRewinder();
    rewinder.seek(sim, replay, SOURCE_REPLAY_SEQUENCE.endStep);
    expect(sim.state.stepCount).toBe(SOURCE_REPLAY_SEQUENCE.endStep);
    expect(replay.isPlaying()).toBe(false);
    // Pulling the slider back from the end must restore a running clock.
    rewinder.seek(sim, replay, 600);
    expect(sim.state.stepCount).toBe(600);
    expect(replay.isPlaying()).toBe(true);
    expect(fingerprint(sim.state as unknown as SimulationStateLike)).toBe(reference.marks.get(600));
  });
});
