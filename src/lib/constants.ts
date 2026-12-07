import type {
  AspectRatioId,
  BackgroundThemeId,
  InkColorId,
  KhatStyleId,
  LivingBackgroundTemplate,
  QariInfo,
  SubtitlePhrase,
  TimelinePhaseConfig,
  VideoProjectConfig,
} from '../types/qalam';

export function getVideoDownloadHref(url: string): string {
  if (!url) return '#';
  return url.startsWith('blob:') || url.startsWith('data:') ? url : `${url}?download=1`;
}

export const KHAT_STYLES: Array<{
  id: KhatStyleId;
  name: string;
  arabicLabel: string;
  fontFamily: string;
  description: string;
  lineHeightMultiplier: number;
}> = [
  {
    id: 'naskhi',
    name: 'Khat Naskhi',
    arabicLabel: 'خط النسخ',
    fontFamily: '"Amiri", serif',
    description: "Jelas, seimbang, dan paling mudah dibaca untuk mushaf Al-Qur'an.",
    lineHeightMultiplier: 1.85,
  },
  {
    id: 'tsuluts',
    name: 'Khat Tsuluts',
    arabicLabel: 'خط الثلث',
    fontFamily: '"Scheherazade New", serif',
    description: 'Megah dan agung dengan lengkungan vertikal yang anggun.',
    lineHeightMultiplier: 1.95,
  },
  {
    id: 'diwani',
    name: 'Khat Diwani',
    arabicLabel: 'خط الديواني',
    fontFamily: '"Mirza", serif',
    description: 'Mengalir lembut dan artistik dengan ritme kurva klasik.',
    lineHeightMultiplier: 1.85,
  },
  {
    id: 'kufi',
    name: 'Khat Kufi',
    arabicLabel: 'الخط الكوفي',
    fontFamily: '"Reem Kufi", sans-serif',
    description: 'Geometris tegas dan modern bernuansa arsitektural Islam.',
    lineHeightMultiplier: 1.8,
  },
  {
    id: 'farisi',
    name: 'Khat Farisi',
    arabicLabel: 'خط نستعليق',
    fontFamily: '"Gulzar", serif',
    description: 'Gaya Nastaliq miring yang puitis dan elegan.',
    lineHeightMultiplier: 2.05,
  },
  {
    id: 'riqah',
    name: "Khat Riq'ah",
    arabicLabel: 'خط الرقعة',
    fontFamily: '"Aref Ruqaa", serif',
    description: 'Ringkas, dinamis, dan berkarakter goresan pena cepat.',
    lineHeightMultiplier: 1.85,
  },
];

export const INK_COLORS: Array<{
  id: InkColorId;
  name: string;
  stops: [string, string, string];
  strokeColor: string;
  glowColor: string;
}> = [
  {
    id: 'gold',
    name: 'Tinta Emas Murni',
    stops: ['#FFF1B8', '#D4AF37', '#9F791B'],
    strokeColor: '#FFE999',
    glowColor: 'rgba(212, 175, 55, 0.85)',
  },
  {
    id: 'white',
    name: 'Putih Mutiara',
    stops: ['#FFFFFF', '#E2E8F0', '#CBD5E1'],
    strokeColor: '#FFFFFF',
    glowColor: 'rgba(255, 255, 255, 0.8)',
  },
  {
    id: 'soft_gold',
    name: 'Emas Champagne',
    stops: ['#FEF9E7', '#E6C775', '#B9973E'],
    strokeColor: '#FFF5CC',
    glowColor: 'rgba(230, 199, 117, 0.8)',
  },
  {
    id: 'emerald_gold',
    name: 'Zamrud & Emas',
    stops: ['#D1FAE5', '#6EE7B7', '#D4AF37'],
    strokeColor: '#A7F3D0',
    glowColor: 'rgba(52, 211, 153, 0.75)',
  },
];

