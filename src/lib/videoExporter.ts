import { ASPECT_RATIOS } from './constants';
import {
  loadBackgroundMedia,
  preloadAllBackgrounds,
  renderVideoFrame,
  seekBackgroundVideo,
} from './calligraphyEngine';
import type { RenderJobStatus, RenderedVideo, VideoProjectConfig } from '../types/qalam';

export async function exportProjectToMp4(
  project: VideoProjectConfig,
  onProgress: (state: RenderJobStatus) => void
): Promise<RenderedVideo> {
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

  const surahRef =
    project.mode === 'manual'
      ? project.title || 'Kaligrafi Manual'
      : `QS. ${project.surahNamaLatin} ${
          project.ayatStart === project.ayatEnd
            ? project.ayatStart
            : `${project.ayatStart}-${project.ayatEnd}`
        }`;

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
      // Yield to UI event loop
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

  // Poll job status until completed or failed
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
