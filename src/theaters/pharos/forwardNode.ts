import * as THREE from 'three';
import {
  PHAROS_HARDPOINT_OFFSETS,
  PHAROS_NODE_CENTER,
  PHAROS_OBSERVATORY_SITE,
} from '../../sim/pharosSystem';
import type { SimulationState } from '../../sim/types';
import { hash01 } from '../../visual/fx';
import { type StellarLightRig } from '../../visual/lightRig';

export interface PharosNodeHandle {
  group: THREE.Group;
  update(time: number, state: SimulationState): void;
  dispose(): void;
}

export function createPharosForwardNode(lightRig: StellarLightRig): PharosNodeHandle {
  const group = new THREE.Group();
  group.name = 'PHAROS_THEATER_STRUCTURES';

  const disposables: { dispose(): void }[] = [];

  // Shared materials using MeshStandardMaterial + StellarLightRig injection
  const obsidianHullMat = new THREE.MeshStandardMaterial({
    color: 0x16121d,
    roughness: 0.62,
    metalness: 0.72,
    envMapIntensity: 0.65,
  });
  const ribSteelMat = new THREE.MeshStandardMaterial({
    color: 0x261f30,
    roughness: 0.48,
    metalness: 0.82,
    envMapIntensity: 0.75,
  });
  const conduitAmberMat = new THREE.MeshStandardMaterial({
    color: 0xff8b3d,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.55,
    roughness: 0.28,
    metalness: 0.4,
  });
  const corePlasmaMat = new THREE.MeshStandardMaterial({
    color: 0xffb35c,
    emissive: 0xff6b24,
    emissiveIntensity: 2.3,
    roughness: 0.18,
    metalness: 0.2,
  });
  lightRig.injectInto(obsidianHullMat);
  lightRig.injectInto(ribSteelMat);

  // =========================================================================
  // 1. COLOSSAL NAVIGABLE DRAKKEN FORWARD NODE at PHAROS_NODE_CENTER
  // =========================================================================
  const nodeGroup = new THREE.Group();
  nodeGroup.name = 'PHAROS_FORWARD_NODE';
  nodeGroup.position.set(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z);

  // 1a. ~2,400m Axial Octagonal Conduit Spine (radius <= 145m matching sim collision core)
  const mainSpineGeo = new THREE.CylinderGeometry(118, 138, 2240, 8, 1);
  mainSpineGeo.rotateX(Math.PI / 2);
  const mainSpine = new THREE.Mesh(mainSpineGeo, obsidianHullMat);
  nodeGroup.add(mainSpine);

  const foreSpikeGeo = new THREE.ConeGeometry(116, 420, 8);
  foreSpikeGeo.rotateX(Math.PI / 2);
  const foreSpike = new THREE.Mesh(foreSpikeGeo, ribSteelMat);
  foreSpike.position.set(0, 0, 1280);
  nodeGroup.add(foreSpike);

  const aftSpikeGeo = new THREE.ConeGeometry(132, 480, 8);
  aftSpikeGeo.rotateX(-Math.PI / 2);
  const aftSpike = new THREE.Mesh(aftSpikeGeo, ribSteelMat);
  aftSpike.position.set(0, 0, -1320);
  nodeGroup.add(aftSpike);

  // Armored Spine Dorsal/Ventral Bulkheads & Longitudinal Amber Conduit Strips
  const bulkheadGeo = new THREE.BoxGeometry(275, 290, 96);
  const seamStripGeo = new THREE.BoxGeometry(10, 10, 2100);
  const zStations = [-880, -480, -120, 240, 620, 960];
  for (let i = 0; i < zStations.length; i++) {
    const bh = new THREE.Mesh(bulkheadGeo, ribSteelMat);
    bh.position.set(0, 0, zStations[i]);
    bh.rotation.z = (i % 2 === 0 ? 0.25 : -0.25) + Math.PI * 0.125;
    nodeGroup.add(bh);
  }
  for (let s = 0; s < 6; s++) {
    const ang = (s / 6) * Math.PI * 2;
    const seam = new THREE.Mesh(seamStripGeo, conduitAmberMat);
    seam.position.set(Math.cos(ang) * 129, Math.sin(ang) * 129, 0);
    seam.rotation.z = ang;
    nodeGroup.add(seam);
  }
  disposables.push(
    mainSpineGeo,
    foreSpikeGeo,
    aftSpikeGeo,
    bulkheadGeo,
    seamStripGeo,
    obsidianHullMat,
    ribSteelMat,
    conduitAmberMat,
    corePlasmaMat,
  );

  // 1b. Glowing Amber-Crimson Core Chamber at Central Junction (visible through open rib cradle)
  const coreGeo = new THREE.IcosahedronGeometry(185, 2);
  const coreMesh = new THREE.Mesh(coreGeo, corePlasmaMat);
  coreMesh.position.set(0, 0, 60);
  nodeGroup.add(coreMesh);

  const innerCageGeo = new THREE.TorusGeometry(235, 14, 8, 24);
  const innerCageA = new THREE.Mesh(innerCageGeo, ribSteelMat);
  innerCageA.position.set(0, 0, 60);
  innerCageA.rotation.set(Math.PI * 0.25, Math.PI * 0.2, 0);
  nodeGroup.add(innerCageA);
  const innerCageB = new THREE.Mesh(innerCageGeo, ribSteelMat);
  innerCageB.position.set(0, 0, 60);
  innerCageB.rotation.set(-Math.PI * 0.25, -Math.PI * 0.2, Math.PI * 0.5);
  nodeGroup.add(innerCageB);
  disposables.push(coreGeo, innerCageGeo);

  // 1c. Swept Biomechanical Tendril Ribs Framing the Central Aperture
  const tendrilGeos: THREE.BufferGeometry[] = [];
  const TENDRIL_COUNT = 8;
  for (let t = 0; t < TENDRIL_COUNT; t++) {
    const theta = (t / TENDRIL_COUNT) * Math.PI * 2 + 0.18;
    const cs = Math.cos(theta);
    const sn = Math.sin(theta);
    const bulge = 385 + hash01(t * 97 + 3) * 85;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cs * 135, sn * 135, 580),
      new THREE.Vector3(cs * (bulge * 0.88), sn * (bulge * 0.88), 320),
      new THREE.Vector3(cs * bulge, sn * bulge, 40),
      new THREE.Vector3(cs * (bulge * 0.84), sn * (bulge * 0.84), -290),
      new THREE.Vector3(cs * 138, sn * 138, -560),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 22, 18, 7, false);
    const ribMesh = new THREE.Mesh(tubeGeo, obsidianHullMat);
    nodeGroup.add(ribMesh);
    tendrilGeos.push(tubeGeo);
    disposables.push(tubeGeo);

    // Subtle ember conduit filament tracing outer arch of each tendril
    const amberCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cs * 142, sn * 142, 460),
      new THREE.Vector3(cs * (bulge + 14), sn * (bulge + 14), 40),
      new THREE.Vector3(cs * 145, sn * 145, -450),
    ]);
    const filamentGeo = new THREE.TubeGeometry(amberCurve, 16, 4.5, 5, false);
    const filamentMesh = new THREE.Mesh(filamentGeo, conduitAmberMat);
    nodeGroup.add(filamentMesh);
    disposables.push(filamentGeo);
  }
  void tendrilGeos;

  // 1d. Three Wide Open Hollow Concentric Citadel Rings (r = 540, 760, 920)
  const ringConfigs = [
    { name: 'FORE_COLLAR_RING', radius: 540, tube: 32, z: 460, spireH: 140, struts: 4, spinRate: 0.025 },
    { name: 'MID_CITADEL_RING', radius: 760, tube: 42, z: 80, spireH: 220, struts: 4, spinRate: -0.014 },
    { name: 'AFT_SHROUD_RING', radius: 920, tube: 36, z: -340, spireH: 260, struts: 6, spinRate: 0.011 },
  ];

  const rotatingRings: { group: THREE.Group; spinRate: number }[] = [];
  const strutBaseGeo = new THREE.BoxGeometry(22, 1, 36);
  const spireGeo = new THREE.ConeGeometry(26, 1, 5);
  const crownStripGeo = new THREE.BoxGeometry(8, 1, 16);
  disposables.push(strutBaseGeo, spireGeo, crownStripGeo);

  for (let rIdx = 0; rIdx < ringConfigs.length; rIdx++) {
    const cfg = ringConfigs[rIdx];
    const rGroup = new THREE.Group();
    rGroup.name = cfg.name;
    rGroup.position.set(0, 0, cfg.z);

    // Main faceted ring frame (10 radial facets around cross section, 48 segments around circumference)
    const torusGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 8, 48);
    const torusMesh = new THREE.Mesh(torusGeo, obsidianHullMat);
    rGroup.add(torusMesh);
    disposables.push(torusGeo);

    // Inner amber ring lining facing central axis
    const innerRingGeo = new THREE.TorusGeometry(cfg.radius - cfg.tube * 0.72, 7.5, 6, 48);
    const innerRingMesh = new THREE.Mesh(innerRingGeo, conduitAmberMat);
    rGroup.add(innerRingMesh);
    disposables.push(innerRingGeo);

    // Soaring exterior Drakken citadel spires projecting radially OUTWARD from ring rim
    const spireCount = 12;
    for (let s = 0; s < spireCount; s++) {
      const ang = (s / spireCount) * Math.PI * 2;
      const height = cfg.spireH * (0.72 + (s % 2 === 0 ? 0.36 : 0.0));
      const spire = new THREE.Mesh(spireGeo, ribSteelMat);
      spire.scale.set(1, height, 1);
      spire.position.set(
        Math.cos(ang) * (cfg.radius + cfg.tube + height * 0.45),
        Math.sin(ang) * (cfg.radius + cfg.tube + height * 0.45),
        0,
      );
      spire.rotation.z = ang - Math.PI / 2;
      rGroup.add(spire);

      if (s % 2 === 0) {
        const cStrip = new THREE.Mesh(crownStripGeo, conduitAmberMat);
        cStrip.scale.set(1, height * 0.65, 1);
        cStrip.position.set(
          Math.cos(ang) * (cfg.radius + cfg.tube + height * 0.32),
          Math.sin(ang) * (cfg.radius + cfg.tube + height * 0.32),
          14,
        );
        cStrip.rotation.z = ang - Math.PI / 2;
        rGroup.add(cStrip);
      }
    }

    // Thin radial structural tie-bars anchored to outer spine collar — leaving huge open sectors to fly through!
    for (let st = 0; st < cfg.struts; st++) {
      const ang = (st / cfg.struts) * Math.PI * 2 + Math.PI / 4 + rIdx * 0.25;
      const span = cfg.radius - 130;
      const strut = new THREE.Mesh(strutBaseGeo, ribSteelMat);
      strut.scale.set(1, span, 1);
      const midR = 130 + span * 0.5;
      strut.position.set(Math.cos(ang) * midR, Math.sin(ang) * midR, 0);
      strut.rotation.z = ang - Math.PI / 2;
      rGroup.add(strut);
    }

    nodeGroup.add(rGroup);
    // Keep MID_CITADEL_RING stationary so fixed hardpoints align cleanly with pylons!
    rotatingRings.push({ group: rGroup, spinRate: rIdx === 1 ? 0 : cfg.spinRate });
  }

  // Soaring fixed dorsal/ventral Spine Citadel Towers around mid-hub
  const dorsalTowerGeo = new THREE.BoxGeometry(74, 340, 120);
  const dorsalTowerTop = new THREE.Mesh(dorsalTowerGeo, ribSteelMat);
  dorsalTowerTop.position.set(0, 390, -140);
  nodeGroup.add(dorsalTowerTop);
  const ventralTowerBot = new THREE.Mesh(dorsalTowerGeo, ribSteelMat);
  ventralTowerBot.position.set(0, -370, -140);
  nodeGroup.add(ventralTowerBot);
  disposables.push(dorsalTowerGeo);

  // 1e. 6 Animated Hardpoint Pylon Assemblies synced to NODE-PYLON-01..06
  const pylonBodyGeo = new THREE.CylinderGeometry(36, 48, 86, 6);
  const pylonProngGeo = new THREE.ConeGeometry(13, 78, 5);
  const pylonCoreGeo = new THREE.OctahedronGeometry(24, 1);
  const pylonRingGeo = new THREE.TorusGeometry(46, 5.5, 6, 16);
  disposables.push(pylonBodyGeo, pylonProngGeo, pylonCoreGeo, pylonRingGeo);

  interface PylonVisual {
    label: string;
    root: THREE.Group;
    gimbal: THREE.Mesh;
    core: THREE.Mesh;
    coreMat: THREE.MeshStandardMaterial;
    prongs: THREE.Mesh[];
    worldPos: THREE.Vector3;
  }
  const pylonVisuals: PylonVisual[] = [];

  for (let i = 0; i < PHAROS_HARDPOINT_OFFSETS.length; i++) {
    const hp = PHAROS_HARDPOINT_OFFSETS[i];
    const pRoot = new THREE.Group();
    pRoot.name = hp.label;
    pRoot.position.set(hp.offset.x, hp.offset.y, hp.offset.z);

    // Orient pylon outward relative to node core
    const outDir = new THREE.Vector3(hp.offset.x, hp.offset.y, hp.offset.z * 0.25).normalize();
    pRoot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), outDir);

    const baseMesh = new THREE.Mesh(pylonBodyGeo, ribSteelMat);
    pRoot.add(baseMesh);

    const pCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffa64b,
      emissive: 0xff4e26,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.3,
    });
    disposables.push(pCoreMat);

    const core = new THREE.Mesh(pylonCoreGeo, pCoreMat);
    core.position.set(0, 52, 0);
    pRoot.add(core);

    const gimbal = new THREE.Mesh(pylonRingGeo, conduitAmberMat);
    gimbal.position.set(0, 52, 0);
    gimbal.rotation.x = Math.PI / 2;
    pRoot.add(gimbal);

    const prongs: THREE.Mesh[] = [];
    for (let pr = 0; pr < 3; pr++) {
      const pAng = (pr / 3) * Math.PI * 2;
      const prong = new THREE.Mesh(pylonProngGeo, obsidianHullMat);
      prong.position.set(Math.cos(pAng) * 32, 54, Math.sin(pAng) * 32);
      prong.rotation.z = -Math.cos(pAng) * 0.22;
      prong.rotation.x = Math.sin(pAng) * 0.22;
      pRoot.add(prong);
      prongs.push(prong);
    }

    nodeGroup.add(pRoot);
    pylonVisuals.push({
      label: hp.label,
      root: pRoot,
      gimbal,
      core,
      coreMat: pCoreMat,
      prongs,
      worldPos: new THREE.Vector3(
        PHAROS_NODE_CENTER.x + hp.offset.x,
        PHAROS_NODE_CENTER.y + hp.offset.y,
        PHAROS_NODE_CENTER.z + hp.offset.z,
      ),
    });
  }

  group.add(nodeGroup);

  // =========================================================================
  // 2. ARMORED DORSAL OBSERVATION DECK at PHAROS_OBSERVATORY_SITE
  // =========================================================================
  const obsGroup = new THREE.Group();
  obsGroup.name = 'PHAROS_OBSERVATION_DECK';
  obsGroup.position.set(PHAROS_OBSERVATORY_SITE.x, PHAROS_OBSERVATORY_SITE.y, PHAROS_OBSERVATORY_SITE.z);

  const deckSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1b232e,
    roughness: 0.72,
    metalness: 0.48,
  });
  const deckTrimMat = new THREE.MeshStandardMaterial({
    color: 0x45566c,
    roughness: 0.38,
    metalness: 0.82,
  });
  const deckGlassMat = new THREE.MeshStandardMaterial({
    color: 0x7cb9e0,
    roughness: 0.12,
    metalness: 0.32,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const deckCyanStripMat = new THREE.MeshStandardMaterial({
    color: 0x64ccff,
    emissive: 0x3b9eff,
    emissiveIntensity: 0.95,
    roughness: 0.3,
  });
  const deckAmberStripMat = new THREE.MeshStandardMaterial({
    color: 0xffb866,
    emissive: 0xff8c2b,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  lightRig.injectInto(deckSteelMat);
  lightRig.injectInto(deckTrimMat);

  // Massive flagship hull dorsal armor slab beneath deck
  const hullCoreGeo = new THREE.BoxGeometry(118, 32, 160);
  const hullCore = new THREE.Mesh(hullCoreGeo, deckSteelMat);
  hullCore.position.set(0, -16, 18);
  obsGroup.add(hullCore);

  // Tapered armored prow extending forward toward node (-Z)
  const prowDeckGeo = new THREE.BoxGeometry(58, 4.2, 42);
  const prowDeck = new THREE.Mesh(prowDeckGeo, deckSteelMat);
  prowDeck.position.set(0, 1.4, -44);
  obsGroup.add(prowDeck);

  // Tapered armored bow tip well clear of camera viewcone (below parapet horizon)
  const bowWedgeGeo = new THREE.BoxGeometry(36, 3.2, 26);
  const bowWedge = new THREE.Mesh(bowWedgeGeo, deckTrimMat);
  bowWedge.position.set(0, 0.2, -74);
  obsGroup.add(bowWedge);

  // Forward armored rail & glass storm-shield at z = -61 (low parapet height y = 3.35)
  const railBaseGeo = new THREE.BoxGeometry(52, 0.9, 1.1);
  const railBase = new THREE.Mesh(railBaseGeo, deckSteelMat);
  railBase.position.set(0, 3.65, -62);
  obsGroup.add(railBase);

  const railGlowGeo = new THREE.BoxGeometry(44, 0.1, 0.16);
  const railGlow = new THREE.Mesh(railGlowGeo, deckAmberStripMat);
  railGlow.position.set(0, 3.35, -58.5);
  obsGroup.add(railGlow);

  const bridgeGlassGeo = new THREE.PlaneGeometry(50, 1.1);
  const bridgeGlass = new THREE.Mesh(bridgeGlassGeo, deckGlassMat);
  bridgeGlass.position.set(0, 4.65, -62.1);
  bridgeGlass.rotation.x = -0.16;
  obsGroup.add(bridgeGlass);

  const railCapGeo = new THREE.BoxGeometry(51, 0.14, 0.24);
  const railCap = new THREE.Mesh(railCapGeo, deckTrimMat);
  railCap.position.set(0, 5.2, -62.2);
  obsGroup.add(railCap);

  // Side armored wing sponsons & telemetry sensor spines framing lower viewport corners cleanly
  const wingBulwarkGeo = new THREE.BoxGeometry(7, 3.2, 42);
  const sensorMastGeo = new THREE.BoxGeometry(1.4, 6.2, 2.2);
  const mastBeaconGeo = new THREE.BoxGeometry(0.85, 0.85, 0.85);
  for (const side of [-1, 1]) {
    const bulwark = new THREE.Mesh(wingBulwarkGeo, deckTrimMat);
    bulwark.position.set(side * 28, 2.5, -56);
    obsGroup.add(bulwark);

    const mast = new THREE.Mesh(sensorMastGeo, deckTrimMat);
    mast.position.set(side * 25.5, 6.2, -62);
    mast.rotation.z = side * -0.18;
    obsGroup.add(mast);

    const beacon = new THREE.Mesh(mastBeaconGeo, deckCyanStripMat);
    beacon.position.set(side * 26.2, 9.6, -62);
    obsGroup.add(beacon);

    // Recessed cyan deck walkway strips leading forward along inner edge
    const walkStrip = new THREE.Mesh(railGlowGeo, deckCyanStripMat);
    walkStrip.rotation.y = Math.PI / 2;
    walkStrip.position.set(side * 16, 3.55, -36);
    obsGroup.add(walkStrip);
  }

  group.add(obsGroup);
  disposables.push(
    deckSteelMat,
    deckTrimMat,
    deckGlassMat,
    deckCyanStripMat,
    deckAmberStripMat,
    hullCoreGeo,
    prowDeckGeo,
    bowWedgeGeo,
    railBaseGeo,
    railGlowGeo,
    bridgeGlassGeo,
    railCapGeo,
    wingBulwarkGeo,
    sensorMastGeo,
    mastBeaconGeo,
  );

  return {
    group,
    update(time: number, state: SimulationState) {
      // Gentle majestic ring counter-rotation (skipping middle ring with fixed pylon joints)
      for (const rr of rotatingRings) {
        if (rr.spinRate !== 0) {
          rr.group.rotation.z = time * rr.spinRate;
        }
      }

      // Pulse central core plasma & amber conduits subtly
      const corePulse = 0.88 + 0.24 * Math.sin(time * 2.1);
      corePlasmaMat.emissiveIntensity = 2.25 * corePulse;
      coreMesh.rotation.y = time * 0.14;
      coreMesh.rotation.x = time * 0.09;
      innerCageA.rotation.z = time * 0.18;
      innerCageB.rotation.z = -time * 0.14;

      // Central core localized emitter on stellar light rig
      const coreWorld = new THREE.Vector3(
        PHAROS_NODE_CENTER.x,
        PHAROS_NODE_CENTER.y,
        PHAROS_NODE_CENTER.z + 60,
      );
      lightRig.submitEmitter(coreWorld, 0xff7028, 2.2 * corePulse, 2200);

      // Map live hardpoint vessel states onto the 6 NODE-PYLON assemblies
      const hardpointMap = new Map<string, { alive: boolean; hpRatio: number }>();
      for (let i = 0; i < state.vessels.length; i++) {
        const v = state.vessels[i];
        if (v.faction === 'drakken' && v.vesselClass === 'defense_platform') {
          hardpointMap.set(v.callsign, {
            alive: v.alive,
            hpRatio: Math.max(0, v.hp / Math.max(1, v.maxHp)),
          });
        }
      }

      for (let i = 0; i < pylonVisuals.length; i++) {
        const pv = pylonVisuals[i];
        const live = hardpointMap.get(pv.label);
        if (!live || !live.alive) {
          // Suppressed: core dark, prongs splayed open, gimbal halted
          pv.core.visible = false;
          pv.coreMat.emissiveIntensity = 0.04;
          for (let pr = 0; pr < pv.prongs.length; pr++) {
            const pAng = (pr / 3) * Math.PI * 2;
            pv.prongs[pr].rotation.z = -Math.cos(pAng) * 0.72;
            pv.prongs[pr].rotation.x = Math.sin(pAng) * 0.72;
          }
          continue;
        }

        pv.core.visible = true;
        const damaged = live.hpRatio < 0.6;
        if (damaged) {
          const flicker = 0.45 + 0.55 * Math.max(0, Math.sin(time * 18.0 + i * 3.1));
          pv.coreMat.color.setHex(0xff5248);
          pv.coreMat.emissive.setHex(0xff222a);
          pv.coreMat.emissiveIntensity = 1.4 + flicker * 1.9;
          pv.gimbal.rotation.z = time * 2.4 * (i % 2 === 0 ? 1 : -1);
          pv.core.scale.setScalar(0.9 + flicker * 0.25);
          if (i < 3) {
            lightRig.submitEmitter(pv.worldPos, 0xff3b30, 1.45 * flicker, 950);
          }
        } else {
          const steady = 0.9 + 0.14 * Math.sin(time * 2.8 + i * 1.7);
          pv.coreMat.color.setHex(0xffa64b);
          pv.coreMat.emissive.setHex(0xff5a22);
          pv.coreMat.emissiveIntensity = 1.75 * steady;
          pv.gimbal.rotation.z = time * 0.65 * (i % 2 === 0 ? 1 : -1);
          pv.core.scale.setScalar(1.0);
          if (i < 2) {
            lightRig.submitEmitter(pv.worldPos, 0xff7830, 1.05 * steady, 850);
          }
        }
        for (let pr = 0; pr < pv.prongs.length; pr++) {
          const pAng = (pr / 3) * Math.PI * 2;
          pv.prongs[pr].rotation.z = -Math.cos(pAng) * 0.22;
          pv.prongs[pr].rotation.x = Math.sin(pAng) * 0.22;
        }
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
