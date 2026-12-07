import { useEffect, useState } from 'react';
import { TopBar, type AppTab } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { StudioView } from './components/StudioView';
import { GalleryView } from './components/GalleryView';
import { GuideView } from './components/GuideView';
import { createInitialProject } from './lib/constants';
import type { RenderedVideo, VideoProjectConfig } from './types/qalam';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [projects, setProjects] = useState<VideoProjectConfig[]>([]);
  const [videos, setVideos] = useState<RenderedVideo[]>([]);
  const [activeProject, setActiveProject] = useState<VideoProjectConfig>(() =>
    createInitialProject()
  );
  const [loading, setLoading] = useState(true);

  async function refreshLibrary() {
    setLoading(true);
    try {
      const [projRes, vidRes] = await Promise.all([
        fetch('/api/projects').then((r) => r.json()),
        fetch('/api/videos').then((r) => r.json()),
      ]);
      if (projRes.ok && Array.isArray(projRes.projects)) {
        setProjects(projRes.projects);
      }
      if (vidRes.ok && Array.isArray(vidRes.videos)) {
        setVideos(vidRes.videos);
      }
    } catch {
      // ignore initial fetch error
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
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(proj),
    });
    const data = await res.json();
    if (res.ok && data.ok && data.project) {
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === data.project.id);
        return exists
          ? prev.map((p) => (p.id === data.project.id ? data.project : p))
          : [data.project, ...prev];
      });
    }
  }

  async function handleDeleteProject(id: string) {
    await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    setProjects((prev) => prev.filter((p) => p.id !== id));
  }

  async function handleDeleteVideo(id: string) {
    await fetch(`/api/videos/${id}`, { method: 'DELETE' });
    setVideos((prev) => prev.filter((v) => v.id !== id));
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
