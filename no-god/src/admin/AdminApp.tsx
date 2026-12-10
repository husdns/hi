import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, BellRing, Check, ChevronLeft, ChevronRight, KeyRound, LoaderCircle, Lock, LogOut, Power, RefreshCw,
  ScrollText, Send, Settings2, Trash2, TriangleAlert, Users,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import { Wordmark } from "../components/Logo";

type Overview = {
  subscribers: { total: number; active: number; paused: number };
  totals: { sent: number; failed: number };
  last24h: { sent: number; failed: number; removed: number } | null;
  lastRunAt: number | null;
  settings: { title: string; body: string; icon: string; badge: string; image: string; url: string; enabled: boolean };
  vapidConfigured: boolean;
};
type Sub = {
  id: number; service: string; endpointTail: string; user_agent: string | null; active: number;
  created_at: number; last_success_at: number | null; failure_count: number; sent_count: number;
};
type Log = { id: number; created_at: number; level: "info" | "warn" | "error"; kind: string; message: string; sent: number; failed: number; removed: number; details: string | null };
type Summary = { attempted: number; sent: number; failed: number; removed: number };

const fmtDate = (t: number | null | undefined) =>
  t ? new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "medium" }).format(new Date(t * 1000)) : "—";
const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

function useToast() {
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  return { toast, ok: (text: string) => setToast({ kind: "ok", text }), err: (e: unknown) => setToast({ kind: "err", text: errMsg(e) }) };
}

const card = "glass rounded-3xl p-5 sm:p-6";
const input = "w-full min-h-12 rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white placeholder:text-white/25 outline-none transition focus:border-violet-glow/60 focus:bg-black/60";
const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-50 active:scale-[0.98]";
const btnPrimary = `${btn} bg-gradient-to-l from-blood to-violet-deep text-white shadow-[0_12px_40px_-12px_rgba(185,28,60,0.7)] hover:brightness-110`;
const btnGhost = `${btn} border border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white`;
const btnDanger = `${btn} border border-blood/50 bg-blood/10 text-rose-200 hover:bg-blood/25`;

// ------------------------------------------------------------------ login

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api("/api/admin/login", { method: "POST", admin: true, json: { password } }); setPassword(""); onDone(); }
    catch (er) { setError(errMsg(er)); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <motion.form onSubmit={submit} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
        className={`${card} w-full max-w-sm`} data-testid="login-form">
        <div className="mb-8 text-center">
          <Wordmark className="justify-center text-white" />
          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-white/60"><Lock className="h-4 w-4" /> لوحة الإدارة</p>
        </div>
        <label className="mb-2 block text-xs text-white/50" htmlFor="pw">كلمة المرور</label>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute end-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} dir="ltr" />
        </div>
        {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-rose-300"><TriangleAlert className="h-4 w-4" /> {error}</p>}
        <button type="submit" disabled={busy || !password} className={`${btnPrimary} mt-6 w-full`}>
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} دخول
        </button>
        <p className="mt-6 text-center"><a href="/" className="text-xs text-white/40 hover:text-white">العودة للموقع</a></p>
      </motion.form>
    </div>
  );
}

// ------------------------------------------------------------------ panels

function StatCard({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: ReactNode; hint?: string }) {
  return (
    <div className={card}>
      <div className="flex items-center gap-2 text-xs text-white/50"><Icon className="h-4 w-4 text-violet-300" /> {label}</div>
      <p className="latin mt-3 font-mono text-3xl tabular-nums text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-white/35">{hint}</p>}
    </div>
  );
}

