import { describe, expect, it } from 'vitest';
import { targetImageCount, splitImageBeats, splitPhrases, mayRepaint, AI_IMAGE_REPAINT_CAP } from '@/lib/image-beats';
import { assertVideoEngine } from '@/lib/video-engines';
import { narrationSettings, AI_IMAGE_VOICE_ID, SHORT_VOICE_ID } from '@/lib/narration-direction';
import { automationEngine, automationConfig, savedShortEngine } from '@/lib/automation';
import { backgroundSupported } from '@/lib/generation-policy';
import type { PlanScene } from '@/lib/pipeline-operations.server';

const scene = (narration: string): PlanScene => ({ beat: 'hook', narration, image_prompt: 'x', characters: [], camera: 'push' as PlanScene['camera'], sfx: 'whoosh', mood: 'tension', color: 'blue', angle: 'eye', shot: 'wide', money: true, loop_opened: 'main', loop_closed: '', purpose: '' });
const words = (n: number, seed: number) => Array.from({ length: n }, (_, i) => `word${seed}x${i}${i % 7 === 6 ? ',' : ''}`).join(' ');

describe('AI Image Video picture count', () => {
  it('about 30 pictures for 40 seconds and 45 for 60 seconds', () => {
    expect(targetImageCount(40)).toBe(30);
    expect(targetImageCount(60)).toBe(45);
  });
  it('a 40-second script becomes 30±3 pictures and a 60-second one 45±4, keeping every word in order', () => {
    const forty = [12, 18, 15, 20, 14, 16, 10].map((n, i) => scene(words(n, i)));
    const sixty = [16, 22, 18, 25, 20, 24, 18, 17].map((n, i) => scene(words(n, i)));
    const a = splitImageBeats(forty, 40), b = splitImageBeats(sixty, 60);
    expect(Math.abs(a.length - 30)).toBeLessThanOrEqual(3);
    expect(Math.abs(b.length - 45)).toBeLessThanOrEqual(4);
    expect(a.map(s => s.narration).join(' ')).toBe(forty.map(s => s.narration).join(' '));
    expect(a.every(s => s.camera === 'hold')).toBe(true);
    expect(a.filter(s => s.money).length).toBe(forty.length);
  });
  it('never ends a phrase on "the" when another cut is nearby', () => {
    const parts = splitPhrases('He opened the heavy door and the alarm rang out loud', 3);
    expect(parts).toHaveLength(3);
    expect(parts.every(p => !/\bthe$/i.test(p))).toBe(true);
  });
});

describe('AI Image Video model and voice', () => {
  it('is an allowed video model for Shorts in the background', () => {
    expect(() => assertVideoEngine('ai-image')).not.toThrow();
    expect(backgroundSupported({ format: 'short', engine: 'ai-image', style: 'x' })).toBe(true);
  });
  it('uses ElevenLabs Adam a little faster, while 3D Shorts keep my voice v1', () => {
    const adam = narrationSettings('ai-image', 'hello');
    expect(adam.voice).toBe(AI_IMAGE_VOICE_ID);
    expect(adam.provider).toBe('elevenlabs');
    expect(adam.settings.speed).toBeGreaterThan(1);
    expect(narrationSettings('short', 'hello').voice).toBe(SHORT_VOICE_ID);
  });
  it('repaints at most once per picture and at most the cap per video', () => {
    expect(mayRepaint(0, false)).toBe(true);
    expect(mayRepaint(0, true)).toBe(false);
    expect(mayRepaint(AI_IMAGE_REPAINT_CAP, false)).toBe(false);
  });
});

describe('daily automation Short model', () => {
  it('daily Shorts follow the saved choice; long-form stays Own images', () => {
    expect(automationEngine('short', 'ai-image')).toBe('ai-image');
    expect(automationEngine('short')).toBe('advanced');
    expect(automationEngine('long', 'ai-image')).toBe('own');
  });
  it('reads the saved choice safely and defaults to Advanced', () => {
    expect(savedShortEngine({ shortEngine: 'ai-image' })).toBe('ai-image');
    expect(savedShortEngine({ shortEngine: 'seedance' })).toBe('advanced');
    expect(savedShortEngine(null)).toBe('advanced');
    const parsed = automationConfig.parse({ workspaceId: '00000000-0000-4000-8000-000000000000', enabled: false, formats: ['short'], shortTime: '09:30', longTime: '18:00', shortSeconds: 60, longSeconds: 600, focus: '' });
    expect(parsed.shortEngine).toBe('advanced');
  });
});
