import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  Film,
  AudioLines,
  ImagePlus,
  RotateCcw,
  ShieldCheck,
  Volume2,
  X,
  Scale,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import type { AmbiguityCue, RecipeSession, RecipeStage } from '../types';
import { formatTime, speakWithPollyOrBrowser } from '../lib/api';
import { fileToCompactDataUrl } from '../lib/videoFrames';
import { MediaStage } from './MediaStage';

interface WorkspaceViewProps {
  sessions: RecipeSession[];
  session: RecipeSession;
  onSelectSession: (id: string) => void;
  onToggleStage: (stageId: string) => void;
  onVerifyCue: (
    cueId: string,
    patch: { estimatedMeasure: string; beginnerTranslation: string; humanNote: string; status: AmbiguityCue['status'] },
  ) => Promise<void>;
  onAttachPhoto: (stageId: string, dataUrl: string) => Promise<void>;
  onDeleteSession: (id: string) => void;
  servings: number;
  onServingsChange: (n: number) => void;
}

type WorkspaceTab = 'guide' | 'ingredients' | 'details';

function parseTimerSec(label: string): number {
  const secMatch = label.match(/(\d+)\s*s(?:ec)?\b/i);
  if (secMatch) return Math.max(15, parseInt(secMatch[1], 10));
  const minMatch = label.match(/(\d+)\s*m(?:in)?\b/i);
  if (minMatch) return Math.max(60, parseInt(minMatch[1], 10) * 60);
  const plain = label.match(/(\d+)/);
  return plain ? Math.max(60, parseInt(plain[1], 10) * 60) : 180;
}

