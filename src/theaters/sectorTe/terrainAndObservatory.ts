import * as THREE from 'three';
import { OBSERVATORY_SITE, sectorTeTerrainHeight } from '../../sim/environmentFieldCpu';
import type { ImpactScarState } from '../../sim/types';
import { STARSILK_LIGHTING_GLSL, type StellarLightRig } from '../../visual/lightRig';
import { hash01 } from '../../visual/fx';

export interface SectorTeTerrainHandle {
  group: THREE.Group;
  update(time: number, scars: readonly ImpactScarState[], stormSeverity: number): void;
  dispose(): void;
}

function createAlpineRockTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      // Smooth periodic alpine rock & granite roughness variation (0.76..0.98) — zero blocky grid artifacts
      const strata = Math.sin(ty * 6 + Math.sin(tx * 3) * 1.1) * 0.5 + 0.5;
      const crease = Math.cos(tx * 8 - ty * 5) * 0.5 + 0.5;
      const grain = hash01(x * 73856093 ^ y * 19349663) * 0.14;
      const rough = THREE.MathUtils.clamp(0.76 + (strata * 0.52 + crease * 0.34 + grain) * 0.22, 0.74, 0.98);
      const v = Math.round(rough * 255);
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.repeat.set(16, 16);
  tex.needsUpdate = true;
  return tex;
}

