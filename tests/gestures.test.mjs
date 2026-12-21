import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraFrame, isMobileDevice, recommendedVideoConstraints } from '../src/camera.mjs';
import { CALIBRATION_PRESETS, HandCalibrator, buildCalibratedSettings } from '../src/calibration.mjs';
import { AirStringController, tabletScreenPoint } from '../src/gestures.mjs';
import { replayFrame, sampleHand } from '../src/replay.mjs';
import { StringInstrument } from '../src/strings.mjs';

test('camera adapter mirrors X once and repairs duplicate handedness labels', () => {
  const left = sampleHand('left', 0.3, 0.5);
  const right = sampleHand('right', 0.7, 0.5);
  const frame = cameraFrame(
    {
      landmarks: [left.landmarks, right.landmarks],
      handedness: [[{ categoryName: 'Left' }], [{ categoryName: 'Left' }]],
    },
    1280,
    720,
    100,
  );
  assert.deepEqual(frame.hands.map((h) => h.id), ['left', 'right']);
  assert.equal(frame.hands[0].landmarks[8].x, 1 - right.landmarks[8].x);
});

test('mobile detection handles iPadOS desktop UA and chooses 640x480 camera constraints', () => {
  const fakeIpad = {
    navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 5 },
    matchMedia: () => ({ matches: false }),
    innerWidth: 1024,
    innerHeight: 768,
  };
  assert.equal(isMobileDevice(fakeIpad), true);
  assert.equal(recommendedVideoConstraints(true).width.max, 640);
  assert.equal(recommendedVideoConstraints(false).width.ideal, 1280);
});

test('calibration wizard completes open -> pinch -> span and child preset loosens pinch threshold', () => {
  const cal = new HandCalibrator();
  let t = 0;
  for (let i = 0; i < 24; i += 1) {
    cal.update({ timestampMs: (t += 30), width: 1280, height: 720, hands: [sampleHand('right', 0.5, 0.5)] });
  }
  assert.equal(cal.step, 'pinch');
  for (let i = 0; i < 24; i += 1) {
    cal.update({ timestampMs: (t += 30), width: 1280, height: 720, hands: [sampleHand('right', 0.5, 0.5, { pinching: true })] });
  }
  assert.equal(cal.step, 'span');
  for (let i = 0; i < 20; i += 1) {
    cal.update({
      timestampMs: (t += 30),
      width: 1280,
      height: 720,
      hands: [sampleHand('left', 0.3, 0.5), sampleHand('right', 0.7, 0.5)],
    });
  }
  assert.equal(cal.step, 'done');
  assert.ok(cal.profile?.pinchEnter > 0.2);

  const childCfg = buildCalibratedSettings(CALIBRATION_PRESETS.child);
  assert.ok(childCfg.pinchEnter > buildCalibratedSettings(CALIBRATION_PRESETS.default).pinchEnter);
});

test('tablet reach maps middle camera zone to full screen corners cleanly', () => {
  assert.equal(tabletScreenPoint({ x: 0.18, y: 0.16 }).x, 0);
  assert.equal(tabletScreenPoint({ x: 0.18, y: 0.16 }).y, 0);
  assert.ok(tabletScreenPoint({ x: 0.82, y: 0.84 }).x > 0.99);
  assert.ok(tabletScreenPoint({ x: 0.82, y: 0.84 }).y > 0.99);
});

test('AirStringController debounces 1-frame pinch glitches and confirms real pinches', () => {
  const ctrl = new AirStringController();
  const f1 = ctrl.step({ width: 1280, height: 720, timestampMs: 0, hands: [sampleHand('right', 0.84, 0.54, { pinching: true })] });
  assert.equal(f1.pinches.length, 0, '1-frame pinch glitch should be ignored');
  const f2 = ctrl.step({ width: 1280, height: 720, timestampMs: 32, hands: [sampleHand('right', 0.84, 0.54, { pinching: true })] });
  assert.equal(f2.pinches.length, 1, '2-frame sustained pinch should confirm');
});

test('synthetic 6s replay performs slow pluck, suppresses wobble, fast pluck, bridge slide, dropout, and high pluck', () => {
  const ctrl = new AirStringController();
  const inst = new StringInstrument();
  const plucks = [];

  for (let ms = 0; ms <= 6000; ms += 32) {
    const frame = replayFrame(ms);
    const tracked = ctrl.step(frame);
    const activeIds = new Set();

    for (const tip of tracked.pluckTips) {
      activeIds.add(tip.id);
      if (tip.pinching && tip.pinchPoint) {
        if (!inst.draggingBridge && inst.isOverBridge(tip.pinchPoint, 16 / 9)) {
          inst.startBridgeDrag(tip.id, tip.pinchPoint);
        } else if (inst.dragOwner === tip.id) {
          inst.moveBridgeDrag(tip.id, tip.pinchPoint);
        }
      } else if (inst.dragOwner === tip.id) {
        inst.endBridgeDrag(tip.id, { snap: true });
      }

      const ev = inst.updatePointer(tip.id, { x: tip.x, y: tip.y }, ms, {
        locked: inst.dragOwner === tip.id,
      });
      if (ev) plucks.push(ev);
    }
    inst.prunePointers(activeIds);
  }

  assert.equal(plucks.length, 3, `Expected 3 clean plucks, got ${plucks.length}`);
  assert.equal(plucks[0].label, 'C3');
  assert.equal(plucks[1].label, 'C3');
  assert.ok(plucks[1].velocity > plucks[0].velocity, 'Second fast pluck should be louder than first slow pluck');
  assert.ok(plucks[2].freq > plucks[0].freq * 1.5, `Third pluck after shortening bridge should be much higher (${plucks[2].label} vs ${plucks[0].label})`);
});

test('AirStringController emits independent middle finger tip only when spread apart', () => {
  const ctrl = new AirStringController();
  const handSpread = sampleHand('right', 0.5, 0.4);
  // Spread middle finger clearly right & raised above knuckle
  handSpread.landmarks[12] = { x: 0.58, y: 0.36, z: 0 };
  handSpread.landmarks[10] = { x: 0.56, y: 0.46, z: 0 };

  const outSpread = ctrl.step({ width: 1280, height: 720, timestampMs: 100, hands: [handSpread] });
  assert.equal(outSpread.pluckTips.length, 2);
  assert.deepEqual(outSpread.pluckTips.map((t) => t.finger), ['index', 'middle']);

  const handClose = sampleHand('right', 0.5, 0.4);
  handClose.landmarks[12] = { x: 0.51, y: 0.40, z: 0 };
  handClose.landmarks[10] = { x: 0.51, y: 0.46, z: 0 };

  const outClose = ctrl.step({ width: 1280, height: 720, timestampMs: 140, hands: [handClose] });
  assert.equal(outClose.pluckTips.length, 1);
  assert.equal(outClose.pluckTips[0].finger, 'index');
});
