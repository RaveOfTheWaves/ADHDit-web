import { AudioWaveform, Play, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LessonCharChip } from '../components/CwVisuals';
import {
  type CharMasteryCell,
  computeMasteryMatrix,
  stripLogPrefix,
  weakestUnlockedChars,
} from '../domain/characterMasteryTracker';
import type { PracticeSessionDoc, UserProgressDoc } from '../domain/models';

export function StatsScreen({
  profile,
  sessions,
  previewingChar,
  onPreviewChar,
  onDrillWeakCharacters,
  onDeleteSession,
}: {
  profile: UserProgressDoc;
  sessions: PracticeSessionDoc[];
  previewingChar: string | null;
  onPreviewChar: (ch: string) => void;
  onDrillWeakCharacters: (weakChars: string[]) => void;
  onDeleteSession: (sessionId: string) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const avgAccuracy = useMemo(() => {
    if (sessions.length === 0) return 0;
    const sum = sessions.reduce((acc, s) => acc + s.accuracyPercent, 0);
    return Math.round(sum / sessions.length);
  }, [sessions]);

  const qsoSessions = useMemo(
    () => sessions.filter((s) => s.sentText.startsWith('[QSO ')),
    [sessions],
  );
  const qsoCleanCount = useMemo(
    () => qsoSessions.filter((s) => s.accuracyPercent >= 100).length,
    [qsoSessions],
  );
  const qsoCleanRate =
    qsoSessions.length === 0
      ? 0
      : Math.round((qsoCleanCount / qsoSessions.length) * 100);

  const masteryMatrix = useMemo(
    () => computeMasteryMatrix(sessions, profile.highestUnlockedLesson),
    [sessions, profile.highestUnlockedLesson],
  );

  const weakestUnlocked = useMemo(
    () => weakestUnlockedChars(masteryMatrix, 3),
    [masteryMatrix],
  );

  const topWeakChars = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sessions.slice(0, 15)) {
      for (const w of s.weakChars) {
        if (w[0]) counts.set(w[0], (counts.get(w[0]) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([ch]) => ch);
  }, [sessions]);

  const recentPoints = useMemo(
    () =>
      sessions
        .slice(0, 14)
        .reverse()
        .map((s) => Math.max(0, Math.min(100, s.accuracyPercent))),
    [sessions],
  );

  const masteredCount = masteryMatrix.filter((c) => c.tier === 'MASTERED').length;
  const unlockedCount = masteryMatrix.filter((c) => c.isUnlocked).length;

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-3.5">
      {/* Summary */}
      <div className="space-y-2.5">
        <div
          className="font-mono-cw text-[11px] font-medium tracking-wider"
          style={{ color: 'var(--primary)' }}
        >
          TRAINING TELEMETRY
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <StatTile
            label="SESSIONS"
            value={String(Math.max(profile.totalSessions, sessions.length))}
            accent="var(--primary)"
          />
          <StatTile
            label="AVG ACC"
            value={sessions.length === 0 ? '—' : `${avgAccuracy}%`}
            accent="var(--secondary)"
          />
          <StatTile
            label="KOCH LVL"
            value={`L${profile.highestUnlockedLesson}`}
            accent="var(--tertiary)"
          />
        </div>
      </div>

      {/* QSO Logbook */}
      {qsoSessions.length > 0 && (
        <section
          data-testid="stats_qso_logbook_card"
          className="rounded-2xl border p-4 space-y-2.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--secondary)' }}
        >
          <div
            className="font-mono-cw text-[11px] font-semibold"
            style={{ color: 'var(--secondary)' }}
          >
            ON-AIR QSO LOGBOOK
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <StatTile
              label="QSOs LOGGED"
              value={String(qsoSessions.length)}
              accent="var(--primary)"
            />
            <StatTile
              label="CLEAN COPIES"
              value={String(qsoCleanCount)}
              accent="var(--secondary)"
            />
            <StatTile
              label="CLEAN RATE"
              value={`${qsoCleanRate}%`}
              accent="var(--tertiary)"
            />
          </div>
        </section>
      )}

      {/* Accuracy Trend Chart */}
      {recentPoints.length >= 2 && (
        <section
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
        >
          <div className="flex items-center justify-between font-mono-cw text-[11px] mb-3">
            <span style={{ color: 'var(--text-secondary)' }}>
              ACCURACY TREND (LAST {recentPoints.length})
            </span>
            <span style={{ color: 'var(--secondary)' }}>90% PASS LINE</span>
          </div>
          <AccuracyTrendSvg points={recentPoints} />
        </section>
      )}

      {/* 41-Character LCWO Koch Mastery Matrix */}
      <section
        className="rounded-2xl border p-4"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        <div className="flex items-center justify-between">
          <span
            className="font-mono-cw text-[11px] font-semibold"
            style={{ color: 'var(--primary)' }}
          >
            41-CHAR KOCH MASTERY MATRIX
          </span>
          <span
            className="font-mono-cw text-[11px] font-semibold"
            style={{ color: 'var(--secondary)' }}
          >
            {masteredCount} / {unlockedCount} ≥90%
          </span>
        </div>
        <p className="text-xs mt-1 mb-3" style={{ color: 'var(--text-secondary)' }}>
          Green ≥90% · Amber 80–89% · Red &lt;80% · Tap any unlocked key to hear
        </p>

        <div className="flex flex-wrap gap-1.5">
          {masteryMatrix.map((cell) => (
            <MasteryTile
              key={cell.char}
              cell={cell}
              isPlaying={previewingChar === cell.char}
              onClick={() => {
                if (cell.isUnlocked) onPreviewChar(cell.char);
              }}
            />
          ))}
        </div>

        {weakestUnlocked.length > 0 && (
          <button
            type="button"
            data-testid="stats_drill_weakest_button"
            onClick={() => onDrillWeakCharacters(weakestUnlocked)}
            className="w-full h-12 mt-3.5 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            <Play className="w-4 h-4 fill-current" />
            Drill Weakest ({weakestUnlocked.join('↔')})
          </button>
        )}
      </section>

      {/* Weak Character Radar */}
      {topWeakChars.length > 0 && (
        <section
          className="rounded-2xl border p-4 space-y-2.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
        >
          <div className="font-mono-cw text-[11px] font-semibold" style={{ color: 'var(--error)' }}>
            WEAK CHARACTER RADAR (TAP TO DRILL SOUND)
          </div>
          <div className="flex flex-wrap gap-2">
            {topWeakChars.map((ch) => (
              <LessonCharChip
                key={ch}
                ch={ch}
                isNewInLesson={false}
                isPlaying={previewingChar === ch}
                onClick={() => onPreviewChar(ch)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recent Sessions */}
      <div
        className="font-mono-cw text-[11px] font-medium tracking-wider pt-1"
        style={{ color: 'var(--text-secondary)' }}
      >
        RECENT SESSIONS ({sessions.length})
      </div>

      {sessions.length === 0 ? (
        <section
          className="rounded-[22px] border p-8 flex flex-col items-center text-center"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
        >
          <AudioWaveform className="w-10 h-10 mb-3" style={{ color: 'var(--primary)' }} />
          <h2 className="font-semibold text-base">No practice logs yet</h2>
          <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--text-secondary)' }}>
            Complete your first LCWO drill on the Koch tab to track your 90% accuracy curve and
            weak characters.
          </p>
        </section>
      ) : (
        <div className="space-y-2.5 pb-4">
          {sessions.map((session) => {
            const expanded = expandedId === session.id;
            const isPotaQso = session.sentText.startsWith('[QSO POTA]');
            const isContestQso = session.sentText.startsWith('[QSO TEST]');
            const isQso = isPotaQso || isContestQso;
            const passed =
              session.passedLesson || (isQso && session.accuracyPercent >= 100);
            const title = isPotaQso
              ? `POTA QSO · ${session.charWpm}/${session.effWpm} WPM`
              : isContestQso
                ? `Contest QSO · ${session.charWpm}/${session.effWpm} WPM`
                : `Lesson ${session.lessonNumber} · ${session.charWpm}/${session.effWpm} WPM`;
            const dateLabel =
              session.createdAt && session.createdAt > 0
                ? new Date(session.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Just now';

            return (
              <div
                key={session.id}
                onClick={() => setExpandedId(expanded ? null : session.id)}
                className="rounded-2xl border p-3.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: passed ? 'var(--secondary)' : 'var(--outline-variant)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="rounded-[10px] px-2.5 py-2 font-mono-cw font-bold text-base shrink-0"
                      style={{
                        backgroundColor: passed
                          ? 'var(--secondary-container)'
                          : 'var(--primary-container)',
                        color: passed
                          ? 'var(--on-secondary-container)'
                          : 'var(--on-primary-container)',
                      }}
                    >
                      {session.accuracyPercent}%
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{title}</div>
                      <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                        {dateLabel} · {isQso ? 'QSO Sim' : session.copyMode} ·{' '}
                        {session.correctChars}/{session.totalChars}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete session"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {expanded && (
                  <div
                    className="mt-2.5 rounded-[10px] p-2.5 font-mono-cw text-xs space-y-1 break-all"
                    style={{ backgroundColor: 'var(--surface-low)' }}
                  >
                    <div>SENT: {stripLogPrefix(session.sentText).slice(0, 140)}</div>
                    <div style={{ color: 'var(--text-secondary)' }}>
                      COPY: {(session.copiedText || '(none)').slice(0, 140)}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div
      className="rounded-2xl border py-3.5 px-2 text-center"
      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
    >
      <div className="font-mono-cw text-[10px] tracking-wider" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </div>
      <div className="font-mono-cw font-bold text-xl mt-1" style={{ color: accent }}>
        {value}
      </div>
    </div>
  );
}

function AccuracyTrendSvg({ points }: { points: number[] }) {
  const width = 400;
  const height = 130;
  const padX = 14;
  const padY = 12;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * chartW;
    const y = padY + chartH * (1 - val / 100);
    return { x, y };
  });

  const polyline = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const y50 = padY + chartH * 0.5;
  const y90 = padY + chartH * 0.1;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[130px] block">
      <line
        x1={padX}
        y1={y50}
        x2={width - padX}
        y2={y50}
        stroke="var(--outline-variant)"
        strokeWidth="1"
      />
      <line
        x1={padX}
        y1={y90}
        x2={width - padX}
        y2={y90}
        stroke="var(--secondary)"
        strokeWidth="2"
        strokeDasharray="8 6"
        opacity="0.75"
      />
      <polyline
        fill="none"
        stroke="var(--primary)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polyline}
      />
      {coords.map((pt, i) => (
        <circle key={i} cx={pt.x} cy={pt.y} r="5" fill="var(--primary)" />
      ))}
    </svg>
  );
}

function MasteryTile({
  cell,
  isPlaying,
  onClick,
}: {
  cell: CharMasteryCell;
  isPlaying: boolean;
  onClick: () => void;
}) {
  const bg = isPlaying
    ? 'var(--primary)'
    : cell.tier === 'MASTERED'
      ? 'var(--secondary-container)'
      : cell.tier === 'BUILDING'
        ? 'var(--primary-container)'
        : cell.tier === 'NEEDS_WORK'
          ? 'var(--error-container)'
          : cell.tier === 'UNDRILLED'
            ? 'var(--surface-high)'
            : 'var(--surface-low)';

  const fg = isPlaying
    ? 'var(--on-primary)'
    : cell.tier === 'MASTERED'
      ? 'var(--on-secondary-container)'
      : cell.tier === 'BUILDING'
        ? 'var(--on-primary-container)'
        : cell.tier === 'NEEDS_WORK'
          ? 'var(--on-error-container)'
          : cell.tier === 'UNDRILLED'
            ? 'var(--text-primary)'
            : 'var(--text-secondary)';

  const border = isPlaying
    ? 'var(--primary)'
    : cell.tier === 'MASTERED'
      ? 'var(--secondary)'
      : cell.tier === 'NEEDS_WORK'
        ? 'var(--error)'
        : cell.tier === 'BUILDING'
          ? 'var(--primary)'
          : 'var(--outline-variant)';

  return (
    <button
      type="button"
      disabled={!cell.isUnlocked}
      onClick={onClick}
      data-testid={`mastery_tile_${cell.char}`}
      className="w-[50px] min-h-[48px] rounded-lg border flex flex-col items-center justify-center py-1.5 px-1 cursor-pointer disabled:opacity-45 disabled:cursor-default"
      style={{ backgroundColor: bg, color: fg, borderColor: border }}
    >
      <span className="font-mono-cw font-bold text-[15px] leading-tight">{cell.char}</span>
      <span className="font-mono-cw text-[10px] opacity-85 leading-tight mt-0.5">
        {!cell.isUnlocked
          ? `L${cell.lessonIntroduced}`
          : cell.accuracyPercent !== null
            ? `${cell.accuracyPercent}%`
            : '—'}
      </span>
    </button>
  );
}