export function createSectorTeTerrainAndObservatory(
  lightRig: StellarLightRig,
): SectorTeTerrainHandle {
  const group = new THREE.Group();
  group.name = 'SECTOR_TE_TERRAIN_AND_OBSERVATORY';

  const disposables: { dispose(): void }[] = [];

  // 1. Monumental Craggy Alpine Terrain (7800m x 7800m, 144x144 resolution)
  const terrainSize = 7800;
  const segs = 144;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const basaltDark = new THREE.Color(0x101822);
  const cliffSlate = new THREE.Color(0x1d2b3b);
  const alpineRock = new THREE.Color(0x31465c);
  const glacialFrost = new THREE.Color(0x88a5c4);
  const workCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sectorTeTerrainHeight(x, z);
    pos.setY(i, y);

    const hx = sectorTeTerrainHeight(x + 20, z);
    const hz = sectorTeTerrainHeight(x, z + 20);
    const slope = Math.min(1, Math.hypot(hx - y, hz - y) / 20);
    const altFrac = THREE.MathUtils.clamp((y - 44) / 760, 0, 1);

    // Low basin basalt -> steep slate crags -> alpine peaks -> snow/frost on gentler high ledges
    workCol.copy(basaltDark).lerp(cliffSlate, THREE.MathUtils.smoothstep(altFrac, 0.04, 0.42));
    workCol.lerp(alpineRock, THREE.MathUtils.smoothstep(altFrac, 0.35, 0.78) * (1 - slope * 0.45));
    const snowMask =
      THREE.MathUtils.smoothstep(y, 280, 620) * (1 - THREE.MathUtils.smoothstep(slope, 0.38, 0.78));
    workCol.lerp(glacialFrost, snowMask * 0.85);

    // Deterministic strata micro-contrast baked into vertex colors
    const strataMod = 0.92 + 0.14 * Math.sin(y * 0.09 + x * 0.008);
    colors[i * 3] = Math.min(1, workCol.r * strataMod);
    colors[i * 3 + 1] = Math.min(1, workCol.g * strataMod);
    colors[i * 3 + 2] = Math.min(1, workCol.b * strataMod);
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const rockBumpTex = createAlpineRockTexture();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.08,
    roughnessMap: rockBumpTex,
    envMapIntensity: 0.24,
  });
  lightRig.injectInto(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'SECTOR_TE_MOUNTAINS';
  group.add(terrainMesh);
  disposables.push(terrainGeo, rockBumpTex, terrainMat);

  // 2. Slope-Filtered Rooted Valley & Plateau Settlements (Zero floating buildings)
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  const blockMat = new THREE.MeshStandardMaterial({
    color: 0x1c2633,
    roughness: 0.62,
    metalness: 0.42,
  });
  lightRig.injectInto(blockMat);

  const winGeo = new THREE.BoxGeometry(1, 1, 1);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffc670 });

  interface CityCluster {
    x: number;
    minCornerY: number;
    z: number;
    w: number;
    h: number;
    d: number;
    totalH: number;
    yaw: number;
    baseLight: number;
    hasSpire: boolean;
  }
  const clusters: CityCluster[] = [];
  const cityHubs = [
    { x: -110, z: 420, count: 90, spread: 420 },
    { x: 180, z: 860, count: 70, spread: 360 },
    { x: -240, z: 980, count: 60, spread: 320 },
    { x: 70, z: -220, count: 65, spread: 360 },
    { x: -180, z: 120, count: 50, spread: 300 },
    { x: 240, z: 480, count: 45, spread: 280 },
  ];

  let seedIdx = 1;
  for (const hub of cityHubs) {
    for (let i = 0; i < hub.count; i++) {
      const a = hash01(seedIdx * 13 + 3) * Math.PI * 2;
      const r = Math.sqrt(hash01(seedIdx * 17 + 7)) * hub.spread;
      const x = hub.x + Math.cos(a) * r;
      const z = hub.z + Math.sin(a) * r;
      seedIdx++;

      // Exclude buildings too close to Observatory promontory cliff
      if (z > 1520) continue;

      const hC = sectorTeTerrainHeight(x, z);
      const slope =
        Math.max(
          Math.abs(sectorTeTerrainHeight(x + 18, z) - hC),
          Math.abs(sectorTeTerrainHeight(x - 18, z) - hC),
          Math.abs(sectorTeTerrainHeight(x, z + 18) - hC),
          Math.abs(sectorTeTerrainHeight(x, z - 18) - hC),
        ) / 18;
      if (slope > 0.34) continue;

      const w = 14 + hash01(seedIdx * 23 + 11) * 24;
      const d = 14 + hash01(seedIdx * 29 + 13) * 24;
      const minCornerY = Math.min(
        hC,
        sectorTeTerrainHeight(x - w * 0.5, z - d * 0.5),
        sectorTeTerrainHeight(x + w * 0.5, z - d * 0.5),
        sectorTeTerrainHeight(x - w * 0.5, z + d * 0.5),
        sectorTeTerrainHeight(x + w * 0.5, z + d * 0.5),
      );
      const h = 20 + hash01(seedIdx * 31 + 19) * 82 * (1 - r / (hub.spread * 1.4));
      // Sink base 45m below minimum footprint corner so zero corners ever overhang or float
      const totalH = h + 45;

      clusters.push({
        x,
        minCornerY,
        z,
        w,
        h,
        d,
        totalH,
        yaw: hash01(seedIdx * 53) * Math.PI * 0.5,
        baseLight: 0.55 + hash01(seedIdx * 41) * 0.45,
        hasSpire: h > 52,
      });
    }
  }

  const spireCount = clusters.filter((c) => c.hasSpire).length;
  const cityBlocks = new THREE.InstancedMesh(blockGeo, blockMat, clusters.length + spireCount);
  const cityLights = new THREE.InstancedMesh(winGeo, winMat, clusters.length);
  cityBlocks.name = 'SECTOR_TE_SETTLEMENT_STRUCTURES';
  cityLights.name = 'SECTOR_TE_SETTLEMENT_LIGHTS';

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  let spireIdx = clusters.length;

  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const baseY = c.minCornerY - 45;

    dummy.position.set(c.x, baseY + c.totalH * 0.5, c.z);
    dummy.scale.set(c.w, c.totalH, c.d);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.updateMatrix();
    cityBlocks.setMatrixAt(i, dummy.matrix);

    if (c.hasSpire) {
      dummy.position.set(c.x, c.minCornerY + c.h + 9, c.z);
      dummy.scale.set(c.w * 0.58, 18, c.d * 0.58);
      dummy.rotation.set(0, c.yaw + 0.35, 0);
      dummy.updateMatrix();
      cityBlocks.setMatrixAt(spireIdx++, dummy.matrix);
    }

    // Window strip band inset near upper habitable tiers
    dummy.position.set(c.x, c.minCornerY + c.h * 0.56, c.z);
    dummy.scale.set(c.w * 1.02, c.h * 0.38, c.d * 0.72);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.updateMatrix();
    cityLights.setMatrixAt(i, dummy.matrix);
    cColor.setRGB(1.0 * c.baseLight, 0.72 * c.baseLight, 0.36 * c.baseLight);
    cityLights.setColorAt(i, cColor);
  }
  cityBlocks.instanceMatrix.needsUpdate = true;
  cityLights.instanceMatrix.needsUpdate = true;
  if (cityLights.instanceColor) cityLights.instanceColor.needsUpdate = true;

  group.add(cityBlocks, cityLights);
  disposables.push(blockGeo, blockMat, winGeo, winMat);

  // 2b. Two Evacuation Spaceport Launch Cradles in the Valley Basin with Ascent Corridor Shafts
  const portCoords = [
    { x: -90, z: 480 },
    { x: 160, z: 720 },
  ];
  const padGeo = new THREE.CylinderGeometry(52, 62, 24, 8);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x263445, roughness: 0.55, metalness: 0.65 });
  lightRig.injectInto(padMat);
  const gantryGeo = new THREE.BoxGeometry(5, 34, 9);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x52d4ff });
  const beaconGeo = new THREE.RingGeometry(24, 28, 8);
  beaconGeo.rotateX(-Math.PI / 2);

  const shaftGeo = new THREE.CylinderGeometry(24, 11, 520, 20, 1, true);
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vPosW);
        float radialFeather = pow(abs(dot(N, V)), 2.2);
        float pulse = fract(vUv.y * 4.0 - uTime * 0.45);
        float chev = smoothstep(0.0, 0.15, pulse) * (1.0 - smoothstep(0.15, 0.55, pulse));
        float vFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        float a = (0.025 + chev * 0.065) * vFade * radialFeather;
        if (a < 0.003) discard;
        vec3 col = mix(vec3(0.22, 0.72, 1.0), vec3(1.0, 0.74, 0.35), vUv.y * 0.3);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const spaceportGroup = new THREE.Group();
  spaceportGroup.name = 'SECTOR_TE_EVAC_SPACEPORTS';
  for (const pc of portCoords) {
    const py = sectorTeTerrainHeight(pc.x, pc.z);
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(pc.x, py - 4, pc.z);
    spaceportGroup.add(pad);

    const bRing = new THREE.Mesh(beaconGeo, beaconMat);
    bRing.position.set(pc.x, py + 8.3, pc.z);
    spaceportGroup.add(bRing);

    for (let g = 0; g < 4; g++) {
      const ang = (g / 4) * Math.PI * 2 + Math.PI * 0.25;
      const gantry = new THREE.Mesh(gantryGeo, padMat);
      gantry.position.set(pc.x + Math.cos(ang) * 44, py + 14, pc.z + Math.sin(ang) * 44);
      gantry.rotation.y = -ang;
      spaceportGroup.add(gantry);
    }

    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.position.set(pc.x, py + 265, pc.z);
    spaceportGroup.add(shaft);
  }
  group.add(spaceportGroup);
  disposables.push(padGeo, padMat, gantryGeo, beaconMat, beaconGeo, shaftGeo, shaftMat);

  // 3. Elevated Architectural Starsilk Command & Observation Bastion at OBSERVATORY_SITE (0, 355, 2120)
  const obsGroup = new THREE.Group();
  obsGroup.name = 'SECTOR_TE_COMMAND_OBSERVATORY';
  obsGroup.position.set(OBSERVATORY_SITE.x, OBSERVATORY_SITE.y, OBSERVATORY_SITE.z);

  const deckStoneMat = new THREE.MeshStandardMaterial({
    color: 0x202a36,
    roughness: 0.74,
    metalness: 0.38,
  });
  const trimSteelMat = new THREE.MeshStandardMaterial({
    color: 0x485b70,
    roughness: 0.38,
    metalness: 0.8,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x76b8dc,
    roughness: 0.1,
    metalness: 0.35,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const deckGlowMat = new THREE.MeshStandardMaterial({
    color: 0x4fb8ff,
    emissive: 0x38a2ff,
    emissiveIntensity: 1.1,
    roughness: 0.25,
    metalness: 0.5,
  });
  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xffc46b,
    emissive: 0xff9f38,
    emissiveIntensity: 0.38,
    roughness: 0.4,
  });
  lightRig.injectInto(deckStoneMat);
  lightRig.injectInto(trimSteelMat);

  // Deep cliffside plinth + cantilevered terraced deck extending over chasm (-Z)
  const plinthGeo = new THREE.BoxGeometry(92, 42, 94);
  const plinth = new THREE.Mesh(plinthGeo, deckStoneMat);
  plinth.position.set(0, -18, 14);
  obsGroup.add(plinth);

  const deckGeo = new THREE.BoxGeometry(72, 4.5, 60);
  const deck = new THREE.Mesh(deckGeo, deckStoneMat);
  deck.position.set(0, 1.5, -14);
  obsGroup.add(deck);

  // Angled cantilevered bastion apron + under-deck support ribs cleanly below deck floor
  const apronGeo = new THREE.BoxGeometry(48, 2.4, 24);
  const apron = new THREE.Mesh(apronGeo, trimSteelMat);
  apron.position.set(0, 2.0, -48);
  obsGroup.add(apron);

  const ribGeo = new THREE.BoxGeometry(1.4, 7.0, 20);
  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(ribGeo, deckStoneMat);
    rib.position.set(i * 6.5, -3.5, -47);
    rib.rotation.x = -0.22;
    obsGroup.add(rib);
  }

  // Low sleek basalt parapet + restrained glass balustrade keeping valley vista wide open
  const parapetGeo = new THREE.BoxGeometry(47, 0.9, 0.9);
  const parapet = new THREE.Mesh(parapetGeo, deckStoneMat);
  parapet.position.set(0, 3.65, -58.5);
  obsGroup.add(parapet);

  const stepGlowGeo = new THREE.BoxGeometry(38, 0.08, 0.14);
  const stepGlow = new THREE.Mesh(stepGlowGeo, amberLampMat);
  stepGlow.position.set(0, 3.3, -55.2);
  obsGroup.add(stepGlow);

  const glassGeo = new THREE.PlaneGeometry(45.5, 1.2);
  const windscreen = new THREE.Mesh(glassGeo, glassMat);
  windscreen.position.set(0, 4.7, -58.6);
  windscreen.rotation.x = -0.18;
  obsGroup.add(windscreen);

  const capRailGeo = new THREE.BoxGeometry(46.2, 0.12, 0.22);
  const capRail = new THREE.Mesh(capRailGeo, trimSteelMat);
  capRail.position.set(0, 5.3, -58.72);
  obsGroup.add(capRail);

  const mullionGeo = new THREE.BoxGeometry(0.18, 1.3, 0.24);
  for (let i = -5; i <= 5; i++) {
    const mullion = new THREE.Mesh(mullionGeo, trimSteelMat);
    mullion.position.set(i * 4.4, 4.7, -58.58);
    mullion.rotation.x = -0.18;
    obsGroup.add(mullion);
  }

  // Flanking angled optical lidar/rangefinder housings & observation wing ribs on far terrace edges
  const pylonGeo = new THREE.BoxGeometry(2.8, 12.5, 4.2);
  const headGeo = new THREE.CylinderGeometry(1.1, 1.5, 3.6, 8);
  headGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, trimSteelMat);
    pylon.position.set(side * 25.5, 8.8, -46);
    pylon.rotation.z = side * -0.12;
    obsGroup.add(pylon);

    const lidarHead = new THREE.Mesh(headGeo, trimSteelMat);
    lidarHead.position.set(side * 24.7, 13.4, -47.2);
    lidarHead.rotation.x = 0.28;
    lidarHead.rotation.y = side * -0.16;
    obsGroup.add(lidarHead);

    const stripGeo = new THREE.BoxGeometry(0.4, 8.8, 0.45);
    const strip = new THREE.Mesh(stripGeo, deckGlowMat);
    strip.position.set(side * 24.1, 8.8, -44.2);
    strip.rotation.z = side * -0.12;
    obsGroup.add(strip);
    disposables.push(stripGeo);
  }

  // Command plotting lectern on the left wing of the terrace
  const consoleGeo = new THREE.BoxGeometry(6.2, 1.6, 2.5);
  const consoleMesh = new THREE.Mesh(consoleGeo, trimSteelMat);
  consoleMesh.position.set(-8.5, 4.6, -47);
  obsGroup.add(consoleMesh);
  const screenGeo = new THREE.BoxGeometry(5.4, 0.22, 1.9);
  const screenMesh = new THREE.Mesh(screenGeo, deckGlowMat);
  screenMesh.position.set(-8.5, 5.55, -47);
  screenMesh.rotation.x = 0.22;
  obsGroup.add(screenMesh);

  // Rear Observatory Dome housing atmospheric telemetry array
  const domeBaseGeo = new THREE.CylinderGeometry(16, 19, 10, 16);
  const domeBase = new THREE.Mesh(domeBaseGeo, deckStoneMat);
  domeBase.position.set(16, 8, 16);
  obsGroup.add(domeBase);

  const domeCapGeo = new THREE.SphereGeometry(15.6, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const domeCap = new THREE.Mesh(domeCapGeo, trimSteelMat);
  domeCap.position.set(16, 12.5, 16);
  obsGroup.add(domeCap);

  const arraySpireGeo = new THREE.CylinderGeometry(0.35, 1.2, 22, 8);
  const arraySpire = new THREE.Mesh(arraySpireGeo, trimSteelMat);
  arraySpire.position.set(-22, 14, 14);
  obsGroup.add(arraySpire);

  group.add(obsGroup);
  disposables.push(
    deckStoneMat,
    trimSteelMat,
    glassMat,
    deckGlowMat,
    amberLampMat,
    plinthGeo,
    deckGeo,
    apronGeo,
    ribGeo,
    parapetGeo,
    stepGlowGeo,
    glassGeo,
    capRailGeo,
    mullionGeo,
    pylonGeo,
    headGeo,
    consoleGeo,
    screenGeo,
    domeBaseGeo,
    domeCapGeo,
    arraySpireGeo,
  );

  // 4. Persistent Charred Basalt & Glowing Magma-Vein Thermal Impact Scars
  const MAX_SCARS = 24;
  const scarGeo = new THREE.CircleGeometry(68, 28);
  scarGeo.rotateX(-Math.PI / 2);
  const scarMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xff621f) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vPos;
      void main() {
        float r = length(vPos) / 68.0;
        if (r > 1.0) discard;
        float ang = atan(vPos.y, vPos.x);
        float vein = pow(abs(sin(ang * 5.0 + r * 9.0) * cos(ang * 3.0 - r * 7.0)), 4.0);
        float emberCore = exp(-r * r * 6.5);
        float pulse = 0.72 + 0.28 * sin(uTime * 3.2 + r * 5.0);
        float scorchAlpha = (1.0 - smoothstep(0.45, 1.0, r)) * 0.86;
        vec3 col = mix(vec3(0.05, 0.05, 0.06), uColor * 1.85, clamp(emberCore * 0.9 + vein * (1.0 - r) * 0.85, 0.0, 1.0) * pulse);
        float a = max(scorchAlpha, (emberCore * 0.85 + vein * 0.5) * (1.0 - r));
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  void STARSILK_LIGHTING_GLSL;
  const scarInstances = new THREE.InstancedMesh(scarGeo, scarMat, MAX_SCARS);
  scarInstances.count = 0;
  scarInstances.frustumCulled = false;
  scarInstances.name = 'SECTOR_TE_IMPACT_SCARS';
  group.add(scarInstances);
  disposables.push(scarGeo, scarMat);

  return {
    group,
    update(time, scars, stormSeverity) {
      scarMat.uniforms.uTime.value = time;
      shaftMat.uniforms.uTime.value = time;

      // Update settlement light dimming near impact craters and storm surges
      let changed = false;
      for (let i = 0; i < clusters.length; i++) {
        const c = clusters[i];
        let dim = 1.0 - stormSeverity * 0.16;
        for (const scar of scars) {
          const d = Math.hypot(c.x - scar.position.x, c.z - scar.position.z);
          if (d < scar.radius * 3.2) {
            dim *= THREE.MathUtils.clamp(d / (scar.radius * 3.2), 0.12, 1.0);
          }
        }
        const flicker = 0.92 + 0.08 * Math.sin(time * 4.5 + i * 1.7);
        const lum = c.baseLight * dim * flicker;
        cColor.setRGB(1.0 * lum, 0.72 * lum, 0.36 * lum);
        cityLights.setColorAt(i, cColor);
        changed = true;
      }
      if (changed && cityLights.instanceColor) {
        cityLights.instanceColor.needsUpdate = true;
      }

      const nScars = Math.min(MAX_SCARS, scars.length);
      scarInstances.count = nScars;
      for (let i = 0; i < nScars; i++) {
        const s = scars[i];
        dummy.position.set(s.position.x, s.position.y + 5, s.position.z);
        const sc = (s.radius / 68) * (0.7 + 0.3 * s.intensity);
        dummy.scale.set(sc, 1, sc);
        dummy.rotation.set(0, s.id * 0.7, 0);
        dummy.updateMatrix();
        scarInstances.setMatrixAt(i, dummy.matrix);
      }
      scarInstances.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
