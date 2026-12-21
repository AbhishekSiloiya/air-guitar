/**
 * Pure pitch, vibrating-length, fret, string-type, and chord math for Air Guitar.
 * Keeps virtual string tension fixed: f = baseFreq / lengthRatio.
 */

export const NOTE_NAMES = Object.freeze([
  'C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B',
]);

export const NOTE_FLAT_HINTS = Object.freeze({
  'C♯': 'D♭',
  'D♯': 'E♭',
  'F♯': 'G♭',
  'G♯': 'A♭',
  'A♯': 'B♭',
});

/**
 * Distinct synthesized string voices with both Web Audio parameters
 * and subtle visual palette hints so mixed-string racks are unmistakable.
 */
export const STRING_TYPES = Object.freeze([
  Object.freeze({
    id: 'acoustic',
    label: 'Acoustic',
    shortLabel: 'AC',
    description: 'Warm steel string',
    defaultBaseId: 'C3',
    dampingBase: 0.9946,
    brightMix: 0.44,
    exciteSmooth: 0.34,
    durationSec: 2.2,
    drive: 0,
    gainScale: 1.0,
    gaugeMult: 1.0,
    bodyFreq: 210,
    bodyGain: 3.4,
    tintHex: '#f4c77b',
    hueShift: 0,
    glowStrength: 1.0,
  }),
  Object.freeze({
    id: 'nylon',
    label: 'Nylon',
    shortLabel: 'NY',
    description: 'Soft classical warmth',
    defaultBaseId: 'E3',
    dampingBase: 0.9932,
    brightMix: 0.28,
    exciteSmooth: 0.62,
    durationSec: 1.85,
    drive: 0,
    gainScale: 1.08,
    gaugeMult: 1.12,
    bodyFreq: 185,
    bodyGain: 4.0,
    tintHex: '#ffe6c7',
    hueShift: 14,
    glowStrength: 0.85,
  }),
  Object.freeze({
    id: 'electric',
    label: 'Electric',
    shortLabel: 'EL',
    description: 'Bright grit & sustain',
    defaultBaseId: 'A3',
    dampingBase: 0.9972,
    brightMix: 0.56,
    exciteSmooth: 0.16,
    durationSec: 2.7,
    drive: 2.4,
    gainScale: 0.82,
    gaugeMult: 0.88,
    bodyFreq: 1150,
    bodyGain: 3.0,
    tintHex: '#63f0ff',
    hueShift: 145,
    glowStrength: 1.45,
  }),
  Object.freeze({
    id: 'bass',
    label: 'Bass',
    shortLabel: 'BA',
    description: 'Deep thick groove',
    defaultBaseId: 'G2',
    dampingBase: 0.9964,
    brightMix: 0.22,
    exciteSmooth: 0.68,
    durationSec: 2.4,
    drive: 0.6,
    gainScale: 1.16,
    gaugeMult: 1.48,
    bodyFreq: 115,
    bodyGain: 5.5,
    tintHex: '#ff9666',
    hueShift: -18,
    glowStrength: 1.05,
  }),
  Object.freeze({
    id: 'harp',
    label: 'Harp',
    shortLabel: 'HA',
    description: 'Long shimmering ring',
    defaultBaseId: 'C4',
    dampingBase: 0.9980,
    brightMix: 0.50,
    exciteSmooth: 0.26,
    durationSec: 3.1,
    drive: 0,
    gainScale: 0.88,
    gaugeMult: 0.72,
    bodyFreq: 420,
    bodyGain: 2.6,
    tintHex: '#d7a8ff',
    hueShift: 225,
    glowStrength: 1.3,
  }),
]);

export function getStringType(id = 'acoustic') {
  return STRING_TYPES.find((t) => t.id === id) ?? STRING_TYPES[0];
}

/**
 * Open-string base presets chosen so fundamentals stay warm & audible on
 * laptop, tablet, phone, and TV speakers.
 */
export const BASE_STRINGS = Object.freeze([
  Object.freeze({ id: 'G2', label: 'G2', fullLabel: 'G2', midi: 43, freq: 97.9989, gauge: 4.3, description: 'Deep bass' }),
  Object.freeze({ id: 'C3', label: 'C3', fullLabel: 'C3', midi: 48, freq: 130.8128, gauge: 3.7, description: 'Warm bass' }),
  Object.freeze({ id: 'E3', label: 'E3', fullLabel: 'E3', midi: 52, freq: 164.8138, gauge: 3.2, description: 'Classic low' }),
  Object.freeze({ id: 'G3', label: 'G3', fullLabel: 'G3', midi: 55, freq: 195.9977, gauge: 2.8, description: 'Acoustic mid' }),
  Object.freeze({ id: 'A3', label: 'A3', fullLabel: 'A3', midi: 57, freq: 220.0, gauge: 2.5, description: 'Balanced' }),
  Object.freeze({ id: 'B3', label: 'B3', fullLabel: 'B3', midi: 59, freq: 246.9417, gauge: 2.3, description: 'Sweet high' }),
  Object.freeze({ id: 'C4', label: 'C4', fullLabel: 'C4', midi: 60, freq: 261.6256, gauge: 2.1, description: 'Bright high' }),
  Object.freeze({ id: 'D4', label: 'D4', fullLabel: 'D4', midi: 62, freq: 293.6648, gauge: 2.0, description: 'Crisp upper' }),
  Object.freeze({ id: 'E4', label: 'E4', fullLabel: 'E4', midi: 64, freq: 329.6276, gauge: 1.9, description: 'Top sparkle' }),
  Object.freeze({ id: 'G4', label: 'G4', fullLabel: 'G4', midi: 67, freq: 391.9954, gauge: 1.75, description: 'Airy lead' }),
  Object.freeze({ id: 'A4', label: 'A4', fullLabel: 'A4', midi: 69, freq: 440.0, gauge: 1.65, description: 'Bell treble' }),
]);

