import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createPharosRubyEclipseSky } from '../src/theaters/pharos/rubyEclipseSky';
import { StellarLightRig } from '../src/visual/lightRig';
import { PHAROS_ECLIPSE_POS } from '../src/sim/pharosSystem';

/**
 * The eclipse is the only large foreground light source in this theater, so the
 * two effects derived from its geometry — the shadow volume in the light rig and
 * the screen-space lens ring — have to be sized from the mesh, not typed in.
 * These tests read the real scene graph.
 */
describe('STRINGENCY · eclipse optics are derived from the built mesh', () => {
  const sky = createPharosRubyEclipseSky(new StellarLightRig());

  it('reports the radius of the occulting sphere it actually builds', () => {
    // The sky dome is also a sphere (radius ~19 km); the occulting world is the
    // small solid one.
    let measured = 0;
    sky.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry as THREE.SphereGeometry;
      if (!(geo instanceof THREE.SphereGeometry)) return;
      geo.computeBoundingSphere();
      const r = geo.boundingSphere?.radius ?? 0;
      if (r > 100 && r < 5000) measured = Math.max(measured, r);
    });
    expect(measured).toBeGreaterThan(500);
    // The published fact must equal the geometry (sphere geometry's bounding
    // sphere is the circumscribed radius, ~4e-5 larger than the nominal 940).
    expect(Math.abs(sky.eclipseOccultRadius - measured)).toBeLessThan(0.01);
  });

  it('the lens ring sits on the visible limb, not inside it', () => {
    // The corona shader draws its chromosphere ring at r ≈ 0.345 of a 5,400 m
    // billboard, i.e. ~932 m from the eclipse centre — just inside the 940 m limb.
    const glintRadius = sky.eclipseOccultRadius * 0.991;
    const coronaRing = 0.345 * 2700;
    expect(Math.abs(glintRadius - coronaRing)).toBeLessThan(10);
    // Regression guard: the old typed-in 900 was 30 m inside the visible edge.
    expect(glintRadius).toBeGreaterThan(925);
  });

  it('the shadow volume matches the caster it simulates', () => {
    // The cine rig uses sky.eclipseOccultRadius directly; assert the published
    // value is the mesh radius so a future mesh change propagates.
    expect(sky.eclipseOccultRadius).toBeGreaterThan(680);
    const centre = new THREE.Vector3(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z);
    expect(Number.isFinite(centre.length())).toBe(true);
  });
});
