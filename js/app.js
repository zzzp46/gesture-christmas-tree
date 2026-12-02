import * as THREE from 'three';
import {
  CONFIG,
  DEFAULT_BLESSING,
  FONTS,
  MODE,
  MODE_META,
} from './constants.js';
import { clamp, damp, debounce, formatNumber } from './utils.js';
import { createStage, resizeStage } from './scene.js';
import { ParticleTree } from './tree.js';
import { DecorationWorld } from './decorations.js';
import { Fireworks } from './fireworks.js';
import { PhotoLibrary } from './photos.js';
import { PhotoDisplay } from './photo-display.js';
import { BlessingLayer } from './blessing.js';
import { HandTracker, classifyHand, gestureKey } from './hands.js';
import { Soundscape } from './sound.js';

const $ = (selector) => document.querySelector(selector);

const dom = {
  stage: $('#stage'),
  loader: $('#loader'),
  panel: $('#panel'),
  panelOpenBtn: $('#panelOpenBtn'),
  panelCloseBtn: $('#panelCloseBtn'),
  blessText: $('#blessText'),
  fontSelect: $('#fontSelect'),
  fontSize: $('#fontSize'),
  fontSizeOut: $('#fontSizeOut'),
  textColor: $('#textColor'),
  colorOut: $('#colorOut'),
  particleRange: $('#particleRange'),
  countOut: $('#countOut'),
  speedRange: $('#speedRange'),
  speedOut: $('#speedOut'),
  fireworkBtn: $('#fireworkBtn'),
  uploadBtn: $('#uploadBtn'),
  fileInput: $('#fileInput'),
  photoSlots: $('#photoSlots'),
  soundBtn: $('#soundBtn'),
  helpBtn: $('#helpBtn'),
  helpPanel: $('#helpPanel'),
  helpCloseBtn: $('#helpCloseBtn'),
  statusChip: $('#statusChip'),
  statusText: $('#statusText'),
  statusSub: $('#statusSub'),
  handCount: $('#handCount'),
  gestureLabel: $('#gestureLabel'),
  gestureMeta: $('#gestureMeta'),
  cameraShell: $('#cameraShell'),
  cameraState: $('#cameraState'),
  cameraBtn: $('#cameraBtn'),
  cameraVideo: $('#cameraVideo'),
  handOverlay: $('#handOverlay'),
  toast: $('#toast'),
  heroHint: $('#heroHint'),
  mobileBar: $('#mobileBar'),
};

const params = new URLSearchParams(window.location.search);
const skipCamera = params.get('camera') === '0' || params.get('nocamera') === '1';
const requestedMode = params.get('mode');
const requestedNumber = Number(params.get('n') || 2);

const world = createStage(dom.stage);
const photoLibrary = new PhotoLibrary();
const tree = new ParticleTree(world.scene);
const decorations = new DecorationWorld(world.scene, photoLibrary);
const fireworks = new Fireworks(world.scene);
const photoDisplay = new PhotoDisplay(world.camera, photoLibrary);
const blessing = new BlessingLayer(world.camera);
const sound = new Soundscape();

const state = {
  mode: MODE.TREE,
  number: clamp(requestedNumber || 2, 1, 4),
  particleCount: CONFIG.particleCount,
  panelOpen: window.innerWidth > 900,
  panelBeforeFocus: false,
  userOrbited: false,
  handCount: 0,
  cameraActive: false,
  cameraState: 'idle',
  blessingFromGesture: false,
  lastHandsAt: 0,
  firstFrame: true,
  readyAt: 0,
  digitLayout: null,
  isBlessingClass: false,
};

const anim = {
  scatter: 0,
  digit: 0,
  photo: 0,
  blessing: 0,
  treeOpacity: 1,
  ornamentScale: 1,
  bloom: CONFIG.bloom.strength,
};
const targets = {
  scatter: 0,
  digit: 0,
  photo: 0,
  blessing: 0,
  treeOpacity: 1,
  ornamentScale: 1,
  decoScale: 1,
  snow: 0.58,
};

let frameTime = performance.now();
let elapsedTime = 0;
const cameraRig = {
  target: new THREE.Vector3(...CONFIG.lookAt),
  yaw: 0,
  pitch: 0.094,
  radius: 19.8,
  targetYaw: 0,
  targetPitch: 0.094,
  targetRadius: 19.8,
  basePitch: 0.094,
  baseRadius: 19.8,
  recenterTimer: 0,
  spinYaw: 0,
  spinPitch: 0,
  dragging: false,
  pointerId: null,
  lastX: 0,
  lastY: 0,
  lastMoveAt: 0,
};

const fsm = {
  candidate: null,
  since: 0,
  lastTrigger: -1e9,
  lastCommitted: null,
  lastTwoAt: -1e9,
};

