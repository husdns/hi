import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { AlarmClock, Bell, BellRing, CheckCheck, Clock, Hourglass, PartyPopper, Send, Smartphone, UserPlus, Wallet, Zap } from 'lucide-react';
import { api, type Notification } from '../lib/api';
import { useMeta } from '../lib/store';
import { ago, dateTimeFromMs } from '../lib/format';
import { enablePush, isIOS, pushState, type PushState } from '../lib/push';
import { Badge, Button, Card, Empty, PageHeader, Segmented, Skeleton, cx, useToast } from '../components/ui';

export const TYPE_LABEL: Record<string, string> = {
  due: 'حلول الموعد', overdue: 'تأخر', remind_day: 'قبل يوم', remind_hour: 'قبل ساعة', remind_custom: 'تذكير مسبق',
  payment: 'دفعة جديدة', completed: 'اكتمال الأقساط', new_student: 'طالب جديد', test: 'تجريبي',
};

export function NotifIcon({ type }: { type: string }) {
  const m: Record<string, [React.ReactNode, string]> = {
    due: [<AlarmClock />, 'bg-warn-bg text-warn'], overdue: [<Hourglass />, 'bg-bad-bg text-bad'],
    remind_day: [<Clock />, 'bg-info-bg text-info'], remind_hour: [<Clock />, 'bg-info-bg text-info'], remind_custom: [<Clock />, 'bg-info-bg text-info'],
    payment: [<Wallet />, 'bg-ok-bg text-ok'], completed: [<PartyPopper />, 'bg-ok-bg text-ok'], new_student: [<UserPlus />, 'bg-surface-3 text-gold'], test: [<Zap />, 'bg-surface-3 text-gold'],
  };
  const [icon, cls] = m[type] ?? [<Bell />, 'bg-surface-3 text-gold'];
  return <span className={cx('size-11 rounded-2xl grid place-items-center shrink-0 [&>svg]:size-5', cls)}>{icon}</span>;
}

