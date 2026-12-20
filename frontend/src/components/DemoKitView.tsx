import { useState } from 'react';
import { Clapperboard, Copy, Check } from 'lucide-react';

const SCRIPT_SCENES = [
  {
    time: '0:00 – 0:15',
    chapter: 'HOOK',
    visual: 'Warm cream canvas + animated red waveform + "Dadi said \'thoda sa.\' / The mic missed the spoon."',
    vo: "This winter, Priya moved away from Jaipur for college. She called her Dadi to make gajar ka halwa. Dadi said 'thoda sa ghee' — and poured two heaped spoonfuls while talking. A normal recipe app only hears the words. Andaaz Se captures what the mic missed.",
  },
  {
    time: '0:15 – 0:38',
    chapter: '01 · CAPTURE',
    visual: 'Mac-framed dark Andaaz Se HUD inside cream canvas. Show Upload tab → load clip → extracted keyframes.',
    vo: "Drop in a family cooking clip — in Hindi, Hinglish, or English. Keyframes split straight from the video, Amazon Transcribe timestamps every line, and AWS Strands Agents tools flag every vague phrase like 'thoda sa', 'jab rang badle', and 'jab khushboo aaye'.",
  },
  {
    time: '0:38 – 1:10',
    chapter: '02 · ALIGN',
    visual: 'Workspace Dual View. Click coral "thoda sa ghee" pill → video jumps to 00:14 → show Before/After Visual Gate.',
    vo: "On the left is Dadi's Moment — synced waveform spikes show exactly where gestures and aroma cues happen. On the right is the First-Timer Cook View with a Before-and-After Visual Gate so Priya sees how glossy the carrots must look before pouring milk.",
  },
  {
    time: '1:10 – 1:35',
    chapter: '03 · VERIFY & COOK',
    visual: 'Click "Confirm Cue" (flips coral → emerald), click Ingredients 4→2 servings, hit Read Aloud + open Printable Recipe Card.',
    vo: "AI never guesses silently — uncertain cues stay flagged coral until a family member confirms the spoon size. Deterministic code handles ingredient scaling, Read Aloud reads steps hands-free, and the warm cream Recipe Card prints straight for WhatsApp.",
  },
  {
    time: '1:35 – 1:52',
    chapter: '04 · ON AWS',
    visual: 'Open AWS Stack tab showing Strands SDK tools, S3, Transcribe, DynamoDB, Polly, and SAM template.',
    vo: "Andaaz Se runs on AWS open-source Strands Agents locally for free — and ships with a ready Free Tier SAM template wiring S3, Transcribe, DynamoDB, Polly, and Amplify Hosting.",
  },
  {
    time: '1:52 – 2:05',
    chapter: 'OUTRO',
    visual: 'Hot-Seat-style cream end card below with Dadi illustration + "Andaaz Se." + live link / GitHub repo.',
    vo: "Andaaz Se. Record it. Measure it. Cook it.",
  },
];

export function DemoKitView() {
  const [copied, setCopied] = useState(false);

  const fullScript = SCRIPT_SCENES.map((s) => `[${s.time}] ${s.chapter}\nVISUAL: ${s.visual}\nVO: ${s.vo}`).join('\n\n');

  const copyScript = async () => {
    await navigator.clipboard.writeText(fullScript);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Live Hot-Seat-style Hook Frame */}
      <div className="editorial-cream overflow-hidden rounded-2xl border border-stone-300 shadow-2xl">
        <div className="grid items-center gap-6 px-8 py-10 sm:px-14 md:grid-cols-[1.2fr_0.8fr]">
          <div>
            <div className="font-mono-hud flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-600">
              <span className="h-2 w-2 rounded-full bg-rose-600" />
              Andaaz Se · Opening Hook Frame (screenshot or recreate in CapCut)
            </div>
            <h2 className="font-editorial mt-4 text-5xl leading-[1.02] text-stone-950 sm:text-6xl">
              Dadi said &ldquo;thoda sa.&rdquo;
              <span className="block italic text-rose-600">The mic missed the spoon.</span>
            </h2>
            <p className="mt-4 max-w-md text-sm text-stone-600">
              Turn informal winter cooking clips into visual-cue recipes a first-timer can actually follow.
            </p>
          </div>

          <div className="flex h-36 items-center justify-center gap-1.5" aria-hidden="true">
            {[0.25, 0.42, 0.62, 0.36, 0.78, 0.54, 0.92, 0.74, 0.98, 0.82, 0.6, 0.46, 0.31, 0.2].map((h, i) => (
              <div
                key={i}
                className={`w-1.5 rounded-full ${i >= 6 && i <= 9 ? 'bg-rose-600' : 'bg-stone-300'}`}
                style={{ height: `${Math.round(h * 116)}px` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Live Hot-Seat-style Outro Card using our bespoke generated illustration */}
      <div className="editorial-cream relative overflow-hidden rounded-2xl border border-stone-300 shadow-2xl">
        <div className="relative aspect-[16/9] w-full">
          <img
            src="/dadi-outro.jpg"
            alt="Dadi stirring gajar ka halwa illustration"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-y-0 right-0 flex w-[42%] flex-col justify-center pr-6 sm:pr-12">
            <h2 className="font-editorial text-4xl leading-none text-stone-950 sm:text-6xl lg:text-7xl">
              Andaaz Se<span className="text-rose-600">.</span>
            </h2>
            <p className="font-editorial mt-2 text-lg italic text-stone-800 sm:text-2xl lg:text-3xl">
              Record it. Measure it. Cook it.
            </p>
            <div className="mt-4 inline-flex w-fit items-center rounded-full bg-stone-950 px-3.5 py-1.5 text-[10px] font-semibold text-stone-50 sm:px-4 sm:py-2 sm:text-xs">
              github.com/your-handle/andaaz-se
            </div>
            <p className="mt-2.5 text-[10px] text-stone-600 sm:text-xs">
              Built with AWS Strands Agents · S3 · Transcribe · WinterHacks 2026
            </p>
          </div>
        </div>
      </div>

      {/* Exact 2:05 Script */}
      <div className="hud-panel rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clapperboard className="h-4 w-4 text-amber-300" />
            <div>
              <h3 className="text-sm font-bold text-white">2:05 Demo Video Script (Under 3:00 Limit)</h3>
              <p className="text-[11px] text-slate-400">
                Paste VO lines straight into ElevenLabs or record your own voice; record the dark app inside a cream canvas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyScript}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Script' : 'Copy Full Script'}
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {SCRIPT_SCENES.map((sc) => (
            <div key={sc.chapter} className="rounded-lg border border-slate-500/20 bg-slate-950/65 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-hud rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  {sc.chapter}
                </span>
                <span className="font-mono-hud text-[10px] text-slate-400">{sc.time}</span>
              </div>
              <p className="mt-2 text-[11px] text-cyan-200/90">
                <strong className="text-cyan-300">Visual:</strong> {sc.visual}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                <strong className="text-white">VO:</strong> &ldquo;{sc.vo}&rdquo;
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
