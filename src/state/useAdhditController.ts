import { useCallback, useEffect, useRef, useState } from 'react';
import { CwSpeechAnnouncer } from '../audio/cwSpeechAnnouncer';
import { MorseAudioEngine } from '../audio/morseAudioEngine';
import {
  type AdaptiveOverloadPlan,
  buildLiveContrastInjection,
  buildPlanForLesson,
  createDefaultOverloadPlan,
  generateAdaptiveKochGroups,
  updateLivePlan,
} from '../domain/adaptiveOverloadEngine';
import {
  classifyStraightKeyPress,
  decodeSymbols,
  ditMsForWpm,
  type KeyerTimingFeedback,
  promptsForDeck,
} from '../domain/cwKeyerDecoder';
import { buildBurstKeypadChars, generateBursts } from '../domain/dxPotaGenerator';
import {
  charactersForLesson,
  clamp,
  estimateTotalSeconds,
  KOCH_SEQUENCE,
  MAX_LESSON,
  MIN_LESSON,
  MORSE_TABLE,
} from '../domain/lcwoCurriculum';
import {
  decodeLocalBackup,
  encodeLocalBackup,
  formatBackupFilename,
} from '../domain/localBackupCodec';
import {
  type BackupOperatorPrefs,
  type CopyMode,
  createDefaultOperatorPrefs,
  createDefaultProgress,
  type DrillPhase,
  type DrillTrack,
  type HfAudioConfig,
  type KeyerMode,
  type KeyerPromptDeck,
  type PadLayout,
  type PlaybackTelemetry,
  type PracticeSessionDoc,
  type QsoFlowMode,
  type QsoStep,
  type UserProgressDoc,
} from '../domain/models';
import {
  type DrillScore,
  gradedPortion,
  normalizeMorseText,
  scoreHeadCopy,
  scoreMorseCopy,
} from '../domain/morseScorer';
import {
  evaluateQso,
  nextQsoStation,
  type QsoLogResult,
  type QsoStation,
} from '../domain/qsoSimulator';
import {
  clearAllStorage,
  loadAppState,
  saveOperatorPrefs,
  saveProgress,
  saveSessions,
} from '../storage/localDb';

export interface EchoFeedback {
  expected: string;
  tapped: string | null;
  correct: boolean;
}

export interface BurstCheckFeedback {
  expected: string;
  actual: string;
  exactMatch: boolean;
}

export interface DrillUiState {
  phase: DrillPhase;
  drillTrack: DrillTrack;
  lessonNumber: number;
  groups: string[];
  copyMode: CopyMode;
  groupLength: number;
  charWpm: number;
  effWpm: number;
  toneHz: number;
  extraWordSpacing: number;
  countdownValue: number;
  elapsedSec: number;
  estimatedTotalSec: number;
  playback: PlaybackTelemetry;
  audioFinished: boolean;
  copiedInput: string;
  echoIndex: number;
  echoFeedback: EchoFeedback | null;
  echoStreak: number;
  echoAnswers: (string | null)[];
  burstIndex: number;
  burstInput: string;
  burstKeypadChars: string[];
  burstFeedback: BurstCheckFeedback | null;
  burstCopiedHistory: string[];
  shadowIndex: number;
  shadowRevealed: boolean;
  shadowDelayMs: number;
  shadowPaused: boolean;
  shadowSpokenRevealEnabled: boolean;
  headCopyIndex: number;
  headCopyRevealed: boolean;
  headCopyResults: boolean[];
  adaptiveProtectionEnabled: boolean;
  adaptivePlan: AdaptiveOverloadPlan;
  recentAttemptOutcomes: boolean[];
  hfConfig: HfAudioConfig;
  dxKochFilterEnabled: boolean;
  sprintTargetMinutes: number;
  sprintRemainingSec: number;
  sprintActive: boolean;
  sprintDrillsCompleted: number;
  sprintExpiredPendingPrompt: boolean;
  sprintStopPromptVisible: boolean;
  score: DrillScore | null;
  unlockedNextLesson: boolean;
  savingSession: boolean;
  previewingChar: string | null;
  previewingPhrase: string | null;
  toneActive: boolean;
}

export interface QsoUiState {
  flowMode: QsoFlowMode;
  activeStation: QsoStation | null;
  step: QsoStep;
  callsignInput: string;
  exchangeInput: string;
  lastResult: QsoLogResult | null;
  qsosLogged: number;
  cleanQsos: number;
  toneActive: boolean;
}

export interface KeyerUiState {
  mode: KeyerMode;
  paddlesReversed: boolean;
  promptDeck: KeyerPromptDeck;
  prompts: string[];
  promptIndex: number;
  currentSymbols: string;
  decodedText: string;
  lastTimingFeedback: KeyerTimingFeedback | null;
  keyDown: boolean;
  ditPaddleHeld: boolean;
  dahPaddleHeld: boolean;
  promptMatched: boolean;
}

function makeInitialDrillState(prefs: BackupOperatorPrefs): DrillUiState {
  return {
    phase: 'IDLE',
    drillTrack: 'KOCH',
    lessonNumber: 1,
    groups: [],
    copyMode: 'TAP_PAD',
    groupLength: 3,
    charWpm: 20,
    effWpm: 10,
    toneHz: 600,
    extraWordSpacing: 0,
    countdownValue: 3,
    elapsedSec: 0,
    estimatedTotalSec: 60,
    playback: { groupIndex: 0, charIndexInGroup: 0, totalCharsPlayed: 0, toneActive: false },
    audioFinished: false,
    copiedInput: '',
    echoIndex: 0,
    echoFeedback: null,
    echoStreak: 0,
    echoAnswers: [],
    burstIndex: 0,
    burstInput: '',
    burstKeypadChars: [],
    burstFeedback: null,
    burstCopiedHistory: [],
    shadowIndex: 0,
    shadowRevealed: false,
    shadowDelayMs: prefs.shadowDelayMs,
    shadowPaused: false,
    shadowSpokenRevealEnabled: prefs.shadowSpokenRevealEnabled,
    headCopyIndex: 0,
    headCopyRevealed: false,
    headCopyResults: [],
    adaptiveProtectionEnabled: prefs.adaptiveProtectionEnabled,
    adaptivePlan: createDefaultOverloadPlan(),
    recentAttemptOutcomes: [],
    hfConfig: {
      qrnLevel: prefs.qrnLevel,
      qsbFading: prefs.qsbFading,
      pitchDriftHz: prefs.pitchDriftHz,
    },
    dxKochFilterEnabled: prefs.dxKochFilterEnabled,
    sprintTargetMinutes: prefs.sprintTargetMinutes,
    sprintRemainingSec: prefs.sprintTargetMinutes * 60,
    sprintActive: false,
    sprintDrillsCompleted: 0,
    sprintExpiredPendingPrompt: false,
    sprintStopPromptVisible: false,
    score: null,
    unlockedNextLesson: false,
    savingSession: false,
    previewingChar: null,
    previewingPhrase: null,
    toneActive: false,
  };
}

function chunkString(raw: string, size: number): string {
  if (size <= 0) return raw;
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i += size) {
    parts.push(raw.slice(i, i + size));
  }
  return parts.join(' ');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function isDxBurstInteractiveMode(state: DrillUiState): boolean {
  return (
    state.drillTrack !== 'KOCH' &&
    (state.copyMode === 'TAP_PAD' || state.copyMode === 'INSTANT_ECHO')
  );
}

