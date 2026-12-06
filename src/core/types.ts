import type { FieldDef, FieldKey, RecordKind } from './schema';
import type { DateFormat } from './fieldTypes';

export type FieldSource = 'voice' | 'ocr' | 'manual' | 'excel';

export interface FieldValue {
  value: string;
  source: FieldSource;
  /** 0..1 when the recogniser/OCR reported one */
  confidence?: number;
  /** recogniser was unsure: user must confirm before the student can be marked reviewed */
  needsConfirm?: boolean;
  /** which engine produced the value (tesseract, vision, webspeech …) */
  engine?: string;
  /** small JPEG data URL of the image region the value was read from (evidence for review) */
  crop?: string;
  /** text exactly as the engine returned it, before normalisation */
  raw?: string;
  /** the other engine's different reading, shown during review */
  alt?: string;
  /** two independent engines returned the same value */
  agreed?: boolean;
  /** the value failed type validation and was kept only as raw text */
  invalid?: string;
  /** the user explicitly accepted this machine-read value */
  acceptedByUser?: boolean;
}

export type ReviewStatus = 'draft' | 'reviewed';
/**
 * not_ready  – missing mandatory fields or not reviewed
 * ready      – reviewed, complete: can be sent to EMIS
 * sent       – filling into EMIS started (bridge / sequential copy)
 * entered    – the user confirmed they pressed Save inside EMIS
 */
export type EntryStatus = 'not_ready' | 'ready' | 'sent' | 'entered';

export interface Student {
  id: string;
  /** missing on records created before the upgrade = 'student' */
  kind?: RecordKind;
  fields: Record<FieldKey, FieldValue>;
  reviewStatus: ReviewStatus;
  entryStatus: EntryStatus;
  createdAt: number;
  updatedAt: number;
  origin: FieldSource;
}

export type Theme = 'system' | 'light' | 'dark';
export type SpeechEngine = 'webspeech' | 'manual';

export interface Settings {
  theme: Theme;
  speechEngine: SpeechEngine;
  /** user accepted that Web Speech on Chrome/Android sends audio to Google's speech service */
  webSpeechConsent: boolean;
  speechLang: string;
  minConfidence: number;
  ocrMinConfidence: number;
  guidedVoice: boolean;
  extraFields: FieldDef[];
  fieldOverrides: Record<string, Partial<FieldDef>>;
  staffExtraFields: FieldDef[];
  staffFieldOverrides: Record<string, Partial<FieldDef>>;
  /** delete evidence crops from a record once it is marked reviewed */
  dropCropsOnReview: boolean;
  /** optional vision OCR through the user's own Cloudflare Worker (off by default) */
  visionWorkerUrl: string;
  /** shared access code checked by that Worker (not an API key: the Anthropic key stays in the Worker) */
  visionAccessCode: string;
  /** dateFormat used by the default export */
  exportDateFormat: DateFormat;
  emisUrl: string;
  autoLockMinutes: number;
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  speechEngine: 'webspeech',
  webSpeechConsent: false,
  speechLang: 'ar-IQ',
  minConfidence: 0.6,
  // Tesseract's confidence is over-optimistic on handwriting: only ≥ 85 % counts as a good reading
  ocrMinConfidence: 0.85,
  guidedVoice: false,
  extraFields: [],
  fieldOverrides: {},
  staffExtraFields: [],
  staffFieldOverrides: {},
  dropCropsOnReview: true,
  visionWorkerUrl: '',
  visionAccessCode: '',
  exportDateFormat: 'yyyy-mm-dd',
  emisUrl: '',
  autoLockMinutes: 5,
  onboarded: false,
};

export type LogAction =
  | 'student.create' | 'student.update' | 'student.delete' | 'student.review' | 'student.entered'
  | 'voice.parse' | 'ocr.run' | 'excel.import' | 'excel.export' | 'emis.copy' | 'emis.bridge'
  | 'vision.ocr' | 'export.profile' | 'data.wipe' | 'lock.enable' | 'lock.disable' | 'settings.update' | 'error';

/** Log entries never contain student names – only ids, counts and codes. */
export interface LogEntry {
  id?: number;
  at: number;
  action: LogAction;
  studentId?: string;
  count?: number;
  detail?: string;
}
