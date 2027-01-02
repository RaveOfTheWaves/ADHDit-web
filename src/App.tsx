import {
  AudioWaveform,
  BarChart3,
  GraduationCap,
  RadioTower,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { LessonsScreen } from './screens/LessonsScreen';
import { OnAirScreen } from './screens/OnAirScreen';
import { PracticeScreen } from './screens/PracticeScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsScreen } from './screens/StatsScreen';
import { useAppUpdate } from './state/useAppUpdate';
import { useAdhditController } from './state/useAdhditController';

type AppTab = 'PRACTICE' | 'ON_AIR' | 'LESSONS' | 'STATS' | 'SETTINGS';

const TABS: {
  id: AppTab;
  label: string;
  tag: string;
  icon: typeof AudioWaveform;
}[] = [
  { id: 'PRACTICE', label: 'Koch', tag: 'tab_practice', icon: AudioWaveform },
  { id: 'ON_AIR', label: 'On-Air', tag: 'tab_on_air', icon: RadioTower },
  { id: 'LESSONS', label: 'Lessons', tag: 'tab_lessons', icon: GraduationCap },
  { id: 'STATS', label: 'Progress', tag: 'tab_stats', icon: BarChart3 },
  { id: 'SETTINGS', label: 'Settings', tag: 'tab_settings', icon: SlidersHorizontal },
];

export function App() {
  const ctrl = useAdhditController();
  const { updateReady, applyUpdate } = useAppUpdate();
  const [selectedTab, setSelectedTab] = useState<AppTab>('PRACTICE');

  const hideChrome = ctrl.drillState.phase !== 'IDLE';

  useEffect(() => {
    if (selectedTab !== 'ON_AIR') {
      ctrl.shutdownOnAir();
    }
  }, [selectedTab, ctrl.shutdownOnAir]);

  const downloadBackup = () => {
    const { json, filename } = ctrl.exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    ctrl.showBanner(`Saved ${filename}`);
  };

  const shareBackup = async () => {
    const { json, filename } = ctrl.exportBackupJson();
    try {
      const file = new File([json], filename, { type: 'application/json' });
      if (
        typeof navigator !== 'undefined' &&
        'canShare' in navigator &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `ADHDit CW Progress Backup`,
          text: 'Attached is your ADHDit Morse code progress backup.',
          files: [file],
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    downloadBackup();
  };

  const practiceProps = {
    profile: ctrl.profile,
    sessions: ctrl.sessions,
    drillState: ctrl.drillState,
    speechSupported: ctrl.speechSupported,
    onToggleAdaptiveProtection: ctrl.toggleAdaptiveProtection,
    onToggleShadowSpokenReveal: ctrl.toggleShadowSpokenReveal,
    onSetQrnLevel: ctrl.setQrnNoiseLevel,
    onToggleQsbFading: ctrl.toggleQsbFading,
    onTogglePitchDrift: ctrl.togglePitchDrift,
    onSelectSprintMinutes: ctrl.setSprintDurationMinutes,
    onDismissSprintStopAndRest: ctrl.dismissSprintStopAndRest,
    onExtendSprintMinutes: () => ctrl.extendSprintMinutes(3),
    onPreviewChar: ctrl.previewCharacter,
    onSelectGroupLength: (len: number) =>
      ctrl.updateSpeedAndFormat({ groupLength: len }),
    onSelectCopyMode: (mode: typeof ctrl.profile.copyMode) =>
      ctrl.updateSpeedAndFormat({ copyMode: mode }),
    onSelectShadowDelay: ctrl.setShadowDelay,
    onStartDrill: () => ctrl.startDrill([], 'KOCH'),
    onStartWeakContrastDrill: ctrl.startWeakContrastDrill,
    onAppendChar: ctrl.appendCopiedChar,
    onAppendSpace: ctrl.appendSpace,
    onAppendSkip: ctrl.appendMissedPlaceholder,
    onBackspace: ctrl.backspaceCopiedChar,
    onReplayCurrent: ctrl.replayCurrentItem,
    onVerifyDxBurst: ctrl.verifyCurrentDxBurst,
    onToggleShadowPause: ctrl.toggleShadowPause,
    onKeyboardChanged: ctrl.onKeyboardInputChanged,
    onRevealHeadCopy: ctrl.revealHeadCopyGroup,
    onGradeHeadCopy: ctrl.gradeHeadCopyGroup,
    onFinishAndGrade: ctrl.finishAndGradeDrill,
    onAbortDrill: ctrl.abortDrill,
    onNextLesson: ctrl.advanceToNextLessonAndReset,
    onOpenSettings: () => setSelectedTab('SETTINGS'),
    onOpenLessons: () => setSelectedTab('LESSONS'),
  };

  return (
    <div
      className="h-full w-full flex flex-col md:flex-row overflow-hidden pt-safe"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--text-primary)' }}
    >
      {/* Desktop / Tablet Navigation Rail */}
      {!hideChrome && (
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex flex-col items-center w-[88px] shrink-0 border-r py-4 gap-2"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-variant)',
          }}
        >
          <div className="mb-3 flex flex-col items-center">
            <span
              className="font-mono-cw font-bold text-xs tracking-widest px-2 py-1 rounded-lg"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              CW
            </span>
          </div>
          {TABS.map(({ id, label, tag, icon: Icon }) => {
            const active = selectedTab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`rail_${tag}`}
                onClick={() => setSelectedTab(id)}
                className="w-16 py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                  color: active ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-5 h-5" />
                <span className="tab-label text-[11px] font-semibold">{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Main Centered Radio Console Column */}
      <main className="flex-1 min-h-0 flex justify-center overflow-hidden relative">
        <div className="w-full max-w-[700px] h-full flex flex-col overflow-hidden">
          {updateReady && !hideChrome && (
            <div
              role="status"
              data-testid="update_banner"
              className="shrink-0 mx-4 mt-3 pl-4 pr-2 py-2 rounded-xl border flex items-center justify-between gap-3 text-sm font-medium"
              style={{ backgroundColor: 'var(--surface-high)', borderColor: 'var(--primary)' }}
            >
              A new version is ready
              <button
                type="button"
                data-testid="update_reload_button"
                onClick={applyUpdate}
                className="h-11 px-4 rounded-xl font-bold cursor-pointer"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
              >
                Reload
              </button>
            </div>
          )}
          {!ctrl.loaded ? (
            <div className="flex-1 flex items-center justify-center">
              <div
                className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin"
                style={{ borderColor: 'var(--primary)', borderTopColor: 'transparent' }}
              />
            </div>
          ) : hideChrome ? (
            <PracticeScreen {...practiceProps} />
          ) : selectedTab === 'PRACTICE' ? (
            <PracticeScreen {...practiceProps} />
          ) : selectedTab === 'ON_AIR' ? (
            <OnAirScreen
              profile={ctrl.profile}
              drillState={ctrl.drillState}
              qsoState={ctrl.qsoState}
              keyerState={ctrl.keyerState}
              onPreviewPhrase={ctrl.previewPhrase}
              onSelectCopyMode={(mode) => ctrl.updateSpeedAndFormat({ copyMode: mode })}
              onStartBurstDrill={ctrl.startOnAirBurstDrill}
              onToggleDxKochFilter={ctrl.toggleDxKochFilter}
              onSetQrnLevel={ctrl.setQrnNoiseLevel}
              onToggleQsbFading={ctrl.toggleQsbFading}
              onTogglePitchDrift={ctrl.togglePitchDrift}
              onSelectQsoFlowMode={ctrl.selectQsoFlowMode}
              onStartNextQso={() => ctrl.startNextQso()}
              onReplayQsoAudio={ctrl.replayQsoAudio}
              onAppendQsoChar={ctrl.appendQsoChar}
              onAppendQsoSpace={ctrl.appendQsoSpace}
              onBackspaceQso={ctrl.backspaceQso}
              onSubmitQsoCallsign={ctrl.submitQsoCallsign}
              onSubmitQsoExchange={ctrl.submitQsoExchange}
              onStopQso={ctrl.stopQso}
              onEnterKeyer={ctrl.enterKeyerSession}
              onExitKeyer={ctrl.exitKeyerSession}
              onSelectKeyerMode={ctrl.selectKeyerMode}
              onSelectKeyerDeck={ctrl.selectKeyerDeck}
              onNextKeyerPrompt={ctrl.nextKeyerPrompt}
              onClearKeyerTape={ctrl.clearKeyerTape}
              onStraightKeyDown={ctrl.onStraightKeyDown}
              onStraightKeyUp={ctrl.onStraightKeyUp}
              onIambicDitChanged={ctrl.onIambicDitChanged}
              onIambicDahChanged={ctrl.onIambicDahChanged}
              onTogglePaddlesReversed={ctrl.togglePaddlesReversed}
              onOpenSettings={() => setSelectedTab('SETTINGS')}
            />
          ) : selectedTab === 'LESSONS' ? (
            <LessonsScreen
              profile={ctrl.profile}
              sessions={ctrl.sessions}
              previewingChar={ctrl.drillState.previewingChar}
              onSelectLesson={(lesson) => {
                ctrl.selectLesson(lesson);
                setSelectedTab('PRACTICE');
              }}
              onPreviewChar={ctrl.previewCharacter}
            />
          ) : selectedTab === 'STATS' ? (
            <StatsScreen
              profile={ctrl.profile}
              sessions={ctrl.sessions}
              previewingChar={ctrl.drillState.previewingChar}
              onPreviewChar={ctrl.previewCharacter}
              onDrillWeakCharacters={(weakChars) => {
                setSelectedTab('PRACTICE');
                ctrl.startTargetedFocusDrill(weakChars);
              }}
              onDeleteSession={ctrl.deleteSession}
            />
          ) : (
            <SettingsScreen
              profile={ctrl.profile}
              darkThemeEnabled={ctrl.operatorPrefs.darkThemeEnabled}
              hfConfig={ctrl.drillState.hfConfig}
              sprintTargetMinutes={ctrl.drillState.sprintTargetMinutes}
              onToggleTheme={ctrl.toggleTheme}
              onTestTone={ctrl.previewTestTone}
              onUpdateSettings={ctrl.updateSpeedAndFormat}
              onSetQrnLevel={ctrl.setQrnNoiseLevel}
              onToggleQsbFading={ctrl.toggleQsbFading}
              onTogglePitchDrift={ctrl.togglePitchDrift}
              onSelectSprintMinutes={ctrl.setSprintDurationMinutes}
              onExportBackup={downloadBackup}
              onShareBackup={() => void shareBackup()}
              onImportBackup={ctrl.importBackupJson}
              onResetLocalData={() => void ctrl.resetAllLocalData()}
            />
          )}
        </div>

        {/* Snackbar Toast Banner */}
        {ctrl.bannerMessage && (
          <div
            role="status"
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border shadow-xl font-medium text-sm max-w-[90vw] text-center"
            style={{
              backgroundColor: 'var(--surface-highest)',
              borderColor: 'var(--primary)',
              color: 'var(--text-primary)',
            }}
          >
            {ctrl.bannerMessage}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      {!hideChrome && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden shrink-0 border-t px-1 pt-1.5 pb-safe grid grid-cols-5"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-variant)',
          }}
        >
          {TABS.map(({ id, label, tag, icon: Icon }) => {
            const active = selectedTab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={tag}
                onClick={() => setSelectedTab(id)}
                className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
                style={{
                  color: active ? 'var(--primary)' : 'var(--text-secondary)',
                }}
              >
                <div
                  className="px-3 py-1 rounded-full"
                  style={{
                    backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                  }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="tab-label text-[11px] font-semibold">{label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default App;
