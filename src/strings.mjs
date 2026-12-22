import { settings as defaultSettings } from '../config.mjs';
import { DEFAULT_ADD_SEQUENCE, detectChord, getBaseString, getStringType, resolvePitch } from './music.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Single adjustable vibrating string state machine.
 * Pure JS (no DOM/Audio dependencies) so it can be unit tested thoroughly in Node.
 */
export class StringInstrument {
  constructor(config = defaultSettings, { id = 's1', y = null, baseId = null, stringType = 'acoustic' } = {}) {
    this.config = config;
    this.id = id;
    this.overrideY = y;
    this.stringType = getStringType(stringType);
    this.initialBaseId = baseId ?? config.defaultBaseId ?? 'C3';
    this.reset();
  }

  reset() {
    this.base = getBaseString(this.initialBaseId);
    this.lengthRatio = this.config.defaultLengthRatio ?? 1.0;
    this.pointers = new Map();
    this.dragOwner = null;
    this.draggingBridge = false;
    this.vibration = {
      energy: 0,
      phase: 0,
      pickPos: 0.5,
      direction: 1,
      freq: this.getPitch().freq,
      hue: this.getPitch().hue,
      velocity: 0,
      lastPluckAt: -Infinity,
      pluckedLabel: this.getPitch().label,
    };
    this.ripples = [];
    this.pluckCount = 0;
  }

  setY(nextY) {
    this.overrideY = nextY;
  }

  setStringType(typeId) {
    this.stringType = getStringType(typeId);
    return this.stringType;
  }

  getGeometry() {
    const { stringLeftX, stringRightMaxX, stringY } = this.config;
    const y = this.overrideY ?? stringY;
    const maxSpan = stringRightMaxX - stringLeftX;
    const bridgeX = stringLeftX + maxSpan * this.lengthRatio;
    return {
      nutX: stringLeftX,
      maxX: stringRightMaxX,
      bridgeX,
      y,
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

  isOverBridge(point, aspect = 16 / 9, radiusScale = 1.0) {
    const { bridgeX, y } = this.getGeometry();
    const dx = Math.abs(point.x - bridgeX) * aspect;
    const dy = Math.abs(point.y - y);
    return dx <= this.config.bridgeGrabRadiusX * aspect * radiusScale &&
      dy <= this.config.bridgeGrabRadiusY * radiusScale;
  }

  startBridgeDrag(pointerId, point) {
    this.dragOwner = pointerId;
    this.draggingBridge = true;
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
      stringType: this.stringType.id,
    });
    if (this.ripples.length > 10) this.ripples.shift();

    return {
      ...pitch,
      stringId: this.id,
      stringType: this.stringType.id,
      stringTypeLabel: this.stringType.label,
      velocity: v,
      pickPos: pos,
      direction: direction >= 0 ? 1 : -1,
      x,
      y: geo.y,
      timestampMs,
    };
  }

