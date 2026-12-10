import type { ReplayCommandEntry, ReplayTape } from '../sim/types';
import { FIXED_DT, type SimulationEngine } from '../sim/simulationEngine';

export class ReplayController {
  private tape: ReplayTape | null = null;
  private playing = false;
  private cursor = 0;
  private accumulator = 0;

  public exportTape(sim: SimulationEngine): ReplayTape {
    return {
      version: 1,
      seed: sim.state.seed,
      theater: sim.state.theater,
      mode: sim.state.mode,
      envSeverity: sim.initialEnvSeverity,
      endStep: sim.state.stepCount,
      commands: sim.state.replayCommands.map((c) => ({
        ...c,
        unitIds: c.unitIds ? [...c.unitIds] : undefined,
        targetPos: c.targetPos ? { ...c.targetPos } : undefined,
      })),
    };
  }

  public startPlayback(sim: SimulationEngine, tape: ReplayTape): void {
    this.tape = {
      ...tape,
      commands: tape.commands
        .map((c) => ({
          ...c,
          unitIds: c.unitIds ? [...c.unitIds] : undefined,
          targetPos: c.targetPos ? { ...c.targetPos } : undefined,
        }))
        .sort((a, b) => a.step - b.step),
    };
    this.cursor = 0;
    this.accumulator = 0;
    this.playing = this.tape.endStep > 0;
    sim.reset(this.tape.seed, this.tape.theater, this.tape.mode, {
      envSeverity: this.tape.envSeverity,
      recordCommands: false,
    });
    this.applyPendingForCurrentStep(sim);
    if (!this.playing) {
      this.finishPlayback(sim);
    }
  }

  public stopPlayback(sim?: SimulationEngine): void {
    if (sim && this.playing && this.tape) sim.state.replayCommands = this.tape.commands.slice(0, this.cursor);
    this.playing = false;
    this.tape = null;
    this.cursor = 0;
    this.accumulator = 0;
    if (sim) {
      sim.setRecordingEnabled(true);
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getState(sim: SimulationEngine): {
    playing: boolean;
    step: number;
    endStep: number;
    commandCount: number;
  } {
    return {
      playing: this.playing,
      step: sim.state.stepCount,
      endStep: this.tape ? this.tape.endStep : sim.state.stepCount,
      commandCount: this.tape ? this.tape.commands.length : sim.state.replayCommands.length,
    };
  }

  public stepFixed(sim: SimulationEngine, dt: number): boolean {
    if (!this.playing || !this.tape) {
      sim.stepFixed(dt);
      return false;
    }
    sim.stepFixed(dt);
    // Apply commands issued after this simulation tick before exposing its state.
    this.applyPendingForCurrentStep(sim);
    if (sim.state.stepCount >= this.tape.endStep) this.finishPlayback(sim);
    return this.playing;
  }

  public advance(sim: SimulationEngine, dt: number): void {
    this.accumulator = Math.min(this.accumulator + dt, FIXED_DT * 5);
    while (this.playing && this.accumulator >= FIXED_DT) {
      this.accumulator -= FIXED_DT;
      this.stepFixed(sim, FIXED_DT);
    }
  }

  private finishPlayback(sim: SimulationEngine): void {
    this.playing = false;
    sim.state.replayCommands = this.tape?.commands.slice() ?? [];
    sim.setRecordingEnabled(true);
  }

  private applyPendingForCurrentStep(sim: SimulationEngine): void {
    if (!this.tape) return;
    while (this.cursor < this.tape.commands.length && this.tape.commands[this.cursor].step <= sim.state.stepCount) {
      const cmd = this.tape.commands[this.cursor++];
      this.executeCommand(sim, cmd);
    }
  }

  private executeCommand(sim: SimulationEngine, cmd: ReplayCommandEntry): void {
    switch (cmd.kind) {
      case 'select':
        if (cmd.unitIds) sim.selectUnits(cmd.unitIds);
        break;
      case 'assign_group':
        if (cmd.unitIds && cmd.groupSlot !== undefined) sim.assignControlGroup(cmd.groupSlot, cmd.unitIds);
        break;
      case 'order':
        if (cmd.unitIds && cmd.order) {
          sim.issueOrder(cmd.unitIds, cmd.order, cmd.targetPos, cmd.targetId ?? null);
        }
        break;
      case 'formation':
        if (cmd.unitIds && cmd.formation) {
          sim.setFormation(cmd.unitIds, cmd.formation);
        }
        break;
      case 'spawn':
        if (cmd.vesselClass && cmd.faction && cmd.count) {
          sim.spawnSandboxSquadron(cmd.vesselClass, cmd.faction, cmd.count, cmd.targetPos, false);
        }
        break;
      case 'fracture':
        if (cmd.unitIds && cmd.unitIds.length > 0) {
          sim.applyDirectCapitalDamage(cmd.unitIds[0], cmd.damage ?? 3000, cmd.preferredComponent ?? (cmd.damage === undefined ? 'spine' : undefined));
        }
        break;
      case 'blossom':
        if (cmd.targetPos) {
          sim.triggerVacuumBlossomAt(cmd.targetPos, cmd.radius ?? 280);
        }
        break;
      case 'aureal_phase':
        if (cmd.aurealPhase) {
          sim.setAurealPhase(cmd.aurealPhase);
        }
        break;
      case 'env_severity':
        if (cmd.envSeverity !== undefined) {
          sim.setEnvironmentalSeverity(cmd.envSeverity);
        }
        break;
    }
  }
}
