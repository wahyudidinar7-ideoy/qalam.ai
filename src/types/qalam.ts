export type KhatStyleId =
  | 'naskhi'
  | 'tsuluts'
  | 'diwani'
  | 'kufi'
  | 'farisi'
  | 'riqah';

export type InkColorId = 'gold' | 'white' | 'soft_gold' | 'emerald_gold';

export type BackgroundThemeId =
  | 'masjid'
  | 'senja'
  | 'hitam_elegan'
  | 'ornamen_islami'
  | 'gradasi_emas';

export type LivingMotionStyleId =
  | 'lantern_glow'
  | 'drifting_clouds'
  | 'rotating_girih'
  | 'silk_aurora'
  | 'starlight_twinkle'
  | 'dawn_rays'
  | 'water_ripple';

export type TemplateCategoryId =
  | 'all'
  | 'masjid'
  | 'alam'
  | 'geometri'
  | 'cahaya';

export interface LivingBackgroundTemplate {
  id: string;
  name: string;
  category: Exclude<TemplateCategoryId, 'all'>;
  description: string;
  baseThemeId: BackgroundThemeId;
  motionStyle: LivingMotionStyleId;
  tags: string[];
  tintOverlay: string;
}

export type AspectRatioId = '9:16' | '1:1' | '16:9';

export type TextPositionId = 'top' | 'center' | 'bottom';

export interface SurahSummary {
  nomor: number;
  nama: string;
  namaLatin: string;
  jumlahAyat: number;
  tempatTurun: string;
  arti: string;
  deskripsi?: string;
}

export interface AyatItem {
  nomorAyat: number;
  globalNumber?: number;
  juz?: number;
  teksArab: string;
  teksLatin: string;
  teksIndonesia: string;
  audio: Record<string, string>;
}

export interface JuzAyahRef {
  surahNomor: number;
  surahNamaLatin: string;
  surahNamaArab: string;
  nomorAyat: number;
  teksArab: string;
}

export interface QariInfo {
  id: string;
  name: string;
  riwayat: string;
  style: string;
  source: 'equran' | 'alquran_cloud' | 'custom';
  key: string;
}

export interface SubtitlePhrase {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
}

export interface CustomTextOverlay {
  id: string;
  text: string;
  fontStyle: 'sans' | 'serif' | 'arabic';
  fontSize: number; // 0.7 - 1.8
  color: string;
  positionX?: number; // 0.06 - 0.94 relative width (default 0.5)
  positionY: number; // 0.06 - 0.94 relative height
  align: 'left' | 'center' | 'right';
  timingMode: 'always' | 'during_ayat' | 'intro_outro';
}

export interface CanvasTextHitBox {
  kind: 'custom' | 'arabic' | 'subtitle';
  id?: string;
  label: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
}

export interface TimelinePhaseConfig {
  introEnd: number;      // default 3
  writeStart: number;    // default 3
  writeMid: number;      // default 8
  writeEnd: number;      // default 16 (scales dynamically with duration/audio)
  subtitleStart: number; // default 15
  subtitleEnd: number;   // default 23
  fullDisplayEnd: number;// default 27
  totalDuration: number; // flexible: 15..180 sec (default 30)
}

export interface VideoProjectConfig {
  id: string;
  title: string;
  mode: 'quran' | 'manual';
  juzFilter: number | null;
  surahNomor: number;
  surahNamaLatin: string;
  surahNamaArab: string;
  ayatStart: number;
  ayatEnd: number;
  arabicText: string;
  indonesianTranslation: string;
  // Calligraphy settings
  khatStyle: KhatStyleId;
  inkColor: InkColorId;
  arabicFontSize: number; // scale multiplier 0.7 - 1.4
  arabicPositionX?: number; // -0.35 to +0.35 relative horizontal offset
  arabicPositionY: number; // -0.32 to +0.32 relative vertical offset
  showOrnament: boolean;
  writingSpeed: number; // 0.7 - 1.5
  followRecitationVoice: boolean; // synchronize pen motion & pace with Qari voice energy
  // Audio settings
  qariId: string;
  qariName: string;
  audioUrls: string[];
  customAudioUrl: string | null;
  customAudioName: string | null;
  reciterVolume: number; // 0 - 1
  ambientEnabled: boolean;
  ambientVolume: number; // 0 - 0.5
  audioOffsetSec: number; // start cue inside timeline (default 3)
  detectedAudioDuration: number;
  audioEnvelope: number[]; // normalized RMS energy values [0..1]
  audioEnvelopeHz?: number; // sample rate of audioEnvelope (20Hz default, 10Hz legacy)
  audioSegmentDurations?: number[]; // per-ayat decoded audio durations (sec)
  ayatSegments?: Array<{
    nomorAyat: number;
    arabicText: string;
    indonesianText: string;
  }>;
  // Visual & Living Background settings
  aspectRatio: AspectRatioId;
  backgroundTheme: BackgroundThemeId;
  customBackgroundUrl?: string | null;
  customBackgroundName?: string | null;
  customBackgroundType?: 'image' | 'video' | null;
  livingTemplateId: string;
  livingMotionEnabled: boolean;
  livingMotionStyle: LivingMotionStyleId;
  livingMotionIntensity: number; // 0.3 - 1.0
  particlesEnabled: boolean;
  goldDustEnabled: boolean;
  watermarkText: string;
  customTexts?: CustomTextOverlay[];
  // Subtitle settings
  subtitleFontSize: number; // 0.75 - 1.35
  subtitleColor: string;
  subtitleActiveColor: string;
  subtitlePositionX?: number; // -0.35 to +0.35 relative horizontal offset
  subtitlePositionY: number; // -0.35 to +0.35 relative vertical offset
  subtitlePhrases: SubtitlePhrase[];
  // Timeline
  timeline: TimelinePhaseConfig;
  aiNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type CompressionPresetId = 'balanced' | 'compact_720' | 'whatsapp_480';

export interface RenderedVideo {
  id: string;
  projectId: string;
  title: string;
  surahRef: string;
  khatStyle: KhatStyleId;
  qariName: string;
  aspectRatio: AspectRatioId;
  durationSec: number;
  fileName: string;
  fileUrl: string;
  fileSizeBytes: number;
  compressedFileName?: string;
  compressedFileUrl?: string;
  compressedFileSizeBytes?: number;
  compressedPreset?: CompressionPresetId;
  isClientRendered?: boolean;
  mimeType?: string;
  createdAt: string;
}

export interface RenderJobStatus {
  jobId: string;
  status: 'uploading' | 'encoding' | 'completed' | 'failed';
  progress: number;
  message: string;
  video?: RenderedVideo;
  error?: string;
}
