import { settings as defaultSettings } from '../config.mjs';
import { stringAudio } from './audio.mjs';
import {
  CALIBRATION_PRESETS,
  HandCalibrator,
  buildCalibratedSettings,
  loadSavedCalibration,
  saveCalibration,
} from './calibration.mjs';
import { cameraFrame, isMobileDevice, loadHandLandmarker, recommendedVideoConstraints } from './camera.mjs';
import { AirStringController } from './gestures.mjs';
import { BASE_STRINGS, STRING_TYPES, getStringType } from './music.mjs';
import { StringStageRenderer } from './renderer.mjs';
import { MultiStringRack } from './strings.mjs';

const DWELL_STORAGE_KEY = 'air-guitar-dwell-ms-v1';

// DOM references
const stageEl = document.getElementById('stage');
const videoEl = document.getElementById('video');
const canvasEl = document.getElementById('stage-canvas');
const railControlsEl = document.getElementById('string-rail-controls');
const feedbackEl = document.getElementById('feedback');
const gestureStripEl = document.getElementById('gesture-strip');
const dwellHintChipEl = document.getElementById('dwell-hint-chip');
const modeTouchBtn = document.getElementById('mode-touch');
const modeCameraBtn = document.getElementById('mode-camera');
const tabletToggleBtn = document.getElementById('tablet-toggle');
const soundToggleBtn = document.getElementById('sound-toggle');
const resetBtn = document.getElementById('reset-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const pluckBtn = document.getElementById('pluck-btn');

const addStringBtn = document.getElementById('add-string-btn');
const removeStringBtn = document.getElementById('remove-string-btn');
const moveUpBtn = document.getElementById('move-up-btn');
const moveDownBtn = document.getElementById('move-down-btn');
const stringCountEl = document.getElementById('string-count');
const tuneLabelEl = document.getElementById('tune-label');
const typeBtns = [...document.querySelectorAll('[data-type]')];

const noteCardEl = document.getElementById('note-card');
const noteLetterEl = document.getElementById('note-letter');
const noteFlatEl = document.getElementById('note-flat');
const chordBadgeEl = document.getElementById('chord-badge');
const noteTypeEl = document.getElementById('note-type');
const noteFreqEl = document.getElementById('note-freq');
const noteLengthEl = document.getElementById('note-length');
const noteCentsEl = document.getElementById('note-cents');
const strengthLabelEl = document.getElementById('strength-label');
const strengthFillEl = document.getElementById('strength-fill');
const soundHintEl = document.getElementById('sound-hint');

const calOverlayEl = document.getElementById('calibration-overlay');
const calHintEl = document.getElementById('cal-hint');
const calProgressFillEl = document.getElementById('cal-progress-fill');
const calStepEls = [...document.querySelectorAll('.cal-step')];
const calPresetChildBtn = document.getElementById('btn-preset-child');
const calPresetDefaultBtn = document.getElementById('btn-preset-default');
const calSkipBtn = document.getElementById('cal-skip');
const calRestartBtn = document.getElementById('cal-restart');

const gestureToolbarEl = document.getElementById('gesture-toolbar');
const profileNameEl = document.getElementById('profile-name');
const dwellBtns = [...document.querySelectorAll('[data-dwell]')];
const calibrateBtn = document.getElementById('btn-calibrate');
const stopCameraBtn = document.getElementById('btn-stop-camera');
const presetBtns = [...document.querySelectorAll('[data-base]')];

// Query params for sharing/testing: ?base=E3&strings=4&type=harp&tablet=1
const params = new URLSearchParams(window.location.search);
const mobileEnv = isMobileDevice();
let tabletMode = params.get('tablet') === '1' || mobileEnv;

// Core engines
let activeProfile = loadSavedCalibration();
let activeSettings = buildCalibratedSettings(activeProfile);
const rack = new MultiStringRack(activeSettings, { maxStrings: defaultSettings.maxStrings ?? 9 });
const renderer = new StringStageRenderer(canvasEl, { isMobile: mobileEnv });
const airController = new AirStringController(activeSettings, { tabletMode });
const calibrator = new HandCalibrator();

// Runtime state
let mode = 'touch';
let cameraStream = null;
let handLandmarker = null;
let cameraLoading = false;
let calibrating = false;
let lastDetectAt = 0;
let lastDetectTs = 0;
let lastVideoTime = -1;
let detectBusy = false;
let lastHands = [];
let lastPluckTips = [];
let lastCursor = null;
let hoverBridgeId = null;
let hoverStringId = null;
let hoverMoveHandle = false;
let boardDragState = null; // { pointerId, startY, startOffset }
let stringDragState = null; // { pointerId, stringId, startY, startStringY, moved }
let activeTouchDragIds = new Map(); // pointerId -> 'bridge' | 'pluck' | 'move-board'
let rafId = null;
let lastFrameMs = performance.now();
let pulseTimeout = null;
let chordClearTimeout = null;
let strumTimers = [];

// Separate UI dwell state (Globe bug #9 learning: never share with string state!)
let dwellMs = loadDwellMs();
let dwellTarget = null;
let dwellStartedAt = 0;
let dwellGraceAt = 0;
let dwellElapsedBeforePause = 0;
let dwellCooldownUntil = 0;
let hoveredUiBtn = null;
let cachedBtnRects = [];
let cachedBtnRectsAt = 0;
let btnRectsDirty = true;
const rowByStringId = new Map(); // Keeps DOM element identity stable across slot swaps & pointer capture

function invalidateDwellRects() {
  btnRectsDirty = true;
}

/** Fast position-only sync used during 60fps swap animations (no DOM rebuild or layout reads). */
function syncRailPositionsOnly() {
  const h = renderer.height;
  for (let i = 0; i < rack.strings.length; i += 1) {
    const s = rack.strings[i];
    const row = rowByStringId.get(s.id);
    if (!row) continue;
    const isDragging = stringDragState?.stringId === s.id;
    row.style.top = `${(s.getGeometry().y * h).toFixed(1)}px`;
    row.style.zIndex = isDragging ? '18' : '12';
  }
}

/**
 * Sync the real HTML per-string left control clusters (prominent holding grip icon + select badge).
 * Uses a stable stringId -> row DOM Map so pointer capture never breaks when strings swap slots.
 */
function syncStringRailControls() {
  const strings = rack.strings;
  const count = strings.length;
  const sel = rack.getSelected();
  const w = renderer.width;
  const h = renderer.height;
  const activeIds = new Set(strings.map((s) => s.id));
  railControlsEl.classList.toggle('dense', count >= 7 || h < 460);

  for (const [id, el] of [...rowByStringId.entries()]) {
    if (!activeIds.has(id)) {
      el.remove();
      rowByStringId.delete(id);
    }
  }

  for (let i = 0; i < count; i += 1) {
    const inst = strings[i];
    const geo = inst.getGeometry();
    const pitch = inst.getPitch();
    const type = inst.stringType;
    const isSel = inst.id === sel.id;
    const isDragging = stringDragState?.stringId === inst.id;
    const rowColor = type.id === 'acoustic' ? `hsl(${pitch.hue}, 88%, 68%)` : type.tintHex;

    let row = rowByStringId.get(inst.id);
    if (!row) {
      row = document.createElement('div');
      row.className = 'string-row-ctrl';
      row.dataset.stringId = inst.id;
      row.innerHTML =
        '<button type="button" class="row-grip-btn" title="Hold & drag (or pinch in Camera mode) to swap string position">' +
          '<svg viewBox="0 0 18 24" width="16" height="20" aria-hidden="true">' +
            '<circle cx="5.5" cy="5" r="2"/><circle cx="12.5" cy="5" r="2"/>' +
            '<circle cx="5.5" cy="12" r="2"/><circle cx="12.5" cy="12" r="2"/>' +
            '<circle cx="5.5" cy="19" r="2"/><circle cx="12.5" cy="19" r="2"/>' +
          '</svg>' +
        '</button>' +
        '<button type="button" class="row-select-btn"></button>';

      const startDomDrag = (sourceBtn) => (event) => {
        const id = row.dataset.stringId;
        const target = rack.selectString(id);
        updatePitchUi(target, { syncRail: false });
        sourceBtn.setPointerCapture?.(event.pointerId);
        stringDragState = {
          pointerId: `dom-${event.pointerId}`,
          stringId: id,
          startY: event.clientY / Math.max(1, window.innerHeight),
          startStringY: target.getGeometry().y,
          moved: sourceBtn.classList.contains('row-grip-btn'),
        };
        row.classList.add('dragging-row');
        if (stringDragState.moved) {
          rack.dragStringToY(id, target.getGeometry().y);
          setStatus(`Holding ${target.getPitch().label} — slide past another string to swap!`);
          requestRender();
        }
        event.stopPropagation();
      };
      const moveDomDrag = (event) => {
        if (!stringDragState || stringDragState.pointerId !== `dom-${event.pointerId}`) return;
        const currY = event.clientY / Math.max(1, window.innerHeight);
        const deltaY = currY - stringDragState.startY;
        if (Math.abs(deltaY) > 0.005) stringDragState.moved = true;
        if (stringDragState.moved) {
          const res = rack.dragStringToY(stringDragState.stringId, stringDragState.startStringY + deltaY);
          syncRailPositionsOnly();
          setStatus(res.swapped
            ? `Swapped ${rack.getSelected().getPitch().label} into slot ${res.index + 1}`
            : `Moving ${rack.getSelected().getPitch().label} — release to snap.`);
          requestRender();
        }
        event.stopPropagation();
      };
      const finishDomDrag = (event) => {
        if (!stringDragState || stringDragState.pointerId !== `dom-${event.pointerId}`) return;
        const wasMoved = stringDragState.moved;
        const target = rack.getSelected();
        rack.releaseStringDrag(stringDragState.stringId);
        stringDragState = null;
        row.classList.remove('dragging-row');
        updatePitchUi(target);
        setStatus(wasMoved
          ? `Placed ${target.getPitch().label} in slot ${rack.strings.indexOf(target) + 1}.`
          : `Selected String ${rack.strings.indexOf(target) + 1} (${target.getPitch().label} · ${target.stringType.label}).`);
        requestRender();
        event.stopPropagation();
      };

      const gripBtn = row.querySelector('.row-grip-btn');
      const selBtn = row.querySelector('.row-select-btn');
      for (const btn of [gripBtn, selBtn]) {
        btn.addEventListener('pointerdown', startDomDrag(btn));
        btn.addEventListener('pointermove', moveDomDrag);
        btn.addEventListener('pointerup', finishDomDrag);
        btn.addEventListener('pointercancel', finishDomDrag);
      }
      gripBtn.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        event.stopPropagation();
        const id = row.dataset.stringId;
        if (rack.moveString(id, event.key === 'ArrowUp' ? -1 : 1)) {
          const target = rack.getSelected();
          updatePitchUi(target);
          setStatus(`Moved ${target.getPitch().label} to slot ${rack.strings.indexOf(target) + 1}.`);
          requestRender();
        }
      });

      rowByStringId.set(inst.id, row);
      railControlsEl.appendChild(row);
    }

    row.style.left = `${Math.round(geo.nutX * w - 4)}px`;
    row.style.top = `${(geo.y * h).toFixed(1)}px`;
    row.style.zIndex = isDragging ? '18' : '12';
    row.style.setProperty('--row-color', rowColor);
    row.classList.toggle('dragging-row', isDragging);

    const gripBtn = row.querySelector('.row-grip-btn');
    const selBtn = row.querySelector('.row-select-btn');
    gripBtn.setAttribute('aria-label', `Hold and drag string ${i + 1} (${pitch.label}) to swap position`);

    selBtn.textContent = `${pitch.label}·${type.shortLabel}`;
    selBtn.classList.toggle('selected', isSel);
    selBtn.setAttribute('aria-pressed', String(isSel));
    selBtn.setAttribute('title', 'Tap to select, or drag up/down to swap position');
    selBtn.setAttribute('aria-label', `Select string ${i + 1}: ${pitch.label} ${type.label}`);
  }
  invalidateDwellRects();
}

