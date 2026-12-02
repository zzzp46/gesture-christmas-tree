import * as THREE from 'three';
import { clamp, mulberry32 } from './utils.js';

const POOL_SIZE = 1600;
const TAU = Math.PI * 2;

const vertexShader = /* glsl */ `
  uniform float uPixelRatio;
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uPixelRatio * (22.0 / max(3.0, -mv.z)), 0.6, 20.0 * uPixelRatio);
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = pow(smoothstep(0.5, 0.0, d), 2.6);
    float halo = exp(-d * d * 18.0) * 0.46;
    float alpha = (core + halo) * vAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor * (0.95 + core * 1.6), alpha);
  }
`;

const COLORS = [
  new THREE.Color(0xffd27d),
  new THREE.Color(0xfff3d2),
  new THREE.Color(0xff8fb8),
  new THREE.Color(0x9fd7ff),
  new THREE.Color(0xd4b2ff),
  new THREE.Color(0xff9b6b),
];

export class Fireworks {
  constructor(scene) {
    this.random = mulberry32(112233);
    this.positions = new Float32Array(POOL_SIZE * 3);
    this.velocities = new Float32Array(POOL_SIZE * 3);
    this.life = new Float32Array(POOL_SIZE);
    this.maxLife = new Float32Array(POOL_SIZE);
    this.colors = new Float32Array(POOL_SIZE * 3);
    this.alphas = new Float32Array(POOL_SIZE);
    this.sizes = new Float32Array(POOL_SIZE);
    this.cursor = 0;
    this.activeCount = 0;

    for (let i = 0; i < POOL_SIZE; i += 1) {
      this.positions[i * 3 + 1] = -40;
      this.alphas[i] = 0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setDrawRange(0, POOL_SIZE);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    scene.add(this.points);
    this.geometry = geometry;
  }

  setPixelRatio(value) {
    this.material.uniforms.uPixelRatio.value = value;
  }

  burst(origin, options = {}) {
    const {
      count = 230,
      heart = false,
      color = COLORS[Math.floor(this.random() * COLORS.length)],
      speed = 1,
      life = 1.5,
    } = options;
    const random = this.random;
    const start = this.cursor;
    for (let n = 0; n < count; n += 1) {
      const index = (start + n) % POOL_SIZE;
      const i3 = index * 3;
      this.positions[i3] = origin.x + (random() - 0.5) * 0.06;
      this.positions[i3 + 1] = origin.y + (random() - 0.5) * 0.06;
      this.positions[i3 + 2] = origin.z + (random() - 0.5) * 0.06;

      let vx;
      let vy;
      let vz;
      if (heart) {
        const t = random() * TAU;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy =
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t);
        const spread = 0.072 + random() * 0.021;
        vx = hx * spread * speed;
        vy = hy * spread * speed;
        vz = (random() - 0.5) * 0.65 * speed;
      } else {
        const theta = random() * TAU;
        const phi = Math.acos(2 * random() - 1);
        const magnitude = (1.1 + random() * 3.2) * speed;
        vx = Math.sin(phi) * Math.cos(theta) * magnitude;
        vy = Math.cos(phi) * magnitude + 0.2;
        vz = Math.sin(phi) * Math.sin(theta) * magnitude;
      }
      this.velocities[i3] = vx;
      this.velocities[i3 + 1] = vy;
      this.velocities[i3 + 2] = vz;

      const max = life * (0.65 + random() * 0.55);
      this.life[index] = max;
      this.maxLife[index] = max;
      this.alphas[index] = 1;
      this.sizes[index] = 1.35 + random() * 2.1;

      const useWhite = random() < 0.22;
      const tint = useWhite ? COLORS[1] : color;
      const brightness = 0.8 + random() * 0.55;
      this.colors[i3] = tint.r * brightness;
      this.colors[i3 + 1] = tint.g * brightness;
      this.colors[i3 + 2] = tint.b * brightness;
    }
    this.cursor = (start + count) % POOL_SIZE;
  }

  celebrate() {
    const random = this.random;
    const side = random() > 0.5 ? 1 : -1;
    this.burst(
      new THREE.Vector3(side * (2.5 + random() * 2.5), 4.7 + random() * 1.4, 1.8),
      { count: 240, color: COLORS[0], speed: 1.15, life: 1.9 },
    );
    this.burst(
      new THREE.Vector3(-side * (3.5 + random() * 2.2), 3.5 + random() * 2.2, 0.5),
      { count: 220, color: COLORS[2], heart: true, speed: 1.25, life: 2.0 },
    );
    this.burst(
      new THREE.Vector3((random() - 0.5) * 7, 6.1 + random() * 1.1, -1.2),
      { count: 210, color: COLORS[3], speed: 1.0, life: 2.1 },
    );
  }

  update(dt) {
    const array = this.positions;
    const velocities = this.velocities;
    let alive = 0;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      alive += 1;
      this.life[i] -= dt;
      const i3 = i * 3;
      velocities[i3 + 1] -= dt * 1.85;
      const drag = Math.pow(0.978, dt * 60);
      velocities[i3] *= drag;
      velocities[i3 + 1] *= drag;
      velocities[i3 + 2] *= drag;
      array[i3] += velocities[i3] * dt;
      array[i3 + 1] += velocities[i3 + 1] * dt;
      array[i3 + 2] += velocities[i3 + 2] * dt;
      const lifeRatio = clamp(this.life[i] / this.maxLife[i], 0, 1);
      const twinkle = 0.78 + 0.22 * Math.sin(this.life[i] * 31 + i * 1.7);
      this.alphas[i] = Math.pow(lifeRatio, 0.75) * twinkle;
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        array[i3 + 1] = -40;
      }
    }
    this.activeCount = alive;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('aAlpha').needsUpdate = true;
    this.geometry.getAttribute('aColor').needsUpdate = true;
    this.geometry.getAttribute('aSize').needsUpdate = true;
  }
}
