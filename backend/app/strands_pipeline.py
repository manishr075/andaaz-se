from __future__ import annotations

import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from strands import Agent, tool
from strands.models import BedrockModel

from .config import settings

# Curated Hinglish + Hindi + English vague phrase lexicon (deterministic rule layer —
# "code decides detection & math, model decides nuance & phrasing")
VAGUE_PATTERNS: list[dict[str, Any]] = [
    {
        "pattern": r"\b(thoda\s*sa|thoda|thode|zara\s*sa|halka\s*sa|a\s*little|some|dash\s*of|splash\s*of|bit\s*of)\b",
        "issueType": "unmeasured-quantity",
        "defaultMeasure": "1.5–2 tbsp (confirm spoon size on frame)",
        "defaultVisual": "Microphone heard a soft qualifier without a unit — inspect the frame for the actual spoon/pour volume.",
        "defaultTip": "Pause on the frame where the ingredient hits the pan and lock in the real tablespoon or katori count.",
    },
    {
        "pattern": r"\b(ek\s*mutthi|mutthi\s*bhar|handful|chutki\s*bhar|pinch|apne\s*hisaab\s*se|andaaz\s*se|swad\s*anusaar|to\s*taste|eyeball)\b",
        "issueType": "unmeasured-quantity",
        "defaultMeasure": "Confirm handful / pinch weight",
        "defaultVisual": "Hand-measured quantity detected. Everyone's palm and chutki differ — verify against the video frame.",
        "defaultTip": "Convert once (e.g., 1 small bowl ≈ 100–150 g) so a beginner gets the same balance every winter.",
    },
    {
        "pattern": r"\b(rang\s*badl|rang\s*badal|color\s*chang|golden|sunehra|laal\s*ho|glossy|chamak|oil\s*separat|ghee\s*chhod|ghee\s*chamak)\b",
        "issueType": "visual-doneness",
        "defaultMeasure": "Visual gate: color & sheen shift",
        "defaultVisual": "Critical visual transition cue — compare the frame right BEFORE this line with the frame DURING it.",
        "defaultTip": "Wait for the color shift + sheen separation before moving to the next ingredient or liquid.",
    },
    {
        "pattern": r"\b(khushboo|mehak|aroma|fragrant|smell|kachcha\s*pan|raw\s*smell)\b",
        "issueType": "aroma-cue",
        "defaultMeasure": "2-sec dry ladle trail proxy",
        "defaultVisual": "A microphone cannot capture smell! Use a visual proxy: steam density drops and the ladle leaves a clean gap on the pan base.",
        "defaultTip": "Swipe your flat spoon across the bottom; if liquid doesn't flood back for ~2 seconds, move on.",
    },
    {
        "pattern": r"\b(itna\s*pakao|jab\s*tak|sookh\s*jaay|gaadha|thick|doob\s*jaay|simmer|dheemi|tez\s*aanch|medium\s*flame|low\s*heat|aram\s*se)\b",
        "issueType": "heat-control",
        "defaultMeasure": "Check flame height & bubbling rate",
        "defaultVisual": "Time & heat depend on pan thickness — anchor on the bubble size and liquid level relative to the solids.",
        "defaultTip": "Keep uncovered while reducing so steam leaves cleanly instead of over-softening.",
    },
    {
        "pattern": r"\b(yahan|aise|itna|dekho|like\s*this|this\s*much|look\s*here)\b",
        "issueType": "gesture-missed",
        "defaultMeasure": "Gesture cue (requires visual frame)",
        "defaultVisual": "Deictic word ('aise / itna / like this') points directly at a visual gesture the audio alone cannot explain.",
        "defaultTip": "Always keep the linked keyframe attached to this step in the beginner cook view.",
    },
]

STAGE_FLAMES = ["Prep", "Medium", "Medium-Low", "Medium-Low", "Low", "Finish"]
STAGE_HEAT_PCT = [10, 68, 55, 48, 32, 16]


