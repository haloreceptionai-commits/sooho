import type { Settings } from './store';
import type { ScriptCheckpoint, SeedanceCheckpoint } from './pipeline';
import { aiImageStoryboardOperation, checkAiImageOperation, generateImageOperation, generateVoiceOperation } from './pipeline-operations.server';
import { splitImageBeats, mayRepaint } from './image-beats';
import { AI_IMAGE_STYLE } from './styles';
import { speakable } from './story-v2';
import { validateSoundCues, type SavedSoundCue } from './sound-cues';
import { preserveGenerationCheckpoint } from './generation-checkpoint';

export interface AiImageAPI {
  step<T>(key: string, identity: string, fn: () => Promise<T>): Promise<T>;
  asset(key: string, base64: string, mime: string): Promise<string>;
  read(path: string): Promise<string>;
  /** Path of an asset already saved under this job, or null; lets a cut-off batch reuse every finished picture. */
  saved(key: string): Promise<string | null>;
  up(patch: Record<string, unknown>): Promise<void>;
}

const BOARD_BATCH = 40;
/** Pictures painted at the same time; each request stays well under the ~100 s gateway limit. */
export const PAINT_BATCH = 5;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Rate-limit refusals are not charged, so they are retried; any other failure surfaces. */
async function paintWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (attempt >= 2 || !/^\[429\]/.test(String((e as Error)?.message ?? e))) throw e;
      await sleep(8000 * 2 ** attempt);
    }
  }
}
/** Runs every job to the end (so finished pictures are all saved) before reporting the first failure. */
async function settleAll<T>(jobs: Promise<T>[]): Promise<T[]> {
  const out = await Promise.allSettled(jobs);
  const bad = out.find(r => r.status === 'rejected');
  if (bad) throw (bad as PromiseRejectedResult).reason;
  return out.map(r => (r as PromiseFulfilledResult<T>).value);
}

