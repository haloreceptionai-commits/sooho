import { describe, expect, it } from 'vitest';
import { cueWordIndex, validateSoundCues, MAX_SOUND_CUES } from '@/lib/sound-cues';
import { renderAssetPaths, renderRequest } from '@/lib/hosted-render';

const beats = ['The drummer struck the drum', 'and the crowd went quiet,', 'then the king fell down', 'on the stone floor.', 'Nobody moved.'];

describe('AI Image Video sound effects', () => {
  it('finds the word the narrator says, ignoring case and punctuation, never a different word', () => {
    expect(cueWordIndex('The drummer struck the drum,', 'Drum')).toBe(4);
    expect(cueWordIndex('then the king fell down', 'fell down')).toBe(3);
    expect(cueWordIndex('the door slammed shut', 'slam')).toBe(2);
    expect(cueWordIndex('then the king fell down', 'explosion')).toBe(-1);
  });
  it('drops sounds on words the line never says, voices or music, and cues closer than two pictures', () => {
    const cues = validateSoundCues([
      { beat: 0, word: 'drum', sound: 'a deep war drum hit', seconds: 1 },
      { beat: 1, word: 'crowd', sound: 'crowd murmur', seconds: 2 },
      { beat: 2, word: 'fell', sound: 'a body falling on stone, thud', seconds: 9 },
      { beat: 3, word: 'cannon', sound: 'cannon blast', seconds: 1 },
      { beat: 4, word: 'Nobody', sound: 'sad music sting', seconds: 1 },
    ], beats);
    expect(cues).toEqual([
      { beat: 0, word: 4, sound: 'a deep war drum hit', seconds: 1 },
      { beat: 2, word: 3, sound: 'a body falling on stone, thud', seconds: 4 },
    ]);
  });
  it(`never makes more than ${MAX_SOUND_CUES} sounds per video`, () => {
    const many = Array.from({ length: 40 }, (_, i) => `the door slammed ${i}`);
    expect(validateSoundCues(many.map((_, i) => ({ beat: i, word: 'slammed', sound: 'door slam', seconds: 1 })), many)).toHaveLength(MAX_SOUND_CUES);
  });
  it('gives the assembly machine access to every saved sound file', () => {
    const data = renderRequest.parse({ videoId: 'v1', captions: true, sfx: true, look: 'ai-image', checkpoint: {
      plan: { scenes: [{ narration: 'The drum', sfx: '', camera: 'hold', mood: 'tension', beat: '' }], characters: [], hookText: '' },
      gate: { score: 90, ready: true, parts: {}, blockers: [] }, report: { revealSec: 1, shotMix: {} }, hookType: 'x', continuity: 1,
      images: ['u/v1/a.jpg'], voice: [{ path: 'u/v1/voice.mp3', scenes: [0] }], soundCues: [{ path: 'u/v1/sfx-0.mp3', scene: 0, word: 1, gain: 0.8 }],
    } });
    expect(data.checkpoint.soundCues).toHaveLength(1);
    expect(renderAssetPaths(data)).toContain('u/v1/sfx-0.mp3');
  });
});
