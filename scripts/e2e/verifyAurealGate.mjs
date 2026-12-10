import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m5';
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

// Switch to Aureal Gate theater
await page.evaluate(() => window.__STARSILK_DEBUG__.setTheater('aureal-gate'));
await page.waitForTimeout(300);

const tel0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
log(tel0.theater === 'aureal-gate', `Active theater switched to aureal-gate (actual: ${tel0.theater})`);
log(tel0.activeSimulatedVessels >= 300, `Aureal Gate active simulated vessels >= 300 (actual: ${tel0.activeSimulatedVessels})`);
log(tel0.activeVacuumBlossoms === 0, `Aureal Gate vacuum blossoms == 0 (actual: ${tel0.activeVacuumBlossoms})`);

const snap = async (filename) => {
  await page.evaluate(() => window.__STARSILK_DEBUG__.holdForScreenshot(true));
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT_DIR, filename), timeout: 120000 });
};

// 1. Station HV-88 Observatory View (Conventional Battle, Year 170)
await page.evaluate(() => {
  window.__STARSILK_DEBUG__.setOverlayVisible(false);
  window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
});
const b0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getWitnessBannerText());
log(
  b0.includes('YEAR 170') && !/SCHEMATIC/i.test(b0),
  `Initial observatory witness banner valid without schematic disclosure: "${b0}"`,
);
await snap(IS_LIVE_PAGES ? '09-live-aureal.png' : '01-aureal-observatory.png');

// 6x 3-theater cycle leak test with 1 rendered frame per switch
const cycleSequence = [
  'sector-te',
  'pharos',
  'aureal-gate',
  'sector-te',
  'pharos',
  'aureal-gate',
  'sector-te',
  'pharos',
  'aureal-gate',
];
const memSamples = [];
for (const th of cycleSequence) {
  await page.evaluate((t) => {
    window.__STARSILK_DEBUG__.setTheater(t);
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  }, th);
  await page.waitForTimeout(70);
  const mem = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());
  memSamples.push({ theater: th, ...mem });
}
const aurFirst = memSamples[2];
const aurLast = memSamples[memSamples.length - 1];
const geoDelta = aurLast.geometries - aurFirst.geometries;
const texDelta = aurLast.textures - aurFirst.textures;
log(
  geoDelta <= 4 && texDelta <= 4,
  `6x 3-theater cycling memory bounded (aur1 g=${aurFirst.geometries}/t=${aurFirst.textures} -> aur3 g=${aurLast.geometries}/t=${aurLast.textures})`,
);