export function PushCard() {
  const { vapidPublicKey } = useMeta();
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<number | null>(null);
  const refresh = () => { pushState().then(setState).catch(() => setState('unsupported')); api<{ devices: number }>('/api/push/status').then((r) => setDevices(r.devices)).catch(() => {}); };
  useEffect(refresh, []);
  const enable = async () => {
    if (!vapidPublicKey) return toast('مفتاح الإشعارات غير مُعد على الخادم', 'bad');
    setBusy(true);
    try { await enablePush(vapidPublicKey); toast('تم تفعيل الإشعارات على هذا الجهاز'); refresh(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true);
    try { const r = await api<{ delivered: number; failed: number }>('/api/push/test', { method: 'POST' }); toast(r.delivered ? `أُرسل الإشعار إلى ${r.delivered} جهاز` : 'لم يُرسل إلى أي جهاز — فعّل الإشعارات أولاً', r.delivered ? 'ok' : 'warn'); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const on = state === 'subscribed';
  return (
    <Card className={cx('p-5 md:p-6 relative overflow-hidden', on ? '' : 'gold-ring')}>
      <div className="flex flex-wrap items-center gap-4">
        <span className={cx('size-14 rounded-2xl grid place-items-center shrink-0', on ? 'bg-ok-bg text-ok' : 'gold-bg')}>{on ? <BellRing className="size-7" /> : <Bell className="size-7" />}</span>
        <div className="grow min-w-56">
          <p className="font-bold text-lg">{on ? 'الإشعارات مفعّلة على هذا الجهاز' : 'فعّل الإشعارات على هذا الجهاز'}</p>
          <p className="text-muted text-[14px] mt-0.5 leading-6">
            {state === 'denied' ? 'تم حظر الإشعارات من المتصفح. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات ثم أعد المحاولة.'
              : state === 'ios-needs-install' ? 'على iPhone/iPad: اضغط زر المشاركة ثم "إضافة إلى الشاشة الرئيسية"، وافتح التطبيق من الأيقونة لتفعيل الإشعارات (iOS 16.4 أو أحدث).'
              : state === 'unsupported' ? 'هذا المتصفح لا يدعم إشعارات الويب. استخدم Chrome أو Edge أو Firefox أو Safari الحديث.'
              : 'تصلك تذكيرات الأقساط حتى عندما يكون الموقع مغلقاً. يمكنك تفعيلها على أكثر من جهاز.'}
          </p>
          {devices != null && <p className="text-[12.5px] text-muted mt-1 flex items-center gap-1"><Smartphone className="size-3.5" />الأجهزة المشتركة: {devices}</p>}
        </div>
        <div className="flex gap-2">
          {!on && state !== 'unsupported' && state !== 'ios-needs-install' && <Button variant="gold" loading={busy} icon={<BellRing className="size-5" />} onClick={enable}>تفعيل الإشعارات</Button>}
          <Button variant="outline" loading={busy} icon={<Send className="size-4.5" />} onClick={test}>إرسال تجريبي</Button>
        </div>
      </div>
      {isIOS() && state !== 'subscribed' && state !== 'ios-needs-install' && <p className="mt-3 text-[12.5px] text-muted">تلميح: على iOS تعمل الإشعارات فقط عند فتح التطبيق من أيقونة الشاشة الرئيسية.</p>}
    </Card>
  );
}

export default function Notifications() {
  const { refreshUnread } = useMeta();
  const toast = useToast();
  const [type, setType] = useState('');
  const [items, setItems] = useState<Notification[] | null>(null);
  const [more, setMore] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async (reset: boolean) => {
    setBusy(true);
    const before = !reset && items?.length ? items[items.length - 1].created_at : '';
    try {
      const r = await api<{ notifications: Notification[] }>(`/api/notifications?${new URLSearchParams({ ...(type ? { type } : {}), ...(before ? { before: String(before) } : {}) })}`);
      setItems((prev) => (reset ? r.notifications : [...(prev ?? []), ...r.notifications]));
      setMore(r.notifications.length === 60);
    } finally { setBusy(false); }
  };
  useEffect(() => { setItems(null); load(true); }, [type]);
  const readAll = async () => { await api('/api/notifications/read', { body: {} }); toast('تم تعليم الكل كمقروء'); refreshUnread(); load(true); };
  const readOne = (n: Notification) => { if (!n.read_at) api('/api/notifications/read', { body: { id: n.id } }).then(refreshUnread); };

  return (
    <div>
      <PageHeader title="الإشعارات" sub="سجل جميع التذكيرات والتنبيهات المرسلة" actions={<Button variant="soft" icon={<CheckCheck className="size-5" />} onClick={readAll}>تعليم الكل كمقروء</Button>} />
      <div className="mb-5"><PushCard /></div>
      <Segmented className="mb-4" value={type} onChange={setType} options={[{ value: '', label: 'الكل' }, ...['due', 'overdue', 'remind_day', 'remind_hour', 'payment', 'completed', 'new_student'].map((t) => ({ value: t, label: TYPE_LABEL[t] }))]} />
      {!items ? <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-[22px]" />)}</div>
        : items.length === 0 ? <Card><Empty icon={<Bell className="size-7" />} title="لا توجد إشعارات" sub="ستظهر هنا جميع الإشعارات المرسلة" /></Card>
        : (
          <Card className="p-2 md:p-3">
            <ul>
              {items.map((n, k) => (
                <motion.li key={n.id} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: Math.min(k, 15) * .02 } }}>
                  <Link to={n.url || '/'} onClick={() => readOne(n)} className={cx('flex gap-3 p-3 rounded-2xl transition-colors hover:bg-surface-2', !n.read_at && 'bg-[color-mix(in_oklab,var(--gold)_6%,transparent)]')}>
                    <NotifIcon type={n.type} />
                    <div className="grow min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold">{n.title}</p>
                        {!n.read_at && <span className="size-2 rounded-full gold-bg" />}
                        <Badge tone="muted">{TYPE_LABEL[n.type] ?? n.type}</Badge>
                      </div>
                      <p className="text-[13.5px] text-ink-2 whitespace-pre-line mt-1 leading-6">{n.body}</p>
                      <p className="text-[12px] text-muted mt-1.5" title={dateTimeFromMs(n.created_at)}>{ago(n.created_at)} · {n.delivered ? `وصل إلى ${n.delivered} جهاز` : 'لم يُرسل لأي جهاز'}{n.failed ? ` · فشل ${n.failed}` : ''}</p>
                    </div>
                  </Link>
                </motion.li>
              ))}
            </ul>
            {more && <div className="text-center p-3"><Button variant="soft" loading={busy} onClick={() => load(false)}>عرض المزيد</Button></div>}
          </Card>
        )}
    </div>
  );
}
