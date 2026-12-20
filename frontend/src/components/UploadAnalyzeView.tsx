import { useState } from 'react';
import { UploadCloud, Sparkles, Video, Cloud, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import type { AwsStatus, RecipeSession } from '../types';
import { analyzeSession, requestS3UploadUrl } from '../lib/api';
import { buildClientFallbackSession, extractKeyframesFromVideo } from '../lib/videoFrames';

interface UploadAnalyzeViewProps {
  awsStatus: AwsStatus;
  onSessionCreated: (session: RecipeSession) => void;
}

const CHAI_PRESET = `[00:03] Ek pan mein do cup paani aur thoda sa adrak koot ke daal do.
[00:12] Do chutki bhar elaichi daal ke achhe se ubaal lo jab tak khushboo aane lage.
[00:22] Ab do chammach chai patti aur apne hisaab se cheeni daalo.
[00:34] Jab rang badal jaaye aur gaadha laal dikhe tab doodh daal dena.
[00:46] Dheemi aanch pe itna pakao ki upar chamak aur malai jaisa jhaag aa jaaye.`;

export function UploadAnalyzeView({ awsStatus, onSessionCreated }: UploadAnalyzeViewProps) {
  const [title, setTitle] = useState('');
  const [cookName, setCookName] = useState('Dadi / Nani');
  const [language, setLanguage] = useState('Hinglish (hi-IN / en-IN)');
  const [servings, setServings] = useState(4);
  const [transcript, setTranscript] = useState('');
  const [frames, setFrames] = useState<string[]>([]);
  const [durationSec, setDurationSec] = useState(50);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoName, setVideoName] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [s3Info, setS3Info] = useState<string>('');
  const [error, setError] = useState<string>('');

  const handleVideoFile = async (file: File | null) => {
    if (!file) return;
    setError('');
    setExtracting(true);
    setVideoName(file.name);
    setS3Info('');
    try {
      const result = await extractKeyframesFromVideo(file, 6);
      setFrames(result.frames);
      setDurationSec(result.durationSec);
      setVideoUrl(result.objectUrl);

      // Probe optional S3 presigned upload URL (honestly reports local mode when AWS isn't configured)
      const presign = await requestS3UploadUrl(file.name, file.type || 'video/mp4');
      if (presign.enabled) {
        setS3Info(`S3 ready (${presign.mode}): ${presign.s3Uri}`);
      } else {
        setS3Info(presign.message || 'Frames extracted locally inside your browser (₹0 cost).');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract frames from this video.');
    } finally {
      setExtracting(false);
    }
  };

  const loadPreset = () => {
    setTitle("Nani's Winter Masala Chai");
    setCookName('Nani (Usha Devi)');
    setServings(2);
    setDurationSec(52);
    setTranscript(CHAI_PRESET);
    setFrames([]);
    setVideoUrl('');
    setVideoName('');
    setS3Info('Preset loaded — click "Run Strands Alignment" to test live cue extraction.');
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !transcript.trim()) {
      setError('Please enter both a dish title and at least one line of spoken commentary.');
      return;
    }
    setError('');
    setAnalyzing(true);
    try {
      if (awsStatus.backendConnected) {
        const session = await analyzeSession({
          title,
          cookName,
          transcriptText: transcript,
          durationSec,
          frameUrls: frames,
          language,
          servings,
          videoUrl,
        });
        onSessionCreated(session);
      } else {
        const fallback = buildClientFallbackSession({
          title,
          cookName,
          transcriptText: transcript,
          durationSec,
          frameUrls: frames,
          language,
          servings,
          videoUrl,
        });
        onSessionCreated(fallback);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <form onSubmit={handleAnalyze} className="hud-panel space-y-4 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-amber-300">
              New Family Recording
            </span>
            <h2 className="text-lg font-bold text-white">Upload Clip &amp; Run Strands Alignment</h2>
          </div>
          <button
            type="button"
            onClick={loadPreset}
            className="font-mono-hud flex items-center gap-1.5 rounded-md border border-cyan-400/45 bg-cyan-500/12 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25"
          >
            <Sparkles className="h-3 w-3" />
            Try “Nani&apos;s Chai” Preset
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">Dish Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dadi's Methi Thepla"
              className="mt-1 w-full rounded-lg border border-slate-600/70 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">Family Cook</span>
            <input
              value={cookName}
              onChange={(e) => setCookName(e.target.value)}
              placeholder="e.g., Dadi / Maa"
              className="mt-1 w-full rounded-lg border border-slate-600/70 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">Audio Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-600/70 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            >
              <option>Hinglish (hi-IN / en-IN)</option>
              <option>Hindi (hi-IN)</option>
              <option>English (en-IN)</option>
              <option>Punjabi / Hinglish</option>
              <option>Gujarati / Hinglish</option>
            </select>
          </label>
          <label className="block">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">Base Servings</span>
            <input
              type="number"
              min={1}
              max={24}
              value={servings}
              onChange={(e) => setServings(Number(e.target.value) || 4)}
              className="mt-1 w-full rounded-lg border border-slate-600/70 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Real local video upload -> HTML5 canvas frame extraction */}
        <div>
          <span className="font-mono-hud mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
            Video Clip (Optional — real keyframes extracted in-browser via &lt;canvas&gt;)
          </span>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-cyan-400/40 bg-slate-950/55 px-4 py-6 text-center transition hover:border-cyan-300/70 hover:bg-slate-900/60">
            <UploadCloud className="h-7 w-7 text-cyan-300" />
            <span className="mt-2 text-xs font-medium text-slate-200">
              {videoName ? `Loaded: ${videoName} (${durationSec}s)` : 'Click to pick MP4 / WebM / MOV from your phone or laptop'}
            </span>
            <span className="mt-1 text-[11px] text-slate-400">
              No credit card needed — frames never leave your browser unless S3 is configured.
            </span>
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              onChange={(e) => handleVideoFile(e.target.files?.[0] || null)}
            />
          </label>

          {extracting && (
            <div className="mt-2 flex items-center gap-2 text-xs text-cyan-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Extracting 6 evenly-spaced visual keyframes…
            </div>
          )}
          {s3Info && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300">
              <Cloud className="h-3.5 w-3.5 text-amber-300" />
              {s3Info}
            </div>
          )}
        </div>

        {/* Transcript commentary */}
        <label className="block">
          <div className="flex items-center justify-between">
            <span className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-400">
              Dadi&apos;s Running Commentary (Amazon Transcribe output or paste Hinglish lines)
            </span>
            <span className="font-mono-hud text-[9px] text-slate-500">Optional [MM:SS] prefix</span>
          </div>
          <textarea
            rows={6}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="[00:05] Kadhai mein thoda sa ghee daal do...&#10;[00:22] Jab rang badal jaaye aur khushboo aane lage tab doodh daalna."
            className="font-mono-hud mt-1 w-full rounded-lg border border-slate-600/70 bg-slate-950/80 px-3 py-2.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </label>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/45 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={analyzing}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.3)] transition hover:bg-amber-400 disabled:opacity-60"
        >
          {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {awsStatus.backendConnected
            ? 'Run AWS Strands Agents Alignment'
            : 'Run Browser Preview Alignment'}
        </button>
      </form>

      {/* Right column: Extracted Keyframes + Pipeline Info */}
      <div className="space-y-4">
        <div className="hud-panel hud-panel-cyan rounded-xl p-5">
          <div className="flex items-center gap-2">
            <Video className="h-4 w-4 text-cyan-300" />
            <h3 className="text-sm font-bold text-white">Extracted Keyframes ({frames.length})</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            When you pick a video, real canvas snapshots appear here and get linked directly to every “thoda sa” or aroma cue.
          </p>

          {frames.length > 0 ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {frames.map((src, idx) => (
                <div key={idx} className="relative overflow-hidden rounded-lg border border-cyan-400/35">
                  <img src={src} alt={`Frame ${idx + 1}`} className="aspect-video w-full object-cover" />
                  <span className="font-mono-hud absolute bottom-1 left-1 rounded bg-slate-950/85 px-1.5 py-0.5 text-[9px] text-cyan-200">
                    KF-0{idx + 1}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-slate-500/20 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No video selected yet — using illustrative kitchen stills if you run the text-only preset.
            </div>
          )}
        </div>

        <div className="hud-panel rounded-xl p-5">
          <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
            What Happens Next
          </span>
          <ul className="mt-2.5 space-y-2 text-xs text-slate-200">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-white">Strands `detect_vague_phrases`</strong> catches Hinglish quantifiers (`thoda sa`, `ek mutthi`, `chutki bhar`), visual transitions (`rang badle`), and aroma cues (`khushboo`).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-white">Strands `align_cues_with_frames`</strong> pairs each timestamp with its exact frame + preceding comparison frame.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-white">Human-in-the-loop gate</strong> leaves low-confidence guesses flagged coral until a family member locks the exact spoon count.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
