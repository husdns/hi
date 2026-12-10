import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Admin, type Grade, type Settings, type Subject } from './api';

interface Meta { settings: Settings; subjects: Subject[]; grades: Grade[]; admin: Admin; vapidPublicKey: string | null }
interface MetaCtx extends Meta { reload: () => Promise<void>; unread: number; refreshUnread: () => void }
const Ctx = createContext<MetaCtx | null>(null);
export function useMeta() { const c = useContext(Ctx); if (!c) throw new Error('meta'); return c; }

export function MetaProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [unread, setUnread] = useState(0);
  const reload = useCallback(async () => { setMeta(await api<Meta>('/api/meta')); }, []);
  const refreshUnread = useCallback(() => { api<{ unread: number }>('/api/notifications/unread').then((r) => setUnread(r.unread)).catch(() => {}); }, []);
  useEffect(() => { reload().catch(() => {}); refreshUnread(); }, [reload, refreshUnread]);
  useEffect(() => {
    const t = setInterval(refreshUnread, 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') refreshUnread(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [refreshUnread]);
  useEffect(() => { if (meta) document.title = meta.settings.system_name; }, [meta]);
  if (!meta) return <>{fallback}</>;
  return <Ctx.Provider value={{ ...meta, reload, unread, refreshUnread }}>{children}</Ctx.Provider>;
}

// ---------- theme ----------
export function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (document.documentElement.dataset.theme as any) || 'dark');
  const toggle = useCallback(() => {
    setTheme((t) => {
      const n = t === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = n;
      try { localStorage.setItem('theme', n); } catch { /* private mode */ }
      document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', n === 'dark' ? '#0b1020' : '#f7f3ea'));
      return n;
    });
  }, []);
  return { theme, toggle };
}

/** Small data-loading hook with reload. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await fn()); setError(null); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}