function loadDwellMs() {
  try {
    const val = Number(localStorage.getItem(DWELL_STORAGE_KEY));
    if (val === 1500 || val === 2000 || val === 3000) return val;
  } catch { /* ignore */ }
  return defaultSettings.dwellDefaultMs;
}

function setStatus(text) {
  feedbackEl.textContent = text;
}

function applyTabletMode(next) {
  tabletMode = Boolean(next);
  document.body.classList.toggle('tablet-mode', tabletMode);
  airController.setTabletMode(tabletMode);
  tabletToggleBtn.setAttribute('aria-pressed', String(tabletMode));
  tabletToggleBtn.classList.toggle('active', tabletMode);
  tabletToggleBtn.hidden = !(mobileEnv || params.get('tablet') === '1' || mode === 'camera');
  renderer.setMobile(mobileEnv || tabletMode);
  requestRender();
}

function updateDwellUi() {
  const sec = (dwellMs / 1000).toFixed(dwellMs % 1000 === 0 ? 0 : 1);
  dwellHintChipEl.textContent = `◎ Hold ${sec}s`;
  for (const btn of dwellBtns) {
    const active = Number(btn.dataset.dwell) === dwellMs;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function updateSoundUi() {
  const on = stringAudio.enabled;
  soundToggleBtn.textContent = on ? '♪ Sound on' : '🔇 Enable sound';
  soundToggleBtn.setAttribute('aria-pressed', String(on));
  soundToggleBtn.classList.toggle('sound-on', on);
  if (on) soundHintEl.hidden = true;
}

function updateProfileUi() {
  profileNameEl.textContent = activeProfile?.label ?? CALIBRATION_PRESETS.default.label;
}

function updateControlsUi() {
  const count = rack.strings.length;
  const sel = rack.getSelected();
  const selIdx = rack.strings.indexOf(sel) + 1;

  stringCountEl.textContent = `${count} / ${rack.maxStrings}`;
  addStringBtn.disabled = count >= rack.maxStrings;
  removeStringBtn.disabled = count <= 1;
  const vBounds = rack.getVerticalBounds();
  moveUpBtn.disabled = rack.verticalOffset <= vBounds.min + 0.002;
  moveDownBtn.disabled = rack.verticalOffset >= vBounds.max - 0.002;
  pluckBtn.textContent = count > 1 ? 'Strum ♪' : 'Pluck ♪';
  tuneLabelEl.textContent = count > 1 ? `String ${selIdx}` : 'Open pitch';

  for (const btn of typeBtns) {
    const active = btn.dataset.type === sel.stringType.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  for (const btn of presetBtns) {
    const active = btn.dataset.base === sel.base.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  syncStringRailControls();
}

function updatePitchUi(targetInst = rack.getSelected(), { syncRail = true } = {}) {
  const p = targetInst.getPitch();
  const type = targetInst.stringType;
  document.documentElement.style.setProperty('--note-hue', String(p.hue));
  document.documentElement.style.setProperty('--type-color', type.tintHex);
  noteLetterEl.textContent = p.label;
  if (p.flatHint) {
    noteFlatEl.textContent = `/ ${p.flatHint}${p.octave}`;
    noteFlatEl.hidden = false;
  } else {
    noteFlatEl.hidden = true;
  }
  noteTypeEl.textContent = type.label;
  noteFreqEl.textContent = `${p.rawFreq.toFixed(1)} Hz`;
  noteLengthEl.textContent = `${Math.round(p.lengthRatio * 100)}% length`;
  noteCentsEl.textContent = Math.abs(p.cents) <= 4 ? 'In tune' : `${p.cents > 0 ? '+' : ''}${p.cents}¢`;
  if (syncRail) updateControlsUi();
}

function showPluckFeedback(ev, { quietStatus = false } = {}) {
  const inst = rack.strings.find((s) => s.id === ev.stringId) ?? rack.getSelected();
  // Avoid unnecessary DOM layout invalidation on rapid plucks when strings haven't moved.
  updatePitchUi(inst, { syncRail: false });

  const pct = Math.round(ev.velocity * 100);
  strengthFillEl.style.width = `${pct}%`;
  strengthLabelEl.textContent = ev.velocity >= 0.72 ? 'Loud pluck' : ev.velocity >= 0.42 ? 'Medium' : 'Soft pluck';

  noteCardEl.classList.remove('pulse');
  requestAnimationFrame(() => noteCardEl.classList.add('pulse'));
  clearTimeout(pulseTimeout);
  pulseTimeout = setTimeout(() => noteCardEl.classList.remove('pulse'), 190);

  const chord = rack.getRecentChord(ev.timestampMs);
  if (chord) {
    chordBadgeEl.textContent = chord.label;
    chordBadgeEl.hidden = false;
    clearTimeout(chordClearTimeout);
    chordClearTimeout = setTimeout(() => { chordBadgeEl.hidden = true; }, 2200);
  }

  if (stringAudio.enabled) {
    stringAudio.playPluck(ev);
    soundHintEl.hidden = true;
    if (!quietStatus) {
      setStatus(chord ? `Strummed ${chord.label} (${ev.stringTypeLabel})` : `Played ${ev.label} · ${ev.stringTypeLabel}`);
    }
  } else {
    soundHintEl.hidden = false;
    if (!quietStatus) {
      setStatus(`Plucked ${ev.label} — enable sound to hear it!`);
    }
  }
  requestRender();
}

function clearStrumTimers() {
  for (const id of strumTimers) clearTimeout(id);
  strumTimers = [];
}

function triggerStrumAll(velocity = 0.74) {
  clearStrumTimers();
  const strings = [...rack.strings];
  strings.forEach((inst, idx) => {
    const timer = setTimeout(() => {
      const ev = inst.triggerPluck({
        velocity: Math.max(0.45, velocity - idx * 0.03),
        pickPos: 0.40 + (idx % 3) * 0.06,
        direction: 1,
        timestampMs: performance.now(),
      });
      rack.recordPluckForChord(ev);
      showPluckFeedback(ev, { quietStatus: idx < strings.length - 1 });
    }, idx * 34);
    strumTimers.push(timer);
  });
}

// ---------------------------------------------------------------------------
// Canvas pointer / touch interaction (select left badge, drag bridges, swipe strum)
// ---------------------------------------------------------------------------
function canvasNormPoint(event) {
  const rect = canvasEl.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / Math.max(1, rect.width),
    y: (event.clientY - rect.top) / Math.max(1, rect.height),
  };
}

function findDirectStringHit(pt) {
  const lane = rack.getLaneSpacing();
  const tol = Math.min(0.045, lane * 0.36);
  let best = null;
  let bestDy = tol;
  for (const inst of rack.strings) {
    const g = inst.getGeometry();
    if (pt.x < g.nutX + 0.008 || pt.x > g.bridgeX - 0.016) continue;
    const dy = Math.abs(pt.y - g.y);
    if (dy < bestDy) {
      bestDy = dy;
      best = inst;
    }
  }
  return best;
}

function isOverMoveHandle(pt, pad = 10) {
  const rect = renderer.getMoveHandleRect();
  if (!rect) return false;
  const px = pt.x * renderer.width;
  const py = pt.y * renderer.height;
  return px >= rect.x - pad && px <= rect.x + rect.w + pad &&
    py >= rect.y - pad && py <= rect.y + rect.h + pad;
}

function updateHoverCursor(pt) {
  const aspect = renderer.width / Math.max(1, renderer.height);
  const moveHit = isOverMoveHandle(pt);
  const bridge = !moveHit ? rack.findBridgeHit(pt, aspect) : null;
  const str = !moveHit && !bridge ? findDirectStringHit(pt) : null;

  hoverMoveHandle = moveHit;
  hoverBridgeId = bridge?.id ?? null;
  hoverStringId = str?.id ?? null;
  canvasEl.classList.toggle('hover-move', moveHit && !boardDragState);
  canvasEl.classList.toggle('hover-bridge', Boolean(bridge) && !rack.isDraggingAnyBridge());
  canvasEl.classList.toggle('dragging-bridge', rack.isDraggingAnyBridge());
  canvasEl.classList.toggle('dragging-board', Boolean(boardDragState));
}

canvasEl.addEventListener('pointerdown', (event) => {
  if (calibrating) return;
  const pt = canvasNormPoint(event);
  const aspect = renderer.width / Math.max(1, renderer.height);
  canvasEl.setPointerCapture?.(event.pointerId);

  // 0. Dragging the top-center fretboard pill shifts all strings up/down.
  if (isOverMoveHandle(pt)) {
    activeTouchDragIds.set(event.pointerId, 'move-board');
    boardDragState = { pointerId: `ptr-${event.pointerId}`, startY: pt.y, startOffset: rack.verticalOffset };
    canvasEl.classList.add('dragging-board');
    setStatus('Drag up or down to reposition the frets.');
    requestRender();
    return;
  }

  // 1. Grabbing any movable bridge knob tunes that string.
  const bridgeHit = rack.findBridgeHit(pt, aspect);
  if (bridgeHit) {
    rack.selectString(bridgeHit.id);
    activeTouchDragIds.set(event.pointerId, 'bridge');
    bridgeHit.startBridgeDrag(`ptr-${event.pointerId}`, pt);
    updatePitchUi(bridgeHit);
    setStatus(`Tuning String ${rack.strings.indexOf(bridgeHit) + 1} — slide left for higher pitch.`);
    requestRender();
    return;
  }

  // 3. Otherwise start a swipe/pluck gesture.
  activeTouchDragIds.set(event.pointerId, 'pluck');
  const now = performance.now();
  renderer.addTrailPoint(`ptr-${event.pointerId}`, pt.x, pt.y, now);

  const direct = findDirectStringHit(pt);
  if (direct) {
    rack.selectString(direct.id);
    const geo = direct.getGeometry();
    const pickPos = (pt.x - geo.nutX) / Math.max(1e-4, geo.activeSpan);
    const ev = direct.triggerPluck({ velocity: 0.72, pickPos, direction: 1, timestampMs: now });
    rack.recordPluckForChord(ev);
    showPluckFeedback(ev);
    rack.updatePointer(`ptr-${event.pointerId}`, pt, now, { locked: true });
  } else {
    rack.updatePointer(`ptr-${event.pointerId}`, pt, now);
  }
  requestRender();
});

canvasEl.addEventListener('pointermove', (event) => {
  const pt = canvasNormPoint(event);
  const role = activeTouchDragIds.get(event.pointerId);
  const now = performance.now();

  if (role === 'move-board' && boardDragState?.pointerId === `ptr-${event.pointerId}`) {
    rack.setVerticalOffset(boardDragState.startOffset + (pt.y - boardDragState.startY));
    updateControlsUi();
    syncStringRailControls();
    requestRender();
    return;
  }

  if (role === 'bridge') {
    const owner = rack.findActiveDragOwner(`ptr-${event.pointerId}`);
    if (owner) {
      owner.moveBridgeDrag(`ptr-${event.pointerId}`, pt);
      updatePitchUi(owner);
    }
    updateHoverCursor(pt);
    requestRender();
    return;
  }

  updateHoverCursor(pt);
  if (role === 'pluck') {
    renderer.addTrailPoint(`ptr-${event.pointerId}`, pt.x, pt.y, now);
    const events = rack.updatePointer(`ptr-${event.pointerId}`, pt, now, { locked: calibrating });
    for (const ev of events) {
      showPluckFeedback(ev);
    }
    requestRender();
  }
});

function releasePointer(event) {
  const role = activeTouchDragIds.get(event.pointerId);
  if (role === 'move-board' && boardDragState?.pointerId === `ptr-${event.pointerId}`) {
    boardDragState = null;
    canvasEl.classList.remove('dragging-board');
    setStatus('Fret position updated.');
  }
  if (role === 'bridge') {
    const owner = rack.findActiveDragOwner(`ptr-${event.pointerId}`);
    if (owner) {
      const snapped = owner.endBridgeDrag(`ptr-${event.pointerId}`, { snap: true });
      updatePitchUi(owner);
      if (snapped) setStatus(`Tuned String ${rack.strings.indexOf(owner) + 1} to ${snapped.label} (${snapped.freq.toFixed(1)} Hz)`);
    }
  }
  activeTouchDragIds.delete(event.pointerId);
  rack.dropPointer(`ptr-${event.pointerId}`);
  canvasEl.classList.remove('dragging-bridge');
  requestRender();
}

canvasEl.addEventListener('pointerup', releasePointer);
canvasEl.addEventListener('pointercancel', releasePointer);
canvasEl.addEventListener('pointerleave', () => {
  hoverBridgeId = null;
  hoverStringId = null;
  hoverMoveHandle = false;
  canvasEl.classList.remove('hover-bridge', 'hover-badge', 'hover-move');
  requestRender();
});

// ---------------------------------------------------------------------------
// Dock & HUD buttons + keyboard shortcuts
// ---------------------------------------------------------------------------
soundToggleBtn.addEventListener('click', () => {
  const next = !stringAudio.enabled;
  stringAudio.setEnabled(next);
  updateSoundUi();
  if (next) {
    stringAudio.prewarm(rack.strings);
    triggerStrumAll(0.58);
  } else {
    setStatus('Sound muted.');
  }
});

pluckBtn.addEventListener('click', () => {
  triggerStrumAll(0.76);
});

addStringBtn.addEventListener('click', () => {
  const added = rack.addString({ stringType: rack.defaultType });
  if (!added) return;
  updatePitchUi(added);
  setStatus(`Added String ${rack.strings.length}: ${added.getPitch().label} (${added.stringType.label}).`);
  if (stringAudio.enabled) {
    stringAudio.prewarm([added]);
    const ev = added.triggerPluck({ velocity: 0.68, pickPos: 0.45 });
    rack.recordPluckForChord(ev);
    showPluckFeedback(ev, { quietStatus: true });
  }
  requestRender();
});

removeStringBtn.addEventListener('click', () => {
  if (rack.removeString()) {
    updatePitchUi(rack.getSelected());
    setStatus(`${rack.strings.length} string${rack.strings.length === 1 ? '' : 's'} active.`);
    requestRender();
  }
});

moveUpBtn.addEventListener('click', () => {
  rack.nudgeVerticalOffset(-0.035);
  updateControlsUi();
  syncStringRailControls();
  setStatus('Moved frets up.');
  requestRender();
});

moveDownBtn.addEventListener('click', () => {
  rack.nudgeVerticalOffset(0.035);
  updateControlsUi();
  syncStringRailControls();
  setStatus('Moved frets down.');
  requestRender();
});

for (const btn of typeBtns) {
  btn.addEventListener('click', () => {
    const type = rack.setStringType(btn.dataset.type, { applyAll: false });
    const sel = rack.getSelected();
    updatePitchUi(sel);
    setStatus(`String ${rack.strings.indexOf(sel) + 1} set to ${type.label} (${type.description}).`);
    if (stringAudio.enabled) {
      stringAudio.prewarm([sel]);
      const ev = sel.triggerPluck({ velocity: 0.72, pickPos: 0.42 });
      rack.recordPluckForChord(ev);
      showPluckFeedback(ev, { quietStatus: true });
    }
    requestRender();
  });
}

resetBtn.addEventListener('click', () => {
  clearStrumTimers();
  rack.reset();
  chordBadgeEl.hidden = true;
  updatePitchUi(rack.getSelected());
  strengthFillEl.style.width = '0%';
  strengthLabelEl.textContent = 'Pluck to hear';
  setStatus('Reset to 1 open C3 Acoustic string.');
  requestRender();
});

fullscreenBtn.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await stageEl.requestFullscreen?.();
    else await document.exitFullscreen?.();
  } catch { /* ignore unsupported fullscreen */ }
});

