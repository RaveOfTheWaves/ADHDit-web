import { defaultRandom, type RandomSource } from './random';

export const MIN_LESSON = 1;
export const MAX_LESSON = 40;
export const PASS_THRESHOLD_PERCENT = 90;

export const KOCH_SEQUENCE: readonly string[] = [
  'K', 'M', // Lesson 1
  'U',      // Lesson 2
  'R',      // Lesson 3
  'E',      // Lesson 4
  'S',      // Lesson 5
  'N',      // Lesson 6
  'A',      // Lesson 7
  'P',      // Lesson 8
  'T',      // Lesson 9
  'L',      // Lesson 10
  'W',      // Lesson 11
  'I',      // Lesson 12
  '.',      // Lesson 13
  'J',      // Lesson 14
  'Z',      // Lesson 15
  '=',      // Lesson 16 (Prosign BT)
  'F',      // Lesson 17
  'O',      // Lesson 18
  'Y',      // Lesson 19
  ',',      // Lesson 20
  'V',      // Lesson 21
  'G',      // Lesson 22
  '5',      // Lesson 23
  '/',      // Lesson 24
  'Q',      // Lesson 25
  '9',      // Lesson 26
  '2',      // Lesson 27
  'H',      // Lesson 28
  '3',      // Lesson 29
  '8',      // Lesson 30
  'B',      // Lesson 31
  '?',      // Lesson 32
  '4',      // Lesson 33
  '7',      // Lesson 34
  'C',      // Lesson 35
  '1',      // Lesson 36
  'D',      // Lesson 37
  '6',      // Lesson 38
  '0',      // Lesson 39
  'X',      // Lesson 40
] as const;

export const MORSE_TABLE: Readonly<Record<string, string>> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '.': '.-.-.-',
  ',': '--..--',
  '?': '..--..',
  '/': '-..-.',
  '=': '-...-',
  '-': '-....-',
};

export const QWERTY_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
  ['.', ',', '?', '/', '='],
];

export interface TimingSpec {
  ditMs: number;
  dahMs: number;
  intraCharSpaceMs: number;
  interCharSpaceMs: number;
  interWordSpaceMs: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function charactersForLesson(lesson: number): string[] {
  const clamped = clamp(Math.trunc(lesson), MIN_LESSON, MAX_LESSON);
  return KOCH_SEQUENCE.slice(0, clamped + 1);
}

export function newlyIntroducedChars(lesson: number): string[] {
  const clamped = clamp(Math.trunc(lesson), MIN_LESSON, MAX_LESSON);
  if (clamped === 1) {
    return ['K', 'M'];
  }
  return [KOCH_SEQUENCE[clamped]];
}

export function morseCodeFor(ch: string): string {
  if (!ch) return '';
  return MORSE_TABLE[ch.toUpperCase()] ?? '';
}

export function displayMorsePattern(ch: string): string {
  return morseCodeFor(ch).replaceAll('.', '·').replaceAll('-', '−');
}

export function charLabel(ch: string): string {
  switch (ch) {
    case '=':
      return '= (BT)';
    case '/':
      return '/ (DN)';
    case '.':
      return '. (Dot)';
    case ',':
      return ', (Comma)';
    case '?':
      return '? (IMI)';
    case '-':
      return '- (Dash)';
    default:
      return ch;
  }
}

/**
 * Exact PARIS / ARRL Farnsworth timing calculation matching LcwoCurriculum.kt.
 */
export function calculateTiming(
  charWpm: number,
  effWpm: number,
  extraWordSpacing = 0,
): TimingSpec {
  const cWpmClamped = clamp(Math.trunc(charWpm), 5, 60);
  const cWpm = cWpmClamped;
  const eWpm = clamp(Math.trunc(effWpm), 5, cWpmClamped);
  const ews = clamp(Math.trunc(extraWordSpacing), 0, 3);

  const ditMs = 1200.0 / cWpm;
  const dahMs = 3.0 * ditMs;
  const intraCharSpaceMs = ditMs;

  let interCharSpaceMs: number;
  let baseInterWordMs: number;

  if (eWpm >= cWpm) {
    interCharSpaceMs = 3.0 * ditMs;
    baseInterWordMs = 7.0 * ditMs;
  } else {
    // ARRL Farnsworth: PARIS has 31 active/intra units and 19 spacing units (4*3 + 7)
    const totalParisMs = 60000.0 / eWpm;
    const spacingBudgetMs = Math.max(19.0 * ditMs, totalParisMs - 31.0 * ditMs);
    const farnsworthUnitMs = spacingBudgetMs / 19.0;
    interCharSpaceMs = 3.0 * farnsworthUnitMs;
    baseInterWordMs = 7.0 * farnsworthUnitMs;
  }

  const interWordSpaceMs = baseInterWordMs * (1.0 + 0.5 * ews);

  return {
    ditMs,
    dahMs,
    intraCharSpaceMs,
    interCharSpaceMs,
    interWordSpaceMs,
  };
}

export function estimateCharDurationMs(ch: string, timing: TimingSpec): number {
  const code = morseCodeFor(ch);
  if (!code) return timing.interWordSpaceMs;
  let total = 0;
  for (let idx = 0; idx < code.length; idx++) {
    total += code[idx] === '-' ? timing.dahMs : timing.ditMs;
    if (idx < code.length - 1) {
      total += timing.intraCharSpaceMs;
    }
  }
  return total;
}

export function estimateTotalSeconds(
  groups: readonly string[],
  charWpm: number,
  effWpm: number,
  extraWordSpacing = 0,
): number {
  const timing = calculateTiming(charWpm, effWpm, extraWordSpacing);
  let totalMs = 0;
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    for (let cIdx = 0; cIdx < group.length; cIdx++) {
      totalMs += estimateCharDurationMs(group[cIdx], timing);
      if (cIdx < group.length - 1) {
        totalMs += timing.interCharSpaceMs;
      }
    }
    if (gIdx < groups.length - 1) {
      totalMs += timing.interWordSpaceMs;
    }
  }
  return Math.max(1, Math.round(totalMs / 1000.0));
}

export function generateDrillGroups(
  lesson: number,
  charWpm: number,
  effWpm: number,
  durationSec: number,
  groupLength: number,
  extraWordSpacing = 0,
  random: RandomSource = defaultRandom,
): string[] {
  const chars = charactersForLesson(lesson);
  const newest = chars[chars.length - 1];
  const timing = calculateTiming(charWpm, effWpm, extraWordSpacing);
  const targetMs = clamp(durationSec, 15, 300) * 1000.0;

  const groups: string[] = [];
  let elapsedMs = 0;
  let currentLen = 0;

  while (elapsedMs < targetMs || groups.length < 3) {
    const len = groupLength === 0 ? random.nextIntRange(2, 6) : clamp(groupLength, 1, 5);
    let group = '';
    let groupMs = 0;
    for (let i = 0; i < len; i++) {
      const pick =
        lesson >= 2 && chars.length > 3 && random.nextFloat() < 0.18
          ? newest
          : chars[random.nextInt(chars.length)];
      group += pick;
      groupMs += estimateCharDurationMs(pick, timing);
      if (i < len - 1) {
        groupMs += timing.interCharSpaceMs;
      }
    }
    groups.push(group);
    elapsedMs += groupMs + timing.interWordSpaceMs;
    currentLen += group.length + 1;
    if (currentLen >= 900) break;
  }

  return groups;
}
