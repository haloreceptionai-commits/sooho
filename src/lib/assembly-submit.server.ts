import { renderRequest, RENDER_ACTOR, RENDER_LIFETIME_MS, validRenderAssets, type HostedRenderRequest } from "@/lib/hosted-render";
import type { Json } from "@/integrations/supabase/types";
import { RENDER_CALLBACK_URL } from "@/lib/render-complete";
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { z } from 'zod';
export const submitHostedRenderOperation = async ({ data, context }: { data: z.infer<typeof renderRequest>; context: { supabase: SupabaseClient<Database>; userId: string } }) => {
    const { data: video, error } = await context.supabase.from("videos").select("data,user_id").eq("id", data.videoId).single();
    if (error || !video || video.user_id !== context.userId) throw new Error("Video not found");
    const paths = [...data.checkpoint.images, ...data.checkpoint.voice.map(v => v.path), ...data.clips.map(v => v.path)];
    if (!validRenderAssets(context.userId, data.videoId, paths)) throw new Error("Invalid saved video assets");
    if (data.checkpoint.images.length !== data.checkpoint.plan.scenes.length) throw new Error("Scene images are incomplete");
    const n = data.checkpoint.plan.scenes.length;
    if ([...data.checkpoint.voice, ...data.clips].some(c => c.scenes.some(i => i >= n))) throw new Error("Invalid scene order");
    const { data: existing } = await context.supabase.from("render_jobs").select("id,status,run_id,error").eq("video_id", data.videoId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing) {
      if (existing.status === "failed" || existing.status === "cancelled") throw new Error(existing.error ?? "Hosted assembly stopped; saved inputs are safe.");
      return { id: existing.id, status: existing.status };
    }
    if (!process.env["LOVABLE_API_KEY"] || !process.env["APIFY_API_KEY"]) throw new Error("Apify is not connected");
    // Privileged writes are restricted to the video ownership just verified through RLS.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const token = crypto.randomUUID() + crypto.randomUUID();
    const tokenHash = await hashToken(token);
    const outputPath = `${context.userId}/${data.videoId}/generation-output/${crypto.randomUUID()}.webm`;
    const record = video.data as Record<string, Json>;
    const portrait = (record["input"] as Record<string, Json>)?.["format"] === "short";
    const manifest = { ...data, width: portrait ? 1080 : 1920, height: portrait ? 1920 : 1080 };
    const { data: job, error: claimError } = await supabaseAdmin.from("render_jobs").insert({ video_id: data.videoId, user_id: context.userId, token_hash: tokenHash, expires_at: new Date(Date.now() + RENDER_LIFETIME_MS).toISOString(), manifest: manifest as unknown as NonNullable<Json>, output_path: outputPath }).select("id").single();
    if (claimError || !job) {
      const { data: claimed } = await context.supabase.from("render_jobs").select("id,status").eq("video_id", data.videoId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (claimed) return { id: claimed.id, status: claimed.status };
      throw new Error("Could not reserve hosted assembly");
    }
    return startHostedRun(supabaseAdmin, job.id, token, tokenHash, manifest, paths, outputPath);
  };
type Admin = SupabaseClient<Database>;
/** Signs the saved assets and starts one Apify assembly run for an already-claimed render job. */
async function startHostedRun(supabaseAdmin: Admin, jobId: string, token: string, tokenHash: string, manifest: unknown, paths: string[], outputPath: string) {
    const key = process.env["LOVABLE_API_KEY"], connection = process.env["APIFY_API_KEY"];
    if (!key || !connection) throw new Error("Apify is not connected");
    const job = { id: jobId };
    const update = async (status: string, detail: string) => {
      const { error: e } = await supabaseAdmin.rpc("apply_render_event", { job_id: job.id, job_token: tokenHash, next_status: status, video_patch: { hostedRender: { id: job.id, status }, status: status === "failed" ? "failed" : "running", stage: "render", progress: 72, detail, ...(status === "failed" ? { error: detail } : {}) }, saved_path: "" });
      if (e) throw new Error("Could not save hosted assembly state");
    };
    try {
      await update("submitting", "Sending to hosted assembly…");
      const bucket = supabaseAdmin.storage.from("videos");
      const signed: Record<string, string> = {};
      for (const path of new Set(paths)) {
        const { data: url, error: signError } = await bucket.createSignedUrl(path, 3600);
        if (signError || !url) throw new Error("Could not grant access to saved video assets");
        signed[path] = url.signedUrl;
      }
      const { data: upload, error: uploadError } = await bucket.createSignedUploadUrl(outputPath, { upsert: true });
      if (uploadError || !upload) throw new Error("Could not prepare cloud video save");
      // The Actor only accepts the lovable.app address; custom domains (sooha.io) are rejected at start.
      const callbackUrl = RENDER_CALLBACK_URL;
      const response = await fetch(`https://connector-gateway.lovable.dev/apify/acts/${RENDER_ACTOR}/runs?memory=4096&timeout=1200`, {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "X-Connection-Api-Key": connection, "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id, callbackToken: token, callbackUrl, uploadUrl: upload.signedUrl, manifest, signed }),
      });
      const raw = await response.text();
      if (!response.ok) { console.error("Hosted assembly rejected", response.status, raw); throw new Error(`Hosted assembly could not start [${response.status}]`); }
      const run = JSON.parse(raw)?.data;
      if (!run?.id) throw new Error("Hosted assembly did not return a run ID; do not resubmit");
      const { error: saveError } = await supabaseAdmin.from("render_jobs").update({ run_id: run.id, status: "running" }).eq("id", job.id).eq("status", "submitting");
      if (saveError) throw new Error("Hosted assembly started but its tracking could not be saved; do not resubmit");
      await update("running", "Hosted assembly · safe to close your browser");
      return { id: job.id, status: "running" };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Hosted assembly could not start";
      await update("failed", message);
      throw new Error(message);
    }
}

/** Owner retry for an assembly whose Apify run ended without a video: same saved pictures and voice, new run and token, nothing regenerated. */
export async function retryHostedRenderOperation({ videoId, context }: { videoId: string; context: { supabase: SupabaseClient<Database>; userId: string } }) {
  const { data: job } = await context.supabase.from("render_jobs").select("id,status,manifest,output_path").eq("video_id", videoId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!job) throw new Error("No assembly to retry");
  if (job.status !== "failed") throw new Error("Only a stopped assembly can be retried");
  const parsed = renderRequest.safeParse(job.manifest);
  if (!parsed.success) throw new Error("This video uses a different renderer");
  const data = parsed.data;
  const paths = [...data.checkpoint.images, ...data.checkpoint.voice.map(v => v.path), ...data.clips.map(v => v.path)];
  if (!validRenderAssets(context.userId, videoId, paths)) throw new Error("Invalid saved video assets");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const token = crypto.randomUUID() + crypto.randomUUID(), tokenHash = await hashToken(token);
  const outputPath = `${context.userId}/${videoId}/generation-output/${crypto.randomUUID()}.webm`;
  // Atomic claim: only a still-failed job flips back, so two clicks cannot start two runs.
  const { data: claimed } = await supabaseAdmin.from("render_jobs").update({ status: "submitting", token_hash: tokenHash, run_id: null, error: null, output_path: outputPath, expires_at: new Date(Date.now() + RENDER_LIFETIME_MS).toISOString() }).eq("id", job.id).eq("user_id", context.userId).eq("status", "failed").select("id");
  if (!claimed?.length) throw new Error("This assembly is already being retried");
  return startHostedRun(supabaseAdmin, job.id, token, tokenHash, job.manifest, paths, outputPath);
}

export async function hashToken(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

