/** AI Image Video sound effects: the narration names a sound ("the drum", "fell down") and a real ElevenLabs effect plays on that word. */

export interface SoundCuePlan { beat: number; word: string; sound: string; seconds: number }
export interface SoundCue { beat: number; word: number; sound: string; seconds: number }
/** Saved form handed to assembly: one private audio file per cue, placed on a measured word. */
export interface SavedSoundCue { path: string; scene: number; word: number; gain: number }

export const MAX_SOUND_CUES = 8;
const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
/** Exact word, or the same word with a plain ending ("slam" -> "slammed", "drum" -> "drums"), never a different word ("drum" -> "drummer"). */
const sameWord = (said: string, want: string) => said === want || (said.startsWith(want) && /^(s|es|d|ed|ing|'s|[a-z]ed|[a-z]ing)$/.test(said.slice(want.length)));

/** Index of the trigger word in the beat's spoken words; multi-word triggers match on their first word. -1 when the line never says it. */
export function cueWordIndex(text: string, word: string): number {
  const words = text.split(/\s+/).filter(Boolean).map(norm);
  const want = word.split(/\s+/).map(norm).filter(Boolean);
  if (!want.length) return -1;
  for (let i = 0; i + want.length <= words.length; i++) {
    if (want.every((w, k) => sameWord(words[i + k]!, w))) return i;
  }
  return -1;
}

/** Keeps only cues on words the narrator really says, one per beat, at least two beats apart, capped and clamped.
 * Beat 0 (the hook) may carry an opening hit on its first word. */
export function validateSoundCues(raw: SoundCuePlan[], beats: string[], max = MAX_SOUND_CUES): SoundCue[] {
  const out: SoundCue[] = [];
  const sorted = [...raw].filter(c => Number.isInteger(c.beat) && c.beat >= 0 && c.beat < beats.length).sort((a, b) => a.beat - b.beat);
  for (const c of sorted) {
    const sound = c.sound.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!sound || /\b(voice|speech|speaking|talking|singing|lyrics|music|song)\b/i.test(sound)) continue;
    const word = cueWordIndex(beats[c.beat]!, c.word);
    if (word < 0) continue;
    const prev = out[out.length - 1];
    if (prev && c.beat - prev.beat < 2) continue;
    out.push({ beat: c.beat, word, sound, seconds: Math.min(4, Math.max(0.5, Number.isFinite(c.seconds) ? c.seconds : 1.5)) });
    if (out.length >= max) break;
  }
  return out;
}
