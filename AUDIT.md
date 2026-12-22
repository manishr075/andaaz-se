The audit below describes the original uploaded version. See README.md for changes to attachments and permissions in the antique edition.

# Andaaz Se audit

## What changed

| Problem reproduced or found in the source | Change |
| --- | --- |
| “Add 100 ml milk” returned 500 ml. Sugar with no stated quantity returned 120 g. | Parse adjacent numeric amounts and leave missing or conflicting values unmeasured. Users can add, edit and delete ingredients. |
| Empty input could generate sample instructions. The app invented waveforms, heat settings and confidence scores. | Reject blank instructions. Use decoded audio only. Give users a timer they set themselves. Remove invented cooking data. |
| An eight-second recording became twelve seconds. Equal time buckets duplicated lines or lost steps. | Preserve clip duration and transcript order. Interpolate untimed lines and flag estimates. Flag invalid timestamps. |
| Hindi script was ignored by the phrase rules. A step could have unreachable cues. | Add Devanagari patterns and display every matched cue in its own step. Users enter a real answer before verification. |
| The old interface suggested that the extractor had visually verified the pan. | Label sampled frames, show their times and let the user save the exact frame while watching. |
| The card used generic visual prompts, limited review notes to three, and omitted source steps in Markdown. | Retain all steps, verification notes and unknowns. Distinguish scaled amounts from original instructions. Omit playback links from JSON. |
| A disconnected frontend could substitute a temporary recipe, and failed cloud writes could silently land on local disk. | Wait for server acknowledgement. Report failures. Use atomic local file replacement, check recipe revisions and paginate DynamoDB reads. |
| An existing test deleted the normal sessions file. | Run tests against isolated temporary storage with cloud settings cleared. |
| Original cloud template offered unrestricted shared editing. DELETE was missing from cross-origin methods. | Require a kitchen key for the supplied Lambda stack, use the supplied origin and include DELETE. Stage only API source for SAM. LAN startup enables the same key check. |
| The README and app mixed the current product with old samples, live-mic instructions, placeholder links and cloud price claims. | Replace those instructions, move pitch material to a separate folder and supply one launcher with a prebuilt interface. |

## Post-event verification

- Python 3.12 passed 52 tests. Five frontend tests cover ambiguous measurements, Hindi quantities, mixed fractions, cue types, timestamp interpolation and clip bounds.
- Both Vite targets built. Chromium exercised the editable example, confirmed amounts, serving changes, saved cards, text drafts and the help note. Static and offline builds were checked at 1366 × 768 and 390 × 844. These are emulated viewports.
- A five-second WebM fixture and WebVTT captions exercised the six sampled frames, nearby selection, reload and playback at 3.1 seconds. The standalone build made no HTTP requests during that check.
- The AWS preflight and rollback tests use local test doubles. No live AWS stack, account permissions or completed Transcribe job were verified in this pass.

## Earlier verification

- **28 backend tests passed** with Python 3.12. These cover the original six cases and regressions for timestamps, amounts, Hindi cues, review, revision conflicts, failed cloud writes, concurrent local saves, image deduplication, authentication, media ranges and cleanup. Cloud tests use local doubles.
- **Frontend build passed** with TypeScript and Vite. No external fonts are required.
- **Desktop and mobile layout checks** used offline Qt WebEngine rendering of the production React bundle with fixture API responses. Representative widths included 320, 375, 390, 412, 768, 1280, 1360 and 1440 CSS pixels. Reviewed the home page, media picker, guide, verification form, ingredient editor and card. Exercised text submission, step switching, review confirmation, Markdown, JSON and print rendering. These were viewport checks, not physical phone tests.
- **Media checks** used generated five-second WAV and WebM samples. The browser component extracted 72 waveform amplitudes per file and six video stills. The headless environment reported audio-device and resize warnings. Sound output and actual phone codecs remain unverified.
- **Separate HTTP integration check** launched the extracted package with locally available Python packages. Verified static assets, a clean library, multipart WAV and WebM upload, byte ranges, saved measurements, step completion, restart with access key, rejected anonymous reads, scaling, deletion and media cleanup.
- **Deployment checks** covered YAML parsing and the SAM source staging allowlist. No cloud resources were created. The public package registries were not used for a clean online install. The complete live browser-to-server path could not be driven in the cloud browser. The browser components and live API were exercised separately.

## Remaining limits

The parser is rule-based. It cannot infer the true size of a spoon, reliably resolve every spoken quantity or replace a cook's judgement. Use one step per line and review the list before cooking. Automatic speech-to-text needs an AWS deployment. Local mode accepts written or imported captions. The shared key protects a single household library and provides no individual accounts. Keep LAN use private. Test the specific phone, file format and cloud account before relying on them for a presentation.