export function WorkspaceView({
  sessions,
  session,
  onSelectSession,
  onToggleStage,
  onVerifyCue,
  onAttachPhoto,
  onDeleteSession,
  servings,
  onServingsChange,
}: WorkspaceViewProps) {
  const [tab, setTab] = useState<WorkspaceTab>('guide');
  const [currentTime, setCurrentTime] = useState<number>(session.cues[0]?.timestampSec ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(session.cues[0]?.id ?? null);

  const [timerLeft, setTimerLeft] = useState(180);
  const [timerRunning, setTimerRunning] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');

  const [editing, setEditing] = useState(false);
  const [draftMeasure, setDraftMeasure] = useState('');
  const [draftTip, setDraftTip] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Reset playback state when switching recipes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(session.cues[0]?.timestampSec ?? 0);
    setSelectedCueId(session.cues[0]?.id ?? null);
    setTab('guide');
  }, [session.id]);

  const activeStage: RecipeStage =
    session.stages.find((s) => currentTime >= s.startSec && currentTime < s.endSec) ||
    session.stages[session.stages.length - 1] ||
    session.stages[0];

  const stageCues = session.cues.filter((c) => c.stageId === activeStage.id);
  const activeCue: AmbiguityCue | null =
    (selectedCueId && stageCues.find((c) => c.id === selectedCueId)) ||
    session.cues.find((c) => currentTime >= c.timestampSec - 1 && currentTime <= c.endSec + 1) ||
    stageCues[0] ||
    null;

  useEffect(() => {
    setTimerRunning(false);
    setTimerLeft(parseTimerSec(activeStage.durationLabel));
  }, [activeStage.id, activeStage.durationLabel]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerLeft((p) => {
        if (p <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return p - 1;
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

  const completedCount = session.stages.filter((s) => s.completed).length;
  const progressPct = Math.round((completedCount / Math.max(session.stages.length, 1)) * 100);
  const ratio = Math.max(servings, 1) / Math.max(session.baseServings, 1);

  const goStageIndex = (idx: number) => {
    const safe = Math.max(0, Math.min(idx, session.stages.length - 1));
    const stg = session.stages[safe];
    setCurrentTime(stg.startSec + 0.5);
    const c = session.cues.find((x) => x.stageId === stg.id);
    setSelectedCueId(c?.id ?? null);
  };

  const handleReadAloud = async () => {
    const text = activeCue
      ? `${activeStage.title}. Watch for ${activeCue.vaguePhrase}. ${activeCue.beginnerTranslation}`
      : `${activeStage.title}. ${activeStage.keyVisualCheck}`;
    setVoiceNote('Speaking…');
    const src = await speakWithPollyOrBrowser(text);
    setVoiceNote(src === 'polly' ? 'Polly voice' : src === 'browser' ? 'Browser voice' : 'Unavailable');
    window.setTimeout(() => setVoiceNote(''), 3000);
  };

  const handleConfirmCue = async (cue: AmbiguityCue) => {
    setSaving(true);
    try {
      await onVerifyCue(cue.id, {
        estimatedMeasure: cue.estimatedMeasure,
        beginnerTranslation: cue.beginnerTranslation,
        humanNote: cue.humanNote || 'Confirmed during kitchen review.',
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

  const handleAddStagePhoto = async (file: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compact = await fileToCompactDataUrl(file, 480);
      await onAttachPhoto(activeStage.id, compact);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const isAudioSession = session.mediaType === 'audio';
  const currentIndex = session.stages.findIndex((s) => s.id === activeStage.id);

  return (
    <div className="space-y-6 pb-10">
      {/* Calm Header Row */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-5 md:flex-row md:items-end">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-xs font-medium text-zinc-200">
              {isAudioSession ? (
                <AudioLines className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Film className="h-3.5 w-3.5 text-amber-400" />
              )}
              {isAudioSession ? 'Audio Note' : 'Video Clip'}
            </span>
            <span className="text-xs text-zinc-400">{session.dataLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl text-white sm:text-4xl">{session.title}</h1>
            {sessions.length > 1 && (
              <div className="relative">
                <select
                  aria-label="Switch recipe"
                  value={session.id}
                  onChange={(e) => onSelectSession(e.target.value)}
                  className="appearance-none rounded-lg border border-white/10 bg-white/[0.04] py-1.5 pl-3 pr-8 text-xs font-medium text-zinc-200 hover:border-white/20 focus:outline-none"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id} className="bg-zinc-900">
                      {s.mediaType === 'audio' ? 'Audio · ' : 'Video · '}
                      {s.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              </div>
            )}
            <button
              type="button"
              aria-label={`Delete ${session.title}`}
              onClick={() => onDeleteSession(session.id)}
              className="rounded-lg border border-white/10 p-2 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <p className="text-sm text-zinc-400">
            {session.cookName} → {session.recordedFor} · {session.totalPrepLabel}
          </p>
        </div>

        {/* Clean 3-tab switcher (progressive disclosure) */}
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {(
            [
              { id: 'guide', label: 'Step-by-Step' },
              { id: 'ingredients', label: `Ingredients (${session.ingredients.length})` },
              { id: 'details', label: 'Transcript & AWS' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === item.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Minimal Stepper Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>
            {completedCount} of {session.stages.length} steps finished
          </span>
          <span className="font-mono-num">{progressPct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 pt-1">
          {session.stages.map((stg, idx) => {
            const active = stg.id === activeStage.id;
            const hasOpenCue = session.cues.some((c) => c.stageId === stg.id && c.status === 'needs-check');
            return (
              <button
                key={stg.id}
                type="button"
                onClick={() => {
                  goStageIndex(idx);
                  setTab('guide');
                }}
                className={`relative flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : stg.completed
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                }`}
              >
                {stg.completed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <span className="font-mono-num text-[11px]">{stg.index}</span>
                )}
                <span>{stg.shortTitle}</span>
                {hasOpenCue && !stg.completed && (
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" title="Needs quick check" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: GUIDE — Balanced 2-Column Layout with generous breathing room */}
      {tab === 'guide' && (
        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <MediaStage
            session={session}
            currentTime={currentTime}
            isPlaying={isPlaying}
            activeStage={activeStage}
            activeCue={activeCue}
            onTimeUpdate={setCurrentTime}
            onTogglePlay={(next) => setIsPlaying((p) => (next === undefined ? !p : next))}
            onSeek={(sec) => setCurrentTime(sec)}
            onSelectCue={(c) => setSelectedCueId(c.id)}
          />

          {/* Single Focus Step Card */}
          <div className="surface-card flex flex-col justify-between gap-6 rounded-2xl p-6">
            <div className="space-y-5">
              {/* Step heading */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-amber-400">
                    Step {activeStage.index} of {session.stages.length} · {activeStage.durationLabel} · {activeStage.flameLevel} heat
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
                    {activeStage.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleStage(activeStage.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    activeStage.completed
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/15 bg-white/[0.04] text-zinc-200 hover:border-emerald-400/50'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {activeStage.completed ? 'Done' : 'Mark done'}
                </button>
              </div>

              {/* Main readable instruction */}
              <p className="text-[15px] leading-relaxed text-zinc-200">{activeStage.keyVisualCheck}</p>

              {/* Visual Reference (shows Before -> Target for video, or Add Photo for audio-only) */}
              {activeStage.frameUrl ? (
                <div className="grid grid-cols-2 gap-3">
                  {activeCue?.previousFrameUrl && activeCue.previousFrameUrl !== activeStage.frameUrl && (
                    <figure className="overflow-hidden rounded-xl border border-white/10">
                      <img
                        src={activeCue.previousFrameUrl}
                        alt="Before this step"
                        className="aspect-video w-full object-cover opacity-80"
                      />
                      <figcaption className="bg-black/40 px-2.5 py-1 text-[11px] text-zinc-400">Before</figcaption>
                    </figure>
                  )}
                  <figure
                    className={`overflow-hidden rounded-xl border border-amber-500/35 ${
                      !activeCue?.previousFrameUrl || activeCue.previousFrameUrl === activeStage.frameUrl
                        ? 'col-span-2'
                        : ''
                    }`}
                  >
                    <img
                      src={activeCue?.frameUrl || activeStage.frameUrl}
                      alt={activeStage.title}
                      className="aspect-video w-full object-cover"
                    />
                    <figcaption className="bg-black/40 px-2.5 py-1 text-[11px] font-medium text-amber-300">
                      Target look
                    </figcaption>
                  </figure>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-3.5 transition hover:border-amber-400/45 hover:bg-white/[0.04]">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-zinc-300">
                      <ImagePlus className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-medium text-zinc-200">
                        {uploadingPhoto ? 'Saving photo…' : 'Add a reference photo for this step'}
                      </div>
                      <div className="text-xs text-zinc-400">
                        Optional — turns this audio note step into a visual guide.
                      </div>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handleAddStagePhoto(e.target.files?.[0] || null)}
                  />
                </label>
              )}

              {/* Focused Watch-Out / Cue card */}
              {activeCue ? (
                <div
                  className={`rounded-2xl border p-4 ${
                    activeCue.status === 'family-verified'
                      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      : 'border-rose-500/30 bg-rose-500/[0.06]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        activeCue.status === 'family-verified'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {activeCue.status === 'family-verified' ? (
                        <>
                          <ShieldCheck className="h-3 w-3" /> Verified
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3 w-3" /> Needs quick check
                        </>
                      )}
                    </span>

                    {!editing && (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                    )}
                  </div>

                  {stageCues.length > 1 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {stageCues.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCueId(c.id);
                            setCurrentTime(c.timestampSec);
                          }}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                            c.id === activeCue.id
                              ? 'bg-white text-zinc-950'
                              : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                          }`}
                        >
                          “{c.vaguePhrase}”
                        </button>
                      ))}
                    </div>
                  )}

                  {editing ? (
                    <div className="mt-3 space-y-3">
                      <label className="block">
                        <span className="text-xs text-zinc-400">Exact measure or visual cue</span>
                        <input
                          value={draftMeasure}
                          onChange={(e) => setDraftMeasure(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs text-zinc-400">Beginner instruction</span>
                        <textarea
                          rows={2}
                          value={draftTip}
                          onChange={(e) => setDraftTip(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs text-zinc-400">Note (optional)</span>
                        <input
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="e.g., Tested with mom's steel spoon"
                          className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleSaveEdit}
                          className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          Save &amp; Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-300"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      <p className="text-sm text-zinc-300">
                        Heard <span className="font-medium text-white">“{activeCue.vaguePhrase}”</span> →{' '}
                        <strong className="text-amber-300">{activeCue.estimatedMeasure}</strong>
                      </p>
                      <p className="text-sm leading-relaxed text-zinc-200">{activeCue.beginnerTranslation}</p>
                      {activeCue.humanNote && (
                        <p className="text-xs text-emerald-300">Note: {activeCue.humanNote}</p>
                      )}
                      {activeCue.status !== 'family-verified' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleConfirmCue(activeCue)}
                          className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Confirm this measure
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-sm text-zinc-400">
                  Tip: {activeStage.dontSkipWarning}
                </div>
              )}
            </div>

            {/* Clean Bottom Controls: Timer, Read Aloud, Prev/Next */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReadAloud}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
                >
                  <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                  {voiceNote || 'Read aloud'}
                </button>

                <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs">
                  <Clock className="h-3.5 w-3.5 text-zinc-400" />
                  <span className="font-mono-num text-zinc-100">{formatTime(timerLeft)}</span>
                  <button
                    type="button"
                    onClick={() => setTimerRunning((v) => !v)}
                    className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-white/15"
                  >
                    {timerRunning ? 'Stop' : 'Start'}
                  </button>
                  <button
                    type="button"
                    aria-label="Reset timer"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerLeft(parseTimerSec(activeStage.durationLabel));
                    }}
                    className="text-zinc-400 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex <= 0}
                  onClick={() => goStageIndex(currentIndex - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 disabled:opacity-35"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= session.stages.length - 1}
                  onClick={() => goStageIndex(currentIndex + 1)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 disabled:opacity-35"
                >
                  Next <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INGREDIENTS (clean focused view) */}
      {tab === 'ingredients' && (
        <div className="surface-card mx-auto max-w-3xl rounded-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-5">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-semibold text-white">
                <Scale className="h-5 w-5 text-amber-400" />
                Scaled Ingredients
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Scales proportionally by serving count using arithmetic.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
              {[2, 4, 6, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onServingsChange(n)}
                  className={`font-mono-num rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    servings === n ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-white/[0.06]">
            {session.ingredients.map((ing) => (
              <li key={ing.id} className="flex items-start justify-between gap-4 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-medium text-white">{ing.name}</span>
                    <span className="text-xs text-zinc-400">{ing.hindiName}</span>
                    {ing.vaguePhrase && (
                      <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300">
                        “{ing.vaguePhrase}”
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">{ing.note}</p>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono-num text-sm font-semibold text-amber-300">
                    {Math.round(ing.baseGramsOrMl * ratio * 10) / 10} {ing.unit}
                  </div>
                  {servings === session.baseServings && (
                    <div className="mt-0.5 text-xs text-zinc-400">{ing.displayApprox}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB 3: TRANSCRIPT & AWS TRACE */}
      {tab === 'details' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="surface-card rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-white">Timestamped Cues</h2>
            <p className="mt-1 text-xs text-zinc-400">Click any line to jump straight to that moment.</p>
            <div className="mt-4 space-y-2.5">
              {session.cues.map((cue) => (
                <button
                  key={cue.id}
                  type="button"
                  onClick={() => {
                    setCurrentTime(cue.timestampSec);
                    setSelectedCueId(cue.id);
                    setTab('guide');
                  }}
                  className="block w-full rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-left transition hover:border-amber-500/40"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num text-amber-400">{formatTime(cue.timestampSec)}</span>
                    <span className="text-zinc-400">
                      {cue.status === 'family-verified' ? 'Verified' : `${Math.round(cue.confidence * 100)}% confidence`}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-100">&ldquo;{cue.spokenHindi}&rdquo;</p>
                  <p className="mt-1 text-xs text-zinc-400">{cue.visualEvidence}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-white">Strands Agents Audit Trace</h2>
            <p className="mt-1 text-xs text-zinc-400">{session.awsContext.strandsModel}</p>
            <ol className="mt-4 space-y-2.5">
              {session.trace.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white">{ev.step}</span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                        {ev.agent}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">{ev.detail}</p>
                  </div>
                  <span className="font-mono-num text-xs text-zinc-500">{ev.latencyMs}ms</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

