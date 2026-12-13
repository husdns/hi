// Narration + dialogue with ElevenLabs, one file per line, with character-level
// timestamps so subtitles can be synced word by word.
import fs from 'node:fs';
import path from 'node:path';
import { story, config, GEN, request, ensureDir, exists, flag, only, hash, plain } from './lib.mjs';

const cfg = config('voices');
const KEY = process.env.ELEVENLABS_API_KEY || 'proxy-injected';
const headers = { 'xi-api-key': KEY, 'Content-Type': 'application/json' };

if (flag('list')) {
  const res = await request('https://api.elevenlabs.io/v1/voices', { headers }, { label: 'list voices' });
  for (const v of (await res.json()).voices) console.log(v.voice_id, '|', v.name, '|', JSON.stringify(v.labels));
  process.exit(0);
}

const isV3 = cfg.model === 'eleven_v3';
// v3 only accepts stability 0 / 0.5 / 1; lower stability = more emotional range.
const TONES = {
  calm:    { stability: isV3 ? 0.5 : 0.55, similarity_boost: 0.8, style: 0.25 },
  warm:    { stability: isV3 ? 0.5 : 0.5,  similarity_boost: 0.8, style: 0.35 },
  tense:   { stability: isV3 ? 0.5 : 0.4,  similarity_boost: 0.8, style: 0.5 },
  fear:    { stability: isV3 ? 0.0 : 0.3,  similarity_boost: 0.75, style: 0.7 },
  whisper: { stability: isV3 ? 0.0 : 0.35, similarity_boost: 0.75, style: 0.6 },
};

const dir = path.join(GEN, 'voice');
ensureDir(dir);
const pick = only();

for (const scene of story.scenes) {
  if (pick && !pick.includes(scene.id)) continue;
  for (const [i, line] of scene.lines.entries()) {
    const id = `${scene.id}_${String(i).padStart(2, '0')}`;
    const mp3 = path.join(dir, `${id}.mp3`);
    const meta = path.join(dir, `${id}.json`);
    const voiceId = cfg.speakers[line.speaker];
    if (!voiceId) throw new Error(`No voice configured for speaker "${line.speaker}" in config/voices.json`);
    let text = line.tts ?? plain(line.text);
    if (!isV3) text = text.replace(/\[[a-z ]+\]\s*/gi, ''); // audio tags are v3-only
    const body = {
      text,
      model_id: cfg.model,
      voice_settings: { ...(TONES[line.tone] ?? TONES.calm), ...(cfg.speed ? { speed: cfg.speed } : {}) },
      ...(cfg.languageCode ? { language_code: cfg.languageCode } : {}),
    };
    const h = hash({ body, voiceId });
    if (!flag('force') && exists(mp3) && exists(meta) && JSON.parse(fs.readFileSync(meta, 'utf8')).hash === h) {
      console.log(`= ${id} (cached)`);
      continue;
    }
    console.log(`> ${id} [${line.speaker}/${line.tone}] ${plain(line.text)}`);
    const res = await request(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=${cfg.outputFormat}`,
      { method: 'POST', headers, body: JSON.stringify(body) },
      { label: `voice ${id}` },
    );
    const data = await res.json();
    fs.writeFileSync(mp3, Buffer.from(data.audio_base64, 'base64'));
    fs.writeFileSync(meta, JSON.stringify({ hash: h, text, alignment: data.alignment ?? data.normalized_alignment ?? null }, null, 2));
  }
}
console.log('voice done.');
