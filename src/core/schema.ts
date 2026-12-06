/**
 * Student field schema.
 *
 * The 8 base fields below are exactly the ones visible on the EMIS Epic
 * "add student" screenshot supplied by the user, in the order they appear.
 * Nothing else is assumed. Extra fields can be added at runtime (Settings →
 * EMIS fields, or by pasting the field list discovered by the EMIS bridge
 * on the real EMIS page), so the schema is extensible without code changes.
 */

export type FieldKey = string;

export type RecordKind = 'student' | 'staff';
export type FieldType = 'name' | 'text' | 'date' | 'year' | 'id' | 'code' | 'enum' | 'phone' | 'email';


export interface FieldDef {
  key: FieldKey;
  /** Arabic label as written in EMIS Epic */
  label: string;
  required: boolean;
  /** position in the EMIS form (ascending) */
  order: number;
  /** spoken / written keywords that introduce this field (longest wins) */
  aliases: string[];
  /** where the definition came from */
  origin: 'emis-screenshot' | 'emis-discovered' | 'user' | 'spec';
  /** value type: drives validation, voice/OCR parsing and export formatting (default 'name') */
  type?: FieldType;
  /** allowed values for 'enum' fields; synonyms map spoken/written words to an option */
  options?: string[];
  synonyms?: Record<string, string>;
  /** section heading in long forms */
  group?: string;
  /** for the EMIS bridge: label text to search for on the EMIS page */
  emisLabel?: string;
}

export const BASE_FIELDS: FieldDef[] = [
  {
    key: 'firstName', label: 'الاسم', required: true, order: 1, origin: 'emis-screenshot',
    aliases: ['اسم الطالب', 'اسم الطالبة', 'اسم التلميذ', 'الطالب اسمه', 'الطالبة اسمها', 'اسمه', 'اسمها', 'الاسم الاول', 'الاسم'],
  },
  {
    key: 'fatherName', label: 'اسم الأب', required: true, order: 2, origin: 'emis-screenshot',
    aliases: ['اسم الاب', 'اسم الوالد', 'اسم ابوه', 'اسم ابوها', 'ابوه اسمه', 'ابوها اسمه', 'ابوه', 'ابوها', 'الاب', 'الوالد'],
  },
  {
    key: 'grandfatherName', label: 'اسم الجد', required: true, order: 3, origin: 'emis-screenshot',
    aliases: ['اسم الجد', 'اسم جده', 'اسم جدها', 'جده اسمه', 'جدها اسمه', 'جده', 'جدها', 'الجد'],
  },
  {
    key: 'fatherGrandfatherName', label: 'اسم جد الأب', required: false, order: 4, origin: 'emis-screenshot',
    aliases: ['اسم جد الاب', 'اسم جد ابوه', 'اسم جد ابوها', 'جد الاب', 'جد ابوه', 'جد ابوها', 'جد الوالد', 'الجد الثاني', 'ابو الجد', 'اسم ابو الجد'],
  },
  {
    key: 'surname', label: 'اللقب', required: false, order: 5, origin: 'emis-screenshot',
    aliases: ['اللقب', 'لقبه', 'لقبها', 'لقب الطالب', 'العشيره', 'عشيرته', 'عشيرتها'],
  },
  {
    key: 'motherName', label: 'اسم الأم', required: true, order: 6, origin: 'emis-screenshot',
    aliases: ['اسم الام', 'اسم الوالده', 'اسم امه', 'اسم امها', 'امه اسمها', 'امها اسمها', 'امه', 'امها', 'الام', 'الوالده'],
  },
  {
    key: 'motherFatherName', label: 'اسم والد الأم', required: true, order: 7, origin: 'emis-screenshot',
    aliases: ['اسم والد الام', 'والد الام', 'اسم ابو الام', 'ابو الام', 'اسم ابو امه', 'اسم ابو امها', 'ابو امه', 'ابو امها', 'اب الام'],
  },
  {
    key: 'motherGrandfatherName', label: 'اسم جد الأم', required: false, order: 8, origin: 'emis-screenshot',
    aliases: ['اسم جد الام', 'جد الام', 'اسم جد امه', 'اسم جد امها', 'جد امه', 'جد امها'],
  },
];

