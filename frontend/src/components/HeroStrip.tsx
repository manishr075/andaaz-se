import { AlertTriangle, CheckCircle2, Columns2, Eye, ShieldCheck, ChefHat } from 'lucide-react';
import type { ActivePerspective, RecipeSession } from '../types';

interface HeroStripProps {
  session: RecipeSession;
  perspective: ActivePerspective;
  onPerspectiveChange: (p: ActivePerspective) => void;
  onJumpToNeedsCheck: () => void;
}

export function HeroStrip({
  session,
  perspective,
  onPerspectiveChange,
  onJumpToNeedsCheck,
}: HeroStripProps) {
  const completedStages = session.stages.filter((s) => s.completed).length;
  const needsCheckCount = session.cues.filter((c) => c.status === 'needs-check').length;
  const verifiedCount = session.cues.filter((c) => c.status === 'family-verified').length;

  return (
    <section className="hud-panel mb-4 rounded-xl px-4 py-3.5">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        {/* Left: human moment & honest dataset badge */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-hud rounded border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-amber-300">
              {session.dataLabel}
            </span>
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">
              {session.cookName} → {session.recordedFor}
            </span>
          </div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            {session.title}
            <span className="ml-2.5 text-sm font-normal text-slate-300">
              — Dadi said <span className="font-medium text-rose-300">“thoda sa.”</span> The mic missed the spoon.
            </span>
          </h1>
          <p className="text-xs text-slate-400">{session.subtitle}</p>
        </div>

        {/* Center/Right: telemetry KPIs + CampusEvac-style perspective switch */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg border border-slate-500/25 bg-slate-900/75 px-3 py-1.5">
              <div className="font-mono-hud text-[9px] uppercase tracking-wider text-slate-400">Stages</div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {completedStages}/{session.stages.length}
              </div>
            </div>

            <button
              type="button"
              onClick={onJumpToNeedsCheck}
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-left transition hover:bg-rose-500/20"
            >
              <div className="font-mono-hud text-[9px] uppercase tracking-wider text-rose-200/80">Needs Check</div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                {needsCheckCount}
              </div>
            </button>

            <div className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5">
              <div className="font-mono-hud text-[9px] uppercase tracking-wider text-cyan-200/80">Verified</div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-cyan-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {verifiedCount}/{session.cues.length}
              </div>
            </div>
          </div>

          {/* Dual perspective toggle (CampusEvac WARDEN / EVACUEE pattern) */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-400/20 bg-slate-950/75 p-1">
            {(
              [
                { id: 'split', label: 'Dual', icon: Columns2 },
                { id: 'dadi', label: "Dadi's View", icon: Eye },
                { id: 'cook', label: 'Cook View', icon: ChefHat },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = perspective === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onPerspectiveChange(id)}
                  className={`font-mono-hud flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition ${
                    active
                      ? id === 'dadi'
                        ? 'bg-amber-500 text-slate-950'
                        : id === 'cook'
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-100 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