export const BACKGROUND_THEMES: Array<{
  id: BackgroundThemeId;
  name: string;
  subtitle: string;
  imageUrl: string;
  overlayGradient: string;
}> = [
  {
    id: 'masjid',
    name: 'Masjid Agung',
    subtitle: 'Siluet lengkung masjid & lentera temaram',
    imageUrl: '/src/assets/images/bg_masjid_1796647927461.jpg',
    overlayGradient: 'rgba(4, 12, 9, 0.42)',
  },
  {
    id: 'senja',
    name: 'Langit Senja',
    subtitle: 'Cakrawala senja zamrud ke emas hangat',
    imageUrl: '/src/assets/images/bg_senja_1796647927788.jpg',
    overlayGradient: 'rgba(6, 10, 14, 0.45)',
  },
  {
    id: 'hitam_elegan',
    name: 'Hitam Elegan',
    subtitle: 'Obsidian matte dengan bingkai arabesque',
    imageUrl: '/src/assets/images/bg_hitam_elegan_1796647927681.jpg',
    overlayGradient: 'rgba(4, 6, 6, 0.32)',
  },
  {
    id: 'ornamen_islami',
    name: 'Ornamen Islami',
    subtitle: 'Ukiran geometris girih zamrud & emas',
    imageUrl: '/src/assets/images/bg_ornamen_islami_1796647928261.jpg',
    overlayGradient: 'rgba(5, 22, 16, 0.56)',
  },
  {
    id: 'gradasi_emas',
    name: 'Gradasi Emas',
    subtitle: 'Aura cahaya emas lembut & bokeh',
    imageUrl: '/src/assets/images/bg_gradasi_emas_1796647928091.jpg',
    overlayGradient: 'rgba(4, 10, 8, 0.36)',
  },
];

export const LIVING_BACKGROUND_TEMPLATES: LivingBackgroundTemplate[] = [
  {
    id: 'tpl_lentera_masjid',
    name: 'Lentera Masjid Berpijar',
    category: 'masjid',
    description: 'Cahaya lentera masjid berdenyut lembut dengan partikel hangat.',
    baseThemeId: 'masjid',
    motionStyle: 'lantern_glow',
    tags: ['masjid', 'lentera', 'malam', 'hangat', 'tahajud', 'khusyuk'],
    tintOverlay: 'rgba(4, 14, 10, 0.38)',
  },
  {
    id: 'tpl_cahaya_mihrab',
    name: 'Sinar Fajar Mihrab',
    category: 'masjid',
    description: 'Berkas sinar fajar diagonal menyapu lembut lengkung masjid.',
    baseThemeId: 'masjid',
    motionStyle: 'dawn_rays',
    tags: ['masjid', 'fajar', 'subuh', 'sinar', 'mihrab', 'cahaya'],
    tintOverlay: 'rgba(6, 16, 12, 0.35)',
  },
  {
    id: 'tpl_awan_senja',
    name: 'Awan Senja Mengalir',
    category: 'alam',
    description: 'Lapisan kabut & awan senja bergerak perlahan di cakrawala.',
    baseThemeId: 'senja',
    motionStyle: 'drifting_clouds',
    tags: ['senja', 'awan', 'langit', 'maghrib', 'alam', 'gurun'],
    tintOverlay: 'rgba(6, 10, 15, 0.42)',
  },
  {
    id: 'tpl_bintang_madinah',
    name: 'Langit Malam Berbintang',
    category: 'alam',
    description: 'Kerlip bintang tenang di langit malam bergradient zamrud.',
    baseThemeId: 'senja',
    motionStyle: 'starlight_twinkle',
    tags: ['bintang', 'malam', 'langit', 'madinah', 'tenang', 'doa'],
    tintOverlay: 'rgba(4, 8, 18, 0.54)',
  },
  {
    id: 'tpl_riak_zamzam',
    name: 'Riak Air Tenang',
    category: 'alam',
    description: 'Gelombang riak air zamrud-emas mengembang dengan damai.',
    baseThemeId: 'gradasi_emas',
    motionStyle: 'water_ripple',
    tags: ['air', 'riak', 'zamzam', 'tenang', 'alam', 'sejuk'],
    tintOverlay: 'rgba(4, 18, 14, 0.45)',
  },
  {
    id: 'tpl_girih_berputar',
    name: 'Mandala Girih Berputar',
    category: 'geometri',
    description: 'Ornamen bintang delapan Islami berotasi sangat pelan di latar.',
    baseThemeId: 'ornamen_islami',
    motionStyle: 'rotating_girih',
    tags: ['girih', 'geometri', 'mandala', 'ornamen', 'islami', 'emas'],
    tintOverlay: 'rgba(5, 22, 16, 0.52)',
  },
  {
    id: 'tpl_arabesque_obsidian',
    name: 'Obsidian Bintang Malam',
    category: 'geometri',
    description: 'Latar hitam mewah dengan kerlip partikel halus & bingkai emas.',
    baseThemeId: 'hitam_elegan',
    motionStyle: 'starlight_twinkle',
    tags: ['hitam', 'elegan', 'obsidian', 'arabesque', 'klasik', 'mewah'],
    tintOverlay: 'rgba(3, 5, 5, 0.34)',
  },
  {
    id: 'tpl_sutra_zamrud',
    name: 'Sutra Zamrud Mengalun',
    category: 'cahaya',
    description: 'Pita cahaya sutra zamrud dan emas mengalir lembut bak aurora.',
    baseThemeId: 'gradasi_emas',
    motionStyle: 'silk_aurora',
    tags: ['sutra', 'aurora', 'zamrud', 'gelombang', 'lembut', 'emas'],
    tintOverlay: 'rgba(4, 12, 10, 0.36)',
  },
  {
    id: 'tpl_aura_emas',
    name: 'Aura Cahaya Emas',
    category: 'cahaya',
    description: 'Pendar cahaya emas berdenyut tenang mengikuti ketenangan ayat.',
    baseThemeId: 'gradasi_emas',
    motionStyle: 'lantern_glow',
    tags: ['emas', 'aura', 'cahaya', 'gradasi', 'bokeh', 'minimalis'],
    tintOverlay: 'rgba(4, 10, 8, 0.32)',
  },
  {
    id: 'tpl_kabut_subuh',
    name: 'Kabut Subuh Damai',
    category: 'alam',
    description: 'Kabut tipis fajar melintas lembut di atas latar gelap zamrud.',
    baseThemeId: 'ornamen_islami',
    motionStyle: 'drifting_clouds',
    tags: ['kabut', 'subuh', 'fajar', 'damai', 'hijau', 'alam'],
    tintOverlay: 'rgba(5, 18, 14, 0.54)',
  },
  {
    id: 'tpl_berkas_ilahi',
    name: 'Berkas Cahaya Klasik',
    category: 'cahaya',
    description: 'Sinar lembut menembus gelap obsidian dengan kilau emas tipis.',
    baseThemeId: 'hitam_elegan',
    motionStyle: 'dawn_rays',
    tags: ['sinar', 'hitam', 'minimalis', 'klasik', 'tajwid', 'cahaya'],
    tintOverlay: 'rgba(4, 6, 6, 0.36)',
  },
  {
    id: 'tpl_orbit_kaligrafi',
    name: 'Orbit Geometri Emas',
    category: 'geometri',
    description: 'Cincin geometri Islami bergerak halus mengiringi tulisan khat.',
    baseThemeId: 'hitam_elegan',
    motionStyle: 'rotating_girih',
    tags: ['orbit', 'geometri', 'cincin', 'hitam', 'emas', 'modern'],
    tintOverlay: 'rgba(4, 7, 7, 0.4)',
  },
];

