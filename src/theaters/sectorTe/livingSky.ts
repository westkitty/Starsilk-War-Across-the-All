import * as THREE from 'three';
import type { VacuumBlossomState, VortenbraySimState } from '../../sim/types';
import { STARSILK_LIGHTING_GLSL, type StellarLightRig } from '../../visual/lightRig';
import { hash01 } from '../../visual/fx';

export interface SectorTeLivingSkyHandle {
  group: THREE.Group;
  setPressureOverlayVisible(visible: boolean): void;
  update(
    time: number,
    vortenbray: VortenbraySimState,
    blossoms: readonly VacuumBlossomState[],
    cloudDetailScale: number,
    cameraPos?: THREE.Vector3,
  ): void;
  dispose(): void;
}

function buildHyperbolicFunnelGeometry(
  rBottom: number,
  rTop: number,
  height: number,
  radialSegs: number,
  heightSegs: number,
  power: number,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const cols = radialSegs + 1;
  const rows = heightSegs + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  for (let row = 0; row < rows; row++) {
    const t = row / heightSegs; // 0 bottom -> 1 top
    const y = (t - 0.42) * height;
    const r = rBottom + (rTop - rBottom) * Math.pow(t, power);
    const drdt = (rTop - rBottom) * power * Math.pow(Math.max(0.001, t), power - 1);
    const dydt = height;
    const tangLen = Math.hypot(drdt, dydt);
    const ny = -drdt / tangLen;
    const nr = dydt / tangLen;

    for (let col = 0; col < cols; col++) {
      const u = col / radialSegs;
      const theta = u * Math.PI * 2;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);

      const idx = row * cols + col;
      positions[idx * 3] = cs * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = sn * r;

      // Identical outward analytical normal at u=0 and u=1 for zero seam discontinuity
      normals[idx * 3] = cs * nr;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = sn * nr;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
    }
  }

  for (let row = 0; row < heightSegs; row++) {
    for (let col = 0; col < radialSegs; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildOrigamiPetalGeometry(): THREE.BufferGeometry {
  // 4-triangle crisp folded origami-kite petal with raised spine ridge & swept wings
  const tipY = 1.0;
  const midY = 0.52;
  const wingW = 0.34;
  const ridgeZ = 0.14;
  const wingZ = -0.09;

  const verts = new Float32Array([
    // Lower-left facet
    0, 0, 0,
    -wingW, midY, wingZ,
    0, midY, ridgeZ,

    // Upper-left facet
    0, midY, ridgeZ,
    -wingW, midY, wingZ,
    0, tipY, 0.04,

    // Lower-right facet
    0, 0, 0,
    0, midY, ridgeZ,
    wingW, midY, wingZ,

    // Upper-right facet
    0, midY, ridgeZ,
    wingW, midY, wingZ,
    0, tipY, 0.04,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createSectorTeLivingSky(lightRig: StellarLightRig): SectorTeLivingSkyHandle {
  const group = new THREE.Group();
  group.name = 'SECTOR_TE_LIVING_SKY';
  const disposables: { dispose(): void }[] = [];

  // 1. Stratospheric Cathedral Sky Dome (deep storm-slate -> dark cobalt-indigo zenith)
  const skyGeo = new THREE.SphereGeometry(16500, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uVortexPos: { value: new THREE.Vector3(0, 1420, -320) },
      uStorm: { value: 0.7 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uVortexPos;
      uniform float uStorm;
      varying vec3 vWorldDir;

      float hash3(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yxz + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float elev = clamp(d.y, -0.2, 1.0);

        vec3 horizon = vec3(0.075, 0.145, 0.255);
        vec3 midSky = vec3(0.028, 0.068, 0.16);
        vec3 zenith = vec3(0.007, 0.015, 0.044);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.26, elev));
        col = mix(col, zenith, smoothstep(0.22, 0.80, elev));

        // Atmospheric horizon mist glow
        float haze = exp(-abs(elev - 0.015) * 14.0);
        col += vec3(0.06, 0.125, 0.225) * haze;

        // Northern cobalt barometric aurora behind Vortenbray
        vec3 vortexDir = normalize(uVortexPos);
        float align = max(0.0, dot(d, vortexDir));
        col += vec3(0.03, 0.13, 0.29) * pow(align, 7.0) * (0.4 + 0.6 * uStorm);

        // High orbital stars above the cloud aperture
        if (elev > 0.14) {
          vec3 grid = floor(d * 310.0);
          float n = hash3(grid);
          if (n > 0.9964) {
            float tw = 0.68 + 0.32 * sin(uTime * 1.4 + n * 100.0);
            float vis = smoothstep(0.14, 0.48, elev);
            col += vec3(0.76, 0.88, 1.0) * tw * vis * (n - 0.9964) * 280.0;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'SECTOR_TE_SKY_DOME';
  skyDome.renderOrder = -10;
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2. Crisp Sunlit Orbital Companion Crescent in High Zenith (sits cleanly above storm clouds)
  const limbGeo = new THREE.SphereGeometry(3200, 48, 32);
  const limbMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.58, 0.68, -0.45).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(cameraPosition - vPosW);
        float ndl = max(0.0, dot(n, uSunDir));
        float fres = pow(1.0 - max(0.0, dot(n, v)), 2.2);
        float highElevMask = smoothstep(5200.0, 7400.0, vPosW.y);
        float sunCrescent = pow(smoothstep(0.06, 0.55, ndl), 1.6);
        vec3 col = mix(vec3(0.06, 0.14, 0.28), vec3(0.45, 0.78, 1.0), fres * 0.75 + ndl * 0.45);
        float alpha = sunCrescent * (0.14 + 0.56 * fres) * highElevMask;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const limbMesh = new THREE.Mesh(limbGeo, limbMat);
  limbMesh.position.set(-5200, 9200, -14500);
  limbMesh.renderOrder = -8;
  limbMesh.name = 'SECTOR_TE_ORBITAL_LIMB';
  group.add(limbMesh);
  disposables.push(limbGeo, limbMat);

  // 3. Three-Layer Dynamic Cloud Architecture (780m, 1350m, 1920m) reacting to Vortenbray & burning debris
  const cloudLayers: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; altitude: number; swirlDir: number }[] = [];
  const layerConfigs = [
    { alt: 780, radius: 6600, opacity: 0.74, tint: new THREE.Color(0x1b2e4c), swirl: 1.0 },
    { alt: 1350, radius: 7000, opacity: 0.72, tint: new THREE.Color(0x22395c), swirl: -1.25 },
    { alt: 1920, radius: 7400, opacity: 0.48, tint: new THREE.Color(0x162847), swirl: 0.85 },
  ];

  const cloudVert = /* glsl */ `
    uniform float uTime;
    uniform vec3 uVortexPos;
    uniform float uSwirlDir;
    uniform float uAltitude;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec2 rel = wp.xz - uVortexPos.xz;
      float r = length(rel);
      float funnel = exp(-r / 1120.0);
      wp.y += sin(r * 0.008 - uTime * 1.2 * uSwirlDir) * 80.0 * funnel - funnel * 115.0 * uSwirlDir;
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const cloudFrag = /* glsl */ `
    ${STARSILK_LIGHTING_GLSL}
    uniform float uTime;
    uniform vec3 uVortexPos;
    uniform float uSwirlDir;
    uniform float uOpacity;
    uniform vec3 uTint;
    uniform float uStorm;
    uniform float uDetail;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm(vec2 p) {
      float sum = 0.0;
      float amp = 0.5;
      for (int i = 0; i < 4; i++) {
        if (float(i) >= uDetail) break;
        sum += amp * noise2(p);
        p = p * 2.05 + vec2(13.1, 7.7);
        amp *= 0.5;
      }
      return sum;
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float edgeFade = 1.0 - smoothstep(0.32, 0.5, length(centered));
      if (edgeFade < 0.01) discard;

      // Soft vertical thickness fade prevents horizontal plane slicing when camera flies at deck altitude
      float camVertFade = smoothstep(85.0, 340.0, abs(vWorldPos.y - cameraPosition.y));
      if (camVertFade < 0.01) discard;

      vec2 d = vWorldPos.xz - uVortexPos.xz;
      float r = length(d);
      float twist = exp(-r / 1220.0) * (1.85 + 1.45 * uStorm) * uSwirlDir;
      float cs = cos(twist);
      float sn = sin(twist);
      vec2 warped = mat2(cs, -sn, sn, cs) * d;

      float n1 = fbm(warped * 0.0014 + vec2(uTime * 0.025, -uTime * 0.018));
      float n2 = noise2(warped * 0.0044 - vec2(uTime * 0.04, uTime * 0.03));
      float density = smoothstep(0.30, 0.74, n1 * 0.7 + n2 * 0.3);

      float eyeRing = exp(-pow((r - 360.0) / 220.0, 2.0));
      float eyeClear = 1.0 - smoothstep(45.0, 175.0, r);
      density = clamp((density + eyeRing * 0.35 * uStorm) * (1.0 - eyeClear * 0.65), 0.0, 1.0);

      vec3 nrm = vec3(0.0, 1.0, 0.0);
      vec3 dynLight = ssEmitterDiffuse(vWorldPos, nrm) * 1.3 + uSsFlash * 0.38 + ssWaveLight(vWorldPos) * 0.45;
      dynLight = dynLight / (vec3(1.0) + dynLight * 1.15);

      vec3 deepShadow = uTint * 0.55;
      vec3 cloudRim = uTint * 1.38 + vec3(0.14, 0.36, 0.62) * eyeRing * uStorm;
      vec3 baseCol = mix(deepShadow, cloudRim, smoothstep(0.32, 0.78, n1));
      vec3 finalCol = baseCol + dynLight * (0.48 + density * 0.45);

      float alpha = density * edgeFade * camVertFade * uOpacity;
      if (alpha < 0.015) discard;
      gl_FragColor = vec4(finalCol, alpha);
    }
  `;

  for (let i = 0; i < layerConfigs.length; i++) {
    const cfg = layerConfigs[i];
    const geo = new THREE.PlaneGeometry(cfg.radius * 2, cfg.radius * 2, 72, 72);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...lightRig.uniforms,
        uTime: { value: 0 },
        uVortexPos: { value: new THREE.Vector3(0, 1420, -320) },
        uSwirlDir: { value: cfg.swirl },
        uAltitude: { value: cfg.alt },
        uOpacity: { value: cfg.opacity },
        uTint: { value: cfg.tint },
        uStorm: { value: 0.75 },
        uDetail: { value: 4.0 },
      },
      vertexShader: cloudVert,
      fragmentShader: cloudFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = cfg.alt;
    mesh.name = `SECTOR_TE_CLOUD_DECK_${cfg.alt}M`;
    group.add(mesh);
    cloudLayers.push({ mesh, mat, altitude: cfg.alt, swirlDir: cfg.swirl });
    disposables.push(geo, mat);
  }

  // 4. Seamless Hyperbolic Barometric Funnel Wall & Inner Shear Wall (Zero vertical seam, smooth cloud integration)
  const funnelGroup = new THREE.Group();
  funnelGroup.name = 'SECTOR_TE_INVERTED_FUNNEL';

  const outerFunnelGeo = buildHyperbolicFunnelGeometry(170, 850, 1160, 48, 24, 2.15);
  const innerFunnelGeo = buildHyperbolicFunnelGeometry(110, 500, 1080, 48, 24, 1.9);

  const funnelVert = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vLocalPos;
    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    void main() {
      vUv = uv;
      vLocalPos = position;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const makeFunnelMat = (spinDir: number, intensity: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStorm: { value: 0.75 },
        uSpinDir: { value: spinDir },
        uGain: { value: intensity },
      },
      vertexShader: funnelVert,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uStorm;
        uniform float uSpinDir;
        uniform float uGain;
        varying vec2 vUv;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        void main() {
          vec2 dirXZ = normalize(vLocalPos.xz + vec2(1e-5));
          float theta = atan(dirXZ.y, dirXZ.x);
          float yT = vUv.y;

          float s1 = sin(theta * 6.0 + yT * 12.0 - uTime * 2.1 * uSpinDir) * 0.5 + 0.5;
          float s2 = sin(theta * 3.0 - yT * 7.5 + uTime * 1.45 * uSpinDir) * 0.5 + 0.5;
          float s3 = sin(theta * 12.0 + yT * 20.0 - uTime * 3.0 * uSpinDir) * 0.5 + 0.5;
          float cloudDensity = pow(s1 * 0.48 + s2 * 0.34 + s3 * 0.18, 1.55);

          float vFade = smoothstep(0.0, 0.25, yT) * (1.0 - smoothstep(0.55, 0.96, yT));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vNormalW);
          float silhouetteFeather = pow(abs(dot(N, V)), 1.6);

          float a = cloudDensity * vFade * silhouetteFeather * (0.06 + 0.11 * uStorm) * uGain;
          if (a < 0.004) discard;
          vec3 col = mix(vec3(0.11, 0.24, 0.45), vec3(0.38, 0.74, 0.98), s2 * 0.65);
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const outerFunnelMat = makeFunnelMat(1.0, 1.0);
  const innerFunnelMat = makeFunnelMat(-1.3, 0.8);
  const outerFunnelMesh = new THREE.Mesh(outerFunnelGeo, outerFunnelMat);
  const innerFunnelMesh = new THREE.Mesh(innerFunnelGeo, innerFunnelMat);
  funnelGroup.add(outerFunnelMesh, innerFunnelMesh);
  group.add(funnelGroup);
  disposables.push(outerFunnelGeo, innerFunnelGeo, outerFunnelMat, innerFunnelMat);

  // 5. Geometric Atmospheric Lightning Lattice around Vortenbray (012_vortenbray & DRK_012)
  const MAX_LIGHTNING_SEGS = 280;
  const lightPosArr = new Float32Array(MAX_LIGHTNING_SEGS * 6);
  const lightColArr = new Float32Array(MAX_LIGHTNING_SEGS * 6);
  const lightningGeo = new THREE.BufferGeometry();
  lightningGeo.setAttribute('position', new THREE.BufferAttribute(lightPosArr, 3).setUsage(THREE.DynamicDrawUsage));
  lightningGeo.setAttribute('color', new THREE.BufferAttribute(lightColArr, 3).setUsage(THREE.DynamicDrawUsage));
  lightningGeo.setDrawRange(0, 0);
  const lightningMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lightningLines = new THREE.LineSegments(lightningGeo, lightningMat);
  lightningLines.frustumCulled = false;
  lightningLines.name = 'SECTOR_TE_GEOMETRIC_LIGHTNING';
  group.add(lightningLines);
  disposables.push(lightningGeo, lightningMat);

  // 6. Faceted Origami Vacuum Blossoms (BEW_LMArena_050_sector-te-vacuum-blossoms.png)
  interface BlossomVisual {
    root: THREE.Group;
    petals: Array<{ mesh: THREE.Mesh; baseAngle: number; baseTilt: number; tier: number }>;
    petalMat: THREE.ShaderMaterial;
    shockDisc: THREE.Mesh;
    shockMat: THREE.ShaderMaterial;
    pinchVoid: THREE.Mesh;
    voidMat: THREE.ShaderMaterial;
    warningLoop: THREE.LineLoop;
    warningMat: THREE.LineBasicMaterial;
  }
  const blossomPool: BlossomVisual[] = [];
  const MAX_BLOSSOMS = 8;

  const petalGeo = buildOrigamiPetalGeometry();
  const shockGeo = new THREE.PlaneGeometry(2.5, 2.5);
  const voidGeo = new THREE.SphereGeometry(0.14, 16, 12);

  // Dashed cyan warning ring at outer kill threshold
  const warnPts: THREE.Vector3[] = [];
  for (let s = 0; s < 64; s++) {
    const a = (s / 64) * Math.PI * 2;
    warnPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  const warnGeo = new THREE.BufferGeometry().setFromPoints(warnPts);
  disposables.push(petalGeo, shockGeo, voidGeo, warnGeo);

  const petalVert = /* glsl */ `
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying vec3 vLocal;
    void main() {
      vLocal = position;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vPosW = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const petalFrag = /* glsl */ `
    uniform vec3 uSunDir;
    uniform float uPhaseAlpha;
    uniform float uCollapseMix;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying vec3 vLocal;

    void main() {
      vec3 N = normalize(vNormalW);
      if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(cameraPosition - vPosW);

      float ndl = dot(N, uSunDir);
      // High facet contrast: sharp frost-white sunward facets vs deep storm-cobalt fold valleys
      float facet = clamp(ndl * 0.72 + 0.45, 0.0, 1.0);
      vec3 valleyCol = vec3(0.05, 0.16, 0.42);
      vec3 ridgeCol = vec3(0.96, 0.99, 1.0);
      vec3 col = mix(valleyCol, ridgeCol, smoothstep(0.15, 0.85, facet));

      float spine = exp(-abs(vLocal.x) * 14.0);
      float fres = pow(1.0 - max(0.0, dot(N, V)), 2.4);
      col += vec3(0.38, 0.82, 1.0) * (spine * 0.22 + fres * 0.32);
      col = mix(col, vec3(0.58, 0.9, 1.0), uCollapseMix * 0.38);

      float alpha = uPhaseAlpha * (0.85 + 0.14 * fres);
      if (alpha < 0.01) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const shockVert = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv * 2.0 - 1.0;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const shockFrag = /* glsl */ `
    uniform float uTime;
    uniform float uPhaseAlpha;
    varying vec2 vUv;
    void main() {
      float r = length(vUv);
      if (r > 1.0) discard;
      float ang = atan(vUv.y, vUv.x);
      float swirl = 0.5 + 0.5 * sin(ang * 5.0 - r * 12.0 + uTime * 3.8);
      float ring = exp(-pow((r - 0.54) / 0.24, 2.0));
      float innerFade = smoothstep(0.08, 0.32, r);
      float outerFade = 1.0 - smoothstep(0.62, 1.0, r);
      float a = ring * (0.45 + 0.55 * swirl) * innerFade * outerFade * uPhaseAlpha * 0.48;
      if (a < 0.005) discard;
      vec3 col = mix(vec3(0.06, 0.34, 0.85), vec3(0.45, 0.84, 1.0), swirl);
      gl_FragColor = vec4(col, a);
    }
  `;

  const voidVert = /* glsl */ `
    varying vec3 vN;
    varying vec3 vP;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vP = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const voidFrag = /* glsl */ `
    uniform float uPhaseAlpha;
    varying vec3 vN;
    varying vec3 vP;
    void main() {
      vec3 V = normalize(cameraPosition - vP);
      float fres = pow(1.0 - max(0.0, dot(normalize(vN), V)), 3.2);
      vec3 col = mix(vec3(0.012, 0.03, 0.095), vec3(0.24, 0.72, 1.0), fres);
      gl_FragColor = vec4(col, clamp(uPhaseAlpha * 1.05, 0.0, 0.96));
    }
  `;

  const goldenAngle = 2.3999632;
  for (let i = 0; i < MAX_BLOSSOMS; i++) {
    const root = new THREE.Group();
    root.visible = false;

    const petalMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.78, 0.42, 0.46).normalize() },
        uPhaseAlpha: { value: 0.9 },
        uCollapseMix: { value: 0.0 },
      },
      vertexShader: petalVert,
      fragmentShader: petalFrag,
      side: THREE.DoubleSide,
      transparent: true,
    });

    const petals: BlossomVisual['petals'] = [];
    for (let p = 0; p < 18; p++) {
      const m = new THREE.Mesh(petalGeo, petalMat);
      const tier = p < 11 ? 0 : 1;
      const baseAngle = p * goldenAngle;
      const baseTilt = tier === 0 ? 0.84 : 0.46;
      root.add(m);
      petals.push({ mesh: m, baseAngle, baseTilt, tier });
    }

    const shockMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhaseAlpha: { value: 0.7 },
      },
      vertexShader: shockVert,
      fragmentShader: shockFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const shockDisc = new THREE.Mesh(shockGeo, shockMat);

    const voidMat = new THREE.ShaderMaterial({
      uniforms: { uPhaseAlpha: { value: 0.95 } },
      vertexShader: voidVert,
      fragmentShader: voidFrag,
      transparent: true,
    });
    const pinchVoid = new THREE.Mesh(voidGeo, voidMat);

    const warningMat = new THREE.LineBasicMaterial({
      color: 0x6ce0ff,
      transparent: true,
      opacity: 0.42,
    });
    const warningLoop = new THREE.LineLoop(warnGeo, warningMat);

    root.add(shockDisc, pinchVoid, warningLoop);
    group.add(root);
    disposables.push(petalMat, shockMat, voidMat, warningMat);
    blossomPool.push({
      root,
      petals,
      petalMat,
      shockDisc,
      shockMat,
      pinchVoid,
      voidMat,
      warningLoop,
      warningMat,
    });
  }

  // 7. Restrained Meteorological Shear Contours & Evacuation Corridor Ring (toggled via P)
  const overlayGroup = new THREE.Group();
  overlayGroup.visible = false;
  overlayGroup.name = 'SECTOR_TE_TACTICAL_OVERLAY';

  const ringMat = new THREE.LineDashedMaterial({
    color: 0x5cc4ff,
    dashSize: 48,
    gapSize: 32,
    transparent: true,
    opacity: 0.48,
  });
  const ringRadii = [450, 850, 1250];
  for (const r of ringRadii) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 72; s++) {
      const a = (s / 72) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(g, ringMat);
    line.computeLineDistances();
    overlayGroup.add(line);
    disposables.push(g);
  }

  // Radial wind-shear tick marks on pressure boundary
  const tickPts: THREE.Vector3[] = [];
  for (let t = 0; t < 16; t++) {
    const a = (t / 16) * Math.PI * 2;
    tickPts.push(
      new THREE.Vector3(Math.cos(a) * 1210, 0, Math.sin(a) * 1210),
      new THREE.Vector3(Math.cos(a) * 1310, 0, Math.sin(a) * 1310),
    );
  }
  const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
  const tickLines = new THREE.LineSegments(tickGeo, ringMat);
  overlayGroup.add(tickLines);
  disposables.push(tickGeo);

  // Subtle evacuation corridor ceiling ring at 2,560m altitude
  const evacPts: THREE.Vector3[] = [];
  for (let s = 0; s <= 96; s++) {
    const a = (s / 96) * Math.PI * 2;
    evacPts.push(new THREE.Vector3(Math.cos(a) * 1450, 2560, Math.sin(a) * 1450));
  }
  const evacGeo = new THREE.BufferGeometry().setFromPoints(evacPts);
  const evacMat = new THREE.LineDashedMaterial({
    color: 0x4dffb8,
    dashSize: 55,
    gapSize: 35,
    transparent: true,
    opacity: 0.44,
  });
  const evacLoop = new THREE.Line(evacGeo, evacMat);
  evacLoop.computeLineDistances();
  group.add(evacLoop);
  group.add(overlayGroup);
  disposables.push(ringMat, evacGeo, evacMat);

  return {
    group,
    setPressureOverlayVisible(visible: boolean) {
      overlayGroup.visible = visible;
    },
    update(time, vortenbray, blossoms, cloudDetailScale, cameraPos) {
      const vPos = new THREE.Vector3(vortenbray.position.x, vortenbray.position.y, vortenbray.position.z);
      skyMat.uniforms.uTime.value = time;
      skyMat.uniforms.uVortexPos.value.copy(vPos);
      skyMat.uniforms.uStorm.value = vortenbray.pressureIntensity;

      for (const layer of cloudLayers) {
        layer.mat.uniforms.uTime.value = time;
        layer.mat.uniforms.uVortexPos.value.copy(vPos);
        layer.mat.uniforms.uStorm.value = vortenbray.pressureIntensity;
        layer.mat.uniforms.uDetail.value = cloudDetailScale;
      }

      funnelGroup.position.set(vPos.x, vPos.y - 60, vPos.z);
      outerFunnelMat.uniforms.uTime.value = time;
      outerFunnelMat.uniforms.uStorm.value = vortenbray.pressureIntensity;
      innerFunnelMat.uniforms.uTime.value = time;
      innerFunnelMat.uniforms.uStorm.value = vortenbray.pressureIntensity;
      overlayGroup.position.set(vPos.x, vPos.y - 220, vPos.z);

      // Deterministic angular geometric lightning anchored around Vortenbray
      const quant = Math.floor(time * 9);
      const activeArcs = vortenbray.semantic === 'action' ? 14 : vortenbray.semantic === 'prepare' ? 8 : 4;
      let segIdx = 0;
      for (let a = 0; a < activeArcs && segIdx + 12 < MAX_LIGHTNING_SEGS; a++) {
        const ang0 = hash01(quant * 37 + a * 19) * Math.PI * 2;
        const r0 = 140 + hash01(quant * 41 + a * 23) * 240;
        const y0 = vPos.y + (hash01(quant * 43 + a * 29) - 0.5) * 440;
        let px = vPos.x + Math.cos(ang0) * r0;
        let py = y0;
        let pz = vPos.z + Math.sin(ang0) * r0;

        const goldArc = a % 3 === 0;
        const colR = goldArc ? 1.0 : 0.45;
        const colG = goldArc ? 0.84 : 0.92;
        const colB = goldArc ? 0.42 : 1.0;

        const steps = 6;
        for (let s = 0; s < steps; s++) {
          const stepAng = ang0 + (hash01(quant * 71 + a * 11 + s * 5) - 0.5) * 1.4;
          const stepLen = 85 + hash01(quant * 83 + a * 13 + s * 7) * 140;
          const stepY = (hash01(quant * 97 + a * 17 + s * 3) - 0.55) * 160;
          const nx = px + Math.cos(stepAng) * stepLen;
          const ny = py + stepY;
          const nz = pz + Math.sin(stepAng) * stepLen;

          const base = segIdx * 6;
          lightPosArr[base] = px;
          lightPosArr[base + 1] = py;
          lightPosArr[base + 2] = pz;
          lightPosArr[base + 3] = nx;
          lightPosArr[base + 4] = ny;
          lightPosArr[base + 5] = nz;

          lightColArr[base] = colR;
          lightColArr[base + 1] = colG;
          lightColArr[base + 2] = colB;
          lightColArr[base + 3] = colR * 0.7;
          lightColArr[base + 4] = colG * 0.7;
          lightColArr[base + 5] = colB * 0.9;

          px = nx;
          py = ny;
          pz = nz;
          segIdx++;
        }
      }
      lightningGeo.attributes.position.needsUpdate = true;
      lightningGeo.attributes.color.needsUpdate = true;
      lightningGeo.setDrawRange(0, segIdx * 2);

      if (vortenbray.semantic === 'action' || vortenbray.semantic === 'prepare') {
        lightRig.submitEmitter(
          vPos,
          0x69d2ff,
          vortenbray.semantic === 'action' ? 2.1 : 1.2,
          1900,
        );
      }

      // Update Faceted Origami Vacuum Blossoms
      for (let i = 0; i < MAX_BLOSSOMS; i++) {
        const vis = blossomPool[i];
        const b = blossoms[i];
        if (!b) {
          vis.root.visible = false;
          continue;
        }
        vis.root.visible = true;
        vis.root.position.set(b.position.x, b.position.y, b.position.z);

        const visualR = Math.min(b.radius * 0.44, 112);
        const phaseAlpha =
          b.phase === 'telegraph'
            ? 0.55
            : b.phase === 'inversion'
              ? 0.96
              : b.phase === 'collapse'
                ? 0.9
                : 0.25;
        const collapseMix = b.phase === 'collapse' ? 1.0 : b.phase === 'inversion' ? 0.35 : 0.0;

        vis.petalMat.uniforms.uPhaseAlpha.value = phaseAlpha;
        vis.petalMat.uniforms.uCollapseMix.value = collapseMix;
        vis.shockMat.uniforms.uTime.value = time;
        vis.shockMat.uniforms.uPhaseAlpha.value = phaseAlpha;
        vis.voidMat.uniforms.uPhaseAlpha.value = phaseAlpha;

        vis.shockDisc.scale.setScalar(Math.max(8, visualR * 1.15));
        if (cameraPos) {
          vis.shockDisc.lookAt(cameraPos);
        }

        vis.pinchVoid.scale.setScalar(Math.max(5, visualR * (b.phase === 'collapse' ? 0.95 : 0.7)));
        vis.warningLoop.visible = b.phase === 'telegraph' || b.phase === 'inversion';
        vis.warningLoop.scale.setScalar(b.maxRadius);
        vis.warningMat.opacity = b.phase === 'inversion' ? 0.52 : 0.28;

        const pScale =
          b.phase === 'telegraph'
            ? visualR * 0.62
            : b.phase === 'inversion'
              ? visualR * 1.1
              : b.phase === 'collapse'
                ? visualR * 0.58
                : visualR * 0.2;

        const unfold =
          b.phase === 'telegraph'
            ? -0.25
            : b.phase === 'inversion'
              ? 0.14
              : b.phase === 'collapse'
                ? -0.35
                : 0.2;

        for (let p = 0; p < vis.petals.length; p++) {
          const entry = vis.petals[p];
          const m = entry.mesh;
          const spin = time * (entry.tier === 0 ? 0.72 : -1.08) * (b.phase === 'collapse' ? 2.8 : 1.0);
          m.rotation.set(0, 0, 0);
          m.rotateY(entry.baseAngle + spin);
          m.rotateX(entry.baseTilt + unfold);
          m.rotateZ(0.28 * (entry.tier === 0 ? 1 : -1));
          m.scale.setScalar(Math.max(1.0, pScale * (entry.tier === 0 ? 1.0 : 0.72)));
        }

        if (b.phase === 'inversion' || b.phase === 'collapse') {
          lightRig.submitEmitter(vis.root.position, 0x57bfff, b.phase === 'collapse' ? 2.4 : 1.25, 1150);
        }
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