for (const btn of presetBtns) {
  btn.addEventListener('click', () => {
    const sel = rack.getSelected();
    const pitch = sel.setBaseString(btn.dataset.base);
    updatePitchUi(sel);
    if (stringAudio.enabled) {
      const ev = sel.triggerPluck({ velocity: 0.65, pickPos: 0.45 });
      rack.recordPluckForChord(ev);
      showPluckFeedback(ev, { quietStatus: true });
    }
    setStatus(`String ${rack.strings.indexOf(sel) + 1} open pitch set to ${pitch.label}.`);
    requestRender();
  });
}

for (const btn of dwellBtns) {
  btn.addEventListener('click', () => {
    dwellMs = Number(btn.dataset.dwell);
    try { localStorage.setItem(DWELL_STORAGE_KEY, String(dwellMs)); } catch { /* ignore */ }
    updateDwellUi();
    setStatus(`Button hold time set to ${dwellMs / 1000}s.`);
  });
}

modeTouchBtn.addEventListener('click', () => stopCameraMode());
modeCameraBtn.addEventListener('click', () => startCameraMode());
stopCameraBtn.addEventListener('click', () => stopCameraMode());
tabletToggleBtn.addEventListener('click', () => {
  applyTabletMode(!tabletMode);
  setStatus(tabletMode ? 'Tablet / TV reach enabled.' : 'Standard camera reach enabled.');
});

