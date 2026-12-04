import { Plus } from 'lucide-react';

export type AppView = 'workspace' | 'antislip' | 'crm' | 'simulator' | 'history' | 'guide';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onNewAnalysis: () => void;
  historyCount: number;
}

export function TopBar({
  activeView,
  onSelectView,
  onNewAnalysis,
  historyCount,
}: TopBarProps) {
  const navItems: Array<{ id: AppView; label: string; count?: number }> = [
    { id: 'workspace', label: 'Реаниматор' },
    { id: 'antislip', label: 'Анти-слив' },
    { id: 'crm', label: 'База CRM' },
    { id: 'simulator', label: 'Тренажер' },
    { id: 'history', label: 'История и аудит', count: historyCount },
    { id: 'guide', label: 'Подключение и гид' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#0B1020] text-white border-b border-slate-800">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectView('workspace')}
          className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-md cursor-pointer"
        >
          AI-Реаниматор продаж 2027
        </button>

        <nav
          aria-label="Основная навигация"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                activeView === item.id
                  ? 'border-emerald-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {item.count && item.count > 0 ? (
                <span className="ml-1.5 text-slate-500 tabular-nums">· {item.count}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewAnalysis}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1020]"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Новый разбор</span>
            <span className="sm:hidden">Новый</span>
          </button>
        </div>
      </div>
    </header>
  );
}
