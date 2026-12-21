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

test('MultiStringRack adds up to 6 mixed-type strings, removes down to 1, and strums cleanly', async () => {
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

  // Cannot exceed 6 strings
  rack.addString({ stringType: 'bass' });
  rack.addString({ stringType: 'acoustic' });
  assert.equal(rack.addString({ stringType: 'harp' }), null);
  assert.equal(rack.strings.length, 6);

  // Removing works down to 1 string minimum
  while (rack.removeString()) { /* remove all extras */ }
  assert.equal(rack.strings.length, 1);
  assert.equal(rack.removeString(), false);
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
