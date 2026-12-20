import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Volume2,
  Timer,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import type { AmbiguityCue, RecipeStage } from '../types';
import { formatTime, speakWithPollyOrBrowser } from '../lib/api';

interface CookGuidePaneProps {
  stage: RecipeStage;
  activeCue: AmbiguityCue | null;
  stageCues: AmbiguityCue[];
  onToggleStageComplete: (stageId: string) => void;
  onSelectCue: (cue: AmbiguityCue) => void;
  onVerifyCue: (
    cueId: string,
    patch: { estimatedMeasure: string; beginnerTranslation: string; humanNote: string; status: AmbiguityCue['status'] },
  ) => Promise<void>;
}

function parseMinutesFromLabel(label: string): number {
  const m = label.match(/(\d+)/);
  if (!m) return 180;
  if (label.toLowerCase().includes('s ')) return Math.max(15, parseInt(m[1], 10));
  return Math.max(60, parseInt(m[1], 10) * 60);
}

export function CookGuidePane({
  stage,
  activeCue,
  stageCues,
  onToggleStageComplete,
  onSelectCue,
  onVerifyCue,
}: CookGuidePaneProps) {
  const [voiceStatus, setVoiceStatus] = useState<string>('');
  const [timerLeft, setTimerLeft] = useState<number>(() => parseMinutesFromLabel(stage.durationLabel));
  const [timerRunning, setTimerRunning] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draftMeasure, setDraftMeasure] = useState('');
  const [draftTip, setDraftTip] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset timer when stage changes
  useEffect(() => {
    setTimerRunning(false);
    setTimerLeft(parseMinutesFromLabel(stage.durationLabel));
  }, [stage.id, stage.durationLabel]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    setEditing(false);
    if (activeCue) {
      setDraftMeasure(activeCue.estimatedMeasure);
      setDraftTip(activeCue.beginnerTranslation);
      setDraftNote(activeCue.humanNote || '');
    }
  }, [activeCue?.id]);

  const handleSpeak = async () => {
    const text = activeCue
      ? `${stage.title}. Watch for ${activeCue.vaguePhrase}. ${activeCue.beginnerTranslation}`
      : `${stage.title}. ${stage.keyVisualCheck}`;
    setVoiceStatus('Synthesizing…');
    const source = await speakWithPollyOrBrowser(text);
    setVoiceStatus(
      source === 'polly'
        ? 'Amazon Polly (Neural)'
        : source === 'browser'
          ? 'Browser Voice (en-IN)'
          : 'Audio unavailable',
    );
    window.setTimeout(() => setVoiceStatus(''), 3500);
  };

  const handleQuickConfirm = async (cue: AmbiguityCue) => {
    setSaving(true);
    try {
      await onVerifyCue(cue.id, {
        estimatedMeasure: cue.estimatedMeasure,
        beginnerTranslation: cue.beginnerTranslation,
        humanNote: cue.humanNote || 'Confirmed on family check — matches kitchen spoon/frame.',
        status: 'family-verified',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeCue) return;
    setSaving(true);
    try {
      await onVerifyCue(activeCue.id, {
        estimatedMeasure: draftMeasure,
        beginnerTranslation: draftTip,
        humanNote: draftNote,
        status: 'family-verified',
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const cueToShow = activeCue || stageCues[0] || null;
  const isVerified = cueToShow?.status === 'family-verified';

  return (
    <div className="hud-panel hud-panel-cyan flex flex-col overflow-hidden rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-400/15 bg-slate-950/60 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-hud rounded bg-cyan-400 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950">
            COOK-POV
          </span>
          <span className="text-xs font-semibold tracking-wide text-cyan-100">First-Timer Guided View</span>
        </div>
        <div className="flex items-center gap-2">
          {voiceStatus && (
            <span className="font-mono-hud text-[10px] text-cyan-300">{voiceStatus}</span>
          )}
          <button
            type="button"
            onClick={handleSpeak}
            className="flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/12 px-2 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            <Volume2 className="h-3 w-3" />
            Read Aloud
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-4">
        {/* Stage Title + Done Toggle + Timer */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono-hud text-[10px] uppercase tracking-widest text-cyan-300">
              {stage.code} · {stage.durationLabel} · Flame: {stage.flameLevel}
            </div>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white">{stage.title}</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-500/30 bg-slate-950/80 px-2 py-1">
              <Timer className="h-3.5 w-3.5 text-amber-300" />
              <span className="font-mono-hud text-xs font-semibold text-slate-100">{formatTime(timerLeft)}</span>
              <button
                type="button"
                onClick={() => setTimerRunning((v) => !v)}
                className="font-mono-hud ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-cyan-300 hover:bg-slate-700"
              >
                {timerRunning ? 'Stop' : 'Start'}
              </button>
              <button
                type="button"
                aria-label="Reset timer"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerLeft(parseMinutesFromLabel(stage.durationLabel));
                }}
                className="rounded p-0.5 text-slate-400 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleStageComplete(stage.id)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                stage.completed
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-500/35 bg-slate-900/75 text-slate-200 hover:border-emerald-400/50'
              }`}
            >
              {stage.completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              {stage.completed ? 'Done' : 'Mark Done'}
            </button>
          </div>
        </div>

        {/* Before → After Visual Gate */}
        <div className="rounded-lg border border-slate-400/20 bg-slate-950/65 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Visual Gate · What to Look For
            </span>
            <span className="font-mono-hud text-[9px] uppercase tracking-wider text-amber-300">
              Before → Target
            </span>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="relative overflow-hidden rounded-md border border-slate-500/25">
              <img
                src={cueToShow?.previousFrameUrl || stage.frameUrl}
                alt="Before stage"
                className="aspect-video w-full object-cover opacity-80"
              />
              <span className="font-mono-hud absolute bottom-1 left-1 rounded bg-slate-950/85 px-1.5 py-0.5 text-[9px] uppercase text-slate-300">
                Before
              </span>
            </div>

            <ArrowRight className="h-4 w-4 text-cyan-400" />

            <div className="relative overflow-hidden rounded-md border-2 border-cyan-400/65 shadow-[0_0_16px_rgba(34,211,238,0.2)]">
              <img
                src={cueToShow?.frameUrl || stage.frameUrl}
                alt={stage.title}
                className="aspect-video w-full object-cover"
              />
              <span className="font-mono-hud absolute bottom-1 left-1 rounded bg-cyan-950/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-cyan-200">
                Target Cue
              </span>
            </div>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-slate-100">{stage.keyVisualCheck}</p>
          <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>{stage.dontSkipWarning}</span>
          </div>
        </div>

        {/* Cue Selector if stage has multiple cues */}
        {stageCues.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {stageCues.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCue(c)}
                className={`font-mono-hud rounded border px-2 py-1 text-[10px] transition ${
                  cueToShow?.id === c.id
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-500/30 bg-slate-900/60 text-slate-300 hover:border-slate-400'
                }`}
              >
                {formatTime(c.timestampSec)} · {c.vaguePhrase}
              </button>
            ))}
          </div>
        )}

        {/* Active Ambiguity Cue + Human-in-the-Loop Verification */}
        {cueToShow ? (
          <div
            className={`rounded-lg border p-3.5 ${
              isVerified
                ? 'border-emerald-400/50 bg-emerald-950/25'
                : cueToShow.status === 'aligned'
                  ? 'border-cyan-400/45 bg-cyan-950/20'
                  : 'border-rose-400/50 bg-rose-950/22'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono-hud rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                    isVerified
                      ? 'bg-emerald-400 text-slate-950'
                      : cueToShow.status === 'aligned'
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-rose-500 text-white'
                  }`}
                >
                  {isVerified ? 'FAMILY VERIFIED' : cueToShow.status === 'aligned' ? 'AI ALIGNED' : 'NEEDS CHECK'}
                </span>
                <span className="font-mono-hud text-[10px] text-slate-300">
                  {formatTime(cueToShow.timestampSec)} · {Math.round(cueToShow.confidence * 100)}% conf · {cueToShow.source}
                </span>
              </div>

              {!editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="font-mono-hud flex items-center gap-1 rounded border border-slate-400/30 bg-slate-900/70 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400/60"
                >
                  <Edit3 className="h-2.5 w-2.5" />
                  Edit / Override
                </button>
              )}
            </div>

            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <div className="rounded-md border border-slate-500/20 bg-slate-950/60 p-2.5">
                <div className="font-mono-hud text-[9px] uppercase tracking-wider text-rose-300">
                  Dadi Said (“{cueToShow.vaguePhrase}”)
                </div>
                <p className="mt-1 text-xs text-slate-200">&ldquo;{cueToShow.spokenHindi}&rdquo;</p>
                <p className="mt-1 text-[11px] italic text-slate-400">{cueToShow.spokenEnglish}</p>
              </div>

              <div className="rounded-md border border-cyan-500/25 bg-slate-950/60 p-2.5">
                <div className="font-mono-hud text-[9px] uppercase tracking-wider text-cyan-300">
                  Translated Measure
                </div>
                <p className="mt-1 text-sm font-bold text-white">{cueToShow.estimatedMeasure}</p>
                <p className="mt-1 text-[11px] text-slate-300">{cueToShow.visualEvidence}</p>
              </div>
            </div>

            {editing ? (
              <div className="mt-3 space-y-2 rounded-md border border-cyan-400/40 bg-slate-950/85 p-3">
                <label className="block">
                  <span className="font-mono-hud text-[9px] uppercase tracking-wider text-slate-400">
                    Exact Measure / Visual Gate
                  </span>
                  <input
                    value={draftMeasure}
                    onChange={(e) => setDraftMeasure(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono-hud text-[9px] uppercase tracking-wider text-slate-400">
                    Beginner Instruction
                  </span>
                  <textarea
                    rows={2}
                    value={draftTip}
                    onChange={(e) => setDraftTip(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono-hud text-[9px] uppercase tracking-wider text-slate-400">
                    Family Note (optional)
                  </span>
                  <input
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="e.g., Confirmed with Dadi — steel katori holds 150 g"
                    className="mt-1 w-full rounded border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveEdit}
                    className="flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save &amp; Lock as Verified
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="flex items-center gap-1 rounded-md border border-slate-600 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="flex-1 text-xs leading-relaxed text-slate-100">
                  <span className="font-semibold text-emerald-300">Do this:</span> {cueToShow.beginnerTranslation}
                  {cueToShow.humanNote && (
                    <span className="mt-1 block text-[11px] text-emerald-200/90">
                      Family note: {cueToShow.humanNote}
                    </span>
                  )}
                </p>

                {!isVerified && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleQuickConfirm(cueToShow)}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-[0_0_16px_rgba(34,197,94,0.3)] transition hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Confirm Cue
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-slate-500/20 bg-slate-950/50 p-3 text-xs text-slate-300">
            No ambiguous phrases detected in this stage — follow the visual prep reference above and move to the next checkpoint.
          </div>
        )}
      </div>
    </div>
  );
}
