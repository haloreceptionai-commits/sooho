# ElevenLabs Shorts narration
- [x] Connect the owner's saved voice "my voice v1" with informational delivery for new Shorts in both manual and daily generation; preserve long-form and saved takes. Voice/settings access verified without paid audio, all 464 tests pass; this narration update has not yet been published.

# Daily workspace automation
- [x] Add per-workspace Automate controls: on/off, Shorts/long-form, UK time (Europe/London, with daylight-saving changes) and daily posting time; save/reload and mobile verified signed in.
- [x] Save owner-only schedules, deduplicate daily runs and reserve generation one hour before publication; UK DST, two-format deduplication, lease and off/paused tests pass.
- [x] Connect checkpointed Advanced Shorts and documentary long-form generation to resumable scheduled YouTube uploads; preserve uncertain sessions rather than duplicate them.
- [x] Register minute-level managed schedule (job 4), verify local signed requests return 200, unsigned 401 and invalid body 400; leave schedule paused without recurring cost until rollout is verified.
- [x] Verify the published scheduler target: unsigned requests return 401, managed authenticated requests return 200 with zero videos started while rollout is blocked.
- [x] Fix the shared topic-count mismatch: automatic creation needs one fully source-verified topic, while Find topics still requires six fresh suggestions; dedicated tests pass.
- [x] Publish private-only test support and the one-topic automation correction; live authenticated scheduler confirms topicTarget=1. Start the owner's approved tests without changing saved daily schedules. Full suite: 460 tests passed; preview build OK.
- [x] Replace the new-video test gate with a per-workspace posting check that privately uploads one already-finished library video (verified on FACTS & ROBI, Nov 26); interrupted generation steps retry once after 3 minutes instead of stopping; scheduler runs every 5 minutes (job 4 active).

# Carthage long-form recovery
- [x] Replace the Shorts-only acoustic limit with bounded long-form inference; deployed Azure/Apify, 11 alignment tests and 428 app tests passed; Carthage aligned in 32.3 seconds.
- [ ] Recover Carthage preview after fixing five advertised-but-undrawn props; full rendering still requires the owner's existing picture/timing approval.

# Spartacus documentary recovery
- [x] Recover saved Spartacus assembly without regenerating media and verify the completed video (544.73 seconds, 244 MB).
- [x] Include character cutouts in documentary media validation and signing; restore documentary Resume; 418 tests passed and preview build OK.

# Workspace dashboard home
- [x] Fix workspace menus to start closed and toggle on click without navigating; remove repeated workspace-card Views and verify desktop/mobile.
- [x] Rename the existing Main workspace to Facts & Robi without changing its videos or connection.
- [x] Make home an all-workspace dashboard with live YouTube totals, per-workspace KPIs, refresh, and connection/error states; retain creation modes on Create video.
- [x] Test aggregation and verify the signed-in home, refresh, and navigation on desktop/mobile.

