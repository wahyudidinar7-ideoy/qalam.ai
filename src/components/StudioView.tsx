import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  Move,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ASPECT_RATIOS,
  BACKGROUND_THEMES,
  INK_COLORS,
  KHAT_STYLES,
  LIVING_BACKGROUND_TEMPLATES,
  VERIFIED_QARIS,
  buildFlexibleTimeline,
  getVideoDownloadHref,
  splitTranslationIntoPhrases,
  syncTranslationPhrasesWithVoice,
} from '../lib/constants';
import {
  loadBackgroundMedia,
  preloadAllBackgrounds,
  renderVideoFrame,
  syncBackgroundVideoLive,
} from '../lib/calligraphyEngine';
import { qalamAudio } from '../lib/audioEngine';
import {
  compressClientVideo,
  exportProjectToMp4,
  getBackendCapabilities,
} from '../lib/videoExporter';
import type {
  AyatItem,
  CanvasTextHitBox,
  CompressionPresetId,
  CustomTextOverlay,
  LivingBackgroundTemplate,
  LivingMotionStyleId,
  RenderJobStatus,
  RenderedVideo,
  SurahSummary,
  TemplateCategoryId,
  VideoProjectConfig,
} from '../types/qalam';

type StudioSubTab = 'ayat' | 'kaligrafi' | 'qari' | 'visual' | 'timeline';

interface StudioViewProps {
  project: VideoProjectConfig;
  onChangeProject: (next: VideoProjectConfig) => void;
  onSaveProject: (proj: VideoProjectConfig) => Promise<void>;
  onVideoRendered: (video: RenderedVideo) => void;
  onVideoUpdated: (video: RenderedVideo) => void;
}

