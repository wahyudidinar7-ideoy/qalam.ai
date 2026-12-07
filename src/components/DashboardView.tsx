import { Download, Film, FolderOpen, Play, Plus } from 'lucide-react';
import { BACKGROUND_THEMES, KHAT_STYLES, getVideoDownloadHref } from '../lib/constants';
import type { RenderedVideo, VideoProjectConfig } from '../types/qalam';

interface DashboardViewProps {
  videos: RenderedVideo[];
  projects: VideoProjectConfig[];
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (project: VideoProjectConfig) => void;
  onOpenGallery: () => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateId(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function DashboardView({
  videos,
  projects,
  loading,
  onCreateNew,
  onOpenProject,
  onOpenGallery,
}: DashboardViewProps) {
  const latestVideo = videos[0] ?? null;

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-10">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border-b border-emerald-950/70 pb-10">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Studio Produksi Kaligrafi Al-Qur'an Otomatis
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-slate-50 leading-[1.12] [text-wrap:balance]">
            Lantunan Suci dalam Goresan Pena Kaligrafi 30 Detik
          </h1>
          <p className="max-w-2xl text-base text-slate-300 leading-relaxed">
            Pilih ayat dari 114 surah dan 30 juz terverifikasi, hidupkan animasi penulisan khat Arab
            dari kanan ke kiri bersama qari pilihan, lalu ekspor ke video MP4 Full HD siap unggah
            untuk TikTok, Reels, dan Shorts.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Buat Video Baru
            </button>
            <button
              type="button"
              onClick={onOpenGallery}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-emerald-900/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Film className="h-4 w-4 text-amber-300" />
              Lihat Galeri Video
            </button>
          </div>
        </div>

        {/* Latest Video Showcase / Atmospheric Studio Frame */}
        <div className="lg:col-span-5 flex flex-col">
          <div className="flex-1 rounded-xl border border-emerald-900/70 bg-[#0A1310] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-emerald-950 pb-3">
              <span className="text-xs font-medium text-slate-400">Video Terakhir</span>
              <span className="font-mono text-xs tabular-nums text-amber-300">
                {latestVideo ? `${latestVideo.durationSec}s · ${latestVideo.aspectRatio}` : 'Siap Produksi'}
              </span>
            </div>

            {latestVideo ? (
              <div className="mt-4 space-y-4">
                <div className="overflow-hidden rounded-lg bg-black border border-emerald-950 aspect-video flex items-center justify-center">
                  <video
                    src={latestVideo.fileUrl}
                    controls
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-100 truncate">
                      {latestVideo.title}
                    </h3>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {latestVideo.surahRef} · {latestVideo.qariName} ·{' '}
                      {formatFileSize(latestVideo.fileSizeBytes)}
                    </p>
                  </div>
                  <a
                    href={getVideoDownloadHref(latestVideo.compressedFileUrl || latestVideo.fileUrl)}
                    download={latestVideo.compressedFileName || latestVideo.fileName}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20 transition-colors shrink-0 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Video
                  </a>
                </div>
              </div>
            ) : (
              <div className="relative my-4 flex-1 overflow-hidden rounded-lg border border-emerald-950 min-h-[210px] flex flex-col items-center justify-center text-center p-6">
                <img
                  src={BACKGROUND_THEMES[0].imageUrl}
                  alt="Pratinjau Latar Masjid Qalam AI"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover opacity-50"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060B09] via-[#060B09]/60 to-transparent" />
                <div className="relative z-10 space-y-2">
                  <p className="font-khat-naskhi text-3xl text-amber-200">
                    بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ
                  </p>
                  <p className="text-xs text-slate-300 max-w-xs mx-auto">
                    Belum ada video yang dirender. Buka Studio Video untuk merender video kaligrafi
                    MP4 pertama Anda.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-5">
          <p className="text-xs text-slate-400">Total Video Dibuat</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {loading ? '—' : videos.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Arsip MP4 Full HD</p>
        </div>

        <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-5">
          <p className="text-xs text-slate-400">Proyek Tersimpan</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {loading ? '—' : projects.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Siap sunting & ekspor ulang</p>
        </div>

        <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-5">
          <p className="text-xs text-slate-400">Video Terakhir</p>
          <p className="mt-2 text-sm font-semibold text-amber-200 truncate">
            {latestVideo ? latestVideo.surahRef : 'Belum ada'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {latestVideo ? formatDateId(latestVideo.createdAt) : 'Mulai buat proyek baru'}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-5">
          <p className="text-xs text-slate-400">Standar Output</p>
          <p className="mt-2 font-mono text-lg font-semibold tabular-nums text-emerald-300">
            1080p · 30 FPS
          </p>
          <p className="mt-1 text-xs text-slate-500">H.264 MP4 + Audio AAC</p>
        </div>
      </section>

      {/* Galeri Video & Proyek Tersimpan */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Recent Rendered Videos */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-3">
            <h2 className="text-base font-semibold text-slate-100">Galeri Video Terbaru</h2>
            <button
              type="button"
              onClick={onOpenGallery}
              className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              Buka Semua
            </button>
          </div>

          {videos.length === 0 ? (
            <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-8 text-center space-y-3">
              <p className="text-sm text-slate-300">
                Galeri video MP4 Anda masih kosong.
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Setiap video 30 detik yang Anda render melalui FFmpeg di Studio Video akan
                tersimpan otomatis di sini untuk diputar atau diunduh kapan saja.
              </p>
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-900/60 border border-emerald-700/60 px-4 py-2 text-xs font-medium text-emerald-100 hover:bg-emerald-800/60 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Mulai di Studio
              </button>
            </div>
          ) : (
            <div className="divide-y divide-emerald-950/80 rounded-xl border border-emerald-950/80 bg-[#0A1310]">
              {videos.slice(0, 5).map((v) => {
                const khatLabel =
                  KHAT_STYLES.find((k) => k.id === v.khatStyle)?.name ?? v.khatStyle;
                return (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-emerald-950/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">{v.title}</p>
                      <p className="text-xs text-slate-400 truncate mt-0.5 font-mono tabular-nums">
                        {v.surahRef} · {khatLabel} · {v.aspectRatio} · {formatFileSize(v.fileSizeBytes)}
                      </p>
                    </div>
                    <a
                      href={getVideoDownloadHref(v.compressedFileUrl || v.fileUrl)}
                      download={v.compressedFileName || v.fileName}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/60 hover:text-amber-200 transition-colors shrink-0 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh Video
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Saved Projects */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-3">
            <h2 className="text-base font-semibold text-slate-100">Proyek Tersimpan</h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {projects.length} proyek
            </span>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-xl border border-emerald-950/80 bg-[#0A1310] p-8 text-center space-y-3">
              <p className="text-sm text-slate-300">Belum ada draf proyek tersimpan.</p>
              <p className="text-xs text-slate-500">
                Gunakan tombol Simpan Proyek di Studio untuk menyimpan komposisi ayat dan kaligrafi.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-emerald-950/80 rounded-xl border border-emerald-950/80 bg-[#0A1310]">
              {projects.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-emerald-950/30 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{p.title}</p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {p.surahNamaLatin} {p.ayatStart}–{p.ayatEnd} · {p.aspectRatio}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProject(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/80 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-900/40 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Buka
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
