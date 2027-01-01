/**
 * Web Speech API progressive enhancement for Eyes-Free Shadowing mode,
 * matching Android CwSpeechAnnouncer.kt formatting & pacing.
 */
export class CwSpeechAnnouncer {
  readonly isSupported: boolean;

  constructor() {
    this.isSupported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';
  }

  speakReveal(rawText: string): void {
    if (!this.isSupported || !rawText.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(this.formatForSpeech(rawText));
      utterance.lang = 'en-US';
      utterance.rate = 1.12;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Progressive enhancement — ignore errors on restricted platforms
    }
  }

  stop(): void {
    if (!this.isSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }

  private formatForSpeech(raw: string): string {
    const clean = raw.trim().toUpperCase();
    if (clean.length === 1) {
      return this.charSpokenName(clean[0]);
    }
    return clean
      .split(/\s+/)
      .map((token) => [...token].map((ch) => this.charSpokenName(ch)).join(' '))
      .join(', ');
  }

  private charSpokenName(ch: string): string {
    switch (ch) {
      case '.':
        return 'period';
      case ',':
        return 'comma';
      case '?':
        return 'question';
      case '/':
        return 'stroke';
      case '=':
        return 'B T';
      case '-':
        return 'dash';
      default:
        return ch;
    }
  }
}
