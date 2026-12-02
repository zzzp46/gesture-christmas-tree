import * as THREE from 'three';
import { CONFIG, PALETTE } from './constants.js';
import { clamp, createCanvas, mulberry32 } from './utils.js';

const TAU = Math.PI * 2;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uScatter;
  uniform float uDigit;
  uniform float uDensity;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uPointScale;

  attribute vec3 aColor;
  attribute vec3 aScatter;
  attribute vec3 aDigit;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSeed;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vCore;

  void main() {
    vec3 transformed = position;

    // Nebula: a slow, breathing turbulence keeps the cloud alive.
    transformed = mix(transformed, aScatter, uScatter);
    transformed = mix(transformed, aDigit, uDigit);

    float drift = 0.055 + uScatter * 0.24 + uDigit * 0.012;
    transformed.x += sin(uTime * 0.55 + aSeed * 17.0) * drift;
    transformed.y += cos(uTime * 0.42 + aSeed * 13.0) * drift;
    transformed.z += sin(uTime * 0.38 + aSeed * 19.0) * drift;

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.68 + 0.32 * sin(uTime * (0.8 + aSeed * 2.1) + aSeed * 9.0);
    float digitBoost = mix(1.0, 1.16, uDigit);
    vAlpha = aAlpha * uOpacity * uDensity * (0.55 + 0.45 * twinkle);
    vColor = aColor * (0.84 + 0.3 * twinkle);
    vCore = 0.6 + 0.4 * twinkle;

    float pointSize = aSize * uPointScale * digitBoost * uPixelRatio;
    pointSize *= (22.0 / max(3.0, -mvPosition.z));
    gl_PointSize = clamp(pointSize, 0.65, 24.0 * uPixelRatio);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vCore;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = smoothstep(0.5, 0.035, d);
    core = pow(core, 2.0);
    float halo = exp(-d * d * 15.0) * 0.5;
    float alpha = (core + halo) * vAlpha;

    if (alpha < 0.003) discard;
    vec3 color = vColor * (0.8 + core * 1.15);
    gl_FragColor = vec4(color, alpha);
  }
