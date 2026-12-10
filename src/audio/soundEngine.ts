import type { SimulationState, TheaterId } from '../sim/types';

export interface SoundEngineState {
  enabled: boolean;
  muted: boolean;
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  ducked: boolean;
  contextState: string;
}

/**
 * Original procedural Web Audio API score & spatial soundscape.
 * - Strictly opt-in (AudioContext created only upon user action).
 * - Zero Math.random() calls (uses deterministic LCG for procedural noise).
 * - Separates Music / SFX / Ambience busses with automatic critical alert ducking.
 */
export class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;

  private droneOscA: OscillatorNode | null = null;
  private droneOscB: OscillatorNode | null = null;
  private shimmerOsc: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;

  private enabled = false;
  private muted = false;
  private musicVolume = 0.48;
  private sfxVolume = 0.68;
  private ambienceVolume = 0.45;
  private paused = false;
  private duckTimer = 0;
  private currentTheater: TheaterId = 'sector-te';

  public toggleEnabled(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && !this.ctx) {
      this.initGraph();
    }
    if (this.ctx && enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncGains();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
  }

  public setVolumes(opts: { music?: number; sfx?: number; ambience?: number }): void {
    if (opts.music !== undefined) this.musicVolume = Math.max(0, Math.min(1, opts.music));
    if (opts.sfx !== undefined) this.sfxVolume = Math.max(0, Math.min(1, opts.sfx));
    if (opts.ambience !== undefined) this.ambienceVolume = Math.max(0, Math.min(1, opts.ambience));
    this.syncGains();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncGains();
  }

  public duckMusic(seconds = 2.4): void {
    this.duckTimer = Math.max(this.duckTimer, seconds);
    this.syncGains();
  }

  public getState(): SoundEngineState {
    return {
      enabled: this.enabled,
      muted: this.muted,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
      ambienceVolume: this.ambienceVolume,
      ducked: this.duckTimer > 0,
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
    };
  }

  private initGraph(): void {
    if (typeof window === 'undefined') return;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    try {
      const ctx = new Ctor();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(ctx.destination);

      this.musicGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.ambienceGain = ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);

      this.droneFilter = ctx.createBiquadFilter();
      this.droneFilter.type = 'lowpass';
      this.droneFilter.frequency.value = 260;
      this.droneFilter.Q.value = 1.4;
      this.droneFilter.connect(this.musicGain);

      this.droneOscA = ctx.createOscillator();
      this.droneOscA.type = 'sawtooth';
      this.droneOscA.frequency.value = 73.42; // D2

      this.droneOscB = ctx.createOscillator();
      this.droneOscB.type = 'triangle';
      this.droneOscB.frequency.value = 110.0; // A2

      this.shimmerOsc = ctx.createOscillator();
      this.shimmerOsc.type = 'sine';
      this.shimmerOsc.frequency.value = 293.66; // D4
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.16;

      this.droneOscA.connect(this.droneFilter);
      this.droneOscB.connect(this.droneFilter);
      this.shimmerOsc.connect(shimmerGain);
      shimmerGain.connect(this.droneFilter);

      this.droneOscA.start();
      this.droneOscB.start();
      this.shimmerOsc.start();

      // Deterministic noise buffer for atmospheric wind / observatory room bed (zero Math.random)
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let lcg = 0x51a7c0de;
      for (let i = 0; i < len; i++) {
        lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
        ch[i] = (lcg / 4294967295) * 2 - 1;
      }

      this.noiseSource = ctx.createBufferSource();
      this.noiseSource.buffer = buf;
      this.noiseSource.loop = true;

      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 380;
      this.windFilter.Q.value = 1.2;

      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.25;

      this.noiseSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ambienceGain);
      this.noiseSource.start();
    } catch {
      this.ctx = null;
    }
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const active = this.enabled && !this.muted;
    const duckScale = this.duckTimer > 0 ? 0.35 : 1.0;
    const pauseScale = this.paused ? 0.45 : 1.0;

    this.masterGain.gain.setTargetAtTime(active ? 0.65 : 0, now, 0.08);
    this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.22 * duckScale * pauseScale, now, 0.14);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume * 0.85, now, 0.06);
    this.ambienceGain.gain.setTargetAtTime(this.ambienceVolume * 0.36 * pauseScale, now, 0.12);
  }

  public update(dt: number, sim: SimulationState): void {
    if (this.duckTimer > 0) {
      this.duckTimer = Math.max(0, this.duckTimer - dt);
      if (this.duckTimer === 0) this.syncGains();
    }

    if (!this.ctx || !this.enabled || this.muted) return;
    if (!this.droneOscA || !this.droneOscB || !this.shimmerOsc || !this.droneFilter || !this.windFilter || !this.windGain) {
      return;
    }

    this.currentTheater = sim.theater;
    const now = this.ctx.currentTime;

    if (this.currentTheater === 'pharos') {
      // Ruby Eclipse: deep minor-sixth tension + steady orbital observatory hum
      this.droneOscA.frequency.setTargetAtTime(65.41, now, 0.35); // C2
      this.droneOscB.frequency.setTargetAtTime(103.83, now, 0.35); // G#2
      this.shimmerOsc.frequency.setTargetAtTime(261.63, now, 0.35); // C4
      this.droneFilter.frequency.setTargetAtTime(240 + (sim.objective.hardpointsSuppressed / 6) * 180, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(210, now, 0.3);
      this.windGain.gain.setTargetAtTime(0.14, now, 0.3);
    } else if (this.currentTheater === 'aureal-gate') {
      const a = sim.aureal;
      if (a.phase === 'conventional') {
        this.droneOscA.frequency.setTargetAtTime(82.41, now, 0.35); // E2
        this.droneOscB.frequency.setTargetAtTime(123.47, now, 0.35); // B2
        this.shimmerOsc.frequency.setTargetAtTime(329.63, now, 0.35);
        this.droneFilter.frequency.setTargetAtTime(300, now, 0.3);
      } else if (a.phase === 'weaponization') {
        this.droneOscA.frequency.setTargetAtTime(82.41, now, 0.25);
        this.droneOscB.frequency.setTargetAtTime(116.54, now, 0.25); // Bb2 tritone tension
        this.shimmerOsc.frequency.setTargetAtTime(493.88, now, 0.25);
        this.droneFilter.frequency.setTargetAtTime(680, now, 0.25);
      } else if (a.phase === 'halven_extraction') {
        this.droneOscA.frequency.setTargetAtTime(73.42, now, 0.35);
        this.droneOscB.frequency.setTargetAtTime(146.83, now, 0.35);
        this.shimmerOsc.frequency.setTargetAtTime(440.0, now, 0.35);
        this.droneFilter.frequency.setTargetAtTime(520, now, 0.3);
      } else if (a.phase === 'heliocide_collapse') {
        this.droneOscA.frequency.setTargetAtTime(55.0, now, 0.45);
        this.droneOscB.frequency.setTargetAtTime(82.41, now, 0.45);
        this.shimmerOsc.frequency.setTargetAtTime(220.0, now, 0.45);
        this.droneFilter.frequency.setTargetAtTime(210, now, 0.4);
      } else {
        // Starless void Containment: sparse ultra-low harmonic rest
        this.droneOscA.frequency.setTargetAtTime(49.0, now, 0.6); // G1
        this.droneOscB.frequency.setTargetAtTime(73.42, now, 0.6);
        this.shimmerOsc.frequency.setTargetAtTime(196.0, now, 0.6);
        this.droneFilter.frequency.setTargetAtTime(135, now, 0.5);
      }
      this.windFilter.frequency.setTargetAtTime(160, now, 0.3);
      this.windGain.gain.setTargetAtTime(0.08, now, 0.3);
    } else {
      // Sector Te: barometric pressure shifts wind cutoff & harmonic intensity
      const p = sim.vortenbray.pressureIntensity;
      this.droneOscA.frequency.setTargetAtTime(73.42, now, 0.35); // D2
      this.droneOscB.frequency.setTargetAtTime(98.0 + p * 4.5, now, 0.35); // G2 slight shear bend
      this.shimmerOsc.frequency.setTargetAtTime(293.66, now, 0.35);
      this.droneFilter.frequency.setTargetAtTime(220 + p * 260, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(260 + p * 520, now, 0.2);
      this.windGain.gain.setTargetAtTime(0.16 + p * 0.22, now, 0.25);
    }
  }

  public playOrderConfirm(): void {
    if (!this.ctx || !this.enabled || this.muted || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // Safe no-op in constrained audio environments
    }
  }

  public playSpatialEvent(
    kind: string,
    origin: { x: number; y: number; z: number },
    cameraPos: { x: number; y: number; z: number },
    cameraRight: { x: number; y: number; z: number },
  ): void {
    if (!this.ctx || !this.enabled || this.muted || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const dx = origin.x - cameraPos.x;
    const dy = origin.y - cameraPos.y;
    const dz = origin.z - cameraPos.z;
    const dist = Math.hypot(dx, dy, dz);
    const invD = dist > 1 ? 1 / dist : 0;
    const panVal = Math.max(-0.9, Math.min(0.9, (dx * cameraRight.x + dy * cameraRight.y + dz * cameraRight.z) * invD));
    const atten = Math.max(0.18, 1 / (1 + dist / 1800));

    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;

      if (kind === 'vacuum_deletion') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.45);
        gain.gain.setValueAtTime(0.28 * atten, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        this.duckMusic(1.4);
      } else if (kind === 'starsilk_weaponization') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(330, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.55);
        gain.gain.setValueAtTime(0.26 * atten, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        this.duckMusic(2.6);
      } else if (kind === 'heliocide_collapse') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.95);
        gain.gain.setValueAtTime(0.32 * atten, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
        this.duckMusic(3.0);
      } else {
        // capital_fracture / debris_impact
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.52);
        gain.gain.setValueAtTime(0.28 * atten, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        this.duckMusic(1.8);
      }

      if (panner) {
        panner.pan.setValueAtTime(panVal, now);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.sfxGain);
      } else {
        osc.connect(gain);
        gain.connect(this.sfxGain);
      }
      osc.start(now);
      osc.stop(now + 1.05);
    } catch {
      // Safe no-op in constrained audio environments
    }
  }

  public dispose(): void {
    try {
      this.droneOscA?.stop();
      this.droneOscB?.stop();
      this.shimmerOsc?.stop();
      this.noiseSource?.stop();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore close errors
    }
    this.ctx = null;
  }
}
