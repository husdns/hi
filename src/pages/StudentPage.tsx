import { Mic, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../app/store';
import { emptyStudent, displayName, kindOf } from '../core/students';
import type { Student } from '../core/types';
import { EditorFooter } from '../ui/EditorFooter';
import { Badge, Button, Empty, fmtDate, KindSwitch, PageHeader } from '../ui/kit';
import { StudentEditor } from '../ui/StudentEditor';

const ENTRY = { not_ready: 'غير جاهز', ready: 'جاهز للإدخال', sent: 'قيد التعبئة في EMIS', entered: 'أُدخل في EMIS' } as const;

export default function StudentPage() {
  const { id } = useParams();
  const { students, schemaFor } = useStore();
  const [params] = useSearchParams();
  const existing = id ? students.find((s) => s.id === id) : undefined;
  const [student, setStudent] = useState<Student>(() => existing ?? emptyStudent('manual', params.get('kind') === 'staff' ? 'staff' : 'student'));
  const kind = kindOf(student);
  const schema = schemaFor(kind);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (existing && !dirty) setStudent(existing); }, [existing, dirty]);

  if (id && !existing) return <Empty icon={<Mic />} title="الطالب غير موجود" body="ربما حُذف من هذا الجهاز." action={<Link to="/students" className="text-gold-ink underline">قائمة الطلاب</Link>} />;

  return (
    <div>
      <PageHeader back={id ? '/students' : '/'} title={id ? displayName(student) : kind === 'staff' ? 'إدخال موظف يدوياً' : 'إدخال طالب يدوياً'}
        subtitle={id ? <>أُنشئ {fmtDate(student.createdAt)} · <Badge tone={student.entryStatus === 'entered' ? 'ok' : student.entryStatus === 'ready' ? 'gold' : 'neutral'}>{ENTRY[student.entryStatus]}</Badge></> : 'الحقول بترتيب الاستمارة. المعلَّمة * إلزامية، والباقي اختياري.'}
        actions={id ? <Link to={`/voice/${student.id}`} className="press grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2" aria-label="تعديل بالصوت"><Mic className="size-5" strokeWidth={1.75} /></Link> : undefined} />
      {!id && !dirty && <KindSwitch value={kind} onChange={(k) => setStudent(emptyStudent('manual', k))} />}
      <StudentEditor student={student} schema={schema} onChange={(s) => { setStudent(s); setDirty(true); }} />
      <EditorFooter student={student} dirty={dirty} onSaved={(s) => { setStudent(s); setDirty(false); }} />
      {!id && students.some((s) => s.id === student.id) && (
        <Button variant="ghost" block className="mt-2" icon={<UserPlus className="size-5" strokeWidth={1.75} />} onClick={() => { setStudent(emptyStudent('manual', kind)); setDirty(false); window.scrollTo({ top: 0 }); }}>{kind === 'staff' ? 'موظف آخر' : 'طالب آخر'}</Button>
      )}
    </div>
  );
}
