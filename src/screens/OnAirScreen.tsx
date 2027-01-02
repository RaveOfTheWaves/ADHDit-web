import {
  ArrowLeftRight,
  AudioWaveform,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Headphones,
  Keyboard,
  Play,
  Radio,
  RadioTower,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Touchpad,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useScreenWakeLock } from '../audio/wakeLock';
import {
  AdaptiveCopyPad,
  CwOscilloscopeBar,
  ToggleSwitch,
} from '../components/CwVisuals';
import { ditMsForWpm, formatTape } from '../domain/cwKeyerDecoder';
import { generateBursts } from '../domain/dxPotaGenerator';
import { displayMorsePattern, MORSE_TABLE } from '../domain/lcwoCurriculum';
import {
  COPY_MODE_META,
  type CopyMode,
  DRILL_TRACK_META,
  type DrillTrack,
  type HfAudioConfig,
  isHfRealismEnabled,
  KEYER_DECK_META,
  KEYER_MODE_META,
  type KeyerMode,
  type KeyerPromptDeck,
  QSO_FLOW_META,
  type QsoFlowMode,
  type UserProgressDoc,
} from '../domain/models';
import type {
  DrillUiState,
  KeyerUiState,
  QsoUiState,
} from '../state/useAdhditController';

type OnAirSubMode = 'BURSTS' | 'QSO_SIM' | 'KEYER';

export interface OnAirScreenProps {
  profile: UserProgressDoc;
  drillState: DrillUiState;
  qsoState: QsoUiState;
  keyerState: KeyerUiState;
  onPreviewPhrase: (phrase: string) => void;
  onSelectCopyMode: (mode: CopyMode) => void;
  onStartBurstDrill: (track: DrillTrack) => void;
  onToggleDxKochFilter: (enabled: boolean) => void;
  onSetQrnLevel: (level: number) => void;
  onToggleQsbFading: (enabled: boolean) => void;
  onTogglePitchDrift: (enabled: boolean) => void;
  onSelectQsoFlowMode: (mode: QsoFlowMode) => void;
  onStartNextQso: () => void;
  onReplayQsoAudio: () => void;
  onAppendQsoChar: (ch: string) => void;
  onAppendQsoSpace: () => void;
  onBackspaceQso: () => void;
  onSubmitQsoCallsign: () => void;
  onSubmitQsoExchange: () => void;
  onStopQso: () => void;
  onEnterKeyer: () => void;
  onExitKeyer: () => void;
  onSelectKeyerMode: (mode: KeyerMode) => void;
  onSelectKeyerDeck: (deck: KeyerPromptDeck) => void;
  onNextKeyerPrompt: () => void;
  onClearKeyerTape: () => void;
  onStraightKeyDown: () => void;
  onStraightKeyUp: () => void;
  onIambicDitChanged: (held: boolean) => void;
  onIambicDahChanged: (held: boolean) => void;
  onTogglePaddlesReversed: (reversed: boolean) => void;
  onOpenSettings: () => void;
}

