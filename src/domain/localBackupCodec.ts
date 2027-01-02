import { stripLogPrefix } from './characterMasteryTracker';
import { clamp } from './lcwoCurriculum';
import {
  type BackupOperatorPrefs,
  type LocalBackupPayload,
  parseCopyMode,
  parsePadLayout,
  type PracticeSessionDoc,
  type UserProgressDoc,
} from './models';
import { normalizeMorseText } from './morseScorer';

export const BACKUP_FORMAT_VERSION = 1;
const MAX_IMPORT_SESSIONS = 500;

export type BackupDecodeResult =
  | { ok: true; payload: LocalBackupPayload }
  | { ok: false; error: string };

function optInt(obj: Record<string, unknown> | null, key: string, fallback: number): number {
  if (!obj) return fallback;
  const val = obj[key];
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return fallback;
}

function optNumber(obj: Record<string, unknown> | null, key: string, fallback: number): number {
  if (!obj) return fallback;
  const val = obj[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function optBoolean(
  obj: Record<string, unknown> | null,
  key: string,
  fallback: boolean,
): boolean {
  if (!obj) return fallback;
  const val = obj[key];
  if (typeof val === 'boolean') return val;
  return fallback;
}

function optString(
  obj: Record<string, unknown> | null,
  key: string,
  fallback: string,
): string {
  if (!obj) return fallback;
  const val = obj[key];
  return typeof val === 'string' ? val : fallback;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Byte-compatible formatVersion: 1 JSON backup codec matching Android LocalBackupCodec.kt.
 */
export function encodeLocalBackup(
  payload: LocalBackupPayload,
  exportedAtMs = Date.now(),
): string {
  const p = payload.progress;
  const prefs = payload.operatorPrefs;

  const root = {
    app: 'ADHDit',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAtMs,
    progress: {
      currentLesson: p.currentLesson,
      highestUnlockedLesson: p.highestUnlockedLesson,
      charWpm: p.charWpm,
      effWpm: p.effWpm,
      toneHz: p.toneHz,
      groupLength: p.groupLength,
      drillDurationSec: p.drillDurationSec,
      copyMode: p.copyMode,
      padLayout: p.padLayout,
      extraWordSpacing: p.extraWordSpacing,
      totalSessions: p.totalSessions,
      totalCharsCopied: p.totalCharsCopied,
      createdAt: p.createdAt ?? exportedAtMs,
      updatedAt: p.updatedAt ?? exportedAtMs,
    },
    operatorPrefs: {
      darkThemeEnabled: prefs.darkThemeEnabled,
      qrnLevel: Number(prefs.qrnLevel),
      qsbFading: prefs.qsbFading,
      pitchDriftHz: prefs.pitchDriftHz,
      dxKochFilterEnabled: prefs.dxKochFilterEnabled,
      shadowSpokenRevealEnabled: prefs.shadowSpokenRevealEnabled,
      shadowDelayMs: prefs.shadowDelayMs,
      adaptiveProtectionEnabled: prefs.adaptiveProtectionEnabled,
      sprintTargetMinutes: prefs.sprintTargetMinutes,
      paddlesReversed: prefs.paddlesReversed,
    },
    sessions: payload.sessions.slice(0, MAX_IMPORT_SESSIONS).map((s) => ({
      lessonNumber: s.lessonNumber,
      charWpm: s.charWpm,
      effWpm: s.effWpm,
      groupLength: s.groupLength,
      copyMode: s.copyMode,
      accuracyPercent: s.accuracyPercent,
      passedLesson: s.passedLesson,
      totalChars: s.totalChars,
      correctChars: s.correctChars,
      durationSec: s.durationSec,
      sentText: s.sentText,
      copiedText: s.copiedText,
      weakChars: s.weakChars.slice(0, 10),
      createdAt: s.createdAt ?? exportedAtMs,
    })),
  };

  return JSON.stringify(root, null, 2);
}

export function decodeLocalBackup(
  json: string,
  userId = 'local_operator',
): BackupDecodeResult {
  try {
    const trimmed = json.trim();
    if (!trimmed) {
      return { ok: false, error: 'Backup file is empty.' };
    }
    const parsed: unknown = JSON.parse(trimmed);
    if (!isPlainObject(parsed)) {
      return { ok: false, error: 'Not a valid ADHDit backup file.' };
    }

    const appName = optString(parsed, 'app', '');
    if (appName !== 'ADHDit' && !('progress' in parsed)) {
      return { ok: false, error: 'Not a valid ADHDit backup file.' };
    }

    const progressRaw = parsed.progress;
    if (!isPlainObject(progressRaw)) {
      return { ok: false, error: 'Backup file is missing progress data.' };
    }

    const now = Date.now();
    const safeCharWpm = clamp(optInt(progressRaw, 'charWpm', 20), 5, 60);
    const safeEffWpm = clamp(optInt(progressRaw, 'effWpm', 10), 5, safeCharWpm);
    const safeLesson = clamp(optInt(progressRaw, 'currentLesson', 1), 1, 40);
    const safeUnlocked = Math.max(
      safeLesson,
      clamp(optInt(progressRaw, 'highestUnlockedLesson', 1), 1, 40),
    );
    const createdRaw = optInt(progressRaw, 'createdAt', now);
    const updatedRaw = optInt(progressRaw, 'updatedAt', now);

    const progress: UserProgressDoc = {
      id: userId,
      userId,
      currentLesson: safeLesson,
      highestUnlockedLesson: safeUnlocked,
      charWpm: safeCharWpm,
      effWpm: safeEffWpm,
      toneHz: clamp(optInt(progressRaw, 'toneHz', 600), 300, 1200),
      groupLength: clamp(optInt(progressRaw, 'groupLength', 3), 0, 5),
      drillDurationSec: clamp(optInt(progressRaw, 'drillDurationSec', 60), 15, 300),
      copyMode: parseCopyMode(optString(progressRaw, 'copyMode', 'TAP_PAD')),
      padLayout: parsePadLayout(optString(progressRaw, 'padLayout', 'LESSON_ORDER')),
      extraWordSpacing: clamp(optInt(progressRaw, 'extraWordSpacing', 0), 0, 3),
      totalSessions: clamp(optInt(progressRaw, 'totalSessions', 0), 0, 1_000_000),
      totalCharsCopied: clamp(
        optInt(progressRaw, 'totalCharsCopied', 0),
        0,
        100_000_000,
      ),
      createdAt: createdRaw > 0 ? createdRaw : now,
      updatedAt: updatedRaw > 0 ? updatedRaw : now,
    };

    const prefsObj = isPlainObject(parsed.operatorPrefs) ? parsed.operatorPrefs : null;
    const sprintRaw = optInt(prefsObj, 'sprintTargetMinutes', 0);
    const safeSprint = sprintRaw <= 0 ? 0 : clamp(sprintRaw, 1, 15);

    const operatorPrefs: BackupOperatorPrefs = {
      darkThemeEnabled: optBoolean(prefsObj, 'darkThemeEnabled', true),
      qrnLevel: clamp(optNumber(prefsObj, 'qrnLevel', 0), 0, 0.25),
      qsbFading: optBoolean(prefsObj, 'qsbFading', false),
      pitchDriftHz: clamp(optInt(prefsObj, 'pitchDriftHz', 0), 0, 100),
      dxKochFilterEnabled: optBoolean(prefsObj, 'dxKochFilterEnabled', false),
      shadowSpokenRevealEnabled: optBoolean(
        prefsObj,
        'shadowSpokenRevealEnabled',
        true,
      ),
      shadowDelayMs: clamp(optInt(prefsObj, 'shadowDelayMs', 850), 400, 1800),
      adaptiveProtectionEnabled: optBoolean(
        prefsObj,
        'adaptiveProtectionEnabled',
        true,
      ),
      sprintTargetMinutes: safeSprint,
      paddlesReversed: optBoolean(prefsObj, 'paddlesReversed', false),
    };

    const sessions: PracticeSessionDoc[] = [];
    if (Array.isArray(parsed.sessions)) {
      const limit = Math.min(parsed.sessions.length, MAX_IMPORT_SESSIONS);
      for (let i = 0; i < limit; i++) {
        const item = parsed.sessions[i];
        if (!isPlainObject(item)) continue;
        const sCharWpm = clamp(optInt(item, 'charWpm', 20), 5, 60);
        const sEffWpm = clamp(optInt(item, 'effWpm', 10), 5, sCharWpm);
        const sentRaw = optString(item, 'sentText', 'K').slice(0, 1200);
        // Mastery stats only read totalChars characters of sentText, so assume all of it if missing
        const sentLength = normalizeMorseText(stripLogPrefix(sentRaw)).length;
        const totalChars = clamp(optInt(item, 'totalChars', sentLength), 1, 2000);
        const correctChars = clamp(optInt(item, 'correctChars', 0), 0, totalChars);
        const weakChars: string[] = [];
        if (Array.isArray(item.weakChars)) {
          for (const w of item.weakChars.slice(0, 10)) {
            const token = String(w ?? '').trim().slice(0, 4);
            if (token) weakChars.push(token);
          }
        }
        const sCreated = optInt(item, 'createdAt', now);
        sessions.push({
          id: `session_${sCreated}_${i}`,
          userId,
          lessonNumber: clamp(optInt(item, 'lessonNumber', 1), 1, 40),
          charWpm: sCharWpm,
          effWpm: sEffWpm,
          groupLength: clamp(optInt(item, 'groupLength', 3), 0, 5),
          copyMode: parseCopyMode(optString(item, 'copyMode', 'TAP_PAD')),
          accuracyPercent: clamp(optInt(item, 'accuracyPercent', 0), 0, 100),
          passedLesson: optBoolean(item, 'passedLesson', false),
          totalChars,
          correctChars,
          durationSec: clamp(optInt(item, 'durationSec', 60), 1, 600),
          sentText: sentRaw || 'K',
          copiedText: optString(item, 'copiedText', '').slice(0, 1200),
          weakChars,
          createdAt: sCreated > 0 ? sCreated : now,
        });
      }
    }

    return {
      ok: true,
      payload: { progress, sessions, operatorPrefs },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'invalid JSON';
    return { ok: false, error: `Could not read backup file: ${msg}` };
  }
}

export function formatBackupFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `adhdit-backup-${y}-${m}-${d}.json`;
}
