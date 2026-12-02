import { describe, expect, it } from 'vitest';
import { uploadWithRetry, UPLOAD_ATTEMPTS } from '@/lib/storage-retry';

const noWait = async () => {};
const body = new Uint8Array([1, 2, 3]);

describe('uploadWithRetry', () => {
  it('saves a paid file after a temporary storage failure', async () => {
    let calls = 0;
    const failed = await uploadWithRetry(async () => (++calls < 3 ? { error: { message: 'fetch failed' } } : { error: null }), 'a/b.mp3', body, 'audio/mpeg', noWait);
    expect(failed).toBeNull();
    expect(calls).toBe(3);
  });

  it('also retries when the upload call itself throws', async () => {
    let calls = 0;
    const failed = await uploadWithRetry(async () => { if (++calls === 1) throw new Error('network'); return { error: null }; }, 'a/b.mp3', body, 'audio/mpeg', noWait);
    expect(failed).toBeNull();
  });

  it('reports failure only after every attempt fails', async () => {
    let calls = 0;
    const failed = await uploadWithRetry(async () => { calls++; return { error: { message: 'down' } }; }, 'a/b.mp3', body, 'audio/mpeg', noWait);
    expect(failed).toBe('down');
    expect(calls).toBe(UPLOAD_ATTEMPTS);
  });
});
