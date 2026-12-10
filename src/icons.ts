const svg = (inner: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const ICONS = {
  move: svg(`<path d="M5 3l14 7-6.5 2L10 19 5 3z"/>`),
  select: svg(
    `<path d="M6 2v4M2 6h4M18 2v4M22 6h-4M6 22v-4M2 18h4M18 22v-4M22 18h-4"/><rect x="6" y="6" width="12" height="12" rx="1.5" stroke-dasharray="3 2"/>`,
  ),
  arrow: svg(`<path d="M5 19L19 5"/><path d="M11 5h8v8"/>`),
  counter: svg(
    `<circle cx="12" cy="12" r="9"/><path d="M10.5 9.5L12.5 8v8"/><path d="M10.5 16h4"/>`,
  ),
  blur: svg(
    `<path d="M12 2.7c-3.5 4.3-6 7.5-6 10.6a6 6 0 1 0 12 0c0-3.1-2.5-6.3-6-10.6z"/><path d="M9.5 13.5a2.5 2.5 0 0 0 2.5 2.5" opacity="0.65"/>`,
  ),
  pixelate: svg(
    `<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" fill-opacity="0.35"/><rect x="3" y="15" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/>`,
  ),
  rect: svg(`<rect x="4" y="5" width="16" height="14" rx="2.5"/>`),
  highlight: svg(
    `<path d="M4 17l5-5 8-8 3 3-8 8-5 5H4v-3z"/><path d="M13 6l5 5"/><path d="M4 21h16" opacity="0.5"/>`,
  ),
  pen: svg(
    `<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>`,
  ),
  text: svg(`<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>`),
  undo: svg(`<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`),
  redo: svg(`<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>`),
  copy: svg(
    `<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  ),
  save: svg(
    `<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>`,
  ),
  quickSave: svg(
    `<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>`,
  ),
  close: svg(`<path d="M18 6L6 18"/><path d="M6 6l12 12"/>`),
  camera: svg(
    `<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>`,
  ),
  upload: svg(
    `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>`,
  ),
  tray: svg(`<path d="M5 12h14"/><path d="M12 19l-4-4h8l-4 4z"/>`),
} as const;
