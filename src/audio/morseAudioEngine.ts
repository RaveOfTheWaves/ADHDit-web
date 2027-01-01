import { calculateTiming, clamp, morseCodeFor } from '../domain/lcwoCurriculum';
import type { HfAudioConfig, KeyerMode, PlaybackTelemetry } from '../domain/models';

interface ScheduleSegment {
  kind: 'tone' | 'gap' | 'tail';
  durationMs: number;
  groupIndex: number;
  charIndexInGroup: number;
  totalCharsPlayed: number;
}

export interface KeyerAudioCallbacks {
  onToneChanged?: (active: boolean) => void;
  onIambicElement?: (element: '.' | '-', durationMs: number) => void;
  onIambicIdle?: () => void;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: { type: string };
}

/**
 * Web Audio CW sidetone engine powered by a dedicated AudioWorkletProcessor (`cw-processor.js`).
 * Includes iOS Safari AudioContext gesture unlock, `navigator.audioSession.type = 'playback'`,
 * continuous HF QRN/QSB DSP, and audio-thread Iambic Paddle & Straight Key synthesis.
 */
export class MorseAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private initPromise: Promise<boolean> | null = null;
  private workletAvailable = false;

  private playbackToken = 0;
  private activeResolve: (() => void) | null = null;
  private activeTelemetryCb: ((t: PlaybackTelemetry) => void) | null = null;
  private activeFallbackTimers: number[] = [];
  private fallbackOsc: OscillatorNode | null = null;
  private fallbackGain: GainNode | null = null;

  private keyerCallbacks: KeyerAudioCallbacks = {};

  /**
   * Unlocks Web Audio on iOS Safari / mobile browsers. Must be called during a user gesture.
   */
  async unlock(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    // Request media playback audio session on iOS Safari 17+ so CW plays even with mute switch on
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Unsupported browser — ignore
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure outside gesture
      }
    }

    // Play a 1-sample silent buffer to guarantee iOS Safari hardware unlock
    try {
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }

    if (!this.initPromise) {
      this.initPromise = this.loadWorklet();
    }
    return this.initPromise;
  }

  private async loadWorklet(): Promise<boolean> {
    if (!this.ctx || !this.ctx.audioWorklet) {
      this.workletAvailable = false;
      return false;
    }
    try {
      await this.ctx.audioWorklet.addModule('/worklets/cw-processor.js');
      const node = new AudioWorkletNode(this.ctx, 'cw-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      node.connect(this.ctx.destination);
      node.port.onmessage = (event) => this.handleWorkletMessage(event.data);
      this.workletNode = node;
      this.workletAvailable = true;
      return true;
    } catch {
      this.workletAvailable = false;
      return false;
    }
  }

  private handleWorkletMessage(msg: Record<string, unknown>): void {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'telemetry': {
        if (msg.token !== this.playbackToken) return;
        this.activeTelemetryCb?.({
          groupIndex: Number(msg.groupIndex ?? 0),
          charIndexInGroup: Number(msg.charIndexInGroup ?? 0),
          totalCharsPlayed: Number(msg.totalCharsPlayed ?? 0),
          toneActive: Boolean(msg.toneActive),
        });
        break;
      }
      case 'finished': {
        if (msg.token !== this.playbackToken) return;
        const resolve = this.activeResolve;
        this.activeResolve = null;
        this.activeTelemetryCb = null;
        resolve?.();
        break;
      }
      case 'keyerTone': {
        this.keyerCallbacks.onToneChanged?.(Boolean(msg.active));
        break;
      }
      case 'keyerElement': {
        const el = msg.element === '-' ? '-' : '.';
        this.keyerCallbacks.onIambicElement?.(el, Number(msg.durationMs ?? 60));
        break;
      }
      case 'keyerIdle': {
        this.keyerCallbacks.onIambicIdle?.();
        break;
      }
      default:
        break;
    }
  }

  stopImmediately(): void {
    this.playbackToken++;
    this.clearFallbackPlayback();

    const prevResolve = this.activeResolve;
    this.activeResolve = null;
    this.activeTelemetryCb = null;

    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'stop',
        token: this.playbackToken,
        stopLive: false,
      });
    }
    prevResolve?.();
  }

  async playTestTone(toneHz: number, durationMs = 350): Promise<void> {
    await this.unlock();
    const myToken = ++this.playbackToken;
    this.stopPreviousScheduledOnly();

    const freq = clamp(toneHz, 300, 1200);
    const segments: ScheduleSegment[] = [
      { kind: 'tone', durationMs, groupIndex: 0, charIndexInGroup: 0, totalCharsPlayed: 0 },
      { kind: 'gap', durationMs: 120, groupIndex: 0, charIndexInGroup: 0, totalCharsPlayed: 1 },
    ];
    return this.runSchedule(myToken, segments, freq, { qrnLevel: 0, qsbFading: false, pitchDriftHz: 0 });
  }

  async playText(params: {
    text: string;
    charWpm: number;
    effWpm: number;
    toneHz: number;
    extraWordSpacing?: number;
    leadInSilenceMs?: number;
    hfConfig?: HfAudioConfig;
    pitchOffsetHz?: number;
    onToneChanged?: (active: boolean) => void;
  }): Promise<void> {
    const groups = params.text
      .toUpperCase()
      .trim()
      .split(/\s+/)
      .filter((g) => g.length > 0);
    if (groups.length === 0) return;

    return this.playGroups({
      groups,
      charWpm: params.charWpm,
      effWpm: params.effWpm,
      toneHz: params.toneHz,
      extraWordSpacing: params.extraWordSpacing ?? 0,
      leadInSilenceMs: params.leadInSilenceMs ?? 90,
      hfConfig: params.hfConfig ?? { qrnLevel: 0, qsbFading: false, pitchDriftHz: 0 },
      pitchOffsetHz: params.pitchOffsetHz ?? 0,
      onTelemetry: (t) => params.onToneChanged?.(t.toneActive),
    });
  }

  async playGroups(params: {
    groups: readonly string[];
    charWpm: number;
    effWpm: number;
    toneHz: number;
    extraWordSpacing?: number;
    leadInSilenceMs?: number;
    hfConfig?: HfAudioConfig;
    pitchOffsetHz?: number;
    onTelemetry?: (telemetry: PlaybackTelemetry) => void;
  }): Promise<void> {
    await this.unlock();
    const myToken = ++this.playbackToken;
    this.stopPreviousScheduledOnly();

    const {
      groups,
      charWpm,
      effWpm,
      toneHz,
      extraWordSpacing = 0,
      leadInSilenceMs = 380,
      hfConfig = { qrnLevel: 0, qsbFading: false, pitchDriftHz: 0 },
      pitchOffsetHz = 0,
      onTelemetry,
    } = params;

    const timing = calculateTiming(charWpm, effWpm, extraWordSpacing);
    const driftOffset =
      pitchOffsetHz !== 0
        ? pitchOffsetHz
        : hfConfig.pitchDriftHz > 0
          ? Math.floor(Math.random() * (hfConfig.pitchDriftHz * 2 + 1)) -
            hfConfig.pitchDriftHz
          : 0;
    const freq = clamp(toneHz + driftOffset, 300, 1200);

    const segments: ScheduleSegment[] = [];
    let playedCount = 0;

    if (leadInSilenceMs > 0) {
      segments.push({
        kind: 'gap',
        durationMs: leadInSilenceMs,
        groupIndex: 0,
        charIndexInGroup: 0,
        totalCharsPlayed: 0,
      });
    }

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const group = groups[gIdx];
      for (let cIdx = 0; cIdx < group.length; cIdx++) {
        const ch = group[cIdx];
        const code = morseCodeFor(ch);
        if (!code) continue;

        for (let sIdx = 0; sIdx < code.length; sIdx++) {
          segments.push({
            kind: 'tone',
            durationMs: code[sIdx] === '-' ? timing.dahMs : timing.ditMs,
            groupIndex: gIdx,
            charIndexInGroup: cIdx,
            totalCharsPlayed: playedCount,
          });
          if (sIdx < code.length - 1) {
            segments.push({
              kind: 'gap',
              durationMs: timing.intraCharSpaceMs,
              groupIndex: gIdx,
              charIndexInGroup: cIdx,
              totalCharsPlayed: playedCount,
            });
          }
        }
        playedCount++;
        if (cIdx < group.length - 1) {
          segments.push({
            kind: 'gap',
            durationMs: timing.interCharSpaceMs,
            groupIndex: gIdx,
            charIndexInGroup: cIdx,
            totalCharsPlayed: playedCount,
          });
        }
      }
      if (gIdx < groups.length - 1) {
        segments.push({
          kind: 'gap',
          durationMs: timing.interWordSpaceMs,
          groupIndex: gIdx,
          charIndexInGroup: group.length,
          totalCharsPlayed: playedCount,
        });
      }
    }

    segments.push({
      kind: 'tail',
      durationMs: 140,
      groupIndex: groups.length,
      charIndexInGroup: 0,
      totalCharsPlayed: playedCount,
    });

    await this.runSchedule(myToken, segments, freq, hfConfig, onTelemetry);
    if (this.playbackToken === myToken) {
      onTelemetry?.({
        groupIndex: groups.length,
        charIndexInGroup: 0,
        totalCharsPlayed: playedCount,
        toneActive: false,
      });
    }
  }

  private stopPreviousScheduledOnly(): void {
    this.clearFallbackPlayback();
    const prev = this.activeResolve;
    this.activeResolve = null;
    this.activeTelemetryCb = null;
    prev?.();
  }

  private runSchedule(
    token: number,
    segments: ScheduleSegment[],
    freqHz: number,
    hfConfig: HfAudioConfig,
    onTelemetry?: (t: PlaybackTelemetry) => void,
  ): Promise<void> {
    if (this.workletAvailable && this.workletNode) {
      return new Promise((resolve) => {
        if (this.playbackToken !== token) {
          resolve();
          return;
        }
        this.activeResolve = resolve;
        this.activeTelemetryCb = onTelemetry ?? null;
        this.workletNode!.port.postMessage({
          type: 'playSchedule',
          token,
          freqHz,
          qrnLevel: hfConfig.qrnLevel,
          qsbFading: hfConfig.qsbFading,
          segments,
        });
      });
    }

    // Fallback OscillatorNode scheduler if AudioWorklet is unavailable
    return this.runFallbackSchedule(token, segments, freqHz, onTelemetry);
  }

  private runFallbackSchedule(
    token: number,
    segments: ScheduleSegment[],
    freqHz: number,
    onTelemetry?: (t: PlaybackTelemetry) => void,
  ): Promise<void> {
    return new Promise((resolve) => {
      this.activeResolve = resolve;
      this.activeTelemetryCb = onTelemetry ?? null;
      const ctx = this.ctx;
      let offsetMs = 0;

      if (ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freqHz;
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const startAt = ctx.currentTime + 0.02;
        osc.start(startAt);
        this.fallbackOsc = osc;
        this.fallbackGain = gain;

        let t = startAt;
        for (const seg of segments) {
          const durSec = seg.durationMs / 1000;
          if (seg.kind === 'tone') {
            const ramp = Math.min(0.005, durSec / 3);
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(0.65, t + ramp);
            gain.gain.setValueAtTime(0.65, t + durSec - ramp);
            gain.gain.linearRampToValueAtTime(0, t + durSec);
          }
          const delayMs = offsetMs;
          const timerId = window.setTimeout(() => {
            if (this.playbackToken !== token) return;
            onTelemetry?.({
              groupIndex: seg.groupIndex,
              charIndexInGroup: seg.charIndexInGroup,
              totalCharsPlayed: seg.totalCharsPlayed,
              toneActive: seg.kind === 'tone',
            });
          }, delayMs);
          this.activeFallbackTimers.push(timerId);
          t += durSec;
          offsetMs += seg.durationMs;
        }
        osc.stop(t + 0.05);
      } else {
        for (const seg of segments) {
          const delayMs = offsetMs;
          const timerId = window.setTimeout(() => {
            if (this.playbackToken !== token) return;
            onTelemetry?.({
              groupIndex: seg.groupIndex,
              charIndexInGroup: seg.charIndexInGroup,
              totalCharsPlayed: seg.totalCharsPlayed,
              toneActive: seg.kind === 'tone',
            });
          }, delayMs);
          this.activeFallbackTimers.push(timerId);
          offsetMs += seg.durationMs;
        }
      }

      const doneTimer = window.setTimeout(() => {
        if (this.playbackToken !== token) return;
        this.clearFallbackPlayback();
        this.activeResolve = null;
        this.activeTelemetryCb = null;
        resolve();
      }, offsetMs + 20);
      this.activeFallbackTimers.push(doneTimer);
    });
  }

  private clearFallbackPlayback(): void {
    for (const id of this.activeFallbackTimers) {
      window.clearTimeout(id);
    }
    this.activeFallbackTimers = [];
    try {
      this.fallbackOsc?.stop();
      this.fallbackOsc?.disconnect();
      this.fallbackGain?.disconnect();
    } catch {
      // Ignore
    }
    this.fallbackOsc = null;
    this.fallbackGain = null;
  }

  // --- Live Interactive Straight Key & Audio-Thread Iambic Paddle ---

  async startLiveKeyer(params: {
    mode: KeyerMode;
    toneHz: number;
    ditMs: number;
    callbacks: KeyerAudioCallbacks;
  }): Promise<void> {
    this.keyerCallbacks = params.callbacks;
    await this.unlock();
    this.stopImmediately();
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'startLiveKeyer',
        mode: params.mode,
        toneHz: clamp(params.toneHz, 300, 1200),
        ditMs: Math.max(28, params.ditMs),
      });
    }
  }

  updateLiveKeyerConfig(params: {
    mode?: KeyerMode;
    toneHz?: number;
    ditMs?: number;
  }): void {
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'updateLiveKeyerConfig',
        ...params,
      });
    }
  }

  setStraightKeyState(down: boolean, toneHz?: number): void {
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'straightKey',
        down,
        toneHz,
      });
    } else if (this.ctx) {
      // Minimal oscillator fallback for browsers without AudioWorklet
      if (down && !this.fallbackOsc) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = clamp(toneHz ?? 600, 300, 1200);
        gain.gain.setValueAtTime(0, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.65, this.ctx.currentTime + 0.005);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        this.fallbackOsc = osc;
        this.fallbackGain = gain;
      } else if (!down && this.fallbackOsc && this.fallbackGain) {
        const now = this.ctx.currentTime;
        this.fallbackGain.gain.cancelScheduledValues(now);
        this.fallbackGain.gain.linearRampToValueAtTime(0, now + 0.005);
        const oscToStop = this.fallbackOsc;
        this.fallbackOsc = null;
        this.fallbackGain = null;
        window.setTimeout(() => {
          try {
            oscToStop.stop();
            oscToStop.disconnect();
          } catch {
            // Ignore
          }
        }, 15);
      }
    }
  }

  setIambicPaddleState(state: { ditHeld?: boolean; dahHeld?: boolean }): void {
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'iambicPaddle',
        ...state,
      });
    }
  }

  stopLiveKeyer(): void {
    this.clearFallbackPlayback();
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: 'stopLiveKeyer' });
    }
    this.keyerCallbacks = {};
  }

  get isWorkletReady(): boolean {
    return this.workletAvailable;
  }
}
