import { CalendarPlus, Trash2, Wand2 } from 'lucide-react';
import { addDays, nf, weekdayOf, WEEKDAYS } from '../lib/format';
import { Button, IconButton, MoneyInput, cx } from './ui';

export interface Row { id?: number; amount: number; due_date: string; due_time: string; note: string; paid_amount?: number; is_paid?: number }

export default function ScheduleEditor({ rows, onChange, total, cur }: { rows: Row[]; onChange: (r: Row[]) => void; total: number; cur: string }) {
  const sum = rows.reduce((a, r) => a + (r.amount || 0), 0);
  const diff = total - sum;
  const upd = (i: number, patch: Partial<Row>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => {
    const last = rows[rows.length - 1];
    onChange([...rows, { amount: Math.max(0, diff), due_date: last ? addDays(last.due_date, 7) : new Date().toISOString().slice(0, 10), due_time: last?.due_time ?? '17:00', note: '' }]);
  };
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i));
  const fixLast = () => { if (rows.length) upd(rows.length - 1, { amount: Math.max(0, rows[rows.length - 1].amount + diff) }); };
  const distribute = () => {
    // Spread the remaining difference over unpaid rows equally (rounded to 250, last absorbs).
    const idx = rows.map((r, i) => (r.is_paid ? -1 : i)).filter((i) => i >= 0);
    if (!idx.length) return;
    const unpaidTotal = idx.reduce((a, i) => a + rows[i].amount, 0) + diff;
    let base = Math.floor(unpaidTotal / idx.length / 250) * 250; if (base <= 0) base = Math.floor(unpaidTotal / idx.length);
    const next = [...rows];
    idx.forEach((i, k) => { next[i] = { ...next[i], amount: k === idx.length - 1 ? unpaidTotal - base * (idx.length - 1) : base }; });
    onChange(next);
  };

  return (
    <div>
      <div className="space-y-2.5">
        {rows.map((r, i) => (
          <div key={i} className={cx('grid grid-cols-[2.25rem_1fr_auto] md:grid-cols-[2.25rem_1.2fr_1fr_.8fr_1fr_auto] gap-2 items-center rounded-2xl border p-2.5 md:p-2',
            r.is_paid ? 'bg-ok-bg/40 border-[color-mix(in_oklab,var(--ok)_30%,var(--line))]' : 'bg-surface-2 border-line')}>
            <span className="size-9 rounded-xl bg-surface-3 grid place-items-center font-bold text-sm text-gold">{i + 1}</span>
            <div className="col-span-2 md:col-span-1 order-last md:order-none col-start-1 md:col-start-auto"><MoneyInput value={r.amount} onChange={(v) => upd(i, { amount: v })} suffix={cur} aria-label={`مبلغ القسط ${i + 1}`} /></div>
            <input type="date" className="field" value={r.due_date} onChange={(e) => upd(i, { due_date: e.target.value })} aria-label={`تاريخ القسط ${i + 1}`} />
            <input type="time" className="field hidden md:block" value={r.due_time} onChange={(e) => upd(i, { due_time: e.target.value })} aria-label={`وقت القسط ${i + 1}`} />
            <input className="field hidden md:block" placeholder="ملاحظة" value={r.note} onChange={(e) => upd(i, { note: e.target.value })} maxLength={200} />
            <div className="flex items-center gap-1">
              <span className="md:hidden"><input type="time" className="field !w-[7.2rem] !px-2" value={r.due_time} onChange={(e) => upd(i, { due_time: e.target.value })} aria-label="الوقت" /></span>
              <IconButton type="button" label="حذف القسط" onClick={() => remove(i)} disabled={rows.length <= 1} className="text-bad hover:bg-bad-bg"><Trash2 className="size-4.5" /></IconButton>
            </div>
            <p className="hidden md:block col-span-6 -mt-1 pr-11 text-[12px] text-muted">
              {r.due_date && WEEKDAYS[weekdayOf(r.due_date)]}{r.paid_amount ? ` · مدفوع منه ${nf(r.paid_amount)}` : ''}
            </p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Button type="button" size="sm" variant="outline" icon={<CalendarPlus className="size-4" />} onClick={add}>إضافة قسط</Button>
        {diff !== 0 && <>
          <Button type="button" size="sm" variant="soft" onClick={fixLast}>ضبط القسط الأخير</Button>
          <Button type="button" size="sm" variant="soft" icon={<Wand2 className="size-4" />} onClick={distribute}>توزيع الفرق بالتساوي</Button>
        </>}
      </div>
      <div className={cx('mt-4 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold', diff === 0 ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn')}>
        <span>مجموع الأقساط: <span className="num">{nf(sum)}</span> من <span className="num">{nf(total)}</span> {cur}</span>
        <span>{diff === 0 ? '✓ المجموع مطابق' : diff > 0 ? <>ناقص <span className="num">{nf(diff)}</span></> : <>زائد <span className="num">{nf(-diff)}</span></>}</span>
      </div>
    </div>
  );
}
