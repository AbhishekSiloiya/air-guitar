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
  // Leaves generous left room for per-string ▲ / ▼ move buttons while keeping strings centered.
  stringLeftX: 0.19,
  stringRightMaxX: 0.86,
  stringY: 0.54,
  maxStrings: 9,
  minLengthRatio: 0.3333, // Up to 19 semitones above open string
  maxLengthRatio: 1.0,
  bridgeGrabRadiusX: 0.065,
  bridgeGrabRadiusY: 0.11,
  maxBoardOffsetY: 0.13,

  // String crossing / pluck physics (snappy multi-finger response)
  minPluckSpeed: 0.075,   // Triggers immediately even on gentler air plucks
  maxPluckSpeed: 2.5,     // Maps to velocity 1.0
  rearmDistance: 0.045,   // Fingertip clears string quickly to re-arm cleanly
  pluckCooldownMs: 65,    // Snappy alternating picking without tremor double-triggers
  maxPointerStepDt: 0.18, // Bridges brief webcam frame drops without eating real plucks
  maxPointerStepDist: 0.28, // Ignore impossible single-frame teleports / hand swaps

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