/** Musical default progression when adding strings 1 -> 9 (lush open C-major/pentatonic harmony). */
export const DEFAULT_ADD_SEQUENCE = Object.freeze(['C3', 'E3', 'G3', 'B3', 'C4', 'D4', 'E4', 'G4', 'A4']);

const CHORD_TEMPLATES = Object.freeze([
  { name: 'major', suffix: '', intervals: [0, 4, 7] },
  { name: 'minor', suffix: 'm', intervals: [0, 3, 7] },
  { name: 'maj7', suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { name: 'm7', suffix: 'm7', intervals: [0, 3, 7, 10] },
  { name: '7', suffix: '7', intervals: [0, 4, 7, 10] },
  { name: 'sus4', suffix: 'sus4', intervals: [0, 5, 7] },
  { name: 'sus2', suffix: 'sus2', intervals: [0, 2, 7] },
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function getBaseString(id = 'C3') {
  return BASE_STRINGS.find((s) => s.id === id) ?? BASE_STRINGS[1];
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq) {
  return 69 + 12 * Math.log2(Math.max(20, freq) / 440);
}

export function midiToNoteInfo(midi) {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return {
    midi: rounded,
    name,
    octave,
    label: `${name}${octave}`,
    flatHint: NOTE_FLAT_HINTS[name] ?? null,
    freq: midiToFreq(rounded),
  };
}

/**
 * Given a base open string and vibrating length ratio in [minRatio, maxRatio],
 * compute raw physical pitch, snapped semitone pitch, cents offset, and display metadata.
 */
export function resolvePitch(baseString, lengthRatio, minRatio = 0.3333, maxRatio = 1.0) {
  const base = typeof baseString === 'string' ? getBaseString(baseString) : baseString;
  const ratio = clamp(lengthRatio, minRatio, maxRatio);
  const rawFreq = base.freq / ratio;
  const rawMidi = freqToMidi(rawFreq);
  const note = midiToNoteInfo(rawMidi);
  const cents = Math.round((rawMidi - note.midi) * 100);
  const semitonesFromOpen = note.midi - base.midi;
  const snappedLengthRatio = clamp(base.freq / note.freq, minRatio, maxRatio);
  const pitchHue = noteHue(note.midi);

  return {
    baseId: base.id,
    lengthRatio: ratio,
    snappedLengthRatio,
    rawFreq,
    freq: note.freq,
    midi: note.midi,
    name: note.name,
    octave: note.octave,
    label: note.label,
    flatHint: note.flatHint,
    cents,
    semitonesFromOpen,
    hue: pitchHue,
  };
}

/** Returns the length ratio that produces `semitones` above the open string. */
export function lengthRatioForSemitone(semitones) {
  return Math.pow(2, -semitones / 12);
}

/** Generate visual fret / semitone positions along the string rail. */
export function buildFretMarkers(baseString, minRatio = 0.3333, maxRatio = 1.0) {
  const base = typeof baseString === 'string' ? getBaseString(baseString) : baseString;
  const markers = [];
  for (let semitone = 0; semitone <= 24; semitone += 1) {
    const ratio = lengthRatioForSemitone(semitone);
    if (ratio < minRatio - 0.001 || ratio > maxRatio + 0.001) continue;
    const note = midiToNoteInfo(base.midi + semitone);
    const isNatural = !note.name.includes('♯');
    markers.push({
      semitone,
      ratio: clamp(ratio, minRatio, maxRatio),
      midi: note.midi,
      name: note.name,
      label: note.label,
      isNatural,
      isOctave: semitone > 0 && semitone % 12 === 0,
      isKeyAnchor: semitone === 0 || semitone === 5 || semitone === 7 || semitone === 12 || semitone === 19,
      hue: noteHue(note.midi),
    });
  }
  return markers;
}

/**
 * Identify a simple chord name from a set of played MIDI notes (3+ distinct pitch classes).
 * Returns e.g. { label: 'C major', shortLabel: 'C', root: 'C', quality: 'major' } or null.
 */
export function detectChord(midiNotes) {
  const pcs = [...new Set((midiNotes || []).map((m) => ((Math.round(m) % 12) + 12) % 12))];
  if (pcs.length < 3) return null;

  const pcSet = new Set(pcs);
  let best = null;
  for (const root of pcs) {
    for (const tpl of CHORD_TEMPLATES) {
      if (tpl.intervals.every((iv) => pcSet.has((root + iv) % 12))) {
        const extra = pcs.length - tpl.intervals.length;
        const score = tpl.intervals.length * 10 - extra * 3;
        if (!best || score > best.score) {
          const rootName = NOTE_NAMES[root];
          best = {
            score,
            root: rootName,
            quality: tpl.name,
            label: `${rootName} ${tpl.name}`,
            shortLabel: `${rootName}${tpl.suffix}`,
          };
        }
      }
    }
  }
  return best ? { root: best.root, quality: best.quality, label: best.label, shortLabel: best.shortLabel } : null;
}

/**
 * Distinct, joyful hue per pitch class (amber/gold low -> emerald -> cyan -> violet).
 */
export function noteHue(midi) {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  const hues = [34, 48, 66, 98, 138, 162, 184, 206, 232, 264, 294, 330];
  return hues[pc];
}