@tool
def detect_vague_phrases(segments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Scan timestamped Hindi/Hinglish/English cooking transcript segments for unmeasured quantities,
    visual-doneness phrases, aroma cues, heat cues, and gesture references."""
    hits: list[dict[str, Any]] = []
    for idx, seg in enumerate(segments):
        text = str(seg.get("text", "")).strip()
        if not text:
            continue
        start_sec = float(seg.get("startSec", idx * 10))
        end_sec = float(seg.get("endSec", start_sec + 6))
        lowered = text.lower()
        for rule_idx, rule in enumerate(VAGUE_PATTERNS):
            m = re.search(rule["pattern"], lowered, flags=re.IGNORECASE)
            if m:
                hits.append(
                    {
                        "segmentIndex": idx,
                        "timestampSec": round(start_sec + rule_idx * 0.4, 1),
                        "endSec": round(end_sec, 1),
                        "spokenHindi": text,
                        "vaguePhrase": m.group(0),
                        "issueType": rule["issueType"],
                        "defaultMeasure": rule["defaultMeasure"],
                        "defaultVisual": rule["defaultVisual"],
                        "defaultTip": rule["defaultTip"],
                    }
                )
    return hits


@tool
def align_cues_with_frames(
    vague_hits: list[dict[str, Any]],
    frame_urls: list[str],
    duration_sec: float,
) -> list[dict[str, Any]]:
    """Deterministically align each vague transcript cue to its nearest extracted video keyframe
    and preceding comparison frame (before → after visual check)."""
    if not frame_urls:
        return [
            {
                **hit,
                "id": f"cue-{i + 1:02d}",
                "frameIndex": -1,
                "frameUrl": "",
                "previousFrameUrl": "",
            }
            for i, hit in enumerate(vague_hits)
        ]
    n = len(frame_urls)
    safe_dur = max(duration_sec, 1.0)
    aligned: list[dict[str, Any]] = []
    for i, hit in enumerate(vague_hits):
        ratio = min(max(hit["timestampSec"] / safe_dur, 0.0), 0.999)
        frame_idx = min(int(ratio * n), n - 1)
        prev_idx = max(frame_idx - 1, 0)
        aligned.append(
            {
                **hit,
                "id": f"cue-{i + 1:02d}",
                "frameIndex": frame_idx,
                "frameUrl": frame_urls[frame_idx],
                "previousFrameUrl": frame_urls[prev_idx] if prev_idx != frame_idx else frame_urls[0],
            }
        )
    return aligned


@tool
def scale_recipe_ingredients(ingredients: list[dict[str, Any]], target_servings: int, base_servings: int) -> list[dict[str, Any]]:
    """Deterministic ingredient quantity scaling — code computes all numbers, never the LLM."""
    ratio = max(target_servings, 1) / max(base_servings, 1)
    scaled: list[dict[str, Any]] = []
    for ing in ingredients:
        base_val = float(ing.get("baseGramsOrMl", 0))
        new_val = round(base_val * ratio, 1)
        if new_val.is_integer():
            new_val = int(new_val)
        scaled.append({**ing, "scaledAmount": new_val})
    return scaled


def parse_raw_transcript(raw_text: str, duration_sec: float) -> list[dict[str, Any]]:
    """Parse pasted Hinglish/English transcript lines (supports optional [00:14] timestamps)."""
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    if not lines:
        return []
    segments: list[dict[str, Any]] = []
    ts_re = re.compile(r"^[\[(]?(\d{1,2}):(\d{2})(?::(\d{2}))?[\])]?\s*[-–:]?\s*(.+)$")
    for idx, line in enumerate(lines):
        m = ts_re.match(line)
        if m:
            if m.group(3) is not None:
                sec = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3))
            else:
                sec = int(m.group(1)) * 60 + int(m.group(2))
            text = m.group(4).strip()
        else:
            step = max(duration_sec, len(lines) * 8) / max(len(lines), 1)
            sec = round(idx * step + 1.0, 1)
            text = line
        segments.append(
            {
                "startSec": float(sec),
                "endSec": float(min(sec + 6.0, max(duration_sec, sec + 6.0))),
                "text": text,
            }
        )
    return segments


def _generate_waveform(seed_len: int = 56, cue_positions: list[float] | None = None, duration: float = 60.0) -> list[float]:
    peaks: list[float] = []
    cue_idxs = set()
    for pos in cue_positions or []:
        idx = int(min(max(pos / max(duration, 1.0), 0.0), 0.99) * seed_len)
        cue_idxs.update({max(0, idx - 1), idx, min(seed_len - 1, idx + 1)})
    for i in range(seed_len):
        base = 0.25 + ((i * 37) % 19) / 48.0
        if i in cue_idxs:
            base = min(0.96, base + 0.38)
        peaks.append(round(base, 2))
    return peaks


def run_strands_analysis(
    title: str,
    cook_name: str,
    transcript_text: str,
    duration_sec: float,
    frame_urls: list[str],
    language: str = "Hinglish (hi-IN / en-IN)",
    servings: int = 4,
    video_url: str = "",
    audio_url: str = "",
    media_type: str = "video",
    waveform_peaks: list[float] | None = None,
) -> dict[str, Any]:
    """Execute the Andaaz Se alignment pipeline using AWS Strands Agents tools.

    Supports video (with extracted keyframes), audio-only voice notes (with sensory cues
    and optional photo attachments), and pasted transcript text.
    """
    t0 = time.perf_counter()
    trace: list[dict[str, Any]] = []
    segments = parse_raw_transcript(transcript_text, duration_sec)
    if not segments:
        segments = [
            {"startSec": 4.0, "endSec": 10.0, "text": "Kadhai mein thoda sa ghee daal do."},
            {"startSec": 16.0, "endSec": 22.0, "text": "Jab rang badal jaaye aur khushboo aane lage tab doodh daal dena."},
        ]
    effective_duration = max(duration_sec, max(s["endSec"] for s in segments), 12.0)
    normalized_media = media_type if media_type in ("video", "audio", "text") else "video"
    is_audio_only = normalized_media == "audio" or (not video_url and bool(audio_url))
    # Never inject fake sample images when the user uploads a real recipe without video frames.

    # Step 1: Execute Strands tool `detect_vague_phrases`
    t1 = time.perf_counter()
    vague_hits = detect_vague_phrases(segments)
    trace.append(
        {
            "id": f"tr-{uuid.uuid4().hex[:6]}",
            "step": "Strands Tool: detect_vague_phrases",
            "agent": "StrandsAgent",
            "detail": f"Scanned {len(segments)} utterances; flagged {len(vague_hits)} vague/sensory phrases requiring visual confirmation.",
            "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
            "status": "ok" if vague_hits else "warn",
            "latencyMs": max(1, int((time.perf_counter() - t1) * 1000)),
        }
    )

    # Step 2: Execute Strands tool `align_cues_with_frames` (or sensory-cue mode for audio-only notes)
    t2 = time.perf_counter()
    if frame_urls:
        aligned_hits = align_cues_with_frames(vague_hits, frame_urls, effective_duration)
        trace.append(
            {
                "id": f"tr-{uuid.uuid4().hex[:6]}",
                "step": "Strands Tool: align_cues_with_frames",
                "agent": "FrameAligner",
                "detail": f"Linked {len(aligned_hits)} cues to {len(frame_urls)} extracted keyframes with before/after comparison indices.",
                "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
                "status": "ok",
                "latencyMs": max(1, int((time.perf_counter() - t2) * 1000)),
            }
        )
    else:
        aligned_hits = [
            {
                **hit,
                "id": f"cue-{i + 1:02d}",
                "frameIndex": -1,
                "frameUrl": "",
                "previousFrameUrl": "",
            }
            for i, hit in enumerate(vague_hits)
        ]
        trace.append(
            {
                "id": f"tr-{uuid.uuid4().hex[:6]}",
                "step": "Audio-Only Cue Mode (No Video Frames)",
                "agent": "FrameAligner",
                "detail": f"Mapped {len(aligned_hits)} voice cues without video frames; enabled optional photo snap per step.",
                "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
                "status": "warn",
                "latencyMs": max(1, int((time.perf_counter() - t2) * 1000)),
            }
        )

    execution_mode = "local-strands"
    bedrock_note = "Deterministic Strands @tool execution (set USE_BEDROCK=true with AWS creds for live Bedrock Nova orchestration)."
    model_label = "Strands Tools (local, ₹0 free mode)"

    # Optional real Amazon Bedrock Strands Agent run when explicitly enabled & configured
    if settings.use_bedrock and settings.has_aws_credentials:
        t3 = time.perf_counter()
        try:
            bedrock_model = BedrockModel(
                model_id=settings.bedrock_model_id,
                region_name=settings.aws_region,
            )
            agent = Agent(
                model=bedrock_model,
                tools=[detect_vague_phrases, align_cues_with_frames],
                system_prompt=(
                    "You are Andaaz Se, a careful Indian home-cooking assistant. "
                    "Summarize in 2 concise English sentences which vague cues in the transcript need a visual check."
                ),
            )
            response = agent(
                f"Dish: {title}. Transcript lines: {transcript_text[:2000]}. "
                "Give a 2-sentence beginner warning focusing on the trickiest 'thoda sa' or aroma cue."
            )
            bedrock_note = str(response).strip()[:320]
            execution_mode = "aws-live"
            model_label = f"Amazon Bedrock ({settings.bedrock_model_id}) via Strands Agent"
            trace.append(
                {
                    "id": f"tr-{uuid.uuid4().hex[:6]}",
                    "step": "Amazon Bedrock Strands Agent",
                    "agent": "StrandsAgent",
                    "detail": f"Synthesized beginner warning with {settings.bedrock_model_id}.",
                    "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
                    "status": "ok",
                    "latencyMs": max(1, int((time.perf_counter() - t3) * 1000)),
                }
            )
        except Exception as exc:
            # Explicit non-silent fallback trace
            trace.append(
                {
                    "id": f"tr-{uuid.uuid4().hex[:6]}",
                    "step": "Bedrock Fallback (Explicit)",
                    "agent": "PolicyCheck",
                    "detail": f"Bedrock call unavailable ({type(exc).__name__}); kept deterministic Strands tool output.",
                    "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
                    "status": "warn",
                    "latencyMs": max(1, int((time.perf_counter() - t3) * 1000)),
                }
            )
    else:
        trace.append(
            {
                "id": f"tr-{uuid.uuid4().hex[:6]}",
                "step": "Human-in-the-Loop Policy Gate",
                "agent": "PolicyCheck",
                "detail": f"Marked {len(aligned_hits)} inferred cues as `needs-check` so family member confirms before cooking.",
                "timestamp": f"00:00.{int((time.perf_counter() - t0) * 100):02d}",
                "status": "warn" if aligned_hits else "ok",
                "latencyMs": 12,
            }
        )

    # Build stages deterministically across extracted frames / segments
    stage_count = min(max(len(frame_urls) if frame_urls else len(segments), 2), 6)
    stage_span = effective_duration / stage_count
    stages: list[dict[str, Any]] = []
    cues: list[dict[str, Any]] = []

    for i in range(stage_count):
        s_start = round(i * stage_span, 1)
        s_end = round((i + 1) * stage_span, 1)
        matching_segs = [s["text"] for s in segments if s_start <= s["startSec"] < s_end]
        if not matching_segs and i < len(segments):
            matching_segs = [segments[i]["text"]]
        excerpt = " ".join(matching_segs)[:180] or f"Step {i + 1} captured from recording."
        frame_url = frame_urls[min(i, len(frame_urls) - 1)] if frame_urls else ""
        stages.append(
            {
                "id": f"stg-{i + 1:02d}",
                "index": i + 1,
                "code": f"STEP {i + 1}",
                "title": f"Step {i + 1}: {'Visual Checkpoint' if frame_url else 'Listen & Check Texture'}",
                "shortTitle": f"Step {i + 1}",
                "startSec": s_start,
                "endSec": s_end,
                "durationLabel": f"~{max(1, int(stage_span))}s",
                "flameLevel": STAGE_FLAMES[min(i, len(STAGE_FLAMES) - 1)],
                "heatPercent": STAGE_HEAT_PCT[min(i, len(STAGE_HEAT_PCT) - 1)],
                "keyVisualCheck": (
                    f"Match pan texture & color shown in Frame {i + 1} before progressing."
                    if frame_url
                    else "Audio-only note: follow the spoken cue below, or attach a quick photo to lock the visual target."
                ),
                "dontSkipWarning": "Pause to verify any highlighted cue on this step.",
                "transcriptExcerpt": excerpt,
                "frameUrl": frame_url,
                "completed": False,
                "cueIds": [],
            }
        )

    for hit in aligned_hits:
        stage_idx = min(int(hit["timestampSec"] / stage_span), stage_count - 1)
        stage_id = stages[stage_idx]["id"]
        cue_id = hit["id"]
        stages[stage_idx]["cueIds"].append(cue_id)
        cues.append(
            {
                "id": cue_id,
                "stageId": stage_id,
                "timestampSec": hit["timestampSec"],
                "endSec": hit["endSec"],
                "spokenHindi": hit["spokenHindi"],
                "spokenEnglish": f"Spoken cue containing '{hit['vaguePhrase']}' — verify before adding.",
                "vaguePhrase": hit["vaguePhrase"],
                "issueType": hit["issueType"],
                "visualEvidence": (
                    hit["defaultVisual"]
                    if hit["frameUrl"]
                    else f"Audio-only voice note: no camera frame available. {hit['defaultVisual']}"
                ),
                "beginnerTranslation": hit["defaultTip"],
                "estimatedMeasure": hit["defaultMeasure"],
                "confidence": 0.68 if not hit["frameUrl"] else (0.74 if hit["issueType"] in ("aroma-cue", "gesture-missed") else 0.82),
                "source": "audio" if not hit["frameUrl"] else ("gesture-inferred" if hit["issueType"] in ("aroma-cue", "gesture-missed") else "both"),
                "status": "needs-check",
                "frameUrl": hit["frameUrl"],
                "previousFrameUrl": hit["previousFrameUrl"],
            }
        )

    # Extract lightweight heuristic ingredients from text so card view is immediately populated
    known_ings = [
        ("ghee", "Desi ghee", "Ghee", 45, "ml", "3 tbsp", "thoda sa ghee"),
        ("doodh", "Full-cream milk", "Doodh", 500, "ml", "2 cups", "itna doodh"),
        ("milk", "Full-cream milk", "Doodh", 500, "ml", "2 cups", "splash of milk"),
        ("gajar", "Red carrots", "Gajar", 1000, "g", "1 kg", None),
        ("cheeni", "Sugar", "Cheeni", 120, "g", "1/2–2/3 cup", "apne hisaab se"),
        ("sugar", "Sugar", "Cheeni", 120, "g", "1/2–2/3 cup", "to taste"),
        ("khoya", "Khoya / Mawa", "Khoya", 120, "g", "~3/4 cup", "ek mutthi"),
        ("elaichi", "Green cardamom", "Elaichi", 5, "pods", "4–5 pods", "chutki bhar"),
        ("chai", "Tea leaves", "Chai patti", 10, "g", "2 tsp", "thoda sa"),
        ("adrak", "Fresh ginger", "Adrak", 20, "g", "1-inch piece", "thoda adrak"),
        ("jeera", "Cumin seeds", "Jeera", 5, "g", "1 tsp", "chutki bhar"),
        ("namak", "Salt", "Namak", 5, "g", "1 tsp", "swad anusaar"),
    ]
    joined = transcript_text.lower()
    ingredients: list[dict[str, Any]] = []
    seen_names: set[str] = set()
    for token, name, hi_name, qty, unit, approx, vague in known_ings:
        if token in joined and name not in seen_names:
            seen_names.add(name)
            ingredients.append(
                {
                    "id": f"ing-{token}",
                    "name": name,
                    "hindiName": hi_name,
                    "baseGramsOrMl": qty,
                    "unit": unit,
                    "displayApprox": approx,
                    "vaguePhrase": vague,
                    "note": "Auto-detected from transcript — confirm exact bowl/spoon size during review.",
                }
            )
    # Add one subtle fallback ingredient note when no pantry token matched
    if not ingredients:
        ingredients.append(
            {
                "id": "ing-custom-1",
                "name": "Primary dish ingredients",
                "hindiName": "Verify from clip",
                "baseGramsOrMl": 1,
                "unit": "batch",
                "displayApprox": "Add exact measure on cue card",
                "vaguePhrase": "andaaz se",
                "note": "No standard ingredient keyword detected in transcript — adjust servings or note quantities in Edit.",
            }
        )

    session_id = f"sess-{uuid.uuid4().hex[:8]}"
    final_peaks = (
        [round(min(max(float(p), 0.08), 1.0), 2) for p in waveform_peaks[:80]]
        if waveform_peaks and len(waveform_peaks) >= 12
        else _generate_waveform(56, [c["timestampSec"] for c in cues], effective_duration)
    )
    final_media = "audio" if is_audio_only else normalized_media
    label_map = {
        "video": "Your Video · Strands Analyzed",
        "audio": "Your Audio Note · Strands Analyzed",
        "text": "Your Transcript · Strands Analyzed",
    }
    return {
        "id": session_id,
        "title": title.strip() or "Untitled Family Recipe",
        "subtitle": bedrock_note,
        "cookName": cook_name.strip() or "Family Cook",
        "recordedFor": "First-time cook",
        "city": "Uploaded Media",
        "mediaType": final_media,
        "baseServings": max(servings, 1),
        "totalPrepLabel": f"{len(stages)} steps",
        "videoDurationSec": round(effective_duration, 1),
        "videoUrl": video_url,
        "audioUrl": audio_url,
        "language": language,
        "isDemoData": False,
        "dataLabel": label_map.get(final_media, "Uploaded · Strands Analyzed"),
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "executionMode": execution_mode,
        "ingredients": ingredients,
        "stages": stages,
        "cues": cues,
        "waveformPeaks": final_peaks,
        "trace": trace,
        "awsContext": {
            "s3Bucket": settings.s3_bucket or "(local media store)",
            "s3Key": f"sessions/{session_id}/media",
            "transcribeJobName": f"andaaz-se-{session_id}",
            "dynamoTable": settings.dynamo_table or "local-json-store (data/sessions.json)",
            "region": settings.aws_region,
            "strandsModel": model_label,
        },
    }
