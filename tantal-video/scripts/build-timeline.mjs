// Builds public/generated/timeline.json: exact frame positions of every scene,
// voice line, subtitle word, sound effect and ambience bed.
// Uses real voice durations + ElevenLabs timestamps when they exist; otherwise
// estimates timing (draft mode) so the edit can be previewed before the voice exists.
import fs from 'node:fs';
import path from 'node:path';
import { story, GEN, exists, audioDuration, rel, readJson } from './lib.mjs';

const FPS = story.fps;
const f = (s) => Math.round(s * FPS);
const LEAD_IN = 0.25;   // silence at the start of each scene
const LINE_GAP = 0.18;  // breath between lines
const TAIL = 0.45;      // hold after the last line
const MAX_WORDS = 5;    // words per subtitle chunk

/** Parse "**x**" highlight markers into [{text, hl}] words. */
function words(text) {
  const out = [];
  let hl = false;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let w = raw;
    let open = hl;
    let wordHl = hl;
    // a word may open and/or close a highlight
    while (w.includes('**')) {
      const i = w.indexOf('**');
      w = w.slice(0, i) + w.slice(i + 2);
      open = !open;
      wordHl = wordHl || open;
    }
    out.push({ text: w, hl: wordHl || hl });
    hl = open;
  }
  return out.filter((x) => x.text.length);
}

/** Estimated speaking time for draft mode (~2.05 words/s: measured ElevenLabs Arabic pace at speed 1.08). */
function estimate(text) {
  const n = words(text).length;
  const pauses = (text.match(/\.\.\.|…|\.\./g) || []).length;
  return n / 2.05 + pauses * 0.15 + 0.15;
}

/** Word timings from ElevenLabs character alignment, falling back to proportional spread. */
function wordTimes(ws, alignment, duration) {
  if (alignment?.characters?.length) {
    const chars = alignment.characters;
    const starts = alignment.character_start_times_seconds;
    const ends = alignment.character_end_times_seconds;
    const spoken = chars.join('');
    let cursor = 0;
    const res = [];
    for (const w of ws) {
      const core = w.text.replace(/[.،,؟?!…]+/g, '');
      const i = core ? spoken.indexOf(core, cursor) : -1;
      if (i < 0) { res.push(null); continue; }
      res.push([starts[i], ends[i + core.length - 1]]);
      cursor = i + core.length;
    }
    // fill gaps (words the alignment did not match) by interpolation
    for (let k = 0; k < res.length; k++) {
      if (res[k]) continue;
      const prev = res.slice(0, k).reverse().find(Boolean);
      const next = res.slice(k + 1).find(Boolean);
      const a = prev ? prev[1] : 0;
      const b = next ? next[0] : duration;
      res[k] = [a, Math.max(a + 0.05, b)];
    }
    return res;
  }
  const total = ws.reduce((s, w) => s + w.text.length + 2, 0);
  let t = 0;
  return ws.map((w) => {
    const d = ((w.text.length + 2) / total) * duration;
    const r = [t, t + d];
    t += d;
    return r;
  });
}

function chunk(ws) {
  const chunks = [];
  let cur = [];
  for (const w of ws) {
    cur.push(w);
    const brk = /(\.\.\.|…|[.؟?!،,])$/.test(w.text);
    if (cur.length >= MAX_WORDS || (brk && cur.length >= 2)) { chunks.push(cur); cur = []; }
  }
  if (cur.length) {
    if (cur.length === 1 && chunks.length && chunks.at(-1).length < MAX_WORDS + 1) chunks.at(-1).push(...cur);
    else chunks.push(cur);
  }
  return chunks;
}

const scenes = [];
let t = 0;
let draftVoice = false;
let missingImages = 0;
let missingSfx = new Set();

