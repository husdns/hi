import { AlertTriangle, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../app/store';
import { exportStudentsXlsx, importStudentsXlsx, type ImportResult } from '../core/excel';
import type { RecordKind } from '../core/schema';
import { displayName, findDuplicates, kindOf } from '../core/students';
import { Badge, Button, downloadBlob, fmtNum, KindSwitch, PageHeader, Surface, Toggle } from '../ui/kit';

export default function ImportPage() {
  const { schemaFor, students: all, saveMany, toast, log } = useStore();
  const [kind, setKind] = useState<RecordKind>('student');
  const schema = schemaFor(kind);
  const students = useMemo(() => all.filter((s) => kindOf(s) === kind), [all, kind]);
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [skipDup, setSkipDup] = useState(true);

  const read = async (file?: File) => {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) { toast('الصيغة المدعومة هي .xlsx — احفظ الملف بهذه الصيغة من Excel أولاً', 'warn'); return; }
    setBusy(true); setFileName(file.name);
    try {
      setRes(await importStudentsXlsx(await file.arrayBuffer(), schema, kind));
    } catch (e) {
      const m = (e as Error).message;
      toast(m === 'NO_HEADER' ? 'لم أجد صف عناوين يحوي أسماء الحقول (مثل: الاسم، اسم الأب). استخدم القالب.' : 'تعذّرت قراءة الملف', 'bad');
      setRes(null);
    } finally { setBusy(false); }
  };

  const dupMap = useMemo(() => {
    const m = new Map<string, boolean>();
    if (!res) return m;
    const pool = [...students];
    for (const r of res.rows) {
      const d = findDuplicates(r.student, pool);
      m.set(r.student.id, d.some((x) => x.kind === 'exact'));
      pool.push(r.student);
    }
    return m;
  }, [res, students]);

  const toImport = res ? res.rows.filter((r) => !(skipDup && dupMap.get(r.student.id))) : [];
  const withProblems = res ? res.rows.filter((r) => r.problems.length).length : 0;

  const doImport = async () => {
    await saveMany(toImport.map((r) => r.student));
    log({ action: 'excel.import', count: toImport.length });
    toast(`استُورد ${fmtNum(toImport.length)} سجل كمسودات. راجعها قبل الإدخال.`, 'ok');
    nav('/review');
  };

  const template = async () => {
    downloadBlob(await exportStudentsXlsx([], schema, { template: true, kind }), kind === 'staff' ? 'قالب-موظفين.xlsx' : 'قالب-طلاب.xlsx');
  };

  return (
    <div>
      <PageHeader title="استيراد Excel" subtitle="كل السجلات المستوردة تدخل كمسودات ولا تُجهَّز لـ EMIS قبل مراجعتك." />
      <KindSwitch value={kind} onChange={(k) => { setKind(k); setRes(null); }} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button variant="gold" size="lg" icon={busy ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" strokeWidth={1.75} />} disabled={busy} onClick={() => input.current?.click()}>اختيار ملف Excel</Button>
        <Button variant="outline" size="lg" icon={<Download className="size-5" strokeWidth={1.75} />} onClick={template}>تنزيل القالب</Button>
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden data-testid="xlsx-file" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <p className="mt-2 px-1 text-[0.88rem] text-ink-3">الصف الأول يجب أن يحتوي عناوين الأعمدة بأسماء الحقول ({schema.slice(0, 4).map((f) => f.label).join('، ')}…). الترتيب غير مهم.</p>

      {res && (
        <>
          <Surface className="mt-4 p-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="size-5 text-gold-ink" strokeWidth={1.75} />
              <b className="min-w-0 flex-1 truncate">{fileName}</b>
              <Badge className="tnum">{fmtNum(res.rows.length)} صف</Badge>
            </div>
            <p className="mt-2 text-[0.93rem] text-ink-2">الأعمدة المعروفة: {res.mapped.map((m) => m.field.label).join('، ')}</p>
            {res.unmappedHeaders.length > 0 && <p className="mt-1 text-[0.9rem] text-warn">أعمدة تم تجاهلها: {res.unmappedHeaders.join('، ')}</p>}
            {withProblems > 0 && <p className="mt-1 flex items-center gap-1.5 text-[0.9rem] text-warn"><AlertTriangle className="size-4" />{fmtNum(withProblems)} صف فيه حقول ناقصة أو غير صالحة — ستُستورد كمسودات تحتاج تصحيحاً.</p>}
            <Toggle checked={skipDup} onChange={setSkipDup} label="تخطّي المكرر تماماً" hint={`${fmtNum([...dupMap.values()].filter(Boolean).length)} صف مطابق لسجل موجود أو لصف سابق`} />
          </Surface>

          <div className="mt-3 overflow-x-auto rounded-[1.375rem] bg-surface elev-1">
            <table className="w-full min-w-[640px] text-[0.92rem]">
              <thead className="bg-surface-2 text-ink-2">
                <tr>
                  <th className="px-3 py-2 text-start font-semibold">صف</th>
                  {schema.map((f) => <th key={f.key} className="px-3 py-2 text-start font-semibold whitespace-nowrap">{f.label}</th>)}
                  <th className="px-3 py-2 text-start font-semibold">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {res.rows.slice(0, 200).map((r) => (
                  <tr key={r.student.id} className={dupMap.get(r.student.id) ? 'opacity-50' : ''}>
                    <td className="px-3 py-2 tnum text-ink-3">{r.rowNumber}</td>
                    {schema.map((f) => <td key={f.key} className={`px-3 py-2 whitespace-nowrap ${r.student.fields[f.key]?.needsConfirm ? 'text-warn' : ''}`}>{r.student.fields[f.key]?.value ?? ''}</td>)}
                    <td className="px-3 py-2 text-[0.85rem] whitespace-nowrap">
                      {dupMap.get(r.student.id) && <Badge tone="warn">مكرر</Badge>} {r.problems.length > 0 && <span className="text-warn">{r.problems.join('، ')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {res.rows.length > 200 && <p className="mt-1 px-1 text-[0.85rem] text-ink-3">يُعرض أول 200 صف فقط؛ سيُستورد الكل.</p>}
          <Button variant="gold" size="lg" block className="mt-4" disabled={!toImport.length} onClick={doImport}>استيراد {fmtNum(toImport.length)} سجل كمسودات</Button>
          {toImport[0] && <p className="mt-2 text-center text-[0.85rem] text-ink-3">أول سجل: {displayName(toImport[0].student)}</p>}
        </>
      )}
    </div>
  );
}
