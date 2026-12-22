# Andaaz Se

**“Thoda sa ghee.” How much is a little?**

A first-time cook making gajar ka halwa might miss the spoon that Dadi held up when she said those words. Andaaz Se keeps the original line, the moment in the recording and the family’s answer on one recipe card. The cook decides what the gesture meant.

![Dadi’s halwa example in the interactive cookbook](demo-kit/sample.webp)

## Try it in a minute

1. Open an empty cookbook and choose **Try Dadi’s halwa**. Review the editable example and choose **Save recipe**.
2. Choose **Add answer** beside “thoda sa”. Enter **2 tablespoons**, link **Ghee**, and enter **2** and **tbsp** in the amount and unit fields. Choose **Save & confirm**.
3. Under **Ingredients**, change 4 servings to 8. Ghee changes to 4 tbsp and grated carrots to 1000 g.
4. Open **Recipe card**. Check that the original words remain. **Review step 3** jumps to the remaining texture question. The **Recipes** filter lists dishes that still need an answer.

## Choose where to cook

| Edition | What runs | Where the recipes live |
|---|---|---|
| Browser | TypeScript rules for written steps, media with typed or imported captions, review and scaling | IndexedDB in this browser |
| Local server | FastAPI and Strands Agents SDK tools, with optional Faster Whisper | The kitchen computer |
| AWS integration | Private S3 uploads and Amazon Transcribe word times with the Python tools | The kitchen computer by default, or DynamoDB in the optional hosted stack |

The browser edition runs independently of AWS. It shares the Python vocabulary and uses its own implementation of the rules. Automatic transcription needs the server edition. A successful browser demo does not verify cloud access.

### Build a portable copy

Use Node.js 22 or 24. From the repository root run

```sh
cd frontend
npm ci
npm test
npm run build:offline
```

Open **dist-pages/Andaaz-Se.html** in a recent desktop browser. This file includes its fonts and artwork. For static hosting, use the contents of **dist-pages** with **index.html** as the entry point. Run `npm run build:pages` if you only need the static website. The standard `npm run build` still produces the API-connected site in **dist**.

A browser draft keeps text as you turn pages in the current tab. Attachments need to be selected again. Save before refreshing. The browser edition accepts clips up to 30 MB and stores them locally. Clearing site data, changing browsers or moving a standalone file may make saved recipes unavailable. Use **Print / PDF** for a written copy and back up recordings separately. Share the empty HTML file, never the contents of your browser profile.

When editing the Python vocabulary, run `cd backend && uv run --frozen python export_rules.py` and commit the updated JSON with your changes. The tests check that both editions share ingredient aliases, units and cue patterns.

## Three-service AWS demo on CachyOS

[Set up the private kitchen](infra/AWS-KITCHEN.md) for direct S3 upload, Amazon Transcribe word timestamps and Strands Agents SDK tools. Use `python3 start.py --setup-aws` once after sign-in and `python3 start.py --aws` for daily use. Cloud charges may apply. Browser navigation turns the book forward and back. How it works opens a paper note without losing the current draft. Escape or Back to the book closes it. Reduced motion skips both effects.

## Local-only alternative on CachyOS

From a fresh checkout with Python, uv, Node.js 22 or 24 and npm installed, run

```sh
uv python install 3.12
python3 start.py --speech
```

Open http://127.0.0.1:8000. The launcher builds the frontend when absent. Rebuild with `cd frontend && npm ci && npm run build` after pulling frontend changes. For a lightweight setup without speech use `python3 start.py`. Use the same checkout for future runs to keep your library.

