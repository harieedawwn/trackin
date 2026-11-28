// Inline SVG icons: Lucide (ISC), stroke 1.75, 24px grid; plus the trackin mark and gesture drawings.
const wrap = (body: string, size = 24, sw = 1.75) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const SPEAKER = '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>';

export const ICON = {
  sliders: wrap('<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>'),
  switchCam: wrap('<path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/><path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5"/><circle cx="12" cy="12" r="3"/><path d="m18 22-3-3 3-3"/><path d="m6 2 3 3-3 3"/>'),
  volumeOn: wrap(SPEAKER + '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>'),
  volumeOff: wrap(SPEAKER + '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'),
  close: wrap('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

/** Brand mark: thumb and index strokes forming a V, a small teardrop flame in the gap. Uses currentColor + --ember. */
export const MARK = `<svg viewBox="0 0 64 64" width="22" height="22" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M13 14 25 50"/><path d="M51 14 39 50"/></g><path d="M32 22c4 5 7 8.500 7 13a7 7 0 0 1-14 0c0-2.600 1.200-4.500 2.800-6.300.4 2 1.400 3 2.600 3.400C31.300 29 31 25.500 32 22Z" fill="var(--ember)"/></svg>`;

/** Gesture line drawings (touch / open / fully open): thumb and index tips at three distances plus a flame size. */
const g = (gap: number, flame: number) => {
  const x1 = 32 - gap, x2 = 32 + gap;
  const f = flame > 0
    ? `<path d="M32 ${44 - flame * 26}c${flame * 4} ${flame * 7} ${flame * 7} ${flame * 11} ${flame * 7} ${flame * 15}a${flame * 7} ${flame * 7} 0 0 1-${flame * 14} 0c0-${flame * 6} ${flame * 7}-${flame * 9} ${flame * 7}-${flame * 15}Z" transform="translate(0 ${(1 - flame) * 6})" stroke-width="1.5"/>` : '';
  return `<svg viewBox="0 0 64 64" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M${x1} 58 ${x1} 48"/><path d="M${x2} 58 ${x2} 40"/><circle cx="${x1}" cy="46" r="2.200"/><circle cx="${x2}" cy="38" r="2.200"/>${f}</svg>`;
};
export const GESTURE = { touch: g(2, 0.35), open: g(9, 0.7), full: g(17, 1) };
