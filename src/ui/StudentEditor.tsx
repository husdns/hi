import { AlertTriangle, Check, FileSpreadsheet, Keyboard, Mic, ScanText } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { FieldDef } from '../core/schema';
import type { FieldSource, Student } from '../core/types';
import { Badge, cx } from './kit';

const SOURCE_ICON: Record<FieldSource, typeof Mic> = { voice: Mic, ocr: ScanText, manual: Keyboard, excel: FileSpreadsheet };
const SOURCE_LABEL: Record<FieldSource, string> = { voice: 'صوت', ocr: 'صورة', manual: 'يدوي', excel: 'Excel' };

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
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  useEffect(() => {
    if (activeKey) refs.current[activeKey]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeKey]);

  const set = (key: string, value: string) => {
    const prev = student.fields[key];
    const fields = { ...student.fields };
    if (!value && !prev) return;
    fields[key] = { value, source: 'manual', confidence: undefined, needsConfirm: false };
    if (prev && prev.value === value) fields[key] = prev;
    onChange({ ...student, fields });
  };
  const confirm = (key: string) => {
    const f = student.fields[key];
    if (!f) return;
    onChange({ ...student, fields: { ...student.fields, [key]: { ...f, needsConfirm: false } } });
  };

  return (
    <ol className="flex flex-col gap-2.5" aria-label="حقول الطالب بترتيب EMIS">
      {schema.map((f, idx) => {
        const v = student.fields[f.key];
        const issue = issues[f.key];
        const Src = v ? SOURCE_ICON[v.source] : null;
        const active = activeKey === f.key;
        const conf = v?.confidence !== undefined && v.confidence > 0 ? Math.round(v.confidence * 100) : null;
        return (
          <li key={f.key}
            className={cx('rounded-[1.125rem] bg-surface p-3 elev-1 transition-[box-shadow,background-color] duration-200 dark:ring-1 dark:ring-white/5',
              active && 'ring-2 ring-gold! dark:ring-gold!',
              (issue?.tone === 'bad') && 'bg-bad-soft/40',
              v?.needsConfirm && 'bg-warn-soft/50')}
            data-field={f.key}>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[0.75rem] font-semibold text-ink-3 tnum">{idx + 1}</span>
              <label htmlFor={`f-${f.key}`} className="flex-1 text-[0.95rem] font-semibold text-ink-2">
                {f.label}{f.required && <span className="text-gold-ink" aria-label="إلزامي"> *</span>}
              </label>
              {Src && v?.value && <Badge><Src className="size-3.5" strokeWidth={1.75} />{SOURCE_LABEL[v.source]}</Badge>}
              {conf !== null && v?.value && <Badge tone={conf >= 80 ? 'ok' : conf >= 60 ? 'gold' : 'warn'} className="tnum">ثقة {conf}%</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <input
                id={`f-${f.key}`}
                ref={(el) => { refs.current[f.key] = el; }}
                value={v?.value ?? ''}
                onFocus={() => onActivate?.(f.key)}
                onChange={(e) => set(f.key, e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                inputMode="text"
                lang="ar"
                placeholder={issue?.tone === 'bad' ? 'غير واضح — أدخله أو أعد نطقه' : 'فارغ'}
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-canvas/60 px-3 text-[1.1rem] text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-ink-3/70 focus:border-gold focus:ring-2 focus:ring-gold/30"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const next = schema[idx + 1];
                    if (next) refs.current[next.key]?.focus();
                  }
                }}
              />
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
            {v?.needsConfirm && v.value && (
              <div className="mt-2 flex items-center gap-2">
                <p className="flex-1 text-[0.88rem] text-warn">تأكد من هذه القيمة قبل المراجعة.</p>
                <button type="button" onClick={() => confirm(f.key)} className="press inline-flex min-h-10 items-center gap-1 rounded-xl bg-ok-soft px-3 text-[0.9rem] font-semibold text-ok">
                  <Check className="size-4" strokeWidth={2} />صحيح
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
