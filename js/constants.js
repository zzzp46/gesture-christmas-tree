/**
 * Global scene constants. Everything the art direction needs lives here.
 */
export const CONFIG = Object.freeze({
  fov: 45,
  cameraDesktop: [0, 2.9, 19.7],
  cameraMobile: [0, 2.9, 25.6],
  lookAt: [0, 1.05, 0],
  particleCount: 24000,
  minParticles: 2000,
  treeRadius: 3.55,
  treeHeight: 9.2,
  treeBaseY: -4.7,
  spiralTurns: 8.5,
  bloom: { strength: 0.78, radius: 0.9, threshold: 0.7 },
  maxPixelRatio: 2,
  stableGestureMs: 240,
  gestureCooldownMs: 1200,
  blessingExitMs: 2000,
  photoDistance: 13.4,
  blessingDistance: 12.6,
  frontPlaneZ: 3.8,
});

export const MODE = Object.freeze({
  TREE: 'tree',
  CLOUD: 'cloud',
  NUMBER: 'number',
  BLESSING: 'blessing',
});

export const MODE_META = Object.freeze({
  tree: { zh: '星光树', en: 'TREE', hint: '握拳，让星光归树' },
  cloud: { zh: '星云', en: 'NEBULA', hint: '张开手掌，散作星云' },
  number: { zh: '照片', en: 'MOMENT', hint: '伸 1–4 指，翻开一段回忆' },
  blessing: { zh: '祝福', en: 'BLESSING', hint: '双手入画，把心愿写给 TA' },
});

export const FONTS = Object.freeze({
  song: {
    label: '宋体 · 隽永',
    stack: '"Songti SC","STSong","SimSun","Noto Serif SC",Georgia,serif',
  },
  kai: {
    label: '楷体 · 手写',
    stack: '"Kaiti SC","STKaiti","KaiTi","Noto Serif SC",serif',
  },
  sans: {
    label: '黑体 · 现代',
    stack: '"PingFang SC","Microsoft YaHei","Noto Sans SC",Arial,sans-serif',
  },
  display: {
    label: '衬线 · 古典',
    stack: 'Georgia,"Times New Roman","Songti SC","SimSun",serif',
  },
});

export const DEFAULT_BLESSING = ['愿你被世界温柔以待', '圣诞快乐，闪闪发光'];

export const PALETTE = Object.freeze({
  warmWhite: 0xfff3d2,
  champagne: 0xffdda0,
  gold: 0xffc76a,
  amber: 0xffa84d,
  ice: 0xc9e4ff,
  rose: 0xff8fbd,
  pine: 0x0d3b32,
  deepRed: 0x8e1f2f,
});
