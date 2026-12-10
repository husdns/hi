import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Ban, BellOff, BellRing, Check, Download, Info, LoaderCircle, Pause, Play, Share, ShieldCheck, SquarePlus, Trash2, TriangleAlert,
} from "lucide-react";
import { usePush, type PushState } from "../lib/usePush";
import { useInstall } from "../lib/useInstall";

const STATUS: Record<PushState, { ar: string; en: string; tone: "ok" | "warn" | "off" | "muted" }> = {
  loading: { ar: "جارٍ الفحص…", en: "checking", tone: "muted" },
  unsupported: { ar: "المتصفح لا يدعم الإشعارات", en: "not supported", tone: "warn" },
  "ios-install": { ar: "أضِف الموقع إلى الشاشة الرئيسية أولاً", en: "install required on iOS", tone: "warn" },
  denied: { ar: "الإذن مرفوض من المتصفح", en: "permission blocked", tone: "warn" },
  idle: { ar: "غير مشترك", en: "not subscribed", tone: "off" },
  active: { ar: "مشترك — يصلك إشعار كل 10 دقائق", en: "live · every 10 min", tone: "ok" },
  paused: { ar: "متوقف مؤقتاً", en: "paused", tone: "muted" },
};

function Btn({ onClick, disabled, children, variant = "primary", testId }: {
  onClick: () => void; disabled?: boolean; children: ReactNode; variant?: "primary" | "ghost" | "danger"; testId?: string;
}) {
  const base = "group relative inline-flex min-h-14 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl px-6 text-base font-semibold transition-all duration-300 disabled:opacity-50 sm:w-auto";
  const styles = {
    primary: "bg-gradient-to-l from-blood via-fuchsia-700 to-violet-deep text-white shadow-[0_0_0_1px_rgba(255,255,255,0.12)_inset,0_18px_50px_-12px_rgba(185,28,60,0.65)] hover:shadow-[0_0_0_1px_rgba(255,255,255,0.2)_inset,0_22px_60px_-10px_rgba(168,85,247,0.7)] active:scale-[0.98]",
    ghost: "glass text-white/85 hover:bg-white/10 hover:text-white active:scale-[0.98]",
    danger: "border border-blood/50 bg-blood/10 text-rose-200 hover:bg-blood/25 active:scale-[0.98]",
  }[variant];
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testId} className={`${base} ${styles}`}>
      {variant === "primary" && <span className="absolute inset-0 -translate-x-full bg-gradient-to-l from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />}
      <span className="relative inline-flex items-center gap-2.5">{children}</span>
    </button>
  );
}

