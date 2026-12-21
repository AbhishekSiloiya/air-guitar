import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_STRINGS,
  buildFretMarkers,
  freqToMidi,
  lengthRatioForSemitone,
  midiToFreq,
  resolvePitch,
} from '../src/music.mjs';

test('half vibrating length raises pitch by exactly one octave', () => {
  const open = resolvePitch('C3', 1.0);
  const half = resolvePitch('C3', 0.5);
  assert.equal(open.label, 'C3');
  assert.equal(half.label, 'C4');
  assert.ok(Math.abs(half.rawFreq - open.rawFreq * 2) < 0.01);
});

test('shorter string produces the C, C♯, D, D♯ progression from the brief', () => {
  const labels = [0, 1, 2, 3].map((semi) => resolvePitch('C3', lengthRatioForSemitone(semi)).label);
  assert.deepEqual(labels, ['C3', 'C♯3', 'D3', 'D♯3']);
  assert.equal(resolvePitch('C3', lengthRatioForSemitone(1)).flatHint, 'D♭');
});

test('all base string presets map cleanly to audible speaker frequencies', () => {
  assert.equal(BASE_STRINGS.length, 11);
  for (const s of BASE_STRINGS) {
    assert.ok(s.freq >= 90 && s.freq <= 460, `${s.id} freq out of warm range`);
    assert.ok(Math.abs(midiToFreq(s.midi) - s.freq) < 0.05);
    assert.ok(Math.abs(freqToMidi(s.freq) - s.midi) < 0.01);
  }
});

test('fret markers stay ordered from open string toward shorter high notes', () => {
  const frets = buildFretMarkers('C3', 0.3333, 1.0);
  assert.equal(frets[0].label, 'C3');
  assert.equal(frets[0].ratio, 1);
  assert.ok(frets.some((f) => f.label === 'C4' && f.isOctave));
  for (let i = 1; i < frets.length; i += 1) {
    assert.ok(frets[i].ratio < frets[i - 1].ratio);
    assert.ok(frets[i].midi > frets[i - 1].midi);
  }
});

test('length ratios are clamped cleanly within configured bounds', () => {
  const tooShort = resolvePitch('C3', 0.05, 0.3333, 1.0);
  const tooLong = resolvePitch('C3', 2.0, 0.3333, 1.0);
  assert.equal(tooShort.lengthRatio, 0.3333);
  assert.equal(tooLong.lengthRatio, 1.0);
});

test('detectChord recognizes major, minor, and maj7 chords from played MIDI notes', async () => {
  const { detectChord, STRING_TYPES, DEFAULT_ADD_SEQUENCE } = await import('../src/music.mjs');
  assert.equal(detectChord([48, 52, 55])?.label, 'C major');
  assert.equal(detectChord([57, 60, 64])?.label, 'A minor');
  assert.equal(detectChord([48, 52, 55, 59])?.label, 'C maj7');
  assert.equal(detectChord([48, 52]), null);
  assert.equal(STRING_TYPES.length, 5);
  assert.equal(new Set(DEFAULT_ADD_SEQUENCE).size, 9);
});