export const ASPECT_RATIOS: Array<{
  id: AspectRatioId;
  label: string;
  platform: string;
  width: number;
  height: number;
}> = [
  {
    id: '9:16',
    label: '9:16 Vertikal',
    platform: 'TikTok · Reels · Shorts',
    width: 1080,
    height: 1920,
  },
  {
    id: '1:1',
    label: '1:1 Persegi',
    platform: 'Instagram Feed · Facebook',
    width: 1080,
    height: 1080,
  },
  {
    id: '16:9',
    label: '16:9 Horizontal',
    platform: 'YouTube · Layar Lebar',
    width: 1920,
    height: 1080,
  },
];

export const VERIFIED_QARIS: QariInfo[] = [
  {
    id: '05',
    key: '05',
    name: 'Syekh Misyari Rasyid Al-Afasi',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal',
    source: 'equran',
  },
  {
    id: '03',
    key: '03',
    name: 'Syekh Abdurrahman As-Sudais',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal Masjidil Haram',
    source: 'equran',
  },
  {
    id: '06',
    key: '06',
    name: 'Syekh Yasser Al-Dosari',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal Khusyuk',
    source: 'equran',
  },
  {
    id: '01',
    key: '01',
    name: 'Syekh Abdullah Al-Juhany',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal',
    source: 'equran',
  },
  {
    id: '02',
    key: '02',
    name: 'Syekh Abdul Muhsin Al-Qasim',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal Masjid Nabawi',
    source: 'equran',
  },
  {
    id: '04',
    key: '04',
    name: 'Syekh Ibrahim Al-Dossari',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal Klasik',
    source: 'equran',
  },
  {
    id: 'husary',
    key: 'husary',
    name: 'Syekh Mahmud Khalil Al-Husary',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Tartil Tajwid Presisi',
    source: 'alquran_cloud',
  },
  {
    id: 'abdulbasit_murattal',
    key: 'abdulbasit_murattal',
    name: "Syekh Abdul Basit 'Abdus Samad",
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal',
    source: 'alquran_cloud',
  },
  {
    id: 'minshawi',
    key: 'minshawi',
    name: 'Syekh Muhammad Siddiq Al-Minshawi',
    riwayat: "Hafs 'an 'Ashim",
    style: 'Murattal Syahdu',
    source: 'alquran_cloud',
  },
];

