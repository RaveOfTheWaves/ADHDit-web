import {
  calculateTiming,
  charactersForLesson,
  clamp,
  estimateCharDurationMs,
  generateDrillGroups,
  morseCodeFor,
} from './lcwoCurriculum';
import type { PracticeSessionDoc } from './models';
import { defaultRandom, type RandomSource } from './random';

export const OVERLOAD_ACCURACY_THRESHOLD = 85;

export interface AdaptiveOverloadPlan {
  stepBackLevel: number;
  targetEffWpm: number;
  effectiveEffWpm: number;
  targetExtraWordSpacing: number;
  effectiveExtraWordSpacing: number;
  adaptiveGroupLength: number;
  focusChars: string[];
  statusSummary: string | null;
}

export function createDefaultOverloadPlan(): AdaptiveOverloadPlan {
  return {
    stepBackLevel: 0,
    targetEffWpm: 10,
    effectiveEffWpm: 10,
    targetExtraWordSpacing: 0,
    effectiveExtraWordSpacing: 0,
    adaptiveGroupLength: 3,
    focusChars: [],
    statusSummary: null,
  };
}

export function isStepBackActive(plan: AdaptiveOverloadPlan): boolean {
  return plan.stepBackLevel > 0 || plan.focusChars.length > 0;
}

export type SessionHistorySlice = Pick<
  PracticeSessionDoc,
  'lessonNumber' | 'accuracyPercent' | 'weakChars'
>;

function pickContrastPartner(
  target: string,
  unlocked: readonly string[],
): string | null {
  const candidates = unlocked.filter((c) => c !== target);
  if (candidates.length === 0) return null;
  const targetLen = morseCodeFor(target).length;
  let best = candidates[0];
  let bestDiff = Math.abs(morseCodeFor(best).length - targetLen);
  for (let i = 1; i < candidates.length; i++) {
    const cand = candidates[i];
    const diff = Math.abs(morseCodeFor(cand).length - targetLen);
    if (diff < bestDiff) {
      best = cand;
      bestDiff = diff;
    }
  }
  return best;
}

