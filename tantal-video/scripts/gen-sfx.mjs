// Sound effects + ambience (ElevenLabs sound generation) and the music bed (ElevenLabs music).
import fs from 'node:fs';
import path from 'node:path';
import { story, GEN, request, ensureDir, exists, flag, only, hash } from './lib.mjs';

const KEY = process.env.ELEVENLABS_API_KEY || 'proxy-injected';
const headers = { 'xi-api-key': KEY, 'Content-Type': 'application/json' };
const dir = path.join(GEN, 'sfx');
ensureDir(dir);
const pick = only();

for (const [key, s] of Object.entries(story.sfxLibrary)) {
  if (pick && !pick.includes(key)) continue;
  const out = path.join(dir, `${key}.mp3`);
  const meta = out.replace(/\.mp3$/, '.json');
  const h = hash(s);
  if (!flag('force') && exists(out) && exists(meta) && JSON.parse(fs.readFileSync(meta, 'utf8')).hash === h) {
    console.log(`= ${key} (cached)`);
    continue;
  }
  console.log(`> ${key}: ${s.prompt.slice(0, 70)}...`);
  let res;
  if (s.kind === 'music') {
    res = await request('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
      method: 'POST', headers,
      body: JSON.stringify({ prompt: s.prompt, music_length_ms: Math.round(s.duration * 1000) }),
    }, { label: `music ${key}` });
  } else {
    res = await request('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
      method: 'POST', headers,
      body: JSON.stringify({
        text: s.prompt,
        duration_seconds: Math.min(22, s.duration),
        prompt_influence: 0.5,
        ...(s.loop ? { loop: true } : {}),
      }),
    }, { label: `sfx ${key}` });
  }
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  fs.writeFileSync(meta, JSON.stringify({ hash: h }, null, 2));
}
console.log('sfx done.');
