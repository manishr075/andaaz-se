import { ArrowRight, Video, AudioLines, Upload, ShieldCheck, Trash2, BookOpen } from 'lucide-react';
import type { RecipeSession } from '../types';

interface HomeViewProps {
  sessions: RecipeSession[];
  onOpenSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onGoCreate: (preferredMode?: 'video' | 'audio') => void;
}

export function HomeView({ sessions, onOpenSession, onDeleteSession, onGoCreate }: HomeViewProps) {
  return (
    <div className="space-y-16 pb-8 sm:space-y-20">
      {/* Clean Hero — 3-second clarity, zero fake preloaded records */}
      <section className="ambient-hero rounded-3xl pt-4 pb-2 sm:pt-10">
        <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
          <div className="max-w-xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
              Video &amp; Audio · Mobile &amp; Desktop
            </div>

            <h1 className="fluid-hero-title font-display text-white">
              Turn &ldquo;thoda sa&rdquo;
              <span className="mt-1 block italic text-amber-400">into a real recipe.</span>
            </h1>

            <p className="mt-5 text-[15px] leading-relaxed text-zinc-300 sm:text-lg">
              Upload a family cooking <strong className="font-medium text-white">video</strong> or{' '}
              <strong className="font-medium text-white">audio note</strong> straight from your phone. Andaaz Se spots vague cues, pairs them with your frames, and builds a step-by-step guide anyone can cook.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => onGoCreate('video')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-[0_8px_28px_-8px_rgba(245,158,11,0.6)] transition hover:bg-amber-400"
              >
                <Video className="h-4 w-4" />
                Upload a Cooking Video
              </button>

              <button
                type="button"
                onClick={() => onGoCreate('audio')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-5 py-3 text-sm font-medium text-zinc-100 transition hover:border-white/25 hover:bg-white/[0.09]"
              >
                <AudioLines className="h-4 w-4 text-emerald-400" />
                Upload an Audio Note
              </button>
            </div>
          </div>

          {/* Editorial visual cover (artwork only, not a fake database record) */}
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-900 shadow-[0_28px_60px_-20px_rgba(0,0,0,0.8)]">
            <img
              src="/img/hero-cooking.jpg"
              alt="Warm winter gajar ka halwa served in a brass katori with chai"
              className="aspect-[4/3] w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12]/80 via-transparent to-transparent" />
            <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/15 bg-[#12151d]/85 p-4 backdrop-blur-md">
              <p className="text-xs font-medium uppercase tracking-wider text-amber-300">Built for family kitchens</p>
              <p className="mt-1 text-sm text-zinc-100">
                Supports MP4, MOV, WebM videos and MP3, WAV, M4A, OGG, WhatsApp voice notes.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* REAL Saved Recipes Library — starts cleanly empty */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Your Library</p>
            <h2 className="font-display mt-1 text-3xl text-white sm:text-4xl">Saved Recipes</h2>
          </div>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => onGoCreate('video')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
            >
              <Upload className="h-3.5 w-3.5" /> Add another
            </button>
          )}
        </div>

        {sessions.length === 0 ? (
          <div className="surface-card flex flex-col items-center justify-center rounded-3xl border-dashed border-white/15 px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400">
              <BookOpen className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-lg font-semibold text-white">No recipes uploaded yet</h3>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-zinc-400">
              Upload your first real cooking video or audio note to extract steps, catch every “thoda sa,” and save it right here.
            </p>
            <button
              type="button"
              onClick={() => onGoCreate('video')}
              className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              Upload your first clip <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((s) => {
              const firstImg = s.stages.find((st) => st.frameUrl)?.frameUrl;
              const verified = s.cues.filter((c) => c.status === 'family-verified').length;
              return (
                <div
                  key={s.id}
                  className="surface-card group flex flex-col overflow-hidden rounded-2xl transition hover:border-amber-500/40"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSession(s.id)}
                    className="flex flex-1 flex-col text-left"
                  >
                    {firstImg ? (
                      <img src={firstImg} alt={s.title} className="aspect-video w-full object-cover" />
                    ) : (
                      <div className="audio-ambient flex aspect-video w-full flex-col items-center justify-center gap-2 px-4">
                        <AudioLines className="h-7 w-7 text-emerald-400" />
                        <span className="text-xs font-medium text-zinc-300">Audio Voice Note</span>
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-medium text-zinc-400">
                          <span className={s.mediaType === 'audio' ? 'text-emerald-400' : 'text-amber-400'}>
                            {s.mediaType === 'audio' ? 'Audio' : 'Video'}
                          </span>
                          <span>·</span>
                          <span>{s.stages.length} steps</span>
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-white">{s.title}</h3>
                        <p className="mt-0.5 text-xs text-zinc-400">From {s.cookName}</p>
                      </div>
                      <p className="mt-4 text-xs text-zinc-400">
                        {verified}/{s.cues.length} cues confirmed
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenSession(s.id)}
                      className="text-xs font-medium text-amber-400 hover:text-amber-300"
                    >
                      Open guide →
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${s.title}`}
                      onClick={() => onDeleteSession(s.id)}
                      className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3 Simple Steps */}
      <section className="grid gap-4 md:grid-cols-3">
        {[
          {
            num: '01',
            title: 'Upload from phone or laptop',
            desc: 'Pick any video clip or WhatsApp voice note straight from your gallery or files — no live mic needed.',
            icon: Upload,
          },
          {
            num: '02',
            title: 'Auto-flag vague phrases',
            desc: 'AWS Strands Agents catches “thoda sa”, “jab rang badle”, and aroma cues — synced with real extracted frames.',
            icon: AudioLines,
          },
          {
            num: '03',
            title: 'Confirm & save forever',
            desc: 'Lock the exact spoon measure with family, scale servings accurately, and print a clean recipe card.',
            icon: ShieldCheck,
          },
        ].map(({ num, title, desc, icon: Icon }) => (
          <div key={num} className="surface-card rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-xs text-zinc-500">{num}</span>
              <Icon className="h-4 w-4 text-amber-400" />
            </div>
            <h3 className="mt-3.5 text-base font-semibold text-white">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
