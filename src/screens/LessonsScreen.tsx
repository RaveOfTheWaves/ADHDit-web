import { CheckCircle2, Play, Volume2 } from 'lucide-react';
import { useMemo } from 'react';
import {
  charLabel,
  displayMorsePattern,
  MAX_LESSON,
  MIN_LESSON,
  newlyIntroducedChars,
  PASS_THRESHOLD_PERCENT,
} from '../domain/lcwoCurriculum';
import type { PracticeSessionDoc, UserProgressDoc } from '../domain/models';

export function LessonsScreen({
  profile,
  sessions,
  previewingChar,
  onSelectLesson,
  onPreviewChar,
}: {
  profile: UserProgressDoc;
  sessions: PracticeSessionDoc[];
  previewingChar: string | null;
  onSelectLesson: (lesson: number) => void;
  onPreviewChar: (ch: string) => void;
}) {
  const activeLesson = Math.max(MIN_LESSON, Math.min(MAX_LESSON, profile.currentLesson));
  const unlockedUpTo = Math.max(
    MIN_LESSON,
    Math.min(MAX_LESSON, profile.highestUnlockedLesson),
  );

  const bestScoreByLesson = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of sessions) {
      const prev = map.get(s.lessonNumber) ?? -1;
      if (s.accuracyPercent > prev) map.set(s.lessonNumber, s.accuracyPercent);
    }
    return map;
  }, [sessions]);

  const lessons = useMemo(
    () => Array.from({ length: MAX_LESSON }, (_, i) => i + 1),
    [],
  );

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-2.5">
      {/* Header Card */}
      <section
        className="rounded-[22px] border p-4.5 mb-2"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        <div
          className="font-mono-cw text-[11px] font-medium tracking-wider"
          style={{ color: 'var(--primary)' }}
        >
          LCWO KOCH CURRICULUM
        </div>
        <h1 className="font-display text-2xl font-bold mt-1">
          40 Lessons · 41 Characters
        </h1>
        <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Score 90% or higher to advance automatically, or tap any lesson to jump straight to
          your LCWO level.
        </p>

        <div className="flex items-center justify-between font-mono-cw text-xs mt-3.5 mb-1.5">
          <span>Unlocked: Lesson {unlockedUpTo} / 40</span>
          <span style={{ color: 'var(--secondary)' }}>
            {Math.floor((unlockedUpTo * 100) / 40)}%
          </span>
        </div>
        <div
          className="w-full h-2 rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--surface-high)' }}
        >
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${(unlockedUpTo / 40) * 100}%`,
              backgroundColor: 'var(--secondary)',
            }}
          />
        </div>
      </section>

      {/* 40 Lesson Cards */}
      {lessons.map((lessonNum) => {
        const newChars = newlyIntroducedChars(lessonNum);
        const primaryChar = newChars[newChars.length - 1];
        const bestScore = bestScoreByLesson.get(lessonNum);
        const mastered = (bestScore ?? 0) >= PASS_THRESHOLD_PERCENT;
        const isCurrent = lessonNum === activeLesson;
        const isUnlocked = lessonNum <= unlockedUpTo;

        return (
          <div
            key={lessonNum}
            data-testid={`lesson_card_${lessonNum}`}
            onClick={() => onSelectLesson(lessonNum)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectLesson(lessonNum);
              }
            }}
            className="rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2 cursor-pointer transition-colors"
            style={{
              backgroundColor: isCurrent
                ? 'var(--primary-container)'
                : 'var(--surface)',
              borderColor: isCurrent
                ? 'var(--primary)'
                : mastered
                  ? 'var(--secondary)'
                  : 'var(--outline-variant)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-[10px] flex items-center justify-center font-mono-cw font-bold text-base shrink-0"
                style={{
                  backgroundColor: isCurrent
                    ? 'var(--primary)'
                    : mastered
                      ? 'var(--secondary-container)'
                      : isUnlocked
                        ? 'var(--surface-high)'
                        : 'var(--surface-low)',
                  color: isCurrent
                    ? 'var(--on-primary)'
                    : mastered
                      ? 'var(--on-secondary-container)'
                      : 'var(--text-primary)',
                }}
              >
                {String(lessonNum).padStart(2, '0')}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono-cw font-bold text-base">
                    {lessonNum === 1 ? 'K & M' : `+ ${charLabel(primaryChar)}`}
                  </span>
                  <span className="font-mono-cw text-xs" style={{ color: 'var(--primary)' }}>
                    {lessonNum === 1
                      ? `${displayMorsePattern('K')}  ${displayMorsePattern('M')}`
                      : displayMorsePattern(primaryChar)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs mt-0.5">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {lessonNum + 1} chars total
                  </span>
                  {bestScore !== undefined && (
                    <span
                      className="font-mono-cw"
                      style={{
                        color: mastered ? 'var(--secondary)' : 'var(--text-secondary)',
                      }}
                    >
                      · Best {bestScore}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {mastered && (
                <CheckCircle2 className="w-4.5 h-4.5" style={{ color: 'var(--secondary)' }} />
              )}
              <button
                type="button"
                data-testid={`lesson_hear_${lessonNum}`}
                aria-label={`Play Morse for ${primaryChar}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onPreviewChar(primaryChar);
                }}
                className="h-11 w-11 rounded-xl flex items-center justify-center cursor-pointer"
                style={{
                  color:
                    previewingChar === primaryChar
                      ? 'var(--primary)'
                      : 'var(--text-secondary)',
                }}
              >
                <Volume2 className="w-5 h-5" />
              </button>
              <Play
                className="w-4.5 h-4.5"
                style={{
                  color: isCurrent ? 'var(--primary)' : 'var(--text-secondary)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
