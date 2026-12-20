import { Cloud, Cpu, Database, HardDrive, Mic, Volume2, ShieldAlert, Terminal, CheckCircle2 } from 'lucide-react';
import type { AwsStatus, RecipeSession } from '../types';

interface ArchitectureViewProps {
  awsStatus: AwsStatus;
  session: RecipeSession;
}

const SERVICES = [
  {
    name: 'Strands Agents SDK',
    role: 'Open-source AWS agent framework orchestrating cue detection, frame alignment & scaling @tools.',
    tier: '₹0 Open Source (local)',
    icon: Cpu,
    accent: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/10',
  },
  {
    name: 'Amazon S3',
    role: 'Presigned browser upload for cooking MP4s & extracted stage keyframes (7-day auto-expiry lifecycle).',
    tier: '5 GB Free Tier (12 mo)',
    icon: HardDrive,
    accent: 'text-amber-300 border-amber-400/40 bg-amber-500/10',
  },
  {
    name: 'Amazon Transcribe',
    role: 'Code-switched Hindi / English (hi-IN, en-IN) word-level timestamped transcript extraction.',
    tier: '60 min/mo Free (12 mo)',
    icon: Mic,
    accent: 'text-rose-300 border-rose-400/40 bg-rose-500/10',
  },
  {
    name: 'Amazon DynamoDB',
    role: 'Stores recipe sessions, aligned cues, and family-verified spoon overrides (PAY_PER_REQUEST).',
    tier: '25 GB Always Free',
    icon: Database,
    accent: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/10',
  },
  {
    name: 'Amazon Polly',
    role: 'Optional hands-free step narration (Kajal Indian voice); degrades explicitly to Web Speech locally.',
    tier: '1M neural chars/mo Free',
    icon: Volume2,
    accent: 'text-indigo-300 border-indigo-400/40 bg-indigo-500/10',
  },
  {
    name: 'AWS Lambda + Amplify',
    role: 'FastAPI via Mangum on HTTP API Gateway + static Vite bundle hosted on Amplify Free Tier.',
    tier: '1M req/mo Always Free',
    icon: Cloud,
    accent: 'text-amber-200 border-amber-400/35 bg-amber-500/10',
  },
];

