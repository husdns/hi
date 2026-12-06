import { BadgeCheck, CheckSquare, Copy, Download, ListChecks, Search, Square, Trash2, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../app/store';
import { encodePayload } from '../bridge/payload';
import { exportStudentsXlsx } from '../core/excel';
import type { RecordKind } from '../core/schema';
import { displayName, findDuplicates, kindOf, missingRequired, searchStudents } from '../core/students';
import type { Student } from '../core/types';
import { Badge, Button, Confirm, copyText, cx, downloadBlob, Empty, fmtDate, fmtNum, IconButton, KindSwitch, PageHeader, Surface } from '../ui/kit';

type Filter = 'all' | 'draft' | 'ready' | 'entered' | 'dup';
const FILTERS: [Filter, string][] = [['all', 'الكل'], ['draft', 'مسودات'], ['ready', 'جاهزة'], ['entered', 'أُدخلت'], ['dup', 'تكرار محتمل']];

function StatusBadge({ s, missing }: { s: Student; missing: number }) {
  if (s.entryStatus === 'entered') return <Badge tone="ok">أُدخل في EMIS</Badge>;
  if (s.entryStatus === 'sent') return <Badge tone="gold">قيد التعبئة</Badge>;
  if (s.entryStatus === 'ready') return <Badge tone="gold"><BadgeCheck className="size-3.5" />جاهز</Badge>;
  if (missing) return <Badge tone="warn" className="tnum">ناقص {missing}</Badge>;
  return <Badge>مسودة</Badge>;
}

export default function StudentsPage() {
  const { students: all, schemaFor, removeMany, toast, log, saveMany } = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind: RecordKind = params.get('kind') === 'staff' ? 'staff' : 'student';
  const schema = schemaFor(kind);
  // students and staff are never mixed: every view below works on one kind only
  const students = useMemo(() => all.filter((s) => kindOf(s) === kind), [all, kind]);
  const one = kind === 'staff' ? 'موظف' : 'طالب';
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [askDelete, setAskDelete] = useState(false);

  const dupIds = useMemo(() => new Set(students.filter((s) => findDuplicates(s, students).length > 0).map((s) => s.id)), [students]);
  const list = useMemo(() => {
    let l = searchStudents(students, q);
    if (filter === 'draft') l = l.filter((s) => s.reviewStatus === 'draft');
    if (filter === 'ready') l = l.filter((s) => s.entryStatus === 'ready' || s.entryStatus === 'sent');
    if (filter === 'entered') l = l.filter((s) => s.entryStatus === 'entered');
    if (filter === 'dup') l = l.filter((s) => dupIds.has(s.id));
    return [...l].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [students, q, filter, dupIds]);

  const chosen = sel ? list.filter((s) => sel.has(s.id)) : [];
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const exportXlsx = async (items: Student[]) => {
    downloadBlob(await exportStudentsXlsx(items, schema), `${kind === 'staff' ? 'موظفين' : 'طلاب'}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    log({ action: 'excel.export', count: items.length });
    toast(`صُدّر ${fmtNum(items.length)} ${one}`, 'ok');
  };

  const sendToEmis = async () => {
    const ready = chosen.filter((s) => s.reviewStatus === 'reviewed');
    if (!ready.length) { toast('اختر سجلات تمت مراجعتها فقط', 'warn'); return; }
    if (ready.length < chosen.length) toast(`تم تجاهل ${chosen.length - ready.length} غير مُراجَع`, 'warn');
    if (await copyText(encodePayload(ready, schema))) {
      await saveMany(ready.map((s) => (s.entryStatus === 'ready' ? { ...s, entryStatus: 'sent' as const } : s)));
      log({ action: 'emis.copy', count: ready.length });
      toast(`نُسخ رمز ${ready.length} ${one}. الصقه في جسر EMIS.`, 'ok', { label: 'الاتصال بـ EMIS', run: () => nav('/emis') });
      setSel(null);
    } else toast('تعذّر النسخ للحافظة', 'bad');
  };

  return (
    <div>
      <PageHeader title={kind === 'staff' ? 'قائمة الكادر والموظفين' : 'قائمة الطلاب'} back="/" subtitle={<span className="tnum">{fmtNum(students.length)} {one} على هذا الجهاز</span>}
        actions={students.length > 0 && (sel
          ? <IconButton label="إلغاء التحديد" onClick={() => setSel(null)}><X className="size-5" /></IconButton>
          : <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>تحديد</Button>)} />

      <KindSwitch value={kind} onChange={(k) => { setSel(null); setParams(k === 'staff' ? { kind: 'staff' } : {}, { replace: true }); }} />
      {students.length === 0 ? (
        <Empty icon={<Users className="size-7" />} title={kind === 'staff' ? 'لا يوجد موظفون بعد' : 'لا يوجد طلاب بعد'} body="أضف بالصوت أو الصورة أو الكتابة أو استورد ملف Excel."
          action={<div className="flex gap-2"><Link to={`/voice?kind=${kind}`}><Button variant="gold">إضافة صوتياً</Button></Link><Link to={`/manual?kind=${kind}`}><Button>كتابة</Button></Link></div>} />
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" strokeWidth={1.75} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو اسم الأب أو أي رقم…" aria-label="بحث"
              className="min-h-12 w-full rounded-2xl border border-line bg-surface ps-11 pe-3 outline-none elev-1 focus:border-gold focus:ring-2 focus:ring-gold/30" />
          </div>
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
            {FILTERS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
                className={cx('press min-h-10 shrink-0 rounded-full px-4 text-[0.92rem] font-medium', filter === k ? 'bg-ink text-canvas' : 'bg-surface text-ink-2 elev-1')}>
                {l}{k === 'dup' && dupIds.size > 0 && <span className="ms-1 tnum">({dupIds.size})</span>}
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Link to="/review" className="flex-1"><Button block size="sm" icon={<ListChecks className="size-4.5" />}>مراجعة المسودات</Button></Link>
            <Link to={`/export?kind=${kind}`} className="flex-1"><Button block size="sm" icon={<Download className="size-4.5" />}>تصدير EMIS</Button></Link>
          </div>

          <Surface as="div" className="mt-3 overflow-hidden">
            {list.length === 0 ? <p className="p-6 text-center text-ink-3">لا نتائج</p> : (
              <ul className="divide-y divide-line/70">
                {list.map((s) => {
                  const miss = missingRequired(s, schema).length;
                  const content = (
                    <>
                      {sel && (sel.has(s.id) ? <CheckSquare className="size-5 shrink-0 text-gold-ink" /> : <Square className="size-5 shrink-0 text-ink-3" />)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{displayName(s)}</span>
                        <span className="block truncate text-[0.85rem] text-ink-3">
                          {kind === 'staff' && s.fields.jobTitle?.value ? `${s.fields.jobTitle.value} · ` : s.fields.motherName?.value ? `الأم: ${s.fields.motherName.value} · ` : ''}{fmtDate(s.updatedAt)}
                        </span>
                      </span>
                      {dupIds.has(s.id) && <Badge tone="warn">تكرار؟</Badge>}
                      <StatusBadge s={s} missing={miss} />
                    </>
                  );
                  return (
                    <li key={s.id}>
                      {sel ? (
                        <button className="press flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-start" onClick={() => toggle(s.id)} aria-pressed={sel.has(s.id)}>{content}</button>
                      ) : (
                        <Link to={`/student/${s.id}`} className="press flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">{content}</Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Surface>
        </>
      )}

      {sel && (
        <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-2xl items-center gap-2 rounded-[1.375rem] p-2 glass elev-2">
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set(sel.size === list.length ? [] : list.map((s) => s.id)))}>{sel.size === list.length ? 'إلغاء الكل' : 'الكل'}</Button>
          <span className="flex-1 text-center text-[0.9rem] tnum">{fmtNum(sel.size)} محدد</span>
          <IconButton label="نسخ رمز EMIS للمحدد" disabled={!sel.size} onClick={sendToEmis}><Copy className="size-5" /></IconButton>
          <IconButton label="تصدير المحدد" disabled={!sel.size} onClick={() => exportXlsx(chosen)}><Download className="size-5" /></IconButton>
          <IconButton label="حذف المحدد" disabled={!sel.size} onClick={() => setAskDelete(true)}><Trash2 className="size-5 text-bad" /></IconButton>
        </div>
      )}
      <Confirm open={askDelete} onClose={() => setAskDelete(false)} danger title={`حذف ${fmtNum(chosen.length)} ${one}؟`} confirmLabel="حذف نهائي"
        body="ستُحذف المسودات المحددة من هذا الجهاز ولا يمكن استرجاعها." onConfirm={async () => { await removeMany(chosen.map((s) => s.id)); setSel(null); toast('تم الحذف', 'ok'); }} />
    </div>
  );
}
