import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:5173';
const fixture = new URL('/__starsilk_cloud_fixture__', base).href;
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(fixture, route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Cloud entry fixture</title><main id="app"></main>',
  }));
  await page.goto(fixture);
  const { seen, seam } = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { StarsilkApp } = await import('/src/app.ts');
    const app = new StarsilkApp(document.querySelector('#app'));
    const debug = window.__STARSILK_DEBUG__;
    const counts = {};
    try {
      debug.holdForScreenshot(true);
      debug.setPaused(true);
      const surface = app.terrain.group.getObjectByName('SECTOR_TE_MOUNTAINS');
      const ray = new THREE.Raycaster();
      const flyover = [-12, -6, 0, 6, 12].map(offset => {
        debug.setCameraMode('free', true);
        app.cameraRig.focusPoint(new THREE.Vector3(0, 400, 2365 + offset), new THREE.Vector3(0, 20, 0));
        app.cameraRig.snapToMode('free');
        ray.set(new THREE.Vector3(app.camera.position.x, 1300, app.camera.position.z), new THREE.Vector3(0, -1, 0));
        return { z: app.camera.position.z, height: ray.intersectObject(surface)[0]?.point.y };
      });
      let cloudFlashes = 0;
      const submitEmitter = app.lightRig.submitEmitter.bind(app.lightRig);
      app.lightRig.submitEmitter = (pos, color, intensity, range) => {
        if (color === 0xff6e24 && range === 1650) cloudFlashes++;
        submitEmitter(pos, color, intensity, range);
      };
      for (const theater of ['sector-te', 'pharos', 'aureal-gate']) {
        debug.setTheater(theater, 914);
        debug.triggerCapitalFracture();
        debug.advanceSimSteps(90);
        const chunk = app.sim.state.chunks[0];
        if (!chunk) throw new Error(`No structural debris in ${theater}`);
        chunk.position = { x: 0, y: 1350.2, z: 0 };
        chunk.velocity = { x: 0, y: -110, z: 0 };
        chunk.scale = 1.5;
        chunk.impacted = false;
        chunk.cloudBurstCooldown = 0;
        app.sim.state.chunks = [chunk];
        app.sim.drainEvents();
        cloudFlashes = 0;
        debug.advanceSimSteps(1);
        debug.holdForScreenshot(true);
        const first = cloudFlashes;
        debug.holdForScreenshot(true);
        counts[theater] = [first, cloudFlashes];
      }
      return { seen: counts, seam: flyover };
    } finally {
      app.dispose();
    }
  });
  assert.deepEqual(seen, { 'sector-te': [1, 1], pharos: [0, 0], 'aureal-gate': [0, 0] });
  assert.deepEqual(seam.map(sample => sample.z), [2353, 2359, 2365, 2371, 2377]);
  assert.ok(seam.every(sample => Number.isFinite(sample.height)));
  assert.ok(seam.slice(1).every((sample, i) => Math.abs(sample.height - seam[i].height) < 15));
  assert.deepEqual(errors, []);
  console.log('Free camera crossed the Observatory seam over continuous rendered terrain.');
  console.log('Render bridge consumed the actual Sector Te crossing exactly once; orbital scenes emitted none.');
} finally {
  await browser.close();
}
