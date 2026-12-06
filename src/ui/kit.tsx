import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, X } from 'lucide-react';
import { forwardRef, useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../app/store';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type Variant = 'gold' | 'solid' | 'ghost' | 'danger' | 'outline';
const VARIANTS: Record<Variant, string> = {
  gold: 'bg-gold text-[oklch(0.2_0.05_265)] font-semibold elev-1 hover:brightness-105',
  solid: 'bg-ink text-canvas font-semibold hover:opacity-90',
  outline: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-surface-2',
  danger: 'bg-bad-soft text-bad font-semibold hover:brightness-95',
};

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'lg' | 'sm';
  icon?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'outline', size = 'md', icon, block, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      {...rest}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-2xl select-none disabled:opacity-45 disabled:pointer-events-none',
        size === 'lg' && 'min-h-14 px-6 text-[1.05rem]',
        size === 'md' && 'min-h-12 px-4',
        size === 'sm' && 'min-h-11 px-3 text-[0.95rem]',
        block && 'w-full',
        VARIANTS[variant],
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
});

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label} {...rest} className={cx('press grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-40', className)}>
      {children}
    </button>
  );
}

export function Surface({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'li' | 'article' }) {
  return <As className={cx('rounded-[1.375rem] bg-surface elev-1 dark:ring-1 dark:ring-white/5', className)}>{children}</As>;
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'gold'; children: ReactNode; className?: string }) {
  const t = {
    neutral: 'bg-surface-2 text-ink-2',
    ok: 'bg-ok-soft text-ok',
    warn: 'bg-warn-soft text-warn',
    bad: 'bg-bad-soft text-bad',
    gold: 'bg-gold-soft text-gold-ink',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.8rem] font-medium', t, className)}>{children}</span>;
}

export function PageHeader({ title, subtitle, back = '/', actions }: { title: string; subtitle?: ReactNode; back?: string | false; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start gap-2">
      {back !== false && (
        <Link to={back} aria-label="رجوع" className="press -ms-2 mt-0.5 grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2">
          {/* chevron points along reading direction: mirrored for RTL */}
          <ChevronLeft className="size-6 rotate-180" strokeWidth={1.75} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[1.6rem] font-bold text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[0.95rem] text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cx('flex min-h-12 cursor-pointer items-center gap-3 py-2', disabled && 'opacity-50')}>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{label}</span>
        {hint && <span className="block text-[0.85rem] leading-6 text-ink-3">{hint}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-7 w-12 shrink-0 rounded-full bg-line transition-colors duration-200 peer-checked:bg-gold peer-focus-visible:outline-2 peer-focus-visible:outline-gold after:absolute after:top-1 after:start-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-[inset-inline-start] after:duration-200 peer-checked:after:start-6" />
    </label>
  );
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-[oklch(0.12_0.04_265/0.55)] backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
          <motion.div
            className="relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] elev-2 sm:rounded-[1.75rem]"
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
            transition={{ type: 'spring', duration: 0.38, bounce: 0 }}
          >
            <div className="mb-3 flex items-center gap-2">
              <h2 className="flex-1 font-display text-xl font-bold">{title}</h2>
              <IconButton label="إغلاق" onClick={onClose}><X className="size-5" strokeWidth={1.75} /></IconButton>
            </div>
            {children}
            {footer && <div className="mt-5 flex flex-wrap gap-2">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Confirm({ open, title, body, confirmLabel, danger, onConfirm, onClose }: { open: boolean; title: string; body: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title} footer={<>
      <Button variant={danger ? 'danger' : 'gold'} className="flex-1" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
      <Button variant="ghost" className="flex-1" onClick={onClose}>إلغاء</Button>
    </>}>
      <div className="text-ink-2">{body}</div>
    </Sheet>
  );
}

export function Toaster() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: -12, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8 }} transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
            className={cx('pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-[0.95rem] font-medium elev-2 glass',
              t.tone === 'ok' && 'text-ok', t.tone === 'bad' && 'text-bad', t.tone === 'warn' && 'text-warn', t.tone === 'info' && 'text-ink')}
            role={t.tone === 'bad' ? 'alert' : 'status'} onClick={() => dismissToast(t.id)}>
            <span className="flex-1">{t.text}</span>
            {t.action && <button className="press rounded-xl bg-gold px-3 py-1.5 text-sm font-semibold text-[oklch(0.2_0.05_265)]" onClick={(e) => { e.stopPropagation(); t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-3xl bg-gold-soft text-gold-ink">{icon}</div>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {body && <p className="mt-1 max-w-xs text-[0.95rem] text-ink-3">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <h2 className="text-[0.95rem] font-semibold text-ink-2">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export const fmtDate = (t: number) => new Intl.DateTimeFormat('ar-IQ', { numberingSystem: 'latn', dateStyle: 'medium', timeStyle: 'short' }).format(t);
export const fmtNum = (n: number) => new Intl.NumberFormat('ar-IQ', { numberingSystem: 'latn' }).format(n);

/** Students / staff switch. The two kinds are stored, listed and exported separately. */
export function KindSwitch({ value, onChange, className }: { value: 'student' | 'staff'; onChange: (k: 'student' | 'staff') => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="نوع السجل" className={cx('mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1', className)}>
      {([['student', 'طلاب'], ['staff', 'كادر وموظفون']] as const).map(([k, l]) => (
        <button key={k} role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={cx('press min-h-11 rounded-xl text-[0.95rem] font-semibold', value === k ? 'bg-surface text-ink elev-1' : 'text-ink-3')}>{l}</button>
      ))}
    </div>
  );
}
