import { History, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useStore } from '../app/store';
import { clearLogs, listLogs } from '../core/db';
import type { LogAction, LogEntry } from '../core/types';
import { Button, Confirm, Empty, fmtDate, PageHeader, Surface } from '../ui/kit';

const TEXT: Record<LogAction, (e: LogEntry) => string> = {
  'student.create': () => 'إنشاء مسودة طالب',
  'student.update': () => 'تعديل بيانات طالب',
  'student.delete': (e) => (e.count ? `حذف ${e.count} طالب` : 'حذف طالب'),
  'student.review': () => 'تأكيد مراجعة طالب',
  'student.entered': () => 'تعليم طالب كمُدخل في EMIS',
  'voice.parse': (e) => `تحليل كلام (${e.count ?? 0} حقل)`,
  'ocr.run': (e) => `قراءة ${e.count ?? 0} صورة`,
  'excel.import': (e) => `استيراد ${e.count ?? 0} طالب من Excel`,
  'excel.export': (e) => `تصدير ${e.count ?? 0} طالب إلى Excel`,
  'vision.ocr': (e) => `قراءة بالرؤية عبر Worker (${e.count ?? 0} صورة)`,
  'export.profile': (e) => `تصدير ${e.count ?? 0} سجل بملف تصدير ${e.detail ?? ''}`,
  'emis.copy': (e) => `نسخ بيانات ${e.count ?? 1} طالب لـ EMIS`,
  'emis.bridge': () => 'استخدام جسر EMIS',
  'data.wipe': () => 'حذف جميع البيانات',
  'lock.enable': () => 'تفعيل القفل والتشفير',
  'lock.disable': () => 'إيقاف القفل',
  'settings.update': () => 'تعديل الإعدادات',
  error: (e) => `خطأ (${e.detail ?? 'غير معروف'})`,
};

export default function LogPage() {
  const { toast } = useStore();
  const [logs, setLogs] = useState<LogEntry[] | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => { listLogs().then(setLogs); }, []);

  return (
    <div>
      <PageHeader title="سجل العمليات" subtitle="لا يحتوي السجل أسماء الطلاب، فقط نوع العملية ووقتها ومعرّفاً داخلياً."
        actions={logs?.length ? <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setAsk(true)}>مسح</Button> : undefined} />
      {logs && logs.length === 0 && <Empty icon={<History className="size-7" />} title="السجل فارغ" />}
      {logs && logs.length > 0 && (
        <Surface as="div" className="overflow-hidden">
          <ol className="divide-y divide-line/70">
            {logs.map((e) => (
              <li key={e.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                <span className={`size-2 shrink-0 rounded-full ${e.action === 'error' ? 'bg-bad' : e.action.startsWith('emis') || e.action === 'student.entered' ? 'bg-gold' : 'bg-ok'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{TEXT[e.action]?.(e) ?? e.action}</span>
                  <span className="block text-[0.82rem] text-ink-3 tnum">{fmtDate(e.at)}{e.studentId && <> · <bdi dir="ltr">#{e.studentId.slice(0, 8)}</bdi></>}</span>
                </span>
              </li>
            ))}
          </ol>
        </Surface>
      )}
      <Confirm open={ask} onClose={() => setAsk(false)} title="مسح السجل؟" confirmLabel="مسح" danger body="لن تتأثر بيانات الطلاب."
        onConfirm={async () => { await clearLogs(); setLogs([]); toast('مُسح السجل', 'ok'); }} />
    </div>
  );
}