  updatePointer(pointerId, point, timestampMs, { locked = false, rearmDistance = null } = {}) {
    const prev = this.pointers.get(pointerId);
    const geo = this.getGeometry();
    const effectiveRearm = rearmDistance ?? this.config.rearmDistance;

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
      const armed = Math.abs(point.y - geo.y) >= effectiveRearm * 0.55;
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
    if (!pluckEvent && !armed && Math.abs(currOffset) >= effectiveRearm) {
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

  dropPointer(pointerId) {
    if (this.dragOwner === pointerId) {
      this.endBridgeDrag(pointerId, { snap: true });
    }
    this.pointers.delete(pointerId);
  }

  prunePointers(activeIds, nowMs = null) {
    const graceMs = nowMs === null ? 0 : (this.config.pointerGraceMs ?? 95);
    for (const [id, entry] of [...this.pointers.entries()]) {
      if (activeIds.has(id)) continue;
      // Always release bridge drags immediately on dropout, but briefly retain crossing history
      // so a 1–2 frame motion-blur drop during a fast swipe still connects and triggers the pluck.
      if (this.dragOwner === id) {
        this.endBridgeDrag(id, { snap: true });
      }
      if (graceMs <= 0 || nowMs - entry.timestampMs > graceMs) {
        this.pointers.delete(id);
      }
    }
  }

  stepAnimation(dt) {
    const safeDt = clamp(dt, 0, 0.05);
    const decayRate = this.config.waveDecayRate * (
      this.stringType.id === 'harp' ? 0.62
        : this.stringType.id === 'electric' ? 0.72
          : this.stringType.id === 'nylon' ? 1.15
            : 1.0
    );

    if (this.vibration.energy > 0.002) {
      this.vibration.energy *= Math.exp(-decayRate * safeDt);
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

/**
 * Multi-string instrument rack (1 to 9 independently tunable strings, each
 * with its own chosen string type: acoustic, nylon, electric, bass, harp),
 * smooth slot-swap reordering (zero overlap!), and multi-finger guard.
 */
export class MultiStringRack {
  constructor(config = defaultSettings, { maxStrings = config.maxStrings ?? 9 } = {}) {
    this.config = config;
    this.maxStrings = maxStrings;
    this.nextSeq = 1;
    this.strings = [];
    this.selectedId = null;
    this.defaultType = 'acoustic';
    this.verticalOffset = 0;
    this.compactHeight = false;
    this.draggedId = null;
    this.recentPlucks = [];
    this.lastStringPluckMeta = new Map();
    this.reset();
  }

  setConfig(nextConfig) {
    this.config = nextConfig;
    for (const s of this.strings) s.config = nextConfig;
  }

  reset() {
    this.nextSeq = 1;
    this.strings = [];
    this.recentPlucks = [];
    this.lastStringPluckMeta.clear();
    this.defaultType = 'acoustic';
    this.verticalOffset = 0;
    this.draggedId = null;
    const first = new StringInstrument(this.config, {
      id: `s${this.nextSeq++}`,
      baseId: this.config.defaultBaseId ?? 'C3',
      stringType: 'acoustic',
    });
    this.strings.push(first);
    this.selectedId = first.id;
    this.layoutStrings({ compactHeight: this.compactHeight, immediate: true });
  }

  getStringYBounds() {
    if (this.compactHeight) {
      return { min: 0.25, max: 0.70 };
    }
    return { min: 0.23, max: 0.79 };
  }

  getVerticalBounds() {
    const n = this.strings.length;
    const maxOff = this.config.maxBoardOffsetY ?? 0.13;
    if (this.compactHeight) {
      return { min: -0.055, max: 0.055 };
    }
    const slack = n >= 8 ? 0.085 : n >= 6 ? 0.105 : maxOff;
    return { min: -slack, max: slack };
  }

  setVerticalOffset(nextOffset) {
    const { min, max } = this.getVerticalBounds();
    this.verticalOffset = clamp(nextOffset, min, max);
    this.layoutStrings({ compactHeight: this.compactHeight, immediate: true });
    return this.verticalOffset;
  }

  nudgeVerticalOffset(delta) {
    return this.setVerticalOffset(this.verticalOffset + delta);
  }

  getNominalSpan() {
    const n = this.strings.length;
    if (n <= 1) {
      const base = this.compactHeight ? 0.49 : this.config.stringY;
      return { topY: base, bottomY: base };
    }
    if (this.compactHeight) {
      return {
        topY: n <= 3 ? 0.35 : n <= 6 ? 0.31 : 0.29,
        bottomY: n <= 3 ? 0.60 : n <= 6 ? 0.65 : 0.68,
      };
    }
    return {
      topY: n === 2 ? 0.45 : n === 3 ? 0.41 : n === 4 ? 0.38 : n === 5 ? 0.36 : n === 6 ? 0.34 : n <= 8 ? 0.32 : 0.305,
      bottomY: n === 2 ? 0.62 : n === 3 ? 0.66 : n === 4 ? 0.70 : n === 5 ? 0.72 : n === 6 ? 0.74 : n <= 8 ? 0.755 : 0.768,
    };
  }

  /** Exact evenly spaced Y coordinate for slot `index` (0 .. n-1). */
  getSlotY(index) {
    const n = this.strings.length;
    const bounds = this.getVerticalBounds();
    const offset = clamp(this.verticalOffset, bounds.min, bounds.max);
    const yBounds = this.getStringYBounds();
    const { topY, bottomY } = this.getNominalSpan();
    if (n <= 1) return clamp(topY + offset, yBounds.min, yBounds.max);
    const step = (bottomY - topY) / (n - 1);
    return clamp(topY + index * step + offset, yBounds.min, yBounds.max);
  }

  /** Snap all strings to their evenly spaced slots (or let stepAnimation glide them when immediate=false). */
  layoutStrings({ compactHeight = false, immediate = true } = {}) {
    this.compactHeight = Boolean(compactHeight);
    const bounds = this.getVerticalBounds();
    this.verticalOffset = clamp(this.verticalOffset, bounds.min, bounds.max);
    if (!immediate) return;
    for (let i = 0; i < this.strings.length; i += 1) {
      if (this.strings[i].id === this.draggedId) continue;
      this.strings[i].setY(this.getSlotY(i));
    }
  }

  /** Fixed nominal lane spacing strictly from string count (never mutates during vertical drag). */
  getLaneSpacing() {
    const n = this.strings.length;
    if (n <= 1) return 0.25;
    const { topY, bottomY } = this.getNominalSpan();
    return (bottomY - topY) / (n - 1);
  }

  /**
   * Smoothly drag an individual string vertically and automatically swap slots
   * with neighbors whenever dragged past a slot midpoint — zero overlap ever!
   */
  dragStringToY(id, rawY) {
    const idx = this.strings.findIndex((s) => s.id === id);
    if (idx === -1) return { swapped: false, index: -1 };
    const inst = this.strings[idx];
    this.selectedId = id;

    // With only 1 string, dragging moves the string freely up/down via verticalOffset.
    if (this.strings.length === 1) {
      this.draggedId = id;
      const base = this.compactHeight ? 0.49 : this.config.stringY;
      const bounds = this.getVerticalBounds();
      this.verticalOffset = clamp(rawY - base, bounds.min, bounds.max);
      const y = this.getSlotY(0);
      inst.setY(y);
      return { swapped: false, index: 0, y };
    }

    const minSlotY = this.getSlotY(0);
    const maxSlotY = this.getSlotY(this.strings.length - 1);
    const clampedY = clamp(rawY, Math.max(this.getStringYBounds().min, minSlotY - 0.015), Math.min(this.getStringYBounds().max, maxSlotY + 0.015));

    this.draggedId = id;
    inst.setY(clampedY);

    // Find target slot by nearest evenly-spaced slot center and swap cleanly.
    let targetIdx = idx;
    let bestDist = Math.abs(clampedY - this.getSlotY(idx));
    for (let i = 0; i < this.strings.length; i += 1) {
      const d = Math.abs(clampedY - this.getSlotY(i));
      if (d < bestDist) {
        bestDist = d;
        targetIdx = i;
      }
    }

    let swapped = false;
    if (targetIdx !== idx) {
      const [moved] = this.strings.splice(idx, 1);
      this.strings.splice(targetIdx, 0, moved);
      swapped = true;
    }

    return { swapped, index: targetIdx, y: clampedY };
  }

  /** Alias kept simple for direct placement calls — maps cleanly into slot swapping. */
  setStringY(id, nextY) {
    const res = this.dragStringToY(id, nextY);
    this.releaseStringDrag(id, { immediate: true });
    return this.strings[res.index]?.getGeometry().y ?? null;
  }

  /** Release a held string so it smoothly slides into its exact evenly spaced slot. */
  releaseStringDrag(id = null, { immediate = false } = {}) {
    if (id === null || this.draggedId === id) {
      this.draggedId = null;
    }
    if (immediate) {
      for (let i = 0; i < this.strings.length; i += 1) {
        this.strings[i].setY(this.getSlotY(i));
      }
    }
  }

  getSelected() {
    return this.strings.find((s) => s.id === this.selectedId) ?? this.strings[0];
  }

  selectString(id) {
    if (this.strings.some((s) => s.id === id)) {
      this.selectedId = id;
    }
    return this.getSelected();
  }

  /** Move a specific string row up (-1) or down (+1). */
  moveString(id, direction) {
    const idx = this.strings.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.strings.length === 1) {
      const prev = this.verticalOffset;
      this.nudgeVerticalOffset(direction < 0 ? -0.04 : 0.04);
      return this.verticalOffset !== prev;
    }
    const targetIdx = idx + (direction < 0 ? -1 : 1);
    if (targetIdx < 0 || targetIdx >= this.strings.length) return false;
    const temp = this.strings[idx];
    this.strings[idx] = this.strings[targetIdx];
    this.strings[targetIdx] = temp;
    this.selectedId = id;
    this.layoutStrings({ compactHeight: this.compactHeight, immediate: false });
    return true;
  }

  /**
   * Generous left-side pinch/drag target for moving an individual string up or down.
   */
  findLeftHandleHit(point) {
    const nutX = this.config.stringLeftX;
    if (point.x > nutX + 0.045) return null;
    const maxDy = this.strings.length >= 7 ? 0.036 : this.strings.length >= 4 ? 0.048 : 0.068;
    let best = null;
    let bestDy = maxDy;
    for (const s of this.strings) {
      const dy = Math.abs(point.y - s.getGeometry().y);
      if (dy < bestDy) {
        bestDy = dy;
        best = s;
      }
    }
    return best;
  }

  addString({ stringType = this.defaultType, baseId = null } = {}) {
    if (this.strings.length >= this.maxStrings) return null;
    const typeObj = getStringType(stringType);
    const usedBases = new Set(this.strings.map((s) => s.base.id));
    let chosenBase = baseId;
    if (!chosenBase) {
      if (typeObj.id === 'bass' && !usedBases.has('G2')) {
        chosenBase = 'G2';
      } else {
        chosenBase = DEFAULT_ADD_SEQUENCE.find((id) => !usedBases.has(id))
          ?? DEFAULT_ADD_SEQUENCE[this.strings.length % DEFAULT_ADD_SEQUENCE.length];
      }
    }
    const inst = new StringInstrument(this.config, {
      id: `s${this.nextSeq++}`,
      baseId: chosenBase,
      stringType: typeObj.id,
    });
    this.strings.push(inst);
    this.selectedId = inst.id;
    this.layoutStrings({ compactHeight: this.compactHeight, immediate: true });
    return inst;
  }

  removeString(id = null) {
    if (this.strings.length <= 1) return false;
    const targetId = id ?? this.selectedId ?? this.strings[this.strings.length - 1].id;
    const idx = this.strings.findIndex((s) => s.id === targetId);
    if (idx === -1) return false;
    this.strings.splice(idx, 1);
    if (this.draggedId === targetId) this.draggedId = null;
    if (this.selectedId === targetId) {
      this.selectedId = this.strings[Math.max(0, idx - 1)].id;
    }
    this.layoutStrings({ compactHeight: this.compactHeight, immediate: true });
    return true;
  }

  setStringType(typeId, { applyAll = false } = {}) {
    const typeObj = getStringType(typeId);
    this.defaultType = typeObj.id;
    if (applyAll) {
      for (const s of this.strings) s.setStringType(typeObj.id);
    } else {
      this.getSelected().setStringType(typeObj.id);
    }
    return typeObj;
  }

  findBridgeHit(point, aspect = 16 / 9) {
    const n = this.strings.length;
    const radiusScale = n >= 7 ? 0.44 : n >= 5 ? 0.56 : n >= 4 ? 0.62 : n >= 2 ? 0.8 : 1.0;
    let best = null;
    let bestDist = Infinity;
    for (const s of this.strings) {
      if (!s.isOverBridge(point, aspect, radiusScale)) continue;
      const g = s.getGeometry();
      const d = Math.hypot((point.x - g.bridgeX) * aspect, point.y - g.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  findActiveDragOwner(pointerId) {
    return this.strings.find((s) => s.dragOwner === pointerId) ?? null;
  }

  isDraggingAnyBridge() {
    return this.strings.some((s) => s.draggingBridge);
  }

  updatePointer(pointerId, point, timestampMs, { locked = false, handKey = null } = {}) {
    const rearm = Math.min(this.config.rearmDistance, this.getLaneSpacing() * 0.42);
    const pairMs = this.config.sameStringPairGuardMs ?? 32;
    const pairX = this.config.sameStringPairGuardX ?? 0.048;
    const events = [];
    for (const s of this.strings) {
      const ev = s.updatePointer(pointerId, point, timestampMs, { locked, rearmDistance: rearm });
      if (ev) {
        const prevMeta = this.lastStringPluckMeta.get(s.id);
        const isSameSpotPair = Boolean(
          handKey &&
          prevMeta &&
          prevMeta.handKey === handKey &&
          prevMeta.pointerId !== pointerId &&
          timestampMs - prevMeta.timestampMs < pairMs &&
          Math.abs(ev.x - prevMeta.x) < pairX,
        );
        if (isSameSpotPair) continue;
        this.lastStringPluckMeta.set(s.id, { timestampMs, x: ev.x, handKey, pointerId });
        this.recordPluckForChord(ev);
        events.push(ev);
      }
    }
    return events;
  }

  recordPluckForChord(ev) {
    const now = ev.timestampMs ?? performance.now();
    this.recentPlucks.push({ midi: ev.midi, timestampMs: now });
    this.recentPlucks = this.recentPlucks.filter((p) => now - p.timestampMs <= 750);
  }

  getRecentChord(nowMs = performance.now()) {
    const fresh = this.recentPlucks.filter((p) => nowMs - p.timestampMs <= 750);
    return detectChord(fresh.map((p) => p.midi));
  }

  dropPointer(pointerId) {
    for (const s of this.strings) s.dropPointer(pointerId);
  }

  prunePointers(activeIds, nowMs = null) {
    for (const s of this.strings) s.prunePointers(activeIds, nowMs);
  }

  /** Smoothly glide non-dragged strings into their evenly spaced slots + decay string waves. */
  stepAnimation(dt) {
    const safeDt = clamp(dt, 0, 0.05);
    const blend = 1 - Math.exp(-18 * safeDt);
    let active = false;

    for (let i = 0; i < this.strings.length; i += 1) {
      const s = this.strings[i];
      if (s.id !== this.draggedId) {
        const targetY = this.getSlotY(i);
        const currY = s.getGeometry().y;
        const diff = targetY - currY;
        if (Math.abs(diff) > 0.0005) {
          s.setY(currY + diff * blend);
          active = true;
        } else if (currY !== targetY) {
          s.setY(targetY);
        }
      } else {
        active = true;
      }
      if (s.stepAnimation(dt)) active = true;
    }
    return active;
  }

  isAnimating() {
    if (this.draggedId) return true;
    for (let i = 0; i < this.strings.length; i += 1) {
      if (Math.abs(this.strings[i].getGeometry().y - this.getSlotY(i)) > 0.0005) return true;
    }
    return this.strings.some((s) => s.isAnimating());
  }

  getTotalPluckCount() {
    return this.strings.reduce((sum, s) => sum + s.pluckCount, 0);
  }
}
