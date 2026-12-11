import { useEffect, useRef, useState } from 'react';
import { BellRing, BookOpen, Database, Download, FileSpreadsheet, GraduationCap, KeyRound, Moon, Plus, Save, Settings2, ShieldCheck, Sun, Trash2, Upload, UserPlus, Users, Pencil, Eye, EyeOff, Play } from 'lucide-react';
import { api, type Settings as S, type Subject, type Grade } from '../lib/api';
import { useMeta, useTheme } from '../lib/store';
import { ago, dateLong, nf, STATUS_LABEL, FREQ_LABEL, WEEKDAYS, METHOD_LABEL, time12 } from '../lib/format';
import { exportCSV, exportXLSX, downloadJSON, type Cell } from '../lib/export';
import { Badge, Button, Card, Field, IconButton, Modal, MoneyInput, PageHeader, SectionTitle, Segmented, Toggle, cx, useConfirm, useToast } from '../components/ui';
import { PushCard } from './Notifications';

type Tab = 'general' | 'notify' | 'catalog' | 'account' | 'data';

export default function Settings() {
  const [tab, setTab] = useState<Tab>('general');
  return (
    <div>
      <PageHeader title="الإعدادات" sub="تخصيص النظام والإشعارات والبيانات" />
      <Segmented className="mb-5" value={tab} onChange={setTab} options={[
        { value: 'general', label: 'عام' }, { value: 'notify', label: 'الإشعارات' }, { value: 'catalog', label: 'المواد والصفوف' },
        { value: 'account', label: 'الحساب والمدراء' }, { value: 'data', label: 'البيانات' },
      ]} />
      {tab === 'general' && <General />}
      {tab === 'notify' && <Notify />}
      {tab === 'catalog' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><Catalog kind="subjects" /><Catalog kind="grades" /></div>}
      {tab === 'account' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><Password /><Admins /></div>}
      {tab === 'data' && <DataTools />}
    </div>
  );
}

function useSettingsForm() {
  const { settings, reload } = useMeta();
  const toast = useToast();
  const [f, setF] = useState<S>(settings);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api('/api/settings', { method: 'PUT', body: f }); await reload(); toast('تم حفظ الإعدادات'); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const set = <K extends keyof S>(k: K, v: S[K]) => setF((p) => ({ ...p, [k]: v }));
  return { f, set, save, busy, dirty: JSON.stringify(f) !== JSON.stringify(settings) };
}

function SaveBar({ busy, dirty, save }: { busy: boolean; dirty: boolean; save: () => void }) {
  return <div className="flex justify-end mt-5"><Button variant="gold" size="lg" loading={busy} disabled={!dirty} icon={<Save className="size-5" />} onClick={save}>حفظ التغييرات</Button></div>;
}

