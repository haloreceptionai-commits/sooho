import { describe, expect, it } from 'vitest';
import { backgroundSupported, generationPath, safePaidRetry } from '@/lib/generation-policy';
describe('durable paid generation safety', () => {
  it('does not repeat paid requests after an uncertain timeout', () => {
    expect(safePaidRetry('[504] AI took too long')).toBe(false);
    expect(safePaidRetry('[500] Provider error')).toBe(false);
    expect(safePaidRetry('Failed to fetch')).toBe(false);
  });
  it('keeps private assets isolated per generation', () => {
    expect(generationPath('owner', 'video', 'job-1', 'voice:0.wav')).not.toBe(generationPath('owner', 'video', 'job-2', 'voice:0.wav'));
  });
  it('rejects path traversal in saved assets', () => {
    expect(() => generationPath('owner', '../another', 'job', 'voice')).toThrow();
  });
  it('makes Shorts and long-form documentaries in the background so a closed tab never stalls them', () => {
    expect(backgroundSupported({ format: 'short', engine: 'advanced', style: '3D animated cartoon' })).toBe(true);
    expect(backgroundSupported({ format: 'long', engine: 'own', style: 'Documentary' })).toBe(true);
  });
  it('keeps Ink explainer and long cartoons in the open tab', () => {
    expect(backgroundSupported({ format: 'long', engine: 'own', style: 'Ink explainer' })).toBe(false);
    expect(backgroundSupported({ format: 'long', engine: 'cartoon', style: '3D animated cartoon' })).toBe(false);
  });
});
