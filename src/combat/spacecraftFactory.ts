import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  ChunkPartKind,
  DebrisChunkState,
  SimulationState,
  VesselState,
} from '../sim/types';
import type { StellarLightRig } from '../visual/lightRig';

function prepareForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function buildInterceptorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Swept angular delta dart + ventral keel + twin lance barrels
  const body = new THREE.ConeGeometry(1.8, 12, 4);
  body.rotateX(Math.PI / 2);
  body.scale(1.6, 0.42, 1.0);
  parts.push(prepareForMerge(body));
  body.dispose();

  for (const side of [-1, 1]) {
    const wing = new THREE.BoxGeometry(3.2, 0.22, 4.6);
    wing.translate(side * 2.1, -0.08, -1.6);
    wing.rotateY(side * -0.25);
    parts.push(prepareForMerge(wing));
    wing.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildLineFrigateGeometry(): THREE.BufferGeometry {
  // Derived from donor adm_aegis_frigate: faceted spear hull + twin lateral rail lances
  const parts: THREE.BufferGeometry[] = [];
  const hull = new THREE.ConeGeometry(4.2, 26, 4);
  hull.rotateX(Math.PI / 2);
  hull.scale(1.25, 0.56, 1.0);
  parts.push(prepareForMerge(hull));
  hull.dispose();

  const dorsal = new THREE.BoxGeometry(3.4, 2.2, 9.5);
  dorsal.translate(0, 1.4, -2.8);
  parts.push(prepareForMerge(dorsal));
  dorsal.dispose();

  for (const side of [-1, 1]) {
    const lance = new THREE.BoxGeometry(1.1, 1.3, 17.5);
    lance.translate(side * 4.8, 0.2, 3.2);
    parts.push(prepareForMerge(lance));
    lance.dispose();

    const engine = new THREE.CylinderGeometry(1.0, 1.2, 5.0, 8);
    engine.rotateX(Math.PI / 2);
    engine.translate(side * 2.6, 0, -10.5);
    parts.push(prepareForMerge(engine));
    engine.dispose();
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
  parts.push(prepareForMerge(spine));
  spine.dispose();

  const ringA = new THREE.TorusGeometry(8.2, 1.35, 8, 20);
  ringA.translate(0, 0, 7.5);
  parts.push(prepareForMerge(ringA));
  ringA.dispose();

  const ringB = new THREE.TorusGeometry(6.8, 1.15, 8, 20);
  ringB.translate(0, 0, -5.5);
  parts.push(prepareForMerge(ringB));
  ringB.dispose();

  for (const side of [-1, 1]) {
    const rad = new THREE.BoxGeometry(12.5, 0.55, 7.5);
    rad.translate(side * 8.5, 0, -12.5);
    parts.push(prepareForMerge(rad));
    rad.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildFreighterGeometry(): THREE.BufferGeometry {
  // Derived from donor civ_bulk_freighter: truss + 6 cargo pods + dorsal bridge
  const parts: THREE.BufferGeometry[] = [];
  const truss = new THREE.BoxGeometry(3.8, 3.2, 34);
  parts.push(prepareForMerge(truss));
  truss.dispose();

  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const pod = new THREE.BoxGeometry(5.2, 4.8, 7.4);
      pod.translate(side * 5.0, 0, 9.0 - i * 8.6);
      parts.push(prepareForMerge(pod));
      pod.dispose();
    }
  }
  const bridge = new THREE.BoxGeometry(6.0, 4.2, 5.4);
  bridge.translate(0, 3.4, 15.2);
  parts.push(prepareForMerge(bridge));
  bridge.dispose();

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildBastionPlatformGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.OctahedronGeometry(14, 0);
  parts.push(prepareForMerge(core));
  core.dispose();
  const ring = new THREE.TorusGeometry(26, 2.2, 6, 18);
  ring.rotateX(Math.PI / 2);
  parts.push(prepareForMerge(ring));
  ring.dispose();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const pylon = new THREE.BoxGeometry(3.6, 22, 3.6);
    pylon.translate(Math.cos(a) * 26, 0, Math.sin(a) * 26);
    parts.push(prepareForMerge(pylon));
    pylon.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildDrakkenNodeGeometry(): THREE.BufferGeometry {
  // Angular mineral-crystalline Drakken weather relay / triad spire
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.OctahedronGeometry(9.5, 0);
  core.scale(0.85, 1.9, 0.85);
  parts.push(prepareForMerge(core));
  core.dispose();

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fin = new THREE.ConeGeometry(3.2, 22, 4);
    fin.translate(Math.cos(a) * 11, 2, Math.sin(a) * 11);
    parts.push(prepareForMerge(fin));
    fin.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function createChunkSectionGeometry(partKind: ChunkPartKind): THREE.BufferGeometry {
  switch (partKind) {
    case 'prow': {
      const g = new THREE.ConeGeometry(11.5, 26, 4);
      g.rotateX(Math.PI / 2);
      g.scale(1.15, 0.65, 1.0);
      return g;
    }
    case 'spine_fore':
      return new THREE.BoxGeometry(15, 11, 24);
    case 'spine_aft':
      return new THREE.BoxGeometry(16, 12, 26);
    case 'port_wing':
    case 'starboard_wing':
      return new THREE.BoxGeometry(20, 4.2, 24);
    case 'citadel':
      return new THREE.BoxGeometry(9.5, 14, 15);
  }
}

interface CapitalShipRig {
  vesselId: number;
  root: THREE.Group;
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
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
}

export interface FleetVisualEngine {
  group: THREE.Group;
  update(state: SimulationState, alpha: number): void;
  dispose(): void;
}

export function createFleetVisualEngine(lightRig: StellarLightRig): FleetVisualEngine {
  const group = new THREE.Group();
  group.name = 'FLEET_AND_DESTRUCTION_VISUALS';
  const disposables: { dispose(): void }[] = [];

  // Shared materials for instanced small/medium craft
  const admHullMat = new THREE.MeshStandardMaterial({
    color: 0x3b485b,
    roughness: 0.38,
    metalness: 0.82,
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
    color: 0x263949,
    emissive: 0x38b6ff,
    emissiveIntensity: 0.9,
    roughness: 0.32,
    metalness: 0.55,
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

  // Selection Rings (InstancedMesh)
  const selRingGeo = new THREE.RingGeometry(0.86, 1.0, 32);
  selRingGeo.rotateX(-Math.PI / 2);
  const selRingMat = new THREE.MeshBasicMaterial({
    color: 0x62d9ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const selInst = new THREE.InstancedMesh(selRingGeo, selRingMat, 360);
  selInst.count = 0;
  selInst.frustumCulled = false;
  selInst.name = 'FLEET_SELECTION_RINGS';
  group.add(selInst);
  disposables.push(selRingGeo, selRingMat);

  // Pooled Volumetric Combat Beam Streaks
  const boltGeo = new THREE.CylinderGeometry(0.35, 0.35, 1.0, 6);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const boltInst = new THREE.InstancedMesh(boltGeo, boltMat, 96);
  boltInst.count = 0;
  boltInst.frustumCulled = false;
  boltInst.name = 'FLEET_COMBAT_BEAMS';
  group.add(boltInst);
  disposables.push(boltGeo, boltMat);

  // Pooled Thruster Plumes & Atmospheric Re-entry Streaks
  const plumeGeo = new THREE.ConeGeometry(1.0, 4.5, 6);
  plumeGeo.rotateX(-Math.PI / 2);
  plumeGeo.translate(0, 0, -2.25);
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plumeInst = new THREE.InstancedMesh(plumeGeo, plumeMat, 420);
  plumeInst.count = 0;
  plumeInst.frustumCulled = false;
  plumeInst.name = 'FLEET_THRUSTER_AND_REENTRY_PLUMES';
  group.add(plumeInst);
  disposables.push(plumeGeo, plumeMat);

  // Modular 6-section Capital Cruisers (adm_bastion_cruiser evolved)
  const capRigs = new Map<number, CapitalShipRig>();
  const chunkGeos: Record<ChunkPartKind, THREE.BufferGeometry> = {
    prow: createChunkSectionGeometry('prow'),
    spine_fore: createChunkSectionGeometry('spine_fore'),
    spine_aft: createChunkSectionGeometry('spine_aft'),
    port_wing: createChunkSectionGeometry('port_wing'),
    starboard_wing: createChunkSectionGeometry('starboard_wing'),
    citadel: createChunkSectionGeometry('citadel'),
  };
  Object.values(chunkGeos).forEach((g) => disposables.push(g));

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
    prow.position.set(0, 0, 34);
    const spineFore = new THREE.Mesh(chunkGeos.spine_fore, armorMat);
    spineFore.position.set(0, 0, 11);
    const spineAft = new THREE.Mesh(chunkGeos.spine_aft, armorMat);
    spineAft.position.set(0, 0, -16);
    const citadel = new THREE.Mesh(chunkGeos.citadel, trimMat);
    citadel.position.set(0, 10, -4);

    // Fracture rupture seam glowing ring between fore and aft hull
    const seamGeo = new THREE.BoxGeometry(17.5, 13.5, 2.2);
    const seamGlow = new THREE.Mesh(seamGeo, seamMat);
    seamGlow.position.set(0, 0, -2.5);

    const portWing = new THREE.Group();
    portWing.position.set(-18, 0, -9);
    const portHull = new THREE.Mesh(chunkGeos.port_wing, armorMat);
    const engineGeo = new THREE.CylinderGeometry(2.8, 3.6, 12, 10);
    engineGeo.rotateX(Math.PI / 2);
    const portGlow = new THREE.Mesh(engineGeo, portMat);
    portGlow.position.set(0, 0, -16);
    portWing.add(portHull, portGlow);

    const starboardWing = new THREE.Group();
    starboardWing.position.set(18, 0, -9);
    const stbdHull = new THREE.Mesh(chunkGeos.starboard_wing, armorMat);
    const starboardGlow = new THREE.Mesh(engineGeo, stbdMat);
    starboardGlow.position.set(0, 0, -16);
    starboardWing.add(stbdHull, starboardGlow);

    root.add(prow, spineFore, spineAft, citadel, seamGlow, portWing, starboardWing);
    group.add(root);

    disposables.push(armorMat, trimMat, portMat, stbdMat, seamMat, seamGeo, engineGeo);

    return {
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

  return {
    group,
    update(state, alpha) {
      let nInt = 0;
      let nLine = 0;
      let nLiner = 0;
      let nFreight = 0;
      let nPlat = 0;
      let nDrk = 0;
      let nSel = 0;
      let nPlume = 0;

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
          const ringScale = v.radius * 1.35;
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
              ? 4.6
              : v.vesselClass === 'evac_liner' || v.vesselClass === 'freighter'
                ? 2.8
                : v.vesselClass === 'line'
                  ? 2.1
                  : 1.05;
          const pBack = v.vesselClass === 'capital' ? -24 : v.vesselClass === 'evac_liner' ? -19 : -7;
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
          // Restore dummy transform for ship instance switch below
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
            if (nPlat < 16) platInst.setMatrixAt(nPlat++, dummy.matrix);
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

            // Component damage visual state
            const comp = v.components;
            if (comp) {
              rig.portMat.color.setHex(comp.port_engine.destroyed ? 0x221818 : 0x56bfff);
              rig.stbdMat.color.setHex(comp.starboard_engine.destroyed ? 0x221818 : 0x56bfff);
              rig.citadel.visible = !comp.sensors.destroyed || Math.sin(state.simTime * 15) > 0;
              const fracGlow =
                v.destructionStage === 'fracture'
                  ? 0.95
                  : v.destructionStage === 'localized_rupture'
                    ? 0.45
                    : 0.0;
              rig.seamMat.opacity = fracGlow;
              if (fracGlow > 0.2) {
                lightRig.submitEmitter(interpPos, 0xff7b29, fracGlow * 2.2, 850);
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

      for (const m of [intInst, lineInst, linerInst, freightInst, platInst, drkInst, selInst]) {
        m.instanceMatrix.needsUpdate = true;
      }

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
        boltColor.setHex(b.colorHex).multiplyScalar(1.3 - 0.8 * (b.age / b.duration));
        boltInst.setColorAt(i, boltColor);
      }
      boltInst.instanceMatrix.needsUpdate = true;
      if (boltInst.instanceColor) boltInst.instanceColor.needsUpdate = true;

      // Sync Detached Structural Wreckage Chunks + Dynamic Atmospheric Re-entry Lighting
      const seenChunks = new Set<number>();
      for (let i = 0; i < state.chunks.length; i++) {
        const c: DebrisChunkState = state.chunks[i];
        seenChunks.add(c.id);
        let vis = activeDebris.get(c.id);
        if (!vis) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0x2c3442,
            emissive: new THREE.Color(0xff5a18),
            emissiveIntensity: 0.9,
            roughness: 0.55,
            metalness: 0.65,
          });
          lightRig.injectInto(mat);
          const mesh = new THREE.Mesh(chunkGeos[c.partKind], mat);
          mesh.name = `DEBRIS_CHUNK_${c.id}_${c.partKind}`;
          group.add(mesh);
          vis = { chunkId: c.id, mesh, material: mat };
          activeDebris.set(c.id, vis);
        }

        vis.mesh.position.set(
          c.prevPosition.x + (c.position.x - c.prevPosition.x) * alpha,
          c.prevPosition.y + (c.position.y - c.prevPosition.y) * alpha,
          c.prevPosition.z + (c.position.z - c.prevPosition.z) * alpha,
        );
        vis.mesh.rotation.set(c.rotation.x, c.rotation.y, c.rotation.z);
        vis.mesh.scale.setScalar(c.scale);
        vis.material.emissiveIntensity = c.heat * 3.4;

        // Incandescent atmospheric re-entry trail cone opposite velocity
        if (nPlume < 420 && c.inAtmosphere && !c.impacted && c.heat > 0.25) {
          const vel = new THREE.Vector3(c.velocity.x, c.velocity.y, c.velocity.z);
          if (vel.lengthSq() > 1) {
            vel.normalize();
            dummy.position.copy(vis.mesh.position);
            dummy.lookAt(vis.mesh.position.clone().add(vel));
            const s = 9 * c.scale * c.heat;
            dummy.scale.set(s, s, s * 3.6);
            dummy.updateMatrix();
            plumeInst.setMatrixAt(nPlume, dummy.matrix);
            boltColor.setHex(0xff7728).multiplyScalar(0.8 + c.heat * 0.8);
            plumeInst.setColorAt(nPlume, boltColor);
            nPlume++;
          }
        }

        // Large burning sections actively illuminate surrounding clouds and terrain!
        if (c.heat > 0.28 && c.scale >= 1.0) {
          lightRig.submitEmitter(vis.mesh.position, 0xff6e24, c.heat * 2.8, 1300);
        }
      }
      for (const [id, vis] of activeDebris.entries()) {
        if (!seenChunks.has(id)) {
          group.remove(vis.mesh);
          vis.material.dispose();
          activeDebris.delete(id);
        }
      }

      plumeInst.count = nPlume;
      plumeInst.instanceMatrix.needsUpdate = true;
      if (plumeInst.instanceColor) plumeInst.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const vis of activeDebris.values()) {
        group.remove(vis.mesh);
        vis.material.dispose();
      }
      activeDebris.clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
