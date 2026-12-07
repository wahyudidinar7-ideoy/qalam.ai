import 'dotenv/config';
import express, { type Express } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import { GoogleGenAI, Type } from '@google/genai';

export interface ServerCapabilities {
  serverless: boolean;
  ffmpegAvailable: boolean;
  geminiConfigured: boolean;
}

function detectFfmpegAvailable(): boolean {
  try {
    const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 3000 });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function createApiApp(): { app: Express; capabilities: ServerCapabilities } {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
  );
  const ffmpegAvailable = !isServerless && detectFfmpegAvailable();

  const ROOT_DIR = process.cwd();
  const DATA_DIR = isServerless
    ? path.resolve(os.tmpdir(), 'qalam_ai_data')
    : path.resolve(ROOT_DIR, 'data');
  const CACHE_DIR = path.resolve(DATA_DIR, 'cache');
  const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
  const RENDER_TMP_DIR = path.resolve(DATA_DIR, 'render_tmp');
  const RENDERED_DIR = path.resolve(DATA_DIR, 'rendered');
  const DB_PATH = path.resolve(DATA_DIR, 'qalam_db.json');

  for (const dir of [DATA_DIR, CACHE_DIR, UPLOADS_DIR, RENDER_TMP_DIR, RENDERED_DIR]) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignore directory init errors in restricted runtimes; handlers guard per-use
    }
  }

  interface DbSchema {
    projects: any[];
    videos: any[];
  }

  function readDb(): DbSchema {
    try {
      if (!fs.existsSync(DB_PATH)) {
        const initial: DbSchema = { projects: [], videos: [] };
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
        return initial;
      }
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      };
    } catch {
      return { projects: [], videos: [] };
    }
  }

  function writeDb(db: DbSchema): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpPath = `${DB_PATH}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2));
      fs.renameSync(tmpPath, DB_PATH);
    } catch {
      // Ignore write failures on stateless/read-only runtimes; client persists in localStorage
    }
  }

  function safeResolveInside(baseDir: string, unsafeName: string): string | null {
    const cleanName = path.basename(unsafeName);
    const resolved = path.resolve(baseDir, cleanName);
    if (!resolved.startsWith(baseDir + path.sep)) {
      return null;
    }
    return resolved;
  }

  const ALLOWED_AUDIO_HOSTS = new Set([
    'cdn.equran.id',
    'cdn.islamic.network',
    'verses.quran.com',
  ]);

  function isAllowedAudioUrl(urlStr: string): URL | null {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol !== 'https:') return null;
      if (!ALLOWED_AUDIO_HOSTS.has(parsed.hostname)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function getGeminiClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'GEMINI_API_KEY belum dikonfigurasi pada Environment Variables server/Vercel.'
      );
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  interface RenderJob {
    jobId: string;
    status: 'uploading' | 'encoding' | 'completed' | 'failed';
    progress: number;
    message: string;
    width: number;
    height: number;
    fps: number;
    totalFrames: number;
    receivedFrames: number;
    audioUrls: string[];
    customAudioUrl: string | null;
    reciterVolume: number;
    ambientEnabled: boolean;
    ambientVolume: number;
    audioOffsetSec: number;
    durationSec: number;
    projectMeta: {
      projectId: string;
      title: string;
      surahRef: string;
      khatStyle: string;
      qariName: string;
      aspectRatio: string;
    };
    video?: any;
    error?: string;
  }

  const renderJobs = new Map<string, RenderJob>();

  function runFfmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      proc.on('error', (err) => reject(err));
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg keluar dengan kode ${code}: ${stderr.slice(-500)}`));
      });
    });
  }

  async function fetchJsonCached(
    cacheKey: string,
    url: string,
    ttlMs = 1000 * 60 * 60 * 24 * 7
  ): Promise<any> {
    const safeKey = cacheKey.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cachePath = path.resolve(CACHE_DIR, `${safeKey}.json`);
    try {
      if (fs.existsSync(cachePath)) {
        const stat = fs.statSync(cachePath);
        if (Date.now() - stat.mtimeMs < ttlMs) {
          return JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
        }
      }
    } catch {
      // ignore cache read error
    }

    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`Gagal mengambil data dari sumber Al-Qur'an (${resp.status})`);
    }
    const data = await resp.json();

    try {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(cachePath, JSON.stringify(data));
    } catch {
      // ignore cache write error on ephemeral FS
    }
    return data;
  }

  const app = express();
  app.use(express.json({ limit: isServerless ? '4mb' : '50mb' }));

  // 0. Runtime Capabilities & Health Check (used by client to switch seamlessly between FFmpeg & Browser Export)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      serverless: isServerless,
      ffmpegAvailable,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // 1. Qur'an Surahs List (114 Surahs from equran.id)
  app.get('/api/quran/surahs', async (_req, res) => {
    try {
      const json = await fetchJsonCached('surahs_list', 'https://equran.id/api/v2/surat');
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      res.json({ ok: true, data: json.data ?? [] });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Gagal memuat daftar surah.' });
    }
  });

  // 2. Qur'an Surah Detail + Verified Audio & Juz Metadata
  app.get('/api/quran/surah/:nomor', async (req, res) => {
    try {
      const nomor = Number(req.params.nomor);
      if (!Number.isInteger(nomor) || nomor < 1 || nomor > 114) {
        return res.status(400).json({ ok: false, error: 'Nomor surah harus 1 sampai 114.' });
      }
      const eqJson = await fetchJsonCached(
        `surah_eq_${nomor}`,
        `https://equran.id/api/v2/surat/${nomor}`
      );
      let acSurahMeta: any[] = [];
      try {
        const acJson = await fetchJsonCached(
          `surah_ac_${nomor}`,
          `https://api.alquran.cloud/v1/surah/${nomor}/quran-uthmani`
        );
        acSurahMeta = acJson?.data?.ayahs ?? [];
      } catch {
        acSurahMeta = [];
      }

      const eqData = eqJson.data;
      const ayats = (eqData.ayat ?? []).map((a: any, idx: number) => {
        const acItem = acSurahMeta[idx];
        const globalNum = acItem?.number;
        const audioMap: Record<string, string> = { ...(a.audio ?? {}) };
        if (globalNum) {
          audioMap['husary'] = `https://cdn.islamic.network/quran/audio/128/ar.husary/${globalNum}.mp3`;
          audioMap['abdulbasit_murattal'] = `https://cdn.islamic.network/quran/audio/128/ar.abdulbasitmurattal/${globalNum}.mp3`;
          audioMap['minshawi'] = `https://cdn.islamic.network/quran/audio/128/ar.minshawi/${globalNum}.mp3`;
          audioMap['shaatree'] = `https://cdn.islamic.network/quran/audio/128/ar.shaatree/${globalNum}.mp3`;
        }
        return {
          nomorAyat: a.nomorAyat,
          globalNumber: globalNum,
          juz: acItem?.juz,
          teksArab: a.teksArab,
          teksLatin: a.teksLatin,
          teksIndonesia: a.teksIndonesia,
          audio: audioMap,
        };
      });

      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      res.json({
        ok: true,
        data: {
          nomor: eqData.nomor,
          nama: eqData.nama,
          namaLatin: eqData.namaLatin,
          jumlahAyat: eqData.jumlahAyat,
          tempatTurun: eqData.tempatTurun,
          arti: eqData.arti,
          deskripsi: eqData.deskripsi,
          ayat: ayats,
        },
      });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Gagal memuat detail surah.' });
    }
  });

  // 3. Juz Detail (1-30)
  app.get('/api/quran/juz/:juz', async (req, res) => {
    try {
      const juz = Number(req.params.juz);
      if (!Number.isInteger(juz) || juz < 1 || juz > 30) {
        return res.status(400).json({ ok: false, error: 'Nomor Juz harus 1 sampai 30.' });
      }
      const acJson = await fetchJsonCached(
        `juz_${juz}`,
        `https://api.alquran.cloud/v1/juz/${juz}/quran-uthmani`
      );
      const ayahs = acJson?.data?.ayahs ?? [];
      const surahRangesMap = new Map<
        number,
        {
          surahNomor: number;
          surahNamaArab: string;
          surahNamaLatin: string;
          ayatStart: number;
          ayatEnd: number;
        }
      >();

      for (const a of ayahs) {
        const sNum = a.surah?.number;
        if (!sNum) continue;
        const existing = surahRangesMap.get(sNum);
        if (!existing) {
          surahRangesMap.set(sNum, {
            surahNomor: sNum,
            surahNamaArab: a.surah.name,
            surahNamaLatin: a.surah.englishName,
            ayatStart: a.numberInSurah,
            ayatEnd: a.numberInSurah,
          });
        } else {
          existing.ayatStart = Math.min(existing.ayatStart, a.numberInSurah);
          existing.ayatEnd = Math.max(existing.ayatEnd, a.numberInSurah);
        }
      }

      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      res.json({
        ok: true,
        juz,
        surahs: Array.from(surahRangesMap.values()),
      });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Gagal memuat data Juz.' });
    }
  });

  // 4. Secure Allowlisted Audio Proxy (for CORS-free Web Audio API & Canvas preview)
  app.get('/api/audio-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '');
      const validated = isAllowedAudioUrl(rawUrl);
      if (!validated) {
        return res
          .status(400)
          .json({ ok: false, error: 'URL audio tidak valid atau tidak diizinkan.' });
      }
      const upstream = await fetch(validated.toString());
      if (!upstream.ok) {
        return res
          .status(upstream.status)
          .json({ ok: false, error: 'Audio tidak tersedia dari sumber.' });
      }
      const arrBuf = await upstream.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      res.send(buf);
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'Gagal memproksi audio.' });
    }
  });

  // 5. Custom Audio Upload (used on persistent Node/Express servers)
  app.post(
    '/api/audio/upload',
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '25mb' }),
    (req, res) => {
      try {
        const body = req.body as Buffer;
        if (!body || !Buffer.isBuffer(body) || body.length === 0) {
          return res.status(400).json({ ok: false, error: 'File audio kosong.' });
        }
        const origName = String(req.headers['x-filename'] || 'audio.mp3');
        const ext = path.extname(origName).toLowerCase();
        const allowedExts = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.aac']);
        const finalExt = allowedExts.has(ext) ? ext : '.mp3';
        const fileName = `custom_${crypto.randomUUID()}${finalExt}`;
        const dest = safeResolveInside(UPLOADS_DIR, fileName);
        if (!dest) {
          return res.status(400).json({ ok: false, error: 'Nama file tidak valid.' });
        }
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(dest, body);
        res.json({
          ok: true,
          url: `/api/uploads/${fileName}`,
          fileName: path.basename(origName),
        });
      } catch (err: any) {
        res.status(500).json({ ok: false, error: err?.message || 'Gagal mengunggah audio.' });
      }
    }
  );

  app.get('/api/uploads/:filename', (req, res) => {
    const filePath = safeResolveInside(UPLOADS_DIR, req.params.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ ok: false, error: 'File tidak ditemukan.' });
    }
    res.sendFile(filePath);
  });

  // 5b. Custom Background Upload from PC (Image or Video)
  app.post(
    '/api/background/upload',
    express.raw({ type: ['image/*', 'video/*', 'application/octet-stream'], limit: '50mb' }),
    (req, res) => {
      try {
        const body = req.body as Buffer;
        if (!body || !Buffer.isBuffer(body) || body.length === 0) {
          return res.status(400).json({ ok: false, error: 'Berkas background kosong.' });
        }
        const origName = String(req.headers['x-filename'] || 'background.jpg');
        const ext = path.extname(origName).toLowerCase();
        const imageExts = new Set(['.jpg', '.jpeg', '.png', '.webp']);
        const videoExts = new Set(['.mp4', '.webm', '.mov']);

        if (!imageExts.has(ext) && !videoExts.has(ext)) {
          return res.status(400).json({
            ok: false,
            error:
              'Format tidak didukung. Gunakan gambar (JPG, PNG, WEBP) atau video (MP4, WEBM, MOV).',
          });
        }

        const mediaType: 'image' | 'video' = videoExts.has(ext) ? 'video' : 'image';
        const fileName = `bg_${crypto.randomUUID()}${ext}`;
        const dest = safeResolveInside(UPLOADS_DIR, fileName);
        if (!dest) {
          return res.status(400).json({ ok: false, error: 'Nama file background tidak valid.' });
        }
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(dest, body);
        res.json({
          ok: true,
          url: `/api/uploads/${fileName}`,
          fileName: path.basename(origName),
          mediaType,
        });
      } catch (err: any) {
        res
          .status(500)
          .json({ ok: false, error: err?.message || 'Gagal mengunggah background dari PC.' });
      }
    }
  );

  // 6. Projects & Video Gallery CRUD
  app.get('/api/stats', (_req, res) => {
    const db = readDb();
    res.json({
      ok: true,
      totalVideos: db.videos.length,
      totalProjects: db.projects.length,
      latestVideo: db.videos[0] ?? null,
    });
  });

  app.get('/api/projects', (_req, res) => {
    const db = readDb();
    res.json({ ok: true, projects: db.projects });
  });

  app.post('/api/projects', (req, res) => {
    try {
      const project = req.body;
      if (!project || typeof project.id !== 'string' || !project.arabicText) {
        return res.status(400).json({ ok: false, error: 'Data proyek tidak lengkap.' });
      }
      const db = readDb();
      const now = new Date().toISOString();
      const idx = db.projects.findIndex((p) => p.id === project.id);
      const saved = { ...project, updatedAt: now, createdAt: project.createdAt || now };
      if (idx >= 0) {
        db.projects[idx] = saved;
      } else {
        db.projects.unshift(saved);
      }
      writeDb(db);
      res.json({ ok: true, project: saved });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Gagal menyimpan proyek.' });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    const db = readDb();
    db.projects = db.projects.filter((p) => p.id !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  });

  app.get('/api/videos', (_req, res) => {
    const db = readDb();
    res.json({ ok: true, videos: db.videos });
  });

  app.delete('/api/videos/:id', (req, res) => {
    const db = readDb();
    const target = db.videos.find((v) => v.id === req.params.id);
    if (target?.fileName) {
      const filePath = safeResolveInside(RENDERED_DIR, target.fileName);
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    if (target?.compressedFileName) {
      const compPath = safeResolveInside(RENDERED_DIR, target.compressedFileName);
      if (compPath && fs.existsSync(compPath)) {
        fs.unlinkSync(compPath);
      }
    }
    db.videos = db.videos.filter((v) => v.id !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  });

  app.post('/api/videos/:id/compress', async (req, res) => {
    try {
      if (!ffmpegAvailable) {
        return res.status(503).json({
          ok: false,
          error: 'FFmpeg server tidak tersedia pada runtime serverless.',
        });
      }

      const preset = String(req.body?.preset || 'compact_720');
      const allowedPresets = new Set(['balanced', 'compact_720', 'whatsapp_480']);
      if (!allowedPresets.has(preset)) {
        return res.status(400).json({ ok: false, error: 'Preset kompresi tidak valid.' });
      }

      const db = readDb();
      const idx = db.videos.findIndex((v) => v.id === req.params.id);
      if (idx < 0) {
        return res.status(404).json({ ok: false, error: 'Video tidak ditemukan.' });
      }

      const target = db.videos[idx];
      const srcPath = safeResolveInside(RENDERED_DIR, target.fileName);
      if (!srcPath || !fs.existsSync(srcPath)) {
        return res
          .status(404)
          .json({ ok: false, error: 'Berkas video sumber tidak ditemukan.' });
      }

      if (target.compressedFileName) {
        const oldComp = safeResolveInside(RENDERED_DIR, target.compressedFileName);
        if (oldComp && fs.existsSync(oldComp)) {
          fs.unlinkSync(oldComp);
        }
      }

      const baseName = path.basename(target.fileName, path.extname(target.fileName));
      const compFileName = `${baseName}_${preset}.mp4`;
      const compPath = safeResolveInside(RENDERED_DIR, compFileName);
      if (!compPath) {
        return res.status(400).json({ ok: false, error: 'Nama file kompres tidak valid.' });
      }

      const ratio = target.aspectRatio || '9:16';
      let scaleFilter: string | null = null;
      let crf = '27';
      let audioBitrate = '96k';

      if (preset === 'balanced') {
        crf = '27';
        audioBitrate = '96k';
      } else if (preset === 'compact_720') {
        crf = '29';
        audioBitrate = '96k';
        if (ratio === '9:16') scaleFilter = 'scale=720:1280';
        else if (ratio === '1:1') scaleFilter = 'scale=720:720';
        else scaleFilter = 'scale=1280:720';
      } else {
        crf = '32';
        audioBitrate = '64k';
        if (ratio === '9:16') scaleFilter = 'scale=480:854';
        else if (ratio === '1:1') scaleFilter = 'scale=480:480';
        else scaleFilter = 'scale=854:480';
      }

      const args = ['-y', '-i', srcPath];
      if (scaleFilter) {
        args.push('-vf', scaleFilter);
      }
      args.push(
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', crf,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-movflags', '+faststart',
        compPath
      );

      await runFfmpeg(args);

      const stat = fs.statSync(compPath);
      const updated = {
        ...target,
        compressedFileName: compFileName,
        compressedFileUrl: `/api/rendered/${compFileName}`,
        compressedFileSizeBytes: stat.size,
        compressedPreset: preset,
      };
      db.videos[idx] = updated;
      writeDb(db);

      res.json({ ok: true, video: updated });
    } catch (err: any) {
      console.error('Compress error:', err);
      res.status(500).json({ ok: false, error: err?.message || 'Gagal mengompres video.' });
    }
  });

  app.get('/api/rendered/:filename', (req, res) => {
    const filePath = safeResolveInside(RENDERED_DIR, req.params.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ ok: false, error: 'Video tidak ditemukan.' });
    }
    if (req.query.download === '1') {
      res.download(filePath, path.basename(filePath));
    } else {
      res.sendFile(filePath);
    }
  });

  // 7. Gemini AI Composition & Subtitle Phrase Synchronization
  app.post('/api/ai/compose', async (req, res) => {
    try {
      const {
        surahName,
        ayatRange,
        arabicText,
        indonesianTranslation,
        subtitleStartSec = 15,
        subtitleEndSec = 23,
      } = req.body ?? {};

      if (!indonesianTranslation || typeof indonesianTranslation !== 'string') {
        return res
          .status(400)
          .json({ ok: false, error: 'Terjemahan bahasa Indonesia wajib diisi.' });
      }

      const ai = getGeminiClient();
      const prompt = `Kamu adalah kurator seni kaligrafi Islam dan sutradara motion graphic Al-Qur'an profesional.
Analisis ayat berikut:
Surah: ${surahName || 'Pilihan Ayat'} (${ayatRange || ''})
Teks Arab (JANGAN DIUBAH): ${arabicText || ''}
Terjemahan Resmi Bahasa Indonesia (JANGAN DIUBAH SATU KATA PUN): "${indonesianTranslation}"
Rentang waktu terjemahan berjalan: mulai detik ${subtitleStartSec} hingga detik ${subtitleEndSec}.

Tugasmu:
1. Pilih tema visual paling serasi dari daftar tepat ini: "masjid", "senja", "hitam_elegan", "ornamen_islami", "gradasi_emas".
2. Pilih gaya khat paling sesuai dari daftar tepat ini: "naskhi", "tsuluts", "diwani", "kufi", "farisi", "riqah".
3. Pilih warna tinta dari daftar tepat ini: "gold", "white", "soft_gold", "emerald_gold".
4. Pecah teks "Terjemahan Resmi Bahasa Indonesia" menjadi 3 sampai 6 potongan frasa berurutan yang nyaman dibaca mengikuti jeda napas qari. ATURAN MUTLAK: gabungan seluruh frasa HARUS sama persis kata demi kata dengan terjemahan resmi yang diberikan tanpa menambah, mengurangi, atau mengubah kata/makna.
5. Berikan timestamp startSec dan endSec berurutan antara ${subtitleStartSec} dan ${subtitleEndSec} untuk setiap frasa.
6. Tuliskan catatan singkat (maks 2 kalimat Bahasa Indonesia) mengenai alasan pemilihan tema dan komposisi.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            "Anda adalah asisten studio kaligrafi Al-Qur'an yang menjaga kemurnian teks Al-Qur'an dan terjemahan resmi Kemenag RI tanpa mengubah satu huruf pun.",
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              backgroundTheme: { type: Type.STRING },
              khatStyle: { type: Type.STRING },
              inkColor: { type: Type.STRING },
              aiNote: { type: Type.STRING },
              phrases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    startSec: { type: Type.NUMBER },
                    endSec: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ ok: true, recommendation: parsed });
    } catch (err: any) {
      console.error('Gemini AI Compose error:', err);
      res.status(500).json({
        ok: false,
        error:
          err?.message ||
          'Gagal memproses rekomendasi AI. Pastikan GEMINI_API_KEY aktif di Environment Variables.',
      });
    }
  });

  // 8. FFmpeg Full HD 30 FPS Video Render Pipeline (used when FFmpeg server is available)
  app.post('/api/render/start', (req, res) => {
    try {
      if (!ffmpegAvailable) {
        return res.status(503).json({
          ok: false,
          error: 'Gunakan mode render browser langsung pada runtime tanpa FFmpeg.',
        });
      }
      const {
        width,
        height,
        fps = 30,
        totalFrames,
        audioUrls = [],
        customAudioUrl = null,
        reciterVolume = 1,
        ambientEnabled = false,
        ambientVolume = 0.15,
        audioOffsetSec = 3,
        durationSec = 30,
        projectMeta,
      } = req.body ?? {};

      if (!width || !height || !totalFrames || totalFrames > 6000) {
        return res
          .status(400)
          .json({ ok: false, error: 'Parameter render tidak valid (maks 200 detik).' });
      }

      const jobId = crypto.randomUUID();
      const jobDir = path.resolve(RENDER_TMP_DIR, jobId);
      fs.mkdirSync(jobDir, { recursive: true });

      const job: RenderJob = {
        jobId,
        status: 'uploading',
        progress: 2,
        message: 'Menyiapkan ruang render video...',
        width,
        height,
        fps,
        totalFrames,
        receivedFrames: 0,
        audioUrls: Array.isArray(audioUrls) ? audioUrls : [],
        customAudioUrl,
        reciterVolume: Number(reciterVolume) || 1,
        ambientEnabled: Boolean(ambientEnabled),
        ambientVolume: Number(ambientVolume) || 0.15,
        audioOffsetSec: Number(audioOffsetSec) || 3,
        durationSec: Number(durationSec) || 30,
        projectMeta: projectMeta || {
          projectId: jobId,
          title: 'Video Kaligrafi',
          surahRef: "Al-Qur'an",
          khatStyle: 'naskhi',
          qariName: 'Qari Terpilih',
          aspectRatio: '9:16',
        },
      };
      renderJobs.set(jobId, job);
      res.json({ ok: true, jobId });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Gagal memulai render.' });
    }
  });

  app.post('/api/render/chunk/:jobId', (req, res) => {
    try {
      const job = renderJobs.get(req.params.jobId);
      if (!job) {
        return res.status(404).json({ ok: false, error: 'Job render tidak ditemukan.' });
      }
      const { startIndex, frames } = req.body ?? {};
      if (!Number.isInteger(startIndex) || !Array.isArray(frames)) {
        return res.status(400).json({ ok: false, error: 'Format chunk frame tidak valid.' });
      }
      const jobDir = path.resolve(RENDER_TMP_DIR, job.jobId);
      if (!jobDir.startsWith(RENDER_TMP_DIR + path.sep)) {
        return res.status(400).json({ ok: false, error: 'Path job tidak valid.' });
      }

      for (let i = 0; i < frames.length; i++) {
        const frameIdx = startIndex + i;
        const base64Data = String(frames[i]).replace(/^data:image\/\w+;base64,/, '');
        const padded = String(frameIdx).padStart(4, '0');
        fs.writeFileSync(
          path.resolve(jobDir, `frame_${padded}.jpg`),
          Buffer.from(base64Data, 'base64')
        );
      }
      job.receivedFrames += frames.length;
      job.progress = Math.min(68, Math.round((job.receivedFrames / job.totalFrames) * 65) + 3);
      job.message = `Mengunggah frame ${job.receivedFrames} / ${job.totalFrames}...`;
      res.json({ ok: true, receivedFrames: job.receivedFrames });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Gagal menyimpan frame.' });
    }
  });

  app.post('/api/render/finalize/:jobId', async (req, res) => {
    const job = renderJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({ ok: false, error: 'Job render tidak ditemukan.' });
    }
    job.status = 'encoding';
    job.progress = 72;
    job.message = 'Menggabungkan audio qari dan merender MP4 Full HD (H.264)...';
    res.json({ ok: true, jobId: job.jobId });

    (async () => {
      const jobDir = path.resolve(RENDER_TMP_DIR, job.jobId);
      try {
        const downloadedAudioFiles: string[] = [];

        if (job.customAudioUrl && job.customAudioUrl.startsWith('/api/uploads/')) {
          const fname = path.basename(job.customAudioUrl);
          const localUpload = safeResolveInside(UPLOADS_DIR, fname);
          if (localUpload && fs.existsSync(localUpload)) {
            downloadedAudioFiles.push(localUpload);
          }
        } else {
          for (let i = 0; i < job.audioUrls.length; i++) {
            const validUrl = isAllowedAudioUrl(job.audioUrls[i]);
            if (!validUrl) continue;
            const resp = await fetch(validUrl.toString());
            if (!resp.ok) continue;
            const buf = Buffer.from(await resp.arrayBuffer());
            const audioDest = path.resolve(jobDir, `qari_${i}.mp3`);
            fs.writeFileSync(audioDest, buf);
            downloadedAudioFiles.push(audioDest);
          }
        }

        job.progress = 80;
        job.message = 'Menyelaraskan trek audio & kompresi 30 FPS...';

        let voiceInputPath: string | null = null;
        if (downloadedAudioFiles.length === 1) {
          voiceInputPath = downloadedAudioFiles[0];
        } else if (downloadedAudioFiles.length > 1) {
          const concatListPath = path.resolve(jobDir, 'concat.txt');
          const lines = downloadedAudioFiles.map(
            (f) => `file '${f.replace(/'/g, "'\\''")}'`
          );
          fs.writeFileSync(concatListPath, lines.join('\n'));
          const mergedVoice = path.resolve(jobDir, 'merged_voice.mp3');
          await runFfmpeg([
            '-y',
            '-f', 'concat',
            '-safe', '0',
            '-i', concatListPath,
            '-c:a', 'libmp3lame',
            '-q:a', '2',
            mergedVoice,
          ]);
          voiceInputPath = mergedVoice;
        }

        const safeSlug =
          job.projectMeta.surahRef
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 32) || 'kaligrafi';
        const outFileName = `qalam_${safeSlug}_${Date.now()}.mp4`;
        const outFilePath = path.resolve(RENDERED_DIR, outFileName);

        const delayMs = Math.max(0, Math.round(job.audioOffsetSec * 1000));
        const dur = job.durationSec;

        const ffmpegArgs: string[] = [
          '-y',
          '-framerate', String(job.fps),
          '-i', path.resolve(jobDir, 'frame_%04d.jpg'),
        ];

        const filterParts: string[] = [];
        let audioInputCount = 0;
        let voiceStreamLabel = '';
        let ambientStreamLabel = '';

        if (voiceInputPath) {
          ffmpegArgs.push('-i', voiceInputPath);
          const idx = 1;
          audioInputCount++;
          const fadeInStart = (delayMs / 1000).toFixed(2);
          const fadeOutStart = Math.max(0, dur - 1.5).toFixed(2);
          filterParts.push(
            `[${idx}:a]adelay=${delayMs}|${delayMs},volume=${job.reciterVolume.toFixed(2)},apad=whole_dur=${dur},atrim=0:${dur},afade=t=in:st=${fadeInStart}:d=0.18,afade=t=out:st=${fadeOutStart}:d=1.2[voice]`
          );
          voiceStreamLabel = '[voice]';
        }

        if (job.ambientEnabled) {
          const ambVol = Math.min(0.24, Math.max(0.02, job.ambientVolume * 0.36));
          const ambExpr = `0.45*sin(2*PI*146.83*t)+0.30*sin(2*PI*220.00*t)+0.25*sin(2*PI*293.66*t)+0.15*sin(2*PI*349.23*t)`;
          ffmpegArgs.push(
            '-f', 'lavfi',
            '-t', String(dur),
            '-i', `aevalsrc=${ambExpr}:s=44100:c=stereo`
          );
          const ambIdx = 1 + audioInputCount;
          audioInputCount++;
          const fadeOutStart = Math.max(0, dur - 2.5);
          filterParts.push(
            `[${ambIdx}:a]lowpass=f=340,volume=${ambVol.toFixed(3)},afade=t=in:st=0:d=2.2,afade=t=out:st=${fadeOutStart}:d=2.2[amb]`
          );
          ambientStreamLabel = '[amb]';
        }

        if (voiceStreamLabel && ambientStreamLabel) {
          filterParts.push(
            `${voiceStreamLabel}${ambientStreamLabel}amix=inputs=2:duration=first:dropout_transition=2[aout]`
          );
        } else if (voiceStreamLabel) {
          filterParts.push(`${voiceStreamLabel}acopy[aout]`);
        } else if (ambientStreamLabel) {
          filterParts.push(`${ambientStreamLabel}acopy[aout]`);
        } else {
          ffmpegArgs.push('-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=44100:cl=stereo');
          filterParts.push(`[1:a]acopy[aout]`);
        }

        ffmpegArgs.push(
          '-filter_complex', filterParts.join(';'),
          '-map', '0:v',
          '-map', '[aout]',
          '-c:v', 'libx264',
          '-preset', 'fast',
          '-crf', '19',
          '-pix_fmt', 'yuv420p',
          '-r', String(job.fps),
          '-c:a', 'aac',
          '-b:a', '192k',
          '-t', String(dur),
          '-movflags', '+faststart',
          outFilePath
        );

        job.progress = 88;
        await runFfmpeg(ffmpegArgs);

        const stat = fs.statSync(outFilePath);
        const videoRecord = {
          id: crypto.randomUUID(),
          projectId: job.projectMeta.projectId,
          title: job.projectMeta.title,
          surahRef: job.projectMeta.surahRef,
          khatStyle: job.projectMeta.khatStyle,
          qariName: job.projectMeta.qariName,
          aspectRatio: job.projectMeta.aspectRatio,
          durationSec: dur,
          fileName: outFileName,
          fileUrl: `/api/rendered/${outFileName}`,
          fileSizeBytes: stat.size,
          createdAt: new Date().toISOString(),
        };

        const db = readDb();
        db.videos.unshift(videoRecord);
        writeDb(db);

        job.status = 'completed';
        job.progress = 100;
        job.message = 'Video MP4 Full HD siap diunduh!';
        job.video = videoRecord;
      } catch (err: any) {
        console.error('Render finalize error:', err);
        job.status = 'failed';
        job.error = err?.message || 'Terjadi kesalahan saat merender video.';
        job.message = 'Render gagal.';
      } finally {
        try {
          fs.rmSync(jobDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    })();
  });

  app.get('/api/render/status/:jobId', (req, res) => {
    const job = renderJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({ ok: false, error: 'Job render tidak ditemukan.' });
    }
    res.json({
      ok: true,
      jobId: job.jobId,
      status: job.status,
      progress: job.progress,
      message: job.message,
      video: job.video,
      error: job.error,
    });
  });

  return {
    app,
    capabilities: {
      serverless: isServerless,
      ffmpegAvailable,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    },
  };
}
