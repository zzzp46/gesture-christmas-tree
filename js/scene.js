import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from './constants.js';
import { createCanvas, mulberry32 } from './utils.js';

/**
 * Renderer, camera, post stack and the quiet parts of the universe.
 */
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x03050c, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050c);
  scene.fog = new THREE.FogExp2(0x03050c, 0.0135);

  const camera = new THREE.PerspectiveCamera(CONFIG.fov, 1, 0.1, 160);
  const start = window.innerWidth < 760 ? CONFIG.cameraMobile : CONFIG.cameraDesktop;
  camera.position.set(...start);
  camera.lookAt(...CONFIG.lookAt);
  scene.add(camera);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    CONFIG.bloom.strength,
    CONFIG.bloom.radius,
    CONFIG.bloom.threshold,
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const environment = createEnvironment(scene);
  const lights = createLights(scene);

  return { renderer, scene, camera, composer, bloomPass, environment, lights };
}

export function resizeStage(stage, width, height) {
  const { renderer, camera, composer, bloomPass } = stage;
  const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxPixelRatio);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);
  bloomPass.setSize(width * dpr, height * dpr);
}

/** Lift-of-the-hat to old-school snow globes: a deep painted sky and a few stars. */
function createEnvironment(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(95, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x02040b) },
        uBottom: { value: new THREE.Color(0x081120) },
        uWarm: { value: new THREE.Color(0x442611) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uTop;
        uniform vec3 uBottom;
        uniform vec3 uWarm;
        void main() {
          float horizon = smoothstep(-0.42, 0.65, vDir.y);
          vec3 col = mix(uBottom, uTop, horizon);
          float halo = pow(max(0.0, 1.0 - abs(vDir.y + 0.05) * 1.4), 7.0);
          float side = pow(max(0.0, vDir.z), 3.0);
          col += uWarm * halo * side * 0.22;
          col += vec3(0.01, 0.018, 0.035) * pow(max(0.0, vDir.y), 2.0);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  sky.renderOrder = -20;
  scene.add(sky);

  // Distant snow dust / stars. Deliberately sparse; the tree owns the sparkle.
  const random = mulberry32(9231);
  const count = 820;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [new THREE.Color(0xf7f1e0), new THREE.Color(0xa9c7ff), new THREE.Color(0xffd894)];
  for (let i = 0; i < count; i += 1) {
    const radius = 24 + random() * 58;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(1 - random() * 1.35);
    positions[i * 3] = Math.cos(theta) * Math.sin(phi) * radius;
    positions[i * 3 + 1] = Math.cos(phi) * radius + 5;
    positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * radius - 8;
    const color = palette[Math.floor(random() * palette.length)];
    const brightness = 0.3 + random() * 0.8;
    colors[i * 3] = color.r * brightness;
    colors[i * 3 + 1] = color.g * brightness;
    colors[i * 3 + 2] = color.b * brightness;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.13,
    map: makeDotTexture(),
    transparent: true,
    opacity: 0.9,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: false,
    toneMapped: false,
  });
  const starfield = new THREE.Points(geometry, material);
  starfield.renderOrder = -10;
  scene.add(starfield);

  // A pool of warm light on the floor, like the tree is standing on polished ice.
  const floorGlow = new THREE.Mesh(
    new THREE.CircleGeometry(10.5, 64),
    new THREE.MeshBasicMaterial({
      map: makeFloorGlowTexture(),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(0, CONFIG.treeBaseY - 0.04, 0);
  scene.add(floorGlow);

  return { sky, starfield, floorGlow };
}

function createLights(scene) {
  const hemisphere = new THREE.HemisphereLight(0x8ea9e8, 0x2a170e, 1.35);
  scene.add(hemisphere);

  const ambient = new THREE.AmbientLight(0xffe0bb, 0.16);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffd9a3, 2.15);
  key.position.set(7, 11, 9);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x8fb9ff, 1.05);
  rim.position.set(-9, 4, -5);
  scene.add(rim);

  const warmFill = new THREE.PointLight(0xffa65b, 34, 19, 2);
  warmFill.position.set(-4.6, -1.7, 5.6);
  scene.add(warmFill);

  const roseFill = new THREE.PointLight(0xff7eae, 18, 15, 2);
  roseFill.position.set(5.8, 0.8, -4.4);
  scene.add(roseFill);

  return { hemisphere, ambient, key, rim, warmFill, roseFill };
}

function makeDotTexture() {
  const canvas = createCanvas(64, 64);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,245,220,.95)');
  gradient.addColorStop(0.6, 'rgba(255,220,160,.28)');
  gradient.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeFloorGlowTexture() {
  const canvas = createCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(256, 256, 8, 256, 256, 250);
  gradient.addColorStop(0, 'rgba(255,209,137,.55)');
  gradient.addColorStop(0.24, 'rgba(255,180,91,.19)');
  gradient.addColorStop(0.58, 'rgba(91,139,255,.07)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
