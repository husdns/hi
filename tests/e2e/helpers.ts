import type { Page } from '@playwright/test';

// Invented sample names only — never real student data.
export const SAMPLE = {
  firstName: 'أحمد', fatherName: 'علي', grandfatherName: 'حسن', fatherGrandfatherName: 'كريم',
  surname: 'الموسوي', motherName: 'زهراء', motherFatherName: 'محمد', motherGrandfatherName: 'جاسم',
};
export const LABELS: Record<keyof typeof SAMPLE, string> = {
  firstName: 'الاسم', fatherName: 'اسم الأب', grandfatherName: 'اسم الجد', fatherGrandfatherName: 'اسم جد الأب',
  surname: 'اللقب', motherName: 'اسم الأم', motherFatherName: 'اسم والد الأم', motherGrandfatherName: 'اسم جد الأم',
};

export async function fillManual(page: Page, values: Partial<Record<keyof typeof SAMPLE, string>>) {
  for (const [k, v] of Object.entries(values)) await page.locator(`#f-${k}`).fill(v!);
}

/** Fake Web Speech API: a continuous recogniser that receives utterances pushed by say(). */
export async function installFakeSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__speechQueue = [] as { text: string; confidence: number }[][];
    class FakeRec {
      lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null; onstart: (() => void) | null = null;
      private live = false;
      private results: unknown[] = [];
      start() {
        w.__lastLang = this.lang;
        this.live = true;
        w.__active = this;
        setTimeout(() => { this.onstart?.(); this.drain(); }, 20);
      }
      drain() {
        const q = w.__speechQueue as { text: string; confidence: number }[][];
        if (!this.live || !q.length) return;
        const batch = q.shift()!;
        let delay = 0;
        for (const b of batch) {
          delay += 40;
          setTimeout(() => {
            if (!this.live) return;
            this.results.push(Object.assign([{ transcript: b.text, confidence: b.confidence }], { isFinal: true }));
            this.onresult?.({ resultIndex: this.results.length - 1, results: this.results });
            if (!this.continuous) { this.live = false; this.onend?.(); }
          }, delay);
        }
        setTimeout(() => this.drain(), delay + 40);
      }
      stop() { this.live = false; setTimeout(() => this.onend?.(), 10); }
      abort() { this.live = false; }
    }
    w.SpeechRecognition = FakeRec;
    w.webkitSpeechRecognition = FakeRec;
  });
}

export async function say(page: Page, ...utterances: { text: string; confidence?: number }[]) {
  await page.evaluate((u) => {
    const w = window as unknown as Record<string, unknown>;
    (w.__speechQueue as unknown[]).push(u.map((x) => ({ confidence: 0.9, ...x })));
    (w.__active as { drain: () => void } | undefined)?.drain();
  }, utterances);
  await page.waitForTimeout(150 + 60 * utterances.length);
}
