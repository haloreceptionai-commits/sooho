import { describe, expect, it } from 'vitest';
import { azureRetryPlan, softenForFilter } from '@/lib/azure-retry';

describe('Azure script retries', () => {
  it('tries again after an Azure gateway timeout (524)', () => {
    expect(azureRetryPlan({ attempt: 0, status: 524, body: 'error code: 524' })).toBe('wait');
  });
  it('retries a content-filter refusal with softer wording', () => {
    expect(azureRetryPlan({ attempt: 0, status: 400, body: '{"error":{"code":"content_filter"}}' })).toBe('soften');
    expect(azureRetryPlan({ attempt: 1, finish: 'content_filter' })).toBe('soften');
  });
  it('gives up after three attempts and never retries a plain bad request', () => {
    expect(azureRetryPlan({ attempt: 2, status: 524 })).toBe('stop');
    expect(azureRetryPlan({ attempt: 0, status: 400, body: 'Invalid schema' })).toBe('stop');
  });
  it('removes graphic wording but keeps the facts', () => {
    expect(softenForFilter('Axe Murders That Nearly Sparked War')).toBe('Axe Killings That Nearly Sparked War');
    expect(softenForFilter('they used axes to bludgeon the captain to death')).toBe('they used axes to kill the captain');
  });
});
