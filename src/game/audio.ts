import type { AudioSettings } from './types';

function createNoiseBuffer(ctx: AudioContext, seconds = 2, type: 'white' | 'pink' | 'brown' = 'white'): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'white') {
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  } else if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
  } else {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.0;
    }
  }
  return buffer;
}

export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private settings: AudioSettings;

  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;

  // Engine oscillators
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engSub: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;

  // Ambience loops
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  // Timers & state
  private noiseWhite: AudioBuffer | null = null;
  private noisePink: AudioBuffer | null = null;
  private lastReverseBeep = 0;
  private lastBrakeHiss = 0;
  private lastRattle = 0;
  private lastSkid = 0;
  private hornActive = false;
  private hornOscs: OscillatorNode[] = [];
  private hornGain: GainNode | null = null;

  constructor(initial: AudioSettings) {
    this.settings = { ...initial };
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.engineGain = ctx.createGain();
      this.fxGain = ctx.createGain();
      this.ambienceGain = ctx.createGain();

      this.engineGain.connect(this.masterGain);
      this.fxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.noiseWhite = createNoiseBuffer(ctx, 2.5, 'white');
      this.noisePink = createNoiseBuffer(ctx, 3.0, 'pink');

      // Diesel engine synth (dual sawtooth/triangle + low rumble)
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 170;
      this.engFilter.Q.value = 2.4;

      const engMix = ctx.createGain();
      engMix.gain.value = 0.24;
      this.engFilter.connect(engMix);
      engMix.connect(this.engineGain);

      this.engOsc1 = ctx.createOscillator();
      this.engOsc1.type = 'sawtooth';
      this.engOsc1.frequency.value = 38;

      this.engOsc2 = ctx.createOscillator();
      this.engOsc2.type = 'triangle';
      this.engOsc2.frequency.value = 76;

      this.engSub = ctx.createOscillator();
      this.engSub.type = 'sine';
      this.engSub.frequency.value = 28;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.65;

      this.engOsc1.connect(this.engFilter);
      this.engOsc2.connect(this.engFilter);
      this.engSub.connect(subGain);
      subGain.connect(this.engFilter);

      this.engOsc1.start();
      this.engOsc2.start();
      this.engSub.start();

      // Wind loop
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noisePink;
      windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 1.2;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ambienceGain);
      windSrc.start();

      // Rain loop
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = this.noiseWhite;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 2200;
      rainFilter.Q.value = 0.55;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ambienceGain);
      rainSrc.start();

      // Air horn bus
      this.hornGain = ctx.createGain();
      this.hornGain.gain.value = 0.0;
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 1400;
      this.hornGain.connect(hornFilter);
      hornFilter.connect(this.fxGain);

      this.unlocked = true;
      this.applyVolumes();
    } catch {
      // Audio unavailable
    }
  }

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.engineGain || !this.fxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const enabled = this.settings.enabled ? 1 : 0;
    this.masterGain.gain.setTargetAtTime(enabled * this.settings.masterVolume, now, 0.05);
    this.engineGain.gain.setTargetAtTime(this.settings.engineVolume, now, 0.05);
    this.fxGain.gain.setTargetAtTime(this.settings.effectsVolume, now, 0.05);
    this.ambienceGain.gain.setTargetAtTime(this.settings.ambienceVolume, now, 0.05);
  }

  public updateDriving(
    active: boolean,
    speedKmh: number,
    throttle: number,
    rpmRatio: number,
    isReversing: boolean,
    isBraking: boolean,
    isSkidding: boolean,
    rainIntensity: number,
    windIntensity: number,
  ): void {
    if (!this.unlocked || !this.ctx || !this.engOsc1 || !this.engOsc2 || !this.engSub || !this.engFilter) return;
    const now = this.ctx.currentTime;

    if (!active) {
      // Quiet idle or menu ambience
      this.engOsc1.frequency.setTargetAtTime(34, now, 0.12);
      this.engOsc2.frequency.setTargetAtTime(68, now, 0.12);
      this.engSub.frequency.setTargetAtTime(25, now, 0.12);
      this.engFilter.frequency.setTargetAtTime(110, now, 0.12);
      this.engineGain?.gain.setTargetAtTime(0.08 * this.settings.engineVolume, now, 0.15);
      this.windGain?.gain.setTargetAtTime(0.09 + windIntensity * 0.12, now, 0.25);
      this.rainGain?.gain.setTargetAtTime(rainIntensity * 0.14, now, 0.25);
      return;
    }

    const baseFreq = 35 + rpmRatio * 56 + throttle * 14 + Math.min(28, speedKmh * 0.24);
    this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.07);
    this.engOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.07);
    this.engSub.frequency.setTargetAtTime(baseFreq * 0.62, now, 0.07);
    this.engFilter.frequency.setTargetAtTime(145 + rpmRatio * 340 + throttle * 210, now, 0.08);
    this.engineGain?.gain.setTargetAtTime((0.46 + throttle * 0.34) * this.settings.engineVolume, now, 0.08);

    // Wind rises with speed & weather
    const windAmt = Math.min(0.45, 0.06 + windIntensity * 0.2 + (speedKmh / 110) * 0.24);
    this.windGain?.gain.setTargetAtTime(windAmt, now, 0.15);
    this.windFilter?.frequency.setTargetAtTime(260 + speedKmh * 5.2 + windIntensity * 180, now, 0.2);

    // Rain ambience
    this.rainGain?.gain.setTargetAtTime(rainIntensity * 0.32, now, 0.2);

    // Reverse beep (classic heavy truck 1.15 kHz pulse)
    if (isReversing && now - this.lastReverseBeep > 0.72) {
      this.lastReverseBeep = now;
      this.playReverseBeep();
    }

    // Air brake hiss trigger
    if (isBraking && speedKmh > 6 && now - this.lastBrakeHiss > 0.95) {
      this.lastBrakeHiss = now;
      this.playBrakeHiss(Math.min(1, speedKmh / 60));
    }

    // Tire skid noise burst
    if (isSkidding && now - this.lastSkid > 0.18) {
      this.lastSkid = now;
      this.playSkidScreech();
    }
  }

  public setHorn(on: boolean): void {
    if (!this.unlocked || !this.ctx || !this.hornGain) return;
    if (on === this.hornActive) return;
    this.hornActive = on;
    const now = this.ctx.currentTime;

    if (on) {
      // Rich dual-tone truck air horn chord (F3 + A3 + C4 slightly detuned)
      const freqs = [185, 224, 278];
      this.hornOscs = freqs.map((f) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.connect(this.hornGain!);
        osc.start(now);
        return osc;
      });
      this.hornGain.gain.cancelScheduledValues(now);
      this.hornGain.gain.setTargetAtTime(0.32, now, 0.03);
    } else {
      this.hornGain.gain.cancelScheduledValues(now);
      this.hornGain.gain.setTargetAtTime(0.0, now, 0.06);
      const old = this.hornOscs;
      this.hornOscs = [];
      window.setTimeout(() => {
        old.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // Already stopped
          }
        });
      }, 220);
    }
  }

  private playReverseBeep(): void {
    if (!this.ctx || !this.fxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.015);
    g.gain.setValueAtTime(0.11, now + 0.24);
    g.gain.linearRampToValueAtTime(0.001, now + 0.29);
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playBrakeHiss(intensity = 0.7): void {
    if (!this.ctx || !this.fxGain || !this.noiseWhite) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseWhite;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.38);
    filter.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16 * intensity, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.fxGain);
    src.start(now);
    src.stop(now + 0.44);
  }

  private playSkidScreech(): void {
    if (!this.ctx || !this.fxGain || !this.noiseWhite) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseWhite;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920 + Math.random() * 240, now);
    filter.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.fxGain);
    src.start(now);
    src.stop(now + 0.21);
  }

  public playLogRattle(intensity = 0.5): void {
    if (!this.unlocked || !this.ctx || !this.fxGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRattle < 0.12) return;
    this.lastRattle = now;

    // Short woody clack
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const base = 135 + Math.random() * 85;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.09);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18 * Math.min(1, intensity), now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playLogFall(): void {
    if (!this.unlocked || !this.ctx || !this.fxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.34);
    this.playLogRattle(1.0);
  }

  public playCrash(intensity = 0.8): void {
    if (!this.unlocked || !this.ctx || !this.fxGain || !this.noiseWhite) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1, intensity));

    // Impact sub thud
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    sg.gain.setValueAtTime(0.45 * clamped, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(sg);
    sg.connect(this.fxGain);
    sub.start(now);
    sub.stop(now + 0.46);

    // Metallic crunch
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseWhite;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.36);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32 * clamped, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.fxGain);
    src.start(now);
    src.stop(now + 0.4);
  }

  public playClick(): void {
    this.unlock();
    if (!this.ctx || !this.fxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.045);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.fxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playDeliverySuccess(): void {
    if (!this.unlocked || !this.ctx || !this.fxGain) return;
    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(g);
      g.connect(this.fxGain!);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

  public dispose(): void {
    this.setHorn(false);
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
