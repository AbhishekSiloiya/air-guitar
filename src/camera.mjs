const visionBase = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const model = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function isMobileDevice(env = typeof window !== 'undefined' ? window : null) {
  if (!env) return false;
  const ua = env.navigator?.userAgent ?? '';
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua)) return true;
  if (env.matchMedia?.('(pointer: coarse)').matches) return true;
  const touchPoints = env.navigator?.maxTouchPoints ?? 0;
  // iPadOS can report a desktop Mac user agent, including with a trackpad attached.
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  const minSide = Math.min(env.innerWidth || 9999, env.innerHeight || 9999);
  return touchPoints > 0 && minSide <= 1024;
}

export function recommendedVideoConstraints(mobile = isMobileDevice()) {
  if (mobile) {
    return {
      facingMode: 'user',
      width: { ideal: 640, max: 640 },
      height: { ideal: 480, max: 480 },
      frameRate: { ideal: 60, max: 60 },
    };
  }
  // 640x480 with 60fps request cuts GPU upload & motion blur cleanly.
  return {
    facingMode: 'user',
    width: { ideal: 640, max: 960 },
    height: { ideal: 480, max: 720 },
    frameRate: { ideal: 60, max: 60 },
  };
}

/**
 * Negotiate a 60fps mode (if available) and cap indoor manual shutter at 16ms
 * (raising ISO first, lengthening shutter only as last resort) to kill fast-hand
 * motion blur on Android tablets like Tab S7.
 */
export async function tuneCamera(track, video, { getHandPoints = () => [], onSummary = () => {} } = {}) {
  const caps = track.getCapabilities?.() ?? {};
  const fastest = Math.round(caps.frameRate?.max ?? 0);
  if (fastest >= 50 && (track.getSettings?.().frameRate ?? 0) < 50) {
    await track.applyConstraints({
      frameRate: { min: 50 },
      height: { min: 480, ideal: 720 },
    }).catch(() => {});
  }
  const set = track.getSettings?.() ?? {};
  const baseNote = `${set.width ?? '?'}×${set.height ?? '?'} @${Math.round(set.frameRate ?? 0)}${fastest ? ` (max ${fastest})` : ''}`;
  const tryAdv = (adv) => track.applyConstraints({ advanced: [adv] }).then(() => true, () => false);
  if (caps.focusMode?.includes?.('continuous')) await tryAdv({ focusMode: 'continuous' });

  if (!caps.exposureMode?.includes?.('manual') || !caps.exposureTime || !caps.iso) {
    return { summary: `${baseNote} · auto-exp`, stop() {} };
  }

  const FRAME_MAX = 330; // 33ms in 100µs units
  const clampTo = (v, r) => Math.max(r.min, Math.min(r.max, v));
  let shutter = clampTo(160, caps.exposureTime); // 16ms cap stops smear on fast strums
  let iso = clampTo(400, caps.iso);
  const applyExp = () => tryAdv({ exposureMode: 'manual', exposureTime: shutter, iso });
  if (!(await applyExp())) {
    return { summary: `${baseNote} · shutter fixed`, stop() {} };
  }

  let eyeCtx = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    eyeCtx = new OffscreenCanvas(16, 16).getContext('2d', { willReadFrequently: true });
  }
  const timer = eyeCtx ? setInterval(() => {
    if (!video.videoWidth || document.hidden) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const pts = getHandPoints() || [];
    const xs = pts.length >= 2 ? pts.map((p) => 1 - p.x) : [0.25, 0.75];
    const ys = pts.length >= 2 ? pts.map((p) => p.y) : [0.25, 0.75];
    const x = Math.max(0, Math.min(...xs));
    const y = Math.max(0, Math.min(...ys));
    const w = Math.max(0.15, Math.min(1, Math.max(...xs)) - x);
    const h = Math.max(0.15, Math.min(1, Math.max(...ys)) - y);
    try {
      eyeCtx.drawImage(video, x * vw, y * vh, w * vw, h * vh, 0, 0, 16, 16);
      const data = eyeCtx.getImageData(0, 0, 16, 16).data;
      let luma = 0;
      for (let i = 0; i < data.length; i += 4) luma += (data[i] * 2 + data[i + 1] * 5 + data[i + 2]) / 8;
      luma /= data.length / 4;
      const prev = `${shutter}/${iso}`;
      if (luma < 85) {
        if (iso < caps.iso.max) iso = clampTo(iso * 1.35, caps.iso);
        else shutter = Math.min(FRAME_MAX, shutter * 1.25);
      } else if (luma > 150) {
        if (shutter > 160) shutter = Math.max(160, shutter / 1.25);
        else if (iso > caps.iso.min) iso = clampTo(iso / 1.35, caps.iso);
        else shutter = clampTo(shutter / 1.25, caps.exposureTime);
      }
      if (`${shutter}/${iso}` !== prev) {
        void applyExp();
        onSummary(`${baseNote} · shutter ${(shutter / 10).toFixed(0)}ms · ISO ${Math.round(iso)}`);
      }
    } catch { /* ignore transient video frame errors */ }
  }, 1200) : null;

  return {
    summary: `${baseNote} · shutter ${(shutter / 10).toFixed(0)}ms`,
    stop() {
      if (timer) clearInterval(timer);
    },
  };
}

