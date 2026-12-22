import test from 'node:test';
import assert from 'node:assert/strict';
import { StringInstrument } from '../src/strings.mjs';

test('one clean crossing triggers exactly one pluck and requires clearing before re-arm', () => {
  const inst = new StringInstrument();
  const y = inst.getGeometry().y;

  // Approach from above and cross downward
  assert.equal(inst.updatePointer('h1', { x: 0.45, y: y - 0.12 }, 0), null);
  const first = inst.updatePointer('h1', { x: 0.45, y: y + 0.02 }, 60);
  assert.ok(first, 'expected initial crossing to trigger a pluck');
  assert.equal(first.label, 'C3');
  assert.equal(inst.pluckCount, 1);

  // Wobble back across string inside re-arm distance — must NOT re-trigger
  assert.equal(inst.updatePointer('h1', { x: 0.45, y: y - 0.02 }, 120), null);
  assert.equal(inst.updatePointer('h1', { x: 0.45, y: y + 0.02 }, 180), null);
  assert.equal(inst.pluckCount, 1);

  // Clear upward beyond re-arm distance, then pluck again
  assert.equal(inst.updatePointer('h1', { x: 0.45, y: y - 0.12 }, 260), null);
  const second = inst.updatePointer('h1', { x: 0.45, y: y + 0.05 }, 320);
  assert.ok(second, 'expected second crossing after clearance to trigger');
  assert.equal(inst.pluckCount, 2);
});

test('faster crossing increases velocity without changing note pitch', () => {
  const slowInst = new StringInstrument();
  const fastInst = new StringInstrument();
  const y = slowInst.getGeometry().y;

  slowInst.updatePointer('p', { x: 0.5, y: y - 0.10 }, 0);
  const slowPluck = slowInst.updatePointer('p', { x: 0.5, y: y + 0.02 }, 110);

  fastInst.updatePointer('p', { x: 0.5, y: y - 0.10 }, 0);
  const fastPluck = fastInst.updatePointer('p', { x: 0.5, y: y + 0.08 }, 80);

  assert.ok(slowPluck && fastPluck);
  assert.ok(fastPluck.velocity > slowPluck.velocity);
  assert.equal(fastPluck.label, slowPluck.label);
  assert.equal(fastPluck.freq, slowPluck.freq);
});

test('crossing outside active vibrating segment or while locked does not pluck', () => {
  const inst = new StringInstrument();
  const geo = inst.getGeometry();
  inst.setLengthRatio(0.5); // shorten string to left half

  // Cross right over the muted/dead tail
  assert.equal(inst.updatePointer('p1', { x: geo.nutX + geo.maxSpan * 0.85, y: geo.y - 0.10 }, 0), null);
  assert.equal(inst.updatePointer('p1', { x: geo.nutX + geo.maxSpan * 0.85, y: geo.y + 0.06 }, 50), null);

  // Cross active segment while UI dwell lock is active
  assert.equal(inst.updatePointer('p2', { x: geo.nutX + 0.08, y: geo.y - 0.10 }, 0, { locked: true }), null);
  assert.equal(inst.updatePointer('p2', { x: geo.nutX + 0.08, y: geo.y + 0.06 }, 50, { locked: true }), null);

  assert.equal(inst.pluckCount, 0);
});

test('dragging the bridge updates length, locks out self-pluck, and snaps pitch on release', () => {
  const inst = new StringInstrument();
  const geo = inst.getGeometry();

  assert.equal(inst.isOverBridge({ x: geo.bridgeX, y: geo.y }), true);
  inst.startBridgeDrag('hand-right', { x: geo.bridgeX, y: geo.y });

  const targetX = geo.nutX + geo.maxSpan * 0.51;
  inst.moveBridgeDrag('hand-right', { x: targetX, y: geo.y + 0.03 });
  assert.equal(inst.updatePointer('hand-right', { x: targetX, y: geo.y - 0.08 }, 40), null);

  const snapped = inst.endBridgeDrag('hand-right', { snap: true });
  assert.equal(snapped.label, 'C4');
  assert.ok(Math.abs(inst.lengthRatio - 0.5) < 0.005);
  assert.equal(inst.draggingBridge, false);
  assert.equal(inst.pluckCount, 0);
});

test('vibration energy and ripples decay cleanly to rest', () => {
  const inst = new StringInstrument();
  inst.triggerPluck({ velocity: 0.9, timestampMs: 0 });
  assert.equal(inst.isAnimating(), true);

  for (let i = 0; i < 90; i += 1) {
    inst.stepAnimation(0.03);
  }
  assert.equal(inst.isAnimating(), false);
  assert.equal(inst.vibration.energy, 0);
  assert.equal(inst.ripples.length, 0);
});

