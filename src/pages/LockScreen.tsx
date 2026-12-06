import { Delete, Lock } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../app/store';
import { cx } from '../ui/kit';

export function LockScreen() {
  const { unlock } = useStore();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (p: string) => {
    setBusy(true);
    const ok = await unlock(p);
    setBusy(false);
    if (!ok) { setErr(true); setPin(''); navigator.vibrate?.(80); }
  };
  const press = (d: string) => {
    if (busy) return;
    setErr(false);
    const next = (pin + d).slice(0, 8);
    setPin(next);
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6">
      <span className="grid size-16 place-items-center rounded-3xl bg-gold-soft text-gold-ink"><Lock className="size-7" strokeWidth={1.75} /></span>
      <h1 className="mt-4 font-display text-2xl font-bold">التطبيق مقفل</h1>
      <p className="mt-1 text-center text-ink-3">أدخل الرمز السري لفتح بيانات الطلاب المشفّرة على هذا الجهاز.</p>
      <div className={cx('mt-6 flex h-6 items-center gap-3', err && 'animate-[shake_0.3s]')} aria-live="polite" aria-label={`${pin.length} أرقام`}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <span key={i} className={cx('size-3.5 rounded-full transition-colors duration-150', i < pin.length ? 'bg-gold' : 'bg-line')} />
        ))}
      </div>
      <p className="mt-2 h-6 text-bad" role="alert">{err ? 'الرمز غير صحيح' : ''}</p>
      <div className="mt-4 grid w-full grid-cols-3 gap-3" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} className="press h-16 rounded-2xl bg-surface text-2xl font-semibold elev-1 tnum">{d}</button>
        ))}
        <button onClick={() => setPin((p) => p.slice(0, -1))} aria-label="مسح" className="press grid h-16 place-items-center rounded-2xl text-ink-2"><Delete className="size-6" strokeWidth={1.75} /></button>
        <button onClick={() => press('0')} className="press h-16 rounded-2xl bg-surface text-2xl font-semibold elev-1">0</button>
        <button onClick={() => submit(pin)} disabled={pin.length < 4 || busy} className="press h-16 rounded-2xl bg-gold font-semibold text-[oklch(0.2_0.05_265)] disabled:opacity-40">{busy ? '…' : 'فتح'}</button>
      </div>
    </div>
  );
}
