import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/simulationEngine';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Simulation Determinism & Purity', () => {
  it('src/sim/ has zero Three.js or DOM imports and zero Math.random usage', () => {
    const simDir = path.join(ROOT, 'src/sim');
    const files = fs.readdirSync(simDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const code = fs.readFileSync(path.join(simDir, file), 'utf8');
      expect(code).not.toMatch(/from\s+['"]three/);
      expect(code).not.toMatch(/\b(window|document|HTMLElement|localStorage)\b/);
      expect(code).not.toMatch(/\bMath\.random\b/);
    }
  });

  it('src/visual/ uses zero Math.random calls (deterministic visual policy)', () => {
    const visDir = path.join(ROOT, 'src/visual');
    const files = fs.readdirSync(visDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const code = fs.readFileSync(path.join(visDir, file), 'utf8');
      expect(code).not.toMatch(/\bMath\.random\b/);
    }
  });

  it('produces identical state snapshots across runs with the same seed', () => {
    const a = new SimulationEngine(98765);
    const b = new SimulationEngine(98765);
    for (let i = 0; i < 300; i++) {
      a.stepFixed(1 / 60);
      b.stepFixed(1 / 60);
    }
    const ta = a.getTelemetry();
    const tb = b.getTelemetry();
    expect(ta).toEqual(tb);
    expect(a.state.vortenbray.position).toEqual(b.state.vortenbray.position);
    expect(a.state.vessels.slice(0, 10).map((v) => v.position)).toEqual(
      b.state.vessels.slice(0, 10).map((v) => v.position),
    );
  });
});
