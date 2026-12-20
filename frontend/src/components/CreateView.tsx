import { useEffect, useRef, useState } from 'react';
import {
  Video,
  AudioLines,
  Mic,
  Square,
  UploadCloud,
  Sparkles,
  Loader2,
  AlertCircle,
  ImagePlus,
  CheckCircle2,
} from 'lucide-react';
import type { AwsStatus, MediaType, RecipeSession } from '../types';
import { analyzeSession, formatTime, requestS3UploadUrl, uploadMediaFile } from '../lib/api';
import {
  buildClientFallbackSession,
  extractKeyframesFromVideo,
  fileToCompactDataUrl,
  readAudioMetadataAndWaveform,
} from '../lib/videoFrames';

export type CreateMode = 'video' | 'audio' | 'record';

interface CreateViewProps {
  initialMode?: CreateMode;
  awsStatus: AwsStatus;
  onSessionCreated: (session: RecipeSession) => void;
}

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
}

const CHAI_PRESET = `[00:04] Ek pan mein paani aur thoda sa adrak koot ke daal do.
[00:14] Do chutki bhar elaichi daal ke ubaalo jab tak khushboo aane lage.
[00:24] Ab chai patti aur apne hisaab se cheeni daalo.
[00:34] Jab rang badal jaaye tab doodh daal dena.
[00:44] Dheemi aanch pe itna pakao ki upar chamak aur jhaag aa jaaye.`;

const HALWA_PRESET = `[00:08] Kadhai mein bas thoda sa ghee daal do.
[00:20] Gajar daal ke bhuno jab tak rang badal jaaye.
[00:34] Doodh daal do itna ki gajar halka doob jaayein.
[00:46] Jab khushboo aane lage tab ek mutthi khoya aur thoda ghee aur daal do.`;

