import * as THREE from 'three';
import { CONFIG } from './constants.js';
import { createCanvas } from './utils.js';
import { renderFramedPhoto } from './photos.js';

/**
 * The photo is a child of the camera: it stays composed at screen-right while the
 * visitor orbits the tree, and its 55% height is measured in real view space.
 */
export class PhotoDisplay {
  constructor(camera, photoLibrary) {
    this.camera = camera;
    this.photoLibrary = photoLibrary;
    this.group = new THREE.Group();
    this.group.name = 'photo-display';
    this.group.visible = false;
    this.group.renderOrder = 90;
    camera.add(this.group);

    this.layout = null;
    this.openValue = 0;
    this.index = 0;
    this.cache = new Map();

    const glowTexture = makeGlowTexture();
    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: glowTexture,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    this.glow.renderOrder = 89;
    this.group.add(this.glow);

    this.material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.plane.renderOrder = 90;
    this.group.add(this.plane);

    this.setLayout();
    this.setPhoto(0);
  }

  setLayout() {
    const camera = this.camera;
    const aspect = camera.aspect || 1;
    const d = CONFIG.photoDistance;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
    const halfW = halfH * aspect;
    const fullH = halfH * 2;
    const portrait = aspect < 0.92;

    let height;
    let centerX;
    let centerY;
    if (portrait) {
      // Give the photo the lower two-thirds of a phone screen, large enough to
      // read, while leaving the upper-left free for the particle digit.
      height = Math.min(fullH * 0.52, (halfW * 1.72) / 0.8);
      centerX = 0;
      centerY = -halfH * 0.2;
    } else {
      // The canvas has transparent film margins, so the plane is slightly taller
      // than the visible card: 66% plane ≈ 55% of screen height for the frame.
      height = fullH * 0.66;
      const width = height * 0.8;
      centerX = Math.min(halfW * 0.52, halfW - width * 0.5 - 0.32);
      centerY = -halfH * 0.015;
    }

    this.layout = {
      d,
      halfH,
      halfW,
      height,
      width: height * 0.8,
      centerX,
      centerY,
      portrait,
    };
    this.group.position.set(centerX, centerY, -d);
    this.glow.scale.set(height * 1.14, height * 1.13, 1);
    this.glow.position.z = -0.04;
    this.applyOpenState();
  }

  setPhoto(index) {
    const safe = Math.max(0, Math.min(3, index));
    this.index = safe;
    const slot = this.photoLibrary.get(safe);
    const cacheKey = `${safe}:${slot.caption}:${slot.source.width}x${slot.source.height}`;
    let entry = this.cache.get(cacheKey);

    if (!entry) {
      const canvas = renderFramedPhoto(slot.source, safe, slot.caption);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      entry = { canvas, texture };
      this.cache.set(cacheKey, entry);
    }

    if (this.material.map && this.material.map !== entry.texture) {
      // Keep other slots cached; they are tiny and reused immediately.
    }
    this.material.map = entry.texture;
    this.material.needsUpdate = true;
    this.currentCanvas = entry.canvas;
  }

  invalidateCache() {
    this.cache.forEach((entry) => entry.texture.dispose());
    this.cache.clear();
    this.setPhoto(this.index);
  }

  setOpen(value) {
    this.openValue = Math.max(0, Math.min(1, value));
    this.applyOpenState();
  }

  applyOpenState() {
    const open = this.openValue;
    const eased = 1 - Math.pow(1 - open, 3);
    this.group.visible = open > 0.004;
    this.material.opacity = eased;
    this.glow.material.opacity = 0.7 * eased;
    this.group.scale.setScalar(0.84 + eased * 0.16);
    this.group.rotation.z = (1 - eased) * -0.06;
    if (this.layout) {
      this.group.position.x = this.layout.centerX + (1 - eased) * 1.4;
      this.group.position.y = this.layout.centerY - (1 - eased) * 0.12;
    }
    this.plane.scale.set(this.layout.width, this.layout.height, 1);
  }
}

function makeGlowTexture() {
  const canvas = createCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(256, 256, 20, 256, 256, 250);
  gradient.addColorStop(0, 'rgba(255,214,143,.34)');
  gradient.addColorStop(0.55, 'rgba(255,170,84,.11)');
  gradient.addColorStop(1, 'rgba(255,170,84,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
