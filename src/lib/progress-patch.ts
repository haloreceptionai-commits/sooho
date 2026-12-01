/**
 * Background jobs replay finished steps on every invocation, so an early
 * progress write (e.g. "Script ready" at 12%) would run again before each new
 * step and drag the bar backwards. Drop progress/stage/detail when they would
 * move the bar back; every other field is still written.
 */
export function forwardOnlyPatch(currentProgress: unknown, patch: Record<string, unknown>): Record<string, unknown> | null {
  const cur = typeof currentProgress === 'number' ? currentProgress : Number(currentProgress);
  if (typeof patch['progress'] !== 'number' || !Number.isFinite(cur) || patch['progress'] >= cur) return patch;
  const { progress: _p, stage: _s, detail: _d, ...rest } = patch;
  return Object.keys(rest).length ? rest : null;
}
