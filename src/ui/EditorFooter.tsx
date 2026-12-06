import { BadgeCheck, Copy, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../app/store';
import { displayName, markReviewed, missingRequired, unconfirmed } from '../core/students';
import type { Student } from '../core/types';
import { Badge, Button, Confirm, Surface } from './kit';

/** Save / review / delete actions + duplicate warning, shared by every entry method. */
export function EditorFooter({ student, onSaved, onDeleted, dirty }: { student: Student; onSaved?: (s: Student) => void; onDeleted?: () => void; dirty?: boolean }) {
  const { schemaFor, settings, saveStudent, removeStudent, students, duplicatesOf, toast, log } = useStore();
  const schema = schemaFor(student.kind);
  const nav = useNavigate();
  const [askDelete, setAskDelete] = useState(false);
  const missing = missingRequired(student, schema);
  const unsure = unconfirmed(student, schema);
  const dups = duplicatesOf(student);
  const saved = students.some((s) => s.id === student.id);
  const hasData = Object.values(student.fields).some((f) => f.value.trim());

  const save = async () => {
    try {
      const s = await saveStudent(student);
      toast('حُفظت المسودة على هذا الجهاز', 'ok');
      onSaved?.(s);
    } catch (e) {
      toast((e as Error).message === 'LOCKED' ? 'التطبيق مقفل' : 'تعذّر الحفظ', 'bad');
    }
  };
  const review = async () => {
    try {
      const s = await saveStudent(markReviewed(student, schema, { dropCrops: settings.dropCropsOnReview }), { keepReview: true, quiet: true });
      log({ action: 'student.review', studentId: s.id });
      toast('تمت المراجعة — السجل جاهز للإدخال في EMIS', 'ok', { label: 'تعبئة EMIS', run: () => nav(`/emis/fill/${s.id}`) });
      onSaved?.(s);
    } catch {
      toast('أكمل الحقول الإلزامية أولاً', 'warn');
    }
  };

  return (
    <div className="mt-5 flex flex-col gap-3">
      {dups.length > 0 && (
        <Surface className="p-4">
          <p className="font-semibold text-warn">{dups[0].kind === 'exact' ? 'هذا السجل موجود مسبقاً' : 'يوجد سجل مشابه جداً — احتمال تكرار'}</p>
          <ul className="mt-1 text-[0.95rem] text-ink-2">
            {dups.slice(0, 3).map((d) => {
              const o = students.find((x) => x.id === d.otherId);
              return o ? <li key={d.otherId}><button className="underline underline-offset-4" onClick={() => nav(`/student/${o.id}`)}>{displayName(o)}</button> <span className="tnum text-ink-3">({Math.round(d.score * 100)}%)</span></li> : null;
            })}
          </ul>
        </Surface>
      )}
      {(missing.length > 0 || unsure.length > 0) && hasData && (
        <p className="px-1 text-[0.92rem] text-ink-3">
          {missing.length > 0 && <>ناقص للمراجعة: {missing.map((f) => f.label).join('، ')}. </>}
          {unsure.length > 0 && <>بحاجة لتأكيد: {unsure.map((f) => f.label).join('، ')}.</>}
        </p>
      )}
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-[1.375rem] p-2 glass elev-2">
        <Button variant="outline" icon={<Save className="size-5" strokeWidth={1.75} />} onClick={save} disabled={!hasData} className="flex-1">
          {saved && !dirty ? 'محفوظة' : 'حفظ المسودة'}
        </Button>
        <Button variant="gold" icon={<BadgeCheck className="size-5" strokeWidth={1.75} />} onClick={review} disabled={missing.length > 0 || unsure.length > 0} className="flex-1">
          تأكيد المراجعة
        </Button>
        {saved && (
          <Button variant="ghost" aria-label="حذف المسودة" onClick={() => setAskDelete(true)} className="px-3!"><Trash2 className="size-5 text-bad" strokeWidth={1.75} /></Button>
        )}
      </div>
      {student.reviewStatus === 'reviewed' && (
        <div className="flex items-center gap-2 px-1">
          <Badge tone="ok"><BadgeCheck className="size-3.5" />تمت المراجعة</Badge>
          <Button size="sm" variant="ghost" icon={<Copy className="size-4" />} onClick={() => nav(`/emis/fill/${student.id}`)}>تعبئة في EMIS</Button>
        </div>
      )}
      <Confirm open={askDelete} onClose={() => setAskDelete(false)} danger title="حذف المسودة؟" confirmLabel="حذف نهائي"
        body={<>سيُحذف «{displayName(student)}» من هذا الجهاز. لا يمكن التراجع.</>}
        onConfirm={async () => { await removeStudent(student.id); toast('حُذفت المسودة', 'ok'); onDeleted ? onDeleted() : nav('/students'); }} />
    </div>
  );
}
