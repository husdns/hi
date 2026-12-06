/**
 * The 12 acceptance scenarios of the "Smart OCR & Export" upgrade.
 * Every image is SYNTHETIC (tests/fixtures/make-forms.mjs): invented names, no real people.
 *
 * Honesty rule for OCR: a field may be read wrong, but a wrong value must never be
 * shown as «قراءة جيدة» (data-trust="good"). Results are printed so the README
 * reports what really happened, not what we hoped.
 */
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeSpeech, say } from './helpers';

const FORMS = join(process.cwd(), 'tests/fixtures/forms');
const EXPECTED: Record<string, Record<string, string>> = JSON.parse(readFileSync(join(FORMS, 'expected.json'), 'utf8'));
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface ReadField { key: string; value: string; trust: string; crop: boolean }

async function runOcr(page: Page, files: string[], kind: 'auto' | 'student' | 'staff' = 'auto') {
  await page.goto('/#/ocr');
  if (kind !== 'auto') await page.getByRole('radiogroup', { name: 'نوع الاستمارة' }).getByRole('radio', { name: kind === 'staff' ? 'موظف' : 'طالب' }).click();
  await page.getByTestId('ocr-files').setInputFiles(files.map((f) => join(FORMS, f)));
  await page.getByRole('button', { name: /استخراج البيانات/ }).click();
  await expect(page.getByTestId('ocr-result')).toHaveCount(files.length, { timeout: 240_000 });
  return page.getByTestId('ocr-result').evaluateAll((els) => els.map((el) => ({
    kind: el.getAttribute('data-kind') ?? '',
    fields: [...el.querySelectorAll('[data-field]')].map((li) => ({
      key: li.getAttribute('data-field') ?? '', trust: li.getAttribute('data-trust') ?? '',
      value: (li.querySelector('input,select') as HTMLInputElement | null)?.value ?? '', crop: !!li.querySelector('img'),
    })),
  })));
}

/** checks the honesty rule and returns a one-line report per expected field */
function judge(name: string, fields: ReadField[], expected: Record<string, string>) {
  const lines: string[] = [];
  let correct = 0;
  for (const [k, want] of Object.entries(expected)) {
    const f = fields.find((x) => x.key === k);
    const got = f?.value ?? '';
    const ok = got === want;
    if (ok) correct++;
    lines.push(`${ok ? '✔' : '✘'} ${k}: «${got}» (${f?.trust || 'empty'})${ok ? '' : ` expected «${want}»`}`);
    // a wrong, non-empty value is never allowed to look trustworthy
    if (got && !ok) expect(f?.trust, `${name}/${k}: wrong value «${got}» shown as good`).not.toBe('good');
  }
  console.log(`\n[${name}] ${correct}/${Object.keys(expected).length} correct\n  ${lines.join('\n  ')}`);
  return correct;
}

