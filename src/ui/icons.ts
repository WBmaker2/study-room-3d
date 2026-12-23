const wrap = (body: string): string =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  sprout: wrap(
    '<path d="M12 21v-9"/><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6Z"/><path d="M12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5Z"/>',
  ),
  flame: wrap(
    '<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 1-6 1-9Z"/>',
  ),
  sound: wrap('<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6"/>'),
  gear: wrap(
    '<path d="M4 6h9M18 6h2M4 12h2M11 12h9M4 18h7M16 18h4"/><circle cx="15.5" cy="6" r="2"/><circle cx="8.5" cy="12" r="2"/><circle cx="13.5" cy="18" r="2"/>',
  ),
  chart: wrap('<path d="M5 20v-6M11 20V6M17 20v-9M3 20h18"/>'),
  pause: wrap('<path d="M8 5v14M16 5v14"/>'),
  play: wrap('<path d="M7 4l13 8-13 8V4Z"/>'),
  stop: wrap('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  clock: wrap('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'),
  close: wrap('<path d="M6 6l12 12M18 6L6 18"/>'),
  cube: wrap(
    '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
  ),
  grid: wrap(
    '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  ),
  cup: wrap(
    '<path d="M5 9h11v6a4 4 0 0 1-4 4h-3a4 4 0 0 1-4-4V9Z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2M4 21h14"/>',
  ),
  target: wrap('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
  reset: wrap('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>'),
  history: wrap(
    '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  ),
  plus: wrap('<path d="M12 5v14M5 12h14"/>'),
  minus: wrap('<path d="M5 12h14"/>'),
  chevronLeft: wrap('<path d="M14 6l-6 6 6 6"/>'),
  chevronRight: wrap('<path d="M10 6l6 6-6 6"/>'),
  moon: wrap('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>'),
  trash: wrap('<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/>'),
  check: wrap('<path d="M5 12l5 5L20 6"/>'),
  book: wrap('<path d="M4 5c3-1 5-1 8 1 3-2 5-2 8-1v13c-3-1-5-1-8 1-3-2-5-2-8-1V5Z"/><path d="M12 6v13"/>'),
} as const;

export type IconName = keyof typeof ICONS;
