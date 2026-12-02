import { createCanvas, drawHeart, mulberry32, roundRectPath } from './utils.js';

const PHOTO_W = 900;
const PHOTO_H = 1125;
const CAPTIONS = ['冬夜 · 2025', '壁炉旁 · 2025', '极光 · 2024', '初雪 · 2025'];

/** Four little procedural memories, so the photo gesture works out of the box. */
export class PhotoLibrary {
  constructor() {
    this.slots = Array.from({ length: 4 }, (_, index) => ({
      source: generatePlaceholderPhoto(index),
      index,
      caption: CAPTIONS[index],
      custom: false,
      thumbnail: '',
    }));
    this.slots.forEach((slot) => {
      slot.thumbnail = makeThumbnail(slot.source);
    });
  }

  get(index) {
    return this.slots[Math.max(0, Math.min(3, index))];
  }

  async loadFiles(fileList) {
    const files = Array.from(fileList)
      .filter((file) => /^image\//.test(file.type))
      .slice(0, 4);
    if (!files.length) return 0;

    let loaded = 0;
    for (const [index, file] of files.entries()) {
      try {
        const bitmap = await createImageBitmap(file);
        const source = createCanvas(PHOTO_W, PHOTO_H);
        drawCover(source.getContext('2d'), bitmap, 0, 0, PHOTO_W, PHOTO_H, 0);
        const slot = this.slots[index];
        slot.source = source;
        slot.custom = true;
        slot.caption = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || `我的照片 ${index + 1}`;
        slot.thumbnail = makeThumbnail(source);
        if (bitmap.close) bitmap.close();
        loaded += 1;
      } catch (error) {
        console.warn('无法读取图片', file.name, error);
      }
    }
    return loaded;
  }
}

export function drawCover(ctx, image, x, y, width, height, radius = 0, focusY = 0.5) {
  const sourceW = image.width || image.videoWidth || PHOTO_W;
  const sourceH = image.height || image.videoHeight || PHOTO_H;
  const scale = Math.max(width / sourceW, height / sourceH);
  const drawW = sourceW * scale;
  const drawH = sourceH * scale;
  const drawX = x + (width - drawW) / 2;
  const drawY = y + (height - drawH) * focusY;

  ctx.save();
  if (radius > 0) {
    roundRectPath(ctx, x, y, width, height, radius);
    ctx.clip();
  }
  ctx.drawImage(image, drawX, drawY, drawW, drawH);
  ctx.restore();
}

/** Rounded gold frame, transparent margins, caption and a tiny pink heart. */
export function renderFramedPhoto(source, index, caption, width = 1200, height = 1500) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const frame = 66;
  const radius = 38;
  const innerW = width - frame * 2;
  const innerH = height - frame * 2 - 166;

  ctx.clearRect(0, 0, width, height);

  ctx.save();
  ctx.shadowColor = 'rgba(255,188,98,.5)';
  ctx.shadowBlur = 46;
  ctx.fillStyle = 'rgba(15,12,20,.84)';
  roundRectPath(ctx, frame - 12, frame - 12, innerW + 24, innerH + 190, radius + 10);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, frame - 8, frame - 8, innerW + 16, innerH + 16, radius + 5);
  ctx.strokeStyle = 'rgba(255,220,158,.92)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, frame, frame, innerW, innerH, radius);
  ctx.clip();
  drawCover(ctx, source, frame, frame, innerW, innerH, 0);
  const wash = ctx.createLinearGradient(0, innerH * 0.62, 0, innerH + frame);
  wash.addColorStop(0, 'rgba(7,9,16,0)');
  wash.addColorStop(1, 'rgba(7,9,16,.52)');
  ctx.fillStyle = wash;
  ctx.fillRect(frame, frame, innerW, innerH);
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, frame, frame, innerW, innerH, radius);
  ctx.strokeStyle = 'rgba(255,250,235,.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Inner hairline, tiny "film" marks.
  ctx.strokeStyle = 'rgba(255,220,158,.25)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, frame + 18, frame + 18, innerW - 36, innerH - 36, radius - 12);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,242,214,.9)';
  ctx.font = '600 34px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(`MOMENT 0${index + 1}`, frame + 8, height - 172);

  ctx.fillStyle = 'rgba(255,225,173,.66)';
  ctx.font = '400 42px "Songti SC","STSong","SimSun",serif';
  ctx.fillText(caption || CAPTIONS[index] || '', frame + 8, height - 102);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,225,173,.48)';
  ctx.font = '400 24px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(`${index + 1} / 4`, width - frame - 8, height - 174);

  // The hidden-at-the-end pink heart.
  ctx.save();
  ctx.shadowColor = 'rgba(255,122,177,.75)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ff8fbd';
  drawHeart(ctx, width - frame - 32, height - 108, 32);
  ctx.fill();
  ctx.restore();

  return canvas;
}

