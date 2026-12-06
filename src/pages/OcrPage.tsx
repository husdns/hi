import { Camera, Crop, ImagePlus, Loader2, RotateCw, ScanText, Trash2, Wand2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../app/store';
import { parseStudentText } from '../core/parser';
import { emptyStudent } from '../core/students';
import type { Student } from '../core/types';
import { DEFAULT_PREP, fileToCanvas, ocrSegments, preprocess, recognize, type PrepOptions } from '../features/ocr';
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
  text?: string;
  confidence?: number;
  preview?: string;
  skew?: number;
}

interface Result { student: Student; issues: Record<string, FieldIssue | undefined>; shotIds: string[] }

export default function OcrPage() {
  const { schema, settings, saveMany, toast, log } = useStore();
  const nav = useNavigate();
  const [shots, setShots] = useState<Shot[]>([]);
  const [perImage, setPerImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [cropFor, setCropFor] = useState<Shot | null>(null);
  const [crop, setCrop] = useState<Rect>({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);

  // images live only in memory: release them when leaving
  const shotsRef = useRef(shots); shotsRef.current = shots;
  useEffect(() => () => shotsRef.current.forEach((s) => { URL.revokeObjectURL(s.url); if (s.preview) URL.revokeObjectURL(s.preview); }), []);

  const add = (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].filter((f) => f.type.startsWith('image/')).map((file) => ({
      id: crypto.randomUUID(), file, url: URL.createObjectURL(file), prep: { ...DEFAULT_PREP }, status: 'new' as const, progress: 0,
    }));
    setShots((s) => [...s, ...list]);
    setResults([]);
  };
  const patch = (id: string, p: Partial<Shot>) => setShots((list) => list.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const buildResult = (texts: { shot: Shot; out: Awaited<ReturnType<typeof recognize>> }[]): Result => {
    const s = emptyStudent('ocr');
    const issues: Record<string, FieldIssue | undefined> = {};
    for (const { out } of texts) {
      const parsed = parseStudentText(ocrSegments(out.lines), schema, { minConfidence: settings.ocrMinConfidence });
      for (const pf of Object.values(parsed.fields)) {
        const prev = s.fields[pf.key];
        if (pf.status === 'unclear') { if (!prev) issues[pf.key] = { tone: 'bad', text: 'لم تُقرأ القيمة بوضوح — أدخلها يدوياً' }; continue; }
        if (prev && (prev.confidence ?? 0) >= (pf.confidence ?? 0)) continue;
        s.fields[pf.key] = { value: pf.value, source: 'ocr', confidence: pf.confidence, needsConfirm: pf.status === 'needsConfirm' };
        issues[pf.key] = pf.status === 'needsConfirm' ? { tone: 'warn', text: 'ثقة القراءة منخفضة — قارن مع الصورة' } : undefined;
      }
    }
    for (const f of schema) if (f.required && !s.fields[f.key]?.value && !issues[f.key]) issues[f.key] = { tone: 'bad', text: 'لم يُعثر عليه في الصورة — أدخله يدوياً' };
    return { student: s, issues, shotIds: texts.map((t) => t.shot.id) };
  };

  const run = async () => {
    setBusy(true);
    setResults([]);
    const outs: { shot: Shot; out: Awaited<ReturnType<typeof recognize>> }[] = [];
    for (const shot of shots) {
      patch(shot.id, { status: 'working', progress: 0, stage: 'تحسين الصورة' });
      try {
        const base = await fileToCanvas(shot.file);
        const { canvas, skew } = preprocess(base, shot.prep);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        const preview = blob ? URL.createObjectURL(blob) : undefined;
        patch(shot.id, { preview, skew, stage: 'تحميل محرك القراءة' });
        const out = await recognize(canvas, (p, st) => patch(shot.id, { progress: p, stage: st.includes('recogniz') ? 'قراءة النص' : 'تحميل محرك القراءة' }));
        outs.push({ shot, out });
        patch(shot.id, { status: 'done', progress: 1, text: out.text, confidence: out.confidence });
      } catch (e) {
        console.warn('ocr failed', (e as Error).name);
        patch(shot.id, { status: 'error', stage: 'تعذّرت القراءة' });
        log({ action: 'error', detail: 'ocr' });
      }
    }
    log({ action: 'ocr.run', count: outs.length });
    const res = perImage ? outs.map((o) => buildResult([o])) : outs.length ? [buildResult(outs)] : [];
    setResults(res);
    setBusy(false);
    if (res.length) toast(`اكتملت القراءة — راجع ${res.length > 1 ? `${res.length} طلاب` : 'الحقول'} وصحّحها`, 'ok');
  };

  const updateResult = (i: number, s: Student) => setResults((r) => r.map((x, j) => (j === i ? { ...x, student: s, issues: {} } : x)));

  return (
    <div>
      <PageHeader title="إضافة طالب من صورة" subtitle="القراءة تتم على هذا الجهاز فقط. الصور لا تُرفع ولا تُحفظ." />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="gold" size="lg" icon={<Camera className="size-5" strokeWidth={1.75} />} onClick={() => cam.current?.click()}>تصوير</Button>
        <Button variant="outline" size="lg" icon={<ImagePlus className="size-5" strokeWidth={1.75} />} onClick={() => gal.current?.click()}>من المعرض</Button>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <input ref={gal} type="file" accept="image/*" multiple hidden data-testid="ocr-files" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>

      {shots.length > 0 && (
        <>
          <Surface className="mt-3 px-4 py-1">
            <Toggle checked={perImage} onChange={setPerImage} label="كل صورة لطالب مختلف" hint={perImage ? 'سيُنشأ طالب لكل صورة' : 'كل الصور صفحات لاستمارة طالب واحد'} />
          </Surface>
          <ul className="mt-3 flex flex-col gap-3">
            {shots.map((s, i) => (
              <Surface as="li" key={s.id} className="p-3">
                <div className="flex gap-3">
                  <img src={s.preview ?? s.url} alt={`صورة ${i + 1}`} className="size-24 shrink-0 rounded-xl object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <b>صورة {i + 1}</b>
                      {s.status === 'done' && <Badge tone={(s.confidence ?? 0) >= 0.7 ? 'ok' : 'warn'} className="tnum">ثقة عامة {Math.round((s.confidence ?? 0) * 100)}%</Badge>}
                      {s.status === 'error' && <Badge tone="bad">فشل</Badge>}
                    </div>
                    {s.status === 'working' && (
                      <div className="mt-2" role="progressbar" aria-valuenow={Math.round(s.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <p className="flex items-center gap-1.5 text-[0.88rem] text-ink-3"><Loader2 className="size-4 animate-spin" />{s.stage}</p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${Math.max(4, s.progress * 100)}%` }} /></div>
                      </div>
                    )}
                    {s.skew !== undefined && Math.abs(s.skew) >= 0.5 && <p className="mt-1 text-[0.85rem] text-ink-3 tnum">صُحّح الميلان {Math.abs(s.skew).toFixed(1)}°</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" icon={<RotateCw className="size-4" />} disabled={busy} onClick={() => patch(s.id, { prep: { ...s.prep, rotate: (s.prep.rotate + 90) % 360 }, preview: undefined, status: 'new' })}>تدوير</Button>
                      <Button size="sm" variant="ghost" icon={<Crop className="size-4" />} disabled={busy} onClick={() => { setCrop(s.prep.crop ?? { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }); setCropFor(s); }}>{s.prep.crop ? 'تعديل القص' : 'قص'}</Button>
                      <Button size="sm" variant="ghost" aria-label="إزالة الصورة" disabled={busy} onClick={() => { URL.revokeObjectURL(s.url); setShots((l) => l.filter((x) => x.id !== s.id)); }}><Trash2 className="size-4 text-bad" /></Button>
                    </div>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[0.9rem] font-medium text-ink-2">تحسين الصورة</summary>
                  <div className="mt-1 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                    {([['deskew', 'تصحيح الميلان'], ['contrast', 'تحسين التباين'], ['sharpen', 'زيادة الوضوح'], ['autoCrop', 'قص تلقائي للمحتوى'], ['binarize', 'أبيض وأسود (للصور الباهتة)']] as const).map(([k, l]) => (
                      <Toggle key={k} label={l} checked={!!s.prep[k]} disabled={busy} onChange={(v) => patch(s.id, { prep: { ...s.prep, [k]: v }, status: 'new' })} />
                    ))}
                  </div>
                </details>
                {s.text && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-[0.9rem] font-medium text-ink-2">النص المقروء</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-xl bg-surface-2 p-3 font-sans text-[0.92rem] leading-7 whitespace-pre-wrap" dir="rtl">{s.text}</pre>
                  </details>
                )}
              </Surface>
            ))}
          </ul>
          <Button variant="gold" size="lg" block className="mt-3" disabled={busy || !shots.length} onClick={run}
            icon={busy ? <Loader2 className="size-5 animate-spin" /> : <ScanText className="size-5" strokeWidth={1.75} />}>
            {busy ? 'جارٍ القراءة…' : results.length ? 'إعادة القراءة' : 'استخراج البيانات'}
          </Button>
          <p className="mt-2 px-1 text-[0.85rem] text-ink-3">أول تشغيل يحمّل محرك القراءة العربي (~6 ميغابايت) من هذا الموقع نفسه ثم يعمل دون إنترنت.</p>
        </>
      )}

      {results.length === 1 && (
        <div className="mt-6">
          <h2 className="mb-2 px-1 font-semibold text-ink-2">البيانات المستخرجة — راجعها مع الصورة</h2>
          <StudentEditor student={results[0].student} schema={schema} issues={results[0].issues} onChange={(s) => updateResult(0, s)} />
          <EditorFooter student={results[0].student} onSaved={(s) => updateResult(0, s)} onDeleted={() => setResults([])} />
        </div>
      )}
      {results.length > 1 && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="font-semibold text-ink-2">{results.length} طلاب مستخرجون</h2>
            <Button size="sm" variant="gold" icon={<Wand2 className="size-4" />} onClick={async () => { await saveMany(results.map((r) => r.student)); toast(`حُفظ ${results.length} طلاب كمسودات للمراجعة`, 'ok'); nav('/review'); }}>حفظ الكل كمسودات</Button>
          </div>
          {results.map((r, i) => (
            <details key={r.student.id} className={cx('mb-3 rounded-[1.375rem] bg-surface p-3 elev-1')} open={i === 0}>
              <summary className="cursor-pointer font-semibold">صورة {i + 1}: {r.student.fields.firstName?.value || 'بلا اسم'} {r.student.fields.fatherName?.value ?? ''}</summary>
              <div className="mt-3"><StudentEditor student={r.student} schema={schema} issues={r.issues} onChange={(s) => updateResult(i, s)} /></div>
            </details>
          ))}
        </div>
      )}

      <Sheet open={!!cropFor} onClose={() => setCropFor(null)} title="قص الاستمارة"
        footer={<>
          <Button variant="gold" className="flex-1" onClick={() => { if (cropFor) patch(cropFor.id, { prep: { ...cropFor.prep, crop }, status: 'new', preview: undefined }); setCropFor(null); }}>تطبيق القص</Button>
          <Button variant="ghost" className="flex-1" onClick={() => { if (cropFor) patch(cropFor.id, { prep: { ...cropFor.prep, crop: undefined }, status: 'new' }); setCropFor(null); }}>بدون قص</Button>
        </>}>
        {cropFor && <CropEditor src={cropFor.url} value={crop} onChange={setCrop} />}
        <p className="mt-2 text-[0.88rem] text-ink-3">اسحب الزوايا لتحديد الاستمارة فقط. القص يكون على الصورة الأصلية ثم يُطبَّق التدوير.</p>
      </Sheet>
    </div>
  );
}
