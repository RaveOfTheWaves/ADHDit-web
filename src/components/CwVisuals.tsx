import { Delete, HelpCircle, Space, Volume2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  charactersForLesson,
  displayMorsePattern,
  newlyIntroducedChars,
  QWERTY_ROWS,
} from '../domain/lcwoCurriculum';
import type { PadLayout } from '../domain/models';
import type { DiffToken } from '../domain/morseScorer';

/**
 * Live CW transceiver oscilloscope monitor animating an amber sine carrier whenever a dit/dah keys.
 */
export function CwOscilloscopeBar({
  toneActive,
  toneHz,
}: {
  toneActive: boolean;
  toneHz: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(toneActive);
  const hzRef = useRef(toneHz);
  activeRef.current = toneActive;
  hzRef.current = toneHz;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      phase = (phase + dt * ((Math.PI * 2) / 0.48)) % (Math.PI * 2);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 320;
      const height = canvas.clientHeight || 54;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const style = getComputedStyle(document.documentElement);
      const primary = style.getPropertyValue('--primary').trim() || '#F59E0B';
      const outline = style.getPropertyValue('--outline').trim() || '#2E3B4E';
      const gridColor = style.getPropertyValue('--outline-variant').trim() || '#1F2937';

      const midY = height / 2;
      const stepX = width / 8;

      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      for (let i = 1; i <= 7; i++) {
        ctx.moveTo(stepX * i, 0);
        ctx.lineTo(stepX * i, height);
      }
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      const isActive = activeRef.current;
      const amp = isActive ? height * 0.34 : height * 0.03;
      const cycles = 4 + ((hzRef.current - 300) / 900) * 5;
      const segments = 80;

      const traceWave = () => {
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
          const norm = i / segments;
          const x = norm * width;
          const env = Math.sin(norm * Math.PI);
          const y = midY - Math.sin(norm * cycles * Math.PI * 2 + phase) * amp * env;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      };

      if (isActive) {
        ctx.globalAlpha = 0.28;
        ctx.strokeStyle = primary;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        traceWave();
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.strokeStyle = isActive ? primary : outline;
      ctx.lineWidth = isActive ? 3.2 : 1.8;
      ctx.lineCap = 'round';
      traceWave();
      ctx.stroke();

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      className="relative w-full h-[54px] rounded-2xl overflow-hidden border transition-colors"
      style={{
        backgroundColor: 'var(--surface-lowest)',
        borderColor: toneActive ? 'var(--primary)' : 'var(--outline)',
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <span
        className="font-mono-cw text-[11px] font-medium tracking-wider absolute top-1.5 right-2.5 select-none"
        style={{ color: toneActive ? 'var(--primary)' : 'var(--text-secondary)' }}
      >
        {toneActive ? `TX · ${toneHz} Hz` : `RX · ${toneHz} Hz`}
      </span>
    </div>
  );
}

/**
 * Interactive preview chip for a single Morse character (>= 48px touch target).
 */
export function LessonCharChip({
  ch,
  isNewInLesson,
  isPlaying,
  onClick,
}: {
  ch: string;
  isNewInLesson: boolean;
  isPlaying: boolean;
  onClick: () => void;
}) {
  const bg = isPlaying
    ? 'var(--primary)'
    : isNewInLesson
      ? 'var(--primary-container)'
      : 'var(--surface-high)';
  const fg = isPlaying
    ? 'var(--on-primary)'
    : isNewInLesson
      ? 'var(--on-primary-container)'
      : 'var(--text-primary)';
  const border = isPlaying
    ? 'var(--primary)'
    : isNewInLesson
      ? 'var(--primary)'
      : 'var(--outline)';

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`char_preview_${ch}`}
      className="cw-tactile shrink-0 min-h-[46px] px-3 py-2 rounded-[10px] border inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
      style={{ backgroundColor: bg, color: fg, borderColor: border }}
    >
      <span className="font-mono-cw font-bold text-base leading-none">{ch}</span>
      <span className="font-mono-cw text-xs opacity-80 leading-none">
        {displayMorsePattern(ch)}
      </span>
      {isPlaying && <Volume2 className="w-3.5 h-3.5 shrink-0" />}
    </button>
  );
}

/**
 * Lesson-Adaptive Tactile Copy Pad using low-latency Pointer Events.
 * Disables touch zoom/callout/selection for instantaneous mobile & desktop copy.
 */
export function AdaptiveCopyPad({
  lessonNumber,
  padLayout,
  onCharTapped,
  onSpaceTapped,
  onSkipTapped,
  onBackspaceTapped,
  onReplayTapped,
  singleCharMode = false,
  highlightedCorrectChar = null,
  highlightedWrongChar = null,
  overrideChars = null,
}: {
  lessonNumber: number;
  padLayout: PadLayout;
  onCharTapped: (ch: string) => void;
  onSpaceTapped: () => void;
  onSkipTapped: () => void;
  onBackspaceTapped: () => void;
  onReplayTapped?: () => void;
  singleCharMode?: boolean;
  highlightedCorrectChar?: string | null;
  highlightedWrongChar?: string | null;
  overrideChars?: string[] | null;
}) {
  const activeChars = overrideChars ?? charactersForLesson(lessonNumber);
  const newestSet = new Set(overrideChars ? [] : newlyIntroducedChars(lessonNumber));

  let rows: string[][];
  if (!overrideChars && padLayout === 'QWERTY' && activeChars.length >= 10) {
    const activeSet = new Set(activeChars);
    rows = QWERTY_ROWS.map((row) => row.filter((c) => activeSet.has(c))).filter(
      (r) => r.length > 0,
    );
  } else {
    const cols =
      activeChars.length <= 4
        ? activeChars.length
        : activeChars.length <= 9
          ? 3
          : activeChars.length <= 16
            ? 4
            : activeChars.length <= 25
              ? 5
              : activeChars.length <= 35
                ? 6
                : 7;
    rows = [];
    for (let i = 0; i < activeChars.length; i += Math.max(1, cols)) {
      rows.push(activeChars.slice(i, i + Math.max(1, cols)));
    }
  }

  const keyMinHeight = rows.length <= 2 ? 'min-h-[66px]' : rows.length <= 4 ? 'min-h-[54px]' : 'min-h-[46px]';

  return (
    <div className="w-full flex flex-col gap-1.5 cw-tactile">
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="w-full flex gap-1.5">
          {row.map((ch) => {
            const isNewest = newestSet.has(ch);
            const isCorrect = highlightedCorrectChar === ch;
            const isWrong = highlightedWrongChar === ch;

            const bg = isCorrect
              ? 'var(--secondary)'
              : isWrong
                ? 'var(--error)'
                : isNewest
                  ? 'var(--primary-container)'
                  : 'var(--surface-high)';
            const fg = isCorrect
              ? 'var(--on-secondary)'
              : isWrong
                ? 'var(--on-error)'
                : isNewest
                  ? 'var(--on-primary-container)'
                  : 'var(--text-primary)';
            const border = isCorrect
              ? 'var(--secondary)'
              : isWrong
                ? 'var(--error)'
                : isNewest
                  ? 'var(--primary)'
                  : 'var(--outline)';

            return (
              <button
                key={ch}
                type="button"
                data-testid={`copy_key_${ch}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  onCharTapped(ch);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onCharTapped(ch);
                  }
                }}
                className={`cw-tactile flex-1 ${keyMinHeight} rounded-xl border flex flex-col items-center justify-center py-1 px-0.5 transition-transform active:scale-95 cursor-pointer`}
                style={{ backgroundColor: bg, color: fg, borderColor: border }}
              >
                <span
                  className={`font-mono-cw font-bold leading-tight ${
                    rows.length <= 2 ? 'text-2xl' : 'text-lg'
                  }`}
                >
                  {ch}
                </span>
                {rows.length <= 3 && !singleCharMode && (
                  <span className="font-mono-cw text-[11px] opacity-75 leading-tight">
                    {displayMorsePattern(ch)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {/* Utility Row: Replay, Skip/Miss, Space, Backspace */}
      <div className="w-full flex gap-2 pt-0.5">
        {onReplayTapped && (
          <button
            type="button"
            data-testid="copy_key_replay"
            onPointerDown={(e) => {
              e.preventDefault();
              onReplayTapped();
            }}
            className="cw-tactile flex-1 h-12 rounded-xl border inline-flex items-center justify-center gap-1.5 font-mono-cw text-xs font-bold active:scale-95 cursor-pointer"
            style={{
              backgroundColor: 'var(--primary-container)',
              borderColor: 'var(--primary)',
              color: 'var(--on-primary-container)',
            }}
          >
            <Volume2 className="w-4 h-4" />
            REPLAY
          </button>
        )}

        <button
          type="button"
          data-testid="copy_key_skip"
          onPointerDown={(e) => {
            e.preventDefault();
            onSkipTapped();
          }}
          className="cw-tactile flex-1 h-12 rounded-xl border inline-flex items-center justify-center gap-1.5 font-mono-cw text-xs font-semibold active:scale-95 cursor-pointer"
          style={{
            backgroundColor: 'var(--surface-high)',
            borderColor: 'var(--outline)',
            color: 'var(--text-secondary)',
          }}
        >
          <HelpCircle className="w-4 h-4" />
          {singleCharMode ? 'SKIP' : 'MISS'}
        </button>

        {!singleCharMode && (
          <>
            <button
              type="button"
              data-testid="copy_key_space"
              aria-label="Insert space"
              onPointerDown={(e) => {
                e.preventDefault();
                onSpaceTapped();
              }}
              className="cw-tactile flex-1 h-12 rounded-xl border inline-flex items-center justify-center active:scale-95 cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-high)',
                borderColor: 'var(--outline)',
                color: 'var(--text-primary)',
              }}
            >
              <Space className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="copy_key_backspace"
              aria-label="Backspace"
              onPointerDown={(e) => {
                e.preventDefault();
                onBackspaceTapped();
              }}
              className="cw-tactile flex-1 h-12 rounded-xl border inline-flex items-center justify-center active:scale-95 cursor-pointer"
              style={{
                backgroundColor: 'var(--error-container)',
                borderColor: 'var(--error)',
                color: 'var(--on-error-container)',
              }}
            >
              <Delete className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Color-coded Levenshtein alignment diff tape for post-drill review.
 */
export function DiffTapeView({ tokens }: { tokens: readonly DiffToken[] }) {
  return (
    <div className="w-full flex flex-wrap gap-1.5">
      {tokens.slice(0, 180).map((token, idx) => {
        let bg = 'var(--secondary-container)';
        let fg = 'var(--on-secondary-container)';
        let label = token.expected ?? '';

        if (token.kind === 'SUBSTITUTION') {
          bg = 'var(--error-container)';
          fg = 'var(--on-error-container)';
          label = `${token.expected}→${token.actual}`;
        } else if (token.kind === 'MISSING') {
          bg = 'var(--error-container)';
          fg = 'var(--error)';
          label = `${token.expected}·`;
        } else if (token.kind === 'EXTRA') {
          bg = 'var(--primary-container)';
          fg = 'var(--on-primary-container)';
          label = `+${token.actual}`;
        }

        return (
          <span
            key={idx}
            className="font-mono-cw font-semibold text-[13px] px-1.5 py-0.5 rounded-md"
            style={{ backgroundColor: bg, color: fg }}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}

export function TelemetryBadge({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div
      className="flex-1 rounded-[10px] py-2 px-1.5 flex flex-col items-center justify-center text-center"
      style={{ backgroundColor: 'var(--surface-high)' }}
    >
      <span
        className="font-mono-cw text-[10px] tracking-wider font-medium"
        style={{ color: 'var(--text-secondary)' }}
      >
        {label}
      </span>
      <span
        className="font-mono-cw text-sm font-bold mt-0.5"
        style={{ color: accent ?? 'var(--text-primary)' }}
      >
        {value}
      </span>
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer"
      style={{
        backgroundColor: checked ? 'var(--primary)' : 'var(--surface-highest)',
        borderColor: checked ? 'var(--primary)' : 'var(--outline)',
      }}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
        style={{
          backgroundColor: checked ? 'var(--on-primary)' : 'var(--text-secondary)',
        }}
      />
    </button>
  );
}
