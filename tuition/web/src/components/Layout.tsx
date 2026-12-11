import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Bell, BookOpen, CalendarClock, GraduationCap, LayoutDashboard, LogOut, Moon, Plus, Settings as Cog, Sun, Users } from 'lucide-react';
import { useMeta, useTheme } from '../lib/store';
import { api } from '../lib/api';
import { cx, IconButton } from './ui';

const NAV = [
  { to: '/', label: 'الرئيسية', icon: LayoutDashboard, end: true },
  { to: '/students', label: 'الطلاب', icon: Users },
  { to: '/installments', label: 'الأقساط', icon: CalendarClock },
  { to: '/subjects', label: 'المواد الدراسية', icon: BookOpen },
  { to: '/notifications', label: 'الإشعارات', icon: Bell },
  { to: '/settings', label: 'الإعدادات', icon: Cog },
];

export function Logo({ size = 44 }: { size?: number }) {
  return <img src="/icons/icon.svg" alt="" width={size} height={size} className="rounded-[30%] shadow-[0_10px_30px_-10px_rgba(201,155,60,.6)]" />;
}

export default function Layout() {
  const { settings, admin, unread } = useMeta();
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const nav = useNavigate();
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); location.href = '/'; };

  return (
    <div className="min-h-dvh md:pr-[280px]">
      {/* ---------- desktop sidebar ---------- */}
      <aside className="hidden md:flex fixed inset-y-0 right-0 w-[280px] flex-col p-5 z-30">
        <div className="card glass h-full flex flex-col p-4">
          <div className="flex items-center gap-3 px-2 pt-2 pb-6">
            <Logo />
            <div className="min-w-0">
              <p className="font-display font-bold text-[17px] leading-tight gold-text truncate">{settings.system_name}</p>
              <p className="text-muted text-xs mt-0.5">لوحة الإدارة</p>
            </div>
          </div>
          <button onClick={() => nav('/students/new')}
            className="gold-bg h-12 rounded-2xl font-bold flex items-center justify-center gap-2 mb-5 transition hover:brightness-105 active:scale-[.98] cursor-pointer shadow-[0_12px_30px_-12px_rgba(201,155,60,.8)]">
            <Plus className="size-5" /> إضافة طالب جديد
          </button>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => cx('relative flex items-center gap-3 h-12 px-4 rounded-2xl font-semibold transition-colors',
                  isActive ? 'text-ink' : 'text-muted hover:text-ink hover:bg-surface-3/50')}>
                {({ isActive }) => (<>
                  {isActive && <motion.span layoutId="side-active" className="absolute inset-0 rounded-2xl bg-surface-3 border border-line" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  {isActive && <motion.span layoutId="side-bar" className="absolute right-0 top-3 bottom-3 w-1 rounded-full gold-bg" />}
                  <n.icon className={cx('relative size-5', isActive && 'text-gold')} />
                  <span className="relative">{n.label}</span>
                  {n.to === '/notifications' && unread > 0 && <span className="relative mr-auto text-[11px] font-bold min-w-6 h-6 px-1.5 rounded-full grid place-items-center bg-bad text-white">{unread > 99 ? '99+' : unread}</span>}
                </>)}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto pt-4 border-t border-line">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="size-10 rounded-full bg-surface-3 grid place-items-center font-bold text-gold">{admin.name.slice(0, 1)}</div>
              <div className="min-w-0 grow">
                <p className="font-semibold truncate">{admin.name}</p>
                <p className="text-muted text-xs">{admin.role === 'owner' ? 'مالك النظام' : 'مدير'}</p>
              </div>
              <IconButton label={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'} onClick={toggle}>{theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}</IconButton>
              <IconButton label="تسجيل الخروج" onClick={logout}><LogOut className="size-5" /></IconButton>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------- mobile top bar ---------- */}
      <header className="md:hidden sticky top-0 z-30 glass border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center gap-3 h-16 px-4">
          <Logo size={36} />
          <p className="font-display font-bold text-[17px] gold-text truncate grow">{settings.system_name}</p>
          <IconButton label={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'} onClick={toggle}>{theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}</IconButton>
          <IconButton label="المواد الدراسية" onClick={() => nav('/subjects')}><BookOpen className="size-5" /></IconButton>
          <IconButton label="الإشعارات" onClick={() => nav('/notifications')} className="relative">
            <Bell className="size-5" />
            {unread > 0 && <span className="absolute top-1.5 left-1.5 min-w-4 h-4 px-1 rounded-full bg-bad text-white text-[10px] font-bold grid place-items-center">{unread > 9 ? '9+' : unread}</span>}
          </IconButton>
          <IconButton label="تسجيل الخروج" onClick={logout}><LogOut className="size-5" /></IconButton>
        </div>
      </header>

      <main className="px-4 md:px-8 pt-5 md:pt-9 pb-32 md:pb-12 max-w-[1400px] mx-auto">
        <motion.div key={loc.pathname} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: .3, ease: [.2, .7, .2, 1] }}>
          <Outlet />
        </motion.div>
      </main>

      {/* ---------- mobile bottom nav ---------- */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 glass border-t border-line safe-bottom">
        <div className="grid grid-cols-5 h-[68px] relative">
          {NAV.slice(0, 2).map((n) => <BottomItem key={n.to} {...n} />)}
          <div className="grid place-items-center">
            <button onClick={() => nav('/students/new')} aria-label="إضافة طالب جديد"
              className="gold-bg size-14 -mt-7 rounded-[20px] grid place-items-center shadow-[0_14px_30px_-10px_rgba(201,155,60,.9)] active:scale-95 transition border-4 border-[var(--bg)]">
              <Plus className="size-6" />
            </button>
          </div>
          {[NAV[2], NAV[5]].map((n) => <BottomItem key={n.to} {...n} />)}
        </div>
      </nav>
    </div>
  );
}

function BottomItem({ to, label, icon: Icon, end }: { to: string; label: string; icon: any; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors', isActive ? 'text-gold' : 'text-muted')}>
      {({ isActive }) => (<>
        <span className="relative">
          {isActive && <motion.span layoutId="bottom-dot" className="absolute -inset-x-3 -inset-y-1.5 rounded-xl bg-[color-mix(in_oklab,var(--gold)_14%,transparent)]" />}
          <Icon className="relative size-[22px]" />
        </span>
        {label}
      </>)}
    </NavLink>
  );
}

export { GraduationCap };