export function CreateView({ initialMode = 'video', awsStatus, onSessionCreated }: CreateViewProps) {
  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [recordKind, setRecordKind] = useState<'audio' | 'video'>('audio');

  const [title, setTitle] = useState('');
  const [cookName, setCookName] = useState('Dadi / Nani');
  const [language, setLanguage] = useState('Hinglish (hi-IN / en-IN)');
  const [servings, setServings] = useState(4);
  const [transcript, setTranscript] = useState('');

  const [mediaFile, setMediaFile] = useState<Blob | null>(null);
  const [mediaFilename, setMediaFilename] = useState('');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [durationSec, setDurationSec] = useState(48);
  const [frames, setFrames] = useState<string[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);

  const [processing, setProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [error, setError] = useState('');

  // Live MediaRecorder state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRef = useRef<SpeechRecLike | null>(null);
  const recStartRef = useRef<number>(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      speechRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setRecSeconds(Math.floor((Date.now() - recStartRef.current) / 1000));
    }, 300);
    return () => window.clearInterval(id);
  }, [recording]);

  const resetMedia = () => {
    setMediaFile(null);
    setMediaFilename('');
    setMediaPreviewUrl('');
    setFrames([]);
    setPeaks([]);
    setStatusNote('');
    setError('');
  };

  const handleVideoFile = async (file: File | null) => {
    if (!file) return;
    resetMedia();
    setProcessing(true);
    setMediaFile(file);
    setMediaFilename(file.name);
    try {
      const [vid, aud] = await Promise.all([
        extractKeyframesFromVideo(file, 6),
        readAudioMetadataAndWaveform(file, 52),
      ]);
      setMediaPreviewUrl(vid.objectUrl);
      setDurationSec(vid.durationSec);
      setFrames(vid.frames);
      setPeaks(aud.peaks);
      const presign = await requestS3UploadUrl(file.name, file.type || 'video/mp4');
      setStatusNote(
        presign.enabled
          ? `Extracted ${vid.frames.length} keyframes & waveform. S3 ready (${presign.mode}).`
          : `Extracted ${vid.frames.length} real keyframes & decoded waveform locally.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read video file.');
    } finally {
      setProcessing(false);
    }
  };

  const handleAudioFile = async (file: File | null) => {
    if (!file) return;
    resetMedia();
    setProcessing(true);
    setMediaFile(file);
    setMediaFilename(file.name);
    try {
      const aud = await readAudioMetadataAndWaveform(file, 52);
      setMediaPreviewUrl(aud.objectUrl);
      setDurationSec(aud.durationSec);
      setPeaks(aud.peaks);
      setStatusNote(`Decoded ${aud.durationSec}s audio waveform cleanly. Add an optional dish photo below if you have one.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode audio file.');
    } finally {
      setProcessing(false);
    }
  };

  const handleOptionalPhoto = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await fileToCompactDataUrl(file, 720);
      setFrames((prev) => [...prev.slice(0, 5), dataUrl]);
    } catch {
      setError('Could not load that image.');
    }
  };

  const startLiveRecording = async () => {
    setError('');
    setStatusNote('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not allow mic/camera recording on this address. Try Chrome on localhost or upload a file.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: recordKind === 'video' ? { facingMode: 'environment' } : false,
      });
      streamRef.current = stream;
      if (recordKind === 'video' && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.play().catch(() => {});
      }

      chunksRef.current = [];
      const preferredMime =
        recordKind === 'video'
          ? MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        speechRef.current?.stop();
        const mime = recorder.mimeType || (recordKind === 'video' ? 'video/webm' : 'audio/webm');
        const blob = new Blob(chunksRef.current, { type: mime });
        const ext = recordKind === 'video' ? 'webm' : 'webm';
        const name = `recording-${Date.now()}.${ext}`;
        setMediaFile(blob);
        setMediaFilename(name);
        setProcessing(true);
        try {
          if (recordKind === 'video') {
            const [vid, aud] = await Promise.all([
              extractKeyframesFromVideo(blob, 6),
              readAudioMetadataAndWaveform(blob, 52),
            ]);
            setMediaPreviewUrl(vid.objectUrl);
            setDurationSec(vid.durationSec);
            setFrames(vid.frames);
            setPeaks(aud.peaks);
            setStatusNote(`Captured ${vid.durationSec}s video with ${vid.frames.length} keyframes.`);
          } else {
            const aud = await readAudioMetadataAndWaveform(blob, 52);
            setMediaPreviewUrl(aud.objectUrl);
            setDurationSec(aud.durationSec);
            setPeaks(aud.peaks);
            setStatusNote(`Captured ${aud.durationSec}s voice note with real waveform.`);
          }
        } catch {
          setMediaPreviewUrl(URL.createObjectURL(blob));
          setDurationSec(Math.max(3, recSeconds));
          setStatusNote('Recording saved — add or review the spoken lines below before analyzing.');
        } finally {
          setProcessing(false);
        }
      };

      recStartRef.current = Date.now();
      setRecSeconds(0);
      recorder.start(250);
      setRecording(true);

      // Best-effort live SpeechRecognition (Chrome/Edge) to auto-fill Hinglish transcript
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecLike;
        webkitSpeechRecognition?: new () => SpeechRecLike;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.lang = language.includes('Hindi') || language.includes('Hinglish') ? 'hi-IN' : 'en-IN';
          rec.continuous = true;
          rec.interimResults = false;
          rec.onresult = (ev) => {
            const elapsed = Math.floor((Date.now() - recStartRef.current) / 1000);
            const lines: string[] = [];
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              if (ev.results[i].isFinal) {
                lines.push(`[${formatTime(elapsed)}] ${ev.results[i][0].transcript.trim()}`);
              }
            }
            if (lines.length) {
              setTranscript((prev) => (prev ? `${prev}\n${lines.join('\n')}` : lines.join('\n')));
            }
          };
          rec.onerror = () => {};
          rec.start();
          speechRef.current = rec;
          setStatusNote('Recording live + auto-transcribing speech…');
        } catch {
          setStatusNote('Recording live (auto-transcription unavailable; you can type lines after stopping).');
        }
      } else {
        setStatusNote('Recording live (your browser lacks live speech-to-text; type/paste lines after stopping).');
      }
    } catch {
      setError('Microphone or camera permission was denied.');
    }
  };

  const stopLiveRecording = () => {
    setRecording(false);
    recorderRef.current?.stop();
  };

  const loadPreset = (kind: 'video' | 'audio') => {
    resetMedia();
    if (kind === 'audio') {
      setMode('audio');
      setTitle("Nani's Masala Chai (Voice Note)");
      setCookName('Nani');
      setServings(2);
      setDurationSec(48);
      setTranscript(CHAI_PRESET);
      setStatusNote('Audio preset loaded — click Analyze to see how voice-only notes turn into steps.');
    } else {
      setMode('video');
      setTitle("Dadi's Halwa Practice Clip");
      setCookName('Dadi');
      setServings(4);
      setDurationSec(60);
      setTranscript(HALWA_PRESET);
      setStatusNote('Video preset loaded — click Analyze to run Strands Agents cue alignment.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !transcript.trim()) {
      setError('Please enter a recipe name and at least one spoken line (or record live).');
      return;
    }
    setError('');
    setSubmitting(true);

    const effectiveMediaType: MediaType =
      mode === 'audio' || (mode === 'record' && recordKind === 'audio')
        ? 'audio'
        : mediaFile || mode === 'video'
          ? 'video'
          : 'text';

    try {
      let persistedUrl = '';
      if (mediaFile && awsStatus.backendConnected) {
        const up = await uploadMediaFile(mediaFile, mediaFilename || `clip.${effectiveMediaType === 'audio' ? 'webm' : 'mp4'}`);
        if (up) persistedUrl = up.url;
      }

      const finalVideoUrl = effectiveMediaType === 'video' ? persistedUrl || mediaPreviewUrl : '';
      const finalAudioUrl = effectiveMediaType === 'audio' ? persistedUrl || mediaPreviewUrl : '';

      if (awsStatus.backendConnected) {
        const created = await analyzeSession({
          title,
          cookName,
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
            cookName,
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
      setError(err instanceof Error ? err.message : 'Failed to analyze recording.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-white">Create a Recipe Guide</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Upload a cooking video, drop a WhatsApp audio note, or record straight from your device.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => loadPreset('audio')}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
          >
            Load audio sample
          </button>
          <button
            type="button"
            onClick={() => loadPreset('video')}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
          >
            Load video sample
          </button>
        </div>
      </div>

      {/* 3-way clean input selector */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5">
        {(
          [
            { id: 'video', label: 'Upload Video', sub: 'MP4 · WebM · MOV', icon: Video },
            { id: 'audio', label: 'Upload Audio', sub: 'MP3 · WAV · M4A · OGG', icon: AudioLines },
            { id: 'record', label: 'Record Live', sub: 'Mic or camera', icon: Mic },
          ] as const
        ).map(({ id, label, sub, icon: Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (recording) stopLiveRecording();
                setMode(id);
              }}
              className={`flex flex-col items-center gap-1 rounded-xl px-3 py-3 text-center transition ${
                active ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="text-xs font-semibold sm:text-sm">{label}</span>
              <span className={`hidden text-[11px] sm:inline ${active ? 'text-zinc-900/80' : 'text-zinc-500'}`}>
                {sub}
              </span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="surface-card space-y-6 rounded-2xl p-6 sm:p-8">
        {/* Media Drop / Record Zone */}
        {mode === 'video' && (
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.02] px-6 py-9 text-center transition hover:border-amber-400/50 hover:bg-white/[0.04]">
            <UploadCloud className="h-8 w-8 text-amber-400" />
            <span className="mt-3 text-sm font-medium text-white">
              {mediaFilename ? `Selected: ${mediaFilename} (${durationSec}s)` : 'Choose a cooking video clip'}
            </span>
            <span className="mt-1 text-xs text-zinc-400">
              Extracts real keyframes &amp; decodes audio waveform automatically.
            </span>
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              onChange={(e) => handleVideoFile(e.target.files?.[0] || null)}
            />
          </label>
        )}

        {mode === 'audio' && (
          <div className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-400/35 bg-emerald-500/[0.03] px-6 py-9 text-center transition hover:border-emerald-400/60 hover:bg-emerald-500/[0.06]">
              <AudioLines className="h-8 w-8 text-emerald-400" />
              <span className="mt-3 text-sm font-medium text-white">
                {mediaFilename ? `Selected: ${mediaFilename} (${durationSec}s)` : 'Choose an audio file or WhatsApp voice note'}
              </span>
              <span className="mt-1 text-xs text-zinc-400">
                Supports MP3, WAV, M4A, OGG, OPUS, AAC, and WebM audio.
              </span>
              <input
                type="file"
                accept="audio/*,.opus,.m4a,.ogg"
                className="sr-only"
                onChange={(e) => handleAudioFile(e.target.files?.[0] || null)}
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.07]">
              <ImagePlus className="h-4 w-4 text-amber-400" />
              Optional: attach a photo of how the dish should look
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => handleOptionalPhoto(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        )}

        {mode === 'record' && (
          <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center">
            <div className="inline-flex rounded-xl border border-white/10 bg-black/30 p-1">
              <button
                type="button"
                disabled={recording}
                onClick={() => setRecordKind('audio')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  recordKind === 'audio' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-300'
                }`}
              >
                Voice Note (Audio)
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={() => setRecordKind('video')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  recordKind === 'video' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300'
                }`}
              >
                Camera + Mic (Video)
              </button>
            </div>

            {recordKind === 'video' && (
              <video
                ref={liveVideoRef}
                muted
                playsInline
                className="mx-auto aspect-video max-h-60 w-full max-w-md rounded-xl border border-white/10 bg-black object-cover"
              />
            )}

            <div className="flex flex-col items-center gap-3">
              <div className="font-mono-num text-2xl font-semibold text-white">
                {formatTime(recSeconds)}
              </div>
              {!recording ? (
                <button
                  type="button"
                  onClick={startLiveRecording}
                  className="inline-flex items-center gap-2 rounded-full bg-rose-500 px-6 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-rose-400"
                >
                  <Mic className="h-4 w-4" />
                  Start {recordKind === 'video' ? 'video' : 'voice'} recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveRecording}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Stop &amp; keep clip
                </button>
              )}
              <p className="text-xs text-zinc-400">
                In Chrome/Edge, live speech-to-text auto-fills timestamps while you talk.
              </p>
            </div>
          </div>
        )}

        {/* Live Feedback Strip */}
        {processing && (
          <div className="flex items-center gap-2 text-sm text-amber-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing media locally…
          </div>
        )}
        {statusNote && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            {statusNote}
          </div>
        )}

        {/* Extracted frames preview */}
        {frames.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {frames.map((src, i) => (
              <img
                key={i}
                src={src}
                alt={`Captured frame ${i + 1}`}
                className="aspect-video w-full rounded-lg border border-white/10 object-cover"
              />
            ))}
          </div>
        )}

        {/* Decoded audio preview */}
        {mediaPreviewUrl && (mode === 'audio' || (mode === 'record' && recordKind === 'audio')) && (
          <audio controls src={mediaPreviewUrl} className="w-full" />
        )}

        {/* Minimal clean metadata fields */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Dish name</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dadi's Methi Thepla"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Who taught it?</span>
            <input
              value={cookName}
              onChange={(e) => setCookName(e.target.value)}
              placeholder="e.g., Dadi / Maa"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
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
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Spoken commentary */}
        <label className="block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              Spoken lines (paste from voice note / Transcribe, or record live above)
            </span>
            <span className="font-mono-num text-[11px] text-zinc-500">Optional [MM:SS]</span>
          </div>
          <textarea
            rows={5}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="[00:05] Kadhai mein thoda sa ghee daal do...&#10;[00:18] Jab khushboo aane lage tab doodh daalna."
            className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
          />
        </label>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || recording}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3.5 text-sm font-semibold text-zinc-950 shadow-[0_8px_28px_-8px_rgba(245,158,11,0.55)] transition hover:bg-amber-400 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {awsStatus.backendConnected ? 'Analyze with AWS Strands Agents' : 'Analyze in Browser Preview'}
        </button>
      </form>
    </div>
  );
}
