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

export function createSectorTeTerrainAndObservatory(
  lightRig: StellarLightRig,
): SectorTeTerrainHandle {
  const group = new THREE.Group();
  group.name = 'SECTOR_TE_TERRAIN_AND_OBSERVATORY';

  const disposables: { dispose(): void }[] = [];

  // 1. Monumental Alpine Terrain (7600m x 7600m, 128x128 resolution)
  const terrainSize = 7600;
  const segs = 128;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sectorTeTerrainHeight(x, z);
    pos.setY(i, y);

    // Compute approximate local slope for snow/basalt coloration
    const hx = sectorTeTerrainHeight(x + 18, z);
    const hz = sectorTeTerrainHeight(x, z + 18);
    const slope = Math.min(1, Math.hypot(hx - y, hz - y) / 22);
    const altFrac = THREE.MathUtils.clamp((y - 40) / 520, 0, 1);

    // Cold slate/basalt valley -> blue-grey alpine rock -> pale frost ridges
    const basalt = new THREE.Color(0x16202c);
    const alpine = new THREE.Color(0x283a4e);
    const frost = new THREE.Color(0x6f89a4);
    const c = basalt.clone().lerp(alpine, altFrac);
    const snowMask = THREE.MathUtils.smoothstep(altFrac * (1 - slope * 0.65), 0.36, 0.82);
    c.lerp(frost, snowMask * 0.78);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.08,
    envMapIntensity: 0.25,
  });
  lightRig.injectInto(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'SECTOR_TE_MOUNTAINS';
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // 2. Inhabited Valley & Ridge Settlements (Instanced architectural blocks + dynamic light windows)
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  const blockMat = new THREE.MeshStandardMaterial({
    color: 0x202b38,
    roughness: 0.65,
    metalness: 0.35,
  });
  lightRig.injectInto(blockMat);

  const winGeo = new THREE.BoxGeometry(1, 1, 1);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffc670 });

  interface CityCluster {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    baseLight: number;
  }
  const clusters: CityCluster[] = [];
  const cityHubs = [
    { x: -120, z: 420, count: 65, spread: 420 },
    { x: 260, z: 1120, count: 55, spread: 360 },
    { x: -420, z: 1050, count: 45, spread: 320 },
    { x: 90, z: -260, count: 50, spread: 380 },
    { x: -640, z: 240, count: 35, spread: 280 },
    { x: 640, z: 540, count: 35, spread: 280 },
  ];

  let seedIdx = 1;
  for (const hub of cityHubs) {
    for (let i = 0; i < hub.count; i++) {
      const a = hash01(seedIdx * 13 + 3) * Math.PI * 2;
      const r = Math.sqrt(hash01(seedIdx * 17 + 7)) * hub.spread;
      const x = hub.x + Math.cos(a) * r;
      const z = hub.z + Math.sin(a) * r;
      const y = sectorTeTerrainHeight(x, z);
      const w = 14 + hash01(seedIdx * 23 + 11) * 26;
      const d = 14 + hash01(seedIdx * 29 + 13) * 26;
      const h = 18 + hash01(seedIdx * 31 + 19) * 76 * (1 - r / (hub.spread * 1.35));
      clusters.push({ x, y, z, w, h, d, baseLight: 0.55 + hash01(seedIdx * 41) * 0.45 });
      seedIdx++;
    }
  }

  const cityBlocks = new THREE.InstancedMesh(blockGeo, blockMat, clusters.length);
  const cityLights = new THREE.InstancedMesh(winGeo, winMat, clusters.length);
  cityBlocks.name = 'SECTOR_TE_SETTLEMENT_STRUCTURES';
  cityLights.name = 'SECTOR_TE_SETTLEMENT_LIGHTS';

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    dummy.position.set(c.x, c.y + c.h * 0.5 - 3, c.z);
    dummy.scale.set(c.w, c.h, c.d);
    dummy.rotation.set(0, hash01(i * 53) * Math.PI * 0.5, 0);
    dummy.updateMatrix();
    cityBlocks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(c.x, c.y + c.h * 0.65, c.z);
    dummy.scale.set(c.w * 0.82, c.h * 0.52, c.d * 0.82);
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

  // 3. Elevated Starsilk Command & Observation Installation at OBSERVATORY_SITE (0, 355, 2120)
  const obsGroup = new THREE.Group();
  obsGroup.name = 'SECTOR_TE_COMMAND_OBSERVATORY';
  obsGroup.position.set(OBSERVATORY_SITE.x, OBSERVATORY_SITE.y, OBSERVATORY_SITE.z);

  const deckStoneMat = new THREE.MeshStandardMaterial({
    color: 0x26313e,
    roughness: 0.72,
    metalness: 0.42,
  });
  const trimSteelMat = new THREE.MeshStandardMaterial({
    color: 0x4b5c70,
    roughness: 0.4,
    metalness: 0.78,
  });
  const deckGlowMat = new THREE.MeshStandardMaterial({
    color: 0x4fb8ff,
    emissive: 0x38a2ff,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.5,
  });
  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xffc46b,
    emissive: 0xff9f38,
    emissiveIntensity: 1.3,
    roughness: 0.3,
  });
  lightRig.injectInto(deckStoneMat);
  lightRig.injectInto(trimSteelMat);

  // Foundation & stepped cantilevered observation terrace extending north (-Z) over the chasm
  const plinthGeo = new THREE.BoxGeometry(88, 22, 92);
  const plinth = new THREE.Mesh(plinthGeo, deckStoneMat);
  plinth.position.set(0, -10, 12);
  obsGroup.add(plinth);

  const deckGeo = new THREE.BoxGeometry(68, 4.5, 58);
  const deck = new THREE.Mesh(deckGeo, deckStoneMat);
  deck.position.set(0, 1.5, -14);
  obsGroup.add(deck);

  const apronGeo = new THREE.BoxGeometry(44, 3, 22);
  const apron = new THREE.Mesh(apronGeo, trimSteelMat);
  apron.position.set(0, 2.5, -48);
  obsGroup.add(apron);

  // North parapet stanchions & low railing framing the vista without blocking the sky
  const railGeo = new THREE.BoxGeometry(42, 0.35, 0.4);
  const rail = new THREE.Mesh(railGeo, trimSteelMat);
  rail.position.set(0, 6.2, -58.5);
  obsGroup.add(rail);

  const postGeo = new THREE.BoxGeometry(0.55, 2.4, 0.55);
  for (let i = -5; i <= 5; i++) {
    const post = new THREE.Mesh(postGeo, trimSteelMat);
    post.position.set(i * 4, 5.1, -58.5);
    obsGroup.add(post);
  }

  // Calibrated azimuth range pylons & illuminated holographic command lectern
  const pylonGeo = new THREE.BoxGeometry(2.8, 13, 3.6);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, trimSteelMat);
    pylon.position.set(side * 24, 9.5, -42);
    pylon.rotation.z = side * -0.08;
    obsGroup.add(pylon);

    const stripGeo = new THREE.BoxGeometry(0.45, 9.5, 0.5);
    const strip = new THREE.Mesh(stripGeo, deckGlowMat);
    strip.position.set(side * 22.8, 9.5, -40.5);
    obsGroup.add(strip);
    disposables.push(stripGeo);

    const lampGeo = new THREE.BoxGeometry(1.4, 0.6, 1.4);
    const lamp = new THREE.Mesh(lampGeo, amberLampMat);
    lamp.position.set(side * 12, 4.3, -54);
    obsGroup.add(lamp);
    disposables.push(lampGeo);
  }

  // Command plotting console on the terrace
  const consoleGeo = new THREE.BoxGeometry(6.5, 1.8, 2.8);
  const consoleMesh = new THREE.Mesh(consoleGeo, trimSteelMat);
  consoleMesh.position.set(-7.5, 4.8, -46);
  obsGroup.add(consoleMesh);
  const screenGeo = new THREE.BoxGeometry(5.6, 0.25, 2.1);
  const screenMesh = new THREE.Mesh(screenGeo, deckGlowMat);
  screenMesh.position.set(-7.5, 5.85, -46);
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
    deckGlowMat,
    amberLampMat,
    plinthGeo,
    deckGeo,
    apronGeo,
    railGeo,
    postGeo,
    pylonGeo,
    consoleGeo,
    screenGeo,
    domeBaseGeo,
    domeCapGeo,
    arraySpireGeo,
  );

  // 4. Persistent Thermal Impact Scars (pooled decals on terrain)
  const MAX_SCARS = 24;
  const scarGeo = new THREE.RingGeometry(12, 58, 24);
  scarGeo.rotateX(-Math.PI / 2);
  const scarMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xff5b1f) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vPos;
      void main() {
        float r = length(vPos) / 58.0;
        float glow = exp(-r * r * 4.0) * (0.65 + 0.35 * sin(uTime * 3.0 + r * 6.0));
        gl_FragColor = vec4(uColor * glow * 1.4, glow * 0.85);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  // Note: ignore STARSILK_LIGHTING_GLSL lint unused import if needed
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

      // Update settlement light dimming near impact craters and storm surges
      let changed = false;
      for (let i = 0; i < clusters.length; i++) {
        const c = clusters[i];
        let dim = 1.0 - stormSeverity * 0.18;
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
        dummy.position.set(s.position.x, s.position.y + 6, s.position.z);
        const sc = (s.radius / 58) * (0.7 + 0.3 * s.intensity);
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
