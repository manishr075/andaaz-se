# Andaaz Se | A winter recipe in the cook’s own words

Someone making gajar ka halwa for the first time may hear “thoda sa ghee” and miss the spoon that explains it. Andaaz Se keeps the family recording, a useful still and the cook’s confirmed answer together on a recipe page.

The React interface uploads the clip to private Amazon S3 using a signed URL. Amazon Transcribe produces timed speech. FastAPI runs Strands Agents SDK tools to identify ambiguous phrases, align them to the recording and scale confirmed quantities. The browser offers nearby stills. A person chooses the frame and verifies the amount. Edited transcripts use step timing. The app never infers spoon volume from pixels.

The cookbook turns pages between Home, Recipes and Upload. Each recipe can keep photos, a memory and a QR link. The original instructions remain available as the batch size changes.

AI assistance included OpenAI ChatGPT/Codex for implementation, debugging, testing and documentation. The project builds on the Andaaz Se idea suggested in the Winter Hacks brief. Dependency and font credits are in the repository.