test.describe('Smart OCR — synthetic forms', () => {
  test.describe.configure({ timeout: 300_000 });

  test('1-5: handwriting-style fields (name حميد, father name, compound names, numbers, dates)', async ({ page }) => {
    const names = ['name-hameed', 'father-name', 'compound', 'numbers', 'dates'];
    const res = await runOcr(page, names.map((n) => `${n}.png`), 'student');
    names.forEach((n, i) => judge(n, res[i].fields, EXPECTED[n]));
    // every field that was located carries its own crop as evidence
    // a value without its own crop (found only in the page text) can never look trustworthy
    for (const r of res) for (const f of r.fields.filter((x) => x.value && !x.crop)) expect(f.trust, `${f.key} without crop`).not.toBe('good');
    // the first name field of test 1 exists and is either right or flagged
    const hameed = res[0].fields.find((f) => f.key === 'firstName');
    expect(hameed?.value === 'حميد' || hameed?.trust !== 'good').toBeTruthy();
  });

  test('3b/4b/5b: the same fields printed — compound names, Hindi digits, dates are exact', async ({ page }) => {
    const [s] = await runOcr(page, ['student-full-printed.png'], 'auto');
    expect(s.kind).toBe('student');
    const correct = judge('student-full-printed', s.fields, EXPECTED['student-full-printed']);
    expect(correct).toBeGreaterThanOrEqual(11);
    const get = (k: string) => s.fields.find((f) => f.key === k)?.value;
    expect(get('nationalId')).toBe('001234567890'); // leading zeros kept, Hindi digits → 0-9
    expect(get('birthDate')).toBe('2015-03-12');
  });

  test('6: full handwritten-style student form + photo with perspective and shadow', async ({ page }) => {
    const res = await runOcr(page, ['student-full.png', 'student-photo.jpg', 'student-photo-printed.jpg'], 'student');
    judge('student-full (handwriting style)', res[0].fields, EXPECTED['student-full']);
    judge('student-photo (handwriting style)', res[1].fields, EXPECTED['student-photo']);
    const printed = judge('student-photo-printed', res[2].fields, EXPECTED['student-photo-printed']);
    expect(printed).toBeGreaterThanOrEqual(8);
  });

  test('7: several images in one batch — students and staff detected and never merged', async ({ page }) => {
    const res = await runOcr(page, ['student-full-printed.png', 'staff-full-printed.png']);
    expect(res.map((r) => r.kind)).toEqual(['student', 'staff']);
    judge('staff-full-printed', res[1].fields, EXPECTED['staff-full-printed']);
    expect(res[1].fields.find((f) => f.key === 'employeeNumber')?.value).toBe('004512');
    await page.getByRole('button', { name: 'حفظ الكل كمسودات ثم المراجعة' }).click();
    await page.goto('/#/students');
    await expect(page.locator('ul > li')).toHaveCount(1);
    await expect(page.getByText('حميد كاظم')).toBeVisible();
    await page.goto('/#/students?kind=staff');
    await expect(page.locator('ul > li')).toHaveCount(1);
    await expect(page.getByText('سلمى رعد')).toBeVisible();
  });
});

test('8: corrections — voice "صحح اسم الأب إلى علي", and accepting a flagged OCR field', async ({ page }) => {
  await installFakeSpeech(page);
  await page.goto('/#/voice');
  await page.getByRole('button', { name: 'ابدأ الاستماع' }).click();
  await page.getByRole('button', { name: 'أوافق، شغّل الميكروفون' }).click();
  await say(page, { text: 'اسم الطالب حميد اسم الأب حسين اسم الجد جاسم' });
  await expect(page.locator('#f-fatherName')).toHaveValue('حسين');
  await say(page, { text: 'صحح اسم الأب إلى علي' });
  await expect(page.locator('#f-fatherName')).toHaveValue('علي');
  await expect(page.locator('#f-firstName')).toHaveValue('حميد');
  await expect(page.locator('#f-grandfatherName')).toHaveValue('جاسم');
  await say(page, { text: 'عدل الجنس ذكر' });
  await expect(page.locator('#f-gender')).toHaveValue('ذكر');

  // OCR: a field below the trust threshold is never auto-accepted; the user accepts it after comparing
  await page.goto('/#/ocr');
  await page.getByTestId('ocr-files').setInputFiles(join(FORMS, 'student-photo-printed.jpg'));
  await page.getByRole('button', { name: /استخراج البيانات/ }).click();
  await expect(page.getByTestId('ocr-result')).toHaveCount(1, { timeout: 240_000 });
  const flagged = page.locator('[data-field][data-trust="review"]').first();
  await expect(flagged).toBeVisible();
  const key = await flagged.getAttribute('data-field');
  await expect(page.getByRole('button', { name: 'تأكيد المراجعة' })).toBeDisabled();
  await flagged.getByRole('button', { name: /^قارن/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'القيمة مطابقة — قبول' }).click();
  await expect(page.locator(`[data-field="${key}"]`)).toHaveAttribute('data-trust', 'user');
});

/* ---------------- export ---------------- */

