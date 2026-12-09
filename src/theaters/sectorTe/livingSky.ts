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
  ): void;
  dispose(): void;
}

export function createSectorTeLivingSky(lightRig: StellarLightRig): SectorTeLivingSkyHandle {
  const group = new THREE.Group();
  group.name = 'SECTOR_TE_LIVING_SKY';
  const disposables: { dispose(): void }[] = [];

  // 1. Stratospheric Sky Dome (Alpine horizon mist -> slate storm -> deep orbital zenith)
  const skyGeo = new THREE.SphereGeometry(14000, 48, 32);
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

        vec3 horizon = vec3(0.11, 0.19, 0.30);
        vec3 midSky = vec3(0.055, 0.115, 0.22);
        vec3 zenith = vec3(0.014, 0.028, 0.068);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, elev));
        col = mix(col, zenith, smoothstep(0.24, 0.82, elev));

        // Atmospheric horizon haze band
        float haze = exp(-abs(elev - 0.02) * 14.0);
        col += vec3(0.08, 0.15, 0.25) * haze;

        // Subtle northern cobalt auroral/barometric rift behind Vortenbray
        vec3 vortexDir = normalize(uVortexPos);
        float align = max(0.0, dot(d, vortexDir));
        col += vec3(0.04, 0.16, 0.32) * pow(align, 6.0) * (0.45 + 0.55 * uStorm);

        // Deterministic stratospheric starfield high above the horizon
        if (elev > 0.18) {
          vec3 grid = floor(d * 280.0);
          float n = hash3(grid);
          if (n > 0.9962) {
            float tw = 0.65 + 0.35 * sin(uTime * 1.4 + n * 100.0);
            float vis = smoothstep(0.18, 0.52, elev);
            col += vec3(0.75, 0.86, 1.0) * tw * vis * (n - 0.9962) * 260.0;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'SECTOR_TE_SKY_DOME';
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2. Distant Orbital Companion Limb on High Northern Horizon (Scale witness)
  const limbGeo = new THREE.SphereGeometry(2400, 48, 32);
  const limbMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.55, 0.65, -0.45).normalize() },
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
        float fres = pow(1.0 - max(0.0, dot(n, v)), 3.2);
        vec3 body = mix(vec3(0.015, 0.025, 0.05), vec3(0.09, 0.19, 0.34), ndl);
        vec3 rim = vec3(0.28, 0.64, 0.98) * fres * (0.28 + 0.72 * ndl);
        float alpha = smoothstep(0.0, 0.35, fres + ndl * 0.6) * 0.72;
        gl_FragColor = vec4(body + rim, alpha);
      }
    `,
  });
  const limbMesh = new THREE.Mesh(limbGeo, limbMat);
  limbMesh.position.set(-2800, 5600, -8200);
  limbMesh.name = 'SECTOR_TE_ORBITAL_LIMB';
  group.add(limbMesh);
  disposables.push(limbGeo, limbMat);

  // 3. Three-Layer Dynamic Cloud Architecture (780m, 1350m, 1920m) reacting to Vortenbray & StellarLightRig
  const cloudLayers: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; altitude: number; swirlDir: number }[] = [];
  const layerConfigs = [
    { alt: 780, radius: 6400, opacity: 0.78, tint: new THREE.Color(0x283e5e), swirl: 1.0 },
    { alt: 1350, radius: 6800, opacity: 0.74, tint: new THREE.Color(0x314a70), swirl: -1.25 },
    { alt: 1920, radius: 7200, opacity: 0.48, tint: new THREE.Color(0x1e3356), swirl: 0.85 },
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
      float funnel = exp(-r / 1100.0);
      // Inverted sky architecture: clouds physically fold and bow vertically around Vortenbray
      wp.y += sin(r * 0.008 - uTime * 1.3 * uSwirlDir) * 85.0 * funnel - funnel * 120.0 * uSwirlDir;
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

      // Swirl coordinates around Vortenbray's live XZ vortex center
      vec2 d = vWorldPos.xz - uVortexPos.xz;
      float r = length(d);
      float twist = exp(-r / 1200.0) * (1.8 + 1.4 * uStorm) * uSwirlDir;
      float cs = cos(twist);
      float sn = sin(twist);
      vec2 warped = mat2(cs, -sn, sn, cs) * d;

      float n1 = fbm(warped * 0.0014 + vec2(uTime * 0.025, -uTime * 0.018));
      float n2 = noise2(warped * 0.0042 - vec2(uTime * 0.04, uTime * 0.03));
      float density = smoothstep(0.32, 0.74, n1 * 0.72 + n2 * 0.28);

      // Carve storm-eye aperture near Vortenbray with luminous cyan spiral wall
      float eyeRing = exp(-pow((r - 360.0) / 210.0, 2.0));
      density = clamp(density + eyeRing * 0.35 * uStorm, 0.0, 1.0);

      vec3 nrm = vec3(0.0, 1.0, 0.0);
      vec3 dynLight = ssEmitterDiffuse(vWorldPos, nrm) + uSsFlash * 0.45 + ssWaveLight(vWorldPos) * 0.45;
      dynLight = dynLight / (vec3(1.0) + dynLight * 0.65);
      vec3 baseCol = uTint * (0.65 + 0.55 * n1) + vec3(0.18, 0.48, 0.78) * eyeRing * uStorm * 0.55;
      vec3 finalCol = baseCol + dynLight * (0.65 + density * 0.55);

      float alpha = density * edgeFade * uOpacity;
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

  // 4. Inverted Stratospheric Barometric Funnel Ribbons around Vortenbray (BEW_LMArena_049)
  const funnelGroup = new THREE.Group();
  funnelGroup.name = 'SECTOR_TE_INVERTED_FUNNEL';
  const funnelGeo = new THREE.CylinderGeometry(720, 160, 1250, 32, 16, true);
  const funnelMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStorm: { value: 0.75 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStorm;
      varying vec2 vUv;
      void main() {
        float bands = sin(vUv.x * 36.0 + vUv.y * 14.0 - uTime * 2.2) * 0.5 + 0.5;
        float bands2 = sin(vUv.x * 18.0 - vUv.y * 9.0 - uTime * 1.4) * 0.5 + 0.5;
        float vFade = sin(vUv.y * 3.14159);
        float a = pow(bands * 0.65 + bands2 * 0.35, 1.8) * vFade * (0.14 + 0.22 * uStorm);
        vec3 col = mix(vec3(0.16, 0.34, 0.58), vec3(0.45, 0.82, 1.0), bands2 * 0.6);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const funnelMesh = new THREE.Mesh(funnelGeo, funnelMat);
  funnelMesh.position.y = -180;
  funnelGroup.add(funnelMesh);
  group.add(funnelGroup);
  disposables.push(funnelGeo, funnelMat);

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
    opacity: 0.92,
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
    petals: THREE.Mesh[];
    vortexRing: THREE.Mesh;
    telegraphRing: THREE.Mesh;
    coreVoid: THREE.Mesh;
  }
  const blossomPool: BlossomVisual[] = [];
  const MAX_BLOSSOMS = 8;

  // Author one crisp origami wedge petal geometry shared by all blossoms
  const petalGeo = new THREE.BufferGeometry();
  const petalVerts = new Float32Array([
    0, 0, 0,
    -0.28, 0.55, 0.14,
    0, 1.0, -0.08,

    0, 0, 0,
    0, 1.0, -0.08,
    0.28, 0.55, 0.14,
  ]);
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalVerts, 3));
  petalGeo.computeVertexNormals();

  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xeaf4ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const vortexRingGeo = new THREE.TorusGeometry(1, 0.18, 12, 36);
  const vortexRingMat = new THREE.MeshBasicMaterial({
    color: 0x1e7aff,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const telegraphGeo = new THREE.RingGeometry(0.94, 1.0, 48);
  telegraphGeo.rotateX(-Math.PI / 2);
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: 0x7be4ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreVoidGeo = new THREE.IcosahedronGeometry(0.42, 0);
  const coreVoidMat = new THREE.MeshBasicMaterial({
    color: 0x040b1c,
    transparent: true,
    opacity: 0.9,
  });
  disposables.push(petalGeo, petalMat, vortexRingGeo, vortexRingMat, telegraphGeo, telegraphMat, coreVoidGeo, coreVoidMat);

  for (let i = 0; i < MAX_BLOSSOMS; i++) {
    const root = new THREE.Group();
    root.visible = false;
    const petals: THREE.Mesh[] = [];
    for (let p = 0; p < 12; p++) {
      const m = new THREE.Mesh(petalGeo, petalMat);
      const ang = (p / 12) * Math.PI * 2;
      m.rotation.z = ang;
      m.rotation.x = 0.28 * ((p % 2) * 2 - 1);
      root.add(m);
      petals.push(m);
    }
    const vortexRing = new THREE.Mesh(vortexRingGeo, vortexRingMat);
    const telegraphRing = new THREE.Mesh(telegraphGeo, telegraphMat);
    const coreVoid = new THREE.Mesh(coreVoidGeo, coreVoidMat);
    root.add(vortexRing, telegraphRing, coreVoid);
    group.add(root);
    blossomPool.push({ root, petals, vortexRing, telegraphRing, coreVoid });
  }

  // 7. Optional Tactical Pressure & Evacuation Corridor Overlay (toggled via P key / HUD)
  const overlayGroup = new THREE.Group();
  overlayGroup.visible = false;
  overlayGroup.name = 'SECTOR_TE_TACTICAL_OVERLAY';

  const ringMat = new THREE.LineBasicMaterial({ color: 0x69d2ff, transparent: true, opacity: 0.55 });
  const ringRadii = [450, 850, 1250];
  for (const r of ringRadii) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 64; s++) {
      const a = (s / 64) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.LineLoop(g, ringMat);
    overlayGroup.add(line);
    disposables.push(g);
  }

  // Evacuation corridor exit ring at 2,560m altitude
  const evacPts: THREE.Vector3[] = [];
  for (let s = 0; s <= 72; s++) {
    const a = (s / 72) * Math.PI * 2;
    evacPts.push(new THREE.Vector3(Math.cos(a) * 1450, 2560, Math.sin(a) * 1450));
  }
  const evacGeo = new THREE.BufferGeometry().setFromPoints(evacPts);
  const evacMat = new THREE.LineBasicMaterial({ color: 0x4dffb8, transparent: true, opacity: 0.72 });
  const evacLoop = new THREE.LineLoop(evacGeo, evacMat);
  group.add(evacLoop);
  group.add(overlayGroup);
  disposables.push(ringMat, evacGeo, evacMat);

  return {
    group,
    setPressureOverlayVisible(visible: boolean) {
      overlayGroup.visible = visible;
    },
    update(time, vortenbray, blossoms, cloudDetailScale) {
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

      funnelGroup.position.set(vPos.x, vPos.y, vPos.z);
      funnelMat.uniforms.uTime.value = time;
      funnelMat.uniforms.uStorm.value = vortenbray.pressureIntensity;
      overlayGroup.position.set(vPos.x, vPos.y - 220, vPos.z);

      // Update geometric lightning arcs (deterministic angular fractals anchored to Vortenbray)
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

        // Sharp geometric steps (orthogonal/45-degree facets rather than organic noise)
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

      // Submit Vortenbray + lightning light emitter to StellarLightRig
      if (vortenbray.semantic === 'action' || vortenbray.semantic === 'prepare') {
        lightRig.submitEmitter(
          vPos,
          0x69d2ff,
          vortenbray.semantic === 'action' ? 2.4 : 1.3,
          1900,
        );
      }

      // Update Vacuum Blossom pools
      for (let i = 0; i < MAX_BLOSSOMS; i++) {
        const vis = blossomPool[i];
        const b = blossoms[i];
        if (!b) {
          vis.root.visible = false;
          continue;
        }
        vis.root.visible = true;
        vis.root.position.set(b.position.x, b.position.y, b.position.z);
        vis.vortexRing.scale.setScalar(b.radius);
        vis.vortexRing.rotation.set(time * 0.9, time * 1.4, 0);
        vis.telegraphRing.scale.setScalar(b.maxRadius);

        const petalScale =
          b.phase === 'telegraph'
            ? b.radius * 0.45
            : b.phase === 'inversion'
              ? b.radius * 0.92
              : b.phase === 'collapse'
                ? b.radius * 0.35
                : 0.01;
        for (let p = 0; p < vis.petals.length; p++) {
          const pet = vis.petals[p];
          pet.scale.setScalar(Math.max(0.01, petalScale));
          pet.rotation.y = time * (b.phase === 'collapse' ? 4.2 : 1.1) + p * 0.52;
        }
        vis.coreVoid.scale.setScalar(Math.max(0.01, b.radius * (b.phase === 'collapse' ? 0.55 : 0.25)));
        vis.coreVoid.rotation.set(time * 1.7, time * 1.1, 0);

        // Emit cold cyan-blue atmospheric light pulse on collapse
        if (b.phase === 'inversion' || b.phase === 'collapse') {
          lightRig.submitEmitter(vis.root.position, 0x57bfff, b.phase === 'collapse' ? 2.8 : 1.4, 1200);
        }
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
