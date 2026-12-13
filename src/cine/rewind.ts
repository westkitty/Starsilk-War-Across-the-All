import { FIXED_DT, type SimulationEngine } from '../sim/simulationEngine';
import type { ReplayController } from '../replay/replayController';
import type { SimulationState } from '../sim/types';
import { SOURCE_REPLAY_SEQUENCE, sourceReplayTape } from './sourceReplay';

/**
 * Exact rewind for the filmable source replay — additive, and it does not touch
 * the deterministic core.
 *
 * The core has no seek: a backwards scrub replays from step 0, which costs
 * 0.64 ms per step (a full 2,400-step replay is ~1.5 s measured on this
 * machine). Scrubbing the review slider fires an input event per pixel, so the
 * old behaviour replayed the whole window many times per drag.
 *
 * A checkpoint is a deep clone of the simulation state *plus* the two pieces of
 * engine state that live outside it: the PRNG word and the bookmark
 * high-water mark. Cloning only the state is NOT enough — the restored RNG is
 * the initial seed, so replay diverges (proved: 200 vs 1,260 steps, different
 * nextId, different chunk positions). Rehydrating both makes restore-then-step
 * bit-identical to an uninterrupted run (tests/cineRewind.test.ts).
 *
 * Cost per checkpoint: ~2.8 ms to clone, 0.21 MB resident. At 120 steps apart
 * the whole 40 s sequence needs 20 checkpoints (4.2 MB) and a scrub costs at
 * most one 120-step replay (~77 ms) instead of 1.5 s.
 */

const CHECKPOINT_SPACING_STEPS = 120;
const MAX_CHECKPOINTS = 24;

interface Checkpoint {
  step: number;
  state: SimulationState;
  rngState: number;
  lastBookmarkedEventId: number;
}

/** The two engine fields a checkpoint has to carry alongside `state`. */
interface SimInternals {
  rng: { state: number };
  lastBookmarkedEventId: number;
}

export interface SeekResult {
  /** True when no usable checkpoint existed and the replay restarted from step 0. */
  restartedFromZero: boolean;
  /** Simulated steps actually advanced during this seek. */
  stepsRun: number;
  /** Wall-clock milliseconds spent in the seek. */
  elapsedMs: number;
}

export class ReplayRewinder {
  private readonly checkpoints: Checkpoint[] = [];

  public get count(): number {
    return this.checkpoints.length;
  }

  public reset(): void {
    this.checkpoints.length = 0;
  }

  /** Nearest checkpoint at or before `step`, if one exists. */
  public nearestBefore(step: number): Checkpoint | null {
    let best: Checkpoint | null = null;
    for (const c of this.checkpoints) {
      if (c.step <= step && (best === null || c.step > best.step)) best = c;
    }
    return best;
  }

  /**
   * Cheap: called once per frame while the source clock advances. Only clones
   * when the step count has newly crossed a checkpoint boundary, so a 4 s
   * slice of the sequence costs one 2.8 ms clone.
   */
  public consider(sim: SimulationEngine): void {
    const step = sim.state.stepCount;
    // A checkpoint at the bounded end would carry a finished replay: restoring it
    // yields a held clock, so a later forward seek could not advance past the
    // target's tail. That window is small and cheap to re-run from the previous
    // checkpoint, so it is deliberately not cached.
    if (step >= SOURCE_REPLAY_SEQUENCE.endStep) return;
    if (step % CHECKPOINT_SPACING_STEPS !== 0) return;
    if (this.checkpoints.some((c) => c.step === step)) return;
    this.push(sim, step);
  }

  private push(sim: SimulationEngine, step: number): void {
    const internals = sim as unknown as SimInternals;
    this.checkpoints.push({
      step,
      state: structuredClone(sim.state),
      rngState: internals.rng.state,
      lastBookmarkedEventId: internals.lastBookmarkedEventId,
    });
    this.checkpoints.sort((a, b) => a.step - b.step);
    while (this.checkpoints.length > MAX_CHECKPOINTS) this.checkpoints.shift();
  }

  /**
   * Puts `sim` at exactly `target` steps and leaves the replay clock consistent.
   * Backwards seeks use the nearest checkpoint; if none is available the replay
   * restarts from step 0 and re-records checkpoints on the way, so one slow
   * seek heals every subsequent one.
   */
  public seek(sim: SimulationEngine, replay: ReplayController, target: number): SeekResult {
    const started = performance.now();
    const goal = Math.max(0, Math.min(SOURCE_REPLAY_SEQUENCE.endStep, Math.round(target)));
    const clockShouldRun = goal < SOURCE_REPLAY_SEQUENCE.endStep;
    let restartedFromZero = false;

    // Two reasons to jump instead of continuing: we must go backwards, or the
    // replay clock has stopped (end of sequence) and we still need it running.
    const mustRewind = sim.state.stepCount > goal;
    const mustRearm = !mustRewind && clockShouldRun && !replay.isPlaying();
    if (mustRewind || mustRearm) {
      const anchor = this.nearestBefore(goal);
      // startPlayback resets the sim to step 0; that is the only public way to
      // re-arm the controller, and we overwrite the state immediately after.
      replay.startPlayback(sim, sourceReplayTape());
      sim.setRecordingEnabled(false);
      if (anchor !== null) {
        this.restore(sim, anchor);
      } else {
        restartedFromZero = true;
      }
    }

    let stepsRun = 0;
    let guard = 0;
    while (sim.state.stepCount < goal && guard++ < SOURCE_REPLAY_SEQUENCE.endStep + 8) {
      replay.stepFixed(sim, FIXED_DT);
      sim.state.recentEvents.length = 0;
      this.consider(sim);
      stepsRun++;
    }
    // The experience never issues sim orders; keep command recording off either way.
    sim.setRecordingEnabled(false);
    return { restartedFromZero, stepsRun, elapsedMs: performance.now() - started };
  }

  private restore(sim: SimulationEngine, ck: Checkpoint): void {
    // Clone on restore: the checkpoint must stay pristine across repeated seeks.
    const copy = structuredClone(ck.state);
    if (!copy || typeof copy !== 'object') throw new Error(`rewind: checkpoint ${ck.step} failed to clone`);
    sim.state = copy;
    const internals = sim as unknown as SimInternals;
    internals.rng.state = ck.rngState;
    internals.lastBookmarkedEventId = ck.lastBookmarkedEventId;
  }
}