/**
 * Observe distinct video frames using requestVideoFrameCallback when available
 * (falls back gracefully to video.currentTime).
 */
export function createCameraFrameObserver(video) {
  let stopped = false;
  let seq = 0;
  let taken = -1;
  let lastTime = NaN;
  let lastW = 0;
  let lastH = 0;
  let cbId = 0;
  let lastCaptureTime = NaN;
  const supported =
    typeof video.requestVideoFrameCallback === 'function' &&
    typeof video.cancelVideoFrameCallback === 'function';

  const onFrame = (_now, meta) => {
    if (stopped) return;
    seq += 1;
    if (Number.isFinite(meta?.captureTime)) lastCaptureTime = meta.captureTime;
    cbId = video.requestVideoFrameCallback(onFrame);
  };
  if (supported) cbId = video.requestVideoFrameCallback(onFrame);

  return {
    observed: supported,
    take() {
      if (stopped || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
      const changed =
        lastW !== video.videoWidth ||
        lastH !== video.videoHeight ||
        (supported ? taken !== seq : lastTime !== video.currentTime);
      if (!changed) return null;
      lastW = video.videoWidth;
      lastH = video.videoHeight;
      taken = seq;
      lastTime = video.currentTime;
      return {
        captureTime: Number.isFinite(lastCaptureTime) ? lastCaptureTime : performance.now(),
      };
    },
    stop() {
      if (stopped) return;
      stopped = true;
      if (supported) video.cancelVideoFrameCallback(cbId);
    },
  };
}

export async function loadHandLandmarker({ isMobile = isMobileDevice(), numHands = 2 } = {}) {
  const { FilesetResolver, HandLandmarker } = await import(visionBase + '/vision_bundle.mjs');
  const vision = await FilesetResolver.forVisionTasks(visionBase + '/wasm');
  const baseOpts = {
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: isMobile ? 0.50 : 0.48,
    minHandPresenceConfidence: isMobile ? 0.45 : 0.42,
    // Slightly lower tracking confidence keeps fast motion-blurred fingers locked mid-strum.
    minTrackingConfidence: isMobile ? 0.40 : 0.36,
  };
  // Prefer GPU delegate (WebGL) for smooth phone/tablet performance, falling back to CPU cleanly.
  try {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: model, delegate: 'GPU' },
      ...baseOpts,
    });
  } catch {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: model, delegate: 'CPU' },
      ...baseOpts,
    });
  }
}

export function cameraFrame(result, width, height, timestampMs) {
  const labels = result.handedness ?? result.handednesses ?? [];
  const observed = result.landmarks.map((landmarks, index) => ({
    label: labels[index]?.[0]?.categoryName?.toLowerCase(),
    landmarks: landmarks.map(({ x, y, z }) => ({ x: 1 - x, y, z })),
  }));
  // Recover two distinct slots when the model briefly returns identical handedness labels.
  const sorted = [...observed].sort((a, b) => a.landmarks[0].x - b.landmarks[0].x);
  const unique = new Set(observed.map(({ label }) => label));
  const validLabels = unique.size === observed.length &&
    observed.every(({ label }) => label === 'left' || label === 'right');
  const hands = (validLabels ? observed : sorted).map(({ label, landmarks }, index) => ({
    id: validLabels ? label : ['left', 'right'][index],
    landmarks,
  }));
  return { timestampMs, width, height, hands };
}