1. Upload a short clip, choose **Transcribe locally** and review the result. Faster Whisper downloads its multilingual base model on first use. Inference runs on the server CPU. In LAN mode recordings go to the computer hosting the app. This local option is disabled for Lambda and S3 storage.
2. Keep local transcription under 10 minutes. For a longer recording, type or import timed captions. Editing the transcript switches to line timing for safety. Check times and line breaks before saving.
3. Open **AWS Strands** above the cook guide to see actual tool timings and counts. The Python SDK calls deterministic tools for phrase matching and timestamp alignment. Local Whisper provides word times for unedited output. Otherwise the guide uses the start of each step, estimating missing times.
4. Select a flagged step and choose a phrase. The browser decodes up to five nearby stills across three seconds. Select a still to save one reference per step. Use the player for finer adjustments. Choose **Add answer** and link the verified amount to an ingredient.
5. Change servings under **Ingredients**. The Strands scaling tool returns quantities for measured items. If unavailable, the browser displays its own calculation and a warning. The card scales from the original batch. Reopening resets the serving preview.

## Book pages and attachments

Save a recipe, then choose **Recipe card** in the cook guide. From the index, select any saved dish to go straight to its book pages. Use **Cook guide** to work through the steps or change servings. Previous and Next appear when there are multiple dishes.

Choose **+ Photo · Audio · Video · QR** to add a family memory, a cover image, a voice note, a video and an HTTPS link. The printed QR opens the link you provide. It does not publish files on your computer. Make sure relatives have permission to open the link. Use **Record voice note** on localhost to request microphone access, or upload an audio file. Attached audio and video play in full. Use the initial upload for step-by-step playback.

Attachments are visible to everyone with kitchen access. Replacing or removing a clip can leave its old file in media storage. Back up before cleaning unused files. A saved memory and QR destination are included in exports. The print view omits playback controls.

## Start on a laptop

1. Use a fresh checkout or extract a release ZIP to a new folder. Open a terminal in the `andaaz-se` directory beside `start.py`. Keep this folder separate from any older installation.
2. Use Python 3.12 and either `uv` or the standard Python `venv` and `pip` tools. The first launch needs an internet connection for Python packages. Source checkouts need Node.js and npm on the first run.
3. Run the following command on Linux or macOS. On Windows, use `py -3.12 start.py`.

   ```bash
   python3 start.py
   ```

4. Wait for “Application startup complete” and open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the terminal open. Stop the app with Ctrl+C. If the port is busy, use `python3 start.py --port 8080` and open port 8080 instead.

The launcher uses the existing uv lock when uv is available. Otherwise it creates a virtual environment inside `backend` and installs `requirements.txt` using pip. You can run the installed server again with `backend/.venv/bin/python backend/serve.py` on Linux. No AWS account is needed locally. Node is only required to build the interface.

## Open it on your phone

1. Put the computer and phone on the same trusted private network. A private hotspot is often easier than shared hostel Wi-Fi, where client isolation may prevent devices from reaching each other.
2. Stop any existing instance. From the project folder, run `python3 start.py --lan`.
3. Open the printed **Phone** address on the phone. If several are printed, choose the computer’s Wi-Fi IPv4 address. If none is printed, use the computer's Wi-Fi address followed by the selected port, for example `http://192.168.1.20:8000`. The address 127.0.0.1 always refers to the current device.
4. Enter the temporary kitchen key shown in the terminal on both devices. A new key is generated on each LAN start unless you configured one in `backend/.env`. Keep the computer awake. If a firewall asks, allow access only from your private network.
5. Refresh the page to pick up edits from another device. If the recipe was changed elsewhere, reopen it before saving again.

This is one shared household library. Anyone with the key can read, edit or delete any recipe in it. LAN traffic uses plain HTTP. Keep it on a trusted network, avoid public Wi-Fi and do not forward the port to the internet. For computer-only use, start without `--lan`.

## Try it in a minute

1. Choose **Start with written steps**. Name the dish “Masala chai” and choose two servings.
2. Type these three lines in Instructions and save. They are an example for testing, never preloaded.

   ```text
   Heat 100 ml milk with 100 ml water.
   Add thoda sa sugar and 1 tsp tea leaves.
   Strain into two cups.
   ```

3. Select step 2 and **Add answer**. Once you know the amount, enter it. To include it in scaling, select **Sugar** and enter the numeric amount and unit for the original two servings. Press **Save & confirm**.
4. Review **Ingredients**. Change servings to four. Milk should now read 200 ml. Use **Edit ingredients** to correct the base amounts or add anything missed.
5. Open **Recipe card** to print or save a PDF, copy Markdown, or download JSON. The original instructions and notes stay unchanged when the ingredient list scales.

