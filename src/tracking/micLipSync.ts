import * as THREE from 'three';
import { addLog } from '../lib/logger';

export interface LipSyncSample {
  active: boolean;
  level: number;
  aa: number;
  ih: number;
  ou: number;
  ee: number;
  oh: number;
}

export class MicLipSyncTracker {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;

  private envLevel = 0;
  private smoothAa = 0;
  private smoothOh = 0;
  private smoothOu = 0;
  private smoothEe = 0;
  private smoothIh = 0;

  isActive(): boolean {
    return Boolean(this.stream && this.analyser);
  }

  async start(): Promise<void> {
    if (this.isActive()) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is unavailable in this browser.');
    }

    addLog('info', 'Tracker', 'Requesting microphone for audio lip-sync...');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.4;
    source.connect(analyser);

    this.stream = stream;
    this.audioCtx = ctx;
    this.source = source;
    this.analyser = analyser;
    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));

    const track = stream.getAudioTracks()[0];
    addLog('success', 'Tracker', `Microphone lip-sync active: ${track?.label || 'Default Mic'}`);
  }

  sample(gain = 1.4): LipSyncSample {
    if (!this.analyser || !this.freqData || !this.timeData || !this.audioCtx) {
      return { active: false, level: 0, aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    }

    this.analyser.getByteTimeDomainData(this.timeData);
    this.analyser.getByteFrequencyData(this.freqData);

    // RMS amplitude from time-domain waveform
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);

    // Noise floor gate
    const gated = Math.max(0, rms - 0.015) * 4.8 * gain;
    const rawLevel = THREE.MathUtils.clamp(gated, 0, 1);

    // Fast attack, smooth release
    const rate = rawLevel > this.envLevel ? 0.55 : 0.22;
    this.envLevel = THREE.MathUtils.lerp(this.envLevel, rawLevel, rate);

    const nyquist = this.audioCtx.sampleRate * 0.5;
    const binHz = nyquist / this.freqData.length;
    const bandEnergy = (minHz: number, maxHz: number) => {
      const start = Math.max(0, Math.floor(minHz / binHz));
      const end = Math.min(this.freqData!.length - 1, Math.ceil(maxHz / binHz));
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i <= end; i++) sum += this.freqData![i];
      return sum / ((end - start + 1) * 255);
    };

    const low = bandEnergy(140, 580);
    const mid = bandEnergy(580, 1750);
    const high = bandEnergy(1750, 4200);
    const total = Math.max(0.001, low + mid + high);

    const lowRatio = low / total;
    const midRatio = mid / total;
    const highRatio = high / total;

    const targetAa = THREE.MathUtils.clamp(this.envLevel * (0.65 + midRatio * 0.9), 0, 1);
    const targetOh = THREE.MathUtils.clamp(this.envLevel * Math.max(0, lowRatio - 0.34) * 2.1, 0, 0.85);
    const targetOu = THREE.MathUtils.clamp(this.envLevel * Math.max(0, lowRatio - 0.48) * 1.9, 0, 0.75);
    const targetEe = THREE.MathUtils.clamp(this.envLevel * Math.max(0, highRatio - 0.2) * 1.9, 0, 0.8);
    const targetIh = THREE.MathUtils.clamp(this.envLevel * midRatio * 0.65, 0, 0.6);

    this.smoothAa = THREE.MathUtils.lerp(this.smoothAa, targetAa, 0.45);
    this.smoothOh = THREE.MathUtils.lerp(this.smoothOh, targetOh, 0.4);
    this.smoothOu = THREE.MathUtils.lerp(this.smoothOu, targetOu, 0.4);
    this.smoothEe = THREE.MathUtils.lerp(this.smoothEe, targetEe, 0.4);
    this.smoothIh = THREE.MathUtils.lerp(this.smoothIh, targetIh, 0.4);

    return {
      active: true,
      level: this.envLevel,
      aa: this.smoothAa,
      ih: this.smoothIh,
      ou: this.smoothOu,
      ee: this.smoothEe,
      oh: this.smoothOh,
    };
  }

  stop(): void {
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      addLog('info', 'Tracker', 'Microphone lip-sync stopped.');
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.freqData = null;
    this.timeData = null;
    this.envLevel = 0;
    this.smoothAa = 0;
    this.smoothOh = 0;
    this.smoothOu = 0;
    this.smoothEe = 0;
    this.smoothIh = 0;
  }

  dispose(): void {
    this.stop();
  }
}
