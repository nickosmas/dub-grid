/** By here in the reveal the faces are gone, and only then does the line move. */
const FACES_GONE = 0.3;

/**
 * As the card opens, the faces fade out where they stand, then the line beside
 * them slides into their space, so its words never run over a face (owner,
 * 2026-12-21). Closing plays it backwards.
 */
export function facesGiveWay(progress: number): { opacity: number; space: number } {
  "worklet";
  return {
    opacity: Math.max(1 - progress / FACES_GONE, 0),
    space: Math.min((1 - progress) / (1 - FACES_GONE), 1),
  };
}
