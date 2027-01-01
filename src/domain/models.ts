export type CopyMode =
  | 'INSTANT_ECHO'
  | 'TAP_PAD'
  | 'SHADOWING'
  | 'HEAD_COPY'
  | 'KEYBOARD';

export const COPY_MODE_META: Record<CopyMode, { label: string; subtitle: string }> = {
  INSTANT_ECHO: {
    label: 'Instant Echo',
    subtitle: '1 char at a time with instant tap feedback — zero overload',
  },
  TAP_PAD: {
    label: 'Short Groups',
    subtitle: 'Lesson-only thumb pad — no system keyboard or autocorrect',
  },
  SHADOWING: {
    label: 'Shadowing',
    subtitle: 'Hear full rhythm first, then see letter after brief visual delay',
  },
  HEAD_COPY: {
    label: 'Head Copy',
    subtitle: 'Listen & reveal one-handed — zero typing',
  },
  KEYBOARD: {
    label: 'Keyboard',
    subtitle: 'External or Bluetooth keyboard without autocorrect',
  },
};

export function parseCopyMode(raw: string | null | undefined): CopyMode {
  if (raw && raw in COPY_MODE_META) {
    return raw as CopyMode;
  }
  return 'TAP_PAD';
}

export type PadLayout = 'LESSON_ORDER' | 'QWERTY';

export const PAD_LAYOUT_META: Record<PadLayout, { label: string }> = {
  LESSON_ORDER: { label: 'Koch Order' },
  QWERTY: { label: 'QWERTY Grid' },
};

export function parsePadLayout(raw: string | null | undefined): PadLayout {
  if (raw && raw in PAD_LAYOUT_META) {
    return raw as PadLayout;
  }
  return 'LESSON_ORDER';
}

export type DrillTrack = 'KOCH' | 'CALLSIGNS' | 'EXCHANGES' | 'ABBREVIATIONS';

export const DRILL_TRACK_META: Record<
  DrillTrack,
  { shortLabel: string; title: string; subtitle: string }
> = {
  KOCH: {
    shortLabel: 'Koch',
    title: 'LCWO Koch Progression',
    subtitle: '40-lesson Koch sequence with Farnsworth spacing',
  },
  CALLSIGNS: {
    shortLabel: 'Callsigns',
    title: 'US & DX Callsigns',
    subtitle: 'Realistic US, DX, and /P portable callsign bursts',
  },
  EXCHANGES: {
    shortLabel: 'Exchanges',
    title: 'Contest & POTA Exchanges',
    subtitle: '599, cut numbers (5NN, ATT, EN), states, zones & serials',
  },
  ABBREVIATIONS: {
    shortLabel: 'DX / POTA',
    title: 'DX & POTA Abbreviations',
    subtitle: 'CQ, DE, TU, 73, QRL?, AGN, NR, BK & US-1234 park refs',
  },
};

export type QsoFlowMode = 'MIXED' | 'POTA_HUNTER' | 'CONTEST_SP';

export const QSO_FLOW_META: Record<
  QsoFlowMode,
  { shortLabel: string; title: string; subtitle: string }
> = {
  MIXED: {
    shortLabel: 'POTA + Contest',
    title: 'Mixed POTA & Contest QSOs',
    subtitle: 'Alternates POTA park hunters/activators and Contest S&P exchanges',
  },
  POTA_HUNTER: {
    shortLabel: 'POTA',
    title: 'POTA Hunter / Activator',
    subtitle: 'CQ POTA -> Callsign -> 5NN + US-1234 Park Ref -> TU 73',
  },
  CONTEST_SP: {
    shortLabel: 'Contest S&P',
    title: 'Contest Search & Pounce',
    subtitle: 'CQ TEST -> Callsign -> 5NN + State / Zone / Serial -> TU',
  },
};

export type QsoStep = 'COPY_CALLSIGN' | 'COPY_EXCHANGE' | 'LOGGED_RESULT';

export type KeyerMode = 'IAMBIC' | 'STRAIGHT_KEY';

export const KEYER_MODE_META: Record<
  KeyerMode,
  { shortLabel: string; description: string }
> = {
  IAMBIC: {
    shortLabel: 'Iambic Paddle',
    description: 'Tap DIT / DAH paddles or squeeze both for alternating iambic keying',
  },
  STRAIGHT_KEY: {
    shortLabel: 'Straight Key',
    description: 'Press & hold — short tap = dit (·), 3× hold = dah (−)',
  },
};

export type KeyerPromptDeck = 'KOCH' | 'POTA' | 'CONTEST' | 'FREE_KEY';

export const KEYER_DECK_META: Record<KeyerPromptDeck, { shortLabel: string }> = {
  KOCH: { shortLabel: 'Koch Chars' },
  POTA: { shortLabel: 'CQ POTA' },
  CONTEST: { shortLabel: '5NN Contest' },
  FREE_KEY: { shortLabel: 'Free Key' },
};

export type DrillPhase = 'IDLE' | 'COUNTDOWN' | 'RUNNING' | 'REVIEW';

export interface HfAudioConfig {
  qrnLevel: number;
  qsbFading: boolean;
  pitchDriftHz: number;
}

export function isHfRealismEnabled(config: HfAudioConfig): boolean {
  return config.qrnLevel > 0.001 || config.qsbFading || config.pitchDriftHz > 0;
}

export interface PlaybackTelemetry {
  groupIndex: number;
  charIndexInGroup: number;
  totalCharsPlayed: number;
  toneActive: boolean;
}

export interface UserProgressDoc {
  id: string;
  userId: string;
  currentLesson: number;
  highestUnlockedLesson: number;
  charWpm: number;
  effWpm: number;
  toneHz: number;
  groupLength: number;
  drillDurationSec: number;
  copyMode: CopyMode;
  padLayout: PadLayout;
  extraWordSpacing: number;
  totalSessions: number;
  totalCharsCopied: number;
  createdAt: number | null;
  updatedAt: number | null;
}

export function createDefaultProgress(userId = 'local_operator', now = Date.now()): UserProgressDoc {
  return {
    id: userId,
    userId,
    currentLesson: 1,
    highestUnlockedLesson: 1,
    charWpm: 20,
    effWpm: 10,
    toneHz: 600,
    groupLength: 3,
    drillDurationSec: 60,
    copyMode: 'TAP_PAD',
    padLayout: 'LESSON_ORDER',
    extraWordSpacing: 0,
    totalSessions: 0,
    totalCharsCopied: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export interface PracticeSessionDoc {
  id: string;
  userId: string;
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
  createdAt: number | null;
}

export interface BackupOperatorPrefs {
  darkThemeEnabled: boolean;
  qrnLevel: number;
  qsbFading: boolean;
  pitchDriftHz: number;
  dxKochFilterEnabled: boolean;
  shadowSpokenRevealEnabled: boolean;
  shadowDelayMs: number;
  adaptiveProtectionEnabled: boolean;
  sprintTargetMinutes: number;
  paddlesReversed: boolean;
}

export function createDefaultOperatorPrefs(): BackupOperatorPrefs {
  return {
    darkThemeEnabled: true,
    qrnLevel: 0,
    qsbFading: false,
    pitchDriftHz: 0,
    dxKochFilterEnabled: false,
    shadowSpokenRevealEnabled: true,
    shadowDelayMs: 850,
    adaptiveProtectionEnabled: true,
    sprintTargetMinutes: 0,
    paddlesReversed: false,
  };
}

export interface LocalBackupPayload {
  progress: UserProgressDoc;
  sessions: PracticeSessionDoc[];
  operatorPrefs: BackupOperatorPrefs;
}
