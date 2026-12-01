import { describe, expect, it } from 'vitest';
import { forwardOnlyPatch } from '@/lib/progress-patch';

describe('background progress never moves backwards', () => {
  it('keeps the bar where it is when a replayed early step writes a lower value, but saves other fields', () => {
    expect(forwardOnlyPatch(47, { title: 'Beer Flood', stage: 'voice', progress: 12, detail: 'Script ready' })).toEqual({ title: 'Beer Flood' });
  });
  it('skips the write entirely when only progress fields would go backwards', () => {
    expect(forwardOnlyPatch(47, { progress: 27, detail: 'Recording narration · 2/2' })).toBeNull();
  });
  it('writes forward progress unchanged', () => {
    const patch = { stage: 'images', progress: 50, detail: 'Painting pictures · 19/30' };
    expect(forwardOnlyPatch(47, patch)).toBe(patch);
  });
});
