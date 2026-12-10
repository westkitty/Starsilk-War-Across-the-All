import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m7';
const IS_LIVE_PAGES = process.argv.includes('--live');

fs.mkdirSync(OUT_DIR, { recursive: true });

const failures = [];
const log = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures.push(msg);
};

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const failedRequests = [];

page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
});
page.on('response', (res) => {
  if (res.status() >= 400) {
    failedRequests.push(`${res.status()} ${res.url()}`);
  }
});

await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 45000 });

const waitFor = async (fn, label, timeout = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await fn()) return true;
    await page.waitForTimeout(150);
  }
  log(false, `Timed out waiting for: ${label}`);
  return false;
};

await waitFor(
  () =>
    page.evaluate(() =>
      Boolean(
        window.__STARSILK_DEBUG__?.setTheater &&
          window.__STARSILK_DEBUG__?.getRenderStats &&
          window.__STARSILK_DEBUG__?.getMemoryInfo &&
          window.__STARSILK_DEBUG__?.getVortenbrayStatus()?.loaded,
      ),
    ),
  'app boot + Vortenbray ready',
  45000,
);

const snap = async (name) => {
  await page.evaluate(() => window.__STARSILK_DEBUG__.holdForScreenshot(true));
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT_DIR, name), timeout: 120000 });
};

// 1. Release Pill Verification
const pillText = await page.evaluate(() => document.querySelector('.dev-pill')?.textContent?.trim() ?? '');
log(pillText === 'v1.0.1 RELEASE', `Release pill renders "v1.0.1 RELEASE" (actual: "${pillText}")`);
await snap(IS_LIVE_PAGES ? '11-live-m7-release.png' : '01-m7-v1-release.png');

// 2. Quality-Tier Benchmarks on SwiftShader (1440x900)
const tierResults = {};
for (const tier of ['low', 'balanced', 'high']) {
  await page.evaluate((t) => {
    const selects = Array.from(document.querySelectorAll('select'));
    const qSel = selects.find((s) => Array.from(s.options).some((o) => o.value === 'low'));
    if (qSel) {
      qSel.value = t;
      qSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    window.__STARSILK_DEBUG__.holdForScreenshot(false);
  }, tier);
  await page.waitForFunction(expected => {
    const stats = window.__STARSILK_DEBUG__.getRenderStats();
    return stats.quality === expected && stats.sampleCount > 0;
  }, tier, { timeout: 45000 });
  const stats = await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats());
  tierResults[tier] = stats;
  log(stats.quality === tier && stats.draws > 0, `Quality preset "${tier}" active (window=${stats.windowMs}ms, n=${stats.sampleCount}, p50=${stats.p50Ms}ms, p95=${stats.p95Ms}ms, stalls=${stats.stalls}, estimated missed 60Hz frames=${stats.estimatedDroppedFrames}, draws=${stats.draws})`);
}
console.log('M7 QUALITY TIERS (SwiftShader 1440x900):', JSON.stringify(tierResults));

// Restore balanced quality for remaining checks
await page.evaluate(() => {
  const selects = Array.from(document.querySelectorAll('select'));
  const qSel = selects.find((s) => Array.from(s.options).some((o) => o.value === 'low'));
  if (qSel) {
    qSel.value = 'balanced';
    qSel.dispatchEvent(new Event('change', { bubbles: true }));
  }
});

// 3. Sustained Multi-Theater + Mode + Bay + Replay Stability Cycle
const runStressCycle = async () => {
  await page.evaluate(async () => {
    window.__STARSILK_DEBUG__.setTheater('sector-te');
    window.__STARSILK_DEBUG__.setMode('sandbox');
    window.__STARSILK_DEBUG__.spawnSandboxSquadron('interceptor', 'administration', 4);
    window.__STARSILK_DEBUG__.advanceSimSteps(20);
    window.__STARSILK_DEBUG__.startReplay();
    window.__STARSILK_DEBUG__.advanceSimSteps(25);
    window.__STARSILK_DEBUG__.openToolsTab('bay');
    await window.__STARSILK_DEBUG__.bayLoadEntry('012_vortenbray');
    window.__STARSILK_DEBUG__.bayUnload();
    window.__STARSILK_DEBUG__.setTheater('pharos');
    window.__STARSILK_DEBUG__.advanceSimSteps(15);
    window.__STARSILK_DEBUG__.setTheater('aureal-gate');
    window.__STARSILK_DEBUG__.setCameraMode('cosmological', true);
    window.__STARSILK_DEBUG__.advanceSimSteps(15);
    window.__STARSILK_DEBUG__.setTheater('sector-te');
    window.__STARSILK_DEBUG__.setMode('historical');
  });
};

// Warm up once before capturing GPU baseline
await runStressCycle();
const mBaseline = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());

// Run 2 full sustained stress cycles
await runStressCycle();
await runStressCycle();
const mEnd = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());

const geoDelta = mEnd.geometries - mBaseline.geometries;
const texDelta = mEnd.textures - mBaseline.textures;
log(
  geoDelta <= 4 && texDelta <= 4,
  `Sustained multi-theater + mode + Bay + Replay memory bounded (g=${mBaseline.geometries}/t=${mBaseline.textures} -> g=${mEnd.geometries}/t=${mEnd.textures})`,
);

// 4. Mobile (390x844) Zero-Overlap Across All 3 Theaters
await page.setViewportSize({ width: 390, height: 844 });
for (const th of ['sector-te', 'pharos', 'aureal-gate']) {
  await page.evaluate((id) => window.__STARSILK_DEBUG__.setTheater(id), th);
  await page.waitForTimeout(160);
  const rects = await page.evaluate(() => window.__STARSILK_DEBUG__.getHudLayoutRects());
  log(
    rects.topbarBottom <= rects.objectiveTop && rects.drawerWidth <= 390,
    `Mobile (390x844) "${th}" zero-overlap verified (topbarBottom=${Math.round(rects.topbarBottom)} <= objectiveTop=${Math.round(rects.objectiveTop)})`,
  );
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nM7 RELEASE E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nM7 RELEASE E2E PASSED');
