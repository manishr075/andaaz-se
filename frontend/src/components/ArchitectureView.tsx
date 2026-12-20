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
    <div className="space-y-6 pb-10">
      {/* Calm Live Diagnostics */}
      <div className="surface-card rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              Transparent AWS Runtime
            </p>
            <h1 className="font-display mt-1.5 text-4xl text-white">
              {awsStatus.mode === 'aws-live'
                ? 'Live AWS Cloud'
                : awsStatus.backendConnected
                  ? 'Local Strands Agents (Free)'
                  : 'Static Browser Preview'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">{awsStatus.disclaimer}</p>
          </div>

          <div className="font-mono-num grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[11px] text-zinc-400">Strands SDK</div>
              <div className={`mt-0.5 font-semibold ${awsStatus.strandsInstalled ? 'text-emerald-300' : 'text-amber-300'}`}>
                {awsStatus.strandsInstalled ? `v${awsStatus.strandsVersion}` : 'Offline'}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[11px] text-zinc-400">Storage</div>
              <div className="mt-0.5 font-semibold text-zinc-100">{awsStatus.dynamoTable.split(' ')[0]}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[11px] text-zinc-400">Region</div>
              <div className="mt-0.5 font-semibold text-zinc-100">{awsStatus.region}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[11px] text-zinc-400">Bedrock LLM</div>
              <div className="mt-0.5 font-semibold text-zinc-200">
                {awsStatus.bedrockConfigured ? 'Connected' : 'Optional'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pipeline Diagram */}
      <div className="surface-card rounded-2xl p-6">
        <h2 className="text-base font-semibold text-white">How video &amp; audio flow through AWS</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-black/30 p-4 text-xs">
          {[
            { label: 'Video or Audio', sub: 'MP4 · MP3 · Live Mic' },
            { label: 'Amazon S3', sub: '7-day auto-expiry' },
            { label: 'Transcribe', sub: 'hi-IN / en-IN' },
            { label: 'Strands Agents', sub: '3 @tool steps' },
            { label: 'DynamoDB', sub: 'Family overrides' },
            { label: 'Cook Guide', sub: 'Polly / Voice' },
          ].map((node, i, arr) => (
            <div key={node.label} className="flex items-center gap-2">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-center">
                <div className="font-semibold text-white">{node.label}</div>
                <div className="text-[11px] text-zinc-400">{node.sub}</div>
              </div>
              {i < arr.length - 1 && <span className="text-amber-400">→</span>}
            </div>
          ))}
        </div>
      </div>

      {/* AWS Free Tier Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map(({ name, role, tier, icon: Icon }) => (
          <div key={name} className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
                <Icon className="h-4 w-4" />
              </span>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                {tier}
              </span>
            </div>
            <h3 className="mt-4 text-sm font-semibold text-white">{name}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{role}</p>
          </div>
        ))}
      </div>

      {/* Trace + Free Deploy Commands */}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="surface-card rounded-2xl p-6">
          <h3 className="text-base font-semibold text-white">Audit trace · {session.title}</h3>
          {session.trace.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-sm text-zinc-400">
              Upload a cooking video or audio note to inspect real Strands Agents tool timings here.
            </p>
          ) : (
            <ol className="mt-4 space-y-2.5">
              {session.trace.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3"
                >
                  <div className="flex items-start gap-2.5">
                    {ev.status === 'warn' ? (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    <div>
                      <div className="text-sm font-medium text-white">{ev.step}</div>
                      <p className="mt-0.5 text-xs text-zinc-400">{ev.detail}</p>
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-xs text-zinc-500">{ev.latencyMs}ms</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-amber-400" />
            <h3 className="text-base font-semibold text-white">Deploy on Free AWS</h3>
          </div>
          <pre className="font-mono-num mt-4 overflow-x-auto rounded-xl bg-black/45 p-4 text-xs leading-relaxed text-zinc-200">{`# Local Strands (₹0, no account)
cd backend && uv run uvicorn app.main:app --port 8000

# Optional LocalStack S3 + DynamoDB
docker compose -f infra/docker-compose.yml up -d

# Live AWS Free Tier (SAM)
cd infra && sam build && sam deploy --guided`}</pre>
        </div>
      </div>
    </div>
  );
}