## Using a recording

- Choose **Upload video** or **Upload audio**. Type the steps, import TXT, SRT or VTT, use local Whisper with --speech, or use a configured Amazon Transcribe deployment.
- Write one instruction per line. Use `[00:03] Add the milk` or `[00:03.250] Add the milk` to set a start time. Untimed lines are spaced between timestamps. Review the transcript before saving. To change the source transcript later, create a new recipe.
- With video, pause or drag the player to the right moment and select **Use this frame**. Automatic stills are six evenly spaced samples. A sample can miss the gesture. A reference photo can be attached to any step.
- The browser must support the actual codec. Accepted video extensions are MP4, MOV, M4V and WebM. Audio includes MP3, WAV, M4A, OGG, OPUS, AAC and WebM. Limits are 80 MB, one hour, 12,000 characters and 300 steps. Large clips may have native playback controls without a waveform.
- The timer uses the minutes you enter. A recording's length is never treated as cooking time. The current timer belongs to the open guide and ends if you leave it.
- Read aloud depends on voices installed in the browser or configured cloud speech. Browser clipboard restrictions may cause Copy Markdown to download an MD file on a phone.

## What the app can infer

Strands SDK tools apply Hindi, Hinglish and English phrase rules and map lines to their nearest sampled frame. The parser recognises a limited pantry vocabulary and adjacent numeric amounts, including simple fractions. Unknown measures stay blank. A photo is evidence for the cook to inspect. The software does not count spoons, measure food from pixels or detect smells. Review the list, especially repeated ingredients, ranges and mixed units.

### How data moves

```mermaid
flowchart TD
    Clip[Recording] --> Browser[Browser samples frames and audio]
    Browser --> Store[Local disk or private S3]
    Store -->|Optional S3 job| Speech[Amazon Transcribe]
    Speech --> Lines[Editable transcript]
    Words[Typed steps or captions] --> Lines
    Lines --> API[FastAPI and Strands tools]
    Browser --> API
    API --> Review[Cook checks measurements]
    Review --> Data[Local JSON or DynamoDB]
    Data --> Card[Cook guide and recipe card]
```

## Storage and development

- Local data lives in `backend/data/`. Back up that entire directory with the app stopped. Use one server worker. The test suite uses an isolated temporary folder. This package contains no old database, recordings or keys. Earlier experimental data formats have no automatic migration.
- Local deletes remove the recipe and its unshared recording. An upload interrupted before the recipe saves can leave a file in `backend/data/media/`. Check backups and references before manually clearing files.
- The optional `backend/.env` is read by `backend/serve.py`. Copy `backend/.env.example` only if you want to override defaults. Never commit this file.
- For frontend changes, use Node 22 or 24. Run `npm install` and `npm run build` in `frontend/` to regenerate the bundled interface. For hot reload, run `npm run dev` there with the API running on port 8000. The Vite address is [http://127.0.0.1:5173](http://127.0.0.1:5173).
- For backend tests, run `uv run --frozen --python 3.12 python -m pytest -q` inside `backend/`. Without uv, install pytest into the backend environment and run its Python with `-m pytest -q`.
- See [AUDIT.md](AUDIT.md) for verification and limits, [infra/README.md](infra/README.md) for optional cloud setup and [demo-kit/README.md](demo-kit/README.md) for a recording outline.


## Credits and implementation

The Winter Hacks brief from WeMakeDevs and AWS Builder Center suggested the Andaaz Se scenario. The book artwork and visual assets come from the supplied cookbook edition. EB Garamond, Caveat and Kaushan Script are distributed with their SIL Open Font License files in frontend/public. The app uses React, Vite, Lucide, qrcode-generator, FastAPI, Strands Agents, boto3 and optionally faster-whisper. OpenAI ChatGPT/Codex assisted with implementation, testing and documentation. See the package manifests and lockfiles for dependencies.
