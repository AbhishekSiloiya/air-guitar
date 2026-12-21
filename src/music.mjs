/**
 * Pure pitch, vibrating-length, and fret math for Air Guitar.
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
 * Open-string base presets chosen so fundamentals stay warm & audible on
 * laptop, tablet, phone, and TV speakers.
 */
export const BASE_STRINGS = Object.freeze([
  Object.freeze({ id: 'C3', label: 'C', fullLabel: 'C3', midi: 48, freq: 130.8128, gauge: 3.8, description: 'Warm bass' }),
  Object.freeze({ id: 'E3', label: 'E', fullLabel: 'E3', midi: 52, freq: 164.8138, gauge: 3.2, description: 'Classic low' }),
  Object.freeze({ id: 'G3', label: 'G', fullLabel: 'G3', midi: 55, freq: 195.9977, gauge: 2.8, description: 'Acoustic mid' }),
  Object.freeze({ id: 'A3', label: 'A', fullLabel: 'A3', midi: 57, freq: 220.0, gauge: 2.5, description: 'Balanced' }),
  Object.freeze({ id: 'C4', label: 'C4', fullLabel: 'C4', midi: 60, freq: 261.6256, gauge: 2.1, description: 'Bright high' }),
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function getBaseString(id = 'C3') {
  return BASE_STRINGS.find((s) => s.id === id) ?? BASE_STRINGS[0];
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
 * Distinct, joyful hue per pitch class (amber/gold low -> emerald -> cyan -> violet).
 */
export function noteHue(midi) {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  const hues = [34, 48, 66, 98, 138, 162, 184, 206, 232, 264, 294, 330];
  return hues[pc];
}
