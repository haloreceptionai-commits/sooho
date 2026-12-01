import { describe, expect, it } from 'vitest';
import { paintingProgress } from '@/lib/generation-advanced.server';

describe('painting progress', () => {
  it('moves from 14% to 66% as pictures finish and never passes 66%', () => {
    expect(paintingProgress(0, 20)).toBe(14);
    expect(paintingProgress(10, 20)).toBe(40);
    expect(paintingProgress(20, 20)).toBe(66);
    expect(paintingProgress(25, 20)).toBe(66);
    expect(paintingProgress(0, 0)).toBe(14);
  });
});