calibrateBtn.addEventListener('click', () => openCalibration());
calSkipBtn.addEventListener('click', () => closeCalibration('Using current hand mapping.'));
calRestartBtn.addEventListener('click', () => {
  calibrator.reset();
  updateCalibrationUi({ step: 'open', progress: 0, hint: 'Step 1 of 3: Hold your open hand still.' });
});
calPresetChildBtn.addEventListener('click', () => applyProfile(CALIBRATION_PRESETS.child));
calPresetDefaultBtn.addEventListener('click', () => applyProfile(CALIBRATION_PRESETS.default));

function applyProfile(profile) {
  activeProfile = profile;
  saveCalibration(profile);
  activeSettings = buildCalibratedSettings(profile);
  rack.setConfig(activeSettings);
  airController.setConfig(activeSettings);
  updateProfileUi();
  closeCalibration(`Applied "${profile.label}" preset.`);
}

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const sel = rack.getSelected();
  if (event.code === 'Space') {
    event.preventDefault();
    triggerStrumAll(0.76);
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    addStringBtn.click();
  } else if (event.key === '-' || event.key === '_') {
    event.preventDefault();
    removeStringBtn.click();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    const p = sel.shiftSemitone(1);
    updatePitchUi(sel);
    setStatus(`String ${rack.strings.indexOf(sel) + 1} → ${p.label} (${p.freq.toFixed(1)} Hz)`);
    requestRender();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    const p = sel.shiftSemitone(-1);
    updatePitchUi(sel);
    setStatus(`String ${rack.strings.indexOf(sel) + 1} → ${p.label} (${p.freq.toFixed(1)} Hz)`);
    requestRender();
  } else if (event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    rack.nudgeVerticalOffset(event.key === 'ArrowUp' ? -0.035 : 0.035);
    updateControlsUi();
    syncStringRailControls();
    setStatus(event.key === 'ArrowUp' ? 'Moved frets up.' : 'Moved frets down.');
    requestRender();
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    const idx = BASE_STRINGS.findIndex((s) => s.id === sel.base.id);
    const nextIdx = Math.max(0, Math.min(BASE_STRINGS.length - 1, idx + (event.key === 'ArrowUp' ? 1 : -1)));
    sel.setBaseString(BASE_STRINGS[nextIdx].id);
    updatePitchUi(sel);
    setStatus(`Open pitch: ${sel.base.fullLabel}`);
    requestRender();
  } else if (event.key === 'm' || event.key === 'M') {
    soundToggleBtn.click();
  } else if (event.key === 'r' || event.key === 'R') {
    resetBtn.click();
  } else if (event.key === 'Escape' && calibrating) {
    closeCalibration('Calibration closed.');
  }
});

