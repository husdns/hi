import { ChevronDown, Info, Mic, Pause, Play, RotateCcw, ShieldAlert, Sparkles, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../app/store';
import { parseSingleValue, parseStudentText, type ParsedField, type Segment, type VoiceCommand } from '../core/parser';
import { KIND_LABEL, type RecordKind } from '../core/schema';
import { emptyStudent, kindOf, markReviewed, missingRequired } from '../core/students';
import type { Student } from '../core/types';
import { listenOnce, SPEECH_ERRORS, SpeechListener, speechSupported, type ListenState } from '../features/speech';
import { EditorFooter } from '../ui/EditorFooter';
import { Badge, Button, Confirm, cx, KindSwitch, PageHeader, Sheet, Surface, Toggle } from '../ui/kit';
import { StudentEditor, type FieldIssue } from '../ui/StudentEditor';

const COMMAND_HELP = [
  ['طالب جديد', 'يحفظ الحالي كمسودة ويبدأ طالباً جديداً'],
  ['موظف جديد', 'يحفظ الحالي ويبدأ استمارة موظف/تدريسي (منفصلة عن الطلاب)'],
  ['صحح اسم الأب إلى علي', 'يستبدل قيمة الحقل مباشرة (أو: غيّر / عدّل … إلى …)'],
  ['تعديل اسم الأب', 'بدون قيمة: ينقلك للحقل لتنطقه من جديد'],
  ['الحقل التالي', 'ينتقل للحقل التالي'],
  ['مراجعة البيانات', 'يعرض ملخص الطالب'],
  ['احفظ المسودة', 'يحفظ على الجهاز'],
  ['حذف المسودة', 'يطلب تأكيداً باللمس قبل الحذف'],
];

export default function VoicePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { schemaFor, settings, updateSettings, students, saveStudent, removeStudent, toast, log } = useStore();
  const [params] = useSearchParams();
  const [student, setStudent] = useState<Student>(() => students.find((s) => s.id === id) ?? emptyStudent('voice', params.get('kind') === 'staff' ? 'staff' : 'student'));
  const kind = kindOf(student);
  const schema = schemaFor(kind);
  const one_ = KIND_LABEL[kind].one;
  const [segments, setSegments] = useState<Segment[]>([]);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [state, setState] = useState<ListenState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Record<string, FieldIssue | undefined>>({});
  const [activeKey, setActiveKey] = useState<string | undefined>(settings.guidedVoice ? schema[0]?.key : undefined);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [listeningKey, setListeningKey] = useState<string | null>(null);
  const [askConsent, setAskConsent] = useState<null | (() => void)>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [dirty, setDirty] = useState(false);
  const supported = useMemo(speechSupported, []);
  const useMic = supported && settings.speechEngine === 'webspeech';

  const lastApplied = useRef<Record<string, string>>({});
  const listener = useRef<SpeechListener | null>(null);
  // refs so speech callbacks always see fresh state
  const stRef = useRef(student); stRef.current = student;
  const segRef = useRef(segments); segRef.current = segments;
  const pendRef = useRef(pendingKey); pendRef.current = pendingKey;
  const activeRef = useRef(activeKey); activeRef.current = activeKey;

  useEffect(() => () => listener.current?.abort(), []);

  const nextEmpty = useCallback((after?: string) => {
    const i = after ? schema.findIndex((f) => f.key === after) : -1;
    const rest = [...schema.slice(i + 1), ...schema.slice(0, i + 1)];
    return rest.find((f) => !stRef.current.fields[f.key]?.value)?.key ?? schema[Math.min(i + 1, schema.length - 1)]?.key;
  }, [schema]);

  const applyFields = useCallback((parsed: Record<string, ParsedField>, force = false) => {
    const s = { ...stRef.current, fields: { ...stRef.current.fields } };
    const iss: Record<string, FieldIssue | undefined> = {};
    let changed = false;
    for (const pf of Object.values(parsed)) {
      if (!force && lastApplied.current[pf.key] === pf.raw) continue;
      lastApplied.current[pf.key] = pf.raw;
      const label = schema.find((f) => f.key === pf.key)?.label ?? '';
      if (pf.status === 'unclear') {
        iss[pf.key] = { tone: 'bad', text: `${pf.reason ?? 'غير واضح'}. انطق «${label}» ثم القيمة مرة أخرى، أو اكتبها.` };
        continue;
      }
      s.fields[pf.key] = { value: pf.value, source: 'voice', engine: 'webspeech', raw: pf.raw, confidence: pf.confidence, needsConfirm: pf.status === 'needsConfirm' };
      if (pf.corrected) iss[pf.key] = { tone: 'warn', text: `صُحّح إلى «${pf.value}»` };
      if (pf.status === 'needsConfirm') iss[pf.key] = { tone: 'warn', text: pf.reason ?? 'تأكد من القيمة' };
      else if (!pf.corrected) iss[pf.key] = undefined;
      changed = true;
    }
    if (changed) { setStudent(s); stRef.current = s; setDirty(true); }
    setIssues((prev) => ({ ...prev, ...iss }));
    return Object.keys(parsed).length;
  }, [schema]);

  const saveDraft = useCallback(async (s = stRef.current) => {
    if (!Object.values(s.fields).some((f) => f.value)) { toast('لا توجد بيانات لحفظها', 'warn'); return null; }
    const saved = await saveStudent(s);
    setStudent(saved); stRef.current = saved; setDirty(false);
    return saved;
  }, [saveStudent, toast]);

  const resetForNew = useCallback((k: RecordKind = kindOf(stRef.current)) => {
    const fresh = emptyStudent('voice', k);
    const sch = schemaFor(k);
    setStudent(fresh); stRef.current = fresh;
    setSegments([]); segRef.current = [];
    setTranscript(''); setIssues({}); lastApplied.current = {};
    setActiveKey(settings.guidedVoice ? sch[0]?.key : undefined);
    setPendingKey(null); setDirty(false);
    if (id) nav('/voice', { replace: true });
  }, [id, nav, schemaFor, settings.guidedVoice]);

  const runCommand = useCallback(async (c: VoiceCommand) => {
    switch (c.type) {
      case 'newStudent':
      case 'newStaff': {
        const k: RecordKind = c.type === 'newStaff' ? 'staff' : 'student';
        const had = Object.values(stRef.current.fields).some((f) => f.value);
        if (had) await saveDraft();
        resetForNew(k);
        toast(had ? `حُفظ السجل السابق كمسودة — ${KIND_LABEL[k].one} جديد` : `${KIND_LABEL[k].one} جديد`, 'ok');
        break;
      }
      case 'deleteDraft': setAskDelete(true); break;
      case 'nextField': {
        const n = nextEmpty(activeRef.current);
        setActiveKey(n); setPendingKey(n ?? null);
        break;
      }
      case 'review': setShowReview(true); break;
      case 'saveDraft': if (await saveDraft()) toast('حُفظت المسودة', 'ok'); break;
      case 'edit': {
        setActiveKey(c.field); setPendingKey(c.field);
        toast(`قل «${schema.find((f) => f.key === c.field)?.label}» الجديد`, 'info');
        break;
      }
    }
  }, [nextEmpty, resetForNew, saveDraft, schema, toast]);

  const handleSegment = useCallback((seg: Segment) => {
    if (!seg.text) return;
    const one = parseStudentText([seg], schema, { commands: true, minConfidence: settings.minConfidence });
    const segs = [...segRef.current, seg];
    setSegments(segs); segRef.current = segs;
    setTranscript(segs.map((x) => x.text).join('، '));
    log({ action: 'voice.parse', count: Object.keys(one.fields).length });

    const target = pendRef.current ?? (settings.guidedVoice ? activeRef.current : undefined);
    if (Object.keys(one.fields).length === 0 && one.commands.length === 0 && target) {
      // the whole utterance answers the active field
      const pf = parseSingleValue(seg.text ? [seg] : [], target, settings.minConfidence, schema.find((f) => f.key === target));
      lastApplied.current[target] = '';
      applyFields({ [target]: pf }, true);
      if (pf.status !== 'unclear') {
        setPendingKey(null);
        if (settings.guidedVoice) { const n = nextEmpty(target); setActiveKey(n); }
      }
      return;
    }
    const full = parseStudentText(segs, schema, { commands: true, minConfidence: settings.minConfidence });
    applyFields(full.fields);
    if (Object.keys(one.fields).length) setPendingKey(null);
    // "صحح اسم الأب إلى علي": the value came with the command, no need to ask again
    one.commands.filter((c) => !(c.type === 'edit' && one.fields[c.field]?.value)).forEach((c) => { void runCommand(c); });
  }, [applyFields, log, nextEmpty, runCommand, schema, settings.guidedVoice, settings.minConfidence]);

  const withConsent = (fn: () => void) => {
    if (settings.webSpeechConsent) fn();
    else setAskConsent(() => fn);
  };

  const startListening = () => withConsent(() => {
    setError(null);
    if (!listener.current) {
      listener.current = new SpeechListener(settings.speechLang, {
        onFinal: handleSegment,
        onInterim: setInterim,
        onState: (s, err) => { setState(s); if (err) setError(SPEECH_ERRORS[err] ?? `خطأ في التعرّف الصوتي (${err})`); },
      });
    }
    listener.current.start();
  });
  // keep the listener pointed at the latest handler
  useEffect(() => {
    if (!listener.current) return;
    listener.current.setEvents({
      onFinal: handleSegment,
      onInterim: setInterim,
      onState: (s, err) => { setState(s); if (err) setError(SPEECH_ERRORS[err] ?? `خطأ في التعرّف الصوتي (${err})`); },
    });
  }, [handleSegment]);

  const toggleMic = () => {
    if (state === 'listening') listener.current?.pause();
    else startListening();
  };

  const respeak = (key: string) => withConsent(async () => {
    if (state === 'listening') listener.current?.pause();
    setListeningKey(key); setActiveKey(key);
    try {
      const seg = await listenOnce(settings.speechLang);
      if (!seg) { toast('لم يُسمع شيء، حاول مرة أخرى', 'warn'); return; }
      const pf = parseSingleValue([seg], key, settings.minConfidence, schema.find((f) => f.key === key));
      lastApplied.current[key] = '';
      applyFields({ [key]: pf }, true);
    } catch (e) {
      setError(SPEECH_ERRORS[(e as Error).message] ?? 'تعذّر التعرّف الصوتي');
    } finally {
      setListeningKey(null);
    }
  });

  const reanalyse = () => {
    const segs: Segment[] = transcript.trim() ? [{ text: transcript }] : [];
    setSegments(segs); segRef.current = segs;
    const r = parseStudentText(segs, schema, { commands: true, minConfidence: settings.minConfidence });
    lastApplied.current = {};
    const n = applyFields(r.fields, true);
    toast(n ? `استُخرج ${n} حقل من النص` : 'لم أجد أسماء حقول في النص. اذكر اسم الحقل قبل كل اسم.', n ? 'ok' : 'warn');
  };

  const missing = missingRequired(student, schema);

  return (
    <div>
      <PageHeader title={`إضافة ${one_} صوتياً`} subtitle="اذكر اسم الحقل ثم القيمة. لن يُكتب أي شيء غير مسموع بوضوح."
        actions={<Button size="sm" variant="ghost" onClick={() => setShowHelp(true)} icon={<Info className="size-4.5" strokeWidth={1.75} />}>الأوامر</Button>} />
      {!id && !Object.values(student.fields).some((f) => f.value) && (
        <KindSwitch value={kind} onChange={(k) => resetForNew(k)} />
      )}

      {useMic ? (
        <Surface className="flex flex-col items-center px-4 pt-7 pb-5 text-center">
          <button onClick={toggleMic} aria-pressed={state === 'listening'} aria-label={state === 'listening' ? 'إيقاف مؤقت' : 'ابدأ الاستماع'}
            className={cx('press relative isolate grid size-28 place-items-center rounded-full text-[oklch(0.2_0.05_265)] elev-2', state === 'listening' ? 'mic-ring bg-gold' : 'bg-gold')}>
            {state === 'listening' ? <Pause className="size-10" strokeWidth={2} /> : state === 'paused' ? <Play className="size-10" strokeWidth={2} /> : <Mic className="size-11" strokeWidth={2} />}
          </button>
          <p className="mt-4 font-semibold" aria-live="polite">
            {state === 'listening' ? 'أستمع… تكلّم بشكل طبيعي' : state === 'paused' ? 'متوقف مؤقتاً — اضغط للاستكمال' : state === 'error' ? 'توقف الاستماع' : 'اضغط وتكلّم'}
          </p>
          <p className="mt-0.5 min-h-7 max-w-sm text-[0.95rem] text-ink-3">{interim || (activeKey && (pendingKey || settings.guidedVoice) ? `الحقل الحالي: ${schema.find((f) => f.key === activeKey)?.label}` : 'مثال: اسم الطالب أحمد، اسم الأب علي، اسم الجد حسن')}</p>
          {error && <p className="mt-2 rounded-xl bg-bad-soft px-3 py-2 text-[0.92rem] text-bad" role="alert">{error}</p>}
          <div className="mt-3 w-full max-w-sm border-t border-line/70 pt-2">
            <Toggle checked={settings.guidedVoice} onChange={(v) => { updateSettings({ guidedVoice: v }); setActiveKey(v ? nextEmpty() : undefined); }}
              label="وضع حقل بحقل" hint="المساعد يحدد الحقل وأنت تنطق الاسم فقط، ثم ينتقل تلقائياً" />
          </div>
        </Surface>
      ) : (
        <Surface className="p-4">
          <p className="flex items-start gap-2 font-semibold text-warn"><ShieldAlert className="mt-1 size-5 shrink-0" strokeWidth={1.75} />
            {supported ? 'التعرّف الصوتي من المتصفح متوقف في الإعدادات.' : 'هذا المتصفح لا يدعم التعرّف الصوتي (Web Speech API).'}</p>
          <p className="mt-1 text-[0.95rem] text-ink-2">البديل: اضغط داخل مربع النص بالأسفل ثم زر الميكروفون في لوحة مفاتيح Gboard وتكلّم بنفس الطريقة، ثم اضغط «تحليل النص». يمكن تنزيل حزمة العربية في Gboard للتعرّف دون إنترنت.</p>
        </Surface>
      )}

      <Surface className="mt-3 p-4">
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="transcript" className="font-semibold text-ink-2">النص المسموع <span className="font-normal text-ink-3">(قابل للتعديل)</span></label>
          {segments.length > 0 && <Badge className="tnum">{segments.length} مقطع</Badge>}
        </div>
        <textarea id="transcript" value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={3} lang="ar"
          placeholder="سيظهر هنا ما تقوله، ويمكنك الكتابة أو اللصق أيضاً"
          className="w-full resize-y rounded-xl border border-line bg-canvas/60 p-3 text-[1.02rem] leading-8 outline-none focus:border-gold focus:ring-2 focus:ring-gold/30" />
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="outline" icon={<Wand2 className="size-4" strokeWidth={1.75} />} onClick={reanalyse} disabled={!transcript.trim()}>تحليل النص</Button>
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" strokeWidth={1.75} />} onClick={() => { setTranscript(''); setSegments([]); segRef.current = []; lastApplied.current = {}; }}>مسح النص</Button>
        </div>
      </Surface>

      <div className="mt-5 mb-2 flex items-center justify-between px-1">
        <h2 className="font-semibold text-ink-2">بيانات {kind === 'staff' ? 'الموظف' : 'الطالب'} بترتيب الاستمارة</h2>
        {missing.length > 0 ? <Badge tone="warn" className="tnum">ناقص {missing.length}</Badge> : <Badge tone="ok"><Sparkles className="size-3.5" />مكتمل</Badge>}
      </div>
      <StudentEditor student={student} schema={schema} issues={issues}
        onChange={(s) => { setStudent(s); stRef.current = s; setDirty(true); setIssues({}); }}
        activeKey={activeKey} onActivate={setActiveKey}
        onRespeak={useMic ? respeak : undefined} listeningKey={listeningKey} />

      <EditorFooter student={student} dirty={dirty} onSaved={(s) => { setStudent(s); stRef.current = s; setDirty(false); }} onDeleted={() => resetForNew()} />
      <Button variant="ghost" block className="mt-2" onClick={() => runCommand({ type: kind === 'staff' ? 'newStaff' : 'newStudent' })}>{one_} جديد (يحفظ الحالي كمسودة)</Button>

      <Sheet open={!!askConsent} onClose={() => setAskConsent(null)} title="قبل تشغيل الميكروفون"
        footer={<>
          <Button variant="gold" className="flex-1" onClick={() => { updateSettings({ webSpeechConsent: true }); const fn = askConsent; setAskConsent(null); fn?.(); }}>أوافق، شغّل الميكروفون</Button>
          <Button variant="ghost" className="flex-1" onClick={() => { updateSettings({ speechEngine: 'manual' }); setAskConsent(null); }}>استخدم الكتابة بدلاً من ذلك</Button>
        </>}>
        <div className="space-y-2 text-[0.98rem] text-ink-2">
          <p>التعرّف الصوتي يتم بواسطة <b>خدمة المتصفح</b> نفسه. في Chrome على Android تُرسل مقاطع الصوت إلى خوادم Google لتحويلها إلى نص، ثم يعود النص فقط إلى هذا التطبيق.</p>
          <p>هذا التطبيق لا يسجّل الصوت ولا يحفظه ولا يرسله لأي خادم آخر. النص المستخرج يبقى على جهازك.</p>
          <p className="text-ink-3">يمكنك سحب الموافقة في أي وقت من الإعدادات.</p>
        </div>
      </Sheet>

      <Sheet open={showReview} onClose={() => setShowReview(false)} title="مراجعة البيانات"
        footer={<>
          <Button variant="gold" className="flex-1" disabled={missing.length > 0} onClick={async () => {
            try { const s = await saveStudent(markReviewed(student, schema, { dropCrops: settings.dropCropsOnReview }), { keepReview: true }); setStudent(s); stRef.current = s; setShowReview(false); toast('تمت المراجعة — جاهز لـ EMIS', 'ok'); }
            catch { toast('هناك حقول تحتاج تأكيداً', 'warn'); }
          }}>تأكيد المراجعة</Button>
          <Button variant="ghost" className="flex-1" onClick={() => setShowReview(false)}>متابعة التعديل</Button>
        </>}>
        <dl className="divide-y divide-line/70">
          {schema.map((f) => (
            <div key={f.key} className="flex min-h-11 items-center gap-3 py-1.5">
              <dt className="w-32 shrink-0 text-[0.92rem] text-ink-3">{f.label}{f.required && ' *'}</dt>
              <dd className={cx('font-semibold', !student.fields[f.key]?.value && 'text-bad font-normal')}>{student.fields[f.key]?.value || (f.required ? 'ناقص' : '—')}</dd>
            </div>
          ))}
        </dl>
      </Sheet>

      <Sheet open={showHelp} onClose={() => setShowHelp(false)} title="الأوامر الصوتية">
        <ul className="space-y-2">
          {COMMAND_HELP.map(([c, d]) => (
            <li key={c} className="rounded-xl bg-surface-2 px-3 py-2"><b className="text-gold-ink">«{c}»</b><span className="block text-[0.9rem] text-ink-3">{d}</span></li>
          ))}
        </ul>
        <details className="mt-3 text-[0.95rem] text-ink-2">
          <summary className="flex cursor-pointer items-center gap-1 font-semibold">كلمات الحقول المفهومة <ChevronDown className="size-4" /></summary>
          <ul className="mt-2 space-y-1">{schema.map((f) => <li key={f.key}><b>{f.label}:</b> {f.aliases.slice(0, 5).join('، ')}</li>)}</ul>
          <p className="mt-2 text-ink-3">للتصحيح أثناء الكلام قل «لا» أو «قصدي» ثم الاسم الصحيح: «اسم الأب علي، لا قصدي حسين»، أو لاحقاً: «صحح اسم الأب إلى حسين».</p>
          <p className="mt-1 text-ink-3">التواريخ تُنطق أرقاماً: «تاريخ الميلاد 12 3 2015» أو «12 آذار 2015». الجنس: «ذكر/أنثى/ولد/بنت».</p>
        </details>
      </Sheet>

      <Confirm open={askDelete} onClose={() => setAskDelete(false)} danger title="حذف المسودة؟" confirmLabel="حذف"
        body="سيُحذف السجل الحالي من الجهاز."
        onConfirm={async () => { if (students.some((s) => s.id === stRef.current.id)) await removeStudent(stRef.current.id); resetForNew(); toast('حُذفت المسودة', 'ok'); }} />
    </div>
  );
}
