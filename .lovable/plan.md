# AI Image Video: a new Shorts model made of painted pictures

## What you get
- A new Shorts model called **AI Image Video** on the Create page, next to Advanced Video AI and Advanced Cartoon v2.
- It uses the same topic finder, Shorts Writer script steps (facts → spine → hooks → script → critic), quality checks, captions, music and sound as the current Shorts.
- The narrator is ElevenLabs **Adam**, set a little faster than normal.
- Instead of 3D, the video is a fast sequence of painted 9:16 pictures. About 3 pictures every 4 seconds: around 30 for a 40-second Short and 45 for a 60-second Short. Each cut lands on the word it shows.
- The look matches your four examples: dark moody comic style, thick ink outlines, flat shading, warm lamp light against deep navy shadows, red alarm accents, simple expressive faces with sweat drops and motion lines, and detailed rooms.
- The same characters look the same in every picture.
- Each picture gets a slow, gentle push-in so it never feels like a frozen slideshow.
- Daily automation gets a "Short video model" choice: Advanced Video AI or AI Image Video.
- Like the current Shorts, it is made in the background (safe to close the browser), saved after every paid step, and has a working Resume.

## How one video is made
```text
topic → Shorts Writer script → Adam narration (one take)
      → split script into word-timed picture beats (≈0.75 per second)
      → character sheet in the house style
      → paint each beat 9:16 with the sheet as reference → check (characters match, no stray text)
      → hosted assembly: word-timed cuts + gentle push-in + captions + music + sound → private MP4
```

## Cost per video (estimate)
- A 60-second Short uses about 45 pictures + 1 character sheet + about 5 repaints. That is roughly 50 picture generations, plus script and checks, plus one ElevenLabs narration.
- This is fewer paid steps than the 3D render. It uses no GPU render time.

## Technical details
- Engine id `ai-image` added to `video-engines.ts` (`assertVideoEngine` allows it, `isAdvancedEngine` false). `generation-policy.backgroundSupported` covers `ai-image` Shorts.
- Voice: `narration-direction.ts` gets `AI_IMAGE_VOICE_ID = 'pNInz6obpgDQGcFmaJgB'` (Adam, found in the connected ElevenLabs account) with speed 1.1. `generateElevenLabsNarration` takes the voice id and settings as arguments. Advanced Shorts keep "my voice v1". The saved file is stored with its real MP3 type and extension.
- Beats: new `src/lib/image-beats.ts` splits the locked script into phrases. Target count = round(seconds × 0.75), within ±10%. It reuses the `inkPhrases` glue rules and never cuts mid-idea. One beat-prompt AI step writes a literal picture for each phrase (who, action, place, light), following the cast list.
- Style lock: new `src/lib/image-style.ts` holds a constant house-style prompt describing the reference look (text only; the Instagram screenshots are not sent to the image model). Every picture prompt gets it plus "no words or letters".
- Pictures: Azure `gpt-image-1-mini`, portrait 1024×1536, cropped to 1080×1920 at assembly. Character sheet first, then reference edits for shots with people. The existing continuity check and text check run on each picture, with at most 1 repaint each and a cap of 8 repaints per video. Each picture is checkpointed as `image-<n>.jpg` with `step()` fencing, so Resume never pays twice.
- Runner: a new `ai-image` branch in `generation-runner.server.ts` (plus the browser path in `pipeline.ts` for Resume of browser jobs). Progress moves picture by picture.
- Assembly: reuse the hosted still-cut path (`renderStillCuts`). It runs CTC alignment on the Adam take so cuts follow measured word onsets, and adds an ffmpeg zoompan (about 4% push-in per picture) for `ai-image` jobs only. Captions, music and foley use the existing Shorts mixer, with music ducked under the voice. Ink and legacy jobs stay unchanged.
- Automation: `video_automation.settings.shortEngine` (`'advanced' | 'ai-image'`, default `'advanced'`). This needs no schema change, because `settings` is already jsonb. `automationEngine(format, settings)` returns the chosen engine. Settings → Automate gets a select under Short.
- Create page: the Short model select gets "AI Image Video — painted comic pictures, word-timed cuts". The Short length slider allows 20–90 s for this model.
- Tests: beat count (40 s → 30±3, 60 s → 45±4), engine validation, voice routing (Adam for `ai-image`, my voice v1 for Advanced), automation engine choice, and the repaint cap.
- AGENTS.md / memory: record the engine, the voice per engine, and the style lock.

## Verification
- Make one 40-second test Short end to end in the background (with your OK on spend). Check the picture count, 9:16 output, voice, cuts on words, and that captions and music are present. Then share the video before turning it on for daily automation.
