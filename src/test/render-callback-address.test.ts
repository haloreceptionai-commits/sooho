import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RENDER_CALLBACK_URL } from '@/lib/render-complete';

describe('hosted assembly finish address', () => {
  it('is an address the assembly machine accepts (a custom domain made every background assembly crash at start)', () => {
    const u = new URL(RENDER_CALLBACK_URL);
    expect(u.protocol).toBe('https:');
    expect(u.pathname).toBe('/api/public/render-callback');
    expect(u.hostname.endsWith('.lovable.app')).toBe(true);
  });
  it('is used for every new assembly instead of the address the request came from', () => {
    const src = readFileSync('src/lib/assembly-submit.server.ts', 'utf8');
    expect(src).toContain('const callbackUrl = RENDER_CALLBACK_URL;');
    expect(src).not.toContain('getRequest().url');
  });
});
