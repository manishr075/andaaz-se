import { CheckCircle2, Circle, AlertTriangle, Scale } from 'lucide-react';
import type { RecipeSession, RecipeStage } from '../types';
import { formatTime } from '../lib/api';

interface StageChecklistRailProps {
  session: RecipeSession;
  activeStageId: string;
  servings: number;
  onSelectStage: (stage: RecipeStage) => void;
  onServingsChange: (servings: number) => void;
}

export function StageChecklistRail({
  session,
  activeStageId,
  servings,
  onSelectStage,
  onServingsChange,
}: StageChecklistRailProps) {
  const ratio = Math.max(servings, 1) / Math.max(session.baseServings, 1);

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[1.45fr_1fr]">
      {/* Stages Objectives Grid (CampusEvac OBJECTIVES panel) */}
      <div className="hud-panel rounded-xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
              Cooking Objectives
            </span>
            <h3 className="text-sm font-bold text-white">Timeline Checkpoints</h3>
          </div>
          <span className="font-mono-hud text-[10px] text-slate-400">
            {session.stages.filter((s) => s.completed).length} / {session.stages.length} COMPLETE
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {session.stages.map((stg) => {
            const active = stg.id === activeStageId;
            const stageCues = session.cues.filter((c) => c.stageId === stg.id);
            const openFlags = stageCues.filter((c) => c.status === 'needs-check').length;

            return (
              <button
                key={stg.id}
                type="button"
                onClick={() => onSelectStage(stg)}
                className={`flex flex-col items-start gap-2 rounded-lg border p-2.5 text-left transition ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-500/12 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                    : stg.completed
                      ? 'border-emerald-500/35 bg-emerald-500/8 hover:border-emerald-400/55'
                      : 'border-slate-500/20 bg-slate-950/55 hover:border-slate-400/45'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {stg.completed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Circle className={`h-3.5 w-3.5 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                    )}
                    <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      {stg.code} · {formatTime(stg.startSec)}
                    </span>
                  </div>
                  {openFlags > 0 && (
                    <span className="font-mono-hud inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      {openFlags}
                    </span>
                  )}
                </div>

                <div className="flex w-full items-center gap-2.5">
                  <img
                    src={stg.frameUrl}
                    alt={stg.title}
                    className="h-10 w-14 shrink-0 rounded object-cover ring-1 ring-slate-500/30"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-50">{stg.title}</div>
                    <div className="font-mono-hud text-[9px] uppercase text-slate-400">
                      {stg.durationLabel} · {stg.flameLevel}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Deterministic Ingredient Scaler ("code decides numbers") */}
      <div className="hud-panel rounded-xl p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono-hud flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-amber-300">
              <Scale className="h-3 w-3" />
              Deterministic Scaler
            </span>
            <h3 className="text-sm font-bold text-white">Ingredients (exact math, zero LLM)</h3>
          </div>

          <div className="flex items-center gap-1 rounded-md border border-slate-500/25 bg-slate-950/75 p-0.5">
            {[2, 4, 6, 8].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onServingsChange(n)}
                className={`font-mono-hud rounded px-2 py-1 text-[10px] font-bold transition ${
                  servings === n ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <ul className="space-y-1.5">
          {session.ingredients.map((ing) => {
            const rawScaled = Math.round(ing.baseGramsOrMl * ratio * 10) / 10;
            return (
              <li
                key={ing.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-500/15 bg-slate-950/55 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-100">{ing.name}</span>
                    {ing.vaguePhrase && (
                      <span className="font-mono-hud rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] text-rose-300">
                        “{ing.vaguePhrase}”
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-400">{ing.hindiName}</p>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono-hud text-xs font-bold text-cyan-300">
                    {rawScaled} {ing.unit}
                  </div>
                  {servings === session.baseServings && (
                    <div className="text-[10px] text-slate-400">{ing.displayApprox}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
