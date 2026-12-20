import { useEffect, useState } from 'react';
import {
  Video,
  AudioLines,
  UploadCloud,
  ArrowRight,
  Loader2,
  AlertCircle,
  ImagePlus,
  CheckCircle2,
  FileText,
  Cloud,
} from 'lucide-react';
import type { AwsStatus, MediaType, RecipeSession } from '../types';
import {
  analyzeSession,
  pollTranscribeApi,
  requestS3UploadUrl,
  startTranscribeApi,
  uploadMediaFile,
} from '../lib/api';
import {
  buildClientFallbackSession,
  extractKeyframesFromVideo,
  fileToCompactDataUrl,
  readAudioMetadataAndWaveform,
} from '../lib/videoFrames';

export type CreateMode = 'video' | 'audio';

interface CreateViewProps {
  initialMode?: CreateMode;
  awsStatus: AwsStatus;
  onSessionCreated: (session: RecipeSession) => void;
}

function parseSubtitleFileToText(raw: string): string {
  // Clean .srt / .vtt cues into [MM:SS] lines; leave plain .txt as-is
  if (!raw.includes('-->')) return raw.trim();
  const blocks = raw.replace(/\r/g, '').split(/\n\n+/);
  const lines: string[] = [];
  for (const block of blocks) {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean);
    const tsIdx = rows.findIndex((r) => r.includes('-->'));
    if (tsIdx === -1) continue;
    const match = rows[tsIdx].match(/(?:(\d{2}):)?(\d{2}):(\d{2})/);
    const mm = match ? (match[1] ? Number(match[1]) * 60 + Number(match[2]) : Number(match[2])) : 0;
    const ss = match ? Number(match[3]) : 0;
    const text = rows.slice(tsIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (text) {
      lines.push(`[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}] ${text}`);
    }
  }
  return lines.join('\n');
}

