/**
 * EMIS assistant — optional vision OCR Worker (Cloudflare Workers).
 *
 * POST /v1/read-form  — reads the requested fields from ONE form photo with Claude vision.
 * GET  /health        — liveness, no secrets.
 *
 * Security / privacy:
 *  - the Anthropic key lives only in the Worker secret ANTHROPIC_API_KEY (never in the app);
 *  - callers must send X-Access-Code equal to the secret ACCESS_CODE (constant-time compare);
 *  - CORS is limited to ALLOWED_ORIGIN (comma-separated list of exact origins);
 *  - nothing is stored and nothing from the request or the answer is logged;
 *  - size limits keep the request small enough for the Workers runtime.
 *
 * It does not invent values: the model is told to copy only what is written and
 * to answer "empty" / "illegible"; it gives no numeric confidence, so the app
 * never shows one for these readings.
 */
import Anthropic from '@anthropic-ai/sdk';

export interface Env {
  ANTHROPIC_API_KEY: string;
  ACCESS_CODE: string;
  ALLOWED_ORIGIN: string;
  /** optional override, default claude-opus-5-5 */
  MODEL?: string;
}

export interface FieldSpec { key: string; label: string; type?: string; options?: string[] }
export interface ReadRequest { kind: 'student' | 'staff'; fields: FieldSpec[]; image: { media_type: string; data: string } }
export type ReadStatus = 'read' | 'uncertain' | 'empty' | 'illegible';
export interface ReadField { key: string; value: string; status: ReadStatus }

export const LIMITS = { bodyBytes: 4_500_000, imageBase64: 4_000_000, fields: 60, label: 80 };
const MEDIA = ['image/jpeg', 'image/png', 'image/webp'];

type Messages = Pick<Anthropic['beta']['messages'], 'create'>;
/** test seam: lets tests inject a fake client */
export type ClientFactory = (env: Env) => { beta: { messages: Messages } };
const defaultClient: ClientFactory = (env) => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

function corsHeaders(req: Request, env: Env): Record<string, string> | null {
  const origin = req.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, cors: Record<string, string> | null) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cors ?? {}) } });
}

/** constant-time string compare */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

export function validate(body: unknown): ReadRequest | string {
  if (!body || typeof body !== 'object') return 'bad_body';
  const b = body as Partial<ReadRequest>;
  if (b.kind !== 'student' && b.kind !== 'staff') return 'bad_kind';
  if (!Array.isArray(b.fields) || !b.fields.length || b.fields.length > LIMITS.fields) return 'bad_fields';
  for (const f of b.fields) {
    if (!f || typeof f.key !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(f.key) || typeof f.label !== 'string' || !f.label || f.label.length > LIMITS.label) return 'bad_fields';
    if (f.options && (!Array.isArray(f.options) || f.options.length > 12 || f.options.some((o) => typeof o !== 'string' || o.length > 40))) return 'bad_fields';
  }
  if (!b.image || !MEDIA.includes(b.image.media_type) || typeof b.image.data !== 'string' || !b.image.data || b.image.data.length > LIMITS.imageBase64 || !/^[A-Za-z0-9+/=]+$/.test(b.image.data.slice(0, 200))) return 'bad_image';
  return b as ReadRequest;
}

const TYPE_HINT: Record<string, string> = {
  date: 'a date: copy day, month and year exactly as written, Western digits, as d/m/yyyy',
  year: 'a 4-digit year, Western digits',
  id: 'an identifier: digits only, Western digits, keep every leading zero',
  phone: 'a phone number: digits only (keep a leading + or 0)',
  email: 'an e-mail address, exactly as written',
  code: 'a code: letters/digits exactly as written',
  name: 'an Arabic personal name (one or more words, e.g. compound names like عبد الله)',
  enum: 'one of the listed options',
  text: 'Arabic or mixed text',
};

export function buildPrompt(req: ReadRequest): string {
  const lines = req.fields.map((f) => `- ${f.key}: «${f.label}» — ${TYPE_HINT[f.type ?? 'name'] ?? TYPE_HINT.text}${f.options?.length ? ` (options: ${f.options.join(' / ')})` : ''}`);
  return [
    `This photo is an Iraqi school ${req.kind === 'staff' ? 'staff/employee' : 'student'} registration form in Arabic. It may mix printed labels with handwriting.`,
    'For each field below, find its printed label on the form and transcribe the value written next to it.',
    'Rules:',
    '- Copy only what is actually written. Never guess, complete, correct the spelling of, or invent a value.',
    '- Convert Arabic-Indic digits (٠-٩) to Western digits (0-9).',
    '- status "read": clearly legible. "uncertain": legible only in part or ambiguous – give your best literal reading. "empty": the box/line is blank or the field is not on the form – value "". "illegible": something is written but cannot be read – value "".',
    '- Do not move a value from one field to another; if two fields look alike (for example the father\'s name and the mother\'s father\'s name), rely on the label next to the value.',
    'Fields:',
    ...lines,
  ].join('\n');
}

