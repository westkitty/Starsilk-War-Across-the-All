import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m4';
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
  () => page.evaluate(() => Boolean(window.__STARSILK_DEBUG__?.setTheater)),
  'Starsilk debug bridge initialization',
  45000,
);

// Switch to Pharos Theater
await page.evaluate(() => window.__STARSILK_DEBUG__.setTheater('pharos'));
await page.waitForTimeout(350);

const tel0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
log(tel0.theater === 'pharos', `Active theater switched to pharos (actual: ${tel0.theater})`);
log(tel0.activeSimulatedVessels >= 300, `Pharos active simulated vessels >= 300 (actual: ${tel0.activeSimulatedVessels})`);
log(tel0.activeVacuumBlossoms === 0, `Pharos vacuum blossoms == 0 (actual: ${tel0.activeVacuumBlossoms})`);

const snap = async (filename) => {
  await page.evaluate(() => window.__STARSILK_DEBUG__.holdForScreenshot(true));
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT_DIR, filename), timeout: 120000 });
};

// 1. Observatory Deck establishing shot (deck prow + Forward Node + Ruby Eclipse)
await page.evaluate(() => {
  window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
});
await snap(IS_LIVE_PAGES ? '08-live-pharos.png' : '01-pharos-observatory.png');

// Run 5x repeated theater switching leak check with 1 rendered frame per switch
const switchSequence = ['sector-te', 'pharos', 'sector-te', 'pharos', 'sector-te', 'pharos'];
const memSamples = [];
for (const th of switchSequence) {
  await page.evaluate((t) => {
    window.__STARSILK_DEBUG__.setTheater(t);
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  }, th);
  await page.waitForTimeout(80);
  const mem = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());
  memSamples.push({ theater: th, ...mem });
}
const pharosFirst = memSamples[1];
const pharosLast = memSamples[memSamples.length - 1];
const geoDelta = pharosLast.geometries - pharosFirst.geometries;
const texDelta = pharosLast.textures - pharosFirst.textures;
log(
  geoDelta <= 4 && texDelta <= 4,
  `5x theater switching memory bounded (pharos1 g=${pharosFirst.geometries}/t=${pharosFirst.textures} -> pharos3 g=${pharosLast.geometries}/t=${pharosLast.textures})`,
);

if (!IS_LIVE_PAGES) {
  // 2. Command view + tactical vector overlay ('P') + Group 1 wedge order
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setCameraMode('command', true);
    window.__STARSILK_DEBUG__.setOverlayVisible(true);
    window.__STARSILK_DEBUG__.selectGroup(1);
    window.__STARSILK_DEBUG__.setFormation('wedge');
    window.__STARSILK_DEBUG__.issueOrder('attack');
  });
  const telSel = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telSel.selectedCount > 5, `Pharos Command Group 1 selection active (${telSel.selectedCount} vessels)`);
  await snap('02-pharos-command.png');

  // Verify live simulation continues across camera switch
  const tBefore = telSel.simTime;
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(false);
    window.__STARSILK_DEBUG__.setCameraMode('free', true);
  });
  await page.waitForTimeout(450);
  const tAfter = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().simTime);
  log(tAfter > tBefore, `Pharos simulation runs continuously across camera mode change (${tBefore.toFixed(2)}s -> ${tAfter.toFixed(2)}s)`);

  // 3. Forward Node close-up showing concentric rings, core, tendrils, pylons & ruby backlight
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
    window.__STARSILK_DEBUG__.setOverlayVisible(false);
    window.__STARSILK_DEBUG__.focusForwardNode();
  });
  await snap('03-pharos-node-closeup.png');

  // 4. Zero-G capital fracture & orbital drift across silhouette
  await page.evaluate(() => {
    const capId = window.__STARSILK_DEBUG__.triggerCapitalFracture();
    window.__STARSILK_DEBUG__.advanceSimSteps(180);
    window.__STARSILK_DEBUG__.focusCapitalFracture(capId) || window.__STARSILK_DEBUG__.focusCapital(capId);
  });
  const telFrac = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telFrac.activeDebrisChunks >= 4, `Pharos capital fracture spawned orbital drift chunks (chunks: ${telFrac.activeDebrisChunks})`);
  await snap('04-pharos-capital-fracture.png');

  // 5. Local Victory aftermath modal (Year 121 + unsettled boundary)
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setHudHidden(false);
    window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
    window.__STARSILK_DEBUG__.forcePharosVictory();
  });
  const vicAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(
    vicAf.localResult === 'victory' &&
      vicAf.historicalDateLabel.includes('121') &&
      /unsettled/i.test(vicAf.historicalBoundaryNote),
    `Pharos local victory aftermath shows Year 121 + unsettled strategic boundary (${vicAf.hardpointsSuppressed} suppressed)`,
  );
  await snap('05-pharos-victory.png');

  // 6. Clean restart & Local Defeat aftermath modal + post-defeat restart
  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const midRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    midRestart.theater === 'pharos' &&
      midRestart.objectiveStatus === 'active' &&
      midRestart.activeSimulatedVessels >= 300,
    `Pharos restart restored active fleet (${midRestart.activeSimulatedVessels} vessels)`,
  );

  await page.evaluate(() => window.__STARSILK_DEBUG__.forcePharosDefeat());
  const defAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(defAf.localResult === 'defeat', `Pharos local defeat aftermath reached (${defAf.capitalsLost} capitals lost)`);
  await snap('06-pharos-defeat.png');

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const postRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    postRestart.objectiveStatus === 'active' && postRestart.activeSimulatedVessels >= 300,
    `Pharos post-defeat restart restored active scenario (${postRestart.activeSimulatedVessels} vessels)`,
  );

  // 7. Mobile (390x844) zero-overlap check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(160);
  const rects = await page.evaluate(() => window.__STARSILK_DEBUG__.getHudLayoutRects());
  log(
    rects.topbarBottom <= rects.objectiveTop,
    `Mobile (390x844) Pharos HUD topbar/objective zero-overlap (topbarBottom=${Math.round(rects.topbarBottom)} <= objectiveTop=${Math.round(rects.objectiveTop)})`,
  );
  await snap('07-pharos-mobile.png');

  const renderStats = await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats());
  console.log('PHAROS RENDER STATS (SwiftShader):', JSON.stringify(renderStats));
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP asset requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nPHAROS E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nPHAROS E2E PASSED');
