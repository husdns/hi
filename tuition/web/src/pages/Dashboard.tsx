import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { AlarmClock, ArrowLeft, Banknote, CalendarDays, CircleDollarSign, Clock3, HandCoins, Hourglass, PauseCircle, TrendingUp, UserCheck, UserPlus, Users, Wallet, BadgeCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useLoad, useMeta } from '../lib/store';
import { addDays, dateLong, dateShort, MONTHS, money, nf, WEEKDAYS, ago, METHOD_LABEL } from '../lib/format';
import { Badge, Button, Card, Empty, Progress, SectionTitle, Skeleton, cx } from '../components/ui';
import { BarChart, Ring } from '../components/charts';

interface Dash {
  today: string; now: string; weekday: number;
  counts: { total: number; active: number; stopped: number; completed: number };
  money: { total_cost: number; discount: number; final_cost: number; paid: number; remaining: number };
  todayDue: { n: number; amount: number }; overdue: { n: number; students: number; amount: number }; upcoming: { n: number; amount: number };
  todayPaid: { n: number; amount: number };
  recentStudents: { id: number; name: string; final_cost: number; paid_total: number; status: string; created_at: number; grade_name: string | null }[];
  recentPayments: { id: number; amount: number; paid_on: string; method: string; created_at: number; student_id: number; student_name: string }[];
  monthly: { month: string; amount: number }[]; nextDays: { due_date: string; amount: number; n: number }[];
}

const SHORT_MONTHS = ['ك2', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت1', 'ت2', 'ك1'];
const stagger = { hidden: {}, show: { transition: { staggerChildren: .06 } } };
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: .4, ease: [.2, .7, .2, 1] as any } } };

