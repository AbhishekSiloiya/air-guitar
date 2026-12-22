import { buildFretMarkers } from './music.mjs';
import { tabletCanvasDpr } from './tracking.mjs';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Retina Canvas renderer for 1 to 9 adjustable Air Guitar strings.
 * - Alternating vertical fret bands + alternating horizontal string lanes.
 * - Slimmer lane heights & sleek handles as string count climbs to 9.
 * - Top-center drag handle pill for sliding the whole fretboard up and down.
 * - Color-coded dual-hand & multi-finger pluck orbs and comet trails.
 */
export class StringStageRenderer {
  constructor(canvas, { isMobile = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMobile = isMobile;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.trails = new Map(); // id -> { color, points: Array<{ x, y, t }> }
    this.lastMoveHandleRect = null;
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
    const dpr = tabletCanvasDpr(w, h, window.devicePixelRatio || 1, this.isMobile);
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  getMoveHandleRect() {
    return this.lastMoveHandleRect;
  }

  addTrailPoint(id, x, y, nowMs, color = null) {
    let entry = this.trails.get(id);
    if (!entry) {
      entry = { color, points: [] };
      this.trails.set(id, entry);
    }
    if (color) entry.color = color;
    const list = entry.points;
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
    for (const [id, entry] of [...this.trails.entries()]) {
      const list = entry.points;
      while (list.length > 0 && list[0].t < cutoff) list.shift();
      if (!activeIds.has(id) && list.length === 0) {
        this.trails.delete(id);
      }
    }
  }

  render({
    rack,
    cameraActive = false,
    hands = [],
    pluckTips = [],
    hoverBridgeId = null,
    hoverStringId = null,
    hoverMoveHandle = false,
    draggingBoard = false,
    draggingStringId = null,
    cursor = null,
    dwell = null,
    nowMs = performance.now(),
  }) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const strings = rack.strings;
    const count = strings.length;
    const selected = rack.getSelected();

    ctx.clearRect(0, 0, w, h);

    // 1. Fretboard geometry: strictly locked to nominal slot bounds & string count
    // so dragging/swapping strings NEVER changes fretboard width, height, or thickness.
    const firstGeo = strings[0].getGeometry();
    const minYNorm = rack.getSlotY(0);
    const maxYNorm = rack.getSlotY(count - 1);
    const nutPx = firstGeo.nutX * w;
    const maxPx = firstGeo.maxX * w;
    const fullPx = maxPx - nutPx;
    const lanePx = count === 1
      ? Math.max(48, Math.min(68, h * 0.092))
      : Math.max(24, rack.getLaneSpacing() * h);
    const padY = count === 1 ? lanePx * 0.5 : Math.max(17, lanePx * 0.52);
    const boardTop = minYNorm * h - padY;
    const boardBottom = maxYNorm * h + padY;
    const boardH = boardBottom - boardTop;
    const centerY = (boardTop + boardBottom) * 0.5;
    const selPitch = selected.getPitch();

    // Soft ambient glow behind the fretboard
    const auraR = Math.max(150, Math.min(w * 0.42, fullPx * 0.65));
    const maxEnergy = strings.reduce((m, s) => Math.max(m, s.vibration.energy), 0);
    const aura = ctx.createRadialGradient(nutPx + fullPx * 0.5, centerY, 12, nutPx + fullPx * 0.5, centerY, auraR * (1 + maxEnergy * 0.22));
    aura.addColorStop(0, `hsla(${selPitch.hue}, 82%, 58%, ${(cameraActive ? 0.10 : 0.14) + maxEnergy * 0.14})`);
    aura.addColorStop(0.55, 'rgba(30, 42, 74, 0.08)');
    aura.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(nutPx + fullPx * 0.5, centerY, auraR * (1 + maxEnergy * 0.22), 0, Math.PI * 2);
    ctx.fill();

    // Main fretboard container
    const boardGrad = ctx.createLinearGradient(nutPx, boardTop, nutPx, boardBottom);
    boardGrad.addColorStop(0, cameraActive ? 'rgba(15, 22, 40, 0.58)' : 'rgba(20, 29, 48, 0.78)');
    boardGrad.addColorStop(0.5, cameraActive ? 'rgba(10, 15, 28, 0.68)' : 'rgba(12, 18, 32, 0.88)');
    boardGrad.addColorStop(1, cameraActive ? 'rgba(15, 22, 40, 0.58)' : 'rgba(20, 29, 48, 0.78)');
    ctx.fillStyle = boardGrad;
    roundRectPath(ctx, nutPx - 14, boardTop, fullPx + 28, boardH, 16);
    ctx.fill();

    // 2. Alternating vertical fret color columns (warm amber-slate <-> cool teal-glass)
    const frets = buildFretMarkers(selected.base, selected.config.minLengthRatio, selected.config.maxLengthRatio);
    ctx.save();
    roundRectPath(ctx, nutPx, boardTop + 2, fullPx, boardH - 4, 12);
    ctx.clip();

    for (let i = 0; i < frets.length; i += 1) {
      const fCurr = frets[i];
      const fNext = frets[i + 1];
      const xRight = nutPx + fullPx * fCurr.ratio;
      const xLeft = fNext ? nutPx + fullPx * fNext.ratio : nutPx;
      const colW = Math.max(0, xRight - xLeft);
      if (colW < 1) continue;

      const isCurrentCol = fCurr.midi === selPitch.midi;
      if (isCurrentCol) {
        ctx.fillStyle = `hsla(${fCurr.hue}, 82%, 62%, ${cameraActive ? 0.14 : 0.18})`;
      } else if (i % 2 === 0) {
        // Warm subtle slate-gold tint
        ctx.fillStyle = cameraActive ? 'rgba(244, 199, 123, 0.055)' : 'rgba(244, 199, 123, 0.075)';
      } else {
        // Cool subtle teal-blue tint
        ctx.fillStyle = cameraActive ? 'rgba(110, 212, 232, 0.055)' : 'rgba(110, 212, 232, 0.078)';
      }
      ctx.fillRect(xLeft, boardTop + 2, colW, boardH - 4);
    }

    // Subtle alternating horizontal string lanes for instant eye-tracking up to 9 strings
    if (count >= 2) {
      const stripH = Math.max(18, lanePx * 0.92);
      for (let idx = 0; idx < count; idx += 1) {
        const yPx = strings[idx].getGeometry().y * h;
        const isEven = idx % 2 === 0;
        ctx.fillStyle = isEven ? 'rgba(255, 255, 255, 0.032)' : 'rgba(4, 10, 22, 0.14)';
        ctx.fillRect(nutPx, yPx - stripH * 0.5, fullPx, stripH);
      }
    }
    ctx.restore();

    // Crisp outer border around the fretboard
    ctx.strokeStyle = draggingBoard ? '#9ff2cb' : 'rgba(180, 206, 250, 0.24)';
    ctx.lineWidth = draggingBoard ? 2 : 1.2;
    roundRectPath(ctx, nutPx - 14, boardTop, fullPx + 28, boardH, 16);
    ctx.stroke();

    // 3. Slim vertical fret tick lines & scale note labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const fret of frets) {
      const fx = nutPx + fullPx * fret.ratio;
      const isCurrent = fret.midi === selPitch.midi;
      ctx.strokeStyle = isCurrent
        ? `hsla(${fret.hue}, 92%, 72%, 0.82)`
        : fret.isKeyAnchor
          ? 'rgba(232, 242, 255, 0.36)'
          : fret.isNatural
            ? 'rgba(196, 214, 245, 0.18)'
            : 'rgba(160, 180, 210, 0.10)';
      ctx.lineWidth = isCurrent ? 1.8 : fret.isKeyAnchor ? 1.15 : 0.75;
      ctx.beginPath();
      ctx.moveTo(fx, boardTop + 4);
      ctx.lineTo(fx, boardBottom - 4);
      ctx.stroke();

      const showLabel = w < 640
        ? (fret.semitone === 0 || fret.isOctave || fret.semitone === 7 || fret.semitone === 19 || isCurrent)
        : (fret.isKeyAnchor || fret.isNatural || isCurrent);

      if (showLabel && h >= 460) {
        ctx.font = `${isCurrent ? '700' : '600'} ${isCurrent ? (w < 640 ? 11 : 12.5) : (w < 640 ? 9 : 10.5)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isCurrent
          ? `hsl(${fret.hue}, 95%, 80%)`
          : 'rgba(218, 232, 255, 0.65)';
        ctx.fillText(fret.semitone === 0 || fret.isOctave ? fret.label : fret.name, fx, boardBottom + 8);
      }
    }

    // 4. Top-center draggable handle pill to move the entire fretboard up & down
    const moveW = Math.min(138, Math.max(96, fullPx * 0.18));
    const moveH = h < 460 ? 20 : 24;
    const moveX = nutPx + fullPx * 0.5 - moveW / 2;
    const moveY = boardTop - moveH - 6;
    this.lastMoveHandleRect = { x: moveX, y: moveY, w: moveW, h: moveH };

    if (h >= 460) {
      ctx.fillStyle = draggingBoard || hoverMoveHandle ? 'rgba(26, 62, 72, 0.96)' : 'rgba(13, 21, 38, 0.86)';
      ctx.strokeStyle = draggingBoard || hoverMoveHandle ? '#9ff2cb' : 'rgba(180, 206, 250, 0.30)';
      ctx.lineWidth = draggingBoard || hoverMoveHandle ? 1.8 : 1;
      roundRectPath(ctx, moveX, moveY, moveW, moveH, moveH / 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = draggingBoard || hoverMoveHandle ? '#9ff2cb' : 'rgba(214, 228, 250, 0.78)';
      ctx.fillText(draggingBoard ? '↕ Moving frets…' : '↕ Move frets', moveX + moveW / 2, moveY + moveH / 2 + 0.5);
    }

    // 5. Shared left brass nut bar
    const nutGrad = ctx.createLinearGradient(nutPx - 7, boardTop - 4, nutPx + 7, boardBottom + 4);
    nutGrad.addColorStop(0, '#f4d9a6');
    nutGrad.addColorStop(0.5, '#c79e5e');
    nutGrad.addColorStop(1, '#6f532a');
    ctx.fillStyle = nutGrad;
    roundRectPath(ctx, nutPx - 7, boardTop - 4, 14, boardH + 8, 6);
    ctx.fill();

    // Subtle vertical glide guide when holding/dragging an individual string
    if (draggingStringId) {
      const yBounds = count === 1
        ? rack.getStringYBounds()
        : { min: minYNorm, max: maxYNorm };
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = 'rgba(159, 242, 203, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nutPx - 14, yBounds.min * h);
      ctx.lineTo(nutPx - 14, yBounds.max * h);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Render each string row independently (scales sleekly 1 -> 9 strings)
    const handleRBase = count === 1 ? 20 : count <= 3 ? 15 : count <= 5 ? 12.5 : count <= 7 ? 10.5 : 9.5;
    const maxAmpPx = Math.min(selected.config.waveBaseAmp * h, count === 1 ? h * 0.048 : Math.max(8.5, lanePx * 0.34));
    const badgeW = count >= 7 ? 56 : count >= 5 ? 60 : 68;
    const badgeH = count === 1 ? 26 : Math.min(24, Math.max(18, lanePx * 0.68));

    // Render non-dragged strings first, then the held string on top so swaps glide cleanly.
    const drawOrder = draggingStringId
      ? [
          ...strings.filter((s) => s.id !== draggingStringId),
          ...strings.filter((s) => s.id === draggingStringId),
        ]
      : strings;

    for (let idx = 0; idx < drawOrder.length; idx += 1) {
      const inst = drawOrder[idx];
      const isSelected = inst.id === selected.id;
      const isHoverBridge = inst.id === hoverBridgeId;
      const isHoverString = inst.id === hoverStringId;
      const geo = inst.getGeometry();
      const pitch = inst.getPitch();
      const vib = inst.vibration;
      const type = inst.stringType;
      const yPx = geo.y * h;
      const bridgePx = geo.bridgeX * w;
      const activePx = Math.max(8, bridgePx - nutPx);
      const gauge = Math.max(1.6, inst.base.gauge * type.gaugeMult * (count >= 7 ? 0.72 : count >= 5 ? 0.82 : 0.96));
      const strokeColor = type.id === 'acoustic'
        ? `hsl(${pitch.hue}, 88%, 68%)`
        : type.tintHex;
      const glowColor = type.id === 'acoustic'
        ? `hsla(${pitch.hue}, 92%, 62%, 0.42)`
        : hexToRgba(type.tintHex, 0.42 * Math.min(1.2, type.glowStrength));

      // Selected lane highlight strip
      if (isSelected && count > 1) {
        const selH = Math.min(22, Math.max(16, lanePx * 0.82));
        ctx.fillStyle = hexToRgba(type.tintHex, 0.14);
        roundRectPath(ctx, nutPx + 6, yPx - selH * 0.5, fullPx - 10, selH, 8);
        ctx.fill();
      }

      // Inactive dead tail right of movable bridge
      if (maxPx - bridgePx > 4) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(180, 198, 226, 0.22)';
        ctx.lineWidth = Math.max(1.3, gauge * 0.62);
        ctx.beginPath();
        ctx.moveTo(bridgePx, yPx);
        ctx.lineTo(maxPx, yPx);
        ctx.stroke();
        ctx.restore();
      }

      // Crossing ripple bursts on this string
      for (const r of inst.ripples) {
        const progress = Math.min(1, r.age / r.maxAge);
        const ease = 1 - Math.pow(1 - progress, 3);
        const radius = 8 + ease * ((count === 1 ? 72 : 34) + r.velocity * (count === 1 ? 60 : 28));
        const alpha = (1 - progress) * (0.45 + r.velocity * 0.35);
        ctx.strokeStyle = type.id === 'acoustic'
          ? `hsla(${r.hue}, 95%, 74%, ${alpha.toFixed(3)})`
          : hexToRgba(type.tintHex, alpha);
        ctx.lineWidth = Math.max(1.1, (1 - progress) * (count === 1 ? 4.2 : 2.8));
        ctx.beginPath();
        ctx.arc(r.x * w, r.y * h, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Standing-wave vibration path
      const amp = vib.energy * maxAmpPx * vib.direction;
      const p1 = Math.sin(vib.phase);
      const p2 = Math.sin(vib.phase * 2.02 + 0.3);
      const p3 = Math.sin(vib.phase * 3.04 - 0.2);
      const harmonic2 = Math.sin(2 * Math.PI * vib.pickPos) * 0.34;
      const harmonic3 = Math.sin(3 * Math.PI * vib.pickPos) * 0.16;
      const sampleCount = 36;

      const drawWave = (ampScale, style, lineWidth) => {
        ctx.strokeStyle = style;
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

      if (vib.energy > 0.04) {
        drawWave(-0.7, hexToRgba(type.tintHex, vib.energy * 0.24), gauge + 4.5);
        drawWave(1.0, glowColor, gauge + (isHoverString ? 8.5 : 6));
      } else if (isHoverString || (isSelected && count > 1)) {
        drawWave(0, glowColor, gauge + (isHoverString ? 6 : 3.5));
      }

      const strGrad = ctx.createLinearGradient(nutPx, yPx, bridgePx, yPx);
      strGrad.addColorStop(0, '#f8fbff');
      strGrad.addColorStop(0.5, strokeColor);
      strGrad.addColorStop(1, '#fff8ea');
      drawWave(1.0, strGrad, gauge);
      drawWave(1.0, 'rgba(255, 255, 255, 0.72)', Math.max(0.9, gauge * 0.32));

      // Left badge + big ▲ / ▼ buttons are rendered as real HTML buttons in #string-rail-controls
      // (better touch targets, keyboard accessibility, and automatic 2s Camera dwell support!).

      // Slimmer right movable bridge knob
      const isGrabbed = inst.draggingBridge;
      const handleR = isGrabbed ? handleRBase + 3.5 : isHoverBridge ? handleRBase + 2 : handleRBase;
      if (isHoverBridge || isGrabbed) {
        ctx.fillStyle = hexToRgba(type.tintHex, 0.25);
        ctx.beginPath();
        ctx.arc(bridgePx, yPx, handleR + 8, 0, Math.PI * 2);
        ctx.fill();
      }

      const saddleHalfH = count === 1 ? 34 : Math.max(11, lanePx * 0.44);
      ctx.fillStyle = isGrabbed ? strokeColor : '#e9f1ff';
      roundRectPath(ctx, bridgePx - 3, yPx - saddleHalfH, 6, saddleHalfH * 2, 3);
      ctx.fill();

      ctx.fillStyle = isGrabbed ? strokeColor : '#111b30';
      ctx.strokeStyle = isGrabbed ? '#ffffff' : strokeColor;
      ctx.lineWidth = isGrabbed ? 2.6 : 2;
      ctx.beginPath();
      ctx.arc(bridgePx, yPx, handleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (count <= 7 || isGrabbed || isHoverBridge) {
        const arrow = count === 1 ? 7 : count <= 4 ? 5 : 4;
        ctx.strokeStyle = isGrabbed ? '#0a1220' : '#f4f8ff';
        ctx.lineWidth = count === 1 ? 2.2 : 1.7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(bridgePx - arrow, yPx);
        ctx.lineTo(bridgePx - arrow * 0.35, yPx - arrow * 0.55);
        ctx.moveTo(bridgePx - arrow, yPx);
        ctx.lineTo(bridgePx - arrow * 0.35, yPx + arrow * 0.55);
        ctx.moveTo(bridgePx + arrow, yPx);
        ctx.lineTo(bridgePx + arrow * 0.35, yPx - arrow * 0.55);
        ctx.moveTo(bridgePx + arrow, yPx);
        ctx.lineTo(bridgePx + arrow * 0.35, yPx + arrow * 0.55);
        ctx.stroke();
      }

      if (isGrabbed || isHoverBridge) {
        ctx.font = `700 ${w < 640 ? 10 : 11}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          isGrabbed ? `${pitch.label} · ${Math.round(pitch.lengthRatio * 100)}%` : 'Drag to tune',
          bridgePx,
          yPx - saddleHalfH - 6,
        );
      }
    }

