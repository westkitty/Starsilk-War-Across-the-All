import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const OUT_DIR = process.argv[3] || '/home/antigravity/private-intake/e2e-m6';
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
  () => page.evaluate(() => Boolean(window.__STARSILK_DEBUG__?.setMode && window.__STARSILK_DEBUG__?.getBayCounts)),
  'Starsilk M6 debug bridge initialization',
  45000,
);

await waitFor(
  () => page.evaluate(() => window.__STARSILK_DEBUG__.getBayCounts().total === 65),
  'DRAXIS 65-model catalog ready',
  20000,
);

const snap = async (filename) => {
  await page.evaluate(() => window.__STARSILK_DEBUG__.holdForScreenshot(true));
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT_DIR, filename), timeout: 120000 });
};

// Verify all 4 modes
for (const m of ['historical', 'tactical', 'sandbox', 'observatory']) {
  await page.evaluate((mode) => window.__STARSILK_DEBUG__.setMode(mode), m);
  const tel = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry());
  const af = await page.evaluate(() => window.__STARSILK_DEBUG__.getAftermath());
  const expectedNonCanon = m === 'tactical' || m === 'sandbox';
  log(
    tel.mode === m && tel.activeSimulatedVessels >= 300 && af.isNonCanonical === expectedNonCanon,
    `Mode "${m}" active (${tel.activeSimulatedVessels} vessels, nonCanonical=${af.isNonCanonical})`,
  );
}