// ---------------------------------------------------------------------------
// Camera mode, calibration, and dwell-to-click UI targeting
// ---------------------------------------------------------------------------
async function startCameraMode() {
  if (mode === 'camera' || cameraLoading) return;
  cameraLoading = true;
  modeCameraBtn.disabled = true;
  setStatus('Starting camera & hand tracking…');

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera API unavailable. Open over HTTPS or localhost.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: recommendedVideoConstraints(mobileEnv),
      audio: false,
    });
    cameraStream = stream;
    videoEl.srcObject = stream;
    videoEl.hidden = false;
    await videoEl.play();

    if (!handLandmarker) {
      setStatus('Loading MediaPipe Hand Landmarker…');
      handLandmarker = await loadHandLandmarker({ isMobile: mobileEnv });
    }

    mode = 'camera';
    document.body.classList.add('camera-active');
    modeTouchBtn.classList.remove('active');
    modeTouchBtn.setAttribute('aria-pressed', 'false');
    modeCameraBtn.classList.add('active');
    modeCameraBtn.setAttribute('aria-pressed', 'true');
    gestureStripEl.hidden = false;
    gestureToolbarEl.hidden = false;
    tabletToggleBtn.hidden = false;
    airController.reset();
    lastVideoTime = -1;
    lastDetectAt = 0;
    lastDetectTs = 0;
    detectBusy = false;
    invalidateDwellRects();
    setStatus(activeProfile ? 'Camera ready! Sweep across strings to strum or pinch a bridge.' : 'Camera ready! Map hands or start playing.');
    requestRender();
  } catch (err) {
    stopCameraMode();
    setStatus(`Camera error: ${err.message || err}`);
  } finally {
    cameraLoading = false;
    modeCameraBtn.disabled = false;
  }
}