function OverviewPanel({ ov, reload, toast }: { ov: Overview; reload: () => void; toast: ReturnType<typeof useToast> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<Summary | null>(null);

  const toggle = async () => {
    setBusy("toggle");
    try {
      await api("/api/admin/settings", { method: "PUT", admin: true, json: { enabled: !ov.settings.enabled } });
      toast.ok(!ov.settings.enabled ? "تم تشغيل الإرسال الدوري" : "تم إيقاف الإرسال الدوري");
      reload();
    } catch (e) { toast.err(e); } finally { setBusy(null); }
  };
  const test = async () => {
    setBusy("test");
    try {
      const r = await api<{ summary: Summary }>("/api/admin/test", { method: "POST", admin: true, json: {} });
      setLast(r.summary);
      toast.ok(`أُرسل ${r.summary.sent}/${r.summary.attempted}`);
      reload();
    } catch (e) { toast.err(e); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      {!ov.vapidConfigured && (
        <p className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100">
          <TriangleAlert className="h-4 w-4 shrink-0" /> مفاتيح VAPID غير مضبوطة. نفّذ <code className="latin">wrangler secret put VAPID_PUBLIC_KEY</code> و <code className="latin">VAPID_PRIVATE_KEY</code>.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="مشتركون نشطون" value={<span data-testid="admin-active">{ov.subscribers.active}</span>} hint={`${ov.subscribers.paused} متوقف · ${ov.subscribers.total} إجمالي`} />
        <StatCard icon={Send} label="إشعارات مُرسلة" value={<span data-testid="admin-sent">{ov.totals.sent}</span>} hint={`${ov.totals.failed} فشل منذ البداية`} />
        <StatCard icon={Activity} label="آخر 24 ساعة" value={ov.last24h?.sent ?? 0} hint={`${ov.last24h?.failed ?? 0} فشل · ${ov.last24h?.removed ?? 0} محذوف`} />
        <StatCard icon={RefreshCw} label="آخر تشغيل Cron" value={<span className="text-base">{fmtDate(ov.lastRunAt)}</span>} hint="*/10 * * * * (UTC)" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={card}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-white">الإرسال الدوري</p>
              <p className="mt-1 text-sm text-white/50">Cron كل 10 دقائق إلى كل الاشتراكات النشطة.</p>
            </div>
            <button type="button" role="switch" aria-checked={ov.settings.enabled} onClick={toggle} disabled={busy === "toggle"} data-testid="toggle-enabled"
              className={`relative h-9 w-16 shrink-0 rounded-full border transition ${ov.settings.enabled ? "border-emerald-400/50 bg-emerald-500/30" : "border-white/15 bg-white/5"}`}>
              <span className={`absolute top-1 h-7 w-7 rounded-full transition-all ${ov.settings.enabled ? "start-8 bg-emerald-300 shadow-[0_0_14px_#34d399]" : "start-1 bg-white/40"}`} />
            </button>
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm">
            <Power className={`h-4 w-4 ${ov.settings.enabled ? "text-emerald-300" : "text-white/40"}`} />
            <span data-testid="enabled-label">{ov.settings.enabled ? "يعمل" : "متوقف"}</span>
          </p>
        </div>

        <div className={card}>
          <p className="font-semibold text-white">إشعار تجريبي</p>
          <p className="mt-1 text-sm text-white/50">يرسل الرسالة الحالية فوراً لكل المشتركين النشطين (حتى 6 مرات في الدقيقة).</p>
          <button type="button" onClick={test} disabled={busy === "test" || ov.subscribers.active === 0} className={`${btnPrimary} mt-4`} data-testid="test-all">
            {busy === "test" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} إرسال تجريبي للجميع
          </button>
          {last && <p className="latin mt-3 font-mono text-xs text-white/50" data-testid="test-summary">sent {last.sent}/{last.attempted} · failed {last.failed} · removed {last.removed}</p>}
        </div>
      </div>
    </div>
  );
}

function MessagePanel({ ov, reload, toast }: { ov: Overview; reload: () => void; toast: ReturnType<typeof useToast> }) {
  const [f, setF] = useState(ov.settings);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(ov.settings), [ov.settings]);
  const set = (k: keyof Overview["settings"]) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/settings", { method: "PUT", admin: true, json: { title: f.title, body: f.body, icon: f.icon, badge: f.badge, image: f.image, url: f.url } });
      toast.ok("تم حفظ الرسالة");
      reload();
    } catch (er) { toast.err(er); } finally { setBusy(false); }
  };

  const field = (k: keyof Overview["settings"], label: string, opts: { ltr?: boolean; max?: number; placeholder?: string } = {}) => (
    <div>
      <label className="mb-1.5 flex justify-between text-xs text-white/50" htmlFor={`f-${k}`}>
        <span>{label}</span>{opts.max && <span className="latin">{[...String(f[k])].length}/{opts.max}</span>}
      </label>
      <input id={`f-${k}`} value={String(f[k])} onChange={set(k)} maxLength={opts.max ?? 500} placeholder={opts.placeholder} dir={opts.ltr ? "ltr" : "auto"} className={input} />
    </div>
  );

  return (
    <form onSubmit={save} className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className={`${card} space-y-4`}>
        {field("title", "عنوان الإشعار", { max: 80 })}
        <div>
          <label className="mb-1.5 flex justify-between text-xs text-white/50" htmlFor="f-body"><span>نص الإشعار</span><span className="latin">{[...f.body].length}/240</span></label>
          <textarea id="f-body" value={f.body} onChange={set("body")} maxLength={240} rows={3} dir="auto" className={`${input} resize-y`} data-testid="body-input" />
        </div>
        {field("icon", "الأيقونة (مسار أو https)", { ltr: true, placeholder: "/icons/icon-192.png" })}
        {field("image", "الصورة الكبيرة (اختياري)", { ltr: true, placeholder: "/icons/notification-banner.png" })}
        {field("badge", "شارة شريط الحالة (Android)", { ltr: true, placeholder: "/icons/badge-96.png" })}
        {field("url", "الرابط عند الضغط", { ltr: true, placeholder: "/" })}
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="submit" disabled={busy} className={btnPrimary} data-testid="save-message">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} حفظ
          </button>
          <button type="button" onClick={() => setF({ ...f, title: "NO GOD", body: "خرب الله" })} className={btnGhost}>استعادة النص الأساسي</button>
        </div>
      </div>
      <div className={card}>
        <p className="mb-4 text-xs text-white/50">معاينة</p>
        <div className="rounded-3xl border border-white/10 bg-white/10 p-4 backdrop-blur-xl" dir="auto">
          <div className="flex items-center gap-3">
            {f.icon && <img src={f.icon} alt="" className="h-11 w-11 rounded-xl" />}
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{f.title || "—"}</p>
              <p className="whitespace-pre-wrap break-words text-sm text-white/80">{f.body || "—"}</p>
            </div>
          </div>
          {f.image && <img src={f.image} alt="" className="mt-3 aspect-[2/1] w-full rounded-2xl object-cover" />}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-white/40">العرض الفعلي يختلف حسب النظام: iOS لا يعرض الصورة الكبيرة، و Android يستخدم الشارة أحادية اللون.</p>
      </div>
    </form>
  );
}