export function buildPlanForLesson(params: {
  lesson: number;
  baseCharWpm: number;
  baseEffWpm: number;
  baseExtraWordSpacing: number;
  baseGroupLength: number;
  recentSessions: readonly SessionHistorySlice[];
  explicitFocusChars?: readonly string[];
  adaptiveEnabled?: boolean;
}): AdaptiveOverloadPlan {
  const {
    lesson,
    baseCharWpm,
    baseEffWpm,
    baseExtraWordSpacing,
    baseGroupLength,
    recentSessions,
    explicitFocusChars = [],
    adaptiveEnabled = true,
  } = params;

  const unlocked = charactersForLesson(lesson);
  const unlockedSet = new Set(unlocked);

  if (!adaptiveEnabled && explicitFocusChars.length === 0) {
    return {
      stepBackLevel: 0,
      targetEffWpm: baseEffWpm,
      effectiveEffWpm: baseEffWpm,
      targetExtraWordSpacing: baseExtraWordSpacing,
      effectiveExtraWordSpacing: baseExtraWordSpacing,
      adaptiveGroupLength: baseGroupLength,
      focusChars: [],
      statusSummary: null,
    };
  }

  const lessonSessions = recentSessions
    .filter((s) => Math.trunc(s.lessonNumber) === lesson)
    .slice(0, 3);

  const latest = lessonSessions[0] ?? null;
  const recentStruggleCount = lessonSessions.filter(
    (s) => s.accuracyPercent < OVERLOAD_ACCURACY_THRESHOLD,
  ).length;

  const weakCounts = new Map<string, number>();
  for (const raw of explicitFocusChars) {
    const ch = raw.toUpperCase();
    if (unlockedSet.has(ch)) {
      weakCounts.set(ch, (weakCounts.get(ch) ?? 0) + 4);
    }
  }
  lessonSessions.forEach((session, idx) => {
    const weight = Math.max(1, 3 - idx);
    for (const token of session.weakChars) {
      const ch = token[0]?.toUpperCase();
      if (ch && unlockedSet.has(ch)) {
        weakCounts.set(ch, (weakCounts.get(ch) ?? 0) + weight);
      }
    }
  });

  let stepBackLevel = 0;
  if (explicitFocusChars.length > 0) {
    stepBackLevel = 1;
  } else if (
    recentStruggleCount >= 2 ||
    (latest !== null && latest.accuracyPercent < 72)
  ) {
    stepBackLevel = 2;
  } else if (latest !== null && latest.accuracyPercent < OVERLOAD_ACCURACY_THRESHOLD) {
    stepBackLevel = 1;
  }

  const effDrop = stepBackLevel === 2 ? 3 : stepBackLevel === 1 ? 2 : 0;
  const ewsBoost = stepBackLevel === 2 ? 2 : stepBackLevel === 1 ? 1 : 0;

  const effectiveEff = clamp(baseEffWpm - effDrop, 5, baseCharWpm);
  const effectiveEws = clamp(baseExtraWordSpacing + ewsBoost, 0, 3);

  let adaptiveGroupLength = baseGroupLength;
  if (stepBackLevel >= 2 && (baseGroupLength === 0 || baseGroupLength > 2)) {
    adaptiveGroupLength = 2;
  } else if (stepBackLevel === 1 && (baseGroupLength === 0 || baseGroupLength > 3)) {
    adaptiveGroupLength = 3;
  }

  let focusChars: string[] = [];
  if (stepBackLevel > 0 || explicitFocusChars.length > 0) {
    const ranked = Array.from(weakCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([ch]) => ch)
      .slice(0, 3);

    if (ranked.length === 0 && unlocked.length >= 2) {
      ranked.push(unlocked[unlocked.length - 1], unlocked[unlocked.length - 2]);
    } else if (ranked.length === 1 && unlocked.length >= 2) {
      const partner = pickContrastPartner(ranked[0], unlocked);
      if (partner) ranked.push(partner);
    }
    focusChars = ranked;
  }

  let statusSummary: string | null = null;
  if (stepBackLevel > 0) {
    if (focusChars.length >= 2) {
      statusSummary = `Step-back ${baseCharWpm}/${effectiveEff} WPM · Contrast ${focusChars.slice(0, 3).join('↔')}`;
    } else {
      statusSummary = `Step-back ${baseCharWpm}/${effectiveEff} WPM · Extra spacing`;
    }
  }

  return {
    stepBackLevel,
    targetEffWpm: baseEffWpm,
    effectiveEffWpm: effectiveEff,
    targetExtraWordSpacing: baseExtraWordSpacing,
    effectiveExtraWordSpacing: effectiveEws,
    adaptiveGroupLength,
    focusChars,
    statusSummary,
  };
}

export function updateLivePlan(params: {
  current: AdaptiveOverloadPlan;
  baseCharWpm: number;
  recentOutcomes: readonly boolean[];
  currentStreak: number;
  lastExpected: string;
  lastTapped: string | null;
  unlockedChars: readonly string[];
}): AdaptiveOverloadPlan {
  const {
    current,
    baseCharWpm,
    recentOutcomes,
    currentStreak,
    lastExpected,
    lastTapped,
    unlockedChars,
  } = params;

  const window = recentOutcomes.slice(-4);
  const recentMisses = window.filter((ok) => !ok).length;
  const twoInARowMissed =
    window.length >= 2 &&
    !window[window.length - 1] &&
    !window[window.length - 2];

  if (currentStreak >= 3 && current.stepBackLevel > 0) {
    const nextLevel = Math.max(0, current.stepBackLevel - 1);
    const effDrop = nextLevel === 2 ? 3 : nextLevel === 1 ? 2 : 0;
    const ewsBoost = nextLevel === 2 ? 2 : nextLevel === 1 ? 1 : 0;
    const nextEff = clamp(current.targetEffWpm - effDrop, 5, baseCharWpm);
    const nextEws = clamp(current.targetExtraWordSpacing + ewsBoost, 0, 3);
    const nextFocus = nextLevel === 0 ? [] : [...current.focusChars];
    return {
      ...current,
      stepBackLevel: nextLevel,
      effectiveEffWpm: nextEff,
      effectiveExtraWordSpacing: nextEws,
      focusChars: nextFocus,
      statusSummary:
        nextLevel === 0 ? null : `Easing up ${baseCharWpm}/${nextEff} WPM`,
    };
  }

  if (twoInARowMissed || recentMisses >= 2) {
    const nextLevel = Math.min(2, current.stepBackLevel + 1);
    const effDrop = nextLevel >= 2 ? 3 : 2;
    const ewsBoost = nextLevel >= 2 ? 2 : 1;
    const nextEff = clamp(current.targetEffWpm - effDrop, 5, baseCharWpm);
    const nextEws = clamp(current.targetExtraWordSpacing + ewsBoost, 0, 3);

    const unlockedSet = new Set(unlockedChars);
    const focusSet = new Set<string>();
    if (unlockedSet.has(lastExpected)) focusSet.add(lastExpected);
    if (lastTapped && lastTapped !== lastExpected && unlockedSet.has(lastTapped)) {
      focusSet.add(lastTapped);
    }
    for (const ch of current.focusChars) {
      if (unlockedSet.has(ch)) focusSet.add(ch);
    }
    if (focusSet.size < 2) {
      const partner = pickContrastPartner(lastExpected, unlockedChars);
      if (partner) focusSet.add(partner);
    }
    const focusList = Array.from(focusSet).slice(0, 3);
    const pairLabel = focusList.join('↔');

    return {
      ...current,
      stepBackLevel: nextLevel,
      effectiveEffWpm: nextEff,
      effectiveExtraWordSpacing: nextEws,
      focusChars: focusList,
      statusSummary: `Live step-back ${baseCharWpm}/${nextEff} WPM · Focus ${pairLabel}`,
    };
  }

  return current;
}

