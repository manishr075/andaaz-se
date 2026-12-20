import { useEffect, useMemo, useState } from 'react';
import type { ActivePerspective, ActiveTab, AmbiguityCue, AwsStatus, RecipeSession, RecipeStage } from './types';
import { SAMPLE_HALWA_SESSION } from './data/sampleHalwa';
import { fetchAwsStatus, fetchSessions, toggleStageApi, verifyCueApi } from './lib/api';
import { TopHudBar } from './components/TopHudBar';
import { HeroStrip } from './components/HeroStrip';
import { DadiCapturePane } from './components/DadiCapturePane';
import { CookGuidePane } from './components/CookGuidePane';
import { StageChecklistRail } from './components/StageChecklistRail';
import { UploadAnalyzeView } from './components/UploadAnalyzeView';
import { RecipeCardView } from './components/RecipeCardView';
import { ArchitectureView } from './components/ArchitectureView';
import { DemoKitView } from './components/DemoKitView';

const STORAGE_KEY = 'andaaz_se_sessions_v1';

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
    if (!raw) return [SAMPLE_HALWA_SESSION];
    const parsed = JSON.parse(raw) as RecipeSession[];
    if (!Array.isArray(parsed) || !parsed.length) return [SAMPLE_HALWA_SESSION];
    return parsed;
  } catch {
    return [SAMPLE_HALWA_SESSION];
  }
}

