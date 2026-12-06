// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { decodePayload, encodePayload, minifyBridge, orderedFields } from '../../src/bridge/payload';
import { BASE_FIELDS } from '../../src/core/schema';
import { emptyStudent } from '../../src/core/students';

const src = readFileSync('src/bridge/emis-bridge.js', 'utf8');
const practice = readFileSync('public/practice/emis-practice.html', 'utf8');

function student() {
  // invented test data
  const s = emptyStudent('manual');
  const vals: Record<string, string> = { firstName: 'سامر', fatherName: 'نبيل', grandfatherName: 'فاضل', fatherGrandfatherName: 'شاكر', surname: 'التميمي', motherName: 'سعاد', motherFatherName: 'ماجد', motherGrandfatherName: 'رحيم' };
  for (const [k, v] of Object.entries(vals)) s.fields[k] = { value: v, source: 'manual' };
  return s;
}

type Bridge = { load: (t: string) => boolean; fill: () => { ok: boolean; done: number; field?: string; error?: string }; discover: () => { label: string }[] };

describe('EMIS bridge (practice page)', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = practice.replace(/<script>[\s\S]*?<\/script>/, '');
    (window as unknown as { __emisBridgeTestMode: boolean }).__emisBridgeTestMode = true;
    delete (window as unknown as { __emisBridge?: unknown }).__emisBridge;
    localStorage.clear();
  });

  it('payload round-trips and keeps EMIS order', () => {
    const code = encodePayload([student()], BASE_FIELDS);
    const p = decodePayload(code)!;
    expect(p.students[0].fields.map((f) => f.label)).toEqual(BASE_FIELDS.map((f) => f.label));
    expect(orderedFields(student(), BASE_FIELDS)[4]).toMatchObject({ label: 'اللقب', value: 'التميمي' });
  });

  it('minified bridge is valid JS and fills every field, verifying values and firing input events', () => {
    const events: string[] = [];
    document.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => events.push(i.name)));
    new Function(minifyBridge(src))();
    const b = (window as unknown as { __emisBridge: Bridge }).__emisBridge;
    expect(b.load(encodePayload([student()], BASE_FIELDS))).toBe(true);
    const r = b.fill();
    expect(r).toEqual({ ok: true, done: 8 });
    const val = (n: string) => (document.querySelector(`input[name=${n}]`) as HTMLInputElement).value;
    expect(val('FirstName')).toBe('سامر');
    expect(val('FatherGrandFatherName')).toBe('شاكر');
    expect(val('Surname')).toBe('التميمي');
    expect(val('MotherGrandFatherName')).toBe('رحيم');
    expect(events).toHaveLength(8);
    expect(document.getElementById('saved')!.textContent).toBe('');
  });

  it('stops at a field it cannot find instead of guessing', () => {
    document.querySelector('label[for=p3]')!.textContent = 'حقل آخر';
    new Function(src)();
    const b = (window as unknown as { __emisBridge: Bridge }).__emisBridge;
    b.load(encodePayload([student()], BASE_FIELDS));
    const r = b.fill();
    expect(r.ok).toBe(false);
    expect(r.field).toBe('اسم الجد');
    expect(r.done).toBe(2);
    expect((document.querySelector('input[name=GrandFatherName]') as HTMLInputElement).value).toBe('');
  });

  it('discovers the page fields with labels', () => {
    new Function(src)();
    const b = (window as unknown as { __emisBridge: Bridge }).__emisBridge;
    const labels = b.discover().map((f) => f.label);
    expect(labels).toEqual(['الاسم', 'اسم الاب', 'اسم الجد', 'اسم جد الاب', 'اللقب', 'اسم الام', 'اسم والد الام', 'اسم جد الام']);
  });
});
