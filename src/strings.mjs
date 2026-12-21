import { settings as defaultSettings } from '../config.mjs';
import { getBaseString, resolvePitch } from './music.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Single adjustable vibrating string state machine.
 * Pure JS (no DOM/Audio dependencies) so it can be unit tested thoroughly in Node.
 */
export class StringInstrument {
  constructor(config = defaultSettings) {
    this.config = config;
    this.base = getBaseString(config.defaultBaseId ?? 'C3');
    this.lengthRatio = config.defaultLengthRatio ?? 1.0;
    this.reset();
  }

  reset() {
    this.base = getBaseString(this.config.defaultBaseId ?? 'C3');
    this.lengthRatio = this.config.defaultLengthRatio ?? 1.0;
    this.pointers = new Map(); // id -> { x, y, timestampMs, armed, lastPluckAt }
    this.dragOwner = null;
    this.draggingBridge = false;
    this.vibration = {
      energy: 0,       // 0..1 visual amplitude scale
      phase: 0,        // oscillating phase
      pickPos: 0.5,    // normalized 0..1 position along active string
      direction: 1,    // +1 downward, -1 upward
      freq: this.getPitch().freq,
      hue: this.getPitch().hue,
      velocity: 0,
      lastPluckAt: -Infinity,
      pluckedLabel: this.getPitch().label,
    };
    this.ripples = []; // visual pulse rings at crossing coordinates
    this.pluckCount = 0;
  }

  getGeometry() {
    const { stringLeftX, stringRightMaxX, stringY } = this.config;
    const maxSpan = stringRightMaxX - stringLeftX;
    const bridgeX = stringLeftX + maxSpan * this.lengthRatio;
    return {
      nutX: stringLeftX,
      maxX: stringRightMaxX,
      bridgeX,
      y: stringY,
      activeSpan: bridgeX - stringLeftX,
      maxSpan,
    };
  }

  getPitch() {
    return resolvePitch(
      this.base,
      this.lengthRatio,
      this.config.minLengthRatio,
      this.config.maxLengthRatio,
    );
  }

  setBaseString(id) {
    this.base = getBaseString(id);
    const p = this.getPitch();
    this.vibration.freq = p.freq;
    this.vibration.hue = p.hue;
    this.vibration.pluckedLabel = p.label;
    return p;
  }

  setLengthRatio(nextRatio, { snap = false } = {}) {
    const clamped = clamp(nextRatio, this.config.minLengthRatio, this.config.maxLengthRatio);
    this.lengthRatio = clamped;
    const p = this.getPitch();
    if (snap) {
      this.lengthRatio = p.snappedLengthRatio;
    }
    this.vibration.freq = p.freq;
    this.vibration.hue = p.hue;
    return this.getPitch();
  }

  /** Set string length from a normalized viewport X coordinate on the rail. */
  setBridgeFromX(normX, { snap = false } = {}) {
    const { nutX, maxSpan } = this.getGeometry();
    return this.setLengthRatio((normX - nutX) / maxSpan, { snap });
  }

  shiftSemitone(delta) {
    const current = this.getPitch();
    const targetMidi = current.midi + delta;
    const targetFreq = 440 * Math.pow(2, (targetMidi - 69) / 12);
    const rawRatio = this.base.freq / targetFreq;
    return this.setLengthRatio(rawRatio, { snap: true });
  }

  isOverBridge(point, aspect = 16 / 9) {
    const { bridgeX, y } = this.getGeometry();
    const dx = Math.abs(point.x - bridgeX) * aspect;
    const dy = Math.abs(point.y - y);
    return dx <= this.config.bridgeGrabRadiusX * aspect && dy <= this.config.bridgeGrabRadiusY;
  }

  startBridgeDrag(pointerId, point) {
    this.dragOwner = pointerId;
    this.draggingBridge = true;
    // Prevent the dragging finger from accidentally plucking while releasing.
    this.pointers.set(pointerId, {
      x: point.x,
      y: point.y,
      timestampMs: 0,
      armed: false,
      lastPluckAt: -Infinity,
    });
    return this.setBridgeFromX(point.x, { snap: false });
  }

  moveBridgeDrag(pointerId, point) {
    if (!this.draggingBridge || this.dragOwner !== pointerId) return null;
    return this.setBridgeFromX(point.x, { snap: false });
  }

  endBridgeDrag(pointerId, { snap = true } = {}) {
    if (this.dragOwner !== pointerId) return null;
    this.draggingBridge = false;
    this.dragOwner = null;
    const snapped = this.setLengthRatio(this.lengthRatio, { snap });
    const entry = this.pointers.get(pointerId);
    if (entry) entry.armed = false;
    return snapped;
  }

  /**
   * Manually trigger a pluck (button click, keyboard Space, or air dwell).
   */
  triggerPluck({ velocity = 0.78, pickPos = 0.45, direction = 1, timestampMs = performance.now() } = {}) {
    const pitch = this.getPitch();
    const v = clamp(velocity, 0.18, 1.0);
    const pos = clamp(pickPos, 0.08, 0.92);
    const geo = this.getGeometry();
    const x = geo.nutX + geo.activeSpan * pos;

    this.vibration = {
      energy: 0.35 + v * 0.65,
      phase: 0,
      pickPos: pos,
      direction: direction >= 0 ? 1 : -1,
      freq: pitch.freq,
      hue: pitch.hue,
      velocity: v,
      lastPluckAt: timestampMs,
      pluckedLabel: pitch.label,
    };
    this.pluckCount += 1;
    this.ripples.push({
      x,
      y: geo.y,
      age: 0,
      maxAge: 0.55 + v * 0.3,
      velocity: v,
      hue: pitch.hue,
    });
    if (this.ripples.length > 10) this.ripples.shift();

    return {
      ...pitch,
      velocity: v,
      pickPos: pos,
      direction: direction >= 0 ? 1 : -1,
      x,
      y: geo.y,
      timestampMs,
    };
  }

