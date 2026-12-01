import type { Settings } from './store';
import type { ScriptCheckpoint, SeedanceCheckpoint } from './pipeline';
import { aiImageStoryboardOperation, checkAiImageOperation, generateImageOperation, generateVoiceOperation } from './pipeline-operations.server';
import { splitImageBeats, mayRepaint } from './image-beats';
import { AI_IMAGE_STYLE } from './styles';
import { speakable } from './story-v2';

export interface AiImageAPI {
  step<T>(key: string, identity: string, fn: () => Promise<T>): Promise<T>;
  asset(key: string, base64: string, mime: string): Promise<string>;
  read(path: string): Promise<string>;
  up(patch: Record<string, unknown>): Promise<void>;
}

const BOARD_BATCH = 40;

/** AI Image Video: Adam narration, word-timed comic pictures in one locked house style, every paid step checkpointed. */
export async function backgroundAiImage(script: ScriptCheckpoint, input: { topic: string; durationSec: number }, settings: Settings, api: AiImageAPI): Promise<SeedanceCheckpoint> {
  const { plan } = script;
  const spoken = plan.scenes.map(sc => ({ ...sc, narration: speakable(sc.narration.trim()) }));
  const beats = splitImageBeats(spoken, input.durationSec);
  if (!beats.length) throw Error('The script has no spoken lines to picture');
  const text = beats.map(b => b.narration).join(' ');
  const voicePath = await api.step('voice/ai-image', text, async () => {
    await api.up({ stage: 'voice', progress: 13, detail: 'Recording the Adam narration…' });
    const take = await generateVoiceOperation({ data: { text, voice: 'adam', deployment: settings.ttsDeployment, style: 'ai-image' } });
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

  const quality = settings.imageQuality === 'high' ? 'high' : 'medium';
  const images: string[] = [];
  let repaints = 0, matched = 0, checked = 0;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]!, shot = shots.get(i) ?? { visual: beat.image_prompt, cast: [] };
    const who = cast.filter(c => shot.cast.includes(c.name)).map(c => `${c.name}: ${c.look}`).join('; ');
    const prompt = `${shot.visual} The narrator is saying: "${beat.narration}". Vertical 9:16 composition with the main subject in the middle band, nothing important at the very top or bottom edge.`;
    const paint = (extra: string) => generateImageOperation({ data: { prompt: `${prompt}${extra}`.slice(0, 3000), aspect: 'portrait', deployment: settings.imageDeployment, quality, style: AI_IMAGE_STYLE, cast: who, ...(who && sheet ? { reference: sheet } : {}) } });
    let path = await api.step(`image/${i}`, JSON.stringify({ prompt, who }), async () => {
      await api.up({ stage: 'images', progress: 20 + Math.round(i / beats.length * 48), detail: `Painting pictures · ${i + 1}/${beats.length}` });
      const take = await paint('');
      if (!take.image) throw Error(`Picture ${i + 1} was blocked; no silent substitution`);
      return api.asset(`image-${i}.jpg`, take.image, 'image/jpeg');
    });
    const verdict = await api.step(`check/${i}`, path, async () => checkAiImageOperation({ image: await api.read(path), sheet: who ? sheet : undefined, cast: who, deployment: settings.scriptDeployment }));
    if (who && sheet) { checked++; if (verdict.score >= 6) matched++; }
    if ((verdict.text || verdict.score < 6) && mayRepaint(repaints, false)) {
      repaints++;
      const fix = verdict.text ? ` Remove every word, letter and number (found: ${verdict.what}); show it without any text.` : ` Match the reference sheet exactly: ${verdict.issue}`;
      path = await api.step(`repaint/${i}`, `${path}:${fix}`, async () => {
        const take = await paint(fix);
        if (!take.image) throw Error(`Picture ${i + 1} repaint was blocked`);
        return api.asset(`image-${i}-repaint.jpg`, take.image, 'image/jpeg');
      });
    }
    images.push(path);
  }
  await api.up({ stage: 'images', progress: 69, detail: 'Pictures ready · sending to assembly…' });
  return {
    plan: { ...plan, scenes: beats }, gate: script.gate, report: script.report, hookType: script.hookType,
    continuity: checked ? matched / checked : 1, images, voice: [{ path: voicePath, scenes: beats.map((_, k) => k) }],
  };
}
