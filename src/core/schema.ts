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
  origin: 'emis-screenshot' | 'emis-discovered' | 'user';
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