export function CreateView({ initialMode = 'video', awsStatus, onSessionCreated }: CreateViewProps) {
  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [title, setTitle] = useState('');
  const [cookName, setCookName] = useState('');
  const [language, setLanguage] = useState('Hinglish (hi-IN / en-IN)');
  const [servings, setServings] = useState(4);
  const [transcript, setTranscript] = useState('');

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [durationSec, setDurationSec] = useState(30);
  const [frames, setFrames] = useState<string[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [uploadedS3Uri, setUploadedS3Uri] = useState<string | null>(null);
  const [persistedPlayUrl, setPersistedPlayUrl] = useState<string>('');

  const [processing, setProcessing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const resetMedia = () => {
    setMediaFile(null);
    setMediaPreviewUrl('');
    setFrames([]);
    setPeaks([]);
    setUploadedS3Uri(null);
    setPersistedPlayUrl('');
    setStatusNote('');
    setError('');
  };

  const handleVideoFile = async (file: File | null) => {
    if (!file) return;
    resetMedia();
    setProcessing(true);
    setMediaFile(file);
    try {
      const [vid, aud] = await Promise.all([
        extractKeyframesFromVideo(file, 6),
        readAudioMetadataAndWaveform(file, 52),
      ]);
      setMediaPreviewUrl(vid.objectUrl);
      setDurationSec(vid.durationSec);
      setFrames(vid.frames);
      setPeaks(aud.peaks);
      setStatusNote(`Extracted ${vid.frames.length} keyframes and audio waveform (${vid.durationSec}s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read video file on this device.');
    } finally {
      setProcessing(false);
    }
  };

  const handleAudioFile = async (file: File | null) => {
    if (!file) return;
    resetMedia();
    setProcessing(true);
    setMediaFile(file);
    try {
      const aud = await readAudioMetadataAndWaveform(file, 52);
      setMediaPreviewUrl(aud.objectUrl);
      setDurationSec(aud.durationSec);
      setPeaks(aud.peaks);
      setStatusNote(`Audio ready (${aud.durationSec}s) with decoded waveform.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode this audio file.');
    } finally {
      setProcessing(false);
    }
  };

  const handleOptionalPhoto = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await fileToCompactDataUrl(file, 480);
      setFrames((prev) => [...prev.slice(0, 5), dataUrl]);
    } catch {
      setError('Could not load that image.');
    }
  };

  const handleTranscriptFile = async (file: File | null) => {
    if (!file) return;
    try {
      const raw = await file.text();
      setTranscript(parseSubtitleFileToText(raw));
      setStatusNote(`Loaded transcript from ${file.name}.`);
    } catch {
      setError('Could not read transcript file.');
    }
  };

  const uploadOnce = async (file: File): Promise<{ playUrl: string; s3Uri: string | null }> => {
    if (persistedPlayUrl || uploadedS3Uri) {
      return { playUrl: persistedPlayUrl, s3Uri: uploadedS3Uri };
    }
    // Prefer direct browser PUT to S3 presigned URL (avoids API Gateway's 10 MB body limit for phone videos)
    const presign = await requestS3UploadUrl(file.name, file.type || 'application/octet-stream');
    if (presign.enabled && presign.uploadUrl && presign.s3Uri) {
      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (putRes.ok) {
        const playUrl = presign.playbackUrl || presign.uploadUrl.split('?')[0];
        setUploadedS3Uri(presign.s3Uri);
        setPersistedPlayUrl(playUrl);
        return { playUrl, s3Uri: presign.s3Uri };
      }
    }
    // Local FastAPI fallback when S3 isn't configured
    const up = await uploadMediaFile(file, file.name);
    if (up) {
      setPersistedPlayUrl(up.url);
      if (up.s3Uri) setUploadedS3Uri(up.s3Uri);
      return { playUrl: up.url, s3Uri: up.s3Uri || null };
    }
    return { playUrl: '', s3Uri: null };
  };

  const languageToTranscribeCode = (langLabel: string): string => {
    if (langLabel.toLowerCase().includes('english (en-in)')) return 'en-IN';
    if (langLabel.toLowerCase().includes('hinglish')) return 'auto';
    return 'hi-IN';
  };

  const handleAutoTranscribeAws = async () => {
    if (!mediaFile) {
      setError('Upload a video or audio file first.');
      return;
    }
    setError('');
    setTranscribing(true);
    try {
      setStatusNote('Uploading file to Amazon S3…');
      const uploaded = await uploadOnce(mediaFile);
      if (!uploaded.s3Uri) {
        setError('Amazon S3 + Transcribe are not configured yet. Add AWS credentials in backend/.env (or paste/import a transcript below).');
        return;
      }
      setStatusNote('Starting Amazon Transcribe job…');
      const start = await startTranscribeApi(uploaded.s3Uri, languageToTranscribeCode(language));
      if (!start.enabled || !start.jobName) {
        setError(start.message || 'Could not start Amazon Transcribe.');
        return;
      }
      for (let i = 0; i < 24; i++) {
        setStatusNote(`Transcribing on AWS (${start.status || 'IN_PROGRESS'})…`);
        await new Promise((r) => window.setTimeout(r, 5000));
        const res = await pollTranscribeApi(start.jobName);
        if (res.status === 'COMPLETED' && res.timestampedText) {
          setTranscript(res.timestampedText);
          setStatusNote('Transcript ready from Amazon Transcribe.');
          return;
        }
        if (res.status === 'FAILED' || res.status === 'UNAVAILABLE') {
          setError(res.failureReason || res.message || 'Transcribe job failed.');
          return;
        }
      }
      setError('Transcribe is still running in AWS — try again in a minute.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter the dish name.');
      return;
    }
    if (!mediaFile && !transcript.trim()) {
      setError('Upload a video/audio file or paste the spoken recipe lines.');
      return;
    }
    if (!transcript.trim()) {
      setError('Add the spoken lines below, import an .srt/.txt file, or run Auto-Transcribe when AWS is connected.');
      return;
    }

    setError('');
    setSubmitting(true);
    const effectiveMediaType: MediaType = mode === 'audio' ? 'audio' : mediaFile ? 'video' : 'text';

    try {
      let persistedUrl = persistedPlayUrl;
      if (mediaFile && awsStatus.backendConnected && !persistedUrl) {
        const up = await uploadOnce(mediaFile);
        persistedUrl = up.playUrl;
      }

      const finalVideoUrl = effectiveMediaType === 'video' ? persistedUrl || mediaPreviewUrl : '';
      const finalAudioUrl = effectiveMediaType === 'audio' ? persistedUrl || mediaPreviewUrl : '';

      if (awsStatus.backendConnected) {
        const created = await analyzeSession({
          title,
          cookName: cookName || 'Family Cook',
          transcriptText: transcript,
          durationSec,
          frameUrls: frames,
          language,
          servings,
          videoUrl: finalVideoUrl,
          audioUrl: finalAudioUrl,
          mediaType: effectiveMediaType,
          waveformPeaks: peaks,
        });
        onSessionCreated(created);
      } else {
        onSessionCreated(
          buildClientFallbackSession({
            title,
            cookName: cookName || 'Family Cook',
            transcriptText: transcript,
            durationSec,
            frameUrls: frames,
            language,
            servings,
            videoUrl: finalVideoUrl,
            audioUrl: finalAudioUrl,
            mediaType: effectiveMediaType,
            waveformPeaks: peaks,
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create recipe guide.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-8">
      <div>
        <h1 className="font-display text-3xl text-white sm:text-4xl">Upload a Family Recipe</h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Pick a video clip or audio note directly from your phone gallery, WhatsApp downloads, or computer.
        </p>
      </div>

      {/* Clean 2-way selector (no live mic) */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5">
        {(
          [
            { id: 'video', label: 'Upload Video', sub: 'MP4 · MOV · WebM', icon: Video },
            { id: 'audio', label: 'Upload Audio', sub: 'MP3 · WAV · M4A · OGG', icon: AudioLines },
          ] as const
        ).map(({ id, label, sub, icon: Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id !== mode) resetMedia();
                setMode(id);
              }}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-2.5 text-center transition ${
                active ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-white/[0.05]'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon className="h-4 w-4" />
                {label}
              </span>
              <span className={`text-[11px] ${active ? 'text-zinc-900/80' : 'text-zinc-500'}`}>{sub}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="surface-card space-y-6 rounded-2xl p-5 sm:p-8">
        {/* Mobile-friendly file picker */}
        {mode === 'video' ? (
          <label className="flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.02] px-5 py-8 text-center transition hover:border-amber-400/50 hover:bg-white/[0.04]">
            <UploadCloud className="h-8 w-8 text-amber-400" />
            <span className="mt-3 text-sm font-medium text-white">
              {mediaFile ? `${mediaFile.name} (${durationSec}s)` : 'Tap to choose a video clip'}
            </span>
            <span className="mt-1 text-xs text-zinc-400">Works from iPhone/Android gallery or desktop</span>
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              onChange={(e) => handleVideoFile(e.target.files?.[0] || null)}
            />
          </label>
        ) : (
          <div className="space-y-3">
            <label className="flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-400/35 bg-emerald-500/[0.03] px-5 py-8 text-center transition hover:border-emerald-400/60 hover:bg-emerald-500/[0.06]">
              <AudioLines className="h-8 w-8 text-emerald-400" />
              <span className="mt-3 text-sm font-medium text-white">
                {mediaFile ? `${mediaFile.name} (${durationSec}s)` : 'Tap to choose an audio file or voice note'}
              </span>
              <span className="mt-1 text-xs text-zinc-400">MP3, WAV, M4A, OGG, OPUS, AAC, or WebM</span>
              <input
                type="file"
                accept="audio/*,.opus,.m4a,.ogg"
                className="sr-only"
                onChange={(e) => handleAudioFile(e.target.files?.[0] || null)}
              />
            </label>

            <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.07]">
              <ImagePlus className="h-4 w-4 text-amber-400" />
              Optional: attach dish photo(s)
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => handleOptionalPhoto(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        )}

        {processing && (
          <div className="flex items-center gap-2 text-sm text-amber-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing file…
          </div>
        )}

        {statusNote && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            {statusNote}
          </div>
        )}

        {frames.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {frames.map((src, i) => (
              <img
                key={i}
                src={src}
                alt={`Frame ${i + 1}`}
                className="aspect-video w-full rounded-lg border border-white/10 object-cover"
              />
            ))}
          </div>
        )}

        {mediaPreviewUrl && mode === 'audio' && <audio controls src={mediaPreviewUrl} className="w-full" />}

        {/* Details */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Dish name</span>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dadi's Gajar ka Halwa"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Who shared this recipe?</span>
            <input
              value={cookName}
              onChange={(e) => setCookName(e.target.value)}
              placeholder="e.g., Dadi / Maa / Nani"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
            >
              <option className="bg-zinc-900">Hinglish (hi-IN / en-IN)</option>
              <option className="bg-zinc-900">Hindi (hi-IN)</option>
              <option className="bg-zinc-900">English (en-IN)</option>
              <option className="bg-zinc-900">Punjabi / Hinglish</option>
              <option className="bg-zinc-900">Gujarati / Hinglish</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Servings</span>
            <input
              type="number"
              min={1}
              max={24}
              value={servings}
              onChange={(e) => setServings(Number(e.target.value) || 4)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Spoken transcript + AWS Transcribe trigger + .srt/.vtt/.txt import */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-300">Spoken commentary / transcript</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/[0.08]">
                <FileText className="h-3.5 w-3.5 text-zinc-400" />
                Import .srt / .txt
                <input
                  type="file"
                  accept=".srt,.vtt,.txt"
                  className="sr-only"
                  onChange={(e) => handleTranscriptFile(e.target.files?.[0] || null)}
                />
              </label>

              {mediaFile && (
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={handleAutoTranscribeAws}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-60"
                >
                  {transcribing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5" />}
                  {awsStatus.transcribeAvailable ? 'Auto-Transcribe (AWS)' : 'Auto-Transcribe (needs AWS)'}
                </button>
              )}
            </div>
          </div>

          <textarea
            rows={5}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Paste what was said in the clip (optional [MM:SS] timestamps), import a .srt/.txt file, or click Auto-Transcribe once AWS is connected."
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

      <button
          type="submit"
          disabled={submitting || transcribing}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          {awsStatus.backendConnected ? 'Analyze & Save Recipe' : 'Analyze Locally'}
        </button>
      </form>
    </div>
  );
}
