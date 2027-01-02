import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Headphones,
  Keyboard,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Touchpad,
  Volume2,
  X,
  Zap,
  Clock,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useScreenWakeLock } from '../audio/wakeLock';
import {
  AdaptiveCopyPad,
  CwOscilloscopeBar,
  DiffTapeView,
  LessonCharChip,
  TelemetryBadge,
  ToggleSwitch,
} from '../components/CwVisuals';
import { buildPlanForLesson, isStepBackActive } from '../domain/adaptiveOverloadEngine';
import {
  charactersForLesson,
  charLabel,
  displayMorsePattern,
  MAX_LESSON,
  MORSE_TABLE,
  newlyIntroducedChars,
} from '../domain/lcwoCurriculum';
import {
  COPY_MODE_META,
  type CopyMode,
  DRILL_TRACK_META,
  isHfRealismEnabled,
  type PracticeSessionDoc,
  type UserProgressDoc,
} from '../domain/models';
import {
  type DrillUiState,
  isDxBurstInteractiveMode,
} from '../state/useAdhditController';

function formatDurationShort(sec: number): string {
  if (sec < 60) return `${sec}s`;
  if (sec % 60 === 0) return `${sec / 60}m`;
  return `${Math.floor(sec / 60)}m ${sec % 60}s`;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function groupLengthCaption(groupLen: number): string {
  if (groupLen === 0) return 'Variable (2–5 chars)';
  if (groupLen === 1) return '1 char (Instant)';
  if (groupLen === 5) return '5 chars (LCWO Classic)';
  return `${groupLen}-char groups`;
}

export interface PracticeScreenProps {
  profile: UserProgressDoc;
  sessions: PracticeSessionDoc[];
  drillState: DrillUiState;
  speechSupported: boolean;
  onToggleAdaptiveProtection: (enabled: boolean) => void;
  onToggleShadowSpokenReveal: (enabled: boolean) => void;
  onSetQrnLevel: (level: number) => void;
  onToggleQsbFading: (enabled: boolean) => void;
  onTogglePitchDrift: (enabled: boolean) => void;
  onSelectSprintMinutes: (mins: number) => void;
  onDismissSprintStopAndRest: () => void;
  onExtendSprintMinutes: () => void;
  onPreviewChar: (ch: string) => void;
  onSelectGroupLength: (len: number) => void;
  onSelectCopyMode: (mode: CopyMode) => void;
  onSelectShadowDelay: (ms: number) => void;
  onStartDrill: () => void;
  onStartWeakContrastDrill: () => void;
  onAppendChar: (ch: string) => void;
  onAppendSpace: () => void;
  onAppendSkip: () => void;
  onBackspace: () => void;
  onReplayCurrent: () => void;
  onVerifyDxBurst: () => void;
  onToggleShadowPause: () => void;
  onKeyboardChanged: (text: string) => void;
  onRevealHeadCopy: () => void;
  onGradeHeadCopy: (gotIt: boolean) => void;
  onFinishAndGrade: () => void;
  onAbortDrill: () => void;
  onNextLesson: () => void;
  onOpenSettings: () => void;
  onOpenLessons: () => void;
}

export function PracticeScreen(props: PracticeScreenProps) {
  const { drillState } = props;
  const keepAwake = drillState.phase === 'COUNTDOWN' || drillState.phase === 'RUNNING';
  useScreenWakeLock(keepAwake);

  // Desktop physical keyboard support during active Tap Pad / Instant Echo / DX Burst drills
  useEffect(() => {
    if (drillState.phase !== 'RUNNING') return;
    if (drillState.copyMode === 'KEYBOARD' || drillState.copyMode === 'SHADOWING') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        props.onAbortDrill();
        return;
      }
      if (drillState.copyMode === 'HEAD_COPY') {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (!drillState.headCopyRevealed) props.onRevealHeadCopy();
        } else if (drillState.headCopyRevealed && (e.key === 'y' || e.key === 'Y' || e.key === 'ArrowRight')) {
          e.preventDefault();
          props.onGradeHeadCopy(true);
        } else if (drillState.headCopyRevealed && (e.key === 'n' || e.key === 'N' || e.key === 'ArrowLeft')) {
          e.preventDefault();
          props.onGradeHeadCopy(false);
        }
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        props.onBackspace();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        props.onAppendSpace();
        return;
      }
      if (e.key === 'Enter' && isDxBurstInteractiveMode(drillState)) {
        e.preventDefault();
        props.onVerifyDxBurst();
        return;
      }
      if (e.key.length === 1) {
        const upper = e.key.toUpperCase();
        if (upper in MORSE_TABLE) {
          e.preventDefault();
          props.onAppendChar(upper);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drillState, props]);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col">
      {drillState.sprintStopPromptVisible && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-3xl border p-6 shadow-2xl space-y-4"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline)',
            }}
          >
            <div className="flex items-center gap-3">
              <Timer className="w-6 h-6" style={{ color: 'var(--secondary)' }} />
              <h2 className="font-display text-xl font-bold">
                {drillState.sprintTargetMinutes}-Min Sprint Complete
              </h2>
            </div>
            <p className="text-sm font-semibold">
              Strong work — {drillState.sprintDrillsCompleted} drill
              {drillState.sprintDrillsCompleted === 1 ? '' : 's'} completed in this sprint.
            </p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Stopping while recall is sharp prevents fatigue from pushing you back into counting
              dits and dahs. Take a break and come back fresh.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="sprint_extend_button"
                onClick={props.onExtendSprintMinutes}
                className="h-12 px-4 rounded-xl font-semibold text-sm cursor-pointer"
                style={{ color: 'var(--primary)' }}
              >
                +3 Min Bonus
              </button>
              <button
                type="button"
                data-testid="sprint_stop_rest_button"
                onClick={props.onDismissSprintStopAndRest}
                className="h-12 px-5 rounded-xl font-bold text-sm cursor-pointer"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                Stop &amp; Rest
              </button>
            </div>
          </div>
        </div>
      )}

      {drillState.phase === 'IDLE' && <IdlePracticeView {...props} />}
      {drillState.phase === 'COUNTDOWN' && (
        <CountdownView drillState={drillState} onCancel={props.onAbortDrill} />
      )}
      {drillState.phase === 'RUNNING' && <RunningDrillView {...props} />}
      {drillState.phase === 'REVIEW' && <ReviewDrillView {...props} />}
    </div>
  );
}

