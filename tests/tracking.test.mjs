import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OneEuroFilter,
  frameClock,
  freshTrackingResult,
  inlinePacer,
  predictPoint,
  tabletCanvasDpr,
  trackingWork,
} from '../src/tracking.mjs';

test('OneEuroFilter calms micro-jitter while keeping fast sweeps responsive', () => {
  const f = new OneEuroFilter({ calm: 1.5, quick: 7.0 });
  assert.equal(f.next(0.5, 1 / 60), 0.5);

  // Tiny jitter barely moves the smoothed point
  const calmOut = f.next(0.506, 1 / 60);
  assert.ok(Math.abs(calmOut - 0.5) < 0.002);

  // Fast sweep opens cutoff immediately so it closely tracks the real tip
  const fastOut = f.next(0.85, 1 / 60);
  assert.ok(fastOut > 0.72, `expected responsive tracking, got ${fastOut}`);
  assert.ok(f.v > 2);
});

test('frameClock and freshTrackingResult reject stale frames older than 180ms', () => {
  const clock = frameClock();
  clock.saw(1000);
  assert.equal(clock.time(5000, 1004), 1000);
  assert.equal(clock.calibrated, true);
  assert.equal(freshTrackingResult(1000, 1100), true);
  assert.equal(freshTrackingResult(1000, 1250), false);
});

test('trackingWork allows only one in-flight capture/inference and never queues stale frames', async () => {
  let failed = false;
  const work = trackingWork(() => 100, () => { failed = true; });
  let closed = false;
  const ok1 = await work.capture(async () => ({ close: () => { closed = true; } }), () => {});
  assert.equal(ok1, true);
  const ok2 = await work.capture(async () => ({ close: () => {} }), () => {});
  assert.equal(ok2, false);
  assert.equal(work.state.skipped, 1);
  work.reply();
  const ok3 = await work.capture(async () => ({ close: () => {} }), () => {});
  assert.equal(ok3, true);
  assert.equal(closed, false);
  assert.equal(failed, false);
  work.close();
});

test('inlinePacer throttles fallback inference to half-duty and max 15Hz', () => {
  const p = inlinePacer();
  assert.equal(p.due(0), true);
  p.finish(0, 600); // cold shader compile
  assert.equal(p.due(700), false);
  assert.equal(p.due(801), true);
  p.finish(900, 10);
  assert.equal(p.due(950), false);
  assert.equal(p.due(967), true);
});

test('predictPoint leaves still hands alone and predicts fast motion safely clamped', () => {
  const still = predictPoint({ x: 0.5, y: 0.5 }, 0.1, 0.1, 0.12);
  assert.deepEqual(still, { x: 0.5, y: 0.5 });

  const fast = predictPoint({ x: 0.5, y: 0.5 }, 0, 2.0, 0.12);
  assert.ok(fast.y > 0.7 && fast.y <= 1.0);
});

test('tabletCanvasDpr caps tablet fill budget at <= 921,600px and dpr <= 1.0', () => {
  assert.equal(tabletCanvasDpr(1024, 768, 2, true), 1.0);
  assert.ok(tabletCanvasDpr(1280, 900, 2, true) <= 1.0);
  assert.ok(tabletCanvasDpr(1440, 900, 2, false) <= 2.0);
});
