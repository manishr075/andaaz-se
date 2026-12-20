/**
 * Extracts real evenly-spaced JPEG keyframe thumbnails from any user-selected video file
 * right inside the browser via HTML5 <video> + <canvas> (no upload latency or server cost).
 */
export async function extractKeyframesFromVideo(
  file: File,
  targetCount = 6,
): Promise<{ durationSec: number; frames: string[]; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Could not decode video metadata in browser.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onErr);
  });

  const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 30;
  const count = Math.max(2, Math.min(targetCount, 8));
  const width = 480;
  const ratio = video.videoHeight && video.videoWidth ? video.videoHeight / video.videoWidth : 9 / 16;
  const height = Math.round(width * ratio);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { durationSec, frames: [], objectUrl };
  }

  const frames: string[] = [];
  for (let i = 0; i < count; i++) {
    const seekSec = Math.min(Math.max(0.2, ((i + 0.5) / count) * durationSec), Math.max(durationSec - 0.1, 0));
    await new Promise<void>((resolve) => {
      const handler = () => {
        video.removeEventListener('seeked', handler);
        resolve();
      };
      video.addEventListener('seeked', handler);
      video.currentTime = seekSec;
    });
    ctx.drawImage(video, 0, 0, width, height);
    frames.push(canvas.toDataURL('image/jpeg', 0.72));
  }

  return { durationSec: Math.round(durationSec * 10) / 10, frames, objectUrl };
}

/** Deterministic client-side fallback analyzer if the user opens the static frontend without FastAPI running */
export function buildClientFallbackSession(params: {
  title: string;
  cookName: string;
  transcriptText: string;
  durationSec: number;
  frameUrls: string[];
  language: string;
  servings: number;
  videoUrl: string;
}): import('../types').RecipeSession {
  const lines = params.transcriptText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const safeDur = Math.max(params.durationSec, lines.length * 8, 12);
  const frames = params.frameUrls.length ? params.frameUrls : ['/sample/frames/stage_01_prep.jpg', '/sample/frames/stage_02_ghee.jpg'];
  const stageCount = Math.min(Math.max(frames.length, 2), 6);
  const span = safeDur / stageCount;
  const regex = /\b(thoda\s*sa|thoda|thode|ek\s*mutthi|chutki\s*bhar|andaaz\s*se|rang\s*badl|rang\s*badal|khushboo|mehak|itna\s*pakao|doob\s*jaay|a\s*little|pinch|handful|golden|fragrant)\b/i;

  const cues = lines
    .map((line, i) => {
      const m = line.match(regex);
      if (!m) return null;
      const t = Math.round(((i + 0.5) / Math.max(lines.length, 1)) * safeDur * 10) / 10;
      const fIdx = Math.min(Math.floor((t / safeDur) * frames.length), frames.length - 1);
      const stgIdx = Math.min(Math.floor(t / span), stageCount - 1);
      return {
        id: `cue-local-${i + 1}`,
        stageId: `stg-0${stgIdx + 1}`,
        timestampSec: t,
        endSec: Math.min(safeDur, t + 5),
        spokenHindi: line.replace(/^[\[(]?\d{1,2}:\d{2}[\])]?\s*[-–:]?\s*/, ''),
        spokenEnglish: `Verify '${m[0]}' visually against frame ${fIdx + 1}.`,
        vaguePhrase: m[0],
        issueType: 'unmeasured-quantity' as const,
        visualEvidence: 'Detected in browser static mode — inspect linked video frame to confirm exact spoon/texture.',
        beginnerTranslation: 'Start the Strands Agents backend for full tool trace & DynamoDB persistence, or edit & confirm manually here.',
        estimatedMeasure: 'Confirm from frame',
        confidence: 0.72,
        source: 'gesture-inferred' as const,
        status: 'needs-check' as const,
        frameUrl: frames[fIdx],
        previousFrameUrl: frames[Math.max(0, fIdx - 1)],
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const stages = Array.from({ length: stageCount }, (_, i) => ({
    id: `stg-0${i + 1}`,
    index: i + 1,
    code: `STG-0${i + 1}`,
    title: `Stage ${i + 1}: Visual Checkpoint`,
    shortTitle: `Step ${i + 1}`,
    startSec: Math.round(i * span),
    endSec: Math.round((i + 1) * span),
    durationLabel: `~${Math.max(1, Math.round(span))}s clip`,
    flameLevel: (['Prep', 'Medium', 'Medium-Low', 'Medium-Low', 'Low', 'Finish'] as const)[Math.min(i, 5)],
    heatPercent: [10, 65, 52, 48, 32, 16][Math.min(i, 5)],
    keyVisualCheck: `Match pan color & sheen to Frame ${i + 1}.`,
    dontSkipWarning: 'Confirm any coral vague cue before proceeding.',
    transcriptExcerpt: lines[Math.min(i, Math.max(0, lines.length - 1))] || `Visual frame ${i + 1}.`,
    frameUrl: frames[Math.min(i, frames.length - 1)],
    completed: false,
    cueIds: cues.filter((c) => c.stageId === `stg-0${i + 1}`).map((c) => c.id),
  }));

  return {
    id: `local-${Date.now()}`,
    title: params.title.trim() || 'Uploaded Family Recipe',
    subtitle: 'Browser-extracted preview (connect FastAPI backend for Strands Agents trace)',
    cookName: params.cookName.trim() || 'Family Cook',
    recordedFor: 'First-time cook',
    city: 'Browser Local',
    baseServings: params.servings,
    totalPrepLabel: `${stageCount} aligned stages`,
    videoDurationSec: safeDur,
    videoUrl: params.videoUrl,
    language: params.language,
    isDemoData: false,
    dataLabel: 'BROWSER PREVIEW · BACKEND OFFLINE',
    createdAt: new Date().toISOString(),
    executionMode: 'demo',
    ingredients: [
      {
        id: 'ing-local-1',
        name: 'Primary ingredients (verify on frame)',
        hindiName: 'Mukhya samagri',
        baseGramsOrMl: 500,
        unit: 'g',
        displayApprox: 'Confirm spoon/bowl size',
        vaguePhrase: cues[0]?.vaguePhrase,
        note: 'Connect the FastAPI + Strands Agents backend for automatic Indian pantry ingredient parsing.',
      },
    ],
    stages,
    cues,
    waveformPeaks: Array.from({ length: 48 }, (_, i) => Number((0.28 + ((i * 23) % 17) / 28).toFixed(2))),
    trace: [
      {
        id: 'tr-local-1',
        step: 'Browser Keyframe Extraction',
        agent: 'FrameAligner',
        detail: `Extracted ${frames.length} real keyframes via HTML5 <canvas> without uploading your video.`,
        timestamp: '00:00.20',
        status: 'ok',
        latencyMs: 200,
      },
      {
        id: 'tr-local-2',
        step: 'Offline Mode Notice',
        agent: 'PolicyCheck',
        detail: 'FastAPI backend not reachable; ran transparent client-side regex aligner. Run backend to enable Strands SDK tools.',
        timestamp: '00:00.25',
        status: 'warn',
        latencyMs: 5,
      },
    ],
    awsContext: {
      region: 'ap-south-1',
      strandsModel: 'Offline browser fallback (start backend for Strands SDK)',
    },
  };
}
