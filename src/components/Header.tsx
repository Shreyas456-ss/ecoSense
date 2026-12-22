import { Download } from 'lucide-react';
import type { ActiveTab } from '../types/sensor';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onExportCsv: () => void;
  canExport: boolean;
  alertCount: number;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'history', label: 'History' },
  { id: 'analysis', label: 'Analytics' },
  { id: 'awareness', label: 'Awareness' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'settings', label: 'Settings' },
];

export function Header({
  activeTab,
  onSelectTab,
  onExportCsv,
  canExport,
  alertCount,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-700/40 bg-[#071120]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-slate-50 transition-colors hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded"
        >
          EcoSense
        </button>

        {/* Zone 2: 5 concise single-line text nav links (desktop) */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded ${
                  isActive ? 'text-cyan-300' : 'text-slate-300 hover:text-slate-50'
                }`}
              >
                <span>
                  {item.label}
                  {item.id === 'alerts' && alertCount > 0 ? (
                    <span className="ml-1.5 font-mono text-xs tabular-nums text-amber-300">
                      ({alertCount})
                    </span>
                  ) : null}
                </span>
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-cyan-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            disabled={!canExport}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-[#061325] whitespace-nowrap shrink-0 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function MobileNavBar({
  activeTab,
  onSelectTab,
  alertCount,
}: {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  alertCount: number;
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden border-b border-slate-700/40 bg-[#0b192f] overflow-x-auto"
    >
      <div className="flex min-w-max items-center gap-1 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[40px] rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-50'
              }`}
            >
              {item.label}
              {item.id === 'alerts' && alertCount > 0 ? ` (${alertCount})` : ''}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