function SubsPanel({ reload, toast }: { reload: () => void; toast: ReturnType<typeof useToast> }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; pageSize: number; items: Sub[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { setData(await api(`/api/admin/subscriptions?page=${page}`)); } catch (e) { toast.err(e); }
  }, [page]);
  useEffect(() => { load(); }, [load]);

  const remove = async (id: number) => {
    if (confirm !== id) { setConfirm(id); return; }
    setBusy(`d${id}`); setConfirm(null);
    try { await api(`/api/admin/subscriptions/${id}`, { method: "DELETE", admin: true }); toast.ok(`حُذف الاشتراك #${id}`); load(); reload(); }
    catch (e) { toast.err(e); } finally { setBusy(null); }
  };
  const test = async (id: number) => {
    setBusy(`t${id}`);
    try {
      const r = await api<{ summary: Summary }>("/api/admin/test", { method: "POST", admin: true, json: { subscriptionId: id } });
      if (r.summary.sent) toast.ok(`وصل الإشعار إلى #${id}`); else toast.err(new Error(`فشل الإرسال إلى #${id}${r.summary.removed ? " — حُذف لأنه منتهٍ" : ""}`));
      load(); reload();
    } catch (e) { toast.err(e); } finally { setBusy(null); }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className={card}>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-white/60">الاشتراكات <span className="latin text-white">{data?.total ?? "…"}</span></p>
        <button type="button" onClick={load} className={btnGhost} aria-label="تحديث"><RefreshCw className="h-4 w-4" /></button>
      </div>
      {data && data.items.length === 0 && <p className="py-10 text-center text-sm text-white/40">لا توجد اشتراكات بعد.</p>}
      <div className="space-y-2" data-testid="subs-list">
        {data?.items.map((s) => (
          <div key={s.id} className="flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-black/30 p-4 sm:flex-row sm:items-center" data-testid={`sub-${s.id}`}>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="latin font-mono text-white">#{s.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${s.active ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-white/50"}`}>{s.active ? "نشط" : "متوقف"}</span>
                <span className="latin truncate font-mono text-xs text-white/40">{s.service} {s.endpointTail}</span>
              </p>
              <p className="latin mt-1 truncate text-xs text-white/35" title={s.user_agent ?? ""}>{s.user_agent || "unknown agent"}</p>
              <p className="latin mt-1 font-mono text-[11px] text-white/35">
                joined {fmtDate(s.created_at)} · last ok {fmtDate(s.last_success_at)} · sent {s.sent_count} · fails {s.failure_count}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => test(s.id)} disabled={!!busy} className={btnGhost} title="إشعار تجريبي">
                {busy === `t${s.id}` ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => remove(s.id)} disabled={!!busy} className={btnDanger} data-testid={`del-${s.id}`}>
                {busy === `d${s.id}` ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {confirm === s.id && <span>تأكيد</span>}
              </button>
            </div>
          </div>
        ))}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button type="button" className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="السابق"><ChevronRight className="h-4 w-4" /></button>
          <span className="latin text-sm text-white/50">{page} / {pages}</span>
          <button type="button" className={btnGhost} disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="التالي"><ChevronLeft className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}

