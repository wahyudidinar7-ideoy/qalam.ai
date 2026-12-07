import { useState } from 'react';
import { Download, FolderOpen, Loader2, Minimize2, Trash2 } from 'lucide-react';
import { KHAT_STYLES, getVideoDownloadHref } from '../lib/constants';
import { compressClientVideo, getBackendCapabilities } from '../lib/videoExporter';
import type { CompressionPresetId, RenderedVideo, VideoProjectConfig } from '../types/qalam';

interface GalleryViewProps {
  videos: RenderedVideo[];
  projects: VideoProjectConfig[];
  onDeleteVideo: (id: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onOpenProject: (project: VideoProjectConfig) => void;
  onVideoUpdated: (video: RenderedVideo) => void;
  onCreateNew: () => void;
}

export function GalleryView({
  videos,
  projects,
  onDeleteVideo,
  onDeleteProject,
  onOpenProject,
  onVideoUpdated,
  onCreateNew,
}: GalleryViewProps) {
  const [compressingId, setCompressingId] = useState<string | null>(null);
  const [selectedPresetById, setSelectedPresetById] = useState<Record<string, CompressionPresetId>>({});
  const [compressError, setCompressError] = useState<string | null>(null);

  async function handleCompress(video: RenderedVideo) {
    const preset = selectedPresetById[video.id] ?? 'compact_720';
    setCompressingId(video.id);
    setCompressError(null);
    try {
      const caps = await getBackendCapabilities();
      if (video.isClientRendered || caps.serverless || !caps.ffmpegAvailable) {
        const matchingProject = projects.find((p) => p.id === video.projectId);
        const updated = await compressClientVideo(video, preset, matchingProject);
        onVideoUpdated(updated);
        return;
      }

      const resp = await fetch(`/api/videos/${video.id}/compress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.video) {
        throw new Error(data.error || 'Gagal mengompres video.');
      }
      onVideoUpdated(data.video);
    } catch (err: any) {
      setCompressError(err?.message || 'Gagal mengompres video.');
    } finally {
      setCompressingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-950 pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-50">
            Galeri Video & Proyek
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Putar hasil video MP4 Full HD, kompres ke ukuran ringan sebelum mengunduh, atau sunting
            kembali proyek Anda.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
        >
          Buat Video Baru
        </button>
      </div>

      {compressError && (
        <p className="text-xs text-rose-400">{compressError}</p>
      )}

      {/* Rendered MP4 Videos */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-200">
          Video MP4 Selesai ({videos.length})
        </h2>

        {videos.length === 0 ? (
          <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-10 text-center space-y-3">
            <p className="text-sm text-slate-300">Belum ada video yang dirender.</p>
            <p className="text-xs text-slate-500">
              Buka Studio Video dan klik RENDER VIDEO untuk menghasilkan MP4.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {videos.map((v) => {
              const khatLabel = KHAT_STYLES.find((k) => k.id === v.khatStyle)?.name ?? v.khatStyle;
              const sizeMb = (v.fileSizeBytes / (1024 * 1024)).toFixed(1);
              const compSizeMb = v.compressedFileSizeBytes
                ? (v.compressedFileSizeBytes / (1024 * 1024)).toFixed(1)
                : null;
              const savedPct =
                v.compressedFileSizeBytes && v.fileSizeBytes > 0
                  ? Math.max(0, Math.round((1 - v.compressedFileSizeBytes / v.fileSizeBytes) * 100))
                  : null;
              const isCompressing = compressingId === v.id;
              const activePreset = selectedPresetById[v.id] ?? v.compressedPreset ?? 'compact_720';

              return (
                <div
                  key={v.id}
                  className="rounded-xl border border-emerald-950 bg-[#0A1310] overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-black flex items-center justify-center border-b border-emerald-950">
                    <video
                      src={v.compressedFileUrl || v.fileUrl}
                      controls
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100 truncate">{v.title}</h3>
                      <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                        {v.surahRef} · {khatLabel} · {v.aspectRatio} · Asli {sizeMb} MB
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">{v.qariName}</p>
                    </div>

                    {/* Pre-download Compression Box */}
                    <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-300">
                          Kompres Ukuran Kecil
                        </span>
                        {compSizeMb && savedPct !== null && (
                          <span className="font-mono text-[11px] tabular-nums text-emerald-300">
                            {compSizeMb} MB (Hemat {savedPct}%)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={activePreset}
                          onChange={(e) =>
                            setSelectedPresetById((prev) => ({
                              ...prev,
                              [v.id]: e.target.value as CompressionPresetId,
                            }))
                          }
                          className="flex-1 rounded border border-emerald-900/80 bg-[#0A1310] px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                        >
                          <option value="balanced">1080p Hemat</option>
                          <option value="compact_720">720p Ringan</option>
                          <option value="whatsapp_480">480p Super Kecil</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleCompress(v)}
                          disabled={isCompressing}
                          className="inline-flex items-center gap-1 rounded border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-medium text-emerald-100 hover:bg-emerald-900/60 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          {isCompressing ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Minimize2 className="h-3 w-3 text-amber-300" />
                          )}
                          {isCompressing ? 'Proses...' : 'Kompres'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-950/70">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.compressedFileUrl ? (
                          <a
                            href={getVideoDownloadHref(v.compressedFileUrl)}
                            download={v.compressedFileName || v.fileName}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Unduh Kompres ({compSizeMb} MB)
                          </a>
                        ) : null}
                        <a
                          href={getVideoDownloadHref(v.fileUrl)}
                          download={v.fileName}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                            v.compressedFileUrl
                              ? 'border border-emerald-800 text-slate-200 hover:border-amber-400/60'
                              : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          }`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          {v.compressedFileUrl
                            ? 'Asli'
                            : v.fileName.endsWith('.webm')
                              ? 'Download Video'
                              : 'Download MP4'}
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteVideo(v.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-400 hover:border-rose-900/60 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Saved Studio Projects */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-200">
          Draf Proyek Tersimpan ({projects.length})
        </h2>

        {projects.length === 0 ? (
          <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-8 text-center">
            <p className="text-xs text-slate-400">Belum ada proyek tersimpan.</p>
          </div>
        ) : (
          <div className="divide-y divide-emerald-950 rounded-xl border border-emerald-950 bg-[#0A1310]">
            {projects.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">{p.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {p.surahNamaLatin} {p.ayatStart}–{p.ayatEnd} · {p.khatStyle} · {p.aspectRatio}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProject(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-900/40 cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Buka di Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
