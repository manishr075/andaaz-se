import { useEffect, useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import type { AmbiguityCue, AppRoute, AwsStatus, RecipeSession } from './types';
import {
  attachStagePhotoApi,
  deleteSessionApi,
  fetchAwsStatus,
  fetchSessions,
  toggleStageApi,
  verifyCueApi,
} from './lib/api';
import { TopNav } from './components/TopNav';
import { HomeView } from './components/HomeView';
import { WorkspaceView } from './components/WorkspaceView';
import { CreateView, type CreateMode } from './components/CreateView';
import { RecipeCardView } from './components/RecipeCardView';
import { ArchitectureView } from './components/ArchitectureView';
import { DemoKitView } from './components/DemoKitView';

const STORAGE_KEY = 'andaaz_se_live_sessions_v1';

const DEFAULT_STATUS: AwsStatus = {
  backendConnected: false,
  mode: 'demo',
  strandsInstalled: false,
  strandsVersion: 'checking',
  bedrockConfigured: false,
  awsCredentialsPresent: false,
  localstackDetected: false,
  s3Bucket: 'checking…',
  dynamoTable: 'browser-localStorage',
  region: 'ap-south-1',
  pollyAvailable: false,
  transcribeAvailable: false,
  disclaimer: 'Checking backend Strands Agents connection…',
};

function loadSavedSessions(): RecipeSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecipeSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [createMode, setCreateMode] = useState<CreateMode>('video');
  const [sessions, setSessions] = useState<RecipeSession[]>(loadSavedSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [awsStatus, setAwsStatus] = useState<AwsStatus>(DEFAULT_STATUS);
  const [servings, setServings] = useState<number>(4);

  const activeSession = useMemo(() => {
    if (!sessions.length) return null;
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (activeSession) setServings(activeSession.baseServings);
  }, [activeSession?.id, activeSession?.baseServings]);

  useEffect(() => {
    try {
      const lite = sessions.map((s) => ({
        ...s,
        videoUrl: s.videoUrl.startsWith('blob:') ? '' : s.videoUrl,
        audioUrl: s.audioUrl?.startsWith('blob:') ? '' : s.audioUrl,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lite));
    } catch {
      // Ignore quota exceeded
    }
  }, [sessions]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await fetchAwsStatus();
      if (cancelled) return;
      setAwsStatus(status);
      if (status.backendConnected) {
        const remote = await fetchSessions();
        if (!cancelled && remote) {
          setSessions(remote);
          if (remote[0]) setActiveSessionId((prev) => prev || remote[0].id);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSessionLocal = (updated: RecipeSession) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleToggleStage = async (stageId: string) => {
    if (!activeSession) return;
    updateSessionLocal({
      ...activeSession,
      stages: activeSession.stages.map((st) =>
        st.id === stageId ? { ...st, completed: !st.completed } : st,
      ),
    });
    if (awsStatus.backendConnected) {
      const saved = await toggleStageApi(activeSession.id, stageId);
      if (saved) updateSessionLocal(saved);
    }
  };

  const handleVerifyCue = async (
    cueId: string,
    patch: { estimatedMeasure: string; beginnerTranslation: string; humanNote: string; status: AmbiguityCue['status'] },
  ) => {
    if (!activeSession) return;
    updateSessionLocal({
      ...activeSession,
      cues: activeSession.cues.map((c) =>
        c.id === cueId
          ? {
              ...c,
              estimatedMeasure: patch.estimatedMeasure,
              beginnerTranslation: patch.beginnerTranslation,
              humanNote: patch.humanNote,
              status: patch.status,
              source: patch.status === 'family-verified' ? 'human-verified' : c.source,
              confidence: patch.status === 'family-verified' ? 1 : c.confidence,
            }
          : c,
      ),
      trace: [
        ...activeSession.trace,
        {
          id: `tr-ui-${Date.now()}`,
          step: 'Family Verification Lock-In',
          agent: 'HumanLoop',
          detail: `Cue ${cueId} verified as "${patch.estimatedMeasure}".`,
          timestamp: new Date().toTimeString().slice(0, 8),
          status: 'ok',
          latencyMs: 6,
        },
      ],
    });
    if (awsStatus.backendConnected) {
      const saved = await verifyCueApi(activeSession.id, cueId, patch);
      if (saved) updateSessionLocal(saved);
    }
  };

  const handleAttachPhoto = async (stageId: string, dataUrl: string) => {
    if (!activeSession) return;
    updateSessionLocal({
      ...activeSession,
      stages: activeSession.stages.map((st) => (st.id === stageId ? { ...st, frameUrl: dataUrl } : st)),
      cues: activeSession.cues.map((c) => (c.stageId === stageId && !c.frameUrl ? { ...c, frameUrl: dataUrl } : c)),
    });
    if (awsStatus.backendConnected) {
      const saved = await attachStagePhotoApi(activeSession.id, stageId, dataUrl);
      if (saved) updateSessionLocal(saved);
    }
  };

  const handleDeleteSession = async (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeSessionId === id) setActiveSessionId(next[0]?.id || '');
      return next;
    });
    if (awsStatus.backendConnected) {
      await deleteSessionApi(id);
    }
  };

  const handleSessionCreated = (created: RecipeSession) => {
    setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
    setActiveSessionId(created.id);
    setRoute('workspace');
  };

  const renderEmptyState = (heading: string) => (
    <div className="surface-card mx-auto my-8 max-w-lg rounded-3xl p-8 text-center">
      <h2 className="font-display text-3xl text-white">{heading}</h2>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">
        Andaaz Se starts completely clean — upload a real cooking video or audio note to build your first guide.
      </p>
      <button
        type="button"
        onClick={() => {
          setCreateMode('video');
          setRoute('create');
        }}
        className="mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
      >
        <Upload className="h-4 w-4" />
        Upload video or audio
      </button>
    </div>
  );

  const fallbackSessionForArch: RecipeSession = activeSession || {
    id: 'none',
    title: 'No recipe uploaded yet',
    subtitle: '',
    cookName: '',
    recordedFor: '',
    city: '',
    baseServings: 4,
    totalPrepLabel: '',
    videoDurationSec: 0,
    videoUrl: '',
    language: 'Hinglish',
    isDemoData: false,
    dataLabel: 'Ready',
    createdAt: '',
    executionMode: awsStatus.mode,
    ingredients: [],
    stages: [],
    cues: [],
    waveformPeaks: [],
    trace: [],
    awsContext: { region: awsStatus.region, strandsModel: 'Strands Agents SDK' },
  };

  return (
    <div className="min-h-screen bg-[#0b0d12] pb-20 text-zinc-100 md:pb-0">
      <TopNav route={route} onNavigate={setRoute} awsStatus={awsStatus} recipeCount={sessions.length} />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-5 sm:py-8">
        {route === 'home' && (
          <HomeView
            sessions={sessions}
            onOpenSession={(id) => {
              setActiveSessionId(id);
              setRoute('workspace');
            }}
            onDeleteSession={handleDeleteSession}
            onGoCreate={(m) => {
              setCreateMode(m || 'video');
              setRoute('create');
            }}
          />
        )}

        {route === 'workspace' &&
          (activeSession ? (
            <WorkspaceView
              sessions={sessions}
              session={activeSession}
              onSelectSession={(id) => setActiveSessionId(id)}
              onToggleStage={handleToggleStage}
              onVerifyCue={handleVerifyCue}
              onAttachPhoto={handleAttachPhoto}
              onDeleteSession={handleDeleteSession}
              servings={servings}
              onServingsChange={setServings}
            />
          ) : (
            renderEmptyState('Your recipe guide is empty')
          ))}

        {route === 'create' && (
          <CreateView
            initialMode={createMode}
            awsStatus={awsStatus}
            onSessionCreated={handleSessionCreated}
          />
        )}

        {route === 'card' &&
          (activeSession ? (
            <RecipeCardView session={activeSession} servings={servings} />
          ) : (
            renderEmptyState('No recipe card yet')
          ))}

        {route === 'architecture' && (
          <ArchitectureView awsStatus={awsStatus} session={fallbackSessionForArch} />
        )}

        {route === 'demo-kit' && <DemoKitView />}
      </main>

      <footer className="no-print border-t border-white/[0.06] py-6 text-center text-xs text-zinc-500">
        Andaaz Se · Built on AWS Strands Agents for WinterHacks 2026
      </footer>
    </div>
  );
}

export default App;
