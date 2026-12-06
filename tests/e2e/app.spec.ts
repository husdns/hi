import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { fillManual, installFakeSpeech, LABELS, SAMPLE, say } from './helpers';

test.describe('EMIS Epic Voice Assistant — mobile', () => {
  test('dashboard shows every entry point and no horizontal overflow', async ({ page }) => {
    await page.goto('/');
    for (const t of ['إضافة طالب صوتياً', 'من صورة الاستمارة', 'إدخال طالب يدوياً', 'استيراد Excel', 'تصدير لـ EMIS', 'استمارة الكادر والموظفين', 'قائمة الطلاب المجهزة', 'سجل العمليات', 'الإعدادات', 'الاتصال بنظام EMIS']) {
      await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
    for (const r of ['/', '/voice', '/ocr', '/manual', '/import', '/students', '/emis', '/settings', '/log', '/export', '/students?kind=staff', '/voice?kind=staff']) {
      await page.goto('/#' + r);
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `overflow on ${r}`).toBeLessThanOrEqual(1);
    }
  });

  test('manual entry: field order, required check, draft persists after reload, review', async ({ page }) => {
    await page.goto('/#/manual');
    await page.locator('#f-firstName').waitFor();
    const labels = await page.locator('ol[aria-label="الحقول بترتيب الاستمارة"] label').allInnerTexts();
    const clean = labels.map((l) => l.replace(' *', '').trim());
    expect(clean.slice(0, 8)).toEqual(Object.values(LABELS));
    expect(clean.slice(8)).toEqual(['تاريخ الميلاد', 'محل الولادة', 'الجنس', 'رقم البطاقة الوطنية']);
    await fillManual(page, { firstName: SAMPLE.firstName, fatherName: SAMPLE.fatherName });
    await expect(page.getByRole('button', { name: 'تأكيد المراجعة' })).toBeDisabled();
    await page.getByRole('button', { name: 'حفظ المسودة' }).click();
    await expect(page.getByText('حُفظت المسودة على هذا الجهاز')).toBeVisible();
    await page.reload();
    await page.goto('/#/students');
    await expect(page.getByText('أحمد علي')).toBeVisible();
    await page.getByText('أحمد علي').click();
    await fillManual(page, { grandfatherName: SAMPLE.grandfatherName, motherName: SAMPLE.motherName, motherFatherName: SAMPLE.motherFatherName });
    await page.getByRole('button', { name: 'تأكيد المراجعة' }).click();
    await expect(page.getByText('تمت المراجعة — السجل جاهز للإدخال في EMIS')).toBeVisible();
    await page.goto('/#/students');
    await expect(page.getByText('جاهز', { exact: true })).toBeVisible();
  });

  test('voice entry with consent, Iraqi phrasing, unclear field and voice commands', async ({ page }) => {
    await installFakeSpeech(page);
    await page.goto('/#/voice');
    await page.getByRole('button', { name: 'ابدأ الاستماع' }).click();
    await expect(page.getByText('قبل تشغيل الميكروفون')).toBeVisible();
    await page.getByRole('button', { name: 'أوافق، شغّل الميكروفون' }).click();
    await say(page,
      { text: 'اسم الطالب أحمد اسم الأب علي اسم الجد حسن اسم جد الأب كريم' },
      { text: 'اللقب الموسوي اسم الأم زهراء اسم والد الأم محمد اسم جد الأم جاسم' });
    for (const [k, v] of Object.entries(SAMPLE)) await expect(page.locator(`#f-${k}`)).toHaveValue(v);
    expect(await page.evaluate(() => (window as unknown as { __lastLang: string }).__lastLang)).toBe('ar-IQ');

    // unclear value must not be written
    await say(page, { text: 'اسم الأب 42' });
    await expect(page.locator('#f-fatherName')).toHaveValue('علي');
    await expect(page.getByText(/القيمة ليست اسماً عربياً واضحاً/)).toBeVisible();
    // self-correction + low confidence
    await say(page, { text: 'اسم الأب حسين', confidence: 0.3 });
    await expect(page.locator('#f-fatherName')).toHaveValue('حسين');
    await expect(page.getByRole('button', { name: 'تأكيد المراجعة' })).toBeDisabled();
    await page.getByRole('button', { name: 'صحيح' }).click();

    await say(page, { text: 'مراجعة البيانات' });
    await expect(page.getByRole('dialog', { name: 'مراجعة البيانات' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'متابعة التعديل' }).click();

    await say(page, { text: 'طالب جديد' });
    await expect(page.getByText(/حُفظ السجل السابق كمسودة/)).toBeVisible();
    await expect(page.locator('#f-firstName')).toHaveValue('');
    await say(page, { text: 'تعديل اسم الطالب' }, { text: 'مصطفى' });
    await expect(page.locator('#f-firstName')).toHaveValue('مصطفى');
    await say(page, { text: 'احفظ المسودة' });
    await page.goto('/#/students');
    await expect(page.locator('li', { hasText: 'أحمد حسين حسن الموسوي' })).toBeVisible();
    await expect(page.locator('li', { hasText: 'مصطفى' })).toBeVisible();
  });

  test('voice fallback without Web Speech: typed / keyboard-dictated text is parsed', async ({ page }) => {
    await page.addInitScript(() => { delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition; delete (window as unknown as Record<string, unknown>).SpeechRecognition; });
    await page.goto('/#/voice');
    await expect(page.getByText('هذا المتصفح لا يدعم التعرّف الصوتي')).toBeVisible();
    await page.locator('#transcript').fill('اسمه سجاد، ابوه رعد، جده فاضل، امه هدى، ابو امه سلمان');
    await page.getByRole('button', { name: 'تحليل النص' }).click();
    await expect(page.locator('#f-firstName')).toHaveValue('سجاد');
    await expect(page.locator('#f-motherFatherName')).toHaveValue('سلمان');
  });

  test('OCR: reads a skewed Arabic form photo on-device', async ({ page }) => {
    await page.goto('/');
    // draw a synthetic form (invented names) with the app's Arabic font, slightly rotated like a phone photo
    const png = await page.evaluate(async () => {
      await document.fonts.load('600 40px "IBM Plex Sans Arabic"', 'اسم');
      const c = document.createElement('canvas');
      c.width = 1100; c.height = 900;
      const x = c.getContext('2d')!;
      x.fillStyle = '#e9e6df'; x.fillRect(0, 0, c.width, c.height);
      x.translate(550, 450); x.rotate((3 * Math.PI) / 180); x.translate(-550, -450);
      x.fillStyle = '#fff'; x.fillRect(80, 60, 940, 780);
      x.fillStyle = '#111'; x.font = '600 40px "IBM Plex Sans Arabic"'; x.direction = 'rtl'; x.textAlign = 'right';
      const lines = ['استمارة تسجيل طالب', 'اسم الطالب: يوسف', 'اسم الأب: خالد', 'اسم الجد: منير', 'اللقب: الربيعي', 'اسم الأم: ليلى', 'اسم والد الأم: صباح'];
      lines.forEach((l, i) => x.fillText(l, 960, 150 + i * 95));
      return c.toDataURL('image/png');
    });
    await page.goto('/#/ocr');
    await page.getByTestId('ocr-files').setInputFiles({ name: 'form.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
    await page.getByRole('button', { name: 'استخراج البيانات' }).click();
    await expect(page.getByText('اكتملت القراءة')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/صُحّح الميلان/)).toBeVisible();
    await expect(page.locator('#f-firstName')).toHaveValue('يوسف');
    await expect(page.locator('#f-fatherName')).toHaveValue('خالد');
    await expect(page.locator('#f-grandfatherName')).toHaveValue('منير');
    await expect(page.locator('#f-surname')).toHaveValue('الربيعي');
    await expect(page.locator('#f-motherFatherName')).toHaveValue('صباح');
    await expect(page.locator('[data-field=firstName]')).toHaveAttribute('data-trust', 'good');
    await expect(page.locator('[data-field=firstName]')).toContainText(/قراءة جيدة\s*\d+%/);
    // the mother's grandfather is not in the photo: left empty, never invented
    await expect(page.locator('#f-motherGrandfatherName')).toHaveValue('');
  });

  test('Excel import (batch, duplicates skipped) and export keeps EMIS column order', async ({ page }) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['ت', 'اسم الطالب', 'اسم الاب', 'اسم الجد', 'اللقب', 'اسم الام', 'اسم والد الام', 'ملاحظات']);
    const names = ['زيد', 'عمر', 'بلال', 'حمزة', 'ياسر', 'مازن', 'رامي', 'وسام', 'كرار', 'منتظر', 'علي', 'حيدر'];
    names.forEach((n, i) => ws.addRow([i + 1, n, 'سالم', 'عباس', 'الحسني', 'نجلاء', 'قاسم', '']));
    ws.addRow([99, 'زيد', 'سالم', 'عباس', 'الحسني', 'نجلاء', 'قاسم', 'مكرر']);
    ws.addRow([100, 'سيف', '', 'عباس', '', 'نجلاء', '', '']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer() as ArrayBuffer);

    await page.goto('/#/import');
    await page.getByTestId('xlsx-file').setInputFiles({ name: 'students.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
    await expect(page.getByText('أعمدة تم تجاهلها: ت، ملاحظات')).toBeVisible();
    await page.getByRole('button', { name: /استيراد 13 سجل/ }).click();
    await expect(page.getByText(/السجل 1 من 13/)).toBeVisible();

    await page.goto('/#/students');
    await expect(page.locator('ul > li')).toHaveCount(13);
    await page.getByRole('searchbox').fill('منتظر');
    await expect(page.locator('ul > li')).toHaveCount(1);
    await page.getByRole('searchbox').fill('');

    await page.goto('/#/export');
    await expect(page.getByRole('heading', { name: 'تصدير لـ EMIS' })).toBeVisible();
    await page.waitForTimeout(400);
    await page.getByRole('radio', { name: /^الكل/ }).check();
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: /تنزيل XLSX/ }).click();
    const file = await (await dl).path();
    const out = new ExcelJS.Workbook();
    await out.xlsx.load(readFileSync(file) as never);
    const header = (out.worksheets[0].getRow(1).values as string[]).slice(1, 9).map((h) => String(h));
    expect(header).toEqual(Object.values(LABELS));
    expect(out.worksheets[0].rowCount).toBe(14);
  });

  test('duplicate detection warns on a second identical student', async ({ page }) => {
    const all = { firstName: 'كرار', fatherName: 'هادي', grandfatherName: 'جواد', motherName: 'رباب', motherFatherName: 'عادل' };
    await page.goto('/#/manual');
    await fillManual(page, all);
    await page.getByRole('button', { name: 'حفظ المسودة' }).click();
    await page.goto('/#/');
    await page.goto('/#/manual');
    await fillManual(page, { ...all, motherName: 'ربابه' });
    await expect(page.getByText(/يوجد سجل مشابه جداً|هذا السجل موجود مسبقاً/)).toBeVisible();
  });

  test('EMIS bridge fills the practice form, verifies, never presses Save', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/#/manual');
    await fillManual(page, SAMPLE);
    await page.getByRole('button', { name: 'تأكيد المراجعة' }).click();
    await page.goto('/#/emis');
    await page.getByRole('button', { name: 'نسخ كود الجسر' }).click();
    const bookmarklet = await page.evaluate(() => navigator.clipboard.readText());
    expect(bookmarklet.startsWith('javascript:')).toBe(true);
    await page.getByRole('button', { name: /نسخ رمز التعبئة/ }).click();
    const code = await page.evaluate(() => navigator.clipboard.readText());
    expect(code).toMatch(/^EMIS1:/);

    const emis = await context.newPage();
    await emis.goto('/practice/emis-practice.html');
    await emis.evaluate((src) => { new Function(decodeURIComponent(src.slice('javascript:'.length)))(); }, bookmarklet);
    const panel = emis.locator('#emis-assistant-bridge');
    await panel.locator('#code').fill(code);
    await panel.getByRole('button', { name: 'قراءة الرمز' }).click();
    await panel.getByRole('button', { name: 'تعبئة الحقول' }).click();
    await expect(panel.getByText('تمت تعبئة 8 حقل')).toBeVisible();
    const model = JSON.parse(await emis.locator('#model').innerText());
    expect(model).toEqual({ FirstName: 'أحمد', FatherName: 'علي', GrandFatherName: 'حسن', FatherGrandFatherName: 'كريم', Surname: 'الموسوي', MotherName: 'زهراء', MotherFatherName: 'محمد', MotherGrandFatherName: 'جاسم' });
    await expect(emis.locator('#saved')).toHaveText('');

    // learn mode: a field with an unknown label is learned by tapping it
    await emis.reload();
    await emis.evaluate(() => { document.querySelector('label[for=p2]')!.textContent = 'الأب'; });
    await emis.evaluate((src) => { new Function(decodeURIComponent(src.slice('javascript:'.length)))(); }, bookmarklet);
    await panel.locator('#code').fill(code);
    await panel.getByRole('button', { name: 'قراءة الرمز' }).click();
    await panel.getByRole('button', { name: 'تعبئة الحقول' }).click();
    await expect(panel.getByText(/توقفت عند «اسم الأب»/)).toBeVisible();
    await panel.getByRole('button', { name: 'علّمني مكان الحقل' }).click();
    await emis.locator('#p2').click();
    await panel.getByRole('button', { name: 'تعبئة الحقول' }).click();
    await expect(panel.getByText('تمت تعبئة 8 حقل')).toBeVisible();
    await expect(emis.locator('#p2')).toHaveValue('علي');
  });

  test('sequential copy mode copies fields in EMIS order and marks entered', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/#/manual');
    await fillManual(page, SAMPLE);
    await page.getByRole('button', { name: 'تأكيد المراجعة' }).click();
    await page.getByRole('button', { name: 'تعبئة EMIS' }).click();
    await expect(page.getByText('الحقل 1 من 8')).toBeVisible();
    for (const v of Object.values(SAMPLE)) {
      await page.getByRole('button', { name: /^نسخ$/ }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(v);
    }
    await page.getByRole('button', { name: 'ضغطتُ حفظ في EMIS' }).click();
    await page.getByRole('button', { name: 'نعم، حُفظ' }).click();
    await expect(page.getByRole('heading', { name: 'الاتصال بنظام EMIS' })).toBeVisible();
    await page.goto('/#/students');
    await expect(page.getByText('أُدخل في EMIS')).toBeVisible();
  });

  test('PIN lock encrypts and gates the data; wipe deletes everything', async ({ page }) => {
    await page.goto('/#/manual');
    await fillManual(page, { firstName: 'نزار', fatherName: 'طارق' });
    await page.getByRole('button', { name: 'حفظ المسودة' }).click();
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'تفعيل', exact: true }).click();
    await page.getByPlaceholder('رمز من 4–8 أرقام').fill('2580');
    await page.getByPlaceholder('أعد كتابة الرمز').fill('2580');
    await page.getByRole('button', { name: 'تفعيل وتشفير' }).click();
    await expect(page.getByText(/القفل مفعّل/)).toBeVisible({ timeout: 20_000 });
    const raw = await page.evaluate(() => new Promise<string>((res) => {
      const r = indexedDB.open('emis-epic-assistant');
      r.onsuccess = () => { const g = r.result.transaction('students').objectStore('students').getAll(); g.onsuccess = () => res(JSON.stringify(g.result)); };
    }));
    expect(raw).not.toContain('نزار');
    await page.reload();
    await expect(page.getByText('التطبيق مقفل')).toBeVisible();
    for (const d of '1111') await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'فتح' }).click();
    await expect(page.getByText('الرمز غير صحيح')).toBeVisible({ timeout: 20_000 });
    for (const d of '2580') await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'فتح' }).click();
    await page.goto('/#/students');
    await expect(page.getByText('نزار طارق')).toBeVisible({ timeout: 20_000 });

    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'حذف جميع البيانات من هذا الجهاز' }).click();
    await page.getByLabel('اكتب حذف للتأكيد').fill('حذف');
    await page.getByRole('button', { name: 'حذف نهائي' }).click();
    await page.waitForLoadState();
    await page.goto('/#/students');
    await expect(page.getByText('لا يوجد طلاب بعد')).toBeVisible();
  });

  test('works offline after the first visit (PWA)', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.goto('/#/import'); await page.goto('/#/manual'); // warm lazy chunks
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('دون اتصال — الوظائف المحلية تعمل')).toBeVisible();
    await page.goto('/#/manual');
    await fillManual(page, { firstName: 'فراس', fatherName: 'نوري' });
    await page.getByRole('button', { name: 'حفظ المسودة' }).click();
    await page.goto('/#/students');
    await expect(page.getByText('فراس نوري')).toBeVisible();
    const manifest = await page.evaluate(() => fetch('./manifest.webmanifest').then((r) => r.json()));
    expect(manifest.dir).toBe('rtl');
    expect(manifest.display).toBe('standalone');
    await context.setOffline(false);
  });
});
