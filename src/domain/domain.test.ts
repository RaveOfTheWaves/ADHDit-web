import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLiveContrastInjection,
  buildPlanForLesson,
  generateAdaptiveKochGroups,
  OVERLOAD_ACCURACY_THRESHOLD,
  updateLivePlan,
} from './adaptiveOverloadEngine';
import {
  computeMasteryMatrix,
  stripLogPrefix,
  weakestUnlockedChars,
} from './characterMasteryTracker';
import {
  classifyStraightKeyPress,
  decodeSymbols,
  ditMsForWpm,
  formatTape,
  promptsForDeck,
} from './cwKeyerDecoder';
import { buildBurstKeypadChars, generateBursts } from './dxPotaGenerator';
import {
  calculateTiming,
  charactersForLesson,
  charLabel,
  displayMorsePattern,
  estimateTotalSeconds,
  KOCH_SEQUENCE,
  MAX_LESSON,
  MIN_LESSON,
  MORSE_TABLE,
  morseCodeFor,
  newlyIntroducedChars,
  PASS_THRESHOLD_PERCENT,
  QWERTY_ROWS,
} from './lcwoCurriculum';
import {
  decodeLocalBackup,
  encodeLocalBackup,
  formatBackupFilename,
} from './localBackupCodec';
import type { DrillTrack, PracticeSessionDoc } from './models';
import {
  gradedPortion,
  normalizeMorseText,
  scoreHeadCopy,
  scoreMorseCopy,
} from './morseScorer';
import { evaluateQso, nextQsoStation } from './qsoSimulator';
import { createSeededRandom } from './random';

const goldenPath = resolve(__dirname, '../../spec/golden-vectors.json');
const golden = JSON.parse(readFileSync(goldenPath, 'utf8'));

