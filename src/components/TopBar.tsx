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
    { id: 'history', label: 'История', count: historyCount },
    { id: 'guide', label: 'Подключение' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6 lg:gap-8">
        <button
          type="button"
          onClick={() => onSelectView('workspace')}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md cursor-pointer"
        >
          AI-Реаниматор продаж 2027
        </button>

        <nav
          aria-label="Основная навигация"
          className="flex items-center gap-4 sm:gap-6 overflow-x-auto"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeView === item.id
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
              {item.count && item.count > 0 ? (
                <span className="ml-1.5 text-slate-400 tabular-nums">· {item.count}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewAnalysis}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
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
