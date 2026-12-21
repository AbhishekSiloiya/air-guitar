import { settings as defaultSettings } from '../config.mjs';
import { stringAudio } from './audio.mjs';
import {
  CALIBRATION_PRESETS,
  HandCalibrator,
  buildCalibratedSettings,
  loadSavedCalibration,
  saveCalibration,
} from './calibration.mjs';
import { isMobileDevice, loadHandLandmarker, recommendedVideoConstraints, cameraFrame } from './camera.mjs';
import { AirStringController } from './gestures.mjs';
import { BASE_STRINGS } from './music.mjs';
import { StringStageRenderer } from './renderer.mjs';
import { StringInstrument } from './strings.mjs';

const DWELL_STORAGE_KEY = 'air-guitar-dwell-ms-v1';

// DOM references
const stageEl = document.getElementById('stage');
const videoEl = document.getElementById('video');
const canvasEl = document.getElementById('stage-canvas');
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

const noteCardEl = document.getElementById('note-card');
const noteLetterEl = document.getElementById('note-letter');
const noteFlatEl = document.getElementById('note-flat');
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

// Query params for easy sharing/testing: ?base=E3&tablet=1
const params = new URLSearchParams(window.location.search);
const mobileEnv = isMobileDevice();
let tabletMode = params.get('tablet') === '1' || mobileEnv;

// Core engines
let activeProfile = loadSavedCalibration();
let activeSettings = buildCalibratedSettings(activeProfile);
const instrument = new StringInstrument(activeSettings);
const renderer = new StringStageRenderer(canvasEl, { isMobile: mobileEnv });
const airController = new AirStringController(activeSettings, { tabletMode });
const calibrator = new HandCalibrator();

// Runtime state
let mode = 'touch'; // 'touch' | 'camera'
let cameraStream = null;
let handLandmarker = null;
let cameraLoading = false;
let calibrating = false;
let lastDetectAt = 0;
let lastVideoTime = -1;
let lastHands = [];
let lastCursor = null;
let hoverBridge = false;
let hoverString = false;
let activeTouchDragIds = new Map(); // pointerId -> 'bridge' | 'pluck'
let rafId = null;
let lastFrameMs = performance.now();
let pulseTimeout = null;

// Separate UI dwell state (Globe bug #9 learning: never share with string state!)
let dwellMs = loadDwellMs();
let dwellTarget = null;
let dwellStartedAt = 0;
let dwellGraceAt = 0;
let dwellElapsedBeforePause = 0;
let dwellCooldownUntil = 0;
let hoveredUiBtn = null;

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

