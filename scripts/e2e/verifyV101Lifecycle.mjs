import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:4173';
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const callbacks = new Map();
    let appCallback;
    let calls = 0;
    window.requestAnimationFrame = callback => {
      const id = schedule(time => {
        callbacks.delete(id);
        if (callback === appCallback) calls++;
        callback(time);
      });
      callbacks.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = id => {
      callbacks.delete(id);
      cancel(id);
    };
    window.starsilkFrameProbe = {
      track() {
        if (callbacks.size !== 1) throw new Error(`Expected one initial callback, saw ${callbacks.size}`);
        appCallback = callbacks.values().next().value;
      },
      pending: () => [...callbacks.values()].filter(callback => callback === appCallback).length,
      calls: () => calls,
    };
  });
  await page.goto(base);
  await page.waitForFunction(() => window.__STARSILK_DEBUG__?.getVortenbrayStatus()?.loaded);
  const counts = await page.evaluate(() => {
    const d = window.__STARSILK_DEBUG__;
    const p = window.starsilkFrameProbe;
    p.track();
    const initial = p.pending();
    d.holdForScreenshot(false);
    d.holdForScreenshot(false);
    const redundantResume = p.pending();
    d.holdForScreenshot(true);
    const held = p.pending();
    d.restart(20261209);
    d.setQuality('low');
    d.setTheater('pharos');
    d.setMode('sandbox');
    d.spawnSandboxSquadron('line', 'administration', 24);
    d.advanceSimSteps(10);
    d.startReplay();
    d.advanceSimSteps(10);
    d.setTheater('aureal-gate');
    d.setQuality('balanced');
    const transitionedWhileHeld = p.pending();
    d.holdForScreenshot(false);
    d.holdForScreenshot(false);
    const resumed = p.pending();
    return { initial, redundantResume, held, transitionedWhileHeld, resumed };
  });
  assert.deepEqual(counts, { initial: 1, redundantResume: 1, held: 0, transitionedWhileHeld: 0, resumed: 1 });

  await page.evaluate(() => {
    const canvas = document.querySelector('#app canvas');
    const extension = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context unavailable');
    window.starsilkContextProbe = { extension, lost: false, restored: false };
    canvas.addEventListener('webglcontextlost', () => { window.starsilkContextProbe.lost = true; }, { once: true });
    canvas.addEventListener('webglcontextrestored', () => { window.starsilkContextProbe.restored = true; }, { once: true });
    extension.loseContext();
  });
  await page.waitForFunction(() => window.starsilkContextProbe.lost);
  assert.equal(await page.evaluate(() => window.starsilkFrameProbe.pending()), 0);
  await page.evaluate(() => window.starsilkContextProbe.extension.restoreContext());
  await page.waitForFunction(() => window.starsilkContextProbe.restored);
  assert.equal(await page.evaluate(() => window.starsilkFrameProbe.pending()), 1);
  const before = await page.evaluate(() => window.starsilkFrameProbe.calls());
  await page.waitForFunction(start => window.starsilkFrameProbe.calls() > start, before);
  assert.equal(await page.evaluate(() => window.__STARSILK_DEBUG__.getRenderStats().draws > 0), true);

  const after = await page.evaluate(() => {
    window.__STARSILK_DEBUG__.dispose();
    return {
      pending: window.starsilkFrameProbe.pending(),
      calls: window.starsilkFrameProbe.calls(),
      hasBridge: Boolean(window.__STARSILK_DEBUG__),
      canvases: document.querySelectorAll('#app canvas').length,
    };
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => window.starsilkFrameProbe.calls()), after.calls);
  assert.deepEqual(after, { pending: 0, calls: after.calls, hasBridge: false, canvases: 0 });
  assert.deepEqual(errors, []);
  console.log('Single frame chain verified through input transitions, actual WebGL context recovery, and disposal.');
} finally {
  await browser.close();
}
