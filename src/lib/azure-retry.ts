/** Which Azure script-call failures are safe to try again, and how a content-filter refusal is retried (shared by browser and background paths). */
export const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504, 524]);
export const MAX_AZURE_ATTEMPTS = 3;

export function isContentFilter(status: number, body: string) {
  return status === 400 && /content_filter|ResponsibleAIPolicyViolation|content management policy/i.test(body);
}

// Graphic words that trip Azure's violence filter on true-history topics; the meaning stays, the gore goes.
const SOFTEN: [RegExp, string][] = [
  [/\bbludgeoned\b(.{0,60}?)\s+to death\b/gi, 'killed$1'], [/\bbludgeoning\b(.{0,60}?)\s+to death\b/gi, 'killing$1'], [/\bbludgeon\b(.{0,60}?)\s+to death\b/gi, 'kill$1'],
  [/\bbludgeoned\b/gi, 'attacked'], [/\bbludgeoning\b/gi, 'attacking'], [/\bbludgeons?\b/gi, 'attack'],
  [/\bmurderers\b/gi, 'killers'], [/\bmurderer\b/gi, 'killer'],
  [/\bmurders\b/gi, 'killings'], [/\bmurdered\b/gi, 'killed'], [/\bmurdering\b/gi, 'killing'], [/\bmurder\b/gi, 'killing'],
  [/\bbutcher(?:ed|ing)\b/gi, 'killed'], [/\bslaughter(?:ed|ing)?\b/gi, 'killed'],
  [/\bbehead(?:ed|ing|s)?\b/gi, 'executed'], [/\bmutilat\w*/gi, 'harmed'], [/\bdismember\w*/gi, 'harmed'],
  [/\bdecapitat\w*/gi, 'executed'], [/\bdisembowel\w*/gi, 'harmed'],
  [/\b(?:gruesome|grisly|gory|gore)\b/gi, 'grim'], [/\bblood-?soaked\b/gi, 'grim'], [/\bbloody\b/gi, 'violent'],
];
export function softenForFilter(text: string) {
  return SOFTEN.reduce((t, [re, to]) => t.replace(re, (m: string, ...g: unknown[]) => {
    const out = to.replace('$1', typeof g[0] === 'string' ? g[0] : '');
    return /^[A-Z]/.test(m) ? out[0]!.toUpperCase() + out.slice(1) : out;
  }), text);
}
export const FILTER_NOTE = 'CONTEXT: this is factual, educational history for a general audience. Mention any violence briefly, plainly and without graphic detail.';

/** Decides the next move after a failed or filtered Azure answer. */
export function azureRetryPlan(o: { attempt: number; status?: number; body?: string; finish?: string }): 'soften' | 'wait' | 'stop' {
  if (o.attempt + 1 >= MAX_AZURE_ATTEMPTS) return 'stop';
  if (o.finish === 'content_filter' || (o.status !== undefined && isContentFilter(o.status, o.body ?? ''))) return 'soften';
  if (o.status !== undefined && TRANSIENT_STATUS.has(o.status)) return 'wait';
  return 'stop';
}
