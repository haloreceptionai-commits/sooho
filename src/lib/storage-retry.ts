/** Saving a paid file retries short storage/network blips before giving up, so one dropped upload never throws away a paid narration or picture. */
type Uploader = (path: string, body: Uint8Array, options: { contentType: string; upsert: boolean }) => Promise<{ error: { message?: string } | null }>;

export const UPLOAD_ATTEMPTS = 5;

export async function uploadWithRetry(upload: Uploader, path: string, body: Uint8Array, contentType: string, wait: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))) {
  let last = '';
  for (let attempt = 0; attempt < UPLOAD_ATTEMPTS; attempt++) {
    if (attempt) await wait(1000 * 2 ** (attempt - 1));
    try {
      const { error } = await upload(path, body, { contentType, upsert: true });
      if (!error) return null;
      last = error.message ?? 'storage error';
    } catch (e) { last = e instanceof Error ? e.message : String(e); }
    console.error(`Storage upload attempt ${attempt + 1}/${UPLOAD_ATTEMPTS} failed for ${path}: ${last}`);
  }
  return last || 'storage error';
}
