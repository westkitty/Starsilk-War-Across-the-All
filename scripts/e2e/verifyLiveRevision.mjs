import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const [base, revision] = process.argv.slice(2);
assert.ok(base && /^[a-f0-9]{40}$/.test(revision ?? ''), 'Expected a Pages URL and full release commit SHA.');

const url = new URL(base);
url.searchParams.set('revision', revision);
const stamp = `name="starsilk-revision" content="${revision}"`;
let found = false;
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (response.ok && (await response.text()).includes(stamp)) {
      found = true;
      break;
    }
  } catch {
    // Allow a bounded period for Pages to serve the new artifact.
  }
  await wait(4000);
}
assert.ok(found, `Pages did not serve the revision stamp ${revision} at ${url}`);

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(url.href, { waitUntil: 'networkidle', timeout: 45000 });
  assert.equal(await page.locator('meta[name="starsilk-revision"]').getAttribute('content'), revision);
  await page.waitForFunction(() => window.__STARSILK_DEBUG__?.getVortenbrayStatus()?.loaded, undefined, { timeout: 45000 });
  assert.equal((await page.locator('.dev-pill').textContent()).trim(), 'v1.0.1 RELEASE');

  const observations = await page.evaluate(() => {
    const debug = window.__STARSILK_DEBUG__;
    debug.holdForScreenshot(true);
    debug.setPaused(true);
    return ['sector-te', 'pharos', 'aureal-gate'].map(theater => {
      debug.setTheater(theater, 20261209);
      debug.advanceSimSteps(4);
      debug.holdForScreenshot(true);
      const telemetry = debug.getTelemetry();
      return {
        theater: telemetry.theater,
        vessels: telemetry.activeSimulatedVessels,
        draws: debug.getRenderStats().draws,
      };
    });
  });

  assert.deepEqual(observations.map(item => item.theater), ['sector-te', 'pharos', 'aureal-gate']);
  assert.ok(observations.every(item => item.vessels >= 300 && item.draws > 0));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ base, revision, browser: 'Chromium / SwiftShader', observations, errors }));
} finally {
  await browser.close();
}