/**
 * Which base fields are mandatory in EMIS is NOT visible in the screenshot.
 * The defaults above (name, father, grandfather, mother, mother's father)
 * are a conservative assumption the user can change in Settings; the app
 * says so in the UI.
 */
export const REQUIRED_IS_ASSUMPTION = true;

export function sortFields(fields: FieldDef[]): FieldDef[] {
  return [...fields].sort((a, b) => a.order - b.order);
}

export function mergeSchema(base: FieldDef[], extra: FieldDef[], overrides: Record<string, Partial<FieldDef>>): FieldDef[] {
  const out = base.map((f) => ({ ...f, ...(overrides[f.key] ?? {}) }));
  for (const e of extra) {
    if (!out.some((f) => f.key === e.key)) out.push({ ...e, ...(overrides[e.key] ?? {}) });
  }
  return sortFields(out);
}

export function makeCustomFieldKey(label: string): string {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return `custom_${h.toString(36)}`;
}

/* ------------------------------------------------------------------ */
/* Extended schemas (upgrade). Fields below come from the user's       */
/* requirement list, NOT from a verified EMIS screen: origin 'spec',   */
/* none of them is mandatory by default.                               */
/* ------------------------------------------------------------------ */

const GENDER = { options: ['ذكر', 'أنثى'], synonyms: { ذكر: 'ذكر', ولد: 'ذكر', صبي: 'ذكر', رجل: 'ذكر', م: 'ذكر', male: 'ذكر', انثى: 'أنثى', انثي: 'أنثى', بنت: 'أنثى', بنيه: 'أنثى', امراه: 'أنثى', مؤنث: 'أنثى', ف: 'أنثى', female: 'أنثى' } };
const MARITAL = { options: ['أعزب', 'متزوج', 'مطلق', 'أرمل'], synonyms: { اعزب: 'أعزب', عزباء: 'أعزب', 'غير متزوج': 'أعزب', متزوج: 'متزوج', متزوجه: 'متزوج', مطلق: 'مطلق', مطلقه: 'مطلق', ارمل: 'أرمل', ارمله: 'أرمل' } };

type Spec = [key: string, label: string, type: FieldType, aliases: string[], extra?: Partial<FieldDef>];

function build(list: Spec[], start: number, group?: string): FieldDef[] {
  return list.map(([key, label, type, aliases, extra], i) => ({ key, label, type, aliases: [...aliases, label], required: false, order: start + i, origin: 'spec' as const, group, ...extra }));
}

/** Extra student fields requested by the user (birth date, place, gender, national card). */
export const STUDENT_EXTRA_FIELDS: FieldDef[] = build([
  ['birthDate', 'تاريخ الميلاد', 'date', ['تاريخ الولاده', 'تاريخ ميلاده', 'تاريخ ميلادها', 'مواليد', 'تولد', 'المواليد']],
  ['birthPlace', 'محل الولادة', 'text', ['مكان الولاده', 'محل الولاده', 'مكان الميلاد', 'محل الميلاد', 'مسقط الراس']],
  ['gender', 'الجنس', 'enum', ['جنسه', 'جنسها', 'نوع الجنس'], GENDER],
  ['nationalId', 'رقم البطاقة الوطنية', 'id', ['رقم البطاقه الوطنيه', 'رقم البطاقه الموحده', 'البطاقه الوطنيه', 'رقم الهويه', 'رقم البطاقه']],
], 9);

export const STUDENT_FIELDS: FieldDef[] = [...BASE_FIELDS, ...STUDENT_EXTRA_FIELDS];

const NAME_ALIAS_STAFF: Record<string, string[]> = {
  firstName: ['اسم الموظف', 'اسم الموظفه', 'اسم المدرس', 'اسم المدرسه', 'اسم المعلم', 'اسم المعلمه', 'الاسم الاول', 'الاسم', 'اسمه', 'اسمها'],
};

