// Web-only display setting, kept out of the backup document shared with Android.
const KEY = 'adhdit_dyslexic_font';

export function readDyslexicFont(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function applyDyslexicFont(enabled: boolean): void {
  if (enabled) document.documentElement.dataset.font = 'dyslexic';
  else delete document.documentElement.dataset.font;
}

export function saveDyslexicFont(enabled: boolean): void {
  applyDyslexicFont(enabled);
  try {
    localStorage.setItem(KEY, enabled ? '1' : '0');
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}
