export function GuideView() {
  return (
    <div className="mx-auto max-w-[1100px] px-6 py-8 space-y-10">
      <header className="border-b border-emerald-950 pb-6 space-y-2">
        <p className="text-xs font-medium tracking-widest text-amber-300 uppercase">
          Dokumentasi & Arsitektur Sistem
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-50">
          Panduan & Arsitektur QALAM AI
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Ringkasan arsitektur modular, sumber data Al-Qur'an tepercaya, mesin animasi kaligrafi,
          dan alur produksi video MP4 Full HD 30 detik.
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-6 space-y-3">
          <h2 className="text-base font-semibold text-amber-200">
            01. Arsitektur Aplikasi Modular
          </h2>
          <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-100">Frontend Studio:</strong> React + TypeScript +
              HTML5 Canvas 2D & Web Audio API untuk pratinjau kaligrafi deterministik 30 detik.
            </li>
            <li>
              <strong className="text-slate-100">Backend API:</strong> Express server menangani
              cache Al-Qur'an resmi, proxy audio bebas-CORS, penyimpanan proyek JSON persisten,
              dan integrasi Gemini AI di sisi server.
            </li>
            <li>
              <strong className="text-slate-100">Mesin Rendering MP4:</strong> FFmpeg server-side
              mengonversi urutan frame Full HD (1080×1920 / 1080×1080 / 1920×1080 @ 30 FPS) dan
              trek audio campuran menjadi berkas MP4 (H.264 + AAC).
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-6 space-y-3">
          <h2 className="text-base font-semibold text-amber-200">
            02. Keaslian Teks & Audio Qari
          </h2>
          <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-100">Teks & Terjemahan Resmi:</strong> Diambil langsung
              dari repositori Al-Qur'an resmi Kemenag RI (equran.id) dan struktur 30 Juz (alquran.cloud)
              dengan harakat lengkap.
            </li>
            <li>
              <strong className="text-slate-100">Perlindungan AI:</strong> Gemini AI hanya menyarankan
              tema visual, khat, dan pemecahan frasa terjemahan tanpa pernah mengubah satu huruf
              ayat maupun makna terjemahan.
            </li>
            <li>
              <strong className="text-slate-100">Qari Terverifikasi:</strong> Tersedia 9 qari resmi
              beserta opsi unggah audio rekaman pribadi.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-6 space-y-3">
          <h2 className="text-base font-semibold text-amber-200">
            03. Mesin Animasi Pena Kaligrafi
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Setiap kata Arab diukur secara presisi dari kanan ke kiri (RTL) menjaga ligatur dan
            harakat. Pena qalam bersudut miring 45° menggurat kontur huruf terlebih dahulu dengan
            cahaya tinta emas sebelum mengisi gradasi tinta logam dan memancarkan partikel cahaya
            mengikuti gerakan pena.
          </p>
        </div>

        <div className="rounded-xl border border-emerald-950 bg-[#0A1310] p-6 space-y-3">
          <h2 className="text-base font-semibold text-amber-200">
            04. Panduan Penggunaan Cepat
          </h2>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
            <li>Klik <strong>Buat Video Baru</strong> untuk membuka Studio Video.</li>
            <li>Pilih Juz, Surah, dan rentang Ayat (pastikan durasi qari sesuai 30 detik).</li>
            <li>Atur gaya Khat (Naskhi, Tsuluts, Diwani, Kufi, Farisi, Riq'ah) dan warna tinta.</li>
            <li>Pilih Qari atau unggah audio sendiri, lalu atur latar & format (9:16 / 1:1 / 16:9).</li>
            <li>Gunakan tab <strong>Timeline & AI</strong> untuk menyinkronkan frasa terjemahan.</li>
            <li>Klik <strong>PREVIEW</strong>, lalu <strong>RENDER VIDEO</strong> dan <strong>DOWNLOAD MP4</strong>.</li>
          </ol>
        </div>
      </section>

      <section className="rounded-xl border border-emerald-950 bg-[#0A1310] p-6 space-y-3">
        <h2 className="text-base font-semibold text-amber-200">
          05. Struktur Database Proyek & Galeri
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-950 text-slate-400">
                <th className="py-2 pr-4 font-medium">Entitas</th>
                <th className="py-2 pr-4 font-medium">Kolom Utama</th>
                <th className="py-2 font-medium">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-950/60 text-slate-300">
              <tr>
                <td className="py-2.5 pr-4 font-mono text-amber-200">projects</td>
                <td className="py-2.5 pr-4 font-mono">
                  id, title, surahNomor, ayatStart, ayatEnd, khatStyle, qariId, timeline, subtitlePhrases
                </td>
                <td className="py-2.5">Menyimpan konfigurasi penuh studio agar dapat disunting ulang.</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-mono text-amber-200">videos</td>
                <td className="py-2.5 pr-4 font-mono">
                  id, projectId, surahRef, aspectRatio, durationSec, fileName, fileUrl, fileSizeBytes
                </td>
                <td className="py-2.5">Arsip hasil render MP4 Full HD 30 FPS di server.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
