import { Download, KeyRound, Lock, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../app/store';
import { decodeDiscovered } from '../bridge/payload';
import { disableLock, enableLock, wipeAll } from '../core/db';
import { normalizeForMatch } from '../core/arabic';
import { exportStudentsXlsx } from '../core/excel';
import { baseFieldsFor, makeCustomFieldKey, type FieldDef, type RecordKind } from '../core/schema';
import type { Theme } from '../core/types';
import { speechSupported } from '../features/speech';
import { warmOcrCache } from '../features/ocr';
import { Badge, Button, cx, downloadBlob, IconButton, KindSwitch, PageHeader, Section, Sheet, Surface, Toggle } from '../ui/kit';
import { kindOf } from '../core/students';

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-surface-2 p-1">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cx('press min-h-11 flex-1 rounded-xl text-[0.95rem] font-medium', value === v ? 'bg-surface text-ink elev-1' : 'text-ink-3')}>{l}</button>
      ))}
    </div>
  );
}

function Range({ label, value, onChange, min = 0.3, max = 0.95 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="block py-2">
      <span className="flex justify-between font-medium"><span>{label}</span><span className="tnum text-gold-ink">{Math.round(value * 100)}%</span></span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-[var(--gold)]" />
    </label>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings, schemaFor, students, toast, log, lockEnabled, refreshLock, reload } = useStore();
  const [fkind, setFkind] = useState<RecordKind>('student');
  const schema = schemaFor(fkind);
  const BASE_FIELDS = baseFieldsFor(fkind);
  const EX = fkind === 'staff' ? 'staffExtraFields' : 'extraFields';
  const OV = fkind === 'staff' ? 'staffFieldOverrides' : 'fieldOverrides';
  const extraFields = settings[EX] ?? [];
  const fieldOverrides = settings[OV] ?? {};
  const [pinSheet, setPinSheet] = useState(false);
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [wipeSheet, setWipeSheet] = useState(false);
  const [wipeWord, setWipeWord] = useState('');
  const [newField, setNewField] = useState('');
  const [discCode, setDiscCode] = useState('');

  const setRequired = (f: FieldDef, required: boolean) => updateSettings({ [OV]: { ...fieldOverrides, [f.key]: { ...(fieldOverrides[f.key] ?? {}), required } } });

  const addCustom = (label: string, required = false, origin: FieldDef['origin'] = 'user', order?: number) => {
    const l = label.trim();
    if (!l) return false;
    if (schema.some((f) => f.label === l || f.aliases.includes(l))) return false;
    const f: FieldDef = { key: makeCustomFieldKey(l), label: l, required, order: order ?? Math.max(...schema.map((x) => x.order)) + 1, aliases: [l], origin };
    return f;
  };

  const importDiscovered = () => {
    const list = decodeDiscovered(discCode);
    if (!list) { toast('الرمز غير صالح — انسخه من زر «اكتشاف حقول الصفحة» في جسر EMIS', 'bad'); return; }
    const extra: FieldDef[] = [...extraFields];
    const overrides = { ...fieldOverrides };
    let added = 0, matched = 0;
    list.forEach((d, i) => {
      const base = BASE_FIELDS.find((b) => [b.label, ...b.aliases].some((a) => normalizeForMatch(a) === normalizeForMatch(d.label)));
      if (base) { overrides[base.key] = { ...(overrides[base.key] ?? {}), order: i + 1, emisLabel: d.label, required: d.required || base.required, origin: 'emis-discovered' }; matched++; return; }
      if (extra.some((e) => e.label === d.label)) return;
      extra.push({ key: makeCustomFieldKey(d.label), label: d.label, required: d.required, order: i + 1, aliases: [d.label], origin: 'emis-discovered', emisLabel: d.label });
      added++;
    });
    updateSettings({ [EX]: extra, [OV]: overrides });
    setDiscCode('');
    toast(`طابقت ${matched} حقلاً وأضفت ${added} حقلاً جديداً بترتيب صفحة EMIS`, 'ok');
  };

  const enable = async () => {
    if (!/^\d{4,8}$/.test(pin1)) { toast('الرمز من 4 إلى 8 أرقام', 'warn'); return; }
    if (pin1 !== pin2) { toast('الرمزان غير متطابقين', 'warn'); return; }
    setBusy(true);
    await enableLock(pin1);
    await refreshLock();
    log({ action: 'lock.enable' });
    setBusy(false); setPinSheet(false); setPin1(''); setPin2('');
    toast('تم تفعيل القفل — البيانات الآن مشفّرة على الجهاز', 'ok');
  };

  return (
    <div>
      <PageHeader title="الإعدادات" />

      <Section title="المظهر">
        <Segmented label="المظهر" value={settings.theme} onChange={(t: Theme) => updateSettings({ theme: t })} options={[['light', 'فاتح'], ['dark', 'داكن'], ['system', 'حسب الجهاز']]} />
      </Section>

      <Section title="الإدخال الصوتي">
        <Surface className="px-4 py-2">
          <Toggle checked={settings.speechEngine === 'webspeech'} disabled={!speechSupported()} onChange={(v) => updateSettings({ speechEngine: v ? 'webspeech' : 'manual' })}
            label="التعرّف الصوتي من المتصفح" hint={speechSupported() ? 'في Chrome على Android يُعالج الصوت عبر خدمة Google' : 'غير مدعوم في هذا المتصفح — استخدم ميكروفون لوحة المفاتيح'} />
          <div className="flex min-h-12 items-center justify-between border-t border-line/60 py-2">
            <span>الموافقة على إرسال الصوت لخدمة المتصفح</span>
            {settings.webSpeechConsent
              ? <Button size="sm" variant="ghost" onClick={() => updateSettings({ webSpeechConsent: false })}>سحب الموافقة</Button>
              : <Badge>لم تُمنح</Badge>}
          </div>
          <label className="flex min-h-12 items-center justify-between gap-3 border-t border-line/60 py-2">
            <span>لهجة التعرّف</span>
            <select value={settings.speechLang} onChange={(e) => updateSettings({ speechLang: e.target.value })} className="min-h-11 rounded-xl border border-line bg-surface px-3">
              <option value="ar-IQ">العربية (العراق)</option>
              <option value="ar-SA">العربية (السعودية)</option>
              <option value="ar-JO">العربية (الأردن)</option>
              <option value="ar-EG">العربية (مصر)</option>
            </select>
          </label>
          <div className="border-t border-line/60"><Range label="أقل ثقة مقبولة دون تأكيد" value={settings.minConfidence} onChange={(v) => updateSettings({ minConfidence: v })} /></div>
        </Surface>
      </Section>

      <Section title="قراءة الصور">
        <Surface className="px-4 py-2">
          <Range label="أقل ثقة قراءة مقبولة دون تأكيد" value={settings.ocrMinConfidence} onChange={(v) => updateSettings({ ocrMinConfidence: v })} />
          <div className="flex items-center gap-3 border-t border-line/60 py-3">
            <span className="flex-1 text-[0.95rem]">تنزيل محرك القراءة العربي للعمل دون إنترنت</span>
            <Button size="sm" icon={<Download className="size-4" />} onClick={async () => toast((await warmOcrCache()) ? 'محرك القراءة جاهز دون اتصال' : 'تعذّر التنزيل، تحقق من الاتصال', 'info')}>تجهيز</Button>
          </div>
          <div className="border-t border-line/60">
            <Toggle checked={settings.dropCropsOnReview} onChange={(v) => updateSettings({ dropCropsOnReview: v })} label="حذف مقتطفات الصور عند تأكيد المراجعة"
              hint="كل حقل مقروء من صورة يحتفظ بمقتطف صغير للمقارنة. عند التفعيل تُحذف المقتطفات بعد مراجعة السجل." />
          </div>
        </Surface>
        <VisionSettings />
      </Section>

      <Section title="حقول الاستمارات">
        <Surface className="p-4">
          <KindSwitch value={fkind} onChange={setFkind} />
          <p className="text-[0.9rem] text-ink-3">{fkind === 'student'
            ? 'الحقول الثمانية الأولى مأخوذة من لقطة شاشة EMIS، وتحديد الإلزامي منها افتراض قابل للتعديل. حقول الميلاد والجنس والبطاقة أُضيفت من قائمة متطلباتك وهي اختيارية.'
            : 'حقول الموظفين مأخوذة من قائمة متطلباتك ولم تُطابَق بعد مع شاشة EMIS الحقيقية، وكلها اختيارية افتراضياً.'} لاكتشاف الحقول من EMIS نفسه استخدم «اكتشاف حقول الصفحة» في جسر EMIS ثم الصق الرمز هنا.</p>
          <ul className="mt-2 divide-y divide-line/60">
            {schema.map((f) => (
              <li key={f.key} className="flex items-center gap-2">
                <span className="w-6 text-center text-[0.8rem] text-ink-3 tnum">{f.order}</span>
                <div className="flex-1"><Toggle checked={f.required} onChange={(v) => setRequired(f, v)} label={f.label} hint={f.origin === 'emis-discovered' ? 'مكتشف من EMIS' : f.origin === 'user' ? 'مضاف يدوياً' : f.origin === 'spec' ? 'من قائمة المتطلبات' : undefined} /></div>
                {f.origin !== 'emis-screenshot' && !BASE_FIELDS.some((b) => b.key === f.key) && (
                  <IconButton label={`حذف حقل ${f.label}`} onClick={() => updateSettings({ [EX]: extraFields.filter((x) => x.key !== f.key) })}><Trash2 className="size-4.5 text-bad" /></IconButton>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <input value={newField} onChange={(e) => setNewField(e.target.value)} placeholder="اسم حقل إضافي كما في EMIS" className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-canvas/60 px-3 outline-none focus:border-gold" />
            <Button icon={<Plus className="size-4" />} onClick={() => { const f = addCustom(newField); if (f) { updateSettings({ [EX]: [...extraFields, f] }); setNewField(''); } else toast('الحقل فارغ أو موجود', 'warn'); }}>إضافة</Button>
          </div>
          <div className="mt-3 flex gap-2">
            <input value={discCode} onChange={(e) => setDiscCode(e.target.value)} dir="ltr" placeholder="EMISFIELDS:…" aria-label="رمز الحقول المكتشفة" className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-canvas/60 px-3 outline-none focus:border-gold" />
            <Button icon={<Upload className="size-4" />} disabled={!discCode} onClick={importDiscovered}>استيراد</Button>
          </div>
          {Object.keys(fieldOverrides).length > 0 && <Button size="sm" variant="ghost" className="mt-2" onClick={() => updateSettings({ [OV]: {} })}>إعادة الإعدادات الافتراضية للحقول</Button>}
        </Surface>
      </Section>

      <Section title="القفل والتشفير">
        <Surface className="px-4 py-3">
          {lockEnabled ? (
            <>
              <p className="flex items-center gap-2 font-semibold text-ok"><ShieldCheck className="size-5" />القفل مفعّل وبيانات الطلاب مشفّرة (AES‑256)</p>
              <label className="flex min-h-12 items-center justify-between gap-3">
                <span>قفل تلقائي بعد</span>
                <select value={settings.autoLockMinutes} onChange={(e) => updateSettings({ autoLockMinutes: Number(e.target.value) })} className="min-h-11 rounded-xl border border-line bg-surface px-3">
                  {[1, 3, 5, 10, 30].map((m) => <option key={m} value={m}>{m} دقيقة</option>)}
                </select>
              </label>
              <Button variant="outline" size="sm" icon={<Lock className="size-4" />} onClick={async () => { await disableLock(); await refreshLock(); log({ action: 'lock.disable' }); toast('أُوقف القفل وفُكّ التشفير', 'ok'); }}>إيقاف القفل</Button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <p className="flex-1 text-[0.95rem] text-ink-2">قفل التطبيق برمز سري وتشفير بيانات الطلاب على الجهاز. إذا نُسي الرمز لا يمكن استرجاع البيانات.</p>
              <Button variant="gold" size="sm" icon={<KeyRound className="size-4" />} onClick={() => setPinSheet(true)}>تفعيل</Button>
            </div>
          )}
        </Surface>
      </Section>

      <Section title="البيانات">
        <Surface className="flex flex-col gap-2 p-4">
          <Button icon={<Download className="size-4" />} disabled={!students.length} onClick={async () => {
            for (const k of ['student', 'staff'] as const) {
              const list = students.filter((x) => kindOf(x) === k);
              if (list.length) downloadBlob(await exportStudentsXlsx(list, schemaFor(k), { kind: k }), k === 'staff' ? 'نسخة-احتياطية-موظفين.xlsx' : 'نسخة-احتياطية-طلاب.xlsx');
            }
          }}>نسخة احتياطية Excel (ملف للطلاب وملف للموظفين)</Button>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setWipeSheet(true)}>حذف جميع البيانات من هذا الجهاز</Button>
        </Surface>
      </Section>

      <Section title="الخصوصية">
        <Surface className="space-y-2 p-4 text-[0.93rem] text-ink-2">
          <p>• كل البيانات تُحفظ على هذا الجهاز فقط (IndexedDB). لا يوجد خادم ولا قاعدة بيانات خارجية.</p>
          <p>• قراءة الصور تتم على الجهاز؛ الصور لا تُرفع ولا تُحفظ.</p>
          <p>• التعرّف الصوتي يستخدم خدمة المتصفح بعد موافقتك فقط.</p>
          <p>• لا تُحفظ كلمة مرور EMIS ولا يتم تسجيل الدخول نيابة عنك.</p>
          <p>• سجل العمليات لا يحتوي أسماء الطلاب.</p>
        </Surface>
      </Section>

      <Sheet open={pinSheet} onClose={() => setPinSheet(false)} title="تفعيل القفل"
        footer={<Button variant="gold" block disabled={busy} onClick={enable}>{busy ? 'جارٍ التشفير…' : 'تفعيل وتشفير'}</Button>}>
        <div className="space-y-3">
          <input inputMode="numeric" type="password" autoComplete="new-password" placeholder="رمز من 4–8 أرقام" value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} className="min-h-12 w-full rounded-xl border border-line bg-canvas/60 px-3 text-center text-xl tracking-[0.4em] placeholder:tracking-normal outline-none focus:border-gold" />
          <input inputMode="numeric" type="password" autoComplete="new-password" placeholder="أعد كتابة الرمز" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} className="min-h-12 w-full rounded-xl border border-line bg-canvas/60 px-3 text-center text-xl tracking-[0.4em] placeholder:tracking-normal outline-none focus:border-gold" />
          <p className="text-[0.88rem] text-ink-3">الرمز لا يُحفظ؛ يُشتق منه مفتاح التشفير. نسيانه يعني فقدان البيانات المشفّرة.</p>
        </div>
      </Sheet>

      <Sheet open={wipeSheet} onClose={() => setWipeSheet(false)} title="حذف جميع البيانات"
        footer={<Button variant="danger" block disabled={wipeWord.trim() !== 'حذف'} onClick={async () => { await wipeAll(); setWipeSheet(false); await reload(); location.reload(); }}>حذف نهائي</Button>}>
        <p className="text-ink-2">سيُحذف كل الطلاب والسجل والإعدادات والقفل ومحرك القراءة المخزّن من هذا الجهاز. اكتب <b>حذف</b> للتأكيد.</p>
        <input value={wipeWord} onChange={(e) => setWipeWord(e.target.value)} aria-label="اكتب حذف للتأكيد" className="mt-3 min-h-12 w-full rounded-xl border border-line bg-canvas/60 px-3 outline-none focus:border-bad" />
      </Sheet>
    </div>
  );
}

function VisionSettings() {
  const { settings, updateSettings, toast } = useStore();
  const [url, setUrl] = useState(settings.visionWorkerUrl);
  const [code, setCode] = useState(settings.visionAccessCode);
  const [testing, setTesting] = useState(false);
  const save = () => {
    if (!url.trim()) { updateSettings({ visionWorkerUrl: '', visionAccessCode: '' }); toast('أُوقفت قراءة الرؤية', 'ok'); return; }
    try {
      const u = new URL(url.trim());
      if (u.protocol !== 'https:') { toast('استخدم رابطاً يبدأ بـ https', 'warn'); return; }
      if (code.trim().length < 12) { toast('رمز الوصول قصير — 12 حرفاً على الأقل', 'warn'); return; }
      updateSettings({ visionWorkerUrl: u.origin + u.pathname.replace(/\/+$/, ''), visionAccessCode: code.trim() });
      toast('حُفظ — قراءة الرؤية متاحة في شاشة الصور (بموافقتك لكل دفعة)', 'ok');
    } catch { toast('رابط غير صالح', 'warn'); }
  };
  const test = async () => {
    setTesting(true);
    try {
      const r = await fetch(url.trim().replace(/\/+$/, '') + '/health', { credentials: 'omit' });
      const j = await r.json() as { ok?: boolean; configured?: boolean };
      toast(j.ok ? (j.configured ? 'الـ Worker يعمل ومُعدّ' : 'الـ Worker يعمل لكن المفاتيح السرية ناقصة') : 'استجابة غير متوقعة', j.ok && j.configured ? 'ok' : 'warn');
    } catch { toast('تعذّر الوصول إلى الـ Worker (أو CORS لا يسمح بهذا الموقع)', 'bad'); }
    finally { setTesting(false); }
  };
  return (
    <Surface className="mt-3 p-4">
      <p className="font-semibold">قراءة الخط اليدوي بنموذج رؤية (اختياري)</p>
      <p className="mt-1 text-[0.88rem] text-ink-3">متوقفة افتراضياً. تحتاج Cloudflare Worker تنشره أنت من مجلد <bdi dir="ltr">worker/</bdi> مع مفتاح Anthropic كسرّ داخله. التطبيق لا يحمل أي مفتاح API؛ رمز الوصول أدناه يمنع الآخرين من استخدام الـ Worker.</p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" inputMode="url" placeholder="https://emis-vision-ocr.example.workers.dev" aria-label="رابط الـ Worker"
        className="mt-3 min-h-12 w-full rounded-xl border border-line bg-canvas/60 px-3 outline-none focus:border-gold" />
      <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" type="password" autoComplete="off" placeholder="رمز الوصول (ACCESS_CODE)" aria-label="رمز الوصول"
        className="mt-2 min-h-12 w-full rounded-xl border border-line bg-canvas/60 px-3 outline-none placeholder:tracking-normal focus:border-gold" />
      <div className="mt-2 flex gap-2">
        <Button className="flex-1" onClick={save}>{url.trim() ? 'حفظ' : 'إيقاف'}</Button>
        <Button variant="ghost" disabled={!url.trim() || testing} onClick={test}>{testing ? 'جارٍ الفحص…' : 'فحص الاتصال'}</Button>
      </div>
    </Surface>
  );
}