describe('Shared Golden Vectors Contract (spec/golden-vectors.json)', () => {
  it('matches LCWO Koch sequence, Morse table, QWERTY rows, and lesson unlocks', () => {
    expect(MIN_LESSON).toBe(golden.lcwo.minLesson);
    expect(MAX_LESSON).toBe(golden.lcwo.maxLesson);
    expect(PASS_THRESHOLD_PERCENT).toBe(golden.lcwo.passThresholdPercent);
    expect([...KOCH_SEQUENCE]).toEqual(golden.lcwo.kochSequence);
    expect(new Set(KOCH_SEQUENCE).size).toBe(41);
    expect(MORSE_TABLE).toEqual(golden.lcwo.morseTable);
    expect(QWERTY_ROWS.map((r) => [...r])).toEqual(golden.lcwo.qwertyRows);

    for (const ch of KOCH_SEQUENCE) {
      expect(morseCodeFor(ch).length).toBeGreaterThan(0);
    }
    expect(morseCodeFor('-')).toBe('-....-');

    for (const c of golden.lcwo.lessonCases) {
      const chars = charactersForLesson(c.lesson);
      if (c.characters) {
        expect(chars).toEqual(c.characters);
      }
      if (c.expectedLength) {
        expect(chars.length).toBe(c.expectedLength);
      }
      if (c.lastChar) {
        expect(chars[chars.length - 1]).toBe(c.lastChar);
      }
      expect(newlyIntroducedChars(c.lesson)).toEqual(c.newlyIntroduced);
    }

    for (const item of golden.lcwo.displayAndLabels) {
      expect(displayMorsePattern(item.char)).toBe(item.displayMorse);
      expect(charLabel(item.char)).toBe(item.label);
    }
  });

  it('matches ARRL PARIS Farnsworth timing & duration estimates across all vectors', () => {
    const tol = golden.farnsworthTiming.toleranceMs;
    for (const tc of golden.farnsworthTiming.cases) {
      const actual = calculateTiming(
        tc.input.charWpm,
        tc.input.effWpm,
        tc.input.extraWordSpacing,
      );
      expect(Math.abs(actual.ditMs - tc.expected.ditMs), tc.name).toBeLessThanOrEqual(tol);
      expect(Math.abs(actual.dahMs - tc.expected.dahMs), tc.name).toBeLessThanOrEqual(tol);
      expect(
        Math.abs(actual.intraCharSpaceMs - tc.expected.intraCharSpaceMs),
        tc.name,
      ).toBeLessThanOrEqual(tol);
      expect(
        Math.abs(actual.interCharSpaceMs - tc.expected.interCharSpaceMs),
        tc.name,
      ).toBeLessThanOrEqual(tol);
      expect(
        Math.abs(actual.interWordSpaceMs - tc.expected.interWordSpaceMs),
        tc.name,
      ).toBeLessThanOrEqual(tol);
    }

    for (const est of golden.farnsworthTiming.durationEstimates) {
      expect(
        estimateTotalSeconds(
          est.groups,
          est.charWpm,
          est.effWpm,
          est.extraWordSpacing,
        ),
      ).toBe(est.expectedSeconds);
    }
  });

  it('matches MorseScorer normalization, Levenshtein scoring, confusion pairs, and head copy', () => {
    for (const nc of golden.morseScorer.normalizeCases) {
      expect(normalizeMorseText(nc.raw)).toBe(nc.expected);
    }

    for (const sc of golden.morseScorer.scoreCases) {
      const score = scoreMorseCopy(sc.sentRaw, sc.copiedRaw);
      expect(score.accuracyPercent, sc.name).toBe(sc.expected.accuracyPercent);
      expect(score.passedLesson, sc.name).toBe(sc.expected.passedLesson);
      expect(score.totalChars, sc.name).toBe(sc.expected.totalChars);
      expect(score.correctChars, sc.name).toBe(sc.expected.correctChars);
      expect(score.errorCount, sc.name).toBe(sc.expected.errorCount);
      if (sc.expected.weakChars) {
        expect(score.weakChars, sc.name).toEqual(sc.expected.weakChars);
      }
      if (sc.expected.confusionPairs) {
        expect(score.confusionPairs, sc.name).toEqual(sc.expected.confusionPairs);
      }
      if (sc.expected.diffTokens) {
        expect(score.diffTokens, sc.name).toEqual(sc.expected.diffTokens);
      }
    }

    for (const hc of golden.morseScorer.headCopyCases) {
      const score = scoreHeadCopy(hc.groups, hc.gotItFlags);
      expect(score.accuracyPercent, hc.name).toBe(hc.expected.accuracyPercent);
      expect(score.passedLesson, hc.name).toBe(hc.expected.passedLesson);
      expect(score.totalChars, hc.name).toBe(hc.expected.totalChars);
      expect(score.correctChars, hc.name).toBe(hc.expected.correctChars);
      expect(score.errorCount, hc.name).toBe(hc.expected.errorCount);
    }
  });

  it('matches AdaptiveOverloadEngine buildPlanForLesson and updateLivePlan vectors', () => {
    expect(OVERLOAD_ACCURACY_THRESHOLD).toBe(
      golden.adaptiveOverload.overloadAccuracyThreshold,
    );

    for (const tc of golden.adaptiveOverload.buildPlanCases) {
      const plan = buildPlanForLesson(tc.input);
      expect(plan, tc.name).toEqual(tc.expected);
    }

    for (const tc of golden.adaptiveOverload.updateLivePlanCases) {
      const next = updateLivePlan(tc.input);
      expect(next.stepBackLevel, tc.name).toBe(tc.expected.stepBackLevel);
      expect(next.effectiveEffWpm, tc.name).toBe(tc.expected.effectiveEffWpm);
      expect(next.effectiveExtraWordSpacing, tc.name).toBe(
        tc.expected.effectiveExtraWordSpacing,
      );
      expect(next.focusChars, tc.name).toEqual(tc.expected.focusChars);
      expect(next.statusSummary, tc.name).toBe(tc.expected.statusSummary);
    }
  });

  it('matches CharacterMasteryTracker matrix, prefix stripping, and weakest ranking', () => {
    for (const sc of golden.characterMastery.stripLogPrefixCases) {
      expect(stripLogPrefix(sc.input)).toBe(sc.expected);
    }

    const mc = golden.characterMastery.matrixCase;
    const matrix = computeMasteryMatrix(mc.sessions, mc.highestUnlockedLesson);
    expect(matrix.length).toBe(mc.expectedLength);
    for (const exp of mc.expectedCells) {
      const cell = matrix.find((c) => c.char === exp.char);
      expect(cell).toBeDefined();
      expect(cell?.tier).toBe(exp.tier);
      expect(cell?.accuracyPercent).toBe(exp.accuracyPercent);
      expect(cell?.attempts).toBe(exp.attempts);
      expect(cell?.errors).toBe(exp.errors);
    }
    expect(weakestUnlockedChars(matrix)).toEqual(mc.expectedWeakest);
  });

  it('matches CwKeyerDecoder decode & straight-key timing classification', () => {
    for (const dc of golden.cwKeyerDecoder.decodeCases) {
      expect(decodeSymbols(dc.symbols)).toBe(dc.expected);
    }
    for (const sk of golden.cwKeyerDecoder.straightKeyCases) {
      const fb = classifyStraightKeyPress(sk.pressMs, sk.charWpm);
      expect(fb.element).toBe(sk.expected.element);
      expect(fb.idealMs).toBe(sk.expected.idealMs);
      expect(fb.verdict).toBe(sk.expected.verdict);
    }
    expect(ditMsForWpm(20)).toBe(60);
    expect(formatTape('-.-')).toBe('−·−');
  });

  it('matches formatVersion: 1 LocalBackupCodec round-trip, clamping, and error handling', () => {
    const rawValid = JSON.stringify(golden.localBackupCodec.validRoundTripPayload, null, 2);
    const decoded = decodeLocalBackup(rawValid);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const reEncoded = encodeLocalBackup(
      decoded.payload,
      golden.localBackupCodec.exportedAtMs,
    );
    expect(JSON.parse(reEncoded)).toEqual(golden.localBackupCodec.validRoundTripPayload);

    const clamped = decodeLocalBackup(
      JSON.stringify(golden.localBackupCodec.clampingInput),
    );
    expect(clamped.ok).toBe(true);
    if (clamped.ok) {
      const exp = golden.localBackupCodec.clampingExpected;
      expect(clamped.payload.progress.currentLesson).toBe(exp.progress.currentLesson);
      expect(clamped.payload.progress.highestUnlockedLesson).toBe(
        exp.progress.highestUnlockedLesson,
      );
      expect(clamped.payload.progress.charWpm).toBe(exp.progress.charWpm);
      expect(clamped.payload.progress.effWpm).toBe(exp.progress.effWpm);
      expect(clamped.payload.progress.toneHz).toBe(exp.progress.toneHz);
      expect(clamped.payload.progress.groupLength).toBe(exp.progress.groupLength);
      expect(clamped.payload.progress.drillDurationSec).toBe(
        exp.progress.drillDurationSec,
      );
      expect(clamped.payload.operatorPrefs.qrnLevel).toBeCloseTo(
        exp.operatorPrefs.qrnLevel,
        4,
      );
      expect(clamped.payload.operatorPrefs.pitchDriftHz).toBe(
        exp.operatorPrefs.pitchDriftHz,
      );
      expect(clamped.payload.operatorPrefs.shadowDelayMs).toBe(
        exp.operatorPrefs.shadowDelayMs,
      );
      expect(clamped.payload.operatorPrefs.sprintTargetMinutes).toBe(
        exp.operatorPrefs.sprintTargetMinutes,
      );
    }

    for (const bad of golden.localBackupCodec.invalidInputs) {
      expect(decodeLocalBackup(bad).ok).toBe(false);
    }

    expect(formatBackupFilename(new Date('2027-01-05T12:00:00Z'))).toBe(
      'adhdit-backup-2027-01-05.json',
    );
  });
});

