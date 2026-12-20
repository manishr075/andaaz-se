import { Flame, Cloud, Upload, FileText, Cpu, Clapperboard, ChevronDown } from 'lucide-react';
import type { ActiveTab, AwsStatus, RecipeSession } from '../types';

interface TopHudBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  awsStatus: AwsStatus;
  sessions: RecipeSession[];
  activeSession: RecipeSession;
  onSelectSession: (id: string) => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof Flame }[] = [
  { id: 'workspace', label: 'Workspace', icon: Flame },
  { id: 'upload', label: 'Upload & Analyze', icon: Upload },
  { id: 'card', label: 'Recipe Card', icon: FileText },
  { id: 'architecture', label: 'AWS Stack', icon: Cpu },
  { id: 'demo-kit', label: 'Demo Kit', icon: Clapperboard },
];

export function TopHudBar({
  activeTab,
  onTabChange,
  awsStatus,
  sessions,
  activeSession,
  onSelectSession,
}: TopHudBarProps) {
  const badgeStyle =
    awsStatus.mode === 'aws-live'
      ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-300'
      : awsStatus.backendConnected
        ? 'border-cyan-400/50 bg-cyan-500/12 text-cyan-200'
        : 'border-amber-400/50 bg-amber-500/12 text-amber-200';

  const dotStyle =
    awsStatus.mode === 'aws-live'
      ? 'bg-emerald-400'
      : awsStatus.backendConnected
        ? 'bg-cyan-400'
        : 'bg-amber-400';

  const modeLabel =
    awsStatus.mode === 'aws-live'
      ? 'AWS LIVE'
      : awsStatus.backendConnected
        ? 'LOCAL STRANDS'
        : 'DEMO PREVIEW';

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-400/15 bg-[#080a10]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onTabChange('workspace')}
          className="group flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/50 bg-gradient-to-br from-amber-500/25 to-rose-500/20 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.22)]">
            <Flame className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-slate-50">Andaaz Se</span>
              <span className="font-mono-hud rounded border border-slate-500/30 bg-slate-800/70 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-widest text-slate-300">
                WinterHacks
              </span>
            </div>
            <p className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">
              {activeSession.city} · Audio ↔ Gesture Sync
            </p>
          </div>
        </button>

        {/* Nav tabs */}
        <nav className="flex items-center gap-1 rounded-lg border border-slate-400/15 bg-slate-900/70 p-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Session switcher + honest AWS badge */}
        <div className="flex items-center gap-2">
          {sessions.length > 1 && (
            <div className="relative">
              <select
                aria-label="Switch recipe session"
                value={activeSession.id}
                onChange={(e) => onSelectSession(e.target.value)}
                className="appearance-none rounded-md border border-slate-400/20 bg-slate-900/80 py-1.5 pl-2.5 pr-7 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            </div>
          )}

          <button
            type="button"
            onClick={() => onTabChange('architecture')}
            title={awsStatus.disclaimer}
            className={`font-mono-hud flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition hover:brightness-110 ${badgeStyle}`}
          >
            <span className={`animate-pulse-ring h-1.5 w-1.5 rounded-full ${dotStyle}`} />
            <Cloud className="h-3 w-3" />
            <span>{modeLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