for (const scene of story.scenes) {
  const start = t;
  let cursor = LEAD_IN;
  const lines = [];
  const captions = [];
  for (const [i, line] of scene.lines.entries()) {
    const id = `${scene.id}_${String(i).padStart(2, '0')}`;
    const mp3 = path.join(GEN, 'voice', `${id}.mp3`);
    const meta = path.join(GEN, 'voice', `${id}.json`);
    const hasAudio = exists(mp3);
    if (!hasAudio) draftVoice = true;
    const dur = hasAudio ? audioDuration(mp3) : estimate(line.text);
    const ls = cursor + (line.pauseBefore ?? 0);
    lines.push({ id, speaker: line.speaker, tone: line.tone, audio: hasAudio ? rel(mp3) : null, start: ls, dur });

    const ws = words(line.text);
    const times = wordTimes(ws, hasAudio && exists(meta) ? readJson(meta).alignment : null, dur);
    const timed = ws.map((w, k) => ({ ...w, s: ls + times[k][0], e: ls + times[k][1] }));
    const groups = chunk(timed);
    groups.forEach((g, gi) => {
      const next = groups[gi + 1];
      captions.push({
        speaker: line.speaker,
        from: f(g[0].s),
        // keep each chunk up until the next one (or a little after the line ends)
        to: f(next ? next[0].s : g.at(-1).e + 0.35),
        words: g.map((w) => ({ text: w.text, hl: w.hl, at: f(w.s) })),
      });
    });
    cursor = ls + dur + LINE_GAP;
  }
  const length = Math.max(cursor + (scene.tailPad ?? TAIL), scene.minDuration ?? 0);

  const lineStart = (n) => lines[n]?.start ?? 0;
  const sfx = (scene.sfx ?? []).map((s) => {
    let at = s.at;
    if (typeof at === 'string') {
      const m = at.match(/^line:(\d+)([+-][\d.]+)?$/);
      if (!m) throw new Error(`Bad sfx "at" ${at} in ${scene.id}`);
      at = lineStart(+m[1]) + (m[2] ? parseFloat(m[2]) : 0);
    }
    const file = path.join(GEN, 'sfx', `${s.key}.mp3`);
    if (!exists(file)) missingSfx.add(s.key);
    return { key: s.key, src: exists(file) ? rel(file) : null, from: f(Math.max(0, at)), volume: s.volume ?? 0.7 };
  });
  const ambience = (scene.ambience ?? []).map(([key, volume]) => {
    const file = path.join(GEN, 'sfx', `${key}.mp3`);
    if (!exists(file)) missingSfx.add(key);
    return { key, src: exists(file) ? rel(file) : null, volume };
  });

  const clip = path.join(GEN, 'clips', `${scene.id}.mp4`);
  const img = path.join(GEN, 'scenes', `${scene.id}.png`);
  if (!exists(img) && !exists(clip)) missingImages++;

  const resolveAt = (a) => {
    if (a == null) return 0;
    if (typeof a === 'number') return f(a);
    const m = a.match(/^line:(\d+)([+-][\d.]+)?$/);
    return f(lineStart(+m[1]) + (m[2] ? parseFloat(m[2]) : 0));
  };
  const fx = { ...scene.fx };
  if (fx.eyes) fx.eyes = { ...fx.eyes, appearAt: resolveAt(fx.eyes.appearAt) };

  scenes.push({
    id: scene.id,
    title: scene.title,
    imageDescription: scene.image,
    from: f(start),
    duration: f(length),
    image: exists(img) ? rel(img) : null,
    clip: exists(clip) ? rel(clip) : null,
    camera: scene.camera,
    fx,
    captionPosition: scene.captionPosition ?? 'bottom',
    endCard: !!scene.endCard,
    lines: lines.map((l) => ({ ...l, from: f(l.start), durationInFrames: f(l.dur) })),
    captions,
    sfx,
    ambience,
  });
  t += length;
}

const musicFile = path.join(GEN, 'sfx', `${story.music.key}.mp3`);
if (!exists(musicFile)) missingSfx.add(story.music.key);

const timeline = {
  title: story.title,
  subtitle: story.subtitle,
  disclaimer: story.disclaimer,
  fps: FPS,
  width: story.width,
  height: story.height,
  durationInFrames: f(t),
  draft: draftVoice || missingImages > 0,
  music: { ...story.music, src: exists(musicFile) ? rel(musicFile) : null },
  speakers: Object.fromEntries(Object.entries(story.voices).map(([k, v]) => [k, v.label])),
  scenes,
};
fs.writeFileSync(path.join(GEN, 'timeline.json'), JSON.stringify(timeline, null, 1));

console.log(`timeline: ${scenes.length} scenes, ${t.toFixed(1)}s (${timeline.durationInFrames} frames @${FPS}fps)`);
for (const s of scenes) console.log(`  ${s.id} ${(s.duration / FPS).toFixed(1).padStart(5)}s  ${s.title}`);
if (draftVoice) console.log('! voice missing for some lines: durations are ESTIMATED (draft).');
if (missingImages) console.log(`! ${missingImages} scene image(s) missing: draft placeholders will be shown.`);
if (missingSfx.size) console.log(`! missing audio assets: ${[...missingSfx].join(', ')}`);
