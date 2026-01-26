import * as faceapi from 'face-api.js';

/**
 * Calculate Eye Aspect Ratio (EAR) for blink detection
 * EAR formula: (|p2-p6| + |p3-p5|) / (2 * |p1-p4|)
 */
export function calculateEAR(eyeLandmarks: faceapi.Point[]): number {
  if (eyeLandmarks.length < 6) return 1.0;

  // Vertical distances
  const vertical1 = Math.hypot(
    eyeLandmarks[1].x - eyeLandmarks[5].x,
    eyeLandmarks[1].y - eyeLandmarks[5].y
  );
  const vertical2 = Math.hypot(
    eyeLandmarks[2].x - eyeLandmarks[4].x,
    eyeLandmarks[2].y - eyeLandmarks[4].y
  );

  // Horizontal distance
  const horizontal = Math.hypot(
    eyeLandmarks[0].x - eyeLandmarks[3].x,
    eyeLandmarks[0].y - eyeLandmarks[3].y
  );

  if (horizontal === 0) return 1.0;

  const ear = (vertical1 + vertical2) / (2.0 * horizontal);
  return ear;
}

/**
 * Detect if eyes are closed (EAR < threshold)
 */
export function isEyesClosed(ear: number, threshold: number = 0.2): boolean {
  return ear < threshold;
}

/**
 * Count blinks from EAR values over time
 * Returns count of blinks detected
 */
export function countBlinks(earValues: number[], threshold: number = 0.2): number {
  if (earValues.length < 2) return 0;

  let blinkCount = 0;
  let wasClosed = false;

  for (const ear of earValues) {
    const closed = isEyesClosed(ear, threshold);
    if (closed && !wasClosed) {
      blinkCount++;
    }
    wasClosed = closed;
  }

  return blinkCount;
}
