import { ArrowRight, Video, Mic, Upload, ShieldCheck, AudioLines, Sparkles } from 'lucide-react';
import type { RecipeSession } from '../types';

interface HomeViewProps {
  videoDemo: RecipeSession;
  audioDemo: RecipeSession;
  onOpenSession: (id: string) => void;
  onGoCreate: (preferredMode?: 'video' | 'audio' | 'record') => void;
}

export function HomeView({ videoDemo, audioDemo, onOpenSession, onGoCreate }: HomeViewProps) {
  return (
    <div className="space-y-20 pb-12">
      {/* Hero — 3-second clarity, single primary CTA */}
      <section className="ambient-hero rounded-3xl px-2 pt-8 pb-6 sm:px-4 md:pt-12">
        <div className="grid items-center gap-12 lg:grid-cols-[1.08fr_0.92fr]">
          <div className="max-w-xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Works with video clips &amp; voice notes
            </div>

            <h1 className="fluid-hero-title font-display text-white">
              Dadi said &ldquo;thoda sa.&rdquo;
              <span className="mt-1 block italic text-amber-400">We caught the spoon.</span>
            </h1>

            <p className="mt-6 text-base leading-relaxed text-zinc-300 sm:text-lg">
              Drop a family cooking <strong className="font-medium text-white">video</strong> or{' '}
              <strong className="font-medium text-white">WhatsApp voice note</strong>. Andaaz Se spots every vague cue and turns it into an easy step-by-step recipe a beginner can actually cook.
            </p>

            {/* Primary CTA + quiet secondary actions (Hick's Law) */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenSession(videoDemo.id)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-semibold text-zinc-950 shadow-[0_8px_28px_-8px_rgba(245,158,11,0.6)] transition hover:bg-amber-400"
              >
                Try Dadi&apos;s Gajar ka Halwa
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onGoCreate('video')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3.5 text-sm font-medium text-zinc-100 transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                <Upload className="h-4 w-4 text-zinc-300" />
                Upload Video or Audio
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Video className="h-3.5 w-3.5 text-amber-400" /> MP4 · WebM · MOV
              </span>
              <span className="flex items-center gap-1.5">
                <AudioLines className="h-3.5 w-3.5 text-emerald-400" /> MP3 · WAV · M4A · Voice notes
              </span>
              <span className="flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-rose-400" /> Live mic &amp; camera
              </span>
            </div>
          </div>

          {/* Single gorgeous focal visual */}
          <button
            type="button"
            onClick={() => onOpenSession(videoDemo.id)}
            className="group relative block overflow-hidden rounded-3xl border border-white/10 bg-zinc-900 text-left shadow-[0_30px_70px_-20px_rgba(0,0,0,0.85)]"
          >
            <img
              src="/sample/frames/stage_03_saute.jpg"
              alt="Sautéed gajar ka halwa in a brass kadhai"
              className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12]/90 via-[#0b0d12]/15 to-transparent" />

            {/* One crystal-clear callout overlay — zero clutter */}
            <div className="absolute inset-x-5 bottom-5 rounded-2xl border border-white/15 bg-[#12151d]/85 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                    “thoda sa ghee”
                  </span>
                  <p className="mt-1.5 text-sm font-medium text-white">
                    Decoded as <span className="text-amber-300">2.5 tbsp (38 ml)</span> · sauté until glossy
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-zinc-950 transition group-hover:translate-x-0.5">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Two First-Class Input Modes (Video vs Audio) */}
      <section className="space-y-6">
        <div className="max-w-lg">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Try a live example</p>
          <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Video or just voice. Both work.</h2>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Video Demo Card */}
          <button
            type="button"
            onClick={() => onOpenSession(videoDemo.id)}
            className="surface-card group flex flex-col justify-between overflow-hidden rounded-2xl text-left transition hover:border-amber-500/40"
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden">
              <img
                src="/sample/frames/stage_06_serve.jpg"
                alt="Gajar ka halwa served warm"
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                <Video className="h-3.5 w-3.5 text-amber-400" />
                Video Demo · 60s
              </span>
            </div>
            <div className="p-6">
              <h3 className="text-lg font-semibold text-white">{videoDemo.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Pairs every spoken line with a Before → Target pan photo so you know exactly when carrots are ready for milk.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 group-hover:gap-2.5 transition-all">
                Open video guide <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </button>

          {/* Audio Demo Card */}
          <button
            type="button"
            onClick={() => onOpenSession(audioDemo.id)}
            className="surface-card group flex flex-col justify-between overflow-hidden rounded-2xl text-left transition hover:border-amber-500/40"
          >
            <div className="audio-ambient relative flex aspect-[16/9] w-full flex-col justify-between p-6">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                <AudioLines className="h-3.5 w-3.5 text-emerald-400" />
                Audio Voice-Note Demo · 48s
              </span>
              <div className="flex h-14 items-end gap-1">
                {audioDemo.waveformPeaks.slice(0, 34).map((p, i) => (
                  <div
                    key={i}
                    className={`flex-1 rounded-full ${
                      i >= 5 && i <= 9 ? 'bg-rose-400' : i >= 17 && i <= 21 ? 'bg-amber-400' : 'bg-white/30'
                    }`}
                    style={{ height: `${Math.max(20, Math.round(p * 100))}%` }}
                  />
                ))}
              </div>
            </div>
            <div className="p-6">
              <h3 className="text-lg font-semibold text-white">{audioDemo.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Got only a WhatsApp voice note? Andaaz Se switches to calm audio mode with sensory checks and optional photo-snaps.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 group-hover:gap-2.5 transition-all">
                Open audio guide <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* 3 Simple Steps — generous whitespace */}
      <section className="grid gap-5 md:grid-cols-3">
        {[
          {
            num: '01',
            title: 'Record or drop a clip',
            desc: 'Use any phone video, MP3/WAV/M4A voice note, or record straight from your mic with live captions.',
            icon: Upload,
          },
          {
            num: '02',
            title: 'Every vague cue caught',
            desc: 'AWS Strands Agents flags phrases like “thoda sa”, “jab rang badle”, and “jab khushboo aaye” on the timeline.',
            icon: AudioLines,
          },
          {
            num: '03',
            title: 'Confirm once, cook forever',
            desc: 'Lock the real spoon count with family, scale servings accurately, and print a keepsake recipe card.',
            icon: ShieldCheck,
          },
        ].map(({ num, title, desc, icon: Icon }) => (
          <div key={num} className="surface-card rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-xs font-medium text-zinc-500">{num}</span>
              <Icon className="h-4 w-4 text-amber-400" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
