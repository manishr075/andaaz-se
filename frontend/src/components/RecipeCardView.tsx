import { Printer, Download, Copy, Check, ShieldCheck, AudioLines } from 'lucide-react';
import { useState } from 'react';
import type { RecipeSession } from '../types';
import { formatTime } from '../lib/api';

interface RecipeCardViewProps {
  session: RecipeSession;
  servings: number;
}

export function RecipeCardView({ session, servings }: RecipeCardViewProps) {
  const [copied, setCopied] = useState(false);
  const ratio = Math.max(servings, 1) / Math.max(session.baseServings, 1);

  const toMarkdown = () => {
    const ingLines = session.ingredients
      .map((i) => `- **${Math.round(i.baseGramsOrMl * ratio * 10) / 10} ${i.unit}** ${i.name} (${i.hindiName})`)
      .join('\n');
    const stepLines = session.stages
      .map((s) => `${s.index}. **${s.title}** (${s.durationLabel}, ${s.flameLevel}) — *Visual cue:* ${s.keyVisualCheck}`)
      .join('\n');
    return `# ${session.title}\n*${session.cookName} → ${session.recordedFor} (${servings} servings)*\n\n## Ingredients\n${ingLines}\n\n## Steps\n${stepLines}\n\n---\nGenerated with Andaaz Se (AWS Strands Agents · WinterHacks 2026)`;
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(toMarkdown());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.id}-recipe.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-300">
          Editorial warm-cream printable card — styled to screenshot cleanly for family WhatsApp groups or your demo video.
        </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-white/[0.08]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
      </div>

      {/* Warm cream editorial recipe card */}
      <article className="editorial-cream rounded-3xl border border-stone-300/80 p-6 shadow-2xl sm:p-10">
        <div className="flex flex-col justify-between gap-4 border-b border-stone-300 pb-6 sm:flex-row sm:items-end">
          <div>
            <div className="font-mono-num flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-700">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-600" />
              Andaaz Se · {session.mediaType === 'audio' ? 'Voice Note Archive' : 'Family Recipe Archive'}
            </div>
            <h2 className="font-display mt-2 text-5xl leading-none text-stone-900 sm:text-6xl">
              {session.title}
              <span className="text-rose-600">.</span>
            </h2>
            <p className="font-display mt-2 text-2xl italic text-stone-700">
              Every “thoda sa,” decoded from {session.cookName}&apos;s kitchen.
            </p>
          </div>

          <div className="font-mono-num space-y-1 text-right text-xs text-stone-600">
            <div>{servings} servings · {session.totalPrepLabel}</div>
            <div>{session.cues.filter((c) => c.status === 'family-verified').length}/{session.cues.length} cues verified</div>
            <div className="text-rose-700">{session.dataLabel}</div>
          </div>
        </div>

        {/* Ingredients + Steps */}
        <div className="mt-8 grid gap-10 md:grid-cols-[0.85fr_1.15fr]">
          <div>
            <h3 className="font-mono-num mb-3 text-xs font-semibold uppercase tracking-widest text-stone-500">
              01 · Ingredients ({servings} servings)
            </h3>
            <ul className="divide-y divide-stone-200 border-y border-stone-300/80">
              {session.ingredients.map((ing) => (
                <li key={ing.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <div>
                    <span className="font-semibold text-stone-900">{ing.name}</span>
                    <span className="ml-1.5 text-xs text-stone-500">({ing.hindiName})</span>
                  </div>
                  <span className="font-mono-num shrink-0 text-xs font-semibold text-stone-800">
                    {Math.round(ing.baseGramsOrMl * ratio * 10) / 10} {ing.unit}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-mono-num mb-3 text-xs font-semibold uppercase tracking-widest text-stone-500">
              02 · Step-by-Step Guide
            </h3>
            <div className="space-y-4">
              {session.stages.map((stg) => (
                <div key={stg.id} className="flex items-start gap-3.5">
                  {stg.frameUrl ? (
                    <img
                      src={stg.frameUrl}
                      alt={stg.title}
                      className="h-16 w-24 shrink-0 rounded-xl border border-stone-300 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-stone-300 bg-white/70 text-stone-500">
                      <AudioLines className="h-4 w-4 text-rose-600" />
                      <span className="font-mono-num mt-1 text-[10px]">{formatTime(stg.startSec)}</span>
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-xs font-semibold text-rose-700">
                        0{stg.index}
                      </span>
                      <span className="text-sm font-bold text-stone-900">{stg.title}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-stone-700">{stg.keyVisualCheck}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Verified cues footer */}
        <div className="mt-8 grid gap-3 border-t border-stone-300 pt-6 sm:grid-cols-2 lg:grid-cols-3">
          {session.cues.slice(0, 3).map((cue) => (
            <div key={cue.id} className="rounded-xl border border-stone-300 bg-white/80 p-3.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-mono-hud font-semibold uppercase text-rose-700">“{cue.vaguePhrase}”</span>
                {cue.status === 'family-verified' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> Verified
                  </span>
                )}
              </div>
              <div className="mt-1 text-sm font-bold text-stone-900">{cue.estimatedMeasure}</div>
              <p className="mt-1 text-[11px] leading-snug text-stone-600">{cue.beginnerTranslation}</p>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}

