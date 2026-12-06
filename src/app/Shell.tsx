import { History, Home, Lock, Mic, Moon, Settings, Sun, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cx, IconButton } from '../ui/kit';
import { useStore } from './store';
import { useRegisterSW } from 'virtual:pwa-register/react';

function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="size-9" aria-hidden>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="oklch(0.22 0.06 265)" stroke="oklch(0.8 0.12 85)" strokeWidth="1.5" />
      <path d="M20 9a5 5 0 0 1 5 5v6a5 5 0 0 1-10 0v-6a5 5 0 0 1 5-5Z" fill="oklch(0.8 0.12 85)" />
      <path d="M12.5 19.5a7.5 7.5 0 0 0 15 0M20 27v4m-4.5 0h9" fill="none" stroke="oklch(0.8 0.12 85)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

const TABS = [
  { to: '/', label: 'الرئيسية', icon: Home, end: true },
  { to: '/students', label: 'الطلاب', icon: Users },
  { to: '/voice', label: 'صوت', icon: Mic, primary: true },
  { to: '/log', label: 'السجل', icon: History },
  { to: '/settings', label: 'الإعدادات', icon: Settings },
];

function UpdatePrompt() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW();
  if (!need) return null;
  return (
    <div className="fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl p-3 glass elev-2">
      <span className="flex-1 text-[0.95rem]">يتوفر إصدار أحدث من التطبيق.</span>
      <button className="press rounded-xl bg-gold px-4 py-2 font-semibold text-[oklch(0.2_0.05_265)]" onClick={() => updateServiceWorker(true)}>تحديث</button>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { settings, updateSettings, lockEnabled, lockNow } = useStore();
  const loc = useLocation();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [loc.pathname]);
  const dark = document.documentElement.classList.contains('dark');

  return (
    <div className="mx-auto min-h-dvh max-w-2xl">
      <header className="sticky top-0 z-30 flex items-center gap-2 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 glass">
        <NavLink to="/" className="flex items-center gap-2.5" aria-label="الرئيسية">
          <Logo />
          <span className="leading-tight">
            <span className="block font-display text-[1.05rem] font-bold text-ink">مساعد <bdi>EMIS Epic</bdi></span>
            <span className="block text-[0.75rem] text-ink-3">{online ? 'المعالجة على جهازك' : 'دون اتصال — الوظائف المحلية تعمل'}</span>
          </span>
        </NavLink>
        <div className="ms-auto flex items-center">
          <IconButton label={dark ? 'الوضع الفاتح' : 'الوضع الداكن'} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}>
            {dark ? <Sun className="size-5" strokeWidth={1.75} /> : <Moon className="size-5" strokeWidth={1.75} />}
          </IconButton>
          {lockEnabled && <IconButton label="قفل الآن" onClick={lockNow}><Lock className="size-5" strokeWidth={1.75} /></IconButton>}
        </div>
        <span className="hidden">{settings.theme}</span>
      </header>

      <main className="px-4 pt-3 pb-[calc(7rem+env(safe-area-inset-bottom))]">{children}</main>

      <nav aria-label="التنقل الرئيسي" className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-end justify-around rounded-[1.75rem] px-1 pt-1.5 pb-1 glass elev-2">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end}
              className={({ isActive }) => cx('press flex min-h-14 min-w-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[0.72rem] font-medium',
                t.primary ? 'text-ink' : isActive ? 'text-gold-ink' : 'text-ink-3')}>
              {({ isActive }) => t.primary ? (
                <>
                  <span className="-mt-6 grid size-14 place-items-center rounded-full bg-gold text-[oklch(0.2_0.05_265)] elev-2 ring-4 ring-canvas">
                    <t.icon className="size-6" strokeWidth={2} />
                  </span>
                  <span className={isActive ? 'text-gold-ink' : 'text-ink-3'}>{t.label}</span>
                </>
              ) : (
                <>
                  <t.icon className="size-[1.45rem]" strokeWidth={isActive ? 2 : 1.6} />
                  <span>{t.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
      <UpdatePrompt />
    </div>
  );
}
