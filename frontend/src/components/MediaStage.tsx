import { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, SkipForward, AudioLines, Film } from 'lucide-react';
import type { AmbiguityCue, RecipeSession, RecipeStage } from '../types';
import { formatTime } from '../lib/api';

interface MediaStageProps {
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

export function MediaStage({
  session,
  currentTime,
  isPlaying,
  activeStage,
  activeCue,
  onTimeUpdate,
  onTogglePlay,
  onSeek,
  onSelectCue,
}: MediaStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);

  const isVideo = session.mediaType !== 'audio' && Boolean(session.videoUrl);
  const hasRealAudio = Boolean(session.audioUrl);
  const duration = Math.max(session.videoDurationSec, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / duration) * 100));

  // Sync play/pause for video or audio element
  useEffect(() => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.play().catch(() => onTogglePlay(false));
    } else {
      el.pause();
    }
  }, [isPlaying, isVideo, session.videoUrl, session.audioUrl]);

  // Sync manual seeks
  useEffect(() => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el) return;
    if (Math.abs(el.currentTime - currentTime) > 0.75) {
      el.currentTime = Math.min(currentTime, el.duration || currentTime);
    }
  }, [currentTime, isVideo]);

  // Simulated clock fallback when a session has neither video nor audio file (text-only preset)
  useEffect(() => {
    if (isVideo || hasRealAudio || !isPlaying) return;
    const id = window.setInterval(() => {
      onTimeUpdate(currentTime + 0.25 >= duration ? 0 : currentTime + 0.25);
    }, 250);
    return () => window.clearInterval(id);
  }, [isVideo, hasRealAudio, isPlaying, currentTime, duration, onTimeUpdate]);

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 0.75 : 1;
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const toggleMute = () => {
    setMuted((m) => {
      const next = !m;
      if (videoRef.current) videoRef.current.muted = next;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  };

  const jumpNextCue = () => {
    if (!session.cues.length) return;
    const sorted = [...session.cues].sort((a, b) => a.timestampSec - b.timestampSec);
    const next = sorted.find((c) => c.timestampSec > currentTime + 0.5) || sorted[0];
    onSelectCue(next);
    onSeek(next.timestampSec);
  };

  const spokenLine = activeCue ? activeCue.spokenHindi : activeStage.transcriptExcerpt;

  const renderQuote = () => {
    if (!activeCue) return spokenLine;
    const phrase = activeCue.vaguePhrase.split(' + ')[0];
    const idx = spokenLine.toLowerCase().indexOf(phrase.toLowerCase());
    if (idx === -1) return spokenLine;
    return (
      <>
        {spokenLine.slice(0, idx)}
        <mark className="rounded bg-amber-400/25 px-1 text-amber-200">{spokenLine.slice(idx, idx + phrase.length)}</mark>
        {spokenLine.slice(idx + phrase.length)}
      </>
    );
  };

  return (
    <div className="surface-card flex flex-col overflow-hidden rounded-2xl">
      {/* Main Media Area — adapts naturally between Video and Audio Story Mode */}
      {isVideo ? (
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <video
            ref={videoRef}
            src={session.videoUrl}
            poster={activeStage.frameUrl || undefined}
            playsInline
            muted={muted}
            onTimeUpdate={(e) => onTimeUpdate((e.target as HTMLVideoElement).currentTime)}
            onEnded={() => onTogglePlay(false)}
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-5 pb-4 pt-12">
            <p className="text-center text-sm leading-snug text-zinc-50 drop-shadow">{renderQuote()}</p>
          </div>
          <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-zinc-100 backdrop-blur-md">
            <Film className="h-3.5 w-3.5 text-amber-400" />
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>
      ) : (
        <div className="audio-ambient relative flex min-h-[280px] flex-col justify-between p-6 sm:p-8">
          {hasRealAudio && (
            <audio
              ref={audioRef}
              src={session.audioUrl}
              muted={muted}
              onTimeUpdate={(e) => onTimeUpdate((e.target as HTMLAudioElement).currentTime)}
              onEnded={() => onTogglePlay(false)}
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1 text-xs font-medium text-zinc-100">
              <AudioLines className="h-3.5 w-3.5 text-emerald-400" />
              {hasRealAudio ? 'Audio Voice Note' : 'Transcript Audio Mode'}
            </span>
            <span className="font-mono-num text-xs text-zinc-300">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="my-6">
            {activeCue && (
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-amber-300">
                Spoken cue · “{activeCue.vaguePhrase}”
              </p>
            )}
            <blockquote className="font-display text-3xl leading-snug text-white sm:text-4xl">
              &ldquo;{renderQuote()}&rdquo;
            </blockquote>
            {activeCue && (
              <p className="mt-2 text-sm text-zinc-300">{activeCue.spokenEnglish}</p>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className={`h-2 w-2 rounded-full ${isPlaying ? 'animate-soft-pulse bg-emerald-400' : 'bg-zinc-500'}`} />
            {hasRealAudio ? 'Playing your uploaded audio recording.' : 'Transcript-only recipe (no audio file attached).'}
          </div>
        </div>
      )}

      {/* Calm Interactive Waveform & Touch-Friendly Transport */}
      <div className="space-y-4 p-4 sm:p-5">
        <div
          role="slider"
          aria-label="Timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            onSeek(ratio * duration);
          }}
          onPointerMove={(e) => {
            if (e.buttons !== 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            onSeek(ratio * duration);
          }}
          className="relative flex h-14 cursor-pointer touch-none items-center gap-[3px] rounded-xl bg-white/[0.03] px-3 sm:h-12"
        >
          {session.waveformPeaks.map((peak, i) => {
            const barSec = (i / session.waveformPeaks.length) * duration;
            const cue = session.cues.find((c) => barSec >= c.timestampSec - 0.8 && barSec <= c.endSec);
            const passed = barSec <= currentTime;
            let barColor = passed ? 'bg-amber-400' : 'bg-white/15';
            if (cue) {
              barColor =
                cue.status === 'family-verified'
                  ? 'bg-emerald-400'
                  : cue.status === 'needs-check'
                    ? 'bg-rose-400'
                    : 'bg-amber-300';
            }
            return (
              <div
                key={i}
                className={`flex-1 rounded-full transition-colors ${barColor}`}
                style={{ height: `${Math.max(18, Math.round(peak * 82))}%` }}
                title={cue ? `${formatTime(barSec)} — “${cue.vaguePhrase}”` : formatTime(barSec)}
              />
            );
          })}
          <div
            className="pointer-events-none absolute inset-y-1.5 w-[2px] rounded-full bg-white shadow"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTogglePlay()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            {session.cues.length > 0 && (
              <button
                type="button"
                onClick={jumpNextCue}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.08]"
              >
                <SkipForward className="h-4 w-4 text-rose-400" />
                Next cue
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="rounded-lg border border-white/10 bg-white/[0.03] p-2 text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              className="font-mono-num rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              {speed}×
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

