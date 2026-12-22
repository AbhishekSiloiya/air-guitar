/* Classic Web Worker for off-thread MediaPipe Hand Landmarker inference.
 * Zero-build: runs directly on GitHub Pages with both MediaStreamTrackProcessor
 * ('direct' zero-copy stream) and single-in-flight ImageBitmap ('copy') routes.
 */
const VISION_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let landmarker = null;
let idle = false;
let clockShift = 0;
let numHands = 2;
let sentTs = 0;
let firstStreamTs = 0;
let proven = false;
let glCanvas = null;

async function createLandmarker({ isMobile = false, hands = 2 }) {
  const mod = await import(`${VISION_BASE}/vision_bundle.mjs`);
  const { FilesetResolver, HandLandmarker } = mod;
  const vision = await FilesetResolver.forVisionTasks(`${VISION_BASE}/wasm`);
  if (typeof OffscreenCanvas !== 'undefined') {
    glCanvas = new OffscreenCanvas(1, 1);
  }
  const baseOpts = {
    runningMode: 'VIDEO',
    numHands: hands,
    minHandDetectionConfidence: isMobile ? 0.50 : 0.48,
    minHandPresenceConfidence: isMobile ? 0.45 : 0.42,
    minTrackingConfidence: isMobile ? 0.40 : 0.36,
  };
  try {
    const opts = {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      ...baseOpts,
      ...(glCanvas ? { canvas: glCanvas } : {}),
    };
    return { landmarker: await HandLandmarker.createFromOptions(vision, opts), delegate: 'GPU' };
  } catch {
    return {
      landmarker: await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        ...baseOpts,
      }),
      delegate: 'CPU',
    };
  }
}

async function pumpStream(readable) {
  const reader = readable.getReader();
  try {
    while (true) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) return;
      if (!landmarker || idle) {
        frame.close();
        continue;
      }
      const arrived = performance.now() + clockShift;
      const rawTs = (frame.timestamp || 0) / 1000;
      if (!firstStreamTs) firstStreamTs = rawTs - 1;
      const detectTs = Math.max(sentTs + 1, Math.round(rawTs - firstStreamTs));
      sentTs = detectTs;

      try {
        const t0 = performance.now();
        const result = landmarker.detectForVideo(frame, detectTs);
        const ms = performance.now() - t0;
        postMessage({
          type: 'result',
          landmarks: result.landmarks || [],
          handedness: result.handedness || result.handednesses || [],
          width: frame.displayWidth || frame.codedWidth || 640,
          height: frame.displayHeight || frame.codedHeight || 480,
          ts: rawTs,
          arrived,
          ms,
        });
        proven = true;
      } catch (err) {
        postMessage({ type: proven ? 'stream-error' : 'nostream', why: String(err) });
        return;
      } finally {
        frame.close();
      }
    }
  } catch (err) {
    postMessage({ type: proven ? 'stream-error' : 'nostream', why: String(err) });
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

self.onmessage = async (event) => {
  const m = event.data || {};
  try {
    if (m.type === 'init') {
      clockShift = performance.timeOrigin - (m.timeOrigin || performance.timeOrigin);
      numHands = m.numHands || 2;
      const made = await createLandmarker({ isMobile: Boolean(m.isMobile), hands: numHands });
      landmarker = made.landmarker;
      postMessage({ type: 'ready', delegate: made.delegate });
    } else if (m.type === 'numHands') {
      numHands = m.numHands || 2;
      await landmarker?.setOptions({ numHands });
    } else if (m.type === 'idle') {
      idle = Boolean(m.on);
    } else if (m.type === 'stream') {
      void pumpStream(m.readable);
    } else if (m.type === 'frame') {
      const bitmap = m.bitmap;
      try {
        if (!landmarker) throw new Error('hand landmarker not ready');
        const detectTs = Math.max(sentTs + 1, Math.round(m.t || performance.now()));
        sentTs = detectTs;
        const t0 = performance.now();
        const result = landmarker.detectForVideo(bitmap, detectTs);
        const ms = performance.now() - t0;
        postMessage({
          type: 'result',
          landmarks: result.landmarks || [],
          handedness: result.handedness || result.handednesses || [],
          width: bitmap.width || 640,
          height: bitmap.height || 480,
          t: m.t,
          ms,
        });
      } catch (err) {
        postMessage({ type: 'inference-error', why: String(err) });
      } finally {
        bitmap?.close?.();
      }
    }
  } catch (err) {
    postMessage({ type: 'failed', why: String(err) });
  }
};
