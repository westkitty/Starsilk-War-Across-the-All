import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityPresetId } from './renderBudget';

const FINITE_PIXEL = /* glsl */ `
vec4 finitePixel(vec4 color) {
  return all(lessThanEqual(abs(color), vec4(65504.0)))
    ? max(color, vec4(0.0))
    : vec4(0.0, 0.0, 0.0, 1.0);
}`;

export function createSafeOutputPass(): OutputPass {
  const pass = new OutputPass();
  const shader = pass.material.fragmentShader;
  pass.material.fragmentShader = shader
    .replace('void main()', `${FINITE_PIXEL}\nvoid main()`)
    .replace('texture2D( tDiffuse, vUv )', 'finitePixel(texture2D( tDiffuse, vUv ))');
  return pass;
}

export class BoundedBloomPass extends UnrealBloomPass {
  public quality: QualityPresetId = 'balanced';

  constructor() {
    super(new THREE.Vector2(32, 32), 0.22, 0.38, 0.98);
    const filter = this.materialHighPassFilter;
    filter.fragmentShader = filter.fragmentShader
      .replace('void main()', `${FINITE_PIXEL}\nvoid main()`)
      .replace('texture2D( tDiffuse, vUv )', 'finitePixel(texture2D( tDiffuse, vUv ))');
  }

  public override setSize(width: number, height: number): void {
    const scale = this.quality === 'balanced' ? 0.7 : 1;
    const limit = this.quality === 'balanced' ? 1280 : 2048;
    const ratio = this.quality === 'low' ? 0 : Math.min(scale, limit / Math.max(width, height, 1));
    // Five mip levels must retain at least one texel on each axis.
    super.setSize(Math.max(32, Math.round(width * ratio)), Math.max(32, Math.round(height * ratio)));
  }
}