if (!IS_LIVE_PAGES) {
  // 2. Command mode + Group 1 selected + attack order + continuous simulation check
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setCameraMode('command', true);
    window.__STARSILK_DEBUG__.selectGroup(1);
    window.__STARSILK_DEBUG__.setFormation('wedge');
    window.__STARSILK_DEBUG__.issueOrder('attack');
  });
  const telSel = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telSel.selectedCount > 5, `Aureal Gate Command Group 1 selection active (${telSel.selectedCount} vessels)`);
  await snap('02-aureal-command.png');

  const tBefore = telSel.simTime;
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(false);
    window.__STARSILK_DEBUG__.setCameraMode('free', true);
  });
  await page.waitForTimeout(450);
  const tAfter = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().simTime);
  log(
    tAfter > tBefore,
    `Aureal Gate simulation runs continuously across camera transitions (${tBefore.toFixed(2)}s -> ${tAfter.toFixed(2)}s)`,
  );

  // 3. Starsilk Weaponization close-up at Aureal Gate
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setAurealPhase('weaponization');
    window.__STARSILK_DEBUG__.advanceSimSteps(45);
    window.__STARSILK_DEBUG__.focusAurealGate();
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  });
  const bWeap = await page.evaluate(() => window.__STARSILK_DEBUG__.getWitnessBannerText());
  log(
    bWeap.includes('SHARD GOD') && bWeap.includes('STARSILK'),
    `Weaponization witness banner cites Shard God vulnerability: "${bWeap}"`,
  );
  await snap('03-aureal-weaponization.png');

  // 4. Subsequent Hal'Ven Extraction in [4] Cosmological Observation camera
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setAurealPhase('halven_extraction');
    window.__STARSILK_DEBUG__.advanceSimSteps(45);
    window.__STARSILK_DEBUG__.focusHalvenStar();
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  });
  const bExt = await page.evaluate(() => window.__STARSILK_DEBUG__.getWitnessBannerText());
  log(bExt.includes("HAL'VEN"), `Extraction witness banner distinguishes Hal'Ven event: "${bExt}"`);
  await snap('04-halven-extraction.png');

  // 5. Gravitational Collapse & Physical Starless Siege Wall (no grid/wireframe)
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setOverlayVisible(false);
    window.__STARSILK_DEBUG__.setAurealPhase('siege_wall');
    window.__STARSILK_DEBUG__.advanceSimSteps(60);
    window.__STARSILK_DEBUG__.focusHalvenStar();
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  });
  const bWall = await page.evaluate(() => window.__STARSILK_DEBUG__.getWitnessBannerText());
  log(bWall === 'CONTAINMENT ACHIEVED', `Siege Wall physical witness banner reads CONTAINMENT ACHIEVED: "${bWall}"`);
  await snap('05-halven-collapse-siege-wall.png');

  // 6. Explicit Analytical Schematic Overlay ('P')
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setOverlayVisible(true);
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
  });
  const bSchem = await page.evaluate(() => window.__STARSILK_DEBUG__.getWitnessBannerText());
  log(
    bSchem === 'STRATEGIC CONTAINMENT SCHEMATIC — ANALYTICAL OVERLAY (NOT PHYSICAL SPACE)',
    `Schematic overlay witness banner explicit disclosure verified: "${bSchem}"`,
  );
  await snap('06-aureal-schematic-overlay.png');

  // 7. Victory aftermath + Defeat + Clean Restart
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setOverlayVisible(false);
    window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
    window.__STARSILK_DEBUG__.setHudHidden(false);
    window.__STARSILK_DEBUG__.forceAurealVictory();
  });
  const vicAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(
    vicAf.localResult === 'victory' && vicAf.historicalDateLabel.includes('170') && vicAf.containmentAchieved,
    `Aureal Gate local victory aftermath shows Year 170 + Containment (${vicAf.rescuedVessels} rescued)`,
  );
  await snap('07-aureal-aftermath.png');

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  await page.evaluate(() => window.__STARSILK_DEBUG__.forceAurealDefeat());
  const defAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(defAf.localResult === 'defeat', `Aureal Gate local defeat aftermath verified (${defAf.localResult})`);

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const postRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    postRestart.objectiveStatus === 'active' &&
      postRestart.activeSimulatedVessels >= 300 &&
      postRestart.aurealPhase === 'conventional',
    `Aureal Gate restart restored active scenario (${postRestart.activeSimulatedVessels} vessels, phase=${postRestart.aurealPhase})`,
  );

  // 8. Mobile (390x844) layout zero-overlap check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(160);
  const rects = await page.evaluate(() => window.__STARSILK_DEBUG__.getHudLayoutRects());
  log(
    rects.topbarBottom <= rects.objectiveTop,
    `Mobile (390x844) Aureal Gate HUD zero-overlap (topbarBottom=${Math.round(rects.topbarBottom)} <= objectiveTop=${Math.round(rects.objectiveTop)})`,
  );
  await snap('08-aureal-mobile.png');

  const renderStats = await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats());
  console.log('AUREAL GATE RENDER STATS (SwiftShader):', JSON.stringify(renderStats));
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP asset requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nAUREAL GATE E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nAUREAL GATE E2E PASSED');
