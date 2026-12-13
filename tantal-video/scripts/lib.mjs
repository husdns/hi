import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GEN = path.join(ROOT, 'public', 'generated');
export const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'story', 'story.json'), 'utf8'));
export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const config = (name) => readJson(path.join(ROOT, 'config', `${name}.json`));

export const args = process.argv.slice(2);
export const flag = (name) => args.includes(`--${name}`);
export const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
/** --only s03,s05 limits work to those scenes / keys */
export const only = () => (opt('only') ? opt('only').split(',') : null);

/** "**word**" markers are subtitle highlights; strip them for speech */
export const plain = (t) => t.replace(/\*\*/g, '');
export const hash = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);

export function audioDuration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).toString();
  return parseFloat(out);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch with retries. Credentials are injected by the environment's network proxy,
 * so the key header only carries a placeholder unless a real key is in the env.
 */
export async function request(url, init, { retries = 4, label = url } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    const body = await res.text();
    const retryable = res.status === 429 || res.status >= 500;
    const quota = /quota|credit|insufficient/i.test(body);
    if (!retryable || quota || attempt >= retries) {
      throw new Error(`${label} failed: HTTP ${res.status}\n${body.slice(0, 600)}`);
    }
    const wait = 2000 * 2 ** attempt;
    console.warn(`  ${label}: HTTP ${res.status}, retrying in ${wait / 1000}s`);
    await sleep(wait);
  }
}

export const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
export const exists = (p) => fs.existsSync(p);
export const rel = (p) => path.relative(path.join(ROOT, 'public'), p).split(path.sep).join('/');
