import { ASPECT_RATIOS } from './constants';
import {
  loadBackgroundMedia,
  preloadAllBackgrounds,
  renderVideoFrame,
  seekBackgroundVideo,
} from './calligraphyEngine';
import { qalamAudio } from './audioEngine';
import type {
  AspectRatioId,
  CompressionPresetId,
  RenderJobStatus,
  RenderedVideo,
  VideoProjectConfig,
} from '../types/qalam';

export interface BackendCapabilities {
  serverless: boolean;
  ffmpegAvailable: boolean;
  geminiConfigured: boolean;
}

let cachedCapsPromise: Promise<BackendCapabilities> | null = null;

export async function getBackendCapabilities(): Promise<BackendCapabilities> {
  if (cachedCapsPromise) return cachedCapsPromise;
  cachedCapsPromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch('/api/health', { signal: controller.signal });
      clearTimeout(timer);
      if (!resp.ok) {
        return { serverless: true, ffmpegAvailable: false, geminiConfigured: false };
      }
      const data = await resp.json();
      return {
        serverless: Boolean(data.serverless),
        ffmpegAvailable: Boolean(data.ffmpegAvailable),
        geminiConfigured: Boolean(data.geminiConfigured),
      };
    } catch {
      return { serverless: true, ffmpegAvailable: false, geminiConfigured: false };
    }
  })();
  return cachedCapsPromise;
}

function pickSupportedVideoMimeType(): { mimeType: string; ext: '.mp4' | '.webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: '.webm' };
  }
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return { mimeType: mime, ext: mime.includes('mp4') ? '.mp4' : '.webm' };
      }
    } catch {
      // ignore unsupported check
    }
  }
  return { mimeType: '', ext: '.webm' };
}

function getTargetDimensions(
  aspectRatio: AspectRatioId,
  preset?: CompressionPresetId
): { width: number; height: number; videoBps: number; audioBps: number } {
  const base = ASPECT_RATIOS.find((a) => a.id === aspectRatio) ?? ASPECT_RATIOS[0];
  if (!preset) {
    return { width: base.width, height: base.height, videoBps: 4_500_000, audioBps: 192_000 };
  }
  if (preset === 'balanced') {
    return { width: base.width, height: base.height, videoBps: 2_200_000, audioBps: 96_000 };
  }
  if (preset === 'compact_720') {
    if (aspectRatio === '9:16') return { width: 720, height: 1280, videoBps: 1_250_000, audioBps: 96_000 };
    if (aspectRatio === '1:1') return { width: 720, height: 720, videoBps: 1_250_000, audioBps: 96_000 };
    return { width: 1280, height: 720, videoBps: 1_250_000, audioBps: 96_000 };
  }
  // whatsapp_480
  if (aspectRatio === '9:16') return { width: 480, height: 854, videoBps: 620_000, audioBps: 64_000 };
  if (aspectRatio === '1:1') return { width: 480, height: 480, videoBps: 620_000, audioBps: 64_000 };
  return { width: 854, height: 480, videoBps: 620_000, audioBps: 64_000 };
}

function makeSurahSlug(project: VideoProjectConfig): { surahRef: string; safeSlug: string } {
  const surahRef =
    project.mode === 'manual'
      ? project.title || 'Kaligrafi Manual'
      : `QS. ${project.surahNamaLatin} ${
          project.ayatStart === project.ayatEnd
            ? project.ayatStart
            : `${project.ayatStart}-${project.ayatEnd}`
        }`;
  const safeSlug =
    surahRef
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'kaligrafi';
  return { surahRef, safeSlug };
}

