function computeAudioEnvelope20Hz(buffer: AudioBuffer): number[] {
  const channelData = buffer.getChannelData(0);
  const binSize = Math.max(1, Math.floor(buffer.sampleRate * 0.05));
  const raw: number[] = [];

  for (let i = 0; i < channelData.length; i += binSize) {
    const end = Math.min(channelData.length, i + binSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      const s = channelData[j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (end - i));
    raw.push(rms);
  }

  if (raw.length === 0) return [];
  const sorted = [...raw].sort((a, b) => a - b);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0.1;
  const scale = p95 > 0.005 ? p95 : 0.1;

  const norm = raw.map((v) => Math.min(1, v / scale));
  // 5-tap smooth Gaussian-like kernel so nib glow & stroke velocity glide silkily
  return norm.map((v, idx) => {
    const m2 = norm[Math.max(0, idx - 2)];
    const m1 = norm[Math.max(0, idx - 1)];
    const p1 = norm[Math.min(norm.length - 1, idx + 1)];
    const p2 = norm[Math.min(norm.length - 1, idx + 2)];
    return Number((m2 * 0.1 + m1 * 0.22 + v * 0.36 + p1 * 0.22 + p2 * 0.1).toFixed(3));
  });
}

export interface LoadedAudioAnalysis {
  durationSec: number;
  envelope: number[];
  envelopeHz: number;
  segmentDurations: number[];
}

export class QalamAudioEngine {
  private ctx: AudioContext | null = null;
  private activeSources: AudioNode[] = [];
  private gainVoice: GainNode | null = null;
  private gainAmbient: GainNode | null = null;
  private mergedVoiceBuffer: AudioBuffer | null = null;
  private cachedEnvelope: number[] = [];
  private cachedSegmentDurations: number[] = [];
  private loadedKey = '';

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  public getVoiceBuffer(): AudioBuffer | null {
    return this.mergedVoiceBuffer;
  }

  public stop(): void {
    for (const node of this.activeSources) {
      try {
        if ('stop' in node && typeof (node as any).stop === 'function') {
          (node as any).stop();
        }
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
  }

  public async loadRecitationBuffers(
    urls: string[],
    customAudioUrl: string | null
  ): Promise<LoadedAudioAnalysis> {
    const key = customAudioUrl ? `custom:${customAudioUrl}` : `urls:${urls.join('|')}`;
    if (key === this.loadedKey && this.mergedVoiceBuffer) {
      return {
        durationSec: this.mergedVoiceBuffer.duration,
        envelope: this.cachedEnvelope,
        envelopeHz: 20,
        segmentDurations: this.cachedSegmentDurations,
      };
    }

    const ctx = this.ensureContext();
    const targetUrls = customAudioUrl
      ? [customAudioUrl]
      : urls.map((u) => `/api/audio-proxy?url=${encodeURIComponent(u)}`);

    if (targetUrls.length === 0) {
      this.mergedVoiceBuffer = null;
      this.cachedEnvelope = [];
      this.cachedSegmentDurations = [];
      this.loadedKey = key;
      return { durationSec: 0, envelope: [], envelopeHz: 20, segmentDurations: [] };
    }

    const buffers: AudioBuffer[] = [];
    for (const url of targetUrls) {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const arr = await resp.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      buffers.push(decoded);
    }

    if (buffers.length === 0) {
      this.mergedVoiceBuffer = null;
      this.cachedEnvelope = [];
      this.cachedSegmentDurations = [];
      this.loadedKey = key;
      return { durationSec: 0, envelope: [], envelopeHz: 20, segmentDurations: [] };
    }

    const segmentDurations = buffers.map((b) => Number(b.duration.toFixed(3)));

    if (buffers.length === 1) {
      this.mergedVoiceBuffer = buffers[0];
    } else {
      const sampleRate = buffers[0].sampleRate;
      const channels = Math.max(...buffers.map((b) => b.numberOfChannels));
      const totalLength = buffers.reduce((sum, b) => sum + b.length, 0);
      const merged = ctx.createBuffer(channels, totalLength, sampleRate);
      let offset = 0;
      for (const b of buffers) {
        for (let ch = 0; ch < channels; ch++) {
          const srcData = b.getChannelData(Math.min(ch, b.numberOfChannels - 1));
          merged.getChannelData(ch).set(srcData, offset);
        }
        offset += b.length;
      }
      this.mergedVoiceBuffer = merged;
    }

    this.cachedEnvelope = computeAudioEnvelope20Hz(this.mergedVoiceBuffer);
    this.cachedSegmentDurations = segmentDurations;
    this.loadedKey = key;
    return {
      durationSec: this.mergedVoiceBuffer.duration,
      envelope: this.cachedEnvelope,
      envelopeHz: 20,
      segmentDurations,
    };
  }

  public playAt(
    timelineTimeSec: number,
    options: {
      audioOffsetSec: number;
      reciterVolume: number;
      ambientEnabled: boolean;
      ambientVolume: number;
      totalDurationSec: number;
    }
  ): void {
    this.stop();
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    // 1. Voice Recitation Track with warm click-free fade-in & gentle tail fade-out
    if (this.mergedVoiceBuffer) {
      const source = ctx.createBufferSource();
      source.buffer = this.mergedVoiceBuffer;
      const gain = ctx.createGain();
      const targetVol = Math.max(0.001, options.reciterVolume);
      source.connect(gain);
      gain.connect(ctx.destination);
      this.gainVoice = gain;

      const audioTime = timelineTimeSec - options.audioOffsetSec;
      const voiceDur = this.mergedVoiceBuffer.duration;
      const timelineRemaining = Math.max(0.2, options.totalDurationSec - timelineTimeSec);

      if (audioTime < 0) {
        const delay = Math.abs(audioTime);
        const startAt = now + delay;
        const playLen = Math.min(voiceDur, Math.max(0.2, timelineRemaining - delay));
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(targetVol, startAt + Math.min(0.18, playLen * 0.2));
        if (playLen > 0.8) {
          gain.gain.setValueAtTime(targetVol, startAt + playLen - 0.55);
          gain.gain.linearRampToValueAtTime(0.0001, startAt + playLen);
        }
        source.start(startAt, 0);
      } else if (audioTime < voiceDur) {
        const playLen = Math.min(voiceDur - audioTime, timelineRemaining);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(targetVol, now + Math.min(0.12, playLen * 0.2));
        if (playLen > 0.8) {
          gain.gain.setValueAtTime(targetVol, now + playLen - 0.55);
          gain.gain.linearRampToValueAtTime(0.0001, now + playLen);
        }
        source.start(now, audioTime);
      }
      this.activeSources.push(source, gain);
    }

    // 2. Optional Peaceful Islamic Harmonic Ambient Pad
    if (options.ambientEnabled) {
      const ambGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);

      const safeVol = Math.min(0.22, Math.max(0.01, options.ambientVolume * 0.32));
      ambGain.gain.setValueAtTime(0.0001, now);
      ambGain.gain.linearRampToValueAtTime(safeVol, now + 1.5);

      const remaining = Math.max(0.5, options.totalDurationSec - timelineTimeSec);
      if (remaining > 2.2) {
        ambGain.gain.setValueAtTime(safeVol, now + remaining - 2.0);
        ambGain.gain.linearRampToValueAtTime(0.0001, now + remaining);
      }

      filter.connect(ambGain);
      ambGain.connect(ctx.destination);
      this.gainAmbient = ambGain;

      const freqs = [146.83, 220.0, 293.66];
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(filter);
        osc.start(now);
        this.activeSources.push(osc);
      }
      this.activeSources.push(filter, ambGain);
    }
  }

  public updateVolumes(reciterVolume: number, ambientVolume: number): void {
    if (this.ctx && this.gainVoice) {
      this.gainVoice.gain.setTargetAtTime(reciterVolume, this.ctx.currentTime, 0.06);
    }
    if (this.ctx && this.gainAmbient) {
      const safeVol = Math.min(0.22, Math.max(0.01, ambientVolume * 0.32));
      this.gainAmbient.gain.setTargetAtTime(safeVol, this.ctx.currentTime, 0.06);
    }
  }
}

export const qalamAudio = new QalamAudioEngine();
