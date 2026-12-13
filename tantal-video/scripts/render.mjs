// Rebuilds the timeline, renders the MP4 with Remotion, then runs the output checks.
// usage: npm run render [-- --draft]   (--draft = half resolution quick preview)
import { execFileSync } from 'node:child_process';
import { ROOT, flag } from './lib.mjs';

const run = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, stdio: 'inherit' });
const out = flag('draft') ? 'out/tantal-draft.mp4' : 'out/tantal.mp4';

run('node', ['scripts/build-timeline.mjs']);
run('npx', [
  'remotion', 'render', 'src/index.ts', 'Tantal', out,
  ...(flag('draft') ? ['--scale=0.5', '--crf=26'] : []),
  '--log=warn',
]);
if (!flag('draft')) run('node', ['scripts/check-output.mjs', out]);