export async function exportProjectInBrowser(
  project: VideoProjectConfig,
  onProgress: (state: RenderJobStatus) => void,
  preset?: CompressionPresetId
): Promise<RenderedVideo> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser ini tidak mendukung perekaman video langsung (MediaRecorder).');
  }

  await document.fonts.ready;
  await preloadAllBackgrounds();
  if (project.customBackgroundUrl) {
    await loadBackgroundMedia(
      project.customBackgroundUrl,
      project.customBackgroundType || 'image'
    );
  }

  const { width, height, videoBps, audioBps } = getTargetDimensions(project.aspectRatio, preset);
  const fps = 30;
  const durationSec = project.timeline.totalDuration || 30;
  const { surahRef, safeSlug } = makeSurahSlug(project);
  const jobId = `browser_${Date.now()}`;

  onProgress({
    jobId,
    status: 'uploading',
    progress: 3,
    message: 'Menyiapkan audio qari & kanvas video...',
  });

  // Ensure Qari audio buffer is decoded
  try {
    await qalamAudio.loadRecitationBuffers(project.audioUrls, project.customAudioUrl);
  } catch {
    // Proceed even if audio cannot be decoded
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak didukung oleh browser ini.');
  }

  // Draw initial frame before starting captureStream
  if (project.customBackgroundUrl && project.customBackgroundType === 'video') {
    await seekBackgroundVideo(project.customBackgroundUrl, 0);
  }
  renderVideoFrame(ctx, project, 0, width, height);

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const streamCtx: AudioContext = new AudioCtx();
  if (streamCtx.state === 'suspended') {
    await streamCtx.resume();
  }
  const dest = streamCtx.createMediaStreamDestination();

  // Keep an ultra-quiet carrier oscillator so MediaRecorder audio stream never stalls during intro/outro silence
  const carrierOsc = streamCtx.createOscillator();
  const carrierGain = streamCtx.createGain();
  carrierGain.gain.value = 0.00001;
  carrierOsc.connect(carrierGain);
  carrierGain.connect(dest);
  carrierOsc.start();

  const startCtxTime = streamCtx.currentTime + 0.06;

  // Schedule Qari voice buffer onto streamCtx
  const voiceBuf = qalamAudio.getVoiceBuffer();
  if (voiceBuf) {
    const clonedBuf = streamCtx.createBuffer(
      voiceBuf.numberOfChannels,
      voiceBuf.length,
      voiceBuf.sampleRate
    );
    for (let ch = 0; ch < voiceBuf.numberOfChannels; ch++) {
      clonedBuf.getChannelData(ch).set(voiceBuf.getChannelData(ch));
    }
    const voiceSrc = streamCtx.createBufferSource();
    voiceSrc.buffer = clonedBuf;
    const voiceGain = streamCtx.createGain();
    const targetVol = Math.max(0.001, project.reciterVolume);
    const delay = Math.max(0, project.audioOffsetSec || 0);
    const playStart = startCtxTime + delay;
    const playLen = Math.min(clonedBuf.duration, Math.max(0.2, durationSec - delay));

    voiceGain.gain.setValueAtTime(0.0001, playStart);
    voiceGain.gain.linearRampToValueAtTime(targetVol, playStart + Math.min(0.18, playLen * 0.2));
    if (playLen > 0.8) {
      voiceGain.gain.setValueAtTime(targetVol, playStart + playLen - 0.55);
      voiceGain.gain.linearRampToValueAtTime(0.0001, playStart + playLen);
    }

    voiceSrc.connect(voiceGain);
    voiceGain.connect(dest);
    voiceSrc.start(playStart, 0, playLen);
  }

  // Optional Islamic harmonic ambient pad
  if (project.ambientEnabled) {
    const ambGain = streamCtx.createGain();
    const filter = streamCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, startCtxTime);
    const safeVol = Math.min(0.22, Math.max(0.01, project.ambientVolume * 0.32));
    ambGain.gain.setValueAtTime(0.0001, startCtxTime);
    ambGain.gain.linearRampToValueAtTime(safeVol, startCtxTime + 1.5);
    if (durationSec > 2.2) {
      ambGain.gain.setValueAtTime(safeVol, startCtxTime + durationSec - 2.0);
      ambGain.gain.linearRampToValueAtTime(0.0001, startCtxTime + durationSec);
    }
    filter.connect(ambGain);
    ambGain.connect(dest);

    for (const freq of [146.83, 220.0, 293.66]) {
      const osc = streamCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startCtxTime);
      osc.connect(filter);
      osc.start(startCtxTime);
      osc.stop(startCtxTime + durationSec);
    }
  }

  const canvasStream = offscreen.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const { mimeType, ext } = pickSupportedVideoMimeType();
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: videoBps,
    audioBitsPerSecond: audioBps,
    ...(mimeType ? { mimeType } : {}),
  };

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
    };
    recorder.onerror = (ev: any) => {
      reject(new Error(ev?.error?.message || 'Gagal merekam video di browser.'));
    };
  });

  recorder.start(250);
  const startWall = performance.now();
  const frameIntervalMs = 1000 / fps;

  onProgress({
    jobId,
    status: 'encoding',
    progress: 6,
    message: `Merender video langsung di browser (${durationSec}d)...`,
  });

  while (true) {
    const elapsedSec = (performance.now() - startWall) / 1000;
    const t = Math.min(durationSec, elapsedSec);

    if (project.customBackgroundUrl && project.customBackgroundType === 'video') {
      await seekBackgroundVideo(project.customBackgroundUrl, t);
    }
    renderVideoFrame(ctx, project, t, width, height);

    const pct = Math.min(95, Math.max(6, Math.round((t / durationSec) * 89) + 6));
    onProgress({
      jobId,
      status: 'encoding',
      progress: pct,
      message: `Merekam kaligrafi & audio qari ${t.toFixed(1)}s / ${durationSec}s...`,
    });

    if (elapsedSec >= durationSec) break;
    await new Promise((r) => setTimeout(r, frameIntervalMs));
  }

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  const blob = await stoppedPromise;

  try {
    carrierOsc.stop();
  } catch {
    // ignore
  }
  try {
    await streamCtx.close();
  } catch {
    // ignore
  }
  canvasStream.getTracks().forEach((tr) => tr.stop());

  const fileName = `qalam_${safeSlug}_${preset ? `${preset}_` : ''}${Date.now()}${ext}`;
  const fileUrl = URL.createObjectURL(blob);

  const result: RenderedVideo = {
    id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    title: project.title || surahRef,
    surahRef,
    khatStyle: project.khatStyle,
    qariName: project.customAudioName || project.qariName,
    aspectRatio: project.aspectRatio,
    durationSec,
    fileName,
    fileUrl,
    fileSizeBytes: blob.size,
    isClientRendered: true,
    mimeType: blob.type,
    createdAt: new Date().toISOString(),
  };

  onProgress({
    jobId,
    status: 'completed',
    progress: 100,
    message: 'Video selesai dirender dan siap diunduh!',
    video: result,
  });

  return result;
}