function General() {
  const { f, set, save, busy, dirty } = useSettingsForm();
  const { theme, toggle } = useTheme();
  const zones = (() => { try { return (Intl as any).supportedValuesOf('timeZone') as string[]; } catch { return ['Asia/Baghdad']; } })();
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Card className="p-5 md:p-6">
        <SectionTitle icon={<Settings2 className="size-5" />} title="الإعدادات العامة" />
        <div className="space-y-4">
          <Field label="اسم النظام"><input className="field" value={f.system_name} maxLength={80} onChange={(e) => set('system_name', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="اسم العملة"><input className="field" value={f.currency_name} maxLength={40} onChange={(e) => set('currency_name', e.target.value)} /></Field>
            <Field label="رمز العملة"><input className="field" value={f.currency_symbol} maxLength={10} onChange={(e) => set('currency_symbol', e.target.value)} /></Field>
          </div>
          <Field label="المنطقة الزمنية" hint="تُستخدم في جميع حسابات المواعيد والتذكيرات. العراق: Asia/Baghdad (UTC+3)">
            <select className="field" dir="ltr" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="وقت التسديد الافتراضي" hint={time12(f.default_due_time)}><input type="time" className="field" value={f.default_due_time} onChange={(e) => set('default_due_time', e.target.value)} /></Field>
            <Field label="تقريب مبالغ الأقساط إلى" hint="مثال: 250 أو 1000 دينار">
              <MoneyInput value={f.rounding} onChange={(v) => set('rounding', Math.max(1, v))} />
            </Field>
          </div>
        </div>
        <SaveBar busy={busy} dirty={dirty} save={save} />
      </Card>
      <Card className="p-5 md:p-6 h-fit">
        <SectionTitle icon={theme === 'dark' ? <Moon className="size-5" /> : <Sun className="size-5" />} title="المظهر" />
        <div className="grid grid-cols-2 gap-3">
          {(['dark', 'light'] as const).map((t) => (
            <button key={t} onClick={() => theme !== t && toggle()} className={cx('rounded-2xl border-2 p-3 transition cursor-pointer', theme === t ? 'border-gold' : 'border-line hover:border-line-strong')}>
              <div className={cx('h-20 rounded-xl mb-2 p-2 flex gap-1.5', t === 'dark' ? 'bg-[#0b1020]' : 'bg-[#f6f2e9]')}>
                <div className={cx('w-1/3 rounded-lg', t === 'dark' ? 'bg-[#151c31]' : 'bg-white')} />
                <div className="grow space-y-1.5"><div className="h-3 w-2/3 rounded gold-bg" /><div className={cx('h-8 rounded-lg', t === 'dark' ? 'bg-[#151c31]' : 'bg-white')} /></div>
              </div>
              <p className="font-semibold">{t === 'dark' ? 'الوضع الليلي' : 'الوضع النهاري'}</p>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Notify() {
  const { f, set, save, busy, dirty } = useSettingsForm();
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const runNow = async () => {
    setRunning(true);
    try { const r = await api<{ summary: Record<string, number>; skipped: boolean }>('/api/cron/run', { method: 'POST' });
      const n = Object.values(r.summary).reduce((a, b) => a + b, 0);
      toast(r.skipped ? 'الإشعارات متوقفة من الإعدادات' : n ? `تم إرسال ${n} تذكير` : 'لا توجد تذكيرات مستحقة الآن', n ? 'ok' : 'info');
    } catch (e: any) { toast(e.message, 'bad'); } finally { setRunning(false); }
  };
  const dis = !f.notify_enabled;
  return (
    <div className="space-y-5">
      <PushCard />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 md:p-6">
          <SectionTitle icon={<BellRing className="size-5" />} title="تذكيرات مواعيد الأقساط" sub="يفحص الخادم الأقساط كل دقيقة بتوقيت بغداد" />
          <Toggle checked={f.notify_enabled} onChange={(v) => set('notify_enabled', v)} label="تفعيل تذكيرات الأقساط" sub="إيقافها يوقف جميع تذكيرات المواعيد" />
          <div className={cx('divide-y divide-line mt-2 transition-opacity', dis && 'opacity-50 pointer-events-none')}>
            <Toggle checked={f.remind_day_before} onChange={(v) => set('remind_day_before', v)} label="قبل الموعد بيوم" sub="تذكير مسبق قبل 24 ساعة" />
            <Toggle checked={f.remind_hour_before} onChange={(v) => set('remind_hour_before', v)} label="قبل الموعد بساعة" />
            <Toggle checked={f.remind_at_due} onChange={(v) => set('remind_at_due', v)} label="عند حلول الموعد" sub="مثال: الأحد الساعة 5:00 مساءً بالضبط" />
            <Toggle checked={f.remind_overdue} onChange={(v) => set('remind_overdue', v)} label="بعد التأخر عن الموعد" />
            {f.remind_overdue && (
              <div className="py-3 space-y-3">
                <Field label="إرسال تنبيه التأخير بعد">
                  <select className="field" value={f.overdue_after_hours} onChange={(e) => set('overdue_after_hours', Number(e.target.value))}>
                    {[1, 2, 3, 6, 12, 24, 48, 72].map((h) => <option key={h} value={h}>{h < 24 ? `${h} ساعة` : `${h / 24} يوم`} من الموعد</option>)}
                  </select>
                </Field>
                <Toggle checked={f.overdue_repeat_daily} onChange={(v) => set('overdue_repeat_daily', v)} label="تكرار تنبيه التأخير يومياً" sub="حتى تسديد القسط (بحد أقصى 30 مرة)" />
              </div>
            )}
            <div className="py-3">
              <Field label="تذكير مخصص قبل الموعد" hint="مثال: قبل 30 دقيقة أو 3 ساعات. اختر (بدون) لإيقافه">
                <select className="field" value={f.remind_custom_minutes} onChange={(e) => set('remind_custom_minutes', Number(e.target.value))}>
                  {[0, 15, 30, 120, 180, 360, 720, 2880, 4320].map((m) => <option key={m} value={m}>{m === 0 ? 'بدون' : m < 60 ? `${m} دقيقة` : m < 1440 ? `${m / 60} ساعات` : `${m / 1440} أيام`}</option>)}
                </select>
              </Field>
            </div>
          </div>
          <SaveBar busy={busy} dirty={dirty} save={save} />
        </Card>
        <Card className="p-5 md:p-6 h-fit">
          <SectionTitle icon={<BellRing className="size-5" />} title="إشعارات الأحداث" />
          <div className="divide-y divide-line">
            <Toggle checked={f.notify_payment} onChange={(v) => set('notify_payment', v)} label="عند تسجيل دفعة جديدة" />
            <Toggle checked={f.notify_completed} onChange={(v) => set('notify_completed', v)} label="عند اكتمال جميع أقساط طالب" />
            <Toggle checked={f.notify_new_student} onChange={(v) => set('notify_new_student', v)} label="عند إضافة طالب جديد" />
          </div>
          <SaveBar busy={busy} dirty={dirty} save={save} />
          <div className="mt-5 pt-5 border-t border-line">
            <p className="font-semibold">فحص فوري للأقساط</p>
            <p className="text-muted text-[13px] mt-1 mb-3">يعمل الفحص تلقائياً كل دقيقة عبر Cloudflare Cron. يمكنك تشغيله الآن يدوياً.</p>
            <Button variant="outline" loading={running} icon={<Play className="size-4.5" />} onClick={runNow}>تشغيل الفحص الآن</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function Catalog({ kind }: { kind: 'subjects' | 'grades' }) {
  const { subjects, grades, reload, settings } = useMeta();
  const toast = useToast();
  const confirm = useConfirm();
  const list: (Subject | Grade)[] = kind === 'subjects' ? subjects : grades;
  const [edit, setEdit] = useState<{ id?: number; name: string; price: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const label = kind === 'subjects' ? 'مادة' : 'صف';
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const body = { name: edit.name, default_price: edit.price };
      if (edit.id) await api(`/api/${kind}/${edit.id}`, { method: 'PUT', body: { ...body, active: (list.find((x) => x.id === edit.id) as any)?.active !== 0 } });
      else await api(`/api/${kind}`, { body });
      await reload(); setEdit(null); toast('تم الحفظ');
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const toggleActive = async (x: Subject | Grade) => {
    try { await api(`/api/${kind}/${x.id}`, { method: 'PUT', body: { name: x.name, default_price: (x as Subject).default_price ?? 0, active: !x.active } }); await reload(); }
    catch (e: any) { toast(e.message, 'bad'); }
  };
  const del = async (x: Subject | Grade) => {
    if (!(await confirm({ title: `حذف ${x.name}؟`, danger: true, confirmText: 'حذف', body: x.used ? `مرتبط بـ ${x.used} طالب، لذا لن يُحذف. يمكنك إخفاؤه بدلاً من ذلك.` : 'سيُحذف نهائياً من القائمة.' }))) return;
    try { await api(`/api/${kind}/${x.id}`, { method: 'DELETE' }); await reload(); toast('تم الحذف'); } catch (e: any) { toast(e.message, 'bad'); }
  };
  return (
    <Card className="p-5 md:p-6 h-fit">
      <SectionTitle icon={kind === 'subjects' ? <BookOpen className="size-5" /> : <GraduationCap className="size-5" />} title={kind === 'subjects' ? 'المواد الدراسية' : 'الصفوف الدراسية'}
        sub={kind === 'subjects' ? 'السعر الافتراضي اختياري ويساعد في حساب التكلفة تلقائياً' : undefined}
        action={<Button size="sm" variant="gold" icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', price: 0 })}>إضافة</Button>} />
      <ul className="divide-y divide-line">
        {list.map((x) => (
          <li key={x.id} className={cx('flex items-center gap-2 py-2.5', !x.active && 'opacity-55')}>
            <span className="grow font-semibold">{x.name}{!x.active && <Badge className="mr-2">مخفي</Badge>}</span>
            {kind === 'subjects' && (x as Subject).default_price > 0 && <span className="text-sm text-muted num">{nf((x as Subject).default_price)} {settings.currency_symbol}</span>}
            <span className="text-xs text-muted">{x.used ?? 0} طالب</span>
            <IconButton label={x.active ? 'إخفاء' : 'إظهار'} onClick={() => toggleActive(x)}>{x.active ? <Eye className="size-4.5" /> : <EyeOff className="size-4.5" />}</IconButton>
            <IconButton label="تعديل" onClick={() => setEdit({ id: x.id, name: x.name, price: (x as Subject).default_price ?? 0 })}><Pencil className="size-4.5" /></IconButton>
            <IconButton label="حذف" className="text-bad hover:bg-bad-bg" onClick={() => del(x)}><Trash2 className="size-4.5" /></IconButton>
          </li>
        ))}
      </ul>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="sm" title={edit?.id ? `تعديل ${label}` : `إضافة ${label}`}
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>إلغاء</Button><Button variant="gold" loading={busy} onClick={save}>حفظ</Button></>}>
        {edit && <div className="space-y-4">
          <Field label="الاسم"><input className="field" autoFocus value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          {kind === 'subjects' && <Field label="السعر الافتراضي (اختياري)"><MoneyInput value={edit.price} onChange={(v) => setEdit({ ...edit, price: v })} suffix={settings.currency_symbol} /></Field>}
        </div>}
      </Modal>
    </Card>
  );
}

function Password() {
  const toast = useToast();
  const [f, setF] = useState({ current: '', password: '', password2: '' });
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (f.password !== f.password2) return setErr({ msg: 'كلمتا المرور غير متطابقتين', field: 'password2' });
    setBusy(true);
    try { await api('/api/auth/password', { body: { current: f.current, password: f.password } }); toast('تم تغيير كلمة المرور. تم تسجيل الخروج من الأجهزة الأخرى'); setF({ current: '', password: '', password2: '' }); }
    catch (e: any) { setErr({ msg: e.message, field: e.field }); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5 md:p-6 h-fit">
      <SectionTitle icon={<KeyRound className="size-5" />} title="تغيير كلمة المرور" />
      <form onSubmit={save} className="space-y-4">
        <Field label="كلمة المرور الحالية" error={err?.field === 'current' ? err.msg : undefined}><input type="password" className="field" dir="ltr" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required /></Field>
        <Field label="كلمة المرور الجديدة" hint="8 أحرف على الأقل" error={err?.field === 'password' ? err.msg : undefined}><input type="password" className="field" dir="ltr" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
        <Field label="تأكيد كلمة المرور الجديدة" error={err?.field === 'password2' ? err.msg : undefined}><input type="password" className="field" dir="ltr" autoComplete="new-password" value={f.password2} onChange={(e) => setF({ ...f, password2: e.target.value })} required /></Field>
        {err && !err.field && <p className="rounded-xl bg-bad-bg text-bad px-4 py-3 text-sm">{err.msg}</p>}
        <Button type="submit" variant="gold" loading={busy} icon={<ShieldCheck className="size-5" />}>تحديث كلمة المرور</Button>
      </form>
    </Card>
  );
}

function Admins() {
  const { admin } = useMeta();
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const load = () => api<{ admins: any[] }>('/api/admins').then((r) => setList(r.admins));
  useEffect(() => { load(); }, []);
  const add = async () => {
    setBusy(true);
    try { await api('/api/admins', { body: f }); toast('تمت إضافة المدير'); setOpen(false); setF({ name: '', username: '', password: '' }); load(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const del = async (a: any) => {
    if (!(await confirm({ title: `حذف حساب ${a.name}؟`, danger: true, confirmText: 'حذف الحساب', body: 'لن يتمكن هذا المستخدم من الدخول بعد الآن.' }))) return;
    try { await api(`/api/admins/${a.id}`, { method: 'DELETE' }); load(); toast('تم حذف الحساب'); } catch (e: any) { toast(e.message, 'bad'); }
  };
  return (
    <Card className="p-5 md:p-6 h-fit">
      <SectionTitle icon={<Users className="size-5" />} title="حسابات الإدارة" sub="أضف مدراء آخرين للوصول إلى النظام"
        action={admin.role === 'owner' ? <Button size="sm" variant="gold" icon={<UserPlus className="size-4" />} onClick={() => setOpen(true)}>إضافة</Button> : undefined} />
      <ul className="divide-y divide-line">
        {list.map((a) => (
          <li key={a.id} className="flex items-center gap-3 py-3">
            <span className="size-10 rounded-full bg-surface-3 grid place-items-center font-bold text-gold">{a.name.slice(0, 1)}</span>
            <div className="grow min-w-0">
              <p className="font-semibold">{a.name} {a.id === admin.id && <Badge tone="gold">أنت</Badge>}</p>
              <p className="text-[13px] text-muted"><span dir="ltr">@{a.username}</span> · {a.role === 'owner' ? 'مالك' : 'مدير'} · {a.last_login_at ? `آخر دخول ${ago(a.last_login_at)}` : 'لم يسجل الدخول بعد'}</p>
            </div>
            {admin.role === 'owner' && a.role !== 'owner' && <IconButton label="حذف" className="text-bad hover:bg-bad-bg" onClick={() => del(a)}><Trash2 className="size-4.5" /></IconButton>}
          </li>
        ))}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title="إضافة مدير جديد" icon={<UserPlus className="size-5" />}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>إلغاء</Button><Button variant="gold" loading={busy} onClick={add}>إضافة</Button></>}>
        <div className="space-y-4">
          <Field label="الاسم"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="اسم المستخدم" hint="أحرف إنجليزية وأرقام"><input className="field" dir="ltr" autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
          <Field label="كلمة المرور" hint="8 أحرف على الأقل"><input type="password" className="field" dir="ltr" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </div>
      </Modal>
    </Card>
  );
}

function DataTools() {
  const { reload } = useMeta();
  const toast = useToast();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const stamp = new Date().toISOString().slice(0, 10);

  const build = async () => {
    const b = await api<any>('/api/backup');
    const t = b.tables;
    const grade = new Map(t.grades.map((g: any) => [g.id, g.name]));
    const subj = new Map(t.subjects.map((s: any) => [s.id, s.name]));
    const st = new Map(t.students.map((s: any) => [s.id, s]));
    const subjOf = (id: number) => t.student_subjects.filter((x: any) => x.student_id === id).map((x: any) => subj.get(x.subject_id)).join('، ');
    const nextOf = (id: number) => t.installments.filter((i: any) => i.student_id === id && !i.is_paid).sort((a: any, b: any) => a.due_at - b.due_at)[0];
    const students = {
      name: 'الطلاب',
      headers: ['الرقم', 'اسم الطالب', 'رقم الهاتف', 'الصف', 'المواد', 'التكلفة الكلية', 'التخفيض', 'التكلفة النهائية', 'المدفوع', 'المتبقي', 'عدد الأقساط', 'القسط الأول', 'أول دفعة', 'التكرار', 'يوم التسديد', 'الوقت', 'القسط القادم', 'مبلغ القسط القادم', 'الحالة', 'مؤرشف', 'ملاحظات'],
      rows: t.students.map((s: any): Cell[] => {
        const n = nextOf(s.id);
        return [s.id, s.name, s.phone, grade.get(s.grade_id) as string ?? '', subjOf(s.id), s.total_cost, s.discount, s.final_cost, s.paid_total, s.final_cost - s.paid_total, s.installments_count,
          s.first_amount, s.first_due_date, (FREQ_LABEL as any)[s.frequency], WEEKDAYS[s.pay_weekday], s.due_time, n ? n.due_date : '', n ? n.amount - n.paid_amount : '',
          (STATUS_LABEL as any)[s.status], s.archived_at ? 'نعم' : 'لا', s.notes];
      }),
    };
    const inst = {
      name: 'الأقساط',
      headers: ['الطالب', 'رقم القسط', 'المبلغ', 'المدفوع', 'المتبقي', 'تاريخ الاستحقاق', 'الوقت', 'الحالة', 'تاريخ السداد', 'ملاحظة'],
      rows: t.installments.map((i: any): Cell[] => [(st.get(i.student_id) as any)?.name, i.seq, i.amount, i.paid_amount, i.amount - i.paid_amount, i.due_date, i.due_time, i.is_paid ? 'مدفوع' : i.paid_amount ? 'جزئي' : 'غير مدفوع', i.paid_at ?? '', i.note]),
    };
    const pays = {
      name: 'الدفعات',
      headers: ['الطالب', 'المبلغ', 'تاريخ الدفع', 'الطريقة', 'ملاحظة'],
      rows: t.payments.sort((a: any, b: any) => b.paid_on.localeCompare(a.paid_on)).map((p: any): Cell[] => [(st.get(p.student_id) as any)?.name, p.amount, p.paid_on, METHOD_LABEL[p.method] ?? p.method, p.note]),
    };
    return { b, students, inst, pays };
  };
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(null); } };

  const restore = async (file: File) => {
    let data: any;
    try { data = JSON.parse(await file.text()); } catch { return toast('الملف ليس نسخة احتياطية صالحة', 'bad'); }
    if (data?.app !== 'tuition-manager') return toast('الملف ليس نسخة احتياطية من هذا النظام', 'bad');
    const n = data.tables?.students?.length ?? 0;
    if (!(await confirm({ title: 'استعادة النسخة الاحتياطية؟', danger: true, confirmText: 'استعادة واستبدال البيانات',
      body: <>سيتم <b>استبدال جميع البيانات الحالية</b> (الطلاب، الأقساط، الدفعات، الإعدادات) بمحتوى النسخة المؤرخة {data.exported_at?.slice(0, 10)} والتي تحتوي {n} طالب. حسابات الإدارة لن تتأثر. يُنصح بتنزيل نسخة احتياطية من البيانات الحالية أولاً.</> }))) return;
    await run('restore', async () => { const r = await api<{ rows: number }>('/api/restore', { body: data }); await reload(); toast(`تمت الاستعادة بنجاح (${r.rows} سجل)`); });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Card className="p-5 md:p-6">
        <SectionTitle icon={<FileSpreadsheet className="size-5" />} title="تصدير البيانات" sub="الطلاب والأقساط والدفعات" />
        <div className="grid sm:grid-cols-2 gap-3">
          <Button variant="gold" loading={busy === 'xlsx'} icon={<FileSpreadsheet className="size-5" />} onClick={() => run('xlsx', async () => { const { students, inst, pays } = await build(); exportXLSX([students, inst, pays], `students-${stamp}.xlsx`); toast('تم تصدير ملف Excel'); })}>تصدير Excel</Button>
          <Button variant="outline" loading={busy === 'csv'} icon={<Download className="size-5" />} onClick={() => run('csv', async () => { const { students } = await build(); exportCSV(students.headers, students.rows, `students-${stamp}.csv`); toast('تم تصدير ملف CSV'); })}>تصدير CSV (الطلاب)</Button>
        </div>
        <p className="text-muted text-[13px] mt-3">ملف Excel يحتوي ثلاث أوراق: الطلاب، الأقساط، الدفعات — مع اتجاه من اليمين لليسار.</p>
      </Card>
      <Card className="p-5 md:p-6">
        <SectionTitle icon={<Database className="size-5" />} title="النسخ الاحتياطي والاستعادة" />
        <div className="grid sm:grid-cols-2 gap-3">
          <Button variant="gold" loading={busy === 'backup'} icon={<Download className="size-5" />} onClick={() => run('backup', async () => { const b = await api('/api/backup'); downloadJSON(b, `backup-${stamp}.json`); toast('تم تنزيل النسخة الاحتياطية'); })}>تنزيل نسخة احتياطية</Button>
          <Button variant="outline" loading={busy === 'restore'} icon={<Upload className="size-5" />} onClick={() => fileRef.current?.click()}>استعادة من ملف</Button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} />
        <p className="text-muted text-[13px] mt-3">البيانات محفوظة بشكل دائم في قاعدة بيانات Cloudflare D1. النسخة الاحتياطية إضافية لحمايتك. آخر تحديث: {dateLong(stamp)}</p>
      </Card>
    </div>
  );
}