`;

export class ParticleTree {
  constructor(scene) {
    this.count = CONFIG.particleCount;
    this.density = this.densityFor(this.count);
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScatter: { value: 0 },
        uDigit: { value: 0 },
        uDensity: { value: this.density },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uOpacity: { value: 1 },
        uPointScale: { value: 0.78 + 0.22 * this.density },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);

    this.starGroup = createStar();
    this.starGroup.position.y = CONFIG.treeBaseY + CONFIG.treeHeight + 0.74;
    scene.add(this.starGroup);

    this.ornamentScale = 1;
    this.digitNumber = 2;
    this.digitLayout = null;
    this.digitCache = new Map();
    this.rebuild(this.count);
  }

  densityFor(count) {
    return clamp(Math.sqrt(3800 / count), 0.5, 1);
  }

  setCount(count) {
    const next = clamp(Math.round(count), CONFIG.minParticles, CONFIG.particleCount);
    if (next === this.count && this.geometry.getAttribute('position')) return;
    this.count = next;
    this.density = this.densityFor(next);
    this.material.uniforms.uDensity.value = this.density;
    this.material.uniforms.uPointScale.value = 0.78 + 0.22 * this.density;
    this.rebuild(next);
    if (this.digitLayout) this.setDigit(this.digitNumber, this.digitLayout, true);
  }

  rebuild(count) {
    const random = mulberry32(781203 + count);
    const positions = new Float32Array(CONFIG.particleCount * 3);
    const scatter = new Float32Array(CONFIG.particleCount * 3);
    const digit = new Float32Array(CONFIG.particleCount * 3);
    const colors = new Float32Array(CONFIG.particleCount * 3);
    const sizes = new Float32Array(CONFIG.particleCount);
    const alphas = new Float32Array(CONFIG.particleCount);
    const seeds = new Float32Array(CONFIG.particleCount);

    const bandCount = Math.floor(count * 0.45);
    const fillCount = Math.floor(count * 0.5);
    const tipCount = count - bandCount - fillCount;
    const perBand = Math.floor(bandCount / 3);
    const color = new THREE.Color();
    const kinds = [
      { hex: PALETTE.warmWhite, weight: 0.43, power: 1 },
      { hex: PALETTE.champagne, weight: 0.28, power: 0.95 },
      { hex: PALETTE.gold, weight: 0.2, power: 0.9 },
      { hex: PALETTE.ice, weight: 0.09, power: 1.05 },
    ];

    const pickColor = () => {
      let r = random();
      for (const item of kinds) {
        r -= item.weight;
        if (r <= 0) {
          color.setHex(item.hex);
          return color.multiplyScalar(item.power);
        }
      }
      return color.setHex(PALETTE.warmWhite);
    };

    let index = 0;

    // Three ribbon spirals, 8.5 revolutions each, wrapped around the cone.
    for (let band = 0; band < 3; band += 1) {
      const bandOffset = (band * TAU) / 3;
      const bandSize = band === 2 ? bandCount - perBand * 2 : perBand;
      for (let i = 0; i < bandSize; i += 1) {
        const t = clamp((i + random() * 0.85) / bandSize, 0, 1);
        const angle = bandOffset + t * TAU * CONFIG.spiralTurns + (random() - 0.5) * 0.075;
        const taper = Math.pow(1 - t, 0.93);
        const radius = CONFIG.treeRadius * taper * (1 + (random() - 0.5) * 0.025);
        const jitter = 0.018 + 0.035 * taper;
        const x = Math.cos(angle) * radius + (random() - 0.5) * jitter;
        const z = Math.sin(angle) * radius + (random() - 0.5) * jitter;
        const y = CONFIG.treeBaseY + CONFIG.treeHeight * t + (random() - 0.5) * 0.22;

        positions[index * 3] = x;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = z;

        const c = pickColor().clone();
        colors[index * 3] = c.r;
        colors[index * 3 + 1] = c.g;
        colors[index * 3 + 2] = c.b;
        sizes[index] = 1.5 + random() * 1.8;
        alphas[index] = 0.9 + random() * 0.1;
        seeds[index] = random();
        writeScatter(scatter, index, random);
        index += 1;
      }
    }

    // The body of the tree: a cone filled with warm dust.
    for (let i = 0; i < fillCount; i += 1) {
      const t = 1 - Math.sqrt(1 - random());
      const taper = Math.pow(1 - t, 0.96);
      const y = CONFIG.treeBaseY + CONFIG.treeHeight * t + (random() - 0.5) * 0.2;
      const r = CONFIG.treeRadius * taper * Math.sqrt(random()) * 0.94;
      const angle = random() * TAU;
      const tier = 1 + 0.055 * Math.sin(t * 76.0) + 0.025 * Math.sin(t * 31.0 + 1.4);
      const x = Math.cos(angle) * r * tier;
      const z = Math.sin(angle) * r * tier;

      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;

      const c = pickColor().clone();
      const shade = 0.66 + random() * 0.34;
      colors[index * 3] = c.r * shade;
      colors[index * 3 + 1] = c.g * shade;
      colors[index * 3 + 2] = c.b * shade;
      sizes[index] = 0.7 + random() * 1.2;
      alphas[index] = 0.42 + random() * 0.35;
      seeds[index] = random();
      writeScatter(scatter, index, random);
      index += 1;
    }

    // Bright needle tips, for the silhouette to read at full particle count.
    for (let i = 0; i < tipCount; i += 1) {
      const t = Math.pow(random(), 0.72);
      const taper = Math.pow(1 - t, 0.95);
      const angle = random() * TAU;
      const radius = CONFIG.treeRadius * taper * (0.9 + random() * 0.12);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = CONFIG.treeBaseY + CONFIG.treeHeight * t + (random() - 0.5) * 0.22;

      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;

      const c = pickColor().clone();
      colors[index * 3] = c.r;
      colors[index * 3 + 1] = c.g;
      colors[index * 3 + 2] = c.b;
      sizes[index] = 2.0 + random() * 2.1;
      alphas[index] = 0.88 + random() * 0.12;
      seeds[index] = random();
      writeScatter(scatter, index, random);
      index += 1;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
    geometry.setAttribute('aDigit', new THREE.BufferAttribute(digit, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setDrawRange(0, count);

    const oldGeometry = this.geometry;
    this.geometry = geometry;
    this.points.geometry = geometry;
    if (oldGeometry) oldGeometry.dispose();
  }

  /**
   * Sample a real glyph mask and turn it into particle coordinates.
   * Cached per digit; the whole mask is regenerated on resize.
   */
  setDigit(number, layout, force = false) {
    if (!layout) return;
    this.digitNumber = number;
    this.digitLayout = layout;
    if (!this.geometry.getAttribute('aDigit')) return;

    const positions = this.geometry.getAttribute('aDigit').array;
    const count = this.count;
    const seed = 1000 + number * 97 + Math.round(layout.height * 10);
    const random = mulberry32(seed);
    const digitCount = Math.floor(count * 0.875);
    const glyph = this.getGlyph(number);
    const edgeShare = 0.56;

    const worldHeight = layout.height;
    const worldWidth = worldHeight * (glyph.width / glyph.height);
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const baseZ = layout.z;

    for (let i = 0; i < digitCount; i += 1) {
      const useEdge = random() < edgeShare;
      const list = useEdge ? glyph.edge : glyph.fill;
      if (!list || list.length < 2) {
        // Extremely defensive fallback: keep the particle home rather than NaN.
        positions[i * 3] = centerX;
        positions[i * 3 + 1] = centerY;
        positions[i * 3 + 2] = baseZ;
        continue;
      }
      const pick = Math.floor(random() * (list.length / 2)) * 2;
      const px = list[pick];
      const py = list[pick + 1];
      const nx = (px - glyph.minX) / glyph.width - 0.5;
      const ny = 1 - (py - glyph.minY) / glyph.height;
      const zJitter = (random() - 0.5) * 0.36;

      positions[i * 3] = centerX + nx * worldWidth + (random() - 0.5) * 0.028;
      positions[i * 3 + 1] = centerY + (ny - 0.5) * worldHeight + (random() - 0.5) * 0.028;
      positions[i * 3 + 2] = baseZ + zJitter;
    }

    // Remaining particles become a soft dust halo, keeping the number the hero.
    for (let i = digitCount; i < count; i += 1) {
      const angle = random() * TAU;
      const radius = worldHeight * (0.45 + random() * 0.65);
      positions[i * 3] = centerX + Math.cos(angle) * radius * (0.7 + random() * 0.55);
      positions[i * 3 + 1] = centerY + (random() - 0.5) * worldHeight * 1.45;
      positions[i * 3 + 2] = baseZ - 0.7 - random() * 2.8;
    }

    this.geometry.getAttribute('aDigit').needsUpdate = true;
    // The cached key changes with layout, but the glyph mask itself is reusable.
    this.lastDigitKey = `${number}-${seed}-${count}`;
    if (force) this.lastDigitKey += '';
  }

  getGlyph(number) {
    if (this.digitCache.has(number)) return this.digitCache.get(number);
    const width = 560;
    const height = 760;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    ctx.font = '700 660px "Times New Roman", Georgia, "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), width / 2, height / 2 + 24);

    const image = ctx.getImageData(0, 0, width, height).data;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    const fill = [];
    const edge = [];
    const opaque = (x, y) => image[(y * width + x) * 4 + 3] > 92;

    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        if (!opaque(x, y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        fill.push(x, y);
        if (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1)) {
          edge.push(x, y);
        }
      }
    }

    const glyph = {
      minX,
      minY,
      width: Math.max(1, maxX - minX + 1),
      height: Math.max(1, maxY - minY + 1),
      fill,
      edge,
    };
    this.digitCache.set(number, glyph);
    return glyph;
  }

  setScatter(value) {
    this.material.uniforms.uScatter.value = clamp(value, 0, 1);
  }

  setDigitMorph(value) {
    this.material.uniforms.uDigit.value = clamp(value, 0, 1);
  }

  setOpacity(value) {
    this.material.uniforms.uOpacity.value = clamp(value, 0, 1.2);
  }

  setOrnamentScale(value) {
    this.ornamentScale = value;
    this.starGroup.scale.setScalar(Math.max(0.001, value));
  }

  setPixelRatio(value) {
    this.material.uniforms.uPixelRatio.value = value;
  }

  update(dt, elapsed) {
    this.material.uniforms.uTime.value = elapsed;
    const star = this.starGroup.userData.star;
    if (star) {
      star.rotation.z = Math.sin(elapsed * 0.23) * 0.035;
      star.position.y = Math.sin(elapsed * 0.55) * 0.045;
    }
    const beamMaterial = this.starGroup.userData.beamMaterial;
    if (beamMaterial) {
      beamMaterial.opacity = 0.025 + Math.sin(elapsed * 0.8) * 0.007;
    }
  }
}

function writeScatter(array, index, random) {
  const theta = random() * TAU;
  const radius = 2.2 + Math.pow(random(), 0.58) * 11.2;
  const squash = 0.5 + random() * 0.48;
  array[index * 3] = Math.cos(theta) * radius * (0.72 + random() * 0.45);
  array[index * 3 + 1] = 1.5 + (random() - 0.5) * 8.8;
  array[index * 3 + 2] = Math.sin(theta) * radius * squash;
}

function createStar() {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const points = 10;
  for (let i = 0; i < points; i += 1) {
    const radius = i % 2 === 0 ? 0.72 : 0.3;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.045,
    bevelThickness: 0.045,
    curveSegments: 2,
  });
  geometry.center();

  const material = new THREE.MeshStandardMaterial({
    color: 0xdcb56b,
    emissive: 0xffb957,
    emissiveIntensity: 0.16,
    metalness: 0.38,
    roughness: 0.4,
    toneMapped: true,
  });
  const star = new THREE.Mesh(geometry, material);
  star.renderOrder = 6;
  group.add(star);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 24),
    new THREE.LineBasicMaterial({
      color: 0xfff1c7,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  edges.renderOrder = 7;
  group.add(edges);

  const glowTexture = makeGlowTexture();
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffc76a,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  glow.scale.set(1.4, 1.4, 1);
  glow.position.z = -0.3;
  group.add(glow);

  const light = new THREE.PointLight(0xffbd66, 2.8, 9, 2);
  light.position.set(0, 0.15, 0.35);
  group.add(light);

  // Vertical beam: two crossed additive planes are visible from any orbit angle.
  const beamTexture = makeBeamTexture();
  const beam = new THREE.Group();
  const beamGeometry = new THREE.PlaneGeometry(1.05, 18);
  const beamMaterial = new THREE.MeshBasicMaterial({
    map: beamTexture,
    color: 0xffcf83,
    transparent: true,
    opacity: 0.025,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const beamA = new THREE.Mesh(beamGeometry, beamMaterial);
  const beamB = new THREE.Mesh(beamGeometry, beamMaterial);
  beamB.rotation.y = Math.PI / 2;
  beamA.position.y = 0;
  beamB.position.y = 0;
  beam.add(beamA, beamB);
  group.add(beam);

  group.userData = { star, beam, beamMaterial, glow, light };
  return group;
}

function makeGlowTexture() {
  const canvas = createCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 2, 128, 128, 126);
  gradient.addColorStop(0, 'rgba(255,246,213,.94)');
  gradient.addColorStop(0.18, 'rgba(255,211,126,.56)');
  gradient.addColorStop(0.52, 'rgba(255,168,70,.15)');
  gradient.addColorStop(1, 'rgba(255,168,70,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeBeamTexture() {
  const canvas = createCanvas(128, 1024);
  const ctx = canvas.getContext('2d');
  const horizontal = ctx.createLinearGradient(0, 0, 128, 0);
  horizontal.addColorStop(0, 'rgba(255,255,255,0)');
  horizontal.addColorStop(0.43, 'rgba(255,243,214,.12)');
  horizontal.addColorStop(0.5, 'rgba(255,249,229,.65)');
  horizontal.addColorStop(0.57, 'rgba(255,243,214,.12)');
  horizontal.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horizontal;
  ctx.fillRect(0, 0, 128, 1024);

  const vertical = ctx.createLinearGradient(0, 0, 0, 1024);
  vertical.addColorStop(0, 'rgba(0,0,0,0)');
  vertical.addColorStop(0.16, 'rgba(0,0,0,0.18)');
  vertical.addColorStop(0.45, 'rgba(0,0,0,0.78)');
  vertical.addColorStop(0.72, 'rgba(0,0,0,0.2)');
  vertical.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, 128, 1024);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
