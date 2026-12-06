import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, PartyPopper } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../app/store';
import { orderedFields } from '../bridge/payload';
import { displayName } from '../core/students';
import { Badge, Button, Confirm, copyText, cx, Empty, PageHeader, Surface } from '../ui/kit';

/** Copy each field in EMIS order, one tap per field — works everywhere, no setup. */
export default function SequentialFillPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { students, schemaFor, settings, saveStudent, toast, log } = useStore();
  const s = students.find((x) => x.id === id);
  const schema = schemaFor(s?.kind);
  const [i, setI] = useState(0);
  const [copied, setCopied] = useState<Set<string>>(new Set());
  const [askDone, setAskDone] = useState(false);

  if (!s) return <Empty icon={<Copy />} title="الطالب غير موجود" />;
  if (s.reviewStatus !== 'reviewed') return (
    <div><PageHeader title="نسخ متتابع" back="/emis" />
      <Empty icon={<Copy />} title="يجب مراجعة الطالب أولاً" body="لا يُجهَّز للإدخال طالب لم تتم مراجعته." action={<Button variant="gold" onClick={() => nav(`/student/${s.id}`)}>فتح الطالب</Button>} /></div>
  );

  const fields = orderedFields(s, schema);
  const allFields = [...schema].sort((a, b) => a.order - b.order);
  const cur = fields[i];

  const copy = async (idx: number) => {
    const f = fields[idx];
    if (!f) return;
    if (await copyText(f.value)) {
      setCopied((c) => new Set(c).add(f.key));
      navigator.vibrate?.(15);
      toast(`نُسخ «${f.label}» — الصقه في EMIS`, 'ok');
      if (idx === i && i < fields.length - 1) setI(i + 1);
    } else toast('تعذّر النسخ', 'bad');
  };

  return (
    <div>
      <PageHeader title="تعبئة متتابعة" back="/emis" subtitle={displayName(s)}
        actions={settings.emisUrl ? <a href={settings.emisUrl} target="_blank" rel="noopener noreferrer" aria-label="فتح EMIS" className="press grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"><ExternalLink className="size-5" /></a> : undefined} />
      <p className="mb-3 px-1 text-[0.93rem] text-ink-3">افتح EMIS بجانب المساعد (تقسيم الشاشة في Android) أو بدّل بينهما: انسخ الحقل ← الصقه في EMIS ← ارجع للحقل التالي.</p>

      {cur && (
        <Surface className="p-5 text-center">
          <p className="text-[0.95rem] text-ink-3 tnum">الحقل {i + 1} من {fields.length}</p>
          <p className="mt-1 font-semibold text-ink-2">{cur.label}</p>
          <p className="mt-1 font-display text-[2rem] font-bold text-ink">{cur.value}</p>
          <Button variant="gold" size="lg" block className="mt-4" icon={copied.has(cur.key) ? <Check className="size-5" /> : <Copy className="size-5" />} onClick={() => copy(i)}>
            {copied.has(cur.key) ? 'نُسخ — انسخ مرة أخرى' : 'نسخ'}
          </Button>
          <div className="mt-2 flex gap-2">
            <Button variant="ghost" className="flex-1" disabled={i === 0} onClick={() => setI(i - 1)} icon={<ChevronRight className="size-4" />}>السابق</Button>
            <Button variant="ghost" className="flex-1" disabled={i >= fields.length - 1} onClick={() => setI(i + 1)}>التالي <ChevronLeft className="size-4" /></Button>
          </div>
        </Surface>
      )}

      <h2 className="mt-6 mb-2 px-1 font-semibold text-ink-2">ترتيب الحقول في EMIS</h2>
      <Surface as="div" className="overflow-hidden">
        <ol className="divide-y divide-line/60">
          {allFields.map((f) => {
            const idx = fields.findIndex((x) => x.key === f.key);
            const v = s.fields[f.key]?.value;
            return (
              <li key={f.key}>
                <button disabled={idx < 0} onClick={() => { setI(idx); void copy(idx); }} className={cx('press flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start disabled:opacity-60', idx === i && 'bg-gold-soft/60')}>
                  <span className="w-6 text-center text-[0.85rem] text-ink-3 tnum">{f.order}</span>
                  <span className="w-28 shrink-0 text-[0.9rem] text-ink-3">{f.label}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{v || '—'}</span>
                  {copied.has(f.key) ? <Badge tone="ok"><Check className="size-3.5" /></Badge> : v ? <Copy className="size-4.5 text-ink-3" /> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </Surface>

      <Button variant={s.entryStatus === 'entered' ? 'outline' : 'gold'} block size="lg" className="mt-5" disabled={s.entryStatus === 'entered'} icon={<PartyPopper className="size-5" />} onClick={() => setAskDone(true)}>
        {s.entryStatus === 'entered' ? 'مُعلَّم كمُدخل في EMIS' : 'ضغطتُ حفظ في EMIS'}
      </Button>
      <Confirm open={askDone} onClose={() => setAskDone(false)} title="هل حُفظ الطالب في EMIS؟" confirmLabel="نعم، حُفظ"
        body="علّم الطالب كمُدخل فقط إذا ضغطت زر الحفظ في EMIS بنفسك وظهرت رسالة النجاح."
        onConfirm={async () => { await saveStudent({ ...s, entryStatus: 'entered' }, { keepReview: true, quiet: true }); log({ action: 'student.entered', studentId: s.id }); toast('عُلّم كمُدخل في EMIS', 'ok'); nav('/emis'); }} />
    </div>
  );
}
