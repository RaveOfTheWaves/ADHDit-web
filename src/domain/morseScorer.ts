import { clamp, MORSE_TABLE, PASS_THRESHOLD_PERCENT } from './lcwoCurriculum';

export type DiffKind = 'MATCH' | 'SUBSTITUTION' | 'MISSING' | 'EXTRA';

export interface DiffToken {
  expected: string | null;
  actual: string | null;
  kind: DiffKind;
}

export interface CharStat {
  char: string;
  total: number;
  errors: number;
  accuracyPercent: number;
}

export interface DrillScore {
  accuracyPercent: number;
  passedLesson: boolean;
  totalChars: number;
  correctChars: number;
  errorCount: number;
  diffTokens: DiffToken[];
  charStats: CharStat[];
  weakChars: string[];
  confusionPairs: [string, string][];
}

export function normalizeMorseText(text: string): string {
  const upper = text.toUpperCase();
  let out = '';
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    if (ch in MORSE_TABLE) {
      out += ch;
    }
  }
  return out;
}

/**
 * The part of a continuous drill to grade. playedChars counts Morse characters only, so the
 * spaces inside bursts such as "5NN CT" have to go before slicing. Grades at least one.
 */
export function gradedPortion(
  groups: readonly string[],
  playedChars: number,
  audioFinished: boolean,
): string {
  const sent = normalizeMorseText(groups.join(''));
  return audioFinished ? sent : sent.slice(0, Math.max(1, playedChars));
}

function makeCharStat(char: string, total: number, errors: number): CharStat {
  const accuracyPercent =
    total <= 0 ? 100 : Math.round(((total - errors) / total) * 100.0);
  return { char, total, errors, accuracyPercent };
}

/**
 * Optimal Levenshtein-aligned Morse copy grader matching MorseScorer.kt.
 */
export function scoreMorseCopy(sentRaw: string, copiedRaw: string): DrillScore {
  const sent = normalizeMorseText(sentRaw);
  const copied = normalizeMorseText(copiedRaw);
  const n = sent.length;
  const m = copied.length;

  if (n === 0) {
    return {
      accuracyPercent: 0,
      passedLesson: false,
      totalChars: 0,
      correctChars: 0,
      errorCount: 0,
      diffTokens: [],
      charStats: [],
      weakChars: [],
      confusionPairs: [],
    };
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = sent[i - 1] === copied[j - 1] ? 0 : 1;
      const sub = dp[i - 1][j - 1] + cost;
      const del = dp[i - 1][j] + 1;
      const ins = dp[i][j - 1] + 1;
      dp[i][j] = Math.min(sub, del, ins);
    }
  }

  const reversed: DiffToken[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      sent[i - 1] === copied[j - 1] &&
      dp[i][j] === dp[i - 1][j - 1]
    ) {
      reversed.push({ expected: sent[i - 1], actual: copied[j - 1], kind: 'MATCH' });
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      reversed.push({
        expected: sent[i - 1],
        actual: copied[j - 1],
        kind: 'SUBSTITUTION',
      });
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      reversed.push({ expected: sent[i - 1], actual: null, kind: 'MISSING' });
      i--;
    } else {
      reversed.push({ expected: null, actual: copied[j - 1], kind: 'EXTRA' });
      j--;
    }
  }

  const tokens = reversed.reverse();
  const editErrors = dp[n][m];
  const matchedCount = tokens.filter((t) => t.kind === 'MATCH').length;
  const accuracy = clamp(Math.round((Math.max(0, n - editErrors) / n) * 100.0), 0, 100);

  const totalByChar = new Map<string, number>();
  const errorsByChar = new Map<string, number>();
  const confusionCounts = new Map<string, { pair: [string, string]; count: number }>();

  for (const tok of tokens) {
    const exp = tok.expected;
    if (exp === null) continue;
    totalByChar.set(exp, (totalByChar.get(exp) ?? 0) + 1);
    if (tok.kind !== 'MATCH') {
      errorsByChar.set(exp, (errorsByChar.get(exp) ?? 0) + 1);
      if (tok.kind === 'SUBSTITUTION' && tok.actual !== null && tok.actual !== exp) {
        const pair: [string, string] =
          exp < tok.actual ? [exp, tok.actual] : [tok.actual, exp];
        const key = `${pair[0]}|${pair[1]}`;
        const prev = confusionCounts.get(key);
        confusionCounts.set(key, { pair, count: (prev?.count ?? 0) + 1 });
      }
    }
  }

  const stats: CharStat[] = Array.from(totalByChar.entries())
    .map(([ch, total]) => makeCharStat(ch, total, errorsByChar.get(ch) ?? 0))
    .sort((a, b) => {
      if (a.accuracyPercent !== b.accuracyPercent) {
        return a.accuracyPercent - b.accuracyPercent;
      }
      return b.errors - a.errors;
    });

  const weakChars = stats
    .filter((s) => s.errors > 0)
    .slice(0, 5)
    .map((s) => s.char);

  const topConfusions: [string, string][] = Array.from(confusionCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((entry) => entry.pair);

  return {
    accuracyPercent: accuracy,
    passedLesson: accuracy >= PASS_THRESHOLD_PERCENT,
    totalChars: n,
    correctChars: Math.min(matchedCount, n),
    errorCount: editErrors,
    diffTokens: tokens,
    charStats: stats,
    weakChars,
    confusionPairs: topConfusions,
  };
}

export function scoreHeadCopy(
  groups: readonly string[],
  gotItFlags: readonly boolean[],
): DrillScore {
  const tokens: DiffToken[] = [];
  const totalByChar = new Map<string, number>();
  const errorsByChar = new Map<string, number>();
  let totalChars = 0;
  let correctChars = 0;

  groups.forEach((group, idx) => {
    const passed = gotItFlags[idx] === true;
    for (let c = 0; c < group.length; c++) {
      const ch = group[c];
      if (!(ch in MORSE_TABLE)) continue; // spaces inside bursts such as "5NN CT"
      totalChars++;
      totalByChar.set(ch, (totalByChar.get(ch) ?? 0) + 1);
      if (passed) {
        correctChars++;
        tokens.push({ expected: ch, actual: ch, kind: 'MATCH' });
      } else {
        errorsByChar.set(ch, (errorsByChar.get(ch) ?? 0) + 1);
        tokens.push({ expected: ch, actual: null, kind: 'MISSING' });
      }
    }
  });

  const accuracy =
    totalChars === 0 ? 0 : Math.round((correctChars / totalChars) * 100.0);
  const stats = Array.from(totalByChar.entries())
    .map(([ch, total]) => makeCharStat(ch, total, errorsByChar.get(ch) ?? 0))
    .sort((a, b) => {
      if (a.accuracyPercent !== b.accuracyPercent) {
        return a.accuracyPercent - b.accuracyPercent;
      }
      return b.errors - a.errors;
    });
  const weakChars = stats
    .filter((s) => s.errors > 0)
    .slice(0, 5)
    .map((s) => s.char);

  return {
    accuracyPercent: clamp(accuracy, 0, 100),
    passedLesson: accuracy >= PASS_THRESHOLD_PERCENT,
    totalChars,
    correctChars,
    errorCount: Math.max(0, totalChars - correctChars),
    diffTokens: tokens,
    charStats: stats,
    weakChars,
    confusionPairs: [],
  };
}