export function generateAdaptiveKochGroups(params: {
  lesson: number;
  charWpm: number;
  plan: AdaptiveOverloadPlan;
  durationSec: number;
  random?: RandomSource;
}): string[] {
  const { lesson, charWpm, plan, durationSec, random = defaultRandom } = params;
  const unlocked = charactersForLesson(lesson);
  const unlockedSet = new Set(unlocked);
  const focus = plan.focusChars.filter((c) => unlockedSet.has(c));

  if (focus.length === 0) {
    return generateDrillGroups(
      lesson,
      charWpm,
      plan.effectiveEffWpm,
      durationSec,
      plan.adaptiveGroupLength,
      plan.effectiveExtraWordSpacing,
      random,
    );
  }

  const timing = calculateTiming(
    charWpm,
    plan.effectiveEffWpm,
    plan.effectiveExtraWordSpacing,
  );
  const targetMs = clamp(durationSec, 15, 300) * 1000.0;
  const groups: string[] = [];
  let elapsedMs = 0;
  let currentLen = 0;

  while (elapsedMs < targetMs || groups.length < 4) {
    const len =
      plan.adaptiveGroupLength === 0
        ? random.nextIntRange(2, 4)
        : clamp(plan.adaptiveGroupLength, 1, 5);
    let group = '';
    let groupMs = 0;
    let previous: string | null = null;

    for (let i = 0; i < len; i++) {
      let pick: string;
      if (random.nextFloat() < 0.62) {
        const contrasting = focus.filter((c) => c !== previous);
        if (contrasting.length > 0 && random.nextFloat() < 0.78) {
          pick = contrasting[random.nextInt(contrasting.length)];
        } else {
          pick = focus[random.nextInt(focus.length)];
        }
      } else {
        pick = unlocked[random.nextInt(unlocked.length)];
      }
      group += pick;
      previous = pick;
      groupMs += estimateCharDurationMs(pick, timing);
      if (i < len - 1) groupMs += timing.interCharSpaceMs;
    }

    groups.push(group);
    elapsedMs += groupMs + timing.interWordSpaceMs;
    currentLen += group.length + 1;
    if (currentLen >= 900) break;
  }

  return groups;
}

export function buildLiveContrastInjection(params: {
  focusChars: readonly string[];
  unlockedChars: readonly string[];
  count?: number;
  random?: RandomSource;
}): string[] {
  const { focusChars, unlockedChars, count = 5, random = defaultRandom } = params;
  const unlockedSet = new Set(unlockedChars);
  const filteredFocus = focusChars.filter((c) => unlockedSet.has(c));
  const pool =
    filteredFocus.length > 0 ? filteredFocus : unlockedChars.slice(-2);
  if (pool.length === 0) return [];

  const result: string[] = [];
  let last: string | null = null;
  for (let idx = 0; idx < count; idx++) {
    let pick: string;
    if (idx % 3 === 2 && unlockedChars.length > pool.length) {
      pick = unlockedChars[random.nextInt(unlockedChars.length)];
    } else {
      const alt = pool.filter((c) => c !== last);
      pick =
        alt.length > 0
          ? alt[random.nextInt(alt.length)]
          : pool[random.nextInt(pool.length)];
    }
    result.push(pick);
    last = pick;
  }
  return result;
}
