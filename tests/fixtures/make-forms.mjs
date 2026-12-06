// Generates SYNTHETIC form images for the OCR tests (no real people, no real data).
// Printed labels use IBM Plex Sans Arabic; the "handwritten" values use Aref Ruqaa
// (Ruqaa is the everyday handwriting style in Iraq) with small random rotation and
// jitter. This imitates handwriting but is NOT real handwriting – results on real
// handwriting will be worse; see README.
// Run: node tests/fixtures/make-forms.mjs
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'forms');
mkdirSync(out, { recursive: true });
const font = (f) => `data:font/woff2;base64,${readFileSync(join(here, 'fonts', f)).toString('base64')}`;

const toHindi = (s) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

const FORMS = {
  'name-hameed': { title: 'استمارة معلومات الطالب', rows: [['الاسم', 'حميد']] },
  'father-name': { title: 'استمارة معلومات الطالب', rows: [['الاسم', 'سجاد'], ['اسم الأب', 'كاظم']] },
  compound: { title: 'استمارة معلومات الطالب', rows: [['الاسم', 'عبد الله'], ['اسم الأب', 'عبد الزهراء'], ['اسم الجد', 'نور الدين']] },
  numbers: { title: 'استمارة معلومات الطالب', rows: [['الاسم', 'زينب'], ['رقم البطاقة الوطنية', toHindi('001234567890')]] },
  dates: { title: 'استمارة معلومات الطالب', rows: [['الاسم', 'مريم'], ['تاريخ الميلاد', toHindi('12/03/2015')]] },
  'student-full': {
    title: 'استمارة معلومات الطالب',
    rows: [['الاسم', 'حميد'], ['اسم الأب', 'كاظم'], ['اسم الجد', 'جاسم'], ['اسم جد الأب', 'عباس'], ['اللقب', 'الساعدي'],
      ['اسم الأم', 'زهراء'], ['اسم والد الأم', 'علي'], ['اسم جد الأم', 'حسن'], ['تاريخ الميلاد', toHindi('12/03/2015')], ['محل الولادة', 'بغداد'], ['الجنس', 'ذكر'], ['رقم البطاقة الوطنية', toHindi('001234567890')]],
  },
  'staff-full': {
    title: 'استمارة معلومات الموظف — الكادر التدريسي',
    rows: [['الاسم', 'سلمى'], ['اسم الأب', 'رعد'], ['اسم الجد', 'كريم'], ['اللقب', 'الربيعي'], ['تاريخ الميلاد', toHindi('05/11/1988')],
      ['الرقم الوظيفي', toHindi('004512')], ['الجنس', 'أنثى'], ['الحالة الزوجية', 'متزوجة'], ['العنوان الوظيفي', 'مدرس'], ['التخصص', 'رياضيات'],
      ['سنة التخرج', toHindi('2010')], ['المحافظة', 'بابل'], ['رقم الهاتف', toHindi('07701234567')]],
  },
};

const EXPECT = {
  'name-hameed': { firstName: 'حميد' },
  'father-name': { firstName: 'سجاد', fatherName: 'كاظم' },
  compound: { firstName: 'عبد الله', fatherName: 'عبد الزهراء', grandfatherName: 'نور الدين' },
  numbers: { firstName: 'زينب', nationalId: '001234567890' },
  dates: { firstName: 'مريم', birthDate: '2015-03-12' },
  'student-full': { firstName: 'حميد', fatherName: 'كاظم', grandfatherName: 'جاسم', fatherGrandfatherName: 'عباس', surname: 'الساعدي', motherName: 'زهراء', motherFatherName: 'علي', motherGrandfatherName: 'حسن', birthDate: '2015-03-12', birthPlace: 'بغداد', gender: 'ذكر', nationalId: '001234567890' },
  'staff-full': { firstName: 'سلمى', fatherName: 'رعد', grandfatherName: 'كريم', surname: 'الربيعي', birthDate: '1988-11-05', employeeNumber: '004512', gender: 'أنثى', maritalStatus: 'متزوج', jobTitle: 'مدرس', specialty: 'رياضيات', graduationYear: '2010', governorate: 'بابل', phone: '07701234567' },
};

