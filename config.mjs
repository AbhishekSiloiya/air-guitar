export const settings = Object.freeze({
  // Hand pinch calibration defaults (aligned with Globe v1.3.0 learnings)
  pinchEnter: 0.35,
  pinchExit: 0.50,
  palmFloor: 0.025,
  summonNear: 0.18,
  summonFar: 0.25,
  tapPinchTolerance: 0.06,
  confirmFrames: 2,

  // Dwell-to-click defaults for HUD buttons & presets
  dwellDefaultMs: 2000,
  dwellGraceMs: 350,
  dwellCooldownMs: 700,

  // Fretboard geometry in normalized viewport coordinates
  // Kept inside the comfortable center 64% x 68% camera reach zone for tablet/TV play.
  stringLeftX: 0.16,
  stringRightMaxX: 0.84,
  stringY: 0.54,
  maxStrings: 9,
  minLengthRatio: 0.3333, // Up to 19 semitones above open string
  maxLengthRatio: 1.0,
  bridgeGrabRadiusX: 0.065,
  bridgeGrabRadiusY: 0.11,
  maxBoardOffsetY: 0.13,

  // String crossing / pluck physics (tuned for responsive multi-finger play)
  minPluckSpeed: 0.10,    // Normalized Y distance per second
  maxPluckSpeed: 2.6,     // Maps to velocity 1.0
  rearmDistance: 0.05,    // Fingertip must clear the string by this normalized Y before re-arming
  pluckCooldownMs: 75,    // Fast alternating picking without tremor double-triggers
  maxPointerStepDt: 0.12, // Ignore stale jumps after tracking dropouts
  maxPointerStepDist: 0.24, // Ignore impossible single-frame teleports / hand swaps

  // Dual-hand / multi-finger tracking
  twoFingerSpreadMin: 0.048,     // Minimum tip-to-tip gap before middle finger activates independently
  sameStringPairGuardMs: 32,     // Prevents two close fingers on the same hand double-firing one spot
  sameStringPairGuardX: 0.048,

  // Visual vibration decay
  waveDecayRate: 3.1,
  waveBaseAmp: 0.048,     // Max visual peak displacement (fraction of viewport height)

  // Default open string
  defaultBaseId: 'C3',
  defaultLengthRatio: 1.0,
});