export const DEFAULT_TIMELINE: TimelinePhaseConfig = {
  introEnd: 3,
  writeStart: 3,
  writeMid: 9,
  writeEnd: 15,
  subtitleStart: 3,
  subtitleEnd: 15,
  fullDisplayEnd: 26.5,
  totalDuration: 30,
};

export function sampleVoiceEnvelopeAt(
  envelope: number[],
  envelopeHz: number,
  audioTimeSec: number
): number {
  if (!envelope || envelope.length === 0 || audioTimeSec < 0) return 0.32;
  const hz = envelopeHz > 0 ? envelopeHz : 10;
  const idxFloat = audioTimeSec * hz;
  const i0 = Math.floor(idxFloat);
  if (i0 >= envelope.length - 1) return envelope[envelope.length - 1] ?? 0.2;
  const i1 = i0 + 1;
  const frac = idxFloat - i0;
  return envelope[i0] * (1 - frac) + envelope[i1] * frac;
}

/**
 * Integrates Qari vocal RMS energy over [startSec, endSec] so weighted items
 * (both Arabic calligraphy words and Indonesian translation phrases) advance
 * in unison along the exact same voice curve.
 */
export function buildVoiceWeightedIntervals(
  weights: number[],
  startSec: number,
  endSec: number,
  audioOffsetSec: number,
  envelope: number[],
  envelopeHz = 20
): Array<{ startSec: number; endSec: number }> {
  if (weights.length === 0) return [];
  const span = Math.max(0.5, endSec - startSec);
  const totalWeight = weights.reduce((s, w) => s + Math.max(0.05, w), 0) || 1;

  if (!envelope || envelope.length < 4) {
    let acc = 0;
    return weights.map((w) => {
      const normW = Math.max(0.05, w) / totalWeight;
      const s = startSec + acc * span;
      acc += normW;
      const e = startSec + acc * span;
      return { startSec: s, endSec: e };
    });
  }

  const steps = Math.max(48, Math.round(span * 24));
  const cum: number[] = [0];
  let totalEnergy = 0;
  for (let s = 1; s <= steps; s++) {
    const t = startSec + (s / steps) * span;
    const energy = sampleVoiceEnvelopeAt(envelope, envelopeHz, t - audioOffsetSec);
    // Gentle floor keeps pen & phrases moving smoothly through breath pauses
    const velocity = 0.22 + Math.pow(energy, 0.85) * 1.35;
    totalEnergy += velocity;
    cum.push(totalEnergy);
  }

  const timeAtFraction = (frac: number): number => {
    const clamped = Math.max(0, Math.min(1, frac));
    const target = clamped * totalEnergy;
    for (let s = 1; s < cum.length; s++) {
      if (cum[s] >= target) {
        const prev = cum[s - 1];
        const seg = Math.max(0.0001, cum[s] - prev);
        const sub = (target - prev) / seg;
        const bin = (s - 1 + sub) / steps;
        return startSec + bin * span;
      }
    }
    return endSec;
  };

  const results: Array<{ startSec: number; endSec: number }> = [];
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    const f0 = acc / totalWeight;
    acc += Math.max(0.05, weights[i]);
    const f1 = i === weights.length - 1 ? 1 : acc / totalWeight;
    results.push({
      startSec: timeAtFraction(f0),
      endSec: timeAtFraction(f1),
    });
  }
  return results;
}

