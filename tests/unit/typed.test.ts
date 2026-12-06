import { describe, expect, it } from 'vitest';
import { checkValue, formatDate, parseDate } from '../../src/core/fieldTypes';
import { parseStudentText } from '../../src/core/parser';
import { STAFF_FIELDS, STUDENT_FIELDS } from '../../src/core/schema';
import { emptyStudent, findDuplicates, markReviewed, trustOf } from '../../src/core/students';

const def = (k: string, list = STAFF_FIELDS) => list.find((f) => f.key === k)!;

describe('typed fields', () => {
  it('parses dates in many spellings, Hindi digits and Iraqi month names', () => {
    expect(parseDate('12/3/2015').value).toBe('2015-03-12');
    expect(parseDate('١٢-٠٣-٢٠١٥').value).toBe('2015-03-12');
    expect(parseDate('2015/3/12').value).toBe('2015-03-12');
    expect(parseDate('12 آذار 2015').value).toBe('2015-03-12');
    expect(parseDate('1 تشرين الثاني 1990').value).toBe('1990-11-01');
    expect(parseDate('31/2/2015').ok).toBe(false);
    expect(parseDate('12/3').ok).toBe(false);
    expect(formatDate('2015-03-12', 'dd/mm/yyyy')).toBe('12/03/2015');
  });
  it('keeps leading zeros in ID numbers and converts Arabic digits', () => {
    expect(checkValue(def('nationalId'), '٠٠١٢٣٤٥٦٧٨٩٠').value).toBe('001234567890');
    expect(checkValue(def('employeeNumber'), '0045 12').value).toBe('004512');
    expect(checkValue(def('nationalId'), '12ab').ok).toBe(false);
  });
  it('validates phone, e-mail, enums, year', () => {
    expect(checkValue(def('phone'), '0770 123 4567')).toMatchObject({ ok: true, value: '07701234567', warn: undefined });
    expect(checkValue(def('phone'), '12345').warn).toBeTruthy();
    expect(checkValue(def('email'), 'Teacher.One@Example.com').value).toBe('teacher.one@example.com');
    expect(checkValue(def('email'), 'not-mail').ok).toBe(false);
    expect(checkValue(def('gender'), 'بنت').value).toBe('أنثى');
    expect(checkValue(def('gender'), 'ولد').value).toBe('ذكر');
    expect(checkValue(def('maritalStatus'), 'متزوجة').value).toBe('متزوج');
    expect(checkValue(def('graduationYear'), '٢٠١٠').value).toBe('2010');
  });
});

describe('voice parsing with types and corrections', () => {
  it('reads dates, ids and gender by field keyword', () => {
    const r = parseStudentText('اسم الطالب حميد، تاريخ الميلاد 12 3 2015، الجنس ذكر، رقم البطاقة الوطنية 0012345', STUDENT_FIELDS);
    expect(r.fields.firstName.value).toBe('حميد');
    expect(r.fields.birthDate.value).toBe('2015-03-12');
    expect(r.fields.gender.value).toBe('ذكر');
    expect(r.fields.nationalId.value).toBe('0012345');
  });
  it('"صحح اسم الأب إلى علي" replaces the earlier value', () => {
    const r = parseStudentText('اسم الأب أحمد، صحح اسم الأب إلى علي', STUDENT_FIELDS, { commands: true });
    expect(r.fields.fatherName.value).toBe('علي');
    expect(r.fields.fatherName.corrected).toBe(true);
  });
  it('"غير التخصص الى رياضيات" for staff, e-mail with dots kept', () => {
    const r = parseStudentText('التخصص فيزياء، البريد الالكتروني t.one@school.iq، غير التخصص الى رياضيات', STAFF_FIELDS, { commands: true });
    expect(r.fields.specialty.value).toBe('رياضيات');
    expect(r.fields.email.value).toBe('t.one@school.iq');
  });
  it('"موظف جديد" is a command', () => {
    expect(parseStudentText('موظف جديد', STAFF_FIELDS, { commands: true }).commands).toEqual([{ type: 'newStaff' }]);
  });
  it('invalid typed value is unclear, never guessed', () => {
    const r = parseStudentText('تاريخ الميلاد امس', STUDENT_FIELDS);
    expect(r.fields.birthDate.status).toBe('unclear');
    expect(r.fields.birthDate.value).toBe('');
  });
});

describe('records', () => {
  it('students and staff never count as duplicates of each other', () => {
    const a = emptyStudent('manual', 'student'); a.fields = { firstName: { value: 'علي', source: 'manual' }, fatherName: { value: 'حسن', source: 'manual' }, grandfatherName: { value: 'كاظم', source: 'manual' } };
    const b = { ...emptyStudent('manual', 'staff'), fields: a.fields };
    const c = { ...emptyStudent('manual', 'student'), fields: a.fields };
    expect(findDuplicates(a, [b])).toEqual([]);
    expect(findDuplicates(a, [c])[0].kind).toBe('exact');
  });
  it('same national ID = exact duplicate', () => {
    const a = emptyStudent('manual', 'staff'); a.fields = { nationalId: { value: '001', source: 'manual' } };
    const b = emptyStudent('manual', 'staff'); b.fields = { nationalId: { value: '001', source: 'manual' }, firstName: { value: 'زيد', source: 'manual' } };
    expect(findDuplicates(a, [b])[0].kind).toBe('exact');
  });
  it('trust states use only engine-reported confidence', () => {
    expect(trustOf({ value: 'علي', source: 'ocr', confidence: 0.9 }, 0.65)).toBe('good');
    expect(trustOf({ value: 'علي', source: 'ocr', confidence: 0.5 }, 0.65)).toBe('review');
    expect(trustOf({ value: 'علي', source: 'ocr', confidence: 0.2 }, 0.65)).toBe('unreliable');
    expect(trustOf({ value: 'علي', source: 'ocr' }, 0.65)).toBe('review'); // no confidence → never "good"
    expect(trustOf({ value: 'علي', source: 'ocr', agreed: true }, 0.65)).toBe('good');
    expect(trustOf({ value: 'علي', source: 'ocr', confidence: 0.5, acceptedByUser: true }, 0.65)).toBe('user');
    expect(trustOf({ value: '', invalid: '3x', source: 'ocr', confidence: 0.9 }, 0.65)).toBe('unreliable');
  });
  it('evidence crops are dropped on review when asked', () => {
    const s = emptyStudent('ocr'); s.fields = { firstName: { value: 'علي', source: 'ocr', crop: 'data:x' }, fatherName: { value: 'حسن', source: 'manual' }, grandfatherName: { value: 'كاظم', source: 'manual' }, motherName: { value: 'زينب', source: 'manual' }, motherFatherName: { value: 'جاسم', source: 'manual' } };
    expect(markReviewed(s, STUDENT_FIELDS, { dropCrops: true }).fields.firstName.crop).toBeUndefined();
  });
});

describe('common-names list (trust only, never fills anything)', async () => {
  const { isCommonName } = await import('../../src/core/names');
  it('knows common and compound names', () => {
    for (const n of ['حميد', 'علي', 'عبد الله', 'عبد الزهراء', 'نور الدين', 'زهراء', 'فاطمه', 'ليلى']) expect(isCommonName(n), n).toBe(true);
  });
  it('misreads and rare names are not "common" (they need the user, they are not rejected)', () => {
    for (const n of ['عاي', 'مر', 'عير الزشرا', 'عبد', 'زيف']) expect(isCommonName(n), n).toBe(false);
  });
});
