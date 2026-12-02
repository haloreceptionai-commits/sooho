import { describe, expect, it, vi } from 'vitest';
import { hookIssues } from '@/lib/shorts-writer/checks';
import { writeShort, HOOK_POWER_MIN, type WriterCalls } from '@/lib/shorts-writer/orchestrate';

const weak = 'A strange Soviet gift hung quietly inside an American office.';
const strong = 'A gift with no battery spied on America for seven years.';

function calls(power: number[]): WriterCalls {
  let round = 0;
  return {
    facts: vi.fn(async () => Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, text: `Verified fact ${i}`, certain: true }))),
    spine: vi.fn(async () => ({ shareable: [], premise: 'p', hook_contradiction: 'h', problem: 'p', attempts: ['a'], twist: 't', payoff: 'p', closing_line: 'c' })),
    spineCheck: vi.fn(async () => ({ ok: true, broken_links: [], unsupported: [] })),
    hooks: vi.fn(async () => [{ line: round++ === 0 ? weak : strong, contradiction: '', reveals_answer: false, curiosity: 7 }]),
    pickHook: vi.fn(async (hooks: string[]) => ({ index: hooks.length - 1, reason: 'r', power: power.shift() ?? 9 })),
    script: vi.fn(async (_f, _s, hook: string) => ({ lines: [hook, 'Line two.'] })),
    critic: vi.fn(async () => ({ lines: [], hook_reveals_answer: false, ending_makes_sense: true, ending_copies_hook: false, real_twist: true, coherence: 9, clarity: 9, curiosity: 9, summary: '' })),
    verifyNumbers: vi.fn(async () => []), rewrite: vi.fn(async () => ({ lines: [] })),
  };
}

describe('opening hook power', () => {
  it('rejects hooks that open with a warm-up instead of the strange subject', () => {
    expect(hookIssues('In 1919, a tank in Boston had a terrible problem.').join()).toContain('warm-up');
    expect(hookIssues('This is the story of a strange Soviet gift.').join()).toContain('warm-up');
    expect(hookIssues('Back in 1835, a newspaper fooled all of New York.').join()).toContain('warm-up');
    expect(hookIssues(strong)).toEqual([]);
    expect(hookIssues('Hannibal was trapped, so he strapped fire to two thousand oxen.')).toEqual([]);
  });
  it(`writes one sharper round when the best hook scores below ${HOOK_POWER_MIN}/10, then uses the stronger hook`, async () => {
    const api = calls([5, 9]);
    const r = await writeShort(api, { durationSec: 60, serial: true, budgetMs: Infinity, maxPatches: 0, maxSpines: 1 });
    expect(api.hooks).toHaveBeenCalledTimes(2);
    expect(r.lines[0]).toBe(strong);
  });
  it('keeps the first hook when it is already strong', async () => {
    const api = calls([9]);
    const r = await writeShort(api, { durationSec: 60, serial: true, budgetMs: Infinity, maxPatches: 0, maxSpines: 1 });
    expect(api.hooks).toHaveBeenCalledTimes(1);
    expect(r.lines[0]).toBe(weak);
  });
});
