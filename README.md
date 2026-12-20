# Andaaz Se

Turn your dadi's winter cooking commentary into a visual-cue recipe a first-timer can actually follow — built with **AWS Strands Agents** and Free-Tier AWS services for **WinterHacks 2026** (WeMakeDevs × AWS Builder Center).

### The problem

Every winter, thousands of students living away from home call their parents or grandparents to make *gajar ka halwa*. They get love, laughter, and instructions like *“thoda sa ghee”*, *“jab rang badal jaaye”*, and *“jab khushboo aane lage”* — while the actual spoonful and pan texture happen silently on camera. Transcription-only recipe apps capture the words and lose the exact moment that decides whether the halwa turns glossy or scorched.

### What it does

Andaaz Se is a **live, mobile-first web app** (starts completely empty — no preloaded fake recipes) that accepts **cooking videos and audio voice notes** from phones or laptops:

* **Home & Saved Library** starts clean and invites you to upload your first video clip or audio note (e.g., from WhatsApp downloads, gallery, or files). Every recipe you create persists locally (or in **Amazon DynamoDB**) with delete support.
* **Upload Studio** supports **Video** (`MP4`, `MOV`, `WebM` — real keyframe extraction via `<canvas>` + Web Audio waveform) and **Audio** (`MP3`, `WAV`, `M4A`, `OGG`, `OPUS`, `AAC` — decoded waveform + optional dish photos). You can paste commentary, import `.srt`/`.vtt`/`.txt` captions, or trigger **real Amazon Transcribe** (`hi-IN` / `en-IN` auto-detect) when AWS S3 + Transcribe are connected.
* **Step-by-Step Cook Guide** adapts cleanly between **Video mode** (`Before → Target` frames) and **Audio mode** (quote + waveform + optional photo upload per step), with a timer, **Read Aloud** (**Amazon Polly** when live, browser speech locally), deterministic **ingredient scaling** (`2 / 4 / 6 / 8` servings), and **Confirm / Edit** verification.
* **Mobile-ready UX** includes a thumb-friendly bottom navigation bar, `44px+` touch targets, touch-scrubbable waveform, safe-area insets, and a PWA `manifest.webmanifest`.
* **Printable Recipe Card** exports any saved recipe as PDF, Markdown, or JSON.

### Who it's for

First-year hostel/PG students, young professionals living in another city, and families who want to preserve *nani/dadi's* winter dishes with the visual cues intact — not just approximate text summaries.

### How it works (and our transparency stance)

We follow one strict rule: **code decides numbers and timestamps; Strands Agents handles cue orchestration and language; a family member confirms reality.**

1. **No silent fallbacks:** The header badge and `AWS Stack` tab always report the real runtime (`DEMO PREVIEW`, `LOCAL STRANDS`, or `AWS LIVE`) alongside every tool call latency in the session audit trace.
2. **Preloaded sample honestly labeled:** The default *Dadi's Gajar ka Halwa* session (`Priya, 21 · Jaipur → Delhi`) is clearly badged `DEMO RECORDING · ILLUSTRATIVE VISUALS`.
3. **Human-in-the-loop lock-in:** Low-confidence `"thoda sa"` guesses stay flagged **coral (`NEEDS CHECK`)** until a user edits or confirms them, flipping to **emerald (`FAMILY VERIFIED · 100%`)** and persisting via DynamoDB (or local JSON when running free offline).

### Tech stack (₹0 Local + AWS Free Tier)

* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons (hosted on **AWS Amplify Hosting**)
* **Agent layer:** **AWS Strands Agents SDK** (`strands-agents` `@tool` functions: `detect_vague_phrases`, `align_cues_with_frames`, `scale_recipe_ingredients`), optionally orchestrated via **Amazon Bedrock Nova Lite**
* **Backend API:** Python 3.12 + FastAPI + **Mangum** (runs locally with `uv`, or on **AWS Lambda + HTTP API Gateway**)
* **AWS services wired:** **Amazon S3** (presigned uploads, 7-day auto-expiry lifecycle), **Amazon Transcribe** (`hi-IN` / `en-IN` code-switched timestamps), **Amazon DynamoDB** (`PAY_PER_REQUEST`), **Amazon Polly** (`Kajal` Indian neural voice), **AWS SAM** (`infra/template.yaml`), **LocalStack** (`infra/docker-compose.yml`)

### Architecture

```mermaid
flowchart LR
    Clip["Dadi's Cooking Clip\n(MP4 / WebM)"] --> Browser["Browser <canvas>\nKeyframe Extractor"]
    Clip -. "optional presigned PUT" .-> S3["Amazon S3\n(7-day expiry)"]
    S3 -. "hi-IN / en-IN" .-> Tx["Amazon Transcribe\nWord Timestamps"]
    Browser --> API["FastAPI + Mangum\n(Local or Lambda)"]
    Tx -.-> API
    API --> Strands["AWS Strands Agents\ndetect_vague_phrases\nalign_cues_with_frames\nscale_recipe_ingredients"]
    Strands -. "optional USE_BEDROCK=true" .-> Bedrock["Amazon Bedrock\nNova Lite"]
    Strands --> Store["DynamoDB / Local JSON\nSessions + Human Overrides"]
    API -. "optional voice" .-> Polly["Amazon Polly\n(Kajal Neural)"]
    Store --> HUD["Dual-View React HUD\n(Dadi's View ↔ Cook View)"]
    Polly -.-> HUD
```

---

### Run locally in 60 seconds (₹0, no AWS account needed)

```bash
# Terminal 1: FastAPI + AWS Strands Agents backend
cd backend
uv sync --python 3.12
uv run uvicorn app.main:app --reload --port 8000

# Terminal 2: Dual-View React HUD frontend
cd frontend
bun install   # or npm install
bun run dev   # or npm run dev
```

Open `http://localhost:5173`. Run backend tests anytime:

```bash
cd backend && PYTHONPATH=. uv run pytest -q
```

### Optional: LocalStack (local S3 + DynamoDB emulator, ₹0)

```bash
docker compose -f infra/docker-compose.yml up -d
# Copy backend/.env.example -> backend/.env and uncomment LOCALSTACK_ENDPOINT, S3_BUCKET, DYNAMODB_TABLE
```

### Optional: Deploy live on AWS Free Tier (`infra/template.yaml`)

```bash
# 1. Deploy API + S3 + DynamoDB + Transcribe/Polly IAM role
cd infra
sam build
sam deploy --guided

# 2. Take the ApiEndpoint output and set VITE_API_URL in AWS Amplify Hosting (or frontend/.env)
#    Connect your GitHub repo to AWS Amplify Hosting — amplify.yml at the repo root auto-detects frontend/.
```

---

### Demo Video Kit

Open the **`Demo Kit`** tab inside the app (or inspect `demo-kit/dadi-outro.jpg`) for the ready-to-read **2:05 script**, opening hook card, and editorial outro illustration.