    // 7. Color-coded pointer / fingertip comet trails (Left hand mint, Right hand gold)
    for (const entry of this.trails.values()) {
      const list = entry.points;
      if (list.length < 2) continue;
      const trailHex = entry.color || '#9ff2cb';
      for (let i = 1; i < list.length; i += 1) {
        const a = list[i - 1];
        const b = list[i];
        const age = Math.min(1, (nowMs - b.t) / 220);
        const alpha = (1 - age) * 0.65;
        ctx.strokeStyle = hexToRgba(trailHex, alpha);
        ctx.lineWidth = Math.max(1.4, (1 - age) * 5.8);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
    }

    // 8. Hand skeletons & independent multi-finger pluck orbs in Camera mode
    if (cameraActive && hands.length > 0) {
      for (const hand of hands) {
        const pts = hand.landmarks;
        const handColor = hand.id === 'left' ? '#7ef7d4' : '#ffbd73';
        ctx.strokeStyle = hexToRgba(handColor, 0.25);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (const [i, j] of HAND_CONNECTIONS) {
          ctx.moveTo(pts[i].x * w, pts[i].y * h);
          ctx.lineTo(pts[j].x * w, pts[j].y * h);
        }
        ctx.stroke();

        if (hand.pinch) {
          ctx.strokeStyle = handColor;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(hand.pinch.x * w, hand.pinch.y * h, 18, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      for (const tip of pluckTips) {
        const orbColor = tip.handId === 'left' ? '#7ef7d4' : '#ffbd73';
        const r = tip.finger === 'middle' ? 6.5 : (tip.pinching ? 10 : 8.5);
        ctx.fillStyle = tip.pinching ? orbColor : '#ffffff';
        ctx.strokeStyle = tip.pinching ? '#ffffff' : orbColor;
        ctx.lineWidth = tip.finger === 'middle' ? 2 : 2.6;
        ctx.beginPath();
        ctx.arc(tip.x * w, tip.y * h, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 9. Circular dwell-to-click ring on UI buttons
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

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}