export default function Dashboard() {
  const { settings, admin } = useMeta();
  const { data: d, loading } = useLoad(() => api<Dash>('/api/dashboard'), []);
  const nav = useNavigate();
  const cur = settings.currency_symbol;

  if (loading && !d) return <DashSkeleton />;
  if (!d) return null;
  const hour = Number(d.now.slice(0, 2));
  const greet = hour < 12 ? 'صباح الخير' : 'مساء الخير';
  const c = { total: d.counts.total || 0, active: d.counts.active || 0, stopped: d.counts.stopped || 0, completed: d.counts.completed || 0 };
  const rate = d.money.final_cost ? (d.money.paid / d.money.final_cost) * 100 : 0;

  // last 6 months of collections
  const months: { label: string; sub: string; value: number }[] = [];
  const [ty, tm] = d.today.split('-').map(Number);
  for (let i = 5; i >= 0; i--) {
    const idx = ty * 12 + (tm - 1) - i; const y = Math.floor(idx / 12), m = idx % 12;
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    months.push({ label: SHORT_MONTHS[m], sub: `${MONTHS[m]} ${y}`, value: d.monthly.find((x) => x.month === key)?.amount ?? 0 });
  }
  const next14 = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(d.today, i);
    const row = d.nextDays.find((x) => x.due_date === date);
    return { label: i === 0 ? 'اليوم' : String(Number(date.slice(8))), sub: `${dateLong(date)} — ${row?.n ?? 0} قسط`, value: row?.amount ?? 0 };
  });

  return (
    <motion.div variants={stagger} initial="hidden" animate="show">
      {/* hero */}
      <motion.div variants={item} className="relative overflow-hidden card p-6 md:p-8 mb-6">
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(600px 260px at 0% 0%, color-mix(in oklab, var(--gold) 16%, transparent), transparent 70%)' }} />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-muted font-medium">{dateLong(d.today)}</p>
            <h1 className="font-display text-3xl md:text-4xl font-bold mt-1">{greet}، <span className="gold-text">{admin.name.split(' ')[0]}</span></h1>
            <p className="text-ink-2 mt-2">
              {d.todayDue.n > 0 ? <>لديك <b className="text-gold">{d.todayDue.n}</b> {d.todayDue.n === 1 ? 'قسط مستحق' : 'أقساط مستحقة'} اليوم بقيمة <b className="num">{nf(d.todayDue.amount)}</b> {cur}</> : 'لا توجد أقساط مستحقة اليوم.'}
              {d.overdue.n > 0 && <> · <span className="text-bad font-semibold">{d.overdue.n} متأخر</span></>}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="gold" icon={<UserPlus className="size-5" />} onClick={() => nav('/students/new')}>طالب جديد</Button>
            <Button variant="outline" icon={<CalendarDays className="size-5" />} onClick={() => nav('/installments')}>الأقساط</Button>
          </div>
        </div>
      </motion.div>

      {/* alerts */}
      <motion.div variants={item} className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 mb-6">
        <AlertTile to="/installments?view=today" tone="warn" icon={<AlarmClock />} title="مستحقة اليوم" n={d.todayDue.n} amount={d.todayDue.amount} cur={cur} />
        <AlertTile to="/installments?view=overdue" tone="bad" icon={<Hourglass />} title="أقساط متأخرة" n={d.overdue.n} amount={d.overdue.amount} cur={cur} extra={d.overdue.students ? `${d.overdue.students} طالب` : undefined} />
        <AlertTile to="/installments?view=week" tone="info" icon={<CalendarDays />} title="قادمة خلال 7 أيام" n={d.upcoming.n} amount={d.upcoming.amount} cur={cur} />
      </motion.div>

      {/* stats */}
      <motion.div variants={item} className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        <Stat icon={<Users />} label="إجمالي الطلاب" value={nf(c.total)} foot={<span className="flex gap-2 flex-wrap"><span className="text-ok">{c.active} نشط</span><span className="text-muted">·</span><span className="text-warn">{c.stopped} متوقف</span><span className="text-muted">·</span><span className="text-info">{c.completed} مكتمل</span></span>} />
        <Stat icon={<CircleDollarSign />} label="المبالغ المتفق عليها" value={nf(d.money.final_cost)} unit={cur} foot={d.money.discount ? <>بعد تخفيضات <span className="num">{nf(d.money.discount)}</span></> : 'بدون تخفيضات'} />
        <Stat icon={<Wallet />} label="المبالغ المستلمة" value={nf(d.money.paid)} unit={cur} tone="ok" foot={<>اليوم: <span className="num">{nf(d.todayPaid.amount)}</span> {cur}</>} />
        <Stat icon={<HandCoins />} label="المبالغ المتبقية" value={nf(d.money.remaining)} unit={cur} tone="bad" foot={`نسبة التحصيل ${Math.round(rate)}%`} />
      </motion.div>

      {/* charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <motion.div variants={item} className="lg:col-span-2">
          <Card className="p-5 md:p-6 h-full">
            <SectionTitle icon={<TrendingUp className="size-5" />} title="التحصيل الشهري" sub="مجموع الدفعات المستلمة خلال آخر 6 أشهر" />
            <BarChart data={months} unit={cur} height={220} />
          </Card>
        </motion.div>
        <motion.div variants={item}>
          <Card className="p-5 md:p-6 h-full flex flex-col">
            <SectionTitle icon={<Banknote className="size-5" />} title="الوضع المالي" sub="المستلم من إجمالي المتفق عليه" />
            <div className="flex items-center justify-center grow py-2"><Ring value={d.money.paid} total={d.money.final_cost} label="نسبة التحصيل" /></div>
            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="rounded-2xl bg-surface-2 border border-line p-3">
                <p className="text-xs text-muted flex items-center gap-1.5"><span className="size-2.5 rounded-full gold-bg" />مستلم</p>
                <p className="font-bold mt-1 num">{nf(d.money.paid)}</p>
              </div>
              <div className="rounded-2xl bg-surface-2 border border-line p-3">
                <p className="text-xs text-muted flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-surface-3 border border-line-strong" />متبقٍ</p>
                <p className="font-bold mt-1 num">{nf(d.money.remaining)}</p>
              </div>
            </div>
          </Card>
        </motion.div>
      </div>

      <motion.div variants={item} className="mb-6">
        <Card className="p-5 md:p-6">
          <SectionTitle icon={<Clock3 className="size-5" />} title="المبالغ المتوقعة خلال 14 يوماً" sub="مجموع الأقساط غير المدفوعة حسب يوم الاستحقاق"
            action={<Link to="/installments?view=upcoming" className="text-gold text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">التفاصيل <ArrowLeft className="size-4" /></Link>} />
          <BarChart data={next14} unit={cur} height={180} />
        </Card>
      </motion.div>

      {/* lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <motion.div variants={item}>
          <Card className="p-5 md:p-6 h-full">
            <SectionTitle icon={<UserCheck className="size-5" />} title="آخر الطلاب المضافين"
              action={<Link to="/students" className="text-gold text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">الكل <ArrowLeft className="size-4" /></Link>} />
            {d.recentStudents.length === 0 ? <Empty icon={<Users className="size-7" />} title="لا يوجد طلاب بعد" sub="ابدأ بإضافة أول طالب" action={<Button variant="gold" onClick={() => nav('/students/new')}>إضافة طالب</Button>} /> : (
              <ul className="divide-y divide-line">
                {d.recentStudents.map((s) => (
                  <li key={s.id}>
                    <Link to={`/students/${s.id}`} className="flex items-center gap-3 py-3 group">
                      <Avatar name={s.name} />
                      <div className="min-w-0 grow">
                        <p className="font-semibold truncate group-hover:text-gold transition-colors">{s.name}</p>
                        <p className="text-muted text-[13px]">{s.grade_name ?? 'بدون صف'} · {ago(s.created_at)}</p>
                      </div>
                      <div className="text-left w-28">
                        <p className="text-[13px] font-semibold num">{nf(s.paid_total)} / {nf(s.final_cost)}</p>
                        <Progress value={s.final_cost ? (s.paid_total / s.final_cost) * 100 : 0} className="mt-1.5 h-1.5" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </motion.div>
        <motion.div variants={item}>
          <Card className="p-5 md:p-6 h-full">
            <SectionTitle icon={<BadgeCheck className="size-5" />} title="آخر عمليات الدفع" />
            {d.recentPayments.length === 0 ? <Empty icon={<Wallet className="size-7" />} title="لا توجد دفعات بعد" sub="ستظهر هنا الدفعات فور تسجيلها" /> : (
              <ul className="divide-y divide-line">
                {d.recentPayments.map((p) => (
                  <li key={p.id}>
                    <Link to={`/students/${p.student_id}`} className="flex items-center gap-3 py-3 group">
                      <span className="size-10 rounded-2xl bg-ok-bg text-ok grid place-items-center shrink-0"><Wallet className="size-5" /></span>
                      <div className="min-w-0 grow">
                        <p className="font-semibold truncate group-hover:text-gold transition-colors">{p.student_name}</p>
                        <p className="text-muted text-[13px]">{dateShort(p.paid_on)} · {METHOD_LABEL[p.method] ?? p.method}</p>
                      </div>
                      <p className="font-bold text-ok num">+{nf(p.amount)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const hue = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
  return (
    <span className="rounded-2xl grid place-items-center font-bold shrink-0 border border-line" style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hue} 40% 50% / .18), hsl(${(hue + 40) % 360} 50% 50% / .08))`, color: `hsl(${hue} 45% 55%)`, fontSize: size * .42 }}>
      {name.trim().slice(0, 1)}
    </span>
  );
}

function Stat({ icon, label, value, unit, foot, tone }: { icon: React.ReactNode; label: string; value: string; unit?: string; foot?: React.ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <Card hover className="p-4 md:p-5 relative overflow-hidden">
      <div className="flex items-center justify-between">
        <p className="text-muted text-[13px] md:text-sm font-semibold">{label}</p>
        <span className={cx('size-9 md:size-10 rounded-xl grid place-items-center [&>svg]:size-5', tone === 'ok' ? 'bg-ok-bg text-ok' : tone === 'bad' ? 'bg-bad-bg text-bad' : 'bg-surface-3 text-gold')}>{icon}</span>
      </div>
      <p className="mt-3 font-display text-[22px] md:text-[28px] font-bold leading-none"><span className="num">{value}</span>{unit && <span className="text-sm text-muted font-sans font-medium mr-1.5">{unit}</span>}</p>
      {foot && <div className="mt-2.5 text-[12.5px] text-muted">{foot}</div>}
    </Card>
  );
}

function AlertTile({ to, tone, icon, title, n, amount, cur, extra }: { to: string; tone: 'warn' | 'bad' | 'info'; icon: React.ReactNode; title: string; n: number; amount: number; cur: string; extra?: string }) {
  const t = { warn: 'bg-warn-bg text-warn', bad: 'bg-bad-bg text-bad', info: 'bg-info-bg text-info' }[tone];
  return (
    <Link to={to} className="card card-hover p-4 flex items-center gap-4 group">
      <span className={cx('size-12 rounded-2xl grid place-items-center shrink-0 [&>svg]:size-6', t)}>{icon}</span>
      <div className="min-w-0 grow">
        <p className="text-muted text-sm font-semibold">{title}</p>
        <p className="font-bold text-lg mt-0.5"><span className="num">{n}</span> <span className="text-sm font-medium text-muted">قسط</span>{extra && <Badge tone={tone} className="mr-2">{extra}</Badge>}</p>
        <p className="text-[13px] text-ink-2"><span className="num">{nf(amount)}</span> {cur}</p>
      </div>
      <ArrowLeft className="size-5 text-muted group-hover:text-gold group-hover:-translate-x-1 transition" />
    </Link>
  );
}

function DashSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-36 rounded-[22px]" />
      <div className="grid sm:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-[22px]" />)}</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-[22px]" />)}</div>
      <Skeleton className="h-72 rounded-[22px]" />
    </div>
  );
}
export { PauseCircle };
