import { getStringType } from './music.mjs';

/**
 * Multi-voice Web Audio plucked string engine supporting 5 distinct string types:
 * Acoustic, Nylon, Electric (soft saturation + longer sustain), Bass (deep body),
 * and Harp (shimmering long decay).
 *
 * Uses fractional-delay Karplus-Strong synthesis into local AudioBuffers —
 * zero external audio assets and muted until the user enables sound.
 */
class StringAudioEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.activeVoices = 0;
    this.maxVoices = 14;
  }

  ensureContext() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -11;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.78;

      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(next) {
    this.enabled = Boolean(next);
    if (this.enabled) {
      this.ensureContext();
    }
    return this.enabled;
  }

  makeDriveCurve(amount) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i += 1) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * (1 + amount)) / Math.tanh(1 + amount);
    }
    return curve;
  }

  synthesizePluckBuffer(freq, velocity = 0.75, pickPos = 0.42, stringTypeId = 'acoustic') {
    const ctx = this.ctx;
    const type = getStringType(stringTypeId);
    const sampleRate = ctx.sampleRate;
    const durationSec = type.durationSec * (freq > 280 ? 0.88 : 1.0);
    const length = Math.max(1024, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const out = buffer.getChannelData(0);

    const period = Math.max(16, sampleRate / Math.max(40, freq));
    const delayLen = Math.ceil(period) + 2;
    const ring = new Float32Array(delayLen);

    // Filtered noise excitation shaped by string type warmth & pluck velocity.
    let lpState = 0;
    const exciteSmooth = Math.min(0.86, Math.max(0.08, type.exciteSmooth + (1 - velocity) * 0.24));
    const raw = new Float32Array(Math.floor(period) + 1);
    for (let i = 0; i < raw.length; i += 1) {
      const white = Math.random() * 2 - 1;
      lpState = white * (1 - exciteSmooth) + lpState * exciteSmooth;
      raw[i] = lpState;
    }

    const combShift = Math.max(1, Math.round(raw.length * Math.min(0.49, Math.max(0.08, Math.min(pickPos, 1 - pickPos)))));
    const initLen = Math.floor(period);
    for (let i = 0; i < initLen; i += 1) {
      const delayed = i >= combShift ? raw[i - combShift] : 0;
      let exc = (raw[i] - delayed * (type.id === 'harp' ? 0.42 : 0.65)) * 0.92;
      // Add subtle glassy chime on Harp for unmistakable sparkle.
      if (type.id === 'harp') {
        exc += 0.22 * Math.sin((2 * Math.PI * i) / initLen) + 0.12 * Math.sin((4 * Math.PI * i) / initLen);
      }
      ring[i] = exc;
    }

    // Remove DC offset from the initial burst.
    let mean = 0;
    for (let i = 0; i < initLen; i += 1) mean += ring[i];
    mean /= Math.max(1, initLen);
    for (let i = 0; i < initLen; i += 1) ring[i] -= mean;

    const damping = Math.min(0.9986, type.dampingBase + Math.min(0.0022, (200 / Math.max(85, freq)) * 0.0008));
    const brightMix = Math.min(0.72, Math.max(0.14, type.brightMix + velocity * 0.10));
    let writeIdx = initLen % delayLen;
    let prevSample = 0;

    for (let n = 0; n < length; n += 1) {
      let readPos = writeIdx - period;
      if (readPos < 0) readPos += delayLen;
      const i0 = Math.floor(readPos) % delayLen;
      const i1 = (i0 + 1) % delayLen;
      const frac = readPos - Math.floor(readPos);
      const interpolated = ring[i0] * (1 - frac) + ring[i1] * frac;

      const filtered = damping * (brightMix * interpolated + (1 - brightMix) * prevSample);
      prevSample = interpolated;

      ring[writeIdx] = filtered;
      writeIdx = (writeIdx + 1) % delayLen;

      const tailSamples = sampleRate * 0.14;
      const fade = n > length - tailSamples ? (length - n) / tailSamples : 1;
      out[n] = interpolated * fade;
    }

    return buffer;
  }

  playPluck({ freq, velocity = 0.78, pickPos = 0.42, stringType = 'acoustic' }) {
    if (!this.enabled) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return false;
    if (this.activeVoices >= this.maxVoices) return false;

    const type = getStringType(stringType);
    const buffer = this.synthesizePluckBuffer(freq, velocity, pickPos, type.id);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = type.bodyFreq;
    body.Q.value = type.id === 'electric' ? 1.4 : 1.1;
    body.gain.value = type.bodyGain;

    let tail = body;
    src.connect(body);

    if (type.drive > 0) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.makeDriveCurve(type.drive);
      shaper.oversample = '2x';
      body.connect(shaper);
      tail = shaper;
    }

    const gain = ctx.createGain();
    const peak = Math.min(0.95, (0.22 + velocity * 0.62) * type.gainScale);
    gain.gain.setValueAtTime(peak, ctx.currentTime);

    tail.connect(gain);
    gain.connect(this.compressor);

    this.activeVoices += 1;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      body.disconnect();
      if (tail !== body) tail.disconnect();
      gain.disconnect();
    };
    src.start();
    return true;
  }

  playUiClick() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.08);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.055, t + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }
}

export const stringAudio = new StringAudioEngine();
