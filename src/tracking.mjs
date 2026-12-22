/**
 * Pure tracking, filtering, clock calibration, frame pacing, and tablet DPR
 * utilities adapted from AR-Games (Romp) measured Tab S7 -> HDMI -> TV findings.
 * Zero DOM/Worker dependencies so everything is unit-testable in Node.
 */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * One-Euro filter (Casiez et al.): heavy smoothing when still (rock-solid dwell),
 * near-zero lag when moving fast (instant pluck response).
 */
export class OneEuroFilter {
  constructor({ calm = 1.6, quick = 6.0, speedCut = 3.0, leadCut = 6.0 } = {}) {
    this.calm = calm;
    this.quick = quick;
    this.speedCut = speedCut;
    this.leadCut = leadCut;
    this.reset();
  }

  reset() {
    this.x = NaN;
    this.dx = 0; // calm velocity steering cutoff
    this.v = 0;  // quicker velocity for optional display-delay prediction
  }

  next(value, dt) {
    const safeDt = clamp(dt || 1 / 60, 1e-3, 0.2);
    if (Number.isNaN(this.x)) {
      this.x = value;
      this.dx = 0;
      this.v = 0;
      return value;
    }
    const alpha = (cutoff) => {
      const r = 2 * Math.PI * cutoff * safeDt;
      return r / (r + 1);
    };
    const rawVel = (value - this.x) / safeDt;
    this.dx += alpha(this.speedCut) * (rawVel - this.dx);
    this.v += alpha(this.leadCut) * (rawVel - this.v);
    const cutoff = this.calm + this.quick * Math.abs(this.dx);
    this.x += alpha(cutoff) * (value - this.x);
    return this.x;
  }
}

/**
 * Calibrate streamed VideoFrame capture timestamps onto performance.now() clock.
 */
export function frameClock() {
  let loose = -Infinity;
  let exact = NaN;
  const seenAt = [];
  return {
    get calibrated() {
      return Number.isFinite(exact);
    },
    saw(captureTime) {
      if (!Number.isFinite(captureTime)) return;
      seenAt.push(captureTime);
      if (seenAt.length > 8) seenAt.shift();
    },
    time(ts, arrived) {
      loose = Math.max(loose, ts - arrived);
      for (const cap of seenAt) {
        const d = ts - loose - cap;
        if (d > -2 && d < 10) {
          exact = ts - cap;
          break;
        }
      }
      const mapped = ts - (Number.isNaN(exact) ? loose : exact);
      return arrived - mapped >= 0 && arrived - mapped < 300 ? mapped : arrived;
    },
  };
}

/** Reject stale tracking results older than 180ms so the stage never lags behind reality. */
export const freshTrackingResult = (captureMs, receiptMs) =>
  Number.isFinite(captureMs + receiptMs) &&
  captureMs <= receiptMs + 1 &&
  receiptMs - captureMs <= 180;

/**
 * Ensures at most ONE capture OR ONE inference is in flight — never queues stale bitmaps.
 */
export function trackingWork(now, onFail) {
  let closed = false;
  let started = 0;
  let replied = false;
  const state = { captureInFlight: 0, inferenceInFlight: 0, captures: 0, skipped: 0 };

  const fail = (why) => {
    if (closed) return;
    closed = true;
    state.inferenceInFlight = 0;
    onFail?.(why);
  };

  return {
    state,
    async capture(makeBitmap, sendBitmap) {
      if (closed || state.captureInFlight || state.inferenceInFlight) {
        state.skipped += 1;
        return false;
      }
      state.captureInFlight = 1;
      started = now();
      let frame;
      try {
        frame = await makeBitmap();
        if (closed) {
          frame?.close?.();
          return false;
        }
        state.captures += 1;
        state.inferenceInFlight = 1;
        started = now();
        sendBitmap(frame);
        frame = undefined;
        return true;
      } catch (err) {
        frame?.close?.();
        fail(String(err));
        return false;
      } finally {
        state.captureInFlight = 0;
      }
    },
    reply() {
      replied = true;
      state.inferenceInFlight = 0;
    },
    resume() {
      started = now();
    },
    poll() {
      if (!closed && (state.inferenceInFlight || state.captureInFlight)) {
        const limit = state.inferenceInFlight && !replied ? 15000 : 2500;
        if (now() - started > limit) fail('worker capture/inference timed out');
      }
    },
    close() {
      closed = true;
      state.inferenceInFlight = 0;
    },
  };
}

/**
 * Half-duty inline fallback pacer: at most 15Hz after warm-up so slower tablets
 * never starve rendering or Web Audio scheduling.
 */
export function inlinePacer() {
  let next = -Infinity;
  let first = true;
  return {
    due: (now) => now >= next,
    finish(start, ms) {
      next = first && ms > 500
        ? start + ms + 200
        : start + Math.max(1000 / 15, ms * 2);
      first = false;
    },
  };
}

/**
 * Bounded velocity prediction compensating hidden camera + TV display delay.
 * Stationary hands receive zero prediction so hover/dwell never wobbles.
 */
export function predictPoint(point, vx, vy, leadSec, { predictFrom = 0.35, predictFull = 1.2, maxLead = 0.14 } = {}) {
  const safeLead = clamp(leadSec || 0, 0, maxLead);
  if (safeLead <= 0.001) return point;
  const speed = Math.hypot(vx || 0, vy || 0);
  if (speed <= predictFrom) return point;
  const ramp = clamp((speed - predictFrom) / Math.max(1e-4, predictFull - predictFrom), 0, 1);
  const weight = ramp * safeLead;
  return {
    x: clamp(point.x + vx * weight, 0, 1),
    y: clamp(point.y + vy * weight, 0, 1),
  };
}

/**
 * Pixel-budgeted DPR matching AR-Games tablet findings:
 * caps Tablet/TV mode at <= 921,600px (dpr <= 1.0), cutting 36% fill cost on 1024x768 tablets.
 */
export function tabletCanvasDpr(width, height, deviceDpr = 1, isTablet = false) {
  const maxPixels = isTablet ? 921600 : 2073600;
  const maxDpr = isTablet ? 1.0 : 2.0;
  return Math.min(
    Math.max(0.5, deviceDpr || 1),
    maxDpr,
    Math.sqrt(maxPixels / Math.max(1, width * height)),
  );
}
