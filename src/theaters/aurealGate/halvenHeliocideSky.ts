import * as THREE from 'three';
import { AUREAL_GATE_CENTER, AUREAL_STAR_POS } from '../../sim/aurealSystem';
import type { SimulationState } from '../../sim/types';
import { hash01 } from '../../visual/fx';

export interface HalvenSkyHandle {
  group: THREE.Group;
  setSchematicVisible(visible: boolean): void;
  update(time: number, state: SimulationState, cameraPos?: THREE.Vector3): void;
  dispose(): void;
}

function buildCurvedExtractionGeo(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments = 36,
): THREE.BufferGeometry {
  const pts = curve.getPoints(segments);
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const forwardRef = new THREE.Vector3(0, 0, 1);
  const side = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    tangent.copy(curve.getTangent(i / segments)).normalize();
    side.crossVectors(tangent, forwardRef);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();

    const halfW = width * 0.5 * (1.0 - (i / segments) * 0.35);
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
  return geo;
}

export function createHalvenHeliocideSky(): HalvenSkyHandle {
  const group = new THREE.Group();
  group.name = 'HALVEN_HELIOCIDE_SKY';

  const disposables: { dispose(): void }[] = [];

  // =========================================================================
  // 1. GALACTIC DUST SKY DOME (sapphire-charcoal with surviving bright band)
  // =========================================================================
  const skyGeo = new THREE.SphereGeometry(18500, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uDimFactor: { value: 1.0 },
      uTime: { value: 0 },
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
      uniform float uDimFactor;
      uniform float uTime;
      varying vec3 vDir;

      float trigFbm(vec3 p) {
        float n = 0.0;
        n += 0.50 * sin(p.x * 3.2 + sin(p.y * 2.5 - p.z * 1.9));
        n += 0.32 * cos(p.y * 5.6 + sin(p.z * 4.4 + p.x * 2.9));
        n += 0.18 * sin(p.z * 8.9 - cos(p.x * 6.8 + p.y * 5.7));
        return n * 0.5 + 0.5;
      }

      void main() {
        vec3 d = normalize(vDir);
        float c1 = trigFbm(d * 2.4 + vec3(uTime * 0.001, 0.0, 0.0));
        float c2 = trigFbm(d * 5.2 - vec3(1.2, 0.8, 1.7));
        float wisps = smoothstep(0.25, 0.88, c1 * 0.65 + c2 * 0.35);

        // Diagonal surviving galactic dust band (remains visible in upper-right distance)
        float bandDist = abs(d.y - 0.32 * d.x + 0.18 * d.z);
        float band = exp(-bandDist * 5.2) * (0.45 + 0.55 * wisps);

        vec3 voidNavy = vec3(0.012, 0.018, 0.044);
        vec3 deepIndigo = vec3(0.036, 0.068, 0.155);
        vec3 dustGold = vec3(0.16, 0.13, 0.11);

        vec3 col = mix(voidNavy, deepIndigo, wisps * 0.82);
        col += dustGold * band * 0.65;
        col *= uDimFactor;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'HALVEN_GALACTIC_SKY';
  skyDome.renderOrder = -24;
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // =========================================================================
  // 2. CASCADING MULTI-SPECTRAL STARFIELD (with Einstein lensing + extinction)
  // =========================================================================
  const STAR_COUNT = 3400;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  const starSize = new Float32Array(STAR_COUNT);
  const starExt = new Float32Array(STAR_COUNT);

  const spectralPalette = [
    new THREE.Color('#9bb0ff'),
    new THREE.Color('#cad7ff'),
    new THREE.Color('#f8f9ff'),
    new THREE.Color('#fff4e8'),
    new THREE.Color('#ffd2a1'),
    new THREE.Color('#ffb380'),
  ];

  for (let i = 0; i < STAR_COUNT; i++) {
    const u = hash01(i * 73 + 11) * 2 - 1;
    const phi = hash01(i * 97 + 23) * Math.PI * 2;
    const rxy = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = rxy * Math.cos(phi);
    const dy = u;
    const dz = rxy * Math.sin(phi);
    const dist = 14800;

    starPos[i * 3] = dx * dist;
    starPos[i * 3 + 1] = dy * dist;
    starPos[i * 3 + 2] = dz * dist;

    const palIdx = Math.min(
      spectralPalette.length - 1,
      Math.floor(hash01(i * 131 + 37) * spectralPalette.length),
    );
    const c = spectralPalette[palIdx];
    starCol[i * 3] = c.r;
    starCol[i * 3 + 1] = c.g;
    starCol[i * 3 + 2] = c.b;

    starSize[i] = 1.6 + Math.pow(hash01(i * 179 + 41), 2.4) * 4.4;

    // Leave upper-right diagonal galactic wedge surviving (99.0 = never extinguished), sweep others in causal order
    const unsealedCorner = dx > 0.24 && dy > 0.12 && dz < -0.15;
    starExt[i] = unsealedCorner
      ? 99.0
      : Math.min(0.96, Math.max(0.04, 0.5 + dz * 0.35 + hash01(i * 211 + 53) * 0.28));
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starCol, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aExtinction', new THREE.BufferAttribute(starExt, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uSiegeProgress: { value: 0 },
      uLensingIntensity: { value: 0 },
      uBlackHolePos: { value: new THREE.Vector3(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aExtinction;

      uniform float uSiegeProgress;
      uniform float uLensingIntensity;
      uniform vec3 uBlackHolePos;

      varying vec3 vColor;
      varying float vSize;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vSize = aSize;

        float alpha = 1.0;
        if (aExtinction < 10.0 && uSiegeProgress >= aExtinction) {
          alpha = max(0.0, 1.0 - (uSiegeProgress - aExtinction) * 6.5);
        }

        vec3 curPos = position;
        if (uLensingIntensity > 0.001) {
          vec3 bhDir = normalize(uBlackHolePos);
          vec3 sDir = normalize(position);
          float sep = acos(clamp(dot(bhDir, sDir), -1.0, 1.0));
          if (sep < 0.75) {
            float b = max(0.045, sep);
            float defl = (0.08 / b) * uLensingIntensity;
            vec3 tang = sDir - bhDir * dot(sDir, bhDir);
            if (length(tang) > 1e-4) {
              tang = normalize(tang);
              vec3 lensDir = normalize(sDir + tang * defl);
              curPos = lensDir * length(position);
            }
            if (sep < 0.055 * uLensingIntensity) alpha = 0.0;
          }
        }

        vec4 mv = modelViewMatrix * vec4(curPos, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (1400.0 / max(200.0, -mv.z)), 1.5, 9.0);
        vAlpha = alpha;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vSize;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 coord = gl_PointCoord - vec2(0.5);
        float d = length(coord) * 2.0;
        if (d > 1.0) discard;

        float edgeAA = 1.0 - smoothstep(0.75, 1.0, d);
        float core = exp(-d * d * 9.0);
        float halo = exp(-d * 3.4) * 0.38;
        float spike = 0.0;
        if (vSize > 3.2) {
          float hs = max(0.0, 1.0 - abs(coord.y) * 16.0) * max(0.0, 1.0 - abs(coord.x) * 2.4);
          float vs = max(0.0, 1.0 - abs(coord.x) * 16.0) * max(0.0, 1.0 - abs(coord.y) * 2.4);
          spike = (hs + vs) * 0.28;
        }
        float a = edgeAA * vAlpha * (core + halo + spike * 0.7);
        gl_FragColor = vec4(vColor * (core + halo + spike), clamp(a, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.name = 'HALVEN_STARFIELD';
  starPoints.renderOrder = -20;
  group.add(starPoints);
  disposables.push(starGeo, starMat);

  // =========================================================================
  // 3. PRIMARY HAL'VEN STAR -> BLACK HOLE SINGULARITY (StarCollapseShader)
  // =========================================================================
  const starGroup = new THREE.Group();
  starGroup.name = 'HALVEN_PRIMARY_STAR';
  starGroup.position.set(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z);

  const primaryStarGeo = new THREE.SphereGeometry(520, 48, 32);
  const primaryStarMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uExtraction: { value: 0 },
      uCollapse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vLocal;
      void main() {
        vLocal = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uExtraction;
      uniform float uCollapse;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vLocal;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float solarFbm(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.08 + vec3(1.7, 9.2, 4.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vPosW);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float rim = 1.0 - ndotv;

        // Multi-octave turbulent solar photosphere granulation (zero regular grid)
        float t = uTime * (0.28 + uCollapse * 2.2 + uExtraction * 0.95);
        vec3 sampleP = vLocal * 4.2 + vec3(t * 0.18, -t * 0.14, t * 0.11);
        float q = solarFbm(sampleP);
        float gran = smoothstep(0.24, 0.82, solarFbm(sampleP * 2.1 + vec3(q * 2.4)));

        float eddington = clamp(0.36 + 0.64 * pow(ndotv, 0.55), 0.22, 1.0);
        vec3 deepConvect = vec3(0.88, 0.36, 0.06);
        vec3 brightPlasma = vec3(1.0, 0.88, 0.44);
        vec3 warmGold = mix(deepConvect, brightPlasma, gran) * eddington * 1.55;

        // Starsilk cyan surface extraction fissures along plasma tears
        float fissureNoise = abs(solarFbm(vLocal * 5.6 + vec3(0.0, uTime * 0.42, 0.0)) - 0.52);
        float fissure = smoothstep(0.085, 0.0, fissureNoise) * uExtraction;
        vec3 starWithSilk = mix(warmGold, vec3(0.05, 0.95, 1.0) * 2.35, fissure * 0.92);

        // Gravitational surge -> cyan photon ring around pitch-black event horizon shadow
        vec3 surgeBlue = vec3(0.62, 0.88, 1.0) * (1.7 + gran * 1.0);
        float horizonMask = smoothstep(0.42, 0.14, rim); // dark central event horizon shadow
        float photonRing = exp(-pow((rim - 0.86) / 0.036, 2.0)) * 5.2;
        float subRing = exp(-pow((rim - 0.80) / 0.015, 2.0)) * 3.8;
        vec3 singularity = vec3(0.0, 0.78, 1.0) * pow(rim, 2.8) * 2.8
                         + vec3(0.85, 0.96, 1.0) * (photonRing + subRing);
        singularity *= (1.0 - horizonMask * 0.98);

        vec3 col = starWithSilk;
        if (uCollapse > 0.001) {
          if (uCollapse < 0.35) {
            col = mix(starWithSilk, surgeBlue, uCollapse / 0.35);
          } else {
            col = mix(surgeBlue, singularity, smoothstep(0.35, 0.75, uCollapse));
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const primaryStarMesh = new THREE.Mesh(primaryStarGeo, primaryStarMat);
  primaryStarMesh.renderOrder = -14;
  starGroup.add(primaryStarMesh);
  disposables.push(primaryStarGeo, primaryStarMat);

  // Soft Billboard Corona Halo behind Primary Star / Singularity
  const coronaGeo = new THREE.PlaneGeometry(3600, 3600);
  const coronaMat = new THREE.ShaderMaterial({
    uniforms: {
      uExtraction: { value: 0 },
      uCollapse: { value: 0 },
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
      uniform float uExtraction;
      uniform float uCollapse;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 0.98) discard;
        float ang = atan(vUv.y, vUv.x);
        float rays = 0.82 + 0.18 * sin(ang * 6.0 + uTime * 0.2);
        float glow = exp(-max(0.0, r - 0.24) * 3.6) * smoothstep(0.96, 0.25, r) * rays;

        vec3 gold = vec3(1.0, 0.62, 0.22);
        vec3 cyan = vec3(0.08, 0.82, 1.0);
        vec3 col = mix(gold, cyan, clamp(uExtraction * 0.65 + uCollapse * 0.55, 0.0, 1.0));
        float fade = glow * (0.9 - uCollapse * 0.52);
        if (fade < 0.004) discard;
        gl_FragColor = vec4(col * fade * 1.15, clamp(fade, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.renderOrder = -16;
  starGroup.add(coronaMesh);
  disposables.push(coronaGeo, coronaMat);

  // 4. Stellar Starsilk Extraction "Star-Knife" Ribbons (Plate 098)
  const extractGroup = new THREE.Group();
  extractGroup.name = 'HALVEN_EXTRACTION_RIBBONS';
  extractGroup.visible = false;

  const extractSpecs = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-420, -180, 120),
      new THREE.Vector3(-120, 260, 260),
      new THREE.Vector3(380, 860, 420),
      new THREE.Vector3(1180, 1520, 740),
      new THREE.Vector3(2150, 2080, 1080),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(380, -240, 80),
      new THREE.Vector3(160, 420, 220),
      new THREE.Vector3(-480, 1080, 440),
      new THREE.Vector3(-1340, 1460, 780),
      new THREE.Vector3(-2260, 1320, 1180),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(120, 360, 60),
      new THREE.Vector3(460, 680, -180),
      new THREE.Vector3(940, 560, -520),
      new THREE.Vector3(1560, 90, -820),
    ]),
  ];

  const extractMats: THREE.ShaderMaterial[] = [];
  for (let i = 0; i < extractSpecs.length; i++) {
    const geo = buildCurvedExtractionGeo(extractSpecs[i], i === 0 ? 130 : 78, 36);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 1 },
        uIndex: { value: i },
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
        uniform float uProgress;
        uniform float uOpacity;
        uniform float uIndex;
        varying vec2 vUv;
        void main() {
          float lenT = vUv.x;
          float widthT = abs(vUv.y - 0.5) * 2.0;
          if (lenT > uProgress) discard;
          float tip = smoothstep(uProgress, max(0.0, uProgress - 0.1), lenT);
          float coord = lenT * 190.0 - uTime * 7.0 + uIndex * 11.0;
          float bars = step(0.25, sin(coord) * 0.6 + sin(coord * 3.1) * 0.4);
          float slit = step(0.8, sin(coord * 8.5));
          float edges = smoothstep(0.74, 0.94, widthT);

          vec3 col = mix(vec3(0.0, 0.25, 0.8), vec3(0.0, 0.94, 1.0), bars);
          col = mix(col, vec3(1.0), slit * 0.85);
          col += vec3(0.0, 0.95, 1.0) * edges;

          float alpha = (0.32 + bars * 0.48 + edges * 0.4) * tip * uOpacity;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -12;
    extractGroup.add(mesh);
    extractMats.push(mat);
    disposables.push(geo, mat);
  }
  starGroup.add(extractGroup);

  // 5. Tilted Swirling Molten-Amber Accretion Funnel around Collapsed Star (Plate 098)
  const funnelGeo = new THREE.RingGeometry(240, 1980, 64, 4);
  const funnelMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        // Warp inner rim down slightly into a funnel depression
        float r = length(position.xy);
        vec3 p = position;
        p.z -= exp(-(r - 240.0) * 0.0022) * 320.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vLocal;

      void main() {
        if (uOpacity <= 0.005) discard;
        float r = length(vLocal);
        float rn = clamp((r - 240.0) / 1740.0, 0.0, 1.0);
        float ang = atan(vLocal.y, vLocal.x);

        float spiralA = sin(ang * 3.0 + rn * 18.0 - uTime * 2.4) * 0.5 + 0.5;
        float spiralB = cos(ang * 7.0 + rn * 30.0 - uTime * 3.8) * 0.5 + 0.5;
        float streaks = smoothstep(0.22, 0.88, spiralA * 0.6 + spiralB * 0.4);

        float radialMask = smoothstep(0.0, 0.08, rn) * pow(1.0 - rn, 1.65);
        vec3 outerEmber = vec3(0.85, 0.24, 0.05);
        vec3 innerAmber = vec3(1.0, 0.72, 0.26);
        vec3 cyanTouch = vec3(0.15, 0.85, 1.0);

        vec3 col = mix(innerAmber, outerEmber, smoothstep(0.05, 0.65, rn));
        col = mix(col, cyanTouch, (1.0 - smoothstep(0.0, 0.14, rn)) * 0.45);
        float alpha = radialMask * (0.28 + streaks * 0.72) * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * (0.75 + streaks * 0.9), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const funnelMesh = new THREE.Mesh(funnelGeo, funnelMat);
  funnelMesh.rotation.set(-1.12, 0.14, 0.18);
  funnelMesh.renderOrder = -13;
  funnelMesh.visible = false;
  starGroup.add(funnelMesh);
  disposables.push(funnelGeo, funnelMat);

  group.add(starGroup);

  // =========================================================================
  // 6. PHYSICAL SIEGE WALL — Pure Starless Blackness Void (Canon §4)
  // Zero lattice, zero grid, zero glowing net, zero red rings in physical sky!
  // =========================================================================
  const voidGeo = new THREE.SphereGeometry(15600, 48, 32);
  const voidMat = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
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
      uniform float uProgress;
      uniform float uTime;
      varying vec3 vDir;

      float organicMask(vec3 p) {
        float n = 0.0;
        n += 0.55 * sin(p.x * 2.9 + sin(p.y * 2.4 - p.z * 2.1) + uTime * 0.02);
        n += 0.30 * cos(p.y * 6.2 + sin(p.z * 5.3 + p.x * 3.8));
        n += 0.15 * sin(p.z * 11.4 - cos(p.x * 8.1 + p.y * 7.5));
        return n * 0.5 + 0.5;
      }

      void main() {
        if (uProgress <= 0.002) discard;
        vec3 d = normalize(vDir);

        // Preserve distant unsealed upper-right galactic corridor as observed in plate 099
        float preserveCorridor = smoothstep(0.15, 0.48, d.x) * smoothstep(0.05, 0.38, d.y) * smoothstep(0.0, -0.35, d.z);
        if (preserveCorridor > 0.62) discard;

        // Sweep irregular multi-scale boundary inward from surrounding sectors
        float n = organicMask(d * 1.45);
        float sweepDist = length(vec2(d.x, d.y));
        float threshold = (uProgress * 1.38) - (1.0 - sweepDist) * 0.25 - preserveCorridor * 0.55;
        if (n > threshold) discard;

        // Pure opaque starless absence (no glow, no mesh, no edge highlights)
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
  });
  const siegeWallMesh = new THREE.Mesh(voidGeo, voidMat);
  siegeWallMesh.name = 'HALVEN_SIEGE_WALL_VOID';
  siegeWallMesh.renderOrder = -18;
  siegeWallMesh.visible = false;
  group.add(siegeWallMesh);
  disposables.push(voidGeo, voidMat);

  // =========================================================================
  // 7. DISTANT SINGULARITY WELLS IN VOID SECTOR (Plate 099)
  // =========================================================================
  const wellsGroup = new THREE.Group();
  wellsGroup.name = 'HALVEN_DISTANT_WELLS';
  wellsGroup.visible = false;

  const wellGeo = new THREE.PlaneGeometry(1, 1);
  const wellMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 0.98) discard;
        float ang = atan(vUv.y, vUv.x);
        float glint = 0.72 + 0.28 * cos(ang * 2.0 + 0.7);
        float coreBlack = smoothstep(0.32, 0.16, r);
        float rimGlow = exp(-pow((r - 0.34) / 0.085, 2.0)) * glint * smoothstep(0.95, 0.36, r);
        vec3 swirlCol = vec3(0.36, 0.48, 0.85) * rimGlow * 0.55 * uOpacity;
        float alpha = max(coreBlack * 0.9, rimGlow * 0.42) * uOpacity;
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(mix(swirlCol, vec3(0.0), coreBlack), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const wellMeshes: THREE.Mesh[] = [];
  for (let w = 0; w < 22; w++) {
    const phi = -Math.PI * 0.85 + hash01(w * 67 + 9) * Math.PI * 0.75;
    const elev = (hash01(w * 83 + 17) - 0.48) * 0.92;
    const dx = Math.cos(phi) * Math.cos(elev);
    const dy = Math.sin(elev);
    const dz = Math.sin(phi) * Math.cos(elev);
    // Keep away from the preserved bright galactic corridor
    if (dx > 0.22 && dy > 0.1) continue;
    const r = 9800 + hash01(w * 101 + 23) * 2400;
    const size = 460 + hash01(w * 127 + 31) * 780;

    const wm = new THREE.Mesh(wellGeo, wellMat);
    wm.position.set(dx * r, dy * r, dz * r);
    wm.scale.setScalar(size);
    wm.renderOrder = -11;
    wellsGroup.add(wm);
    wellMeshes.push(wm);
  }
  group.add(wellsGroup);
  disposables.push(wellGeo, wellMat);

  // =========================================================================
  // 8. EXPLICITLY LABELLED STRATEGIC CONTAINMENT SCHEMATIC ('P' TOGGLED ONLY)
  // =========================================================================
  const schematicGroup = new THREE.Group();
  schematicGroup.name = 'HALVEN_SCHEMATIC_OVERLAY';
  schematicGroup.visible = false;

  const schemNodes: THREE.Vector3[] = [
    new THREE.Vector3(AUREAL_STAR_POS.x, AUREAL_STAR_POS.y, AUREAL_STAR_POS.z),
    new THREE.Vector3(-2400, 2100, -4400),
    new THREE.Vector3(2400, 1950, -4200),
    new THREE.Vector3(-2200, 400, -4600),
    new THREE.Vector3(2300, 450, -4500),
    new THREE.Vector3(-1200, 1240, -1900),
    new THREE.Vector3(1200, 1240, -1900),
    new THREE.Vector3(AUREAL_GATE_CENTER.x, AUREAL_GATE_CENTER.y, AUREAL_GATE_CENTER.z),
  ];

  const schemPts: THREE.Vector3[] = [];
  const edges: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 4],
    [1, 5],
    [3, 5],
    [2, 6],
    [4, 6],
    [5, 7],
    [6, 7],
  ];
  for (const [a, b] of edges) {
    schemPts.push(schemNodes[a], schemNodes[b]);
  }
  const schemLineGeo = new THREE.BufferGeometry().setFromPoints(schemPts);
  const schemLineMat = new THREE.LineBasicMaterial({
    color: 0x00d8ff,
    transparent: true,
    opacity: 0.42,
  });
  schematicGroup.add(new THREE.LineSegments(schemLineGeo, schemLineMat));

  const schemNodeGeo = new THREE.RingGeometry(110, 130, 18);
  const schemNodeMat = new THREE.MeshBasicMaterial({
    color: 0x5be6ff,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const nodeRings: THREE.Mesh[] = [];
  for (const np of schemNodes) {
    const nm = new THREE.Mesh(schemNodeGeo, schemNodeMat);
    nm.position.copy(np);
    schematicGroup.add(nm);
    nodeRings.push(nm);
  }
  group.add(schematicGroup);
  disposables.push(schemLineGeo, schemLineMat, schemNodeGeo, schemNodeMat);

  const toCam = new THREE.Vector3();

  return {
    group,
    setSchematicVisible(visible: boolean) {
      schematicGroup.visible = visible;
    },
    update(time: number, state: SimulationState, cameraPos?: THREE.Vector3) {
      const a = state.aureal;
      skyMat.uniforms.uTime.value = time;
      skyMat.uniforms.uDimFactor.value = Math.max(
        0.24,
        1.0 - a.collapseProgress * 0.42 - a.siegeWallProgress * 0.34,
      );

      starMat.uniforms.uSiegeProgress.value = a.siegeWallProgress;
      starMat.uniforms.uLensingIntensity.value = a.collapseProgress * 1.15;

      // Primary star contraction + collapse shader evolution
      const contractScale = Math.max(0.48, 1.0 - a.collapseProgress * 0.52);
      primaryStarMesh.scale.setScalar(contractScale);
      primaryStarMat.uniforms.uTime.value = time;
      primaryStarMat.uniforms.uExtraction.value = a.extractionProgress;
      primaryStarMat.uniforms.uCollapse.value = a.collapseProgress;

      coronaMat.uniforms.uTime.value = time;
      coronaMat.uniforms.uExtraction.value = a.extractionProgress;
      coronaMat.uniforms.uCollapse.value = a.collapseProgress;

      if (cameraPos) {
        toCam.subVectors(cameraPos, starGroup.position).normalize();
        coronaMesh.position.copy(toCam).multiplyScalar(-180);
        coronaMesh.lookAt(cameraPos);
      }

      // Hal'Ven stellar Starsilk extraction ribbons (active during halven_extraction & collapse)
      extractGroup.visible = a.extractionProgress > 0.01 && a.siegeWallProgress < 0.85;
      if (extractGroup.visible) {
        const extOpacity = 1.0 - Math.max(0, (a.siegeWallProgress - 0.15) / 0.7);
        for (const em of extractMats) {
          em.uniforms.uTime.value = time;
          em.uniforms.uProgress.value = a.extractionProgress;
          em.uniforms.uOpacity.value = Math.max(0, extOpacity);
        }
      }

      // Accretion funnel swirling around collapsed singularity
      funnelMesh.visible = a.collapseProgress > 0.15;
      if (funnelMesh.visible) {
        funnelMat.uniforms.uTime.value = time;
        funnelMat.uniforms.uOpacity.value = Math.min(1.0, (a.collapseProgress - 0.15) / 0.55);
      }

      // Physical Siege Wall pure starless blackness sweep
      siegeWallMesh.visible = a.siegeWallProgress > 0.005;
      if (siegeWallMesh.visible) {
        voidMat.uniforms.uProgress.value = a.siegeWallProgress;
        voidMat.uniforms.uTime.value = time;
      }

      // Distant Singularity Wells revealed in void sectors
      wellsGroup.visible = a.siegeWallProgress > 0.2;
      if (wellsGroup.visible) {
        wellMat.uniforms.uOpacity.value = Math.min(1.0, (a.siegeWallProgress - 0.2) / 0.55);
        if (cameraPos) {
          for (const wm of wellMeshes) wm.lookAt(cameraPos);
        }
      }

      if (schematicGroup.visible && cameraPos) {
        for (const nr of nodeRings) nr.lookAt(cameraPos);
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