describe('Domain Generators, QSO Simulator, and QSO Logbook Mastery', () => {
  it('generates adaptive Koch groups with contrast-pair bias', () => {
    const plan = buildPlanForLesson({
      lesson: 3,
      baseCharWpm: 20,
      baseEffWpm: 10,
      baseExtraWordSpacing: 0,
      baseGroupLength: 5,
      recentSessions: [
        { lessonNumber: 3, accuracyPercent: 68, weakChars: ['R', 'U'] },
        { lessonNumber: 3, accuracyPercent: 76, weakChars: ['R'] },
      ],
      adaptiveEnabled: true,
    });
    const groups = generateAdaptiveKochGroups({
      lesson: 3,
      charWpm: 20,
      plan,
      durationSec: 30,
      random: createSeededRandom(7),
    });
    expect(groups.every((g) => g.length === 2)).toBe(true);
    const unlockedSet = new Set(charactersForLesson(3));
    const joined = groups.join('');
    expect([...joined].every((ch) => unlockedSet.has(ch))).toBe(true);
    const focusRatio =
      [...joined].filter((ch) => ch === 'R' || ch === 'U').length / joined.length;
    expect(focusRatio).toBeGreaterThan(0.55);

    const injected = buildLiveContrastInjection({
      focusChars: ['R', 'U'],
      unlockedChars: charactersForLesson(3),
      count: 4,
      random: createSeededRandom(9),
    });
    expect(injected.length).toBe(4);
  });

  it('produces valid DX/POTA bursts, complete keypads, and respects Koch filter', () => {
    const rng = createSeededRandom(42);
    const tracks: DrillTrack[] = ['CALLSIGNS', 'EXCHANGES', 'ABBREVIATIONS'];
    for (const track of tracks) {
      const bursts = generateBursts({ track, count: 12, random: rng });
      expect(bursts.length).toBe(12);
      for (const burst of bursts) {
        expect(burst.trim().length).toBeGreaterThan(0);
        const keypad = buildBurstKeypadChars({ activeBurst: burst, track });
        expect(keypad.length).toBeGreaterThanOrEqual(10);
        expect(keypad.length).toBeLessThanOrEqual(18);
        for (const ch of burst.toUpperCase().replaceAll(' ', '')) {
          expect(morseCodeFor(ch).length).toBeGreaterThan(0);
          expect(keypad).toContain(ch);
        }
      }
    }

    const unlockedL4 = new Set(charactersForLesson(4));
    for (const track of tracks) {
      const bursts = generateBursts({
        track,
        count: 10,
        kochFilterLesson: 4,
        random: createSeededRandom(101),
      });
      for (const burst of bursts) {
        const chars = burst.replaceAll(' ', '');
        expect(chars.length).toBeGreaterThan(0);
        expect([...chars].every((c) => unlockedL4.has(c))).toBe(true);
      }
    }
  });

  it('simulates POTA & Contest QSOs and evaluates clean/partial copy', () => {
    const rng = createSeededRandom(55);
    const pota = nextQsoStation({
      mode: 'POTA_HUNTER',
      pitchDriftEnabled: true,
      random: rng,
    });
    expect(pota.flow).toBe('POTA_HUNTER');
    expect(pota.cqAudio).toContain(pota.callsign);
    expect(pota.pitchOffsetHz).toBeGreaterThanOrEqual(-65);
    expect(pota.pitchOffsetHz).toBeLessThanOrEqual(65);
    expect([...pota.callsign].every((c) => pota.callsignKeypad.includes(c))).toBe(true);
    expect(
      [...pota.expectedExchange.replaceAll(' ', '')].every((c) =>
        pota.exchangeKeypad.includes(c),
      ),
    ).toBe(true);

    const clean = evaluateQso(pota, pota.callsign, pota.expectedExchange);
    expect(clean.fullCleanQso).toBe(true);

    const contest = nextQsoStation({
      mode: 'CONTEST_SP',
      pitchDriftEnabled: false,
      random: rng,
    });
    expect(contest.flow).toBe('CONTEST_SP');
    expect(contest.pitchOffsetHz).toBe(0);
    expect(contest.expectedExchange.startsWith('5NN ')).toBe(true);
    const partial = evaluateQso(contest, 'WRONG', contest.expectedExchange);
    expect(partial.callMatch).toBe(false);
    expect(partial.exchangeMatch).toBe(true);
    expect(partial.fullCleanQso).toBe(false);
  });

  it('strips QSO logbook prefixes before computing mastery matrix and generates keyer prompts', () => {
    const sessions: PracticeSessionDoc[] = [
      {
        id: '1',
        userId: 'local_operator',
        lessonNumber: 3,
        charWpm: 20,
        effWpm: 10,
        groupLength: 0,
        copyMode: 'TAP_PAD',
        accuracyPercent: 100,
        passedLesson: false,
        totalChars: 4,
        correctChars: 4,
        durationSec: 15,
        sentText: '[QSO POTA] KMUR',
        copiedText: 'KMUR',
        weakChars: [],
        createdAt: 1,
      },
      {
        id: '2',
        userId: 'local_operator',
        lessonNumber: 3,
        charWpm: 20,
        effWpm: 10,
        groupLength: 0,
        copyMode: 'TAP_PAD',
        accuracyPercent: 75,
        passedLesson: false,
        totalChars: 4,
        correctChars: 3,
        durationSec: 15,
        sentText: '[QSO TEST] KMUK',
        copiedText: 'KMUR',
        weakChars: ['K'],
        createdAt: 2,
      },
    ];
    const matrix = computeMasteryMatrix(sessions, 40);
    expect(matrix.find((c) => c.char === 'Q')?.attempts).toBe(0);
    expect(matrix.find((c) => c.char === 'P')?.attempts).toBe(0);
    expect(matrix.find((c) => c.char === 'K')?.attempts).toBe(3);
    expect(matrix.find((c) => c.char === 'K')?.accuracyPercent).toBe(67);

    expect(promptsForDeck('KOCH', 3).length).toBe(4);
    expect(promptsForDeck('POTA', 3)).toContain('CQ POTA');
    expect(promptsForDeck('CONTEST', 3)).toContain('CQ TEST');
    expect(promptsForDeck('FREE_KEY', 3)).toEqual([]);
  });

  it('ignores the unplayed remainder of drills finished early', () => {
    const base = { accuracyPercent: 100, weakChars: [] };
    const early = [
      { ...base, copyMode: 'TAP_PAD' as const, sentText: 'KMU RKM URK', copiedText: 'KM', totalChars: 2 },
      {
        ...base,
        copyMode: 'HEAD_COPY' as const,
        sentText: 'KM UR',
        copiedText: '1/1 bursts head-copied',
        totalChars: 2,
      },
    ];
    const matrix = computeMasteryMatrix(early, 3);
    const cell = (ch: string) => matrix.find((c) => c.char === ch);
    expect(cell('K')).toMatchObject({ attempts: 2, errors: 0, accuracyPercent: 100 });
    expect(cell('M')).toMatchObject({ attempts: 2, errors: 0, accuracyPercent: 100 });
    expect(cell('U')).toMatchObject({ attempts: 0, tier: 'UNDRILLED' });
  });

  it('does not grade spaces inside head-copied bursts', () => {
    const score = scoreHeadCopy(['5NN CT', 'TU K'], [true, false]);
    expect(score.totalChars).toBe(8);
    expect(score.weakChars).not.toContain(' ');
  });

  it('grades only the played characters, without counting spaces inside bursts', () => {
    const groups = ['NR TT4', '5NN CT'];
    expect(gradedPortion(groups, 3, false)).toBe('NRT');
    expect(gradedPortion(groups, 10, false)).toBe('NRTT45NNCT');
    expect(gradedPortion(groups, 0, false)).toBe('N');
    expect(gradedPortion(groups, 0, true)).toBe('NRTT45NNCT');
  });

  it('assumes the whole drill was graded when a backup session has no totalChars', () => {
    const res = decodeLocalBackup(
      JSON.stringify({ app: 'ADHDit', progress: {}, sessions: [{ sentText: '[QSO POTA] KM UR' }] }),
    );
    expect(res.ok && res.payload.sessions[0].totalChars).toBe(4);
  });
});