function LogsPanel({ toast }: { toast: ReturnType<typeof useToast> }) {
  const [level, setLevel] = useState<"" | "info" | "warn" | "error">("");
  const [items, setItems] = useState<Log[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(async () => {
    try { setItems((await api<{ items: Log[] }>(`/api/admin/logs${level ? `?level=${level}` : ""}`)).items); } catch (e) { toast.err(e); }
  }, [level]);
  useEffect(() => { load(); }, [load]);

  const color = { info: "text-sky-300 bg-sky-400/10", warn: "text-amber-300 bg-amber-400/10", error: "text-rose-300 bg-rose-500/15" };
  return (
    <div className={card}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["", "info", "warn", "error"] as const).map((l) => (
          <button key={l} type="button" onClick={() => setLevel(l)}
            className={`latin min-h-10 rounded-lg px-3 text-xs uppercase tracking-wider transition ${level === l ? "bg-white/15 text-white" : "text-white/50 hover:text-white"}`}>
            {l || "all"}
          </button>
        ))}
        <button type="button" onClick={load} className={`${btnGhost} ms-auto`} aria-label="تحديث"><RefreshCw className="h-4 w-4" /></button>
      </div>
      {items && items.length === 0 && <p className="py-10 text-center text-sm text-white/40">لا سجلات.</p>}
      <div className="latin space-y-1.5" dir="ltr" data-testid="logs-list">
        {items?.map((l) => (
          <div key={l.id} className="rounded-xl border border-white/[0.05] bg-black/30">
            <button type="button" onClick={() => setOpen(open === l.id ? null : l.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-start text-xs">
              <span className="font-mono text-white/35">{fmtDate(l.created_at)}</span>
              <span className={`rounded px-1.5 py-0.5 font-mono uppercase ${color[l.level]}`}>{l.level}</span>
              <span className="font-mono text-violet-300/70">{l.kind}</span>
              <span className="min-w-0 flex-1 basis-full text-white/80 sm:basis-auto">{l.message}</span>
            </button>
            {open === l.id && l.details && (
              <pre className="overflow-x-auto border-t border-white/5 px-3 py-2 text-[11px] leading-relaxed text-white/50">{JSON.stringify(JSON.parse(l.details), null, 2)}</pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ shell

const TABS = [
  { id: "overview", label: "نظرة عامة", icon: Activity },
  { id: "message", label: "الرسالة", icon: Settings2 },
  { id: "subs", label: "المشتركون", icon: Users },
  { id: "logs", label: "السجل", icon: ScrollText },
] as const;

export default function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("overview");
  const toast = useToast();

  const reload = useCallback(async () => {
    try {
      const { authenticated } = await api<{ authenticated: boolean }>("/api/admin/session");
      if (!authenticated) { setAuthed(false); return; }
      setOv(await api<Overview>("/api/admin/overview")); setAuthed(true);
    }
    catch (e) { if (e instanceof ApiError && e.status === 401) setAuthed(false); else toast.err(e); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { document.title = "NO GOD — Admin"; }, []);

  const logout = async () => {
    try { await api("/api/admin/logout", { method: "POST", admin: true }); } catch { /* ignore */ }
    setAuthed(false); setOv(null);
  };

  if (authed === null) return <div className="grid min-h-dvh place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-white/40" /></div>;
  if (!authed) return <Login onDone={reload} />;

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_70%_50%_at_80%_-10%,rgba(91,33,182,0.25),transparent_60%),radial-gradient(ellipse_50%_40%_at_0%_100%,rgba(127,29,29,0.2),transparent_60%)]">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-void/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <a href="/" className="text-sm text-white"><Wordmark /></a>
          <button type="button" onClick={logout} className={btnGhost} data-testid="logout"><LogOut className="h-4 w-4" /> <span className="hidden sm:inline">خروج</span></button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}
              className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm transition ${tab === t.id ? "text-white" : "text-white/50 hover:text-white"}`}>
              {tab === t.id && <motion.span layoutId="tab" className="absolute inset-0 rounded-xl bg-white/10" />}
              <t.icon className="relative h-4 w-4" /> <span className="relative">{t.label}</span>
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
        {ov && (
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              {tab === "overview" && <OverviewPanel ov={ov} reload={reload} toast={toast} />}
              {tab === "message" && <MessagePanel ov={ov} reload={reload} toast={toast} />}
              {tab === "subs" && <SubsPanel reload={reload} toast={toast} />}
              {tab === "logs" && <LogsPanel toast={toast} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <AnimatePresence>
        {toast.toast && (
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} role="status" data-testid="toast"
            className={`fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border px-5 py-4 text-sm backdrop-blur-xl ${toast.toast.kind === "ok" ? "border-emerald-400/30 bg-emerald-950/80 text-emerald-100" : "border-rose-400/30 bg-rose-950/80 text-rose-100"}`}>
            {toast.toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
