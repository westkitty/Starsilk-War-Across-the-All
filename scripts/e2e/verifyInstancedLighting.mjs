import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:5173';
const url = new URL('/__starsilk_lighting_fixture__', base).href;
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Instanced lighting fixture</title>' }));
  await page.goto(url);
  const [near, far] = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { StellarLightRig } = await import('/src/visual/lightRig.ts');
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(128, 64);
    const target = new THREE.WebGLRenderTarget(128, 64);
    renderer.setRenderTarget(target);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-12, 12, 6, -6, 0.1, 50);
    camera.position.z = 16;
    const rig = new StellarLightRig();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 1 });
    rig.injectInto(material);
    const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 3, 3), material, 2);
    boxes.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-6, 0, 0));
    boxes.setMatrixAt(1, new THREE.Matrix4().makeTranslation(6, 0, 0));
    scene.add(boxes);
    rig.submitEmitter(new THREE.Vector3(-6, 0, 3), 0xffffff, 1.8, 2.5);
    rig.commitEmitters();
    renderer.render(scene, camera);
    const a = new Uint8Array(4);
    const b = new Uint8Array(4);
    renderer.readRenderTargetPixels(target, 32, 32, 1, 1, a);
    renderer.readRenderTargetPixels(target, 96, 32, 1, 1, b);
    boxes.dispose();
    boxes.geometry.dispose();
    material.dispose();
    target.dispose();
    renderer.dispose();
    return [a[0], b[0]];
  });
  const guarded = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { BoundedBloomPass, createSafeOutputPass } = await import('/src/visual/postProcessing.ts');
    const { createLensingPass } = await import('/src/visual/lensingPass.ts');
    const renderer = new THREE.WebGLRenderer();
    const source = { texture: new THREE.DataTexture(new Float32Array([NaN, 1, 1, 1, 2, 2, 2, 1]), 2, 1, THREE.RGBAFormat, THREE.FloatType) };
    source.texture.needsUpdate = true;
    const destination = new THREE.WebGLRenderTarget(2, 1);
    const output = createSafeOutputPass();
    output.render(renderer, destination, source, 0, false);
    const pixels = new Uint8Array(8);
    renderer.readRenderTargetPixels(destination, 0, 0, 2, 1, pixels);

    const bloom = new BoundedBloomPass();
    bloom.setSize(960, 600);
    const bloomSize = [bloom.renderTargetBright.width, bloom.renderTargetBright.height];
    const lens = createLensingPass();
    lens.setLenses([
      { center: new THREE.Vector2(NaN, 0.5), thetaE: 0.2, strength: 0.4 },
      { center: new THREE.Vector2(0.5, 0.5), thetaE: 0, strength: 0.4 },
    ], 0);
    const lensCount = lens.uniforms.uLensCount.value;

    lens.dispose();
    bloom.dispose();
    output.dispose();
    destination.dispose();
    source.texture.dispose();
    renderer.dispose();
    return { pixels: Array.from(pixels), bloomSize, lensCount };
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(guarded.pixels.slice(0, 4), [0, 0, 0, 255]);
  assert.ok(guarded.pixels[4] > 240, JSON.stringify(guarded));
  assert.deepEqual(guarded.bloomSize, [336, 210]);
  assert.equal(guarded.lensCount, 0);
  assert.deepEqual(errors, []);
  assert.ok(near >= far + 35, `near pixel ${near} should be brighter than far pixel ${far}`);
  console.log(`Instanced WebGL pixel readback: near=${near} far=${far}; invalid HDR sample black; invalid lenses rejected; bloom target 336 × 210.`);
} finally {
  await browser.close();
}