function IdlePracticeView({
  profile,
  sessions,
  drillState,
  speechSupported,
  onToggleAdaptiveProtection,
  onToggleShadowSpokenReveal,
  onSetQrnLevel,
  onToggleQsbFading,
  onTogglePitchDrift,
  onSelectSprintMinutes,
  onPreviewChar,
  onSelectGroupLength,
  onSelectCopyMode,
  onSelectShadowDelay,
  onStartDrill,
  onOpenSettings,
  onOpenLessons,
}: PracticeScreenProps) {
  const [showQuickConfig, setShowQuickConfig] = useState(false);

  const lesson = Math.max(1, Math.min(40, profile.currentLesson));
  const lessonChars = useMemo(() => charactersForLesson(lesson), [lesson]);
  const newChars = useMemo(() => newlyIntroducedChars(lesson), [lesson]);
  const groupLen = profile.groupLength;
  const copyMode = profile.copyMode;

  const pendingAdaptivePlan = useMemo(
    () =>
      buildPlanForLesson({
        lesson,
        baseCharWpm: profile.charWpm,
        baseEffWpm: profile.effWpm,
        baseExtraWordSpacing: profile.extraWordSpacing,
        baseGroupLength: groupLen,
        recentSessions: sessions,
        adaptiveEnabled: drillState.adaptiveProtectionEnabled,
      }),
    [
      lesson,
      profile.charWpm,
      profile.effWpm,
      profile.extraWordSpacing,
      groupLen,
      sessions,
      drillState.adaptiveProtectionEnabled,
    ],
  );

  const configSummary = useMemo(() => {
    const parts: string[] = [];
    if (copyMode !== 'INSTANT_ECHO' && copyMode !== 'SHADOWING') {
      parts.push(groupLen === 0 ? 'Var groups' : `${groupLen}-ch groups`);
    } else if (copyMode === 'SHADOWING') {
      parts.push(drillState.shadowSpokenRevealEnabled ? 'Spoken Reveal' : 'Visual Reveal');
    }
    parts.push(drillState.adaptiveProtectionEnabled ? 'Guard ON' : 'Guard OFF');
    if (drillState.sprintTargetMinutes > 0) {
      parts.push(`${drillState.sprintTargetMinutes}m Sprint`);
    }
    if (isHfRealismEnabled(drillState.hfConfig)) {
      parts.push('HF Realism');
    }
    return parts.join(' · ');
  }, [copyMode, groupLen, drillState]);

  const modeCards: { mode: CopyMode; label: string; icon: typeof Zap; testId: string }[] = [
    { mode: 'INSTANT_ECHO', label: 'Instant Echo', icon: Zap, testId: 'mode_instant_echo' },
    { mode: 'TAP_PAD', label: 'Short Groups', icon: Touchpad, testId: 'mode_tap_pad' },
    { mode: 'SHADOWING', label: 'Shadowing', icon: Clock, testId: 'mode_shadowing' },
    { mode: 'HEAD_COPY', label: 'Head Copy', icon: Headphones, testId: 'mode_head_copy' },
    { mode: 'KEYBOARD', label: 'Keyboard', icon: Keyboard, testId: 'mode_keyboard' },
  ];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
      {/* Compact Koch Cockpit Header */}
      <section
        className="rounded-[22px] border p-4 space-y-2.5"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div
              className="font-mono-cw text-[11px] font-medium tracking-wider"
              style={{ color: 'var(--primary)' }}
            >
              LCWO KOCH LESSON {lesson} OF 40
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold leading-tight truncate mt-0.5">
              {lesson === 1
                ? 'Starter Pair: K & M'
                : `Introducing ${charLabel(newChars[0])}`}
            </h1>
          </div>
          <button
            type="button"
            data-testid="change_lesson_button"
            onClick={onOpenLessons}
            className="shrink-0 min-h-[48px] px-3.5 rounded-xl font-mono-cw font-bold text-lg cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: 'var(--primary-container)',
              color: 'var(--on-primary-container)',
            }}
          >
            L{String(lesson).padStart(2, '0')}
          </button>
        </div>

        <CwOscilloscopeBar toneActive={drillState.toneActive} toneHz={profile.toneHz} />

        <div className="flex items-center gap-2">
          <TelemetryBadge label="CHAR" value={`${profile.charWpm} WPM`} />
          <TelemetryBadge label="EFF" value={`${profile.effWpm} WPM`} />
          <TelemetryBadge
            label={
              drillState.sprintActive && drillState.sprintTargetMinutes > 0
                ? 'SPRINT'
                : 'DRILL'
            }
            value={
              drillState.sprintActive && drillState.sprintTargetMinutes > 0
                ? formatTimer(drillState.sprintRemainingSec)
                : formatDurationShort(profile.drillDurationSec)
            }
          />
          <button
            type="button"
            data-testid="quick_speed_settings_button"
            aria-label="Adjust speed and audio settings"
            onClick={onOpenSettings}
            className="h-12 w-12 shrink-0 rounded-xl flex items-center justify-center hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--primary)' }}
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        </div>
      </section>

      {/* Active Characters Strip */}
      <section
        className="rounded-2xl border px-3.5 py-3"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div className="flex items-center justify-between mb-2.5">
          <span
            className="font-mono-cw text-[11px] font-medium tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            ACTIVE CHARACTERS ({lessonChars.length})
          </span>
          <span className="text-[11px] font-medium" style={{ color: 'var(--primary)' }}>
            Tap any key to hear
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {[...lessonChars].reverse().map((ch) => (
            <LessonCharChip
              key={ch}
              ch={ch}
              isNewInLesson={newChars.includes(ch)}
              isPlaying={drillState.previewingChar === ch}
              onClick={() => onPreviewChar(ch)}
            />
          ))}
        </div>
      </section>

      {/* Adaptive Guard Step-Back Notice */}
      {isStepBackActive(pendingAdaptivePlan) && pendingAdaptivePlan.statusSummary && (
        <div
          className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2"
          style={{
            backgroundColor: 'var(--secondary-container)',
            borderColor: 'var(--secondary)',
            color: 'var(--on-secondary-container)',
          }}
        >
          <Shield className="w-4 h-4 shrink-0" style={{ color: 'var(--secondary)' }} />
          <span className="font-mono-cw text-xs font-bold">
            {pendingAdaptivePlan.statusSummary}
          </span>
        </div>
      )}

      {/* Copy Mode Picker */}
      <section
        className="rounded-2xl border px-3.5 py-3 space-y-2"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div
          className="font-mono-cw text-[11px] font-medium tracking-wider"
          style={{ color: 'var(--primary)' }}
        >
          COPY MODE
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {modeCards.map(({ mode, label, icon: Icon, testId }) => {
            const selected = copyMode === mode;
            return (
              <button
                key={mode}
                type="button"
                data-testid={testId}
                onClick={() => onSelectCopyMode(mode)}
                className="shrink-0 w-[106px] h-16 rounded-xl border flex flex-col items-center justify-center gap-1 px-1.5 cursor-pointer transition-colors"
                style={{
                  backgroundColor: selected
                    ? 'var(--primary-container)'
                    : 'var(--surface-high)',
                  borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                  color: selected
                    ? 'var(--on-primary-container)'
                    : 'var(--text-primary)',
                }}
              >
                <Icon
                  className="w-5 h-5"
                  style={{
                    color: selected
                      ? 'var(--on-primary-container)'
                      : 'var(--text-secondary)',
                  }}
                />
                <span className="text-[11px] font-semibold truncate max-w-full">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {COPY_MODE_META[copyMode].subtitle}
        </p>
      </section>

      {/* Primary Start CTA */}
      <button
        type="button"
        data-testid="start_drill_button"
        onClick={onStartDrill}
        className="w-full h-[58px] rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-transform cursor-pointer"
        style={{
          backgroundColor: 'var(--primary)',
          color: 'var(--on-primary)',
        }}
      >
        <Play className="w-5 h-5 fill-current" />
        Start Lesson {lesson} · {COPY_MODE_META[copyMode].label}
      </button>

      {/* Collapsible Quick Config Drawer */}
      <section
        className="rounded-2xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <button
          type="button"
          data-testid="quick_config_drawer_toggle"
          onClick={() => setShowQuickConfig((v) => !v)}
          className="w-full min-h-[52px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div
              className="font-mono-cw text-[11px] font-medium tracking-wider"
              style={{ color: 'var(--primary)' }}
            >
              QUICK CONFIG
            </div>
            <div className="font-mono-cw text-xs truncate mt-0.5">{configSummary}</div>
          </div>
          {showQuickConfig ? (
            <ChevronUp className="w-5 h-5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          ) : (
            <ChevronDown className="w-5 h-5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          )}
        </button>

        {showQuickConfig && (
          <div className="px-3.5 pb-4 pt-1 space-y-4 border-t" style={{ borderColor: 'var(--outline-variant)' }}>
            {copyMode === 'SHADOWING' ? (
              <div className="space-y-2.5 pt-2">
                <div
                  className="font-mono-cw text-[11px] tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  SHADOWING DELAY &amp; EYES-FREE VOICE
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { ms: 500, label: '0.5s' },
                    { ms: 850, label: '0.85s' },
                    { ms: 1300, label: '1.3s' },
                  ].map(({ ms, label }) => {
                    const selected = drillState.shadowDelayMs === ms;
                    return (
                      <button
                        key={ms}
                        type="button"
                        data-testid={`shadow_delay_${ms}`}
                        onClick={() => onSelectShadowDelay(ms)}
                        className="h-12 rounded-[10px] border font-mono-cw font-bold text-sm cursor-pointer"
                        style={{
                          backgroundColor: selected
                            ? 'var(--primary)'
                            : 'var(--surface-high)',
                          borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                          color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Volume2 className="w-5 h-5 shrink-0" style={{ color: 'var(--secondary)' }} />
                    <div>
                      <div className="text-sm font-semibold">Spoken Reveal (Eyes-Free)</div>
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {speechSupported
                          ? 'Speaks the revealed character aloud via Web Speech API.'
                          : 'Web Speech unavailable in this browser — visual reveal active.'}
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={drillState.shadowSpokenRevealEnabled}
                    onChange={onToggleShadowSpokenReveal}
                    ariaLabel="Toggle spoken reveal"
                    testId="shadow_spoken_switch"
                  />
                </div>
              </div>
            ) : copyMode !== 'INSTANT_ECHO' ? (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span
                    className="font-mono-cw text-[11px] tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    GROUP FORMAT
                  </span>
                  <span className="font-mono-cw text-[11px]" style={{ color: 'var(--primary)' }}>
                    {groupLengthCaption(groupLen)}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {[
                    { len: 1, label: '1' },
                    { len: 2, label: '2' },
                    { len: 3, label: '3' },
                    { len: 4, label: '4' },
                    { len: 5, label: '5' },
                    { len: 0, label: 'Var' },
                  ].map(({ len, label }) => {
                    const selected = groupLen === len;
                    return (
                      <button
                        key={len}
                        type="button"
                        data-testid={`group_len_${len}`}
                        onClick={() => onSelectGroupLength(len)}
                        className="h-12 rounded-[10px] border font-mono-cw font-bold text-sm cursor-pointer"
                        style={{
                          backgroundColor: selected
                            ? 'var(--primary)'
                            : 'var(--surface-high)',
                          borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                          color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Adaptive Overload Guard */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Shield
                  className="w-5 h-5 shrink-0"
                  style={{
                    color: drillState.adaptiveProtectionEnabled
                      ? 'var(--secondary)'
                      : 'var(--text-secondary)',
                  }}
                />
                <div>
                  <div className="text-sm font-semibold">Adaptive Overload Guard</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {drillState.adaptiveProtectionEnabled
                      ? 'Widens spacing & mixes contrast pairs on 3–4 char walls.'
                      : 'Off — fixed pace and uniform random mix.'}
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={drillState.adaptiveProtectionEnabled}
                onChange={onToggleAdaptiveProtection}
                ariaLabel="Toggle adaptive overload guard"
                testId="adaptive_guard_switch"
              />
            </div>

            {/* Focused Sprint Timer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Timer className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                  <span
                    className="font-mono-cw text-[11px] tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    FOCUSED SPRINT TIMER
                  </span>
                </div>
                <span
                  data-testid="sprint_status_text"
                  className="font-mono-cw text-[11px] font-bold"
                  style={{
                    color: drillState.sprintActive
                      ? 'var(--primary)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {drillState.sprintTargetMinutes === 0
                    ? 'Off'
                    : drillState.sprintActive
                      ? `${formatTimer(drillState.sprintRemainingSec)} left`
                      : `Ready · ${drillState.sprintTargetMinutes}m`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { mins: 0, label: 'Off' },
                  { mins: 2, label: '2m' },
                  { mins: 3, label: '3m' },
                  { mins: 5, label: '5m' },
                  { mins: 10, label: '10m' },
                ].map(({ mins, label }) => {
                  const selected = drillState.sprintTargetMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      data-testid={`sprint_min_${mins}`}
                      onClick={() => onSelectSprintMinutes(mins)}
                      className="h-12 rounded-[10px] border font-mono-cw font-bold text-xs cursor-pointer"
                      style={{
                        backgroundColor: selected
                          ? 'var(--primary)'
                          : 'var(--surface-high)',
                        borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                        color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* HF Band Audio Realism */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Radio className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
                <span
                  className="font-mono-cw text-[11px] tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  HF BAND AUDIO REALISM
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { lvl: 0, label: 'Clean' },
                  { lvl: 0.08, label: 'Light QRN' },
                  { lvl: 0.18, label: 'Heavy QRN' },
                ].map(({ lvl, label }) => {
                  const selected = Math.abs(drillState.hfConfig.qrnLevel - lvl) < 0.02;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => onSetQrnLevel(lvl)}
                      className="h-11 rounded-[10px] border font-mono-cw font-bold text-xs cursor-pointer"
                      style={{
                        backgroundColor: selected
                          ? 'var(--primary)'
                          : 'var(--surface-high)',
                        borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                        color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleQsbFading(!drillState.hfConfig.qsbFading)}
                  className="h-11 rounded-[10px] border font-mono-cw font-bold text-xs cursor-pointer"
                  style={{
                    backgroundColor: drillState.hfConfig.qsbFading
                      ? 'var(--secondary-container)'
                      : 'var(--surface-high)',
                    borderColor: drillState.hfConfig.qsbFading
                      ? 'var(--secondary)'
                      : 'var(--outline)',
                    color: drillState.hfConfig.qsbFading
                      ? 'var(--on-secondary-container)'
                      : 'var(--text-primary)',
                  }}
                >
                  QSB Fade: {drillState.hfConfig.qsbFading ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePitchDrift(drillState.hfConfig.pitchDriftHz === 0)}
                  className="h-11 rounded-[10px] border font-mono-cw font-bold text-xs cursor-pointer"
                  style={{
                    backgroundColor:
                      drillState.hfConfig.pitchDriftHz > 0
                        ? 'var(--secondary-container)'
                        : 'var(--surface-high)',
                    borderColor:
                      drillState.hfConfig.pitchDriftHz > 0
                        ? 'var(--secondary)'
                        : 'var(--outline)',
                    color:
                      drillState.hfConfig.pitchDriftHz > 0
                        ? 'var(--on-secondary-container)'
                        : 'var(--text-primary)',
                  }}
                >
                  Pitch Shift: {drillState.hfConfig.pitchDriftHz > 0 ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function CountdownView({
  drillState,
  onCancel,
}: {
  drillState: DrillUiState;
  onCancel: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div
        className="font-mono-cw text-xs font-semibold tracking-wider"
        style={{ color: 'var(--primary)' }}
      >
        {drillState.drillTrack === 'KOCH'
          ? `GET READY · LESSON ${drillState.lessonNumber}`
          : `GET READY · ${DRILL_TRACK_META[drillState.drillTrack].title.toUpperCase()}`}
      </div>
      <div className="font-mono-cw font-bold text-[84px] leading-none my-5">
        {drillState.countdownValue}
      </div>
      <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        {drillState.charWpm}/{drillState.effWpm} WPM · {COPY_MODE_META[drillState.copyMode].label}
      </div>
      <button
        type="button"
        data-testid="cancel_countdown_button"
        onClick={onCancel}
        className="mt-8 h-12 px-6 rounded-xl border font-semibold text-sm cursor-pointer"
        style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
      >
        Cancel
      </button>
    </div>
  );
}

function RunningDrillView(props: PracticeScreenProps) {
  const { profile, drillState } = props;
  const totalSentChars = Math.max(
    1,
    drillState.groups.reduce((sum, g) => sum + g.length, 0),
  );
  const totalItems = Math.max(1, drillState.groups.length);
  const isDxBurst = isDxBurstInteractiveMode(drillState);

  const progressFraction = isDxBurst
    ? Math.min(1, drillState.burstIndex / totalItems)
    : drillState.copyMode === 'HEAD_COPY'
      ? Math.min(1, drillState.headCopyIndex / totalItems)
      : drillState.copyMode === 'INSTANT_ECHO'
        ? Math.min(1, drillState.echoIndex / totalItems)
        : drillState.copyMode === 'SHADOWING'
          ? drillState.audioFinished
            ? 1
            : Math.min(1, drillState.shadowIndex / totalItems)
          : drillState.audioFinished
            ? 1
            : Math.min(1, drillState.playback.totalCharsPlayed / totalSentChars);

  const sprintTag = drillState.sprintExpiredPendingPrompt
    ? ' · Sprint done'
    : drillState.sprintActive && drillState.sprintTargetMinutes > 0
      ? ` · Sprint ${formatTimer(drillState.sprintRemainingSec)}`
      : '';

  const subtitle = drillState.audioFinished
    ? `Complete — tap Finish${sprintTag}`
    : isDxBurst
      ? `Burst ${drillState.burstIndex + 1}/${totalItems} · Streak ${drillState.echoStreak}${sprintTag}`
      : drillState.copyMode === 'INSTANT_ECHO'
        ? `Char ${drillState.echoIndex + 1}/${totalItems} · Streak ${drillState.echoStreak}${sprintTag}`
        : drillState.copyMode === 'SHADOWING'
          ? `Shadow ${drillState.shadowIndex + 1}/${totalItems} · ${drillState.shadowDelayMs}ms${sprintTag}`
          : `${formatTimer(drillState.elapsedSec)} / ~${formatTimer(drillState.estimatedTotalSec)}${sprintTag}`;

  return (
    <div className="flex-1 flex flex-col px-4 py-3 gap-2.5 overflow-hidden">
      {/* Top Drill Bar */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="abort_drill_button"
            aria-label="Cancel drill"
            onClick={props.onAbortDrill}
            className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="font-mono-cw text-sm font-bold truncate">
              {drillState.drillTrack === 'KOCH'
                ? `L${String(drillState.lessonNumber).padStart(2, '0')} · ${drillState.charWpm}/${drillState.effWpm} WPM`
                : `${DRILL_TRACK_META[drillState.drillTrack].shortLabel.toUpperCase()} · ${drillState.charWpm}/${drillState.effWpm} WPM`}
            </div>
            <div
              className="font-mono-cw text-[11px] truncate"
              style={{
                color: drillState.sprintExpiredPendingPrompt
                  ? 'var(--tertiary)'
                  : drillState.audioFinished
                    ? 'var(--secondary)'
                    : 'var(--text-secondary)',
              }}
            >
              {subtitle}
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="finish_grade_button"
          onClick={props.onFinishAndGrade}
          className="h-12 px-4 rounded-xl font-bold text-sm shrink-0 cursor-pointer"
          style={{
            backgroundColor: drillState.audioFinished
              ? 'var(--secondary)'
              : 'var(--primary)',
            color: drillState.audioFinished
              ? 'var(--on-secondary)'
              : 'var(--on-primary)',
          }}
        >
          {drillState.audioFinished ? 'Grade Now' : 'Finish'}
        </button>
      </div>

      {/* Progress bar */}
      <div
        className="w-full h-1.5 rounded-full overflow-hidden shrink-0"
        style={{ backgroundColor: 'var(--surface-high)' }}
      >
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${Math.round(progressFraction * 100)}%`,
            backgroundColor: 'var(--primary)',
          }}
        />
      </div>

      <div className="shrink-0">
        <CwOscilloscopeBar toneActive={drillState.toneActive} toneHz={drillState.toneHz} />
      </div>

      {drillState.adaptivePlan.statusSummary && (
        <div
          data-testid="adaptive_step_back_banner"
          className="rounded-xl border px-3 py-1.5 flex items-center gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--secondary-container)',
            borderColor: 'var(--secondary)',
            color: 'var(--on-secondary-container)',
          }}
        >
          <Shield className="w-4 h-4 shrink-0" style={{ color: 'var(--secondary)' }} />
          <span className="font-mono-cw text-[11px] font-bold">
            {drillState.adaptivePlan.statusSummary}
          </span>
        </div>
      )}

      {/* Stage Body */}
      {isDxBurst ? (
        <DxBurstCopyStage {...props} />
      ) : drillState.copyMode === 'INSTANT_ECHO' ? (
        <InstantEchoStage {...props} />
      ) : drillState.copyMode === 'SHADOWING' ? (
        <ShadowingStage {...props} />
      ) : drillState.copyMode === 'HEAD_COPY' ? (
        <HeadCopyStage {...props} />
      ) : drillState.copyMode === 'KEYBOARD' ? (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          <div
            className="font-mono-cw text-[11px] tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            TYPE COPIED GROUPS BELOW (AUTOCORRECT DISABLED)
          </div>
          <textarea
            data-testid="keyboard_copy_input"
            value={drillState.copiedInput}
            onChange={(e) => props.onKeyboardChanged(e.target.value)}
            placeholder="Listen and type…"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="flex-1 w-full rounded-2xl border p-4 font-mono-cw text-2xl tracking-widest resize-none focus:outline-none"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          <div
            className="flex-1 rounded-2xl border p-3.5 overflow-y-auto min-h-[110px]"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
          >
            <div className="flex items-center justify-between mb-2">
              <span
                className="font-mono-cw text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                COPY TAPE
              </span>
              <span className="font-mono-cw text-[11px]" style={{ color: 'var(--primary)' }}>
                {drillState.copiedInput.replaceAll(' ', '').length} / {totalSentChars} chars
              </span>
            </div>
            <div
              data-testid="copy_tape_text"
              className="font-mono-cw break-words"
              style={{
                fontSize: drillState.copiedInput ? '1.5rem' : '0.95rem',
                letterSpacing: drillState.copiedInput ? '0.14em' : 'normal',
                color: drillState.copiedInput
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
              }}
            >
              {drillState.copiedInput || 'Tap keys below as you hear each character…'}
            </div>
          </div>

          <div className="shrink-0">
            <AdaptiveCopyPad
              lessonNumber={drillState.lessonNumber}
              padLayout={profile.padLayout}
              onCharTapped={props.onAppendChar}
              onSpaceTapped={props.onAppendSpace}
              onSkipTapped={props.onAppendSkip}
              onBackspaceTapped={props.onBackspace}
              onReplayTapped={props.onReplayCurrent}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function DxBurstCopyStage(props: PracticeScreenProps) {
  const { profile, drillState } = props;
  const feedback = drillState.burstFeedback;
  const totalItems = Math.max(1, drillState.groups.length);

  return (
    <div className="flex-1 flex flex-col gap-2.5 min-h-0">
      <div
        className="flex-1 rounded-[22px] border-[1.5px] p-4 flex flex-col items-center justify-center text-center"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: !feedback
            ? 'var(--outline)'
            : feedback.exactMatch
              ? 'var(--secondary)'
              : 'var(--error)',
        }}
      >
        <div
          className="font-mono-cw text-xs font-semibold"
          style={{
            color: !feedback
              ? 'var(--primary)'
              : feedback.exactMatch
                ? 'var(--secondary)'
                : 'var(--error)',
          }}
        >
          {!feedback
            ? `${DRILL_TRACK_META[drillState.drillTrack].shortLabel.toUpperCase()} BURST ${drillState.burstIndex + 1} / ${totalItems}`
            : feedback.exactMatch
              ? 'SOLID COPY ✓'
              : 'CHECK COPY · SENT:'}
        </div>
        <div
          data-testid="dx_burst_display"
          className="font-mono-cw font-bold my-3"
          style={{
            fontSize: !feedback && !drillState.burstInput ? '1.1rem' : '2.25rem',
            letterSpacing: !feedback && !drillState.burstInput ? 'normal' : '0.14em',
            color: feedback
              ? feedback.exactMatch
                ? 'var(--secondary)'
                : 'var(--error)'
              : drillState.burstInput
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
          }}
        >
          {feedback
            ? feedback.expected
            : drillState.burstInput || 'Tap keys as you copy…'}
        </div>
        <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {!feedback
            ? 'Use Replay anytime · tap Check to verify or Reveal to skip'
            : feedback.exactMatch
              ? 'Clean on-air copy!'
              : !feedback.actual
                ? 'Skipped — listen again next burst'
                : `You copied: ${feedback.actual}`}
        </div>
      </div>

      <button
        type="button"
        data-testid="dx_burst_verify_button"
        disabled={feedback !== null}
        onClick={props.onVerifyDxBurst}
        className="h-12 w-full rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
        style={{
          backgroundColor: drillState.burstInput.trim()
            ? 'var(--secondary)'
            : 'var(--surface-high)',
          color: drillState.burstInput.trim()
            ? 'var(--on-secondary)'
            : 'var(--text-primary)',
        }}
      >
        {drillState.burstInput.trim() ? (
          <CheckCircle2 className="w-5 h-5" />
        ) : (
          <Eye className="w-5 h-5" />
        )}
        {drillState.burstInput.trim() ? 'Check & Next Burst' : 'Reveal & Next'}
      </button>

      <div className="shrink-0">
        <AdaptiveCopyPad
          lessonNumber={drillState.lessonNumber}
          padLayout={profile.padLayout}
          onCharTapped={props.onAppendChar}
          onSpaceTapped={props.onAppendSpace}
          onSkipTapped={props.onVerifyDxBurst}
          onBackspaceTapped={props.onBackspace}
          onReplayTapped={props.onReplayCurrent}
          overrideChars={drillState.burstKeypadChars}
        />
      </div>
    </div>
  );
}

function InstantEchoStage(props: PracticeScreenProps) {
  const { profile, drillState } = props;
  const feedback = drillState.echoFeedback;

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0">
      <div
        className="flex-1 rounded-[22px] border-[1.5px] p-5 flex flex-col items-center justify-center text-center"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: !feedback
            ? 'var(--outline)'
            : feedback.correct
              ? 'var(--secondary)'
              : 'var(--error)',
        }}
      >
        <div
          className="font-mono-cw text-xs font-semibold"
          style={{
            color: !feedback
              ? 'var(--primary)'
              : feedback.correct
                ? 'var(--secondary)'
                : 'var(--error)',
          }}
        >
          {!feedback
            ? 'LISTEN & TAP IMMEDIATELY'
            : feedback.correct
              ? 'LOCKED IN ✓'
              : feedback.tapped === null
                ? 'SKIPPED · THAT WAS:'
                : `YOU TAPPED ${feedback.tapped} · SENT:`}
        </div>
        <div
          data-testid="instant_echo_display"
          className="font-mono-cw font-bold text-6xl my-3"
          style={{
            color: !feedback
              ? 'var(--text-secondary)'
              : feedback.correct
                ? 'var(--secondary)'
                : 'var(--error)',
          }}
        >
          {feedback ? feedback.expected : '?'}
        </div>
        <div className="text-sm font-mono-cw" style={{ color: 'var(--text-secondary)' }}>
          {feedback
            ? displayMorsePattern(feedback.expected)
            : 'React to the whole sound rhythm — don’t count dits.'}
        </div>
      </div>

      <div className="shrink-0">
        <AdaptiveCopyPad
          lessonNumber={drillState.lessonNumber}
          padLayout={profile.padLayout}
          onCharTapped={props.onAppendChar}
          onSpaceTapped={() => {}}
          onSkipTapped={props.onAppendSkip}
          onBackspaceTapped={() => {}}
          onReplayTapped={props.onReplayCurrent}
          singleCharMode
          highlightedCorrectChar={feedback?.expected ?? null}
          highlightedWrongChar={feedback && !feedback.correct ? feedback.tapped : null}
        />
      </div>
    </div>
  );
}

function ShadowingStage(props: PracticeScreenProps) {
  const { drillState } = props;
  const currentGroup = drillState.groups[drillState.shadowIndex] ?? '';
  const totalGroups = Math.max(1, drillState.groups.length);
  const isLong = currentGroup.length > 5;

  return (
    <div className="flex-1 flex flex-col justify-between gap-4 py-1">
      <div
        className="rounded-[22px] border-[1.5px] p-7 flex flex-col items-center justify-center text-center my-auto"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: drillState.shadowRevealed ? 'var(--secondary)' : 'var(--outline)',
        }}
      >
        <div className="font-mono-cw text-xs font-semibold" style={{ color: 'var(--primary)' }}>
          SHADOWING {drillState.shadowIndex + 1} / {totalGroups}
        </div>
        <div
          data-testid="shadowing_display"
          className={`font-mono-cw font-bold my-5 ${isLong ? 'text-3xl tracking-wider' : 'text-5xl tracking-[0.25em]'}`}
          style={{
            color: drillState.shadowRevealed ? 'var(--secondary)' : 'var(--text-secondary)',
          }}
        >
          {drillState.shadowRevealed
            ? currentGroup
            : [...currentGroup].map((c) => (c === ' ' ? '  ' : '•')).join(' ')}
        </div>
        <div className="text-sm font-mono-cw" style={{ color: 'var(--text-secondary)' }}>
          {drillState.shadowRevealed
            ? isLong
              ? `${DRILL_TRACK_META[drillState.drillTrack].shortLabel} · ${drillState.charWpm}/${drillState.effWpm} WPM`
              : [...currentGroup].map((c) => displayMorsePattern(c)).join('   ')
            : drillState.shadowPaused
              ? 'Paused — tap Resume when ready'
              : `Hear the full sound first — reveals after ${drillState.shadowDelayMs} ms`}
        </div>
      </div>

      <div className="space-y-2.5 shrink-0">
        <button
          type="button"
          data-testid="shadow_spoken_toggle"
          onClick={() => props.onToggleShadowSpokenReveal(!drillState.shadowSpokenRevealEnabled)}
          className="w-full h-12 rounded-xl border font-mono-cw text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          style={{
            backgroundColor: drillState.shadowSpokenRevealEnabled
              ? 'var(--secondary-container)'
              : 'var(--surface-high)',
            borderColor: drillState.shadowSpokenRevealEnabled
              ? 'var(--secondary)'
              : 'var(--outline)',
            color: drillState.shadowSpokenRevealEnabled
              ? 'var(--on-secondary-container)'
              : 'var(--text-primary)',
          }}
        >
          <Volume2 className="w-4 h-4" />
          Eyes-Free Spoken Reveal: {drillState.shadowSpokenRevealEnabled ? 'ON' : 'OFF'}
        </button>

        <div className="grid grid-cols-3 gap-2">
          {[
            { ms: 500, label: '0.5s' },
            { ms: 850, label: '0.85s' },
            { ms: 1300, label: '1.3s' },
          ].map(({ ms, label }) => {
            const selected = drillState.shadowDelayMs === ms;
            return (
              <button
                key={ms}
                type="button"
                onClick={() => props.onSelectShadowDelay(ms)}
                className="h-11 rounded-[10px] border font-mono-cw text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: selected
                    ? 'var(--primary-container)'
                    : 'var(--surface-high)',
                  borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                  color: selected
                    ? 'var(--on-primary-container)'
                    : 'var(--text-primary)',
                }}
              >
                Delay {label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            data-testid="shadow_replay_button"
            onClick={props.onReplayCurrent}
            className="h-13 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
          >
            <RotateCcw className="w-4 h-4" />
            Replay
          </button>
          <button
            type="button"
            data-testid="shadow_pause_button"
            onClick={props.onToggleShadowPause}
            className="h-13 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            {drillState.shadowPaused ? (
              <Play className="w-4 h-4 fill-current" />
            ) : (
              <Pause className="w-4 h-4" />
            )}
            {drillState.shadowPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>
    </div>
  );
}

function HeadCopyStage(props: PracticeScreenProps) {
  const { drillState } = props;
  const currentGroup = drillState.groups[drillState.headCopyIndex] ?? '';
  const totalGroups = Math.max(1, drillState.groups.length);
  const isLong = currentGroup.length > 6;

  return (
    <div className="flex-1 flex flex-col justify-between gap-4 py-1">
      <div
        className="rounded-[22px] border p-7 flex flex-col items-center justify-center text-center my-auto"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        <div className="font-mono-cw text-xs font-semibold" style={{ color: 'var(--primary)' }}>
          {drillState.drillTrack === 'KOCH'
            ? `GROUP ${drillState.headCopyIndex + 1} OF ${totalGroups}`
            : `${DRILL_TRACK_META[drillState.drillTrack].shortLabel.toUpperCase()} ${drillState.headCopyIndex + 1} OF ${totalGroups}`}
        </div>
        <div
          data-testid="head_copy_display"
          className={`font-mono-cw font-bold my-5 ${isLong ? 'text-3xl tracking-wider' : 'text-5xl tracking-[0.2em]'}`}
          style={{
            color: drillState.headCopyRevealed ? 'var(--primary)' : 'var(--text-secondary)',
          }}
        >
          {drillState.headCopyRevealed
            ? currentGroup
            : [...currentGroup].map((c) => (c === ' ' ? '  ' : '•')).join(' ')}
        </div>
        <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {drillState.headCopyRevealed
            ? 'Did you copy this group accurately in your head?'
            : 'Listen carefully, copy mentally, then tap Reveal.'}
        </div>
      </div>

      <div className="space-y-2.5 shrink-0">
        <button
          type="button"
          data-testid="head_copy_replay_button"
          onClick={props.onReplayCurrent}
          className="w-full h-12 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
        >
          <RotateCcw className="w-4 h-4" />
          Replay
        </button>

        {!drillState.headCopyRevealed ? (
          <button
            type="button"
            data-testid="head_copy_reveal_button"
            onClick={props.onRevealHeadCopy}
            className="w-full h-14 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            <Eye className="w-5 h-5" />
            Reveal Group
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="head_copy_missed_button"
              onClick={() => props.onGradeHeadCopy(false)}
              className="h-14 rounded-2xl font-bold text-base cursor-pointer"
              style={{
                backgroundColor: 'var(--error-container)',
                color: 'var(--on-error-container)',
              }}
            >
              Missed
            </button>
            <button
              type="button"
              data-testid="head_copy_got_it_button"
              onClick={() => props.onGradeHeadCopy(true)}
              className="h-14 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--secondary)',
                color: 'var(--on-secondary)',
              }}
            >
              <CheckCircle2 className="w-5 h-5" />
              Got It
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewDrillView({
  drillState,
  onPreviewChar,
  onStartWeakContrastDrill,
  onStartDrill,
  onNextLesson,
  onAbortDrill,
}: PracticeScreenProps) {
  const score = drillState.score;
  if (!score) return null;

  const isShadowing = drillState.copyMode === 'SHADOWING';
  const isKoch = drillState.drillTrack === 'KOCH';
  const passed = score.passedLesson;
  const accentColor = passed ? 'var(--secondary)' : 'var(--primary)';
  const accentBg = passed ? 'var(--secondary-container)' : 'var(--primary-container)';

  const focusPreview = Array.from(
    new Set([
      ...score.confusionPairs.flat(),
      ...score.weakChars.map((w) => w[0]).filter(Boolean),
    ]),
  )
    .slice(0, 3)
    .join('↔');

  return (
    <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
      {/* Big Score Hero */}
      <section
        className="rounded-[22px] border-[1.5px] p-5 flex flex-col items-center text-center"
        style={{ backgroundColor: 'var(--surface)', borderColor: accentColor }}
      >
        <span
          className="font-mono-cw text-[11px] font-semibold px-3 py-1 rounded-full"
          style={{ backgroundColor: accentBg, color: accentColor }}
        >
          {isShadowing
            ? 'SHADOWING WARM-UP COMPLETE'
            : !isKoch && passed
              ? `${DRILL_TRACK_META[drillState.drillTrack].shortLabel.toUpperCase()} · 90%+ SOLID COPY`
              : !isKoch
                ? `${DRILL_TRACK_META[drillState.drillTrack].shortLabel.toUpperCase()} DRILL COMPLETE`
                : passed
                  ? 'LCWO 90% TARGET PASSED'
                  : 'TARGET: 90% TO ADVANCE'}
        </span>

        <div
          data-testid="review_accuracy_text"
          className="font-mono-cw font-bold my-2"
          style={{ fontSize: isShadowing ? '2.75rem' : '3.75rem', color: accentColor }}
        >
          {isShadowing ? `${score.totalChars} chars` : `${score.accuracyPercent}%`}
        </div>

        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
          {isShadowing
            ? 'Great sound-first shadowing! Switch to Burst Pad or Short Groups to test recall.'
            : !isKoch
              ? `Copied ${DRILL_TRACK_META[drillState.drillTrack].title} bursts at ${drillState.charWpm}/${drillState.effWpm} WPM.`
              : drillState.unlockedNextLesson
                ? `Lesson ${drillState.lessonNumber + 1} unlocked! Ready for the next character.`
                : passed
                  ? `Clean copy on Lesson ${drillState.lessonNumber} at ${drillState.charWpm}/${drillState.effWpm} WPM.`
                  : `Keep practicing Lesson ${drillState.lessonNumber} — aim for 90% accuracy.`}
        </p>

        <div className="w-full flex gap-2.5">
          <TelemetryBadge label="CORRECT" value={`${score.correctChars}/${score.totalChars}`} />
          <TelemetryBadge label="ERRORS" value={`${score.errorCount}`} />
          <TelemetryBadge label="SPEED" value={`${drillState.charWpm}/${drillState.effWpm}`} />
        </div>
      </section>

      {/* Weak Characters & Contrast Drill */}
      {score.weakChars.length > 0 && (
        <section
          className="rounded-2xl border p-4 space-y-2.5"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
        >
          <div className="font-mono-cw text-[11px] font-semibold" style={{ color: 'var(--error)' }}>
            FOCUS CHARACTERS (TAP TO HEAR)
          </div>
          {score.confusionPairs.length > 0 && (
            <div className="font-mono-cw text-xs" style={{ color: 'var(--text-secondary)' }}>
              Confused pairs:{' '}
              {score.confusionPairs.map(([a, b]) => `${a} ↔ ${b}`).join(' · ')}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {score.weakChars.map((ch) => (
              <LessonCharChip
                key={ch}
                ch={ch}
                isNewInLesson={false}
                isPlaying={drillState.previewingChar === ch}
                onClick={() => onPreviewChar(ch)}
              />
            ))}
          </div>
          {isKoch && !isShadowing && (
            <button
              type="button"
              data-testid="review_contrast_drill_button"
              onClick={onStartWeakContrastDrill}
              className="w-full h-12 mt-1 rounded-2xl border font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}
            >
              <Shield className="w-4 h-4" />
              Contrast Recovery Drill ({focusPreview})
            </button>
          )}
        </section>
      )}

      {/* Levenshtein Diff Tape */}
      {!isShadowing && (
        <section
          className="rounded-2xl border p-4 space-y-2"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
        >
          <div
            className="font-mono-cw text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            LEVENSHTEIN COPY COMPARISON
          </div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Green = Match · Red (X→Y) = Wrong · X· = Missed · +Y = Extra
          </p>
          <DiffTapeView tokens={score.diffTokens} />
        </section>
      )}

      {/* Action Buttons */}
      <div className="flex gap-2.5 pb-4">
        <button
          type="button"
          data-testid="review_retry_button"
          onClick={onStartDrill}
          className="flex-1 h-13 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
          style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
        >
          <RotateCcw className="w-4 h-4" />
          Retry Lesson
        </button>
        {isKoch && !isShadowing && passed && drillState.lessonNumber < MAX_LESSON ? (
          <button
            type="button"
            data-testid="review_next_lesson_button"
            onClick={onNextLesson}
            className="flex-1 h-13 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--secondary)', color: 'var(--on-secondary)' }}
          >
            Lesson {drillState.lessonNumber + 1}
            <SkipForward className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            data-testid="review_done_button"
            onClick={onAbortDrill}
            className="flex-1 h-13 rounded-2xl font-bold text-sm cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            Done
          </button>
        )}
      </div>
    </div>
  );
}
