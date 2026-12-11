import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, BookOpen, Plus, Calculator, CalendarClock, Check, FileText, Info, ListChecks, Save, User, Wallet } from 'lucide-react';
import { api, type Frequency, type Student, type StudentStatus } from '../lib/api';
import { useMeta } from '../lib/store';
import { FREQ_LABEL, WEEKDAYS, dateLong, nf, time12, weekdayOf } from '../lib/format';
import { generateSchedule } from '../../../worker/src/schedule';
import { localNow } from '../../../worker/src/time';
import { Badge, Button, Card, Field, MoneyInput, PageHeader, Segmented, Skeleton, Toggle, cx, useToast } from '../components/ui';
import ScheduleEditor, { type Row } from '../components/ScheduleEditor';

interface FormState {
  name: string; phone: string; grade_id: string; subject_ids: number[]; total_cost: number; discount: number;
  installments_count: number; first_amount: number; first_due_date: string; pay_weekday: number; due_time: string;
  frequency: Frequency; notes: string; status: StudentStatus; reminders_enabled: boolean;
}

export default function StudentForm() {
  const { id } = useParams();
  const editing = !!id;
  const { settings, subjects, grades, refreshUnread, reload } = useMeta();
  const nav = useNavigate();
  const toast = useToast();
  const today = localNow(settings.timezone).date;
  const cur = settings.currency_symbol;

  const [f, setF] = useState<FormState>({
    name: '', phone: '', grade_id: '', subject_ids: [], total_cost: 0, discount: 0, installments_count: 4, first_amount: 0,
    first_due_date: today, pay_weekday: weekdayOf(today), due_time: settings.default_due_time, frequency: 'weekly', notes: '',
    status: 'active', reminders_enabled: true,
  });
  const [orig, setOrig] = useState<Student | null>(null);
  const [loading, setLoading] = useState(editing);
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [initPay, setInitPay] = useState(0);
  const [initDate, setInitDate] = useState(today);
  const [newSubj, setNewSubj] = useState('');
  const [subjBusy, setSubjBusy] = useState(false);
  const [subjErr, setSubjErr] = useState('');

  useEffect(() => {
    if (!id) return;
    api<{ student: Student }>(`/api/students/${id}`).then(({ student: s }) => {
      setOrig(s);
      setF({ name: s.name, phone: s.phone, grade_id: s.grade_id ? String(s.grade_id) : '', subject_ids: s.subject_ids, total_cost: s.total_cost, discount: s.discount,
        installments_count: s.installments_count, first_amount: s.first_amount, first_due_date: s.first_due_date, pay_weekday: s.pay_weekday,
        due_time: s.due_time, frequency: s.frequency, notes: s.notes, status: s.status, reminders_enabled: !!s.reminders_enabled });
    }).catch((e) => toast(e.message, 'bad')).finally(() => setLoading(false));
  }, [id]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));
  const final = Math.max(0, f.total_cost - f.discount);
  const preview = useMemo(() => generateSchedule({
    finalCost: final, count: f.installments_count || 1, firstAmount: f.first_amount, firstDueDate: f.first_due_date || today,
    weekday: f.pay_weekday, dueTime: f.due_time || '17:00', frequency: f.frequency, rounding: settings.rounding,
  }), [final, f.installments_count, f.first_amount, f.first_due_date, f.pay_weekday, f.due_time, f.frequency, settings.rounding, today]);

  useEffect(() => { if (!custom) setRows(preview.map((p) => ({ amount: p.amount, due_date: p.due_date, due_time: p.due_time, note: '' }))); }, [preview, custom]);

  const planChanged = !!orig && (['installments_count', 'first_amount', 'first_due_date', 'pay_weekday', 'due_time', 'frequency'] as const).some((k) => (orig as any)[k] !== f[k]) || (!!orig && orig.final_cost !== final);
  const priced = subjects.filter((s) => f.subject_ids.includes(s.id));
  const priceSum = priced.reduce((a, s) => a + s.default_price, 0);

  const addSubject = async () => {
    const n = newSubj.trim();
    if (!n) return;
    const existing = subjects.find((x) => x.name.trim() === n);
    if (existing) { if (!f.subject_ids.includes(existing.id)) toggleSubject(existing.id); setNewSubj(''); return; }
    setSubjBusy(true); setSubjErr('');
    try {
      const r = await api<{ id: number }>('/api/subjects', { body: { name: n } });
      await reload();
      setF((p) => ({ ...p, subject_ids: [...p.subject_ids, r.id] }));
      setNewSubj('');
      toast(`تمت إضافة مادة «${n}» وتحديدها`);
    } catch (e: any) { setSubjErr(e.message); } finally { setSubjBusy(false); }
  };
  const toggleSubject = (sid: number) => set('subject_ids', f.subject_ids.includes(sid) ? f.subject_ids.filter((x) => x !== sid) : [...f.subject_ids, sid]);
  const onFirstDate = (d: string) => setF((p) => ({ ...p, first_due_date: d, pay_weekday: p.first_due_date && weekdayOf(p.first_due_date) === p.pay_weekday && d ? weekdayOf(d) : p.pay_weekday }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (f.discount > f.total_cost) return setErr({ msg: 'التخفيض أكبر من التكلفة الكلية', field: 'discount' });
    if (custom && rows.reduce((a, r) => a + r.amount, 0) !== final) return setErr({ msg: 'مجموع الأقساط في الجدول المخصص لا يساوي المبلغ النهائي', field: 'schedule' });
    setBusy(true);
    const body: any = { ...f, grade_id: f.grade_id || null, final_cost: final };
    if (!editing && custom) body.schedule = rows;
    if (!editing && initPay > 0) body.initial_payment = { amount: initPay, paid_on: initDate };
    try {
      if (editing) {
        const r = await api<{ regenerated: boolean }>(`/api/students/${id}`, { method: 'PUT', body });
        toast(r.regenerated ? 'تم الحفظ وإعادة توليد جدول الأقساط' : 'تم حفظ التعديلات');
        nav(`/students/${id}`, { replace: true });
      } else {
        const r = await api<{ id: number }>('/api/students', { body });
        toast('تمت إضافة الطالب بنجاح');
        refreshUnread();
        nav(`/students/${r.id}`, { replace: true });
      }
    } catch (e: any) {
      setErr({ msg: e.message, field: e.field });
      document.querySelector(`[data-field="${e.field}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally { setBusy(false); }
  };
  const fe = (k: string) => (err?.field === k ? err.msg : undefined);

  if (loading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96 rounded-[22px]" /></div>;

  return (
    <form onSubmit={submit} noValidate className="pb-20 lg:pb-0">
      <PageHeader title={editing ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'} sub={editing ? orig?.name : 'أدخل بيانات الطالب والمواد والتكاليف وجدول الأقساط'}
        back={<Link to={editing ? `/students/${id}` : '/students'} className="inline-flex items-center gap-1 text-muted hover:text-gold text-sm font-semibold mb-2"><ArrowRight className="size-4" />رجوع</Link>} />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="space-y-5">
          {/* basic info */}
          <Section icon={<User />} title="البيانات الأساسية" n={1}>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="اسم الطالب الكامل" required error={fe('name')} className="md:col-span-2">
                <input data-field="name" className="field" value={f.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!fe('name')} maxLength={100} placeholder="مثال: أحمد علي حسن" autoFocus={!editing} />
              </Field>
              <Field label="رقم الهاتف" error={fe('phone')}>
                <input data-field="phone" className="field text-left" dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="07XX XXX XXXX" maxLength={30} />
              </Field>
              <Field label="الصف الدراسي" error={fe('grade_id')}>
                <select data-field="grade_id" className="field" value={f.grade_id} onChange={(e) => set('grade_id', e.target.value)}>
                  <option value="">— اختر الصف —</option>
                  {grades.filter((g) => g.active || String(g.id) === f.grade_id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </Field>
            </div>
          </Section>

          {/* subjects */}
          <Section icon={<BookOpen />} title="المواد الدراسية" n={2} sub="اختر مادة واحدة أو أكثر">
            <div data-field="subject_ids" className="flex flex-wrap gap-2.5">
              {subjects.filter((s) => s.active || f.subject_ids.includes(s.id)).map((s) => {
                const on = f.subject_ids.includes(s.id);
                return (
                  <motion.button key={s.id} type="button" whileTap={{ scale: .95 }} onClick={() => toggleSubject(s.id)} aria-pressed={on}
                    className={cx('flex items-center gap-2 h-11 px-4 rounded-2xl border font-semibold transition-all cursor-pointer',
                      on ? 'gold-bg border-transparent shadow-[0_8px_20px_-10px_rgba(201,155,60,.9)]' : 'bg-surface-2 border-line text-ink-2 hover:border-gold')}>
                    <span className={cx('size-5 rounded-md grid place-items-center border', on ? 'bg-white/40 border-transparent' : 'border-line-strong')}>{on && <Check className="size-3.5" />}</span>
                    {s.name}
                    {s.default_price > 0 && <span className={cx('text-xs num', on ? 'opacity-75' : 'text-muted')}>{nf(s.default_price)}</span>}
                  </motion.button>
                );
              })}
            </div>
            {fe('subject_ids') && <p className="text-bad text-sm mt-2">{fe('subject_ids')}</p>}
            <div className="flex gap-2 mt-4">
              <input className="field" value={newSubj} maxLength={60} placeholder="مادة غير موجودة؟ اكتب اسمها هنا…"
                onChange={(e) => { setNewSubj(e.target.value); setSubjErr(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSubject(); } }} />
              <Button type="button" variant="outline" loading={subjBusy} disabled={!newSubj.trim()} icon={<Plus className="size-4.5" />} onClick={addSubject} className="shrink-0">إضافة</Button>
            </div>
            {subjErr && <p className="text-bad text-sm mt-1.5">{subjErr}</p>}
            <p className="text-muted text-[13px] mt-3">{subjects.length === 0 ? 'لا توجد مواد بعد — اكتب اسم المادة بالأسفل واضغط إضافة' : f.subject_ids.length ? `تم اختيار ${f.subject_ids.length} ${f.subject_ids.length === 1 ? 'مادة' : 'مواد'}` : 'لم يتم اختيار أي مادة'} · يمكنك إدارة المواد من صفحة «المواد الدراسية»</p>
          </Section>

          {/* finance */}
          <Section icon={<Calculator />} title="التكاليف والتخفيض" n={3}>
            <div className="grid md:grid-cols-3 gap-4">
              <Field label="التكلفة الكلية للمواد" required error={fe('total_cost')}
                hint={priceSum > 0 && priceSum !== f.total_cost ? <button type="button" className="text-gold font-semibold" onClick={() => set('total_cost', priceSum)}>استخدام مجموع أسعار المواد ({nf(priceSum)})</button> : undefined}>
                <MoneyInput data-field="total_cost" value={f.total_cost} onChange={(v) => set('total_cost', v)} suffix={cur} invalid={!!fe('total_cost')} />
              </Field>
              <Field label="مقدار التخفيض" error={fe('discount')}>
                <MoneyInput data-field="discount" value={f.discount} onChange={(v) => set('discount', v)} suffix={cur} invalid={!!fe('discount') || f.discount > f.total_cost} />
              </Field>
              <Field label="التكلفة النهائية بعد التخفيض" hint="تُحسب تلقائياً">
                <div className="field bg-surface-3/60 font-bold text-left flex items-center justify-between" dir="ltr">
                  <span className="text-muted text-sm font-medium">{cur}</span><span className="gold-text text-lg num">{nf(final)}</span>
                </div>
              </Field>
            </div>
            {f.discount > 0 && f.total_cost > 0 && <p className="mt-3 text-[13px] text-ok font-semibold">نسبة التخفيض: {((f.discount / f.total_cost) * 100).toFixed(1)}%</p>}
          </Section>

          {/* installments */}
          <Section icon={<CalendarClock />} title="الأقساط ومواعيد التسديد" n={4}>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="عدد الأقساط" required error={fe('installments_count')}>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="soft" className="!w-11 !px-0 text-xl" onClick={() => set('installments_count', Math.max(1, f.installments_count - 1))} aria-label="إنقاص">−</Button>
                  <input data-field="installments_count" className="field text-center font-bold" inputMode="numeric" value={f.installments_count || ''}
                    onChange={(e) => set('installments_count', Math.min(200, Number(e.target.value.replace(/\D/g, '')) || 0))} />
                  <Button type="button" variant="soft" className="!w-11 !px-0 text-xl" onClick={() => set('installments_count', Math.min(200, f.installments_count + 1))} aria-label="زيادة">+</Button>
                </div>
              </Field>
              <Field label="تكلفة القسط الأول" error={fe('first_amount')} hint={f.first_amount ? `باقي الأقساط تُقسَّم تلقائياً على ${Math.max(0, f.installments_count - 1)} أقساط` : 'اتركه فارغاً لتقسيم المبلغ بالتساوي'}>
                <MoneyInput data-field="first_amount" value={f.first_amount} onChange={(v) => set('first_amount', v)} suffix={cur} invalid={!!fe('first_amount') || f.first_amount > final} />
              </Field>
              <Field label="تاريخ استحقاق الدفعة الأولى" required error={fe('first_due_date')} hint={f.first_due_date && dateLong(f.first_due_date)}>
                <input data-field="first_due_date" type="date" className="field" value={f.first_due_date} onChange={(e) => onFirstDate(e.target.value)} />
              </Field>
              <Field label="الوقت المحدد للتسديد" required error={fe('due_time')} hint={`بتوقيت ${settings.timezone === 'Asia/Baghdad' ? 'بغداد' : settings.timezone} · ${time12(f.due_time)}`}>
                <input data-field="due_time" type="time" className="field" value={f.due_time} onChange={(e) => set('due_time', e.target.value)} />
              </Field>
              <Field label="تكرار الأقساط" className="md:col-span-2">
                <Segmented value={f.frequency} onChange={(v) => set('frequency', v)} options={(Object.keys(FREQ_LABEL) as Frequency[]).map((k) => ({ value: k, label: FREQ_LABEL[k] }))} />
              </Field>
              {f.frequency !== 'monthly' && (
                <Field label="يوم تسديد الأقساط الأسبوعي" className="md:col-span-2" hint="الأقساط التالية للدفعة الأولى تكون في هذا اليوم">
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {WEEKDAYS.map((w, i) => (
                      <button key={i} type="button" onClick={() => set('pay_weekday', i)}
                        className={cx('h-11 rounded-xl text-sm font-semibold border transition cursor-pointer', f.pay_weekday === i ? 'gold-bg border-transparent' : 'bg-surface-2 border-line text-ink-2 hover:border-gold')}>{w}</button>
                    ))}
                  </div>
                </Field>
              )}
            </div>

            <div className="mt-6 pt-5 border-t border-line" data-field="schedule">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <p className="font-bold flex items-center gap-2"><ListChecks className="size-5 text-gold" />جدول الأقساط {custom ? '(مخصص)' : '(تلقائي)'}</p>
                {!editing && <Toggle checked={custom} onChange={setCustom} label={<span className="text-sm">تعديل الجدول يدوياً</span>} />}
              </div>
              {editing && planChanged && (
                <p className="mb-3 rounded-2xl bg-warn-bg text-warn px-4 py-3 text-[13.5px] flex gap-2"><Info className="size-4.5 shrink-0 mt-0.5" />
                  تغيّرت إعدادات الأقساط: سيُعاد توليد الجدول عند الحفظ. الدفعات المسجلة تبقى محفوظة وتُوزَّع تلقائياً على الجدول الجديد.</p>
              )}
              {custom ? <ScheduleEditor rows={rows} onChange={setRows} total={final} cur={cur} /> : (
                <div className="rounded-2xl border border-line overflow-hidden">
                  {preview.map((p, i) => (
                    <div key={i} className={cx('flex items-center gap-3 px-4 py-2.5 text-[14px]', i % 2 ? 'bg-surface-2' : 'bg-surface')}>
                      <span className="size-7 rounded-lg bg-surface-3 grid place-items-center text-xs font-bold text-gold">{p.seq}</span>
                      <span className="grow">{dateLong(p.due_date)} <span className="text-muted">· {time12(p.due_time)}</span></span>
                      <span className="font-bold num">{nf(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              {fe('schedule') && <p className="text-bad text-sm mt-2">{fe('schedule')}</p>}
            </div>
          </Section>

          {!editing && (
            <Section icon={<Wallet />} title="دفعة مقدمة عند التسجيل" n={5} sub="اختياري: إذا استلمت مبلغاً من الطالب الآن">
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="المبلغ المستلم"><MoneyInput value={initPay} onChange={setInitPay} suffix={cur} invalid={initPay > final} /></Field>
                <Field label="تاريخ الاستلام"><input type="date" className="field" value={initDate} max={today} onChange={(e) => setInitDate(e.target.value)} /></Field>
              </div>
            </Section>
          )}

          <Section icon={<FileText />} title="ملاحظات وحالة الطالب" n={editing ? 5 : 6}>
            <Field label="ملاحظات إضافية">
              <textarea className="field min-h-24 resize-y" value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} placeholder="أي تفاصيل تخص الطالب أو الاتفاق المالي…" />
            </Field>
            <div className="grid md:grid-cols-2 gap-4 mt-4">
              <Field label="حالة الطالب">
                <Segmented value={f.status} onChange={(v) => set('status', v)} options={[{ value: 'active', label: 'نشط' }, { value: 'stopped', label: 'متوقف' }, { value: 'completed', label: 'مكتمل' }]} />
              </Field>
              <div className="pt-5"><Toggle checked={f.reminders_enabled} onChange={(v) => set('reminders_enabled', v)} label="تذكيرات الأقساط" sub="إرسال إشعارات مواعيد التسديد لهذا الطالب" /></div>
            </div>
            {f.status === 'completed' && <p className="text-[13px] text-muted mt-2">ملاحظة: تُحدَّد حالة "مكتمل" تلقائياً عند تسديد كامل المبلغ.</p>}
          </Section>
        </div>

        {/* summary */}
        <div className="lg:sticky lg:top-6 space-y-4">
          <Card className="p-5 md:p-6 relative overflow-hidden">
            <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(400px 200px at 100% 0%, color-mix(in oklab, var(--gold) 14%, transparent), transparent 70%)' }} />
            <p className="relative font-display font-bold text-lg mb-4">ملخص الاتفاق المالي</p>
            <dl className="relative space-y-3 text-[14.5px]">
              <Row2 k="التكلفة الكلية" v={`${nf(f.total_cost)} ${cur}`} />
              <Row2 k="التخفيض" v={`− ${nf(f.discount)} ${cur}`} cls="text-ok" />
              <div className="border-t border-dashed border-line-strong pt-3"><Row2 k="المبلغ النهائي" v={`${nf(final)} ${cur}`} cls="gold-text text-xl font-bold" /></div>
              <Row2 k="عدد الأقساط" v={String(custom ? rows.length : preview.length)} />
              <Row2 k="القسط الأول" v={`${nf((custom ? rows[0]?.amount : preview[0]?.amount) ?? 0)} ${cur}`} />
              <Row2 k="أول دفعة" v={f.first_due_date ? dateLong(f.first_due_date) : '—'} />
              {f.frequency !== 'monthly' && <Row2 k="يوم التسديد" v={`كل ${WEEKDAYS[f.pay_weekday]} ${f.frequency === 'biweekly' ? '(أسبوعين)' : ''}`} />}
              <Row2 k="الوقت" v={time12(f.due_time)} />
              {!editing && initPay > 0 && <Row2 k="دفعة مقدمة" v={`${nf(initPay)} ${cur}`} cls="text-ok" />}
            </dl>
            {f.subject_ids.length > 0 && <div className="relative flex flex-wrap gap-1.5 mt-4">{subjects.filter((s) => f.subject_ids.includes(s.id)).map((s) => <Badge key={s.id} tone="gold">{s.name}</Badge>)}</div>}
          </Card>
          {err && !err.field && <p className="rounded-2xl bg-bad-bg text-bad px-4 py-3 text-sm font-medium">{err.msg}</p>}
          {err?.field && <p className="rounded-2xl bg-bad-bg text-bad px-4 py-3 text-sm font-medium">{err.msg}</p>}
          <div className="hidden lg:flex gap-2">
            <Button type="submit" variant="gold" size="lg" loading={busy} icon={<Save className="size-5" />} className="grow">{editing ? 'حفظ التعديلات' : 'حفظ الطالب'}</Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => nav(-1)}>إلغاء</Button>
          </div>
        </div>
      </div>

      {/* mobile sticky save */}
      <div className="lg:hidden fixed bottom-[calc(68px+env(safe-area-inset-bottom))] inset-x-0 z-30 p-3 glass border-t border-line">
        <Button type="submit" variant="gold" size="lg" loading={busy} icon={<Save className="size-5" />} className="w-full">{editing ? 'حفظ التعديلات' : `حفظ الطالب · ${nf(final)} ${cur}`}</Button>
      </div>
    </form>
  );
}

function Section({ icon, title, sub, n, children }: { icon: React.ReactNode; title: string; sub?: string; n: number; children: React.ReactNode }) {
  return (
    <Card className="p-5 md:p-7">
      <div className="flex items-center gap-3 mb-5">
        <span className="relative size-11 rounded-2xl bg-surface-3 grid place-items-center text-gold [&>svg]:size-5">{icon}
          <span className="absolute -top-1.5 -left-1.5 size-5 rounded-full gold-bg text-[11px] font-bold grid place-items-center">{n}</span></span>
        <div><h2 className="font-bold text-[18px]">{title}</h2>{sub && <p className="text-muted text-[13px]">{sub}</p>}</div>
      </div>
      {children}
    </Card>
  );
}
function Row2({ k, v, cls }: { k: string; v: string; cls?: string }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-muted">{k}</dt><dd className={cx('font-semibold text-left', cls)}>{v}</dd></div>;
}
