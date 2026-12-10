import { useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound, Lock, ShieldCheck, User, Eye, EyeOff, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { Button, Field } from '../components/ui';
import { Logo } from '../components/Layout';

export default function Login({ setup, onDone }: { setup: boolean; onDone: () => void }) {
  const [f, setF] = useState({ username: '', password: '', password2: '', name: '', token: '' });
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (setup && f.password !== f.password2) return setErr({ msg: 'كلمتا المرور غير متطابقتين', field: 'password2' });
    setBusy(true);
    try {
      if (setup) await api('/api/auth/setup', { body: { token: f.token, username: f.username, name: f.name, password: f.password } });
      else await api('/api/auth/login', { body: { username: f.username, password: f.password } });
      onDone();
    } catch (e: any) { setErr({ msg: e.message, field: e.field }); } finally { setBusy(false); }
  };

  return (
    <div className="min-h-dvh grid lg:grid-cols-[1.1fr_1fr]">
      {/* decorative panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-14 overflow-hidden bg-[#0a0e1c] text-white">
        <div className="absolute inset-0 opacity-90" style={{ background: 'radial-gradient(900px 500px at 80% 0%, rgba(226,189,98,.28), transparent 60%), radial-gradient(700px 500px at 0% 100%, rgba(80,110,220,.22), transparent 60%)' }} />
        <svg className="absolute -left-40 -bottom-40 w-[700px] opacity-[.07]" viewBox="0 0 200 200"><circle cx="100" cy="100" r="98" fill="none" stroke="#e2bd62" strokeWidth=".6" /><circle cx="100" cy="100" r="70" fill="none" stroke="#e2bd62" strokeWidth=".6" /><circle cx="100" cy="100" r="42" fill="none" stroke="#e2bd62" strokeWidth=".6" /></svg>
        <div className="relative flex items-center gap-4"><Logo size={56} /><span className="font-display text-2xl font-bold gold-text">إدارة الطلاب والأقساط</span></div>
        <motion.div className="relative" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .15, duration: .6 }}>
          <h2 className="font-display text-5xl leading-[1.35] font-bold">تابع طلابك وأقساطهم<br /><span className="gold-text">بهدوء وثقة.</span></h2>
          <p className="mt-6 text-white/60 text-lg max-w-md leading-8">حساب تلقائي للمبالغ، جدولة مرنة للأقساط، وتنبيهات تصلك في موعدها حتى والموقع مغلق.</p>
          <div className="mt-10 flex gap-6 text-white/70">
            {['حماية كاملة للبيانات', 'إشعارات فورية', 'توقيت بغداد'].map((t) => (
              <span key={t} className="flex items-center gap-2"><Sparkles className="size-4 text-[#e2bd62]" />{t}</span>))}
          </div>
        </motion.div>
        <p className="relative text-white/35 text-sm">© {new Date().getFullYear()} — نظام إدارة التدريس الخصوصي</p>
      </div>

      {/* form */}
      <div className="flex items-center justify-center p-5 md:p-10">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5, ease: [.2, .7, .2, 1] }}
          className="card w-full max-w-[440px] p-7 md:p-9">
          <div className="lg:hidden flex justify-center mb-5"><Logo size={64} /></div>
          <div className="mb-7 text-center lg:text-right">
            <h1 className="font-display text-3xl font-bold">{setup ? 'إعداد النظام لأول مرة' : 'أهلاً بعودتك'}</h1>
            <p className="text-muted mt-2">{setup ? 'أنشئ حساب مالك النظام. ستحتاج رمز الإعداد السري.' : 'سجّل الدخول للوصول إلى لوحة الإدارة'}</p>
          </div>
          <div className="space-y-4">
            {setup && (<>
              <Field label="رمز الإعداد" error={err?.field === 'token' ? err.msg : undefined} hint="الرمز السري المحفوظ في إعدادات Cloudflare (SETUP_TOKEN)">
                <IconInput icon={<ShieldCheck />} value={f.token} onChange={set('token')} autoComplete="off" dir="ltr" required />
              </Field>
              <Field label="الاسم الكامل" error={err?.field === 'name' ? err.msg : undefined}>
                <IconInput icon={<User />} value={f.name} onChange={set('name')} required />
              </Field>
            </>)}
            <Field label="اسم المستخدم" error={err?.field === 'username' ? err.msg : undefined} hint={setup ? 'أحرف إنجليزية وأرقام فقط' : undefined}>
              <IconInput icon={<User />} value={f.username} onChange={set('username')} autoComplete="username" dir="ltr" autoCapitalize="none" required />
            </Field>
            <Field label="كلمة المرور" error={err?.field === 'password' ? err.msg : undefined} hint={setup ? '8 أحرف على الأقل' : undefined}>
              <div className="relative">
                <IconInput icon={<Lock />} type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={setup ? 'new-password' : 'current-password'} dir="ltr" required />
                <button type="button" onClick={() => setShow(!show)} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="إظهار كلمة المرور">{show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button>
              </div>
            </Field>
            {setup && (
              <Field label="تأكيد كلمة المرور" error={err?.field === 'password2' ? err.msg : undefined}>
                <IconInput icon={<KeyRound />} type={show ? 'text' : 'password'} value={f.password2} onChange={set('password2')} autoComplete="new-password" dir="ltr" required />
              </Field>
            )}
          </div>
          {err && !['token', 'name', 'username', 'password', 'password2'].includes(err.field || '') && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-xl bg-bad-bg text-bad px-4 py-3 text-sm font-medium">{err.msg}</motion.p>
          )}
          <Button type="submit" variant="gold" size="lg" loading={busy} className="w-full mt-7">{setup ? 'إنشاء الحساب والدخول' : 'تسجيل الدخول'}</Button>
        </motion.form>
      </div>
    </div>
  );
}

function IconInput({ icon, ...p }: { icon: React.ReactElement } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted [&>svg]:size-[18px]">{icon}</span>
      <input {...p} className="field pr-11 text-right" style={{ direction: 'ltr', textAlign: 'right' }} />
    </div>
  );
}
