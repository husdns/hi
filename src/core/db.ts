/**
 * Local-only persistence (IndexedDB). Nothing here talks to a server.
 * When the optional PIN lock is on, every student record is stored encrypted.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { createLock, decryptJson, encryptJson, unlock, type EncBlob, type LockMeta } from './crypto';
import { DEFAULT_SETTINGS, type LogEntry, type Settings, type Student } from './types';

interface Row { id: string; plain?: Student; enc?: EncBlob; createdAt: number }

interface EmisDB extends DBSchema {
  students: { key: string; value: Row; indexes: { createdAt: number } };
  logs: { key: number; value: LogEntry; indexes: { at: number } };
  kv: { key: string; value: unknown };
}

const DB_NAME = 'emis-epic-assistant';
let dbp: Promise<IDBPDatabase<EmisDB>> | null = null;
let sessionKey: CryptoKey | null = null;

export function getDB() {
  if (!dbp) {
    dbp = openDB<EmisDB>(DB_NAME, 1, {
      upgrade(db) {
        const s = db.createObjectStore('students', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
        const l = db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
        l.createIndex('at', 'at');
        db.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

/* ---------------- settings ---------------- */

export async function loadSettings(): Promise<Settings> {
  const db = await getDB();
  const s = (await db.get('kv', 'settings')) as Partial<Settings> | undefined;
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  // settings saved before the OCR upgrade: raise the old 65 % image threshold (handwriting made it too optimistic)
  if (s && !('staffExtraFields' in s)) merged.ocrMinConfidence = Math.max(merged.ocrMinConfidence, DEFAULT_SETTINGS.ocrMinConfidence);
  return merged;
}

export async function saveSettings(s: Settings) {
  const db = await getDB();
  await db.put('kv', s, 'settings');
}

/* ---------------- generic local values (templates, export profiles) ---------------- */

export async function getKv<T>(key: string): Promise<T | undefined> {
  const db = await getDB();
  return (await db.get('kv', key)) as T | undefined;
}

export async function putKv(key: string, value: unknown) {
  const db = await getDB();
  await db.put('kv', value, key);
}

export async function delKv(key: string) {
  const db = await getDB();
  await db.delete('kv', key);
}

/* ---------------- lock ---------------- */

export async function getLockMeta(): Promise<LockMeta | undefined> {
  const db = await getDB();
  return (await db.get('kv', 'lock')) as LockMeta | undefined;
}

export const isUnlocked = () => sessionKey !== null;
export const lockSession = () => { sessionKey = null; };

export async function tryUnlock(pin: string): Promise<boolean> {
  const meta = await getLockMeta();
  if (!meta) return true;
  const key = await unlock(pin, meta);
  if (key) sessionKey = key;
  return !!key;
}

/** Turns the lock on and re-encrypts every stored student. */
export async function enableLock(pin: string) {
  const students = await listStudents();
  const { meta, key } = await createLock(pin);
  sessionKey = key;
  const rows = await Promise.all(students.map(toRow));
  const db = await getDB();
  const tx = db.transaction(['students', 'kv'], 'readwrite');
  await Promise.all([...rows.map((r) => tx.objectStore('students').put(r)), tx.objectStore('kv').put(meta, 'lock')]);
  await tx.done;
}

export async function disableLock() {
  const students = await listStudents();
  sessionKey = null;
  const db = await getDB();
  const tx = db.transaction(['students', 'kv'], 'readwrite');
  await Promise.all([tx.objectStore('kv').delete('lock'), ...students.map((s) => tx.objectStore('students').put({ id: s.id, plain: s, createdAt: s.createdAt }))]);
  await tx.done;
}

/* ---------------- students ---------------- */

async function toRow(s: Student): Promise<Row> {
  if (sessionKey) return { id: s.id, enc: await encryptJson(sessionKey, s), createdAt: s.createdAt };
  return { id: s.id, plain: s, createdAt: s.createdAt };
}

async function fromRow(r: Row): Promise<Student | null> {
  if (r.plain) return r.plain;
  if (r.enc && sessionKey) return decryptJson<Student>(sessionKey, r.enc);
  return null;
}

async function assertWritable() {
  if ((await getLockMeta()) && !sessionKey) throw new Error('LOCKED');
}

export async function listStudents(): Promise<Student[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('students', 'createdAt');
  const out: Student[] = [];
  for (const r of rows) {
    const s = await fromRow(r);
    if (s) out.push(s);
  }
  return out;
}

export async function getStudent(id: string): Promise<Student | null> {
  const db = await getDB();
  const r = await db.get('students', id);
  return r ? fromRow(r) : null;
}

export async function putStudent(s: Student) {
  await assertWritable();
  const db = await getDB();
  await db.put('students', await toRow(s));
}

export async function putStudents(list: Student[]) {
  await assertWritable();
  const db = await getDB();
  const rows = await Promise.all(list.map(toRow));
  const tx = db.transaction('students', 'readwrite');
  await Promise.all(rows.map((r) => tx.store.put(r)));
  await tx.done;
}

export async function deleteStudent(id: string) {
  const db = await getDB();
  await db.delete('students', id);
}

/* ---------------- logs ---------------- */

export async function addLog(e: Omit<LogEntry, 'at'>) {
  const db = await getDB();
  await db.add('logs', { ...e, at: Date.now() });
}

export async function listLogs(limit = 300): Promise<LogEntry[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('logs', 'at');
  return all.reverse().slice(0, limit);
}

export async function clearLogs() {
  const db = await getDB();
  await db.clear('logs');
}

/* ---------------- wipe ---------------- */

/** Deletes every student, log, setting, lock and cached OCR asset on this device. */
export async function wipeAll() {
  const db = await getDB();
  db.close();
  dbp = null;
  sessionKey = null;
  await new Promise<void>((res) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = r.onerror = r.onblocked = () => res();
  });
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* ignore */ }
  if ('caches' in globalThis) {
    for (const k of await caches.keys()) if (k.includes('ocr')) await caches.delete(k);
  }
}