let toastTimer = 0;
let helpOpen = false;
let cameraAutoStarted = false;

/** Filled during init; kept as a stable object for loop callbacks. */
const app = { hands: null };

init();

function init() {
  dom.blessText.value = DEFAULT_BLESSING.join('\n');
  blessing.setSettings({
    lines: DEFAULT_BLESSING,
    font: 'song',
    size: 190,
    color: '#fff3d8',
  });
  setPanelOpen(state.panelOpen);
  renderPhotoSlots();
  updateSlider(dom.fontSize);
  updateSlider(dom.particleRange);
  updateSlider(dom.speedRange);
  updateCountLabel(state.particleCount);
  updateModeUI();
  resetRigFromConfig();
  bindUI();
  bindOrbit();
  bindKeyboard();
  handleResize();
  setMode(MODE.TREE, { source: 'init', silent: true });

  const tracker = new HandTracker({
    video: dom.cameraVideo,
    overlay: dom.handOverlay,
    onFrame: handleHandFrame,
    onStatus: handleCameraStatus,
  });
  app.hands = tracker;

  window.__xmas = {
    ready: false,
    setMode: (mode, options = {}) => setMode(mode, { ...options, source: 'api' }),
    setNumber: (number) => setMode(MODE.NUMBER, { number, source: 'api' }),
    gesture: (name) => triggerGestureName(name, 'api'),
    fireworks: () => doFireworks(true),
    classifyHand: (landmarks) => classifyHand(landmarks),
    simulateHands: (count, kind = 'open', number = 1) => {
      const gesture =
        kind === 'number'
          ? { kind: 'number', count: number, thumb: false, fingers: [] }
          : { kind, count: kind === 'open' ? 5 : 0, thumb: kind === 'open', fingers: [] };
      const hands = Array.from({ length: count }, () => ({}));
      handleHandFrame({
        hands,
        gestures: count === 1 ? [gesture] : Array.from({ length: count }, () => gesture),
        handedness: [],
        at: performance.now(),
      });
    },
    debug: { world, tree, decorations, fireworks, photoDisplay, blessing, cameraRig, state, anim, targets, fsm },
    getMetrics: () => ({
      mode: state.mode,
      number: state.number,
      particles: state.particleCount,
      density: Number(tree.density.toFixed(3)),
      handCount: state.handCount,
      cameraActive: state.cameraActive,
      scatter: Number(anim.scatter.toFixed(3)),
      digitMorph: Number(anim.digit.toFixed(3)),
      photoOpen: Number(anim.photo.toFixed(3)),
      blessingOpen: Number(anim.blessing.toFixed(3)),
      bloom: Number(world.bloomPass.strength.toFixed(3)),
      cameraYaw: Number(cameraRig.yaw.toFixed(3)),
      cameraRadius: Number(cameraRig.radius.toFixed(2)),
      treeOpacity: Number(anim.treeOpacity.toFixed(3)),
      decorationsScale: Number(decorations.baseScale.toFixed(3)),
      snowOpacity: Number(decorations.snowOpacity.toFixed(3)),
      photoRectHeight: photoDisplay.layout
        ? Number(((photoDisplay.layout.height / (photoDisplay.layout.halfH * 2)) * 83.5).toFixed(1))
        : 0,
      readyAt: state.readyAt,
      errors: window.__xmasErrors ? window.__xmasErrors.length : 0,
    }),
  };

  if (!skipCamera) {
    window.setTimeout(() => {
      if (cameraAutoStarted) return;
      cameraAutoStarted = true;
      startCamera();
    }, 1500);
  }

  if (requestedMode) {
    window.setTimeout(() => {
      if (requestedMode === 'number') {
        setMode(MODE.NUMBER, { number: state.number, source: 'demo', silent: true });
      } else if (Object.values(MODE).includes(requestedMode)) {
        setMode(requestedMode, { source: 'demo', silent: true });
      }
    }, 260);
  }

  requestAnimationFrame(loop);
}

