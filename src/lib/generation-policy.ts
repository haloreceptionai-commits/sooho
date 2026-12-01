/** Only confirmed rejections may be retried as a fresh paid request. */
export function safePaidRetry(message: string) {
  return /^\[429\]/.test(message);
}

export function generationPath(userId: string, videoId: string, jobId: string, key: string) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(videoId) || !/^[a-z0-9:_-]{1,110}(\.(wav|mp3|jpg|mp4))?$/.test(key)) throw Error('Invalid generation asset');
  return `${userId}/${videoId}/generation/${jobId}/${key.replaceAll(':', '-')}`;
}

/** Videos the browser-free background maker can finish end to end, so closing the tab never stalls them.
 * Shorts (Advanced Video AI) and long-form "Own images" documentaries; Ink explainer and long cartoons still run in the open tab. */
export function backgroundSupported(input: { format: string; engine?: string | undefined; style: string }) {
  if (input.format === 'short') return input.engine === 'advanced' || input.engine === 'ai-image';
  return (input.engine ?? 'own') === 'own' && input.style !== 'Ink explainer';
}
