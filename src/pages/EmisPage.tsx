import { BookmarkPlus, CheckCircle2, CircleDashed, ClipboardCopy, ClipboardX, Download, ExternalLink, FlaskConical, ListOrdered, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../app/store';
import { bookmarkletUrl, encodePayload, userScript } from '../bridge/payload';
import { displayName } from '../core/students';
import { Badge, Button, copyText, cx, downloadBlob, Empty, fmtNum, PageHeader, Section, Surface } from '../ui/kit';

type Verdict = 'no' | 'partial' | 'yes' | 'na';
const ICON = { no: XCircle, partial: CircleDashed, yes: CheckCircle2, na: CircleDashed };
const TONE = { no: 'text-bad', partial: 'text-warn', yes: 'text-ok', na: 'text-ink-3' };

const CHECKS: { title: string; verdict: Verdict; text: string }[] = [
  { title: '1. واجهة برمجة (API) رسمية موثّقة', verdict: 'no', text: 'لم يُعثر على API عامة موثّقة لنظام EMIS العراقي. النظام تطبيق ويب يتطلب تسجيل دخول، ولا يوجد لدى هذا التطبيق أي صلاحية أو مفتاح رسمي. لم نحاول أي طريق غير رسمي.' },
  { title: '2. استيراد رسمي للطلاب', verdict: 'na', text: 'غير مؤكد من خارج النظام. إن كانت صفحة EMIS لديك تقبل ملف Excel فارفع قالب الاستيراد الذي يعطيك إياه في «تصدير لـ EMIS»: يقرأ التطبيق أعمدته، تربطها بالحقول مرة واحدة، ثم يكتب السجلات داخل نفس القالب (XLSX أو CSV أو ZIP). بدون قالب رسمي يتوفر «قالب أولي غير معتمد» فقط.' },
  { title: '3. التعبئة عبر واجهة المتصفح', verdict: 'partial', text: 'منفّذة: «جسر EMIS» يعمل داخل صفحة EMIS المفتوحة في متصفحك بعد تسجيل دخولك بنفسك، يجد الحقول بأسمائها، يكتب القيم، يتحقق منها، ويتوقف عند أي خطأ، ولا يضغط الحفظ. مُختبر آلياً على صفحة تدريب محلية فقط — لم يُختبر على EMIS الحقيقي لعدم توفر حساب.' },
  { title: '4. أتمتة Android (Accessibility Service)', verdict: 'no', text: 'دُرست ولم تُنفَّذ: تحتاج تطبيق APK أصلي منفصل وصلاحية «إمكانية الوصول» الحساسة، وبناؤه واختباره يتطلب جهازاً وحساب EMIS حقيقيين. على متصفح Chrome تكون شجرة إمكانية الوصول لحقول الويب أقل موثوقية من الجسر أعلاه، لذا الجسر هو الطريق الأوثق حالياً.' },
];

export default function EmisPage() {
  const { students, schemaFor, settings, updateSettings, toast, log, saveMany } = useStore();
  const nav = useNavigate();
  const ready = useMemo(() => students.filter((s) => s.reviewStatus === 'reviewed' && s.entryStatus !== 'entered'), [students]);
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = ready.filter((s) => picked.includes(s.id));
  const [url, setUrl] = useState(settings.emisUrl);

  const copyCode = async () => {
    const list = chosen.length ? chosen : ready;
    if (!list.length) return;
    if (await copyText(encodePayload(list, (s) => schemaFor(s.kind)))) {
      await saveMany(list.map((s) => (s.entryStatus === 'ready' ? { ...s, entryStatus: 'sent' as const } : s)));
      log({ action: 'emis.copy', count: list.length });
      toast(`نُسخ رمز ${fmtNum(list.length)} طالب — افتح EMIS وشغّل الجسر`, 'ok');
    } else toast('تعذّر النسخ', 'bad');
  };

  const saveUrl = () => {
    try {
      const u = new URL(url.trim());
      if (u.protocol !== 'https:') { toast('استخدم رابطاً يبدأ بـ https', 'warn'); return; }
      updateSettings({ emisUrl: u.href });
      toast('حُفظ رابط EMIS', 'ok');
    } catch { toast('رابط غير صالح', 'warn'); }
  };

  return (
    <div>
      <PageHeader title="الاتصال بنظام EMIS" subtitle="المساعد لا يسجّل الدخول ولا يتجاوز أي حماية، ولا يضغط زر الحفظ أبداً." />

      <Section title="نتيجة فحص طرق الربط">
        <Surface as="div" className="divide-y divide-line/60">
          {CHECKS.map((c) => {
            const I = ICON[c.verdict];
            return (
              <details key={c.title} className="group px-4 py-3" open={c.verdict === 'partial'}>
                <summary className="flex cursor-pointer items-center gap-2 font-semibold">
                  <I className={cx('size-5 shrink-0', TONE[c.verdict])} strokeWidth={1.75} />
                  <span className="flex-1">{c.title}</span>
                  <Badge tone={c.verdict === 'partial' ? 'gold' : c.verdict === 'no' ? 'bad' : 'neutral'}>{c.verdict === 'partial' ? 'منفّذ — يحتاج تجربتك' : c.verdict === 'no' ? 'غير متاح' : 'غير مؤكد'}</Badge>
                </summary>
                <p className="mt-2 text-[0.93rem] text-ink-2">{c.text}</p>
              </details>
            );
          })}
        </Surface>
      </Section>

      <Section title="رابط EMIS">
        <Surface className="p-4">
          <div className="flex gap-2">
            <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" inputMode="url" placeholder="https://…" aria-label="رابط نظام EMIS"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-canvas/60 px-3 outline-none focus:border-gold" />
            <Button onClick={saveUrl}>حفظ</Button>
          </div>
          <p className="mt-2 text-[0.85rem] text-ink-3">أدخل رابط EMIS الرسمي الذي تستخدمه عادةً. لا نحفظ اسم المستخدم أو كلمة المرور.</p>
          {settings.emisUrl && <a href={settings.emisUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex"><Button variant="outline" size="sm" icon={<ExternalLink className="size-4" />}>فتح EMIS</Button></a>}
        </Surface>
      </Section>

      <Section title="إرسال الطلاب الجاهزين">
        {ready.length === 0 ? (
          <Surface><Empty icon={<ListOrdered className="size-7" />} title="لا يوجد طلاب جاهزون" body="الطالب يصبح جاهزاً بعد اكتمال الحقول الإلزامية وتأكيد المراجعة." action={<Link to="/review"><Button variant="gold">مراجعة المسودات</Button></Link>} /></Surface>
        ) : (
          <Surface as="div" className="overflow-hidden">
            <ul className="divide-y divide-line/60">
              {ready.map((s) => (
                <li key={s.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                  <input type="checkbox" className="size-5 accent-[var(--gold)]" aria-label={`اختيار ${displayName(s)}`} checked={picked.includes(s.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))} />
                  <span className="min-w-0 flex-1 truncate font-medium">{displayName(s)}</span>
                  {s.entryStatus === 'sent' && <Badge tone="gold">قيد التعبئة</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => nav(`/emis/fill/${s.id}`)}>نسخ متتابع</Button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 border-t border-line/60 p-3">
              <Button variant="gold" className="flex-1" icon={<ClipboardCopy className="size-4.5" />} onClick={copyCode}>
                نسخ رمز التعبئة ({fmtNum(chosen.length || ready.length)})
              </Button>
              <Button variant="ghost" icon={<ClipboardX className="size-4.5" />} onClick={async () => { await copyText(' '); toast('أُفرغت الحافظة', 'ok'); }}>إفراغ الحافظة</Button>
            </div>
          </Surface>
        )}
      </Section>

      <Section title="تثبيت جسر EMIS على Android">
        <Surface className="p-4 text-[0.95rem] text-ink-2">
          <h3 className="font-display text-lg font-bold text-ink">الطريقة أ: Chrome (إشارة مرجعية)</h3>
          <ol className="mt-2 list-decimal space-y-1.5 ps-5">
            <li>اضغط «نسخ كود الجسر».</li>
            <li>في Chrome أضف أي صفحة إلى الإشارات المرجعية (☆)، ثم عدّلها: الاسم <b>emisfill</b>، والرابط: الصق الكود مكان الرابط.</li>
            <li>افتح EMIS وسجّل دخولك بنفسك وادخل صفحة إضافة طالب.</li>
            <li>اكتب <b>emisfill</b> في شريط العنوان واختر الإشارة المرجعية من الاقتراحات — ستظهر لوحة المساعد أسفل الصفحة.</li>
            <li>الصق رمز التعبئة ← «قراءة الرمز» ← «تعبئة الحقول». راجع ثم اضغط حفظ في EMIS بنفسك.</li>
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="gold" icon={<BookmarkPlus className="size-4.5" />} onClick={async () => { const ok = await copyText(bookmarkletUrl()); log({ action: 'emis.bridge' }); toast(ok ? 'نُسخ كود الجسر' : 'تعذّر النسخ', ok ? 'ok' : 'bad'); }}>نسخ كود الجسر</Button>
            <a href="./practice/emis-practice.html" target="_blank" rel="noopener"><Button icon={<FlaskConical className="size-4.5" />}>صفحة التدريب</Button></a>
          </div>
          <h3 className="mt-5 font-display text-lg font-bold text-ink">الطريقة ب: Firefox + Violentmonkey</h3>
          <p className="mt-1">Firefox على Android يدعم إضافة Violentmonkey/Tampermonkey. ثبّت الإضافة ثم السكربت التالي؛ يظهر زر «مساعد EMIS» داخل صفحات EMIS.</p>
          <Button className="mt-2" icon={<Download className="size-4.5" />} onClick={() => downloadBlob(new Blob([userScript(settings.emisUrl)], { type: 'text/javascript' }), 'emis-assistant.user.js')}>تنزيل السكربت</Button>
          <h3 className="mt-5 font-display text-lg font-bold text-ink">كيف يعمل الجسر</h3>
          <ul className="mt-1 list-disc space-y-1 ps-5">
            <li>يبحث عن كل حقل بنص عنوانه في الصفحة (مثل «اسم الأب»)، لا بالتخمين.</li>
            <li>إن لم يجد الحقل أو وجد أكثر من حقل بنفس الاسم يتوقف ويطلب منك لمس الحقل الصحيح مرة واحدة، ويتذكره بعدها.</li>
            <li>يتحقق أن كل قيمة استقرت في مكانها، ويُعلّم الحقول بالأخضر أو الأحمر.</li>
            <li>زر «اكتشاف حقول الصفحة» يقرأ أسماء حقول EMIS الفعلية وترتيبها لتستوردها في الإعدادات.</li>
          </ul>
        </Surface>
      </Section>
    </div>
  );
}
