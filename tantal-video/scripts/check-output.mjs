// Verifies the exported file meets the delivery spec (TikTok vertical video).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ROOT, readJson } from './lib.mjs';

const file = path.resolve(ROOT, process.argv[2] ?? 'out/tantal.mp4');
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
const v = probe.streams.find((s) => s.codec_type === 'video');
const a = probe.streams.find((s) => s.codec_type === 'audio');
const dur = parseFloat(probe.format.duration);
const [n, d] = v.r_frame_rate.split('/').map(Number);
const timeline = readJson(path.join(ROOT, 'public', 'generated', 'timeline.json'));

// integrated loudness (TikTok-friendly target around -14 LUFS)
let lufs = null;
const lufsOut = (() => {
  try {
    return execFileSync('bash', ['-c', `ffmpeg -hide_banner -nostats -i "${file}" -af ebur128 -f null - 2>&1 | grep -E "^\\s+I:" | tail -1`]).toString();
  } catch { return ''; }
})();
const m = lufsOut.match(/I:\s+(-?[\d.]+)/);
if (m) lufs = parseFloat(m[1]);

const checks = [
  ['resolution 1080x1920', v.width === 1080 && v.height === 1920, `${v.width}x${v.height}`],
  ['30 fps', Math.abs(n / d - 30) < 0.01, `${(n / d).toFixed(2)}`],
  ['H.264 / yuv420p', v.codec_name === 'h264' && v.pix_fmt === 'yuv420p', `${v.codec_name} ${v.pix_fmt}`],
  ['has audio (AAC)', !!a && a.codec_name === 'aac', a ? a.codec_name : 'none'],
  ['duration 2–3 min', dur >= 120 && dur <= 182, `${dur.toFixed(1)}s`],
  ['loudness ≈ -14 LUFS (±3)', lufs !== null && Math.abs(lufs + 14) <= 3, lufs === null ? 'n/a' : `${lufs} LUFS`],
  ['final assets (no draft placeholders)', !timeline.draft, timeline.draft ? 'DRAFT' : 'final'],
];
let ok = true;
for (const [name, pass, val] of checks) {
  console.log(`${pass ? '✔' : '✘'} ${name.padEnd(38)} ${val}`);
  ok &&= pass;
}
console.log(ok ? '\nAll checks passed.' : '\nSome checks failed.');
process.exit(ok ? 0 : 1);
