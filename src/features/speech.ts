/**
 * Thin wrapper over the Web Speech API (SpeechRecognition).
 *
 * Privacy: in Chrome on Android, recognition is performed by Google's speech
 * service, i.e. the audio leaves the phone. The UI only starts this engine
 * after the user explicitly accepts that (Settings.webSpeechConsent). This app
 * itself never records, stores or uploads audio.
 */
import type { Segment } from '../core/parser';

/* minimal typings – the API is not in lib.dom for every TS version */
interface SRAlternative { transcript: string; confidence: number }
interface SRResult { isFinal: boolean; length: number; [i: number]: SRAlternative }
interface SREvent { resultIndex: number; results: { length: number; [i: number]: SRResult } }
interface SRErrorEvent { error: string }
interface SR {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
type SRCtor = new () => SR;

export function speechSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export type ListenState = 'idle' | 'listening' | 'paused' | 'error';

export interface ListenerEvents {
  onFinal: (seg: Segment) => void;
  onInterim: (text: string) => void;
  onState: (s: ListenState, error?: string) => void;
}

export const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'رُفض إذن الميكروفون. اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح.',
  'service-not-allowed': 'خدمة التعرّف الصوتي غير متاحة في هذا المتصفح.',
  network: 'التعرّف الصوتي في Chrome يحتاج اتصالاً بالإنترنت. استخدم الكتابة بدلاً من ذلك.',
  'audio-capture': 'لم يُعثر على ميكروفون.',
  'language-not-supported': 'اللغة العربية غير مدعومة في محرك الصوت هذا.',
};

export class SpeechListener {
  private rec: SR | null = null;
  private want = false;
  private lang: string;
  private ev: ListenerEvents;
  private restarts = 0;

  constructor(lang: string, ev: ListenerEvents) {
    this.lang = lang;
    this.ev = ev;
  }

  setEvents(ev: ListenerEvents) {
    this.ev = ev;
  }

  start() {
    const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { this.ev.onState('error', 'unsupported'); return; }
    this.want = true;
    this.restarts = 0;
    this.spawn(Ctor);
  }

  private spawn(Ctor: SRCtor) {
    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => this.ev.onState('listening');
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const alt = r[0];
        if (!alt) continue;
        if (r.isFinal) { this.restarts = 0; this.ev.onFinal({ text: alt.transcript.trim(), confidence: alt.confidence }); }
        else interim += alt.transcript;
      }
      this.ev.onInterim(interim);
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // silence: keep going
      this.want = false;
      this.ev.onState('error', e.error);
    };
    rec.onend = () => {
      this.ev.onInterim('');
      // Android ends sessions after short silences: transparently continue while the user wants to listen
      if (this.want && this.restarts < 30) { this.restarts++; try { this.spawn(Ctor); return; } catch { /* fallthrough */ } }
      if (this.want) { this.want = false; this.ev.onState('paused'); }
    };
    this.rec = rec;
    rec.start();
  }

  /** pause keeps everything already heard; start() continues */
  pause() {
    this.want = false;
    this.rec?.stop();
    this.ev.onState('paused');
  }

  abort() {
    this.want = false;
    this.rec?.abort();
    this.rec = null;
  }
}

/** One-shot capture used for re-speaking a single field. */
export function listenOnce(lang: string, timeoutMs = 8000): Promise<Segment | null> {
  return new Promise((resolve, reject) => {
    const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return reject(new Error('unsupported'));
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; rec.abort(); resolve(null); } }, timeoutMs);
    rec.onresult = (e) => {
      const alt = e.results[0]?.[0];
      done = true; clearTimeout(t);
      resolve(alt ? { text: alt.transcript.trim(), confidence: alt.confidence } : null);
    };
    rec.onerror = (e) => { if (!done) { done = true; clearTimeout(t); e.error === 'no-speech' ? resolve(null) : reject(new Error(e.error)); } };
    rec.onend = () => { if (!done) { done = true; clearTimeout(t); resolve(null); } };
    rec.start();
  });
}