export async function compressClientVideo(
  video: RenderedVideo,
  preset: CompressionPresetId,
  sourceProject?: VideoProjectConfig,
  onProgress?: (state: RenderJobStatus) => void
): Promise<RenderedVideo> {
  if (sourceProject && sourceProject.id === video.projectId) {
    const compressedRender = await exportProjectInBrowser(
      sourceProject,
      onProgress ?? (() => {}),
      preset
    );
    return {
      ...video,
      compressedFileName: compressedRender.fileName,
      compressedFileUrl: compressedRender.fileUrl,
      compressedFileSizeBytes: compressedRender.fileSizeBytes,
      compressedPreset: preset,
    };
  }

  // Fallback transcode directly from existing rendered video URL
  const { width, height, videoBps, audioBps } = getTargetDimensions(video.aspectRatio, preset);
  const { mimeType, ext } = pickSupportedVideoMimeType();

  const videoEl = document.createElement('video');
  videoEl.src = video.fileUrl;
  videoEl.crossOrigin = 'anonymous';
  videoEl.playsInline = true;
  videoEl.muted = false;
  videoEl.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    videoEl.onloadeddata = () => resolve();
    videoEl.onerror = () => reject(new Error('Gagal memuat berkas video untuk dikompres.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const mediaSrc = audioCtx.createMediaElementSource(videoEl);
  mediaSrc.connect(dest);

  const canvasStream = canvas.captureStream(24);
  const combined = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const recorder = new MediaRecorder(combined, {
    videoBitsPerSecond: videoBps,
    audioBitsPerSecond: audioBps,
    ...(mimeType ? { mimeType } : {}),
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
    };
  });

  recorder.start(250);
  await videoEl.play();

  while (!videoEl.ended && !videoEl.paused) {
    ctx.drawImage(videoEl, 0, 0, width, height);
    await new Promise((r) => setTimeout(r, 1000 / 24));
  }

  if (recorder.state !== 'inactive') recorder.stop();
  const compBlob = await donePromise;

  try {
    await audioCtx.close();
  } catch {
    // ignore
  }
  canvasStream.getTracks().forEach((tr) => tr.stop());

  const baseName = video.fileName.replace(/\.(mp4|webm)$/i, '');
  const compFileName = `${baseName}_${preset}${ext}`;
  const compUrl = URL.createObjectURL(compBlob);

  return {
    ...video,
    compressedFileName: compFileName,
    compressedFileUrl: compUrl,
    compressedFileSizeBytes: compBlob.size,
    compressedPreset: preset,
  };
}

export async function exportProjectToMp4(
  project: VideoProjectConfig,
  onProgress: (state: RenderJobStatus) => void
): Promise<RenderedVideo> {
  const caps = await getBackendCapabilities();

  if (caps.serverless || !caps.ffmpegAvailable) {
    return exportProjectInBrowser(project, onProgress);
  }

  await document.fonts.ready;
  await preloadAllBackgrounds();
  if (project.customBackgroundUrl) {
    await loadBackgroundMedia(
      project.customBackgroundUrl,
      project.customBackgroundType || 'image'
    );
  }

  const ratioSpec =
    ASPECT_RATIOS.find((a) => a.id === project.aspectRatio) ?? ASPECT_RATIOS[0];
  const width = ratioSpec.width;
  const height = ratioSpec.height;
  const fps = 30;
  const durationSec = project.timeline.totalDuration || 30;
  const totalFrames = Math.round(durationSec * fps);

  const { surahRef } = makeSurahSlug(project);

  onProgress({
    jobId: '',
    status: 'uploading',
    progress: 1,
    message: 'Memulai sesi render Full HD 30 FPS...',
  });

  const startRes = await fetch('/api/render/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      width,
      height,
      fps,
      totalFrames,
      audioUrls: project.audioUrls,
      customAudioUrl: project.customAudioUrl,
      reciterVolume: project.reciterVolume,
      ambientEnabled: project.ambientEnabled,
      ambientVolume: project.ambientVolume,
      audioOffsetSec: project.audioOffsetSec,
      durationSec,
      projectMeta: {
        projectId: project.id,
        title: project.title || surahRef,
        surahRef,
        khatStyle: project.khatStyle,
        qariName: project.customAudioName || project.qariName,
        aspectRatio: project.aspectRatio,
      },
    }),
  });

  if (startRes.status === 503 || startRes.status === 404) {
    return exportProjectInBrowser(project, onProgress);
  }

  const startData = await startRes.json();
  if (!startRes.ok || !startData.ok) {
    throw new Error(startData.error || 'Gagal memulai proses render.');
  }

  const jobId: string = startData.jobId;
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak didukung oleh browser ini.');
  }

  const chunkSize = 20;
  let batch: string[] = [];
  let batchStart = 0;

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const t = frameIdx / fps;
    if (project.customBackgroundUrl && project.customBackgroundType === 'video') {
      await seekBackgroundVideo(project.customBackgroundUrl, t);
    }
    renderVideoFrame(ctx, project, t, width, height);
    const dataUrl = offscreen.toDataURL('image/jpeg', 0.92);
    batch.push(dataUrl);

    if (batch.length >= chunkSize || frameIdx === totalFrames - 1) {
      const chunkRes = await fetch(`/api/render/chunk/${jobId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startIndex: batchStart,
          frames: batch,
        }),
      });
      const chunkData = await chunkRes.json();
      if (!chunkRes.ok || !chunkData.ok) {
        throw new Error(chunkData.error || 'Gagal mengirim frame video.');
      }

      const pct = Math.min(68, Math.round(((frameIdx + 1) / totalFrames) * 65) + 3);
      onProgress({
        jobId,
        status: 'uploading',
        progress: pct,
        message: `Merender frame kaligrafi ${frameIdx + 1} / ${totalFrames}...`,
      });

      batchStart = frameIdx + 1;
      batch = [];
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const finRes = await fetch(`/api/render/finalize/${jobId}`, {
    method: 'POST',
  });
  const finData = await finRes.json();
  if (!finRes.ok || !finData.ok) {
    throw new Error(finData.error || 'Gagal memulai penggabungan FFmpeg.');
  }

  while (true) {
    await new Promise((r) => setTimeout(r, 700));
    const statusRes = await fetch(`/api/render/status/${jobId}`);
    const statusData = await statusRes.json();
    if (!statusRes.ok || !statusData.ok) {
      throw new Error(statusData.error || 'Gagal membaca status render.');
    }

    onProgress({
      jobId,
      status: statusData.status,
      progress: statusData.progress,
      message: statusData.message,
      video: statusData.video,
      error: statusData.error,
    });

    if (statusData.status === 'completed' && statusData.video) {
      return statusData.video as RenderedVideo;
    }
    if (statusData.status === 'failed') {
      throw new Error(statusData.error || 'Proses encoding FFmpeg gagal.');
    }
  }
}
