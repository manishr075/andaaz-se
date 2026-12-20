import { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipForward, Gauge, Radio, AlertCircle } from 'lucide-react';
import type { AmbiguityCue, RecipeSession, RecipeStage } from '../types';
import { formatTime } from '../lib/api';

interface DadiCapturePaneProps {
  session: RecipeSession;
  currentTime: number;
  isPlaying: boolean;
  activeStage: RecipeStage;
  activeCue: AmbiguityCue | null;
  onTimeUpdate: (sec: number) => void;
  onTogglePlay: (next?: boolean) => void;
  onSeek: (sec: number) => void;
  onSelectCue: (cue: AmbiguityCue) => void;
}

export function DadiCapturePane({
  session,
  currentTime,
  isPlaying,
  activeStage,
  activeCue,
  onTimeUpdate,
  onTogglePlay,
  onSeek,
  onSelectCue,
}: DadiCapturePaneProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Sync imperative play/pause with state
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !session.videoUrl) return;
    if (isPlaying) {
      v.play().catch(() => {
        onTogglePlay(false);
      });
    } else {
      v.pause();
    }
  }, [isPlaying, session.videoUrl]);

  // Sync seeks initiated from buttons/waveform
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !session.videoUrl) return;
    if (Math.abs(v.currentTime - currentTime) > 0.75) {
      v.currentTime = Math.min(currentTime, v.duration || currentTime);
    }
  }, [currentTime, session.videoUrl]);

  // Fallback timer when playing a session without a video file
  useEffect(() => {
    if (session.videoUrl || !isPlaying) return;
    const id = window.setInterval(() => {
      onTimeUpdate(currentTime + 0.25 >= session.videoDurationSec ? 0 : currentTime + 0.25);
    }, 250);
    return () => window.clearInterval(id);
  }, [session.videoUrl, isPlaying, currentTime, session.videoDurationSec, onTimeUpdate]);

  const cycleSpeed = () => {
    const next = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 0.75 : 1;
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const jumpNextCue = () => {
    if (!session.cues.length) return;
    const sorted = [...session.cues].sort((a, b) => a.timestampSec - b.timestampSec);
    const next = sorted.find((c) => c.timestampSec > currentTime + 0.5) || sorted[0];
    onSelectCue(next);
    onSeek(next.timestampSec);
  };

  const duration = Math.max(session.videoDurationSec, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / duration) * 100));

  const renderHighlightedExcerpt = () => {
    const line = activeCue ? activeCue.spokenHindi : activeStage.transcriptExcerpt;
    if (!activeCue) return <span>{line}</span>;
    const phrase = activeCue.vaguePhrase.split(' + ')[0];
    const idx = line.toLowerCase().indexOf(phrase.toLowerCase());
    if (idx === -1) return <span>{line}</span>;
    return (
      <>
        {line.slice(0, idx)}
        <mark className="rounded bg-rose-500/35 px-1 py-0.5 text-rose-100 ring-1 ring-rose-400/60">
          {line.slice(idx, idx + phrase.length)}
        </mark>
        {line.slice(idx + phrase.length)}
      </>
    );
  };

  return (
    <div className="hud-panel hud-panel-amber flex flex-col overflow-hidden rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-400/15 bg-slate-950/60 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-hud rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950">
            CAM-01
          </span>
          <span className="text-xs font-semibold tracking-wide text-amber-100">Dadi&apos;s Moment (Capture &amp; Sync)</span>
        </div>
        <span className="font-mono-hud flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
          <Radio className="h-3 w-3 text-amber-400" />
          {session.language}
        </span>
      </div>

      {/* Video / Visual Stage with tactical HUD overlays */}
      <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
        {session.videoUrl ? (
          <video
            ref={videoRef}
            src={session.videoUrl}
            poster={activeStage.frameUrl}
            playsInline
            muted
            onTimeUpdate={(e) => onTimeUpdate((e.target as HTMLVideoElement).currentTime)}
            onEnded={() => onTogglePlay(false)}
            className="h-full w-full object-cover"
          />
        ) : (
          <img src={activeStage.frameUrl} alt={activeStage.title} className="h-full w-full object-cover" />
        )}

        {/* Corner targeting brackets */}
        <div className="pointer-events-none absolute left-3 top-3 h-4 w-4 border-l-2 border-t-2 border-amber-400/80" />
        <div className="pointer-events-none absolute right-3 top-3 h-4 w-4 border-r-2 border-t-2 border-amber-400/80" />
        <div className="pointer-events-none absolute bottom-16 left-3 h-4 w-4 border-b-2 border-l-2 border-cyan-400/70" />
        <div className="pointer-events-none absolute bottom-16 right-3 h-4 w-4 border-b-2 border-r-2 border-cyan-400/70" />

        {/* Top-left floating status chip */}
        <div className="absolute left-5 top-5 flex items-center gap-2 rounded-md border border-slate-300/20 bg-slate-950/75 px-2.5 py-1 backdrop-blur-md">
          <span className={`h-1.5 w-1.5 rounded-full ${isPlaying ? 'animate-pulse-ring bg-rose-400' : 'bg-amber-400'}`} />
          <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-wider text-slate-100">
            {activeStage.code} · {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>

        {/* Top-right floating Heat/Flame Radar mini-HUD (CampusEvac minimap echo) */}
        <div className="absolute right-5 top-5 w-36 rounded-md border border-cyan-400/40 bg-slate-950/80 p-2 backdrop-blur-md">
          <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-cyan-300">
            <span className="font-mono-hud">Flame Radar</span>
            <Gauge className="h-3 w-3" />
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xs font-bold text-white">{activeStage.flameLevel}</span>
            <span className="font-mono-hud text-[10px] text-amber-300">{activeStage.heatPercent}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-amber-400 to-rose-500 transition-all duration-300"
              style={{ width: `${activeStage.heatPercent}%` }}
            />
          </div>
        </div>

        {/* Bottom live caption pill with highlighted vague cue */}
        <div className="absolute inset-x-4 bottom-3 flex flex-col items-center gap-1.5">
          {activeCue && (
            <span className="font-mono-hud inline-flex items-center gap-1 rounded-full border border-rose-400/60 bg-rose-950/90 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-rose-200 backdrop-blur-md">
              <AlertCircle className="h-2.5 w-2.5" />
              Gesture Cue Flagged · {activeCue.status.replace('-', ' ')}
            </span>
          )}
          <p className="max-w-[94%] rounded-lg border border-slate-400/20 bg-slate-950/88 px-3.5 py-2 text-center text-xs leading-snug text-slate-100 shadow-lg backdrop-blur-md sm:text-[13px]">
            {renderHighlightedExcerpt()}
          </p>
        </div>
      </div>

      {/* Controls + Cue-synced Waveform */}
      <div className="space-y-3 p-4">
        {/* Waveform bar scrubber */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">
              Audio ↔ Gesture Timeline (click any spike to jump)
            </span>
            <div className="font-mono-hud flex items-center gap-3 text-[9px] uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-rose-500" /> Ambiguous
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-emerald-400" /> Verified
              </span>
            </div>
          </div>

          <div
            className="relative flex h-14 cursor-pointer items-end gap-[3px] overflow-hidden rounded-lg border border-slate-400/15 bg-slate-950/80 px-2 py-2"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              onSeek(ratio * duration);
            }}
          >
            {session.waveformPeaks.map((peak, i) => {
              const barSec = (i / session.waveformPeaks.length) * duration;
              const matchedCue = session.cues.find((c) => barSec >= c.timestampSec - 0.8 && barSec <= c.endSec);
              const passed = barSec <= currentTime;
              let colorClass = passed ? 'bg-cyan-400/85' : 'bg-slate-600/60';
              if (matchedCue) {
                colorClass =
                  matchedCue.status === 'family-verified'
                    ? 'bg-emerald-400'
                    : matchedCue.status === 'aligned'
                      ? 'bg-cyan-300'
                      : 'bg-rose-500';
              }
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-sm transition-all duration-150 ${colorClass}`}
                  style={{ height: `${Math.max(16, Math.round(peak * 100))}%` }}
                  title={matchedCue ? `${formatTime(barSec)} — "${matchedCue.vaguePhrase}"` : formatTime(barSec)}
                />
              );
            })}

            {/* Playhead line */}
            <div
              className="pointer-events-none absolute inset-y-0 w-[2px] bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
              style={{ left: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Transport buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTogglePlay()}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play Clip'}
            </button>
            <button
              type="button"
              onClick={jumpNextCue}
              className="flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/12 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Next “thoda sa” Cue
            </button>
          </div>

          <button
            type="button"
            onClick={cycleSpeed}
            className="font-mono-hud rounded-lg border border-slate-500/30 bg-slate-900/70 px-2.5 py-2 text-[11px] font-semibold text-slate-200 hover:border-cyan-400/50"
          >
            {playbackRate}× SPEED
          </button>
        </div>

        {/* Quick cue chips */}
        {session.cues.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {session.cues.map((cue) => {
              const selected = activeCue?.id === cue.id;
              const tone =
                cue.status === 'family-verified'
                  ? 'border-emerald-400/50 bg-emerald-500/12 text-emerald-200'
                  : cue.status === 'aligned'
                    ? 'border-cyan-400/45 bg-cyan-500/12 text-cyan-200'
                    : 'border-rose-400/50 bg-rose-500/12 text-rose-200';
              return (
                <button
                  key={cue.id}
                  type="button"
                  onClick={() => {
                    onSelectCue(cue);
                    onSeek(cue.timestampSec);
                  }}
                  className={`font-mono-hud rounded-md border px-2 py-1 text-[10px] transition ${tone} ${
                    selected ? 'ring-2 ring-white/50' : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  {formatTime(cue.timestampSec)} · “{cue.vaguePhrase}”
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
