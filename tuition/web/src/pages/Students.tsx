import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Archive, ArrowUpDown, BookOpen, CalendarClock, Filter, GraduationCap, LayoutGrid, Phone, Rows3, Search, UserPlus, Users, X } from 'lucide-react';
import { api, type Student } from '../lib/api';
import { useLoad, useMeta } from '../lib/store';
import { dateShort, nf, norm, relDay, time12 } from '../lib/format';
import { Badge, Button, Card, Empty, PageHeader, Progress, Segmented, Skeleton, cx } from '../components/ui';
import { StudentStatusBadge } from '../components/StatusBadge';
import { Avatar } from './Dashboard';

type PayFilter = 'all' | 'overdue' | 'today' | 'regular' | 'completed';
type Sort = 'name' | 'newest' | 'remaining' | 'next';

export default function Students() {
  const { subjects, grades, settings } = useMeta();
  const [sp, setSp] = useSearchParams();
  const archived = sp.get('archived') === '1';
  const { data, loading } = useLoad(() => api<{ students: Student[]; today: string }>(`/api/students${archived ? '?archived=1' : ''}`), [archived]);
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<PayFilter>((sp.get('pay') as PayFilter) || 'all');
  const [grade, setGrade] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [view, setView] = useState<'cards' | 'table'>(() => (localStorage.getItem('students-view') as any) || 'cards');
  const [showFilters, setShowFilters] = useState(false);
  const subjMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  const list = useMemo(() => {
    if (!data) return [];
    const nq = norm(q);
    let l = data.students.filter((s) => {
      if (nq && !norm(s.name).includes(nq) && !norm(s.phone).replace(/[\s-]/g, '').includes(nq.replace(/[\s-]/g, ''))) return false;
      if (grade && String(s.grade_id) !== grade) return false;
      if (subject && !s.subject_ids.includes(Number(subject))) return false;
      if (status && s.status !== status) return false;
      if (pay === 'overdue' && !(s.overdue_count! > 0)) return false;
      if (pay === 'today' && !s.due_today) return false;
      if (pay === 'regular' && (s.overdue_count! > 0 || s.remaining === 0)) return false;
      if (pay === 'completed' && s.remaining > 0) return false;
      return true;
    });
    const cmp: Record<Sort, (a: Student, b: Student) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, 'ar'),
      newest: (a, b) => b.created_at - a.created_at,
      remaining: (a, b) => b.remaining - a.remaining,
      next: (a, b) => (a.next?.due_date ?? '9999').localeCompare(b.next?.due_date ?? '9999'),
    };
    return [...l].sort(cmp[sort]);
  }, [data, q, grade, subject, status, pay, sort]);

  const counts = useMemo(() => {
    const s = data?.students ?? [];
    return { overdue: s.filter((x) => x.overdue_count! > 0).length, today: s.filter((x) => x.due_today).length };
  }, [data]);
  const activeFilters = [grade, subject, status].filter(Boolean).length;
  const setViewP = (v: 'cards' | 'table') => { setView(v); localStorage.setItem('students-view', v); };

  return (
    <div>
      <PageHeader title={archived ? 'أرشيف الطلاب' : 'الطلاب'}
        sub={data ? `${list.length} من ${data.students.length} طالب` : '...'}
        actions={<>
          <Button variant="outline" icon={archived ? <Users className="size-5" /> : <Archive className="size-5" />} onClick={() => setSp(archived ? {} : { archived: '1' })}>{archived ? 'الطلاب الحاليون' : 'الأرشيف'}</Button>
          {!archived && <Button variant="gold" icon={<UserPlus className="size-5" />} onClick={() => nav('/students/new')}>إضافة طالب</Button>}
        </>} />

      {/* search + filters */}
      <Card className="p-3 md:p-4 mb-5 sticky top-[calc(64px+env(safe-area-inset-top))] md:top-4 z-20 glass">
        <div className="flex gap-2">
          <div className="relative grow">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 size-5 text-muted" />
            <input className="field pr-11" placeholder="ابحث بالاسم أو رقم الهاتف…" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
            {q && <button onClick={() => setQ('')} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="مسح"><X className="size-4" /></button>}
          </div>
          <Button variant={showFilters || activeFilters ? 'gold' : 'soft'} onClick={() => setShowFilters(!showFilters)} icon={<Filter className="size-5" />} className="shrink-0">
            <span className="hidden sm:inline">تصفية</span>{activeFilters > 0 && <span className="text-xs">({activeFilters})</span>}
          </Button>
          <div className="hidden md:flex gap-1 p-1 rounded-2xl bg-surface-3/60 border border-line">
            <button onClick={() => setViewP('cards')} aria-label="بطاقات" className={cx('size-9 grid place-items-center rounded-xl transition', view === 'cards' ? 'bg-surface text-gold shadow-sm' : 'text-muted')}><LayoutGrid className="size-5" /></button>
            <button onClick={() => setViewP('table')} aria-label="جدول" className={cx('size-9 grid place-items-center rounded-xl transition', view === 'table' ? 'bg-surface text-gold shadow-sm' : 'text-muted')}><Rows3 className="size-5" /></button>
          </div>
        </div>
        <Segmented className="mt-3" value={pay} onChange={setPay} options={[
          { value: 'all', label: 'الكل' }, { value: 'overdue', label: 'المتأخرون', count: counts.overdue }, { value: 'today', label: 'مستحق اليوم', count: counts.today },
          { value: 'regular', label: 'منتظمون' }, { value: 'completed', label: 'مسددون بالكامل' },
        ]} />
        <AnimatePresence>
          {showFilters && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-3">
                <select className="field" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="الصف">
                  <option value="">كل الصفوف</option>{grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <select className="field" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="المادة">
                  <option value="">كل المواد</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة">
                  <option value="">كل الحالات</option><option value="active">نشط</option><option value="stopped">متوقف</option><option value="completed">مكتمل</option>
                </select>
                <select className="field" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="الترتيب">
                  <option value="name">ترتيب أبجدي</option><option value="newest">الأحدث إضافة</option><option value="remaining">الأعلى متبقياً</option><option value="next">أقرب موعد دفع</option>
                </select>
              </div>
              {activeFilters > 0 && <button onClick={() => { setGrade(''); setSubject(''); setStatus(''); }} className="text-gold text-sm font-semibold mt-2">مسح عوامل التصفية</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-64 rounded-[22px]" />)}</div>
      ) : list.length === 0 ? (
        <Card><Empty icon={archived ? <Archive className="size-7" /> : <Users className="size-7" />}
          title={data?.students.length ? 'لا توجد نتائج مطابقة' : archived ? 'الأرشيف فارغ' : 'لم تتم إضافة أي طالب بعد'}
          sub={data?.students.length ? 'جرّب تغيير كلمات البحث أو عوامل التصفية' : archived ? 'الطلاب المؤرشفون يظهرون هنا' : 'ابدأ بإضافة أول طالب وتحديد أقساطه'}
          action={!data?.students.length && !archived ? <Button variant="gold" icon={<UserPlus className="size-5" />} onClick={() => nav('/students/new')}>إضافة طالب</Button> : undefined} /></Card>
      ) : view === 'table' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead className="bg-surface-2 text-muted text-[13px]">
                <tr>{['الطالب', 'الهاتف', 'الصف', 'المواد', 'النهائي', 'المدفوع', 'المتبقي', 'القسط القادم', 'الحالة'].map((h) => <th key={h} className="text-right font-semibold px-4 py-3 whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((s) => (
                  <tr key={s.id} onClick={() => nav(`/students/${s.id}`)} className="hover:bg-surface-2 cursor-pointer transition-colors">
                    <td className="px-4 py-3 font-semibold whitespace-nowrap"><span className="flex items-center gap-2.5"><Avatar name={s.name} size={32} />{s.name}{s.overdue_count! > 0 && <Badge tone="bad">متأخر</Badge>}</span></td>
                    <td className="px-4 py-3"><span className="num">{s.phone || '—'}</span></td>
                    <td className="px-4 py-3 whitespace-nowrap">{s.grade_name ?? '—'}</td>
                    <td className="px-4 py-3 text-muted max-w-48 truncate">{s.subject_ids.map((i) => subjMap.get(i)).filter(Boolean).join('، ') || '—'}</td>
                    <td className="px-4 py-3 num">{nf(s.final_cost)}</td>
                    <td className="px-4 py-3 num text-ok">{nf(s.paid_total)}</td>
                    <td className="px-4 py-3 num text-bad font-semibold">{nf(s.remaining)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{s.next ? <>{dateShort(s.next.due_date)} <span className="text-muted">· {nf(s.next.amount)}</span></> : '—'}</td>
                    <td className="px-4 py-3"><StudentStatusBadge status={s.status} archived={!!s.archived_at} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <AnimatePresence initial={false}>
            {list.map((s, i) => (
              <motion.div key={s.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 12) * .03 } }} exit={{ opacity: 0, scale: .97 }}>
                <StudentCard s={s} today={data!.today} subjects={s.subject_ids.map((x) => subjMap.get(x)).filter(Boolean) as string[]} cur={settings.currency_symbol} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}

function StudentCard({ s, today, subjects, cur }: { s: Student; today: string; subjects: string[]; cur: string }) {
  const pct = s.final_cost ? (s.paid_total / s.final_cost) * 100 : 100;
  const overdue = s.overdue_count! > 0;
  return (
    <Link to={`/students/${s.id}`} className={cx('card card-hover block p-5 h-full relative overflow-hidden', overdue && 'border-[color-mix(in_oklab,var(--bad)_35%,var(--line))]')}>
      {overdue && <span className="absolute top-0 right-0 left-0 h-1 bg-bad/80" />}
      <div className="flex items-start gap-3">
        <Avatar name={s.name} size={46} />
        <div className="min-w-0 grow">
          <p className="font-bold text-[17px] truncate">{s.name}</p>
          <div className="flex items-center gap-3 text-muted text-[13px] mt-0.5">
            {s.phone && <span className="flex items-center gap-1"><Phone className="size-3.5" /><span className="num">{s.phone}</span></span>}
            {s.grade_name && <span className="flex items-center gap-1 truncate"><GraduationCap className="size-3.5" />{s.grade_name}</span>}
          </div>
        </div>
        <StudentStatusBadge status={s.status} archived={!!s.archived_at} />
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3.5 min-h-7">
        {subjects.length ? subjects.map((x) => <span key={x} className="text-[12px] px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-ink-2 flex items-center gap-1"><BookOpen className="size-3 text-gold" />{x}</span>)
          : <span className="text-[12px] text-muted">لا توجد مواد محددة</span>}
      </div>

      <div className="grid grid-cols-3 gap-2 mt-4 text-center">
        <Mini label="النهائي" value={nf(s.final_cost)} />
        <Mini label="المدفوع" value={nf(s.paid_total)} cls="text-ok" />
        <Mini label="المتبقي" value={nf(s.remaining)} cls={s.remaining ? 'text-bad' : 'text-ok'} />
      </div>
      <Progress value={pct} className="mt-3" tone={pct >= 100 ? 'ok' : 'gold'} />

      <div className="flex items-center justify-between mt-4 pt-3.5 border-t border-line text-[13px]">
        {s.next ? (
          <span className="flex items-center gap-1.5 text-ink-2"><CalendarClock className={cx('size-4', overdue ? 'text-bad' : s.due_today ? 'text-warn' : 'text-gold')} />
            القسط {s.next.seq}: <b className="num">{nf(s.next.amount)}</b> <span className="text-muted">{cur}</span>
          </span>
        ) : <span className="text-ok font-semibold">✓ لا أقساط متبقية</span>}
        {s.next && <span className={cx('font-semibold', overdue ? 'text-bad' : s.due_today ? 'text-warn' : 'text-muted')}>{relDay(s.next.due_date, today)} · {time12(s.next.due_time)}</span>}
      </div>
      {overdue && <p className="mt-2 text-[12.5px] text-bad font-semibold">متأخر: {s.overdue_count} قسط بقيمة <span className="num">{nf(s.overdue_amount!)}</span> {cur}</p>}
    </Link>
  );
}
function Mini({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return <div className="rounded-xl bg-surface-2 border border-line py-2"><p className="text-[11px] text-muted">{label}</p><p className={cx('font-bold text-[14px] num', cls)}>{value}</p></div>;
}
export { ArrowUpDown };
