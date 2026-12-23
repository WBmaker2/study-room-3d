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
  chair: wrap('<path d="M7 3v9h10V3M6 12l-2 9M18 12l2 9M8 17h8"/>'),
  screen: wrap('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>'),
  search: wrap('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.2-4.2"/>'),
  download: wrap('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
  upload: wrap('<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>'),
  copy: wrap('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  code: wrap('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 5l-2 14"/>'),
  pencil: wrap('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="M14 6l4 4"/>'),
  users: wrap('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M16 5.5a3 3 0 0 1 0 5.5M17 15c2.4.4 4 2.2 4 5"/>'),
  bell: wrap('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  lock: wrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  qr: wrap('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2"/>'),
  sparkle: wrap('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>'),
} as const;

export type IconName = keyof typeof ICONS;
