// AI Image Video encoder: every still gets a gentle push-in/out and its phrase caption, then segments are joined frame-exact.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

export const PUSH = 0.05;

/** ffmpeg arguments for one still held `frames` frames with a slow zoom (alternating in/out) and an optional caption overlay. */
export function segmentArgs({ still, caption, out, frames, k, W, H, FPS }) {
  const z = k % 2 === 0 ? `1+${PUSH}*on/${frames}` : `${1 + PUSH}-${PUSH}*on/${frames}`;
  const base = `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W * 2}:${H * 2},zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FPS}`;
  const graph = caption ? `${base}[v];[v][1:v]overlay=0:0,format=yuv420p[o]` : `${base},format=yuv420p[o]`;
  return ['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-i', still, ...(caption ? ['-loop', '1', '-i', caption] : []),
    '-filter_complex', graph, '-map', '[o]', '-frames:v', String(frames), '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'faster', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', String(FPS * 2), out];
}

function run(bin, args) {
  return new Promise((ok, bad) => { const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-1500); }); p.on('error', bad); p.on('close', code => code === 0 ? ok() : bad(new Error(`Picture motion encode failed: ${err.slice(-300)}`))); });
}

/** cuts: [{ scene, start, end }]; files[scene] = still path; captions[scene] = caption PNG path or undefined. */
export async function encodeMovingStills({ ffmpeg, cuts, files, captions, mix, duration, W, H, FPS, out, lanes = 3 }) {
  const frames = cuts.map(c => Math.round(c.end * FPS) - Math.round(c.start * FPS));
  const jobs = cuts.map((c, k) => ({ c, k, n: frames[k], seg: `/tmp/seg-${k}.mp4` })).filter(j => j.n > 0);
  let next = 0;
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      await run(ffmpeg, segmentArgs({ still: files[j.c.scene], caption: captions?.[j.c.scene], out: j.seg, frames: j.n, k: j.k, W, H, FPS }));
    }
  }));
  await writeFile('/tmp/segments.txt', jobs.map(j => `file '${j.seg}'`).join('\n') + '\n');
  await run(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', '/tmp/segments.txt', '-i', mix,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', duration.toFixed(3), '-movflags', '+faststart', out]);
}
