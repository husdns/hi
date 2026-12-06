import { AlertTriangle, Check, FileSpreadsheet, Keyboard, Mic, Pencil, ScanText, ShieldAlert, ShieldCheck, ShieldQuestion, UserCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../app/store';
import { fieldType, inputModeFor, liveIssue } from '../core/fieldTypes';
import type { FieldDef } from '../core/schema';
import { trustOf, TRUST_LABEL, type Trust } from '../core/students';
import type { FieldSource, FieldValue, Student } from '../core/types';
import { Badge, Button, cx, Sheet } from './kit';

const SOURCE_ICON: Record<FieldSource, typeof Mic> = { voice: Mic, ocr: ScanText, manual: Keyboard, excel: FileSpreadsheet };
const SOURCE_LABEL: Record<FieldSource, string> = { voice: 'صوت', ocr: 'صورة', manual: 'كتابة', excel: 'Excel' };
const TRUST_TONE: Record<Trust, 'ok' | 'warn' | 'bad' | 'neutral'> = { good: 'ok', review: 'warn', unreliable: 'bad', user: 'neutral' };
const TRUST_ICON: Record<Trust, typeof Mic> = { good: ShieldCheck, review: ShieldQuestion, unreliable: ShieldAlert, user: UserCheck };
const ENGINE_LABEL: Record<string, string> = { tesseract: 'Tesseract (على الجهاز)', digits: 'قارئ الأرقام (على الجهاز)', 'tesseract+digits': 'Tesseract وقارئ الأرقام متطابقان', vision: 'نموذج رؤية عبر Worker', webspeech: 'التعرّف الصوتي للمتصفح', 'tesseract+vision': 'محركان متطابقان' };

export interface FieldIssue { tone: 'warn' | 'bad'; text: string }

export function StudentEditor({
  student, schema, onChange, issues = {}, activeKey, onActivate, onRespeak, listeningKey,
}: {
  student: Student;
  schema: FieldDef[];
  onChange: (s: Student) => void;
  issues?: Record<string, FieldIssue | undefined>;
  activeKey?: string;
  onActivate?: (key: string) => void;
  onRespeak?: (key: string) => void;
  listeningKey?: string | null;
}) {
  const { settings } = useStore();
  const minConf = student.origin === 'voice' ? settings.minConfidence : settings.ocrMinConfidence;
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const [inspect, setInspect] = useState<string | null>(null);
  useEffect(() => {
    if (activeKey) refs.current[activeKey]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeKey]);

  const set = (key: string, value: string) => {
    const prev = student.fields[key];
    const fields = { ...student.fields };
    if (!value && !prev) return;
    // typing replaces the machine value; the evidence crop stays so the user can still compare
    fields[key] = { value, source: 'manual', needsConfirm: false, crop: prev?.crop, raw: prev?.raw, engine: prev?.engine };
    if (prev && prev.value === value) fields[key] = prev;
    onChange({ ...student, fields });
  };
  const accept = (key: string) => {
    const f = student.fields[key];
    if (!f || !f.value) return;
    onChange({ ...student, fields: { ...student.fields, [key]: { ...f, needsConfirm: false, acceptedByUser: true } } });
  };
  const takeAlt = (key: string) => {
    const f = student.fields[key];
    if (!f?.alt) return;
    onChange({ ...student, fields: { ...student.fields, [key]: { ...f, value: f.alt, alt: f.value || f.invalid, invalid: undefined, needsConfirm: false, acceptedByUser: true } } });
  };
  const correct = (key: string) => { setInspect(null); setTimeout(() => { refs.current[key]?.focus(); refs.current[key]?.select(); }, 50); };

  let lastGroup: string | undefined;
  const insp = inspect ? schema.find((f) => f.key === inspect) : undefined;
  const inspV = inspect ? student.fields[inspect] : undefined;

  return (
    <>
      <ol className="flex flex-col gap-2.5" aria-label="الحقول بترتيب الاستمارة">
        {schema.map((f, idx) => {
          const v = student.fields[f.key];
          const typeIssue = v?.source === 'manual' && v.value ? liveIssue(f, v.value) : undefined;
          const issue = issues[f.key] ?? (v?.invalid ? { tone: 'bad' as const, text: `قُرئ «${v.invalid}» لكنه ${'لا يطابق نوع الحقل'} — صحّحه` } : typeIssue ? { tone: 'warn' as const, text: typeIssue } : undefined);
          const Src = v ? SOURCE_ICON[v.source] : null;
          const active = activeKey === f.key;
          const trust = trustOf(v, minConf);
          const conf = v?.confidence !== undefined && v.confidence > 0 ? Math.round(v.confidence * 100) : null;
          const TIcon = trust ? TRUST_ICON[trust] : null;
          const header = f.group && f.group !== lastGroup ? f.group : undefined;
          lastGroup = f.group;
          const t = fieldType(f);
          return (
            <li key={f.key} className="contents">
              {header && <h3 className="mt-3 px-1 text-[0.9rem] font-semibold text-gold-ink">{header}</h3>}
              <div
                className={cx('rounded-[1.125rem] bg-surface p-3 elev-1 transition-[box-shadow,background-color] duration-200 dark:ring-1 dark:ring-white/5',
                  active && 'ring-2 ring-gold! dark:ring-gold!',
                  (issue?.tone === 'bad' || trust === 'unreliable') && 'bg-bad-soft/40',
                  v?.needsConfirm && trust !== 'unreliable' && 'bg-warn-soft/50')}
                data-field={f.key} data-trust={trust ?? undefined}>
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[0.75rem] font-semibold text-ink-3 tnum">{idx + 1}</span>
                  <label htmlFor={`f-${f.key}`} className="min-w-0 flex-1 text-[0.95rem] font-semibold text-ink-2">
                    {f.label}{f.required && <span className="text-gold-ink" aria-label="إلزامي"> *</span>}
                  </label>
                  {Src && (v?.value || v?.invalid) && <Badge><Src className="size-3.5" strokeWidth={1.75} />{SOURCE_LABEL[v.source]}</Badge>}
                  {trust && trust !== 'user' && TIcon && (
                    <Badge tone={TRUST_TONE[trust]} className="tnum"><TIcon className="size-3.5" strokeWidth={1.75} />{TRUST_LABEL[trust]}{conf !== null && ` ${conf}%`}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {v?.crop && (
                    <button type="button" onClick={() => setInspect(f.key)} aria-label={`قارن ${f.label} مع الصورة`}
                      className="press h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-white outline outline-1 -outline-offset-1 outline-black/10">
                      <img src={v.crop} alt="" className="size-full object-contain" />
                    </button>
                  )}
                  <input
                    id={`f-${f.key}`}
                    ref={(el) => { refs.current[f.key] = el; }}
                    value={v?.value ?? ''}
                    onFocus={() => onActivate?.(f.key)}
                    onChange={(e) => set(f.key, e.target.value)}
                    autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next"
                    inputMode={inputModeFor(t)}
                    type={t === 'email' ? 'email' : 'text'}
                    dir={t === 'email' || t === 'phone' || t === 'id' || t === 'code' || t === 'date' || t === 'year' ? 'ltr' : undefined}
                    lang={t === 'email' ? 'en' : 'ar'}
                    list={f.options ? `opts-${f.key}` : undefined}
                    placeholder={issue?.tone === 'bad' ? 'غير واضح — أدخله أو أعد نطقه' : t === 'date' ? 'يوم/شهر/سنة' : 'فارغ'}
                    className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-canvas/60 px-3 text-[1.1rem] text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-ink-3/70 focus:border-gold focus:ring-2 focus:ring-gold/30 [&[dir=ltr]]:text-end"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const next = schema[idx + 1];
                        if (next) refs.current[next.key]?.focus();
                      }
                    }}
                  />
                  {f.options && <datalist id={`opts-${f.key}`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist>}
                  {onRespeak && (
                    <button type="button" aria-label={`نطق ${f.label}`} onClick={() => onRespeak(f.key)}
                      className={cx('press grid size-12 shrink-0 place-items-center rounded-xl', listeningKey === f.key ? 'bg-gold text-[oklch(0.2_0.05_265)]' : 'bg-surface-2 text-ink-2 hover:text-ink')}>
                      <Mic className="size-5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
                {issue && (
                  <p className={cx('mt-1.5 flex items-start gap-1.5 text-[0.88rem] leading-6', issue.tone === 'bad' ? 'text-bad' : 'text-warn')} role="status">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />{issue.text}
                  </p>
                )}
                {v?.needsConfirm && (v.value || v.invalid) && (
                  <div className="mt-2 flex items-center gap-2">
                    <p className="flex-1 text-[0.88rem] text-warn">{trust === 'unreliable' ? 'لا تعتمدها قبل المقارنة بالأصل.' : 'تأكد من القيمة قبل المراجعة.'}</p>
                    <button type="button" onClick={() => correct(f.key)} className="press inline-flex min-h-10 items-center gap-1 rounded-xl bg-surface-2 px-3 text-[0.9rem] font-semibold text-ink-2">
                      <Pencil className="size-4" strokeWidth={1.75} />تصحيح
                    </button>
                    {v.value && (
                      <button type="button" onClick={() => accept(f.key)} className="press inline-flex min-h-10 items-center gap-1 rounded-xl bg-ok-soft px-3 text-[0.9rem] font-semibold text-ok">
                        <Check className="size-4" strokeWidth={2} />قبول
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <Sheet open={!!insp} onClose={() => setInspect(null)} title={insp ? `مقارنة «${insp.label}» مع الصورة` : ''}
        footer={insp && <>
          {inspV?.value && inspV.needsConfirm && <Button variant="gold" className="flex-1" icon={<Check className="size-4" />} onClick={() => { accept(insp.key); setInspect(null); }}>القيمة مطابقة — قبول</Button>}
          {inspV?.alt && !/\s(غير مقروء|فارغ)/.test(' ' + inspV.alt) && <Button className="flex-1" onClick={() => { takeAlt(insp.key); setInspect(null); }}>اعتماد القراءة الأخرى</Button>}
          <Button className="flex-1" icon={<Pencil className="size-4" />} onClick={() => correct(insp.key)}>تصحيح</Button>
        </>}>
        {inspV?.crop && <img src={inspV.crop} alt={`مقطع ${insp?.label} من الصورة`} className="w-full rounded-xl bg-white object-contain outline outline-1 -outline-offset-1 outline-black/10" style={{ imageRendering: 'auto' }} />}
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[0.95rem]">
          <dt className="text-ink-3">القيمة الحالية</dt><dd className="font-semibold">{inspV?.value || '—'}</dd>
          {inspV?.raw !== undefined && inspV.raw !== inspV.value && <><dt className="text-ink-3">كما قرأها المحرك</dt><dd dir="auto">{inspV.raw || '—'}</dd></>}
          {inspV?.alt && <><dt className="text-ink-3">قراءة المحرك الآخر</dt><dd className="font-semibold text-warn">{inspV.alt}</dd></>}
          <dt className="text-ink-3">المحرك</dt><dd>{inspV?.engine ? ENGINE_LABEL[inspV.engine] ?? inspV.engine : SOURCE_LABEL[inspV?.source ?? 'manual']}</dd>
          <dt className="text-ink-3">الثقة</dt><dd className="tnum">{inspV?.confidence ? `${Math.round(inspV.confidence * 100)}% (من المحرك)` : 'المحرك لم يعطِ نسبة ثقة'}{inspV?.agreed ? ' · تطابق محركين' : ''}</dd>
        </dl>
      </Sheet>
    </>
  );
}

export type { FieldValue };
