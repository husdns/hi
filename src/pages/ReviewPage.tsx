import { BadgeCheck, ChevronLeft, ChevronRight, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../app/store';
import { canMarkReviewed, markReviewed } from '../core/students';
import type { Student } from '../core/types';
import { Badge, Button, Empty, fmtNum, PageHeader } from '../ui/kit';
import { StudentEditor } from '../ui/StudentEditor';

/** Walks through every draft one by one: correct, then confirm. */
export default function ReviewPage() {
  const { students, schemaFor, settings, saveStudent, toast, log, duplicatesOf } = useStore();
  const queue = useMemo(() => students.filter((s) => s.reviewStatus === 'draft').map((s) => s.id), [students.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [edits, setEdits] = useState<Record<string, Student>>({});
  const id = queue[i];
  const base = students.find((s) => s.id === id);
  const s = id ? edits[id] ?? base : undefined;

  if (!queue.length) return (
    <div><PageHeader title="مراجعة المسودات" />
      <Empty icon={<ListChecks className="size-7" />} title="لا توجد مسودات للمراجعة" body="كل الطلاب تمت مراجعتهم." action={<Link to="/emis"><Button variant="gold">الانتقال لتعبئة EMIS</Button></Link>} /></div>
  );
  if (!s) return (
    <div><PageHeader title="مراجعة المسودات" />
      <Empty icon={<BadgeCheck className="size-7" />} title="انتهت المراجعة" body={`راجعت ${fmtNum(queue.length)} طالب.`} action={<Link to="/students"><Button variant="gold">قائمة الطلاب</Button></Link>} /></div>
  );

  const schema = schemaFor(s.kind);
  const ok = canMarkReviewed(s, schema);
  const dups = duplicatesOf(s);
  const next = () => setI((x) => x + 1);

  return (
    <div>
      <PageHeader title="مراجعة المسودات" subtitle={<span className="tnum">{s.kind === 'staff' ? 'موظف' : 'طالب'} · السجل {fmtNum(i + 1)} من {fmtNum(queue.length)}</span>} />
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${((i + 1) / queue.length) * 100}%` }} /></div>
      {dups.length > 0 && <p className="mb-3 rounded-2xl bg-warn-soft px-4 py-3 text-[0.95rem] text-warn">{dups[0].kind === 'exact' ? 'مطابق لسجل آخر موجود — قد يكون مكرراً.' : 'مشابه جداً لسجل آخر — تحقق من التكرار.'}</p>}
      <StudentEditor student={s} schema={schema} onChange={(x) => setEdits((e) => ({ ...e, [x.id]: x }))} />
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 mt-4 flex gap-2 rounded-[1.375rem] p-2 glass elev-2">
        <Button variant="ghost" aria-label="السابق" disabled={i === 0} onClick={() => setI((x) => x - 1)} className="px-3!"><ChevronRight className="size-5" /></Button>
        <Button variant="gold" className="flex-1" disabled={!ok} icon={<BadgeCheck className="size-5" />}
          onClick={async () => {
            await saveStudent(markReviewed(s, schema, { dropCrops: settings.dropCropsOnReview }), { keepReview: true, quiet: true });
            log({ action: 'student.review', studentId: s.id });
            next();
          }}>تأكيد والتالي</Button>
        <Button variant="outline" onClick={async () => { if (edits[s.id]) { await saveStudent(s); toast('حُفظ التعديل كمسودة', 'ok'); } next(); }}>تخطٍّ <ChevronLeft className="size-4" /></Button>
      </div>
      {!ok && <p className="mt-2 px-1 text-[0.9rem] text-ink-3"><Badge tone="warn">ناقص</Badge> أكمل الحقول الإلزامية وأكّد القيم غير المؤكدة لتفعيل التأكيد.</p>}
    </div>
  );
}