export function ArchitectureView({ awsStatus, session }: ArchitectureViewProps) {
  return (
    <div className="space-y-4">
      {/* Live Diagnostics Banner */}
      <div
        className={`hud-panel rounded-xl p-5 ${
          awsStatus.mode === 'aws-live' ? 'hud-panel-emerald' : 'hud-panel-cyan'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
              Runtime Transparency · Zero Silent Fallbacks
            </span>
            <h2 className="mt-1 text-lg font-bold text-white">
              Current Mode:{' '}
              <span className="text-amber-300">
                {awsStatus.mode === 'aws-live'
                  ? 'Live AWS Cloud'
                  : awsStatus.backendConnected
                    ? 'Local Strands Agents (₹0 Free)'
                    : 'Static Browser Preview'}
              </span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{awsStatus.disclaimer}</p>
          </div>

          <div className="font-mono-hud grid grid-cols-2 gap-2 text-[10px]">
            <div className="rounded border border-slate-500/25 bg-slate-950/70 px-3 py-2">
              <div className="text-slate-400">STRANDS SDK</div>
              <div className={awsStatus.strandsInstalled ? 'text-emerald-300' : 'text-amber-300'}>
                {awsStatus.strandsInstalled ? `v${awsStatus.strandsVersion}` : 'Offline'}
              </div>
            </div>
            <div className="rounded border border-slate-500/25 bg-slate-950/70 px-3 py-2">
              <div className="text-slate-400">STORAGE</div>
              <div className="text-cyan-300">{awsStatus.dynamoTable.split(' ')[0]}</div>
            </div>
            <div className="rounded border border-slate-500/25 bg-slate-950/70 px-3 py-2">
              <div className="text-slate-400">REGION</div>
              <div className="text-slate-100">{awsStatus.region}</div>
            </div>
            <div className="rounded border border-slate-500/25 bg-slate-950/70 px-3 py-2">
              <div className="text-slate-400">BEDROCK LLM</div>
              <div className={awsStatus.bedrockConfigured ? 'text-emerald-300' : 'text-slate-300'}>
                {awsStatus.bedrockConfigured ? 'Connected' : 'Optional'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pipeline Diagram */}
      <div className="hud-panel rounded-xl p-5">
        <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-amber-300">
          End-to-End Architecture
        </span>
        <h3 className="mt-0.5 text-sm font-bold text-white">
          “Code decides numbers &amp; timestamps — Strands explains language — family confirms reality”
        </h3>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-500/20 bg-slate-950/75 p-4 font-mono-hud text-[11px]">
          {[
            { label: 'Dadi Video', sub: 'MP4 / WebM', cls: 'border-amber-400/50 text-amber-200' },
            { label: 'Amazon S3', sub: 'Presigned + Frames', cls: 'border-amber-400/40 text-amber-100' },
            { label: 'Transcribe', sub: 'hi-IN / en-IN', cls: 'border-rose-400/45 text-rose-200' },
            { label: 'Strands Agents', sub: '3 @tool steps', cls: 'border-cyan-400/60 text-cyan-200' },
            { label: 'DynamoDB', sub: 'Overrides + Audit', cls: 'border-emerald-400/45 text-emerald-200' },
            { label: 'Dual HUD', sub: 'Polly / Voice', cls: 'border-indigo-400/45 text-indigo-200' },
          ].map((node, i, arr) => (
            <div key={node.label} className="flex items-center gap-2">
              <div className={`rounded-lg border bg-slate-900/90 px-3 py-2 text-center ${node.cls}`}>
                <div className="font-bold">{node.label}</div>
                <div className="text-[9px] text-slate-400">{node.sub}</div>
              </div>
              {i < arr.length - 1 && <span className="text-slate-500">→</span>}
            </div>
          ))}
        </div>
      </div>

      {/* AWS Free Tier Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map(({ name, role, tier, icon: Icon, accent }) => (
          <div key={name} className="hud-panel rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${accent}`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="font-mono-hud rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                {tier}
              </span>
            </div>
            <h4 className="mt-3 text-sm font-bold text-white">{name}</h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{role}</p>
          </div>
        ))}
      </div>

      {/* Live Execution Trace for Active Session */}
      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="hud-panel rounded-xl p-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-hud text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
                Audit &amp; Agent Trace
              </span>
              <h3 className="text-sm font-bold text-white">Session: {session.title}</h3>
            </div>
            <span className="font-mono-hud text-[10px] text-slate-400">
              {session.trace.length} events
            </span>
          </div>

          <ol className="mt-3 space-y-2">
            {session.trace.map((ev) => (
              <li
                key={ev.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-500/20 bg-slate-950/70 px-3 py-2.5"
              >
                <div className="flex items-start gap-2.5">
                  {ev.status === 'warn' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        ev.status === 'demo' ? 'text-cyan-400' : 'text-emerald-400'
                      }`}
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-white">{ev.step}</span>
                      <span className="font-mono-hud rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-300">
                        {ev.agent}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300">{ev.detail}</p>
                  </div>
                </div>
                <span className="font-mono-hud shrink-0 text-[10px] text-slate-400">
                  {ev.latencyMs}ms
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* Free Deploy Commands */}
        <div className="hud-panel rounded-xl p-5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-amber-300" />
            <h3 className="text-sm font-bold text-white">Deploy on Free AWS</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Zero-card local option (LocalStack + Strands) or AWS Free Tier (SAM + Amplify).
          </p>

          <pre className="font-mono-hud mt-3 overflow-x-auto rounded-lg border border-slate-500/20 bg-slate-950 p-3 text-[10px] leading-relaxed text-cyan-200">{`# 1. Local Strands (₹0, no account)
cd backend && uv run uvicorn app.main:app --port 8000

# 2. Optional LocalStack S3 + DynamoDB
docker compose -f infra/docker-compose.yml up -d

# 3. Live AWS Free Tier (SAM)
cd infra && sam build && sam deploy --guided`}</pre>
          <p className="mt-2.5 text-[11px] text-slate-400">
            Full step-by-step manual guide included in <code className="text-amber-200">README.md</code> &amp;{' '}
            <code className="text-amber-200">infra/template.yaml</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