async function seedStudents(page: Page) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(['الاسم', 'اسم الأب', 'اسم الجد', 'اللقب', 'اسم الأم', 'اسم والد الأم', 'تاريخ الميلاد', 'الجنس', 'رقم البطاقة الوطنية']);
  ws.addRow(['عبد الله', 'عبد الزهراء', 'نور الدين', 'الساعدي', 'زهراء', 'علي', '12/03/2015', 'ذكر', '001234567890']);
  ws.addRow(['مريم', 'كاظم', 'جاسم', 'الموسوي', 'هدى', 'سلمان', '٠٥/١١/٢٠١٤', 'أنثى', '000987654321']);
  ws.getColumn(9).numFmt = '@';
  await page.goto('/#/import');
  await page.getByTestId('xlsx-file').setInputFiles({ name: 'seed.xlsx', mimeType: XLSX, buffer: Buffer.from(await wb.xlsx.writeBuffer() as ArrayBuffer) });
  await page.getByRole('button', { name: /استيراد 2 سجل/ }).click();
  await expect(page.getByText(/السجل 1 من 2/)).toBeVisible();
  await openExport(page);
}

async function openExport(page: Page) {
  await page.goto('/#/export');
  await expect(page.getByRole('heading', { name: 'تصدير لـ EMIS' })).toBeVisible();
  await page.waitForTimeout(400); // page-enter animation
  await page.getByRole('radio', { name: /^الكل/ }).check();
  await expect(page.getByRole('heading', { name: /معاينة \(2 سجل\)/ })).toBeVisible();
}

async function download(page: Page, label: RegExp) {
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: label }).click();
  const d = await dl;
  return { name: d.suggestedFilename(), data: readFileSync((await d.path())!) };
}

async function sheetRows(data: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as never);
  const ws = wb.worksheets[0];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => { rows[n - 1] = (r.values as unknown[]).slice(1).map((v) => (v == null ? '' : String(v))); });
  return { ws, rows };
}

test('9: XLSX (initial template, labelled not official) keeps Arabic, leading zeros and dates as text', async ({ page }) => {
  await seedStudents(page);
  await expect(page.getByText(/قالب أولي غير معتمد: أعمدته من حقول هذا التطبيق/)).toBeVisible();
  await page.getByLabel('صيغة التاريخ').selectOption('dd/mm/yyyy');
  await expect(page.getByTestId('export-preview')).toContainText('001234567890');
  await expect(page.getByTestId('export-preview')).toContainText('12/03/2015');
  const f = await download(page, /تنزيل XLSX/);
  const { ws, rows } = await sheetRows(f.data);
  expect(ws.views[0]?.rightToLeft).toBe(true);
  expect(rows[0].slice(0, 3)).toEqual(['الاسم', 'اسم الأب', 'اسم الجد']);
  const id = rows[0].indexOf('رقم البطاقة الوطنية'), bd = rows[0].indexOf('تاريخ الميلاد');
  const abd = rows.find((r) => r[0] === 'عبد الله')!;
  expect(abd[1]).toBe('عبد الزهراء');
  expect(abd[id]).toBe('001234567890');
  expect(abd[bd]).toBe('12/03/2015');
  expect(rows.find((r) => r[0] === 'مريم')![bd]).toBe('05/11/2014');
  expect(ws.getRow(2).getCell(id + 1).numFmt).toBe('@');
});