export function useAdhditController() {
  const [loaded, setLoaded] = useState(false);
  const [profile, setProfile] = useState<UserProgressDoc>(() => createDefaultProgress());
  const [sessions, setSessions] = useState<PracticeSessionDoc[]>([]);
  const [operatorPrefs, setOperatorPrefs] = useState<BackupOperatorPrefs>(() =>
    createDefaultOperatorPrefs(),
  );
  const [drillState, setDrillState] = useState<DrillUiState>(() =>
    makeInitialDrillState(createDefaultOperatorPrefs()),
  );
  const [qsoState, setQsoState] = useState<QsoUiState>({
    flowMode: 'MIXED',
    activeStation: null,
    step: 'COPY_CALLSIGN',
    callsignInput: '',
    exchangeInput: '',
    lastResult: null,
    qsosLogged: 0,
    cleanQsos: 0,
    toneActive: false,
  });
  const [keyerState, setKeyerState] = useState<KeyerUiState>({
    mode: 'IAMBIC',
    paddlesReversed: false,
    promptDeck: 'KOCH',
    prompts: promptsForDeck('KOCH', 1),
    promptIndex: 0,
    currentSymbols: '',
    decodedText: '',
    lastTimingFeedback: null,
    keyDown: false,
    ditPaddleHeld: false,
    dahPaddleHeld: false,
    promptMatched: false,
  });
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const audioRef = useRef<MorseAudioEngine | null>(null);
  const speechRef = useRef<CwSpeechAnnouncer | null>(null);
  if (!audioRef.current) audioRef.current = new MorseAudioEngine();
  if (!speechRef.current) speechRef.current = new CwSpeechAnnouncer();

  const profileRef = useRef(profile);
  const sessionsRef = useRef(sessions);
  const prefsRef = useRef(operatorPrefs);
  const drillRef = useRef(drillState);
  const qsoRef = useRef(qsoState);
  const keyerRef = useRef(keyerState);

  profileRef.current = profile;
  sessionsRef.current = sessions;
  prefsRef.current = operatorPrefs;
  drillRef.current = drillState;
  qsoRef.current = qsoState;
  keyerRef.current = keyerState;

  const drillRunIdRef = useRef(0);
  const elapsedTimerRef = useRef<number | null>(null);
  const sprintTimerRef = useRef<number | null>(null);
  const charCommitTimerRef = useRef<number | null>(null);
  const wordSpaceTimerRef = useRef<number | null>(null);
  const straightKeyDownAtRef = useRef<number>(0);
  const keyerActiveRef = useRef(false);

  // Sync theme class + theme-color meta tag
  useEffect(() => {
    const html = document.documentElement;
    if (operatorPrefs.darkThemeEnabled) {
      html.classList.add('dark');
      html.classList.remove('light');
    } else {
      html.classList.add('light');
      html.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        operatorPrefs.darkThemeEnabled ? '#0B0F14' : '#F7F5F0',
      );
    }
  }, [operatorPrefs.darkThemeEnabled]);

  // Initial load from IndexedDB / localStorage
  useEffect(() => {
    let mounted = true;
    void loadAppState().then((stored) => {
      if (!mounted) return;
      setProfile(stored.progress);
      setSessions(stored.sessions);
      setOperatorPrefs(stored.operatorPrefs);
      setDrillState(makeInitialDrillState(stored.operatorPrefs));
      setKeyerState((prev) => ({
        ...prev,
        paddlesReversed: stored.operatorPrefs.paddlesReversed,
        prompts: promptsForDeck(prev.promptDeck, stored.progress.currentLesson),
      }));
      setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-dismiss snackbar banner after 3.5s
  useEffect(() => {
    if (!bannerMessage) return;
    const id = window.setTimeout(() => setBannerMessage(null), 3500);
    return () => window.clearTimeout(id);
  }, [bannerMessage]);

  const stopAllTimersAndAudio = useCallback(() => {
    drillRunIdRef.current++;
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
    audioRef.current?.stopImmediately();
    speechRef.current?.stop();
  }, []);

  const persistPrefs = useCallback((patch: Partial<BackupOperatorPrefs>) => {
    setOperatorPrefs((prev) => {
      const next = { ...prev, ...patch };
      prefsRef.current = next;
      void saveOperatorPrefs(next);
      return next;
    });
  }, []);

  const persistProfile = useCallback((updater: (prev: UserProgressDoc) => UserProgressDoc) => {
    setProfile((prev) => {
      const next = updater(prev);
      profileRef.current = next;
      void saveProgress(next);
      return next;
    });
  }, []);

  const recordSessionAndProgress = useCallback(
    (params: {
      lessonNumber: number;
      charWpm: number;
      effWpm: number;
      groupLength: number;
      copyMode: CopyMode;
      accuracyPercent: number;
      passedLesson: boolean;
      totalChars: number;
      correctChars: number;
      durationSec: number;
      sentText: string;
      copiedText: string;
      weakChars: string[];
    }) => {
      const now = Date.now();
      const safeCharWpm = clamp(params.charWpm, 5, 60);
      const safeEffWpm = clamp(params.effWpm, 5, safeCharWpm);
      const safeTotalChars = clamp(params.totalChars, 1, 2000);
      const safeCorrectChars = clamp(params.correctChars, 0, safeTotalChars);
      const newSession: PracticeSessionDoc = {
        id: `session_${now}_${Math.random().toString(36).slice(2, 7)}`,
        userId: 'local_operator',
        lessonNumber: clamp(params.lessonNumber, MIN_LESSON, MAX_LESSON),
        charWpm: safeCharWpm,
        effWpm: safeEffWpm,
        groupLength: clamp(params.groupLength, 0, 5),
        copyMode: params.copyMode,
        accuracyPercent: clamp(params.accuracyPercent, 0, 100),
        passedLesson: params.passedLesson,
        totalChars: safeTotalChars,
        correctChars: safeCorrectChars,
        durationSec: clamp(params.durationSec, 1, 600),
        sentText: params.sentText.slice(0, 1200) || 'K',
        copiedText: params.copiedText.slice(0, 1200),
        weakChars: params.weakChars
          .map((w) => w.slice(0, 4))
          .filter((w) => w.length > 0)
          .slice(0, 10),
        createdAt: now,
      };

      setSessions((prev) => {
        const next = [newSession, ...prev].slice(0, 500);
        sessionsRef.current = next;
        void saveSessions(next);
        return next;
      });

      persistProfile((prev) => {
        const nextUnlocked = params.passedLesson
          ? Math.max(prev.highestUnlockedLesson, Math.min(MAX_LESSON, params.lessonNumber + 1))
          : Math.max(prev.highestUnlockedLesson, params.lessonNumber);
        return {
          ...prev,
          highestUnlockedLesson: clamp(nextUnlocked, MIN_LESSON, MAX_LESSON),
          totalSessions: Math.min(1_000_000, prev.totalSessions + 1),
          totalCharsCopied: Math.min(100_000_000, prev.totalCharsCopied + safeTotalChars),
          updatedAt: now,
        };
      });
    },
    [persistProfile],
  );

  // --- Sprint Timer ---

  const ensureSprintTimerRunning = useCallback(() => {
    const state = drillRef.current;
    if (state.sprintTargetMinutes <= 0) return;
    if (sprintTimerRef.current !== null) return;

    const initialRem =
      state.sprintRemainingSec > 0
        ? state.sprintRemainingSec
        : state.sprintTargetMinutes * 60;

    setDrillState((prev) => ({
      ...prev,
      sprintActive: true,
      sprintRemainingSec: initialRem,
      sprintExpiredPendingPrompt: false,
      sprintStopPromptVisible: false,
    }));

    sprintTimerRef.current = window.setInterval(() => {
      setDrillState((prev) => {
        if (!prev.sprintActive || prev.sprintTargetMinutes <= 0) {
          if (sprintTimerRef.current !== null) {
            window.clearInterval(sprintTimerRef.current);
            sprintTimerRef.current = null;
          }
          return prev;
        }
        const nextRem = Math.max(0, prev.sprintRemainingSec - 1);
        if (nextRem === 0) {
          if (sprintTimerRef.current !== null) {
            window.clearInterval(sprintTimerRef.current);
            sprintTimerRef.current = null;
          }
          const inLiveAudio = prev.phase === 'RUNNING' || prev.phase === 'COUNTDOWN';
          return {
            ...prev,
            sprintRemainingSec: 0,
            sprintActive: false,
            sprintExpiredPendingPrompt: inLiveAudio,
            sprintStopPromptVisible: !inLiveAudio,
          };
        }
        return { ...prev, sprintRemainingSec: nextRem };
      });
    }, 1000);
  }, []);

  const setSprintDurationMinutes = useCallback(
    (minutes: number) => {
      const safe = minutes <= 0 ? 0 : clamp(minutes, 1, 15);
      persistPrefs({ sprintTargetMinutes: safe });
      if (sprintTimerRef.current !== null) {
        window.clearInterval(sprintTimerRef.current);
        sprintTimerRef.current = null;
      }
      setDrillState((prev) => ({
        ...prev,
        sprintTargetMinutes: safe,
        sprintRemainingSec: safe * 60,
        sprintActive: false,
        sprintDrillsCompleted: 0,
        sprintExpiredPendingPrompt: false,
        sprintStopPromptVisible: false,
      }));
    },
    [persistPrefs],
  );

  // --- Keyer Helpers ---

  const clearKeyerTimers = useCallback(() => {
    if (charCommitTimerRef.current !== null) {
      window.clearTimeout(charCommitTimerRef.current);
      charCommitTimerRef.current = null;
    }
    if (wordSpaceTimerRef.current !== null) {
      window.clearTimeout(wordSpaceTimerRef.current);
      wordSpaceTimerRef.current = null;
    }
  }, []);

  const commitKeyerSymbols = useCallback(() => {
    setKeyerState((prev) => {
      if (!prev.currentSymbols) return prev;
      const decoded = decodeSymbols(prev.currentSymbols) ?? '?';
      const updatedText = (prev.decodedText + decoded).slice(-120);
      const activePrompt = prev.prompts[prev.promptIndex];
      let matched = false;
      if (activePrompt && activePrompt.trim().length > 0) {
        const normPrompt = normalizeMorseText(activePrompt);
        const normDecoded = normalizeMorseText(updatedText);
        matched = normPrompt.length > 0 && normDecoded.endsWith(normPrompt);
      }
      return {
        ...prev,
        currentSymbols: '',
        decodedText: updatedText,
        promptMatched: prev.promptMatched || matched,
      };
    });
  }, []);

  const scheduleKeyerCharacterCommit = useCallback(
    (charWpm: number) => {
      const ditMs = ditMsForWpm(charWpm);
      clearKeyerTimers();
      charCommitTimerRef.current = window.setTimeout(() => {
        commitKeyerSymbols();
        wordSpaceTimerRef.current = window.setTimeout(() => {
          setKeyerState((prev) => {
            if (prev.decodedText.length > 0 && !prev.decodedText.endsWith(' ')) {
              return { ...prev, decodedText: (prev.decodedText + ' ').slice(-120) };
            }
            return prev;
          });
        }, Math.max(280, Math.round(ditMs * 4.2)));
      }, Math.max(160, Math.round(ditMs * 2.9)));
    },
    [clearKeyerTimers, commitKeyerSymbols],
  );

  const exitKeyerSession = useCallback(() => {
    clearKeyerTimers();
    if (keyerActiveRef.current) {
      keyerActiveRef.current = false;
      audioRef.current?.stopLiveKeyer();
    }
    setKeyerState((prev) => ({
      ...prev,
      keyDown: false,
      ditPaddleHeld: false,
      dahPaddleHeld: false,
    }));
  }, [clearKeyerTimers]);

  const stopQso = useCallback(() => {
    const active = qsoRef.current.activeStation !== null || qsoRef.current.toneActive;
    if (active) {
      audioRef.current?.stopImmediately();
      setQsoState((prev) => ({ ...prev, activeStation: null, toneActive: false }));
    }
  }, []);

  const shutdownOnAir = useCallback(() => {
    stopQso();
    exitKeyerSession();
  }, [exitKeyerSession, stopQso]);

  // --- Settings & Preferences Actions ---

  const toggleTheme = useCallback(
    (dark: boolean) => {
      persistPrefs({ darkThemeEnabled: dark });
    },
    [persistPrefs],
  );

  const toggleAdaptiveProtection = useCallback(
    (enabled: boolean) => {
      persistPrefs({ adaptiveProtectionEnabled: enabled });
      setDrillState((prev) => ({ ...prev, adaptiveProtectionEnabled: enabled }));
    },
    [persistPrefs],
  );

  const toggleDxKochFilter = useCallback(
    (enabled: boolean) => {
      persistPrefs({ dxKochFilterEnabled: enabled });
      setDrillState((prev) => ({ ...prev, dxKochFilterEnabled: enabled }));
    },
    [persistPrefs],
  );

  const toggleShadowSpokenReveal = useCallback(
    (enabled: boolean) => {
      if (!enabled) speechRef.current?.stop();
      persistPrefs({ shadowSpokenRevealEnabled: enabled });
      setDrillState((prev) => ({ ...prev, shadowSpokenRevealEnabled: enabled }));
    },
    [persistPrefs],
  );

  const setShadowDelay = useCallback(
    (delayMs: number) => {
      const safe = clamp(delayMs, 400, 1800);
      persistPrefs({ shadowDelayMs: safe });
      setDrillState((prev) => ({ ...prev, shadowDelayMs: safe }));
    },
    [persistPrefs],
  );

  const setQrnNoiseLevel = useCallback(
    (level: number) => {
      const safe = clamp(level, 0, 0.25);
      persistPrefs({ qrnLevel: safe });
      setDrillState((prev) => ({
        ...prev,
        hfConfig: { ...prev.hfConfig, qrnLevel: safe },
      }));
    },
    [persistPrefs],
  );

  const toggleQsbFading = useCallback(
    (enabled: boolean) => {
      persistPrefs({ qsbFading: enabled });
      setDrillState((prev) => ({
        ...prev,
        hfConfig: { ...prev.hfConfig, qsbFading: enabled },
      }));
    },
    [persistPrefs],
  );

  const togglePitchDrift = useCallback(
    (enabled: boolean) => {
      const drift = enabled ? 55 : 0;
      persistPrefs({ pitchDriftHz: drift });
      setDrillState((prev) => ({
        ...prev,
        hfConfig: { ...prev.hfConfig, pitchDriftHz: drift },
      }));
    },
    [persistPrefs],
  );

  const selectLesson = useCallback(
    (lessonNumber: number) => {
      const clamped = clamp(lessonNumber, MIN_LESSON, MAX_LESSON);
      setDrillState((prev) => ({ ...prev, drillTrack: 'KOCH' }));
      persistProfile((prev) => ({
        ...prev,
        currentLesson: clamped,
        highestUnlockedLesson: Math.max(prev.highestUnlockedLesson, clamped),
        updatedAt: Date.now(),
      }));
    },
    [persistProfile],
  );

  const updateSpeedAndFormat = useCallback(
    (patch: {
      charWpm?: number;
      effWpm?: number;
      toneHz?: number;
      groupLength?: number;
      drillDurationSec?: number;
      copyMode?: CopyMode;
      padLayout?: PadLayout;
      extraWordSpacing?: number;
    }) => {
      persistProfile((prev) => {
        const safeChar = clamp(patch.charWpm ?? prev.charWpm, 5, 60);
        const safeEff = clamp(patch.effWpm ?? prev.effWpm, 5, safeChar);
        const next: UserProgressDoc = {
          ...prev,
          charWpm: safeChar,
          effWpm: safeEff,
          toneHz: clamp(patch.toneHz ?? prev.toneHz, 300, 1200),
          groupLength: clamp(patch.groupLength ?? prev.groupLength, 0, 5),
          drillDurationSec: clamp(patch.drillDurationSec ?? prev.drillDurationSec, 15, 300),
          copyMode: patch.copyMode ?? prev.copyMode,
          padLayout: patch.padLayout ?? prev.padLayout,
          extraWordSpacing: clamp(patch.extraWordSpacing ?? prev.extraWordSpacing, 0, 3),
          updatedAt: Date.now(),
        };
        if (keyerActiveRef.current) {
          audioRef.current?.updateLiveKeyerConfig({
            toneHz: next.toneHz,
            ditMs: ditMsForWpm(next.charWpm),
          });
        }
        return next;
      });
    },
    [persistProfile],
  );

  // --- Preview Audio ---

  const previewCharacter = useCallback((ch: string) => {
    const phase = drillRef.current.phase;
    if (phase === 'RUNNING' || phase === 'COUNTDOWN') return;
    const p = profileRef.current;
    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();
    setDrillState((prev) => ({ ...prev, previewingChar: ch, previewingPhrase: null }));
    void audioRef.current
      ?.playText({
        text: ch,
        charWpm: p.charWpm,
        effWpm: p.effWpm,
        toneHz: p.toneHz,
        extraWordSpacing: p.extraWordSpacing,
        onToneChanged: (active) => {
          if (drillRunIdRef.current === runId) {
            setDrillState((prev) => ({ ...prev, toneActive: active }));
          }
        },
      })
      .finally(() => {
        if (drillRunIdRef.current === runId) {
          setDrillState((prev) => ({
            ...prev,
            previewingChar: null,
            toneActive: false,
          }));
        }
      });
  }, []);

  const previewPhrase = useCallback((phrase: string) => {
    const phase = drillRef.current.phase;
    if (phase === 'RUNNING' || phase === 'COUNTDOWN') return;
    const p = profileRef.current;
    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();
    setDrillState((prev) => ({ ...prev, previewingPhrase: phrase, previewingChar: null }));
    void audioRef.current
      ?.playText({
        text: phrase,
        charWpm: p.charWpm,
        effWpm: p.effWpm,
        toneHz: p.toneHz,
        extraWordSpacing: p.extraWordSpacing,
        onToneChanged: (active) => {
          if (drillRunIdRef.current === runId) {
            setDrillState((prev) => ({ ...prev, toneActive: active }));
          }
        },
      })
      .finally(() => {
        if (drillRunIdRef.current === runId) {
          setDrillState((prev) => ({
            ...prev,
            previewingPhrase: null,
            toneActive: false,
          }));
        }
      });
  }, []);

  const previewTestTone = useCallback((toneHz: number) => {
    if (drillRef.current.phase === 'RUNNING') return;
    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();
    setDrillState((prev) => ({ ...prev, toneActive: true }));
    void audioRef.current?.playTestTone(toneHz).finally(() => {
      if (drillRunIdRef.current === runId) {
        setDrillState((prev) => ({ ...prev, toneActive: false }));
      }
    });
  }, []);

  // --- Drill Runners ---

  const playCurrentDxBurst = useCallback(async (runId: number) => {
    const state = drillRef.current;
    const burst = state.groups[state.burstIndex];
    if (!burst || drillRunIdRef.current !== runId) return;
    await audioRef.current?.playText({
      text: burst,
      charWpm: state.charWpm,
      effWpm: state.effWpm,
      toneHz: state.toneHz,
      extraWordSpacing: state.extraWordSpacing,
      leadInSilenceMs: 90,
      hfConfig: state.hfConfig,
      onToneChanged: (active) => {
        if (drillRunIdRef.current === runId) {
          setDrillState((prev) => ({ ...prev, toneActive: active }));
        }
      },
    });
  }, []);

  const playCurrentEchoChar = useCallback(async (runId: number) => {
    const state = drillRef.current;
    const chStr = state.groups[state.echoIndex];
    if (!chStr || drillRunIdRef.current !== runId) return;
    await audioRef.current?.playText({
      text: chStr,
      charWpm: state.charWpm,
      effWpm: state.effWpm,
      toneHz: state.toneHz,
      extraWordSpacing: state.extraWordSpacing,
      leadInSilenceMs: 70,
      hfConfig: state.hfConfig,
      onToneChanged: (active) => {
        if (drillRunIdRef.current === runId) {
          setDrillState((prev) => ({ ...prev, toneActive: active }));
        }
      },
    });
  }, []);

  const playCurrentHeadCopyGroup = useCallback(async (runId: number) => {
    const state = drillRef.current;
    const group = state.groups[state.headCopyIndex];
    if (!group || drillRunIdRef.current !== runId) return;
    await audioRef.current?.playText({
      text: group,
      charWpm: state.charWpm,
      effWpm: state.effWpm,
      toneHz: state.toneHz,
      extraWordSpacing: state.extraWordSpacing,
      hfConfig: state.hfConfig,
      onToneChanged: (active) => {
        if (drillRunIdRef.current === runId) {
          setDrillState((prev) => ({ ...prev, toneActive: active }));
        }
      },
    });
  }, []);

  const runShadowingLoop = useCallback(async (runId: number) => {
    while (
      drillRunIdRef.current === runId &&
      drillRef.current.phase === 'RUNNING' &&
      drillRef.current.copyMode === 'SHADOWING'
    ) {
      if (drillRef.current.shadowPaused) {
        await sleep(120);
        continue;
      }
      const state = drillRef.current;
      const group = state.groups[state.shadowIndex];
      if (!group) {
        setDrillState((prev) => ({ ...prev, audioFinished: true, toneActive: false }));
        return;
      }
      setDrillState((prev) => ({ ...prev, shadowRevealed: false }));
      await audioRef.current?.playText({
        text: group,
        charWpm: state.charWpm,
        effWpm: state.effWpm,
        toneHz: state.toneHz,
        extraWordSpacing: state.extraWordSpacing,
        leadInSilenceMs: 120,
        hfConfig: state.hfConfig,
        onToneChanged: (active) => {
          if (drillRunIdRef.current === runId) {
            setDrillState((prev) => ({ ...prev, toneActive: active }));
          }
        },
      });
      if (drillRunIdRef.current !== runId || drillRef.current.phase !== 'RUNNING') return;

      await sleep(drillRef.current.shadowDelayMs);
      if (drillRunIdRef.current !== runId || drillRef.current.phase !== 'RUNNING') return;
      while (drillRef.current.shadowPaused && drillRunIdRef.current === runId) {
        await sleep(120);
      }
      if (drillRunIdRef.current !== runId || drillRef.current.phase !== 'RUNNING') return;

      setDrillState((prev) => ({ ...prev, shadowRevealed: true }));
      const spoken = drillRef.current.shadowSpokenRevealEnabled;
      if (spoken) {
        speechRef.current?.speakReveal(group);
      }
      const holdMs =
        spoken && group.length > 3
          ? 1750
          : spoken
            ? 1250
            : state.drillTrack === 'KOCH'
              ? 900
              : 1250;
      await sleep(holdMs);
      if (drillRunIdRef.current !== runId || drillRef.current.phase !== 'RUNNING') return;

      const nextIdx = drillRef.current.shadowIndex + 1;
      if (nextIdx >= drillRef.current.groups.length) {
        setDrillState((prev) => ({ ...prev, audioFinished: true, toneActive: false }));
        return;
      }
      setDrillState((prev) => ({ ...prev, shadowIndex: nextIdx, shadowRevealed: false }));
    }
  }, []);

  const finishAndGradeDrill = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING') return;
    stopAllTimersAndAudio();

    if (state.copyMode === 'SHADOWING') {
      const completed = state.groups.slice(
        0,
        Math.min(state.shadowIndex + 1, state.groups.length),
      );
      const shadowScore = scoreHeadCopy(
        completed,
        completed.map(() => true),
      );
      setDrillState((prev) => ({
        ...prev,
        phase: 'REVIEW',
        score: shadowScore,
        unlockedNextLesson: false,
        savingSession: false,
        toneActive: false,
        sprintDrillsCompleted: prev.sprintDrillsCompleted + 1,
        sprintStopPromptVisible:
          prev.sprintExpiredPendingPrompt || prev.sprintStopPromptVisible,
        sprintExpiredPendingPrompt: false,
      }));
      return;
    }

    const sentFull = state.groups.join(' ');
    let score: DrillScore;
    if (state.copyMode === 'HEAD_COPY') {
      const evaluated = state.groups.slice(0, Math.max(1, state.headCopyResults.length));
      score = scoreHeadCopy(evaluated, state.headCopyResults);
    } else if (isDxBurstInteractiveMode(state)) {
      const evaluatedCount = Math.max(1, state.burstCopiedHistory.length);
      const sentSub = state.groups.slice(0, evaluatedCount).join(' ');
      const copiedSub = (
        state.burstCopiedHistory.length > 0
          ? state.burstCopiedHistory
          : [state.burstInput]
      ).join(' ');
      score = scoreMorseCopy(sentSub, copiedSub);
    } else if (state.copyMode === 'INSTANT_ECHO') {
      const answeredCount = Math.max(1, state.echoAnswers.length);
      const sentSub = state.groups.slice(0, answeredCount).join('');
      const copiedSub = state.echoAnswers.map((c) => c ?? '').join('');
      score = scoreMorseCopy(sentSub, copiedSub);
    } else {
      score = scoreMorseCopy(
        gradedPortion(state.groups, state.playback.totalCharsPlayed, state.audioFinished),
        state.copiedInput,
      );
    }

    const p = profileRef.current;
    const passedKochAdvance = state.drillTrack === 'KOCH' && score.passedLesson;
    const unlockedNew =
      passedKochAdvance &&
      state.lessonNumber >= p.highestUnlockedLesson &&
      state.lessonNumber < MAX_LESSON;

    const copiedDisplay =
      state.copyMode === 'HEAD_COPY'
        ? `${state.headCopyResults.filter(Boolean).length}/${state.headCopyResults.length} bursts head-copied`
        : isDxBurstInteractiveMode(state)
          ? (state.burstCopiedHistory.length > 0
              ? state.burstCopiedHistory
              : [state.burstInput]
            ).join(' ')
          : state.copiedInput;

    setDrillState((prev) => ({
      ...prev,
      phase: 'REVIEW',
      score,
      unlockedNextLesson: unlockedNew,
      savingSession: false,
      toneActive: false,
      sprintDrillsCompleted: prev.sprintDrillsCompleted + 1,
      sprintStopPromptVisible:
        prev.sprintExpiredPendingPrompt || prev.sprintStopPromptVisible,
      sprintExpiredPendingPrompt: false,
    }));

    recordSessionAndProgress({
      lessonNumber: state.lessonNumber,
      charWpm: state.charWpm,
      effWpm: state.effWpm,
      groupLength: state.groupLength,
      copyMode: state.copyMode,
      accuracyPercent: score.accuracyPercent,
      passedLesson: passedKochAdvance,
      totalChars: Math.max(1, score.totalChars),
      correctChars: score.correctChars,
      durationSec: Math.max(1, state.elapsedSec),
      sentText: sentFull,
      copiedText: copiedDisplay,
      weakChars: score.weakChars,
    });
  }, [recordSessionAndProgress, stopAllTimersAndAudio]);

  const startDrill = useCallback(
    (explicitFocusChars: string[] = [], overrideTrack?: DrillTrack) => {
      // Unlock Web Audio synchronously within user click gesture
      void audioRef.current?.unlock();

      const p = profileRef.current;
      const prevState = drillRef.current;
      const track = overrideTrack ?? prevState.drillTrack;
      const lesson = clamp(p.currentLesson, MIN_LESSON, MAX_LESSON);
      const charWpm = clamp(p.charWpm, 5, 60);
      const baseEffWpm = clamp(p.effWpm, 5, charWpm);
      const toneHz = clamp(p.toneHz, 300, 1200);
      const baseGroupLength = clamp(p.groupLength, 0, 5);
      const durationSec = clamp(p.drillDurationSec, 15, 300);
      const baseExtraSpacing = clamp(p.extraWordSpacing, 0, 3);
      const copyMode = p.copyMode;
      const adaptiveEnabled = prevState.adaptiveProtectionEnabled;

      const initialPlan: AdaptiveOverloadPlan =
        track === 'KOCH'
          ? buildPlanForLesson({
              lesson,
              baseCharWpm: charWpm,
              baseEffWpm,
              baseExtraWordSpacing: baseExtraSpacing,
              baseGroupLength,
              recentSessions: sessionsRef.current,
              explicitFocusChars,
              adaptiveEnabled,
            })
          : {
              stepBackLevel: 0,
              targetEffWpm: baseEffWpm,
              effectiveEffWpm: baseEffWpm,
              targetExtraWordSpacing: baseExtraSpacing,
              effectiveExtraWordSpacing: baseExtraSpacing,
              adaptiveGroupLength: 0,
              focusChars: [],
              statusSummary: null,
            };

      const effWpm = initialPlan.effectiveEffWpm;
      const extraSpacing = initialPlan.effectiveExtraWordSpacing;
      const effectiveGroupLength =
        track !== 'KOCH'
          ? 0
          : copyMode === 'INSTANT_ECHO'
            ? 1
            : copyMode === 'SHADOWING'
              ? clamp(initialPlan.adaptiveGroupLength || 2, 1, 2)
              : initialPlan.adaptiveGroupLength;

      const modeAdjustedPlan: AdaptiveOverloadPlan = {
        ...initialPlan,
        adaptiveGroupLength: effectiveGroupLength,
      };
      const kochFilterLesson = prevState.dxKochFilterEnabled ? lesson : null;

      let generated: string[];
      if (track !== 'KOCH') {
        generated = generateBursts({
          track,
          count: 12,
          kochFilterLesson,
        });
      } else {
        const raw = generateAdaptiveKochGroups({
          lesson,
          charWpm,
          plan: modeAdjustedPlan,
          durationSec:
            copyMode === 'HEAD_COPY'
              ? Math.min(durationSec, 45)
              : copyMode === 'INSTANT_ECHO' || copyMode === 'SHADOWING'
                ? Math.min(durationSec, 60)
                : durationSec,
        });
        if (copyMode === 'HEAD_COPY') {
          generated = raw.slice(0, 12);
        } else if (copyMode === 'INSTANT_ECHO') {
          generated = raw.slice(0, 24);
        } else if (copyMode === 'SHADOWING') {
          generated = raw.slice(0, 20);
        } else {
          generated = raw;
        }
      }

      const initialBurstKeypad =
        track !== 'KOCH' && generated.length > 0
          ? buildBurstKeypadChars({
              activeBurst: generated[0],
              track,
              kochFilterLesson,
            })
          : [];

      const estimatedSec = estimateTotalSeconds(generated, charWpm, effWpm, extraSpacing);

      shutdownOnAir();
      stopAllTimersAndAudio();
      const runId = ++drillRunIdRef.current;

      const nextState: DrillUiState = {
        ...makeInitialDrillState(prefsRef.current),
        phase: 'COUNTDOWN',
        drillTrack: track,
        lessonNumber: lesson,
        groups: generated,
        copyMode,
        groupLength: effectiveGroupLength,
        charWpm,
        effWpm,
        toneHz,
        extraWordSpacing: extraSpacing,
        countdownValue: 3,
        estimatedTotalSec: estimatedSec,
        burstKeypadChars: initialBurstKeypad,
        adaptiveProtectionEnabled: adaptiveEnabled,
        adaptivePlan: modeAdjustedPlan,
        hfConfig: prevState.hfConfig,
        dxKochFilterEnabled: prevState.dxKochFilterEnabled,
        shadowDelayMs: prevState.shadowDelayMs,
        shadowSpokenRevealEnabled: prevState.shadowSpokenRevealEnabled,
        sprintTargetMinutes: prevState.sprintTargetMinutes,
        sprintRemainingSec:
          prevState.sprintActive && prevState.sprintRemainingSec > 0
            ? prevState.sprintRemainingSec
            : prevState.sprintTargetMinutes * 60,
        sprintActive: prevState.sprintActive,
        sprintDrillsCompleted: prevState.sprintDrillsCompleted,
      };
      drillRef.current = nextState;
      setDrillState(nextState);

      if (prevState.sprintTargetMinutes > 0) {
        ensureSprintTimerRunning();
      }

      void (async () => {
        for (let count = 3; count >= 1; count--) {
          if (drillRunIdRef.current !== runId) return;
          setDrillState((prev) => ({ ...prev, countdownValue: count }));
          await sleep(550);
        }
        if (drillRunIdRef.current !== runId) return;

        setDrillState((prev) => ({ ...prev, phase: 'RUNNING', elapsedSec: 0 }));
        drillRef.current = { ...drillRef.current, phase: 'RUNNING', elapsedSec: 0 };

        // Runs for the whole drill: answers and replays bump drillRunIdRef, so it must not be
        // tied to runId. stopAllTimersAndAudio() clears it on finish, abort, and restart.
        elapsedTimerRef.current = window.setInterval(() => {
          setDrillState((prev) => ({ ...prev, elapsedSec: prev.elapsedSec + 1 }));
        }, 1000);

        if (copyMode === 'HEAD_COPY') {
          await playCurrentHeadCopyGroup(runId);
        } else if (copyMode === 'SHADOWING') {
          await runShadowingLoop(runId);
        } else if (
          track !== 'KOCH' &&
          (copyMode === 'TAP_PAD' || copyMode === 'INSTANT_ECHO')
        ) {
          await playCurrentDxBurst(runId);
        } else if (copyMode === 'INSTANT_ECHO') {
          await playCurrentEchoChar(runId);
        } else {
          await audioRef.current?.playGroups({
            groups: generated,
            charWpm,
            effWpm,
            toneHz,
            extraWordSpacing: extraSpacing,
            hfConfig: prevState.hfConfig,
            onTelemetry: (telemetry) => {
              if (drillRunIdRef.current === runId) {
                setDrillState((prev) => ({
                  ...prev,
                  playback: telemetry,
                  toneActive: telemetry.toneActive,
                }));
              }
            },
          });
          if (drillRunIdRef.current === runId) {
            setDrillState((prev) => ({
              ...prev,
              audioFinished: true,
              toneActive: false,
            }));
          }
        }
      })();
    },
    [
      ensureSprintTimerRunning,
      playCurrentDxBurst,
      playCurrentEchoChar,
      playCurrentHeadCopyGroup,
      runShadowingLoop,
      shutdownOnAir,
      stopAllTimersAndAudio,
    ],
  );

  const abortDrill = useCallback(() => {
    stopAllTimersAndAudio();
    setDrillState((prev) => ({
      ...makeInitialDrillState(prefsRef.current),
      phase: 'IDLE',
      drillTrack: prev.drillTrack,
      shadowDelayMs: prev.shadowDelayMs,
      shadowSpokenRevealEnabled: prev.shadowSpokenRevealEnabled,
      adaptiveProtectionEnabled: prev.adaptiveProtectionEnabled,
      hfConfig: prev.hfConfig,
      dxKochFilterEnabled: prev.dxKochFilterEnabled,
      sprintTargetMinutes: prev.sprintTargetMinutes,
      sprintRemainingSec: prev.sprintRemainingSec,
      sprintActive: prev.sprintActive,
      sprintDrillsCompleted: prev.sprintDrillsCompleted,
      sprintExpiredPendingPrompt: false,
      sprintStopPromptVisible:
        prev.sprintExpiredPendingPrompt || prev.sprintStopPromptVisible,
    }));
  }, [stopAllTimersAndAudio]);

  const dismissSprintStopAndRest = useCallback(() => {
    if (sprintTimerRef.current !== null) {
      window.clearInterval(sprintTimerRef.current);
      sprintTimerRef.current = null;
    }
    const targetMin = drillRef.current.sprintTargetMinutes;
    setDrillState((prev) => ({
      ...prev,
      sprintActive: false,
      sprintRemainingSec: targetMin * 60,
      sprintDrillsCompleted: 0,
      sprintExpiredPendingPrompt: false,
      sprintStopPromptVisible: false,
    }));
    if (drillRef.current.phase !== 'IDLE') {
      abortDrill();
    }
  }, [abortDrill]);

  const extendSprintMinutes = useCallback(
    (extraMinutes = 3) => {
      const extraSec = clamp(extraMinutes, 1, 5) * 60;
      setDrillState((prev) => ({
        ...prev,
        sprintRemainingSec: extraSec,
        sprintActive: true,
        sprintExpiredPendingPrompt: false,
        sprintStopPromptVisible: false,
      }));
      drillRef.current = {
        ...drillRef.current,
        sprintRemainingSec: extraSec,
        sprintActive: true,
      };
      ensureSprintTimerRunning();
    },
    [ensureSprintTimerRunning],
  );

  // --- Interactive Drill Actions ---

  const verifyCurrentDxBurst = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING' || state.drillTrack === 'KOCH') return;
    if (state.burstFeedback !== null) return;

    const expected = state.groups[state.burstIndex];
    if (!expected) return;

    const actualClean = state.burstInput.trim().toUpperCase();
    const exactMatch =
      normalizeMorseText(expected) === normalizeMorseText(actualClean);
    const updatedHistory = [...state.burstCopiedHistory, actualClean];
    const nextStreak = exactMatch ? state.echoStreak + 1 : 0;
    const updatedOutcomes = [...state.recentAttemptOutcomes, exactMatch].slice(-8);

    const nextPlan = state.adaptiveProtectionEnabled
      ? updateLivePlan({
          current: state.adaptivePlan,
          baseCharWpm: state.charWpm,
          recentOutcomes: updatedOutcomes,
          currentStreak: nextStreak,
          lastExpected: [...expected].find((c) => c in MORSE_TABLE) ?? 'K',
          lastTapped: null,
          unlockedChars: KOCH_SEQUENCE,
        })
      : state.adaptivePlan;

    const checked: Partial<DrillUiState> = {
      burstFeedback: { expected, actual: actualClean, exactMatch },
      burstCopiedHistory: updatedHistory,
      echoStreak: nextStreak,
      recentAttemptOutcomes: updatedOutcomes,
      adaptivePlan: nextPlan,
      effWpm: nextPlan.effectiveEffWpm,
      extraWordSpacing: nextPlan.effectiveExtraWordSpacing,
    };
    // Update the ref now so the feedback guards hold before the next render
    drillRef.current = { ...state, ...checked };
    setDrillState((prev) => ({ ...prev, ...checked }));

    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();
    void (async () => {
      await sleep(exactMatch ? 650 : 1250);
      if (drillRunIdRef.current !== runId) return;
      const cur = drillRef.current;
      const nextIdx = cur.burstIndex + 1;
      if (nextIdx >= cur.groups.length) {
        setDrillState((prev) => ({ ...prev, burstFeedback: null }));
        finishAndGradeDrill();
      } else {
        const nextBurst = cur.groups[nextIdx];
        const kochFilterLesson = cur.dxKochFilterEnabled ? cur.lessonNumber : null;
        const nextKeypad = buildBurstKeypadChars({
          activeBurst: nextBurst,
          track: cur.drillTrack,
          kochFilterLesson,
        });
        const updated = {
          ...cur,
          burstIndex: nextIdx,
          burstInput: '',
          burstFeedback: null,
          burstKeypadChars: nextKeypad,
        };
        drillRef.current = updated;
        setDrillState(updated);
        await playCurrentDxBurst(runId);
      }
    })();
  }, [finishAndGradeDrill, playCurrentDxBurst]);

  const submitEchoTap = useCallback(
    (ch: string | null) => {
      const state = drillRef.current;
      if (state.phase !== 'RUNNING' || state.copyMode !== 'INSTANT_ECHO') return;
      if (state.echoFeedback !== null) return;

      const expected = state.groups[state.echoIndex]?.[0];
      if (!expected) return;

      const tappedUpper = ch ? ch.toUpperCase() : null;
      const isCorrect = tappedUpper === expected;
      const updatedAnswers = [...state.echoAnswers, tappedUpper];
      const nextStreak = isCorrect ? state.echoStreak + 1 : 0;
      const updatedInput = (state.copiedInput + (tappedUpper ?? '·')).slice(0, 1100);
      const updatedOutcomes = [...state.recentAttemptOutcomes, isCorrect].slice(-8);

      const unlocked = charactersForLesson(state.lessonNumber);
      const nextPlan = state.adaptiveProtectionEnabled
        ? updateLivePlan({
            current: state.adaptivePlan,
            baseCharWpm: state.charWpm,
            recentOutcomes: updatedOutcomes,
            currentStreak: nextStreak,
            lastExpected: expected,
            lastTapped: tappedUpper,
            unlockedChars: unlocked,
          })
        : state.adaptivePlan;

      let updatedGroups = state.groups;
      if (state.adaptiveProtectionEnabled && !isCorrect && nextPlan.stepBackLevel > 0) {
        const remainingCount = Math.max(0, state.groups.length - (state.echoIndex + 1));
        const injectCount = Math.min(4, remainingCount);
        if (injectCount > 0) {
          const injected = buildLiveContrastInjection({
            focusChars: nextPlan.focusChars,
            unlockedChars: unlocked,
            count: injectCount,
          });
          updatedGroups = [
            ...state.groups.slice(0, state.echoIndex + 1),
            ...injected,
            ...state.groups.slice(state.echoIndex + 1 + injectCount),
          ];
        }
      }

      const nextState: DrillUiState = {
        ...state,
        groups: updatedGroups,
        echoFeedback: { expected, tapped: tappedUpper, correct: isCorrect },
        echoStreak: nextStreak,
        echoAnswers: updatedAnswers,
        copiedInput: updatedInput,
        recentAttemptOutcomes: updatedOutcomes,
        adaptivePlan: nextPlan,
        effWpm: nextPlan.effectiveEffWpm,
        extraWordSpacing: nextPlan.effectiveExtraWordSpacing,
      };
      drillRef.current = nextState;
      setDrillState(nextState);

      const runId = ++drillRunIdRef.current;
      audioRef.current?.stopImmediately();
      void (async () => {
        await sleep(isCorrect ? 380 : 780);
        if (drillRunIdRef.current !== runId) return;
        const nextIdx = state.echoIndex + 1;
        if (nextIdx >= updatedGroups.length) {
          setDrillState((prev) => ({ ...prev, echoFeedback: null }));
          finishAndGradeDrill();
        } else {
          const advanced = {
            ...drillRef.current,
            echoIndex: nextIdx,
            echoFeedback: null,
          };
          drillRef.current = advanced;
          setDrillState(advanced);
          await playCurrentEchoChar(runId);
        }
      })();
    },
    [finishAndGradeDrill, playCurrentEchoChar],
  );

  const appendCopiedChar = useCallback(
    (ch: string) => {
      const state = drillRef.current;
      if (state.phase !== 'RUNNING') return;
      if (isDxBurstInteractiveMode(state)) {
        if (state.burstFeedback !== null) return;
        const nextInput = (state.burstInput + ch.toUpperCase()).slice(0, 18);
        drillRef.current = { ...state, burstInput: nextInput };
        setDrillState((prev) => ({ ...prev, burstInput: nextInput }));
        const expected = state.groups[state.burstIndex];
        if (expected && normalizeMorseText(nextInput) === normalizeMorseText(expected)) {
          verifyCurrentDxBurst();
        }
        return;
      }
      if (state.copyMode === 'INSTANT_ECHO') {
        submitEchoTap(ch);
        return;
      }
      setDrillState((prev) => {
        if (prev.copiedInput.length >= 1100) return prev;
        const clean = ch.toUpperCase();
        const next =
          prev.groupLength >= 1 && prev.groupLength <= 5
            ? chunkString(prev.copiedInput.replaceAll(' ', '') + clean, prev.groupLength)
            : prev.copiedInput + clean;
        return { ...prev, copiedInput: next };
      });
    },
    [submitEchoTap, verifyCurrentDxBurst],
  );

  const appendSpace = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING') return;
    if (isDxBurstInteractiveMode(state)) {
      if (
        state.burstFeedback !== null ||
        !state.burstInput ||
        state.burstInput.endsWith(' ')
      ) {
        return;
      }
      setDrillState((prev) => ({ ...prev, burstInput: prev.burstInput + ' ' }));
      return;
    }
    if (state.copyMode === 'INSTANT_ECHO') return;
    setDrillState((prev) =>
      !prev.copiedInput || prev.copiedInput.endsWith(' ')
        ? prev
        : { ...prev, copiedInput: prev.copiedInput + ' ' },
    );
  }, []);

  const appendMissedPlaceholder = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING') return;
    if (isDxBurstInteractiveMode(state)) {
      verifyCurrentDxBurst();
      return;
    }
    if (state.copyMode === 'INSTANT_ECHO') {
      submitEchoTap(null);
      return;
    }
    setDrillState((prev) => {
      if (prev.copiedInput.length >= 1100) return prev;
      const next =
        prev.groupLength >= 1 && prev.groupLength <= 5
          ? chunkString(prev.copiedInput.replaceAll(' ', '') + '·', prev.groupLength)
          : prev.copiedInput + '·';
      return { ...prev, copiedInput: next };
    });
  }, [submitEchoTap, verifyCurrentDxBurst]);

  const backspaceCopiedChar = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING') return;
    if (isDxBurstInteractiveMode(state)) {
      if (state.burstFeedback !== null || !state.burstInput) return;
      setDrillState((prev) => ({ ...prev, burstInput: prev.burstInput.slice(0, -1) }));
      return;
    }
    if (state.copyMode === 'INSTANT_ECHO') return;
    setDrillState((prev) => {
      if (!prev.copiedInput) return prev;
      const trimmed = prev.copiedInput.trimEnd();
      if (!trimmed) return { ...prev, copiedInput: '' };
      const dropped = trimmed.slice(0, -1);
      const formatted =
        prev.groupLength >= 1 && prev.groupLength <= 5
          ? chunkString(dropped.replaceAll(' ', ''), prev.groupLength)
          : dropped;
      return { ...prev, copiedInput: formatted };
    });
  }, []);

  const onKeyboardInputChanged = useCallback((text: string) => {
    if (drillRef.current.phase !== 'RUNNING') return;
    setDrillState((prev) => ({ ...prev, copiedInput: text.toUpperCase().slice(0, 1100) }));
  }, []);

  const toggleShadowPause = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING' || state.copyMode !== 'SHADOWING') return;
    const nextPaused = !state.shadowPaused;
    if (nextPaused) {
      audioRef.current?.stopImmediately();
      speechRef.current?.stop();
    }
    setDrillState((prev) => ({ ...prev, shadowPaused: nextPaused, toneActive: false }));
  }, []);

  const replayCurrentItem = useCallback(() => {
    const state = drillRef.current;
    if (state.phase !== 'RUNNING') return;
    // While feedback shows, the advance to the next item is pending on the current run id.
    // Replaying here would cancel it and leave the drill stuck.
    if (state.echoFeedback !== null || state.burstFeedback !== null) return;
    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();

    if (state.copyMode === 'HEAD_COPY') {
      void playCurrentHeadCopyGroup(runId);
    } else if (state.copyMode === 'SHADOWING') {
      setDrillState((prev) => ({ ...prev, shadowPaused: false, shadowRevealed: false }));
      void runShadowingLoop(runId);
    } else if (isDxBurstInteractiveMode(state)) {
      void playCurrentDxBurst(runId);
    } else if (state.copyMode === 'INSTANT_ECHO') {
      void playCurrentEchoChar(runId);
    } else {
      const targetIndex = clamp(
        state.playback.groupIndex,
        0,
        Math.max(0, state.groups.length - 1),
      );
      const remaining = state.groups.slice(targetIndex);
      if (remaining.length === 0) return;
      const priorChars = state.groups
        .slice(0, targetIndex)
        .reduce((sum, g) => sum + normalizeMorseText(g).length, 0);
      void audioRef.current
        ?.playGroups({
          groups: remaining,
          charWpm: state.charWpm,
          effWpm: state.effWpm,
          toneHz: state.toneHz,
          extraWordSpacing: state.extraWordSpacing,
          leadInSilenceMs: 200,
          hfConfig: state.hfConfig,
          onTelemetry: (telemetry) => {
            if (drillRunIdRef.current === runId) {
              setDrillState((prev) => ({
                ...prev,
                playback: {
                  ...telemetry,
                  groupIndex: targetIndex + telemetry.groupIndex,
                  totalCharsPlayed: priorChars + telemetry.totalCharsPlayed,
                },
                toneActive: telemetry.toneActive,
              }));
            }
          },
        })
        .then(() => {
          if (drillRunIdRef.current === runId) {
            setDrillState((prev) => ({
              ...prev,
              audioFinished: true,
              toneActive: false,
            }));
          }
        });
    }
  }, [
    playCurrentDxBurst,
    playCurrentEchoChar,
    playCurrentHeadCopyGroup,
    runShadowingLoop,
  ]);

  const revealHeadCopyGroup = useCallback(() => {
    setDrillState((prev) => ({ ...prev, headCopyRevealed: true }));
  }, []);

  const gradeHeadCopyGroup = useCallback(
    (gotIt: boolean) => {
      const state = drillRef.current;
      if (state.phase !== 'RUNNING' || state.copyMode !== 'HEAD_COPY') return;
      const updatedResults = [...state.headCopyResults, gotIt];
      const nextIndex = state.headCopyIndex + 1;
      const nextStreak = gotIt ? state.echoStreak + 1 : 0;
      const updatedOutcomes = [...state.recentAttemptOutcomes, gotIt].slice(-8);

      const currentGroup = state.groups[state.headCopyIndex] ?? '';
      const unlocked =
        state.drillTrack === 'KOCH'
          ? charactersForLesson(state.lessonNumber)
          : KOCH_SEQUENCE;

      const anchor =
        [...currentGroup].reverse().find((c) => c in MORSE_TABLE) ?? 'K';

      const nextPlan = state.adaptiveProtectionEnabled
        ? updateLivePlan({
            current: state.adaptivePlan,
            baseCharWpm: state.charWpm,
            recentOutcomes: updatedOutcomes,
            currentStreak: nextStreak,
            lastExpected: anchor,
            lastTapped: null,
            unlockedChars: unlocked,
          })
        : state.adaptivePlan;

      if (nextIndex >= state.groups.length) {
        const finalState = {
          ...state,
          headCopyResults: updatedResults,
          echoStreak: nextStreak,
          recentAttemptOutcomes: updatedOutcomes,
          adaptivePlan: nextPlan,
        };
        drillRef.current = finalState;
        setDrillState(finalState);
        finishAndGradeDrill();
      } else {
        const advanced: DrillUiState = {
          ...state,
          headCopyResults: updatedResults,
          headCopyIndex: nextIndex,
          headCopyRevealed: false,
          echoStreak: nextStreak,
          recentAttemptOutcomes: updatedOutcomes,
          adaptivePlan: nextPlan,
          effWpm: nextPlan.effectiveEffWpm,
          extraWordSpacing: nextPlan.effectiveExtraWordSpacing,
        };
        drillRef.current = advanced;
        setDrillState(advanced);
        const runId = ++drillRunIdRef.current;
        audioRef.current?.stopImmediately();
        void (async () => {
          await sleep(220);
          if (drillRunIdRef.current === runId) {
            await playCurrentHeadCopyGroup(runId);
          }
        })();
      }
    },
    [finishAndGradeDrill, playCurrentHeadCopyGroup],
  );

  const startWeakContrastDrill = useCallback(() => {
    const score = drillRef.current.score;
    if (!score) return;
    const focus = new Set<string>();
    for (const [a, b] of score.confusionPairs) {
      focus.add(a);
      focus.add(b);
    }
    for (const token of score.weakChars) {
      if (token[0]) focus.add(token[0].toUpperCase());
    }
    startDrill(Array.from(focus).slice(0, 3), 'KOCH');
  }, [startDrill]);

  const startTargetedFocusDrill = useCallback(
    (focusChars: string[]) => {
      startDrill(focusChars.slice(0, 3), 'KOCH');
    },
    [startDrill],
  );

  const advanceToNextLessonAndReset = useCallback(() => {
    const next = Math.min(MAX_LESSON, drillRef.current.lessonNumber + 1);
    selectLesson(next);
    abortDrill();
  }, [abortDrill, selectLesson]);

  // --- On-Air QSO Simulator ---

  const playQsoPhrase = useCallback((phrase: string, pitchOffsetHz: number) => {
    const p = profileRef.current;
    const hf = drillRef.current.hfConfig;
    const runId = ++drillRunIdRef.current;
    audioRef.current?.stopImmediately();
    void audioRef.current?.playText({
      text: phrase,
      charWpm: p.charWpm,
      effWpm: p.effWpm,
      toneHz: p.toneHz,
      extraWordSpacing: p.extraWordSpacing,
      leadInSilenceMs: 100,
      hfConfig: hf,
      pitchOffsetHz,
      onToneChanged: (active) => {
        if (drillRunIdRef.current === runId) {
          setQsoState((prev) => ({ ...prev, toneActive: active }));
        }
      },
    });
  }, []);

  const startNextQso = useCallback(
    (overrideFlow?: QsoFlowMode) => {
      void audioRef.current?.unlock();
      exitKeyerSession();
      const p = profileRef.current;
      const hf = drillRef.current.hfConfig;
      const kochLesson = drillRef.current.dxKochFilterEnabled
        ? clamp(p.currentLesson, MIN_LESSON, MAX_LESSON)
        : null;
      const mode = overrideFlow ?? qsoRef.current.flowMode;
      const station = nextQsoStation({
        mode,
        pitchDriftEnabled: hf.pitchDriftHz > 0,
        kochFilterLesson: kochLesson,
      });

      setQsoState((prev) => ({
        ...prev,
        flowMode: mode,
        activeStation: station,
        step: 'COPY_CALLSIGN',
        callsignInput: '',
        exchangeInput: '',
        lastResult: null,
      }));
      playQsoPhrase(station.cqAudio, station.pitchOffsetHz);
    },
    [exitKeyerSession, playQsoPhrase],
  );

  const selectQsoFlowMode = useCallback(
    (mode: QsoFlowMode) => {
      setQsoState((prev) => ({ ...prev, flowMode: mode }));
      if (qsoRef.current.activeStation) {
        startNextQso(mode);
      }
    },
    [startNextQso],
  );

  const replayQsoAudio = useCallback(() => {
    const state = qsoRef.current;
    const station = state.activeStation;
    if (!station) return;
    const phrase =
      state.step === 'COPY_CALLSIGN'
        ? station.cqAudio
        : state.step === 'COPY_EXCHANGE'
          ? station.exchangeAudio
          : station.confirmationAudio;
    playQsoPhrase(phrase, station.pitchOffsetHz);
  }, [playQsoPhrase]);

  const appendQsoChar = useCallback((ch: string) => {
    setQsoState((prev) => {
      if (prev.step === 'COPY_CALLSIGN') {
        return { ...prev, callsignInput: (prev.callsignInput + ch.toUpperCase()).slice(0, 12) };
      }
      if (prev.step === 'COPY_EXCHANGE') {
        return { ...prev, exchangeInput: (prev.exchangeInput + ch.toUpperCase()).slice(0, 16) };
      }
      return prev;
    });
  }, []);

  const appendQsoSpace = useCallback(() => {
    setQsoState((prev) => {
      if (
        prev.step === 'COPY_EXCHANGE' &&
        prev.exchangeInput.length > 0 &&
        !prev.exchangeInput.endsWith(' ')
      ) {
        return { ...prev, exchangeInput: prev.exchangeInput + ' ' };
      }
      return prev;
    });
  }, []);

  const backspaceQso = useCallback(() => {
    setQsoState((prev) => {
      if (prev.step === 'COPY_CALLSIGN') {
        return { ...prev, callsignInput: prev.callsignInput.slice(0, -1) };
      }
      if (prev.step === 'COPY_EXCHANGE') {
        return { ...prev, exchangeInput: prev.exchangeInput.slice(0, -1) };
      }
      return prev;
    });
  }, []);

  const submitQsoCallsign = useCallback(() => {
    const state = qsoRef.current;
    if (!state.activeStation || state.step !== 'COPY_CALLSIGN') return;
    setQsoState((prev) => ({ ...prev, step: 'COPY_EXCHANGE' }));
    playQsoPhrase(state.activeStation.exchangeAudio, state.activeStation.pitchOffsetHz);
  }, [playQsoPhrase]);

  const submitQsoExchange = useCallback(() => {
    const state = qsoRef.current;
    const station = state.activeStation;
    if (!station || state.step !== 'COPY_EXCHANGE') return;
    const result: QsoLogResult = evaluateQso(
      station,
      state.callsignInput,
      state.exchangeInput,
    );
    setQsoState((prev) => ({
      ...prev,
      step: 'LOGGED_RESULT',
      lastResult: result,
      qsosLogged: prev.qsosLogged + 1,
      cleanQsos: prev.cleanQsos + (result.fullCleanQso ? 1 : 0),
    }));

    const p = profileRef.current;
    const expected = `${station.callsign} ${station.expectedExchange}`;
    const copied = [result.loggedCall.trim(), result.loggedExchange.trim()]
      .filter(Boolean)
      .join(' ');
    const scored = scoreMorseCopy(expected, copied);
    const prefix = station.flow === 'POTA_HUNTER' ? '[QSO POTA]' : '[QSO TEST]';

    recordSessionAndProgress({
      lessonNumber: p.currentLesson,
      charWpm: p.charWpm,
      effWpm: p.effWpm,
      groupLength: 0,
      copyMode: 'TAP_PAD',
      accuracyPercent: result.fullCleanQso ? 100 : scored.accuracyPercent,
      passedLesson: false,
      totalChars: Math.max(1, scored.totalChars),
      correctChars: scored.correctChars,
      durationSec: 15,
      sentText: `${prefix} ${expected}`,
      copiedText: copied,
      weakChars: scored.weakChars,
    });

    playQsoPhrase(station.confirmationAudio, station.pitchOffsetHz);
  }, [playQsoPhrase, recordSessionAndProgress]);

  // --- On-Air Live Keyer (Audio-Thread Iambic Paddle & Straight Key) ---

  const appendKeyedSymbol = useCallback(
    (symbol: '.' | '-', feedback: KeyerTimingFeedback) => {
      setKeyerState((prev) => ({
        ...prev,
        currentSymbols: (prev.currentSymbols + symbol).slice(0, 8),
        lastTimingFeedback: feedback,
      }));
    },
    [],
  );

  const enterKeyerSession = useCallback(() => {
    stopQso();
    keyerActiveRef.current = true;
    const p = profileRef.current;
    const currentMode = keyerRef.current.mode;
    const deck = keyerRef.current.promptDeck;
    setKeyerState((prev) => ({
      ...prev,
      prompts: promptsForDeck(deck, p.currentLesson),
      promptIndex: 0,
      currentSymbols: '',
      decodedText: '',
      promptMatched: false,
      lastTimingFeedback: null,
    }));

    void audioRef.current?.startLiveKeyer({
      mode: currentMode,
      toneHz: p.toneHz,
      ditMs: ditMsForWpm(p.charWpm),
      callbacks: {
        onToneChanged: (active) => {
          setKeyerState((prev) => ({ ...prev, keyDown: active }));
        },
        onIambicElement: (element, durationMs) => {
          const wpm = profileRef.current.charWpm;
          appendKeyedSymbol(element, {
            element,
            durationMs,
            idealMs: durationMs,
            verdict: `Iambic ${wpm} WPM`,
          });
        },
        onIambicIdle: () => {
          scheduleKeyerCharacterCommit(profileRef.current.charWpm);
        },
      },
    });
  }, [appendKeyedSymbol, scheduleKeyerCharacterCommit, stopQso]);

  const selectKeyerMode = useCallback(
    (mode: KeyerMode) => {
      clearKeyerTimers();
      audioRef.current?.updateLiveKeyerConfig({
        mode,
        toneHz: profileRef.current.toneHz,
        ditMs: ditMsForWpm(profileRef.current.charWpm),
      });
      setKeyerState((prev) => ({
        ...prev,
        mode,
        keyDown: false,
        ditPaddleHeld: false,
        dahPaddleHeld: false,
        currentSymbols: '',
      }));
    },
    [clearKeyerTimers],
  );

  const togglePaddlesReversed = useCallback(
    (reversed: boolean) => {
      persistPrefs({ paddlesReversed: reversed });
      audioRef.current?.setIambicPaddleState({ ditHeld: false, dahHeld: false });
      setKeyerState((prev) => ({
        ...prev,
        paddlesReversed: reversed,
        keyDown: false,
        ditPaddleHeld: false,
        dahPaddleHeld: false,
      }));
    },
    [persistPrefs],
  );

  const selectKeyerDeck = useCallback(
    (deck: KeyerPromptDeck) => {
      clearKeyerTimers();
      setKeyerState((prev) => ({
        ...prev,
        promptDeck: deck,
        prompts: promptsForDeck(deck, profileRef.current.currentLesson),
        promptIndex: 0,
        currentSymbols: '',
        decodedText: '',
        promptMatched: false,
        lastTimingFeedback: null,
      }));
    },
    [clearKeyerTimers],
  );

  const nextKeyerPrompt = useCallback(() => {
    clearKeyerTimers();
    setKeyerState((prev) => ({
      ...prev,
      promptIndex:
        prev.prompts.length === 0 ? 0 : (prev.promptIndex + 1) % prev.prompts.length,
      currentSymbols: '',
      decodedText: '',
      promptMatched: false,
      lastTimingFeedback: null,
    }));
  }, [clearKeyerTimers]);

  const clearKeyerTape = useCallback(() => {
    clearKeyerTimers();
    setKeyerState((prev) => ({
      ...prev,
      currentSymbols: '',
      decodedText: '',
      promptMatched: false,
      lastTimingFeedback: null,
    }));
  }, [clearKeyerTimers]);

  const ensureKeyerUnlocked = useCallback(() => {
    if (!audioRef.current?.isWorkletReady) {
      void audioRef.current?.startLiveKeyer({
        mode: keyerRef.current.mode,
        toneHz: profileRef.current.toneHz,
        ditMs: ditMsForWpm(profileRef.current.charWpm),
        callbacks: {
          onToneChanged: (active) => {
            setKeyerState((prev) => ({ ...prev, keyDown: active }));
          },
          onIambicElement: (element, durationMs) => {
            const wpm = profileRef.current.charWpm;
            appendKeyedSymbol(element, {
              element,
              durationMs,
              idealMs: durationMs,
              verdict: `Iambic ${wpm} WPM`,
            });
          },
          onIambicIdle: () => {
            scheduleKeyerCharacterCommit(profileRef.current.charWpm);
          },
        },
      });
    }
  }, [appendKeyedSymbol, scheduleKeyerCharacterCommit]);

  const onStraightKeyDown = useCallback(() => {
    if (keyerRef.current.mode !== 'STRAIGHT_KEY' || keyerRef.current.keyDown) return;
    clearKeyerTimers();
    ensureKeyerUnlocked();
    straightKeyDownAtRef.current = performance.now();
    audioRef.current?.setStraightKeyState(true, profileRef.current.toneHz);
    keyerRef.current = { ...keyerRef.current, keyDown: true };
    setKeyerState((prev) => ({ ...prev, keyDown: true }));
  }, [clearKeyerTimers, ensureKeyerUnlocked]);

  const onStraightKeyUp = useCallback(() => {
    if (keyerRef.current.mode !== 'STRAIGHT_KEY' || !keyerRef.current.keyDown) return;
    audioRef.current?.setStraightKeyState(false);
    // Update the ref now: blur and visibilitychange can both release before the next render
    keyerRef.current = { ...keyerRef.current, keyDown: false };
    const elapsed = Math.max(15, Math.round(performance.now() - straightKeyDownAtRef.current));
    const wpm = profileRef.current.charWpm;
    const feedback = classifyStraightKeyPress(elapsed, wpm);
    appendKeyedSymbol(feedback.element, feedback);
    setKeyerState((prev) => ({ ...prev, keyDown: false }));
    scheduleKeyerCharacterCommit(wpm);
  }, [appendKeyedSymbol, scheduleKeyerCharacterCommit]);

  const onIambicDitChanged = useCallback(
    (pressed: boolean) => {
      if (keyerRef.current.mode !== 'IAMBIC') return;
      if (pressed) {
        clearKeyerTimers();
        ensureKeyerUnlocked();
      }
      setKeyerState((prev) => ({ ...prev, ditPaddleHeld: pressed }));
      audioRef.current?.setIambicPaddleState({ ditHeld: pressed });
    },
    [clearKeyerTimers, ensureKeyerUnlocked],
  );

  const onIambicDahChanged = useCallback(
    (pressed: boolean) => {
      if (keyerRef.current.mode !== 'IAMBIC') return;
      if (pressed) {
        clearKeyerTimers();
        ensureKeyerUnlocked();
      }
      setKeyerState((prev) => ({ ...prev, dahPaddleHeld: pressed }));
      audioRef.current?.setIambicPaddleState({ dahHeld: pressed });
    },
    [clearKeyerTimers, ensureKeyerUnlocked],
  );

  // --- Data Management & Backup Export / Import ---

  const deleteSession = useCallback((sessionId: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      sessionsRef.current = next;
      void saveSessions(next);
      return next;
    });
  }, []);

  const exportBackupJson = useCallback((): { json: string; filename: string } => {
    const json = encodeLocalBackup({
      progress: profileRef.current,
      sessions: sessionsRef.current,
      operatorPrefs: prefsRef.current,
    });
    return { json, filename: formatBackupFilename() };
  }, []);

  const importBackupJson = useCallback(
    (rawJson: string): boolean => {
      stopAllTimersAndAudio();
      if (sprintTimerRef.current !== null) {
        window.clearInterval(sprintTimerRef.current);
        sprintTimerRef.current = null;
      }
      shutdownOnAir();

      const res = decodeLocalBackup(rawJson);
      if (!res.ok) {
        setBannerMessage(res.error);
        return false;
      }

      const { progress: nextProg, sessions: nextSessions, operatorPrefs: nextPrefs } =
        res.payload;
      const mergedProg: UserProgressDoc = {
        ...nextProg,
        totalSessions: Math.max(nextProg.totalSessions, nextSessions.length),
        updatedAt: Date.now(),
      };

      setProfile(mergedProg);
      setSessions(nextSessions);
      setOperatorPrefs(nextPrefs);
      setDrillState(makeInitialDrillState(nextPrefs));
      setKeyerState((prev) => ({
        ...prev,
        paddlesReversed: nextPrefs.paddlesReversed,
        prompts: promptsForDeck(prev.promptDeck, mergedProg.currentLesson),
      }));

      void saveProgress(mergedProg);
      void saveSessions(nextSessions);
      void saveOperatorPrefs(nextPrefs);

      setBannerMessage(
        `Restored Lesson ${mergedProg.currentLesson} & ${nextSessions.length} sessions.`,
      );
      return true;
    },
    [shutdownOnAir, stopAllTimersAndAudio],
  );

  const resetAllLocalData = useCallback(async () => {
    stopAllTimersAndAudio();
    if (sprintTimerRef.current !== null) {
      window.clearInterval(sprintTimerRef.current);
      sprintTimerRef.current = null;
    }
    shutdownOnAir();
    await clearAllStorage();

    const freshProg = createDefaultProgress();
    const freshPrefs = createDefaultOperatorPrefs();
    setProfile(freshProg);
    setSessions([]);
    setOperatorPrefs(freshPrefs);
    setDrillState(makeInitialDrillState(freshPrefs));
    setKeyerState((prev) => ({
      ...prev,
      paddlesReversed: false,
      prompts: promptsForDeck(prev.promptDeck, 1),
      currentSymbols: '',
      decodedText: '',
      promptMatched: false,
      lastTimingFeedback: null,
    }));
    setBannerMessage('All local progress and preferences reset.');
  }, [shutdownOnAir, stopAllTimersAndAudio]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (sprintTimerRef.current !== null) window.clearInterval(sprintTimerRef.current);
      if (elapsedTimerRef.current !== null) window.clearInterval(elapsedTimerRef.current);
      clearKeyerTimers();
      audioRef.current?.stopLiveKeyer();
      audioRef.current?.stopImmediately();
      speechRef.current?.stop();
    };
  }, [clearKeyerTimers]);

  return {
    loaded,
    profile,
    sessions,
    operatorPrefs,
    drillState,
    qsoState,
    keyerState,
    bannerMessage,
    speechSupported: speechRef.current.isSupported,
    clearBanner: () => setBannerMessage(null),
    showBanner: (msg: string) => setBannerMessage(msg),
    toggleTheme,
    toggleAdaptiveProtection,
    toggleDxKochFilter,
    toggleShadowSpokenReveal,
    setShadowDelay,
    setQrnNoiseLevel,
    toggleQsbFading,
    togglePitchDrift,
    setSprintDurationMinutes,
    dismissSprintStopAndRest,
    extendSprintMinutes,
    selectLesson,
    updateSpeedAndFormat,
    previewCharacter,
    previewPhrase,
    previewTestTone,
    startDrill,
    startOnAirBurstDrill: (track: DrillTrack) => startDrill([], track),
    startWeakContrastDrill,
    startTargetedFocusDrill,
    appendCopiedChar,
    appendSpace,
    appendMissedPlaceholder,
    backspaceCopiedChar,
    onKeyboardInputChanged,
    verifyCurrentDxBurst,
    toggleShadowPause,
    replayCurrentItem,
    revealHeadCopyGroup,
    gradeHeadCopyGroup,
    finishAndGradeDrill,
    abortDrill,
    advanceToNextLessonAndReset,
    selectQsoFlowMode,
    startNextQso,
    replayQsoAudio,
    appendQsoChar,
    appendQsoSpace,
    backspaceQso,
    submitQsoCallsign,
    submitQsoExchange,
    stopQso,
    enterKeyerSession,
    exitKeyerSession,
    selectKeyerMode,
    togglePaddlesReversed,
    selectKeyerDeck,
    nextKeyerPrompt,
    clearKeyerTape,
    onStraightKeyDown,
    onStraightKeyUp,
    onIambicDitChanged,
    onIambicDahChanged,
    shutdownOnAir,
    deleteSession,
    exportBackupJson,
    importBackupJson,
    resetAllLocalData,
  };
}
