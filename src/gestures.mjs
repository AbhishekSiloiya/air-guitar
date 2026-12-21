import { settings as defaultSettings } from '../config.mjs';

const dist = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const TABLET_TRACKING_TIMEOUT_MS = 160;

/**
 * Reuses Globe v1.2.0 learning: map the comfortable middle 64% x 68%
 * of the camera frame to the full viewport so kids never hit frame edges.
 */
export const tabletScreenPoint = ({ x, y }) => ({
  x: clamp((x - 0.18) / 0.64, 0, 0.9999),
  y: clamp((y - 0.16) / 0.68, 0, 0.9999),
});

/**
 * Air Guitar hand-gesture controller.
 * - Reports smoothed index fingertip pointers for ALL visible hands (so either hand can pluck).
 * - Detects debounced pinches (confirmFrames + hysteresis + TV-distance tolerance) for dragging the bridge.
 * - Maintains a stable UI cursor with deadzone & adaptive smoothing for 2s dwell-to-click on buttons.
 */
export class AirStringController {
  constructor(config = defaultSettings, { tabletMode = false } = {}) {
    this.config = config;
    this.tabletMode = Boolean(tabletMode);
    this.reset();
  }

  setConfig(nextConfig) {
    this.config = nextConfig;
  }

  setTabletMode(next) {
    this.tabletMode = Boolean(next);
    this.reset();
  }

  reset() {
    this.pinchingIds = new Set();
    this.pinchStreak = new Map();
    this.smoothedTips = new Map(); // id -> { x, y, timestampMs }
    this.cursor = { visible: false, x: 0.5, y: 0.5, pinching: false, handId: null };
    this.activeHandId = null;
    this.lastTimestampMs = null;
  }

  mapPoint(pt) {
    return this.tabletMode ? tabletScreenPoint(pt) : { x: pt.x, y: pt.y };
  }

  step({ width, height, hands, timestampMs = Date.now() }) {
    if (!hands || hands.length === 0) {
      this.reset();
      return {
        cursor: { ...this.cursor },
        hands: [],
        pinches: [],
        pluckTips: [],
      };
    }

    if (this.lastTimestampMs !== null && timestampMs - this.lastTimestampMs >= TABLET_TRACKING_TIMEOUT_MS) {
      this.smoothedTips.clear();
      this.pinchStreak.clear();
      this.pinchingIds.clear();
    }
    const elapsed = this.lastTimestampMs === null ? 16 : Math.max(0, timestampMs - this.lastTimestampMs);
    this.lastTimestampMs = timestampMs;

    const aspect = width / height;
    const c = this.config;
    const confirmFrames = c.confirmFrames ?? 2;
    const tapTol = c.tapPinchTolerance ?? 0.06;

    // 1. Debounced pinch detection per hand with hysteresis.
    const rawPinches = hands.flatMap(({ id, landmarks: p }) => {
      const palm = Math.max(c.palmFloor, dist(p[0], p[9], aspect));
      const enter = Math.min(0.48, c.pinchEnter + tapTol);
      const exit = Math.min(0.62, c.pinchExit + tapTol);
      const threshold = this.pinchingIds.has(id) ? exit : enter;
      if (dist(p[4], p[8], aspect) / palm >= threshold) return [];
      const rawMid = middle(p[4], p[8]);
      return [{ id, ...this.mapPoint(rawMid), raw: rawMid }];
    });

    const rawIds = new Set(rawPinches.map(({ id }) => id));
    const confirmedPinches = [];
    for (const p of rawPinches) {
      const streak = (this.pinchStreak.get(p.id) ?? 0) + 1;
      this.pinchStreak.set(p.id, streak);
      if (this.pinchingIds.has(p.id) || streak >= confirmFrames) {
        confirmedPinches.push(p);
      }
    }
    for (const id of [...this.pinchStreak.keys()]) {
      if (!rawIds.has(id)) this.pinchStreak.delete(id);
    }
    this.pinchingIds = new Set(confirmedPinches.map(({ id }) => id));

    // 2. Smooth index fingertips per hand with calm deadzone (prevents dwell wobble resets!).
    const presentIds = new Set(hands.map(({ id }) => id));
    for (const id of [...this.smoothedTips.keys()]) {
      if (!presentIds.has(id)) this.smoothedTips.delete(id);
    }

    const deadzone = this.tabletMode ? 0.006 : 0.002;
    const mappedHands = hands.map((hand) => {
      const target = this.mapPoint(hand.landmarks[8]);
      const prev = this.smoothedTips.get(hand.id);
      let tip;
      if (!prev) {
        tip = { x: target.x, y: target.y };
      } else {
        const move = Math.hypot(target.x - prev.x, target.y - prev.y);
        if (move < deadzone) {
          tip = { x: prev.x, y: prev.y };
        } else {
          // Snappy low-lag tracking: calm only for tiny hover tremor, instant for deliberate sweeps.
          const tau = this.tabletMode ? (move < 0.04 ? 48 : 12) : (move < 0.03 ? 28 : 8);
          const blend = 1 - Math.exp(-elapsed / tau);
          tip = {
            x: prev.x + blend * (target.x - prev.x),
            y: prev.y + blend * (target.y - prev.y),
          };
        }
      }
      this.smoothedTips.set(hand.id, { ...tip, timestampMs });
      const pinching = this.pinchingIds.has(hand.id);
      const pinch = confirmedPinches.find((p) => p.id === hand.id) ?? null;

      return {
        id: hand.id,
        tip,
        rawTip: target,
        pinching,
        pinch,
        landmarks: hand.landmarks.map((lm) => this.mapPoint(lm)),
      };
    });

    // 3. Pick active hand for UI dwell cursor (prefer pinching hand, else keep tracking current).
    const active = (confirmedPinches[0] && mappedHands.find((h) => h.id === confirmedPinches[0].id))
      ?? mappedHands.find((h) => h.id === this.activeHandId)
      ?? mappedHands[0];
    this.activeHandId = active.id;

    this.cursor = {
      visible: true,
      x: active.tip.x,
      y: active.tip.y,
      pinching: active.pinching,
      handId: active.id,
    };

    // Pass fast *raw-blended* tips for ALL independent pluck fingers:
    // - Both hands' index fingertips (landmark 8) always active so left & right hands play independently.
    // - Middle fingertip (landmark 12) activates independently when spread clear of index tip (no accidental double-pluck).
    const spreadMin = c.twoFingerSpreadMin ?? 0.048;
    const pluckTips = [];
    for (const h of mappedHands) {
      pluckTips.push({
        id: `hand-${h.id}`,
        handId: h.id,
        finger: 'index',
        x: h.rawTip.x,
        y: h.rawTip.y,
        pinching: h.pinching,
        pinchPoint: h.pinch ? { x: h.pinch.x, y: h.pinch.y } : null,
      });

      const midTip = h.landmarks[12];
      const wrist = h.landmarks[0];
      const midPip = h.landmarks[10];
      if (midTip && wrist && midPip) {
        const midRaised = dist(midTip, wrist, aspect) > 1.05 * dist(midPip, wrist, aspect);
        const spreadGap = dist(midTip, h.rawTip, aspect);
        if (midRaised && spreadGap >= spreadMin && !h.pinching) {
          pluckTips.push({
            id: `hand-${h.id}-mid`,
            handId: h.id,
            finger: 'middle',
            x: midTip.x,
            y: midTip.y,
            pinching: false,
            pinchPoint: null,
          });
        }
      }
    }

    return {
      cursor: { ...this.cursor },
      hands: mappedHands,
      pinches: confirmedPinches,
      pluckTips,
    };
  }
}