test('MultiStringRack adds up to 9 mixed-type strings, removes down to 1, and strums cleanly', async () => {
  const { MultiStringRack } = await import('../src/strings.mjs');
  const rack = new MultiStringRack();
  assert.equal(rack.strings.length, 1);

  rack.addString({ stringType: 'nylon' });
  rack.addString({ stringType: 'electric' });
  rack.addString({ stringType: 'harp' });
  assert.equal(rack.strings.length, 4);
  assert.deepEqual(rack.strings.map((s) => s.stringType.id), ['acoustic', 'nylon', 'electric', 'harp']);

  // Single continuous downward sweep across all 4 strings triggers 4 distinct plucks.
  let t = 0;
  const plucks = [];
  for (let y = 0.28; y <= 0.82; y += 0.03) {
    plucks.push(...rack.updatePointer('strum', { x: 0.45, y }, (t += 30)));
  }
  assert.equal(plucks.length, 4, `Expected 4 strummed plucks, got ${plucks.length}`);
  assert.equal(rack.getRecentChord(t)?.label, 'C maj7');

  // Can expand up to 9 strings, and not beyond 9.
  for (let i = 0; i < 5; i += 1) {
    assert.ok(rack.addString({ stringType: i % 2 === 0 ? 'bass' : 'acoustic' }));
  }
  assert.equal(rack.strings.length, 9);
  assert.equal(rack.addString({ stringType: 'harp' }), null);

  // Removing works down to 1 string minimum
  while (rack.removeString()) { /* remove all extras */ }
  assert.equal(rack.strings.length, 1);
  assert.equal(rack.removeString(), false);
});

test('MultiStringRack moves frets up and down within safe vertical bounds', async () => {
  const { MultiStringRack } = await import('../src/strings.mjs');
  const rack = new MultiStringRack();

  // Single string moves vertically when using per-string moveString
  const singleY = rack.strings[0].getGeometry().y;
  assert.equal(rack.moveString(rack.strings[0].id, -1), true);
  assert.ok(rack.strings[0].getGeometry().y < singleY);

  for (let i = 0; i < 8; i += 1) rack.addString();
  const baseFirstY = rack.strings[0].getGeometry().y;

  rack.nudgeVerticalOffset(-0.04);
  assert.ok(rack.strings[0].getGeometry().y < baseFirstY);

  rack.setVerticalOffset(-1.0);
  const clampedMin = rack.verticalOffset;
  assert.ok(clampedMin > -0.15 && rack.strings[0].getGeometry().y >= 0.22);

  rack.setVerticalOffset(1.0);
  const clampedMax = rack.verticalOffset;
  assert.ok(clampedMax < 0.15 && rack.strings[8].getGeometry().y <= 0.86);

  // Per-string move swaps adjacent rows cleanly with 2+ strings
  const secondId = rack.strings[1].id;
  assert.equal(rack.moveString(secondId, -1), true);
  assert.equal(rack.strings[0].id, secondId);
  assert.equal(rack.moveString(secondId, -1), false);
});

test('two independent fingers pluck different strings simultaneously at different velocities', async () => {
  const { MultiStringRack } = await import('../src/strings.mjs');
  const rack = new MultiStringRack();
  rack.addString({ stringType: 'electric' });
  rack.addString({ stringType: 'harp' });
  const y0 = rack.strings[0].getGeometry().y;
  const y2 = rack.strings[2].getGeometry().y;

  // Prime both hands independently over separate strings
  rack.updatePointer('hand-left', { x: 0.30, y: y0 - 0.06 }, 0, { handKey: 'left' });
  rack.updatePointer('hand-right', { x: 0.65, y: y2 - 0.06 }, 0, { handKey: 'right' });

  // Left plucks gently on String 1; Right plucks hard on String 3 at the exact same moment!
  const leftEv = rack.updatePointer('hand-left', { x: 0.30, y: y0 + 0.02 }, 75, { handKey: 'left' });
  const rightEv = rack.updatePointer('hand-right', { x: 0.65, y: y2 + 0.08 }, 75, { handKey: 'right' });

  assert.equal(leftEv.length, 1);
  assert.equal(rightEv.length, 1);
  assert.notEqual(leftEv[0].stringId, rightEv[0].stringId);
  assert.ok(rightEv[0].velocity > leftEv[0].velocity);

  // Two close fingers on the SAME hand at the exact same spot should not double-trigger
  const y1 = rack.strings[1].getGeometry().y;
  rack.updatePointer('hand-r-idx', { x: 0.50, y: y1 - 0.06 }, 200, { handKey: 'right' });
  rack.updatePointer('hand-r-mid', { x: 0.51, y: y1 - 0.06 }, 200, { handKey: 'right' });
  const idxHit = rack.updatePointer('hand-r-idx', { x: 0.50, y: y1 + 0.04 }, 250, { handKey: 'right' });
  const midDup = rack.updatePointer('hand-r-mid', { x: 0.51, y: y1 + 0.04 }, 260, { handKey: 'right' });
  assert.equal(idxHit.length, 1);
  assert.equal(midDup.length, 0);
});