# Benchmark-quality plan (approved Nov 14, one step per "next")
- [x] 1. Benchmark measurement kit: shot lists, scorecard, our 2 videos scored
- [~] 2. Headless Blender renderer on scale-to-zero Azure render machines — renderer live on Azure T4 (Cycles), test shot depth 6/render 6 vs benchmark 6.75/7.17; parity continues in steps 3–4; speed needs more GPUs or lighter frames
- [~] 3. CC0 asset library and set kits — 94 pinned offline files; Azure sets11 execution qfnlp9b succeeded with all 15 stills, 17 tests pass. Floating outdoor lamps now have support posts; scanned surfaces no longer interpret tangent normals as world coordinates; palette props gain grain. Mine scores 7, castle/battlefield recover to 6/5, but village/street and room/saloon remain 5; overall render mean 5.73 vs benchmark 7.17. NOT accepted: finish set composition and richer recognisable scenery before step 4; production unchanged.
- [~] 4. Benchmark-style characters — cast6 uncropped 1080x1920 swing/cheer clip verified 5.000s/150 frames; qa8 full 150-frame geometry checks plus five crouch/fall/cheer/panic review frames succeeded after fixing falling shoe penetration. 32 tests pass. Remaining corrected all-action contact review and benchmark look/stronger swing; production unchanged.
- [x] 5. Unusual story objects with moving parts — 10 objects pass label-free recognition (qa10); all 13 object actions pass 3-vote action review plus 780 per-frame geometry checks (mech17, object-motion-audit.json). Production unchanged.
- [~] 6. Shot director rewrite — Codex plans gated by shot_director.py (100% spoken-concept coverage, 1-2 shots per sentence, backdrop-change band, no unspoken props or unrelated places); new rail_joint and money_bag objects. Both plans accepted; blind still review mine 16-17/31 (fit 5.97), rail 13/24 (fit 6.58). See blender/director-plans/step6-audit.json. Production unchanged.
- [~] 7-10. Step 7 built (explosion, smoke, fire, sparks, dust, rain, 380-person crowds, whip pan, shake); blind judge recognises both test shots 3/3 but quality 6/10 vs benchmark 9. Step 8 built: frame-locked sound cues, 16 pinned CC0 sounds, tunnel echo, distance/pan, voice-safe -14 LUFS master; explosion and narrated pickaxe clips pass blind listening 3/3, crowd clip 2/3 (needs a real crowd-cheer recording). Steps 9-10 started Nov 16; actual script reviews reject all three second drafts; full renders not dispatched. Owner asked Nov 15 20:05 to do steps 7 to 10 together (effects/cameras/crowds, sound, scripts, three 60s videos + review)
- [ ] 8. Sound matched to picture
- [~] 9. Script and picture together — Nov 16: script_picture.py now uses the owner gold shape (contradiction hook, loops every 3-4 lines, payoff, hook echo, no repeats/like/we) with shape checks; rerun (full-tests/*-v3, 3 rounds each): rail and mine still fail evidence/drawable checks, battle passes checks but 0/3 judges (engagement 5-6 vs benchmark 9, unsupported details, opening not concrete). Blocks step 10.
- [~] 10. Full 3-video test, speed and launch — full_video_gate.py built and tested; current release-audit lists 49 missing/failed evidence checks. 86 Blender tests pass. No full renders launched from rejected scripts. Remaining: accepted scripts, CTC voice timing, three complete 1800-frame tests, real scorecard/audio/speed checks, engine-aware saved recovery integration, owner review. Earlier quality and crowd-sound gates remain open; production unchanged.

# Roadmap — Advanced Video AI v2
- [~] Nov 16 owner exact-script Hannibal test: Create page "Your own script" (word-for-word, coordinator too); fixed scene-text punctuation mismatch, BC years, shared animal list, invisible Retry label. Video ouovamww finished 46.8s. Open: oxen herd not visible in that render (animal fix deployed after), night lighting, floor/backdrop seam, sandbox browser pauses break long browser-stage runs.
- [~] Nov 16 master audit Stage A (topic-independent): World Pack per story (places from each scene's location, year from narration), painted far/mid backdrop layers (locked style, no-text check, 8-painting cap), era-incompatible kits never used, whole-shot scenery clearance. Code + 125 tests + free local test still done. Remaining: owner-approved paid preview stills on 3 unrelated topics, Azure worker image rebuild. Stages B-F wait for approval.
- [ ] Nov 16 owner correction: integrate topic-independent story-derived planning, asset resolution and composition/preview rules into future generation; Molasses is regression evidence, not a special production path. Verify across unrelated topics without closest-wrong assets.
- [~] Nov 16 owner character replacement: superseded Snow with owner-uploaded Quaternius male Hoodie and Animated Woman only; ship/city untouched. Both FBXs preserved as asset pointers; each contains 79 bones and 24 clips. Opt-in cast model importer supports verified idle/walk/run/fall bindings and fails unsupported actions instead of guessing; corrected FBX opaque palette alpha. Three local pair stills + 720 finite-mesh checks and 115 tests pass. Remaining: owner preview approval, held-prop/facial/era-clothing adapters, story-derived identity selection and worker asset materialization/deployment before automatic production replacement. No paid render or Stage 2b started.
- [x] Accelerate and verify topic discovery: Parallel fast searches + two parallel exact-passage reviews replace oversized full-page reviews. Real owner search returned six facts in 48.4 seconds; saving, selection and saved reload verified; 13 tests passed. Instant fresh research is not promised.
- [x] Script: 3 repairs, word budget by length, kid-level word checker, keep-watching judge
- [x] Cast: people/animals/objects named in script get cards (up to 4)
- [x] Poses: stand/reach/shock/happy cards, pose switching, talk bounce, card shading
- [x] Speed: skip review sheets for advanced preflight
- [x] Tests, local frames, Azure rebuild, publish, 12s + 60s test videos
- [ ] 60s Short in 2–3 min: currently ~12 min (script ~3, painting ~2.5, drawing ~6.5, encode ~3); needs faster drawing/encoding
- [ ] Odd plain orange closing shot and a white blocky 3D model seen in the emu test
- [x] Mine Salting benchmark: compared latest completed video, documented verified gaps, and obtained plan approval
- [x] First quality pass: Advanced-only deliberate editing, card-bound camera-key fitting, speech music ducking; 36 worker tests and saved-card frame checked
- [ ] Full articulated-action upgrade, literal mechanism worlds, licensed sound library, voice audition and full production repeat/recovery tests
- [ ] Complete the approved remaining upgrade and create a motion-and-sound test requested November 14
- [ ] Finish interrupted motion test, repair disconnected puppet joints, and verify saved production test recovery
- [ ] November 14: strengthen the first three spoken words, connected sentences and cause-and-effect; verify history and mechanism scripts through real generation
- [x] Match Mine Salting sound with the current narrator: owner selected new sample 03 Fast explainer; use its Puck directions for new Shorts, preserve long-form Charon and saved takes. ElevenLabs disconnected; no identical-reference claim.
- [x] Create five new current-narrator delivery auditions for owner selection; five equally loud, decode-checked Puck MP3s delivered; sample 03 selected.
- [x] Improve Advanced music and spoken-action effects: varied original pizzicato/bass/brushed rhythm, timed editorial sweeps/metal jingles/thunder, existing contact Foley and speech ducking preserved. 17 tests passed; sample-03 mix decoded with no clipping; Azure cc17/cc18 succeeded. Full video listening comparison remains unverified.
- [ ] A. Owner idea Nov 15 21:01: AI-generated story objects (geometry/materials) saved as reusable GLB library assets (high priority, after steps 7-10)
- [ ] B. Owner idea: visual + meaning-based model retrieval instead of keyword matching (high priority)
- [ ] C. Owner idea: rigged 3D characters with clothing, expressions, gestures and reusable animations (major upgrade)
- [x] Shorts Writer v4 switched on (SHORTS_WRITER_V4=on) with automatic fallback to the backup writer
- [x] Fixed empty cartoon direction + character-name repair; Emu War test video finished and saved
- [x] Nov 16 owner: new Blender 3D engine connected to real Advanced videos; Emu War test video made and saved (47 s)
- [x] Nov 16 owner: 3D engine quality pass — art director (places, camera grammar, walking/running, herds), GPU speed (draw 40 min -> 9 min). Next: show story objects (tank, flood) in 3D, fewer face-blocking close-ups
- [~] Nov 16 staged brief: Stage 1 plumbing approved; Stage 1.5 rendered. Stage 2a: 23 local stills/contact sheet delivered, no paid art or Azure jobs; requested scenery cleared, wave visible ~26.8% nontransparent height, faces <=39.8%; 110 tests + Blender geometry check pass. Remaining clipped tank/people and open office wall flagged; not full-frame motion certification. STOPPED for owner sheet approval. Stage 2b blocked by approval: 1919 Boston parallax backgrounds + lighting, three stills. Stage 2c blocked by 2b approval: burst VFX/slow motion + sound cues, burst preview only. Upper-estimate +25% cap before each stage. Stage 3 blind QA + missing-asset log + human A/B; final 1904 + Molasses.
- [ ] Nov 16 owner hybrid brief (superseded by staged brief above): free-text shot plan per line (1.5-3 s, mechanism close-up every 4 shots); parametric 3D humans (no AI-painted humans); AI cards for objects/landmarks + 2-3 layer AI backdrops; one style lock with rejection; neutral sky+ground fallback (never nearest wrong kit); per-shot vision QA (2 retries then neutral); missing-asset log; no text-to-3D; re-render 1904 marathon + Molasses Flood with shot plan, QA verdicts, video; approve only with zero wrong locations
- [ ] Pinned 'explosion' sound source changed upstream: full cartoon image rebuilds fail at fetch-sounds until re-pinned (the :blender image builds on :slim, unaffected)
- [x] Dec 1: videos stalled at 3% and daily posts stopped — background making for new videos, Resume for paused ones, Azure timeout/safety-filter retries, one failed day no longer pauses the schedule, late daily videos post when ready (owner kept 1-hour start). Needs publishing to go live.
- [x] Dec 1: "Axe Murders" Short reached the render stage in the background
- [x] Dec 1: AI Image Video Shorts model (Adam voice, ~0.75 painted 9:16 pictures/s, moody ink comic look, push-in + captions), Create page option and daily automation "Short video model" choice. Assembler redeployed.
- [x] Dec 1: AI Image Video first real test Short done ("The London Beer Flood of 1814", 37.6 s, 30 pictures)
- [x] Dec 1: AI Image Video pictures paint several at once (40 s Short took ~35 min painting one by one); every picture stays saved the moment it is made
- [x] Dec 2: background assemblies crashed at start (custom-domain finish address); fixed, watchdog now flags stopped assemblies, "Try assembly again" button added
- [x] Dec 2: AI Image Video uses the owner's saved voice, ElevenLabs sound effects on the spoken words, and stronger opening hooks (all Shorts)