function bindUI() {
  dom.panelOpenBtn.addEventListener('click', () => setPanelOpen(true));
  dom.panelCloseBtn.addEventListener('click', () => setPanelOpen(false));

  dom.blessText.addEventListener('input', () => {
    const lines = dom.blessText.value.split('\n');
    blessing.setSettings({ lines: [lines[0] || '', lines[1] || ''] });
  });
  dom.blessText.addEventListener('blur', () => {
    const lines = dom.blessText.value.split('\n').slice(0, 2);
    if (lines.length < 2) lines[1] = '';
    dom.blessText.value = lines.join('\n');
  });

  dom.fontSelect.addEventListener('change', () => {
    blessing.setSettings({ font: dom.fontSelect.value });
  });
  dom.fontSize.addEventListener('input', () => {
    const value = Number(dom.fontSize.value);
    dom.fontSizeOut.textContent = String(value);
    updateSlider(dom.fontSize);
    blessing.setSettings({ size: value });
  });
  dom.textColor.addEventListener('input', () => {
    dom.colorOut.textContent = dom.textColor.value.toUpperCase();
    blessing.setSettings({ color: dom.textColor.value });
  });

  dom.particleRange.addEventListener('input', () => {
    const value = Number(dom.particleRange.value);
    updateSlider(dom.particleRange);
    updateCountLabel(value);
    state.particleCount = value;
    scheduleParticleRebuild(value);
  });

  dom.speedRange.addEventListener('input', () => {
    dom.speedOut.textContent = Number(dom.speedRange.value).toFixed(1);
    updateSlider(dom.speedRange);
  });

  dom.fireworkBtn.addEventListener('click', () => doFireworks(true));
  dom.uploadBtn.addEventListener('click', () => dom.fileInput.click());
  dom.fileInput.addEventListener('change', handleFileUpload);

  dom.photoSlots.addEventListener('click', (event) => {
    const button = event.target.closest('[data-slot]');
    if (!button) return;
    const index = Number(button.dataset.slot);
    setMode(MODE.NUMBER, { number: index + 1, source: 'panel' });
    if (window.innerWidth < 900) setPanelOpen(false);
  });

  dom.soundBtn.addEventListener('click', () => toggleSound());
  dom.helpBtn.addEventListener('click', () => setHelp(!helpOpen));
  dom.helpCloseBtn.addEventListener('click', () => setHelp(false));
  dom.cameraBtn.addEventListener('click', () => startCamera());

  dom.mobileBar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'tree') setMode(MODE.TREE, { source: 'mobile' });
    else if (action === 'cloud') setMode(MODE.CLOUD, { source: 'mobile' });
    else if (action === 'blessing') setMode(MODE.BLESSING, { source: 'mobile' });
    else if (action === 'number') {
      setMode(MODE.NUMBER, { number: Number(button.dataset.number), source: 'mobile' });
    }
  });

  dom.helpPanel.addEventListener('click', (event) => {
    if (event.target === dom.helpPanel) setHelp(false);
  });
}

function bindKeyboard() {
  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const tag = target instanceof Element ? target.tagName : '';
    const inputType = target instanceof HTMLInputElement ? target.type : '';
    const isTyping =
      target instanceof Element &&
      (target.isContentEditable ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && !['range', 'color', 'file', 'button', 'checkbox', 'radio'].includes(inputType)));
    if (isTyping) {
      if (event.key === 'Escape') target.blur();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === '0') {
      setMode(MODE.TREE, { source: 'keyboard' });
    } else if (key === '5') {
      setMode(MODE.CLOUD, { source: 'keyboard' });
    } else if (key >= '1' && key <= '4') {
      setMode(MODE.NUMBER, { number: Number(key), source: 'keyboard' });
    } else if (key === 'b') {
      if (state.mode === MODE.BLESSING) setMode(MODE.TREE, { source: 'keyboard' });
      else setMode(MODE.BLESSING, { source: 'keyboard' });
    } else if (key === 'f') {
      doFireworks(true);
    } else if (key === 'h') {
      setHelp(!helpOpen);
    } else if (key === 'm') {
      toggleSound();
    } else if (event.key === 'Escape') {
      if (helpOpen) setHelp(false);
      else setPanelOpen(false);
    } else {
      return;
    }
    event.preventDefault();
  });
}

