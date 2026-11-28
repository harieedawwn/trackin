// Tunable tracking numbers (P2 adds smoothing params here).
export const TRACKING = {
  numHands: 2,
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  wasmPath: 'mediapipe/wasm',
  modelPath: 'models/hand_landmarker.task',
  maxVideoFrames: 3,
};
