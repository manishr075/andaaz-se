import { useEffect, useRef, useState } from 'react';
import { Flame, ChevronDown, Cpu, Clapperboard, Home, BookOpen, PlusCircle, FileText } from 'lucide-react';
import type { AppRoute, AwsStatus } from '../types';

interface TopNavProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  awsStatus: AwsStatus;
  recipeCount: number;
}

const PRIMARY_LINKS: { id: AppRoute; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'workspace', label: 'Recipes', icon: BookOpen },
  { id: 'create', label: 'Upload', icon: PlusCircle },
  { id: 'card', label: 'Card', icon: FileText },
];

export function TopNav({ route, onNavigate, awsStatus, recipeCount }: TopNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const dotColor =
    awsStatus.mode === 'aws-live'
      ? 'bg-emerald-400'
      : awsStatus.backendConnected
        ? 'bg-amber-400'
        : 'bg-zinc-400';

  const statusText =
    awsStatus.mode === 'aws-live'
      ? 'AWS Live'
      : awsStatus.backendConnected
        ? 'Local Strands'
        : 'Offline';

  const moreActive = route === 'architecture' || route === 'demo-kit';

  return (
    <>
      {/* Top sticky bar — compact on mobile, full nav on tablet/desktop */}
      <header className="no-print sticky top-0 z-40 border-b border-white/[0.07] bg-[#0b0d12]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-5">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex min-h-[40px] items-center gap-2.5 text-left transition hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
              <Flame className="h-4 w-4" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">Andaaz Se</span>
          </button>

          {/* Desktop/Tablet navigation */}
          <nav className="hidden items-center gap-1 md:flex">
            {PRIMARY_LINKS.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-white/[0.09] text-white'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                  {item.id === 'workspace' && recipeCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200">
                      {recipeCount}
                    </span>
                  )}
                </button>
              );
            })}

            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={`flex items-center gap-1 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  moreActive
                    ? 'bg-white/[0.09] text-white'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                }`}
              >
                More
                <ChevronDown className={`h-3.5 w-3.5 transition ${moreOpen ? 'rotate-180' : ''}`} />
              </button>

              {moreOpen && (
                <div className="surface-elevated absolute right-0 mt-2 w-52 overflow-hidden rounded-xl p-1.5 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('architecture');
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 transition hover:bg-white/[0.06]"
                  >
                    <Cpu className="h-4 w-4 text-amber-400" />
                    <div>
                      <div className="font-medium leading-tight">AWS Architecture</div>
                      <div className="text-xs text-zinc-400">Free Tier &amp; live status</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('demo-kit');
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 transition hover:bg-white/[0.06]"
                  >
                    <Clapperboard className="h-4 w-4 text-rose-400" />
                    <div>
                      <div className="font-medium leading-tight">Pitch Video Kit</div>
                      <div className="text-xs text-zinc-400">Script &amp; outro art</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Compact status pill (visible on both mobile & desktop) */}
          <button
            type="button"
            onClick={() => onNavigate('architecture')}
            title={awsStatus.disclaimer}
            className="flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
          >
            <span className={`animate-soft-pulse h-1.5 w-1.5 rounded-full ${dotColor}`} />
            <span>{statusText}</span>
          </button>
        </div>
      </header>

      {/* Mobile bottom tab bar — thumb-friendly on phones */}
      <nav
        aria-label="Mobile navigation"
        className="no-print pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0b0d12]/95 backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-4 px-2 pt-2">
          {PRIMARY_LINKS.map(({ id, label, icon: Icon }) => {
            const active = route === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition ${
                  active ? 'text-amber-400' : 'text-zinc-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
