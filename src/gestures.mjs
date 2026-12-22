import { settings as defaultSettings } from '../config.mjs';
import { OneEuroFilter, predictPoint } from './tracking.mjs';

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
 * Air Guitar hand-gesture controller upgraded with AR-Games learnings:
 * - One-Euro adaptive filtering per hand (rock-solid dwell when still, near-zero lag when fast).
 * - Optional bounded velocity prediction for hidden tablet/TV display delay.
 * - Independent index + spread middle fingertip tracking for dual-hand / multi-finger play.
 * - Debounced pinch detection (confirmFrames + hysteresis + TV-distance tolerance).
 */
export class AirStringController {
  constructor(config = defaultSettings, { tabletMode = false, displayDelayMs = 0 } = {}) {
    this.config = config;
    this.tabletMode = Boolean(tabletMode);
    this.displayDelayMs = Math.max(0, Math.min(200, displayDelayMs || 0));
    this.reset();
  }

  setConfig(nextConfig) {
    this.config = nextConfig;
  }

  setTabletMode(next) {
    this.tabletMode = Boolean(next);
    this.reset();
  }

  setDisplayDelayMs(ms) {
    this.displayDelayMs = Math.max(0, Math.min(200, Number(ms) || 0));
  }

  reset() {
    this.pinchingIds = new Set();
    this.pinchStreak = new Map();
    this.filters = new Map(); // id -> { x: OneEuroFilter, y: OneEuroFilter }
    this.cursor = { visible: false, x: 0.5, y: 0.5, pinching: false, handId: null };
    this.activeHandId = null;
    this.lastTimestampMs = null;
  }

  mapPoint(pt) {
    return this.tabletMode ? tabletScreenPoint(pt) : { x: pt.x, y: pt.y };
  }

  getFilters(id) {
    let f = this.filters.get(id);
    if (!f) {
      f = {
        x: new OneEuroFilter({ calm: this.tabletMode ? 1.5 : 2.0, quick: this.tabletMode ? 7.5 : 9.0, speedCut: 3.0, leadCut: 6.5 }),
        y: new OneEuroFilter({ calm: this.tabletMode ? 1.5 : 2.0, quick: this.tabletMode ? 7.5 : 9.0, speedCut: 3.0, leadCut: 6.5 }),
      };
      this.filters.set(id, f);
    }
    return f;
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
      this.filters.clear();
      this.pinchStreak.clear();
      this.pinchingIds.clear();
    }
    const elapsedSec = this.lastTimestampMs === null
      ? 1 / 60
      : Math.min(0.2, Math.max(1e-3, (timestampMs - this.lastTimestampMs) / 1000));
    this.lastTimestampMs = timestampMs;

    const aspect = width / height;
    const c = this.config;
    const confirmFrames = c.confirmFrames ?? 2;
    const tapTol = c.tapPinchTolerance ?? 0.06;
    const leadSec = this.displayDelayMs / 1000;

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

    // 2. One-Euro adaptive filtering per hand (steady hover + instant fast swipes).
    const presentIds = new Set(hands.map(({ id }) => id));
    for (const id of [...this.filters.keys()]) {
      if (!presentIds.has(id)) this.filters.delete(id);
    }

    const mappedHands = hands.map((hand) => {
      const target = this.mapPoint(hand.landmarks[8]);
      const f = this.getFilters(hand.id);
      const tip = {
        x: f.x.next(target.x, elapsedSec),
        y: f.y.next(target.y, elapsedSec),
      };
      const predictedTip = predictPoint(target, f.x.v, f.y.v, leadSec);
      const pinching = this.pinchingIds.has(hand.id);
      const pinch = confirmedPinches.find((p) => p.id === hand.id) ?? null;

      return {
        id: hand.id,
        tip,
        rawTip: target,
        predictedTip,
        vx: f.x.v,
        vy: f.y.v,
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

    // 4. Pass fast (and TV-delay-predicted) tips for ALL independent pluck fingers.
    const spreadMin = c.twoFingerSpreadMin ?? 0.048;
    const pluckTips = [];
    for (const h of mappedHands) {
      pluckTips.push({
        id: `hand-${h.id}`,
        handId: h.id,
        finger: 'index',
        x: h.predictedTip.x,
        y: h.predictedTip.y,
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
