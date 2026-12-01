import { describe, expect, it, vi, beforeEach } from 'vitest';

const paints: string[] = [];
let failOnce: string | null = null;
vi.mock('@/lib/pipeline-operations.server', () => ({
  generateVoiceOperation: vi.fn(async () => ({ audio: 'AAAA', engine: 'elevenlabs' })),
  aiImageStoryboardOperation: vi.fn(async ({ beats }: { beats: { i: number }[] }) => beats.map(b => ({ i: b.i, visual: `shot ${b.i}`, cast: [] }))),
  checkAiImageOperation: vi.fn(async () => ({ text: false, what: '', score: 10, issue: '' })),
  generateImageOperation: vi.fn(async ({ data }: { data: { prompt: string } }) => {
    const id = /shot (\d+)/.exec(data.prompt)?.[1] ?? '?';
    if (failOnce === id) { failOnce = null; throw new Error('[500] Image generation: dropped'); }
    paints.push(id);
    return { image: 'IMG' };
  }),
}));

import { backgroundAiImage, PAINT_BATCH } from '@/lib/generation-ai-image.server';
import type { ScriptCheckpoint } from '@/lib/pipeline';
import type { Settings } from '@/lib/store';

const line = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const script = { plan: { title: 't', description: '', characters: [], scenes: [10, 12, 11, 9].map(n => ({ beat: 'hook', narration: line(n), image_prompt: 'x', characters: [], camera: 'push', sfx: '', mood: '', color: '', angle: '', shot: 'wide', money: true, loop_opened: '', loop_closed: '', purpose: '' })) }, gate: {}, report: {}, hookType: 'x' } as unknown as ScriptCheckpoint;
const settings = { ttsDeployment: 'x', scriptDeployment: 'x', imageDeployment: 'x', imageQuality: 'medium' } as unknown as Settings;

function fakeApi() {
  const files = new Map<string, string>(), steps = new Map<string, unknown>(), calls: string[] = [];
  return {
    calls, files,
    api: {
      async step<T>(key: string, _id: string, fn: () => Promise<T>) { if (steps.has(key)) return steps.get(key) as T; calls.push(key); const r = await fn(); steps.set(key, r); return r; },
      async asset(key: string, b64: string) { files.set(key, b64); return key; },
      async read() { return 'IMG'; },
      async saved(key: string) { return files.has(key) ? key : null; },
      async up() {},
    },
  };
}

describe('AI Image Video paints pictures in parallel batches and never repays a saved picture', () => {
  beforeEach(() => { paints.length = 0; failOnce = null; });
  it('paints several pictures per step instead of one step per picture', async () => {
    const { api, calls } = fakeApi();
    const cp = await backgroundAiImage(script, { topic: 't', durationSec: 12 }, settings, api);
    const count = cp.images.length;
    expect(count).toBeGreaterThan(PAINT_BATCH);
    expect(calls.filter(k => k.startsWith('images/'))).toHaveLength(Math.ceil(count / PAINT_BATCH));
    expect(new Set(paints).size).toBe(count);
  });
  it('when one picture in a batch fails, the others stay saved and the retry paints only the missing one', async () => {
    const { api } = fakeApi();
    failOnce = '2';
    await expect(backgroundAiImage(script, { topic: 't', durationSec: 12 }, settings, api)).rejects.toThrow('dropped');
    const before = paints.length;
    expect(before).toBe(PAINT_BATCH - 1);
    const cp = await backgroundAiImage(script, { topic: 't', durationSec: 12 }, settings, api);
    expect(paints.slice(before, before + 1)).toEqual(['2']);
    expect(paints.filter(p => p === '0')).toHaveLength(1);
    expect(cp.images).toHaveLength(new Set(paints).size);
  });
});