export function outputSchema(keys: string[]) {
  return {
    type: 'object',
    properties: {
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string', enum: keys },
            value: { type: 'string' },
            status: { type: 'string', enum: ['read', 'uncertain', 'empty', 'illegible'] },
          },
          required: ['key', 'value', 'status'],
          additionalProperties: false,
        },
      },
    },
    required: ['fields'],
    additionalProperties: false,
  };
}

/** keeps only requested keys, trims, and empties values the model marked empty/illegible */
export function sanitize(raw: unknown, keys: string[]): ReadField[] {
  const out = new Map<string, ReadField>();
  const list = (raw as { fields?: unknown[] })?.fields;
  if (!Array.isArray(list)) return [];
  for (const it of list) {
    const f = it as Partial<ReadField>;
    if (!f || typeof f.key !== 'string' || !keys.includes(f.key) || out.has(f.key)) continue;
    const status: ReadStatus = (['read', 'uncertain', 'empty', 'illegible'] as const).includes(f.status as ReadStatus) ? (f.status as ReadStatus) : 'uncertain';
    const value = status === 'empty' || status === 'illegible' ? '' : String(f.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    out.set(f.key, { key: f.key, value, status: value ? status : status === 'read' || status === 'uncertain' ? 'empty' : status });
  }
  return [...out.values()];
}

export async function readForm(req: ReadRequest, env: Env, makeClient: ClientFactory = defaultClient): Promise<{ fields: ReadField[]; model: string } | { refused: true }> {
  const client = makeClient(env);
  const keys = req.fields.map((f) => f.key);
  const res = await client.beta.messages.create({
    model: env.MODEL || 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { format: { type: 'json_schema', schema: outputSchema(keys) } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: req.image.media_type as 'image/jpeg', data: req.image.data } },
        { type: 'text', text: buildPrompt(req) },
      ],
    }],
  });
  if (res.stop_reason === 'refusal') return { refused: true };
  const text = res.content.filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text').map((b) => b.text).join('');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  return { fields: sanitize(parsed, keys), model: res.model };
}

export function createHandler(makeClient: ClientFactory = defaultClient) {
  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const url = new URL(req.url);
      const cors = corsHeaders(req, env);
      if (req.method === 'OPTIONS') return cors ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
      if (url.pathname === '/health' && req.method === 'GET') return json({ ok: true, configured: !!(env.ANTHROPIC_API_KEY && env.ACCESS_CODE && env.ALLOWED_ORIGIN) }, 200, cors);
      if (url.pathname !== '/v1/read-form' || req.method !== 'POST') return json({ error: 'not_found' }, 404, cors);
      if (!cors) return json({ error: 'origin_not_allowed' }, 403, null);
      if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE) return json({ error: 'not_configured' }, 503, cors);
      if (!safeEqual(req.headers.get('X-Access-Code') ?? '', env.ACCESS_CODE)) return json({ error: 'unauthorized' }, 401, cors);
      const len = Number(req.headers.get('Content-Length') ?? '0');
      if (len > LIMITS.bodyBytes) return json({ error: 'too_large' }, 413, cors);
      let body: unknown;
      try {
        const text = await req.text();
        if (text.length > LIMITS.bodyBytes) return json({ error: 'too_large' }, 413, cors);
        body = JSON.parse(text);
      } catch { return json({ error: 'bad_json' }, 400, cors); }
      const v = validate(body);
      if (typeof v === 'string') return json({ error: v }, 400, cors);
      try {
        const out = await readForm(v, env, makeClient);
        if ('refused' in out) return json({ error: 'refused' }, 422, cors);
        return json(out, 200, cors);
      } catch (e) {
        // status only: never the request, the image or the answer
        const status = (e as { status?: number }).status;
        return json({ error: 'upstream', status: typeof status === 'number' ? status : undefined }, 502, cors);
      }
    },
  };
}

export default createHandler();