function bindOrbit() {
  const stage = dom.stage;

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    cameraRig.dragging = true;
    cameraRig.pointerId = event.pointerId;
    cameraRig.lastX = event.clientX;
    cameraRig.lastY = event.clientY;
    cameraRig.lastMoveAt = performance.now();
    cameraRig.spinYaw = 0;
    cameraRig.spinPitch = 0;
    state.userOrbited = true;
    stage.classList.add('is-dragging');
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best effort */
    }
  });

  stage.addEventListener('pointermove', (event) => {
    if (!cameraRig.dragging || event.pointerId !== cameraRig.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - cameraRig.lastX;
    const dy = event.clientY - cameraRig.lastY;
    cameraRig.lastX = event.clientX;
    cameraRig.lastY = event.clientY;

    const yawDelta = -dx * 0.0052;
    const pitchDelta = dy * 0.0042;
    cameraRig.targetYaw += yawDelta;
    cameraRig.targetPitch = clamp(cameraRig.targetPitch + pitchDelta, -0.08, 1.08);
    cameraRig.spinYaw = yawDelta * 24;
    cameraRig.spinPitch = pitchDelta * 12;
    cameraRig.lastMoveAt = performance.now();
    cameraRig.recenterTimer = 0;
  });

  const endDrag = (event) => {
    if (!cameraRig.dragging) return;
    if (event.pointerId !== cameraRig.pointerId) return;
    cameraRig.dragging = false;
    cameraRig.pointerId = null;
    stage.classList.remove('is-dragging');
    if (performance.now() - cameraRig.lastMoveAt > 80) {
      cameraRig.spinYaw = 0;
      cameraRig.spinPitch = 0;
    }
    try {
      stage.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('lostpointercapture', () => {
    cameraRig.dragging = false;
    cameraRig.pointerId = null;
    stage.classList.remove('is-dragging');
  });

  stage.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      state.userOrbited = true;
      cameraRig.targetRadius = clamp(
        cameraRig.targetRadius + event.deltaY * 0.012,
        13.8,
        31,
      );
    },
    { passive: false },
  );

  stage.addEventListener(
    'touchstart',
    (event) => {
      event.preventDefault();
    },
    { passive: false },
  );
  stage.addEventListener(
    'touchmove',
    (event) => {
      event.preventDefault();
    },
    { passive: false },
  );

  stage.addEventListener('dblclick', () => {
    state.userOrbited = false;
    resetRigFromConfig();
    showToast('视角已回到正前方');
  });
}

