import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { nf, parseAmount } from '../lib/format';

export function cx(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(' '); }

// ---------------- buttons ----------------
type BtnVariant = 'gold' | 'primary' | 'ghost' | 'soft' | 'danger' | 'outline';
const BTN: Record<BtnVariant, string> = {
  gold: 'gold-bg shadow-[0_10px_30px_-12px_rgba(201,155,60,.8)] hover:brightness-105 hover:shadow-[0_14px_36px_-12px_rgba(201,155,60,.9)]',
  primary: 'bg-ink text-bg hover:opacity-90',
  ghost: 'text-ink-2 hover:bg-surface-3/70',
  soft: 'bg-surface-3/70 text-ink hover:bg-surface-3',
  danger: 'bg-bad-bg text-bad hover:bg-bad hover:text-white',
  outline: 'border border-line-strong text-ink hover:border-gold hover:text-gold',
};
export function Button({ variant = 'soft', size = 'md', loading, icon, children, className, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode }) {
  const sz = size === 'sm' ? 'h-9 px-3 text-sm rounded-xl gap-1.5' : size === 'lg' ? 'h-13 px-6 text-base rounded-2xl gap-2.5' : 'h-11 px-4 text-[15px] rounded-2xl gap-2';
  return (
    <button {...p} disabled={p.disabled || loading}
      className={cx('inline-flex items-center justify-center font-semibold whitespace-nowrap select-none transition-all duration-200 active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none cursor-pointer', sz, BTN[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}
export function IconButton({ label, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...p} aria-label={label} title={label}
      className={cx('inline-grid place-items-center size-10 rounded-xl text-ink-2 hover:bg-surface-3/80 hover:text-ink transition active:scale-95 cursor-pointer', className)}>
      {children}
    </button>
  );
}

// ---------------- badges ----------------
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'gold' | 'muted';
const TONE: Record<Tone, string> = {
  ok: 'bg-ok-bg text-ok', warn: 'bg-warn-bg text-warn', bad: 'bg-bad-bg text-bad', info: 'bg-info-bg text-info',
  gold: 'bg-[color-mix(in_oklab,var(--gold)_16%,transparent)] text-gold', muted: 'bg-surface-3 text-muted',
};
export function Badge({ tone = 'muted', children, icon, className }: { tone?: Tone; children: ReactNode; icon?: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap', TONE[tone], className)}>{icon}{children}</span>;
}

// ---------------- layout bits ----------------
export function Card({ children, className, hover, ...p }: { children: ReactNode; className?: string; hover?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx('card', hover && 'card-hover', className)}>{children}</div>;
}
export function SectionTitle({ title, sub, action, icon }: { title: string; sub?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && <span className="grid place-items-center size-9 rounded-xl bg-surface-3/70 text-gold shrink-0">{icon}</span>}
        <div className="min-w-0">
          <h3 className="font-bold text-[17px] leading-tight truncate">{title}</h3>
          {sub && <p className="text-muted text-[13px] mt-0.5 truncate">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
export function PageHeader({ title, sub, actions, back }: { title: string; sub?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }}
      className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        {back}
        <h1 className="font-display text-[28px] md:text-[34px] font-bold leading-tight">{title}</h1>
        {sub && <div className="text-muted mt-1 text-[15px]">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </motion.div>
  );
}
export function Empty({ icon, title, sub, action }: { icon: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="size-16 rounded-3xl grid place-items-center bg-surface-3/70 text-gold mb-4">{icon}</div>
      <p className="font-bold text-lg">{title}</p>
      {sub && <p className="text-muted mt-1 max-w-sm">{sub}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton', className)} />; }
export function Progress({ value, className, tone = 'gold' }: { value: number; className?: string; tone?: 'gold' | 'ok' | 'bad' }) {
  const v = Math.max(0, Math.min(100, value || 0));
  const bg = tone === 'ok' ? 'bg-ok' : tone === 'bad' ? 'bg-bad' : 'gold-bg';
  return (
    <div className={cx('h-2 rounded-full bg-surface-3 overflow-hidden', className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className={cx('h-full rounded-full', bg)} initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ duration: .9, ease: [.2, .7, .2, 1] }} />
    </div>
  );
}

// ---------------- form controls ----------------
export function Field({ label, hint, error, children, className, required }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-[13.5px] font-semibold text-ink-2 mb-1.5">{label}{required && <span className="text-gold mr-1">*</span>}</span>
      {children}
      {error ? <span className="block text-bad text-[13px] mt-1.5">{error}</span> : hint ? <span className="block text-muted text-[12.5px] mt-1.5">{hint}</span> : null}
    </label>
  );
}
export function MoneyInput({ value, onChange, suffix, invalid, ...p }: { value: number; onChange: (n: number) => void; suffix?: string; invalid?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className="relative">
      <input {...p} inputMode="numeric" dir="ltr" aria-invalid={invalid || undefined}
        className={cx('field text-left font-semibold tracking-wide', suffix && 'pl-14')}
        value={value ? nf(value) : ''} placeholder={p.placeholder ?? '0'}
        onChange={(e) => onChange(parseAmount(e.target.value))} />
      {suffix && <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">{suffix}</span>}
    </div>
  );
}
export function Toggle({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; sub?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-4 w-full text-right py-2 disabled:opacity-50 cursor-pointer group">
      {(label || sub) && <span className="min-w-0"><span className="block font-semibold">{label}</span>{sub && <span className="block text-muted text-[13px] mt-0.5">{sub}</span>}</span>}
      <span className={cx('relative shrink-0 w-12 h-7 rounded-full transition-colors duration-300', checked ? 'gold-bg' : 'bg-surface-3 border border-line-strong')}>
        <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }}
          className={cx('absolute top-1 size-5 rounded-full shadow-md', checked ? 'left-1 bg-white' : 'right-1 bg-[var(--muted)]')} />
      </span>
    </button>
  );
}
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cx('flex gap-1 p-1 rounded-2xl bg-surface-3/60 border border-line overflow-x-auto no-scrollbar', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cx('relative flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer',
            value === o.value ? 'text-ink' : 'text-muted hover:text-ink')}>
          {value === o.value && <motion.span layoutId={`seg-${options.map((x) => x.value).join()}`} className="absolute inset-0 rounded-xl bg-surface shadow-sm border border-line" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{o.label}</span>
          {o.count != null && o.count > 0 && <span className={cx('relative text-[11px] min-w-5 h-5 px-1.5 rounded-full grid place-items-center', value === o.value ? 'gold-bg' : 'bg-surface-3 text-ink-2')}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------- modal ----------------
export function Modal({ open, onClose, title, sub, children, footer, size = 'md', icon }:
  { open: boolean; onClose: () => void; title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; icon?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  const w = size === 'sm' ? 'md:max-w-md' : size === 'lg' ? 'md:max-w-3xl' : size === 'xl' ? 'md:max-w-5xl' : 'md:max-w-xl';
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center md:p-6" dir="rtl">
          <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={title}
            className={cx('relative w-full max-h-[92dvh] flex flex-col bg-surface border border-line rounded-t-[28px] md:rounded-[28px] shadow-[var(--shadow-lg)]', w)}
            initial={{ opacity: 0, y: 60, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 40, scale: .98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
            <div className="md:hidden mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-line-strong" />
            <div className="flex items-start justify-between gap-3 px-5 md:px-7 pt-4 md:pt-6 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                {icon && <span className="grid place-items-center size-11 rounded-2xl gold-bg shrink-0">{icon}</span>}
                <div className="min-w-0">
                  <h2 className="font-display text-xl md:text-2xl font-bold truncate">{title}</h2>
                  {sub && <div className="text-muted text-sm mt-0.5">{sub}</div>}
                </div>
              </div>
              <IconButton label="إغلاق" onClick={onClose} className="-mt-1 -ml-2"><X className="size-5" /></IconButton>
            </div>
            <div className="overflow-y-auto px-5 md:px-7 pb-5 grow">{children}</div>
            {footer && <div className="px-5 md:px-7 py-4 border-t border-line flex flex-wrap gap-2 justify-end safe-bottom">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>, document.body);
}

// ---------------- toasts ----------------
type ToastKind = 'ok' | 'bad' | 'info' | 'warn';
interface ToastItem { id: number; kind: ToastKind; text: string }
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const push = useCallback((text: string, kind: ToastKind = 'ok') => {
    const id = ++idRef.current;
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'bad' ? 6000 : 3500);
  }, []);
  const icon = { ok: <CheckCircle2 className="size-5 text-ok" />, bad: <XCircle className="size-5 text-bad" />, info: <Info className="size-5 text-info" />, warn: <AlertTriangle className="size-5 text-warn" /> };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      {createPortal(
        <div className="fixed z-[120] top-3 inset-x-3 md:inset-x-auto md:left-6 md:top-6 flex flex-col gap-2 items-center md:items-start pointer-events-none" dir="rtl" aria-live="polite">
          <AnimatePresence>
            {items.map((t) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: -16, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: .95 }}
                className="pointer-events-auto glass border border-line shadow-[var(--shadow-lg)] rounded-2xl px-4 py-3 flex items-center gap-3 max-w-md w-full md:w-auto">
                {icon[t.kind]}<span className="font-medium text-[15px]">{t.text}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>, document.body)}
    </ToastCtx.Provider>
  );
}

// ---------------- confirm dialog ----------------
interface ConfirmOpts { title: string; body?: ReactNode; confirmText?: string; danger?: boolean }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title ?? ''} size="sm"
        icon={state?.danger ? <AlertTriangle className="size-5" /> : <Info className="size-5" />}
        footer={<>
          <Button variant="ghost" onClick={() => close(false)}>إلغاء</Button>
          <Button variant={state?.danger ? 'danger' : 'gold'} onClick={() => close(true)} autoFocus>{state?.confirmText ?? 'تأكيد'}</Button>
        </>}>
        <div className="text-ink-2 leading-7">{state?.body}</div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

export function Spinner({ className }: { className?: string }) { return <Loader2 className={cx('animate-spin text-gold', className ?? 'size-6')} />; }
