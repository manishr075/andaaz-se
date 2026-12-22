# Andaaz Se | A winter recipe in the cook’s own words

When Dadi says “thoda sa ghee”, a first-time cook may miss the spoon she held up. A transcript preserves her words. It still leaves one question. How much did she actually use?

Andaaz Se lets a family bring a cooking video, voice note or written instructions into a digital cookbook. A recipe can keep the original line, a nearby still and the cook’s answer together. In the halwa example, the cook confirms two tablespoons for four people. The ingredients scale to four tablespoons for eight, while the original line stays unchanged. Unanswered questions remain visible.

## What runs where

The browser edition stores recipes on the device. Its rules handle typed steps and imported captions. The Python edition uses Strands Agents SDK tools for phrase matching, matching timestamps to frames and scaling known measurements. These tools use explicit rules. They do not infer quantities from a frame.

The AWS integration uses Boto3 to sign private Amazon S3 uploads and start Amazon Transcribe jobs. Word timestamps help locate gestures in the original recording. Only a person can confirm the amount. The SAM template describes an optional deployment with Lambda, API Gateway, DynamoDB and Amplify Hosting.

Private S3 setup and deployment package upload succeeded during development. The hosted stack rolled back after permission errors. Live end-to-end transcription and hosting remain unverified.

## Credits and scope

The Winter Hacks brief suggested the Andaaz Se scenario. ChatGPT and Codex assisted with implementation, testing, troubleshooting, documentation and demo editing. ElevenLabs supplied the narration. The portable browser build and guided example are post-event improvements. See the repository README for dependency and font credits.
