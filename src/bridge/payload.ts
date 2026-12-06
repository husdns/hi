import type { FieldDef } from '../core/schema';
import type { Student } from '../core/types';
import bridgeSource from './emis-bridge.js?raw';

export interface PayloadField { key: string; label: string; emisLabel?: string; value: string }
export interface BridgePayload { v: 1; students: { ref: string; fields: PayloadField[] }[] }

function b64url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): string {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)));
}

/** Fields in EMIS order, only non-empty values. */
export function orderedFields(s: Student, schema: FieldDef[]): PayloadField[] {
  return [...schema]
    .sort((a, b) => a.order - b.order)
    .map((f) => ({ key: f.key, label: f.label, emisLabel: f.emisLabel, value: s.fields[f.key]?.value?.trim() ?? '' }))
    .filter((f) => f.value);
}

export function encodePayload(students: Student[], schema: FieldDef[] | ((s: Student) => FieldDef[])): string {
  const sch = typeof schema === 'function' ? schema : () => schema;
  const p: BridgePayload = { v: 1, students: students.map((s) => ({ ref: s.id.slice(0, 8), fields: orderedFields(s, sch(s)) })) };
  return 'EMIS1:' + b64url(JSON.stringify(p));
}

export function decodePayload(text: string): BridgePayload | null {
  const m = text.match(/EMIS1:([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const p = JSON.parse(unb64url(m[1]));
    return p?.v === 1 ? p : null;
  } catch {
    return null;
  }
}

export interface DiscoveredField { order: number; label: string; tag: string; required: boolean; options?: string[] }

export function decodeDiscovered(text: string): DiscoveredField[] | null {
  const m = text.match(/EMISFIELDS:([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const p = JSON.parse(unb64url(m[1]));
    return p?.v === 1 && Array.isArray(p.fields) ? p.fields : null;
  } catch {
    return null;
  }
}

/** Strips block comments and collapses whitespace so it fits a bookmark URL. */
export function minifyBridge(src: string = bridgeSource): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export function bookmarkletUrl(): string {
  return 'javascript:' + encodeURIComponent(minifyBridge());
}

export function userScript(emisUrl: string): string {
  let match = '*://*/*';
  try { if (emisUrl) match = new URL(emisUrl).origin + '/*'; } catch { /* keep wildcard */ }
  return `// ==UserScript==
// @name         EMIS Epic Assistant Bridge
// @namespace    emis-epic-voice-assistant
// @version      1.0.0
// @description  يضيف زر «مساعد EMIS» لتعبئة حقول إضافة الطالب من رمز المساعد. لا يضغط الحفظ أبداً.
// @match        ${match}
// @grant        none
// ==/UserScript==
(function(){
  var b=document.createElement('button');
  b.textContent='مساعد EMIS';
  b.style.cssText='position:fixed;bottom:16px;left:16px;z-index:2147483646;min-height:44px;padding:0 16px;border-radius:22px;border:0;background:#d4af5a;color:#13183a;font:600 14px system-ui;box-shadow:0 6px 18px #0006';
  b.onclick=function(){ run(); };
  document.body.appendChild(b);
  function run(){
${minifyBridge()}
  }
})();
`;
}

export { bridgeSource };
