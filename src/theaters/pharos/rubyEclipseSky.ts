import * as THREE from 'three';
import {
  PHAROS_ECLIPSE_DIR,
  PHAROS_ECLIPSE_POS,
  PHAROS_HARDPOINT_OFFSETS,
  PHAROS_NODE_CENTER,
  PHAROS_OBSERVATORY_SITE,
} from '../../sim/pharosSystem';
import type { SimulationState } from '../../sim/types';
import { hash01 } from '../../visual/fx';
import { type StellarLightRig } from '../../visual/lightRig';

export interface PharosSkyHandle {
  group: THREE.Group;
  /**
   * Radius of the solid occulting world (metres). Read-only downstream fact, kept
   * here so screen-space lensing is sized from the mesh instead of a typed-in
   * constant: the corona chromosphere ring peaks at 0.345 of a 5,400 m billboard
   * (931.5 m from centre), which sits just inside this limb, so 0.991 of the disk
   * radius is where the visible glint actually is.
   */
  eclipseOccultRadius: number;
  setOverlayVisible(visible: boolean): void;
  update(time: number, state: SimulationState, cameraPos?: THREE.Vector3): void;
  dispose(): void;
}

function buildAngularRubbleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // Quantize vertices to deterministic craggy polyhedral plates
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key =
      Math.round((x + 2) * 37) * 73856093 ^
      Math.round((y + 2) * 41) * 19349663 ^
      Math.round((z + 2) * 43) * 83492791;
    const facetScale = 0.72 + hash01(key) * 0.56;
    pos.setXYZ(
      i,
      x * facetScale * 1.18,
      y * facetScale * 0.78,
      z * facetScale * 1.05,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPharosRubyEclipseSky(lightRig: StellarLightRig): PharosSkyHandle {
  const group = new THREE.Group();
  group.name = 'PHAROS_SKY_AND_RUBY_ECLIPSE';

  const disposables: { dispose(): void }[] = [];

  // 1. Dual-Tone Pharos Nebula Sky Dome (crimson-ruby toward eclipse vs indigo-violet opposite)
  const skyGeo = new THREE.SphereGeometry(19000, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEclipseDir: { value: new THREE.Vector3(PHAROS_ECLIPSE_DIR.x, PHAROS_ECLIPSE_DIR.y, PHAROS_ECLIPSE_DIR.z) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uEclipseDir;
      varying vec3 vDir;

      float trigFbm(vec3 p) {
        float n = 0.0;
        n += 0.52 * sin(p.x * 3.1 + sin(p.y * 2.4 - p.z * 1.8));
        n += 0.30 * cos(p.y * 5.7 + sin(p.z * 4.3 + p.x * 3.1));
        n += 0.18 * sin(p.z * 9.2 - cos(p.x * 7.4 + p.y * 6.2));
        return n * 0.5 + 0.5;
      }

      float hash3(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 d = normalize(vDir);
        float sunDot = dot(d, normalize(uEclipseDir));
        float rubySide = smoothstep(-0.22, 0.62, sunDot);

        float cloudA = trigFbm(d * 2.2 + vec3(0.0, uTime * 0.002, 0.0));
        float cloudB = trigFbm(d * 4.6 - vec3(1.4, 0.7, 2.1));
        float wisps = smoothstep(0.28, 0.86, cloudA * 0.65 + cloudB * 0.35);

        // Dark dust lane cutting diagonally across the Pharos nebula
        float planeDist = abs(d.y - 0.14 * d.x + 0.09 * sin(d.z * 4.0));
        float dustRift = exp(-planeDist * 6.5) * (0.45 + 0.55 * cloudB);

        // Indigo/violet void hemisphere
        vec3 indigoDeep = vec3(0.015, 0.018, 0.048);
        vec3 violetCloud = vec3(0.085, 0.052, 0.185);
        vec3 indigoMix = mix(indigoDeep, violetCloud, wisps * 0.72);

        // Ruby/crimson nebula hemisphere facing the eclipsed star
        vec3 rubyDeep = vec3(0.065, 0.014, 0.032);
        vec3 rubyCloud = vec3(0.32, 0.048, 0.098);
        vec3 rubyEmber = vec3(0.46, 0.12, 0.09);
        vec3 rubyMix = mix(rubyDeep, rubyCloud, wisps * 0.85);
        rubyMix = mix(rubyMix, rubyEmber, smoothstep(0.45, 0.98, sunDot) * 0.58 * wisps);

        vec3 col = mix(indigoMix, rubyMix, rubySide);

        // Carve rich dark nebular dust lane contrast
        col *= 1.0 - dustRift * 0.56;

        // Crisp subtle distant starfield pinpoints (suppressed near glare & inside dust lane)
        vec3 starCell = floor(d * 240.0);
        float rnd = hash3(starCell);
        if (rnd > 0.992) {
          vec3 cellFrac = fract(d * 240.0) - 0.5;
          float dCell = length(cellFrac);
          float starPoint = smoothstep(0.24, 0.02, dCell);
          float twinkle = 0.72 + 0.28 * sin(uTime * 1.4 + rnd * 120.0);
          float starVis = (1.0 - smoothstep(0.55, 0.92, sunDot)) * (1.0 - dustRift * 0.7);
          vec3 starCol = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.62, 0.56), fract(rnd * 97.3));
          col += starCol * starPoint * twinkle * starVis * 0.85;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'PHAROS_NEBULA_SKY';
  skyDome.renderOrder = -20;
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2. The Ruby Eclipse (occulting dark world + blazing solar corona billboard behind it)
  const eclipseGroup = new THREE.Group();
  eclipseGroup.name = 'PHAROS_RUBY_ECLIPSE';
  eclipseGroup.position.set(PHAROS_ECLIPSE_POS.x, PHAROS_ECLIPSE_POS.y, PHAROS_ECLIPSE_POS.z);

  const coronaGeo = new THREE.PlaneGeometry(5400, 5400);
  const coronaMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 0.98) discard;
        float ang = atan(vUv.y, vUv.x);

        // Solar flares & coronal streamers bursting behind the occulting edge (occ radius ~0.34 in UV)
        float flare1 = sin(ang * 5.0 + uTime * 0.18) * 0.5 + 0.5;
        float flare2 = cos(ang * 9.0 - uTime * 0.27 + sin(ang * 3.0)) * 0.5 + 0.5;
        float prominence = 0.76 + 0.24 * (flare1 * 0.6 + flare2 * 0.4);

        // Blazing ruby chromosphere ring right around the dark limb
        float ring = exp(-pow((r - 0.345) / 0.042, 2.0)) * (1.25 + 0.35 * flare1);
        float innerHalo = exp(-max(0.0, r - 0.33) * 6.2) * prominence;
        float outerGlow = exp(-max(0.0, r - 0.32) * 2.75) * smoothstep(0.96, 0.38, r);

        vec3 coreFire = vec3(1.0, 0.52, 0.28);
        vec3 rubyPlasma = vec3(0.98, 0.14, 0.22);
        vec3 crimsonMist = vec3(0.45, 0.03, 0.12);

        vec3 col = crimsonMist * outerGlow * 0.95
                 + rubyPlasma * innerHalo * 1.15
                 + coreFire * ring * 1.45;
        float alpha = clamp(outerGlow * 0.85 + innerHalo * 0.92 + ring, 0.0, 1.0);
        // Smoothly taper inside the occulted disk so back face never leaks
        alpha *= smoothstep(0.24, 0.34, r);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.renderOrder = -12;
  eclipseGroup.add(coronaMesh);

  // Pitch-dark eclipsing world sphere with faint ember-lit terminator crescent & silhouette rim
  const occultGeo = new THREE.SphereGeometry(940, 48, 32);
  const occultMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vPosW);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 4.4);
        // Irregular eclipsed atmospheric flare around limb
        float limbNoise = 0.78 + 0.22 * sin(vLocalPos.x * 11.0 + vLocalPos.y * 9.0 + uTime * 0.22);
        vec3 core = vec3(0.012, 0.008, 0.018);
        vec3 chromoRim = vec3(1.0, 0.24, 0.18) * rim * 1.45 * limbNoise;
        gl_FragColor = vec4(core + chromoRim, 1.0);
      }
    `,
  });
  const occultMesh = new THREE.Mesh(occultGeo, occultMat);
  occultMesh.renderOrder = -11;
  eclipseGroup.add(occultMesh);
  group.add(eclipseGroup);
  disposables.push(coronaGeo, coronaMat, occultGeo, occultMat);

  // 3. PHAROS_ORBITAL_RUBBLE — ~260 angular metallic/basaltic orbital boulders/fragments
  const RUBBLE_COUNT = 260;
  const rubbleGeo = buildAngularRubbleGeometry();
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.64,
    envMapIntensity: 0.55,
  });
  lightRig.injectInto(rubbleMat);

  const rubbleInst = new THREE.InstancedMesh(rubbleGeo, rubbleMat, RUBBLE_COUNT);
  rubbleInst.name = 'PHAROS_ORBITAL_RUBBLE';

  const rubbleData: {
    pos: THREE.Vector3;
    rot: THREE.Euler;
    spin: THREE.Vector3;
    scale: THREE.Vector3;
  }[] = [];

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const nodePos = new THREE.Vector3(PHAROS_NODE_CENTER.x, PHAROS_NODE_CENTER.y, PHAROS_NODE_CENTER.z);
  const obsPos = new THREE.Vector3(PHAROS_OBSERVATORY_SITE.x, PHAROS_OBSERVATORY_SITE.y, PHAROS_OBSERVATORY_SITE.z);
  const eclipseRay = new THREE.Vector3(
    PHAROS_ECLIPSE_POS.x - obsPos.x,
    PHAROS_ECLIPSE_POS.y - obsPos.y,
    PHAROS_ECLIPSE_POS.z - obsPos.z,
  ).normalize();
  const obsToCand = new THREE.Vector3();

  let placed = 0;
  for (let seed = 0; placed < RUBBLE_COUNT && seed < 3600; seed++) {
    const theta = hash01(seed * 73 + 11) * Math.PI * 2;
    const radius = 1120 + hash01(seed * 97 + 23) * 2450;
    const yOff = (hash01(seed * 131 + 37) - 0.5) * 1480;
    const px = nodePos.x + Math.cos(theta) * radius;
    const py = nodePos.y + yOff;
    const pz = nodePos.z + Math.sin(theta) * radius;
    const cand = new THREE.Vector3(px, py, pz);

    // Keep foreground around observatory camera & close fractures completely clear
    if (cand.distanceTo(obsPos) < 820) continue;
    // Keep Observatory -> Ruby Eclipse solar corona silhouette clear of blocking boulders
    obsToCand.subVectors(cand, obsPos).normalize();
    if (obsToCand.dot(eclipseRay) > 0.968) continue;

    // Keep main navigation tunnel & ring halo clear
    const toNode = cand.clone().sub(nodePos);
    if (toNode.length() < 1040) continue;
    if (Math.hypot(cand.x - nodePos.x, cand.y - nodePos.y) < 380 && Math.abs(cand.z - nodePos.z) < 1650) {
      continue;
    }

    const sBase = 6 + Math.pow(hash01(seed * 193 + 41), 2.1) * 32;
    const sx = sBase * (0.8 + hash01(seed * 211 + 5) * 0.85);
    const sy = sBase * (0.45 + hash01(seed * 227 + 7) * 0.65);
    const sz = sBase * (0.75 + hash01(seed * 239 + 9) * 0.75);

    const rot = new THREE.Euler(
      hash01(seed * 251 + 13) * Math.PI * 2,
      hash01(seed * 263 + 17) * Math.PI * 2,
      hash01(seed * 277 + 19) * Math.PI * 2,
    );
    const spin = new THREE.Vector3(
      (hash01(seed * 283 + 29) - 0.5) * 0.08,
      (hash01(seed * 293 + 31) - 0.5) * 0.08,
      (hash01(seed * 307 + 37) - 0.5) * 0.08,
    );

    rubbleData.push({ pos: cand, rot, spin, scale: new THREE.Vector3(sx, sy, sz) });

    dummy.position.copy(cand);
    dummy.rotation.copy(rot);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rubbleInst.setMatrixAt(placed, dummy.matrix);

    const tint = hash01(seed * 313 + 43);
    if (tint < 0.55) {
      tmpColor.setRGB(0.05 + tint * 0.04, 0.045 + tint * 0.035, 0.068 + tint * 0.04); // dark obsidian basalt
    } else if (tint < 0.88) {
      tmpColor.setRGB(0.09 + tint * 0.03, 0.075 + tint * 0.025, 0.095 + tint * 0.03); // dark gunmetal hull scrap
    } else {
      tmpColor.setRGB(0.11, 0.058, 0.068); // deep iron slag
    }
    rubbleInst.setColorAt(placed, tmpColor);
    placed++;
  }
  rubbleInst.count = placed;
  rubbleInst.instanceMatrix.needsUpdate = true;
  if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
  group.add(rubbleInst);
  disposables.push(rubbleGeo, rubbleMat);

  // 4. Tactical Assault Corridor & Hardpoint Target Overlay ('P' Key)
  const overlayGroup = new THREE.Group();
  overlayGroup.name = 'PHAROS_TACTICAL_OVERLAY';
  overlayGroup.visible = false;

  const corridorMat = new THREE.LineBasicMaterial({
    color: 0xffaa52,
    transparent: true,
    opacity: 0.45,
  });
  const corridorPts = [
    // Flank West Assault Vector
    new THREE.Vector3(-1250, 1240, 1450),
    new THREE.Vector3(-760, 1240, -340),
    // Center Dorsal Strike Vector
    new THREE.Vector3(0, 1980, 1520),
    new THREE.Vector3(0, 1960, -300),
    // Flank East Assault Vector
    new THREE.Vector3(1220, 1180, 1420),
    new THREE.Vector3(760, 1160, -340),
  ];
  const corridorGeo = new THREE.BufferGeometry().setFromPoints(corridorPts);
  const corridorLines = new THREE.LineSegments(corridorGeo, corridorMat);
  overlayGroup.add(corridorLines);
  disposables.push(corridorGeo, corridorMat);

  // 6 Pylon Lock Reticle Rings synced dynamically to live hardpoint HP
  const reticleGeo = new THREE.RingGeometry(48, 56, 24);
  const reticleEntries: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    label: string;
    worldPos: THREE.Vector3;
  }[] = [];

  for (const hp of PHAROS_HARDPOINT_OFFSETS) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xffb65c,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(reticleGeo, rMat);
    const wp = new THREE.Vector3(
      PHAROS_NODE_CENTER.x + hp.offset.x,
      PHAROS_NODE_CENTER.y + hp.offset.y,
      PHAROS_NODE_CENTER.z + hp.offset.z,
    );
    mesh.position.copy(wp);
    overlayGroup.add(mesh);
    reticleEntries.push({ mesh, mat: rMat, label: hp.label, worldPos: wp });
    disposables.push(rMat);
  }
  disposables.push(reticleGeo);
  group.add(overlayGroup);

  const toCamDir = new THREE.Vector3();

  return {
    group,
    eclipseOccultRadius: 940,
    setOverlayVisible(visible: boolean) {
      overlayGroup.visible = visible;
    },
    update(time: number, state: SimulationState, cameraPos?: THREE.Vector3) {
      skyMat.uniforms.uTime.value = time;
      coronaMat.uniforms.uTime.value = time;
      occultMat.uniforms.uTime.value = time;

      if (cameraPos) {
        // Place the corona billboard directly behind the occulting sphere along camera->eclipse ray
        toCamDir.subVectors(cameraPos, eclipseGroup.position).normalize();
        coronaMesh.position.copy(toCamDir).multiplyScalar(-160);
        coronaMesh.lookAt(cameraPos);
      }

      // Deterministic gentle zero-g tumble on orbital boulders
      for (let i = 0; i < rubbleData.length; i++) {
        const rd = rubbleData[i];
        dummy.position.copy(rd.pos);
        dummy.rotation.set(
          rd.rot.x + rd.spin.x * time,
          rd.rot.y + rd.spin.y * time,
          rd.rot.z + rd.spin.z * time,
        );
        dummy.scale.copy(rd.scale);
        dummy.updateMatrix();
        rubbleInst.setMatrixAt(i, dummy.matrix);
      }
      rubbleInst.instanceMatrix.needsUpdate = true;

      if (overlayGroup.visible) {
        const vesselsByCallsign = new Map<string, { alive: boolean; hpRatio: number }>();
        for (let i = 0; i < state.vessels.length; i++) {
          const v = state.vessels[i];
          if (v.faction === 'drakken' && v.vesselClass === 'defense_platform') {
            vesselsByCallsign.set(v.callsign, {
              alive: v.alive,
              hpRatio: Math.max(0, v.hp / Math.max(1, v.maxHp)),
            });
          }
        }
        for (let i = 0; i < reticleEntries.length; i++) {
          const re = reticleEntries[i];
          const live = vesselsByCallsign.get(re.label);
          if (cameraPos) re.mesh.lookAt(cameraPos);
          if (!live || !live.alive) {
            re.mat.color.setHex(0x4b5563);
            re.mat.opacity = 0.25;
            re.mesh.scale.setScalar(0.65);
          } else if (live.hpRatio < 0.65) {
            re.mat.color.setHex(0xff4b5c);
            re.mat.opacity = 0.85;
            re.mesh.scale.setScalar(0.92 + 0.14 * Math.sin(time * 6.0 + i));
          } else {
            re.mat.color.setHex(0xffb65c);
            re.mat.opacity = 0.72;
            re.mesh.scale.setScalar(1.0 + 0.08 * Math.sin(time * 2.4 + i));
          }
        }
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
