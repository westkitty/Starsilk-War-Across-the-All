import { describe, expect, it } from 'vitest';
import { gradeChallenge, challengeSentence } from '../src/cine/challenge';
import type { CameraPathManifest, CoverageSummary } from '../src/cine/projection';
import { PRESET_PATHS } from '../src/cine/presetPaths';
import { BAKED_PRESET_METRICS } from '../src/cine/bakedPresetMetrics';

/**
 * The shipped paths advertise a challenge; these tests pin the grading so it
 * cannot silently drift into a number that flatters the player.
 */

function summary(over: Partial<CoverageSummary>): CoverageSummary {
  return {
    heuristic: true,
    aspect: 1.6,
    method: 'raycast+analytic',
    visibleEventCount: 4,
    eventCount: 6,
    visibleFraction: 0.667,
    meanFraming: 0.5,
    p95Jerk: 50,
    p95AngularRateDegPerSec: 20,
    occlusionSamples: 100,
    occlusionFraction: 0.1,
    longestDarkGapSeconds: 5,
    biggestJumpMetres: 20,
    ...over,
  };
}

function path(name: string, metrics: CoverageSummary | null, id = 'preset-x'): CameraPathManifest {
  return {
    format: 'starsilk-shot-path-manifest',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    performanceName: name,
    source: {
      sequenceId: id,
      label: 'Pharos',
      seed: 20261209,
      theater: 'pharos',
      mode: 'historical',
      startStep: 0,
      endStep: 2040,
      sequenceStartStep: 0,
      sequenceEndStep: 2400,
      sourceNote: 'test',
    },
    durationSeconds: 34,
    sampleCount: 1,
    sampleHz: 30,
    startStep: 0,
    endStep: 2040,
    keyframes: [],
    samples: [],
    editorial: { easing: 'linear', note: 'test' },
    metrics,
  };
}

describe('STRINGENCY · challenge grading', () => {
  const bar1 = path('Path A', summary({ visibleEventCount: 6, meanFraming: 0.67, p95Jerk: 10 }));
  const bar2 = path('Path B', summary({ visibleEventCount: 5, meanFraming: 0.6, p95Jerk: 202 }));

  it('grades against the strongest shipped figure on each dimension, not an average', () => {
    const mine = path('My take', summary({ visibleEventCount: 5, meanFraming: 0.6, p95Jerk: 50 }));
    const result = gradeChallenge(mine.metrics!, mine.performanceName, [bar1, bar2, mine], [bar1, bar2])!;
    const capture = result.lines.find((l) => l.key === 'events')!;
    const framing = result.lines.find((l) => l.key === 'framing')!;
    const jerk = result.lines.find((l) => l.key === 'smoothness')!;
    expect(capture.bar).toBe(6);
    expect(capture.verdict).toBe('worse');
    expect(framing.bar).toBeCloseTo(0.67, 5);
    expect(framing.verdict).toBe('worse');
    // 50 < 202 and 50 > 10 → the bar is the steadiest shipped hand (10).
    expect(jerk.bar).toBe(10);
    expect(jerk.verdict).toBe('worse');
    expect(jerk.lowerIsBetter).toBe(true);
    expect(result.met).toBe(0);
    expect(result.total).toBe(3);
  });

  it('reports met dimensions honestly and names the bar path', () => {
    const mine = path('My take', summary({ visibleEventCount: 6, meanFraming: 0.7, p95Jerk: 8 }));
    const result = gradeChallenge(mine.metrics!, mine.performanceName, [bar1, bar2, mine], [bar1, bar2])!;
    // Capture is equal to the bar (6 = 6) so it is a tie, not a win.
    expect(result.lines.map((l) => l.verdict)).toEqual(['tied', 'better', 'better']);
    expect(result.met).toBe(3);
    expect(result.barPathName).toBe('Path A');
    expect(result.verdict).toContain('beats');
  });

  it('treats an exact match as a tie, not a win', () => {
    const mine = path('My take', summary({ visibleEventCount: 6, meanFraming: 0.67, p95Jerk: 10 }));
    const result = gradeChallenge(mine.metrics!, mine.performanceName, [bar1, mine], [bar1])!;
    expect(result.lines.every((l) => l.verdict === 'tied')).toBe(true);
    expect(result.verdict).toContain('Matches or beats');
  });

  it('refuses to grade across incompatible analysed aspects', () => {
    const wide = path('Wide path', summary({ aspect: 2.4 }));
    const mine = path('My take', summary({ aspect: 1.6 }));
    expect(gradeChallenge(mine.metrics!, mine.performanceName, [mine], [wide])).toBeNull();
  });

  it('the shipped presets can be graded against each other today', () => {
    // The experience applies the baked offline metrics on boot; do the same here.
    const shipped = PRESET_PATHS.map((p, i) => ({ ...p, metrics: BAKED_PRESET_METRICS[i]?.metrics ?? null }));
    const a = shipped[0].metrics!;
    const b = shipped[1].metrics!;
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    // A captured everything; B is missing one fracture. That difference has to show.
    expect(a.visibleEventCount).toBe(6);
    expect(b.visibleEventCount).toBe(5);
    const result = gradeChallenge(b, shipped[1].performanceName, shipped, shipped)!;
    expect(result.lines.find((l) => l.key === 'events')!.verdict).toBe('worse');
    expect(challengeSentence(result)).toContain('vs');
  });
});
