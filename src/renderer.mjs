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
 * Retina Canvas renderer for 1 to 6 adjustable Air Guitar strings.
 * Renders each string's distinct type palette (Acoustic, Nylon, Electric, Bass, Harp)
 * and keeps mobile/tablet rendering fast via dynamic DPR and zero heavy blur filters.
 */
export class StringStageRenderer {
  constructor(canvas, { isMobile = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMobile = isMobile;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.trails = new Map();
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
    rack,
    cameraActive = false,
    hands = [],
    hoverBridgeId = null,
    hoverStringId = null,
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

    // 1. Acoustic stage board behind all strings (expands gracefully from 1 -> 6 strings)
    const firstGeo = strings[0].getGeometry();
    const lastGeo = strings[count - 1].getGeometry();
    const nutPx = firstGeo.nutX * w;
    const maxPx = firstGeo.maxX * w;
    const fullPx = maxPx - nutPx;
    const lanePx = count === 1 ? Math.max(56, Math.min(88, h * 0.116)) : Math.max(40, (lastGeo.y - firstGeo.y) * h / Math.max(1, count - 1));
    const padY = count === 1 ? lanePx * 0.5 : Math.max(30, lanePx * 0.62);
    const boardTop = firstGeo.y * h - padY;
    const boardBottom = lastGeo.y * h + padY;
    const boardH = boardBottom - boardTop;
    const centerY = (boardTop + boardBottom) * 0.5;
    const selPitch = selected.getPitch();

    // Soft ambient glow behind the active fretboard
    const auraR = Math.max(160, Math.min(w * 0.42, fullPx * 0.65));
    const maxEnergy = strings.reduce((m, s) => Math.max(m, s.vibration.energy), 0);
    const aura = ctx.createRadialGradient(nutPx + fullPx * 0.5, centerY, 12, nutPx + fullPx * 0.5, centerY, auraR * (1 + maxEnergy * 0.25));
    aura.addColorStop(0, `hsla(${selPitch.hue}, 82%, 58%, ${(cameraActive ? 0.11 : 0.15) + maxEnergy * 0.14})`);
    aura.addColorStop(0.55, 'rgba(30, 42, 74, 0.08)');
    aura.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(nutPx + fullPx * 0.5, centerY, auraR * (1 + maxEnergy * 0.25), 0, Math.PI * 2);
    ctx.fill();

    // Main fretboard panel
    const boardGrad = ctx.createLinearGradient(nutPx, boardTop, nutPx, boardBottom);
    boardGrad.addColorStop(0, cameraActive ? 'rgba(18, 26, 46, 0.56)' : 'rgba(26, 36, 58, 0.72)');
    boardGrad.addColorStop(0.5, cameraActive ? 'rgba(11, 17, 32, 0.66)' : 'rgba(14, 21, 36, 0.84)');
    boardGrad.addColorStop(1, cameraActive ? 'rgba(18, 26, 46, 0.56)' : 'rgba(26, 36, 58, 0.72)');
    ctx.fillStyle = boardGrad;
    roundRectPath(ctx, nutPx - 16, boardTop, fullPx + 32, boardH, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 206, 250, 0.2)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // 2. Shared fret tick markers aligned to the SELECTED string's open pitch
    const frets = buildFretMarkers(selected.base, selected.config.minLengthRatio, selected.config.maxLengthRatio);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const fret of frets) {
      const fx = nutPx + fullPx * fret.ratio;
      const isCurrent = fret.midi === selPitch.midi;
      ctx.strokeStyle = isCurrent
        ? `hsla(${fret.hue}, 92%, 72%, 0.75)`
        : fret.isKeyAnchor
          ? 'rgba(226, 238, 255, 0.34)'
          : fret.isNatural
            ? 'rgba(196, 214, 245, 0.16)'
            : 'rgba(160, 180, 210, 0.08)';
      ctx.lineWidth = isCurrent ? 2.2 : fret.isKeyAnchor ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(fx, boardTop + 6);
      ctx.lineTo(fx, boardBottom - 6);
      ctx.stroke();

      const showLabel = w < 640
        ? (fret.semitone === 0 || fret.isOctave || fret.semitone === 7 || fret.semitone === 19 || isCurrent)
        : (fret.isKeyAnchor || fret.isNatural || isCurrent);

      if (showLabel && h >= 460) {
        ctx.font = `${isCurrent ? '700' : '600'} ${isCurrent ? (w < 640 ? 11.5 : 13.5) : (w < 640 ? 9.5 : 11)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isCurrent
          ? `hsl(${fret.hue}, 95%, 80%)`
          : 'rgba(218, 232, 255, 0.65)';
        ctx.fillText(fret.semitone === 0 || fret.isOctave ? fret.label : fret.name, fx, boardBottom + 10);
      }
    }

    // 3. Subtle top cue above the board when idle
    if (maxEnergy < 0.05 && !rack.isDraggingAnyBridge() && h >= 460) {
      ctx.save();
      ctx.font = `600 ${w < 640 ? 10.5 : 12}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = 'rgba(198, 214, 242, 0.56)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const cue = count > 1
        ? (cameraActive ? '↕ Sweep across strings to strum · Tap left badge to select' : '↕ Swipe across strings to strum · Tap left badge to edit')
        : (cameraActive ? '↕ Sweep finger across string to pluck' : '↕ Swipe or click string to pluck');
      ctx.fillText(cue, nutPx + fullPx * 0.5, boardTop - 12);
      ctx.restore();
    }

    // 4. Shared left brass nut bar
    const nutGrad = ctx.createLinearGradient(nutPx - 8, boardTop - 6, nutPx + 8, boardBottom + 6);
    nutGrad.addColorStop(0, '#f4d9a6');
    nutGrad.addColorStop(0.5, '#c79e5e');
    nutGrad.addColorStop(1, '#6f532a');
    ctx.fillStyle = nutGrad;
    roundRectPath(ctx, nutPx - 8, boardTop - 6, 16, boardH + 12, 7);
    ctx.fill();

    // 5. Render each string row independently
    const handleRBase = count === 1 ? 22 : count <= 3 ? 17 : count <= 4 ? 15 : 13;
    const maxAmpPx = Math.min(selected.config.waveBaseAmp * h, count === 1 ? h * 0.052 : Math.max(12, lanePx * 0.36));

    for (let idx = 0; idx < count; idx += 1) {
      const inst = strings[idx];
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
      const gauge = Math.max(1.8, inst.base.gauge * type.gaugeMult * (count >= 5 ? 0.85 : 1.0));
      const strokeColor = type.id === 'acoustic'
        ? `hsl(${pitch.hue}, 88%, 68%)`
        : type.tintHex;
      const glowColor = type.id === 'acoustic'
        ? `hsla(${pitch.hue}, 92%, 62%, 0.42)`
        : hexToRgba(type.tintHex, 0.42 * Math.min(1.2, type.glowStrength));

      // Selected lane highlight strip
      if (isSelected && count > 1) {
        ctx.fillStyle = hexToRgba(type.tintHex, 0.09);
        roundRectPath(ctx, nutPx + 8, yPx - Math.min(26, lanePx * 0.44), fullPx - 12, Math.min(52, lanePx * 0.88), 10);
        ctx.fill();
      }

      // Inactive dead tail right of movable bridge
      if (maxPx - bridgePx > 4) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(180, 198, 226, 0.22)';
        ctx.lineWidth = Math.max(1.5, gauge * 0.65);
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
        const radius = 10 + ease * ((count === 1 ? 76 : 44) + r.velocity * (count === 1 ? 66 : 36));
        const alpha = (1 - progress) * (0.45 + r.velocity * 0.35);
        ctx.strokeStyle = type.id === 'acoustic'
          ? `hsla(${r.hue}, 95%, 74%, ${alpha.toFixed(3)})`
          : hexToRgba(type.tintHex, alpha);
        ctx.lineWidth = Math.max(1.2, (1 - progress) * (count === 1 ? 4.5 : 3.2));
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
      const sampleCount = 64;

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
        drawWave(-0.72, hexToRgba(type.tintHex, vib.energy * 0.24), gauge + 5);
        drawWave(1.0, glowColor, gauge + (isHoverString ? 10 : 7));
      } else if (isHoverString || (isSelected && count > 1)) {
        drawWave(0, glowColor, gauge + (isHoverString ? 7 : 4));
      }

      const strGrad = ctx.createLinearGradient(nutPx, yPx, bridgePx, yPx);
      strGrad.addColorStop(0, '#f8fbff');
      strGrad.addColorStop(0.5, strokeColor);
      strGrad.addColorStop(1, '#fff8ea');
      drawWave(1.0, strGrad, gauge);
      drawWave(1.0, 'rgba(255, 255, 255, 0.72)', Math.max(1.0, gauge * 0.34));

      // Left clickable string selector badge (note + voice type code!)
      const badgeW = count >= 5 ? 60 : 70;
      const badgeH = count === 1 ? 30 : Math.min(28, Math.max(22, lanePx * 0.62));
      const badgeX = nutPx - 14 - badgeW;
      const badgeY = yPx - badgeH / 2;
      if (badgeX >= 4) {
        ctx.fillStyle = isSelected ? '#15223d' : 'rgba(11, 18, 34, 0.86)';
        ctx.strokeStyle = isSelected ? strokeColor : 'rgba(176, 202, 248, 0.28)';
        ctx.lineWidth = isSelected ? 2 : 1;
        roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = `700 ${count >= 5 ? 10.5 : 11.5}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isSelected ? strokeColor : 'rgba(226, 236, 255, 0.86)';
        ctx.fillText(`${pitch.label} · ${type.shortLabel}`, badgeX + badgeW / 2, yPx + 0.5);
      }

      // Movable right bridge knob
      const isGrabbed = inst.draggingBridge;
      const handleR = isGrabbed ? handleRBase + 4 : isHoverBridge ? handleRBase + 2.5 : handleRBase;
      if (isHoverBridge || isGrabbed) {
        ctx.fillStyle = hexToRgba(type.tintHex, 0.24);
        ctx.beginPath();
        ctx.arc(bridgePx, yPx, handleR + 10, 0, Math.PI * 2);
        ctx.fill();
      }

      const saddleHalfH = count === 1 ? 46 : Math.min(24, lanePx * 0.44);
      ctx.fillStyle = isGrabbed ? strokeColor : '#e9f1ff';
      roundRectPath(ctx, bridgePx - 4, yPx - saddleHalfH, 8, saddleHalfH * 2, 4);
      ctx.fill();

      ctx.fillStyle = isGrabbed ? strokeColor : '#111b30';
      ctx.strokeStyle = isGrabbed ? '#ffffff' : strokeColor;
      ctx.lineWidth = isGrabbed ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(bridgePx, yPx, handleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const arrow = count === 1 ? 8 : 5.5;
      ctx.strokeStyle = isGrabbed ? '#0a1220' : '#f4f8ff';
      ctx.lineWidth = count === 1 ? 2.4 : 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(bridgePx - arrow, yPx);
      ctx.lineTo(bridgePx - arrow * 0.4, yPx - arrow * 0.55);
      ctx.moveTo(bridgePx - arrow, yPx);
      ctx.lineTo(bridgePx - arrow * 0.4, yPx + arrow * 0.55);
      ctx.moveTo(bridgePx + arrow, yPx);
      ctx.lineTo(bridgePx + arrow * 0.4, yPx - arrow * 0.55);
      ctx.moveTo(bridgePx + arrow, yPx);
      ctx.lineTo(bridgePx + arrow * 0.4, yPx + arrow * 0.55);
      ctx.stroke();

      if (count === 1 || isGrabbed || isHoverBridge) {
        ctx.font = `700 ${w < 640 ? 10 : 11.5}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isGrabbed || isHoverBridge ? '#ffffff' : strokeColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          isGrabbed ? `${pitch.label} · ${Math.round(pitch.lengthRatio * 100)}%` : 'Drag to tune',
          bridgePx,
          yPx - saddleHalfH - 8,
        );
      }
    }

    // 6. Pointer / fingertip comet trails
    for (const list of this.trails.values()) {
      if (list.length < 2) continue;
      for (let i = 1; i < list.length; i += 1) {
        const a = list[i - 1];
        const b = list[i];
        const age = Math.min(1, (nowMs - b.t) / 220);
        const alpha = (1 - age) * 0.65;
        ctx.strokeStyle = `hsla(${selPitch.hue}, 95%, 78%, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, (1 - age) * 6.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
    }

    // 7. Hand skeletons & pinch rings in Camera mode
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

        ctx.fillStyle = hand.pinching ? '#9ff2cb' : '#ffffff';
        ctx.strokeStyle = hand.pinching ? '#ffffff' : '#9ff2cb';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(hand.tip.x * w, hand.tip.y * h, hand.pinching ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (hand.pinch) {
          ctx.strokeStyle = '#9ff2cb';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(hand.pinch.x * w, hand.pinch.y * h, 19, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 8. Circular dwell-to-click ring on UI buttons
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
