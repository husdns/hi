import type { FieldDef, FieldKey } from './schema';

export type FieldSource = 'voice' | 'ocr' | 'manual' | 'excel';

export interface FieldValue {
  value: string;
  source: FieldSource;
  /** 0..1 when the recogniser/OCR reported one */
  confidence?: number;
  /** recogniser was unsure: user must confirm before the student can be marked reviewed */
  needsConfirm?: boolean;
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
  ocrMinConfidence: 0.65,
  guidedVoice: false,
  extraFields: [],
  fieldOverrides: {},
  emisUrl: '',
  autoLockMinutes: 5,
  onboarded: false,
};

export type LogAction =
  | 'student.create' | 'student.update' | 'student.delete' | 'student.review' | 'student.entered'
  | 'voice.parse' | 'ocr.run' | 'excel.import' | 'excel.export' | 'emis.copy' | 'emis.bridge'
  | 'data.wipe' | 'lock.enable' | 'lock.disable' | 'settings.update' | 'error';

/** Log entries never contain student names – only ids, counts and codes. */
export interface LogEntry {
  id?: number;
  at: number;
  action: LogAction;
  studentId?: string;
  count?: number;
  detail?: string;
}
