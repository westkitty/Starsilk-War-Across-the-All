import * as THREE from 'three';
import {
  AUREAL_CONDUIT_OFFSETS,
  AUREAL_GATE_CENTER,
  AUREAL_OBSERVATORY_SITE,
} from '../../sim/aurealSystem';
import type { SimulationState } from '../../sim/types';
import { type StellarLightRig } from '../../visual/lightRig';

export interface AurealGateHandle {
  group: THREE.Group;
  update(time: number, state: SimulationState): void;
  dispose(): void;
}

function buildCurvedRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments = 36,
): THREE.BufferGeometry {
  const pts = curve.getPoints(segments);
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    tangent.copy(curve.getTangent(i / segments)).normalize();
    side.crossVectors(tangent, up);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();

    const halfW = width * 0.5;
    const base = i * 6;
    positions[base] = p.x - side.x * halfW;
    positions[base + 1] = p.y - side.y * halfW;
    positions[base + 2] = p.z - side.z * halfW;
    positions[base + 3] = p.x + side.x * halfW;
    positions[base + 4] = p.y + side.y * halfW;
    positions[base + 5] = p.z + side.z * halfW;

    const uBase = i * 4;
    const u = i / segments;
    uvs[uBase] = u;
    uvs[uBase + 1] = 0;
    uvs[uBase + 2] = u;
    uvs[uBase + 3] = 1;

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createStarsilkBarcodeShader(ribbonIndex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uRibbonIndex: { value: ribbonIndex },
      uIntensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRibbonIndex;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(uv.x * 12.0 - uTime * 2.4 + uRibbonIndex * 1.9) * (3.5 + uv.x * 4.5);
        p.y += wave;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uRibbonIndex;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        float lenT = vUv.x;
        float widthT = vUv.y;
        float centerOff = abs(widthT - 0.5) * 2.0;

        if (lenT > uProgress) discard;
        float tipFade = smoothstep(uProgress, max(0.0, uProgress - 0.08), lenT);

        // Precision vertical Starsilk barcode frequency lines
        float coord = lenT * 210.0 - uTime * 6.5 + uRibbonIndex * 17.0;
        float b1 = sin(coord);
        float b2 = sin(coord * 2.7 + 1.3);
        float b3 = sin(coord * 6.3 - 0.9);
        float majorBar = step(0.18, b1 * 0.52 + b2 * 0.30 + b3 * 0.18);
        float laserSlit = step(0.76, sin(coord * 9.5 + cos(coord * 2.5)));
        float trackEdge = smoothstep(0.78, 0.94, centerOff);

        vec3 cobaltTape = vec3(0.02, 0.18, 0.72);
        vec3 electricCyan = vec3(0.0, 0.94, 1.0);
        vec3 laserWhite = vec3(0.95, 0.99, 1.0);

        vec3 col = mix(cobaltTape, electricCyan, majorBar * 0.85);
        col = mix(col, laserWhite, laserSlit * 0.9);
        col += electricCyan * trackEdge * 0.95;

        float alpha = (0.36 + majorBar * 0.42 + laserSlit * 0.22 + trackEdge * 0.45) * tipFade * uIntensity;
        gl_FragColor = vec4(col * (0.9 + uIntensity * 0.45), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function createAurealGateStructure(lightRig: StellarLightRig): AurealGateHandle {
  const group = new THREE.Group();
  group.name = 'AUREAL_GATE_THEATER_STRUCTURES';

  const disposables: { dispose(): void }[] = [];

  const hullDarkMat = new THREE.MeshStandardMaterial({
    color: 0x222c38,
    roughness: 0.54,
    metalness: 0.78,
    envMapIntensity: 0.75,
  });
  const trussSteelMat = new THREE.MeshStandardMaterial({
    color: 0x3b495c,
    roughness: 0.42,
    metalness: 0.85,
    envMapIntensity: 0.85,
  });
  const amberWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffbe6b,
    emissive: 0xff932e,
    emissiveIntensity: 0.95,
    roughness: 0.3,
  });
  const cyanPortMat = new THREE.MeshStandardMaterial({
    color: 0x5be6ff,
    emissive: 0x00c8ff,
    emissiveIntensity: 1.35,
    roughness: 0.22,
  });
  lightRig.injectInto(hullDarkMat);
  lightRig.injectInto(trussSteelMat);
  disposables.push(hullDarkMat, trussSteelMat, amberWindowMat, cyanPortMat);

  // =========================================================================
  // 1. AUREAL GATE MEGASTRUCTURE at AUREAL_GATE_CENTER (0, 1200, -380)
  // =========================================================================
  const gateGroup = new THREE.Group();
  gateGroup.name = 'AUREAL_GATE_MEGASTRUCTURE';
  gateGroup.position.set(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z);

  // 1a. Inner Fortified Gate Ring (r = 560)
  const innerRingGeo = new THREE.TorusGeometry(560, 38, 10, 48);
  const innerRing = new THREE.Mesh(innerRingGeo, hullDarkMat);
  gateGroup.add(innerRing);

  const innerTrimGeo = new THREE.TorusGeometry(522, 9, 6, 48);
  const innerTrim = new THREE.Mesh(innerTrimGeo, trussSteelMat);
  gateGroup.add(innerTrim);

  // Warm Administration bay illumination strips inset around inner ring quadrants
  const ringWinGeo = new THREE.BoxGeometry(84, 12, 54);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const win = new THREE.Mesh(ringWinGeo, amberWindowMat);
    win.position.set(Math.cos(ang) * 560, Math.sin(ang) * 560, 0);
    win.rotation.z = ang + Math.PI / 2;
    gateGroup.add(win);
  }
  disposables.push(innerRingGeo, innerTrimGeo, ringWinGeo);

  // 1b. Two Broken Outer Crescent Dock Arcs (r = 840) + Radial Structural Trusses
  const crescentArcGeo = new THREE.TorusGeometry(840, 28, 8, 30, Math.PI * 0.66);
  const portCrescent = new THREE.Mesh(crescentArcGeo, hullDarkMat);
  portCrescent.rotation.z = Math.PI - Math.PI * 0.33;
  gateGroup.add(portCrescent);

  const stbdCrescent = new THREE.Mesh(crescentArcGeo, hullDarkMat);
  stbdCrescent.rotation.z = -Math.PI * 0.33;
  gateGroup.add(stbdCrescent);

  const radialStrutGeo = new THREE.BoxGeometry(26, 260, 32);
  for (const ang of [
    -Math.PI * 0.25,
    0,
    Math.PI * 0.25,
    Math.PI * 0.75,
    Math.PI,
    Math.PI * 1.25,
  ]) {
    const strut = new THREE.Mesh(radialStrutGeo, trussSteelMat);
    strut.position.set(Math.cos(ang) * 700, Math.sin(ang) * 700, 0);
    strut.rotation.z = ang - Math.PI / 2;
    gateGroup.add(strut);
  }
  disposables.push(crescentArcGeo, radialStrutGeo);

  // 1c. Four Soaring Cardinal Bastion Spires (Top, Bottom, Left, Right)
  const bastionBodyGeo = new THREE.BoxGeometry(78, 340, 86);
  const bastionTipGeo = new THREE.ConeGeometry(34, 180, 6);
  const bastionBeaconGeo = new THREE.BoxGeometry(16, 210, 18);
  for (let q = 0; q < 4; q++) {
    const ang = q * Math.PI * 0.5;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);

    const bGroup = new THREE.Group();
    bGroup.position.set(cs * 690, sn * 690, 0);
    bGroup.rotation.z = ang - Math.PI / 2;

    const body = new THREE.Mesh(bastionBodyGeo, trussSteelMat);
    bGroup.add(body);

    const tip = new THREE.Mesh(bastionTipGeo, hullDarkMat);
    tip.position.set(0, 260, 0);
    bGroup.add(tip);

    const beacon = new THREE.Mesh(bastionBeaconGeo, cyanPortMat);
    beacon.position.set(0, 40, 42);
    bGroup.add(beacon);

    gateGroup.add(bGroup);
  }
  disposables.push(bastionBodyGeo, bastionTipGeo, bastionBeaconGeo);

  // 1d. Six Inner-Ring Starsilk Conduit Relays (GATE-CONDUIT-01..06)
  const conduitArmGeo = new THREE.CylinderGeometry(18, 28, 96, 6);
  const conduitCoreGeo = new THREE.OctahedronGeometry(22, 1);
  const conduitGimbalGeo = new THREE.TorusGeometry(40, 5, 6, 18);
  disposables.push(conduitArmGeo, conduitCoreGeo, conduitGimbalGeo);

  interface ConduitVisual {
    label: string;
    gimbal: THREE.Mesh;
    coreMat: THREE.MeshStandardMaterial;
    worldPos: THREE.Vector3;
  }
  const conduitVisuals: ConduitVisual[] = [];

  for (let i = 0; i < AUREAL_CONDUIT_OFFSETS.length; i++) {
    const cSpec = AUREAL_CONDUIT_OFFSETS[i];
    const cGroup = new THREE.Group();
    cGroup.name = cSpec.label;
    cGroup.position.set(cSpec.offset.x, cSpec.offset.y, cSpec.offset.z);

    // Orient inward toward central Gate aperture
    const inward = new THREE.Vector3(-cSpec.offset.x, -cSpec.offset.y, 0).normalize();
    cGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), inward);

    const arm = new THREE.Mesh(conduitArmGeo, trussSteelMat);
    cGroup.add(arm);

    const cMat = new THREE.MeshStandardMaterial({
      color: 0x45d8ff,
      emissive: 0x00b8ff,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    disposables.push(cMat);

    const core = new THREE.Mesh(conduitCoreGeo, cMat);
    core.position.set(0, 58, 0);
    cGroup.add(core);

    const gimbal = new THREE.Mesh(conduitGimbalGeo, cyanPortMat);
    gimbal.position.set(0, 58, 0);
    cGroup.add(gimbal);

    gateGroup.add(cGroup);
    conduitVisuals.push({
      label: cSpec.label,
      gimbal,
      coreMat: cMat,
      worldPos: new THREE.Vector3(
        AUREAL_GATE_CENTER.x + cSpec.offset.x,
        AUREAL_GATE_CENTER.y + cSpec.offset.y,
        AUREAL_GATE_CENTER.z + cSpec.offset.z,
      ),
    });
  }

  // =========================================================================
  // 2. AUREAL_STARSILK_WEAPON — Translucent Azure-Cyan Barcode Ribbons
  // =========================================================================
  const weaponGroup = new THREE.Group();
  weaponGroup.name = 'AUREAL_STARSILK_WEAPON';
  weaponGroup.visible = false;

  const ribbonSpecs: Array<{ pts: THREE.Vector3[]; width: number; index: number }> = [
    // Primary central reality-code ribbon piercing Gate core along starline (plate 096)
    {
      pts: [
        new THREE.Vector3(-760, -180, 720),
        new THREE.Vector3(-190, -20, 210),
        new THREE.Vector3(0, 0, -40),
        new THREE.Vector3(180, 35, -360),
        new THREE.Vector3(640, 140, -1100),
      ],
      width: 44,
      index: 0,
    },
    // Secondary interlaced ribbon from upper conduits
    {
      pts: [
        new THREE.Vector3(AUREAL_CONDUIT_OFFSETS[0].offset.x, AUREAL_CONDUIT_OFFSETS[0].offset.y, 18),
        new THREE.Vector3(190, 120, 10),
        new THREE.Vector3(0, 0, -40),
        new THREE.Vector3(-210, -140, -60),
        new THREE.Vector3(AUREAL_CONDUIT_OFFSETS[3].offset.x, AUREAL_CONDUIT_OFFSETS[3].offset.y, -24),
      ],
      width: 28,
      index: 1,
    },
    // Tertiary interlaced ribbon orthogonal
    {
      pts: [
        new THREE.Vector3(AUREAL_CONDUIT_OFFSETS[2].offset.x, AUREAL_CONDUIT_OFFSETS[2].offset.y, 18),
        new THREE.Vector3(-140, 160, 0),
        new THREE.Vector3(0, 0, -40),
        new THREE.Vector3(140, -160, -50),
        new THREE.Vector3(AUREAL_CONDUIT_OFFSETS[5].offset.x, AUREAL_CONDUIT_OFFSETS[5].offset.y, -24),
      ],
      width: 24,
      index: 2,
    },
  ];

  const ribbonMats: THREE.ShaderMaterial[] = [];
  for (const spec of ribbonSpecs) {
    const curve = new THREE.CatmullRomCurve3(spec.pts);
    const geo = buildCurvedRibbonGeometry(curve, spec.width, 40);
    const mat = createStarsilkBarcodeShader(spec.index);
    const mesh = new THREE.Mesh(geo, mat);
    weaponGroup.add(mesh);
    ribbonMats.push(mat);
    disposables.push(geo, mat);
  }
  gateGroup.add(weaponGroup);
  group.add(gateGroup);

  // =========================================================================
  // 3. AUREAL_OBSERVATORY_DECK — Station HV-88 Gallery at AUREAL_OBSERVATORY_SITE
  // =========================================================================
  const obsDeckMat = new THREE.MeshStandardMaterial({
    color: 0x0a1019,
    roughness: 0.9,
    metalness: 0.25,
    envMapIntensity: 0.2,
  });
  lightRig.injectInto(obsDeckMat);
  disposables.push(obsDeckMat);

  const obsGroup = new THREE.Group();
  obsGroup.name = 'AUREAL_OBSERVATORY_DECK';
  obsGroup.position.set(AUREAL_OBSERVATORY_SITE.x, AUREAL_OBSERVATORY_SITE.y, AUREAL_OBSERVATORY_SITE.z);

  const deckGeo = new THREE.BoxGeometry(66, 4.2, 54);
  const deck = new THREE.Mesh(deckGeo, obsDeckMat);
  deck.position.set(0, 1.2, -38);
  obsGroup.add(deck);

  const sillGeo = new THREE.BoxGeometry(52, 0.9, 1.0);
  const sill = new THREE.Mesh(sillGeo, trussSteelMat);
  sill.position.set(0, 3.6, -62);
  obsGroup.add(sill);

  const cyanRailGeo = new THREE.BoxGeometry(46, 0.12, 0.2);
  const cyanRail = new THREE.Mesh(cyanRailGeo, cyanPortMat);
  cyanRail.position.set(0, 4.2, -62.1);
  obsGroup.add(cyanRail);

  const flankGeo = new THREE.BoxGeometry(8, 3.0, 38);
  for (const side of [-1, 1]) {
    const flank = new THREE.Mesh(flankGeo, trussSteelMat);
    flank.position.set(side * 28, 2.3, -52);
    obsGroup.add(flank);
  }

  group.add(obsGroup);
  disposables.push(deckGeo, sillGeo, cyanRailGeo, flankGeo);

  const gateCenterWorld = new THREE.Vector3(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z);

  return {
    group,
    update(time: number, state: SimulationState) {
      const wProg = state.aureal.weaponizationProgress;
      const colFade = Math.max(0.25, 1.0 - state.aureal.collapseProgress * 0.65);

      weaponGroup.visible = wProg > 0.01;
      if (weaponGroup.visible) {
        for (let i = 0; i < ribbonMats.length; i++) {
          ribbonMats[i].uniforms.uTime.value = time;
          ribbonMats[i].uniforms.uProgress.value = wProg;
          ribbonMats[i].uniforms.uIntensity.value = (0.75 + 0.55 * wProg) * colFade;
        }
        lightRig.submitEmitter(gateCenterWorld, 0x00e6ff, (1.4 + wProg * 1.6) * colFade, 2400);
      } else {
        lightRig.submitEmitter(gateCenterWorld, 0xffaa48, 0.95, 1600);
      }

      // Sync GATE-CONDUIT-01..06 visual relays cleanly with live vessel state
      const liveConduits = new Map<string, boolean>();
      for (let i = 0; i < state.vessels.length; i++) {
        const v = state.vessels[i];
        if (v.faction === 'drakken' && v.vesselClass === 'defense_platform') {
          liveConduits.set(v.callsign, v.alive);
        }
      }
      for (let i = 0; i < conduitVisuals.length; i++) {
        const cv = conduitVisuals[i];
        const alive = liveConduits.get(cv.label) ?? true;
        if (!alive) {
          cv.coreMat.emissiveIntensity = 0.05;
        } else {
          cv.gimbal.rotation.y = time * (0.9 + wProg * 2.2) * (i % 2 === 0 ? 1 : -1);
          cv.coreMat.emissiveIntensity = 1.0 + wProg * 2.0 + 0.25 * Math.sin(time * 4 + i);
        }
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
