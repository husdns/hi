import { useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { useMeta } from '../lib/store';
import { Button, Card, Field, MoneyInput, PageHeader, SectionTitle, useToast } from '../components/ui';
import { Catalog } from './Settings';

/** Admin page for managing subjects: type a name, add it, then tick it on any student. */
export default function Subjects() {
  const { reload, settings, subjects } = useMeta();
  const toast = useToast();
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setErr('اكتب اسم المادة');
    setBusy(true); setErr('');
    try {
      await api('/api/subjects', { body: { name: n, default_price: price } });
      await reload();
      toast(`تمت إضافة مادة «${n}»`);
      setName(''); setPrice(0);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="المواد الدراسية" sub={`${subjects.length} مادة · أضف المواد التي تدرّسها، ثم حددها لكل طالب بعلامة ✓ عند إضافته`} />
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-5 items-start">
        <Card className="p-5 md:p-6 gold-ring">
          <SectionTitle icon={<Plus className="size-5" />} title="إضافة مادة جديدة" sub="اكتب اسم المادة كما تريد أن يظهر" />
          <form onSubmit={add} className="space-y-4">
            <Field label="اسم المادة" required error={err || undefined}>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="مثال: الأحياء، الكيمياء، الإسلامية…" autoFocus aria-invalid={!!err} />
            </Field>
            <Field label="السعر الافتراضي (اختياري)" hint="يساعد في حساب التكلفة الكلية تلقائياً عند اختيار المادة">
              <MoneyInput value={price} onChange={setPrice} suffix={settings.currency_symbol} />
            </Field>
            <Button type="submit" variant="gold" size="lg" loading={busy} icon={<Plus className="size-5" />} className="w-full">إضافة المادة</Button>
          </form>
        </Card>
        <div>
          <Catalog kind="subjects" />
          <p className="text-muted text-[13px] mt-3 flex items-center gap-1.5"><BookOpen className="size-4 text-gold" />يمكنك تعديل أي مادة أو إخفاؤها أو حذفها (الحذف متاح فقط إذا لم تكن مرتبطة بطلاب).</p>
        </div>
      </div>
    </div>
  );
}
