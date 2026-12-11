import { Download } from 'lucide-react';

export type AppTab = 'ping' | 'results' | 'help';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isRunning: boolean;
  hasLastTarget: boolean;
  onRepeat: () => void;
  onStop: () => void;
  onNewTest: () => void;
  canInstall: boolean;
  onInstall: () => void;
}

const TAB_ITEMS: ReadonlyArray<{ id: AppTab; label: string }> = [
  { id: 'ping', label: 'Ping' },
  { id: 'results', label: 'Results' },
  { id: 'help', label: 'Help' },
];

const MOBILE_TITLES: Record<AppTab, string> = {
  ping: 'Basic Mobile Ping Tool',
  results: 'Ping Results',
  help: 'About & Help',
};

export function TopBar({
  activeTab,
  onSelectTab,
  isRunning,
  hasLastTarget,
  onRepeat,
  onStop,
  onNewTest,
  canInstall,
  onInstall,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      {/* Compact Mobile App Bar (52px) */}
      <div className="flex h-[52px] items-center justify-between gap-3 px-4 md:hidden">
        <span className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
          {MOBILE_TITLES[activeTab]}
        </span>
        {canInstall && (
          <button
            type="button"
            onClick={onInstall}
            className="flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#0F4C81] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Install
          </button>
        )}
      </div>

      {/* Desktop 3-Zone Top Bar */}
      <div className="mx-auto hidden h-16 max-w-5xl items-center justify-between gap-8 px-6 md:flex">
        <button
          type="button"
          onClick={() => onSelectTab('ping')}
          className="cursor-pointer whitespace-nowrap shrink-0 text-left text-base font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F4C81]"
        >
          Basic Mobile Ping Tool
        </button>

        <nav aria-label="Primary navigation" className="flex items-center gap-8">
          {TAB_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative cursor-pointer whitespace-nowrap shrink-0 py-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F4C81] ${
                  isActive ? 'text-[#0F4C81]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0F4C81]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {canInstall && (
            <button
              type="button"
              onClick={onInstall}
              className="flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-[#0F4C81] transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install App
            </button>
          )}
          {isRunning ? (
            <button
              type="button"
              onClick={onStop}
              className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition-colors duration-150 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              Stop Test
            </button>
          ) : hasLastTarget ? (
            <button
              type="button"
              onClick={onRepeat}
              className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              Test Again
            </button>
          ) : (
            <button
              type="button"
              onClick={onNewTest}
              className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              Start Check
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
