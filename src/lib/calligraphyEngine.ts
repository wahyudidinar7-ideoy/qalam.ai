import {
  ASPECT_RATIOS,
  BACKGROUND_THEMES,
  INK_COLORS,
  KHAT_STYLES,
  LIVING_BACKGROUND_TEMPLATES,
  buildVoiceWeightedIntervals,
  sampleVoiceEnvelopeAt,
} from './constants';
import type {
  CanvasTextHitBox,
  LivingMotionStyleId,
  VideoProjectConfig,
} from '../types/qalam';

export interface LoadedRenderAssets {
  backgroundImages: Map<string, HTMLImageElement>;
  backgroundVideos: Map<string, HTMLVideoElement>;
}

const assetCache: LoadedRenderAssets = {
  backgroundImages: new Map(),
  backgroundVideos: new Map(),
};

export function loadBackgroundImage(url: string): Promise<HTMLImageElement | null> {
  if (assetCache.backgroundImages.has(url)) {
    const existing = assetCache.backgroundImages.get(url)!;
    if (existing.complete && existing.naturalWidth > 0) return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      assetCache.backgroundImages.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function loadBackgroundVideo(url: string): Promise<HTMLVideoElement | null> {
  if (assetCache.backgroundVideos.has(url)) {
    const existing = assetCache.backgroundVideos.get(url)!;
    if (existing.readyState >= 2 && existing.videoWidth > 0) return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (ok) {
        assetCache.backgroundVideos.set(url, video);
        resolve(video);
      } else {
        resolve(null);
      }
    };

    video.onloadeddata = () => finish(true);
    video.onerror = () => finish(false);
    setTimeout(() => finish(video.readyState >= 2), 6000);
    video.src = url;
    video.load();
  });
}

export async function loadBackgroundMedia(
  url: string,
  mediaType: 'image' | 'video'
): Promise<void> {
  if (!url) return;
  if (mediaType === 'video') {
    await loadBackgroundVideo(url);
  } else {
    await loadBackgroundImage(url);
  }
}

export function seekBackgroundVideo(url: string, timeSec: number): Promise<void> {
  const video = assetCache.backgroundVideos.get(url);
  if (!video || video.readyState < 1 || !Number.isFinite(video.duration) || video.duration <= 0) {
    return Promise.resolve();
  }
  if (!video.paused) {
    video.pause();
  }
  const target = ((timeSec % video.duration) + video.duration) % video.duration;
  if (Math.abs(video.currentTime - target) < 0.015) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', finish);
      resolve();
    };
    video.addEventListener('seeked', finish, { once: true });
    setTimeout(finish, 180);
    video.currentTime = target;
  });
}

export function syncBackgroundVideoLive(
  url: string | null | undefined,
  mediaType: 'image' | 'video' | null | undefined,
  isPlaying: boolean,
  timeSec: number
): void {
  if (!url || mediaType !== 'video') return;
  const video = assetCache.backgroundVideos.get(url);
  if (!video || video.readyState < 1 || !Number.isFinite(video.duration) || video.duration <= 0) {
    return;
  }
  const target = ((timeSec % video.duration) + video.duration) % video.duration;
  if (isPlaying) {
    if (video.paused) {
      video.currentTime = target;
      video.play().catch(() => {});
    }
  } else {
    if (!video.paused) video.pause();
    if (Math.abs(video.currentTime - target) > 0.04) {
      video.currentTime = target;
    }
  }
}

export async function preloadAllBackgrounds(): Promise<void> {
  await Promise.all(BACKGROUND_THEMES.map((b) => loadBackgroundImage(b.imageUrl)));
}

interface WordLayout {
  word: string;
  xCenter: number;
  yCenter: number;
  width: number;
  rightX: number;
  leftX: number;
  startSec: number;
  endSec: number;
}

let offscreenWordCanvas: HTMLCanvasElement | null = null;
function getWordBuffer(w: number, h: number): HTMLCanvasElement {
  if (!offscreenWordCanvas) {
    offscreenWordCanvas = document.createElement('canvas');
  }
  if (offscreenWordCanvas.width !== w) offscreenWordCanvas.width = w;
  if (offscreenWordCanvas.height !== h) offscreenWordCanvas.height = h;
  return offscreenWordCanvas;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutSine(x: number): number {
  const t = clamp(x, 0, 1);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 241,
      parseInt(clean[1] + clean[1], 16) || 245,
      parseInt(clean[2] + clean[2], 16) || 249,
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 241,
      parseInt(clean.slice(2, 4), 16) || 245,
      parseInt(clean.slice(4, 6), 16) || 249,
    ];
  }
  return [241, 245, 249];
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Draws gentle living animated background motion layers so backgrounds
 * feel serene and alive without distracting from sacred calligraphy.
 */