function stopCameraMode() {
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) track.stop();
    cameraStream = null;
  }
  videoEl.srcObject = null;
  videoEl.hidden = true;
  mode = 'touch';
  document.body.classList.remove('camera-active');
  lastHands = [];
  lastPluckTips = [];
  lastCursor = null;
  boardDragState = null;
  stringDragState = null;
  detectBusy = false;
  invalidateDwellRects();
  clearDwell();
  airController.reset();
  rack.prunePointers(new Set());
  calOverlayEl.hidden = true;
  calibrating = false;

  modeTouchBtn.classList.add('active');
  modeTouchBtn.setAttribute('aria-pressed', 'true');
  modeCameraBtn.classList.remove('active');
  modeCameraBtn.setAttribute('aria-pressed', 'false');
  gestureStripEl.hidden = true;
  gestureToolbarEl.hidden = true;
  tabletToggleBtn.hidden = !(mobileEnv || params.get('tablet') === '1');
  setStatus('Touch mode ready — swipe strings, drag bridges, or add more!');
  requestRender();
}

function openCalibration() {
  if (mode !== 'camera') return;
  calibrating = true;
  calibrator.reset();
  calOverlayEl.hidden = false;
  updateCalibrationUi({ step: 'open', progress: 0, hint: 'Step 1 of 3: Hold your open hand still.' });
}

function closeCalibration(statusMsg) {
  calibrating = false;
  calOverlayEl.hidden = true;
  if (statusMsg) setStatus(statusMsg);
  requestRender();
}

function updateCalibrationUi({ step, progress, hint }) {
  calHintEl.textContent = hint;
  calProgressFillEl.style.width = `${Math.round(progress * 100)}%`;
  const order = ['open', 'pinch', 'span'];
  const idx = order.indexOf(step);
  for (const el of calStepEls) {
    const i = order.indexOf(el.dataset.step);
    el.classList.toggle('active', i === idx);
    el.classList.toggle('done', idx === -1 || i < idx);
  }
}

function clearDwell() {
  if (hoveredUiBtn) hoveredUiBtn.classList.remove('air-hover');
  hoveredUiBtn = null;
  dwellTarget = null;
  dwellStartedAt = 0;
  dwellGraceAt = 0;
  dwellElapsedBeforePause = 0;
}