/** AI Image Video: the owner's saved narrator voice, ElevenLabs sound effects on the words that name them, word-timed comic pictures in one locked house style, every paid step checkpointed. */
export async function backgroundAiImage(script: ScriptCheckpoint, input: { topic: string; durationSec: number }, settings: Settings, api: AiImageAPI): Promise<SeedanceCheckpoint> {
  const { plan } = script;
  const spoken = plan.scenes.map(sc => ({ ...sc, narration: speakable(sc.narration.trim()) }));
  const beats = splitImageBeats(spoken, input.durationSec);
  if (!beats.length) throw Error('The script has no spoken lines to picture');
  const text = beats.map(b => b.narration).join(' ');
  const voicePath = await api.step('voice/ai-image', text, async () => {
    await api.up({ stage: 'voice', progress: 13, detail: 'Recording the narration…' });
    const take = await generateVoiceOperation({ data: { text, voice: 'owner', deployment: settings.ttsDeployment, style: 'ai-image' } });
    return api.asset('voice-ai-image.mp3', take.audio, take.engine === 'elevenlabs' ? 'audio/mpeg' : 'audio/wav');
  });

  const cast = plan.characters.slice(0, 4).map(c => ({ name: c.name, look: c.look }));
  const shots = new Map<number, { visual: string; cast: string[] }>();
  for (let b = 0; b < beats.length; b += BOARD_BATCH) {
    const batch = beats.slice(b, b + BOARD_BATCH).map((sc, k) => ({ i: b + k, text: sc.narration, scene: sc.image_prompt.slice(0, 700) }));
    const got = await api.step(`ai-image/board/${b}`, JSON.stringify({ batch, cast }), async () => {
      await api.up({ stage: 'images', progress: 16, detail: `Planning the pictures · ${Math.min(b + BOARD_BATCH, beats.length)}/${beats.length}` });
      return aiImageStoryboardOperation({ beats: batch, cast, topic: input.topic, deployment: settings.scriptDeployment });
    });
    for (const s of got) shots.set(s.i, { visual: s.visual, cast: s.cast });
  }

  let sheet: string | undefined;
  if (cast.length) {
    const sheetPath = await api.step('ai-image/sheet', JSON.stringify(cast), async () => {
      await api.up({ stage: 'images', progress: 18, detail: 'Designing the characters…' });
      const take = await generateImageOperation({ data: { prompt: cast.map(c => `${c.name}: ${c.look}`).join('; '), aspect: 'landscape', deployment: settings.imageDeployment, quality: settings.imageQuality === 'high' ? 'high' : 'medium', style: AI_IMAGE_STYLE, sheet: true } });
      if (!take.image) throw Error('Character reference was blocked');
      return api.asset('sheet.jpg', take.image, 'image/jpeg');
    });
    sheet = await api.read(sheetPath);
  }

  const soundCues = settings.soundEffects ? await aiImageSounds(beats.map(b => b.narration), input.topic, settings, api) : [];

  const quality = settings.imageQuality === 'high' ? 'high' : 'medium';
  const images: string[] = [];
  let repaints = 0, matched = 0, checked = 0;
  const specs = beats.map((beat, i) => {
    const shot = shots.get(i) ?? { visual: beat.image_prompt, cast: [] };
    const who = cast.filter(c => shot.cast.includes(c.name)).map(c => `${c.name}: ${c.look}`).join('; ');
    // The first picture sells the hook: the scroller decides in under two seconds.
    const opening = i === 0 ? ' OPENING SHOT OF THE VIDEO: the single most striking, dramatic image of the story, close and bold, strongest light-dark contrast, a frozen moment of danger or surprise that makes a scroller stop.' : '';
    const prompt = `${shot.visual}${opening} The narrator is saying: "${beat.narration}". Vertical 9:16 composition with the main subject in the middle band, nothing important at the very top or bottom edge.`;
    return { i, who, prompt };
  });
  const paint = (s: { prompt: string; who: string }, extra: string) => paintWithBackoff(() => generateImageOperation({ data: { prompt: `${s.prompt}${extra}`.slice(0, 3000), aspect: 'portrait', deployment: settings.imageDeployment, quality, style: AI_IMAGE_STYLE, cast: s.who, ...(s.who && sheet ? { reference: sheet } : {}) } }));
  // Each picture is uploaded the moment it is painted; a retried batch reuses saved files instead of paying again.
  const paintSaved = async (key: string, s: { i: number; prompt: string; who: string }, extra: string) => {
    const existing = await api.saved(key);
    if (existing) return existing;
    const take = await paint(s, extra);
    if (!take.image) throw Error(`Picture ${s.i + 1} was blocked; no silent substitution`);
    return api.asset(key, take.image, 'image/jpeg');
  };
  for (let b = 0; b < specs.length; b += PAINT_BATCH) {
    const group = specs.slice(b, b + PAINT_BATCH);
    const last = b + group.length;
    const painted = await api.step(`images/${b}`, JSON.stringify(group), async () => {
      await api.up({ stage: 'images', progress: 20 + Math.round(b / specs.length * 48), detail: `Painting pictures · ${b + 1}-${last}/${specs.length}` });
      return settleAll(group.map(s => paintSaved(`image-${s.i}.jpg`, s, '')));
    });
    const verdicts = await api.step(`checks/${b}`, JSON.stringify(painted), async () => {
      await api.up({ stage: 'images', progress: 20 + Math.round((b + group.length * 0.7) / specs.length * 48), detail: `Checking pictures · ${b + 1}-${last}/${specs.length}` });
      return settleAll(group.map(async (s, k) => checkAiImageOperation({ image: await api.read(painted[k]!), sheet: s.who ? sheet : undefined, cast: s.who, deployment: settings.scriptDeployment })));
    });
    const fixes: { k: number; fix: string }[] = [];
    group.forEach((s, k) => {
      const verdict = verdicts[k]!;
      if (s.who && sheet) { checked++; if (verdict.score >= 6) matched++; }
      if ((verdict.text || verdict.score < 6) && mayRepaint(repaints, false)) {
        repaints++;
        fixes.push({ k, fix: verdict.text ? ` Remove every word, letter and number (found: ${verdict.what}); show it without any text.` : ` Match the reference sheet exactly: ${verdict.issue}` });
      }
    });
    const final = [...painted];
    if (fixes.length) {
      const fixed = await api.step(`repaints/${b}`, JSON.stringify(fixes.map(f => ({ path: painted[f.k], fix: f.fix }))), async () => {
        await api.up({ stage: 'images', progress: 20 + Math.round((b + group.length * 0.9) / specs.length * 48), detail: `Touching up ${fixes.length} picture${fixes.length > 1 ? 's' : ''} · ${b + 1}-${last}/${specs.length}` });
        return settleAll(fixes.map(f => paintSaved(`image-${group[f.k]!.i}-repaint.jpg`, group[f.k]!, f.fix)));
      });
      fixes.forEach((f, n) => { final[f.k] = fixed[n]!; });
    }
    images.push(...final);
  }
  await api.up({ stage: 'images', progress: 69, detail: 'Pictures ready · sending to assembly…' });
  return {
    plan: { ...plan, scenes: beats }, gate: script.gate, report: script.report, hookType: script.hookType,
    continuity: checked ? matched / checked : 1, images, voice: [{ path: voicePath, scenes: beats.map((_, k) => k) }],
    ...(soundCues.length ? { soundCues } : {}),
  };
}

/** Plans and makes the ElevenLabs sound effects; each file is saved as it finishes and reused on retry.
 * Sound is an extra: if ElevenLabs refuses, the video continues with the built-in foley instead of failing. */
async function aiImageSounds(lines: string[], topic: string, settings: Settings, api: AiImageAPI): Promise<SavedSoundCue[]> {
  try {
    const { planSoundCues, generateSoundEffect } = await import('./sound-cues.server');
    const cues = await api.step('ai-image/sfx-plan', JSON.stringify(lines), async () => {
      await api.up({ stage: 'images', progress: 19, detail: 'Choosing the sound effects…' });
      return validateSoundCues(await planSoundCues({ beats: lines.map((text, i) => ({ i, text })), topic, deployment: settings.scriptDeployment }), lines);
    });
    if (!cues.length) return [];
    return await api.step('ai-image/sfx', JSON.stringify(cues), async () => {
      await api.up({ stage: 'images', progress: 19, detail: `Making ${cues.length} sound effect${cues.length > 1 ? 's' : ''}…` });
      return settleAll(cues.map(async (c, n) => {
        const key = `sfx-${n}.mp3`;
        const path = await api.saved(key) ?? await api.asset(key, Buffer.from(await generateSoundEffect(c.sound, c.seconds)).toString('base64'), 'audio/mpeg');
        return { path, scene: c.beat, word: c.word, gain: c.beat === 0 ? 0.8 : 0.65 };
      }));
    });
  } catch (error) {
    preserveGenerationCheckpoint(error);
    console.error('AI Image Video sound effects skipped:', error instanceof Error ? error.message : error);
    return [];
  }
}