function drawLivingBackgroundEffects(
  ctx: CanvasRenderingContext2D,
  style: LivingMotionStyleId,
  width: number,
  height: number,
  t: number,
  intensity: number,
  scaleFactor: number
) {
  const amp = clamp(intensity, 0.2, 1.0);
  ctx.save();

  if (style === 'lantern_glow') {
    const pulseA = 0.55 + 0.45 * Math.sin(t * 0.75);
    const pulseB = 0.55 + 0.45 * Math.cos(t * 0.65 + 1.1);
    const spots: Array<[number, number, number, number]> = [
      [width * 0.14, height * 0.66, 175 * scaleFactor, pulseA],
      [width * 0.86, height * 0.66, 175 * scaleFactor, pulseB],
      [width * 0.5, height * 0.34, 300 * scaleFactor, 0.4 + 0.22 * Math.sin(t * 0.45)],
    ];
    ctx.globalCompositeOperation = 'screen';
    for (const [x, y, r, p] of spots) {
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, `rgba(255, 212, 120, ${0.2 * amp * p})`);
      grad.addColorStop(0.5, `rgba(212, 175, 55, ${0.08 * amp * p})`);
      grad.addColorStop(1, 'rgba(212, 175, 55, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'drifting_clouds') {
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const speed = (8 + i * 3.5) * scaleFactor;
      const cx = ((t * speed + i * width * 0.35) % (width * 1.6)) - width * 0.3;
      const cy = height * (0.28 + i * 0.14) + Math.sin(t * 0.3 + i) * 16 * scaleFactor;
      const rw = width * (0.45 + i * 0.08);
      const rh = height * 0.12;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, rh / rw);
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, rw);
      grad.addColorStop(0, `rgba(246, 211, 130, ${0.095 * amp})`);
      grad.addColorStop(0.6, `rgba(110, 231, 183, ${0.038 * amp})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (style === 'rotating_girih') {
    ctx.globalCompositeOperation = 'screen';
    const cx = width * 0.5;
    const cy = height * 0.44;
    const baseR = Math.min(width, height) * 0.38;
    for (let ring = 0; ring < 2; ring++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((ring === 0 ? 1 : -1) * t * 0.04);
      ctx.strokeStyle = `rgba(212, 175, 55, ${(0.11 - ring * 0.03) * amp})`;
      ctx.lineWidth = 1.6 * scaleFactor;
      const r = baseR * (1 - ring * 0.25);
      for (let k = 0; k < 2; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 4);
        ctx.strokeRect(-r * 0.707, -r * 0.707, r * 1.414, r * 1.414);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.03, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (style === 'silk_aurora') {
    ctx.globalCompositeOperation = 'screen';
    for (let waveIdx = 0; waveIdx < 3; waveIdx++) {
      ctx.beginPath();
      const baseY = height * (0.28 + waveIdx * 0.2);
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= width; x += Math.max(24, width / 20)) {
        const y =
          baseY +
          Math.sin(x * 0.004 + t * (0.4 + waveIdx * 0.1) + waveIdx) *
            60 *
            scaleFactor;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, baseY - 80 * scaleFactor, 0, baseY + 220 * scaleFactor);
      grad.addColorStop(
        0,
        waveIdx % 2 === 0
          ? `rgba(16, 185, 129, ${0.1 * amp})`
          : `rgba(212, 175, 55, ${0.095 * amp})`
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fill();
    }
  } else if (style === 'starlight_twinkle') {
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 42; i++) {
      const sx = seededNoise(i * 13.7) * width;
      const sy = seededNoise(i * 19.3) * height * 0.85;
      const tw = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(t * (1.0 + (i % 5) * 0.3) + i * 2.3), 2);
      const sr = (1 + seededNoise(i * 3.9) * 2.1) * scaleFactor;
      ctx.fillStyle = `rgba(255, 244, 204, ${tw * 0.55 * amp})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'dawn_rays') {
    ctx.globalCompositeOperation = 'screen';
    for (let r = 0; r < 4; r++) {
      const sway = Math.sin(t * 0.32 + r * 1.4) * 0.07;
      const angle = 0.52 + r * 0.14 + sway;
      const startX = width * 0.15;
      const startY = -height * 0.1;
      const rayLen = Math.max(width, height) * 1.5;
      const spread = 130 * scaleFactor;

      const gx = startX + Math.cos(angle) * rayLen;
      const gy = startY + Math.sin(angle) * rayLen;
      const grad = ctx.createLinearGradient(startX, startY, gx, gy);
      grad.addColorStop(0, `rgba(255, 228, 150, ${0.12 * amp})`);
      grad.addColorStop(0.55, `rgba(110, 231, 183, ${0.04 * amp})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(gx - spread, gy + spread);
      ctx.lineTo(gx + spread, gy - spread * 0.4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 'water_ripple') {
    ctx.globalCompositeOperation = 'screen';
    const cx = width * 0.5;
    const cy = height * 0.72;
    for (let i = 0; i < 4; i++) {
      const cycle = ((t * 0.19 + i * 0.25) % 1);
      const radius = cycle * Math.min(width, height) * 0.65;
      const fade = (1 - cycle) * 0.22 * amp;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1.4, 0.55);
      ctx.strokeStyle = `rgba(212, 175, 55, ${fade})`;
      ctx.lineWidth = 2 * scaleFactor;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawRubElHizb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  progress: number,
  color: string,
  alpha: number
) {
  if (alpha <= 0.01 || progress <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, radius * 0.025);
  ctx.lineJoin = 'round';

  const drawSquare = (rot: number, prog: number) => {
    const r = radius;
    const pts: Array<[number, number]> = [
      [cx + r * Math.cos(rot), cy + r * Math.sin(rot)],
      [cx + r * Math.cos(rot + Math.PI / 2), cy + r * Math.sin(rot + Math.PI / 2)],
      [cx + r * Math.cos(rot + Math.PI), cy + r * Math.sin(rot + Math.PI)],
      [cx + r * Math.cos(rot + (3 * Math.PI) / 2), cy + r * Math.sin(rot + (3 * Math.PI) / 2)],
    ];
    const sideLen = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    const totalLen = sideLen * 4;
    ctx.setLineDash([totalLen]);
    ctx.lineDashOffset = totalLen * (1 - clamp(prog, 0, 1));
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.stroke();
  };

  drawSquare(0, progress * 1.2);
  drawSquare(Math.PI / 4, (progress - 0.15) * 1.2);

  const cProg = clamp((progress - 0.35) / 0.65, 0, 1);
  if (cProg > 0) {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cProg);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
  color: string
) {
  if (alpha <= 0.01) return;
  const pad = Math.min(width, height) * 0.045;
  const arm = Math.min(width, height) * 0.095;
  ctx.save();
  ctx.globalAlpha = alpha * 0.72;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, Math.min(width, height) * 0.0022);

  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
  ctx.globalAlpha = alpha * 0.3;
  ctx.strokeRect(pad + 8, pad + 8, width - (pad + 8) * 2, height - (pad + 8) * 2);

  ctx.globalAlpha = alpha * 0.85;
  const corners: Array<[number, number, number, number]> = [
    [pad, pad, 1, 1],
    [width - pad, pad, -1, 1],
    [pad, height - pad, 1, -1],
    [width - pad, height - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * arm);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * arm, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + dx * 18, cy + dy * 18, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function layoutArabicLines(
  ctx: CanvasRenderingContext2D,
  project: VideoProjectConfig,
  fontSpec: string,
  maxLineWidth: number,
  centerX: number,
  centerY: number,
  lineHeight: number
): WordLayout[] {
  ctx.save();
  ctx.font = fontSpec;
  ctx.direction = 'rtl';

  const rawWords = project.arabicText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) {
    ctx.restore();
    return [];
  }

  const spaceWidth = ctx.measureText(' ').width * 1.15;
  const lines: string[][] = [];
  let currentLine: string[] = [];
  let currentLineW = 0;

  for (const word of rawWords) {
    const wWidth = ctx.measureText(word).width;
    if (currentLine.length > 0 && currentLineW + spaceWidth + wWidth > maxLineWidth) {
      lines.push(currentLine);
      currentLine = [word];
      currentLineW = wWidth;
    } else {
      currentLine.push(word);
      currentLineW += (currentLine.length > 1 ? spaceWidth : 0) + wWidth;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  const totalHeight = lines.length * lineHeight;
  const startY = centerY - totalHeight / 2 + lineHeight * 0.5;

  const writeStartSec = project.timeline.writeStart;
  const writeEndSec = project.timeline.writeEnd;
  const baseSpan = Math.max(3, writeEndSec - writeStartSec);
  const effectiveSpan = project.followRecitationVoice
    ? baseSpan
    : clamp(baseSpan / clamp(project.writingSpeed, 0.6, 1.6), 3.0, baseSpan * 1.25);
  const effectiveEnd = writeStartSec + effectiveSpan;

  const wordWidths = rawWords.map((w) => ctx.measureText(w).width);
  const avgWidth =
    wordWidths.reduce((a, b) => a + b, 0) / Math.max(1, wordWidths.length) || 40;
  const wordWeights = rawWords.map((w, idx) =>
    w.startsWith('۝')
      ? Math.max(8, avgWidth * 0.28)
      : Math.pow(Math.max(16, wordWidths[idx]), 0.88)
  );

  const envHz = project.audioEnvelopeHz ?? 10;
  let wordTimings: Array<{ startSec: number; endSec: number }> = [];

  // Lock per-ayat Arabic word spans directly to each ayat's decoded Qari duration when available
  const segs = project.ayatSegments;
  const segDurs = project.audioSegmentDurations;
  if (
    project.followRecitationVoice &&
    project.mode === 'quran' &&
    segs &&
    segs.length > 1 &&
    segDurs &&
    segDurs.length === segs.length
  ) {
    const segCounts = segs.map(
      (s) => s.arabicText.trim().split(/\s+/).filter(Boolean).length
    );
    const summedCounts = segCounts.reduce((a, b) => a + b, 0);
    if (summedCounts === rawWords.length) {
      const totalDur = segDurs.reduce((a, b) => a + b, 0) || 1;
      let wordIdxCursor = 0;
      let timeCursor = writeStartSec;
      for (let sIdx = 0; sIdx < segs.length; sIdx++) {
        const count = segCounts[sIdx];
        const segDur = (segDurs[sIdx] / totalDur) * effectiveSpan;
        const sStart = timeCursor;
        const sEnd = sIdx === segs.length - 1 ? effectiveEnd : timeCursor + segDur;
        timeCursor = sEnd;

        const sliceWeights = wordWeights.slice(wordIdxCursor, wordIdxCursor + count);
        wordIdxCursor += count;
        const intervals = buildVoiceWeightedIntervals(
          sliceWeights,
          sStart,
          sEnd,
          project.audioOffsetSec,
          project.audioEnvelope ?? [],
          envHz
        );
        wordTimings.push(...intervals);
      }
    }
  }

  if (wordTimings.length !== rawWords.length) {
    if (project.followRecitationVoice) {
      wordTimings = buildVoiceWeightedIntervals(
        wordWeights,
        writeStartSec,
        effectiveEnd,
        project.audioOffsetSec,
        project.audioEnvelope ?? [],
        envHz
      );
    } else {
      const totalW = wordWeights.reduce((a, b) => a + b, 0) || 1;
      let acc = 0;
      wordTimings = wordWeights.map((wt) => {
        const s = writeStartSec + (acc / totalW) * effectiveSpan;
        acc += wt;
        const e = writeStartSec + (acc / totalW) * effectiveSpan;
        return { startSec: s, endSec: e };
      });
    }
  }

  const layouts: WordLayout[] = [];
  let globalWordIdx = 0;

  lines.forEach((lineWords, lineIdx) => {
    const lineWidths = lineWords.map((w) => ctx.measureText(w).width);
    const totalLineWidth =
      lineWidths.reduce((a, b) => a + b, 0) + spaceWidth * Math.max(0, lineWords.length - 1);

    let cursorRight = centerX + totalLineWidth / 2;
    const yCenter = startY + lineIdx * lineHeight;

    lineWords.forEach((word, wIdx) => {
      const w = lineWidths[wIdx];
      const rightX = cursorRight;
      const leftX = cursorRight - w;
      const xCenter = (rightX + leftX) / 2;
      const timing = wordTimings[globalWordIdx];

      layouts.push({
        word,
        xCenter,
        yCenter,
        width: w,
        rightX,
        leftX,
        startSec: timing.startSec,
        endSec: timing.endSec,
      });

      cursorRight = leftX - spaceWidth;
      globalWordIdx++;
    });
  });

  ctx.restore();
  return layouts;
}

function wrapIndonesianText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  project: VideoProjectConfig,
  timeSec: number,
  targetWidth?: number,
  targetHeight?: number,
  outHitBoxes?: CanvasTextHitBox[]
): void {
  if (outHitBoxes) {
    outHitBoxes.length = 0;
  }
  const ratioSpec =
    ASPECT_RATIOS.find((a) => a.id === project.aspectRatio) ?? ASPECT_RATIOS[0];
  const width = targetWidth ?? ratioSpec.width;
  const height = targetHeight ?? ratioSpec.height;
  const scaleFactor = Math.min(width, height) / 1080;

  const tl = project.timeline;
  const t = clamp(timeSec, 0, tl.totalDuration);

  // Instantaneous Qari vocal amplitude (0..1) for reactive ink glow & aura
  const envHz = project.audioEnvelopeHz ?? 10;
  const voiceEnergy = project.followRecitationVoice
    ? sampleVoiceEnvelopeAt(project.audioEnvelope ?? [], envHz, t - project.audioOffsetSec)
    : 0.42;

  // 1. Background image + smooth living motion pan/zoom
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#050B09';
  ctx.fillRect(0, 0, width, height);

  const activeTpl = LIVING_BACKGROUND_TEMPLATES.find(
    (tpl) => tpl.id === project.livingTemplateId
  );
  const bgTheme =
    BACKGROUND_THEMES.find((b) => b.id === project.backgroundTheme) ?? BACKGROUND_THEMES[0];

  const customUrl = project.customBackgroundUrl || null;
  const customType = project.customBackgroundType || (customUrl ? 'image' : null);

  const motionAmp = project.livingMotionEnabled ? project.livingMotionIntensity ?? 0.75 : 0;
  const zoom =
    1.03 +
    0.038 * Math.sin((t / tl.totalDuration) * Math.PI) +
    0.012 * motionAmp * Math.sin(t * 0.22);
  const driftX = motionAmp * Math.sin(t * 0.16) * 16 * scaleFactor;
  const driftY = motionAmp * Math.cos(t * 0.12) * 12 * scaleFactor;

  const drawCoverMedia = (
    media: CanvasImageSource,
    mediaW: number,
    mediaH: number,
    mediaZoom: number,
    offX: number,
    offY: number
  ) => {
    const imgRatio = mediaW / mediaH;
    const canvasRatio = width / height;
    let drawW = width * mediaZoom;
    let drawH = height * mediaZoom;
    if (canvasRatio > imgRatio) {
      drawW = width * mediaZoom;
      drawH = drawW / imgRatio;
    } else {
      drawH = height * mediaZoom;
      drawW = drawH * imgRatio;
    }
    const dx = (width - drawW) / 2 + offX;
    const dy = (height - drawH) / 2 + offY;
    ctx.drawImage(media, dx, dy, drawW, drawH);
  };

  if (customUrl && customType === 'video') {
    const bgVid = assetCache.backgroundVideos.get(customUrl);
    if (bgVid && bgVid.readyState >= 2 && bgVid.videoWidth > 0 && bgVid.videoHeight > 0) {
      drawCoverMedia(bgVid, bgVid.videoWidth, bgVid.videoHeight, 1.02, 0, 0);
    }
  } else {
    const targetImgUrl = customUrl || bgTheme.imageUrl;
    const bgImg = assetCache.backgroundImages.get(targetImgUrl);
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      drawCoverMedia(bgImg, bgImg.naturalWidth, bgImg.naturalHeight, zoom, driftX, driftY);
    }
  }

  ctx.fillStyle = customUrl
    ? 'rgba(4, 10, 8, 0.36)'
    : activeTpl?.tintOverlay ?? bgTheme.overlayGradient;
  ctx.fillRect(0, 0, width, height);

  // Living Atmospheric Motion Layer
  if (project.livingMotionEnabled) {
    drawLivingBackgroundEffects(
      ctx,
      project.livingMotionStyle || activeTpl?.motionStyle || 'lantern_glow',
      width,
      height,
      t,
      project.livingMotionIntensity ?? 0.75,
      scaleFactor
    );
  }

  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.15,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  vignette.addColorStop(0, 'rgba(3, 12, 9, 0.08)');
  vignette.addColorStop(1, 'rgba(2, 6, 5, 0.72)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // 2. Ambient Floating Light Particles & Gold Dust
  if (project.particlesEnabled || project.goldDustEnabled) {
    const count = project.goldDustEnabled ? 36 : 18;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const baseX = seededNoise(i * 3.1) * width;
      const baseY = seededNoise(i * 7.7) * height;
      const speedY = 10 + seededNoise(i * 11.3) * 20;
      const driftX = Math.sin(t * 0.55 + i * 1.4) * 24 * scaleFactor;
      const py = ((baseY - t * speedY * scaleFactor) % height + height) % height;
      const px = (baseX + driftX + width) % width;
      const radius = (1.2 + seededNoise(i * 5.9) * 2.3 + voiceEnergy * 0.45) * scaleFactor;
      const twinkle = 0.25 + 0.52 * (0.5 + 0.5 * Math.sin(t * 1.7 + i * 2.1));

      ctx.globalAlpha = twinkle * 0.6;
      ctx.fillStyle = i % 3 === 0 ? '#FFF3C4' : '#D4AF37';
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const ink = INK_COLORS.find((c) => c.id === project.inkColor) ?? INK_COLORS[0];
  const khat = KHAT_STYLES.find((k) => k.id === project.khatStyle) ?? KHAT_STYLES[0];

  const masterAlpha =
    t < 0.75
      ? easeInOutSine(t / 0.75)
      : t > tl.totalDuration - 0.9
        ? easeInOutSine((tl.totalDuration - t) / 0.9)
        : 1;

  // 3. Ornamental Border
  if (project.showOrnament) {
    drawCornerOrnaments(ctx, width, height, masterAlpha, ink.stops[1]);
  }

  // 4. PHASE 1: Pembukaan Surah & Nomor Ayat (soft sine crossfade into calligraphy)
  if (t <= tl.introEnd + 0.75) {
    const introAlpha =
      t < 0.65
        ? easeInOutSine(t / 0.65)
        : t > tl.introEnd - 0.65
          ? 1 - easeInOutSine((t - (tl.introEnd - 0.65)) / 1.15)
          : 1;

    if (introAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = clamp(introAlpha, 0, 1);

      const emblemR = Math.min(width, height) * 0.095;
      if (project.showOrnament) {
        drawRubElHizb(
          ctx,
          width / 2,
          height * 0.36,
          emblemR,
          clamp(t / 1.8, 0, 1),
          ink.stops[1],
          introAlpha
        );
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink.stops[0];
      ctx.font = `700 ${Math.round(68 * scaleFactor)}px "Amiri", serif`;
      ctx.fillText(project.surahNamaArab || 'القرآن الكريم', width / 2, height * 0.49);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `600 ${Math.round(42 * scaleFactor)}px "Cormorant Garamond", serif`;
      const ayatLabel =
        project.mode === 'manual'
          ? project.title || "Kaligrafi Al-Qur'an"
          : `QS. ${project.surahNamaLatin} : ${
              project.ayatStart === project.ayatEnd
                ? `Ayat ${project.ayatStart}`
                : `Ayat ${project.ayatStart}–${project.ayatEnd}`
            }`;
      ctx.fillText(ayatLabel, width / 2, height * 0.575);

      const lineW = Math.min(width, height) * 0.24 * easeOutCubic(t / 1.5);
      ctx.strokeStyle = ink.stops[1];
      ctx.lineWidth = 2 * scaleFactor;
      ctx.beginPath();
      ctx.moveTo(width / 2 - lineW / 2, height * 0.618);
      ctx.lineTo(width / 2 + lineW / 2, height * 0.618);
      ctx.stroke();

      ctx.restore();
    }
  }

  // 5. PHASE 2–5: Silky Voice-Synced Calligraphic Pen Writing & Full Display
  const calFadeOut =
    t > tl.fullDisplayEnd - 0.15
      ? 1 - easeInOutSine((t - (tl.fullDisplayEnd - 0.15)) / 1.25)
      : 1;

  if (t >= tl.writeStart - 0.35 && calFadeOut > 0.01) {
    const baseFontSize = Math.round(
      (project.aspectRatio === '16:9' ? 62 : 66) *
        scaleFactor *
        project.arabicFontSize
    );
    const fontSpec = `400 ${baseFontSize}px ${khat.fontFamily}`;
    const lineHeight = baseFontSize * khat.lineHeightMultiplier;
    const maxLineWidth = width * (project.aspectRatio === '16:9' ? 0.8 : 0.82);
    const calCenterX = width * (0.5 + clamp(project.arabicPositionX ?? 0, -0.35, 0.35));
    const calCenterY = height * (0.42 + clamp(project.arabicPositionY, -0.32, 0.32));

    const words = layoutArabicLines(
      ctx,
      project,
      fontSpec,
      maxLineWidth,
      calCenterX,
      calCenterY,
      lineHeight
    );

    if (outHitBoxes && words.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const w of words) {
        if (w.leftX < minX) minX = w.leftX;
        if (w.rightX > maxX) maxX = w.rightX;
        if (w.yCenter - lineHeight * 0.5 < minY) minY = w.yCenter - lineHeight * 0.5;
        if (w.yCenter + lineHeight * 0.5 > maxY) maxY = w.yCenter + lineHeight * 0.5;
      }
      const pad = 18 * scaleFactor;
      const bx = clamp((minX - pad) / width, 0, 0.95);
      const by = clamp((minY - pad * 0.5) / height, 0, 0.95);
      const bw = clamp((maxX - minX + pad * 2) / width, 0.08, 1 - bx);
      const bh = clamp((maxY - minY + pad) / height, 0.06, 1 - by);
      outHitBoxes.push({
        kind: 'arabic',
        label: 'Kaligrafi Arab',
        x: bx,
        y: by,
        w: bw,
        h: bh,
      });
    }

    ctx.save();
    ctx.globalAlpha = clamp(
      easeInOutSine((t - (tl.writeStart - 0.2)) / 1.0) * calFadeOut * 0.8,
      0,
      1
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = ink.stops[1];
    ctx.font = `500 ${Math.round(24 * scaleFactor)}px "Plus Jakarta Sans", sans-serif`;
    const headerRef =
      project.mode === 'manual'
        ? project.title || 'Kaligrafi Islami'
        : `QS. ${project.surahNamaLatin} · ${
            project.ayatStart === project.ayatEnd
              ? `Ayat ${project.ayatStart}`
              : `Ayat ${project.ayatStart}–${project.ayatEnd}`
          }`;
    ctx.fillText(headerRef, width / 2, height * 0.115);
    ctx.restore();

    let activePenX: number | null = null;
    let activePenY: number | null = null;

    const padX = Math.round(baseFontSize * 0.9);
    const padY = Math.round(baseFontSize * 1.15);

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (t < w.startSec) continue;

      const wordDur = Math.max(0.18, w.endSec - w.startSec);
      const rawProg = clamp((t - w.startSec) / wordDur, 0, 1);
      const prog = easeInOutSine(rawProg);

      const bufW = Math.max(64, Math.ceil(w.width + padX * 2));
      const bufH = Math.max(64, Math.ceil(baseFontSize * 2.25 + padY));
      const wordCanvas = getWordBuffer(bufW, bufH);
      const wCtx = wordCanvas.getContext('2d')!;
      wCtx.clearRect(0, 0, bufW, bufH);

      wCtx.save();
      wCtx.font = fontSpec;
      wCtx.direction = 'rtl';
      wCtx.textAlign = 'center';
      wCtx.textBaseline = 'middle';

      const localCenterX = bufW / 2;
      const localCenterY = bufH / 2;
      const localRight = localCenterX + w.width / 2 + padX * 0.34;
      const localLeft = localCenterX - w.width / 2 - padX * 0.34;

      if (rawProg >= 1) {
        const grad = wCtx.createLinearGradient(
          0,
          localCenterY - baseFontSize * 0.6,
          0,
          localCenterY + baseFontSize * 0.6
        );
        grad.addColorStop(0, ink.stops[0]);
        grad.addColorStop(0.5, ink.stops[1]);
        grad.addColorStop(1, ink.stops[2]);

        wCtx.shadowColor = 'rgba(0, 0, 0, 0.62)';
        wCtx.shadowBlur = 12 * scaleFactor;
        wCtx.fillStyle = grad;
        wCtx.fillText(w.word, localCenterX, localCenterY);

        // Gentle warm gleam sweep once recitation and writing finish
        if (t >= tl.writeEnd && t <= tl.fullDisplayEnd) {
          const sweepProg = easeInOutSine(
            (t - tl.writeEnd) / Math.max(1.5, tl.fullDisplayEnd - tl.writeEnd)
          );
          const sweepX = width * (1.12 - sweepProg * 1.24);
          const dist = Math.abs(w.xCenter - sweepX);
          if (dist < width * 0.2) {
            const gleam = easeInOutSine(1 - dist / (width * 0.2));
            wCtx.globalAlpha = gleam * 0.36;
            wCtx.fillStyle = '#FFFFFF';
            wCtx.fillText(w.word, localCenterX, localCenterY);
          }
        }
      } else {
        // Draw full word glow + metallic fill first, then feather-reveal softly from right to left
        const feather = baseFontSize * 0.36;
        const nibEdgeX = localRight - (localRight - localLeft + feather * 0.4) * prog;

        // Subtle warm vocal-reactive ink outline halo behind active word
        wCtx.save();
        wCtx.strokeStyle = ink.strokeColor;
        wCtx.lineWidth = Math.max(1.5, baseFontSize * (0.025 + voiceEnergy * 0.012));
        wCtx.shadowColor = ink.glowColor;
        wCtx.shadowBlur = (10 + voiceEnergy * 10) * scaleFactor;
        wCtx.globalAlpha = 0.65;
        wCtx.strokeText(w.word, localCenterX, localCenterY);
        wCtx.restore();

        // Rich metallic ink fill
        const grad = wCtx.createLinearGradient(
          0,
          localCenterY - baseFontSize * 0.6,
          0,
          localCenterY + baseFontSize * 0.6
        );
        grad.addColorStop(0, ink.stops[0]);
        grad.addColorStop(0.5, ink.stops[1]);
        grad.addColorStop(1, ink.stops[2]);
        wCtx.fillStyle = grad;
        wCtx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        wCtx.shadowBlur = 10 * scaleFactor;
        wCtx.fillText(w.word, localCenterX, localCenterY);

        // Soft feathered ink flow mask (destination-in) so ink never cuts sharply
        wCtx.globalCompositeOperation = 'destination-in';
        const maskGrad = wCtx.createLinearGradient(
          nibEdgeX + feather * 0.55,
          0,
          nibEdgeX - feather * 0.65,
          0
        );
        maskGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        maskGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
        maskGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        wCtx.fillStyle = maskGrad;
        wCtx.fillRect(0, 0, bufW, bufH);
        wCtx.globalCompositeOperation = 'source-over';

        // Calm, graceful pen arc (no rapid jitter)
        activePenX = w.rightX - w.width * prog;
        const calmArc = Math.sin(prog * Math.PI) * (baseFontSize * 0.075);
        activePenY = w.yCenter - calmArc + voiceEnergy * baseFontSize * 0.03;
      }
      wCtx.restore();

      const wordFadeIn = easeInOutSine(clamp((t - w.startSec) / Math.min(0.28, wordDur * 0.45), 0, 1));
      ctx.save();
      ctx.globalAlpha = clamp(calFadeOut * wordFadeIn, 0, 1);
      ctx.drawImage(wordCanvas, w.xCenter - bufW / 2, w.yCenter - bufH / 2);
      ctx.restore();
    }

    // Draw Audio-Reactive Qalam Nib & Soft Ink Aura with smooth fade-in / fade-out
    const penSpanFade =
      t < tl.writeStart + 0.45
        ? easeInOutSine((t - tl.writeStart) / 0.45)
        : t > tl.writeEnd - 0.5
          ? easeInOutSine((tl.writeEnd - t) / 0.5)
          : 1;

    if (activePenX !== null && activePenY !== null && calFadeOut > 0.1 && penSpanFade > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp(calFadeOut * penSpanFade, 0, 1);

      const glowRadius = (42 + voiceEnergy * 32) * scaleFactor;
      const aura = ctx.createRadialGradient(
        activePenX,
        activePenY,
        2,
        activePenX,
        activePenY,
        glowRadius
      );
      aura.addColorStop(0, 'rgba(255, 248, 210, 0.88)');
      aura.addColorStop(0.35, ink.glowColor);
      aura.addColorStop(1, 'rgba(212, 175, 55, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(activePenX, activePenY, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(activePenX, activePenY);
      ctx.rotate(-Math.PI / 4);
      const nibLen = 44 * scaleFactor;
      const nibW = 8.5 * scaleFactor;
      const nibGrad = ctx.createLinearGradient(0, 0, nibLen, 0);
      nibGrad.addColorStop(0, '#FFF6CC');
      nibGrad.addColorStop(0.28, '#D4AF37');
      nibGrad.addColorStop(1, '#3E2B12');
      ctx.fillStyle = nibGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(nibLen * 0.35, -nibW / 2);
      ctx.lineTo(nibLen, -nibW * 0.65);
      ctx.lineTo(nibLen, nibW * 0.65);
      ctx.lineTo(nibLen * 0.35, nibW / 2);
      ctx.closePath();
      ctx.fill();

      const sparkCount = 3 + Math.round(voiceEnergy * 3);
      for (let s = 0; s < sparkCount; s++) {
        const angle = (s / sparkCount) * Math.PI * 2 + t * 2.4;
        const dist = (10 + ((t * 30 + s * 11) % (22 + voiceEnergy * 12))) * scaleFactor;
        ctx.fillStyle = '#FFF5C0';
        ctx.globalAlpha = calFadeOut * penSpanFade * 0.7 * (1 - dist / (38 * scaleFactor));
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * dist, Math.sin(angle) * dist, 1.8 * scaleFactor, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // 6. PHASE 2–5: Ultra-Smooth Voice-Synchronized Crossfading Indonesian Translation
  if (
    t >= tl.subtitleStart - 0.5 &&
    t <= tl.fullDisplayEnd + 0.5 &&
    project.subtitlePhrases.length > 0
  ) {
    const subAlphaGlobal =
      t < tl.subtitleStart + 0.65
        ? easeInOutSine((t - (tl.subtitleStart - 0.5)) / 1.15)
        : t > tl.fullDisplayEnd - 0.5
          ? 1 - easeInOutSine((t - (tl.fullDisplayEnd - 0.5)) / 1.0)
          : 1;

    if (subAlphaGlobal > 0.01) {
      ctx.save();
      const subFontSize = Math.round(
        (project.aspectRatio === '16:9' ? 28 : 30) *
          scaleFactor *
          project.subtitleFontSize
      );
      ctx.font = `500 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const subCenterX = width * (0.5 + clamp(project.subtitlePositionX ?? 0, -0.35, 0.35));
      const subCenterY = height * (0.58 + clamp(project.subtitlePositionY, -0.35, 0.35));
      const maxSubW = width * 0.82;
      const lineGap = subFontSize * 1.48;

      // Compute continuous presence (0..1) and smooth slot height so older phrases glide out without snapping
      const phrases = project.subtitlePhrases;
      const renderItems: Array<{
        lines: string[];
        presence: number;
        activeBlend: number;
        slotHeight: number;
        driftY: number;
      }> = [];

      for (let idx = 0; idx < phrases.length; idx++) {
        const phrase = phrases[idx];
        const enterProg = easeInOutSine((t - (phrase.startSec - 0.55)) / 0.7);
        if (enterProg <= 0.005) continue;

        // Smoothly exit once two phrases ahead has begun (keeps max 2-3 phrases calmly visible)
        const nextTwo = phrases[idx + 2];
        const exitProg = nextTwo
          ? 1 - easeInOutSine((t - (nextTwo.startSec - 0.45)) / 0.8)
          : 1;
        const presence = enterProg * exitProg;
        if (presence <= 0.005) continue;

        const inAct = easeInOutSine((t - (phrase.startSec - 0.25)) / 0.45);
        const outAct =
          idx === phrases.length - 1 && t > phrase.endSec
            ? 1 - easeInOutSine((t - phrase.endSec) / 1.1) * 0.45
            : 1 - easeInOutSine((t - (phrase.endSec - 0.15)) / 0.55);
        const activeBlend = clamp(Math.min(inAct, outAct), 0, 1);

        const lines = wrapIndonesianText(ctx, phrase.text, maxSubW);
        const fullH = lines.length * lineGap + subFontSize * 0.34;
        renderItems.push({
          lines,
          presence,
          activeBlend,
          slotHeight: fullH * presence,
          driftY: (1 - enterProg) * 10 * scaleFactor,
        });
      }

      if (renderItems.length > 0) {
        const totalBlockHeight = renderItems.reduce((sum, it) => sum + it.slotHeight, 0);

        if (outHitBoxes) {
          let maxLineW = 120 * scaleFactor;
          for (const item of renderItems) {
            for (const line of item.lines) {
              const lw = ctx.measureText(line).width;
              if (lw > maxLineW) maxLineW = lw;
            }
          }
          const padX = 22 * scaleFactor;
          const padY = 14 * scaleFactor;
          const bx = clamp((subCenterX - maxLineW / 2 - padX) / width, 0, 0.94);
          const by = clamp((subCenterY - totalBlockHeight / 2 - padY) / height, 0, 0.94);
          const bw = clamp((maxLineW + padX * 2) / width, 0.1, 1 - bx);
          const bh = clamp((totalBlockHeight + padY * 2) / height, 0.06, 1 - by);
          outHitBoxes.push({
            kind: 'subtitle',
            label: 'Terjemahan',
            x: bx,
            y: by,
            w: bw,
            h: bh,
          });
        }

        // Soft feathered mist scrim behind subtitle block for effortless legibility
        const scrimGrad = ctx.createRadialGradient(
          subCenterX,
          subCenterY,
          Math.min(width, height) * 0.06,
          subCenterX,
          subCenterY,
          Math.max(maxSubW * 0.68, totalBlockHeight * 1.1)
        );
        scrimGrad.addColorStop(0, `rgba(4, 10, 8, ${0.42 * subAlphaGlobal})`);
        scrimGrad.addColorStop(1, 'rgba(4, 10, 8, 0)');
        ctx.fillStyle = scrimGrad;
        ctx.fillRect(
          0,
          subCenterY - totalBlockHeight * 0.9 - 40 * scaleFactor,
          width,
          totalBlockHeight * 1.8 + 80 * scaleFactor
        );

        let cursorY = subCenterY - totalBlockHeight / 2 + lineGap * 0.5;

        for (const item of renderItems) {
          const textColor = lerpHexColor(
            project.subtitleColor,
            project.subtitleActiveColor,
            item.activeBlend
          );
          const itemAlpha = subAlphaGlobal * item.presence * (0.48 + 0.52 * item.activeBlend);

          for (const line of item.lines) {
            ctx.save();
            ctx.globalAlpha = clamp(itemAlpha, 0, 1);
            ctx.shadowColor =
              item.activeBlend > 0.35
                ? `rgba(212, 175, 55, ${0.28 * item.activeBlend})`
                : 'rgba(0, 0, 0, 0.82)';
            ctx.shadowBlur = (10 + item.activeBlend * 6) * scaleFactor;
            ctx.fillStyle = textColor;
            ctx.fillText(line, subCenterX, cursorY + item.driftY);
            ctx.restore();
            cursorY += lineGap * item.presence;
          }
          cursorY += subFontSize * 0.34 * item.presence;
        }
      }

      ctx.restore();
    }
  }

  // 7. PHASE 6: Penutup Surah & Nomor Ayat
  if (t >= tl.fullDisplayEnd - 0.3) {
    const outroProg =
      (t - (tl.fullDisplayEnd - 0.3)) /
      Math.max(0.6, tl.totalDuration - (tl.fullDisplayEnd - 0.3));
    const outroAlpha =
      outroProg < 0.3
        ? easeInOutSine(outroProg / 0.3)
        : outroProg > 0.8
          ? 1 - easeInOutSine((outroProg - 0.8) / 0.2)
          : 1;

    if (outroAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = clamp(outroAlpha, 0, 1);
      if (project.showOrnament) {
        drawRubElHizb(
          ctx,
          width / 2,
          height * 0.41,
          Math.min(width, height) * 0.075,
          clamp(outroProg * 2.2, 0, 1),
          ink.stops[1],
          outroAlpha * 0.85
        );
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink.stops[0];
      ctx.font = `700 ${Math.round(52 * scaleFactor)}px "Amiri", serif`;
      ctx.fillText(
        project.mode === 'manual' ? 'صَدَقَ اللّٰهُ الْعَظِيْمُ' : project.surahNamaArab,
        width / 2,
        height * 0.52
      );

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `600 ${Math.round(32 * scaleFactor)}px "Cormorant Garamond", serif`;
      const closingRef =
        project.mode === 'manual'
          ? project.title || 'Qalam AI Studio'
          : `QS. ${project.surahNamaLatin} : Ayat ${
              project.ayatStart === project.ayatEnd
                ? project.ayatStart
                : `${project.ayatStart}–${project.ayatEnd}`
            }`;
      ctx.fillText(closingRef, width / 2, height * 0.58);

      if (project.qariName) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.font = `400 ${Math.round(22 * scaleFactor)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(`Qari: ${project.qariName}`, width / 2, height * 0.63);
      }
      ctx.restore();
    }
  }

  // 7b. Custom User Text Overlays inside Video
  if (project.customTexts && project.customTexts.length > 0) {
    for (let idx = 0; idx < project.customTexts.length; idx++) {
      const item = project.customTexts[idx];
      const raw = (item.text || '').trim();
      if (!raw) continue;

      let overlayAlpha = masterAlpha;
      if (item.timingMode === 'during_ayat') {
        const fadeIn = easeInOutSine((t - (tl.writeStart - 0.3)) / 0.85);
        const fadeOut =
          t > tl.fullDisplayEnd - 0.3
            ? 1 - easeInOutSine((t - (tl.fullDisplayEnd - 0.3)) / 0.9)
            : 1;
        overlayAlpha = masterAlpha * fadeIn * fadeOut;
      } else if (item.timingMode === 'intro_outro') {
        const inIntro =
          t <= tl.introEnd + 0.55
            ? t < 0.6
              ? easeInOutSine(t / 0.6)
              : 1 - easeInOutSine((t - (tl.introEnd - 0.55)) / 1.0)
            : 0;
        const inOutro =
          t >= tl.fullDisplayEnd - 0.25
            ? easeInOutSine((t - (tl.fullDisplayEnd - 0.25)) / 0.85) *
              (t > tl.totalDuration - 0.8
                ? easeInOutSine((tl.totalDuration - t) / 0.8)
                : 1)
            : 0;
        overlayAlpha = clamp(Math.max(inIntro, inOutro), 0, 1);
      }

      if (overlayAlpha <= 0.01) continue;

      ctx.save();
      const basePx = Math.round(32 * scaleFactor * clamp(item.fontSize || 1, 0.6, 2.0));
      const fontFamily =
        item.fontStyle === 'serif'
          ? '"Cormorant Garamond", serif'
          : item.fontStyle === 'arabic'
            ? '"Amiri", serif'
            : '"Plus Jakarta Sans", sans-serif';
      const weight = item.fontStyle === 'serif' ? '600' : '500';
      ctx.font = `${weight} ${basePx}px ${fontFamily}`;
      ctx.direction = item.fontStyle === 'arabic' ? 'rtl' : 'ltr';
      ctx.textAlign = item.align || 'center';
      ctx.textBaseline = 'middle';

      const maxW = width * 0.84;
      const paragraphs = raw.split(/\r?\n/);
      const wrappedLines: string[] = [];
      for (const p of paragraphs) {
        const trimmed = p.trim();
        if (!trimmed) {
          wrappedLines.push('');
        } else {
          wrappedLines.push(...wrapIndonesianText(ctx, trimmed, maxW));
        }
      }

      const lineH = basePx * (item.fontStyle === 'arabic' ? 1.65 : 1.38);
      const totalH = wrappedLines.length * lineH;
      const defaultPosX =
        item.align === 'left' ? 0.08 : item.align === 'right' ? 0.92 : 0.5;
      const anchorX = width * clamp(item.positionX ?? defaultPosX, 0.06, 0.94);
      const anchorY = height * clamp(item.positionY ?? 0.16, 0.06, 0.94);
      let cursorY = anchorY - totalH / 2 + lineH / 2;

      if (outHitBoxes) {
        let widest = 80 * scaleFactor;
        for (const line of wrappedLines) {
          if (!line) continue;
          const lw = ctx.measureText(line).width;
          if (lw > widest) widest = lw;
        }
        const padX = 20 * scaleFactor;
        const padY = 12 * scaleFactor;
        const leftEdge =
          item.align === 'left'
            ? anchorX
            : item.align === 'right'
              ? anchorX - widest
              : anchorX - widest / 2;
        const bx = clamp((leftEdge - padX) / width, 0, 0.94);
        const by = clamp((anchorY - totalH / 2 - padY) / height, 0, 0.94);
        const bw = clamp((widest + padX * 2) / width, 0.1, 1 - bx);
        const bh = clamp((totalH + padY * 2) / height, 0.05, 1 - by);
        outHitBoxes.push({
          kind: 'custom',
          id: item.id,
          label: `Teks #${idx + 1}`,
          x: bx,
          y: by,
          w: bw,
          h: bh,
        });
      }

      ctx.globalAlpha = clamp(overlayAlpha, 0, 1);
      ctx.fillStyle = item.color || '#F8FAFC';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 12 * scaleFactor;

      for (const line of wrappedLines) {
        if (line) {
          ctx.fillText(line, anchorX, cursorY);
        }
        cursorY += lineH;
      }
      ctx.restore();
    }
  }

  // 8. Optional User Watermark
  if (project.watermarkText.trim()) {
    ctx.save();
    ctx.globalAlpha = masterAlpha * 0.55;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 ${Math.round(20 * scaleFactor)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(project.watermarkText.trim(), width / 2, height * 0.935);
    ctx.restore();
  }
}