  /**
   * Feed a moving pointer or fingertip sample in normalized viewport space.
   * Returns a pluck event object if the segment cleanly crossed the active string.
   */
  updatePointer(pointerId, point, timestampMs, { locked = false } = {}) {
    const prev = this.pointers.get(pointerId);
    const geo = this.getGeometry();

    if (locked || (this.draggingBridge && this.dragOwner === pointerId)) {
      this.pointers.set(pointerId, {
        x: point.x,
        y: point.y,
        timestampMs,
        armed: false,
        lastPluckAt: prev?.lastPluckAt ?? -Infinity,
      });
      return null;
    }

    if (!prev) {
      const armed = Math.abs(point.y - geo.y) >= this.config.rearmDistance * 0.55;
      this.pointers.set(pointerId, {
        x: point.x,
        y: point.y,
        timestampMs,
        armed,
        lastPluckAt: -Infinity,
      });
      return null;
    }

    const dt = (timestampMs - prev.timestampMs) / 1000;
    const prevOffset = prev.y - geo.y;
    const currOffset = point.y - geo.y;
    let armed = prev.armed;
    let lastPluckAt = prev.lastPluckAt;
    const wasArmed = armed;

    let pluckEvent = null;
    const crossed = (prevOffset < 0 && currOffset >= 0) || (prevOffset > 0 && currOffset <= 0);
    const cooldownReady = timestampMs - lastPluckAt >= this.config.pluckCooldownMs;

    const stepDist = Math.hypot(point.x - prev.x, point.y - prev.y);
    const maxStepDist = this.config.maxPointerStepDist ?? 0.24;

    if (crossed && wasArmed && cooldownReady && dt > 0 && dt <= this.config.maxPointerStepDt && stepDist <= maxStepDist) {
      const frac = Math.abs(prevOffset) / Math.max(1e-6, Math.abs(prevOffset - currOffset));
      const crossX = prev.x + (point.x - prev.x) * frac;
      // Leave a tiny quiet cushion right on the movable bridge knob so reaching to tune doesn't twang.
      const withinString = crossX >= geo.nutX + 0.008 && crossX <= geo.bridgeX - 0.016;
      const speedY = Math.abs(currOffset - prevOffset) / dt;

      if (withinString && speedY >= this.config.minPluckSpeed) {
        const velNorm = clamp(
          (speedY - this.config.minPluckSpeed) / (this.config.maxPluckSpeed - this.config.minPluckSpeed),
          0,
          1,
        );
        const velocity = 0.22 + velNorm * 0.78;
        const pickPos = clamp((crossX - geo.nutX) / Math.max(1e-4, geo.activeSpan), 0.08, 0.92);
        const direction = currOffset >= prevOffset ? 1 : -1;

        pluckEvent = this.triggerPluck({ velocity, pickPos, direction, timestampMs });
        armed = false;
        lastPluckAt = timestampMs;
      }
    }

    // Re-arm only AFTER crossing evaluation, once the pointer clearly leaves the string band.
    if (!pluckEvent && !armed && Math.abs(currOffset) >= this.config.rearmDistance) {
      armed = true;
    }

    this.pointers.set(pointerId, {
      x: point.x,
      y: point.y,
      timestampMs,
      armed,
      lastPluckAt,
    });
    return pluckEvent;
  }

  /** Remove stale pointer tracking (e.g., hand left frame or finger lifted). */
  dropPointer(pointerId) {
    if (this.dragOwner === pointerId) {
      this.endBridgeDrag(pointerId, { snap: true });
    }
    this.pointers.delete(pointerId);
  }

  prunePointers(activeIds) {
    for (const id of [...this.pointers.keys()]) {
      if (!activeIds.has(id)) this.dropPointer(id);
    }
  }

  /** Advance visual vibration & ripple animations by `dt` seconds. Returns true if active. */
  stepAnimation(dt) {
    const safeDt = clamp(dt, 0, 0.05);
    if (this.vibration.energy > 0.002) {
      this.vibration.energy *= Math.exp(-this.config.waveDecayRate * safeDt);
      // Scale visual wave speed gracefully so it feels alive without aliasing at 60Hz.
      const visualOmega = 36 + Math.min(40, (this.vibration.freq - 110) * 0.08);
      this.vibration.phase += visualOmega * safeDt;
      if (this.vibration.energy <= 0.002) this.vibration.energy = 0;
    }

    for (let i = this.ripples.length - 1; i >= 0; i -= 1) {
      this.ripples[i].age += safeDt;
      if (this.ripples[i].age >= this.ripples[i].maxAge) {
        this.ripples.splice(i, 1);
      }
    }

    return this.isAnimating();
  }

  isAnimating() {
    return this.vibration.energy > 0.002 || this.ripples.length > 0;
  }
}