export function OnAirScreen(props: OnAirScreenProps) {
  const [subMode, setSubMode] = useState<OnAirSubMode>('BURSTS');
  const [selectedBurstTrack, setSelectedBurstTrack] = useState<DrillTrack>('CALLSIGNS');
  const [showBandPanel, setShowBandPanel] = useState(false);

  const { profile, drillState, qsoState, keyerState } = props;
  const lesson = Math.max(1, Math.min(40, profile.currentLesson));
  const keepAwake =
    (subMode === 'QSO_SIM' && qsoState.activeStation !== null) || subMode === 'KEYER';
  useScreenWakeLock(keepAwake);

  return (
    <div className="h-full w-full flex flex-col px-4 py-3 gap-3 overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between shrink-0">
        <div>
          <div
            className="font-mono-cw text-[11px] font-medium tracking-wider"
            style={{ color: 'var(--primary)' }}
          >
            ON-AIR OPERATING DECK
          </div>
          <div className="font-mono-cw text-sm font-bold">
            {profile.charWpm}/{profile.effWpm} WPM · {profile.toneHz} Hz
          </div>
        </div>
        <button
          type="button"
          data-testid="onair_settings_button"
          aria-label="Open speed and tone settings"
          onClick={props.onOpenSettings}
          className="h-11 w-11 rounded-xl flex items-center justify-center cursor-pointer"
          style={{ color: 'var(--primary)' }}
        >
          <SlidersHorizontal className="w-5 h-5" />
        </button>
      </div>

      {/* 3-way Sub-Mode Switcher */}
      <div className="grid grid-cols-3 gap-2 shrink-0">
        {(
          [
            { id: 'BURSTS', label: 'Bursts', tag: 'onair_mode_bursts' },
            { id: 'QSO_SIM', label: 'QSO Sim', tag: 'onair_mode_qso' },
            { id: 'KEYER', label: 'Keyer', tag: 'onair_mode_keyer' },
          ] as const
        ).map((item) => {
          const selected = subMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.tag}
              onClick={() => setSubMode(item.id)}
              className="h-12 rounded-xl border font-mono-cw font-bold text-sm cursor-pointer transition-colors"
              style={{
                backgroundColor: selected ? 'var(--primary)' : 'var(--surface)',
                borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Band Conditions & Koch Filter Strip */}
      {subMode !== 'KEYER' && (
        <BandRealismAndFilterStrip
          lesson={lesson}
          hfConfig={drillState.hfConfig}
          kochFilterEnabled={drillState.dxKochFilterEnabled}
          expanded={showBandPanel}
          onToggleExpanded={() => setShowBandPanel((v) => !v)}
          onToggleKochFilter={props.onToggleDxKochFilter}
          onSetQrnLevel={props.onSetQrnLevel}
          onToggleQsbFading={props.onToggleQsbFading}
          onTogglePitchDrift={props.onTogglePitchDrift}
        />
      )}

      {/* Body */}
      {subMode === 'BURSTS' && (
        <OnAirBurstsPane
          profile={profile}
          lesson={lesson}
          selectedTrack={selectedBurstTrack}
          kochFilterEnabled={drillState.dxKochFilterEnabled}
          previewingPhrase={drillState.previewingPhrase}
          onSelectTrack={setSelectedBurstTrack}
          onPreviewPhrase={props.onPreviewPhrase}
          onSelectCopyMode={props.onSelectCopyMode}
          onStartBurstDrill={() => props.onStartBurstDrill(selectedBurstTrack)}
        />
      )}

      {subMode === 'QSO_SIM' && (
        <QsoSimulatorPane
          profile={profile}
          qsoState={qsoState}
          kochFilterEnabled={drillState.dxKochFilterEnabled}
          lesson={lesson}
          onSelectFlowMode={props.onSelectQsoFlowMode}
          onStartNextQso={props.onStartNextQso}
          onReplayQsoAudio={props.onReplayQsoAudio}
          onAppendChar={props.onAppendQsoChar}
          onAppendSpace={props.onAppendQsoSpace}
          onBackspace={props.onBackspaceQso}
          onSubmitCallsign={props.onSubmitQsoCallsign}
          onSubmitExchange={props.onSubmitQsoExchange}
          onStopQso={props.onStopQso}
        />
      )}

      {subMode === 'KEYER' && (
        <CwKeyerTrainerPane
          profile={profile}
          keyerState={keyerState}
          onEnterKeyer={props.onEnterKeyer}
          onExitKeyer={props.onExitKeyer}
          onSelectMode={props.onSelectKeyerMode}
          onSelectDeck={props.onSelectKeyerDeck}
          onNextPrompt={props.onNextKeyerPrompt}
          onClearTape={props.onClearKeyerTape}
          onStraightKeyDown={props.onStraightKeyDown}
          onStraightKeyUp={props.onStraightKeyUp}
          onIambicDitChanged={props.onIambicDitChanged}
          onIambicDahChanged={props.onIambicDahChanged}
          onTogglePaddlesReversed={props.onTogglePaddlesReversed}
        />
      )}
    </div>
  );
}

function BandRealismAndFilterStrip({
  lesson,
  hfConfig,
  kochFilterEnabled,
  expanded,
  onToggleExpanded,
  onToggleKochFilter,
  onSetQrnLevel,
  onToggleQsbFading,
  onTogglePitchDrift,
}: {
  lesson: number;
  hfConfig: HfAudioConfig;
  kochFilterEnabled: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onToggleKochFilter: (enabled: boolean) => void;
  onSetQrnLevel: (level: number) => void;
  onToggleQsbFading: (enabled: boolean) => void;
  onTogglePitchDrift: (enabled: boolean) => void;
}) {
  const bandParts: string[] = [];
  if (hfConfig.qrnLevel > 0.12) bandParts.push('Heavy QRN');
  else if (hfConfig.qrnLevel > 0.01) bandParts.push('Light QRN');
  if (hfConfig.qsbFading) bandParts.push('QSB');
  if (hfConfig.pitchDriftHz > 0) bandParts.push('±Pitch');
  const summary = `${kochFilterEnabled ? `Koch L${lesson} Only` : 'Full On-Air Chars'} · ${
    bandParts.length > 0 ? bandParts.join(' + ') : 'Clean HF'
  }`;

  const activeAccent = isHfRealismEnabled(hfConfig) || kochFilterEnabled;

  return (
    <div
      className="rounded-2xl border shrink-0 overflow-hidden"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: activeAccent ? 'var(--secondary)' : 'var(--outline-variant)',
      }}
    >
      <button
        type="button"
        data-testid="onair_band_filter_toggle"
        onClick={onToggleExpanded}
        className="w-full h-12 px-3.5 flex items-center justify-between gap-2 cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-4 h-4 shrink-0" style={{ color: 'var(--secondary)' }} />
          <span className="font-mono-cw text-xs font-semibold truncate">{summary}</span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
        ) : (
          <ChevronDown className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
        )}
      </button>

      {expanded && (
        <div
          className="px-3.5 pb-3.5 pt-2.5 space-y-3 border-t"
          style={{ borderColor: 'var(--outline-variant)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">Koch-Only Filter (Lesson {lesson})</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {kochFilterEnabled
                  ? `Strictly uses your ${lesson + 1} unlocked Koch chars.`
                  : 'Uses full realistic DX, POTA & Contest callsigns/numbers.'}
              </div>
            </div>
            <ToggleSwitch
              checked={kochFilterEnabled}
              onChange={onToggleKochFilter}
              ariaLabel="Toggle Koch-only filter"
              testId="dx_koch_filter_switch"
            />
          </div>

          <div className="space-y-1.5">
            <div
              className="font-mono-cw text-[11px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              HF BAND STATIC (QRN)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { lvl: 0, label: 'Clean' },
                { lvl: 0.08, label: 'Light QRN' },
                { lvl: 0.18, label: 'Heavy QRN' },
              ].map(({ lvl, label }) => {
                const selected = Math.abs(hfConfig.qrnLevel - lvl) < 0.02;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onSetQrnLevel(lvl)}
                    className="h-11 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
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

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onToggleQsbFading(!hfConfig.qsbFading)}
              className="h-11 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: hfConfig.qsbFading
                  ? 'var(--secondary-container)'
                  : 'var(--surface-high)',
                borderColor: hfConfig.qsbFading ? 'var(--secondary)' : 'var(--outline)',
                color: hfConfig.qsbFading
                  ? 'var(--on-secondary-container)'
                  : 'var(--text-primary)',
              }}
            >
              QSB Fading: {hfConfig.qsbFading ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onTogglePitchDrift(hfConfig.pitchDriftHz === 0)}
              className="h-11 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
              style={{
                backgroundColor:
                  hfConfig.pitchDriftHz > 0
                    ? 'var(--secondary-container)'
                    : 'var(--surface-high)',
                borderColor:
                  hfConfig.pitchDriftHz > 0 ? 'var(--secondary)' : 'var(--outline)',
                color:
                  hfConfig.pitchDriftHz > 0
                    ? 'var(--on-secondary-container)'
                    : 'var(--text-primary)',
              }}
            >
              Pitch Shift: {hfConfig.pitchDriftHz > 0 ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function OnAirBurstsPane({
  profile,
  lesson,
  selectedTrack,
  kochFilterEnabled,
  previewingPhrase,
  onSelectTrack,
  onPreviewPhrase,
  onSelectCopyMode,
  onStartBurstDrill,
}: {
  profile: UserProgressDoc;
  lesson: number;
  selectedTrack: DrillTrack;
  kochFilterEnabled: boolean;
  previewingPhrase: string | null;
  onSelectTrack: (track: DrillTrack) => void;
  onPreviewPhrase: (phrase: string) => void;
  onSelectCopyMode: (mode: CopyMode) => void;
  onStartBurstDrill: () => void;
}) {
  const burstTracks: DrillTrack[] = ['CALLSIGNS', 'EXCHANGES', 'ABBREVIATIONS'];
  const copyMode = profile.copyMode;

  const samples = useMemo(() => {
    if (kochFilterEnabled) {
      return generateBursts({
        track: selectedTrack,
        count: 5,
        kochFilterLesson: lesson,
      });
    }
    if (selectedTrack === 'CALLSIGNS') return ['K1MRE', 'DL2XYZ', 'JA1ABC', 'W7AW', 'G4RCD'];
    if (selectedTrack === 'EXCHANGES') return ['5NN CT', '5NN 04', '5NN US-1234', 'ATT', 'TU 5NN'];
    return ['CQ POTA', 'QRL?', 'US-1234', 'DE', 'TU 73'];
  }, [selectedTrack, kochFilterEnabled, lesson]);

  const modeLabel =
    copyMode === 'TAP_PAD' || copyMode === 'INSTANT_ECHO'
      ? 'Burst Pad'
      : COPY_MODE_META[copyMode].label;

  return (
    <div className="flex-1 overflow-y-auto space-y-3 pb-2">
      <div className="grid grid-cols-3 gap-2">
        {burstTracks.map((track) => {
          const selected = track === selectedTrack;
          return (
            <button
              key={track}
              type="button"
              data-testid={`burst_track_${track.toLowerCase()}`}
              onClick={() => onSelectTrack(track)}
              className="h-12 rounded-xl border font-mono-cw text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: selected
                  ? 'var(--primary-container)'
                  : 'var(--surface)',
                borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                color: selected
                  ? 'var(--on-primary-container)'
                  : 'var(--text-primary)',
              }}
            >
              {DRILL_TRACK_META[track].shortLabel}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-testid="onair_start_burst_button"
        onClick={onStartBurstDrill}
        className="w-full h-14 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
        style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
      >
        <Play className="w-5 h-5 fill-current" />
        Start 12 {DRILL_TRACK_META[selectedTrack].shortLabel} · {modeLabel}
      </button>

      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div className="font-mono-cw text-[11px] font-semibold" style={{ color: 'var(--primary)' }}>
          {DRILL_TRACK_META[selectedTrack].title.toUpperCase()} · TAP TO HEAR
        </div>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {DRILL_TRACK_META[selectedTrack].subtitle}
        </p>
        <div className="flex flex-wrap gap-2">
          {samples.map((phrase) => {
            const isPlaying = previewingPhrase === phrase;
            return (
              <button
                key={phrase}
                type="button"
                onClick={() => onPreviewPhrase(phrase)}
                className="min-h-[44px] px-3 py-2 rounded-[10px] border font-mono-cw font-bold text-sm cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: isPlaying ? 'var(--primary)' : 'var(--surface-high)',
                  borderColor: isPlaying ? 'var(--primary)' : 'var(--outline)',
                  color: isPlaying ? 'var(--on-primary)' : 'var(--text-primary)',
                }}
              >
                {phrase}
              </button>
            );
          })}
        </div>
      </section>

      <section
        className="rounded-2xl border p-3.5 space-y-2"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div
          className="font-mono-cw text-[11px] font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          BURST COPY STYLE
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              { mode: 'TAP_PAD', label: 'Burst Pad', icon: Touchpad },
              { mode: 'SHADOWING', label: 'Shadowing', icon: Clock },
              { mode: 'HEAD_COPY', label: 'Head Copy', icon: Headphones },
              { mode: 'KEYBOARD', label: 'Keyboard', icon: Keyboard },
            ] as const
          ).map(({ mode, label, icon: Icon }) => {
            const selected =
              copyMode === mode || (mode === 'TAP_PAD' && copyMode === 'INSTANT_ECHO');
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectCopyMode(mode)}
                className="shrink-0 h-12 px-3 rounded-[10px] border inline-flex items-center gap-1.5 font-mono-cw text-xs font-bold cursor-pointer"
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
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function QsoSimulatorPane({
  profile,
  qsoState,
  kochFilterEnabled,
  lesson,
  onSelectFlowMode,
  onStartNextQso,
  onReplayQsoAudio,
  onAppendChar,
  onAppendSpace,
  onBackspace,
  onSubmitCallsign,
  onSubmitExchange,
  onStopQso,
}: {
  profile: UserProgressDoc;
  qsoState: QsoUiState;
  kochFilterEnabled: boolean;
  lesson: number;
  onSelectFlowMode: (mode: QsoFlowMode) => void;
  onStartNextQso: () => void;
  onReplayQsoAudio: () => void;
  onAppendChar: (ch: string) => void;
  onAppendSpace: () => void;
  onBackspace: () => void;
  onSubmitCallsign: () => void;
  onSubmitExchange: () => void;
  onStopQso: () => void;
}) {
  // Keyboard copy support during active QSO
  useEffect(() => {
    if (!qsoState.activeStation || qsoState.step === 'LOGGED_RESULT') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        onBackspace();
      } else if (e.key === ' ') {
        e.preventDefault();
        onAppendSpace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (qsoState.step === 'COPY_CALLSIGN') onSubmitCallsign();
        else onSubmitExchange();
      } else if (e.key.length === 1 && e.key.toUpperCase() in MORSE_TABLE) {
        e.preventDefault();
        onAppendChar(e.key.toUpperCase());
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    onAppendChar,
    onAppendSpace,
    onBackspace,
    onSubmitCallsign,
    onSubmitExchange,
    qsoState.activeStation,
    qsoState.step,
  ]);

  const station = qsoState.activeStation;

  return (
    <div className="flex-1 flex flex-col gap-2.5 min-h-0 overflow-y-auto">
      <div className="grid grid-cols-3 gap-1.5 shrink-0">
        {(['MIXED', 'POTA_HUNTER', 'CONTEST_SP'] as QsoFlowMode[]).map((mode) => {
          const selected = qsoState.flowMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-testid={`qso_flow_${mode.toLowerCase()}`}
              onClick={() => onSelectFlowMode(mode)}
              className="h-12 px-1 rounded-[10px] border font-mono-cw text-[11px] font-bold cursor-pointer"
              style={{
                backgroundColor: selected
                  ? 'var(--primary-container)'
                  : 'var(--surface)',
                borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                color: selected
                  ? 'var(--on-primary-container)'
                  : 'var(--text-primary)',
              }}
            >
              {QSO_FLOW_META[mode].shortLabel}
            </button>
          );
        })}
      </div>

      {!station ? (
        <section
          className="rounded-[22px] border p-5 space-y-3"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <RadioTower className="w-5 h-5" style={{ color: 'var(--primary)' }} />
              <h2 className="font-display font-bold text-base">
                {QSO_FLOW_META[qsoState.flowMode].title}
              </h2>
            </div>
            {qsoState.qsosLogged > 0 && (
              <span className="font-mono-cw text-xs font-bold" style={{ color: 'var(--secondary)' }}>
                {qsoState.cleanQsos}/{qsoState.qsosLogged} clean
              </span>
            )}
          </div>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {QSO_FLOW_META[qsoState.flowMode].subtitle}
          </p>
          {kochFilterEnabled && (
            <div className="font-mono-cw text-xs" style={{ color: 'var(--secondary)' }}>
              Koch Filter active — callsigns &amp; exchanges use Lesson {lesson} characters.
            </div>
          )}
          <button
            type="button"
            data-testid="qso_start_button"
            onClick={onStartNextQso}
            className="w-full h-14 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            <Play className="w-5 h-5 fill-current" />
            Tune Next Calling Station
          </button>
        </section>
      ) : (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          <CwOscilloscopeBar
            toneActive={qsoState.toneActive}
            toneHz={Math.max(300, Math.min(1200, profile.toneHz + station.pitchOffsetHz))}
          />

          <div className="flex items-center justify-between">
            <span className="font-mono-cw text-xs font-semibold" style={{ color: 'var(--primary)' }}>
              {station.flow === 'POTA_HUNTER' ? 'POTA' : 'CONTEST S&P'}
              {station.pitchOffsetHz > 0
                ? ` · +${station.pitchOffsetHz} Hz`
                : station.pitchOffsetHz < 0
                  ? ` · ${station.pitchOffsetHz} Hz`
                  : ''}{' '}
              · LOGGED {qsoState.cleanQsos}/{qsoState.qsosLogged}
            </span>
            <button
              type="button"
              data-testid="qso_stop_button"
              aria-label="Leave QSO simulator"
              onClick={onStopQso}
              className="h-9 w-9 rounded-lg flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {qsoState.step === 'COPY_CALLSIGN' && (
            <>
              <div
                className="flex-1 min-h-[100px] rounded-[22px] border-[1.5px] p-4 flex flex-col items-center justify-center text-center"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--primary)' }}
              >
                <div className="font-mono-cw text-[11px]" style={{ color: 'var(--primary)' }}>
                  STEP 1 OF 2 · COPY CALLING STATION
                </div>
                <div
                  data-testid="qso_callsign_display"
                  className="font-mono-cw font-bold mt-2"
                  style={{
                    fontSize: qsoState.callsignInput ? '2rem' : '1rem',
                    letterSpacing: qsoState.callsignInput ? '0.14em' : 'normal',
                    color: qsoState.callsignInput
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {qsoState.callsignInput || 'Listen to CQ & tap callsign…'}
                </div>
              </div>
              <button
                type="button"
                data-testid="qso_submit_callsign_button"
                onClick={onSubmitCallsign}
                className="h-12 w-full rounded-2xl font-bold text-sm shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
              >
                Answer Station &amp; Copy Exchange
              </button>
              <AdaptiveCopyPad
                lessonNumber={lesson}
                padLayout={profile.padLayout}
                onCharTapped={onAppendChar}
                onSpaceTapped={() => {}}
                onSkipTapped={onSubmitCallsign}
                onBackspaceTapped={onBackspace}
                onReplayTapped={onReplayQsoAudio}
                overrideChars={station.callsignKeypad}
              />
            </>
          )}

          {qsoState.step === 'COPY_EXCHANGE' && (
            <>
              <div
                className="flex-1 min-h-[100px] rounded-[22px] border-[1.5px] p-4 flex flex-col items-center justify-center text-center"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--secondary)' }}
              >
                <div className="font-mono-cw text-[11px]" style={{ color: 'var(--secondary)' }}>
                  STEP 2 OF 2 · COPY EXCHANGE (CALL: {qsoState.callsignInput || '—'})
                </div>
                <div
                  data-testid="qso_exchange_display"
                  className="font-mono-cw font-bold mt-2"
                  style={{
                    fontSize: qsoState.exchangeInput ? '1.85rem' : '0.95rem',
                    letterSpacing: qsoState.exchangeInput ? '0.12em' : 'normal',
                    color: qsoState.exchangeInput
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {qsoState.exchangeInput || station.exchangeHint}
                </div>
              </div>
              <button
                type="button"
                data-testid="qso_submit_exchange_button"
                onClick={onSubmitExchange}
                className="h-12 w-full rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--secondary)', color: 'var(--on-secondary)' }}
              >
                <CheckCircle2 className="w-5 h-5" />
                Log QSO &amp; Send TU
              </button>
              <AdaptiveCopyPad
                lessonNumber={lesson}
                padLayout={profile.padLayout}
                onCharTapped={onAppendChar}
                onSpaceTapped={onAppendSpace}
                onSkipTapped={onSubmitExchange}
                onBackspaceTapped={onBackspace}
                onReplayTapped={onReplayQsoAudio}
                overrideChars={station.exchangeKeypad}
              />
            </>
          )}

          {qsoState.step === 'LOGGED_RESULT' && (
            <>
              <div
                className="flex-1 rounded-[22px] border-[1.5px] p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: qsoState.lastResult?.fullCleanQso
                    ? 'var(--secondary)'
                    : 'var(--tertiary)',
                }}
              >
                <div
                  data-testid="qso_result_header"
                  className="font-mono-cw text-base font-bold"
                  style={{
                    color: qsoState.lastResult?.fullCleanQso
                      ? 'var(--secondary)'
                      : 'var(--tertiary)',
                  }}
                >
                  {qsoState.lastResult?.fullCleanQso
                    ? 'CLEAN QSO LOGGED ✓'
                    : 'QSO LOGGED — CHECK COPY'}
                </div>

                {qsoState.lastResult && (
                  <>
                    <QsoCompareRow
                      label="CALLSIGN"
                      expected={qsoState.lastResult.expectedCall}
                      actual={qsoState.lastResult.loggedCall || '(blank)'}
                      matched={qsoState.lastResult.callMatch}
                    />
                    <QsoCompareRow
                      label="EXCHANGE"
                      expected={qsoState.lastResult.expectedExchange}
                      actual={qsoState.lastResult.loggedExchange || '(blank)'}
                      matched={qsoState.lastResult.exchangeMatch}
                    />
                  </>
                )}

                <div className="font-mono-cw text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Station confirmed: &ldquo;{station.confirmationAudio}&rdquo;
                </div>
              </div>

              <div className="flex gap-2.5 shrink-0">
                <button
                  type="button"
                  data-testid="qso_replay_confirm_button"
                  onClick={onReplayQsoAudio}
                  className="flex-1 h-13 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
                >
                  <RotateCcw className="w-4 h-4" />
                  Replay TU
                </button>
                <button
                  type="button"
                  data-testid="qso_next_station_button"
                  onClick={onStartNextQso}
                  className="flex-[1.4] h-13 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
                >
                  <SkipForward className="w-4 h-4" />
                  Next Station
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function QsoCompareRow({
  label,
  expected,
  actual,
  matched,
}: {
  label: string;
  expected: string;
  actual: string;
  matched: boolean;
}) {
  return (
    <div
      className="rounded-xl p-3"
      style={{ backgroundColor: 'var(--surface-high)' }}
    >
      <div className="font-mono-cw text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </div>
      <div className="flex items-center justify-between gap-2 mt-1">
        <span className="font-mono-cw font-bold text-base">Sent: {expected}</span>
        <span
          className="font-mono-cw font-bold text-sm"
          style={{ color: matched ? 'var(--secondary)' : 'var(--error)' }}
        >
          {matched ? '✓ EXACT' : `You: ${actual}`}
        </span>
      </div>
    </div>
  );
}

function CwKeyerTrainerPane({
  profile,
  keyerState,
  onEnterKeyer,
  onExitKeyer,
  onSelectMode,
  onSelectDeck,
  onNextPrompt,
  onClearTape,
  onStraightKeyDown,
  onStraightKeyUp,
  onIambicDitChanged,
  onIambicDahChanged,
  onTogglePaddlesReversed,
}: {
  profile: UserProgressDoc;
  keyerState: KeyerUiState;
  onEnterKeyer: () => void;
  onExitKeyer: () => void;
  onSelectMode: (mode: KeyerMode) => void;
  onSelectDeck: (deck: KeyerPromptDeck) => void;
  onNextPrompt: () => void;
  onClearTape: () => void;
  onStraightKeyDown: () => void;
  onStraightKeyUp: () => void;
  onIambicDitChanged: (held: boolean) => void;
  onIambicDahChanged: (held: boolean) => void;
  onTogglePaddlesReversed: (reversed: boolean) => void;
}) {
  const enterRef = useRef(onEnterKeyer);
  const exitRef = useRef(onExitKeyer);
  enterRef.current = onEnterKeyer;
  exitRef.current = onExitKeyer;

  useEffect(() => {
    enterRef.current();
    return () => exitRef.current();
  }, []);

  // Desktop keyboard shortcuts for Keyer: Z / [ = DIT, X / ] = DAH, Space = Straight Key
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (keyerState.mode === 'STRAIGHT_KEY' && e.code === 'Space') {
        e.preventDefault();
        onStraightKeyDown();
      } else if (keyerState.mode === 'IAMBIC') {
        if (e.key === 'z' || e.key === 'Z' || e.key === '[') {
          e.preventDefault();
          onIambicDitChanged(true);
        } else if (e.key === 'x' || e.key === 'X' || e.key === ']') {
          e.preventDefault();
          onIambicDahChanged(true);
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (keyerState.mode === 'STRAIGHT_KEY' && e.code === 'Space') {
        e.preventDefault();
        onStraightKeyUp();
      } else if (keyerState.mode === 'IAMBIC') {
        if (e.key === 'z' || e.key === 'Z' || e.key === '[') {
          e.preventDefault();
          onIambicDitChanged(false);
        } else if (e.key === 'x' || e.key === 'X' || e.key === ']') {
          e.preventDefault();
          onIambicDahChanged(false);
        }
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [
    keyerState.mode,
    onIambicDahChanged,
    onIambicDitChanged,
    onStraightKeyDown,
    onStraightKeyUp,
  ]);

  // Losing focus swallows the keyup/pointerup, so release everything or the keyer sends forever
  useEffect(() => {
    const releaseAll = () => {
      onIambicDitChanged(false);
      onIambicDahChanged(false);
      onStraightKeyUp();
    };
    const onVisibility = () => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [onIambicDahChanged, onIambicDitChanged, onStraightKeyUp]);

  const activePrompt = keyerState.prompts[keyerState.promptIndex] ?? null;
  const ditMs = ditMsForWpm(profile.charWpm);

  return (
    <div className="flex-1 flex flex-col gap-2.5 min-h-0">
      {/* Mode selector */}
      <div className="grid grid-cols-2 gap-2 shrink-0">
        {(['IAMBIC', 'STRAIGHT_KEY'] as KeyerMode[]).map((mode) => {
          const selected = keyerState.mode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-testid={`keyer_mode_${mode.toLowerCase()}`}
              onClick={() => onSelectMode(mode)}
              className="h-12 rounded-xl border font-mono-cw text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: selected
                  ? 'var(--primary-container)'
                  : 'var(--surface)',
                borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                color: selected
                  ? 'var(--on-primary-container)'
                  : 'var(--text-primary)',
              }}
            >
              {KEYER_MODE_META[mode].shortLabel}
            </button>
          );
        })}
      </div>

      {/* Prompt Deck chips */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {(['KOCH', 'POTA', 'CONTEST', 'FREE_KEY'] as KeyerPromptDeck[]).map((deck) => {
          const selected = keyerState.promptDeck === deck;
          return (
            <button
              key={deck}
              type="button"
              data-testid={`keyer_deck_${deck.toLowerCase()}`}
              onClick={() => onSelectDeck(deck)}
              className="shrink-0 h-11 px-3 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: selected
                  ? 'var(--secondary-container)'
                  : 'var(--surface-high)',
                borderColor: selected ? 'var(--secondary)' : 'var(--outline)',
                color: selected
                  ? 'var(--on-secondary-container)'
                  : 'var(--text-primary)',
              }}
            >
              {KEYER_DECK_META[deck].shortLabel}
            </button>
          );
        })}
      </div>

      {/* Target Prompt Card */}
      {activePrompt && (
        <div
          className="rounded-2xl border-[1.5px] px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: keyerState.promptMatched
              ? 'var(--secondary-container)'
              : 'var(--surface)',
            borderColor: keyerState.promptMatched ? 'var(--secondary)' : 'var(--outline)',
          }}
        >
          <div>
            <div
              className="font-mono-cw text-[11px] font-semibold"
              style={{
                color: keyerState.promptMatched ? 'var(--secondary)' : 'var(--primary)',
              }}
            >
              {keyerState.promptMatched ? 'CLEAN SEND ✓' : 'SEND TARGET'}
            </div>
            <div className="flex items-center gap-2.5">
              <span
                data-testid="keyer_target_prompt"
                className="font-mono-cw font-bold text-2xl"
              >
                {activePrompt}
              </span>
              {activePrompt.length === 1 && (
                <span className="font-mono-cw text-base" style={{ color: 'var(--primary)' }}>
                  {displayMorsePattern(activePrompt)}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            data-testid="keyer_next_prompt"
            onClick={onNextPrompt}
            className="h-11 px-4 rounded-xl border font-semibold text-sm cursor-pointer"
            style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
          >
            Next
          </button>
        </div>
      )}

      {/* Live Sidetone Oscilloscope */}
      <div className="shrink-0">
        <CwOscilloscopeBar toneActive={keyerState.keyDown} toneHz={profile.toneHz} />
      </div>

      {/* Decoded Tape Display */}
      <div
        className="flex-1 min-h-[120px] rounded-[22px] border p-3.5 flex flex-col justify-between"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="font-mono-cw text-[11px] truncate"
            style={{ color: 'var(--primary)' }}
          >
            {keyerState.lastTimingFeedback
              ? `${keyerState.lastTimingFeedback.verdict} · ${keyerState.lastTimingFeedback.durationMs}ms`
              : KEYER_MODE_META[keyerState.mode].description}
          </span>
          <button
            type="button"
            data-testid="keyer_clear_button"
            aria-label="Clear decoded tape"
            onClick={onClearTape}
            className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div className="text-center my-1">
          <div
            data-testid="keyer_decoded_text"
            className="font-mono-cw font-bold break-all"
            style={{
              fontSize: keyerState.decodedText ? '1.85rem' : '1rem',
              letterSpacing: keyerState.decodedText ? '0.14em' : 'normal',
              color: keyerState.decodedText
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
            }}
          >
            {keyerState.decodedText || 'Key below to decode live CW…'}
          </div>
          <div
            className="font-mono-cw font-bold text-2xl tracking-[0.25em] min-h-[32px] mt-1"
            style={{ color: 'var(--primary)' }}
          >
            {formatTape(keyerState.currentSymbols) || '\u00A0'}
          </div>
        </div>

        <div
          className="font-mono-cw text-[11px] text-center"
          style={{ color: 'var(--text-secondary)' }}
        >
          Target: {profile.charWpm} WPM (1 dit = {ditMs} ms) · Keys:{' '}
          {keyerState.mode === 'IAMBIC' ? 'Z/[ = DIT, X/] = DAH' : 'Space = Key'}
        </div>
      </div>

      {/* Tactile Paddles / Straight Key Pad */}
      {keyerState.mode === 'IAMBIC' ? (
        <div className="space-y-2.5 shrink-0 cw-tactile">
          <button
            type="button"
            data-testid="keyer_reverse_paddles_toggle"
            onClick={() => onTogglePaddlesReversed(!keyerState.paddlesReversed)}
            className="w-full h-11 rounded-[10px] border font-mono-cw text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{
              backgroundColor: keyerState.paddlesReversed
                ? 'var(--secondary-container)'
                : 'var(--surface-high)',
              borderColor: keyerState.paddlesReversed
                ? 'var(--secondary)'
                : 'var(--outline)',
              color: keyerState.paddlesReversed
                ? 'var(--on-secondary-container)'
                : 'var(--text-primary)',
            }}
          >
            <ArrowLeftRight className="w-4 h-4" />
            {keyerState.paddlesReversed
              ? 'Swap DIT / DAH · DAH Left | DIT Right'
              : 'Swap DIT / DAH · DIT Left | DAH Right'}
          </button>

          <div className="grid grid-cols-2 gap-3 cw-tactile">
            {keyerState.paddlesReversed ? (
              <>
                <IambicPaddleButton
                  symbol="−"
                  label="DAH"
                  held={keyerState.dahPaddleHeld}
                  isPrimaryStyle={false}
                  testId="keyer_paddle_dah"
                  onStateChanged={onIambicDahChanged}
                />
                <IambicPaddleButton
                  symbol="·"
                  label="DIT"
                  held={keyerState.ditPaddleHeld}
                  isPrimaryStyle
                  testId="keyer_paddle_dit"
                  onStateChanged={onIambicDitChanged}
                />
              </>
            ) : (
              <>
                <IambicPaddleButton
                  symbol="·"
                  label="DIT"
                  held={keyerState.ditPaddleHeld}
                  isPrimaryStyle
                  testId="keyer_paddle_dit"
                  onStateChanged={onIambicDitChanged}
                />
                <IambicPaddleButton
                  symbol="−"
                  label="DAH"
                  held={keyerState.dahPaddleHeld}
                  isPrimaryStyle={false}
                  testId="keyer_paddle_dah"
                  onStateChanged={onIambicDahChanged}
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          data-testid="keyer_straight_pad"
          aria-label="Press and hold straight key"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            onStraightKeyDown();
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            onStraightKeyUp();
          }}
          onPointerCancel={() => onStraightKeyUp()}
          onContextMenu={(e) => e.preventDefault()}
          className="cw-tactile shrink-0 w-full h-[116px] rounded-[20px] border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
          style={{
            backgroundColor: keyerState.keyDown
              ? 'var(--primary)'
              : 'var(--surface-high)',
            borderColor: keyerState.keyDown ? 'var(--primary)' : 'var(--outline)',
            color: keyerState.keyDown ? 'var(--on-primary)' : 'var(--text-primary)',
          }}
        >
          <AudioWaveform
            className="w-8 h-8"
            style={{ color: keyerState.keyDown ? 'var(--on-primary)' : 'var(--primary)' }}
          />
          <span className="font-mono-cw font-bold text-sm">
            {keyerState.keyDown
              ? 'KEY DOWN · TRANSMITTING'
              : 'PRESS & HOLD STRAIGHT KEY'}
          </span>
        </div>
      )}
    </div>
  );
}

function IambicPaddleButton({
  symbol,
  label,
  held,
  isPrimaryStyle,
  testId,
  onStateChanged,
}: {
  symbol: string;
  label: string;
  held: boolean;
  isPrimaryStyle: boolean;
  testId: string;
  onStateChanged: (held: boolean) => void;
}) {
  const activeBg = isPrimaryStyle ? 'var(--primary)' : 'var(--secondary)';
  const activeFg = isPrimaryStyle ? 'var(--on-primary)' : 'var(--on-secondary)';

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={testId}
      aria-label={`${label} paddle`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onStateChanged(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        onStateChanged(false);
      }}
      onPointerCancel={() => onStateChanged(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="cw-tactile h-[112px] rounded-[18px] border-2 flex flex-col items-center justify-center cursor-pointer transition-colors"
      style={{
        backgroundColor: held ? activeBg : 'var(--surface-high)',
        borderColor: held ? activeBg : 'var(--outline)',
        color: held ? activeFg : 'var(--text-primary)',
      }}
    >
      <span
        className="font-mono-cw font-bold text-4xl leading-none"
        style={{ color: held ? activeFg : activeBg }}
      >
        {symbol}
      </span>
      <span className="font-mono-cw font-bold text-sm mt-1">{label}</span>
    </div>
  );
}
