/**
 * Synthetic hand landmark replay fixtures for regression testing Air Guitar
 * without a webcam (drag-to-tune, slow pluck, fast pluck, hover wobble,
 * clearance re-arm, and hand dropout).
 */

export function sampleHand(id, tipX, tipY, { pinching = false, palmSize = 0.14, aspect = 16 / 9 } = {}) {
  const wrist = { x: tipX + (id === 'left' ? -0.02 : 0.02), y: tipY + palmSize * 1.45, z: 0 };
  const mcp = { x: tipX, y: tipY + palmSize * 0.45, z: 0 };
  const thumbGap = pinching ? palmSize * 0.16 : palmSize * 0.72;
  const thumbTip = { x: tipX + (id === 'left' ? thumbGap / aspect : -thumbGap / aspect), y: tipY + (pinching ? 0.005 : 0.05), z: 0 };

  const landmarks = Array.from({ length: 21 }, (_, idx) => ({
    x: wrist.x + ((idx % 5) - 2) * 0.015,
    y: wrist.y - Math.floor(idx / 4) * palmSize * 0.25,
    z: 0,
  }));

  landmarks[0] = wrist;
  landmarks[4] = thumbTip;
  landmarks[5] = { x: tipX, y: tipY + palmSize * 0.52, z: 0 };
  landmarks[6] = { x: tipX, y: tipY + palmSize * 0.30, z: 0 };
  landmarks[7] = { x: tipX, y: tipY + palmSize * 0.15, z: 0 };
  landmarks[8] = { x: tipX, y: tipY, z: 0 };
  landmarks[9] = mcp;
  landmarks[10] = { x: tipX + 0.02, y: tipY + palmSize * 0.28, z: 0 };
  landmarks[12] = { x: tipX + 0.02, y: tipY + palmSize * 0.04, z: 0 };

  return { id, landmarks };
}

/**
 * Generates a deterministic 6-second test frame sequence:
 *  0–0.9s:  Slow downward pluck across open C3 string at x=0.45
 *  0.9–1.8s: Hover wobble right on string without clearing re-arm band (must NOT re-trigger)
 *  1.8–2.5s: Pull smoothly wide right around string & up above it to re-arm
 *  2.5–2.9s: Fast downward pluck at x=0.48 (higher velocity than first pluck)
 *  2.9–3.4s: Move over to bridge at x=0.84 (outside string span) and pinch
 *  3.4–4.5s: Slide bridge left to x=0.50 (half length = C4, one octave higher!)
 *  4.5–4.8s: Release pinch (snaps cleanly)
 *  4.8–5.4s: Hand leaves frame (dropout safety)
 *  5.4–6.0s: Hand returns and plucks shortened string at x=0.32 -> C4
 */
export function replayFrame(timestampMs, width = 1280, height = 720) {
  const t = timestampMs / 1000;
  let hands = [];

  if (t < 0.9) {
    const p = t / 0.9;
    hands = [sampleHand('right', 0.45, 0.38 + p * 0.19)]; // finishes near y=0.57 (within wobble band)
  } else if (t < 1.8) {
    const wobble = Math.sin((t - 0.9) * 18) * 0.018;
    hands = [sampleHand('right', 0.45, 0.54 + wobble)];
  } else if (t < 2.2) {
    // Move around the active string end (right of x=0.86) to re-arm above
    const p = (t - 1.8) / 0.4;
    hands = [sampleHand('right', 0.45 + p * 0.47, 0.55 - p * 0.23)];
  } else if (t < 2.5) {
    const p = (t - 2.2) / 0.3;
    hands = [sampleHand('right', 0.92 - p * 0.44, 0.32)];
  } else if (t < 2.85) {
    const p = (t - 2.5) / 0.35;
    hands = [sampleHand('right', 0.48, 0.32 + p * 0.40)];
  } else if (t < 3.2) {
    const p = (t - 2.85) / 0.35;
    hands = [sampleHand('right', 0.48 + p * 0.38, 0.72 - p * 0.18)];
  } else if (t < 3.4) {
    hands = [sampleHand('right', 0.86, 0.54, { pinching: true })];
  } else if (t < 4.5) {
    const p = (t - 3.4) / 1.1;
    hands = [sampleHand('right', 0.86 - p * 0.335, 0.54, { pinching: true })];
  } else if (t < 4.8) {
    hands = [sampleHand('right', 0.525, 0.54, { pinching: false })];
  } else if (t < 5.4) {
    hands = [];
  } else if (t < 5.9) {
    const p = (t - 5.4) / 0.5;
    hands = [sampleHand('right', 0.32, 0.34 + p * 0.42)];
  }

  return { timestampMs, width, height, hands };
}