export function App() {
  const [sessions, setSessions] = useState<RecipeSession[]>(loadSavedSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(SAMPLE_HALWA_SESSION.id);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [perspective, setPerspective] = useState<ActivePerspective>('split');
  const [awsStatus, setAwsStatus] = useState<AwsStatus>(DEFAULT_STATUS);

  const [currentTime, setCurrentTime] = useState<number>(13.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedCueId, setSelectedCueId] = useState<string | null>('cue-ghee');
  const [servings, setServings] = useState<number>(4);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || SAMPLE_HALWA_SESSION,
    [sessions, activeSessionId],
  );

  useEffect(() => {
    setServings(activeSession.baseServings);
    setCurrentTime(activeSession.cues[0]?.timestampSec ?? 0);
    setSelectedCueId(activeSession.cues[0]?.id ?? null);
    setIsPlaying(false);
  }, [activeSession.id]);

  // Persist to localStorage as backup for offline/static Amplify deployments
  useEffect(() => {
    try {
      const lite = sessions.map((s) => ({
        ...s,
        // Avoid blowing localStorage quota with large blob URLs
        videoUrl: s.videoUrl.startsWith('blob:') ? '' : s.videoUrl,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lite));
    } catch {
      // Ignore quota exceeded
    }
  }, [sessions]);

  // Probe real FastAPI + Strands Agents backend once on mount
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

  const activeStage: RecipeStage = useMemo(() => {
    return (
      activeSession.stages.find((s) => currentTime >= s.startSec && currentTime < s.endSec) ||
      activeSession.stages[activeSession.stages.length - 1] ||
      activeSession.stages[0]
    );
  }, [activeSession.stages, currentTime]);

  const stageCues = useMemo(
    () => activeSession.cues.filter((c) => c.stageId === activeStage.id),
    [activeSession.cues, activeStage.id],
  );

  const activeCue: AmbiguityCue | null = useMemo(() => {
    if (selectedCueId) {
      const found = activeSession.cues.find((c) => c.id === selectedCueId);
      if (found && found.stageId === activeStage.id) return found;
    }
    const timeMatch = activeSession.cues.find((c) => currentTime >= c.timestampSec - 1 && currentTime <= c.endSec + 1);
    return timeMatch || stageCues[0] || null;
  }, [activeSession.cues, selectedCueId, activeStage.id, currentTime, stageCues]);

  const updateSessionLocal = (updated: RecipeSession) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleToggleStageComplete = async (stageId: string) => {
    const optimistic: RecipeSession = {
      ...activeSession,
      stages: activeSession.stages.map((st) =>
        st.id === stageId ? { ...st, completed: !st.completed } : st,
      ),
    };
    updateSessionLocal(optimistic);
    if (awsStatus.backendConnected) {
      const saved = await toggleStageApi(activeSession.id, stageId);
      if (saved) updateSessionLocal(saved);
    }
  };

  const handleVerifyCue = async (
    cueId: string,
    patch: { estimatedMeasure: string; beginnerTranslation: string; humanNote: string; status: AmbiguityCue['status'] },
  ) => {
    const optimistic: RecipeSession = {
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
    };
    updateSessionLocal(optimistic);
    if (awsStatus.backendConnected) {
      const saved = await verifyCueApi(activeSession.id, cueId, patch);
      if (saved) updateSessionLocal(saved);
    }
  };

  const handleSessionCreated = (created: RecipeSession) => {
    setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
    setActiveSessionId(created.id);
    setActiveTab('workspace');
    setPerspective('split');
  };

  const handleJumpToNeedsCheck = () => {
    const target = activeSession.cues.find((c) => c.status === 'needs-check') || activeSession.cues[0];
    if (target) {
      setSelectedCueId(target.id);
      setCurrentTime(target.timestampSec);
    }
  };

  return (
    <div className="hud-grid-bg min-h-screen text-slate-50">
      <TopHudBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        awsStatus={awsStatus}
        sessions={sessions}
        activeSession={activeSession}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          setActiveTab('workspace');
        }}
      />

      <main className="mx-auto max-w-[1480px] px-4 py-4 pb-10">
        {activeTab === 'workspace' && (
          <>
            <HeroStrip
              session={activeSession}
              perspective={perspective}
              onPerspectiveChange={setPerspective}
              onJumpToNeedsCheck={handleJumpToNeedsCheck}
            />

            <div
              className={`grid gap-4 ${
                perspective === 'split' ? 'xl:grid-cols-[1.08fr_0.92fr]' : 'grid-cols-1'
              }`}
            >
              {(perspective === 'split' || perspective === 'dadi') && (
                <DadiCapturePane
                  session={activeSession}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  activeStage={activeStage}
                  activeCue={activeCue}
                  onTimeUpdate={setCurrentTime}
                  onTogglePlay={(next) => setIsPlaying((prev) => (next === undefined ? !prev : next))}
                  onSeek={(sec) => setCurrentTime(sec)}
                  onSelectCue={(cue) => setSelectedCueId(cue.id)}
                />
              )}

              {(perspective === 'split' || perspective === 'cook') && (
                <CookGuidePane
                  stage={activeStage}
                  activeCue={activeCue}
                  stageCues={stageCues}
                  onToggleStageComplete={handleToggleStageComplete}
                  onSelectCue={(cue) => {
                    setSelectedCueId(cue.id);
                    setCurrentTime(cue.timestampSec);
                  }}
                  onVerifyCue={handleVerifyCue}
                />
              )}
            </div>

            <StageChecklistRail
              session={activeSession}
              activeStageId={activeStage.id}
              servings={servings}
              onSelectStage={(stg) => {
                setCurrentTime(stg.startSec + 0.5);
                const firstCue = activeSession.cues.find((c) => c.stageId === stg.id);
                setSelectedCueId(firstCue?.id ?? null);
              }}
              onServingsChange={setServings}
            />
          </>
        )}

        {activeTab === 'upload' && (
          <UploadAnalyzeView awsStatus={awsStatus} onSessionCreated={handleSessionCreated} />
        )}

        {activeTab === 'card' && <RecipeCardView session={activeSession} servings={servings} />}

        {activeTab === 'architecture' && <ArchitectureView awsStatus={awsStatus} session={activeSession} />}

        {activeTab === 'demo-kit' && <DemoKitView />}
      </main>

      <footer className="no-print border-t border-slate-500/15 bg-slate-950/60 py-3 text-center">
        <p className="font-mono-hud text-[10px] uppercase tracking-wider text-slate-500">
          Andaaz Se · Built for WinterHacks 2026 (WeMakeDevs × AWS Builder Center) · Strands Agents + Transcribe + S3 + DynamoDB + Polly
        </p>
      </footer>
    </div>
  );
}

export default App;
