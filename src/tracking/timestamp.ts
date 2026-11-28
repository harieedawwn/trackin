/** Makes timestamps strictly increasing: MediaPipe rejects equal or going-back values. */
export function createMonotonic() {
  let last = -Infinity;
  return (t: number): number => {
    last = t > last ? t : last + 1;
    return last;
  };
}
