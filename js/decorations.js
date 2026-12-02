import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from './constants.js';
import { createCanvas, mulberry32 } from './utils.js';
import { makeMiniFrameCanvas } from './photos.js';

const TAU = Math.PI * 2;

const GIFT_COLORS = [
  { box: 0x7e1e2f, ribbon: 0xf0bf76 },
  { box: 0x0e4138, ribbon: 0xf5d99b },
  { box: 0xb44f4b, ribbon: 0xffe5b8 },
  { box: 0x1c2e56, ribbon: 0xd9b46b },
  { box: 0xe3d2b4, ribbon: 0x9a2f46 },
  { box: 0x5f2334, ribbon: 0xe8c47b },
  { box: 0x233e35, ribbon: 0xf4d5a2 },
];

export class DecorationWorld {
  constructor(scene, photoLibrary) {
    this.scene = scene;
    this.photoLibrary = photoLibrary;
    this.random = mulberry32(50917);
    this.ornaments = new THREE.Group();
    this.ornaments.name = 'ornaments';
    scene.add(this.ornaments);

    this.giftMeshes = [];
    this.appleMeshes = [];
    this.heartMeshes = [];
    this.frameMeshes = [];
    this.frameTextures = [];

    this.createGifts();
    this.createApples();
    this.createHearts();
    this.createFrames();
    this.createSnow(scene);

    this.baseScale = 1;
    this.scaleTarget = 1;
    this.rotationSpeed = 0.018;
  }

  createGifts() {
    const boxGeometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.16);
    const ribbonGeometry = new THREE.BoxGeometry(1, 1, 1);
    const bowGeometry = new THREE.TorusGeometry(1, 0.27, 6, 16);
    const knotGeometry = new THREE.SphereGeometry(0.27, 10, 8);

