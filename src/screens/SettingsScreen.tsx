import {
  Download,
  Moon,
  Radio,
  Share2,
  Shield,
  Sun,
  Trash2,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { ToggleSwitch } from '../components/CwVisuals';
import {
  type HfAudioConfig,
  PAD_LAYOUT_META,
  type PadLayout,
  type UserProgressDoc,
} from '../domain/models';
import { readDyslexicFont, saveDyslexicFont } from '../state/fontPreference';

export function SettingsScreen({
  profile,
  darkThemeEnabled,
  hfConfig,
  sprintTargetMinutes,
  onToggleTheme,
  onTestTone,
  onUpdateSettings,
  onSetQrnLevel,
  onToggleQsbFading,
  onTogglePitchDrift,
  onSelectSprintMinutes,
  onExportBackup,
  onShareBackup,
  onImportBackup,
  onResetLocalData,
}: {
  profile: UserProgressDoc;
  darkThemeEnabled: boolean;
  hfConfig: HfAudioConfig;
  sprintTargetMinutes: number;
  onToggleTheme: (dark: boolean) => void;
  onTestTone: (toneHz: number) => void;
  onUpdateSettings: (patch: {
    charWpm?: number;
    effWpm?: number;
    toneHz?: number;
    drillDurationSec?: number;
    padLayout?: PadLayout;
    extraWordSpacing?: number;
  }) => void;
  onSetQrnLevel: (level: number) => void;
  onToggleQsbFading: (enabled: boolean) => void;
  onTogglePitchDrift: (enabled: boolean) => void;
  onSelectSprintMinutes: (mins: number) => void;
  onExportBackup: () => void;
  onShareBackup: () => void;
  onImportBackup: (rawJson: string) => void;
  onResetLocalData: () => void;
}) {
  const [dyslexicFont, setDyslexicFont] = useState(readDyslexicFont);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      <div
        className="font-mono-cw text-[11px] font-medium tracking-wider"
        style={{ color: 'var(--primary)' }}
      >
        LCWO CW PARAMETERS
      </div>

      {/* Speed & Farnsworth Card */}
      <section
        className="rounded-[22px] border p-4.5 space-y-4"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
      >
        {/* Character Speed */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Character Speed</span>
            <span className="font-mono-cw font-bold text-sm" style={{ color: 'var(--primary)' }}>
              {profile.charWpm} WPM
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={45}
            step={1}
            value={profile.charWpm}
            data-testid="slider_char_wpm"
            onChange={(e) => {
              const nextChar = Number(e.target.value);
              onUpdateSettings({
                charWpm: nextChar,
                effWpm: Math.min(profile.effWpm, nextChar),
              });
            }}
            className="cw-slider"
            style={{ ['--slider-accent' as string]: 'var(--primary)' }}
          />
        </div>

        {/* Effective Farnsworth Speed */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Effective Speed (Farnsworth)</span>
            <span
              className="font-mono-cw font-bold text-sm"
              style={{ color: 'var(--secondary)' }}
            >
              {profile.effWpm} WPM
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={Math.max(6, profile.charWpm)}
            step={1}
            value={Math.min(profile.effWpm, profile.charWpm)}
            data-testid="slider_eff_wpm"
            onChange={(e) => onUpdateSettings({ effWpm: Number(e.target.value) })}
            className="cw-slider"
            style={{ ['--slider-accent' as string]: 'var(--secondary)' }}
          />
        </div>

        {/* Sidetone Pitch + Test */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">CW Sidetone Pitch</div>
              <div className="font-mono-cw text-xs" style={{ color: 'var(--tertiary)' }}>
                {profile.toneHz} Hz
              </div>
            </div>
            <button
              type="button"
              data-testid="test_tone_button"
              onClick={() => onTestTone(profile.toneHz)}
              className="h-11 px-4 rounded-xl border font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
            >
              <Volume2 className="w-4 h-4" />
              Test
            </button>
          </div>
          <input
            type="range"
            min={350}
            max={1000}
            step={25}
            value={profile.toneHz}
            data-testid="slider_tone_hz"
            onChange={(e) => onUpdateSettings({ toneHz: Number(e.target.value) })}
            className="cw-slider"
            style={{ ['--slider-accent' as string]: 'var(--tertiary)' }}
          />
        </div>

        {/* Extra Word Spacing */}
        <div className="space-y-2">
          <div className="text-sm font-medium">Extra Word Spacing (LCWO EWS)</div>
          <div className="grid grid-cols-4 gap-2">
            {[
              { ews: 0, label: 'None' },
              { ews: 1, label: '+0.5x' },
              { ews: 2, label: '+1.0x' },
              { ews: 3, label: '+1.5x' },
            ].map(({ ews, label }) => {
              const selected = profile.extraWordSpacing === ews;
              return (
                <button
                  key={ews}
                  type="button"
                  data-testid={`ews_${ews}`}
                  onClick={() => onUpdateSettings({ extraWordSpacing: ews })}
                  className="h-12 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--primary)' : 'var(--surface-high)',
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
      </section>

      {/* Drill Format, HF Realism & Appearance */}
      <section
        className="rounded-[22px] border p-4.5 space-y-4"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div className="space-y-2">
          <div>
            <div className="text-sm font-medium">Drill Duration</div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Single round length before scoring (LCWO standard: 1m–1.5m)
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { sec: 30, label: '30s' },
              { sec: 60, label: '1m' },
              { sec: 90, label: '1.5m' },
              { sec: 120, label: '2m' },
              { sec: 180, label: '3m' },
            ].map(({ sec, label }) => {
              const selected = profile.drillDurationSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`duration_${sec}`}
                  onClick={() => onUpdateSettings({ drillDurationSec: sec })}
                  className="h-12 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--primary)' : 'var(--surface-high)',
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

        <div className="space-y-2">
          <div>
            <div className="text-sm font-medium">Focused Sprint Timer</div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Optional multi-drill break reminder (Off for single LCWO rounds)
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { mins: 0, label: 'Off' },
              { mins: 2, label: '2m' },
              { mins: 3, label: '3m' },
              { mins: 5, label: '5m' },
              { mins: 10, label: '10m' },
            ].map(({ mins, label }) => {
              const selected = sprintTargetMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  data-testid={`settings_sprint_min_${mins}`}
                  onClick={() => onSelectSprintMinutes(mins)}
                  className="h-12 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--primary)' : 'var(--surface-high)',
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

        <div className="space-y-2">
          <div className="text-sm font-medium">Mobile Tap Pad Key Order</div>
          <div className="grid grid-cols-2 gap-2">
            {(['LESSON_ORDER', 'QWERTY'] as PadLayout[]).map((layout) => {
              const selected = profile.padLayout === layout;
              return (
                <button
                  key={layout}
                  type="button"
                  data-testid={`pad_layout_${layout}`}
                  onClick={() => onUpdateSettings({ padLayout: layout })}
                  className="h-12 rounded-[10px] border font-mono-cw text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--primary)' : 'var(--surface-high)',
                    borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                    color: selected ? 'var(--on-primary)' : 'var(--text-primary)',
                  }}
                >
                  {PAD_LAYOUT_META[layout].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* HF Band Audio Realism */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Radio className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
            <span className="text-sm font-medium">HF Band Realism (QRN / QSB / Pitch)</span>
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
                    backgroundColor: selected ? 'var(--primary)' : 'var(--surface-high)',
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
              QSB Fade: {hfConfig.qsbFading ? 'ON' : 'OFF'}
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

        {/* Theme Switch */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5">
            {darkThemeEnabled ? (
              <Moon className="w-5 h-5" style={{ color: 'var(--primary)' }} />
            ) : (
              <Sun className="w-5 h-5" style={{ color: 'var(--primary)' }} />
            )}
            <div>
              <div className="text-sm font-medium">Dark Radio Console Theme</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {darkThemeEnabled
                  ? 'High-contrast amber night cockpit'
                  : 'Warm field logbook daylight mode'}
              </div>
            </div>
          </div>
          <ToggleSwitch
            checked={darkThemeEnabled}
            onChange={onToggleTheme}
            ariaLabel="Toggle dark radio console theme"
            testId="theme_switch"
          />
        </div>

        {/* Font Switch */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Type className="w-5 h-5" style={{ color: 'var(--primary)' }} />
            <div>
              <div className="text-sm font-medium">Dyslexia-friendly Font</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {dyslexicFont ? 'OpenDyslexic' : 'Standard radio console fonts'}
              </div>
            </div>
          </div>
          <ToggleSwitch
            checked={dyslexicFont}
            onChange={(enabled) => {
              saveDyslexicFont(enabled);
              setDyslexicFont(enabled);
            }}
            ariaLabel="Toggle dyslexia-friendly font"
            testId="dyslexic_font_switch"
          />
        </div>
      </section>

      {/* 100% Offline Privacy */}
      <section
        data-testid="privacy_disclosure_card"
        className="rounded-[22px] border p-4.5 space-y-2"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div className="flex items-center gap-2">
          <Shield className="w-4.5 h-4.5" style={{ color: 'var(--secondary)' }} />
          <span
            className="font-mono-cw text-[11px] font-semibold"
            style={{ color: 'var(--secondary)' }}
          >
            WORKS OFFLINE &amp; KEEPS DATA LOCAL
          </span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Your lesson progress, settings, practice logs, and QSO logs are saved in this browser
          (IndexedDB) and never uploaded. They leave your device only if you export or share a
          backup. Clearing site data erases them, so back up now and then.
        </p>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Once the app has loaded online, it works offline—ready for POTA parks with zero cell
          signal.
        </p>
        <p className="text-xs leading-relaxed">
          No accounts · No ads · No analytics or trackers. Cloudflare serves the app files and,
          like any web host, sees request details such as your IP address. CW audio is generated
          on your device. Spoken reveals use your browser&apos;s voices, some of which work online.
        </p>
      </section>

      {/* Backup & Local Storage */}
      <section
        className="rounded-[22px] border p-4.5 space-y-3 pb-5"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div
          className="font-mono-cw text-[11px] font-semibold"
          style={{ color: 'var(--primary)' }}
        >
          BACKUP &amp; LOCAL STORAGE
        </div>
        <div className="text-sm font-semibold">
          Saved locally in browser storage · {profile.totalSessions} sessions logged
        </div>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Export a formatVersion 1 JSON backup compatible with ADHDit Android &amp; future iOS
          builds—move your progress between devices anytime.
        </p>

        <button
          type="button"
          data-testid="share_backup_button"
          onClick={onShareBackup}
          className="w-full h-12 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
        >
          <Share2 className="w-4 h-4" />
          Share Backup (Email / Files)
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="save_backup_button"
            onClick={onExportBackup}
            className="h-12 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
          >
            <Download className="w-4 h-4" />
            Save File
          </button>
          <button
            type="button"
            data-testid="restore_backup_button"
            onClick={() => fileInputRef.current?.click()}
            className="h-12 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--outline)', color: 'var(--text-primary)' }}
          >
            <Upload className="w-4 h-4" />
            Restore
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <button
          type="button"
          data-testid="reset_local_data_button"
          onClick={() => setShowResetDialog(true)}
          className="w-full h-12 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          style={{ borderColor: 'var(--error)', color: 'var(--error)' }}
        >
          <Trash2 className="w-4 h-4" />
          Reset All Local Progress &amp; Data
        </button>
      </section>

      {/* About */}
      <section
        data-testid="about_card"
        className="rounded-[22px] border p-4.5 space-y-2"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline-variant)' }}
      >
        <div
          className="font-mono-cw text-[11px] font-semibold"
          style={{ color: 'var(--primary)' }}
        >
          ABOUT
        </div>
        <p className="text-sm font-semibold">ADHDit was created by measterct.</p>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          measterct wrote the original Android app and its design. This web version follows it.
          MIT License, copyright (c) 2026 measterct.
        </p>
        <div className="flex flex-col items-start text-sm font-semibold">
          {[
            ['Web app source code', 'https://github.com/RaveOfTheWaves/ADHDit-web'],
            ['Original Android app', 'https://github.com/measterct/ADHDit'],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 underline underline-offset-2"
              style={{ color: 'var(--primary)' }}
            >
              {label}
            </a>
          ))}
        </div>
      </section>

      {showResetDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-3xl border p-6 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--outline)' }}
          >
            <h2 className="font-display text-lg font-bold">Reset All Local Progress?</h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              This permanently clears your LCWO lesson unlocks, speed profile, practice history,
              QSO logs, and operator preferences on this device. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="cancel_reset_data_button"
                onClick={() => setShowResetDialog(false)}
                className="h-11 px-4 rounded-xl font-semibold text-sm cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm_reset_data_button"
                onClick={() => {
                  setShowResetDialog(false);
                  onResetLocalData();
                }}
                className="h-11 px-5 rounded-xl font-bold text-sm cursor-pointer"
                style={{ backgroundColor: 'var(--error)', color: 'var(--on-error)' }}
              >
                Reset Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
