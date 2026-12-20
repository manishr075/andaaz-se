import { useEffect, useMemo, useState } from 'react';
import type { AmbiguityCue, AppRoute, AwsStatus, RecipeSession } from './types';
import { SAMPLE_CHAI_AUDIO_SESSION, SAMPLE_HALWA_SESSION, SAMPLE_SESSIONS } from './data/sampleHalwa';
import { attachStagePhotoApi, fetchAwsStatus, fetchSessions, toggleStageApi, verifyCueApi } from './lib/api';
import { TopNav } from './components/TopNav';
import { HomeView } from './components/HomeView';
import { WorkspaceView } from './components/WorkspaceView';
import { CreateView, type CreateMode } from './components/CreateView';
import { RecipeCardView } from './components/RecipeCardView';
import { ArchitectureView } from './components/ArchitectureView';
import { DemoKitView } from './components/DemoKitView';

const STORAGE_KEY = 'andaaz_se_sessions_v2';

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

function loadInitialSessions(): RecipeSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SAMPLE_SESSIONS;
    const parsed = JSON.parse(raw) as RecipeSession[];
    if (!Array.isArray(parsed) || !parsed.length) return SAMPLE_SESSIONS;
    // Guarantee both sample demos exist
    const merged = [...parsed];
    for (const s of SAMPLE_SESSIONS) {
      if (!merged.some((m) => m.id === s.id)) merged.push(s);
    }
    return merged;
  } catch {
    return SAMPLE_SESSIONS;
  }
}

export function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [createMode, setCreateMode] = useState<CreateMode>('video');
  const [sessions, setSessions] = useState<RecipeSession[]>(loadInitialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(SAMPLE_HALWA_SESSION.id);
  const [awsStatus, setAwsStatus] = useState<AwsStatus>(DEFAULT_STATUS);
  const [servings, setServings] = useState<number>(4);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || SAMPLE_HALWA_SESSION,
    [sessions, activeSessionId],
  );

  const videoDemo = sessions.find((s) => s.id === SAMPLE_HALWA_SESSION.id) || SAMPLE_HALWA_SESSION;
  const audioDemo = sessions.find((s) => s.id === SAMPLE_CHAI_AUDIO_SESSION.id) || SAMPLE_CHAI_AUDIO_SESSION;

  useEffect(() => {
    setServings(activeSession.baseServings);
  }, [activeSession.id, activeSession.baseServings]);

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
        if (!cancelled && remote && remote.length > 0) {
          setSessions(remote);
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

  const handleSessionCreated = (created: RecipeSession) => {
    setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
    setActiveSessionId(created.id);
    setRoute('workspace');
  };

  return (
    <div className="min-h-screen bg-[#0b0d12] text-zinc-100">
      <TopNav route={route} onNavigate={setRoute} awsStatus={awsStatus} />

      <main className="mx-auto max-w-6xl px-5 py-8">
        {route === 'home' && (
          <HomeView
            videoDemo={videoDemo}
            audioDemo={audioDemo}
            onOpenSession={(id) => {
              setActiveSessionId(id);
              setRoute('workspace');
            }}
            onGoCreate={(m) => {
              setCreateMode(m || 'video');
              setRoute('create');
            }}
          />
        )}

        {route === 'workspace' && (
          <WorkspaceView
            sessions={sessions}
            session={activeSession}
            onSelectSession={(id) => setActiveSessionId(id)}
            onToggleStage={handleToggleStage}
            onVerifyCue={handleVerifyCue}
            onAttachPhoto={handleAttachPhoto}
            servings={servings}
            onServingsChange={setServings}
          />
        )}

        {route === 'create' && (
          <CreateView
            initialMode={createMode}
            awsStatus={awsStatus}
            onSessionCreated={handleSessionCreated}
          />
        )}

        {route === 'card' && <RecipeCardView session={activeSession} servings={servings} />}

        {route === 'architecture' && <ArchitectureView awsStatus={awsStatus} session={activeSession} />}

        {route === 'demo-kit' && <DemoKitView />}
      </main>

      <footer className="no-print border-t border-white/[0.06] py-6 text-center text-xs text-zinc-500">
        Andaaz Se · Built on AWS Strands Agents for WinterHacks 2026 (WeMakeDevs × AWS Builder Center)
      </footer>
    </div>
  );
}

export default App;