export function makeMiniFrameCanvas(source, index, caption) {
  const canvas = createCanvas(512, 640);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 640);
  ctx.save();
  ctx.shadowColor = 'rgba(255,190,100,.45)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(35,23,22,.88)';
  roundRectPath(ctx, 30, 30, 452, 580, 24);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, 44, 44, 424, 472, 16);
  ctx.clip();
  drawCover(ctx, source, 44, 44, 424, 472, 0);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,220,160,.9)';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 38, 38, 436, 484, 18);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,236,202,.8)';
  ctx.font = '500 24px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(caption || `MOMENT 0${index + 1}`, 256, 586);
  return canvas;
}

function makeThumbnail(source) {
  const canvas = createCanvas(240, 300);
  drawCover(canvas.getContext('2d'), source, 0, 0, 240, 300, 8);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function generatePlaceholderPhoto(index) {
  const canvas = createCanvas(PHOTO_W, PHOTO_H);
  const ctx = canvas.getContext('2d');
  const random = mulberry32(4400 + index * 317);

  if (index === 0) paintMoonlitPines(ctx, random);
  else if (index === 1) paintGoldenTable(ctx, random);
  else if (index === 2) paintAurora(ctx, random);
  else paintFirstSnow(ctx, random);

  addGrain(ctx, random, 0.06);
  addVignette(ctx);
  return canvas;
}

function paintMoonlitPines(ctx, random) {
  const sky = ctx.createLinearGradient(0, 0, 0, PHOTO_H);
  sky.addColorStop(0, '#06131f');
  sky.addColorStop(0.44, '#153442');
  sky.addColorStop(0.72, '#5d5550');
  sky.addColorStop(1, '#172123');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  const moonX = 630;
  const moonY = 280;
  const halo = ctx.createRadialGradient(moonX, moonY, 20, moonX, moonY, 260);
  halo.addColorStop(0, 'rgba(255,239,196,.42)');
  halo.addColorStop(0.5, 'rgba(255,206,130,.12)');
  halo.addColorStop(1, 'rgba(255,206,130,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
  ctx.beginPath();
  ctx.fillStyle = '#fff1c7';
  ctx.arc(moonX, moonY, 64, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 110; i += 1) {
    const x = random() * PHOTO_W;
    const y = random() * 560;
    const a = random() * 0.8;
    ctx.fillStyle = `rgba(255,244,216,${a})`;
    ctx.fillRect(x, y, random() < 0.12 ? 2 : 1, 1);
  }

  // Layered mountain silhouettes.
  drawRidge(ctx, random, 540, 90, 'rgba(24,42,49,.9)');
  drawRidge(ctx, random, 640, 70, 'rgba(13,28,32,.95)');

  const snow = ctx.createLinearGradient(0, 690, 0, PHOTO_H);
  snow.addColorStop(0, '#b6c4c5');
  snow.addColorStop(0.4, '#798e90');
  snow.addColorStop(1, '#314447');
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(0, 770);
  ctx.bezierCurveTo(250, 700, 580, 780, PHOTO_W, 715);
  ctx.lineTo(PHOTO_W, PHOTO_H);
  ctx.lineTo(0, PHOTO_H);
  ctx.closePath();
  ctx.fill();

  drawPine(ctx, 112, 820, 1.35, '#0b1b1d');
  drawPine(ctx, 220, 870, 0.8, '#0d2022');
  drawPine(ctx, 766, 850, 1.6, '#0a191c');
  drawPine(ctx, 840, 930, 0.9, '#0c1e20');
  drawPine(ctx, 650, 930, 0.65, '#102426');

  for (let i = 0; i < 130; i += 1) {
    const x = random() * PHOTO_W;
    const y = 690 + random() * 400;
    ctx.fillStyle = `rgba(244,248,245,${random() * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, random() * 1.6 + 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintGoldenTable(ctx, random) {
  const bg = ctx.createRadialGradient(450, 520, 40, 450, 620, 760);
  bg.addColorStop(0, '#6d3b2f');
  bg.addColorStop(0.46, '#351d22');
  bg.addColorStop(1, '#120d13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  for (let i = 0; i < 38; i += 1) {
    const x = random() * PHOTO_W;
    const y = 180 + random() * 800;
    const r = 12 + random() * 74;
    const bokeh = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = random() > 0.22;
    bokeh.addColorStop(0, warm ? 'rgba(255,201,118,.28)' : 'rgba(255,138,167,.18)');
    bokeh.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = bokeh;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  ctx.fillStyle = 'rgba(25,14,15,.7)';
  ctx.fillRect(0, 880, PHOTO_W, 245);

  // Candle.
  ctx.fillStyle = '#e9d6b2';
  roundRectPath(ctx, 164, 610, 58, 246, 8);
  ctx.fill();
  const flame = ctx.createRadialGradient(193, 590, 2, 193, 590, 52);
  flame.addColorStop(0, 'rgba(255,252,220,1)');
  flame.addColorStop(0.25, 'rgba(255,204,109,.9)');
  flame.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(193, 590, 52, 0, Math.PI * 2);
  ctx.fill();

  // Glass ornament with a highlight.
  const bauble = ctx.createRadialGradient(560, 600, 5, 570, 620, 150);
  bauble.addColorStop(0, '#ffdf9f');
  bauble.addColorStop(0.25, '#b1654b');
  bauble.addColorStop(0.72, '#512830');
  bauble.addColorStop(1, '#25151a');
  ctx.fillStyle = bauble;
  ctx.beginPath();
  ctx.arc(570, 620, 132, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(570, 620, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,246,218,.42)';
  ctx.beginPath();
  ctx.ellipse(520, 570, 38, 18, -0.6, 0, Math.PI * 2);
  ctx.fill();

  // Pine sprig.
  ctx.strokeStyle = '#375341';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(730, 870);
  ctx.quadraticCurveTo(820, 760, 870, 720);
  ctx.stroke();
  for (let i = 0; i < 16; i += 1) {
    const t = i / 16;
    const x = 740 + t * 132;
    const y = 866 - t * 146;
    ctx.strokeStyle = i % 2 ? '#2f4e3f' : '#45634e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (i % 2 ? -42 : 36), y - 28 - random() * 12);
    ctx.stroke();
  }
}

function paintAurora(ctx, random) {
  const sky = ctx.createLinearGradient(0, 0, 0, PHOTO_H);
  sky.addColorStop(0, '#050b22');
  sky.addColorStop(0.5, '#131c46');
  sky.addColorStop(1, '#0b1828');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  for (let i = 0; i < 170; i += 1) {
    const x = random() * PHOTO_W;
    const y = random() * 600;
    ctx.fillStyle = `rgba(230,238,255,${random() * 0.75})`;
    ctx.fillRect(x, y, 1, 1);
  }

  const auroraColors = [
    ['rgba(67,255,189,.0)', 'rgba(67,255,189,.32)', 'rgba(67,255,189,0)'],
    ['rgba(124,173,255,.0)', 'rgba(124,173,255,.2)', 'rgba(124,173,255,0)'],
    ['rgba(214,140,255,.0)', 'rgba(214,140,255,.17)', 'rgba(214,140,255,0)'],
  ];
  auroraColors.forEach((colors, band) => {
    ctx.save();
    ctx.translate(0, 140 + band * 80);
    ctx.filter = 'blur(18px)';
    const grad = ctx.createLinearGradient(0, 0, PHOTO_W, 300);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.45, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 70 + band * 24;
    ctx.beginPath();
    ctx.moveTo(-60, 280);
    ctx.bezierCurveTo(220, 20 + band * 50, 520, 360, 960, 90 + band * 30);
    ctx.stroke();
    ctx.restore();
  });

  drawRidge(ctx, random, 660, 110, 'rgba(10,20,32,.92)');

  const lake = ctx.createLinearGradient(0, 740, 0, PHOTO_H);
  lake.addColorStop(0, '#122a38');
  lake.addColorStop(0.55, '#0a1a2b');
  lake.addColorStop(1, '#050d18');
  ctx.fillStyle = lake;
  ctx.fillRect(0, 760, PHOTO_W, PHOTO_H - 760);

  for (let i = 0; i < 50; i += 1) {
    const x = 100 + random() * 700;
    const y = 790 + random() * 300;
    const w = 20 + random() * 120;
    ctx.strokeStyle = `rgba(104,255,200,${random() * 0.16})`;
    ctx.lineWidth = 1 + random() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + (random() - 0.5) * 4);
    ctx.stroke();
  }
}

function paintFirstSnow(ctx, random) {
  const sky = ctx.createLinearGradient(0, 0, 0, PHOTO_H);
  sky.addColorStop(0, '#1d2547');
  sky.addColorStop(0.42, '#6f4b64');
  sky.addColorStop(0.7, '#c08481');
  sky.addColorStop(1, '#4b3b44');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  const glow = ctx.createRadialGradient(630, 630, 20, 630, 630, 420);
  glow.addColorStop(0, 'rgba(255,205,148,.34)');
  glow.addColorStop(1, 'rgba(255,180,120,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  drawRidge(ctx, random, 640, 80, 'rgba(55,45,58,.9)');

  // A tiny cabin in the distance.
  ctx.fillStyle = 'rgba(28,22,20,.92)';
  ctx.fillRect(590, 670, 210, 110);
  ctx.beginPath();
  ctx.moveTo(566, 672);
  ctx.lineTo(694, 592);
  ctx.lineTo(826, 672);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,210,126,.95)';
  ctx.fillRect(614, 700, 42, 38);
  ctx.fillStyle = 'rgba(255,225,170,.9)';
  ctx.fillRect(730, 700, 34, 38);

  const snow = ctx.createLinearGradient(0, 760, 0, PHOTO_H);
  snow.addColorStop(0, '#b7afb0');
  snow.addColorStop(0.5, '#8a858a');
  snow.addColorStop(1, '#514b55');
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(0, 810);
  ctx.bezierCurveTo(280, 730, 610, 840, PHOTO_W, 770);
  ctx.lineTo(PHOTO_W, PHOTO_H);
  ctx.lineTo(0, PHOTO_H);
  ctx.closePath();
  ctx.fill();

  drawPine(ctx, 120, 900, 1.7, '#31272c');
  drawPine(ctx, 280, 980, 0.9, '#3c3034');
  drawPine(ctx, 810, 940, 1.1, '#342a30');

  for (let i = 0; i < 220; i += 1) {
    const x = random() * PHOTO_W;
    const y = random() * PHOTO_H;
    const r = random() * 2.2 + 0.2;
    ctx.fillStyle = `rgba(255,245,238,${0.1 + random() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRidge(ctx, random, baseY, amplitude, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, PHOTO_H);
  ctx.lineTo(0, baseY);
  let x = 0;
  let y = baseY;
  while (x < PHOTO_W) {
    x += 90 + random() * 130;
    y = baseY - random() * amplitude;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(PHOTO_W, PHOTO_H);
  ctx.closePath();
  ctx.fill();
}

function drawPine(ctx, x, baseY, scale, color) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  for (let tier = 0; tier < 4; tier += 1) {
    const y = -tier * 55;
    ctx.beginPath();
    ctx.moveTo(0, y - 150);
    ctx.lineTo(70 - tier * 10, y + 8);
    ctx.lineTo(-70 + tier * 10, y + 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(-7, -10, 14, 130);
  ctx.restore();
}

function addGrain(ctx, random, strength) {
  ctx.save();
  for (let i = 0; i < 2600; i += 1) {
    const alpha = random() * strength;
    ctx.fillStyle = random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(random() * PHOTO_W, random() * PHOTO_H, 1, 1);
  }
  ctx.restore();
}

function addVignette(ctx) {
  const gradient = ctx.createRadialGradient(
    PHOTO_W / 2,
    PHOTO_H / 2,
    PHOTO_H * 0.18,
    PHOTO_W / 2,
    PHOTO_H / 2,
    PHOTO_H * 0.7,
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.72, 'rgba(0,0,0,.08)');
  gradient.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
}
