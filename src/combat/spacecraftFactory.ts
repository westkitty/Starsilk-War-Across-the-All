import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  ChunkPartKind,
  DebrisChunkState,
  SimulationState,
  VesselState,
} from '../sim/types';
import type { StellarLightRig } from '../visual/lightRig';
import { hash01 } from '../visual/fx';

function prepareForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function addMergedPart(parts: THREE.BufferGeometry[], geo: THREE.BufferGeometry): void {
  parts.push(prepareForMerge(geo));
  geo.dispose();
}

function buildInterceptorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Sleek swept needle fuselage + ventral keel
  const body = new THREE.ConeGeometry(1.45, 13.5, 4);
  body.rotateX(Math.PI / 2);
  body.scale(1.45, 0.36, 1.0);
  addMergedPart(parts, body);

  const keel = new THREE.BoxGeometry(0.65, 0.9, 7.2);
  keel.translate(0, -0.35, -1.0);
  addMergedPart(parts, keel);

  // Forward canards & swept rear delta wings + twin engine pods
  for (const side of [-1, 1]) {
    const canard = new THREE.BoxGeometry(2.1, 0.14, 1.8);
    canard.translate(side * 1.3, 0.05, 2.2);
    canard.rotateY(side * 0.32);
    addMergedPart(parts, canard);

    const wing = new THREE.BoxGeometry(3.8, 0.18, 4.4);
    wing.translate(side * 2.4, -0.06, -2.1);
    wing.rotateY(side * -0.36);
    addMergedPart(parts, wing);

    const pod = new THREE.CylinderGeometry(0.45, 0.55, 3.6, 6);
    pod.rotateX(Math.PI / 2);
    pod.translate(side * 1.15, 0.1, -3.4);
    addMergedPart(parts, pod);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildLineFrigateGeometry(): THREE.BufferGeometry {
  // Derived from donor adm_aegis_frigate: faceted spear hull + dorsal ridge + twin rail lances
  const parts: THREE.BufferGeometry[] = [];
  const hull = new THREE.ConeGeometry(4.2, 28, 4);
  hull.rotateX(Math.PI / 2);
  hull.scale(1.22, 0.52, 1.0);
  addMergedPart(parts, hull);

  const spine = new THREE.BoxGeometry(3.8, 2.6, 15.5);
  spine.translate(0, 0.85, -3.5);
  addMergedPart(parts, spine);

  const dorsalBridge = new THREE.BoxGeometry(2.4, 2.4, 6.2);
  dorsalBridge.translate(0, 2.8, -5.0);
  addMergedPart(parts, dorsalBridge);

  for (const side of [-1, 1]) {
    const lance = new THREE.BoxGeometry(1.0, 1.25, 19.5);
    lance.translate(side * 5.0, 0.25, 3.8);
    addMergedPart(parts, lance);

    const fin = new THREE.BoxGeometry(2.8, 0.45, 6.0);
    fin.translate(side * 4.4, -0.35, -7.2);
    fin.rotateZ(side * -0.22);
    addMergedPart(parts, fin);

    const engine = new THREE.CylinderGeometry(1.05, 1.25, 5.6, 8);
    engine.rotateX(Math.PI / 2);
    engine.translate(side * 2.8, 0.1, -11.8);
    addMergedPart(parts, engine);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildEvacLinerGeometry(): THREE.BufferGeometry {
  // Derived from donor civ_evac_liner: spine + dual centrifuge habitat rings + radiators
  const parts: THREE.BufferGeometry[] = [];
  const spine = new THREE.CylinderGeometry(3.4, 4.2, 38, 10);
  spine.rotateX(Math.PI / 2);
  addMergedPart(parts, spine);

  const ringA = new THREE.TorusGeometry(8.2, 1.35, 8, 20);
  ringA.translate(0, 0, 7.5);
  addMergedPart(parts, ringA);

  const ringB = new THREE.TorusGeometry(6.8, 1.15, 8, 20);
  ringB.translate(0, 0, -5.5);
  addMergedPart(parts, ringB);

  for (const side of [-1, 1]) {
    const rad = new THREE.BoxGeometry(12.5, 0.55, 7.5);
    rad.translate(side * 8.5, 0, -12.5);
    addMergedPart(parts, rad);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildFreighterGeometry(): THREE.BufferGeometry {
  // Derived from donor civ_bulk_freighter: truss + 6 cargo pods + dorsal bridge
  const parts: THREE.BufferGeometry[] = [];
  const truss = new THREE.BoxGeometry(3.8, 3.2, 34);
  addMergedPart(parts, truss);

  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const pod = new THREE.BoxGeometry(5.2, 4.8, 7.4);
      pod.translate(side * 5.0, 0, 9.0 - i * 8.6);
      addMergedPart(parts, pod);
    }
  }
  const bridge = new THREE.BoxGeometry(6.0, 4.2, 5.4);
  bridge.translate(0, 3.4, 15.2);
  addMergedPart(parts, bridge);

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildBastionPlatformGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.OctahedronGeometry(14, 0);
  addMergedPart(parts, core);
  const ring = new THREE.TorusGeometry(26, 2.2, 6, 18);
  ring.rotateX(Math.PI / 2);
  addMergedPart(parts, ring);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const pylon = new THREE.BoxGeometry(3.6, 22, 3.6);
    pylon.translate(Math.cos(a) * 26, 0, Math.sin(a) * 26);
    addMergedPart(parts, pylon);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildDrakkenNodeGeometry(): THREE.BufferGeometry {
  // Sharp mineral-crystalline Drakken weather relay / triad spire
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.OctahedronGeometry(9.0, 0);
  core.scale(0.75, 2.2, 0.75);
  addMergedPart(parts, core);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const blade = new THREE.ConeGeometry(2.6, 26, 4);
    blade.translate(Math.cos(a) * 10.5, 3, Math.sin(a) * 10.5);
    addMergedPart(parts, blade);

    const strut = new THREE.BoxGeometry(10.5, 1.4, 2.0);
    strut.translate(Math.cos(a) * 5.2, -2, Math.sin(a) * 5.2);
    strut.rotateY(-a);
    addMergedPart(parts, strut);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function createChunkSectionGeometry(partKind: ChunkPartKind): THREE.BufferGeometry {
  // Monumental naval-architectural merged assemblies (~1.4x baseline)
  const parts: THREE.BufferGeometry[] = [];
  switch (partKind) {
    case 'prow': {
      const nose = new THREE.ConeGeometry(15.5, 36, 4);
      nose.rotateX(Math.PI / 2);
      nose.scale(1.18, 0.62, 1.0);
      addMergedPart(parts, nose);

      const keel = new THREE.BoxGeometry(4.4, 7.5, 26);
      keel.translate(0, -4.5, -2.5);
      addMergedPart(parts, keel);

      const dorsalSensor = new THREE.BoxGeometry(6.5, 4.2, 14);
      dorsalSensor.translate(0, 4.8, -5.5);
      addMergedPart(parts, dorsalSensor);

      for (const side of [-1, 1]) {
        const trough = new THREE.BoxGeometry(2.6, 3.2, 24);
        trough.translate(side * 9.5, 0.8, 1.5);
        addMergedPart(parts, trough);
      }
      break;
    }
    case 'spine_fore': {
      const hull = new THREE.BoxGeometry(21, 14.5, 34);
      addMergedPart(parts, hull);

      const dorsalArmor = new THREE.BoxGeometry(15.5, 4.5, 28);
      dorsalArmor.translate(0, 8.2, 0);
      addMergedPart(parts, dorsalArmor);

      const ventralBelly = new THREE.BoxGeometry(14, 3.8, 26);
      ventralBelly.translate(0, -7.8, 0);
      addMergedPart(parts, ventralBelly);

      for (const side of [-1, 1]) {
        const casemate = new THREE.BoxGeometry(4.2, 7.5, 20);
        casemate.translate(side * 11.8, -0.5, 0);
        addMergedPart(parts, casemate);
      }
      for (const tz of [8.5, -6.5]) {
        const turret = new THREE.CylinderGeometry(3.2, 4.2, 3.5, 6);
        turret.translate(0, 11.5, tz);
        addMergedPart(parts, turret);

        const barrel = new THREE.BoxGeometry(1.1, 1.1, 12);
        barrel.translate(0, 12.2, tz + 5.5);
        addMergedPart(parts, barrel);
      }
      break;
    }
    case 'spine_aft': {
      const hull = new THREE.BoxGeometry(22.5, 15.5, 36);
      addMergedPart(parts, hull);

      const reactorHood = new THREE.BoxGeometry(14, 5.5, 22);
      reactorHood.translate(0, 8.8, -3);
      addMergedPart(parts, reactorHood);

      const cowling = new THREE.CylinderGeometry(6.8, 8.5, 12, 8);
      cowling.rotateX(Math.PI / 2);
      cowling.translate(0, 0, -20);
      addMergedPart(parts, cowling);

      for (const side of [-1, 1]) {
        const radFin = new THREE.BoxGeometry(9.5, 1.2, 22);
        radFin.translate(side * 13.5, 4.2, -4);
        radFin.rotateZ(side * 0.28);
        addMergedPart(parts, radFin);
      }
      break;
    }
    case 'port_wing':
    case 'starboard_wing': {
      const sign = partKind === 'port_wing' ? -1 : 1;
      const wingDeck = new THREE.BoxGeometry(28, 5.2, 32);
      addMergedPart(parts, wingDeck);

      const armorPlate = new THREE.BoxGeometry(20, 3.0, 22);
      armorPlate.translate(-sign * 2.0, 3.4, 2.0);
      addMergedPart(parts, armorPlate);

      const stabilizer = new THREE.BoxGeometry(2.2, 16, 18);
      stabilizer.translate(sign * 13.2, 4.5, -5.0);
      stabilizer.rotateZ(sign * -0.18);
      addMergedPart(parts, stabilizer);

      for (const nOff of [-5.5, 5.5]) {
        const nacelle = new THREE.CylinderGeometry(3.4, 4.4, 24, 8);
        nacelle.rotateX(Math.PI / 2);
        nacelle.translate(nOff, -1.2, -6.5);
        addMergedPart(parts, nacelle);
      }
      break;
    }
    case 'citadel': {
      const tower = new THREE.BoxGeometry(13.5, 19.5, 21);
      addMergedPart(parts, tower);

      const bridgeWings = new THREE.BoxGeometry(26, 4.4, 9.5);
      bridgeWings.translate(0, 6.2, 3.5);
      addMergedPart(parts, bridgeWings);

      const mast = new THREE.CylinderGeometry(0.9, 2.4, 15, 6);
      mast.translate(0, 16.5, -2.5);
      addMergedPart(parts, mast);
      break;
    }
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

interface CapitalShipRig {
  vesselId: number;
  root: THREE.Group;
  ownedResources: { dispose(): void }[];
  prow: THREE.Mesh;
  spineFore: THREE.Mesh;
  spineAft: THREE.Mesh;
  portWing: THREE.Group;
  starboardWing: THREE.Group;
  citadel: THREE.Mesh;
  portGlow: THREE.Mesh;
  starboardGlow: THREE.Mesh;
  seamGlow: THREE.Mesh;
  seamMat: THREE.MeshBasicMaterial;
  armorMat: THREE.MeshStandardMaterial;
  portMat: THREE.MeshBasicMaterial;
  stbdMat: THREE.MeshBasicMaterial;
}

interface ActiveDebrisVisual {
  chunkId: number;
  group: THREE.Group;
  hullMesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  coreRib: THREE.Mesh | null;
  coreMat: THREE.MeshBasicMaterial | null;
}

export interface FleetVisualEngine {
  group: THREE.Group;
  update(state: SimulationState, alpha: number, cameraPos?: THREE.Vector3): void;
  clearDebris(): void;
  dispose(): void;
}

export function createFleetVisualEngine(lightRig: StellarLightRig): FleetVisualEngine {
  const group = new THREE.Group();
  group.name = 'FLEET_AND_DESTRUCTION_VISUALS';
  const disposables: { dispose(): void }[] = [];

  // Shared materials for instanced craft
  const admHullMat = new THREE.MeshStandardMaterial({
    color: 0x3b485b,
    roughness: 0.36,
    metalness: 0.84,
  });
  const civLinerMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd8,
    roughness: 0.42,
    metalness: 0.55,
  });
  const civFreightMat = new THREE.MeshStandardMaterial({
    color: 0x8f6b56,
    roughness: 0.58,
    metalness: 0.52,
  });
  const drakkenNodeMat = new THREE.MeshStandardMaterial({
    color: 0x223344,
    emissive: 0x38b6ff,
    emissiveIntensity: 0.85,
    roughness: 0.32,
    metalness: 0.58,
  });
  lightRig.injectInto(admHullMat);
  lightRig.injectInto(civLinerMat);
  lightRig.injectInto(civFreightMat);
  lightRig.injectInto(drakkenNodeMat);
  disposables.push(admHullMat, civLinerMat, civFreightMat, drakkenNodeMat);

  const intGeo = buildInterceptorGeometry();
  const lineGeo = buildLineFrigateGeometry();
  const linerGeo = buildEvacLinerGeometry();
  const freightGeo = buildFreighterGeometry();
  const platGeo = buildBastionPlatformGeometry();
  const drkGeo = buildDrakkenNodeGeometry();
  disposables.push(intGeo, lineGeo, linerGeo, freightGeo, platGeo, drkGeo);

  const intInst = new THREE.InstancedMesh(intGeo, admHullMat, 220);
  const lineInst = new THREE.InstancedMesh(lineGeo, admHullMat, 140);
  const linerInst = new THREE.InstancedMesh(linerGeo, civLinerMat, 32);
  const freightInst = new THREE.InstancedMesh(freightGeo, civFreightMat, 32);
  const platInst = new THREE.InstancedMesh(platGeo, admHullMat, 16);
  const drkInst = new THREE.InstancedMesh(drkGeo, drakkenNodeMat, 64);

  for (const m of [intInst, lineInst, linerInst, freightInst, platInst, drkInst]) {
    m.frustumCulled = false;
    m.count = 0;
    group.add(m);
  }
  intInst.name = 'FLEET_INST_INTERCEPTORS';
  lineInst.name = 'FLEET_INST_LINE_FRIGATES';
  linerInst.name = 'FLEET_INST_EVAC_LINERS';
  freightInst.name = 'FLEET_INST_FREIGHTERS';
  platInst.name = 'FLEET_INST_DEFENSE_PLATFORMS';
  drkInst.name = 'FLEET_INST_DRAKKEN_NODES';

  // Slim restrained Selection Halos
  const selRingGeo = new THREE.RingGeometry(0.92, 1.0, 32);
  selRingGeo.rotateX(-Math.PI / 2);
  const selRingMat = new THREE.MeshBasicMaterial({
    color: 0x62d9ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const selInst = new THREE.InstancedMesh(selRingGeo, selRingMat, 360);
  selInst.count = 0;
  selInst.frustumCulled = false;
  selInst.name = 'FLEET_SELECTION_RINGS';
  group.add(selInst);
  disposables.push(selRingGeo, selRingMat);

  // Soft Core-to-Edge Combat Beam Streaks
  const boltGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.0, 6);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float endFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
        gl_FragColor = vec4(vColor * (0.7 + 0.5 * endFade), endFade * 0.92);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const boltInst = new THREE.InstancedMesh(boltGeo, boltMat, 96);
  boltInst.count = 0;
  boltInst.frustumCulled = false;
  boltInst.name = 'FLEET_COMBAT_BEAMS';
  group.add(boltInst);
  disposables.push(boltGeo, boltMat);

  // Soft Ion Thruster Exhaust Plumes (for living ships ONLY)
  const plumeGeo = new THREE.ConeGeometry(1.0, 4.5, 8, 1, true);
  plumeGeo.rotateX(-Math.PI / 2);
  plumeGeo.translate(0, 0, -2.25);
  const plumeMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = vec3(0.4, 0.8, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        // vUv.y runs 0 (tip/tail) -> 1 (base nozzle)
        float longFade = smoothstep(0.0, 0.85, vUv.y);
        float core = pow(longFade, 1.7);
        float a = core * 0.72;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor * (0.65 + core * 0.85), a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plumeInst = new THREE.InstancedMesh(plumeGeo, plumeMat, 420);
  plumeInst.count = 0;
  plumeInst.frustumCulled = false;
  plumeInst.name = 'FLEET_ION_THRUSTERS';
  group.add(plumeInst);
  disposables.push(plumeGeo, plumeMat);

  // Atmospheric Re-entry Bow-Shock Plasma Shells (wispy translucent plasma wake ahead of dark falling warship steel)
  const reentryGeo = new THREE.SphereGeometry(1.0, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  reentryGeo.rotateX(Math.PI / 2); // Nose aimed along +Z velocity direction
  reentryGeo.scale(1.15, 0.95, 1.45);
  const reentryMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vNormalV;
      varying vec3 vColor;
      void main() {
        vLocalDir = normalize(position);
        vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vColor = vec3(1.0, 0.45, 0.14);
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vLocalDir;
      varying vec3 vNormalV;
      varying vec3 vColor;
      void main() {
        float bow = clamp(vLocalDir.z, 0.0, 1.0);
        float rim = pow(1.0 - abs(vNormalV.z), 1.35);
        float streak = 0.65 + 0.35 * sin(atan(vLocalDir.y, vLocalDir.x) * 8.0 - uTime * 16.0 + vLocalDir.z * 9.0);
        float shellMask = pow(bow, 1.8) * (1.0 - pow(bow, 3.8));
        float alpha = shellMask * rim * streak * 0.34;
        if (alpha < 0.01) discard;
        vec3 col = mix(vColor, vec3(1.0, 0.88, 0.62), pow(bow, 2.0) * 0.65);
        gl_FragColor = vec4(col * 1.2, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const reentryInst = new THREE.InstancedMesh(reentryGeo, reentryMat, 48);
  reentryInst.count = 0;
  reentryInst.frustumCulled = false;
  reentryInst.name = 'REENTRY_BOW_SHOCK_SHELLS';
  group.add(reentryInst);
  disposables.push(reentryGeo, reentryMat);

  // Billowing Atmospheric Smoke Trail Puffs (billboard quads)
  const smokeGeo = new THREE.PlaneGeometry(2, 2);
  const smokeMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vCorner;
      varying vec3 vTint;
      void main() {
        vCorner = position.xy;
        vTint = vec3(0.14, 0.14, 0.16);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vCorner;
      varying vec3 vTint;
      void main() {
        float d = length(vCorner);
        if (d > 1.0) discard;
        float puff = pow(1.0 - d, 1.85);
        float a = puff * 0.42;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vTint, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, 320);
  smokeInst.count = 0;
  smokeInst.frustumCulled = false;
  smokeInst.name = 'DEBRIS_ATMOSPHERIC_SMOKE';
  group.add(smokeInst);
  disposables.push(smokeGeo, smokeMat);

  // Incandescent Shedding Spark Streaks
  const sparkGeo = new THREE.BoxGeometry(0.42, 0.42, 3.8);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffb858,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, 180);
  sparkInst.count = 0;
  sparkInst.frustumCulled = false;
  sparkInst.name = 'DEBRIS_INCANDESCENT_SPARKS';
  group.add(sparkInst);
  disposables.push(sparkGeo, sparkMat);

  // Modular 6-section Capital Cruisers
  const capRigs = new Map<number, CapitalShipRig>();
  const chunkGeos: Record<ChunkPartKind, THREE.BufferGeometry> = {
    prow: createChunkSectionGeometry('prow'),
    spine_fore: createChunkSectionGeometry('spine_fore'),
    spine_aft: createChunkSectionGeometry('spine_aft'),
    port_wing: createChunkSectionGeometry('port_wing'),
    starboard_wing: createChunkSectionGeometry('starboard_wing'),
    citadel: createChunkSectionGeometry('citadel'),
  };
  const moltenRibGeo = new THREE.OctahedronGeometry(6.8, 0);
  moltenRibGeo.scale(1.15, 0.72, 1.45);
  Object.values(chunkGeos).forEach((g) => disposables.push(g));
  disposables.push(moltenRibGeo);

  const activeDebris = new Map<number, ActiveDebrisVisual>();

  function createCapitalRig(vessel: VesselState): CapitalShipRig {
    const root = new THREE.Group();
    root.name = `CAPITAL_RIG_${vessel.id}`;

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x2c3648,
      roughness: 0.36,
      metalness: 0.86,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x8799ae,
      roughness: 0.42,
      metalness: 0.78,
    });
    const deckStripMat = new THREE.MeshBasicMaterial({ color: 0xaadfff });
    const portMat = new THREE.MeshBasicMaterial({ color: 0x56bfff });
    const stbdMat = new THREE.MeshBasicMaterial({ color: 0x56bfff });
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0xff7b29,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
    });
    lightRig.injectInto(armorMat);
    lightRig.injectInto(trimMat);

    const prow = new THREE.Mesh(chunkGeos.prow, trimMat);
    prow.position.set(0, 0, 46);
    const spineFore = new THREE.Mesh(chunkGeos.spine_fore, armorMat);
    spineFore.position.set(0, 0, 14);
    const spineAft = new THREE.Mesh(chunkGeos.spine_aft, armorMat);
    spineAft.position.set(0, 0, -23);
    const citadel = new THREE.Mesh(chunkGeos.citadel, trimMat);
    citadel.position.set(0, 14, -5);

    // Subtle bridge & lateral observation strips
    const deckStripGeo = new THREE.BoxGeometry(11.5, 1.1, 2.6);
    const bridgeStrip = new THREE.Mesh(deckStripGeo, deckStripMat);
    bridgeStrip.position.set(0, 20.5, 2.5);

    // Fracture rupture seam glowing collar between fore and aft hull
    const seamGeo = new THREE.BoxGeometry(23.5, 17.5, 3.2);
    const seamGlow = new THREE.Mesh(seamGeo, seamMat);
    seamGlow.position.set(0, 0, -4.0);

    const portWing = new THREE.Group();
    portWing.position.set(-25, 0, -12);
    const portHull = new THREE.Mesh(chunkGeos.port_wing, armorMat);
    const engineGeo = new THREE.CylinderGeometry(3.8, 4.8, 16, 10);
    engineGeo.rotateX(Math.PI / 2);
    const portGlow = new THREE.Mesh(engineGeo, portMat);
    portGlow.position.set(0, 0, -22);
    portWing.add(portHull, portGlow);

    const starboardWing = new THREE.Group();
    starboardWing.position.set(25, 0, -12);
    const stbdHull = new THREE.Mesh(chunkGeos.starboard_wing, armorMat);
    const starboardGlow = new THREE.Mesh(engineGeo, stbdMat);
    starboardGlow.position.set(0, 0, -22);
    starboardWing.add(stbdHull, starboardGlow);

    root.add(prow, spineFore, spineAft, citadel, bridgeStrip, seamGlow, portWing, starboardWing);
    group.add(root);

    return {
      ownedResources: [armorMat, trimMat, deckStripMat, portMat, stbdMat, seamMat, deckStripGeo, seamGeo, engineGeo],
      vesselId: vessel.id,
      root,
      prow,
      spineFore,
      spineAft,
      portWing,
      starboardWing,
      citadel,
      portGlow,
      starboardGlow,
      seamGlow,
      seamMat,
      armorMat,
      portMat,
      stbdMat,
    };
  }

  const dummy = new THREE.Object3D();
  const interpPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const boltFrom = new THREE.Vector3();
  const boltTo = new THREE.Vector3();
  const boltMid = new THREE.Vector3();
  const boltColor = new THREE.Color();
  const plumeDir = new THREE.Vector3();
  const plumePos = new THREE.Vector3();
  const plumeLook = new THREE.Vector3();
  const smokeColor = new THREE.Color();
  const chunkVel = new THREE.Vector3();
  const chunkVelDir = new THREE.Vector3();
  const puffPos = new THREE.Vector3();
  const defaultCam = new THREE.Vector3(0, 1200, 2200);

  let activeWorld: SimulationState | null = null;

  function clearActors(): void {
    for (const rig of capRigs.values()) {
      rig.root.removeFromParent();
      rig.ownedResources.forEach(resource => resource.dispose());
    }
    capRigs.clear();
    for (const vis of activeDebris.values()) {
      vis.group.removeFromParent();
      vis.material.dispose();
      vis.coreMat?.dispose();
    }
    activeDebris.clear();
  }

  return {
    group,
    update(state, alpha, cameraPos) {
      if (state !== activeWorld) {
        clearActors();
        activeWorld = state;
      }
      const camPos = cameraPos ?? defaultCam;
      reentryMat.uniforms.uTime.value = state.simTime;

      let nInt = 0;
      let nLine = 0;
      let nLiner = 0;
      let nFreight = 0;
      let nPlat = 0;
      let nDrk = 0;
      let nSel = 0;
      let nPlume = 0;
      let nReentry = 0;
      let nSmoke = 0;
      let nSpark = 0;
      let nDebrisLights = 0;

      for (let i = 0; i < state.vessels.length; i++) {
        const v = state.vessels[i];
        if (!v.alive || v.evacuated) {
          if (v.vesselClass === 'capital') {
            const rig = capRigs.get(v.id);
            if (rig) rig.root.visible = false;
          }
          continue;
        }

        interpPos.set(
          v.prevPosition.x + (v.position.x - v.prevPosition.x) * alpha,
          v.prevPosition.y + (v.position.y - v.prevPosition.y) * alpha,
          v.prevPosition.z + (v.position.z - v.prevPosition.z) * alpha,
        );

        dummy.position.copy(interpPos);
        lookTarget.set(
          interpPos.x + v.heading.x,
          interpPos.y + v.heading.y,
          interpPos.z + v.heading.z,
        );
        dummy.up.copy(upVec);
        dummy.lookAt(lookTarget);
        dummy.rotateZ(v.roll);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();

        if (state.selectedIds.has(v.id) && nSel < 360) {
          const ringScale = v.radius * 1.28;
          const rMat = new THREE.Matrix4().compose(
            interpPos,
            new THREE.Quaternion(),
            new THREE.Vector3(ringScale, 1, ringScale),
          );
          selInst.setMatrixAt(nSel++, rMat);
        }

        if (nPlume < 420 && v.vesselClass !== 'defense_platform' && v.vesselClass !== 'drakken_skirmisher') {
          const pScale =
            v.vesselClass === 'capital'
              ? 4.8
              : v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter'
                ? 2.8
                : v.vesselClass === 'line'
                  ? 2.1
                  : 0.95;
          const pBack = v.vesselClass === 'capital' ? -38 : v.vesselClass === 'evac_liner' ? -19 : -7.5;
          plumeDir.set(v.heading.x, v.heading.y, v.heading.z).normalize();
          plumePos.copy(interpPos).addScaledVector(plumeDir, pBack);
          plumeLook.copy(plumePos).add(plumeDir);
          dummy.position.copy(plumePos);
          dummy.up.copy(upVec);
          dummy.lookAt(plumeLook);
          dummy.scale.set(pScale, pScale, pScale * 2.2);
          dummy.updateMatrix();
          plumeInst.setMatrixAt(nPlume, dummy.matrix);
          boltColor.setHex(
            v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter' ? 0x6ce0ff : 0x4ba8ff,
          );
          plumeInst.setColorAt(nPlume, boltColor);
          nPlume++;

          dummy.position.copy(interpPos);
          dummy.up.copy(upVec);
          dummy.lookAt(lookTarget);
          dummy.rotateZ(v.roll);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
        }

        switch (v.vesselClass) {
          case 'interceptor':
            if (nInt < 220) intInst.setMatrixAt(nInt++, dummy.matrix);
            break;
          case 'line':
            if (nLine < 140) lineInst.setMatrixAt(nLine++, dummy.matrix);
            break;
          case 'evac_liner':
            if (nLiner < 32) linerInst.setMatrixAt(nLiner++, dummy.matrix);
            break;
          case 'freighter':
            if (nFreight < 32) freightInst.setMatrixAt(nFreight++, dummy.matrix);
            break;
          case 'defense_platform':
            if (v.faction !== 'drakken' && nPlat < 16) platInst.setMatrixAt(nPlat++, dummy.matrix);
            break;
          case 'drakken_skirmisher':
            if (nDrk < 64) drkInst.setMatrixAt(nDrk++, dummy.matrix);
            break;
          case 'capital': {
            let rig = capRigs.get(v.id);
            if (!rig) {
              rig = createCapitalRig(v);
              capRigs.set(v.id, rig);
            }
            rig.root.visible = true;
            rig.root.position.copy(interpPos);
            rig.root.lookAt(lookTarget);
            rig.root.rotateZ(v.roll);

            const comp = v.components;
            if (comp) {
              rig.portMat.color.setHex(comp.port_engine.destroyed ? 0x221818 : 0x56bfff);
              rig.stbdMat.color.setHex(comp.starboard_engine.destroyed ? 0x221818 : 0x56bfff);
              rig.citadel.visible = !comp.sensors.destroyed || Math.sin(state.simTime * 15) > 0;
              const fracGlow =
                v.destructionStage === 'fracture'
                  ? 0.95
                  : v.destructionStage === 'localized_rupture'
                    ? 0.48
                    : 0.0;
              rig.seamMat.opacity = fracGlow;
              if (fracGlow > 0.2) {
                lightRig.submitEmitter(interpPos, 0xff7b29, fracGlow * 2.2, 950);
              }
            }
            break;
          }
        }
      }

      intInst.count = nInt;
      lineInst.count = nLine;
      linerInst.count = nLiner;
      freightInst.count = nFreight;
      platInst.count = nPlat;
      drkInst.count = nDrk;
      selInst.count = nSel;
      plumeInst.count = nPlume;

      for (const m of [intInst, lineInst, linerInst, freightInst, platInst, drkInst, selInst, plumeInst]) {
        m.instanceMatrix.needsUpdate = true;
      }
      if (plumeInst.instanceColor) plumeInst.instanceColor.needsUpdate = true;

      // Combat Beam Streaks
      const nBeams = Math.min(96, state.beams.length);
      boltInst.count = nBeams;
      for (let i = 0; i < nBeams; i++) {
        const b = state.beams[i];
        boltFrom.set(b.from.x, b.from.y, b.from.z);
        boltTo.set(b.to.x, b.to.y, b.to.z);
        boltMid.addVectors(boltFrom, boltTo).multiplyScalar(0.5);
        const dist = boltFrom.distanceTo(boltTo);
        dummy.position.copy(boltMid);
        dummy.up.copy(upVec);
        dummy.lookAt(boltTo);
        dummy.scale.set(b.width, b.width, Math.max(1, dist));
        dummy.updateMatrix();
        boltInst.setMatrixAt(i, dummy.matrix);
        boltColor.setHex(b.colorHex).multiplyScalar(1.2 - 0.7 * (b.age / b.duration));
        boltInst.setColorAt(i, boltColor);
      }
      boltInst.instanceMatrix.needsUpdate = true;
      if (boltInst.instanceColor) boltInst.instanceColor.needsUpdate = true;

      // Detached Structural Wreckage Chunks + Bow-Shock Plasma + Billowing Smoke + Sparks
      const seenChunks = new Set<number>();
      for (let i = 0; i < state.chunks.length; i++) {
        const c: DebrisChunkState = state.chunks[i];
        seenChunks.add(c.id);
        let vis = activeDebris.get(c.id);
        if (!vis) {
          const grp = new THREE.Group();
          grp.name = `DEBRIS_CHUNK_${c.id}_${c.partKind}`;
          const mat = new THREE.MeshStandardMaterial({
            color: 0x202733,
            emissive: new THREE.Color(0xff4512),
            emissiveIntensity: 0.08,
            roughness: 0.48,
            metalness: 0.78,
          });
          lightRig.injectInto(mat);
          const hullMesh = new THREE.Mesh(chunkGeos[c.partKind], mat);
          grp.add(hullMesh);

          let coreRib: THREE.Mesh | null = null;
          let coreMat: THREE.MeshBasicMaterial | null = null;
          if (c.scale >= 1.0) {
            coreMat = new THREE.MeshBasicMaterial({ color: 0xff8032 });
            coreRib = new THREE.Mesh(moltenRibGeo, coreMat);
            grp.add(coreRib);
          }

          group.add(grp);
          vis = { chunkId: c.id, group: grp, hullMesh, material: mat, coreRib, coreMat };
          activeDebris.set(c.id, vis);
        }

        vis.group.position.set(
          c.prevPosition.x + (c.position.x - c.prevPosition.x) * alpha,
          c.prevPosition.y + (c.position.y - c.prevPosition.y) * alpha,
          c.prevPosition.z + (c.position.z - c.prevPosition.z) * alpha,
        );
        vis.group.rotation.set(c.rotation.x, c.rotation.y, c.rotation.z);
        vis.group.scale.setScalar(c.scale);
        vis.material.emissiveIntensity = Math.min(0.08, c.heat * 0.08);
        if (vis.coreMat) {
          vis.coreMat.color.setRGB(1.0, 0.35 + c.heat * 0.45, 0.08 + c.heat * 0.16);
        }

        chunkVel.set(c.velocity.x, c.velocity.y, c.velocity.z);
        const speed = chunkVel.length();

        // Bow-shock plasma shell strictly for capital-scale hull sections (avoid jellyfish domes on small debris)
        if (nReentry < 48 && c.scale >= 1.0 && c.inAtmosphere && !c.impacted && c.heat > 0.25 && speed > 5) {
          chunkVelDir.copy(chunkVel).multiplyScalar(1 / speed);
          dummy.position.copy(vis.group.position).addScaledVector(chunkVelDir, 4 * c.scale);
          dummy.up.copy(upVec);
          dummy.lookAt(vis.group.position.clone().addScaledVector(chunkVelDir, 60));
          const bs = 12.5 * c.scale * (0.85 + c.heat * 0.25);
          dummy.scale.set(bs, bs, bs * 1.1);
          dummy.updateMatrix();
          reentryInst.setMatrixAt(nReentry, dummy.matrix);
          boltColor.setHex(0xff6b22).multiplyScalar(0.85 + c.heat * 0.55);
          reentryInst.setColorAt(nReentry, boltColor);
          nReentry++;
        }

        // Trailing billowing smoke & tumbling sparks behind hot atmospheric chunks
        if (c.inAtmosphere && c.smokeIntensity > 0.15) {
          const trailDir =
            speed > 4 ? chunkVel.clone().multiplyScalar(-1 / speed) : new THREE.Vector3(0.1, 1, 0.05).normalize();
          const puffCount = c.scale >= 1.0 ? 8 : 3;
          for (let p = 0; p < puffCount && nSmoke < 320; p++) {
            const phase = (state.simTime * 0.95 + hash01(c.id * 97 + p * 31)) % 1.0;
            const trailDist = phase * (c.impacted ? 85 : 145) * c.scale;
            const jitterX = (hash01(c.id * 43 + p * 17) - 0.5) * 32 * phase * c.scale;
            const jitterY = (hash01(c.id * 59 + p * 23) - 0.5) * 26 * phase * c.scale + (c.impacted ? phase * 55 : 0);
            const jitterZ = (hash01(c.id * 71 + p * 29) - 0.5) * 32 * phase * c.scale;
            puffPos.set(
              vis.group.position.x + trailDir.x * trailDist + jitterX,
              vis.group.position.y + trailDir.y * trailDist + jitterY,
              vis.group.position.z + trailDir.z * trailDist + jitterZ,
            );
            dummy.position.copy(puffPos);
            dummy.up.copy(upVec);
            dummy.lookAt(camPos);
            const pSize = (14 + phase * 34) * c.scale;
            dummy.scale.setScalar(pSize);
            dummy.updateMatrix();
            smokeInst.setMatrixAt(nSmoke, dummy.matrix);

            // Near the burning hull: warm soot underglow; further back: dark charcoal smoke
            const emberGlow = Math.max(0, 1 - phase * 2.1) * c.heat;
            smokeColor.setRGB(
              0.09 + emberGlow * 0.68,
              0.1 + emberGlow * 0.24,
              0.12 + emberGlow * 0.04,
            );
            smokeInst.setColorAt(nSmoke, smokeColor);
            nSmoke++;
          }

          if (!c.impacted && c.scale >= 1.0) {
            for (let sp = 0; sp < 6 && nSpark < 180; sp++) {
              const phase = (state.simTime * 1.85 + hash01(c.id * 131 + sp * 41)) % 1.0;
              const sDist = (15 + phase * 120) * c.scale;
              puffPos.set(
                vis.group.position.x + trailDir.x * sDist + (hash01(c.id * 19 + sp * 11) - 0.5) * 44 * c.scale,
                vis.group.position.y + trailDir.y * sDist + (hash01(c.id * 29 + sp * 13) - 0.5) * 40 * c.scale,
                vis.group.position.z + trailDir.z * sDist + (hash01(c.id * 37 + sp * 17) - 0.5) * 44 * c.scale,
              );
              dummy.position.copy(puffPos);
              dummy.up.copy(upVec);
              dummy.lookAt(puffPos.clone().add(trailDir));
              const spScale = (1.1 - phase * 0.7) * c.scale;
              dummy.scale.setScalar(Math.max(0.25, spScale));
              dummy.updateMatrix();
              sparkInst.setMatrixAt(nSpark++, dummy.matrix);
            }
          }
        } else if (!c.impacted && c.scale >= 1.0 && c.heat > 0.25) {
          // Zero-gravity tumbling ember sparks along fractured orbital drift wake
          const vLen = Math.hypot(c.velocity.x, c.velocity.y, c.velocity.z) || 1;
          const tdx = -c.velocity.x / vLen;
          const tdy = -c.velocity.y / vLen;
          const tdz = -c.velocity.z / vLen;
          for (let sp = 0; sp < 5 && nSpark < 180; sp++) {
            const phase = (state.simTime * 1.45 + hash01(c.id * 137 + sp * 43)) % 1.0;
            const sDist = (18 + phase * 105) * c.scale;
            puffPos.set(
              vis.group.position.x + tdx * sDist + (hash01(c.id * 23 + sp * 11) - 0.5) * 48 * c.scale,
              vis.group.position.y + tdy * sDist + (hash01(c.id * 31 + sp * 13) - 0.5) * 46 * c.scale,
              vis.group.position.z + tdz * sDist + (hash01(c.id * 41 + sp * 17) - 0.5) * 48 * c.scale,
            );
            dummy.position.copy(puffPos);
            dummy.up.copy(upVec);
            dummy.lookAt(puffPos.x + tdx, puffPos.y + tdy, puffPos.z + tdz);
            const spScale = (1.05 - phase * 0.65) * c.scale;
            dummy.scale.setScalar(Math.max(0.24, spScale));
            dummy.updateMatrix();
            sparkInst.setMatrixAt(nSpark++, dummy.matrix);
          }
        }

        // Dynamic localized emitter (capped at 3 hot capital sections per frame so surrounding clouds blaze without sky washout)
        if (nDebrisLights < 3 && c.heat > 0.28 && c.scale >= 1.0) {
          lightRig.submitEmitter(vis.group.position, 0xff6e24, c.heat * 1.15, 1100);
          nDebrisLights++;
        }
      }

      // Additional dark soot plumes rising from active thermal terrain craters
      for (let sIdx = 0; sIdx < state.scars.length && nSmoke < 320; sIdx++) {
        const sc = state.scars[sIdx];
        for (let p = 0; p < 3 && nSmoke < 320; p++) {
          const phase = (state.simTime * 0.45 + hash01(sc.id * 67 + p * 19)) % 1.0;
          puffPos.set(
            sc.position.x + (hash01(sc.id * 13 + p * 7) - 0.5) * sc.radius * (0.4 + phase),
            sc.position.y + 12 + phase * 115,
            sc.position.z + (hash01(sc.id * 23 + p * 11) - 0.5) * sc.radius * (0.4 + phase),
          );
          dummy.position.copy(puffPos);
          dummy.up.copy(upVec);
          dummy.lookAt(camPos);
          dummy.scale.setScalar(18 + phase * 38);
          dummy.updateMatrix();
          smokeInst.setMatrixAt(nSmoke, dummy.matrix);
          const emberGlow = Math.max(0, 1 - phase * 2.4) * sc.intensity * 0.65;
          smokeColor.setRGB(0.08 + emberGlow * 0.55, 0.09 + emberGlow * 0.18, 0.11);
          smokeInst.setColorAt(nSmoke, smokeColor);
          nSmoke++;
        }
      }

      for (const [id, vis] of activeDebris.entries()) {
        if (!seenChunks.has(id)) {
          group.remove(vis.group);
          vis.material.dispose();
          vis.coreMat?.dispose();
          activeDebris.delete(id);
        }
      }

      reentryInst.count = nReentry;
      reentryInst.instanceMatrix.needsUpdate = true;
      if (reentryInst.instanceColor) reentryInst.instanceColor.needsUpdate = true;

      smokeInst.count = nSmoke;
      smokeInst.instanceMatrix.needsUpdate = true;
      if (smokeInst.instanceColor) smokeInst.instanceColor.needsUpdate = true;

      sparkInst.count = nSpark;
      sparkInst.instanceMatrix.needsUpdate = true;
    },
    clearDebris() {
      clearActors();
      activeWorld = null;
      reentryInst.count = 0;
      reentryInst.instanceMatrix.needsUpdate = true;
      smokeInst.count = 0;
      smokeInst.instanceMatrix.needsUpdate = true;
      sparkInst.count = 0;
      sparkInst.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      clearActors();
      disposables.forEach((d) => d.dispose());
    },
  };
}