function updatePitchUi() {
  const p = instrument.getPitch();
  document.documentElement.style.setProperty('--note-hue', String(p.hue));
  noteLetterEl.textContent = p.label;
  if (p.flatHint) {
    noteFlatEl.textContent = `/ ${p.flatHint}${p.octave}`;
    noteFlatEl.hidden = false;
  } else {
    noteFlatEl.hidden = true;
  }
  noteFreqEl.textContent = `${p.rawFreq.toFixed(1)} Hz`;
  noteLengthEl.textContent = `${Math.round(p.lengthRatio * 100)}% length`;
  if (Math.abs(p.cents) <= 4) {
    noteCentsEl.textContent = 'In tune';
  } else {
    noteCentsEl.textContent = `${p.cents > 0 ? '+' : ''}${p.cents}¢`;
  }
  for (const btn of presetBtns) {
    const active = btn.dataset.base === instrument.base.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function showPluckFeedback(ev) {
  const pct = Math.round(ev.velocity * 100);
  strengthFillEl.style.width = `${pct}%`;
  strengthLabelEl.textContent = ev.velocity >= 0.72 ? 'Loud pluck' : ev.velocity >= 0.42 ? 'Medium' : 'Soft pluck';

  noteCardEl.classList.remove('pulse');
  // Force quick restart of visual pulse.
  void noteCardEl.offsetWidth;
  noteCardEl.classList.add('pulse');
  clearTimeout(pulseTimeout);
  pulseTimeout = setTimeout(() => noteCardEl.classList.remove('pulse'), 190);

  if (stringAudio.enabled) {
    stringAudio.playPluck(ev);
    soundHintEl.hidden = true;
    setStatus(`Played ${ev.label} (${ev.freq.toFixed(1)} Hz)`);
  } else {
    soundHintEl.hidden = false;
    setStatus(`Plucked ${ev.label} — enable sound to hear it!`);
  }
  requestRender();
}

// ---------------------------------------------------------------------------
// Canvas pointer / touch interaction (works alongside Camera mode as fallback)
// ---------------------------------------------------------------------------
function canvasNormPoint(event) {
  const rect = canvasEl.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / Math.max(1, rect.width),
    y: (event.clientY - rect.top) / Math.max(1, rect.height),
  };
}

function updateCursorStyle(pt) {
  const aspect = renderer.width / Math.max(1, renderer.height);
  hoverBridge = instrument.isOverBridge(pt, aspect);
  const geo = instrument.getGeometry();
  hoverString = !hoverBridge && pt.x >= geo.nutX && pt.x <= geo.bridgeX && Math.abs(pt.y - geo.y) <= 0.085;
  canvasEl.classList.toggle('hover-bridge', hoverBridge && !instrument.draggingBridge);
  canvasEl.classList.toggle('dragging-bridge', instrument.draggingBridge);
}

canvasEl.addEventListener('pointerdown', (event) => {
  if (calibrating) return;
  const pt = canvasNormPoint(event);
  const aspect = renderer.width / Math.max(1, renderer.height);
  canvasEl.setPointerCapture?.(event.pointerId);

  if (instrument.isOverBridge(pt, aspect)) {
    activeTouchDragIds.set(event.pointerId, 'bridge');
    instrument.startBridgeDrag(`ptr-${event.pointerId}`, pt);
    updatePitchUi();
    setStatus('Slide left for higher pitch, right for lower.');
    requestRender();
    return;
  }

  activeTouchDragIds.set(event.pointerId, 'pluck');
  renderer.addTrailPoint(`ptr-${event.pointerId}`, pt.x, pt.y, performance.now());

  // Convenience: clicking directly on the string body also plucks cleanly!
  const geo = instrument.getGeometry();
  const nearString = pt.x >= geo.nutX && pt.x <= geo.bridgeX && Math.abs(pt.y - geo.y) <= 0.05;
  if (nearString) {
    const pickPos = (pt.x - geo.nutX) / Math.max(1e-4, geo.activeSpan);
    const ev = instrument.triggerPluck({ velocity: 0.72, pickPos, direction: 1, timestampMs: performance.now() });
    showPluckFeedback(ev);
    instrument.updatePointer(`ptr-${event.pointerId}`, pt, performance.now(), { locked: true });
  } else {
    instrument.updatePointer(`ptr-${event.pointerId}`, pt, performance.now());
  }
  requestRender();
});

canvasEl.addEventListener('pointermove', (event) => {
  const pt = canvasNormPoint(event);
  const role = activeTouchDragIds.get(event.pointerId);
  const now = performance.now();

  if (role === 'bridge') {
    instrument.moveBridgeDrag(`ptr-${event.pointerId}`, pt);
    updatePitchUi();
    updateCursorStyle(pt);
    requestRender();
    return;
  }

  updateCursorStyle(pt);
  if (role === 'pluck') {
    renderer.addTrailPoint(`ptr-${event.pointerId}`, pt.x, pt.y, now);
    const ev = instrument.updatePointer(`ptr-${event.pointerId}`, pt, now, {
      locked: calibrating,
    });
    if (ev) showPluckFeedback(ev);
    requestRender();
  }
});

function releasePointer(event) {
  const role = activeTouchDragIds.get(event.pointerId);
  if (role === 'bridge') {
    const snapped = instrument.endBridgeDrag(`ptr-${event.pointerId}`, { snap: true });
    updatePitchUi();
    if (snapped) setStatus(`Tuned to ${snapped.label} (${snapped.freq.toFixed(1)} Hz)`);
  }
  activeTouchDragIds.delete(event.pointerId);
  instrument.dropPointer(`ptr-${event.pointerId}`);
  canvasEl.classList.remove('dragging-bridge');
  requestRender();
}

canvasEl.addEventListener('pointerup', releasePointer);
canvasEl.addEventListener('pointercancel', releasePointer);
canvasEl.addEventListener('pointerleave', () => {
  hoverBridge = false;
  hoverString = false;
  canvasEl.classList.remove('hover-bridge');
  requestRender();
});

// ---------------------------------------------------------------------------
// Buttons & keyboard accessibility
// ---------------------------------------------------------------------------
soundToggleBtn.addEventListener('click', () => {
  const next = !stringAudio.enabled;
  stringAudio.setEnabled(next);
  updateSoundUi();
  if (next) {
    const ev = instrument.triggerPluck({ velocity: 0.56, pickPos: 0.44 });
    showPluckFeedback(ev);
  } else {
    setStatus('Sound muted.');
  }
});

pluckBtn.addEventListener('click', () => {
  const ev = instrument.triggerPluck({ velocity: 0.78, pickPos: 0.42 });
  showPluckFeedback(ev);
});

resetBtn.addEventListener('click', () => {
  instrument.reset();
  updatePitchUi();
  strengthFillEl.style.width = '0%';
  strengthLabelEl.textContent = 'Pluck to hear';
  setStatus(`Reset to open ${instrument.base.fullLabel}.`);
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
    const pitch = instrument.setBaseString(btn.dataset.base);
    updatePitchUi();
    if (stringAudio.enabled) {
      const ev = instrument.triggerPluck({ velocity: 0.65, pickPos: 0.45 });
      showPluckFeedback(ev);
    } else {
      setStatus(`Open string set to ${pitch.label}.`);
    }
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
  instrument.config = activeSettings;
  airController.setConfig(activeSettings);
  updateProfileUi();
  closeCalibration(`Applied "${profile.label}" preset.`);
}

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (event.code === 'Space') {
    event.preventDefault();
    const ev = instrument.triggerPluck({ velocity: 0.78, pickPos: 0.42 });
    showPluckFeedback(ev);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    const p = instrument.shiftSemitone(1);
    updatePitchUi();
    setStatus(`Shorter string → ${p.label} (${p.freq.toFixed(1)} Hz)`);
    requestRender();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    const p = instrument.shiftSemitone(-1);
    updatePitchUi();
    setStatus(`Longer string → ${p.label} (${p.freq.toFixed(1)} Hz)`);
    requestRender();
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    const idx = BASE_STRINGS.findIndex((s) => s.id === instrument.base.id);
    const nextIdx = Math.max(0, Math.min(BASE_STRINGS.length - 1, idx + (event.key === 'ArrowUp' ? 1 : -1)));
    instrument.setBaseString(BASE_STRINGS[nextIdx].id);
    updatePitchUi();
    setStatus(`Open string: ${instrument.base.fullLabel}`);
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
    setStatus(activeProfile ? 'Camera ready! Sweep to pluck or pinch the bridge.' : 'Camera ready! Map hands or start playing.');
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
  lastHands = [];
  lastCursor = null;
  clearDwell();
  airController.reset();
  instrument.prunePointers(new Set());
  calOverlayEl.hidden = true;
  calibrating = false;

  modeTouchBtn.classList.add('active');
  modeTouchBtn.setAttribute('aria-pressed', 'true');
  modeCameraBtn.classList.remove('active');
  modeCameraBtn.setAttribute('aria-pressed', 'false');
  gestureStripEl.hidden = true;
  gestureToolbarEl.hidden = true;
  tabletToggleBtn.hidden = !(mobileEnv || params.get('tablet') === '1');
  setStatus('Touch mode ready — swipe the string or drag the bridge!');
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
  const vx = normX * window.innerWidth;
  const vy = normY * window.innerHeight;
  const pad = tabletMode ? 14 : 10;
  const buttons = document.querySelectorAll('button:not(:disabled)');
  for (const btn of buttons) {
    if (btn.offsetParent === null) continue;
    const r = btn.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (vx >= r.left - pad && vx <= r.right + pad && vy >= r.top - pad && vy <= r.bottom + pad) {
      return btn;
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
      // Returned within grace window — resume smoothly instead of resetting!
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
    // Brief wobble off button: pause ring for 350ms grace window.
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
// Main render / animation loop (sleeps cleanly when idle in Touch mode!)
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

  if (mode === 'camera' && handLandmarker && videoEl.readyState >= 2) {
    const detectInterval = mobileEnv || tabletMode ? 50 : 25; // ~20Hz mobile, ~40Hz desktop
    if (videoEl.currentTime !== lastVideoTime && nowMs - lastDetectAt >= detectInterval) {
      lastVideoTime = videoEl.currentTime;
      lastDetectAt = nowMs;
      const result = handLandmarker.detectForVideo(videoEl, nowMs);
      const frame = cameraFrame(result, videoEl.videoWidth || 640, videoEl.videoHeight || 480, nowMs);

      if (calibrating) {
        const cal = calibrator.update(frame);
        updateCalibrationUi(cal);
        if (cal.step === 'done' && cal.profile) {
          applyProfile(cal.profile);
        }
      } else {
        const tracked = airController.step(frame);
        lastHands = tracked.hands;
        lastCursor = tracked.cursor;
        dwellState = updateUiDwell(lastCursor, nowMs);
        const aspect = renderer.width / Math.max(1, renderer.height);

        const activeTipIds = new Set();
        for (const tip of tracked.pluckTips) {
          activeTipIds.add(tip.id);
          renderer.addTrailPoint(tip.id, tip.x, tip.y, nowMs);

          // Handle pinch-and-drag on the movable bridge independently of UI dwell
          if (tip.pinching && tip.pinchPoint && !dwellState.overUi) {
            if (!instrument.draggingBridge && instrument.isOverBridge(tip.pinchPoint, aspect)) {
              instrument.startBridgeDrag(tip.id, tip.pinchPoint);
              updatePitchUi();
            } else if (instrument.dragOwner === tip.id) {
              instrument.moveBridgeDrag(tip.id, tip.pinchPoint);
              updatePitchUi();
            }
          } else if (instrument.dragOwner === tip.id) {
            const snapped = instrument.endBridgeDrag(tip.id, { snap: true });
            updatePitchUi();
            if (snapped) setStatus(`Tuned to ${snapped.label} (${snapped.freq.toFixed(1)} Hz)`);
          }

          // String pluck crossing (locked while hovering HUD buttons!)
          const ev = instrument.updatePointer(tip.id, { x: tip.x, y: tip.y }, nowMs, {
            locked: dwellState.overUi || instrument.dragOwner === tip.id,
          });
          if (ev) showPluckFeedback(ev);
        }

        // Preserve any active touch/mouse pointers while pruning lost hands
        for (const pid of activeTouchDragIds.keys()) activeTipIds.add(`ptr-${pid}`);
        instrument.prunePointers(activeTipIds);
        renderer.pruneTrails(activeTipIds, nowMs);
      }
    } else if (lastCursor) {
      dwellState = updateUiDwell(lastCursor, nowMs);
    }
  } else {
    const activeIds = new Set([...activeTouchDragIds.keys()].map((pid) => `ptr-${pid}`));
    renderer.pruneTrails(activeIds, nowMs);
  }

  const stillAnimating = instrument.stepAnimation(dt);
  renderer.render({
    instrument,
    cameraActive: mode === 'camera',
    hands: lastHands,
    hoverBridge,
    hoverString,
    cursor: lastCursor,
    dwell: dwellState,
    nowMs,
  });

  if (mode === 'camera' || stillAnimating || renderer.trails.size > 0) {
    rafId = requestAnimationFrame(tick);
  }
}

// Initial boot
const initialBase = params.get('base');
if (initialBase && BASE_STRINGS.some((s) => s.id === initialBase)) {
  instrument.setBaseString(initialBase);
}
applyTabletMode(tabletMode);
updateDwellUi();
updateSoundUi();
updateProfileUi();
updatePitchUi();
requestRender();

window.addEventListener('resize', () => {
  renderer.resize();
  requestRender();
});

// Expose lightweight read-only debug handle for local browser verification
window.__airGuitar = {
  getState: () => ({
    mode,
    tabletMode,
    soundEnabled: stringAudio.enabled,
    pitch: instrument.getPitch(),
    baseId: instrument.base.id,
    pluckCount: instrument.pluckCount,
    geometry: instrument.getGeometry(),
    dwellMs,
  }),
};
