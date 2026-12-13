import type { CameraPathManifest, CoverageSummary } from './projection';

/**
 * The coverage challenge, graded.
 *
 * "Match or beat the shipped paths" was printed in the help panel but nothing in
 * the experience ever computed it: every manifest was tagged `preset` or
 * `performed`, so the `challenge` kind in the HUD/shot list was unreachable, and
 * a finished take was never compared to anything.
 *
 * This module turns two heuristic summaries into a comparison. It is arithmetic
 * on measured scene data — no artistic claim, no invented benchmark, no target
 * that the shipped paths did not actually reach.
 */

/** One graded dimension. All three are computed from CoverageSummary fields. */
export interface ChallengeLine {
  key: 'events' | 'framing' | 'smoothness';
  label: string;
  /** Your measured value. */
  you: number;
  /** Best shipped value on the same dimension (the bar). */
  bar: number;
  /** 'better' | 'tied' | 'worse' — relative to the bar, lower-is-better honoured. */
  verdict: 'better' | 'tied' | 'worse';
  /** True when this dimension is graded lower-is-better (p95 jerk). */
  lowerIsBetter: boolean;
  /** Human readable measured values, already unit-formatted. */
  youText: string;
  barText: string;
}

export interface ChallengeResult {
  heuristic: true;
  /** Index into the compared paths (-1 for a take that is not in the list). */
  pathIndex: number;
  lines: ChallengeLine[];
  /** Dimensions beaten or tied. */
  met: number;
  /** Dimensions graded. */
  total: number;
  /** Short, literal verdict line for the HUD. */
  verdict: string;
  /** The best comparison path, for the "beat X" phrasing. */
  barPathName: string;
}

const EPS = 1e-6;

function compare(you: number, bar: number, lowerIsBetter: boolean): ChallengeLine['verdict'] {
  const delta = lowerIsBetter ? bar - you : you - bar;
  if (Math.abs(delta) <= EPS) return 'tied';
  return delta > 0 ? 'better' : 'worse';
}

/**
 * Grades `summary` against the strongest shipped path on each dimension, rather
 * than against an average. The bar is therefore real: it is what a performed
 * path in this build actually achieved, at the same analysed aspect.
 */
export function gradeChallenge(
  summary: CoverageSummary,
  yourName: string,
  paths: CameraPathManifest[],
  presets: CameraPathManifest[],
): ChallengeResult | null {
  const scored = presets.filter((p) => p.metrics && Math.abs((p.metrics.aspect ?? 0) - summary.aspect) < 1e-3);
  if (scored.length === 0) return null;

  const barCapture = Math.max(...scored.map((p) => p.metrics!.visibleEventCount));
  const barFraming = Math.max(...scored.map((p) => p.metrics!.meanFraming));
  // p95 jerk: the bar is the most forgiving shipped figure, so "beat" means
  // steadier than the steadiest shipped hand.
  const barJerk = Math.min(...scored.map((p) => p.metrics!.p95Jerk));

  const lines: ChallengeLine[] = [
    {
      key: 'events',
      label: 'Events captured',
      you: summary.visibleEventCount,
      bar: barCapture,
      verdict: compare(summary.visibleEventCount, barCapture, false),
      lowerIsBetter: false,
      youText: `${summary.visibleEventCount}/${summary.eventCount}`,
      barText: `${barCapture}/${summary.eventCount}`,
    },
    {
      key: 'framing',
      label: 'Mean framing',
      you: summary.meanFraming,
      bar: barFraming,
      verdict: compare(Number(summary.meanFraming.toFixed(3)), Number(barFraming.toFixed(3)), false),
      lowerIsBetter: false,
      youText: summary.meanFraming.toFixed(2),
      barText: barFraming.toFixed(2),
    },
    {
      key: 'smoothness',
      label: 'p95 jerk (deg/s³, lower is better)',
      you: summary.p95Jerk,
      bar: barJerk,
      verdict: compare(Number(summary.p95Jerk.toFixed(3)), Number(barJerk.toFixed(3)), true),
      lowerIsBetter: true,
      youText: summary.p95Jerk.toFixed(1),
      barText: barJerk.toFixed(1),
    },
  ];

  const met = lines.filter((l) => l.verdict !== 'worse').length;
  const index = paths.findIndex((p) => p.performanceName === yourName);
  const barPath = scored.find((p) => p.metrics!.visibleEventCount === barCapture) ?? scored[0];
  const verdict =
    met === lines.length
      ? `Matches or beats every shipped dimension (${met}/${lines.length}).`
      : `${met}/${lines.length} shipped dimensions matched — ${lines
          .filter((l) => l.verdict === 'worse')
          .map((l) => l.label.split(' ')[0].toLowerCase())
          .join(', ')} below the bar.`;

  return { heuristic: true, pathIndex: index, lines, met, total: lines.length, verdict, barPathName: barPath.performanceName };
}

/** Ledger + status text for a finished take. */
export function challengeSentence(result: ChallengeResult): string {
  const parts = result.lines.map((l) => {
    const mark = l.verdict === 'better' ? '▲' : l.verdict === 'worse' ? '▼' : '=';
    return `${l.label.split(' (')[0]} ${mark} ${l.youText} vs ${l.barText}`;
  });
  return `Challenge vs shipped paths — ${parts.join(' · ')}. ${result.verdict}`;
}
