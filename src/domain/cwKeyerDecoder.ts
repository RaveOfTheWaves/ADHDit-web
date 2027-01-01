import { charactersForLesson, clamp, MORSE_TABLE } from './lcwoCurriculum';
import type { KeyerPromptDeck } from './models';

export interface KeyerTimingFeedback {
  element: '.' | '-';
  durationMs: number;
  idealMs: number;
  verdict: string;
}

const REVERSE_MORSE_TABLE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(MORSE_TABLE).map(([ch, code]) => [code, ch]),
);

export function ditMsForWpm(charWpm: number): number {
  const safeWpm = clamp(Math.trunc(charWpm), 5, 45);
  return Math.max(28, Math.trunc(1200 / safeWpm));
}

export function decodeSymbols(symbols: string): string | null {
  return REVERSE_MORSE_TABLE[symbols] ?? null;
}

export function formatTape(symbols: string): string {
  return symbols.replaceAll('.', '·').replaceAll('-', '−');
}

export function classifyStraightKeyPress(
  pressMs: number,
  charWpm: number,
): KeyerTimingFeedback {
  const ditMs = ditMsForWpm(charWpm);
  const dahMs = ditMs * 3;
  const thresholdMs = Math.trunc(ditMs * 2.0);
  const isDah = pressMs >= thresholdMs;
  const element: '.' | '-' = isDah ? '-' : '.';
  const idealMs = isDah ? dahMs : ditMs;
  const deltaRatio = Math.abs(pressMs - idealMs) / Math.max(1, idealMs);

  let verdict: string;
  if (deltaRatio <= 0.3) {
    verdict = `Crisp ${isDah ? 'dah' : 'dit'}`;
  } else if (pressMs > idealMs) {
    verdict = 'Slightly long';
  } else {
    verdict = 'Slightly short';
  }

  return {
    element,
    durationMs: pressMs,
    idealMs,
    verdict,
  };
}

export function promptsForDeck(deck: KeyerPromptDeck, lessonNumber: number): string[] {
  switch (deck) {
    case 'KOCH': {
      const chars = charactersForLesson(lessonNumber);
      const newest = chars[chars.length - 1];
      return [
        newest,
        chars.slice(-Math.min(3, chars.length)).join(''),
        `${newest}${chars[0]}${newest}`,
        [...chars].reverse().slice(0, Math.min(4, chars.length)).join(''),
      ];
    }
    case 'POTA':
      return ['CQ POTA', '5NN US-1234', 'TU 73', 'QRL?', 'DE K1MRE'];
    case 'CONTEST':
      return ['CQ TEST', '5NN CT', '5NN 04', 'TU', 'AGN?', 'NR TT4'];
    case 'FREE_KEY':
      return [];
  }
}
