import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Archive, ArchiveRestore, ArrowRight, Bell, BookOpen, CalendarCheck2, CalendarClock, MessageCircle, Pencil, Phone, PlayCircle,
  PauseCircle, Printer, ReceiptText, Trash2, Wallet, ListOrdered, StickyNote, GraduationCap, BellOff,
} from 'lucide-react';
import { api, type Installment, type Notification, type Payment, type Student } from '../lib/api';
import { useLoad, useMeta } from '../lib/store';
import { FREQ_LABEL, METHOD_LABEL, WEEKDAYS, ago, dateLong, dateShort, instState, money, nf, relDay, time12, waNumber, INST_LABEL } from '../lib/format';
import { Badge, Button, Card, Empty, Field, IconButton, Modal, PageHeader, Progress, Segmented, Skeleton, cx, useConfirm, useToast } from '../components/ui';
import { InstBadge, StudentStatusBadge } from '../components/StatusBadge';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import ScheduleEditor, { type Row } from '../components/ScheduleEditor';
import { Avatar } from './Dashboard';
import { NotifIcon } from './Notifications';

interface Detail { student: Student; installments: Installment[]; payments: Payment[]; notifications: Notification[]; today: string }

export default function StudentDetail() {
  const { id } = useParams();
  const { settings, subjects } = useMeta();
  const { data, loading, reload } = useLoad(() => api<Detail>(`/api/students/${id}`), [id]);
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'inst' | 'pay' | 'notif' | 'info'>('inst');
  const [payTarget, setPayTarget] = useState<PaymentTarget | null>(null);
  const [schedOpen, setSchedOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const cur = settings.currency_symbol;

  const next = useMemo(() => data?.installments.find((i) => !i.is_paid), [data]);
  if (loading && !data) return <div className="space-y-4"><Skeleton className="h-40 rounded-[22px]" /><Skeleton className="h-28 rounded-[22px]" /><Skeleton className="h-96 rounded-[22px]" /></div>;
  if (!data) return <Card><Empty icon={<GraduationCap className="size-7" />} title="الطالب غير موجود" action={<Button onClick={() => nav('/students')}>العودة للطلاب</Button>} /></Card>;

  const { student: s, installments, payments, notifications, today } = data;
  const subjNames = subjects.filter((x) => s.subject_ids.includes(x.id)).map((x) => x.name);
  const overdue = installments.filter((i) => !i.is_paid && i.due_date < today);
  const pct = s.final_cost ? (s.paid_total / s.final_cost) * 100 : 100;
  const archived = !!s.archived_at;

  const action = async (a: 'stop' | 'activate' | 'archive' | 'unarchive') => {
    const msgs = {
      stop: { title: 'إيقاف الطالب؟', body: 'لن تُرسل تذكيرات أقساط لهذا الطالب أثناء الإيقاف، وتبقى بياناته ودفعاته محفوظة.', confirmText: 'إيقاف' },
      activate: { title: 'إعادة تفعيل الطالب؟', body: 'ستعود تذكيرات الأقساط للعمل لهذا الطالب.', confirmText: 'تفعيل' },
      archive: { title: 'أرشفة الطالب؟', body: 'سيُنقل الطالب إلى الأرشيف مع الاحتفاظ بكل الدفعات والسجلات، ويمكن استعادته في أي وقت.', confirmText: 'أرشفة' },
      unarchive: { title: 'استعادة الطالب من الأرشيف؟', body: 'سيعود الطالب إلى قائمة الطلاب الحاليين.', confirmText: 'استعادة' },
    }[a];
    if (!(await confirm(msgs))) return;
    try { await api(`/api/students/${s.id}/status`, { body: { action: a } }); toast('تم التحديث'); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  };
  const delPayment = async (p: Payment) => {
    if (!(await confirm({ title: 'حذف هذه الدفعة؟', danger: true, confirmText: 'حذف الدفعة', body: <>سيتم حذف دفعة بقيمة <b className="num">{nf(p.amount)}</b> {cur} بتاريخ {dateShort(p.paid_on)}، وإعادة احتساب الأقساط والمبلغ المتبقي.</> }))) return;
    try { await api(`/api/payments/${p.id}`, { method: 'DELETE' }); toast('تم حذف الدفعة'); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  };
  const payFor = (i?: Installment) => setPayTarget({
    studentId: s.id, studentName: s.name, remaining: s.remaining,
    suggested: i ? i.amount - i.paid_amount : next ? next.amount - next.paid_amount : s.remaining,
    hint: i ? `القسط رقم ${i.seq} — المتبقي منه ${nf(i.amount - i.paid_amount)} ${cur}` : undefined,
  });
  const waText = next ? encodeURIComponent(`مرحباً، نود تذكيركم بموعد تسديد القسط رقم ${next.seq} للطالب ${s.name}.\nالمبلغ المطلوب: ${money(next.amount - next.paid_amount, settings)}\nالموعد: ${dateLong(next.due_date)} الساعة ${time12(next.due_time)}\nشكراً لكم.`) : '';

  return (
    <div>
      <PageHeader title={s.name}
        sub={<span className="flex flex-wrap items-center gap-2"><StudentStatusBadge status={s.status} archived={archived} />{s.grade_name && <Badge tone="muted" icon={<GraduationCap className="size-3.5" />}>{s.grade_name}</Badge>}
          {!s.reminders_enabled && <Badge tone="warn" icon={<BellOff className="size-3.5" />}>التذكيرات متوقفة</Badge>}<span className="text-[13px]">أضيف {ago(s.created_at)}</span></span>}
        back={<Link to={archived ? '/students?archived=1' : '/students'} className="inline-flex items-center gap-1 text-muted hover:text-gold text-sm font-semibold mb-2"><ArrowRight className="size-4" />الطلاب</Link>}
        actions={<>
          {s.remaining > 0 && !archived && <Button variant="gold" icon={<Wallet className="size-5" />} onClick={() => payFor()}>تسجيل دفعة</Button>}
          <Button variant="outline" icon={<Pencil className="size-4.5" />} onClick={() => nav(`/students/${s.id}/edit`)}>تعديل</Button>
          <Button variant="soft" icon={<Printer className="size-4.5" />} onClick={() => window.print()} className="hidden sm:inline-flex">كشف حساب</Button>
        </>} />

      {/* top grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
        <Card className="p-5 md:p-6 lg:col-span-2 relative overflow-hidden">
          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(500px 220px at 100% 0%, color-mix(in oklab, var(--gold) 12%, transparent), transparent 70%)' }} />
          <div className="relative flex flex-wrap items-center gap-5">
            <div className="relative">
              <svg viewBox="0 0 100 100" className="size-28 -rotate-90"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--surface-3)" strokeWidth="9" />
                <motion.circle cx="50" cy="50" r="42" fill="none" stroke={pct >= 100 ? 'var(--ok)' : 'var(--gold)'} strokeWidth="9" strokeLinecap="round" strokeDasharray={264} initial={{ strokeDashoffset: 264 }} animate={{ strokeDashoffset: 264 * (1 - Math.min(1, pct / 100)) }} transition={{ duration: 1.1 }} /></svg>
              <div className="absolute inset-0 grid place-items-center text-center"><div><p className="font-display font-bold text-2xl num">{Math.round(pct)}%</p><p className="text-[11px] text-muted">مسدَّد</p></div></div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 grow">
              <Money label="التكلفة الكلية" v={s.total_cost} cur={cur} />
              <Money label="التخفيض" v={s.discount} cur={cur} cls="text-ok" />
              <Money label="المبلغ النهائي" v={s.final_cost} cur={cur} cls="gold-text" big />
              <Money label="المدفوع" v={s.paid_total} cur={cur} cls="text-ok" big />
              <Money label="المتبقي" v={s.remaining} cur={cur} cls={s.remaining ? 'text-bad' : 'text-ok'} big />
              <Money label="عدد الأقساط" raw={`${installments.filter((i) => i.is_paid).length} / ${installments.length}`} />
            </div>
          </div>
        </Card>
        <Card className={cx('p-5 md:p-6', overdue.length ? 'border-[color-mix(in_oklab,var(--bad)_40%,var(--line))]' : '')}>
          <p className="text-muted font-semibold text-sm flex items-center gap-2"><CalendarClock className="size-4.5 text-gold" />موعد الدفع القادم</p>
          {next ? (<>
            <p className="font-display text-2xl font-bold mt-2"><span className="num">{nf(next.amount - next.paid_amount)}</span> <span className="text-sm text-muted font-sans">{cur}</span></p>
            <p className="mt-1 text-ink-2">القسط رقم {next.seq} · {dateLong(next.due_date)}</p>
            <p className={cx('text-sm font-semibold mt-1', next.due_date < today ? 'text-bad' : next.due_date === today ? 'text-warn' : 'text-muted')}>{relDay(next.due_date, today)} الساعة {time12(next.due_time)}</p>
            {overdue.length > 0 && <p className="mt-3 rounded-xl bg-bad-bg text-bad px-3 py-2 text-[13px] font-semibold">متأخر {overdue.length} قسط بقيمة <span className="num">{nf(overdue.reduce((a, i) => a + i.amount - i.paid_amount, 0))}</span> {cur}</p>}
          </>) : <p className="mt-3 text-ok font-bold text-lg">✓ تم تسديد جميع الأقساط</p>}
          <div className="flex gap-2 mt-4">
            {s.phone && <a href={`tel:${s.phone.replace(/\s/g, '')}`} className="grow"><Button variant="soft" className="w-full" icon={<Phone className="size-4.5" />}>اتصال</Button></a>}
            {s.phone && next && <a href={`https://wa.me/${waNumber(s.phone)}?text=${waText}`} target="_blank" rel="noreferrer" className="grow"><Button variant="soft" className="w-full" icon={<MessageCircle className="size-4.5" />}>تذكير واتساب</Button></a>}
          </div>
        </Card>
      </div>

      {/* action bar */}
      <div className="flex flex-wrap gap-2 mb-5">
        {!archived && <Button size="sm" variant="outline" icon={<ListOrdered className="size-4" />} onClick={() => setSchedOpen(true)}>تعديل الأقساط</Button>}
        {!archived && s.status !== 'stopped' && <Button size="sm" variant="soft" icon={<PauseCircle className="size-4" />} onClick={() => action('stop')}>إيقاف الطالب</Button>}
        {!archived && s.status === 'stopped' && <Button size="sm" variant="soft" icon={<PlayCircle className="size-4" />} onClick={() => action('activate')}>تفعيل الطالب</Button>}
        {archived ? <Button size="sm" variant="soft" icon={<ArchiveRestore className="size-4" />} onClick={() => action('unarchive')}>استعادة من الأرشيف</Button>
          : <Button size="sm" variant="soft" icon={<Archive className="size-4" />} onClick={() => action('archive')}>أرشفة</Button>}
        <Button size="sm" variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDelOpen(true)}>حذف الطالب</Button>
        <Button size="sm" variant="soft" icon={<Printer className="size-4" />} onClick={() => window.print()} className="sm:hidden">طباعة كشف حساب</Button>
      </div>

      <Segmented className="mb-4 w-full md:w-auto" value={tab} onChange={setTab} options={[
        { value: 'inst', label: 'الأقساط', count: installments.length }, { value: 'pay', label: 'سجل الدفعات', count: payments.length },
        { value: 'notif', label: 'الإشعارات', count: notifications.length }, { value: 'info', label: 'المعلومات' },
      ]} />

      <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .25 }}>
        {tab === 'inst' && (
          <Card className="p-3 md:p-5">
            <ol className="relative">
              {installments.map((i, k) => {
                const st = instState(i, today);
                const dot = { paid: 'bg-ok', partial: 'gold-bg', today: 'bg-warn', overdue: 'bg-bad', upcoming: 'bg-surface-3 border border-line-strong' }[st];
                return (
                  <li key={i.id} className="relative flex gap-3 md:gap-4 pb-4 last:pb-0">
                    {k < installments.length - 1 && <span className="absolute right-[19px] top-10 bottom-0 w-px bg-line-strong" />}
                    <span className={cx('relative z-[1] size-10 rounded-2xl grid place-items-center font-bold text-sm shrink-0', dot, st === 'upcoming' ? 'text-muted' : 'text-white')}>{i.seq}</span>
                    <div className={cx('grow rounded-2xl border p-3.5 md:p-4 flex flex-wrap items-center gap-x-4 gap-y-2', st === 'overdue' ? 'border-[color-mix(in_oklab,var(--bad)_35%,var(--line))] bg-bad-bg/30' : st === 'today' ? 'border-[color-mix(in_oklab,var(--warn)_40%,var(--line))] bg-warn-bg/30' : 'border-line bg-surface-2')}>
                      <div className="grow min-w-40">
                        <p className="font-bold"><span className="num">{nf(i.amount)}</span> <span className="text-muted text-sm font-medium">{cur}</span></p>
                        <p className="text-[13px] text-muted mt-0.5">{dateLong(i.due_date)} · {time12(i.due_time)}{i.note && <> · {i.note}</>}</p>
                        {i.paid_amount > 0 && !i.is_paid && <p className="text-[12.5px] text-gold font-semibold mt-1">مدفوع <span className="num">{nf(i.paid_amount)}</span> · متبقٍ <span className="num">{nf(i.amount - i.paid_amount)}</span></p>}
                        {!!i.is_paid && !!i.paid_at && <p className="text-[12.5px] text-ok mt-1">سُدِّد بتاريخ {dateShort(i.paid_at)}</p>}
                      </div>
                      <InstBadge state={st} />
                      {!i.is_paid && !archived && <Button size="sm" variant={st === 'overdue' || st === 'today' ? 'gold' : 'soft'} icon={<Wallet className="size-4" />} onClick={() => payFor(i)}>دفع</Button>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        {tab === 'pay' && (
          <Card className="p-3 md:p-5">
            {payments.length === 0 ? <Empty icon={<ReceiptText className="size-7" />} title="لا توجد دفعات مسجلة" sub="عند استلام مبلغ من الطالب اضغط تسجيل دفعة"
              action={s.remaining > 0 && !archived ? <Button variant="gold" icon={<Wallet className="size-5" />} onClick={() => payFor()}>تسجيل دفعة</Button> : undefined} /> : (
              <ul className="divide-y divide-line">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-3 px-1">
                    <span className="size-11 rounded-2xl bg-ok-bg text-ok grid place-items-center shrink-0"><CalendarCheck2 className="size-5" /></span>
                    <div className="grow min-w-0">
                      <p className="font-bold text-ok"><span className="num">+{nf(p.amount)}</span> <span className="text-sm font-medium text-muted">{cur}</span></p>
                      <p className="text-[13px] text-muted truncate">{dateLong(p.paid_on)} · {METHOD_LABEL[p.method] ?? p.method}{p.created_by_name && ` · بواسطة ${p.created_by_name}`}{p.note && ` · ${p.note}`}</p>
                    </div>
                    {!archived && <>
                      <IconButton label="تعديل الدفعة" onClick={() => setPayTarget({ studentId: s.id, studentName: s.name, remaining: s.remaining, edit: p })}><Pencil className="size-4.5" /></IconButton>
                      <IconButton label="حذف الدفعة" className="text-bad hover:bg-bad-bg" onClick={() => delPayment(p)}><Trash2 className="size-4.5" /></IconButton>
                    </>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {tab === 'notif' && (
          <Card className="p-3 md:p-5">
            {notifications.length === 0 ? <Empty icon={<Bell className="size-7" />} title="لا توجد إشعارات لهذا الطالب بعد" sub="تظهر هنا التذكيرات والتنبيهات المرسلة الخاصة بالطالب" /> : (
              <ul className="divide-y divide-line">
                {notifications.map((n) => (
                  <li key={n.id} className="flex gap-3 py-3 px-1">
                    <NotifIcon type={n.type} />
                    <div className="grow min-w-0"><p className="font-semibold">{n.title}</p><p className="text-[13px] text-muted whitespace-pre-line mt-0.5">{n.body}</p></div>
                    <span className="text-[12px] text-muted whitespace-nowrap">{ago(n.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {tab === 'info' && (
          <Card className="p-5 md:p-6">
            <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4">
              <Info k="الاسم الكامل" v={s.name} />
              <Info k="رقم الهاتف" v={s.phone ? <span className="num">{s.phone}</span> : '—'} />
              <Info k="الصف الدراسي" v={s.grade_name ?? '—'} />
              <Info k="المواد" v={subjNames.length ? <span className="flex flex-wrap gap-1.5">{subjNames.map((n) => <Badge key={n} tone="gold" icon={<BookOpen className="size-3" />}>{n}</Badge>)}</span> : '—'} />
              <Info k="تاريخ أول دفعة" v={dateLong(s.first_due_date)} />
              <Info k="تكرار الأقساط" v={`${FREQ_LABEL[s.frequency]}${s.frequency !== 'monthly' ? ` — يوم ${WEEKDAYS[s.pay_weekday]}` : ''}`} />
              <Info k="الوقت المحدد للتسديد" v={time12(s.due_time)} />
              <Info k="تكلفة القسط الأول" v={money(s.first_amount || installments[0]?.amount || 0, settings)} />
              <Info k="تذكيرات الأقساط" v={s.reminders_enabled ? 'مفعّلة' : 'متوقفة'} />
              <Info k="آخر تعديل" v={ago(s.updated_at)} />
              <div className="sm:col-span-2"><Info k="ملاحظات" v={s.notes ? <span className="whitespace-pre-line flex gap-2"><StickyNote className="size-4 text-gold shrink-0 mt-1" />{s.notes}</span> : '—'} /></div>
            </dl>
          </Card>
        )}
      </motion.div>

      <PaymentModal target={payTarget} onClose={() => setPayTarget(null)} onSaved={reload} today={today} />
      <ScheduleModal open={schedOpen} onClose={() => setSchedOpen(false)} student={s} installments={installments} onSaved={reload} />
      <DeleteModal open={delOpen} onClose={() => setDelOpen(false)} student={s} onArchived={reload} />
      <Statement d={data} subjNames={subjNames} />
    </div>
  );
}

function Money({ label, v, cur, cls, big, raw }: { label: string; v?: number; cur?: string; cls?: string; big?: boolean; raw?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2/80 border border-line px-3.5 py-3">
      <p className="text-[12px] text-muted font-semibold">{label}</p>
      <p className={cx('font-bold mt-0.5', big ? 'text-lg' : 'text-[15px]', cls)}><span className="num">{raw ?? nf(v!)}</span>{cur && <span className="text-[11px] text-muted font-medium mr-1">{cur}</span>}</p>
    </div>
  );
}
function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return <div><dt className="text-[13px] text-muted font-semibold mb-1">{k}</dt><dd className="font-medium">{v}</dd></div>;
}

function ScheduleModal({ open, onClose, student, installments, onSaved }: { open: boolean; onClose: () => void; student: Student; installments: Installment[]; onSaved: () => void }) {
  const { settings } = useMeta();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) { setErr(''); setRows(installments.map((i) => ({ id: i.id, amount: i.amount, due_date: i.due_date, due_time: i.due_time, note: i.note, paid_amount: i.paid_amount, is_paid: i.is_paid }))); }
  }
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api(`/api/students/${student.id}/schedule`, { method: 'PUT', body: { schedule: rows.map(({ amount, due_date, due_time, note }) => ({ amount, due_date, due_time, note })) } });
      toast('تم حفظ جدول الأقساط'); onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size="xl" title="تعديل جدول الأقساط" icon={<ListOrdered className="size-5" />}
      sub={<>عدّل المبالغ والمواعيد بحرية. يجب أن يساوي المجموع المبلغ النهائي (<span className="num">{nf(student.final_cost)}</span> {settings.currency_symbol}). الدفعات المسجلة تُوزَّع تلقائياً على الجدول الجديد.</>}
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="gold" loading={busy} onClick={save}>حفظ الجدول</Button></>}>
      <ScheduleEditor rows={rows} onChange={setRows} total={student.final_cost} cur={settings.currency_symbol} />
      {err && <p className="mt-3 rounded-xl bg-bad-bg text-bad px-4 py-3 text-sm">{err}</p>}
    </Modal>
  );
}

function DeleteModal({ open, onClose, student, onArchived }: { open: boolean; onClose: () => void; student: Student; onArchived: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const archived = !!student.archived_at;
  const doArchive = async () => {
    setBusy(true);
    try { await api(`/api/students/${student.id}/status`, { body: { action: 'archive' } }); toast('تمت أرشفة الطالب مع الاحتفاظ بسجلاته'); onClose(); onArchived(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const doDelete = async () => {
    setBusy(true); setErr('');
    try { await api(`/api/students/${student.id}`, { method: 'DELETE', body: { confirm_name: name } }); toast('تم حذف الطالب نهائياً'); nav('/students?archived=1', { replace: true }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => { setName(''); setErr(''); onClose(); }} size="sm" title="حذف الطالب" icon={<Trash2 className="size-5" />}>
      {!archived ? (
        <div className="space-y-4">
          <p className="text-ink-2 leading-7">لحماية السجلات المالية من الحذف غير المقصود، يجب <b>أرشفة</b> الطالب أولاً. الأرشفة تخفي الطالب من القوائم والتذكيرات مع الاحتفاظ بجميع الدفعات، ويمكن استعادته لاحقاً.</p>
          <Button variant="gold" className="w-full" loading={busy} icon={<Archive className="size-5" />} onClick={doArchive}>أرشفة الطالب (موصى به)</Button>
          <p className="text-[13px] text-muted">بعد الأرشفة يمكنك الحذف النهائي من صفحة الطالب داخل الأرشيف.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="rounded-2xl bg-bad-bg text-bad px-4 py-3 text-[14px] leading-7 font-medium">تحذير: الحذف النهائي يمسح الطالب وجميع أقساطه ودفعاته ({nf(student.paid_total)}) بشكل دائم ولا يمكن التراجع عنه. يُنصح بتنزيل نسخة احتياطية أولاً.</p>
          <Field label={`اكتب اسم الطالب للتأكيد: ${student.name}`} error={err || undefined}>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={student.name} />
          </Field>
          <Button variant="danger" className="w-full" loading={busy} disabled={name.trim() !== student.name.trim()} icon={<Trash2 className="size-5" />} onClick={doDelete}>حذف نهائي</Button>
        </div>
      )}
    </Modal>
  );
}

/** Printable account statement (rendered only for print). */
function Statement({ d, subjNames }: { d: Detail; subjNames: string[] }) {
  const { settings } = useMeta();
  const s = d.student;
  const cell = 'border border-[#d9cfb8] px-2 py-1.5 text-right';
  return createPortal(
    <div className="print-only" dir="rtl" style={{ fontFamily: 'IBM Plex Sans Arabic, sans-serif', color: '#111', fontSize: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '3px solid #b08a2e', paddingBottom: 10, marginBottom: 14 }}>
        <div><h1 style={{ fontFamily: 'El Messiri, serif', fontSize: 22, margin: 0 }}>{settings.system_name}</h1><p style={{ margin: '4px 0 0', color: '#555' }}>كشف حساب طالب</p></div>
        <div style={{ textAlign: 'left', color: '#555' }}><p style={{ margin: 0 }}>تاريخ الإصدار: {dateLong(d.today)}</p><p style={{ margin: 0 }}>رقم الطالب: {s.id}</p></div>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}><tbody>
        <tr><td className={cell}><b>اسم الطالب:</b> {s.name}</td><td className={cell}><b>الهاتف:</b> {s.phone || '—'}</td><td className={cell}><b>الصف:</b> {s.grade_name ?? '—'}</td></tr>
        <tr><td className={cell} colSpan={2}><b>المواد:</b> {subjNames.join('، ') || '—'}</td><td className={cell}><b>الحالة:</b> {({ active: 'نشط', stopped: 'متوقف', completed: 'مكتمل' } as any)[s.status]}</td></tr>
        <tr><td className={cell}><b>التكلفة الكلية:</b> {money(s.total_cost, settings)}</td><td className={cell}><b>التخفيض:</b> {money(s.discount, settings)}</td><td className={cell}><b>المبلغ النهائي:</b> {money(s.final_cost, settings)}</td></tr>
        <tr><td className={cell}><b>المدفوع:</b> {money(s.paid_total, settings)}</td><td className={cell}><b>المتبقي:</b> {money(s.remaining, settings)}</td><td className={cell}><b>التسديد:</b> {FREQ_LABEL[s.frequency]} · {time12(s.due_time)}</td></tr>
      </tbody></table>
      <h3 style={{ fontSize: 14, margin: '10px 0 6px' }}>جدول الأقساط</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}>
        <thead><tr style={{ background: '#f4ecd8' }}>{['#', 'تاريخ الاستحقاق', 'الوقت', 'المبلغ', 'المدفوع', 'المتبقي', 'الحالة'].map((h) => <th key={h} className={cell}>{h}</th>)}</tr></thead>
        <tbody>{d.installments.map((i) => (
          <tr key={i.id}><td className={cell}>{i.seq}</td><td className={cell}>{dateLong(i.due_date)}</td><td className={cell}>{time12(i.due_time)}</td><td className={cell}>{nf(i.amount)}</td><td className={cell}>{nf(i.paid_amount)}</td><td className={cell}>{nf(i.amount - i.paid_amount)}</td><td className={cell}>{INST_LABEL[instState(i, d.today)]}</td></tr>
        ))}</tbody>
      </table>
      <h3 style={{ fontSize: 14, margin: '10px 0 6px' }}>سجل الدفعات</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: '#f4ecd8' }}>{['التاريخ', 'المبلغ', 'الطريقة', 'ملاحظة'].map((h) => <th key={h} className={cell}>{h}</th>)}</tr></thead>
        <tbody>{d.payments.length ? [...d.payments].reverse().map((p) => (
          <tr key={p.id}><td className={cell}>{dateLong(p.paid_on)}</td><td className={cell}>{money(p.amount, settings)}</td><td className={cell}>{METHOD_LABEL[p.method] ?? p.method}</td><td className={cell}>{p.note || '—'}</td></tr>
        )) : <tr><td className={cell} colSpan={4}>لا توجد دفعات</td></tr>}
          <tr style={{ background: '#faf6ea' }}><td className={cell}><b>المجموع</b></td><td className={cell} colSpan={3}><b>{money(s.paid_total, settings)}</b></td></tr>
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, color: '#555' }}><span>توقيع الإدارة: ....................</span><span>توقيع ولي الأمر: ....................</span></div>
    </div>, document.body);
}
