import {
  clamp,
  KOCH_SEQUENCE,
  MAX_LESSON,
  PASS_THRESHOLD_PERCENT,
} from './lcwoCurriculum';
import type { PracticeSessionDoc } from './models';
import { normalizeMorseText, scoreMorseCopy } from './morseScorer';

export type MasteryTier =
  | 'LOCKED'
  | 'UNDRILLED'
  | 'NEEDS_WORK'
  | 'BUILDING'
  | 'MASTERED';

export interface CharMasteryCell {
  char: string;
  lessonIntroduced: number;
  isUnlocked: boolean;
  attempts: number;
  errors: number;
  accuracyPercent: number | null;
  tier: MasteryTier;
}

export function stripLogPrefix(sent: string): string {
  return sent.replace(/^\[QSO [^\]]+\]\s*/, '');
}

export function computeMasteryMatrix(
  sessions: readonly (Pick<
    PracticeSessionDoc,
    'copyMode' | 'sentText' | 'copiedText' | 'accuracyPercent' | 'weakChars'
  > &
    Partial<Pick<PracticeSessionDoc, 'totalChars'>>)[],
  highestUnlockedLesson: number,
): CharMasteryCell[] {
  const unlockedCount = clamp(Math.trunc(highestUnlockedLesson), 1, MAX_LESSON) + 1;
  const totals = new Map<string, number>();
  const errors = new Map<string, number>();

  for (const session of sessions.slice(0, 60)) {
    if (!session.sentText.trim()) continue;
    const cleanSent = stripLogPrefix(session.sentText);
    if (!cleanSent.trim()) continue;
    // sentText holds the whole generated drill, but totalChars only counts what was graded.
    // Drills finished early must not count the unplayed remainder as misses.
    const gradedSent = normalizeMorseText(cleanSent).slice(0, session.totalChars);

    if (
      session.copyMode === 'HEAD_COPY' ||
      session.copiedText.toLowerCase().includes('head-copied')
    ) {
      const weakSet = new Set(
        session.weakChars
          .map((w) => w[0]?.toUpperCase())
          .filter((c): c is string => Boolean(c)),
      );
      const failRate = clamp(100 - Math.trunc(session.accuracyPercent), 0, 100) / 100.0;
      for (let i = 0; i < gradedSent.length; i++) {
        const ch = gradedSent[i];
        totals.set(ch, (totals.get(ch) ?? 0) + 1);
        if (weakSet.has(ch) && failRate > 0.0) {
          errors.set(ch, (errors.get(ch) ?? 0) + 1);
        }
      }
    } else {
      const scored = scoreMorseCopy(gradedSent, session.copiedText);
      for (const stat of scored.charStats) {
        totals.set(stat.char, (totals.get(stat.char) ?? 0) + stat.total);
        errors.set(stat.char, (errors.get(stat.char) ?? 0) + stat.errors);
      }
    }
  }

  return KOCH_SEQUENCE.map((ch, idx) => {
    const lessonIntroduced = idx <= 1 ? 1 : idx;
    const isUnlocked = idx < unlockedCount;
    const attempts = totals.get(ch) ?? 0;
    const err = errors.get(ch) ?? 0;
    const accuracyPercent =
      attempts > 0
        ? clamp(Math.round((Math.max(0, attempts - err) / attempts) * 100.0), 0, 100)
        : null;

    let tier: MasteryTier;
    if (!isUnlocked) {
      tier = 'LOCKED';
    } else if (accuracyPercent === null) {
      tier = 'UNDRILLED';
    } else if (accuracyPercent >= PASS_THRESHOLD_PERCENT) {
      tier = 'MASTERED';
    } else if (accuracyPercent >= 80) {
      tier = 'BUILDING';
    } else {
      tier = 'NEEDS_WORK';
    }

    return {
      char: ch,
      lessonIntroduced,
      isUnlocked,
      attempts,
      errors: err,
      accuracyPercent,
      tier,
    };
  });
}

export function weakestUnlockedChars(
  matrix: readonly CharMasteryCell[],
  limit = 3,
): string[] {
  return matrix
    .filter(
      (c) =>
        c.isUnlocked &&
        c.accuracyPercent !== null &&
        c.accuracyPercent < PASS_THRESHOLD_PERCENT,
    )
    .sort((a, b) => {
      const accDiff = (a.accuracyPercent ?? 0) - (b.accuracyPercent ?? 0);
      if (accDiff !== 0) return accDiff;
      return b.errors - a.errors;
    })
    .slice(0, limit)
    .map((c) => c.char);
}