test('10: CSV is UTF-8 with BOM, quoted, Arabic and zeros intact', async ({ page }) => {
  await seedStudents(page);
  await page.getByRole('radio', { name: 'CSV UTF-8' }).click();
  const f = await download(page, /تنزيل CSV/);
  expect([...f.data.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = f.data.toString('utf8').slice(1);
  const lines = text.trim().split('\r\n');
  expect(lines).toHaveLength(3);
  expect(lines[0].startsWith('"الاسم","اسم الأب"')).toBeTruthy();
  expect(text).toContain('"عبد الله","عبد الزهراء","نور الدين"');
  expect(text).toContain('"001234567890"');
  expect(text).toContain('"000987654321"');
});

test('11 + 12: upload a template, map columns, export into it (XLSX and ZIP), reopen and check Arabic', async ({ page }) => {
  // a stand-in for the user's official template (we do NOT know the real EMIS layout; this one is invented)
  const tpl = new ExcelJS.Workbook();
  const ws = tpl.addWorksheet('Students');
  ws.views = [{ rightToLeft: true }];
  ws.getCell('A1').value = 'قالب استيراد تجريبي — ليس رسميا';
  ws.addRow([]);
  ws.addRow(['تسلسل', 'رقم الهوية', 'الاسم الأول', 'اسم الاب', 'اسم الجد', 'اللقب', 'المواليد', 'الجنس']);
  ws.getRow(3).font = { bold: true, color: { argb: 'FF123A8A' } };
  ws.addRow(['1', 'مثال يُحذف', '', '', '', '', '', '']);
  await seedStudents(page);
  await page.getByTestId('template-file').setInputFiles({ name: 'my-template.xlsx', mimeType: XLSX, buffer: Buffer.from(await tpl.xlsx.writeBuffer() as ArrayBuffer) });
  const sheet = page.getByRole('dialog', { name: 'ربط أعمدة القالب' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('صف العناوين 3')).toBeVisible();
  // auto-mapping took the obvious ones; the user maps the rest by hand
  await expect(sheet.getByLabel('حقل العمود اسم الاب')).toHaveValue('fatherName');
  await sheet.getByLabel('حقل العمود رقم الهوية').selectOption('nationalId');
  await sheet.getByLabel('حقل العمود الاسم الأول').selectOption('firstName');
  await sheet.getByLabel('حقل العمود المواليد').selectOption('birthDate');
  await expect(sheet.getByLabel('حقل العمود تسلسل')).toHaveValue('');
  await sheet.getByRole('button', { name: 'حفظ القالب والربط' }).click();
  await expect(page.getByText(/مبني على الملف الذي رفعته «my-template.xlsx»/)).toBeVisible();

  // the mapping is saved on the device: still there after a reload
  await page.reload();
  await openExport(page);
  await expect(page.locator('#profile option:checked')).not.toContainText('غير معتمد');
  await expect(page.getByTestId('export-preview').locator('th').first()).toHaveText('تسلسل');
  await expect(page.getByTestId('export-preview')).toContainText('000987654321');

  const f = await download(page, /تنزيل XLSX/);
  const { ws: out, rows } = await sheetRows(f.data);
  expect(out.name).toBe('Students');
  expect(rows[0][0]).toBe('قالب استيراد تجريبي — ليس رسميا'); // title row kept as is
  expect(rows[2]).toEqual(['تسلسل', 'رقم الهوية', 'الاسم الأول', 'اسم الاب', 'اسم الجد', 'اللقب', 'المواليد', 'الجنس']);
  expect(out.getRow(3).font?.bold).toBe(true); // template formatting kept
  const data = rows.slice(3).filter((r) => r.some(Boolean));
  expect(data).toHaveLength(2); // the template's sample row was replaced
  const abd = data.find((r) => r[2] === 'عبد الله')!;
  expect(abd).toEqual(['', '001234567890', 'عبد الله', 'عبد الزهراء', 'نور الدين', 'الساعدي', '2015-03-12', 'ذكر']);

  // 12: ZIP, one file per record, each reopened
  await page.getByRole('radio', { name: 'ZIP ملفات Excel' }).click();
  await page.getByLabel('عدد السجلات في كل ملف').fill('1');
  const z = await download(page, /تنزيل ZIP/);
  const zip = await JSZip.loadAsync(z.data);
  const names = Object.keys(zip.files).sort();
  expect(names).toHaveLength(2);
  const seen: string[] = [];
  for (const n of names) {
    const { rows: r } = await sheetRows(Buffer.from(await zip.files[n].async('uint8array')));
    const rec = r.slice(3).filter((x) => x.some(Boolean));
    expect(rec).toHaveLength(1);
    seen.push(rec[0][2]);
    expect(rec[0][1]).toMatch(/^000|^001/);
  }
  expect(seen.sort()).toEqual(['عبد الله', 'مريم'].sort());

  // students and staff never share a file: the staff side has nothing to export
  await page.goto('/#/export?kind=staff');
  await expect(page.getByText('لا توجد سجلات مختارة')).toBeVisible();
});
