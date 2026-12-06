import { describe, expect, it } from 'vitest';
import { parseSingleValue, parseStudentText, splitFullName } from '../../src/core/parser';
import { BASE_FIELDS } from '../../src/core/schema';

// All names below are invented test data, not real students.
const val = (r: ReturnType<typeof parseStudentText>, k: string) => r.fields[k]?.value;

describe('voice / text parser', () => {
  it('parses the full example sentence from the spec into 8 fields', () => {
    const r = parseStudentText(
      'اسم الطالب أحمد، اسم الأب علي، اسم الجد حسن، اسم جد الأب كريم، اللقب الموسوي، اسم الأم زهراء، اسم والد الأم محمد، اسم جد الأم جاسم.',
      BASE_FIELDS,
    );
    expect(val(r, 'firstName')).toBe('أحمد');
    expect(val(r, 'fatherName')).toBe('علي');
    expect(val(r, 'grandfatherName')).toBe('حسن');
    expect(val(r, 'fatherGrandfatherName')).toBe('كريم');
    expect(val(r, 'surname')).toBe('الموسوي');
    expect(val(r, 'motherName')).toBe('زهراء');
    expect(val(r, 'motherFatherName')).toBe('محمد');
    expect(val(r, 'motherGrandfatherName')).toBe('جاسم');
    Object.values(r.fields).forEach((f) => expect(f.status).toBe('ok'));
  });

  it('works without punctuation (continuous speech) and Iraqi phrasing', () => {
    const r = parseStudentText('الطالب اسمه مصطفى وابوه اسمه عبد الحسين وجده كاظم وامه اسمها فاطمة الزهراء وابو امه جبار', BASE_FIELDS);
    expect(val(r, 'firstName')).toBe('مصطفى');
    expect(val(r, 'fatherName')).toBe('عبد الحسين');
    expect(val(r, 'grandfatherName')).toBe('كاظم');
    expect(val(r, 'motherName')).toBe('فاطمة الزهراء');
    expect(val(r, 'motherFatherName')).toBe('جبار');
  });

  it('does not confuse جد الأب / جد الأم / الجد', () => {
    const r = parseStudentText('جد الام سلمان جد الاب ياسين الجد عباس', BASE_FIELDS);
    expect(val(r, 'motherGrandfatherName')).toBe('سلمان');
    expect(val(r, 'fatherGrandfatherName')).toBe('ياسين');
    expect(val(r, 'grandfatherName')).toBe('عباس');
  });

  it('handles self correction', () => {
    const r = parseStudentText('اسم الاب علي لا لا قصدي حسين', BASE_FIELDS);
    expect(val(r, 'fatherName')).toBe('حسين');
    expect(r.fields.fatherName.corrected).toBe(true);
  });

  it('marks implausible values as unclear and never invents data', () => {
    const r = parseStudentText('اسم الطالب 123 اسم الاب', BASE_FIELDS);
    expect(r.fields.firstName.status).toBe('unclear');
    expect(r.fields.firstName.value).toBe('');
    expect(r.fields.fatherName.status).toBe('unclear');
    expect(r.fields.grandfatherName).toBeUndefined();
  });

  it('flags long rambling values', () => {
    const r = parseStudentText('اسم الطالب احمد وهو ولد كلش زين وشاطر بالمدرسة', BASE_FIELDS);
    expect(r.fields.firstName.status).toBe('unclear');
  });

  it('flags low recogniser confidence', () => {
    const r = parseStudentText([{ text: 'اسم الطالب احمد', confidence: 0.92 }, { text: 'اسم الاب علي', confidence: 0.3 }], BASE_FIELDS);
    expect(r.fields.firstName.status).toBe('ok');
    expect(r.fields.fatherName.status).toBe('needsConfirm');
  });

  it('detects voice commands', () => {
    const r = parseStudentText('طالب جديد', BASE_FIELDS, { commands: true });
    expect(r.commands).toEqual([{ type: 'newStudent' }]);
    const r2 = parseStudentText('تعديل اسم الطالب حيدر', BASE_FIELDS, { commands: true });
    expect(r2.commands).toEqual([{ type: 'edit', field: 'firstName' }]);
    expect(val(r2, 'firstName')).toBe('حيدر');
    for (const [t, c] of [['احفظ المسودة', 'saveDraft'], ['الحقل التالي', 'nextField'], ['راجع البيانات', 'review'], ['حذف المسودة', 'deleteDraft']] as const) {
      expect(parseStudentText(t, BASE_FIELDS, { commands: true }).commands[0].type).toBe(c);
    }
  });

  it('splits a full (quadruple) name', () => {
    expect(splitFullName('عبد الله علي نور الدين حسن')).toEqual(['عبد الله', 'علي', 'نور الدين', 'حسن']);
    const r = parseStudentText('الاسم الرباعي: محمد عبد الكريم سعد حمزة', BASE_FIELDS);
    expect(val(r, 'firstName')).toBe('محمد');
    expect(val(r, 'fatherName')).toBe('عبد الكريم');
    expect(val(r, 'grandfatherName')).toBe('سعد');
    expect(val(r, 'fatherGrandfatherName')).toBe('حمزة');
  });

  it('guided single-field mode', () => {
    expect(parseSingleValue('اسمه حيدر', 'firstName').value).toBe('حيدر');
    expect(parseSingleValue('حيدر لا قصدي حسين', 'firstName').value).toBe('حسين');
    expect(parseSingleValue('ok 22', 'firstName').status).toBe('unclear');
  });

  it('parses OCR style lines with colons', () => {
    const r = parseStudentText('اسم الطالب : سجاد\nاسم الأب : رعد\nاللقب: الجبوري\nاسم الأم : هدى', BASE_FIELDS);
    expect(val(r, 'firstName')).toBe('سجاد');
    expect(val(r, 'fatherName')).toBe('رعد');
    expect(val(r, 'surname')).toBe('الجبوري');
    expect(val(r, 'motherName')).toBe('هدى');
  });
});
