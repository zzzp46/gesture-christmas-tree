import * as THREE from 'three';
import { CONFIG, DEFAULT_BLESSING, FONTS } from './constants.js';
import { createCanvas, drawHeart } from './utils.js';

const TEXTURE_W = 2048;
const TEXTURE_H = 760;

/**
 * Blessing text is never made of particles. A 2048px canvas keeps it razor-sharp
 * even at 150% browser zoom, then a camera-facing additive plane carries it.
 */
export class BlessingLayer {
  constructor(camera) {
    this.camera = camera;
    this.canvas = createCanvas(TEXTURE_W, TEXTURE_H);
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this.group = new THREE.Group();
    this.group.name = 'blessing';
    this.group.visible = false;
    this.group.position.set(0, 0.12, -CONFIG.blessingDistance);
    camera.add(this.group);

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.plane.renderOrder = 100;
    this.group.add(this.plane);

    this.openValue = 0;
    this.settings = {
      lines: [...DEFAULT_BLESSING],
      font: 'song',
      size: 190,
      color: '#fff3d8',
    };
    this.setLayout();
    this.redraw();
  }

  setLayout() {
    const camera = this.camera;
    const d = CONFIG.blessingDistance;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
    const halfW = halfH * (camera.aspect || 1);
    const TW = Math.min(2 * halfW * 0.72, 26);
    const TH = (TW * TEXTURE_H) / TEXTURE_W;
    this.layout = { halfW, halfH, TW, TH, d };
    this.plane.scale.set(TW, TH, 1);
    this.group.position.set(0, 0.12, -d);
  }

  setSettings(next) {
    this.settings = { ...this.settings, ...next };
    this.redraw();
  }

  setOpen(value) {
    this.openValue = Math.max(0, Math.min(1, value));
    const eased = 1 - Math.pow(1 - this.openValue, 3);
    this.group.visible = this.openValue > 0.003;
    this.material.opacity = eased;
    this.group.scale.setScalar(0.95 + eased * 0.05);
  }

  redraw() {
    const ctx = this.ctx;
    const width = TEXTURE_W;
    const height = TEXTURE_H;
    const { lines, font, size, color } = this.settings;
    const stack = (FONTS[font] || FONTS.song).stack;
    const line1 = (lines[0] || '圣诞快乐').trim();
    const line2 = (lines[1] || '').trim();
    const size1 = Math.max(110, Math.min(250, Number(size) || 190));
    const size2 = (size1 * 178) / 190;
    const rgb = hexToRgb(color || '#fff3d8');

    ctx.clearRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = `rgba(${rgb.r},${rgb.g},${rgb.b},0.9)`;

    const firstBaseline = line2 ? 318 : 420;
    const secondBaseline = 612;

    ctx.font = `600 ${size1}px ${stack}`;
    const measured1 = ctx.measureText(line1).width;
    const fit1 = measured1 > width * 0.86 ? (width * 0.86) / measured1 : 1;
    drawGlowLine(ctx, line1, width / 2, firstBaseline, size1 * fit1, stack, rgb);

    let secondWidth = 0;
    if (line2) {
      ctx.font = `600 ${size2}px ${stack}`;
      secondWidth = ctx.measureText(line2).width;
      const fit2 = secondWidth > width * 0.78 ? (width * 0.78) / secondWidth : 1;
      secondWidth *= fit2;
      drawGlowLine(ctx, line2, width / 2, secondBaseline, size2 * fit2, stack, rgb);
    }

    // The little pink heart hidden at the end of the sentence.
    const heartX = width / 2 + secondWidth / 2 + 60;
    const heartY = line2 ? secondBaseline - size2 * 0.1 : firstBaseline - size1 * 0.1;
    ctx.save();
    ctx.shadowColor = 'rgba(255,116,174,.95)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = 'rgba(255,143,189,.95)';
    drawHeart(ctx, Math.min(heartX, width - 72), heartY, 52);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,205,225,.6)';
    ctx.beginPath();
    ctx.arc(Math.min(heartX, width - 72) - 10, heartY - 16, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Faint filmic hairline under the letter, useful when placed over the tree.
    const rule = ctx.createLinearGradient(width * 0.2, 0, width * 0.8, 0);
    rule.addColorStop(0, 'rgba(255,223,166,0)');
    rule.addColorStop(0.5, 'rgba(255,223,166,.18)');
    rule.addColorStop(1, 'rgba(255,223,166,0)');
    ctx.fillStyle = rule;
    ctx.fillRect(width * 0.2, height - 58, width * 0.6, 1.5);

    this.texture.needsUpdate = true;
  }

  update(elapsed) {
    this.group.position.y = 0.12 + Math.sin(elapsed * 0.55) * 0.018;
  }
}

function drawGlowLine(ctx, text, x, baseline, fontSize, stack, rgb) {
  ctx.save();
  ctx.font = `600 ${fontSize}px ${stack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const gradient = ctx.createLinearGradient(0, baseline - fontSize, 0, baseline + 20);
  gradient.addColorStop(0, 'rgba(255,255,255,.99)');
  gradient.addColorStop(0.42, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
  gradient.addColorStop(1, `rgba(${Math.round(rgb.r * 0.88)},${Math.round(rgb.g * 0.8)},${Math.round(rgb.b * 0.62)},.94)`);

  ctx.shadowBlur = 46;
  ctx.shadowColor = `rgba(${rgb.r},${rgb.g},${rgb.b},.8)`;
  ctx.fillStyle = gradient;
  ctx.globalAlpha = 0.84;
  ctx.fillText(text, x, baseline);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 18;
  ctx.fillText(text, x, baseline);

  // A crisp inner pass keeps strokes from getting mushy under bloom.
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.86;
  ctx.fillStyle = 'rgba(255,252,240,.9)';
  ctx.fillText(text, x, baseline);
  ctx.restore();
}

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((v) => v + v).join('') : value;
  const number = Number.parseInt(full, 16);
  if (Number.isNaN(number)) return { r: 255, g: 243, b: 216 };
  return {
    r: (number >> 16) & 255,
    g: (number >> 8) & 255,
    b: number & 255,
  };
}