/** Teaching staff / employees form (~36 fields, all optional by default). */
export const STAFF_FIELDS: FieldDef[] = [
  ...BASE_FIELDS.map((f) => ({ ...f, required: false, origin: 'spec' as const, group: 'الاسم', aliases: NAME_ALIAS_STAFF[f.key] ?? f.aliases })),
  ...build([
    ['birthDate', 'تاريخ الميلاد', 'date', ['تاريخ الولاده', 'مواليد', 'تولد', 'المواليد']],
    ['birthPlace', 'محل الولادة', 'text', ['مكان الولاده', 'محل الولاده', 'مكان الميلاد']],
    ['idType', 'نوع الهوية', 'text', ['نوع الوثيقه', 'نوع المستمسك']],
    ['nationalId', 'رقم البطاقة الموحدة', 'id', ['رقم البطاقه الموحده', 'رقم البطاقه الوطنيه', 'رقم الهويه', 'رقم البطاقه']],
    ['issuingCountry', 'دولة الإصدار', 'text', ['دوله الاصدار', 'بلد الاصدار', 'جهه الاصدار']],
    ['employeeNumber', 'الرقم الوظيفي', 'id', ['الرقم الوظيفي', 'رقم الموظف', 'الرقم الوظيفي للموظف']],
    ['familyNumber', 'الرقم العائلي', 'code', ['الرقم العائلي', 'رقم العائله']],
    ['gender', 'الجنس', 'enum', ['جنسه', 'جنسها'], GENDER],
    ['nationality', 'الجنسية', 'text', ['جنسيته', 'جنسيتها']],
    ['religion', 'الديانة', 'text', ['ديانته', 'ديانتها', 'الدين']],
    ['maritalStatus', 'الحالة الزوجية', 'enum', ['الحاله الاجتماعيه', 'الحاله الزوجيه'], MARITAL],
  ], 20, 'البيانات الشخصية'),
  ...build([
    ['employmentType', 'نوع التوظيف', 'text', ['نوع التعيين', 'صيغه التعيين']],
    ['employeeType', 'نوع الموظف', 'text', ['صنف الموظف', 'فئه الموظف']],
    ['jobStatus', 'الحالة الوظيفية', 'text', ['حالته الوظيفيه', 'حالتها الوظيفيه', 'وضعه الوظيفي']],
    ['jobTitle', 'العنوان الوظيفي', 'text', ['عنوانه الوظيفي', 'عنوانها الوظيفي', 'الدرجه الوظيفيه']],
    ['workAddress', 'عنوان الوظيفة', 'text', ['عنوان العمل', 'مكان العمل', 'مقر العمل']],
    ['currentPosition', 'المنصب الحالي', 'text', ['المنصب', 'منصبه', 'منصبها']],
    ['firstAppointmentDate', 'تاريخ أول تعيين', 'date', ['تاريخ اول تعيين', 'تاريخ التعيين', 'تاريخ المباشره']],
  ], 40, 'الوظيفة'),
  ...build([
    ['lastEducation', 'آخر تحصيل دراسي', 'text', ['اخر تحصيل دراسي', 'التحصيل الدراسي', 'الشهاده', 'المؤهل']],
    ['graduationYear', 'سنة التخرج', 'year', ['سنه التخرج', 'تخرج سنه', 'عام التخرج']],
    ['specialty', 'التخصص', 'text', ['الاختصاص', 'اختصاصه', 'اختصاصها', 'تخصصه', 'تخصصها']],
    ['college', 'الكلية / المعهد', 'text', ['الكليه', 'المعهد', 'كليه', 'الجامعه']],
  ], 50, 'التحصيل الدراسي'),
  ...build([
    ['governorate', 'المحافظة', 'text', ['المحافظه', 'محافظه']],
    ['district', 'القضاء', 'text', ['قضاء']],
    ['subdistrict', 'الناحية', 'text', ['الناحيه', 'ناحيه']],
    ['area', 'المنطقة / العنوان', 'text', ['المنطقه', 'العنوان', 'السكن', 'محل السكن', 'الحي', 'المحله']],
    ['phone', 'رقم الهاتف', 'phone', ['رقم الموبايل', 'الموبايل', 'الهاتف', 'رقم التلفون', 'التلفون', 'الجوال']],
    ['email', 'البريد الإلكتروني', 'email', ['البريد الالكتروني', 'الايميل', 'الاميل', 'ايميل', 'البريد']],
  ], 60, 'معلومات الاتصال'),
];

export function baseFieldsFor(kind: RecordKind): FieldDef[] {
  return kind === 'staff' ? STAFF_FIELDS : STUDENT_FIELDS;
}

export const KIND_LABEL: Record<RecordKind, { one: string; many: string }> = {
  student: { one: 'طالب', many: 'الطلاب' },
  staff: { one: 'موظف', many: 'الكادر والموظفين' },
};
