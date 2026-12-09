import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m3';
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
  () => page.evaluate(() => Boolean(window.__STARSILK_DEBUG__?.getVortenbrayStatus()?.loaded)),
  'Vortenbray GLB load',
  45000,
);

const vb0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getVortenbrayStatus());
log(vb0.loaded && vb0.meshCount >= 16, `Vortenbray GLB loaded (${vb0.meshCount} meshes, ${vb0.triangleCount} tris)`);

// Check Vortenbray DraxisAnimator node motion across live frames
await page.waitForTimeout(700);
const vb1 = await page.evaluate(() => window.__STARSILK_DEBUG__.getVortenbrayStatus());
const nodeMoved =
  vb0.sampleNodeWorldPos &&
  vb1.sampleNodeWorldPos &&
  Math.hypot(
    vb1.sampleNodeWorldPos[0] - vb0.sampleNodeWorldPos[0],
    vb1.sampleNodeWorldPos[1] - vb0.sampleNodeWorldPos[1],
    vb1.sampleNodeWorldPos[2] - vb0.sampleNodeWorldPos[2],
  ) > 0.01;
log(nodeMoved, 'Vortenbray DraxisAnimator articulates child nodes across live frames');

// Verify explicit asset rejection path for unpackaged model
const rej = await page.evaluate(() => window.__STARSILK_DEBUG__.testRejectUnpackagedAsset('000_the_egg'));
log(rej.rejected === true, `Explicit loader rejection for unpackaged asset (${rej.message})`);

// Verify >= 300 active simulated vessels
const tel0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
log(tel0.activeSimulatedVessels >= 300, `Active simulated vessels >= 300 (actual: ${tel0.activeSimulatedVessels})`);

const snap = async (filename) => {
  await page.evaluate(() => window.__STARSILK_DEBUG__.holdForScreenshot(true));
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT_DIR, filename), timeout: 120000 });
};

// 1. Capture Observatory establishing panorama
await page.evaluate(() => {
  window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
  window.__STARSILK_DEBUG__.setObservatoryAngles(0.06, 0.24, 58);
});
await snap(IS_LIVE_PAGES ? '08-live-pages.png' : '01-observatory.png');

if (!IS_LIVE_PAGES) {
  // 2. Capture Fleet Command + selection + order + pressure contours
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setCameraMode('command', true);
    window.__STARSILK_DEBUG__.setOverlayVisible(true);
    window.__STARSILK_DEBUG__.selectGroup(1);
    window.__STARSILK_DEBUG__.setFormation('wedge');
    window.__STARSILK_DEBUG__.issueOrder('attack', { x: 0, y: 1420, z: -260 });
  });
  const telSel = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telSel.selectedCount > 5, `Command selection active (${telSel.selectedCount} vessels selected)`);
  await snap('02-fleet-command.png');

  // Verify simulation runs continuously across camera transition
  const tBefore = telSel.simTime;
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(false);
    window.__STARSILK_DEBUG__.setCameraMode('free', true);
  });
  await page.waitForTimeout(450);
  const tAfter = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().simTime);
  log(tAfter > tBefore, `Simulation runs continuously across camera transition (${tBefore.toFixed(2)}s -> ${tAfter.toFixed(2)}s)`);

  // 3a. Capture Vortenbray Close-up from unobstructed azimuth
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
    window.__STARSILK_DEBUG__.setOverlayVisible(false);
    window.__STARSILK_DEBUG__.focusVortenbray();
  });
  await snap('03-vortenbray-closeup.png');

  // 3b. Spawn & unfold an Origami Vacuum Blossom to inversion phase and frame it cleanly
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.triggerVacuumBlossom({ x: 360, y: 1380, z: -110 }, 240);
    window.__STARSILK_DEBUG__.advanceSimSteps(195);
    window.__STARSILK_DEBUG__.focusVacuumBlossom();
  });
  await snap('03b-vacuum-blossom.png');

  // 4. Trigger genuine capital ship structural fracture and capture 6-section warship breakup + bow-shock + smoke/sparks
  await page.evaluate(() => {
    const capId = window.__STARSILK_DEBUG__.triggerCapitalFracture();
    window.__STARSILK_DEBUG__.advanceSimSteps(105);
    window.__STARSILK_DEBUG__.focusCapitalFracture(capId) || window.__STARSILK_DEBUG__.focusCapital(capId);
  });
  const telFrac = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telFrac.activeDebrisChunks >= 6, `Capital ship fracture spawned detached 3D sections (chunks: ${telFrac.activeDebrisChunks})`);
  await snap('04-capital-fracture.png');

  // 5. Capture Free Cinematic No-HUD panoramic storm shot
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setHudHidden(true);
    window.__STARSILK_DEBUG__.focusVortenbray();
  });
  await snap('05-free-cinematic-nohud.png');

  // 6a. Trigger local Victory state cleanly on ongoing battle & capture Aftermath modal with live battle stats
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setHudHidden(false);
    window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
    window.__STARSILK_DEBUG__.forceVictoryCheckState();
  });
  const victoryAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(victoryAf.localResult === 'victory', `Local victory aftermath reached (${victoryAf.evacuatedTransports} evacuated)`);
  await snap('06-aftermath.png');

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const telMidRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    telMidRestart.objectiveStatus === 'active' && telMidRestart.activeSimulatedVessels >= 300,
    `Restart after victory restored scenario (${telMidRestart.activeSimulatedVessels} vessels)`,
  );

  // 6b. Trigger local Defeat state & verify aftermath + clean Restart
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.forceDefeatCheckState();
  });
  const defeatAf = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(defeatAf.localResult === 'defeat', `Local defeat aftermath reached (${defeatAf.lostTransports} transports lost)`);

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const telRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    telRestart.objectiveStatus === 'active' && telRestart.activeSimulatedVessels >= 300,
    `Clean restart after defeat restored active scenario (${telRestart.activeSimulatedVessels} vessels)`,
  );

  // 7. Capture Mobile / Narrow Viewport (390x844) & check ZERO HUD top overlap programmatically
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(160);
  const rects = await page.evaluate(() => window.__STARSILK_DEBUG__.getHudLayoutRects());
  log(
    rects.topbarBottom <= rects.objectiveTop,
    `Mobile (390x844) HUD topbar/objective zero-overlap verified (topbarBottom=${Math.round(rects.topbarBottom)} <= objectiveTop=${Math.round(rects.objectiveTop)})`,
  );
  await snap('07-mobile.png');

  const renderStats = await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats());
  console.log('RENDER STATS (SwiftShader):', JSON.stringify(renderStats));
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP asset requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nSECTOR TE E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nSECTOR TE E2E PASSED');