function findDwellButton(normX, normY) {
  const now = performance.now();
  if (btnRectsDirty || now - cachedBtnRectsAt > 250) {
    cachedBtnRects = [];
    const buttons = document.querySelectorAll('button:not(:disabled)');
    for (const btn of buttons) {
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      cachedBtnRects.push({ btn, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    cachedBtnRectsAt = now;
    btnRectsDirty = false;
  }

  const vx = normX * window.innerWidth;
  const vy = normY * window.innerHeight;
  const pad = tabletMode ? 10 : 7;
  for (let i = 0; i < cachedBtnRects.length; i += 1) {
    const item = cachedBtnRects[i];
    if (vx >= item.left - pad && vx <= item.right + pad && vy >= item.top - pad && vy <= item.bottom + pad) {
      return item.btn;
    }
  }
  return null;
}

function updateUiDwell(cursor, nowMs) {
  if (!cursor?.visible) {
    clearDwell();
    return { progress: 0, paused: false, overUi: false };
  }

  const target = findDwellButton(cursor.x, cursor.y);
  const overUi = Boolean(target);

  if (nowMs < dwellCooldownUntil) {
    if (hoveredUiBtn !== target) {
      if (hoveredUiBtn) hoveredUiBtn.classList.remove('air-hover');
      hoveredUiBtn = target;
      if (hoveredUiBtn) hoveredUiBtn.classList.add('air-hover');
    }
    return { progress: 0, paused: false, overUi };
  }

  if (target && target === dwellTarget) {
    if (dwellGraceAt > 0) {
      dwellStartedAt = nowMs - dwellElapsedBeforePause;
      dwellGraceAt = 0;
    }
    const elapsed = nowMs - dwellStartedAt;
    const progress = Math.min(1, elapsed / dwellMs);
    if (progress >= 1) {
      stringAudio.playUiClick();
      target.click();
      dwellCooldownUntil = nowMs + defaultSettings.dwellCooldownMs;
      dwellTarget = null;
      dwellGraceAt = 0;
      dwellElapsedBeforePause = 0;
      return { progress: 0, paused: false, overUi: true };
    }
    return { progress, paused: false, overUi: true };
  }

  if (dwellTarget && !target) {
    if (dwellGraceAt === 0) {
      dwellGraceAt = nowMs;
      dwellElapsedBeforePause = Math.max(0, nowMs - dwellStartedAt);
    }
    if (nowMs - dwellGraceAt < defaultSettings.dwellGraceMs) {
      return { progress: Math.min(1, dwellElapsedBeforePause / dwellMs), paused: true, overUi: false };
    }
  }

  clearDwell();
  if (target) {
    hoveredUiBtn = target;
    hoveredUiBtn.classList.add('air-hover');
    dwellTarget = target;
    dwellStartedAt = nowMs;
  }
  return { progress: 0, paused: false, overUi };
}

// ---------------------------------------------------------------------------
// Main render / animation loop
// ---------------------------------------------------------------------------
function requestRender() {
  if (rafId !== null) return;
  lastFrameMs = performance.now();
  rafId = requestAnimationFrame(tick);
}

function tick(nowMs) {
  rafId = null;
  const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  let dwellState = null;
  let stillAnimating = false;

  try {
    if (mode === 'camera' && handLandmarker && videoEl.readyState >= 2 && !detectBusy) {
      // Light floor prevents GPU queue saturation while catching fast webcam frames immediately.
      const detectInterval = mobileEnv ? 22 : 12;
      if (videoEl.currentTime !== lastVideoTime && nowMs - lastDetectAt >= detectInterval) {
        lastVideoTime = videoEl.currentTime;
        lastDetectAt = nowMs;
        // MediaPipe requires strictly monotonically increasing integer timestamps.
        const detectTs = Math.max(lastDetectTs + 1, Math.round(nowMs));
        lastDetectTs = detectTs;

        detectBusy = true;
        let result = null;
        try {
          result = handLandmarker.detectForVideo(videoEl, detectTs);
        } catch (err) {
          console.warn('Hand tracking frame skipped:', err);
        } finally {
          detectBusy = false;
        }

        if (result) {
          const frame = cameraFrame(result, videoEl.videoWidth || 640, videoEl.videoHeight || 480, detectTs);

          if (calibrating) {
            const cal = calibrator.update(frame);
            updateCalibrationUi(cal);
            if (cal.step === 'done' && cal.profile) applyProfile(cal.profile);
          } else {
            const tracked = airController.step(frame);
            lastHands = tracked.hands;
            lastPluckTips = tracked.pluckTips;
            lastCursor = tracked.cursor;
            dwellState = updateUiDwell(lastCursor, nowMs);
            const aspect = renderer.width / Math.max(1, renderer.height);

            const activeTipIds = new Set();
            for (const tip of tracked.pluckTips) {
              activeTipIds.add(tip.id);
              const handColor = tip.handId === 'left' ? '#7ef7d4' : '#ffbd73';
              renderer.addTrailPoint(tip.id, tip.x, tip.y, nowMs, handColor);

              // Priority 1: Pinch & hold ANY individual string's left handle to slide & swap slots smoothly!
              if (tip.pinching && tip.pinchPoint && tip.finger === 'index') {
                if (stringDragState?.pointerId === tip.id) {
                  const res = rack.dragStringToY(stringDragState.stringId, stringDragState.startStringY + (tip.pinchPoint.y - stringDragState.startY));
                  if (res.swapped) {
                    setStatus(`Swapped ${rack.getSelected().getPitch().label} into slot ${res.index + 1}`);
                  }
                  syncRailPositionsOnly();
                  dwellState = { progress: 0, paused: false, overUi: true };
                  continue;
                }
                if (!stringDragState && !boardDragState) {
                  const leftHit = rack.findLeftHandleHit(tip.pinchPoint);
                  if (leftHit) {
                    rack.selectString(leftHit.id);
                    stringDragState = {
                      pointerId: tip.id,
                      stringId: leftHit.id,
                      startY: tip.pinchPoint.y,
                      startStringY: leftHit.getGeometry().y,
                      moved: true,
                    };
                    rack.dragStringToY(leftHit.id, leftHit.getGeometry().y);
                    clearDwell();
                    syncStringRailControls();
                    setStatus(`Holding ${leftHit.getPitch().label} — slide up/down to swap!`);
                    dwellState = { progress: 0, paused: false, overUi: true };
                    continue;
                  }
                }
              } else if (stringDragState?.pointerId === tip.id) {
                const dropped = rack.strings.find((s) => s.id === stringDragState.stringId);
                rack.releaseStringDrag(stringDragState.stringId);
                stringDragState = null;
                syncStringRailControls();
                if (dropped) setStatus(`Placed ${dropped.getPitch().label} in slot ${rack.strings.indexOf(dropped) + 1}.`);
              }

              // Priority 2: Pinch the top-center handle pill to move the entire fretboard vertically
              if (tip.pinching && tip.pinchPoint && !dwellState.overUi) {
                if (boardDragState?.pointerId === tip.id) {
                  rack.setVerticalOffset(boardDragState.startOffset + (tip.pinchPoint.y - boardDragState.startY));
                  updateControlsUi();
                  syncStringRailControls();
                } else if (!boardDragState && tip.finger === 'index' && isOverMoveHandle(tip.pinchPoint, 18)) {
                  boardDragState = { pointerId: tip.id, startY: tip.pinchPoint.y, startOffset: rack.verticalOffset };
                  setStatus('Sliding frets vertically — release to lock.');
                }
              } else if (boardDragState?.pointerId === tip.id) {
                boardDragState = null;
                setStatus('Fret position locked.');
              }

              const owner = rack.findActiveDragOwner(tip.id);
              if (tip.pinching && tip.pinchPoint && !dwellState.overUi && boardDragState?.pointerId !== tip.id) {
                if (!owner) {
                  const hit = rack.findBridgeHit(tip.pinchPoint, aspect);
                  if (hit) {
                    rack.selectString(hit.id);
                    hit.startBridgeDrag(tip.id, tip.pinchPoint);
                    updatePitchUi(hit);
                  }
                } else {
                  owner.moveBridgeDrag(tip.id, tip.pinchPoint);
                  updatePitchUi(owner);
                }
              } else if (owner) {
                const snapped = owner.endBridgeDrag(tip.id, { snap: true });
                updatePitchUi(owner);
                if (snapped) setStatus(`Tuned String ${rack.strings.indexOf(owner) + 1} to ${snapped.label}`);
              }

              const lockedForTip = dwellState.overUi ||
                Boolean(rack.findActiveDragOwner(tip.id)) ||
                boardDragState?.pointerId === tip.id ||
                stringDragState?.pointerId === tip.id;
              const evs = rack.updatePointer(tip.id, { x: tip.x, y: tip.y }, nowMs, {
                locked: lockedForTip,
                handKey: tip.handId,
              });
              for (const ev of evs) showPluckFeedback(ev);
            }

            if (stringDragState && stringDragState.pointerId.startsWith('hand-') && !activeTipIds.has(stringDragState.pointerId)) {
              rack.releaseStringDrag(stringDragState.stringId);
              stringDragState = null;
              syncStringRailControls();
            }
            if (boardDragState && boardDragState.pointerId.startsWith('hand-') && !activeTipIds.has(boardDragState.pointerId)) {
              boardDragState = null;
            }

            for (const pid of activeTouchDragIds.keys()) activeTipIds.add(`ptr-${pid}`);
            rack.prunePointers(activeTipIds, nowMs);
            renderer.pruneTrails(activeTipIds, nowMs);
          }
        }
      } else if (lastCursor) {
        dwellState = updateUiDwell(lastCursor, nowMs);
      }
    } else {
      const activeIds = new Set([...activeTouchDragIds.keys()].map((pid) => `ptr-${pid}`));
      renderer.pruneTrails(activeIds, nowMs);
    }

    stillAnimating = rack.stepAnimation(dt);
    // Keep DOM grip pills gliding at 60fps with swapped/released strings (zero layout thrash!).
    syncRailPositionsOnly();
    renderer.render({
      rack,
      cameraActive: mode === 'camera',
      hands: lastHands,
      pluckTips: lastPluckTips,
      hoverBridgeId,
      hoverStringId,
      hoverMoveHandle,
      draggingBoard: Boolean(boardDragState),
      draggingStringId: stringDragState?.stringId ?? null,
      cursor: lastCursor,
      dwell: dwellState,
      nowMs,
    });
  } catch (err) {
    console.error('Frame error recovered:', err);
    setStatus(`Recovered from frame error: ${err?.message || err}`);
  } finally {
    // Always reschedule while active so a single exception can never permanently freeze the UI.
    if (mode === 'camera' || stillAnimating || renderer.trails.size > 0) {
      rafId = requestAnimationFrame(tick);
    }
  }
}

// Initial boot + URL query params (?base=E3&strings=4&type=harp&tablet=1)
const initialBase = params.get('base');
const initialType = params.get('type');
const initialStrings = Math.max(1, Math.min(defaultSettings.maxStrings ?? 9, Number(params.get('strings')) || 1));

function syncRackLayout() {
  rack.layoutStrings({ compactHeight: window.innerHeight <= 460 });
}

if (initialBase && BASE_STRINGS.some((s) => s.id === initialBase)) {
  rack.getSelected().setBaseString(initialBase);
} else if (initialType === 'bass') {
  rack.getSelected().setBaseString('G2');
}
if (initialType && STRING_TYPES.some((t) => t.id === initialType)) {
  rack.setStringType(initialType);
}
for (let i = 1; i < initialStrings; i += 1) {
  rack.addString({ stringType: rack.defaultType });
}
syncRackLayout();

applyTabletMode(tabletMode);
updateDwellUi();
updateSoundUi();
updateProfileUi();
updatePitchUi(rack.getSelected());
requestRender();

window.addEventListener('resize', () => {
  syncRackLayout();
  renderer.resize();
  syncStringRailControls();
  requestRender();
});

window.__airGuitar = {
  getState: () => ({
    mode,
    tabletMode,
    soundEnabled: stringAudio.enabled,
    stringCount: rack.strings.length,
    maxStrings: rack.maxStrings,
    verticalOffset: rack.verticalOffset,
    selectedType: rack.getSelected().stringType.id,
    pitch: rack.getSelected().getPitch(),
    strings: rack.strings.map((s) => ({ id: s.id, type: s.stringType.id, note: s.getPitch().label })),
    totalPlucks: rack.getTotalPluckCount(),
    dwellMs,
  }),
};
