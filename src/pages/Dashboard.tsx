import { motion } from 'motion/react';
import { BadgeCheck, BriefcaseBusiness, Camera, ChevronLeft, FileDown, FileSpreadsheet, History, Keyboard, Link2, ListChecks, Mic, Settings, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStore } from '../app/store';
import { displayName, kindOf } from '../core/students';
import { Badge, cx, fmtNum, Section, Surface } from '../ui/kit';

function Row({ to, icon: Icon, title, sub, tone = 'neutral', count }: { to: string; icon: typeof Mic; title: string; sub: string; tone?: 'neutral' | 'gold'; count?: number }) {
  return (
    <li>
      <Link to={to} className="press flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
        <span className={cx('grid size-11 shrink-0 place-items-center rounded-2xl', tone === 'gold' ? 'bg-gold-soft text-gold-ink' : 'bg-surface-2 text-ink-2')}>
          <Icon className="size-[1.35rem]" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{title}</span>
          <span className="block truncate text-[0.88rem] text-ink-3">{sub}</span>
        </span>
        {count !== undefined && count > 0 && <Badge tone="gold" className="tnum">{fmtNum(count)}</Badge>}
        <ChevronLeft className="size-5 shrink-0 text-ink-3" strokeWidth={1.75} />
      </Link>
    </li>
  );
}

export function Dashboard() {
  const { students: all } = useStore();
  const students = all.filter((s) => kindOf(s) === 'student');
  const staff = all.filter((s) => kindOf(s) === 'staff');
  const drafts = all.filter((s) => s.reviewStatus === 'draft').length;
  const ready = students.filter((s) => s.entryStatus === 'ready').length;
  const entered = students.filter((s) => s.entryStatus === 'entered').length;
  const recent = [...all].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);

  return (
    <div>
      <h1 className="mt-2 font-display text-[1.85rem] font-bold leading-snug">طالب جديد؟ قُلها وخلّصنا.</h1>
      <p className="mt-1 text-ink-3">
        {students.length === 0 ? 'لا توجد بيانات بعد. ابدأ بالصوت أو الصورة أو الكتابة.' : (
          <span className="tnum">{fmtNum(drafts)} مسودة · {fmtNum(ready)} جاهز للإدخال · {fmtNum(entered)} أُدخل في EMIS</span>
        )}
      </p>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
        <Link to="/voice" className="press group relative mt-5 block overflow-hidden rounded-[1.75rem] p-5 text-[oklch(0.96_0.01_265)] elev-2"
          style={{ background: 'radial-gradient(120% 120% at 0% 0%, oklch(0.36 0.08 265), oklch(0.2 0.06 265) 60%), oklch(0.2 0.06 265)' }}>
          <svg aria-hidden className="pointer-events-none absolute -bottom-10 -start-8 size-56 opacity-[0.13]" viewBox="0 0 100 100">
            {[18, 30, 42].map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="oklch(0.85 0.12 85)" strokeWidth="1" />)}
          </svg>
          <div className="relative flex items-center gap-4">
            <span className="relative grid size-16 shrink-0 place-items-center rounded-full bg-[oklch(0.8_0.12_85)] text-[oklch(0.2_0.05_265)] shadow-[0_8px_24px_oklch(0.8_0.12_85/0.35)]">
              <Mic className="size-7" strokeWidth={2} />
            </span>
            <span>
              <span className="block font-display text-xl font-bold">إضافة طالب صوتياً</span>
              <span className="mt-0.5 block text-[0.92rem] text-[oklch(0.86_0.03_265)]">«اسم الطالب أحمد، اسم الأب علي…» باللهجة العراقية</span>
            </span>
          </div>
        </Link>
      </motion.div>

      <Section title="طرق الإدخال الأخرى">
        <Surface as="div" className="overflow-hidden">
          <ul className="divide-y divide-line/70">
            <Row to="/ocr" icon={Camera} title="من صورة الاستمارة" sub="طلاب أو موظفين — قراءة حقل بحقل مع صورة كل حقل" tone="gold" />
            <Row to="/manual" icon={Keyboard} title="إدخال طالب يدوياً" sub="الحقول بترتيب EMIS نفسه" />
            <Row to="/voice?kind=staff" icon={BriefcaseBusiness} title="استمارة الكادر والموظفين" sub="صوتاً أو كتابة — منفصلة تماماً عن الطلاب" />
            <Row to="/import" icon={FileSpreadsheet} title="استيراد Excel" sub="عشرات الطلاب دفعة واحدة" />
          </ul>
        </Surface>
      </Section>

      <Section title="المتابعة">
        <Surface as="div" className="overflow-hidden">
          <ul className="divide-y divide-line/70">
            <Row to="/students" icon={Users} title="قائمة الطلاب المجهزة" sub="بحث، تكرار، تصدير" count={students.length} />
            <Row to="/students?kind=staff" icon={BriefcaseBusiness} title="قائمة الكادر والموظفين" sub="سجلات منفصلة عن الطلاب" count={staff.length} />
            <Row to="/export" icon={FileDown} title="تصدير لـ EMIS" sub="XLSX / CSV / ZIP حسب قالبك الرسمي" tone="gold" />
            <Row to="/review" icon={ListChecks} title="مراجعة المسودات" sub="طالب بطالب قبل الإدخال" count={drafts} />
            <Row to="/emis" icon={Link2} title="الاتصال بنظام EMIS" sub="جسر التعبئة والنسخ المتتابع" tone="gold" count={ready} />
            <Row to="/log" icon={History} title="سجل العمليات" sub="بدون أسماء الطلاب" />
            <Row to="/settings" icon={Settings} title="الإعدادات" sub="الصوت، الحقول، القفل، حذف البيانات" />
          </ul>
        </Surface>
      </Section>

      {recent.length > 0 && (
        <Section title="آخر التعديلات" aside={<Link to="/students" className="text-[0.9rem] font-medium text-gold-ink">الكل</Link>}>
          <Surface as="div" className="overflow-hidden">
            <ul className="divide-y divide-line/70">
              {recent.map((s) => (
                <li key={s.id}>
                  <Link to={`/student/${s.id}`} className="press flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1 truncate font-medium">{displayName(s)}</span>
                    {s.entryStatus === 'entered' ? <Badge tone="ok">أُدخل</Badge> : s.reviewStatus === 'reviewed' ? <Badge tone="gold"><BadgeCheck className="size-3.5" />جاهز</Badge> : <Badge>مسودة</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          </Surface>
        </Section>
      )}
    </div>
  );
}
