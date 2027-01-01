/* global AudioWorkletProcessor, registerProcessor, sampleRate */

/**
 * ADHDit CW AudioWorkletProcessor
 *
 * Runs entirely on the Web Audio rendering thread:
 * - Phase-continuous sine oscillator
 * - 5 ms raised-cosine attack/release envelope (zero key clicks at any WPM)
 * - Continuous HF receiver realism: 1-pole low-pass QRN static + crackle + 0.28 Hz QSB fading
 * - Sample-accurate scheduled Morse playback with real-time telemetry callbacks
 * - Sample-accurate Straight Key & Iambic Paddle timing directly on the audio thread
 */
class CwProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.RAMP_SEC = 0.005;
    this.AMPLITUDE = 0.65;
    this.QSB_FREQ_HZ = 0.28;

    // Oscillator & HF DSP state
    this.phase = 0;
    this.sampleCursor = 0;
    this.lpFilterState = 0;

    // Scheduled playback state
    this.schedToken = 0;
    this.schedQueue = [];
    this.schedIndex = 0;
    this.schedSegPos = 0;
    this.schedSegLen = 0;
    this.schedFreqHz = 600;
    this.schedQrnLevel = 0;
    this.schedQsbFading = false;
    this.schedActive = false;
    this.schedFadeOutGain = 1;

    // Live keyer state (Straight Key & Audio-Thread Iambic Paddle)
    this.liveActive = false;
    this.liveMode = 'IAMBIC'; // 'IAMBIC' | 'STRAIGHT_KEY'
    this.liveToneHz = 600;
    this.liveDitMs = 60;
    this.liveKeyDown = false;
    this.liveEnvProgress = 0; // 0..1 mapped through raised-cosine

    // Iambic paddle engine on audio thread
    this.ditHeld = false;
    this.dahHeld = false;
    this.ditLatch = false;
    this.dahLatch = false;
    this.lastIambicElement = '-';
    this.iambicPhase = 'IDLE'; // 'IDLE' | 'TONE' | 'GAP'
    this.iambicSamplesLeft = 0;
    this.iambicCurrentElement = '.';
    this.iambicCurrentDurationMs = 60;

    this.port.onmessage = (event) => this.handleMessage(event.data);
  }

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'playSchedule': {
        this.liveActive = false;
        this.liveKeyDown = false;
        this.resetIambicState();

        this.schedToken = msg.token || 0;
        this.schedFreqHz = Math.max(300, Math.min(1200, msg.freqHz || 600));
        this.schedQrnLevel = Math.max(0, Math.min(0.25, msg.qrnLevel || 0));
        this.schedQsbFading = Boolean(msg.qsbFading);
        this.schedQueue = Array.isArray(msg.segments) ? msg.segments : [];
        this.schedIndex = 0;
        this.schedSegPos = 0;
        this.schedSegLen = 0;
        this.schedActive = this.schedQueue.length > 0;
        this.sampleCursor = 0;
        this.lpFilterState = 0;

        if (this.schedActive) {
          this.beginCurrentSegment();
        } else {
          this.port.postMessage({ type: 'finished', token: this.schedToken });
        }
        break;
      }

      case 'stop': {
        this.schedActive = false;
        this.schedQueue = [];
        this.schedIndex = 0;
        this.schedSegPos = 0;
        this.schedSegLen = 0;
        if (msg.stopLive) {
          this.liveActive = false;
          this.liveKeyDown = false;
          this.resetIambicState();
        }
        break;
      }

      case 'startLiveKeyer': {
        this.schedActive = false;
        this.schedQueue = [];
        this.liveActive = true;
        this.liveMode = msg.mode === 'STRAIGHT_KEY' ? 'STRAIGHT_KEY' : 'IAMBIC';
        this.liveToneHz = Math.max(300, Math.min(1200, msg.toneHz || 600));
        this.liveDitMs = Math.max(28, msg.ditMs || 60);
        this.liveKeyDown = false;
        this.resetIambicState();
        break;
      }

      case 'updateLiveKeyerConfig': {
        if (typeof msg.toneHz === 'number') {
          this.liveToneHz = Math.max(300, Math.min(1200, msg.toneHz));
        }
        if (typeof msg.ditMs === 'number') {
          this.liveDitMs = Math.max(28, msg.ditMs);
        }
        if (msg.mode === 'IAMBIC' || msg.mode === 'STRAIGHT_KEY') {
          if (this.liveMode !== msg.mode) {
            this.liveMode = msg.mode;
            this.liveKeyDown = false;
            this.resetIambicState();
          }
        }
        break;
      }

      case 'stopLiveKeyer': {
        this.liveActive = false;
        this.liveKeyDown = false;
        this.resetIambicState();
        break;
      }

      case 'straightKey': {
        if (this.liveActive && this.liveMode === 'STRAIGHT_KEY') {
          if (typeof msg.toneHz === 'number') {
            this.liveToneHz = Math.max(300, Math.min(1200, msg.toneHz));
          }
          this.liveKeyDown = Boolean(msg.down);
        }
        break;
      }

      case 'iambicPaddle': {
        if (this.liveActive && this.liveMode === 'IAMBIC') {
          if (typeof msg.ditHeld === 'boolean') {
            this.ditHeld = msg.ditHeld;
            if (msg.ditHeld && this.iambicPhase !== 'IDLE') {
              this.ditLatch = true;
            }
          }
          if (typeof msg.dahHeld === 'boolean') {
            this.dahHeld = msg.dahHeld;
            if (msg.dahHeld && this.iambicPhase !== 'IDLE') {
              this.dahLatch = true;
            }
          }
          if (this.iambicPhase === 'IDLE' && (this.ditHeld || this.dahHeld)) {
            this.startNextIambicElement();
          }
        }
        break;
      }

      default:
        break;
    }
  }

  resetIambicState() {
    this.ditHeld = false;
    this.dahHeld = false;
    this.ditLatch = false;
    this.dahLatch = false;
    this.iambicPhase = 'IDLE';
    this.iambicSamplesLeft = 0;
  }

  msToSamples(ms) {
    return Math.max(1, Math.round((ms / 1000) * sampleRate));
  }

  beginCurrentSegment() {
    if (this.schedIndex >= this.schedQueue.length) {
      this.schedActive = false;
      this.port.postMessage({ type: 'finished', token: this.schedToken });
      return;
    }
    const seg = this.schedQueue[this.schedIndex];
    this.schedSegPos = 0;
    this.schedSegLen = this.msToSamples(seg.durationMs);
    this.port.postMessage({
      type: 'telemetry',
      token: this.schedToken,
      groupIndex: seg.groupIndex ?? 0,
      charIndexInGroup: seg.charIndexInGroup ?? 0,
      totalCharsPlayed: seg.totalCharsPlayed ?? 0,
      toneActive: seg.kind === 'tone',
    });
  }

  startNextIambicElement() {
    let nextElement = null;
    const wantDit = this.ditHeld || this.ditLatch;
    const wantDah = this.dahHeld || this.dahLatch;

    if (wantDit && wantDah) {
      nextElement = this.lastIambicElement === '.' ? '-' : '.';
    } else if (wantDit) {
      nextElement = '.';
    } else if (wantDah) {
      nextElement = '-';
    }

    if (!nextElement) {
      this.iambicPhase = 'IDLE';
      this.liveKeyDown = false;
      this.port.postMessage({ type: 'keyerIdle' });
      return;
    }

    if (nextElement === '.') {
      this.ditLatch = false;
    } else {
      this.dahLatch = false;
    }

    this.lastIambicElement = nextElement;
    this.iambicCurrentElement = nextElement;
    const durationMs = nextElement === '-' ? this.liveDitMs * 3 : this.liveDitMs;
    this.iambicCurrentDurationMs = durationMs;
    this.iambicSamplesLeft = this.msToSamples(durationMs);
    this.iambicPhase = 'TONE';
    this.liveKeyDown = true;
    this.port.postMessage({ type: 'keyerTone', active: true });
  }

  nextNoiseSample() {
    if (this.schedQrnLevel <= 0.001) return 0;
    const white = Math.random() * 2 - 1;
    this.lpFilterState += 0.16 * (white - this.lpFilterState);
    const crackle = Math.random() < 0.0006 ? Math.random() * 3.6 - 1.8 : 0;
    return (this.lpFilterState + crackle * 0.35) * this.schedQrnLevel;
  }

  nextQsbGain() {
    if (!this.schedQsbFading) return 1;
    const tSec = this.sampleCursor / sampleRate;
    return 0.68 + 0.32 * Math.sin(2 * Math.PI * this.QSB_FREQ_HZ * tSec);
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const channel = output[0];
    const len = channel.length;
    const rampSamplesTotal = Math.max(1, Math.round(this.RAMP_SEC * sampleRate));

    if (this.liveActive) {
      const phaseInc = (2 * Math.PI * this.liveToneHz) / sampleRate;
      const rampStep = 1 / rampSamplesTotal;

      for (let i = 0; i < len; i++) {
        // Advance audio-thread iambic state machine sample-by-sample
        if (this.liveMode === 'IAMBIC' && this.iambicPhase !== 'IDLE') {
          this.iambicSamplesLeft--;
          if (this.iambicSamplesLeft <= 0) {
            if (this.iambicPhase === 'TONE') {
              this.liveKeyDown = false;
              this.iambicPhase = 'GAP';
              this.iambicSamplesLeft = this.msToSamples(this.liveDitMs);
              this.port.postMessage({ type: 'keyerTone', active: false });
              this.port.postMessage({
                type: 'keyerElement',
                element: this.iambicCurrentElement,
                durationMs: this.iambicCurrentDurationMs,
              });
            } else if (this.iambicPhase === 'GAP') {
              this.startNextIambicElement();
            }
          }
        }

        if (this.liveKeyDown) {
          this.liveEnvProgress = Math.min(1, this.liveEnvProgress + rampStep);
        } else {
          this.liveEnvProgress = Math.max(0, this.liveEnvProgress - rampStep);
        }

        if (this.liveEnvProgress > 0.0001) {
          const env = 0.5 * (1 - Math.cos(Math.PI * this.liveEnvProgress));
          channel[i] = Math.sin(this.phase) * this.AMPLITUDE * env;
        } else {
          channel[i] = 0;
        }
        this.phase += phaseInc;
        if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
      }
      return true;
    }

    if (this.schedActive) {
      const phaseInc = (2 * Math.PI * this.schedFreqHz) / sampleRate;
      for (let i = 0; i < len; i++) {
        if (!this.schedActive) {
          channel[i] = 0;
          continue;
        }
        const seg = this.schedQueue[this.schedIndex];
        const segLen = this.schedSegLen;
        const pos = this.schedSegPos;
        let sample = 0;

        if (seg.kind === 'tone') {
          const rampSamples = Math.min(rampSamplesTotal, Math.floor(segLen / 3));
          let env = 1;
          if (rampSamples > 0 && pos < rampSamples) {
            env = 0.5 * (1 - Math.cos((Math.PI * pos) / rampSamples));
          } else if (rampSamples > 0 && pos >= segLen - rampSamples) {
            const idx = segLen - 1 - pos;
            env = 0.5 * (1 - Math.cos((Math.PI * idx) / rampSamples));
          }
          const qsb = this.nextQsbGain();
          const noise = this.nextNoiseSample();
          sample = Math.sin(this.phase) * this.AMPLITUDE * env * qsb + noise;
          this.phase += phaseInc;
          if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
        } else if (seg.kind === 'tail') {
          const fade = 1 - pos / Math.max(1, segLen);
          sample = this.nextNoiseSample() * fade;
        } else {
          sample = this.nextNoiseSample();
        }

        this.sampleCursor++;
        channel[i] = Math.max(-1, Math.min(1, sample));

        this.schedSegPos++;
        if (this.schedSegPos >= segLen) {
          this.schedIndex++;
          this.beginCurrentSegment();
        }
      }
      return true;
    }

    // Idle silence — gently decay any residual live envelope
    const rampStep = 1 / rampSamplesTotal;
    const phaseInc = (2 * Math.PI * this.liveToneHz) / sampleRate;
    for (let i = 0; i < len; i++) {
      if (this.liveEnvProgress > 0.0001) {
        this.liveEnvProgress = Math.max(0, this.liveEnvProgress - rampStep);
        const env = 0.5 * (1 - Math.cos(Math.PI * this.liveEnvProgress));
        channel[i] = Math.sin(this.phase) * this.AMPLITUDE * env;
        this.phase += phaseInc;
        if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
      } else {
        channel[i] = 0;
      }
    }
    return true;
  }
}

registerProcessor('cw-processor', CwProcessor);
