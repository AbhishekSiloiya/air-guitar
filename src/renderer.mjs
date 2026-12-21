import { buildFretMarkers } from './music.mjs';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Retina Canvas renderer for the single-string Air Guitar stage.
 * Keeps mobile/tablet rendering fast via dynamic DPR and zero heavy blur filters.
 */
export class StringStageRenderer {
  constructor(canvas, { isMobile = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMobile = isMobile;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.trails = new Map(); // id -> Array<{ x, y, age }>
    this.resize();
  }

  setMobile(isMobile) {
    this.isMobile = Boolean(isMobile);
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const maxDpr = this.isMobile ? 1.25 : 2;
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  addTrailPoint(id, x, y, nowMs) {
    let list = this.trails.get(id);
    if (!list) {
      list = [];
      this.trails.set(id, list);
    }
    const last = list[list.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) > 0.0025) {
      list.push({ x, y, t: nowMs });
    }
    const cutoff = nowMs - 220;
    while (list.length > 0 && list[0].t < cutoff) list.shift();
    if (list.length > 18) list.splice(0, list.length - 18);
  }

  pruneTrails(activeIds, nowMs) {
    const cutoff = nowMs - 220;
    for (const [id, list] of [...this.trails.entries()]) {
      while (list.length > 0 && list[0].t < cutoff) list.shift();
      if (!activeIds.has(id) && list.length === 0) {
        this.trails.delete(id);
      }
    }
  }

  render({
    instrument,
    cameraActive = false,
    hands = [],
    hoverBridge = false,
    hoverString = false,
    cursor = null,
    dwell = null,
    nowMs = performance.now(),
  }) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const geo = instrument.getGeometry();
    const pitch = instrument.getPitch();
    const vib = instrument.vibration;

    ctx.clearRect(0, 0, w, h);

    const nutPx = geo.nutX * w;
    const maxPx = geo.maxX * w;
    const bridgePx = geo.bridgeX * w;
    const yPx = geo.y * h;
    const activePx = Math.max(8, bridgePx - nutPx);
    const fullPx = maxPx - nutPx;

    const accent = `hsl(${pitch.hue}, 88%, 68%)`;
    const accentGlow = `hsla(${pitch.hue}, 92%, 62%, 0.42)`;
    const accentSoft = `hsla(${pitch.hue}, 85%, 64%, 0.14)`;

    // 1. Subtle acoustic soundhole / stage aura centered behind the active vibrating length
    const centerActiveX = nutPx + activePx * 0.5;
    const auraRadius = Math.max(120, Math.min(w * 0.34, activePx * 0.62));
    const energyBoost = 1 + vib.energy * 0.35;
    const aura = ctx.createRadialGradient(centerActiveX, yPx, 10, centerActiveX, yPx, auraRadius * energyBoost);
    aura.addColorStop(0, `hsla(${pitch.hue}, 90%, 60%, ${cameraActive ? 0.13 + vib.energy * 0.16 : 0.18 + vib.energy * 0.22})`);
    aura.addColorStop(0.55, `hsla(${pitch.hue}, 70%, 38%, ${0.05 + vib.energy * 0.08})`);
    aura.addColorStop(1, 'rgba(6, 10, 22, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(centerActiveX, yPx, auraRadius * energyBoost, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle fretboard / neck rail underneath the full string span
    const neckHalfH = Math.max(28, Math.min(44, h * 0.058));
    const neckGrad = ctx.createLinearGradient(nutPx, yPx - neckHalfH, nutPx, yPx + neckHalfH);
    neckGrad.addColorStop(0, cameraActive ? 'rgba(18, 26, 46, 0.58)' : 'rgba(26, 36, 58, 0.72)');
    neckGrad.addColorStop(0.5, cameraActive ? 'rgba(12, 18, 34, 0.68)' : 'rgba(15, 22, 38, 0.84)');
    neckGrad.addColorStop(1, cameraActive ? 'rgba(18, 26, 46, 0.58)' : 'rgba(26, 36, 58, 0.72)');
    ctx.fillStyle = neckGrad;
    roundRectPath(ctx, nutPx - 14, yPx - neckHalfH, fullPx + 28, neckHalfH * 2, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 206, 250, 0.18)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Active vibrating span tint inside the rail
    ctx.fillStyle = accentSoft;
    roundRectPath(ctx, nutPx, yPx - neckHalfH + 2, activePx, neckHalfH * 2 - 4, 12);
    ctx.fill();

    // 3. Fret / semitone tick markers along the rail
    const frets = buildFretMarkers(instrument.base, instrument.config.minLengthRatio, instrument.config.maxLengthRatio);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const fret of frets) {
      const fx = nutPx + fullPx * fret.ratio;
      const isActiveSide = fx <= bridgePx + 2;
      const isCurrent = fret.midi === pitch.midi;
      const tickH = fret.isKeyAnchor ? neckHalfH * 0.92 : fret.isNatural ? neckHalfH * 0.68 : neckHalfH * 0.42;

      ctx.strokeStyle = isCurrent
        ? `hsl(${fret.hue}, 92%, 72%)`
        : isActiveSide
          ? (fret.isKeyAnchor ? 'rgba(226, 238, 255, 0.46)' : 'rgba(196, 214, 245, 0.24)')
          : 'rgba(160, 180, 210, 0.12)';
      ctx.lineWidth = isCurrent ? 2.5 : fret.isKeyAnchor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(fx, yPx - tickH);
      ctx.lineTo(fx, yPx + tickH);
      ctx.stroke();

      // Label key musical anchors & natural scale notes cleanly without crowding narrow screens.
      const showLabel = w < 640
        ? (fret.semitone === 0 || fret.isOctave || fret.semitone === 7 || fret.semitone === 19 || isCurrent)
        : (fret.isKeyAnchor || fret.isNatural || isCurrent);

      if (showLabel) {
        ctx.font = `${isCurrent ? '700' : '600'} ${isCurrent ? (w < 640 ? 12 : 14) : (w < 640 ? 10 : 11.5)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isCurrent
          ? `hsl(${fret.hue}, 95%, 80%)`
          : isActiveSide
            ? 'rgba(220, 234, 255, 0.72)'
            : 'rgba(165, 182, 210, 0.34)';
        ctx.fillText(fret.semitone === 0 || fret.isOctave ? fret.label : fret.name, fx, yPx + neckHalfH + 18);
      }
    }

    // 4. Inactive / muted dead tail of the string (right of movable bridge)
    if (maxPx - bridgePx > 4) {
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = 'rgba(180, 198, 226, 0.26)';
      ctx.lineWidth = Math.max(1.8, instrument.base.gauge * 0.7);
      ctx.beginPath();
      ctx.moveTo(bridgePx, yPx);
      ctx.lineTo(maxPx, yPx);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Soft pluck zone hint above/below the active string when idle
    if (vib.energy < 0.05 && !instrument.draggingBridge) {
      ctx.save();
      ctx.font = `600 ${w < 640 ? 11 : 12.5}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = hoverString ? 'rgba(232, 244, 255, 0.85)' : 'rgba(198, 214, 242, 0.48)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(cameraActive ? '↕ Sweep finger across string to pluck' : '↕ Swipe or click string to pluck', centerActiveX, yPx - neckHalfH - 12);
      ctx.restore();
    }

    // 6. Crossing ripple bursts
    for (const r of instrument.ripples) {
      const progress = Math.min(1, r.age / r.maxAge);
      const ease = 1 - Math.pow(1 - progress, 3);
      const radius = 14 + ease * (76 + r.velocity * 68);
      const alpha = (1 - progress) * (0.45 + r.velocity * 0.35);
      ctx.strokeStyle = `hsla(${r.hue}, 95%, 74%, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, (1 - progress) * 4.5);
      ctx.beginPath();
      ctx.arc(r.x * w, r.y * h, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 7. Vibrating active string (standing wave with fundamental + 2nd/3rd harmonics)
    const maxAmpPx = instrument.config.waveBaseAmp * h;
    const amp = vib.energy * maxAmpPx * vib.direction;
    const p1 = Math.sin(vib.phase);
    const p2 = Math.sin(vib.phase * 2.02 + 0.3);
    const p3 = Math.sin(vib.phase * 3.04 - 0.2);
    const harmonic2 = Math.sin(2 * Math.PI * vib.pickPos) * 0.34;
    const harmonic3 = Math.sin(3 * Math.PI * vib.pickPos) * 0.16;

    const sampleCount = 72;
    const drawWave = (ampScale, strokeStyle, lineWidth) => {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i <= sampleCount; i += 1) {
        const u = i / sampleCount;
        const x = nutPx + u * activePx;
        const shape =
          Math.sin(Math.PI * u) * p1 +
          Math.sin(2 * Math.PI * u) * p2 * harmonic2 +
          Math.sin(3 * Math.PI * u) * p3 * harmonic3;
        const y = yPx + shape * amp * ampScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    // Motion-blur ghost echoes when vibrating vigorously
    if (vib.energy > 0.04) {
      drawWave(-0.75, `hsla(${pitch.hue}, 90%, 70%, ${(vib.energy * 0.22).toFixed(3)})`, instrument.base.gauge + 6);
      drawWave(1.0, accentGlow, instrument.base.gauge + (hoverString ? 10 : 7));
    } else if (hoverString) {
      drawWave(0, accentGlow, instrument.base.gauge + 8);
    }

    // Wound-string metallic core highlight
    const stringGrad = ctx.createLinearGradient(nutPx, yPx, bridgePx, yPx);
    stringGrad.addColorStop(0, '#f8fbff');
    stringGrad.addColorStop(0.5, accent);
    stringGrad.addColorStop(1, '#fff8ea');
    drawWave(1.0, stringGrad, instrument.base.gauge + (vib.energy > 0.05 ? 0.6 : 0));

    // Crisp bright center sheen
    drawWave(1.0, 'rgba(255, 255, 255, 0.75)', Math.max(1.1, instrument.base.gauge * 0.34));

    // 8. Left fixed nut anchor
    const nutH = neckHalfH + 10;
    const nutGrad = ctx.createLinearGradient(nutPx - 8, yPx - nutH, nutPx + 8, yPx + nutH);
    nutGrad.addColorStop(0, '#f4d9a6');
    nutGrad.addColorStop(0.5, '#c79e5e');
    nutGrad.addColorStop(1, '#6f532a');
    ctx.fillStyle = nutGrad;
    roundRectPath(ctx, nutPx - 9, yPx - nutH, 18, nutH * 2, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 240, 210, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Small fixed end anchor label
    ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(220, 232, 252, 0.52)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('Nut', nutPx, yPx + nutH + 8);

    // 9. Right movable bridge / tuning slider handle (big, unmistakable target!)
    const isGrabbed = instrument.draggingBridge;
    const handleR = isGrabbed ? 27 : hoverBridge ? 25 : 22;

    if (hoverBridge || isGrabbed) {
      ctx.fillStyle = `hsla(${pitch.hue}, 95%, 68%, 0.25)`;
      ctx.beginPath();
      ctx.arc(bridgePx, yPx, handleR + 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vertical sliding saddle bar behind the knob
    ctx.fillStyle = isGrabbed ? accent : '#e9f1ff';
    roundRectPath(ctx, bridgePx - 5, yPx - neckHalfH - 12, 10, (neckHalfH + 12) * 2, 5);
    ctx.fill();

    // Main circular grab handle
    ctx.fillStyle = isGrabbed ? `hsl(${pitch.hue}, 92%, 72%)` : '#111b30';
    ctx.strokeStyle = isGrabbed ? '#ffffff' : accent;
    ctx.lineWidth = isGrabbed ? 3.5 : 3;
    ctx.beginPath();
    ctx.arc(bridgePx, yPx, handleR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Left/right arrows inside knob so affordance is instant with zero reading
    ctx.strokeStyle = isGrabbed ? '#0a1220' : '#f4f8ff';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bridgePx - 9, yPx);
    ctx.lineTo(bridgePx - 4, yPx - 5);
    ctx.moveTo(bridgePx - 9, yPx);
    ctx.lineTo(bridgePx - 4, yPx + 5);
    ctx.moveTo(bridgePx + 9, yPx);
    ctx.lineTo(bridgePx + 4, yPx - 5);
    ctx.moveTo(bridgePx + 9, yPx);
    ctx.lineTo(bridgePx + 4, yPx + 5);
    ctx.stroke();

    // Label below knob
    ctx.font = `700 ${w < 640 ? 10.5 : 11.5}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = isGrabbed || hoverBridge ? '#ffffff' : accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(isGrabbed ? `${pitch.label} · ${Math.round(pitch.lengthRatio * 100)}%` : 'Drag to tune', bridgePx, yPx - neckHalfH - 18);

    // 10. Pointer / fingertip comet trails
    for (const list of this.trails.values()) {
      if (list.length < 2) continue;
      for (let i = 1; i < list.length; i += 1) {
        const a = list[i - 1];
        const b = list[i];
        const age = Math.min(1, (nowMs - b.t) / 220);
        const alpha = (1 - age) * 0.65;
        ctx.strokeStyle = `hsla(${pitch.hue}, 95%, 78%, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, (1 - age) * 6.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
    }

    // 11. Subtle hand skeletons & pinch rings in Camera mode
    if (cameraActive && hands.length > 0) {
      for (const hand of hands) {
        const pts = hand.landmarks;
        ctx.strokeStyle = 'rgba(195, 224, 255, 0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (const [i, j] of HAND_CONNECTIONS) {
          ctx.moveTo(pts[i].x * w, pts[i].y * h);
          ctx.lineTo(pts[j].x * w, pts[j].y * h);
        }
        ctx.stroke();

        // Fingertip pluck orb
        ctx.fillStyle = hand.pinching ? accent : '#ffffff';
        ctx.strokeStyle = hand.pinching ? '#ffffff' : accent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(hand.tip.x * w, hand.tip.y * h, hand.pinching ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pinch ring
        if (hand.pinch) {
          ctx.strokeStyle = accent;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(hand.pinch.x * w, hand.pinch.y * h, 19, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 12. Circular dwell-to-click ring on UI buttons (Globe v1.2.0 learning)
    if (cameraActive && cursor?.visible && dwell && dwell.progress > 0.02) {
      const cx = cursor.x * w;
      const cy = cursor.y * h;
      const ringR = 24;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = dwell.paused ? '#f9d478' : '#9ff2cb';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, dwell.progress));
      ctx.stroke();
    }
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
