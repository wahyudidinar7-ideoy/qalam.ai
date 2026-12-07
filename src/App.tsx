import { useEffect, useState } from 'react';
import { TopBar, type AppTab } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { StudioView } from './components/StudioView';
import { GalleryView } from './components/GalleryView';
import { GuideView } from './components/GuideView';
import { createInitialProject } from './lib/constants';
import type { RenderedVideo, VideoProjectConfig } from './types/qalam';

const PROJECTS_STORAGE_KEY = 'qalam_saved_projects_v1';

function readLocalProjects(): VideoProjectConfig[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalProjects(projects: VideoProjectConfig[]): void {
  try {
    // Strip volatile blob: URLs before writing to localStorage
    const clean = projects.map((p) => ({
      ...p,
      customAudioUrl:
        p.customAudioUrl && p.customAudioUrl.startsWith('blob:') ? null : p.customAudioUrl,
      customAudioName:
        p.customAudioUrl && p.customAudioUrl.startsWith('blob:') ? null : p.customAudioName,
      customBackgroundUrl:
        p.customBackgroundUrl && p.customBackgroundUrl.startsWith('blob:')
          ? null
          : p.customBackgroundUrl,
      customBackgroundName:
        p.customBackgroundUrl && p.customBackgroundUrl.startsWith('blob:')
          ? null
          : p.customBackgroundName,
      customBackgroundType:
        p.customBackgroundUrl && p.customBackgroundUrl.startsWith('blob:')
          ? null
          : p.customBackgroundType,
    }));
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [projects, setProjects] = useState<VideoProjectConfig[]>(() => readLocalProjects());
  const [videos, setVideos] = useState<RenderedVideo[]>([]);
  const [activeProject, setActiveProject] = useState<VideoProjectConfig>(() =>
    createInitialProject()
  );
  const [loading, setLoading] = useState(true);

  async function refreshLibrary() {
    setLoading(true);
    const localProjects = readLocalProjects();
    try {
      const [projRes, vidRes] = await Promise.all([
        fetch('/api/projects').then((r) => (r.ok ? r.json() : { ok: false })),
        fetch('/api/videos').then((r) => (r.ok ? r.json() : { ok: false })),
      ]);

      const serverProjects: VideoProjectConfig[] =
        projRes.ok && Array.isArray(projRes.projects) ? projRes.projects : [];
      const mergedMap = new Map<string, VideoProjectConfig>();
      for (const p of localProjects) mergedMap.set(p.id, p);
      for (const p of serverProjects) mergedMap.set(p.id, p);
      const mergedProjects = Array.from(mergedMap.values()).sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      );
      setProjects(mergedProjects);
      writeLocalProjects(mergedProjects);

      if (vidRes.ok && Array.isArray(vidRes.videos)) {
        setVideos(vidRes.videos);
      }
    } catch {
      setProjects(localProjects);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshLibrary();
  }, []);

  function handleCreateNew() {
    setActiveProject(createInitialProject());
    setActiveTab('studio');
  }

  function handleOpenProject(proj: VideoProjectConfig) {
    setActiveProject({
      ...createInitialProject(),
      ...proj,
      timeline: {
        ...createInitialProject().timeline,
        ...(proj.timeline || {}),
      },
    });
    setActiveTab('studio');
  }

  async function handleSaveProject(proj: VideoProjectConfig) {
    const now = new Date().toISOString();
    const localSaved: VideoProjectConfig = {
      ...proj,
      updatedAt: now,
      createdAt: proj.createdAt || now,
    };

    setProjects((prev) => {
      const exists = prev.some((p) => p.id === localSaved.id);
      const next = exists
        ? prev.map((p) => (p.id === localSaved.id ? localSaved : p))
        : [localSaved, ...prev];
      writeLocalProjects(next);
      return next;
    });

    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(localSaved),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.project) {
          setProjects((prev) => {
            const next = prev.map((p) => (p.id === data.project.id ? data.project : p));
            writeLocalProjects(next);
            return next;
          });
        }
      }
    } catch {
      // LocalStorage persistence already succeeded
    }
  }

  async function handleDeleteProject(id: string) {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      writeLocalProjects(next);
      return next;
    });
    try {
      await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    } catch {
      // ignore network/serverless errors
    }
  }

  async function handleDeleteVideo(id: string) {
    const target = videos.find((v) => v.id === id);
    if (target?.fileUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.fileUrl);
    }
    if (target?.compressedFileUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.compressedFileUrl);
    }
    setVideos((prev) => prev.filter((v) => v.id !== id));
    if (!target?.isClientRendered) {
      try {
        await fetch(`/api/videos/${id}`, { method: 'DELETE' });
      } catch {
        // ignore network/serverless errors
      }
    }
  }

  function handleVideoRendered(video: RenderedVideo) {
    setVideos((prev) => [video, ...prev.filter((v) => v.id !== video.id)]);
  }

  function handleVideoUpdated(video: RenderedVideo) {
    setVideos((prev) => prev.map((v) => (v.id === video.id ? video : v)));
  }

  return (
    <div className="min-h-screen bg-[#060B09] text-slate-100 islamic-lattice-bg flex flex-col">
      <TopBar
        activeTab={activeTab}
        onNavigate={setActiveTab}
        onCreateNew={handleCreateNew}
      />

      <main className="flex-1">
        {activeTab === 'dashboard' && (
          <DashboardView
            videos={videos}
            projects={projects}
            loading={loading}
            onCreateNew={handleCreateNew}
            onOpenProject={handleOpenProject}
            onOpenGallery={() => setActiveTab('gallery')}
          />
        )}

        {activeTab === 'studio' && (
          <StudioView
            project={activeProject}
            onChangeProject={setActiveProject}
            onSaveProject={handleSaveProject}
            onVideoRendered={handleVideoRendered}
            onVideoUpdated={handleVideoUpdated}
          />
        )}

        {activeTab === 'gallery' && (
          <GalleryView
            videos={videos}
            projects={projects}
            onDeleteVideo={handleDeleteVideo}
            onDeleteProject={handleDeleteProject}
            onOpenProject={handleOpenProject}
            onVideoUpdated={handleVideoUpdated}
            onCreateNew={handleCreateNew}
          />
        )}

        {activeTab === 'guide' && <GuideView />}
      </main>

      <footer className="border-t border-emerald-950/70 bg-[#050907] py-4 px-6">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>QALAM AI · Studio Video Kaligrafi Al-Qur'an 30 Detik</span>
          <span>Teks Al-Qur'an & Terjemahan Resmi Kemenag RI</span>
        </div>
      </footer>
    </div>
  );
}
