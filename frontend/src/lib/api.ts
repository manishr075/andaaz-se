import type { AmbiguityCue, AwsStatus, MediaType, RecipeSession } from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function fetchAwsStatus(): Promise<AwsStatus> {
  try {
    const res = await fetch(`${API_BASE}/api/aws/status`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as AwsStatus;
  } catch {
    return {
      backendConnected: false,
      mode: 'demo',
      strandsInstalled: false,
      strandsVersion: 'offline',
      bedrockConfigured: false,
      awsCredentialsPresent: false,
      localstackDetected: false,
      s3Bucket: 'browser-only',
      dynamoTable: 'browser-localStorage',
      region: 'ap-south-1',
      pollyAvailable: false,
      transcribeAvailable: false,
      disclaimer:
        'Static browser preview (API offline). Start FastAPI + Strands Agents locally (`uv run uvicorn app.main:app --port 8000`) or set VITE_API_URL.',
    };
  }
}

export async function fetchSessions(): Promise<RecipeSession[] | null> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions`);
    if (!res.ok) return null;
    const data = (await res.json()) as { sessions: RecipeSession[] };
    return data.sessions;
  } catch {
    return null;
  }
}

export interface AnalyzePayload {
  title: string;
  cookName: string;
  transcriptText: string;
  durationSec: number;
  frameUrls: string[];
  language: string;
  servings: number;
  videoUrl?: string;
  audioUrl?: string;
  mediaType: MediaType;
  waveformPeaks?: number[];
}

export async function uploadMediaFile(
  file: Blob,
  filename: string,
): Promise<{ url: string; mediaType: string; s3Uri?: string | null } | null> {
  try {
    const fd = new FormData();
    fd.append('file', file, filename);
    const res = await fetch(`${API_BASE}/api/sessions/upload-media`, {
      method: 'POST',
      body: fd,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url: string; mediaType: string; s3Uri?: string | null };
    return {
      url: data.url.startsWith('http') ? data.url : `${API_BASE}${data.url}`,
      mediaType: data.mediaType,
      s3Uri: data.s3Uri,
    };
  } catch {
    return null;
  }
}

export async function deleteSessionApi(sessionId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions/${sessionId}`, { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function startTranscribeApi(s3Uri: string, languageCode = 'auto'): Promise<{
  enabled: boolean;
  jobName?: string;
  status?: string;
  message?: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/transcribe/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ s3Uri, languageCode }),
    });
    if (!res.ok) return { enabled: false, message: `HTTP ${res.status}` };
    return await res.json();
  } catch {
    return { enabled: false, message: 'Transcribe endpoint unreachable.' };
  }
}

export async function pollTranscribeApi(jobName: string): Promise<{
  enabled: boolean;
  status?: string;
  timestampedText?: string;
  failureReason?: string;
  message?: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/transcribe/${encodeURIComponent(jobName)}`);
    if (!res.ok) return { enabled: false, status: 'FAILED', message: `HTTP ${res.status}` };
    return await res.json();
  } catch {
    return { enabled: false, status: 'FAILED', message: 'Polling failed.' };
  }
}

export async function analyzeSession(payload: AnalyzePayload): Promise<RecipeSession> {
  const res = await fetch(`${API_BASE}/api/sessions/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Analyze API returned ${res.status}`);
  return (await res.json()) as RecipeSession;
}

export async function attachStagePhotoApi(
  sessionId: string,
  stageId: string,
  frameUrl: string,
): Promise<RecipeSession | null> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/stages/${stageId}/photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frameUrl }),
    });
    if (!res.ok) return null;
    return (await res.json()) as RecipeSession;
  } catch {
    return null;
  }
}

export async function verifyCueApi(
  sessionId: string,
  cueId: string,
  body: { estimatedMeasure?: string; beginnerTranslation?: string; humanNote?: string; status: AmbiguityCue['status'] },
): Promise<RecipeSession | null> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/cues/${cueId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as RecipeSession;
  } catch {
    return null;
  }
}

export async function toggleStageApi(sessionId: string, stageId: string): Promise<RecipeSession | null> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/stages/${stageId}/toggle`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    return (await res.json()) as RecipeSession;
  } catch {
    return null;
  }
}

export async function requestS3UploadUrl(filename: string, contentType: string): Promise<{
  enabled: boolean;
  mode: string;
  uploadUrl?: string;
  playbackUrl?: string;
  s3Uri?: string;
  message?: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/sessions/upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, contentType }),
    });
    if (!res.ok) return { enabled: false, mode: 'error', message: `HTTP ${res.status}` };
    return await res.json();
  } catch {
    return { enabled: false, mode: 'offline', message: 'Backend offline; using browser storage.' };
  }
}

export async function speakWithPollyOrBrowser(text: string): Promise<'polly' | 'browser' | 'unsupported'> {
  try {
    const res = await fetch(`${API_BASE}/api/polly/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (res.ok && res.headers.get('content-type')?.includes('audio')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      await audio.play();
      audio.onended = () => URL.revokeObjectURL(url);
      return 'polly';
    }
  } catch {
    // Explicit fallback to browser SpeechSynthesis below
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
    return 'browser';
  }
  return 'unsupported';
}
