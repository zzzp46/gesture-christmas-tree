import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const TIPS = [
  { tip: 8, pip: 6 },
  { tip: 12, pip: 10 },
  { tip: 16, pip: 14 },
  { tip: 20, pip: 18 },
];

function dist2d(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Finger extension by the angle/ratio method:
 * dist(tip, wrist) / dist(pip, wrist) > 1.08
 * thumb: dist(tip4, landmark5) / dist(ip3, landmark5) > 1.18
 */
export function classifyHand(landmarks) {
  if (!landmarks || landmarks.length < 21) return null;
  const wrist = landmarks[0];
  const fingers = TIPS.map(({ tip, pip }) => {
    const tipPoint = landmarks[tip];
    const pipPoint = landmarks[pip];
    const tipDistance = dist2d(tipPoint, wrist);
    const pipDistance = Math.max(1e-5, dist2d(pipPoint, wrist));
    return tipDistance / pipDistance > 1.08;
  });
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const indexMcp = landmarks[5];
  const thumbExtended = dist2d(thumbTip, indexMcp) / Math.max(1e-5, dist2d(thumbIp, indexMcp)) > 1.18;
  const nonThumbCount = fingers.filter(Boolean).length;

  if (nonThumbCount === 0) {
    return { kind: 'fist', count: 0, thumb: thumbExtended, fingers };
  }
  if (nonThumbCount === 4 && thumbExtended) {
    return { kind: 'open', count: 5, thumb: true, fingers };
  }
  if (nonThumbCount >= 1 && nonThumbCount <= 4) {
    return { kind: 'number', count: nonThumbCount, thumb: thumbExtended, fingers };
  }
  return { kind: 'open', count: 5, thumb: thumbExtended, fingers };
}

export function gestureKey(gesture) {
  if (!gesture) return null;
  if (gesture.kind === 'number') return `number-${gesture.count}`;
  return gesture.kind;
}

export class HandTracker {
  constructor({ video, overlay, onFrame, onStatus }) {
    this.video = video;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.lastAt = 0;
    this.hands = [];
    this.gestures = [];
    this.starting = false;
    this.modelPromise = null;
    this.cameraActive = false;
    this.overlay.width = 480;
    this.overlay.height = 270;
  }

  status(state, detail = '') {
    if (this.onStatus) this.onStatus({ state, detail });
  }

  async initModel() {
    if (this.landmarker) return this.landmarker;
    if (this.modelPromise) return this.modelPromise;
    this.modelPromise = (async () => {
      this.status('model', '正在加载手势模型…');
      const fileset = await FilesetResolver.forVisionTasks(
        new URL('../vendor/mediapipe/wasm', import.meta.url).href,
      );
      const options = {
        baseOptions: {
          modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      };
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
      } catch (gpuError) {
        console.warn('GPU delegate unavailable, retrying hand tracking on CPU.', gpuError);
        options.baseOptions.delegate = 'CPU';
        this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
      }
      this.status('model-ready', '模型已就绪');
      return this.landmarker;
    })();
    return this.modelPromise;
  }

  async startCamera() {
    if (this.starting || this.cameraActive) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问');
    }
    this.starting = true;
    try {
      this.status('camera', '正在请求摄像头…');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
      });
      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play();
      this.cameraActive = true;
      this.status('camera-on', '双手已可入画');
      await this.initModel();
      this.status('ready', '等待双手入画');
      this.running = true;
    } finally {
      this.starting = false;
    }
  }

  /** The render loop calls this; it never queues a second detection. */
  detect(now) {
    if (!this.running || !this.landmarker || !this.cameraActive) return;
    if (this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;
    if (now - this.lastAt < 28) return;
    this.lastAt = now;

    let results;
    try {
      results = this.landmarker.detectForVideo(this.video, now);
    } catch (error) {
      console.warn('手势识别暂时失败', error);
      return;
    }
    const hands = results?.landmarks || [];
    this.hands = hands;
    this.gestures = hands.map((landmarks) => classifyHand(landmarks));
    this.drawOverlay(results);
    if (this.onFrame) {
      this.onFrame({
        hands,
        gestures: this.gestures,
        handedness: results?.handednesses || results?.handedness || [],
        at: now,
      });
    }
  }

  /** Live mirror while the 8 MB model is still being parsed. */
  drawVideoOnly() {
    if (!this.cameraActive) return;
    this.paintVideo();
  }

  paintVideo() {
    const ctx = this.ctx;
    const canvas = this.overlay;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (this.video.readyState < 2) return;

    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.video, 0, 0, width, height);
    ctx.restore();
    ctx.fillStyle = 'rgba(3,7,14,.28)';
    ctx.fillRect(0, 0, width, height);
    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.22, width / 2, height / 2, height * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(1,4,10,.6)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  drawOverlay(results) {
    this.paintVideo();
    const ctx = this.ctx;
    const canvas = this.overlay;
    const width = canvas.width;
    const height = canvas.height;

    const landmarks = results?.landmarks || [];
    const handedness = results?.handednesses || results?.handedness || [];
    landmarks.forEach((hand, index) => {
      const label = handedness[index]?.[0]?.categoryName || (index === 0 ? 'L' : 'R');
      const primary = label === 'Right' ? 'rgba(255,211,133,.95)' : 'rgba(255,157,191,.95)';
      const primaryDim = label === 'Right' ? 'rgba(255,211,133,.55)' : 'rgba(255,157,191,.55)';

      ctx.strokeStyle = primaryDim;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = primary;
      ctx.shadowBlur = 8;
      for (const [a, b] of CONNECTIONS) {
        const pa = hand[a];
        const pb = hand[b];
        ctx.beginPath();
        ctx.moveTo((1 - pa.x) * width, pa.y * height);
        ctx.lineTo((1 - pb.x) * width, pb.y * height);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      hand.forEach((point, pointIndex) => {
        const tip = pointIndex === 4 || pointIndex === 8 || pointIndex === 12 || pointIndex === 16 || pointIndex === 20;
        ctx.beginPath();
        ctx.arc((1 - point.x) * width, point.y * height, tip ? 4.5 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = tip ? primary : 'rgba(255,248,228,.8)';
        ctx.fill();
      });

      const gesture = this.gestures[index];
      const text = gesture
        ? gesture.kind === 'number'
          ? `${gesture.count} 指`
          : gesture.kind === 'fist'
            ? '握拳'
            : '张开'
        : '';
      if (text && hand[0]) {
        const x = (1 - hand[0].x) * width;
        const y = hand[0].y * height + 24;
        ctx.font = '600 18px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillStyle = 'rgba(3,6,12,.72)';
        const metrics = ctx.measureText(text);
        ctx.fillRect(x - metrics.width / 2 - 10, y - 17, metrics.width + 20, 26);
        ctx.fillStyle = primary;
        ctx.textAlign = 'center';
        ctx.fillText(text, x, y + 2);
      }
    });
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.cameraActive = false;
  }
}
