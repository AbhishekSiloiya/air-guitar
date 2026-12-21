/**
 * Plucked string Web Audio engine using Karplus-Strong synthesis with
 * fractional-delay interpolation for accurate tuning, pick-position comb
 * brightness, velocity-shaped damping, and a soft master limiter.
 *
 * Zero external audio assets; starts muted until the user enables sound.
 */
class StringAudioEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.bodyFilter = null;
    this.compressor = null;
    this.activeVoices = 0;
    this.maxVoices = 8;
  }

  ensureContext() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.bodyFilter = this.ctx.createBiquadFilter();
      this.bodyFilter.type = 'peaking';
      this.bodyFilter.frequency.value = 210;
      this.bodyFilter.Q.value = 1.1;
      this.bodyFilter.gain.value = 3.2;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.knee.value = 16;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.78;

      this.bodyFilter.connect(this.compressor);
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

  /**
   * Generate a Karplus-Strong plucked string AudioBuffer tuned accurately
   * via linear fractional-delay interpolation.
   */
  synthesizePluckBuffer(freq, velocity = 0.75, pickPos = 0.42, durationSec = 2.1) {
    const ctx = this.ctx;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1024, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const out = buffer.getChannelData(0);

    const period = Math.max(16, sampleRate / Math.max(40, freq));
    const delayLen = Math.ceil(period) + 2;
    const ring = new Float32Array(delayLen);

    // Filtered noise burst shaped by pick position (comb cancellation) & velocity brightness.
    let lpState = 0;
    const exciteSmooth = 0.22 + (1 - velocity) * 0.56;
    const raw = new Float32Array(Math.floor(period) + 1);
    for (let i = 0; i < raw.length; i += 1) {
      const white = Math.random() * 2 - 1;
      lpState = white * (1 - exciteSmooth) + lpState * exciteSmooth;
      raw[i] = lpState;
    }

    const combShift = Math.max(1, Math.round(raw.length * Math.min(0.49, Math.max(0.08, Math.min(pickPos, 1 - pickPos)))));
    for (let i = 0; i < Math.floor(period); i += 1) {
      const delayed = i >= combShift ? raw[i - combShift] : 0;
      ring[i] = (raw[i] - delayed * 0.65) * 0.9;
    }

    // Remove DC offset from the initial excitation burst.
    let mean = 0;
    const initLen = Math.floor(period);
    for (let i = 0; i < initLen; i += 1) mean += ring[i];
    mean /= Math.max(1, initLen);
    for (let i = 0; i < initLen; i += 1) ring[i] -= mean;

    const damping = 0.9942 + Math.min(0.0038, (220 / Math.max(110, freq)) * 0.0012);
    const brightMix = 0.42 + velocity * 0.14; // Higher velocity preserves crisp harmonics slightly longer.
    let writeIdx = initLen % delayLen;
    let prevSample = 0;

    for (let n = 0; n < length; n += 1) {
      // Fractional read pointer for spot-on pitch accuracy across every fret.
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

      // Smooth tail fade-out on last 120ms to guarantee click-free endings.
      const tailSamples = sampleRate * 0.12;
      const fade = n > length - tailSamples ? (length - n) / tailSamples : 1;
      out[n] = interpolated * fade;
    }

    return buffer;
  }

  playPluck({ freq, velocity = 0.78, pickPos = 0.42 }) {
    if (!this.enabled) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.bodyFilter) return false;
    if (this.activeVoices >= this.maxVoices) return false;

    const buffer = this.synthesizePluckBuffer(freq, velocity, pickPos, freq > 260 ? 1.8 : 2.3);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const peak = 0.24 + velocity * 0.68;
    gain.gain.setValueAtTime(peak, ctx.currentTime);

    src.connect(gain);
    gain.connect(this.bodyFilter);

    this.activeVoices += 1;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      gain.disconnect();
    };
    src.start();
    return true;
  }

  /** Subtle click chime for dwell UI selections (reuses Globe UX polish). */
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