function setPanelOpen(open) {
  state.panelOpen = open;
  document.body.classList.toggle('panel-open', open);
  dom.panelOpenBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setHelp(open) {
  helpOpen = open;
  dom.helpPanel.hidden = !open;
  document.body.classList.toggle('help-open', open);
  dom.helpBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function updateSlider(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value);
  const percent = ((value - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${percent}%`);
}

function updateCountLabel(value) {
  dom.countOut.textContent = formatNumber(value);
}

const scheduleParticleRebuild = debounce((value) => {
  tree.setCount(value);
  updateDigitLayout(true);
}, 100);

function renderPhotoSlots() {
  dom.photoSlots.innerHTML = photoLibrary.slots
    .map((slot, index) => {
      const active = state.mode === MODE.NUMBER && state.number === index + 1;
      return `<button type="button" class="photo-slot${active ? ' active' : ''}" data-slot="${index}" aria-label="查看第 ${index + 1} 张照片" aria-pressed="${active}">
        <img src="${slot.thumbnail}" alt="" draggable="false">
        <span>0${index + 1}</span>
      </button>`;
    })
    .join('');
}

async function handleFileUpload() {
  const files = dom.fileInput.files;
  if (!files || !files.length) return;
  const before = dom.uploadBtn.innerHTML;
  dom.uploadBtn.disabled = true;
  dom.uploadBtn.innerHTML = '<span>◌</span> 读取中…';
  try {
    const loaded = await photoLibrary.loadFiles(files);
    if (!loaded) {
      showToast('没有读到可用的图片');
      return;
    }
    renderPhotoSlots();
    decorations.refreshPhotos();
    photoDisplay.invalidateCache();
    setMode(MODE.NUMBER, { number: 1, source: 'panel' });
    if (!state.cameraActive) showToast(`已装入 ${loaded} 张照片 · 伸 1–4 指或点击数字翻开`);
    else showToast(`已装入 ${loaded} 张照片 · 伸 1–4 指翻开`);
  } catch (error) {
    console.error('照片读取失败', error);
    showToast('照片读取失败，请换一张试试');
  } finally {
    dom.uploadBtn.disabled = false;
    dom.uploadBtn.innerHTML = before;
    dom.fileInput.value = '';
  }
}

function doFireworks(withMessage = true) {
  fireworks.celebrate();
  sound.sparkle();
  if (withMessage) showToast('✦ 烟花已点亮 · 十二月的夜空');
}

function showToast(message) {
  if (!message) return;
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove('show'), 2600);
}

async function toggleSound() {
  try {
    if (!sound.enabled) {
      await sound.enable();
      document.body.classList.add('sound-on');
      dom.soundBtn.setAttribute('aria-label', '关闭声音');
      showToast('声音已开启 · 轻雪与铃音');
    } else {
      sound.disable();
      document.body.classList.remove('sound-on');
      dom.soundBtn.setAttribute('aria-label', '开启声音');
      showToast('声音已关闭');
    }
  } catch (error) {
    console.warn('音频不可用', error);
    showToast('当前浏览器无法播放声音');
  }
}

/* ————————————————————————————————————————————————
   Mode choreography
   ———————————————————————————————————————————————— */
function setMode(mode, options = {}) {
  if (!Object.values(MODE).includes(mode)) return;
  const previous = state.mode;
  if (mode === MODE.NUMBER) {
    state.number = clamp(Number(options.number ?? state.number) || 1, 1, 4);
  }

  state.mode = mode;
  state.blessingFromGesture = mode === MODE.BLESSING && options.source === 'gesture';
  if (mode === MODE.BLESSING) {
    fsm.lastTwoAt = performance.now();
    state.blessingFromGesture = options.source === 'gesture';
  }

  if (mode === MODE.NUMBER) {
    photoDisplay.setPhoto(state.number - 1);
    updateDigitLayout(true);
  }
  if (mode === MODE.BLESSING) {
    state.blessingFromGesture = options.source === 'gesture';
    blessing.setSettings({
      lines: getBlessingLines(),
      font: dom.fontSelect.value,
      size: Number(dom.fontSize.value),
      color: dom.textColor.value,
    });
  }

  const wasFocusMode = previous === MODE.NUMBER || previous === MODE.BLESSING;
  const isFocusMode = mode === MODE.NUMBER || mode === MODE.BLESSING;
  if (isFocusMode && !wasFocusMode) {
    // A photo or a letter deserves the full stage.
    state.panelBeforeFocus = state.panelOpen && window.innerWidth > 900;
    if (state.panelBeforeFocus) setPanelOpen(false);
  } else if (!isFocusMode && wasFocusMode && state.panelBeforeFocus && window.innerWidth > 900) {
    setPanelOpen(true);
    state.panelBeforeFocus = false;
  }

  if (mode === MODE.TREE && options.fireworks) {
    fireworks.celebrate();
    sound.sparkle();
  }

  if (mode === MODE.NUMBER || mode === MODE.BLESSING) {
    cameraRig.recenterTimer = mode === MODE.BLESSING ? 3.4 : 2.2;
  }

  refreshTargets();
  updateModeUI();
  document.body.classList.toggle('blessing-mode', mode === MODE.BLESSING);

  if (options.source !== 'init' && options.source !== 'demo' && options.source !== 'auto') {
    document.body.classList.add('has-interacted');
    if (sound.enabled) sound.chime(mode);
  }

  if (options.source !== 'init' && options.source !== 'demo' && !options.silent) {
    if (mode === MODE.TREE && options.fireworks) {
      showToast('✊ 星光归树 · 烟花已经点燃');
    } else if (mode === MODE.TREE) {
      showToast('星光重新回到树上');
    } else if (mode === MODE.CLOUD) {
      showToast(`手掌张开 · ${formatNumber(state.particleCount)} 颗星散作星云`);
    } else if (mode === MODE.NUMBER) {
      showToast(`第 0${state.number} 段回忆 · 已为你翻开`);
    } else if (mode === MODE.BLESSING) {
      showToast('双手入画 · 这句祝福，正对着镜头');
    }
  }

  if (options.source === 'keyboard' || options.source === 'mobile' || options.source === 'panel' || options.source === 'api') {
    fsm.candidate = null;
    fsm.since = 0;
    fsm.lastCommitted = '__manual__';
  }
}

function getBlessingLines() {
  const raw = dom.blessText.value.split('\n');
  return [raw[0] || '', raw[1] || ''];
}

function refreshTargets() {
  switch (state.mode) {
    case MODE.CLOUD:
      Object.assign(targets, {
        scatter: 1,
        digit: 0,
        photo: 0,
        blessing: 0,
        treeOpacity: 1,
        ornamentScale: 0.001,
        decoScale: 0.62,
        snow: 0.58,
      });
      break;
    case MODE.NUMBER:
      Object.assign(targets, {
        scatter: 0,
        digit: 1,
        photo: 1,
        blessing: 0,
        treeOpacity: 0.95,
        ornamentScale: 0.001,
        decoScale: 0.1,
        snow: 0.34,
      });
      break;
    case MODE.BLESSING:
      Object.assign(targets, {
        scatter: 0,
        digit: 0,
        photo: 0,
        blessing: 1,
        treeOpacity: 0.38,
        ornamentScale: 0.34,
        decoScale: 0.34,
        snow: 0.28,
      });
      break;
    case MODE.TREE:
    default:
      Object.assign(targets, {
        scatter: 0,
        digit: 0,
        photo: 0,
        blessing: 0,
        treeOpacity: 1,
        ornamentScale: 1,
        decoScale: 1,
        snow: 0.58,
      });
      break;
  }
  decorations.setScaleTarget(targets.decoScale);
  decorations.setSnowOpacityTarget(targets.snow);
}

function updateModeUI() {
  const meta = MODE_META[state.mode];
  const numberLabel = state.mode === MODE.NUMBER ? `照片 0${state.number}` : meta.zh;
  const subLabel = state.mode === MODE.NUMBER ? `MOMENT 0${state.number}` : meta.en;
  dom.statusText.textContent = numberLabel;
  dom.statusSub.textContent = subLabel;
  dom.statusChip.classList.remove('mode-tree', 'mode-cloud', 'mode-number', 'mode-blessing');
  dom.statusChip.classList.add(`mode-${state.mode}`);
  document.body.dataset.mode = state.mode;

  dom.mobileBar.querySelectorAll('button').forEach((button) => {
    const action = button.dataset.action;
    let active = false;
    if (action === 'tree') active = state.mode === MODE.TREE;
    else if (action === 'cloud') active = state.mode === MODE.CLOUD;
    else if (action === 'blessing') active = state.mode === MODE.BLESSING;
    else if (action === 'number') active = state.mode === MODE.NUMBER && state.number === Number(button.dataset.number);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  dom.photoSlots.querySelectorAll('.photo-slot').forEach((button, index) => {
    const active = state.mode === MODE.NUMBER && state.number === index + 1;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function updateDigitLayout(force = false) {
  const camera = world.camera;
  const aspect = camera.aspect || 1;
  const d = CONFIG.frontPlaneZ;
  const forwardDistance = Math.max(7, camera.position.z - d);
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * forwardDistance;
  const halfW = halfH * aspect;
  const fullH = halfH * 2;

  let height;
  let centerX;
  let centerY;
  if (aspect < 0.92) {
    // Portrait: stack the digit over the photo instead of squeezing both
    // horizontally. The number keeps the upper-left quadrant.
    height = fullH * 0.28;
    centerX = -halfW * 0.3;
    centerY = halfH * 0.55;
  } else {
    height = fullH * 0.58;
    centerX = -halfW * 0.53;
    centerY = 1.36;
  }

  const layout = { z: d, halfH, halfW, height: Math.min(height, 8.8), centerX, centerY };
  state.digitLayout = layout;
  if (force || state.mode === MODE.NUMBER || anim.digit > 0.01) {
    tree.setDigit(state.number, layout);
  }
}

/* ————————————————————————————————————————————————
   Hand tracking + stable gesture state machine
   ———————————————————————————————————————————————— */
function handleHandFrame(payload) {
  const now = payload.at || performance.now();
  state.lastHandsAt = now;
  state.handCount = payload.hands.length;
  updateHandUI(payload);

  let desired = null;
  if (payload.hands.length >= 2) {
    desired = 'blessing';
    fsm.lastTwoAt = now;
    if (state.mode === MODE.BLESSING) state.blessingFromGesture = true;
  } else if (payload.hands.length === 1 && payload.gestures[0]) {
    desired = gestureKey(payload.gestures[0]);
  }

  if (state.mode === MODE.BLESSING) {
    if (payload.hands.length >= 2) return;
    // The loop owns the 2 second exit so it still fires if detection stalls.
    return;
  }

  if (!desired) {
    fsm.candidate = null;
    fsm.since = 0;
    if (payload.hands.length === 0) fsm.lastCommitted = null;
    return;
  }

  if (desired !== fsm.candidate) {
    fsm.candidate = desired;
    fsm.since = now;
  }

  if (now - fsm.since < CONFIG.stableGestureMs) return;
  if (now - fsm.lastTrigger < CONFIG.gestureCooldownMs) return;
  if (desired === fsm.lastCommitted) return;

  fsm.lastTrigger = now;
  fsm.lastCommitted = desired;
  triggerGestureName(desired, 'gesture');
}

function triggerGestureName(name, source = 'gesture') {
  const normalized = String(name).toLowerCase();
  if (normalized === 'fist') {
    setMode(MODE.TREE, { source, fireworks: true });
  } else if (normalized === 'open' || normalized === 'cloud') {
    setMode(MODE.CLOUD, { source });
  } else if (normalized === 'blessing' || normalized === 'two') {
    setMode(MODE.BLESSING, { source });
  } else if (/^number-[1-4]$/.test(normalized)) {
    setMode(MODE.NUMBER, { number: Number(normalized.slice(-1)), source });
  } else if (/^[1-4]$/.test(normalized)) {
    setMode(MODE.NUMBER, { number: Number(normalized), source });
  } else {
    return;
  }
  fsm.lastTrigger = performance.now();
  fsm.lastCommitted = normalized.startsWith('number') ? `number-${state.number}` : normalized;
}

function updateHandUI(payload) {
  const count = payload.hands.length;
  dom.handCount.textContent = `${count} ${count === 1 ? 'HAND' : 'HANDS'}`;
  dom.cameraShell.classList.toggle('dual', count >= 2);

  if (count >= 2) {
    dom.gestureLabel.textContent = '双手已入画';
    dom.gestureMeta.textContent = state.mode === MODE.BLESSING
      ? '祝福模式 · 移开双手 2 秒退出'
      : '稳定 240ms · 即将点亮祝福';
    return;
  }
  if (count === 1) {
    const gesture = payload.gestures[0];
    if (!gesture) {
      dom.gestureLabel.textContent = '正在辨认…';
      dom.gestureMeta.textContent = '把手掌完整放进画面';
      return;
    }
    if (gesture.kind === 'fist') {
      dom.gestureLabel.textContent = '握拳';
      dom.gestureMeta.textContent = '聚成树 · 点燃烟花';
    } else if (gesture.kind === 'open') {
      dom.gestureLabel.textContent = '张开手掌';
      dom.gestureMeta.textContent = '散成星云';
    } else {
      dom.gestureLabel.textContent = `${gesture.count} 根手指`;
      dom.gestureMeta.textContent = `翻开第 ${gesture.count} 张照片`;
    }
    return;
  }
  dom.gestureLabel.textContent = state.cameraActive ? '等待手势' : '尚未启用摄像头';
  dom.gestureMeta.textContent = state.cameraActive ? '握拳 · 张开 · 1–4 指 · 双手' : '点击上方启用，或使用按钮体验';
}

function handleCameraStatus({ state: cameraState, detail }) {
  state.cameraState = cameraState;
  dom.cameraState.textContent = detail || '双手入画';
  if (cameraState === 'camera-on' || cameraState === 'ready' || cameraState === 'model-ready') {
    state.cameraActive = true;
    dom.cameraShell.classList.add('active');
  }
  if (cameraState === 'error' || cameraState === 'idle') {
    state.cameraActive = false;
    dom.cameraShell.classList.remove('active');
  }
}

async function startCamera() {
  if (!app.hands) return;
  try {
    dom.cameraBtn.disabled = true;
    dom.cameraState.textContent = '正在请求摄像头…';
    await app.hands.startCamera();
    state.cameraActive = true;
    dom.cameraShell.classList.add('active');
  } catch (error) {
    state.cameraActive = false;
    dom.cameraShell.classList.remove('active');
    dom.cameraBtn.disabled = false;
    const name = error?.name || '';
    let message = '摄像头暂不可用 · 仍可使用按钮和键盘';
    if (name === 'NotAllowedError' || name === 'SecurityError') message = '摄像头未授权 · 仍可使用按钮和键盘';
    else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') message = '没有找到摄像头 · 仍可使用按钮体验';
    else if (name === 'NotReadableError') message = '摄像头被其他应用占用';
    dom.cameraState.textContent = message;
    dom.gestureLabel.textContent = '等待手势';
    dom.gestureMeta.textContent = '也可以点击照片编号直接体验';
    showToast(message);
    if (name === 'NotFoundError' || name === 'NotAllowedError') return;
    console.info('Camera unavailable:', error?.message || error);
  }
}

/* ————————————————————————————————————————————————
   Render loop
   ———————————————————————————————————————————————— */
function loop(now) {
  const current = typeof now === 'number' ? now : performance.now();
  const dt = Math.min(0.05, Math.max(0, (current - frameTime) / 1000));
  frameTime = current;
  elapsedTime += dt;
  const elapsed = elapsedTime;
  const speed = Number(dom.speedRange.value);
  const motionRate = 3.0 + speed * 0.55;

  anim.scatter = damp(anim.scatter, targets.scatter, motionRate, dt);
  anim.digit = damp(anim.digit, targets.digit, motionRate + 1.0, dt);
  anim.photo = damp(anim.photo, targets.photo, 5.8, dt);
  const blessingRate = targets.blessing > anim.blessing ? motionRate * 0.55 : 8.5;
  anim.blessing = damp(anim.blessing, targets.blessing, blessingRate, dt);
  anim.treeOpacity = damp(anim.treeOpacity, targets.treeOpacity, 3.6, dt);
  anim.ornamentScale = damp(anim.ornamentScale, targets.ornamentScale, 4.2, dt);

  tree.setScatter(anim.scatter);
  tree.setDigitMorph(anim.digit);
  tree.setOpacity(anim.treeOpacity);
  tree.setOrnamentScale(anim.ornamentScale);
  tree.update(dt, elapsed);

  decorations.update(dt, elapsed);
  fireworks.update(dt);
  blessing.update(elapsed);
  blessing.setOpen(anim.blessing);
  photoDisplay.setOpen(anim.photo);

  const bloomDensity = 0.72 + 0.28 * tree.density;
  let bloomTarget = CONFIG.bloom.strength * bloomDensity;
  if (state.mode === MODE.BLESSING) bloomTarget = CONFIG.bloom.strength * 0.16;
  else if (state.mode === MODE.NUMBER) bloomTarget *= 0.78;
  else if (state.mode === MODE.CLOUD) bloomTarget *= 1.05;
  anim.bloom = damp(anim.bloom, bloomTarget, 3.5, dt);
  world.bloomPass.strength = anim.bloom;

  updateCamera(dt);
  if (app.hands) {
    app.hands.detect(now);
    if (!app.hands.landmarker) app.hands.drawVideoOnly();
  }

  if (state.mode === MODE.BLESSING && state.blessingFromGesture) {
    if (now - fsm.lastTwoAt > CONFIG.blessingExitMs) {
      setMode(MODE.TREE, { source: 'auto', silent: false });
      fsm.lastTwoAt = now;
      fsm.lastTrigger = now;
      fsm.lastCommitted = null;
      fsm.candidate = null;
      showToast('双手离开 2 秒 · 已回到星光树');
    }
  }

  world.composer.render();

  if (state.firstFrame) {
    state.firstFrame = false;
    state.readyAt = performance.now();
    window.__xmas.ready = true;
    requestAnimationFrame(() => {
      dom.loader.classList.add('is-done');
      window.setTimeout(() => {
        dom.loader.hidden = true;
      }, 900);
    });
  }

  requestAnimationFrame(loop);
}

function updateCamera(dt) {
  const rig = cameraRig;
  if (rig.recenterTimer > 0) {
    rig.recenterTimer -= dt;
    rig.targetYaw = damp(rig.targetYaw, 0, 3.2, dt);
    rig.targetPitch = damp(rig.targetPitch, rig.basePitch, 2.6, dt);
  }

  if (!rig.dragging) {
    rig.targetYaw += rig.spinYaw * dt;
    rig.targetPitch = clamp(rig.targetPitch + rig.spinPitch * dt, -0.08, 1.08);
    const decay = Math.exp(-3.1 * dt);
    rig.spinYaw *= decay;
    rig.spinPitch *= decay;
    if (Math.abs(rig.spinYaw) < 0.001) rig.spinYaw = 0;
    if (Math.abs(rig.spinPitch) < 0.001) rig.spinPitch = 0;
  }

  rig.yaw = damp(rig.yaw, rig.targetYaw, 14, dt);
  rig.pitch = damp(rig.pitch, rig.targetPitch, 14, dt);
  rig.radius = damp(rig.radius, rig.targetRadius, 10, dt);

  const cosPitch = Math.cos(rig.pitch);
  world.camera.position.set(
    rig.target.x + Math.sin(rig.yaw) * rig.radius * cosPitch,
    rig.target.y + Math.sin(rig.pitch) * rig.radius,
    rig.target.z + Math.cos(rig.yaw) * rig.radius * cosPitch,
  );
  world.camera.lookAt(rig.target);
}

function resetRigFromConfig() {
  const start = window.innerWidth < 760 ? CONFIG.cameraMobile : CONFIG.cameraDesktop;
  const offset = new THREE.Vector3(start[0], start[1], start[2]).sub(cameraRig.target);
  const radius = offset.length();
  const pitch = Math.asin(offset.y / radius);
  cameraRig.baseRadius = radius;
  cameraRig.basePitch = pitch;
  cameraRig.radius = radius;
  cameraRig.targetRadius = radius;
  cameraRig.yaw = 0;
  cameraRig.targetYaw = 0;
  cameraRig.pitch = pitch;
  cameraRig.targetPitch = pitch;
  cameraRig.spinYaw = 0;
  cameraRig.spinPitch = 0;
  cameraRig.recenterTimer = 0;
  world.camera.position.set(...start);
  world.camera.lookAt(cameraRig.target);
}

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  resizeStage(world, width, height);
  const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxPixelRatio);
  tree.setPixelRatio(dpr);
  fireworks.setPixelRatio(dpr);

  if (!state.userOrbited && state.mode === MODE.TREE) {
    resetRigFromConfig();
  }

  photoDisplay.setLayout();
  blessing.setLayout();
  updateDigitLayout(true);
}

window.addEventListener('resize', debounce(handleResize, 80));

window.addEventListener('error', (event) => {
  console.error('[Christmas tree]', event.error || event.message);
  if (!window.__xmasErrors) window.__xmasErrors = [];
  window.__xmasErrors.push(String(event.message || event.error));
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[Christmas tree] Unhandled promise rejection', event.reason);
  if (!window.__xmasErrors) window.__xmasErrors = [];
  window.__xmasErrors.push(String(event.reason));
});

dom.stage.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  showToast('图形上下文丢失，正在等待恢复…');
});

window.addEventListener('beforeunload', () => {
  if (app.hands) app.hands.stop();
});