test('MultiStringRack lets users change string type independently without mutating other strings', async () => {
  const { MultiStringRack } = await import('../src/strings.mjs');
  const rack = new MultiStringRack();
  const s1 = rack.strings[0];
  const s2 = rack.addString({ stringType: 'acoustic' });
  rack.selectString(s2.id);
  rack.setStringType('electric');

  assert.equal(s1.stringType.id, 'acoustic');
  assert.equal(s2.stringType.id, 'electric');
  assert.equal(rack.defaultType, 'electric');
});

test('MultiStringRack smoothly swaps string slots on drag and snaps evenly with zero overlap', async () => {
  const { MultiStringRack } = await import('../src/strings.mjs');
  const rack = new MultiStringRack();
  const s1 = rack.strings[0];
  const s2 = rack.addString({ stringType: 'electric' });
  const s3 = rack.addString({ stringType: 'harp' });

  // Pinch hit anywhere on left side of String 2 grabs String 2
  const hit = rack.findLeftHandleHit({ x: 0.14, y: s2.getGeometry().y + 0.01 });
  assert.equal(hit?.id, s2.id);
  assert.equal(rack.findLeftHandleHit({ x: 0.50, y: s2.getGeometry().y }), null);

  // Drag String 3 up past String 1 — should swap cleanly into slot 0!
  const swapRes = rack.dragStringToY(s3.id, rack.getSlotY(0) - 0.01);
  assert.equal(swapRes.swapped, true);
  assert.equal(rack.strings[0].id, s3.id);
  assert.equal(rack.strings[1].id, s1.id);
  assert.equal(rack.strings[2].id, s2.id);

  // Release and step animation — all 3 strings settle cleanly onto exact evenly spaced slots (zero overlap!)
  rack.releaseStringDrag(s3.id);
  for (let i = 0; i < 40; i += 1) rack.stepAnimation(0.03);

  for (let i = 0; i < rack.strings.length; i += 1) {
    assert.ok(Math.abs(rack.strings[i].getGeometry().y - rack.getSlotY(i)) < 0.001, `Slot ${i} did not settle`);
  }
  assert.ok(rack.strings[0].getGeometry().y < rack.strings[1].getGeometry().y);
  assert.ok(rack.strings[1].getGeometry().y < rack.strings[2].getGeometry().y);

  // Lane spacing stays strictly fixed from string count regardless of drag
  const spacingBefore = rack.getLaneSpacing();
  rack.dragStringToY(s2.id, 0.25);
  assert.equal(rack.getLaneSpacing(), spacingBefore);
  rack.releaseStringDrag(s2.id, { immediate: true });
});

test('fast wide swipe, brief motion-blur dropout, and rapid back-and-forth strumming all trigger cleanly', () => {
  const inst = new StringInstrument();
  const y = inst.getGeometry().y;

  // 1. Fast single-frame crossing spanning 0.46 screen height in 33ms (would have dropped at maxStepDist=0.28!)
  inst.updatePointer('fast', { x: 0.45, y: y - 0.24 }, 0);
  const fastHit = inst.updatePointer('fast', { x: 0.45, y: y + 0.22 }, 33);
  assert.ok(fastHit, 'expected fast full-height swipe to trigger a pluck');
  assert.ok(fastHit.velocity > 0.8);

  // 2. Brief 1-2 frame motion-blur dropout mid-swipe still bridges and triggers cleanly
  const instBlur = new StringInstrument();
  instBlur.updatePointer('hand-right', { x: 0.48, y: y - 0.14 }, 100);
  instBlur.prunePointers(new Set(), 133); // dropped for 1 frame (33ms < 95ms grace)
  const bridged = instBlur.updatePointer('hand-right', { x: 0.48, y: y + 0.14 }, 166);
  assert.ok(bridged, 'expected 1-frame motion-blur drop to bridge and trigger pluck');

  // Long dropout (> 95ms) expires cleanly — no phantom pluck on return
  const instLong = new StringInstrument();
  instLong.updatePointer('hand-right', { x: 0.48, y: y - 0.14 }, 100);
  instLong.prunePointers(new Set(), 250);
  assert.equal(instLong.updatePointer('hand-right', { x: 0.48, y: y + 0.14 }, 280), null);

  // 3. Rapid down/up alternating strum 50ms apart triggers both notes cleanly
  const instAlt = new StringInstrument();
  instAlt.updatePointer('alt', { x: 0.42, y: y - 0.12 }, 0);
  assert.ok(instAlt.updatePointer('alt', { x: 0.42, y: y + 0.12 }, 30));
  assert.equal(instAlt.updatePointer('alt', { x: 0.42, y: y + 0.15 }, 50), null); // re-arms below string
  assert.ok(instAlt.updatePointer('alt', { x: 0.42, y: y - 0.12 }, 82)); // 52ms later >= 45ms cooldown
  assert.equal(instAlt.pluckCount, 2);
});
