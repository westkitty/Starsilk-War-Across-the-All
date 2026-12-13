import metrics from '../../docs/cine/evidence/preset-metrics.json';
import type { CoverageSummary } from './projection';

/**
 * Coverage metrics for the two shipped performances, measured offline by
 * `npx vite-node scripts/cine/filmSourceReplay.ts -- --verify` (full raycast +
 * analytic occlusion, 1440x900). Regenerate with `npm run cine:verify`.
 *
 * These are heuristics over scene data, not artistic quality scores.
 */
export const BAKED_PRESET_METRICS: Array<{ name: string; recordedAspect: number; metrics: CoverageSummary }> = metrics.paths.map(
  (p) => ({
    name: p.name,
    recordedAspect: metrics.aspect,
    metrics: p.summary as CoverageSummary,
  }),
);