function splitNaturalIndonesianChunks(text: string): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  // Prefer natural sentence/comma clauses first so phrasing matches recitation pauses
  const rawClauses = clean
    .split(/(?<=[.,;!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const clause of rawClauses) {
    const words = clause.split(' ');
    if (words.length <= 7) {
      chunks.push(clause);
    } else {
      const subCount = Math.ceil(words.length / 5);
      const step = Math.ceil(words.length / subCount);
      for (let i = 0; i < words.length; i += step) {
        chunks.push(words.slice(i, i + step).join(' '));
      }
    }
  }
  return chunks.length > 0 ? chunks : [clean];
}

export function splitTranslationIntoPhrases(
  translation: string,
  startSec = 3,
  endSec = 15
): SubtitlePhrase[] {
  const chunks = splitNaturalIndonesianChunks(translation);
  if (chunks.length === 0) return [];
  const totalSpan = Math.max(2, endSec - startSec);
  const totalChars = chunks.reduce((acc, c) => acc + Math.max(4, c.length), 0) || 1;
  let cursor = startSec;
  return chunks.map((text, idx) => {
    const share = (Math.max(4, text.length) / totalChars) * totalSpan;
    const pStart = Number(cursor.toFixed(2));
    const pEnd =
      idx === chunks.length - 1
        ? Number(endSec.toFixed(2))
        : Number((cursor + share).toFixed(2));
    cursor += share;
    return {
      id: `phrase_${idx + 1}`,
      text,
      startSec: pStart,
      endSec: pEnd,
    };
  });
}

export function syncTranslationPhrasesWithVoice(params: {
  translation: string;
  startSec: number;
  endSec: number;
  audioOffsetSec: number;
  audioEnvelope: number[];
  audioEnvelopeHz?: number;
  ayatSegments?: Array<{ nomorAyat: number; arabicText: string; indonesianText: string }>;
  audioSegmentDurations?: number[];
}): SubtitlePhrase[] {
  const {
    translation,
    startSec,
    endSec,
    audioOffsetSec,
    audioEnvelope,
    audioEnvelopeHz = 20,
    ayatSegments,
    audioSegmentDurations,
  } = params;

  const span = Math.max(1.5, endSec - startSec);

  // If multi-ayat audio durations match ayat segments, lock each ayat's phrases strictly inside its own Qari window
  if (
    ayatSegments &&
    ayatSegments.length > 1 &&
    audioSegmentDurations &&
    audioSegmentDurations.length === ayatSegments.length
  ) {
    const totalSegDur = audioSegmentDurations.reduce((a, b) => a + b, 0) || 1;
    const phrases: SubtitlePhrase[] = [];
    let cursor = startSec;
    let phraseCounter = 1;

    for (let i = 0; i < ayatSegments.length; i++) {
      const segDur = (audioSegmentDurations[i] / totalSegDur) * span;
      const segStart = cursor;
      const segEnd = i === ayatSegments.length - 1 ? endSec : cursor + segDur;
      cursor = segEnd;

      const chunks = splitNaturalIndonesianChunks(ayatSegments[i].indonesianText);
      const weights = chunks.map((c) => Math.max(4, c.length));
      const intervals = buildVoiceWeightedIntervals(
        weights,
        segStart,
        segEnd,
        audioOffsetSec,
        audioEnvelope,
        audioEnvelopeHz
      );

      chunks.forEach((text, j) => {
        phrases.push({
          id: `phrase_${phraseCounter++}`,
          text,
          startSec: Number(intervals[j].startSec.toFixed(2)),
          endSec: Number(intervals[j].endSec.toFixed(2)),
        });
      });
    }
    if (phrases.length > 0) return phrases;
  }

  const chunks = splitNaturalIndonesianChunks(translation);
  if (chunks.length === 0) return [];
  const weights = chunks.map((c) => Math.max(4, c.length));
  const intervals = buildVoiceWeightedIntervals(
    weights,
    startSec,
    endSec,
    audioOffsetSec,
    audioEnvelope,
    audioEnvelopeHz
  );
  return chunks.map((text, idx) => ({
    id: `phrase_${idx + 1}`,
    text,
    startSec: Number(intervals[idx].startSec.toFixed(2)),
    endSec: Number(intervals[idx].endSec.toFixed(2)),
  }));
}

/**
 * Dynamically scales timeline phases for ANY total duration (15s .. 180s)
 * and locks Calligraphy Writing, Qari Recitation, and Indonesian Subtitles
 * into one unified, harmonious window so nothing overtakes the other.
 */
export function buildFlexibleTimeline(
  totalDuration: number,
  audioDurationSec?: number,
  audioOffsetSec = 3
): TimelinePhaseConfig {
  const total = Math.max(15, Math.min(180, Math.round(totalDuration)));
  const closingSpan = Math.min(3.5, Math.max(2.0, Number((total * 0.1).toFixed(1))));
  const fullDisplayEnd = Number((total - closingSpan).toFixed(1));

  let introEnd: number;
  let writeStart: number;
  let writeEnd: number;
  let subtitleStart: number;
  let subtitleEnd: number;

  if (audioDurationSec && audioDurationSec > 1.5) {
    const recStart = Math.max(
      1.0,
      Math.min(fullDisplayEnd - 5, Number(audioOffsetSec.toFixed(1)))
    );
    introEnd = recStart;
    writeStart = recStart;
    subtitleStart = recStart;

    const recEnd = Number(
      Math.min(fullDisplayEnd - 0.6, Math.max(recStart + 3.0, recStart + audioDurationSec)).toFixed(1)
    );
    writeEnd = recEnd;
    subtitleEnd = recEnd;
  } else {
    introEnd = Math.min(3.0, Math.max(1.5, Number((total * 0.1).toFixed(1))));
    writeStart = introEnd;
    subtitleStart = introEnd;
    const activeEnd = Number(Math.max(writeStart + 4, fullDisplayEnd - 3.0).toFixed(1));
    writeEnd = activeEnd;
    subtitleEnd = activeEnd;
  }

  const writeMid = Number(((writeStart + writeEnd) * 0.5).toFixed(1));

  return {
    introEnd,
    writeStart,
    writeMid,
    writeEnd,
    subtitleStart,
    subtitleEnd,
    fullDisplayEnd,
    totalDuration: total,
  };
}

export function createInitialProject(): VideoProjectConfig {
  const now = new Date().toISOString();
  const defaultArabic =
    'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ ۝١ اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَ ۝٢';
  const defaultTranslation =
    'Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang. Segala puji bagi Allah, Tuhan semesta alam.';
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `proj_${Date.now()}`,
    title: 'Al-Fatihah Ayat 1–2',
    mode: 'quran',
    juzFilter: 1,
    surahNomor: 1,
    surahNamaLatin: 'Al-Fatihah',
    surahNamaArab: 'الفاتحة',
    ayatStart: 1,
    ayatEnd: 2,
    arabicText: defaultArabic,
    indonesianTranslation: defaultTranslation,
    khatStyle: 'naskhi',
    inkColor: 'gold',
    arabicFontSize: 1.0,
    arabicPositionX: 0,
    arabicPositionY: -0.06,
    showOrnament: true,
    writingSpeed: 1.0,
    followRecitationVoice: true,
    qariId: '05',
    qariName: 'Syekh Misyari Rasyid Al-Afasi',
    audioUrls: [
      'https://cdn.equran.id/audio-partial/Misyari-Rasyid-Al-Afasi/001001.mp3',
      'https://cdn.equran.id/audio-partial/Misyari-Rasyid-Al-Afasi/001002.mp3',
    ],
    customAudioUrl: null,
    customAudioName: null,
    reciterVolume: 1.0,
    ambientEnabled: false,
    ambientVolume: 0.14,
    audioOffsetSec: 3,
    detectedAudioDuration: 12,
    audioEnvelope: [],
    audioEnvelopeHz: 20,
    audioSegmentDurations: [],
    ayatSegments: [
      {
        nomorAyat: 1,
        arabicText: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ ۝١',
        indonesianText: 'Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.',
      },
      {
        nomorAyat: 2,
        arabicText: 'اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَ ۝٢',
        indonesianText: 'Segala puji bagi Allah, Tuhan semesta alam.',
      },
    ],
    aspectRatio: '9:16',
    backgroundTheme: 'masjid',
    customBackgroundUrl: null,
    customBackgroundName: null,
    customBackgroundType: null,
    livingTemplateId: 'tpl_lentera_masjid',
    livingMotionEnabled: true,
    livingMotionStyle: 'lantern_glow',
    livingMotionIntensity: 0.75,
    particlesEnabled: true,
    goldDustEnabled: true,
    watermarkText: '',
    customTexts: [],
    subtitleFontSize: 1.0,
    subtitleColor: '#F1F5F9',
    subtitleActiveColor: '#F6D365',
    subtitlePositionX: 0,
    subtitlePositionY: 0.22,
    subtitlePhrases: splitTranslationIntoPhrases(defaultTranslation, 3, 15),
    timeline: { ...DEFAULT_TIMELINE },
    createdAt: now,
    updatedAt: now,
  };
}