export default function NotifyPanel({ onChange }: { onChange?: () => void }) {
  const push = usePush(onChange);
  const install = useInstall();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const st = STATUS[push.state];

  useEffect(() => { if (push.state !== "active" && push.state !== "paused") setConfirmDelete(false); }, [push.state]);
  useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 5000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  const preview = push.config?.preview ?? { title: "NO GOD", body: "خرب الله", icon: "/icons/icon-192.png", image: "" };
  const dot = { ok: "bg-emerald-400 shadow-[0_0_12px_#34d399]", warn: "bg-amber-400 shadow-[0_0_12px_#fbbf24]", off: "bg-blood shadow-[0_0_12px_#e11d48]", muted: "bg-white/40" }[st.tone];

  return (
    <div className="glass relative overflow-hidden rounded-[2rem] p-5 sm:p-10" data-testid="notify-panel" data-state={push.state}>
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blood/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-violet-glow/15 blur-3xl" />

      <div className="relative grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        {/* ---- controls ---- */}
        <div>
          <div className="mb-6 inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-black/30 px-4 py-2 text-sm">
            <span className={`h-2.5 w-2.5 rounded-full ${dot} ${st.tone === "ok" ? "animate-pulse" : ""}`} />
            <span className="text-white/85" data-testid="push-status">{st.ar}</span>
            <span className="latin font-mono text-[10px] uppercase tracking-widest text-white/35">{st.en}</span>
          </div>

          <h3 className="text-2xl font-bold leading-snug sm:text-4xl">
            رسالة واحدة. <span className="neon-text-blood text-rose-300">كل عشر دقائق.</span>
          </h3>
          <p className="mt-4 max-w-xl leading-loose text-white/60">
            إشعارات Web Push حقيقية تصلك حتى والموقع مغلق والشاشة مقفلة — طالما أن متصفحك ونظامك يدعمانها.
            لا حساب، لا بريد، لا تتبع. يمكنك الإيقاف أو الإلغاء النهائي بضغطة واحدة.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {push.state === "loading" && (
              <Btn onClick={() => undefined} disabled variant="ghost"><LoaderCircle className="h-5 w-5 animate-spin" /> جارٍ التحميل</Btn>
            )}
            {push.state === "idle" && (
              <Btn onClick={push.enable} disabled={push.busy} testId="enable">
                {push.busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <BellRing className="h-5 w-5" />} تفعيل الإشعارات
              </Btn>
            )}
            {push.state === "active" && (
              <Btn onClick={push.pause} disabled={push.busy} variant="ghost" testId="pause">
                {push.busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Pause className="h-5 w-5" />} إيقاف الإشعارات مؤقتاً
              </Btn>
            )}
            {push.state === "paused" && (
              <Btn onClick={push.resume} disabled={push.busy} testId="resume">
                {push.busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />} استئناف الإشعارات
              </Btn>
            )}
            {(push.state === "active" || push.state === "paused") && (
              <Btn
                onClick={() => (confirmDelete ? (setConfirmDelete(false), push.unsubscribe()) : setConfirmDelete(true))}
                disabled={push.busy}
                variant="danger"
                testId="unsubscribe"
              >
                {confirmDelete ? <TriangleAlert className="h-5 w-5" /> : <Trash2 className="h-5 w-5" />}
                {confirmDelete ? "اضغط مجدداً للتأكيد" : "إلغاء الاشتراك نهائياً"}
              </Btn>
            )}
            {install.canPrompt && (
              <Btn onClick={install.install} variant="ghost"><Download className="h-5 w-5" /> تثبيت التطبيق</Btn>
            )}
          </div>

          <AnimatePresence mode="wait">
            {push.error && (
              <motion.p key={push.error} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-blood/40 bg-blood/10 px-4 py-3 text-sm text-rose-200">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {push.error}
              </motion.p>
            )}
          </AnimatePresence>

          {push.state === "ios-install" && (
            <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-5 text-sm leading-loose text-white/70">
              <p className="mb-2 font-semibold text-white">على iPhone و iPad (iOS 16.4 أو أحدث):</p>
              <ol className="list-inside list-decimal space-y-1">
                <li>افتح الموقع في Safari واضغط زر المشاركة <Share className="inline h-4 w-4 text-violet-300" /></li>
                <li>اختر «إضافة إلى الشاشة الرئيسية» <SquarePlus className="inline h-4 w-4 text-violet-300" /></li>
                <li>افتح NO GOD من أيقونته الجديدة ثم اضغط «تفعيل الإشعارات».</li>
              </ol>
            </div>
          )}
          {push.state === "denied" && (
            <p className="mt-6 flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm leading-loose text-amber-100/80">
              <Ban className="mt-1 h-4 w-4 shrink-0" />
              حظرتَ الإشعارات لهذا الموقع. افتح إعدادات الموقع في المتصفح (أيقونة القفل بجانب العنوان) واسمح بالإشعارات، ثم أعد تحميل الصفحة.
            </p>
          )}
          {push.state === "unsupported" && (
            <p className="mt-6 flex items-start gap-2 rounded-2xl border border-white/10 bg-black/30 p-4 text-sm leading-loose text-white/60">
              <BellOff className="mt-1 h-4 w-4 shrink-0" />
              هذا المتصفح لا يدعم Web Push. جرّب Chrome أو Edge أو Firefox أو Samsung Internet على Android، أو Safari على macOS و iOS 16.4+.
            </p>
          )}
          {install.iosHint && push.state !== "ios-install" && push.state !== "active" && (
            <p className="mt-5 flex items-center gap-2 text-xs text-white/40"><Info className="h-3.5 w-3.5" /> على iOS تعمل الإشعارات فقط من التطبيق المثبّت على الشاشة الرئيسية.</p>
          )}
          {push.config && !push.config.enabled && (
            <p className="mt-5 flex items-center gap-2 text-xs text-amber-200/70"><Info className="h-3.5 w-3.5" /> الإرسال الدوري متوقف حالياً من الإدارة.</p>
          )}

          <ul className="mt-8 grid gap-2 text-xs text-white/45 sm:grid-cols-2">
            <li className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 text-violet-300/70" /> مشفّر طرفياً (VAPID + aes128gcm)</li>
            <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-violet-300/70" /> اشتراك واحد لكل جهاز، بلا تكرار</li>
          </ul>
        </div>

        {/* ---- lock-screen preview ---- */}
        <div className="relative mx-auto w-full max-w-sm">
          <div className="relative overflow-hidden rounded-[2.6rem] border border-white/10 bg-gradient-to-b from-[#140a26] to-[#07040e] p-4 pb-10 shadow-[0_40px_120px_-30px_rgba(168,85,247,0.45)]">
            <div className="mx-auto mb-8 mt-2 h-6 w-28 rounded-full bg-black/80" />
            <p className="latin text-center font-display text-6xl font-light tracking-tight text-white/90">
              {new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </p>
            <p className="mb-8 mt-1 text-center text-xs text-white/50">
              {new Intl.DateTimeFormat("ar-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
            </p>
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true }}
              transition={{ type: "spring", stiffness: 140, damping: 16, delay: 0.3 }}
              className="rounded-3xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-xl"
              data-testid="notif-preview"
            >
              <div className="flex items-center gap-3" dir="auto">
                <img src={preview.icon || "/icons/icon-192.png"} alt="" className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-white">{preview.title}</p>
                    <span className="latin shrink-0 text-[10px] text-white/40">now</span>
                  </div>
                  <p className="truncate text-sm text-white/80">{preview.body}</p>
                </div>
              </div>
              {preview.image && <img src={preview.image} alt="" className="mt-3 aspect-[2/1] w-full rounded-2xl object-cover" />}
            </motion.div>
            <div className="mx-auto mt-6 h-1 w-24 rounded-full bg-white/25" />
          </div>
        </div>
      </div>
    </div>
  );
}
