/** By here in the reveal the faces are gone, just before the line reaches the edge. */
const FACES_GONE = 0.8;

/**
 * As the card opens, the faces fade little by little while they fold away to
 * the left, and the line beside them follows into their space at the same
 * pace, so its words never run over a face (owner, 2026-12-21). Closing plays
 * it backwards.
 */
export function facesGiveWay(progress: number): { opacity: number; space: number } {
  "worklet";
  return {
    opacity: Math.min(Math.max(1 - progress / FACES_GONE, 0), 1),
    space: Math.min(1 - progress, 1),
  };
}
