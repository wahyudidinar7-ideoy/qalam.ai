export type AppTab = 'dashboard' | 'studio' | 'gallery' | 'guide';

interface TopBarProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab) => void;
  onCreateNew: () => void;
}

export function TopBar({ activeTab, onNavigate, onCreateNew }: TopBarProps) {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'studio', label: 'Studio Video' },
    { id: 'gallery', label: 'Galeri' },
    { id: 'guide', label: 'Panduan' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-950/80 bg-[#060B09]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="font-display text-xl font-bold tracking-wider text-amber-200 whitespace-nowrap shrink-0 cursor-pointer hover:text-amber-100 transition-colors"
        >
          QALAM AI
        </button>

        {/* Zone 2: Clean Typography Nav Links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'text-amber-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-px bg-amber-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onCreateNew}
            className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Buat Video Baru
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav className="flex md:hidden items-center justify-around border-t border-emerald-950/60 px-4 py-2 text-xs font-medium">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'text-amber-200' : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
