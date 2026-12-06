import { AlertTriangle, CheckSquare, Download, FileSpreadsheet, Loader2, Square, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../app/store';
import { delKv, getKv, putKv } from '../core/db';
import { autoMap, buildRows, checkExport, exportCsv, exportXlsx, exportZip, generatedProfile, GENERATED_LABEL, readTemplate, type ExportProfile, type TemplateSheet } from '../core/exportProfiles';
import type { DateFormat } from '../core/fieldTypes';
import { KIND_LABEL, type RecordKind } from '../core/schema';
import { displayName, kindOf } from '../core/students';
import { Badge, Button, Confirm, cx, downloadBlob, fmtNum, KindSwitch, PageHeader, Section, Sheet, Surface } from '../ui/kit';

const PROFILES_KEY = 'exportProfiles';
const tplKey = (id: string) => `exportTemplate:${id}`;
type Pick = 'reviewed' | 'all' | 'manual';
type Format = 'xlsx' | 'csv' | 'zip';
const DATE_FORMATS: DateFormat[] = ['yyyy-mm-dd', 'dd/mm/yyyy', 'yyyy/mm/dd', 'mm/dd/yyyy'];

export default function ExportPage() {
  const { students, schemaFor, settings, updateSettings, toast, log } = useStore();
  const [params, setParams] = useSearchParams();
  const kind: RecordKind = params.get('kind') === 'staff' ? 'staff' : 'student';
  const schema = schemaFor(kind);
  const records = useMemo(() => students.filter((s) => kindOf(s) === kind), [students, kind]);
  const [profiles, setProfiles] = useState<ExportProfile[]>([]);
  const [profileId, setProfileId] = useState<string>(`generated-${kind}`);
  const [pick, setPick] = useState<Pick>('reviewed');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [format, setFormat] = useState<Format>('xlsx');
  const [perFile, setPerFile] = useState(1);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ profile: ExportProfile; data: ArrayBuffer; sheets: TemplateSheet[] } | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { getKv<ExportProfile[]>(PROFILES_KEY).then((p) => setProfiles(p ?? [])); }, []);
  // remember the last profile used for each kind (students / staff)
  useEffect(() => { setProfileId(`generated-${kind}`); setChosen(new Set()); getKv<string>(`exportLast:${kind}`).then((id) => id && setProfileId(id)); }, [kind]);
  const choose = (id: string) => { setProfileId(id); void putKv(`exportLast:${kind}`, id); };

  const generated = useMemo(() => generatedProfile(kind, schema, settings.exportDateFormat), [kind, schema, settings.exportDateFormat]);
  const mine = profiles.filter((p) => p.kind === kind);
  const profile = mine.find((p) => p.id === profileId) ?? generated;

  const selected = useMemo(() => {
    if (pick === 'reviewed') return records.filter((r) => r.reviewStatus === 'reviewed');
    if (pick === 'all') return records;
    return records.filter((r) => chosen.has(r.id));
  }, [pick, records, chosen]);
  const issues = useMemo(() => checkExport(selected, schema, profile), [selected, schema, profile]);
  const blocking = issues.some((i) => i.level === 'bad');
  const preview = useMemo(() => buildRows(selected.slice(0, 15), schema, profile), [selected, schema, profile]);

  const saveProfiles = async (next: ExportProfile[]) => { setProfiles(next); await putKv(PROFILES_KEY, next); };
  const updateProfile = async (patch: Partial<ExportProfile>) => {
    if (profile.source === 'generated') return;
    await saveProfiles(profiles.map((p) => (p.id === profile.id ? { ...p, ...patch } : p)));
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) { toast('ارفع ملف .xlsx (احفظ القالب بهذه الصيغة من Excel)', 'warn'); return; }
    setBusy(true);
    try {
      const data = await f.arrayBuffer();
      const sheets = await readTemplate(data);
      if (!sheets.length) { toast('لم أجد صف عناوين أعمدة في الملف', 'bad'); return; }
      const s = sheets[0];
      setDraft({ data, sheets, profile: { id: crypto.randomUUID(), name: f.name.replace(/\.xlsx$/i, ''), kind, source: 'uploaded', fileName: f.name, sheetName: s.name, headerRow: s.headerRow, columns: autoMap(s.headers, schema), dateFormat: settings.exportDateFormat, dateAs: 'text', createdAt: Date.now() } });
    } catch { toast('تعذّرت قراءة الملف', 'bad'); } finally { setBusy(false); }
  };

  const saveDraft = async () => {
    if (!draft) return;
    await putKv(tplKey(draft.profile.id), draft.data);
    await saveProfiles([...profiles, draft.profile]);
    choose(draft.profile.id);
    setDraft(null);
    toast('حُفظ ملف التصدير وربط الأعمدة', 'ok');
  };

  const remove = async () => {
    await delKv(tplKey(profile.id));
    await saveProfiles(profiles.filter((p) => p.id !== profile.id));
    setProfileId(`generated-${kind}`);
  };

  const run = async () => {
    if (!selected.length || blocking) return;
    setBusy(true);
    try {
      const tpl = profile.source === 'uploaded' ? await getKv<ArrayBuffer>(tplKey(profile.id)) : undefined;
      if (profile.source === 'uploaded' && !tpl) { toast('ملف القالب غير موجود على الجهاز — ارفعه من جديد', 'bad'); return; }
      const base = `${kind === 'staff' ? 'موظفين' : 'طلاب'}-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'xlsx') downloadBlob(await exportXlsx(selected, schema, profile, tpl), `${base}.xlsx`);
      else if (format === 'csv') downloadBlob(exportCsv(selected, schema, profile), `${base}.csv`);
      else downloadBlob(await exportZip(selected, schema, profile, { perFile, template: tpl, baseName: base }), `${base}.zip`);
      log({ action: 'export.profile', count: selected.length, detail: format });
      toast(`صُدّر ${fmtNum(selected.length)} ${KIND_LABEL[kind].one}`, 'ok');
    } catch (e) {
      toast((e as Error).message === 'NO_SHEET' ? 'الورقة غير موجودة في القالب' : 'تعذّر التصدير', 'bad');
    } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="تصدير لـ EMIS" back="/students" subtitle="معاينة قبل التصدير. الطلاب والموظفون في ملفات منفصلة دائماً." />
      <KindSwitch value={kind} onChange={(k) => setParams(k === 'staff' ? { kind: 'staff' } : {}, { replace: true })} />

      <Section title="1. ملف التصدير (ربط الأعمدة)">
        <Surface className="p-4">
          <label className="block text-[0.9rem] font-semibold text-ink-2" htmlFor="profile">القالب</label>
          <select id="profile" value={profile.id} onChange={(e) => choose(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-line bg-surface px-3">
            <option value={generated.id}>{generated.name}</option>
            {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {profile.source === 'generated' ? (
            <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-warn-soft px-3 py-2 text-[0.9rem] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {GENERATED_LABEL}: أعمدته من حقول هذا التطبيق وليس من EMIS. لاستيراد مضمون ارفع قالب الاستيراد الذي يعطيك إياه نظام EMIS.</p>
          ) : (
            <p className="mt-2 text-[0.9rem] text-ink-3">مبني على الملف الذي رفعته «{profile.fileName}» — ورقة «{profile.sheetName}»، صف العناوين {profile.headerRow}. التطبيق لا يستطيع التحقق من أنه رسمي؛ تأكد من مصدره.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button icon={busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} disabled={busy} onClick={() => file.current?.click()}>رفع قالب EMIS (xlsx)</Button>
            {profile.source === 'uploaded' && <Button variant="ghost" icon={<Trash2 className="size-4 text-bad" />} onClick={() => setAskDelete(true)}>حذف القالب</Button>}
            <input ref={file} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden data-testid="template-file" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {profile.source === 'uploaded' && (
            <details className="mt-3">
              <summary className="cursor-pointer font-medium text-ink-2">ربط الأعمدة ({profile.columns.filter((c) => c.fieldKey).length}/{profile.columns.length})</summary>
              <MappingEditor columns={profile.columns} schema={schema} onChange={(columns) => updateProfile({ columns })} />
            </details>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-[0.9rem] text-ink-2">صيغة التاريخ
              <select value={profile.source === 'generated' ? settings.exportDateFormat : profile.dateFormat} dir="ltr"
                onChange={(e) => (profile.source === 'generated' ? updateSettings({ exportDateFormat: e.target.value as DateFormat }) : updateProfile({ dateFormat: e.target.value as DateFormat }))}
                className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-2">
                {DATE_FORMATS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="text-[0.9rem] text-ink-2">التاريخ في Excel
              <select value={profile.dateAs} disabled={profile.source === 'generated'} onChange={(e) => updateProfile({ dateAs: e.target.value as 'text' | 'date' })} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-2">
                <option value="text">نص كما هو</option>
                <option value="date">تاريخ Excel</option>
              </select>
            </label>
          </div>
        </Surface>
      </Section>

      <Section title="2. السجلات">
        <Surface className="p-2">
          {([['reviewed', `المُراجَعة فقط (${fmtNum(records.filter((r) => r.reviewStatus === 'reviewed').length)})`], ['all', `الكل (${fmtNum(records.length)}) — يشمل غير المراجَع`], ['manual', 'اختيار يدوي (سجل واحد أو مجموعة)']] as const).map(([k, l]) => (
            <label key={k} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2">
              <input type="radio" name="pick" checked={pick === k} onChange={() => setPick(k)} className="size-5 accent-[var(--gold)]" />{l}
            </label>
          ))}
          {pick === 'manual' && (
            <ul className="mt-1 max-h-72 overflow-y-auto border-t border-line/60">
              {records.map((r) => (
                <li key={r.id}>
                  <button className="press flex min-h-12 w-full items-center gap-3 px-2 text-start" aria-pressed={chosen.has(r.id)}
                    onClick={() => setChosen((c) => { const n = new Set(c); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })}>
                    {chosen.has(r.id) ? <CheckSquare className="size-5 text-gold-ink" /> : <Square className="size-5 text-ink-3" />}
                    <span className="flex-1 truncate">{displayName(r)}</span>
                    {r.reviewStatus !== 'reviewed' && <Badge tone="warn">مسودة</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </Section>

      <Section title="3. الصيغة">
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="صيغة الملف">
          {([['xlsx', 'Excel XLSX'], ['csv', 'CSV UTF-8'], ['zip', 'ZIP ملفات Excel']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={format === k} onClick={() => setFormat(k)} className={cx('press min-h-11 rounded-xl text-[0.9rem] font-semibold', format === k ? 'bg-surface text-ink elev-1' : 'text-ink-3')}>{l}</button>
          ))}
        </div>
        {format === 'zip' && (
          <label className="mt-2 flex items-center gap-2 px-1 text-[0.92rem]">عدد السجلات في كل ملف
            <input type="number" min={1} max={1000} value={perFile} onChange={(e) => setPerFile(Math.max(1, Number(e.target.value) || 1))} className="min-h-11 w-24 rounded-xl border border-line bg-surface px-2 text-center tnum" />
          </label>
        )}
        {format === 'csv' && <p className="mt-2 px-1 text-[0.85rem] text-ink-3">CSV بترميز UTF-8 مع BOM. الأصفار في البداية محفوظة في الملف، لكن Excel قد يحذفها عند فتحه مباشرة — استورده كنص أو استخدم XLSX.</p>}
      </Section>

      <Section title={`4. معاينة (${fmtNum(selected.length)} سجل)`}>
        {issues.length > 0 && (
          <ul className="mb-2 space-y-1">
            {issues.filter((i) => !i.recordId).map((i) => <li key={i.text} className={cx('flex items-start gap-1.5 rounded-xl px-3 py-2 text-[0.9rem]', i.level === 'bad' ? 'bg-bad-soft text-bad' : 'bg-warn-soft text-warn')}><AlertTriangle className="mt-0.5 size-4 shrink-0" />{i.text}</li>)}
            {issues.some((i) => i.recordId) && <li className="rounded-xl bg-warn-soft px-3 py-2 text-[0.9rem] text-warn">{issues.filter((i) => i.recordId).length} سجل فيه قيم مقروءة آلياً لم تُؤكَّد بعد.</li>}
          </ul>
        )}
        <Surface as="div" className="overflow-x-auto">
          {selected.length === 0 ? <p className="p-6 text-center text-ink-3">لا توجد سجلات مختارة</p> : (
            <table className="w-full text-[0.85rem]" data-testid="export-preview">
              <thead className="bg-surface-2"><tr>{profile.columns.map((c) => <th key={c.col} className={cx('px-2 py-1.5 text-start font-semibold whitespace-nowrap', !c.fieldKey && 'text-ink-3')}>{c.header}</th>)}</tr></thead>
              <tbody>{preview.map((row, i) => <tr key={i} className="border-t border-line/60">{row.map((v, j) => <td key={j} className="px-2 py-1.5 whitespace-nowrap" dir="auto">{v}</td>)}</tr>)}</tbody>
            </table>
          )}
        </Surface>
        {selected.length > preview.length && <p className="mt-1 px-1 text-[0.85rem] text-ink-3">تُعرض أول {preview.length} سجلات فقط.</p>}
      </Section>

      <Button variant="gold" size="lg" block className="mt-5" disabled={!selected.length || blocking || busy} onClick={run}
        icon={busy ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />}>تنزيل {format.toUpperCase()}</Button>
      <p className="mt-2 px-1 text-[0.85rem] text-ink-3">الملف يُنشأ على جهازك ولا يُرفع لأي خادم. الحفظ داخل EMIS يبقى بيدك.</p>

      <Sheet open={!!draft} onClose={() => setDraft(null)} title="ربط أعمدة القالب"
        footer={<>
          <Button variant="gold" className="flex-1" icon={<FileSpreadsheet className="size-4" />} onClick={saveDraft}>حفظ القالب والربط</Button>
          <Button variant="ghost" className="flex-1" onClick={() => setDraft(null)}>إلغاء</Button>
        </>}>
        {draft && (
          <>
            {draft.sheets.length > 1 && (
              <label className="mb-2 block text-[0.9rem]">الورقة
                <select value={draft.profile.sheetName} onChange={(e) => { const s = draft.sheets.find((x) => x.name === e.target.value)!; setDraft({ ...draft, profile: { ...draft.profile, sheetName: s.name, headerRow: s.headerRow, columns: autoMap(s.headers, schema) } }); }} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-2">
                  {draft.sheets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label className="block text-[0.9rem]">اسم ملف التصدير
              <input value={draft.profile.name} onChange={(e) => setDraft({ ...draft, profile: { ...draft.profile, name: e.target.value } })} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-canvas/60 px-3" />
            </label>
            <p className="mt-2 text-[0.88rem] text-ink-3">صف العناوين {draft.profile.headerRow}. الربط التلقائي بالأسماء؛ راجعه وعدّل ما يلزم. العمود بلا حقل يبقى فارغاً.</p>
            <MappingEditor columns={draft.profile.columns} schema={schema} onChange={(columns) => setDraft({ ...draft, profile: { ...draft.profile, columns } })} />
          </>
        )}
      </Sheet>
      <Confirm open={askDelete} onClose={() => setAskDelete(false)} danger title="حذف القالب؟" confirmLabel="حذف" body="يُحذف القالب والربط من هذا الجهاز فقط." onConfirm={remove} />
    </div>
  );

}

function MappingEditor({ columns, schema, onChange }: { columns: ExportProfile['columns']; schema: { key: string; label: string }[]; onChange: (c: ExportProfile['columns']) => void }) {
  return (
    <ul className="mt-2 divide-y divide-line/60">
      {columns.map((c, i) => (
        <li key={c.col} className="flex min-h-12 items-center gap-2 py-1">
          <span className={cx('min-w-0 flex-1 truncate text-[0.92rem]', !c.fieldKey && 'text-ink-3')}>{c.header}</span>
          <select aria-label={`حقل العمود ${c.header}`} value={c.fieldKey ?? ''} onChange={(e) => onChange(columns.map((x, j) => (j === i ? { ...x, fieldKey: e.target.value || null } : x)))}
            className={cx('min-h-11 w-40 rounded-xl border bg-surface px-2 text-[0.9rem]', c.fieldKey ? 'border-line' : 'border-warn')}>
            <option value="">— يبقى فارغاً —</option>
            {schema.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </li>
      ))}
    </ul>
  );
}
