import { describe, expect, it, vi } from 'vitest';
import { createHandler, safeEqual, sanitize, validate, type Env } from '../src/index';

const env: Env = { ANTHROPIC_API_KEY: 'test-key', ACCESS_CODE: 'correct-horse-battery', ALLOWED_ORIGIN: 'https://app.example' };
const img = { media_type: 'image/jpeg', data: 'AAAA' };
const body = { kind: 'student', fields: [{ key: 'firstName', label: 'الاسم', type: 'name' }, { key: 'birthDate', label: 'تاريخ الميلاد', type: 'date' }], image: img };

function fakeClient(answer: unknown, extra: Record<string, unknown> = {}) {
  const create = vi.fn().mockResolvedValue({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }], ...extra });
  return { create, factory: () => ({ beta: { messages: { create } } }) as never };
}
const req = (b: unknown, h: Record<string, string> = {}) => new Request('https://w.example/v1/read-form', { method: 'POST', body: JSON.stringify(b), headers: { Origin: 'https://app.example', 'X-Access-Code': env.ACCESS_CODE, 'Content-Type': 'application/json', ...h } });

describe('vision worker', () => {
  it('rejects other origins, wrong access codes and bad bodies', async () => {
    const { factory, create } = fakeClient({ fields: [] });
    const h = createHandler(factory);
    expect((await h.fetch(req(body, { Origin: 'https://evil.example' }), env)).status).toBe(403);
    expect((await h.fetch(req(body, { 'X-Access-Code': 'nope' }), env)).status).toBe(401);
    expect((await h.fetch(req({ ...body, kind: 'x' }), env)).status).toBe(400);
    expect((await h.fetch(req({ ...body, image: { media_type: 'image/gif', data: 'AAAA' } }), env)).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('preflight answers only the allowed origin', async () => {
    const h = createHandler(fakeClient({}).factory);
    const ok = await h.fetch(new Request('https://w.example/v1/read-form', { method: 'OPTIONS', headers: { Origin: 'https://app.example' } }), env);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
    expect((await h.fetch(new Request('https://w.example/v1/read-form', { method: 'OPTIONS', headers: { Origin: 'https://x.example' } }), env)).status).toBe(403);
  });
  it('calls Claude with the image, structured output and server-side fallback, and sanitises the answer', async () => {
    const { factory, create } = fakeClient({ fields: [
      { key: 'firstName', value: '  حميد ', status: 'read' },
      { key: 'birthDate', value: 'xx', status: 'illegible' },
      { key: 'hacker', value: 'x', status: 'read' },
    ] });
    const res = await createHandler(factory).fetch(req(body), env);
    expect(res.status).toBe(200);
    const out = await res.json() as { fields: { key: string; value: string; status: string }[] };
    expect(out.fields).toEqual([{ key: 'firstName', value: 'حميد', status: 'read' }, { key: 'birthDate', value: '', status: 'illegible' }]);
    const p = create.mock.calls[0][0];
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.fallbacks).toBe('default');
    expect(p.betas).toContain('server-side-fallback-2026-07-01');
    expect(p.output_config.format.type).toBe('json_schema');
    expect(p.messages[0].content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } });
    expect(p.messages[0].content[1].text).toContain('Never guess');
  });
  it('maps a refusal to 422 and upstream errors to 502 without echoing content', async () => {
    const r1 = await createHandler(fakeClient({}, { stop_reason: 'refusal', content: [] }).factory).fetch(req(body), env);
    expect(r1.status).toBe(422);
    const create = vi.fn().mockRejectedValue(Object.assign(new Error('boom حميد'), { status: 529 }));
    const r2 = await createHandler(() => ({ beta: { messages: { create } } }) as never).fetch(req(body), env);
    expect(r2.status).toBe(502);
    expect(await r2.text()).not.toContain('حميد');
  });
  it('helpers', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(typeof validate({})).toBe('string');
    expect(sanitize({ fields: [{ key: 'a', value: '', status: 'read' }] }, ['a'])[0].status).toBe('empty');
  });
});
