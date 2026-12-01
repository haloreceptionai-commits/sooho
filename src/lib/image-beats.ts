// AI Image Video pacing: about three pictures every four seconds, each cut on a spoken phrase.
import type { PlanScene } from "@/lib/pipeline-operations.server";

export const IMAGES_PER_SECOND = 0.75;
/** Owner rule: about 30 pictures for a 40-second Short, about 45 for a 60-second Short. */
export function targetImageCount(seconds: number) {
  return Math.max(4, Math.round(seconds * IMAGES_PER_SECOND));
}

/** Words a phrase should not end on (the cut would land mid-idea). */
const GLUE = new Set(["a", "an", "the", "of", "to", "in", "on", "at", "for", "and", "or", "but", "with", "by", "from", "as", "into", "his", "her", "their", "its", "my", "our", "your", "this", "that", "these", "those", "is", "was", "were", "are", "be", "not", "no", "so", "than", "very", "just", "who", "which", "what", "when", "where", "how", "if", "then", "had", "has", "have", "will", "would", "could", "can", "there"]);

/** Splits one line into exactly n phrases of similar length, preferring cuts after punctuation and never after a glue word. */
export function splitPhrases(text: string, n: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const parts = Math.max(1, Math.min(n, words.length));
  if (parts === 1) return words.length ? [words.join(" ")] : [];
  const cuts: number[] = [];
  let prev = 0;
  for (let k = 1; k < parts; k++) {
    const ideal = Math.round((k * words.length) / parts);
    const lo = Math.max(prev + 1, ideal - 2), hi = Math.min(words.length - (parts - k), ideal + 2);
    let best = Math.min(Math.max(ideal, lo), hi), bestScore = Infinity;
    for (let c = lo; c <= hi; c++) {
      const end = words[c - 1] ?? "";
      const bare = end.toLowerCase().replace(/[^a-z']/g, "");
      const score = Math.abs(c - ideal) + (/[.,!?;:—–]$/.test(end) ? -1.5 : 0) + (GLUE.has(bare) ? 3 : 0);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    cuts.push(best); prev = best;
  }
  const out: string[] = [];
  let start = 0;
  for (const c of [...cuts, words.length]) { out.push(words.slice(start, c).join(" ")); start = c; }
  return out.filter(Boolean);
}

/** How many pictures each line gets so the whole Short lands on the target count (largest remainder, at least one per line, about two words minimum each). */
export function allocateBeats(wordCounts: number[], target: number): number[] {
  const total = wordCounts.reduce((a, b) => a + b, 0) || 1;
  const cap = wordCounts.map(w => Math.max(1, Math.floor(w / 2)));
  const want = Math.min(Math.max(target, wordCounts.length), cap.reduce((a, b) => a + b, 0));
  const raw = wordCounts.map(w => (w / total) * want);
  const n = raw.map((r, i) => Math.min(cap[i]!, Math.max(1, Math.floor(r))));
  let left = want - n.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  while (left > 0) {
    let moved = false;
    for (const { i } of order) { if (left <= 0) break; if (n[i]! < cap[i]!) { n[i]!++; left--; moved = true; } }
    if (!moved) break;
  }
  while (left < 0) {
    let moved = false;
    for (const { i } of [...order].reverse()) { if (left >= 0) break; if (n[i]! > 1) { n[i]!--; left++; moved = true; } }
    if (!moved) break;
  }
  return n;
}

/** One plan scene per picture; story fields stay on the first/last phrase so loops and the money shot are kept. */
export function splitImageBeats(scenes: PlanScene[], seconds: number): PlanScene[] {
  const counts = allocateBeats(scenes.map(sc => sc.narration.trim().split(/\s+/).filter(Boolean).length), targetImageCount(seconds));
  const out: PlanScene[] = [];
  scenes.forEach((sc, s) => {
    const parts = splitPhrases(sc.narration, counts[s] ?? 1);
    parts.forEach((narration, k) => out.push({
      ...sc,
      narration,
      image_prompt: `Full spoken sentence: ${sc.narration}\nOriginal visual idea: ${sc.image_prompt}\nShow only the current phrase: ${narration}`,
      camera: "hold",
      money: sc.money && k === 0,
      loop_opened: k === 0 ? sc.loop_opened : "",
      loop_closed: k === parts.length - 1 ? sc.loop_closed : "",
      sfx: k === 0 ? sc.sfx : "",
    }));
  });
  return out;
}

/** Repaint budget: one repaint per picture at most, and never more than this many per video. */
export const AI_IMAGE_REPAINT_CAP = 8;
export function mayRepaint(used: number, alreadyRepainted: boolean) {
  return !alreadyRepainted && used < AI_IMAGE_REPAINT_CAP;
}
