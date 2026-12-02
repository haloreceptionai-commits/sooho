import { azureJson } from '@/lib/pipeline-operations.server';
import type { SoundCuePlan } from './sound-cues';

/** Picks the moments where the narration names something a viewer expects to HEAR. Text-only Azure call; cheap. */
export async function planSoundCues(d: { beats: { i: number; text: string }[]; topic: string; deployment: string }): Promise<SoundCuePlan[]> {
  const S = { type: 'string' } as const, N = { type: 'number' } as const;
  const r = await azureJson<{ cues: SoundCuePlan[] }>(d.deployment,
    `You are the sound designer for a YouTube Short. Each numbered line is one spoken phrase. Choose up to 8 moments where the words name a physical action or object that makes a clear sound a viewer would expect to hear: a drum beating, someone falling down, a door slamming, glass shattering, a gunshot, a cannon, an explosion, a splash, hooves galloping, a bell ringing, thunder, a crowd roaring, a sword clash, a crash, a creak, footsteps, fire crackling. Rules:
- word: copy the exact word from that line that triggers the sound (the verb or noun, e.g. "drum", "fell", "slammed"). Never a word the line does not contain.
- sound: a short, concrete sound-effect description for a sound generator, realistic and dry, e.g. "a heavy wooden war drum hit, single deep boom" or "a man falling hard onto a wooden floor, thud". Never voices, speech, screams with words, singing or music.
- seconds: 0.5 to 3 (impacts 0.5-1.5, longer textures up to 3).
- Line 0 is the hook: add one dramatic opening hit that fits the story (e.g. "a deep cinematic impact boom with a short whoosh"), word = the first word of line 0.
- Leave out lines with no audible action. Fewer, clearer sounds beat many. Keep cues at least two lines apart.`,
    `Topic: ${d.topic}\nLINES:\n${d.beats.map(b => `${b.i}: ${b.text}`).join('\n')}`,
    'sound_cues', { type: 'object', additionalProperties: false, required: ['cues'], properties: { cues: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['beat', 'word', 'sound', 'seconds'], properties: { beat: N, word: S, sound: S, seconds: N } } } } }, 'Sound designer', 'low');
  return r.cues ?? [];
}

/** One ElevenLabs sound effect as MP3 bytes. Called only from owner-authorized background generation. */
export async function generateSoundEffect(text: string, seconds: number): Promise<ArrayBuffer> {
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('Connect ElevenLabs before creating sound effects.');
  const response = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: text.slice(0, 450), duration_seconds: Math.min(4, Math.max(0.5, seconds)), prompt_influence: 0.5 }),
  });
  if (!response.ok) {
    const detail = (await response.text()).split(key).join('[redacted]').slice(0, 400);
    console.error(`ElevenLabs sound effect failed [${response.status}]: ${detail}`);
    throw new Error(`ElevenLabs sound effect failed [${response.status}]: ${detail}`);
  }
  const audio = await response.arrayBuffer();
  if (!audio.byteLength) throw new Error('ElevenLabs returned an empty sound effect.');
  return audio;
}
