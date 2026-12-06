import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from '../core/db';
import { mergeSchema, STAFF_FIELDS, STUDENT_FIELDS, type FieldDef, type RecordKind } from '../core/schema';
import { findDuplicates, kindOf, touch } from '../core/students';
import { DEFAULT_SETTINGS, type LogEntry, type Settings, type Student } from '../core/types';

export interface Toast { id: number; text: string; tone: 'ok' | 'warn' | 'bad' | 'info'; action?: { label: string; run: () => void } }

interface Store {
  ready: boolean;
  locked: boolean;
  lockEnabled: boolean;
  settings: Settings;
  /** student schema (kept for existing callers) */
  schema: FieldDef[];
  schemaFor: (kind: RecordKind | undefined) => FieldDef[];
  /** every record on the device (students and staff) */
  students: Student[];
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  saveStudent: (s: Student, opts?: { keepReview?: boolean; quiet?: boolean }) => Promise<Student>;
  saveMany: (list: Student[]) => Promise<void>;
  removeStudent: (id: string) => Promise<void>;
  removeMany: (ids: string[]) => Promise<void>;
  log: (e: Omit<LogEntry, 'at'>) => void;
  toast: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  duplicatesOf: (s: Student) => ReturnType<typeof findDuplicates>;
  unlock: (pin: string) => Promise<boolean>;
  lockNow: () => void;
  refreshLock: () => Promise<void>;
  reload: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

function applyTheme(t: Settings['theme']) {
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0a1226' : '#f8f5ee');
  try { localStorage.setItem('emis-theme', t); } catch { /* private mode */ }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [students, setStudents] = useState<Student[]>([]);
  const [lockEnabled, setLockEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const schema = useMemo(() => mergeSchema(STUDENT_FIELDS, settings.extraFields, settings.fieldOverrides), [settings.extraFields, settings.fieldOverrides]);
  const staffSchema = useMemo(() => mergeSchema(STAFF_FIELDS, settings.staffExtraFields ?? [], settings.staffFieldOverrides ?? {}), [settings.staffExtraFields, settings.staffFieldOverrides]);
  const schemaFor = useCallback((k: RecordKind | undefined) => (k === 'staff' ? staffSchema : schema), [schema, staffSchema]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 6000 : 3200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const log = useCallback((e: Omit<LogEntry, 'at'>) => { db.addLog(e).catch(() => {}); }, []);

  const reload = useCallback(async () => {
    setStudents(await db.listStudents());
  }, []);

  const refreshLock = useCallback(async () => {
    const meta = await db.getLockMeta();
    setLockEnabled(!!meta);
    setLocked(!!meta && !db.isUnlocked());
  }, []);

  useEffect(() => {
    (async () => {
      const s = await db.loadSettings();
      setSettings(s);
      applyTheme(s.theme);
      await refreshLock();
      await reload();
      setReady(true);
    })();
  }, [refreshLock, reload]);

  useEffect(() => {
    if (settings.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const fn = () => applyTheme('system');
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [settings.theme]);

  const lockNow = useCallback(() => {
    db.lockSession();
    setStudents([]);
    setLocked(true);
  }, []);

  // auto-lock after inactivity / when the app goes to background for long
  useEffect(() => {
    if (!lockEnabled || locked) return;
    let t: ReturnType<typeof setTimeout>;
    const ms = Math.max(1, settings.autoLockMinutes) * 60_000;
    const arm = () => { clearTimeout(t); t = setTimeout(lockNow, ms); };
    const evs = ['pointerdown', 'keydown', 'visibilitychange'] as const;
    evs.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => { clearTimeout(t); evs.forEach((e) => window.removeEventListener(e, arm)); };
  }, [lockEnabled, locked, settings.autoLockMinutes, lockNow]);

  const unlock = useCallback(async (pin: string) => {
    const ok = await db.tryUnlock(pin);
    if (ok) { setLocked(false); await reload(); }
    return ok;
  }, [reload]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      db.saveSettings(next).catch(() => {});
      if (patch.theme) applyTheme(patch.theme);
      return next;
    });
  }, []);

  const saveStudent = useCallback(async (s: Student, opts: { keepReview?: boolean; quiet?: boolean } = {}) => {
    const exists = students.some((x) => x.id === s.id);
    const next = touch(s, schemaFor(kindOf(s)), { keepReview: opts.keepReview });
    await db.putStudent(next);
    setStudents((list) => (exists ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]));
    if (!opts.quiet) log({ action: exists ? 'student.update' : 'student.create', studentId: next.id });
    return next;
  }, [students, schemaFor, log]);

  const saveMany = useCallback(async (list: Student[]) => {
    await db.putStudents(list);
    setStudents((cur) => {
      const map = new Map(cur.map((x) => [x.id, x]));
      list.forEach((x) => map.set(x.id, x));
      return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
    });
  }, []);

  const removeStudent = useCallback(async (id: string) => {
    await db.deleteStudent(id);
    setStudents((l) => l.filter((x) => x.id !== id));
    log({ action: 'student.delete', studentId: id });
  }, [log]);

  const removeMany = useCallback(async (ids: string[]) => {
    for (const id of ids) await db.deleteStudent(id);
    setStudents((l) => l.filter((x) => !ids.includes(x.id)));
    log({ action: 'student.delete', count: ids.length });
  }, [log]);

  const duplicatesOf = useCallback((s: Student) => findDuplicates(s, students), [students]);

  const value: Store = {
    ready, locked, lockEnabled, settings, schema, schemaFor, students, updateSettings, saveStudent, saveMany, removeStudent, removeMany,
    log, toast, toasts, dismissToast, duplicatesOf, unlock, lockNow, refreshLock, reload,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
