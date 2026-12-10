import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export const MAX_LENSES = 4;

export interface ScreenLens {
  center: THREE.Vector2;
  thetaE: number;
  strength: number;
}

export function createLensingPass(): ShaderPass & { setLenses(lenses: ScreenLens[], aspect: number): void } {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uLensCount: { value: 0 },
      uLens: { value: Array.from({ length: MAX_LENSES }, () => new THREE.Vector4()) },
      uAspect: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform int uLensCount;
      uniform vec4 uLens[${MAX_LENSES}];
      uniform float uAspect;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        float shadow = 1.0;
        for (int i = 0; i < ${MAX_LENSES}; i++) {
          if (i >= uLensCount) break;
          vec2 c = uLens[i].xy;
          float tE = uLens[i].z;
          float k = uLens[i].w;
          vec2 d = uv - c;
          float aspect = max(uAspect, 1e-4);
          d.x *= aspect;
          float r = max(length(d), 1e-5);
          float defl = min(k * tE * tE / (r * r), 1.6);
          vec2 src = d * (1.0 - defl);
          src.x /= aspect;
          float influence = 1.0 - smoothstep(tE * 3.0, tE * 6.0, r);
          uv = mix(uv, c + src, influence);
          if (k > 0.8) shadow *= smoothstep(tE * 0.42, tE * 0.52, r);
        }
        vec4 col = texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999)));
        gl_FragColor = vec4(col.rgb * shadow, col.a);
      }
    `,
  }) as ShaderPass & { setLenses(lenses: ScreenLens[], aspect: number): void };
  pass.material.name = 'GravitationalLensing';
  pass.setLenses = (lenses: ScreenLens[], aspect: number) => {
    const u = pass.material.uniforms;
    let n = 0;
    for (const { center, thetaE, strength } of lenses) {
      if (!Number.isFinite(center.x) || !Number.isFinite(center.y) ||
          !Number.isFinite(thetaE) || thetaE <= 0 || !Number.isFinite(strength) || strength <= 0) continue;
      u.uLens.value[n++].set(center.x, center.y, Math.min(0.6, thetaE), Math.min(2, strength));
      if (n === MAX_LENSES) break;
    }
    u.uLensCount.value = n;
    u.uAspect.value = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    pass.enabled = n > 0;
  };
  pass.enabled = false;
  return pass;
}

export function projectLens(camera: THREE.Camera, worldPos: THREE.Vector3, einsteinRadius: number, strength: number): ScreenLens | null {
  const ndc = worldPos.clone().project(camera);
  if (!Number.isFinite(ndc.z) || ndc.z > 1 || ndc.z < -1) return null;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(einsteinRadius);
  const edge = worldPos.clone().add(up).project(camera);
  const thetaE = Math.abs(edge.y - ndc.y) * 0.5;
  const center = new THREE.Vector2(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
  if (center.x < -0.5 || center.x > 1.5 || center.y < -0.5 || center.y > 1.5 || !Number.isFinite(thetaE) || thetaE < 1e-4) return null;
  return { center, thetaE: Math.min(thetaE, 0.6), strength };
}