if (!IS_LIVE_PAGES) {
  // 1. Tactical Simulation seeded variant
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setTheater('sector-te', 9991);
    window.__STARSILK_DEBUG__.setMode('tactical');
    window.__STARSILK_DEBUG__.setCameraMode('command', true);
  });
  await snap('01-m6-tactical-mode.png');

  // 2. War Sandbox + Spawn + EnvSeverity
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.setMode('sandbox');
    window.__STARSILK_DEBUG__.openToolsTab('sandbox');
    window.__STARSILK_DEBUG__.setEnvSeverity(1.65);
  });
  const countBefore = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().activeSimulatedVessels);
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.spawnSandboxSquadron('interceptor', 'administration', 8);
    window.__STARSILK_DEBUG__.selectGroup(1);
    window.__STARSILK_DEBUG__.setFormation('wedge');
    window.__STARSILK_DEBUG__.issueOrder('attack');
    window.__STARSILK_DEBUG__.advanceSimSteps(45);
  });
  const countAfter = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().activeSimulatedVessels);
  log(countAfter >= countBefore + 6, `Sandbox spawner added live squadron (${countBefore} -> ${countAfter} active vessels)`);
  await snap('02-m6-sandbox-spawn.png');

  // Deterministic Replay verification
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.startReplay();
  });
  const rep0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getReplayState());
  log(rep0.playing === true && rep0.commandCount >= 2, `Seeded Replay playback active (${rep0.commandCount} recorded cmds, endStep=${rep0.endStep})`);
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.advanceSimSteps(60);
  });

  // 3. Cinematic Director + Live Event Bookmarks
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.openToolsTab('director');
    window.__STARSILK_DEBUG__.setDirectorEnabled(true);
    window.__STARSILK_DEBUG__.triggerCapitalFracture();
    window.__STARSILK_DEBUG__.advanceSimSteps(90);
  });
  const bms = await page.evaluate(() => window.__STARSILK_DEBUG__.getBookmarks());
  const stepBeforeJump = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().stepCount);
  await page.evaluate(() => window.__STARSILK_DEBUG__.jumpToBookmark(0));
  const stepAfterJump = await page.evaluate(() => window.__STARSILK_DEBUG__.getTelemetry().stepCount);
  log(
    bms.length >= 2 && stepAfterJump === stepBeforeJump,
    `Director recorded ${bms.length} live bookmarks and framed bookmark without resetting sim step (${stepBeforeJump})`,
  );
  await snap('03-m6-director-bookmarks.png');

  // 4. 65-Model DRAXIS Inspection Bay (012_vortenbray runtime pass + leak test)
  const bayCounts = await page.evaluate(() => {
    window.__STARSILK_DEBUG__.openToolsTab('bay');
    return window.__STARSILK_DEBUG__.getBayCounts();
  });
  log(
    bayCounts.total === 65 && bayCounts.packaged === 1 && bayCounts.catalogued === 64,
    `Inspection Bay exposes full 65-model catalog (total=${bayCounts.total}, packaged=${bayCounts.packaged}, catalogued=${bayCounts.catalogued})`,
  );

  const vRes = await page.evaluate(() => window.__STARSILK_DEBUG__.bayLoadEntry('012_vortenbray'));
  log(vRes.ok && vRes.meshes === 20 && vRes.triangles === 80894, `Bay loaded real 012_vortenbray.glb (${vRes.meshes} meshes, ${vRes.triangles} tris)`);
  await snap('04-m6-inspection-bay-vortenbray.png');

  const mBay0 = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());
  for (let k = 0; k < 2; k++) {
    await page.evaluate(async () => {
      window.__STARSILK_DEBUG__.bayUnload();
      await window.__STARSILK_DEBUG__.bayLoadEntry('012_vortenbray');
      window.__STARSILK_DEBUG__.holdForScreenshot(true);
    });
  }
  const mBay1 = await page.evaluate(() => window.__STARSILK_DEBUG__.getMemoryInfo());
  const bayGeoDelta = mBay1.geometries - mBay0.geometries;
  const bayTexDelta = mBay1.textures - mBay0.textures;
  log(
    bayGeoDelta <= 4 && bayTexDelta <= 4,
    `Inspection Bay repeated load/unload memory bounded (g=${mBay0.geometries}/t=${mBay0.textures} -> g=${mBay1.geometries}/t=${mBay1.textures})`,
  );

  // 5. Explicit Rejection of Unpackaged Asset
  const rejCloud = await page.evaluate(() => window.__STARSILK_DEBUG__.bayLoadEntry('009_cloudmaw'));
  const rejEgg = await page.evaluate(() => window.__STARSILK_DEBUG__.bayLoadEntry('000_the_egg'));
  log(
    !rejCloud.ok && !rejEgg.ok && /CATALOGUED_NOT_PACKAGED/.test(rejEgg.status),
    `Inspection Bay explicitly rejects unpackaged catalog entries (${rejEgg.status.slice(0, 72)})`,
  );
  await snap('05-m6-inspection-bay-rejected.png');

  // 6. Audio & Accessibility Settings Tab
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.bayUnload();
    window.__STARSILK_DEBUG__.openToolsTab('settings');
    window.__STARSILK_DEBUG__.setAudioEnabled(true);
    window.__STARSILK_DEBUG__.setReducedMotion(true);
    window.__STARSILK_DEBUG__.setCameraSensitivity(1.5);
  });
  const audSt = await page.evaluate(() => window.__STARSILK_DEBUG__.getAudioState());
  log(audSt.enabled === true, `Procedural Web Audio opt-in enabled cleanly without errors (ctx=${audSt.contextState})`);
  await snap('06-m6-audio-a11y-settings.png');

  // 7. Mobile (390x844) Zero-Overlap Check with Open Drawer
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.openToolsTab('sandbox');
    window.__STARSILK_DEBUG__.setReducedMotion(false);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(160);
  const rects = await page.evaluate(() => window.__STARSILK_DEBUG__.getHudLayoutRects());
  log(
    rects.topbarBottom <= rects.objectiveTop && rects.drawerWidth <= 390,
    `Mobile (390x844) M6 HUD + Drawer zero-overlap (topbarBottom=${Math.round(rects.topbarBottom)} <= objectiveTop=${Math.round(rects.objectiveTop)}, drawerWidth=${rects.drawerWidth})`,
  );
  await snap('07-m6-mobile.png');
} else {
  await page.evaluate(() => {
    window.__STARSILK_DEBUG__.openToolsTab('bay');
  });
  const vRes = await page.evaluate(() => window.__STARSILK_DEBUG__.bayLoadEntry('012_vortenbray'));
  log(vRes.ok && vRes.meshes === 20, `Live Bay loaded 012_vortenbray (${vRes.meshes} meshes, ${vRes.triangles} tris)`);
  await page.evaluate(() => window.__STARSILK_DEBUG__.setAudioEnabled(true));
  const aud = await page.evaluate(() => window.__STARSILK_DEBUG__.getAudioState());
  log(aud.enabled === true, `Live opt-in audio enabled (${aud.contextState})`);
  await snap('10-live-m6-bay.png');
}

log(errors.length === 0, `Zero console/page errors (${errors.length}${errors.length ? ': ' + errors.join('; ') : ''})`);
log(failedRequests.length === 0, `Zero failed HTTP requests (${failedRequests.length}${failedRequests.length ? ': ' + failedRequests.join('; ') : ''})`);

await browser.close();

if (failures.length > 0) {
  console.error(`\nM6 SUITE E2E FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nM6 SUITE E2E PASSED');
