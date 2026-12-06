import { Camera, Crop, Eye, ImagePlus, LayoutTemplate, Loader2, RotateCw, ScanText, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../app/store';
import { getKv, putKv } from '../core/db';
import { checkValue } from '../core/fieldTypes';
import { toZones, type Box, type FormTemplate, type Located } from '../core/layout';
import { KIND_LABEL, type RecordKind } from '../core/schema';
import { emptyStudent, needsConfirmFor } from '../core/students';
import type { FieldValue, Student } from '../core/types';
import { readPage, type PageRead } from '../features/formReader';
import { cropTo, DEFAULT_PREP, fileToCanvas, preprocess, recognizeField, thumbnail, type PrepOptions, type PrepResult } from '../features/ocr';
import { mergeVision, VISION_ERRORS, visionRead } from '../features/vision';
import { CropEditor, type Rect } from '../ui/CropEditor';
import { EditorFooter } from '../ui/EditorFooter';
import { Badge, Button, cx, PageHeader, Sheet, Surface, Toggle } from '../ui/kit';
import { StudentEditor, type FieldIssue } from '../ui/StudentEditor';

interface Shot {
  id: string;
  file: File;
  url: string;
  prep: PrepOptions;
  status: 'new' | 'working' | 'done' | 'error';
  progress: number;
  stage?: string;
  preview?: string;
  skew?: number;
  warped?: boolean;
  read?: Omit<PageRead, 'page'> & { text: string; confidence: number };
}

interface Result { student: Student; issues: Record<string, FieldIssue | undefined>; shotIds: string[] }
type KindChoice = RecordKind | 'auto';
const TEMPLATES_KEY = 'formTemplates';
const PREP_TOGGLES = [['paper', 'كشف حدود الورقة وتصحيح المنظور'], ['shadows', 'إزالة الظلال والإضاءة غير المتساوية'], ['denoise', 'إزالة التشويش'], ['deskew', 'تصحيح الميلان'], ['contrast', 'تحسين التباين'], ['sharpen', 'زيادة الحدة'], ['autoCrop', 'قص تلقائي للمحتوى'], ['binarize', 'أبيض وأسود (للصور الباهتة)']] as const;
const HOW: Record<string, string> = { template: 'من القالب المحفوظ', 'label-right': 'بجانب العنوان المطبوع', 'label-below': 'تحت العنوان المطبوع', 'text-scan': 'من نص الصفحة' };

export default function OcrPage() {
  const { schemaFor, settings, saveMany, toast, log } = useStore();
  const nav = useNavigate();
  const [shots, setShots] = useState<Shot[]>([]);
  const [kindChoice, setKindChoice] = useState<KindChoice>('auto');
  const [perImage, setPerImage] = useState(true);
  const [useVision, setUseVision] = useState(false);
  const [askVision, setAskVision] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [cropFor, setCropFor] = useState<Shot | null>(null);
  const [crop, setCrop] = useState<Rect>({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
  const [zoneEdit, setZoneEdit] = useState<{ shotId: string; key: string; rect: Rect } | null>(null);
  const [showPage, setShowPage] = useState<string | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  // processed pages stay in memory only (for re-reading a field); never stored
  const pages = useRef(new Map<string, PrepResult>());
  const visionOn = !!(settings.visionWorkerUrl && settings.visionAccessCode);

  useEffect(() => { getKv<FormTemplate[]>(TEMPLATES_KEY).then((t) => setTemplates(t ?? [])); }, []);
  const shotsRef = useRef(shots); shotsRef.current = shots;
  useEffect(() => () => { shotsRef.current.forEach((s) => { URL.revokeObjectURL(s.url); if (s.preview) URL.revokeObjectURL(s.preview); }); pages.current.clear(); }, []);

  const add = (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].filter((f) => f.type.startsWith('image/')).map((file) => ({
      id: crypto.randomUUID(), file, url: URL.createObjectURL(file), prep: { ...DEFAULT_PREP }, status: 'new' as const, progress: 0,
    }));
    setShots((s) => [...s, ...list]);
    setResults([]);
  };
  const patch = (id: string, p: Partial<Shot>) => setShots((list) => list.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const issuesFor = (read: Shot['read'], kind: RecordKind, fields: Student['fields']) => {
    const issues: Record<string, FieldIssue | undefined> = {};
    for (const fr of Object.values(read?.fields ?? {})) if (fr.problem) issues[fr.key] = { tone: fr.fv?.value ? 'warn' : 'bad', text: fr.problem };
    for (const f of schemaFor(kind)) if (f.required && !fields[f.key]?.value && !issues[f.key]) issues[f.key] = { tone: 'bad', text: 'لم يُعثر عليه في الصورة — أدخله يدوياً' };
    return issues;
  };

  const buildResult = (group: Shot[]): Result => {
    const kind = group[0].read!.kind;
    const s = emptyStudent('ocr', kind);
    for (const shot of group) {
      for (const fr of Object.values(shot.read!.fields)) {
        if (!fr.fv) continue;
        const prev = s.fields[fr.key];
        // several pages of one form: keep the better reading of each field
        if (prev && (prev.value && !fr.fv.value || (prev.confidence ?? 0) >= (fr.fv.confidence ?? 0) && prev.value)) continue;
        s.fields[fr.key] = fr.fv;
      }
    }
    const issues = group.reduce((acc, sh) => ({ ...acc, ...issuesFor(sh.read, kind, s.fields) }), {});
    return { student: s, issues, shotIds: group.map((g) => g.id) };
  };

  const run = async (withVision: boolean) => {
    setBusy(true);
    setResults([]);
    const done: Shot[] = [];
    for (const shot of shots) {
      patch(shot.id, { status: 'working', progress: 0, stage: 'تحسين الصورة' });
      try {
        const base = await fileToCanvas(shot.file);
        const prep = preprocess(base, shot.prep);
        pages.current.set(shot.id, prep);
        const blob = await new Promise<Blob | null>((r) => prep.display.toBlob(r, 'image/jpeg', 0.8));
        const preview = blob ? URL.createObjectURL(blob) : undefined;
        patch(shot.id, { preview, skew: prep.skew, warped: prep.warped, stage: 'تحميل محرك القراءة' });
        const read = await readPage(prep, {
          kind: kindChoice, schemaFor, templates, minConfidence: settings.ocrMinConfidence,
          onStage: (stage, progress) => patch(shot.id, { stage, progress }),
        });
        if (withVision) {
          patch(shot.id, { stage: 'قراءة بنموذج الرؤية عبر Worker' });
          try {
            const schema = schemaFor(read.kind);
            const vis = await visionRead(prep.display, read.kind, schema, settings.visionWorkerUrl, settings.visionAccessCode);
            for (const v of vis) {
              const def = schema.find((f) => f.key === v.key);
              if (!def) continue;
              const merged = mergeVision(read.fields[v.key]?.fv, v, def, settings.ocrMinConfidence);
              if (merged) read.fields[v.key] = { ...(read.fields[v.key] ?? { key: v.key, how: 'text-scan' }), fv: merged, problem: merged.alt ? 'المحركان مختلفان — قارن مع الصورة' : read.fields[v.key]?.problem };
            }
            log({ action: 'vision.ocr', count: 1 });
          } catch (e) {
            toast(VISION_ERRORS[(e as Error).message] ?? 'تعذّرت القراءة بنموذج الرؤية', 'warn');
            log({ action: 'error', detail: 'vision' });
          }
        }
        const { page, ...rest } = read;
        const full = { ...rest, text: page.text, confidence: page.confidence };
        patch(shot.id, { status: 'done', progress: 1, read: full });
        done.push({ ...shot, read: full });
      } catch (e) {
        console.warn('ocr failed', (e as Error).name);
        patch(shot.id, { status: 'error', stage: 'تعذّرت القراءة' });
        log({ action: 'error', detail: 'ocr' });
      }
    }
    log({ action: 'ocr.run', count: done.length });
    let res: Result[] = [];
    if (perImage) res = done.map((d) => buildResult([d]));
    else {
      // one record per kind: student and staff pages are never merged together
      for (const k of ['student', 'staff'] as const) { const g = done.filter((d) => d.read!.kind === k); if (g.length) res.push(buildResult(g)); }
    }
    setResults(res);
    setBusy(false);
    if (res.length) toast(`اكتملت القراءة — راجع ${res.length > 1 ? `${res.length} سجلات` : 'الحقول'} وقارن كل حقل بصورته`, 'ok');
  };

  const updateResult = (i: number, s: Student) => setResults((r) => r.map((x, j) => (j === i ? { ...x, student: s } : x)));

  const saveTemplate = async (shot: Shot) => {
    if (!shot.read) return;
    const located = shot.read.located;
    if (located.length < 2) { toast('لم يُعثر على حقول كافية لحفظ قالب', 'warn'); return; }
    const page = { width: shot.read.width, height: shot.read.height };
    const name = `${KIND_LABEL[shot.read.kind].one} — ${new Date().toLocaleDateString('ar-IQ', { numberingSystem: 'latn' } as Intl.DateTimeFormatOptions)} (${located.length} حقل)`;
    // keywords come only from printed text outside value boxes (computed in readPage): no personal data in a template
    const t: FormTemplate = { id: crypto.randomUUID(), name, kind: shot.read.kind, zones: toZones(located, page), keywords: shot.read.keywords, createdAt: Date.now() };
    const next = [...templates.filter((x) => x.id !== shot.read?.template?.id), t];
    await putKv(TEMPLATES_KEY, next);
    setTemplates(next);
    toast('حُفظ القالب — الصور القادمة من نفس الاستمارة ستُقرأ بنفس المناطق', 'ok');
  };

  const removeTemplate = async (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    await putKv(TEMPLATES_KEY, next);
    setTemplates(next);
  };

  /** re-read one field after the user moved its box */
  const applyZone = async () => {
    if (!zoneEdit) return;
    const shot = shots.find((s) => s.id === zoneEdit.shotId);
    const prep = pages.current.get(zoneEdit.shotId);
    if (!shot?.read || !prep) return;
    const W = prep.canvas.width, H = prep.canvas.height;
    const box: Box = { x: zoneEdit.rect.x * W, y: zoneEdit.rect.y * H, w: zoneEdit.rect.w * W, h: zoneEdit.rect.h * H };
    const def = schemaFor(shot.read.kind).find((f) => f.key === zoneEdit.key);
    if (!def) return;
    setZoneEdit(null);
    const t = def.type ?? 'name';
    const r = await recognizeField(cropTo(prep.canvas, box), t === 'id' || t === 'year' || t === 'phone' ? 'digits' : t === 'date' ? 'date' : 'text');
    const c = checkValue(def, r.text);
    const fv: FieldValue = c.ok
      ? { value: c.value, raw: r.text, source: 'ocr', engine: 'tesseract', confidence: r.confidence || undefined, crop: thumbnail(prep.display, box) }
      : { value: '', invalid: r.text || undefined, raw: r.text, source: 'ocr', engine: 'tesseract', confidence: r.confidence || undefined, crop: thumbnail(prep.display, box) };
    fv.needsConfirm = !c.ok || !!c.warn || needsConfirmFor(fv, settings.ocrMinConfidence);
    const located: Located[] = [...shot.read.located.filter((l) => l.key !== def.key), { key: def.key, box, how: 'template', words: [] }];
    patch(shot.id, { read: { ...shot.read, located, fields: { ...shot.read.fields, [def.key]: { key: def.key, fv, how: 'template', box } } } });
    setResults((rs) => rs.map((res) => res.shotIds.includes(shot.id) ? { ...res, student: { ...res.student, fields: { ...res.student.fields, [def.key]: fv } } } : res));
    toast(fv.value ? `أُعيدت قراءة «${def.label}»` : `لم تُقرأ «${def.label}» من المنطقة الجديدة`, fv.value ? 'ok' : 'warn');
  };

  const shotOf = (r: Result) => shots.find((s) => s.id === r.shotIds[0]);

  return (
    <div>
      <PageHeader title="قراءة استمارة من صورة" subtitle="القراءة حقلاً بحقل على هذا الجهاز. الصور لا تُرفع ولا تُحفظ؛ يُحفظ فقط مقتطف صغير لكل حقل مع المسودة حتى المراجعة." />

      <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="نوع الاستمارة">
        {([['auto', 'تحديد تلقائي'], ['student', 'طالب'], ['staff', 'موظف']] as const).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={kindChoice === k} onClick={() => setKindChoice(k)}
            className={cx('press min-h-11 rounded-xl text-[0.92rem] font-semibold', kindChoice === k ? 'bg-surface text-ink elev-1' : 'text-ink-3')}>{l}</button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="gold" size="lg" icon={<Camera className="size-5" strokeWidth={1.75} />} onClick={() => cam.current?.click()}>تصوير</Button>
        <Button variant="outline" size="lg" icon={<ImagePlus className="size-5" strokeWidth={1.75} />} onClick={() => gal.current?.click()}>من المعرض</Button>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <input ref={gal} type="file" accept="image/*" multiple hidden data-testid="ocr-files" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      <p className="mt-2 px-1 text-[0.85rem] text-ink-3">للخط اليدوي: صوّر من الأعلى بإضاءة جيدة، واجعل الاستمارة تملأ الإطار. الخط اليدوي أصعب بكثير من المطبوع — راجع كل حقل مع صورته.</p>

      {shots.length > 0 && (
        <>
          <Surface className="mt-3 px-4 py-1">
            <Toggle checked={perImage} onChange={setPerImage} label="كل صورة لسجل مختلف" hint={perImage ? 'سيُنشأ سجل لكل صورة' : 'الصور صفحات لاستمارة واحدة (الطلاب والموظفون لا يُدمجون أبداً)'} />
            {visionOn && (
              <div className="border-t border-line/60">
                <Toggle checked={useVision} onChange={setUseVision} label="قراءة إضافية بنموذج الرؤية" hint="ترسل صورة الصفحة إلى الـ Worker الخاص بك ثم إلى Anthropic. يُطلب تأكيدك قبل كل دفعة." />
              </div>
            )}
          </Surface>
          <ul className="mt-3 flex flex-col gap-3">
            {shots.map((s, i) => (
              <Surface as="li" key={s.id} className="p-3">
                <div className="flex gap-3">
                  <img src={s.preview ?? s.url} alt={`صورة ${i + 1}`} className="size-24 shrink-0 rounded-xl object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b>صورة {i + 1}</b>
                      {s.read && <Badge tone="gold">{KIND_LABEL[s.read.kind].one}{s.read.kindDetected ? ' (من الصفحة)' : ''}</Badge>}
                      {s.read?.template && <Badge><LayoutTemplate className="size-3.5" />قالب</Badge>}
                      {s.status === 'done' && <Badge tone={s.read && s.read.located.length > 0 ? 'ok' : 'warn'} className="tnum">{s.read?.located.length ?? 0} حقل محدد الموقع</Badge>}
                      {s.status === 'error' && <Badge tone="bad">فشل</Badge>}
                    </div>
                    {s.status === 'working' && (
                      <div className="mt-2" role="progressbar" aria-valuenow={Math.round(s.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <p className="flex items-center gap-1.5 text-[0.88rem] text-ink-3"><Loader2 className="size-4 animate-spin" />{s.stage}</p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${Math.max(4, s.progress * 100)}%` }} /></div>
                      </div>
                    )}
                    {(s.warped || (s.skew !== undefined && Math.abs(s.skew) >= 0.5)) && (
                      <p className="mt-1 text-[0.85rem] text-ink-3 tnum">{s.warped ? 'صُحّح منظور الورقة. ' : ''}{s.skew !== undefined && Math.abs(s.skew) >= 0.5 ? `صُحّح الميلان ${Math.abs(s.skew).toFixed(1)}°` : ''}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" icon={<RotateCw className="size-4" />} disabled={busy} onClick={() => patch(s.id, { prep: { ...s.prep, rotate: (s.prep.rotate + 90) % 360 }, preview: undefined, status: 'new' })}>تدوير</Button>
                      <Button size="sm" variant="ghost" icon={<Crop className="size-4" />} disabled={busy} onClick={() => { setCrop(s.prep.crop ?? { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }); setCropFor(s); }}>{s.prep.crop ? 'تعديل القص' : 'قص'}</Button>
                      {s.read && <Button size="sm" variant="ghost" icon={<Eye className="size-4" />} onClick={() => setShowPage(s.id)}>مواقع الحقول</Button>}
                      <Button size="sm" variant="ghost" aria-label="إزالة الصورة" disabled={busy} onClick={() => { URL.revokeObjectURL(s.url); pages.current.delete(s.id); setShots((l) => l.filter((x) => x.id !== s.id)); }}><Trash2 className="size-4 text-bad" /></Button>
                    </div>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[0.9rem] font-medium text-ink-2">تحسين الصورة</summary>
                  <div className="mt-1 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                    {PREP_TOGGLES.map(([k, l]) => (
                      <Toggle key={k} label={l} checked={!!s.prep[k]} disabled={busy} onChange={(v) => patch(s.id, { prep: { ...s.prep, [k]: v }, status: 'new' })} />
                    ))}
                  </div>
                </details>
                {s.read?.text && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-[0.9rem] font-medium text-ink-2">نص الصفحة كما قرأه المحرك</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-xl bg-surface-2 p-3 font-sans text-[0.92rem] leading-7 whitespace-pre-wrap" dir="rtl">{s.read.text}</pre>
                  </details>
                )}
              </Surface>
            ))}
          </ul>
          <Button variant="gold" size="lg" block className="mt-3" disabled={busy || !shots.length} onClick={() => (useVision && visionOn ? setAskVision(true) : run(false))}
            icon={busy ? <Loader2 className="size-5 animate-spin" /> : <ScanText className="size-5" strokeWidth={1.75} />}>
            {busy ? 'جارٍ القراءة…' : results.length ? 'إعادة القراءة' : 'استخراج البيانات حقلاً بحقل'}
          </Button>
          <p className="mt-2 px-1 text-[0.85rem] text-ink-3">أول تشغيل يحمّل محرك القراءة العربي (~6 ميغابايت) من هذا الموقع نفسه ثم يعمل دون إنترنت.</p>
        </>
      )}

      {results.map((r, i) => {
        const shot = shotOf(r);
        const kind = r.student.kind ?? 'student';
        const body = (
          <>
            <StudentEditor student={r.student} schema={schemaFor(kind)} issues={r.issues} onChange={(s) => updateResult(i, s)} />
            {shot?.read && r.shotIds.length === 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" icon={<LayoutTemplate className="size-4" />} onClick={() => saveTemplate(shot)}>{shot.read.template ? 'تحديث القالب بهذه المواقع' : 'حفظ مواقع الحقول كقالب لهذه الاستمارة'}</Button>
                <Button size="sm" variant="ghost" icon={<Eye className="size-4" />} onClick={() => setShowPage(shot.id)}>عرض الصفحة ومواقع الحقول</Button>
              </div>
            )}
          </>
        );
        if (results.length === 1) return (
          <div key={r.student.id} className="mt-6" data-testid="ocr-result" data-kind={kind}>
            <h2 className="mb-2 px-1 font-semibold text-ink-2">{KIND_LABEL[kind].one}: البيانات المستخرجة — اضغط صورة أي حقل لمقارنتها</h2>
            {body}
            <EditorFooter student={r.student} onSaved={(s) => updateResult(i, s)} onDeleted={() => setResults([])} />
          </div>
        );
        return (
          <details key={r.student.id} className="mt-3 rounded-[1.375rem] bg-surface p-3 elev-1" open data-testid="ocr-result" data-kind={kind}>
            <summary className="cursor-pointer font-semibold">{KIND_LABEL[kind].one} {i + 1}: {r.student.fields.firstName?.value || 'بلا اسم'} {r.student.fields.fatherName?.value ?? ''}</summary>
            <div className="mt-3">{body}</div>
          </details>
        );
      })}
      {results.length > 1 && (
        <Button variant="gold" block size="lg" className="mt-3" icon={<Wand2 className="size-5" />} onClick={async () => { await saveMany(results.map((r) => r.student)); toast(`حُفظ ${results.length} سجلات كمسودات للمراجعة`, 'ok'); nav('/review'); }}>حفظ الكل كمسودات ثم المراجعة</Button>
      )}

      {templates.length > 0 && (
        <details className="mt-6 rounded-[1.375rem] bg-surface p-4 elev-1">
          <summary className="cursor-pointer font-semibold text-ink-2">قوالب الاستمارات المحفوظة ({templates.length})</summary>
          <p className="mt-1 text-[0.85rem] text-ink-3">القالب يحفظ مواقع المربعات وكلمات العناوين المطبوعة فقط، بدون أي بيانات شخصية.</p>
          <ul className="mt-2 divide-y divide-line/60">
            {templates.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center gap-2">
                <span className="flex-1 text-[0.95rem]">{t.name}</span>
                <Button size="sm" variant="ghost" aria-label={`حذف القالب ${t.name}`} onClick={() => removeTemplate(t.id)}><Trash2 className="size-4 text-bad" /></Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Sheet open={!!cropFor} onClose={() => setCropFor(null)} title="قص الاستمارة"
        footer={<>
          <Button variant="gold" className="flex-1" onClick={() => { if (cropFor) patch(cropFor.id, { prep: { ...cropFor.prep, crop }, status: 'new', preview: undefined }); setCropFor(null); }}>تطبيق القص</Button>
          <Button variant="ghost" className="flex-1" onClick={() => { if (cropFor) patch(cropFor.id, { prep: { ...cropFor.prep, crop: undefined }, status: 'new' }); setCropFor(null); }}>بدون قص</Button>
        </>}>
        {cropFor && <CropEditor src={cropFor.url} value={crop} onChange={setCrop} />}
        <p className="mt-2 text-[0.88rem] text-ink-3">اسحب الزوايا لتحديد الاستمارة فقط. مع القص اليدوي يُتخطّى كشف حدود الورقة.</p>
      </Sheet>

      <PageSheet shot={shots.find((s) => s.id === showPage)} schemaLabel={(k, key) => schemaFor(k).find((f) => f.key === key)?.label ?? key}
        onClose={() => setShowPage(null)}
        onEdit={(key, rect) => { const id = showPage!; setShowPage(null); setZoneEdit({ shotId: id, key, rect }); }} />

      <Sheet open={!!zoneEdit} onClose={() => setZoneEdit(null)} title="تعديل منطقة الحقل"
        footer={<>
          <Button variant="gold" className="flex-1" onClick={applyZone}>إعادة قراءة هذه المنطقة</Button>
          <Button variant="ghost" className="flex-1" onClick={() => setZoneEdit(null)}>إلغاء</Button>
        </>}>
        {zoneEdit && shots.find((s) => s.id === zoneEdit.shotId)?.preview && (
          <CropEditor src={shots.find((s) => s.id === zoneEdit.shotId)!.preview!} value={zoneEdit.rect} onChange={(rect) => setZoneEdit({ ...zoneEdit, rect })} />
        )}
        <p className="mt-2 text-[0.88rem] text-ink-3">أحِط المربع بالقيمة المكتوبة فقط (بدون العنوان المطبوع).</p>
      </Sheet>

      <Sheet open={askVision} onClose={() => setAskVision(false)} title="إرسال الصور لقراءة الرؤية؟"
        footer={<>
          <Button variant="gold" className="flex-1" icon={<Sparkles className="size-4" />} onClick={() => { setAskVision(false); run(true); }}>أوافق لهذه الدفعة</Button>
          <Button variant="ghost" className="flex-1" onClick={() => { setAskVision(false); run(false); }}>القراءة على الجهاز فقط</Button>
        </>}>
        <div className="space-y-2 text-[0.98rem] text-ink-2">
          <p>ستُرسل صورة كل صفحة ({shots.length}) إلى الـ Worker الذي أعددته (<bdi dir="ltr">{settings.visionWorkerUrl}</bdi>) ومنه إلى نموذج Claude من Anthropic لقراءتها، ثم تعود القيم فقط.</p>
          <p>الـ Worker لا يحفظ الصور ولا يسجّلها. نموذج الرؤية لا يعطي نسبة ثقة، لذا كل قيمة منه تحتاج تأكيدك إلا إذا تطابقت حرفياً مع القراءة المحلية.</p>
        </div>
      </Sheet>
    </div>
  );
}

function PageSheet({ shot, onClose, onEdit, schemaLabel }: { shot?: Shot; onClose: () => void; onEdit: (key: string, rect: Rect) => void; schemaLabel: (k: RecordKind, key: string) => string }) {
  const r = shot?.read;
  return (
    <Sheet open={!!shot && !!r} onClose={onClose} title="مواقع الحقول في الصفحة">
      {shot?.preview && r && (
        <>
          <div className="relative overflow-hidden rounded-xl bg-white">
            <img src={shot.preview} alt="الصفحة بعد التحسين" className="block w-full" />
            {r.located.map((l) => (
              <button key={l.key} onClick={() => onEdit(l.key, { x: l.box.x / r.width, y: l.box.y / r.height, w: l.box.w / r.width, h: l.box.h / r.height })}
                aria-label={`تعديل منطقة ${schemaLabel(r.kind, l.key)}`}
                className="absolute rounded-sm border-2 border-gold bg-gold/15"
                style={{ left: `${(l.box.x / r.width) * 100}%`, top: `${(l.box.y / r.height) * 100}%`, width: `${(l.box.w / r.width) * 100}%`, height: `${(l.box.h / r.height) * 100}%` }}>
                <span className="absolute -top-5 end-0 rounded bg-gold px-1 text-[0.65rem] font-semibold whitespace-nowrap text-[oklch(0.2_0.05_265)]">{schemaLabel(r.kind, l.key)}</span>
              </button>
            ))}
          </div>
          <ul className="mt-3 space-y-1 text-[0.9rem] text-ink-2">
            {Object.values(r.fields).map((f) => (
              <li key={f.key} className="flex gap-2"><b className="min-w-28">{schemaLabel(r.kind, f.key)}</b><span className="text-ink-3">{HOW[f.how]}</span></li>
            ))}
          </ul>
          <p className="mt-2 text-[0.85rem] text-ink-3">اضغط أي مربع لتعديل منطقته وإعادة قراءته. الحقول غير الظاهرة لم يُعثر على عنوانها في الصفحة.</p>
        </>
      )}
    </Sheet>
  );
}
