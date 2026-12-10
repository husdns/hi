import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { CalendarClock, MessageCircle, Phone, Wallet } from 'lucide-react';
import { api, type Installment } from '../lib/api';
import { useLoad, useMeta } from '../lib/store';
import { dateLong, dateShort, instState, money, nf, relDay, time12, waNumber } from '../lib/format';
import { Button, Card, Empty, IconButton, PageHeader, Segmented, Skeleton, cx } from '../components/ui';
import { InstBadge } from '../components/StatusBadge';
import PaymentModal, { type PaymentTarget } from '../components/PaymentModal';
import { Avatar } from './Dashboard';

type View = 'today' | 'tomorrow' | 'week' | 'overdue' | 'upcoming' | 'paid';
const TITLES: Record<View, string> = { today: 'أقساط اليوم', tomorrow: 'أقساط الغد', week: 'هذا الأسبوع', overdue: 'المتأخرة', upcoming: 'القادمة', paid: 'المدفوعة' };

export default function Installments() {
  const { settings } = useMeta();
  const [sp, setSp] = useSearchParams();
  const view = (sp.get('view') as View) || 'today';
  const { data, loading, reload } = useLoad(() => api<{ items: Installment[]; today: string; counts: Record<View, number> }>(`/api/installments?view=${view}`), [view]);
  const [target, setTarget] = useState<PaymentTarget | null>(null);
  const cur = settings.currency_symbol;
  const items = data?.items ?? [];
  const totalDue = items.filter((i) => !i.is_paid).reduce((a, i) => a + i.amount - i.paid_amount, 0);

  const openPay = async (i: Installment) => {
    const r = await api<{ student: { remaining: number } }>(`/api/students/${i.student_id}`);
    setTarget({ studentId: i.student_id!, studentName: i.student_name!, remaining: r.student.remaining, suggested: i.amount - i.paid_amount, hint: `القسط رقم ${i.seq} من ${i.total_count}` });
  };

  return (
    <div>
      <PageHeader title="الأقساط" sub={data ? <>{TITLES[view]} · {items.length} قسط{view !== 'paid' && totalDue > 0 && <> · المطلوب <b className="text-ink num">{nf(totalDue)}</b> {cur}</>}</> : '...'} />
      <Segmented className="mb-5" value={view} onChange={(v) => setSp({ view: v })} options={(Object.keys(TITLES) as View[]).map((v) => ({ value: v, label: TITLES[v], count: v === 'paid' ? undefined : data?.counts?.[v] ?? undefined }))} />

      {loading && !data ? <div className="space-y-3">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24 rounded-[22px]" />)}</div>
        : items.length === 0 ? <Card><Empty icon={<CalendarClock className="size-7" />} title={`لا توجد ${TITLES[view] === 'هذا الأسبوع' ? 'أقساط هذا الأسبوع' : TITLES[view]}`} sub={view === 'overdue' ? 'ممتاز! جميع الطلاب ملتزمون بمواعيدهم' : 'لا يوجد ما يُعرض هنا حالياً'} /></Card>
        : (
          <div className="space-y-3">
            {items.map((i, k) => {
              const st = instState(i, data!.today);
              const rem = i.amount - i.paid_amount;
              const wa = encodeURIComponent(`مرحباً، نود تذكيركم بموعد تسديد القسط رقم ${i.seq} للطالب ${i.student_name}.\nالمبلغ المطلوب: ${money(rem, settings)}\nالموعد: ${dateLong(i.due_date)} الساعة ${time12(i.due_time)}\nشكراً لكم.`);
              return (
                <motion.div key={i.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(k, 10) * .03 } }}>
                  <Card hover className={cx('p-4 flex flex-wrap items-center gap-x-4 gap-y-3', st === 'overdue' && 'border-[color-mix(in_oklab,var(--bad)_35%,var(--line))]')}>
                    <Link to={`/students/${i.student_id}`} className="flex items-center gap-3 min-w-0 grow basis-56">
                      <Avatar name={i.student_name!} />
                      <div className="min-w-0">
                        <p className="font-bold truncate hover:text-gold transition-colors">{i.student_name}</p>
                        <p className="text-[13px] text-muted">القسط {i.seq} من {i.total_count}{i.grade_name && ` · ${i.grade_name}`}</p>
                      </div>
                    </Link>
                    <div className="basis-40 grow">
                      <p className="font-semibold">{view === 'paid' ? <>سُدِّد {i.paid_at && dateShort(i.paid_at)}</> : <>{dateShort(i.due_date)} <span className="text-muted font-normal">· {time12(i.due_time)}</span></>}</p>
                      <p className={cx('text-[13px] font-semibold', st === 'overdue' ? 'text-bad' : st === 'today' ? 'text-warn' : 'text-muted')}>{view === 'paid' ? `الاستحقاق ${dateShort(i.due_date)}` : relDay(i.due_date, data!.today)}</p>
                    </div>
                    <div className="text-left basis-28">
                      <p className="font-bold text-lg num">{nf(i.is_paid ? i.amount : rem)}</p>
                      {i.paid_amount > 0 && !i.is_paid && <p className="text-[12px] text-gold">مدفوع {nf(i.paid_amount)} من {nf(i.amount)}</p>}
                    </div>
                    <InstBadge state={st} />
                    <div className="flex items-center gap-1 mr-auto">
                      {i.phone && <a href={`tel:${i.phone.replace(/\s/g, '')}`}><IconButton label="اتصال"><Phone className="size-4.5" /></IconButton></a>}
                      {i.phone && !i.is_paid && <a href={`https://wa.me/${waNumber(i.phone)}?text=${wa}`} target="_blank" rel="noreferrer"><IconButton label="تذكير عبر واتساب"><MessageCircle className="size-4.5" /></IconButton></a>}
                      {!i.is_paid && <Button size="sm" variant={st === 'overdue' || st === 'today' ? 'gold' : 'soft'} icon={<Wallet className="size-4" />} onClick={() => openPay(i)}>تسجيل دفع</Button>}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      <PaymentModal target={target} onClose={() => setTarget(null)} onSaved={reload} today={data?.today ?? ''} />
    </div>
  );
}
