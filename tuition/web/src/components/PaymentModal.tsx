import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { api, type Payment } from '../lib/api';
import { useMeta } from '../lib/store';
import { METHOD_LABEL, nf } from '../lib/format';
import { Button, Field, Modal, MoneyInput, Segmented, useToast } from './ui';

export interface PaymentTarget {
  studentId: number; studentName: string; remaining: number; suggested?: number; hint?: string; edit?: Payment;
}

export default function PaymentModal({ target, onClose, onSaved, today }: { target: PaymentTarget | null; onClose: () => void; onSaved: () => void; today: string }) {
  const { settings, refreshUnread } = useMeta();
  const toast = useToast();
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setErr(null);
    if (target.edit) { setAmount(target.edit.amount); setDate(target.edit.paid_on); setMethod(target.edit.method); setNote(target.edit.note); }
    else { setAmount(target.suggested ?? 0); setDate(today); setMethod('cash'); setNote(''); }
  }, [target, today]);

  const max = target ? target.remaining + (target.edit?.amount ?? 0) : 0;
  const save = async () => {
    if (!target) return;
    if (amount <= 0) return setErr({ msg: 'أدخل مبلغ الدفعة', field: 'amount' });
    if (amount > max) return setErr({ msg: `المبلغ أكبر من المتبقي (${nf(max)})`, field: 'amount' });
    setBusy(true); setErr(null);
    try {
      const body = { amount, paid_on: date, method, note };
      if (target.edit) await api(`/api/payments/${target.edit.id}`, { method: 'PUT', body });
      else {
        const r = await api<{ completed: boolean }>(`/api/students/${target.studentId}/payments`, { body });
        if (r.completed) toast('🎉 اكتملت جميع أقساط الطالب', 'ok');
      }
      toast(target.edit ? 'تم تعديل الدفعة' : 'تم تسجيل الدفعة بنجاح');
      refreshUnread();
      onSaved(); onClose();
    } catch (e: any) { setErr({ msg: e.message, field: e.field }); } finally { setBusy(false); }
  };

  return (
    <Modal open={!!target} onClose={onClose} title={target?.edit ? 'تعديل دفعة' : 'تسجيل دفعة'} icon={<Wallet className="size-5" />}
      sub={target && <>الطالب: <b className="text-ink">{target.studentName}</b> · المتبقي: <b className="num text-ink">{nf(target.remaining)}</b> {settings.currency_symbol}</>}
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="gold" loading={busy} onClick={save}>{target?.edit ? 'حفظ التعديل' : 'تسجيل الدفعة'}</Button></>}>
      <div className="space-y-4 pt-1">
        <Field label="المبلغ المستلم" required error={err?.field === 'amount' ? err.msg : undefined} hint={target?.hint}>
          <MoneyInput value={amount} onChange={setAmount} suffix={settings.currency_symbol} autoFocus invalid={err?.field === 'amount'} />
        </Field>
        {!target?.edit && target && target.remaining > 0 && (
          <div className="flex flex-wrap gap-2 -mt-1">
            {[...new Set([target.suggested, target.remaining].filter((x): x is number => !!x && x <= target.remaining))].map((v) => (
              <button key={v} type="button" onClick={() => setAmount(v)} className="px-3 h-8 rounded-full text-[13px] font-semibold bg-surface-3/70 hover:bg-surface-3 border border-line transition cursor-pointer">
                {v === target.remaining ? 'كامل المتبقي' : 'قيمة القسط'}: <span className="num">{nf(v)}</span>
              </button>
            ))}
          </div>
        )}
        <Field label="تاريخ الدفع" required error={err?.field === 'paid_on' ? err.msg : undefined}>
          <input type="date" className="field" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="طريقة الدفع">
          <Segmented value={method} onChange={setMethod} options={Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="ملاحظة (اختياري)">
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="مثال: استلمها والد الطالب" />
        </Field>
        {err && !['amount', 'paid_on'].includes(err.field || '') && <p className="rounded-xl bg-bad-bg text-bad px-4 py-3 text-sm">{err.msg}</p>}
      </div>
    </Modal>
  );
}
