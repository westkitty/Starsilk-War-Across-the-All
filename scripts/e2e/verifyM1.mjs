import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m1';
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

// Check Vortenbray DraxisAnimator node motion across frames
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
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT_DIR, filename), timeout: 60000 });
};

// 1. Capture Observatory shot
await page.evaluate(() => {
  window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
  window.__STARSILK_DEBUG__.setObservatoryAngles(0.06, 0.24, 58);
});
await snap(IS_LIVE_PAGES ? '08-live-pages.png' : '01-observatory.png');

if (!IS_LIVE_PAGES) {
  // 2. Capture Fleet Command + selection + order + pressure overlay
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

  // Verify simulation runs continuously across camera switch
  const tBefore = telSel.simTime;
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(false);
    window.__STARSILK_DEBUG__.setCameraMode('free', true);
  });
  await page.waitForTimeout(450);
  const tAfter = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().simTime);
  log(tAfter > tBefore, `Simulation runs continuously across camera transition (${tBefore.toFixed(2)}s -> ${tAfter.toFixed(2)}s)`);

  // 3. Capture Vortenbray Close-up + Vacuum Blossom (clean offset camera)
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.holdForScreenshot(true);
    window.__STARSILK_DEBUG__.setOverlayVisible(false);
    window.__STARSILK_DEBUG__.triggerVacuumBlossom({ x: 320, y: 1380, z: -120 }, 240);
    window.__STARSILK_DEBUG__.advanceSimSteps(130);
    window.__STARSILK_DEBUG__.focusVortenbray();
  });
  await snap('03-vortenbray-closeup.png');

  // 4. Trigger genuine capital ship structural fracture and capture mid-air 6-chunk separation
  await page.evaluate(() => {
    const capId = window.__STARSILK_DEBUG__.triggerCapitalFracture();
    window.__STARSILK_DEBUG__.advanceSimSteps(95);
    window.__STARSILK_DEBUG__.focusActiveDebris() || window.__STARSILK_DEBUG__.focusCapital(capId);
  });
  const telFrac = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(telFrac.activeDebrisChunks >= 6, `Capital ship fracture spawned detached 3D sections (chunks: ${telFrac.activeDebrisChunks})`);
  await snap('04-capital-fracture.png');

  // 5. Capture Free Cinematic No-HUD shot
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setHudHidden(true);
    window.__STARSILK_DEBUG__.focusVortenbray();
  });
  await snap('05-free-cinematic-nohud.png');

  // 6. Trigger local Victory state & capture Aftermath modal, then verify clean Restart
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setHudHidden(false);
    window.__STARSILK_DEBUG__.setCameraMode('observatory', true);
    window.__STARSILK_DEBUG__.forceVictoryCheckState();
  });
  const aftermath = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  log(aftermath.localResult === 'victory', `Local victory aftermath reached (${aftermath.evacuatedTransports} evacuated)`);
  await snap('06-aftermath.png');

  await page.evaluate(() => window.__STARSILK_DEBUG__.restart());
  const telRestart = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  log(
    telRestart.objectiveStatus === 'active' && telRestart.activeSimulatedVessels >= 300,
    `Clean restart restored active scenario (${telRestart.activeSimulatedVessels} vessels)`,
  );

  // 7. Capture Mobile / Narrow Viewport (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await snap('07-mobile.png');

  const renderStats = await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats());
  console.log('RENDER STATS (SwiftShader):', JSON.stringify(renderStats));
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP asset requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nM1 E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nM1 E2E PASSED');