export function StudioView({
  project,
  onChangeProject,
  onSaveProject,
  onVideoRendered,
  onVideoUpdated,
}: StudioViewProps) {
  const [subTab, setSubTab] = useState<StudioSubTab>('ayat');

  // Qur'an catalog state
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [surahSearch, setSurahSearch] = useState('');
  const [currentAyats, setCurrentAyats] = useState<AyatItem[]>([]);
  const [juzSurahs, setJuzSurahs] = useState<
    Array<{
      surahNomor: number;
      surahNamaArab: string;
      surahNamaLatin: string;
      ayatStart: number;
      ayatEnd: number;
    }>
  >([]);
  const [loadingQuran, setLoadingQuran] = useState(false);
  const [quranError, setQuranError] = useState<string | null>(null);

  // Playback & Preview state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

  // Audio state
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [previewAudioPlaying, setPreviewAudioPlaying] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // AI & Save & Render state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [rendering, setRendering] = useState(false);
  const [renderStatus, setRenderStatus] = useState<RenderJobStatus | null>(null);
  const [renderedResult, setRenderedResult] = useState<RenderedVideo | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [compressPreset, setCompressPreset] = useState<CompressionPresetId>('compact_720');
  const [compressing, setCompressing] = useState(false);
  const [compressError, setCompressError] = useState<string | null>(null);

  // Living Background Template Search Modal & PC Background Upload
  const [showTemplateSearch, setShowTemplateSearch] = useState(false);
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategoryId>('all');
  const [uploadingBg, setUploadingBg] = useState(false);
  const [bgUploadError, setBgUploadError] = useState<string | null>(null);
  const customTextSectionRef = useRef<HTMLDivElement | null>(null);

  // Interactive 2D drag state for canvas text positioning
  const projectRef = useRef(project);
  projectRef.current = project;
  const hitBoxesRef = useRef<CanvasTextHitBox[]>([]);
  const [previewBoxes, setPreviewBoxes] = useState<CanvasTextHitBox[]>([]);
  const [hoveredTarget, setHoveredTarget] = useState<{
    kind: CanvasTextHitBox['kind'];
    id?: string;
  } | null>(null);
  const [activeDragTarget, setActiveDragTarget] = useState<{
    kind: CanvasTextHitBox['kind'];
    id?: string;
    label: string;
  } | null>(null);
  const dragStateRef = useRef<{
    kind: CanvasTextHitBox['kind'];
    id?: string;
    label: string;
    startNx: number;
    startNy: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Preload backgrounds & fonts once
  useEffect(() => {
    document.fonts.ready.then(() => {
      preloadAllBackgrounds().then(() => drawCanvasAt(currentTimeRef.current));
    });
    return () => {
      qalamAudio.stop();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Preload custom background image or video from PC whenever it changes
  useEffect(() => {
    if (!project.customBackgroundUrl) return;
    let active = true;
    loadBackgroundMedia(
      project.customBackgroundUrl,
      project.customBackgroundType || 'image'
    ).then(() => {
      if (active) {
        syncBackgroundVideoLive(
          project.customBackgroundUrl,
          project.customBackgroundType,
          isPlaying,
          currentTimeRef.current
        );
        drawCanvasAt(currentTimeRef.current);
      }
    });
    return () => {
      active = false;
    };
  }, [project.customBackgroundUrl, project.customBackgroundType]);

  // Load 114 Surahs
  useEffect(() => {
    let active = true;
    fetch('/api/quran/surahs')
      .then((r) => r.json())
      .then((res) => {
        if (active && res.ok && Array.isArray(res.data)) {
          setSurahs(res.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load Juz breakdown when Juz filter changes
  useEffect(() => {
    if (!project.juzFilter) {
      setJuzSurahs([]);
      return;
    }
    let active = true;
    fetch(`/api/quran/juz/${project.juzFilter}`)
      .then((r) => r.json())
      .then((res) => {
        if (active && res.ok && Array.isArray(res.surahs)) {
          setJuzSurahs(res.surahs);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [project.juzFilter]);

  // Load active Surah ayats
  useEffect(() => {
    if (project.mode !== 'quran') return;
    let active = true;
    setLoadingQuran(true);
    setQuranError(null);
    fetch(`/api/quran/surah/${project.surahNomor}`)
      .then((r) => r.json())
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setQuranError(res.error || 'Gagal memuat surah.');
          setLoadingQuran(false);
          return;
        }
        const ayats: AyatItem[] = res.data?.ayat ?? [];
        setCurrentAyats(ayats);
        setLoadingQuran(false);
      })
      .catch((err) => {
        if (!active) return;
        setQuranError(err?.message || 'Gagal menghubungi server Al-Qur\'an.');
        setLoadingQuran(false);
      });
    return () => {
      active = false;
    };
  }, [project.surahNomor, project.mode]);

  // Sync project Arabic text, Indonesian translation, and Qari audio URLs whenever Ayat range or Qari changes
  useEffect(() => {
    if (project.mode !== 'quran' || currentAyats.length === 0) return;
    const start = Math.max(1, Math.min(project.ayatStart, currentAyats.length));
    const end = Math.max(start, Math.min(project.ayatEnd, currentAyats.length));
    const slice = currentAyats.filter((a) => a.nomorAyat >= start && a.nomorAyat <= end);
    if (slice.length === 0) return;

    const ayatSegments = slice.map((a) => ({
      nomorAyat: a.nomorAyat,
      arabicText: `${a.teksArab} ۝${toArabicDigits(a.nomorAyat)}`,
      indonesianText: a.teksIndonesia,
    }));
    const arabicCombined = ayatSegments.map((s) => s.arabicText).join(' ');
    const indoCombined = slice.map((a) => a.teksIndonesia).join(' ');
    const urls = slice
      .map((a) => a.audio?.[project.qariId] || a.audio?.['05'])
      .filter(Boolean);

    const sameText =
      arabicCombined === project.arabicText &&
      indoCombined === project.indonesianTranslation &&
      JSON.stringify(urls) === JSON.stringify(project.audioUrls) &&
      (project.ayatSegments?.length ?? 0) === ayatSegments.length;

    if (!sameText) {
      const nextTitle = `${project.surahNamaLatin} Ayat ${
        start === end ? start : `${start}–${end}`
      }`;
      onChangeProject({
        ...project,
        title: nextTitle,
        ayatStart: start,
        ayatEnd: end,
        arabicText: arabicCombined,
        indonesianTranslation: indoCombined,
        ayatSegments,
        audioUrls: urls,
        subtitlePhrases: syncTranslationPhrasesWithVoice({
          translation: indoCombined,
          startSec: project.timeline.subtitleStart,
          endSec: project.timeline.subtitleEnd,
          audioOffsetSec: project.audioOffsetSec,
          audioEnvelope: project.audioEnvelope ?? [],
          audioEnvelopeHz: project.audioEnvelopeHz ?? 20,
          ayatSegments,
          audioSegmentDurations: project.audioSegmentDurations,
        }),
      });
    }
  }, [currentAyats, project.ayatStart, project.ayatEnd, project.qariId, project.mode]);

  // Load audio buffer, detect real duration & auto-lock timeline + calligraphy + translation
  useEffect(() => {
    let active = true;
    setLoadingAudio(true);
    qalamAudio
      .loadRecitationBuffers(project.audioUrls, project.customAudioUrl)
      .then(({ durationSec, envelope, envelopeHz, segmentDurations }) => {
        if (!active) return;
        setLoadingAudio(false);
        const roundedDur = Number(durationSec.toFixed(1));
        const durChanged =
          durationSec > 0 && Math.abs(roundedDur - project.detectedAudioDuration) > 0.25;
        const envChanged =
          envelope.length !== (project.audioEnvelope?.length ?? 0) ||
          (project.audioEnvelopeHz ?? 10) !== envelopeHz;
        const segChanged =
          JSON.stringify(segmentDurations) !==
          JSON.stringify(project.audioSegmentDurations ?? []);

        if (durChanged || envChanged || segChanged) {
          const nextDur = durChanged ? roundedDur : project.detectedAudioDuration;
          const minNeededTotal = Math.max(
            15,
            Math.min(180, Math.ceil(project.audioOffsetSec + nextDur + 3.5))
          );
          const nextTotal =
            nextDur > 0
              ? Math.max(project.timeline.totalDuration, minNeededTotal)
              : project.timeline.totalDuration;
          const nextTimeline = buildFlexibleTimeline(
            nextTotal,
            nextDur > 0 ? nextDur : undefined,
            project.audioOffsetSec
          );
          const nextPhrases = syncTranslationPhrasesWithVoice({
            translation: project.indonesianTranslation,
            startSec: nextTimeline.subtitleStart,
            endSec: nextTimeline.subtitleEnd,
            audioOffsetSec: project.audioOffsetSec,
            audioEnvelope: envelope,
            audioEnvelopeHz: envelopeHz,
            ayatSegments: project.mode === 'quran' ? project.ayatSegments : undefined,
            audioSegmentDurations: segmentDurations,
          });

          onChangeProject({
            ...project,
            detectedAudioDuration: nextDur,
            audioEnvelope: envelope,
            audioEnvelopeHz: envelopeHz,
            audioSegmentDurations: segmentDurations,
            timeline: nextTimeline,
            subtitlePhrases: nextPhrases,
          });
        }
      })
      .catch(() => {
        if (active) setLoadingAudio(false);
      });
    return () => {
      active = false;
    };
  }, [project.audioUrls.join('|'), project.customAudioUrl]);

  // Redraw canvas whenever project config changes while paused
  useEffect(() => {
    if (!isPlaying) {
      drawCanvasAt(currentTimeRef.current);
    }
  }, [project]);

  function drawCanvasAt(t: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const boxes: CanvasTextHitBox[] = [];
    renderVideoFrame(ctx, projectRef.current, t, canvas.width, canvas.height, boxes);
    hitBoxesRef.current = boxes;
    if (!isPlaying || dragStateRef.current) {
      setPreviewBoxes(boxes);
    }
  }

  function getCanvasNormalizedPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny };
  }

  function findHitBoxAt(nx: number, ny: number): CanvasTextHitBox | null {
    const boxes = hitBoxesRef.current;
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i];
      if (nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasNormalizedPoint(e);
    if (!pt) return;
    const hit = findHitBoxAt(pt.nx, pt.ny);
    if (!hit) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    const curr = projectRef.current;
    let origX = 0;
    let origY = 0;

    if (hit.kind === 'custom' && hit.id) {
      const item = (curr.customTexts ?? []).find((t) => t.id === hit.id);
      if (!item) return;
      const defaultPosX =
        item.align === 'left' ? 0.08 : item.align === 'right' ? 0.92 : 0.5;
      origX = item.positionX ?? defaultPosX;
      origY = item.positionY ?? 0.16;
    } else if (hit.kind === 'arabic') {
      origX = curr.arabicPositionX ?? 0;
      origY = curr.arabicPositionY;
    } else if (hit.kind === 'subtitle') {
      origX = curr.subtitlePositionX ?? 0;
      origY = curr.subtitlePositionY;
    }

    dragStateRef.current = {
      kind: hit.kind,
      id: hit.id,
      label: hit.label,
      startNx: pt.nx,
      startNy: pt.ny,
      origX,
      origY,
    };
    setActiveDragTarget({ kind: hit.kind, id: hit.id, label: hit.label });
    setHoveredTarget({ kind: hit.kind, id: hit.id });
    setPreviewBoxes([...hitBoxesRef.current]);
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasNormalizedPoint(e);
    if (!pt) return;

    const drag = dragStateRef.current;
    if (drag) {
      const dx = pt.nx - drag.startNx;
      const dy = pt.ny - drag.startNy;
      const curr = projectRef.current;

      if (drag.kind === 'custom' && drag.id) {
        const nextX = Number(Math.max(0.06, Math.min(0.94, drag.origX + dx)).toFixed(3));
        const nextY = Number(Math.max(0.06, Math.min(0.94, drag.origY + dy)).toFixed(3));
        onChangeProject({
          ...curr,
          customTexts: (curr.customTexts ?? []).map((item) =>
            item.id === drag.id ? { ...item, positionX: nextX, positionY: nextY } : item
          ),
        });
      } else if (drag.kind === 'arabic') {
        const nextX = Number(Math.max(-0.35, Math.min(0.35, drag.origX + dx)).toFixed(3));
        const nextY = Number(Math.max(-0.32, Math.min(0.32, drag.origY + dy)).toFixed(3));
        onChangeProject({
          ...curr,
          arabicPositionX: nextX,
          arabicPositionY: nextY,
        });
      } else if (drag.kind === 'subtitle') {
        const nextX = Number(Math.max(-0.35, Math.min(0.35, drag.origX + dx)).toFixed(3));
        const nextY = Number(Math.max(-0.35, Math.min(0.35, drag.origY + dy)).toFixed(3));
        onChangeProject({
          ...curr,
          subtitlePositionX: nextX,
          subtitlePositionY: nextY,
        });
      }
      return;
    }

    const hit = findHitBoxAt(pt.nx, pt.ny);
    setHoveredTarget((prev) => {
      const nextKind = hit?.kind ?? null;
      const nextId = hit?.id;
      if ((prev?.kind ?? null) === nextKind && prev?.id === nextId) return prev;
      return hit ? { kind: hit.kind, id: hit.id } : null;
    });
  }

  function handleCanvasPointerEnd(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStateRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    dragStateRef.current = null;
    setActiveDragTarget(null);
    drawCanvasAt(currentTimeRef.current);
  }

  // Real-time preview loop
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      qalamAudio.stop();
      syncBackgroundVideoLive(
        project.customBackgroundUrl,
        project.customBackgroundType,
        false,
        currentTimeRef.current
      );
      return;
    }

    setPreviewAudioPlaying(false);
    syncBackgroundVideoLive(
      project.customBackgroundUrl,
      project.customBackgroundType,
      true,
      currentTimeRef.current
    );
    qalamAudio.playAt(currentTimeRef.current, {
      audioOffsetSec: project.audioOffsetSec,
      reciterVolume: project.reciterVolume,
      ambientEnabled: project.ambientEnabled,
      ambientVolume: project.ambientVolume,
      totalDurationSec: project.timeline.totalDuration,
    });

    lastTickRef.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;
      const nextT = currentTimeRef.current + dt;
      if (nextT >= project.timeline.totalDuration) {
        currentTimeRef.current = project.timeline.totalDuration;
        setCurrentTime(project.timeline.totalDuration);
        drawCanvasAt(project.timeline.totalDuration);
        setIsPlaying(false);
        qalamAudio.stop();
        syncBackgroundVideoLive(
          project.customBackgroundUrl,
          project.customBackgroundType,
          false,
          project.timeline.totalDuration
        );
        return;
      }
      currentTimeRef.current = nextT;
      setCurrentTime(nextT);
      drawCanvasAt(nextT);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      qalamAudio.stop();
      syncBackgroundVideoLive(
        project.customBackgroundUrl,
        project.customBackgroundType,
        false,
        currentTimeRef.current
      );
    };
  }, [isPlaying]);

  function handleScrub(val: number) {
    const clamped = Math.max(0, Math.min(project.timeline.totalDuration, val));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    syncBackgroundVideoLive(
      project.customBackgroundUrl,
      project.customBackgroundType,
      isPlaying,
      clamped
    );
    drawCanvasAt(clamped);
    if (isPlaying) {
      qalamAudio.playAt(clamped, {
        audioOffsetSec: project.audioOffsetSec,
        reciterVolume: project.reciterVolume,
        ambientEnabled: project.ambientEnabled,
        ambientVolume: project.ambientVolume,
        totalDurationSec: project.timeline.totalDuration,
      });
    }
  }

  function handleRestartPreview() {
    currentTimeRef.current = 0;
    setCurrentTime(0);
    syncBackgroundVideoLive(
      project.customBackgroundUrl,
      project.customBackgroundType,
      isPlaying,
      0
    );
    drawCanvasAt(0);
    if (isPlaying) {
      qalamAudio.playAt(0, {
        audioOffsetSec: project.audioOffsetSec,
        reciterVolume: project.reciterVolume,
        ambientEnabled: project.ambientEnabled,
        ambientVolume: project.ambientVolume,
        totalDurationSec: project.timeline.totalDuration,
      });
    } else {
      setIsPlaying(true);
    }
  }

  function handleTogglePreviewAudioOnly() {
    if (isPlaying) setIsPlaying(false);
    if (previewAudioPlaying) {
      qalamAudio.stop();
      setPreviewAudioPlaying(false);
    } else {
      qalamAudio.playAt(project.audioOffsetSec, {
        audioOffsetSec: project.audioOffsetSec,
        reciterVolume: project.reciterVolume,
        ambientEnabled: project.ambientEnabled,
        ambientVolume: project.ambientVolume,
        totalDurationSec: project.timeline.totalDuration,
      });
      setPreviewAudioPlaying(true);
    }
  }

  async function handleUploadCustomAudio(file: File) {
    setUploadingAudio(true);
    try {
      const caps = await getBackendCapabilities();
      if (!caps.serverless) {
        try {
          const resp = await fetch('/api/audio/upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Filename': file.name,
            },
            body: file,
          });
          if (resp.ok) {
            const data = await resp.json();
            if (data.ok && data.url) {
              onChangeProject({
                ...project,
                customAudioUrl: data.url,
                customAudioName: data.fileName,
              });
              return;
            }
          }
        } catch {
          // Fall through to direct browser object URL
        }
      }

      const localUrl = URL.createObjectURL(file);
      onChangeProject({
        ...project,
        customAudioUrl: localUrl,
        customAudioName: file.name,
      });
    } catch (err: any) {
      setAiError(err?.message || 'Gagal memuat file audio.');
    } finally {
      setUploadingAudio(false);
    }
  }

  async function handleAiCompose() {
    setAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/ai/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          surahName: project.surahNamaLatin,
          ayatRange:
            project.ayatStart === project.ayatEnd
              ? `Ayat ${project.ayatStart}`
              : `Ayat ${project.ayatStart}–${project.ayatEnd}`,
          arabicText: project.arabicText,
          indonesianTranslation: project.indonesianTranslation,
          subtitleStartSec: project.timeline.subtitleStart,
          subtitleEndSec: project.timeline.subtitleEnd,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Gagal memproses rekomendasi AI.');
      }
      const rec = data.recommendation;
      const validBg = BACKGROUND_THEMES.some((b) => b.id === rec.backgroundTheme)
        ? rec.backgroundTheme
        : project.backgroundTheme;
      const validKhat = KHAT_STYLES.some((k) => k.id === rec.khatStyle)
        ? rec.khatStyle
        : project.khatStyle;
      const validInk = INK_COLORS.some((c) => c.id === rec.inkColor)
        ? rec.inkColor
        : project.inkColor;

      const aiPhrases =
        Array.isArray(rec.phrases) && rec.phrases.length > 0
          ? rec.phrases.map((p: any, idx: number) => {
              const s = Math.max(
                project.timeline.subtitleStart,
                Math.min(
                  project.timeline.subtitleEnd - 0.5,
                  Number(p.startSec) || project.timeline.subtitleStart
                )
              );
              const e = Math.max(
                s + 0.4,
                Math.min(
                  project.timeline.subtitleEnd,
                  Number(p.endSec) || project.timeline.subtitleEnd
                )
              );
              return {
                id: `ai_phrase_${idx + 1}`,
                text: String(p.text || ''),
                startSec: Number(s.toFixed(2)),
                endSec: Number(e.toFixed(2)),
              };
            })
          : project.subtitlePhrases;

      onChangeProject({
        ...project,
        backgroundTheme: validBg,
        khatStyle: validKhat,
        inkColor: validInk,
        subtitlePhrases: aiPhrases,
        aiNote: rec.aiNote || undefined,
      });
    } catch (err: any) {
      setAiError(err?.message || 'Gagal menghubungi layanan Gemini AI.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveNotice(null);
    try {
      await onSaveProject(project);
      setSaveNotice('Proyek tersimpan');
      setTimeout(() => setSaveNotice(null), 2500);
    } finally {
      setSaving(false);
    }
  }

  async function handleRenderMp4() {
    setIsPlaying(false);
    qalamAudio.stop();
    setRendering(true);
    setRenderError(null);
    setCompressError(null);
    setRenderedResult(null);
    try {
      await onSaveProject(project);
      const video = await exportProjectToMp4(project, (st) => {
        setRenderStatus(st);
      });
      setRenderedResult(video);
      onVideoRendered(video);
    } catch (err: any) {
      setRenderError(err?.message || 'Render video gagal.');
    } finally {
      setRendering(false);
    }
  }

  async function handleCompressRenderedVideo(presetOverride?: CompressionPresetId) {
    if (!renderedResult) return;
    const preset = presetOverride ?? compressPreset;
    setCompressing(true);
    setCompressError(null);
    try {
      const caps = await getBackendCapabilities();
      if (renderedResult.isClientRendered || caps.serverless || !caps.ffmpegAvailable) {
        const updated = await compressClientVideo(
          renderedResult,
          preset,
          project,
          (st) => setRenderStatus(st)
        );
        setRenderedResult(updated);
        onVideoUpdated(updated);
        return;
      }

      const resp = await fetch(`/api/videos/${renderedResult.id}/compress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.video) {
        throw new Error(data.error || 'Gagal mengompres video.');
      }
      setRenderedResult(data.video);
      onVideoUpdated(data.video);
    } catch (err: any) {
      setCompressError(err?.message || 'Gagal mengompres video.');
    } finally {
      setCompressing(false);
    }
  }

  function handleAddCustomText() {
    const newItem: CustomTextOverlay = {
      id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: '',
      fontStyle: 'serif',
      fontSize: 1.0,
      color: '#F6D365',
      positionX: 0.5,
      positionY: (project.customTexts?.length ?? 0) % 2 === 0 ? 0.18 : 0.84,
      align: 'center',
      timingMode: 'always',
    };
    onChangeProject({
      ...project,
      customTexts: [...(project.customTexts ?? []), newItem],
    });
  }

  function handleUpdateCustomText(id: string, patch: Partial<CustomTextOverlay>) {
    onChangeProject({
      ...project,
      customTexts: (project.customTexts ?? []).map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function handleRemoveCustomText(id: string) {
    onChangeProject({
      ...project,
      customTexts: (project.customTexts ?? []).filter((item) => item.id !== id),
    });
  }

  function handleOpenCustomTextEditor() {
    setSubTab('visual');
    if ((project.customTexts?.length ?? 0) === 0) {
      handleAddCustomText();
    }
    setTimeout(() => {
      customTextSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function applyDurationAndSync(newTotalDurationSec: number, syncWithAudio = true, offsetOverride?: number) {
    const offset = offsetOverride ?? project.audioOffsetSec;
    const clampedTotal = Math.max(15, Math.min(180, Math.round(newTotalDurationSec)));
    const nextTl = buildFlexibleTimeline(
      clampedTotal,
      syncWithAudio && project.detectedAudioDuration > 0
        ? project.detectedAudioDuration
        : undefined,
      offset
    );
    const nextPhrases = syncWithAudio
      ? syncTranslationPhrasesWithVoice({
          translation: project.indonesianTranslation,
          startSec: nextTl.subtitleStart,
          endSec: nextTl.subtitleEnd,
          audioOffsetSec: offset,
          audioEnvelope: project.audioEnvelope ?? [],
          audioEnvelopeHz: project.audioEnvelopeHz ?? 20,
          ayatSegments: project.mode === 'quran' ? project.ayatSegments : undefined,
          audioSegmentDurations: project.audioSegmentDurations,
        })
      : splitTranslationIntoPhrases(
          project.indonesianTranslation,
          nextTl.subtitleStart,
          nextTl.subtitleEnd
        );
    if (currentTimeRef.current > clampedTotal) {
      currentTimeRef.current = clampedTotal;
      setCurrentTime(clampedTotal);
    }
    onChangeProject({
      ...project,
      audioOffsetSec: offset,
      timeline: nextTl,
      subtitlePhrases: nextPhrases,
    });
  }

  function handleFitTimelineToQariAudio() {
    const needed = Math.max(
      15,
      Math.min(180, Math.ceil(project.audioOffsetSec + project.detectedAudioDuration + 4))
    );
    applyDurationAndSync(needed, true);
  }

  async function handleUploadCustomBackground(file: File, closeModal = false) {
    setUploadingBg(true);
    setBgUploadError(null);
    try {
      const lower = file.name.toLowerCase();
      const isVideo =
        file.type.startsWith('video/') ||
        lower.endsWith('.mp4') ||
        lower.endsWith('.webm') ||
        lower.endsWith('.mov');
      const isImage =
        file.type.startsWith('image/') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp');

      if (!isImage && !isVideo) {
        throw new Error(
          'Format tidak didukung. Gunakan gambar (JPG, PNG, WEBP) atau video (MP4, WEBM, MOV).'
        );
      }

      const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
      const caps = await getBackendCapabilities();

      if (!caps.serverless) {
        try {
          const resp = await fetch('/api/background/upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Filename': file.name,
            },
            body: file,
          });
          if (resp.ok) {
            const data = await resp.json();
            if (data.ok && data.url) {
              await loadBackgroundMedia(data.url, data.mediaType);
              onChangeProject({
                ...project,
                customBackgroundUrl: data.url,
                customBackgroundName: data.fileName,
                customBackgroundType: data.mediaType,
              });
              if (closeModal) setShowTemplateSearch(false);
              return;
            }
          }
        } catch {
          // Fall back seamlessly to local browser media URL
        }
      }

      let localUrl: string;
      if (mediaType === 'image' && file.size <= 2 * 1024 * 1024) {
        localUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Gagal membaca gambar dari PC.'));
          reader.readAsDataURL(file);
        });
      } else {
        localUrl = URL.createObjectURL(file);
      }

      await loadBackgroundMedia(localUrl, mediaType);
      onChangeProject({
        ...project,
        customBackgroundUrl: localUrl,
        customBackgroundName: file.name,
        customBackgroundType: mediaType,
      });
      if (closeModal) {
        setShowTemplateSearch(false);
      }
    } catch (err: any) {
      setBgUploadError(err?.message || 'Gagal memuat file background.');
    } finally {
      setUploadingBg(false);
    }
  }

  function applyLivingTemplate(tpl: LivingBackgroundTemplate) {
    onChangeProject({
      ...project,
      backgroundTheme: tpl.baseThemeId,
      customBackgroundUrl: null,
      customBackgroundName: null,
      customBackgroundType: null,
      livingTemplateId: tpl.id,
      livingMotionEnabled: true,
      livingMotionStyle: tpl.motionStyle,
    });
    setShowTemplateSearch(false);
  }

  const filteredLivingTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    return LIVING_BACKGROUND_TEMPLATES.filter((tpl) => {
      if (templateCategory !== 'all' && tpl.category !== templateCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.tags.some((tag) => tag.includes(q))
      );
    });
  }, [templateQuery, templateCategory]);

  const activeLivingTemplate =
    LIVING_BACKGROUND_TEMPLATES.find((t) => t.id === project.livingTemplateId) ??
    LIVING_BACKGROUND_TEMPLATES[0];

  const filteredSurahs = useMemo(() => {
    const q = surahSearch.trim().toLowerCase();
    return surahs.filter((s) => {
      if (project.juzFilter && juzSurahs.length > 0) {
        const inJuz = juzSurahs.some((js) => js.surahNomor === s.nomor);
        if (!inJuz) return false;
      }
      if (!q) return true;
      return (
        s.namaLatin.toLowerCase().includes(q) ||
        s.arti.toLowerCase().includes(q) ||
        String(s.nomor) === q
      );
    });
  }, [surahs, surahSearch, project.juzFilter, juzSurahs]);

  const activeSurahMeta = surahs.find((s) => s.nomor === project.surahNomor);
  const maxAyatInSurah = activeSurahMeta?.jumlahAyat || currentAyats.length || 7;

  // Preview canvas preview size (scaled down cleanly for UI viewport)
  const previewDims = useMemo(() => {
    if (project.aspectRatio === '9:16') return { w: 540, h: 960, cssClass: 'aspect-[9/16] max-h-[560px]' };
    if (project.aspectRatio === '1:1') return { w: 720, h: 720, cssClass: 'aspect-square max-h-[520px]' };
    return { w: 960, h: 540, cssClass: 'aspect-video w-full' };
  }, [project.aspectRatio]);

  const audioExceedsTimeline =
    project.detectedAudioDuration >
    project.timeline.totalDuration - project.audioOffsetSec + 0.5;

  const recommendedAudioDuration = Math.max(
    15,
    Math.min(180, Math.ceil(project.audioOffsetSec + project.detectedAudioDuration + 4))
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Modular Configuration Panel */}
        <div className="xl:col-span-5 rounded-xl border border-emerald-950/90 bg-[#0A1310] overflow-hidden">
          {/* Sub-navigation Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-emerald-950 bg-[#070E0C] p-1.5">
            {(
              [
                { id: 'ayat', label: '1. Ayat' },
                { id: 'kaligrafi', label: '2. Kaligrafi' },
                { id: 'qari', label: '3. Qari' },
                { id: 'visual', label: '4. Visual' },
                { id: 'timeline', label: '5. Timeline & AI' },
              ] as Array<{ id: StudioSubTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subTab === t.id
                    ? 'bg-emerald-900/70 text-amber-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-5 max-h-[760px] overflow-y-auto">
            {/* TAB 1: PILIH AYAT */}
            {subTab === 'ayat' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">Sumber Teks Ayat</span>
                  <div className="flex items-center gap-1 rounded-lg bg-[#060B09] p-1 border border-emerald-950">
                    <button
                      type="button"
                      onClick={() => onChangeProject({ ...project, mode: 'quran' })}
                      className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                        project.mode === 'quran'
                          ? 'bg-emerald-900/70 text-amber-200'
                          : 'text-slate-400'
                      }`}
                    >
                      Mushaf Resmi
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeProject({ ...project, mode: 'manual' })}
                      className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                        project.mode === 'manual'
                          ? 'bg-emerald-900/70 text-amber-200'
                          : 'text-slate-400'
                      }`}
                    >
                      Input Manual
                    </button>
                  </div>
                </div>

                {project.mode === 'quran' ? (
                  <>
                    {/* 30 Juz Filter + Search */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1.5">
                          Filter 30 Juz
                        </label>
                        <select
                          value={project.juzFilter ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : null;
                            onChangeProject({ ...project, juzFilter: val });
                          }}
                          className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 text-xs text-slate-100 focus:border-amber-400/70 focus:outline-none"
                        >
                          <option value="">Semua Juz (1–30)</option>
                          {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                            <option key={j} value={j}>
                              Juz {j}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1.5">
                          Cari Surah
                        </label>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                          <input
                            type="text"
                            value={surahSearch}
                            onChange={(e) => setSurahSearch(e.target.value)}
                            placeholder="Al-Mulk, Ar-Rahman..."
                            className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-amber-400/70 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Quick Juz Surah Jumper if Juz selected */}
                    {project.juzFilter && juzSurahs.length > 0 && (
                      <div className="rounded-lg border border-emerald-950 bg-[#070E0C] p-3 space-y-2">
                        <p className="text-xs text-slate-400">
                          Surah dalam Juz {project.juzFilter}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {juzSurahs.map((js) => (
                            <button
                              key={js.surahNomor}
                              type="button"
                              onClick={() =>
                                onChangeProject({
                                  ...project,
                                  surahNomor: js.surahNomor,
                                  surahNamaLatin: js.surahNamaLatin,
                                  surahNamaArab: js.surahNamaArab,
                                  ayatStart: js.ayatStart,
                                  ayatEnd: Math.min(js.ayatEnd, js.ayatStart + 1),
                                })
                              }
                              className={`rounded-md border px-2 py-1 text-xs cursor-pointer transition-colors ${
                                project.surahNomor === js.surahNomor
                                  ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                                  : 'border-emerald-900/80 bg-[#060B09] text-slate-300 hover:border-emerald-700'
                              }`}
                            >
                              {js.surahNomor}. {js.surahNamaLatin} ({js.ayatStart}–{js.ayatEnd})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 114 Surah Select */}
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        Pilih Surah (114 Surah)
                      </label>
                      <select
                        value={project.surahNomor}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          const found = surahs.find((s) => s.nomor === num);
                          onChangeProject({
                            ...project,
                            surahNomor: num,
                            surahNamaLatin: found?.namaLatin || `Surah ${num}`,
                            surahNamaArab: found?.nama || '',
                            ayatStart: 1,
                            ayatEnd: Math.min(2, found?.jumlahAyat || 1),
                          });
                        }}
                        className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 text-xs text-slate-100 focus:border-amber-400/70 focus:outline-none"
                      >
                        {filteredSurahs.map((s) => (
                          <option key={s.nomor} value={s.nomor}>
                            {s.nomor}. {s.namaLatin} ({s.arti}) · {s.jumlahAyat} Ayat
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Ayat Start & End */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1.5">
                          Ayat Awal
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={maxAyatInSurah}
                          value={project.ayatStart}
                          onChange={(e) => {
                            const start = Math.max(
                              1,
                              Math.min(maxAyatInSurah, Number(e.target.value) || 1)
                            );
                            onChangeProject({
                              ...project,
                              ayatStart: start,
                              ayatEnd: Math.max(start, project.ayatEnd),
                            });
                          }}
                          className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 font-mono text-xs tabular-nums text-slate-100 focus:border-amber-400/70 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1.5">
                          Ayat Akhir
                        </label>
                        <input
                          type="number"
                          min={project.ayatStart}
                          max={maxAyatInSurah}
                          value={project.ayatEnd}
                          onChange={(e) => {
                            const end = Math.max(
                              project.ayatStart,
                              Math.min(maxAyatInSurah, Number(e.target.value) || project.ayatStart)
                            );
                            onChangeProject({
                              ...project,
                              ayatEnd: end,
                            });
                          }}
                          className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 font-mono text-xs tabular-nums text-slate-100 focus:border-amber-400/70 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Audio Duration Guard with Flexible Timeline Option */}
                    {audioExceedsTimeline && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3 space-y-2">
                        <div className="flex items-start gap-2 text-xs text-amber-200">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                          <span>
                            Durasi bacaan qari ({project.detectedAudioDuration}d) melebihi durasi
                            timeline saat ini ({project.timeline.totalDuration}d). Anda bisa
                            memperpanjang durasi video agar lantunan selesai utuh, atau meringkas
                            rentang ayat.
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={handleFitTimelineToQariAudio}
                            className="rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer"
                          >
                            Sesuaikan Timeline ke {recommendedAudioDuration}d
                          </button>
                          {project.ayatEnd > project.ayatStart && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeProject({
                                  ...project,
                                  ayatEnd: project.ayatEnd - 1,
                                })
                              }
                              className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-400/30 cursor-pointer"
                            >
                              Kurangi ke Ayat {project.ayatStart}–{project.ayatEnd - 1}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {loadingQuran && (
                      <p className="text-xs text-slate-400 flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                        Memuat teks Al-Qur'an & terjemahan Kemenag...
                      </p>
                    )}

                    {quranError && (
                      <p className="text-xs text-rose-400">{quranError}</p>
                    )}

                    {/* Verified Read-Only Preview */}
                    <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Teks Arab Terverifikasi (Harakat Lengkap)</span>
                        <span className="font-mono tabular-nums">
                          {project.surahNamaLatin} {project.ayatStart}–{project.ayatEnd}
                        </span>
                      </div>
                      <p
                        dir="rtl"
                        className="font-khat-naskhi text-2xl leading-loose text-amber-200 text-right"
                      >
                        {project.arabicText}
                      </p>
                      <div className="border-t border-emerald-950 pt-2.5">
                        <p className="text-xs text-slate-400 mb-1">
                          Terjemahan Resmi Bahasa Indonesia (Kemenag RI)
                        </p>
                        <p className="text-xs leading-relaxed text-slate-200">
                          {project.indonesianTranslation}
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  /* Manual Mode */
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        Judul / Referensi Ayat
                      </label>
                      <input
                        type="text"
                        value={project.title}
                        onChange={(e) =>
                          onChangeProject({ ...project, title: e.target.value })
                        }
                        placeholder="Contoh: QS. Al-Insyirah : 5–6"
                        className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 text-xs text-slate-100 focus:border-amber-400/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        Teks Arab (dengan Harakat)
                      </label>
                      <textarea
                        dir="rtl"
                        rows={3}
                        value={project.arabicText}
                        onChange={(e) =>
                          onChangeProject({ ...project, arabicText: e.target.value })
                        }
                        className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] p-3 font-khat-naskhi text-xl text-amber-200 focus:border-amber-400/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        Terjemahan Bahasa Indonesia
                      </label>
                      <textarea
                        rows={3}
                        value={project.indonesianTranslation}
                        onChange={(e) => {
                          const val = e.target.value;
                          onChangeProject({
                            ...project,
                            indonesianTranslation: val,
                            subtitlePhrases: splitTranslationIntoPhrases(
                              val,
                              project.timeline.subtitleStart,
                              project.timeline.subtitleEnd
                            ),
                          });
                        }}
                        className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] p-3 text-xs text-slate-100 focus:border-amber-400/70 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PILIHAN KALIGRAFI */}
            {subTab === 'kaligrafi' && (
              <div className="space-y-5">
                <div>
                  <label className="block text-xs text-slate-400 mb-2">
                    Gaya Khat Kaligrafi Arab
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {KHAT_STYLES.map((k) => {
                      const active = project.khatStyle === k.id;
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => onChangeProject({ ...project, khatStyle: k.id })}
                          className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-400/80 bg-amber-400/10'
                              : 'border-emerald-950 bg-[#060B09] hover:border-emerald-800'
                          }`}
                        >
                          <p
                            dir="rtl"
                            style={{ fontFamily: k.fontFamily }}
                            className="text-xl text-amber-200 text-right"
                          >
                            {k.arabicLabel}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-slate-100">{k.name}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">
                            {k.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-2">Warna Tinta</label>
                  <div className="grid grid-cols-2 gap-2">
                    {INK_COLORS.map((c) => {
                      const active = project.inkColor === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onChangeProject({ ...project, inkColor: c.id })}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                            active
                              ? 'border-amber-400/80 bg-amber-400/10 text-amber-100'
                              : 'border-emerald-950 bg-[#060B09] text-slate-300'
                          }`}
                        >
                          <span
                            className="h-4 w-4 rounded-full shrink-0 border border-white/20"
                            style={{
                              background: `linear-gradient(135deg, ${c.stops[0]}, ${c.stops[1]})`,
                            }}
                          />
                          <span className="truncate">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Ukuran Huruf Arab</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {Math.round(project.arabicFontSize * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.4}
                      step={0.05}
                      value={project.arabicFontSize}
                      onChange={(e) =>
                        onChangeProject({
                          ...project,
                          arabicFontSize: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Posisi Horizontal</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {(project.arabicPositionX ?? 0) > 0
                            ? `+${Math.round((project.arabicPositionX ?? 0) * 100)}`
                            : Math.round((project.arabicPositionX ?? 0) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.35}
                        max={0.35}
                        step={0.02}
                        value={project.arabicPositionX ?? 0}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            arabicPositionX: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Posisi Vertikal</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {project.arabicPositionY > 0
                            ? `+${Math.round(project.arabicPositionY * 100)}`
                            : Math.round(project.arabicPositionY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.32}
                        max={0.32}
                        step={0.02}
                        value={project.arabicPositionY}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            arabicPositionY: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Kecepatan Penulisan Pena</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {project.writingSpeed.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.5}
                      step={0.05}
                      value={project.writingSpeed}
                      onChange={(e) =>
                        onChangeProject({
                          ...project,
                          writingSpeed: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>

                  <label className="flex items-center justify-between rounded-lg border border-emerald-950 bg-[#060B09] px-3 py-2.5 cursor-pointer">
                    <div>
                      <span className="block text-xs text-slate-200">
                        Ikuti Tempo & Suara Qari
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        Kecepatan pena & pijar cahaya mengikuti lantunan qari
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={project.followRecitationVoice}
                      onChange={(e) =>
                        onChangeProject({
                          ...project,
                          followRecitationVoice: e.target.checked,
                        })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-lg border border-emerald-950 bg-[#060B09] px-3 py-2.5 cursor-pointer">
                    <span className="text-xs text-slate-200">
                      Ornamen Bingkai & Rub el Hizb Islami
                    </span>
                    <input
                      type="checkbox"
                      checked={project.showOrnament}
                      onChange={(e) =>
                        onChangeProject({ ...project, showOrnament: e.target.checked })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* TAB 3: QARI & AUDIO */}
            {subTab === 'qari' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-2">
                    Daftar Qari Terverifikasi
                  </label>
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {VERIFIED_QARIS.map((q) => {
                      const active = project.qariId === q.id && !project.customAudioUrl;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() =>
                            onChangeProject({
                              ...project,
                              qariId: q.id,
                              qariName: q.name,
                              customAudioUrl: null,
                              customAudioName: null,
                            })
                          }
                          className={`w-full flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-400/80 bg-amber-400/10'
                              : 'border-emerald-950 bg-[#060B09] hover:border-emerald-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-100 truncate">
                              {q.name}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {q.riwayat} · {q.style}
                            </p>
                          </div>
                          {active && <Check className="h-4 w-4 text-amber-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Audio Preview & Duration */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-200">
                        {project.customAudioName ? `Audio Unggahan: ${project.customAudioName}` : project.qariName}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-slate-400 mt-0.5">
                        {loadingAudio
                          ? 'Memuat audio qari...'
                          : `Durasi bacaan: ${project.detectedAudioDuration.toFixed(1)} detik`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleTogglePreviewAudioOnly}
                      disabled={loadingAudio}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900/60 border border-emerald-700/60 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-800/70 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {previewAudioPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" /> Hentikan
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" /> Preview Audio
                        </>
                      )}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Volume Qari</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {Math.round(project.reciterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={project.reciterVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        onChangeProject({ ...project, reciterVolume: v });
                        qalamAudio.updateVolumes(v, project.ambientVolume);
                      }}
                      className="w-full accent-amber-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Mulai Lantunan Pada Detik</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {project.audioOffsetSec.toFixed(1)}d
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      step={0.5}
                      value={project.audioOffsetSec}
                      onChange={(e) => {
                        const nextOffset = Number(e.target.value);
                        const minNeeded = Math.max(
                          project.timeline.totalDuration,
                          Math.min(180, Math.ceil(nextOffset + project.detectedAudioDuration + 3.5))
                        );
                        applyDurationAndSync(minNeeded, true, nextOffset);
                      }}
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>

                {/* Custom Audio Upload */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">
                      Unggah Rekaman Audio Sendiri
                    </span>
                    {project.customAudioUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeProject({
                            ...project,
                            customAudioUrl: null,
                            customAudioName: null,
                          })
                        }
                        className="text-[11px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Kembali ke Qari
                      </button>
                    )}
                  </div>
                  <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-800/80 py-2.5 text-xs text-slate-300 hover:border-amber-400/60 cursor-pointer">
                    {uploadingAudio ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    ) : (
                      <Upload className="h-4 w-4 text-amber-300" />
                    )}
                    <span>{uploadingAudio ? 'Mengunggah...' : 'Pilih file MP3 / WAV / M4A'}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadCustomAudio(f);
                      }}
                    />
                  </label>
                </div>

                {/* Optional Soft Islamic Ambient Pad */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-3">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
                      <Music className="h-3.5 w-3.5 text-amber-300" />
                      Latar Harmoni Islami Lembut (Opsional)
                    </span>
                    <input
                      type="checkbox"
                      checked={project.ambientEnabled}
                      onChange={(e) =>
                        onChangeProject({ ...project, ambientEnabled: e.target.checked })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>
                  {project.ambientEnabled && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Volume Latar (halus di bawah bacaan)</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {Math.round(project.ambientVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.35}
                        step={0.02}
                        value={project.ambientVolume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          onChangeProject({ ...project, ambientVolume: v });
                          qalamAudio.updateVolumes(project.reciterVolume, v);
                        }}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: VISUAL & FORMAT */}
            {subTab === 'visual' && (
              <div className="space-y-5">
                <div>
                  <label className="block text-xs text-slate-400 mb-2">
                    Format Rasio Video
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {ASPECT_RATIOS.map((r) => {
                      const active = project.aspectRatio === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onChangeProject({ ...project, aspectRatio: r.id })}
                          className={`rounded-lg border p-2.5 text-center cursor-pointer transition-colors ${
                            active
                              ? 'border-amber-400/80 bg-amber-400/10'
                              : 'border-emerald-950 bg-[#060B09] hover:border-emerald-800'
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-100">{r.label}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{r.platform}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Living Background Template Search Button & Active Template */}
                <div className="rounded-lg border border-amber-500/35 bg-[#0C1713] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-amber-200">
                        Template Background Hidup
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Aktif: {activeLivingTemplate.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTemplateSearch(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Cari Template Background Hidup
                    </button>
                  </div>

                  <label className="flex items-center justify-between rounded-lg border border-emerald-950 bg-[#060B09] px-3 py-2 cursor-pointer">
                    <span className="text-xs text-slate-200">
                      Aktifkan Latar Hidup Lembut
                    </span>
                    <input
                      type="checkbox"
                      checked={project.livingMotionEnabled}
                      onChange={(e) =>
                        onChangeProject({ ...project, livingMotionEnabled: e.target.checked })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>

                  {project.livingMotionEnabled && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Efek Gerakan Latar
                        </label>
                        <select
                          value={project.livingMotionStyle}
                          onChange={(e) =>
                            onChangeProject({
                              ...project,
                              livingMotionStyle: e.target.value as LivingMotionStyleId,
                            })
                          }
                          className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400/70 focus:outline-none"
                        >
                          <option value="lantern_glow">Pijar Lentera Hangat</option>
                          <option value="drifting_clouds">Awan & Kabut Mengalir</option>
                          <option value="rotating_girih">Ornamen Girih Berputar</option>
                          <option value="silk_aurora">Sutra Cahaya Mengalun</option>
                          <option value="starlight_twinkle">Kerlip Bintang Malam</option>
                          <option value="dawn_rays">Berkas Sinar Fajar</option>
                          <option value="water_ripple">Riak Air Zamzam Tenang</option>
                        </select>
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                          <span>Kelembutan Gerakan Latar</span>
                          <span className="font-mono tabular-nums text-slate-200">
                            {Math.round((project.livingMotionIntensity ?? 0.75) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.25}
                          max={1.0}
                          step={0.05}
                          value={project.livingMotionIntensity ?? 0.75}
                          onChange={(e) =>
                            onChangeProject({
                              ...project,
                              livingMotionIntensity: Number(e.target.value),
                            })
                          }
                          className="w-full accent-amber-400"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Ambil Background Layar Belakang dari PC */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-200">
                        Background dari PC (Gambar / Video)
                      </p>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {project.customBackgroundUrl
                          ? `Aktif: ${project.customBackgroundName || 'File PC'} (${project.customBackgroundType === 'video' ? 'Video' : 'Gambar'})`
                          : 'Gunakan foto atau video latar sendiri dari komputer'}
                      </p>
                    </div>
                    {project.customBackgroundUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeProject({
                            ...project,
                            customBackgroundUrl: null,
                            customBackgroundName: null,
                            customBackgroundType: null,
                          })
                        }
                        className="text-[11px] text-amber-300 hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Pakai Bawaan
                      </button>
                    )}
                  </div>

                  <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-800/80 py-2.5 px-3 text-xs text-slate-200 hover:border-amber-400/60 cursor-pointer transition-colors">
                    {uploadingBg ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    ) : (
                      <ImageIcon className="h-4 w-4 text-amber-300" />
                    )}
                    <span>
                      {uploadingBg
                        ? 'Mengunggah background...'
                        : 'Pilih Gambar / Video dari PC (JPG, PNG, MP4, WEBM)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadCustomBackground(f, false);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {bgUploadError && (
                    <p className="text-xs text-rose-400">{bgUploadError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-2">
                    Pilihan Dasar Background
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {BACKGROUND_THEMES.map((bg) => {
                      const active = !project.customBackgroundUrl && project.backgroundTheme === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() =>
                            onChangeProject({
                              ...project,
                              backgroundTheme: bg.id,
                              customBackgroundUrl: null,
                              customBackgroundName: null,
                              customBackgroundType: null,
                            })
                          }
                          className={`group relative overflow-hidden rounded-lg border text-left cursor-pointer ${
                            active
                              ? 'border-amber-400 ring-1 ring-amber-400/60'
                              : 'border-emerald-950 hover:border-emerald-700'
                          }`}
                        >
                          <div className="relative h-20 w-full bg-emerald-950">
                            <img
                              src={bg.imageUrl}
                              alt={bg.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                            <p className="absolute bottom-1.5 left-2 right-2 text-[11px] font-medium text-slate-100 truncate">
                              {bg.name}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between rounded-lg border border-emerald-950 bg-[#060B09] px-3 py-2.5 cursor-pointer">
                    <span className="text-xs text-slate-200">Partikel Cahaya</span>
                    <input
                      type="checkbox"
                      checked={project.particlesEnabled}
                      onChange={(e) =>
                        onChangeProject({ ...project, particlesEnabled: e.target.checked })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-emerald-950 bg-[#060B09] px-3 py-2.5 cursor-pointer">
                    <span className="text-xs text-slate-200">Debu Emas</span>
                    <input
                      type="checkbox"
                      checked={project.goldDustEnabled}
                      onChange={(e) =>
                        onChangeProject({ ...project, goldDustEnabled: e.target.checked })
                      }
                      className="accent-amber-400 h-4 w-4"
                    />
                  </label>
                </div>

                {/* Subtitle Visual Controls */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-3">
                  <p className="text-xs font-medium text-slate-200">
                    Tampilan Terjemahan Berjalan
                  </p>
                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Ukuran Teks Terjemahan</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {Math.round(project.subtitleFontSize * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={project.subtitleFontSize}
                      onChange={(e) =>
                        onChangeProject({
                          ...project,
                          subtitleFontSize: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Geser Horizontal</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {(project.subtitlePositionX ?? 0) > 0
                            ? `+${Math.round((project.subtitlePositionX ?? 0) * 100)}`
                            : Math.round((project.subtitlePositionX ?? 0) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.35}
                        max={0.35}
                        step={0.02}
                        value={project.subtitlePositionX ?? 0}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            subtitlePositionX: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Posisi Vertikal</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {Math.round(project.subtitlePositionY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.35}
                        max={0.35}
                        step={0.02}
                        value={project.subtitlePositionY}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            subtitlePositionY: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Warna Frasa Aktif</span>
                    <div className="flex items-center gap-2">
                      {['#F6D365', '#FFFFFF', '#6EE7B7'].map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() =>
                            onChangeProject({ ...project, subtitleActiveColor: col })
                          }
                          className={`h-5 w-5 rounded-full border cursor-pointer ${
                            project.subtitleActiveColor === col
                              ? 'border-white scale-110'
                              : 'border-white/20'
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Masukkan Teks Tambahan di Dalam Video */}
                <div
                  ref={customTextSectionRef}
                  className="rounded-lg border border-amber-500/35 bg-[#0C1713] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                        <Type className="h-3.5 w-3.5" />
                        Masukkan Teks ke Dalam Video
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Tambahkan judul, nama majelis, kutipan, atau catatan di atas video.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCustomText}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Teks
                    </button>
                  </div>

                  {(project.customTexts?.length ?? 0) === 0 ? (
                    <p className="text-[11px] text-slate-400 rounded-md border border-dashed border-emerald-900/80 bg-[#060B09] px-3 py-2.5">
                      Belum ada teks tambahan. Klik <span className="text-amber-200 font-medium">Tambah Teks</span> untuk menuliskan teks di dalam video.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(project.customTexts ?? []).map((item, idx) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-emerald-950 bg-[#060B09] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-amber-200">
                              Teks #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomText(item.id)}
                              className="inline-flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Hapus
                            </button>
                          </div>

                          <textarea
                            rows={2}
                            dir={item.fontStyle === 'arabic' ? 'rtl' : 'ltr'}
                            value={item.text}
                            onChange={(e) =>
                              handleUpdateCustomText(item.id, { text: e.target.value })
                            }
                            placeholder="Ketik teks yang ingin ditampilkan di dalam video..."
                            className="w-full rounded-lg border border-emerald-900/80 bg-[#0A1310] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                Gaya Huruf
                              </label>
                              <select
                                value={item.fontStyle}
                                onChange={(e) =>
                                  handleUpdateCustomText(item.id, {
                                    fontStyle: e.target.value as CustomTextOverlay['fontStyle'],
                                  })
                                }
                                className="w-full rounded border border-emerald-900/80 bg-[#0A1310] px-2 py-1 text-[11px] text-slate-100 focus:border-amber-400/70 focus:outline-none"
                              >
                                <option value="serif">Klasik Serif</option>
                                <option value="sans">Modern Sans</option>
                                <option value="arabic">Arab Kaligrafi</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                Waktu Tampil
                              </label>
                              <select
                                value={item.timingMode}
                                onChange={(e) =>
                                  handleUpdateCustomText(item.id, {
                                    timingMode: e.target.value as CustomTextOverlay['timingMode'],
                                  })
                                }
                                className="w-full rounded border border-emerald-900/80 bg-[#0A1310] px-2 py-1 text-[11px] text-slate-100 focus:border-amber-400/70 focus:outline-none"
                              >
                                <option value="always">Sepanjang Video</option>
                                <option value="during_ayat">Saat Kaligrafi &amp; Ayat</option>
                                <option value="intro_outro">Pembukaan &amp; Penutup</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2.5">
                            <div>
                              <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                                <span>Ukuran</span>
                                <span className="font-mono tabular-nums text-slate-200">
                                  {Math.round(item.fontSize * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.65}
                                max={1.8}
                                step={0.05}
                                value={item.fontSize}
                                onChange={(e) =>
                                  handleUpdateCustomText(item.id, {
                                    fontSize: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-amber-400"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                                <span>Posisi X</span>
                                <span className="font-mono tabular-nums text-slate-200">
                                  {Math.round(
                                    (item.positionX ??
                                      (item.align === 'left'
                                        ? 0.08
                                        : item.align === 'right'
                                          ? 0.92
                                          : 0.5)) * 100
                                  )}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.06}
                                max={0.94}
                                step={0.02}
                                value={
                                  item.positionX ??
                                  (item.align === 'left'
                                    ? 0.08
                                    : item.align === 'right'
                                      ? 0.92
                                      : 0.5)
                                }
                                onChange={(e) =>
                                  handleUpdateCustomText(item.id, {
                                    positionX: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-amber-400"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                                <span>Posisi Y</span>
                                <span className="font-mono tabular-nums text-slate-200">
                                  {Math.round(item.positionY * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.06}
                                max={0.94}
                                step={0.02}
                                value={item.positionY}
                                onChange={(e) =>
                                  handleUpdateCustomText(item.id, {
                                    positionY: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-amber-400"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { id: 'left', label: 'Kiri' },
                                  { id: 'center', label: 'Tengah' },
                                  { id: 'right', label: 'Kanan' },
                                ] as Array<{ id: CustomTextOverlay['align']; label: string }>
                              ).map((al) => (
                                <button
                                  key={al.id}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCustomText(item.id, { align: al.id })
                                  }
                                  className={`rounded px-2 py-0.5 text-[10px] cursor-pointer ${
                                    item.align === al.id
                                      ? 'bg-amber-400 text-slate-950 font-semibold'
                                      : 'bg-emerald-950/70 text-slate-300'
                                  }`}
                                >
                                  {al.label}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {['#F6D365', '#F8FAFC', '#6EE7B7', '#FDE68A'].map((col) => (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCustomText(item.id, { color: col })
                                  }
                                  className={`h-4 w-4 rounded-full border cursor-pointer ${
                                    item.color === col
                                      ? 'border-white scale-110'
                                      : 'border-white/25'
                                  }`}
                                  style={{ backgroundColor: col }}
                                  aria-label={`Pilih warna ${col}`}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    Watermark Opsional (kosongkan jika tanpa watermark)
                  </label>
                  <input
                    type="text"
                    value={project.watermarkText}
                    onChange={(e) =>
                      onChangeProject({ ...project, watermarkText: e.target.value })
                    }
                    placeholder="@namakanal Anda"
                    className="w-full rounded-lg border border-emerald-900/80 bg-[#060B09] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-amber-400/70 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* TAB 5: TIMELINE & AI */}
            {subTab === 'timeline' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-500/30 bg-[#0C1713] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-amber-200">
                        Asisten Komposisi & Sinkronisasi AI
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Menyarankan tema visual, gaya khat serasi, dan memecah terjemahan resmi
                        menjadi frasa tersinkronisasi tanpa mengubah makna ayat.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAiCompose}
                    disabled={aiLoading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiLoading ? 'Menyusun Komposisi...' : 'Rekomendasi Tema & Sinkronisasi AI'}
                  </button>
                  {project.aiNote && (
                    <p className="text-xs text-emerald-200/90 leading-relaxed border-t border-emerald-950 pt-2">
                      {project.aiNote}
                    </p>
                  )}
                  {aiError && <p className="text-xs text-rose-400">{aiError}</p>}
                </div>

                {/* Flexible Duration & Audio Sync */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">
                      Durasi Total Video (15–180 Detik)
                    </span>
                    <button
                      type="button"
                      onClick={handleFitTimelineToQariAudio}
                      className="text-[11px] font-medium text-amber-300 hover:underline cursor-pointer"
                    >
                      Sesuaikan Audio ({recommendedAudioDuration}d)
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={15}
                      max={180}
                      step={1}
                      value={project.timeline.totalDuration}
                      onChange={(e) => applyDurationAndSync(Number(e.target.value), true)}
                      className="flex-1 accent-amber-400"
                    />
                    <input
                      type="number"
                      min={15}
                      max={180}
                      step={1}
                      value={project.timeline.totalDuration}
                      onChange={(e) =>
                        applyDurationAndSync(Number(e.target.value) || 30, true)
                      }
                      className="w-16 rounded border border-emerald-900 bg-[#0A1310] px-2 py-1 font-mono text-xs tabular-nums text-amber-200"
                    />
                    <span className="text-xs text-slate-400">detik</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[20, 30, 45, 60, 90, 120].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => applyDurationAndSync(sec, true)}
                        className={`rounded px-2.5 py-1 font-mono text-[11px] tabular-nums cursor-pointer ${
                          project.timeline.totalDuration === sec
                            ? 'bg-amber-400 text-slate-950 font-semibold'
                            : 'bg-emerald-950/70 text-slate-300 hover:text-amber-200'
                        }`}
                      >
                        {sec}d
                      </button>
                    ))}
                  </div>
                </div>

                {/* Timeline Phase Sliders */}
                <div className="rounded-lg border border-emerald-950 bg-[#060B09] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">
                      Pengaturan Fase Timeline (Total {project.timeline.totalDuration}d)
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => applyDurationAndSync(project.timeline.totalDuration, true)}
                        className="text-[11px] font-medium text-emerald-300 hover:underline cursor-pointer"
                      >
                        Sinkronkan Selaras
                      </button>
                      <button
                        type="button"
                        onClick={() => applyDurationAndSync(30, false)}
                        className="text-[11px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Reset 30d Standar
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="text-[11px] text-slate-400">Pembukaan Selesai (d)</label>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(6, project.timeline.totalDuration - 5)}
                        step={0.5}
                        value={project.timeline.introEnd}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 3;
                          onChangeProject({
                            ...project,
                            timeline: { ...project.timeline, introEnd: v, writeStart: v },
                          });
                        }}
                        className="mt-1 w-full rounded border border-emerald-900 bg-[#0A1310] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Penulisan Selesai (d)</label>
                      <input
                        type="number"
                        min={4}
                        max={project.timeline.totalDuration - 1}
                        step={0.5}
                        value={project.timeline.writeEnd}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            timeline: {
                              ...project.timeline,
                              writeEnd: Number(e.target.value) || 16,
                            },
                          })
                        }
                        className="mt-1 w-full rounded border border-emerald-900 bg-[#0A1310] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Terjemahan Mulai (d)</label>
                      <input
                        type="number"
                        min={2}
                        max={project.timeline.totalDuration - 2}
                        step={0.5}
                        value={project.timeline.subtitleStart}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            timeline: {
                              ...project.timeline,
                              subtitleStart: Number(e.target.value) || 15,
                            },
                          })
                        }
                        className="mt-1 w-full rounded border border-emerald-900 bg-[#0A1310] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Penutup Mulai (d)</label>
                      <input
                        type="number"
                        min={10}
                        max={project.timeline.totalDuration - 0.5}
                        step={0.5}
                        value={project.timeline.fullDisplayEnd}
                        onChange={(e) =>
                          onChangeProject({
                            ...project,
                            timeline: {
                              ...project.timeline,
                              fullDisplayEnd: Number(e.target.value) || 27,
                            },
                          })
                        }
                        className="mt-1 w-full rounded border border-emerald-900 bg-[#0A1310] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {/* Phrase Timing Editor */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-300">
                    Timing Potongan Frasa Terjemahan
                  </p>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {project.subtitlePhrases.map((phrase, idx) => (
                      <div
                        key={phrase.id}
                        className="rounded-lg border border-emerald-950 bg-[#060B09] p-2.5 space-y-2"
                      >
                        <p className="text-xs text-slate-200">{phrase.text}</p>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span>Frasa {idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <input
                            type="number"
                            step={0.2}
                            min={0}
                            max={project.timeline.totalDuration}
                            value={phrase.startSec}
                            onChange={(e) => {
                              const next = [...project.subtitlePhrases];
                              next[idx] = { ...phrase, startSec: Number(e.target.value) };
                              onChangeProject({ ...project, subtitlePhrases: next });
                            }}
                            className="w-16 rounded border border-emerald-900 bg-[#0A1310] px-1.5 py-0.5 font-mono tabular-nums text-slate-100"
                          />
                          <span>s/d</span>
                          <input
                            type="number"
                            step={0.2}
                            min={0}
                            max={project.timeline.totalDuration}
                            value={phrase.endSec}
                            onChange={(e) => {
                              const next = [...project.subtitlePhrases];
                              next[idx] = { ...phrase, endSec: Number(e.target.value) };
                              onChangeProject({ ...project, subtitlePhrases: next });
                            }}
                            className="w-16 rounded border border-emerald-900 bg-[#0A1310] px-1.5 py-0.5 font-mono tabular-nums text-slate-100"
                          />
                          <span>detik</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Live Preview Stage, 30s Timeline & Export Controls */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-emerald-950/90 bg-[#0A1310] p-5 space-y-5">
            {/* Stage Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-950 pb-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-100 truncate">
                  {project.title || 'Pratinjau Video Kaligrafi'}
                </h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {project.aspectRatio} · {project.timeline.totalDuration}d ·{' '}
                  {project.customBackgroundUrl
                    ? project.customBackgroundName || 'Background PC'
                    : activeLivingTemplate.name}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {saveNotice && (
                  <span className="text-xs text-emerald-300">{saveNotice}</span>
                )}
                <button
                  type="button"
                  onClick={handleOpenCustomTextEditor}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:border-amber-400/60 cursor-pointer whitespace-nowrap"
                >
                  <Type className="h-3.5 w-3.5 text-amber-300" />
                  Masukkan Teks
                </button>
                <button
                  type="button"
                  onClick={() => setShowTemplateSearch(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20 cursor-pointer whitespace-nowrap"
                >
                  <Search className="h-3.5 w-3.5" />
                  Template Background Hidup
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/80 bg-[#060B09] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/60 cursor-pointer whitespace-nowrap"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  SIMPAN PROYEK
                </button>
              </div>
            </div>

            {/* Canvas Preview Viewport (Direct 2D Drag & Drop Text Positioning) */}
            <div className="space-y-2">
              <div className="flex items-center justify-center rounded-xl bg-[#040806] border border-emerald-950/80 p-4 min-h-[420px]">
                <div
                  className={`relative inline-flex items-center justify-center ${
                    project.aspectRatio === '16:9' ? 'w-full max-w-[680px]' : 'max-w-full'
                  }`}
                >
                  <canvas
                    ref={canvasRef}
                    width={previewDims.w}
                    height={previewDims.h}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerEnd}
                    onPointerCancel={handleCanvasPointerEnd}
                    onPointerLeave={() => {
                      if (!dragStateRef.current) setHoveredTarget(null);
                    }}
                    className={`${previewDims.cssClass} block max-w-full rounded-lg shadow-2xl border border-white/10 bg-black touch-none select-none ${
                      activeDragTarget
                        ? 'cursor-grabbing'
                        : hoveredTarget
                          ? 'cursor-grab'
                          : 'cursor-default'
                    }`}
                  />

                  {/* Subtle non-exported hover/drag selection outline */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
                    {activeDragTarget && (
                      <div className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-amber-400/20" />
                    )}
                    {(() => {
                      const focus = activeDragTarget ?? hoveredTarget;
                      if (!focus) return null;
                      const box = previewBoxes.find(
                        (b) => b.kind === focus.kind && b.id === focus.id
                      );
                      if (!box) return null;
                      return (
                        <div
                          className="absolute rounded-md border border-dashed border-amber-300/90 bg-amber-400/5 transition-[border-color] duration-75"
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            width: `${box.w * 100}%`,
                            height: `${box.h * 100}%`,
                          }}
                        >
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-semibold text-slate-950 whitespace-nowrap shadow ${
                              box.y < 0.06 ? 'top-1' : '-top-5'
                            }`}
                          >
                            {activeDragTarget ? `Menggeser: ${box.label}` : `Geser ${box.label}`}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Move className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                  <span>
                    Praktis: klik &amp; geser langsung teks kaligrafi, terjemahan, atau teks tambahan di pratinjau ke arah mana saja.
                  </span>
                </span>
                {(Math.abs(project.arabicPositionX ?? 0) > 0.005 ||
                  Math.abs(project.subtitlePositionX ?? 0) > 0.005 ||
                  Math.abs(project.arabicPositionY - -0.06) > 0.01 ||
                  Math.abs(project.subtitlePositionY - 0.22) > 0.01 ||
                  (project.customTexts ?? []).some((t) => t.positionX !== undefined && Math.abs(t.positionX - 0.5) > 0.005)) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeProject({
                        ...project,
                        arabicPositionX: 0,
                        arabicPositionY: -0.06,
                        subtitlePositionX: 0,
                        subtitlePositionY: 0.22,
                        customTexts: (project.customTexts ?? []).map((t) => ({
                          ...t,
                          positionX: 0.5,
                        })),
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 hover:underline cursor-pointer shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Pusatkan Letak Teks
                  </button>
                )}
              </div>
            </div>

            {/* Flexible Duration & Voice-Synced Timeline */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-amber-200 font-medium">
                    {currentTime.toFixed(1)}s / {project.timeline.totalDuration.toFixed(1)}s
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-400">
                    {getPhaseLabel(currentTime, project)}
                  </span>
                </div>

                {/* Quick Duration Controls (>30s support) */}
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {[30, 45, 60, 90].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => applyDurationAndSync(sec, true)}
                      className={`rounded px-2 py-0.5 font-mono text-[11px] tabular-nums cursor-pointer transition-colors ${
                        project.timeline.totalDuration === sec
                          ? 'bg-amber-400 text-slate-950 font-semibold'
                          : 'bg-emerald-950/70 text-slate-300 hover:text-amber-200'
                      }`}
                    >
                      {sec}d
                    </button>
                  ))}
                  <input
                    type="number"
                    min={15}
                    max={180}
                    value={project.timeline.totalDuration}
                    onChange={(e) =>
                      applyDurationAndSync(Number(e.target.value) || 30, true)
                    }
                    aria-label="Durasi Video Detik"
                    className="w-14 rounded border border-emerald-900 bg-[#060B09] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-amber-200"
                  />
                  <button
                    type="button"
                    onClick={handleFitTimelineToQariAudio}
                    title="Sesuaikan total durasi video dengan panjang lantunan qari"
                    className="rounded border border-emerald-800/80 bg-emerald-950/60 px-2 py-0.5 text-[11px] text-emerald-200 hover:border-amber-400/50 cursor-pointer whitespace-nowrap"
                  >
                    Ikuti Audio ({recommendedAudioDuration}d)
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={project.timeline.totalDuration}
                step={0.05}
                value={currentTime}
                onChange={(e) => handleScrub(Number(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />

              {/* Qari Voice Amplitude Envelope Preview Strip */}
              {project.audioEnvelope && project.audioEnvelope.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Gelombang Suara Qari (Sinkron Kaligrafi &amp; Terjemahan)</span>
                    <span className="font-mono tabular-nums">
                      {project.followRecitationVoice ? 'Sinkron Selaras Aktif' : 'Tempo Manual'}
                    </span>
                  </div>
                  <div className="flex items-end gap-[2px] h-5 rounded bg-[#060B09] border border-emerald-950/70 px-1.5 py-1 overflow-hidden">
                    {Array.from({ length: 64 }, (_, idx) => {
                      const binTime = (idx / 64) * project.timeline.totalDuration;
                      const audioT = binTime - project.audioOffsetSec;
                      const binIdx = Math.floor(audioT * (project.audioEnvelopeHz ?? 10));
                      const amp =
                        audioT >= 0 && binIdx >= 0 && binIdx < project.audioEnvelope.length
                          ? project.audioEnvelope[binIdx]
                          : 0.05;
                      const passed = binTime <= currentTime;
                      return (
                        <div
                          key={idx}
                          className={`flex-1 rounded-sm ${
                            passed ? 'bg-amber-400/85' : 'bg-emerald-800/55'
                          }`}
                          style={{ height: `${Math.max(14, Math.round(amp * 100))}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dynamic Synchronized Phase Reference Strip */}
              <div className="grid grid-cols-5 gap-1 text-[10px] text-center font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => handleScrub(Math.min(1, project.timeline.introEnd * 0.5))}
                  className="rounded bg-emerald-950/70 py-1 text-slate-300 hover:text-amber-200 cursor-pointer truncate px-1"
                >
                  0–{project.timeline.introEnd} Pembukaan
                </button>
                <button
                  type="button"
                  onClick={() => handleScrub(project.timeline.writeStart + 0.5)}
                  className="rounded bg-emerald-950/70 py-1 text-slate-300 hover:text-amber-200 cursor-pointer truncate px-1"
                >
                  {project.timeline.writeStart}–{project.timeline.writeMid} Awal Selaras
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleScrub((project.timeline.writeMid + project.timeline.writeEnd) / 2)
                  }
                  className="rounded bg-emerald-950/70 py-1 text-slate-300 hover:text-amber-200 cursor-pointer truncate px-1"
                >
                  {project.timeline.writeMid}–{project.timeline.writeEnd} Lanjutan
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleScrub(
                      (project.timeline.writeEnd + project.timeline.fullDisplayEnd) / 2
                    )
                  }
                  className="rounded bg-emerald-950/70 py-1 text-slate-300 hover:text-amber-200 cursor-pointer truncate px-1"
                >
                  {project.timeline.writeEnd}–{project.timeline.fullDisplayEnd} Tampil Utuh
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleScrub(
                      (project.timeline.fullDisplayEnd + project.timeline.totalDuration) / 2
                    )
                  }
                  className="rounded bg-emerald-950/70 py-1 text-slate-300 hover:text-amber-200 cursor-pointer truncate px-1"
                >
                  {project.timeline.fullDisplayEnd}–{project.timeline.totalDuration} Penutup
                </button>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-950 pt-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/60 cursor-pointer whitespace-nowrap"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {isPlaying ? 'JEDA' : 'PREVIEW'}
                </button>
                <button
                  type="button"
                  onClick={handleRestartPreview}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900 bg-[#060B09] px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Ulangi
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRenderMp4}
                  disabled={rendering}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {rendering ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Film className="h-4 w-4" />
                  )}
                  {rendering ? 'MERENDER VIDEO...' : 'RENDER VIDEO'}
                </button>

                {renderedResult && (
                  <a
                    href={getVideoDownloadHref(
                      renderedResult.compressedFileUrl || renderedResult.fileUrl
                    )}
                    download={renderedResult.compressedFileName || renderedResult.fileName}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    {renderedResult.compressedFileUrl
                      ? 'DOWNLOAD VIDEO KOMPRES'
                      : renderedResult.fileName.endsWith('.webm')
                        ? 'DOWNLOAD VIDEO'
                        : 'DOWNLOAD MP4'}
                  </a>
                )}
              </div>
            </div>

            {/* Render Progress, Pre-Download Compression & Output Feedback */}
            {(rendering || renderStatus || renderError) && (
              <div className="rounded-lg border border-emerald-900/80 bg-[#060B09] p-4 space-y-3">
                {renderError ? (
                  <p className="text-xs text-rose-400">{renderError}</p>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200">
                        {renderStatus?.message || 'Memproses video...'}
                      </span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {renderStatus?.progress ?? 0}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-950">
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${renderStatus?.progress ?? 0}%` }}
                      />
                    </div>
                    {renderedResult && (
                      <div className="pt-2 space-y-3 border-t border-emerald-950/70">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-emerald-300 font-mono tabular-nums">
                            Render Selesai · Ukuran Asli:{' '}
                            {(renderedResult.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB
                            {renderedResult.compressedFileSizeBytes
                              ? ` → Hasil Kompres: ${(renderedResult.compressedFileSizeBytes / (1024 * 1024)).toFixed(1)} MB (Hemat ${Math.max(0, Math.round((1 - renderedResult.compressedFileSizeBytes / renderedResult.fileSizeBytes) * 100))}%)`
                              : ''}
                          </span>
                          <a
                            href={getVideoDownloadHref(renderedResult.fileUrl)}
                            download={renderedResult.fileName}
                            className="text-slate-300 hover:text-amber-200 underline whitespace-nowrap"
                          >
                            Unduh Kualitas Asli
                          </a>
                        </div>

                        {/* Pre-Download Compression Controls */}
                        <div className="rounded-lg border border-amber-500/30 bg-[#0A1310] p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-amber-200">
                                Kompres Kapasitas Video Sebelum Download
                              </p>
                              <p className="text-[11px] text-slate-400">
                                Perkecil ukuran berkas MP4 agar ringan dikirim via WhatsApp, Reels, atau TikTok.
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {(
                              [
                                {
                                  id: 'balanced',
                                  title: '1080p Hemat',
                                  desc: 'Resolusi penuh, ukuran sedang',
                                },
                                {
                                  id: 'compact_720',
                                  title: '720p Ringan',
                                  desc: 'Tajam untuk Reels & TikTok',
                                },
                                {
                                  id: 'whatsapp_480',
                                  title: '480p Super Kecil',
                                  desc: 'Kapasitas minimal untuk WA',
                                },
                              ] as Array<{ id: CompressionPresetId; title: string; desc: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setCompressPreset(opt.id)}
                                className={`rounded-lg border px-3 py-2 text-left cursor-pointer transition-colors ${
                                  compressPreset === opt.id
                                    ? 'border-amber-400/80 bg-amber-400/10'
                                    : 'border-emerald-950 bg-[#060B09] hover:border-emerald-800'
                                }`}
                              >
                                <p className="text-xs font-semibold text-slate-100">{opt.title}</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</p>
                              </button>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleCompressRenderedVideo()}
                              disabled={compressing}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                            >
                              {compressing ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Minimize2 className="h-3.5 w-3.5" />
                              )}
                              {compressing ? 'Mengompres Video...' : 'Kompres Video Sekarang'}
                            </button>

                            {renderedResult.compressedFileUrl && (
                              <a
                                href={getVideoDownloadHref(renderedResult.compressedFileUrl)}
                                download={
                                  renderedResult.compressedFileName || renderedResult.fileName
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download Video Kompres (
                                {(
                                  (renderedResult.compressedFileSizeBytes || 0) /
                                  (1024 * 1024)
                                ).toFixed(1)}{' '}
                                MB)
                              </a>
                            )}
                          </div>

                          {compressError && (
                            <p className="text-xs text-rose-400">{compressError}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Pencarian Template Background Hidup */}
      {showTemplateSearch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cari Template Background Hidup"
        >
          <div className="w-full max-w-4xl rounded-xl border border-emerald-900 bg-[#08110E] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="flex items-center justify-between gap-4 border-b border-emerald-950 px-6 py-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-slate-50">
                  Pencarian Template Background Hidup
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pilih latar bernuansa Islami dengan animasi halus yang tenang dan khusyuk.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplateSearch(false)}
                className="rounded-lg border border-emerald-900 p-2 text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-emerald-950 px-6 py-3.5 space-y-3 bg-[#060C0A]">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    value={templateQuery}
                    onChange={(e) => setTemplateQuery(e.target.value)}
                    placeholder="Cari template: lentera, awan senja, bintang, girih, sutra, air..."
                    autoFocus
                    className="w-full rounded-lg border border-emerald-900/90 bg-[#0A1411] pl-9 pr-4 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap">
                  {uploadingBg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>{uploadingBg ? 'Mengunggah...' : 'Ambil dari PC (Gambar / Video)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadCustomBackground(f, true);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {bgUploadError && (
                <p className="text-xs text-rose-400">{bgUploadError}</p>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Semua Template' },
                    { id: 'masjid', label: 'Masjid' },
                    { id: 'alam', label: 'Langit & Alam' },
                    { id: 'geometri', label: 'Geometri Islami' },
                    { id: 'cahaya', label: 'Cahaya & Minimalis' },
                  ] as Array<{ id: TemplateCategoryId; label: string }>
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTemplateCategory(cat.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      templateCategory === cat.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-emerald-950/60 text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLivingTemplates.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-slate-400">
                  Tidak ada template yang cocok dengan kata kunci &ldquo;{templateQuery}&rdquo;.
                </div>
              ) : (
                filteredLivingTemplates.map((tpl) => {
                  const baseTheme =
                    BACKGROUND_THEMES.find((b) => b.id === tpl.baseThemeId) ??
                    BACKGROUND_THEMES[0];
                  const active = project.livingTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyLivingTemplate(tpl)}
                      className={`group rounded-xl border text-left overflow-hidden transition-all cursor-pointer ${
                        active
                          ? 'border-amber-400 ring-1 ring-amber-400/60 bg-amber-400/5'
                          : 'border-emerald-950 bg-[#060B09] hover:border-emerald-700'
                      }`}
                    >
                      <div className="relative h-32 w-full overflow-hidden bg-emerald-950">
                        <img
                          src={baseTheme.imageUrl}
                          alt={tpl.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                        <div className="absolute bottom-2.5 left-3 right-3">
                          <p className="text-xs font-semibold text-amber-200 truncate">
                            {tpl.name}
                          </p>
                          <p className="text-[11px] text-slate-300 truncate mt-0.5">
                            {tpl.motionStyle.replace('_', ' ')}
                          </p>
                        </div>
                      </div>
                      <div className="p-3 space-y-1">
                        <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                          {tpl.description}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {tpl.tags.slice(0, 4).join(' · ')}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function toArabicDigits(num: number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num)
    .split('')
    .map((d) => map[Number(d)] ?? d)
    .join('');
}

function getPhaseLabel(t: number, project: VideoProjectConfig): string {
  const tl = project.timeline;
  if (t < tl.introEnd) return 'Pembukaan & Nama Surah';
  if (t < tl.writeMid) return 'Kaligrafi, Qari & Terjemah Selaras (Awal)';
  if (t < tl.writeEnd) return 'Kaligrafi, Qari & Terjemah Selaras (Lanjutan)';
  if (t < tl.fullDisplayEnd) return 'Kaligrafi & Terjemah Tampil Utuh';
  return 'Penutup & Referensi Ayat';
}