function html(form, seed, photo, printed = false) {
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const rows = form.rows.map(([l, v]) => `
    <div class="row"><span class="label">${l}:</span>
      <span class="line"><span class="val" style="transform: rotate(${(rnd() * 4 - 2).toFixed(2)}deg) translateY(${(rnd() * 6 - 3).toFixed(1)}px); margin-inline-start:${Math.round(rnd() * 40 + 10)}px">${v}</span></span></div>`).join('');
  const paper = `<div class="paper"><div class="head">جمهورية العراق — وزارة التربية</div><h1>${form.title}</h1>${rows}<div class="foot">نموذج تجريبي — بيانات وهمية للاختبار</div></div>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
    @font-face{font-family:Plex;src:url(${font('ibm-plex-sans-arabic-arabic-400-normal.woff2')})}
    @font-face{font-family:Plex;font-weight:700;src:url(${font('ibm-plex-sans-arabic-arabic-700-normal.woff2')})}
    @font-face{font-family:Ruqaa;src:url(${font('aref-ruqaa-arabic-400-normal.woff2')})}
    html,body{margin:0}
    body{background:${photo ? 'radial-gradient(circle at 30% 20%, #6b5a48, #2c241c)' : '#fff'};width:${photo ? 1300 : 1000}px;height:${photo ? 1700 : 'auto'}px;${photo ? 'display:grid;place-items:center;perspective:1400px;' : ''}}
    .paper{background:#fbfaf6;width:900px;padding:50px 50px 40px;font-family:Plex;color:#111;${photo ? 'transform: rotateX(9deg) rotateZ(-3deg) rotateY(-4deg); box-shadow: 0 30px 60px rgba(0,0,0,.5);' : ''}position:relative}
    .paper::after{content:'';position:absolute;inset:0;${photo ? 'background:linear-gradient(115deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.28) 75%, rgba(0,0,0,.4));' : ''}pointer-events:none}
    .head{font-size:22px;text-align:center}
    h1{font-size:30px;text-align:center;margin:8px 0 28px}
    .row{display:flex;align-items:flex-end;gap:12px;margin:0 0 22px;font-size:28px}
    .label{font-weight:700;white-space:nowrap}
    .line{flex:1;border-bottom:2px dotted #555;min-height:46px;display:flex;align-items:flex-end}
    .val{font-family:${printed ? 'Plex' : 'Ruqaa'};font-size:${printed ? 32 : 40}px;color:#123a8a;display:inline-block;line-height:1.1}
    .foot{margin-top:24px;font-size:16px;color:#666;text-align:center}
  </style></head><body>${paper}</body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
let seed = 7;
for (const [name, form] of Object.entries(FORMS)) {
  await page.setContent(html(form, seed++, false));
  await page.evaluate(() => document.fonts.ready);
  await (await page.$('.paper')).screenshot({ path: join(out, `${name}.png`) });
}
// printed values (typed forms / stamps): tests the layout pipeline apart from handwriting
for (const name of ['student-full', 'staff-full']) {
  await page.setContent(html(FORMS[name], 50, false, true));
  await page.evaluate(() => document.fonts.ready);
  await (await page.$('.paper')).screenshot({ path: join(out, `${name}-printed.png`) });
}
// a "phone photo": perspective, shadow, darker background, JPEG noise
await page.setViewportSize({ width: 1300, height: 1700 });
await page.setContent(html(FORMS['student-full'], 99, true));
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(out, 'student-photo.jpg'), type: 'jpeg', quality: 55 });
await page.setContent(html(FORMS['student-full'], 99, true, true));
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(out, 'student-photo-printed.jpg'), type: 'jpeg', quality: 55 });
await browser.close();
writeFileSync(join(out, 'expected.json'), JSON.stringify({ ...EXPECT, 'student-photo': EXPECT['student-full'], 'student-full-printed': EXPECT['student-full'], 'staff-full-printed': EXPECT['staff-full'], 'student-photo-printed': EXPECT['student-full'] }, null, 2));
console.log('written to', out);