    const placements = [];
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * TAU + (this.random() - 0.5) * 0.22;
      const radius = 3.55 + this.random() * 2.5;
      placements.push({ angle, radius });
    }

    placements.forEach((placement, index) => {
      const palette = GIFT_COLORS[index % GIFT_COLORS.length];
      const width = 0.55 + this.random() * 0.52;
      const height = 0.45 + this.random() * 0.6;
      const depth = 0.55 + this.random() * 0.46;
      const group = new THREE.Group();

      const boxMaterial = new THREE.MeshStandardMaterial({
        color: palette.box,
        roughness: 0.54,
        metalness: 0.13,
      });
      const ribbonMaterial = new THREE.MeshStandardMaterial({
        color: palette.ribbon,
        roughness: 0.28,
        metalness: 0.6,
        emissive: new THREE.Color(palette.ribbon).multiplyScalar(0.13),
      });

      const box = new THREE.Mesh(boxGeometry, boxMaterial);
      box.scale.set(width, height, depth);
      box.position.y = height / 2;
      group.add(box);

      const ribbonVertical = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
      ribbonVertical.scale.set(width * 0.17, height * 1.02, depth * 1.025);
      ribbonVertical.position.y = height / 2;
      group.add(ribbonVertical);

      const ribbonCross = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
      ribbonCross.scale.set(width * 1.025, height * 1.02, depth * 0.17);
      ribbonCross.position.y = height / 2;
      group.add(ribbonCross);

      const bowLeft = new THREE.Mesh(bowGeometry, ribbonMaterial);
      bowLeft.scale.setScalar(width * 0.22);
      bowLeft.rotation.set(Math.PI / 2, 0.42, 0.06);
      bowLeft.position.set(-width * 0.15, height + 0.05, 0);
      group.add(bowLeft);

      const bowRight = new THREE.Mesh(bowGeometry, ribbonMaterial);
      bowRight.scale.setScalar(width * 0.22);
      bowRight.rotation.set(Math.PI / 2, -0.42, -0.06);
      bowRight.position.set(width * 0.15, height + 0.05, 0);
      group.add(bowRight);

      const knot = new THREE.Mesh(knotGeometry, ribbonMaterial);
      knot.scale.setScalar(width * 0.16);
      knot.position.set(0, height + 0.06, 0);
      group.add(knot);

      const x = Math.cos(placement.angle) * placement.radius;
      const z = Math.sin(placement.angle) * placement.radius;
      group.position.set(x, CONFIG.treeBaseY + 0.02, z);
      group.rotation.y = this.random() * TAU;
      group.rotation.z = (this.random() - 0.5) * 0.035;
      this.ornaments.add(group);
      this.giftMeshes.push(group);
    });
  }

  createApples() {
    const appleGeometry = new THREE.SphereGeometry(1, 18, 14);
    const stemGeometry = new THREE.CylinderGeometry(0.045, 0.055, 1, 6);
    const leafGeometry = new THREE.SphereGeometry(1, 8, 6);
    const appleMaterials = [
      new THREE.MeshStandardMaterial({
        color: 0xa91f2b,
        roughness: 0.32,
        metalness: 0.25,
        emissive: 0x2a0508,
        emissiveIntensity: 0.7,
      }),
      new THREE.MeshStandardMaterial({
        color: 0xd14a36,
        roughness: 0.36,
        metalness: 0.18,
        emissive: 0x2a0804,
        emissiveIntensity: 0.7,
      }),
      new THREE.MeshStandardMaterial({
        color: 0xcf9b3f,
        roughness: 0.3,
        metalness: 0.35,
        emissive: 0x2b1b05,
        emissiveIntensity: 0.7,
      }),
    ];
    const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 0.9 });
    const leafMaterial = new THREE.MeshStandardMaterial({
      color: 0x304f37,
      roughness: 0.7,
      emissive: 0x07170c,
    });

    for (let i = 0; i < 12; i += 1) {
      const group = new THREE.Group();
      const radius = 2.3 + this.random() * 1.55;
      const angle = (i / 12) * TAU + this.random() * 0.35;
      const size = 0.12 + this.random() * 0.075;

      const apple = new THREE.Mesh(appleGeometry, appleMaterials[i % appleMaterials.length]);
      apple.scale.set(size, size * 1.05, size);
      apple.position.y = size;
      group.add(apple);

      const stem = new THREE.Mesh(stemGeometry, stemMaterial);
      stem.scale.y = size * 1.1;
      stem.position.set(0, size * 2.03, 0);
      stem.rotation.z = (this.random() - 0.5) * 0.2;
      group.add(stem);

      const leaf = new THREE.Mesh(leafGeometry, leafMaterial);
      leaf.scale.set(size * 0.8, size * 0.16, size * 0.32);
      leaf.position.set(size * 0.35, size * 2.38, 0);
      leaf.rotation.z = -0.35;
      group.add(leaf);

      group.position.set(
        Math.cos(angle) * radius,
        CONFIG.treeBaseY + 0.04,
        Math.sin(angle) * radius,
      );
      group.rotation.y = this.random() * TAU;
      this.ornaments.add(group);
      this.appleMeshes.push(group);
    }
  }

  createHearts() {
    const shape = makeHeartShape();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.035,
      bevelThickness: 0.025,
      curveSegments: 4,
    });
    geometry.center();
    const materials = [
      new THREE.MeshStandardMaterial({
        color: 0xff7fa9,
        emissive: 0xa81f4e,
        emissiveIntensity: 0.95,
        roughness: 0.27,
        metalness: 0.45,
      }),
      new THREE.MeshStandardMaterial({
        color: 0xffd78f,
        emissive: 0xc47c17,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.56,
      }),
    ];

    for (let i = 0; i < 8; i += 1) {
      const t = 0.16 + i * 0.085;
      const angle = i * 2.39996 + 0.4;
      const radius = CONFIG.treeRadius * Math.pow(1 - t, 0.92) * 0.92 + 0.24;
      const heart = new THREE.Mesh(geometry, materials[i % 2]);
      const scale = 0.22 + this.random() * 0.11;
      heart.scale.setScalar(scale);
      heart.position.set(
        Math.cos(angle) * radius,
        CONFIG.treeBaseY + t * CONFIG.treeHeight,
        Math.sin(angle) * radius,
      );
      heart.lookAt(heart.position.x * 2, heart.position.y, heart.position.z * 2);
      heart.rotation.z += (this.random() - 0.5) * 0.35;
      this.ornaments.add(heart);
      this.heartMeshes.push(heart);
    }
  }

  createFrames() {
    const frameGeometry = new THREE.PlaneGeometry(1, 1);
    const hangMaterial = new THREE.LineBasicMaterial({
      color: 0xd2a85f,
      transparent: true,
      opacity: 0.35,
    });

    for (let i = 0; i < 4; i += 1) {
      const slot = this.photoLibrary.get(i);
      const canvas = makeMiniFrameCanvas(slot.source, i, slot.caption);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      this.frameTextures.push(texture);

      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
        toneMapped: false,
        depthWrite: false,
      });
      const frame = new THREE.Mesh(frameGeometry, material);
      const height = 1.24 + (i % 2) * 0.12;
      frame.scale.set(height * 0.8, height, 1);
      frame.position.set(
        Math.cos(2.2 * i + 0.6) * 4.1,
        0.7 + i * 0.66,
        Math.sin(2.2 * i + 0.6) * 4.1,
      );
      frame.userData.baseY = frame.position.y;
      frame.userData.phase = i * 1.7;
      frame.userData.baseRotation = frame.rotation.y;
      frame.lookAt(frame.position.x * 1.6, frame.position.y, frame.position.z * 1.6);
      this.ornaments.add(frame);
      this.frameMeshes.push(frame);

      const lineGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(frame.position.x, frame.position.y + height * 0.5, frame.position.z),
        new THREE.Vector3(
          frame.position.x * 0.62,
          frame.position.y + 1.7 + (i % 2) * 0.4,
          frame.position.z * 0.62,
        ),
      ]);
      const line = new THREE.Line(lineGeometry, hangMaterial);
      this.ornaments.add(line);
    }
  }

  createSnow(scene) {
    const count = 1500;
    const random = mulberry32(819231);
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const radii = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const radius = 2 + random() * 16;
      const angle = random() * TAU;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -5.5 + random() * 22;
      positions[i * 3 + 2] = Math.sin(angle) * radius * 0.82;
      speeds[i] = 0.16 + random() * 0.42;
      phases[i] = random() * TAU;
      radii[i] = radius;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const texture = makeSnowflakeTexture();
    const material = new THREE.PointsMaterial({
      size: 0.24,
      map: texture,
      vertexColors: false,
      color: 0xdcefff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.snow = new THREE.Points(geometry, material);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 5;
    this.snowData = { speeds, phases, radii, count };
    scene.add(this.snow);
    this.snowOpacity = 0.58;
    this.snowOpacityTarget = 0.58;
  }

  refreshPhotos() {
    this.frameMeshes.forEach((frame, index) => {
      const slot = this.photoLibrary.get(index);
      const canvas = makeMiniFrameCanvas(slot.source, index, slot.caption);
      const old = this.frameTextures[index];
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      frame.material.map = texture;
      frame.material.needsUpdate = true;
      this.frameTextures[index] = texture;
      if (old) old.dispose();
    });
  }

  setScaleTarget(value) {
    this.scaleTarget = value;
  }

  setSnowOpacityTarget(value) {
    this.snowOpacityTarget = value;
  }

  resetView() {
    this.ornaments.rotation.y = 0;
  }

  update(dt, elapsed) {
    this.ornaments.rotation.y += dt * this.rotationSpeed;
    this.baseScale += (this.scaleTarget - this.baseScale) * Math.min(1, dt * 4.2);
    this.ornaments.scale.setScalar(Math.max(0.001, this.baseScale));

    this.frameMeshes.forEach((frame) => {
      frame.position.y = frame.userData.baseY + Math.sin(elapsed * 0.6 + frame.userData.phase) * 0.08;
    });

    this.heartMeshes.forEach((heart, index) => {
      heart.rotation.y += dt * (0.25 + index * 0.012);
    });

    this.snowOpacity += (this.snowOpacityTarget - this.snowOpacity) * Math.min(1, dt * 5);
    this.snow.material.opacity = this.snowOpacity;

    const positions = this.snow.geometry.getAttribute('position');
    const array = positions.array;
    const data = this.snowData;
    for (let i = 0; i < data.count; i += 1) {
      const index = i * 3;
      array[index + 1] -= data.speeds[i] * dt;
      array[index] += Math.sin(elapsed * 0.65 + data.phases[i]) * dt * 0.075;
      array[index + 2] += Math.cos(elapsed * 0.5 + data.phases[i] * 1.2) * dt * 0.04;
      if (array[index + 1] < -6.2) {
        array[index + 1] = 16.5;
        const angle = this.random() * TAU;
        array[index] = Math.cos(angle) * data.radii[i];
        array[index + 2] = Math.sin(angle) * data.radii[i] * 0.82;
      }
    }
    positions.needsUpdate = true;
  }
}

function makeHeartShape() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.34);
  shape.bezierCurveTo(-0.72, -0.12, -0.44, -0.72, 0, -0.38);
  shape.bezierCurveTo(0.44, -0.72, 0.72, -0.12, 0, 0.34);
  return shape;
}

function makeSnowflakeTexture() {
  const canvas = createCanvas(128, 128);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  ctx.strokeStyle = 'rgba(235,247,255,.96)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(203,231,255,.9)';
  ctx.shadowBlur = 6;

  for (let arm = 0; arm < 6; arm += 1) {
    ctx.save();
    ctx.rotate((arm * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -50);
    ctx.stroke();
    for (const y of [-20, -31, -41]) {
      const length = y === -20 ? 10 : 7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(-length, y - 8);
      ctx.moveTo(0, y);
      ctx.lineTo(length, y - 8);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
