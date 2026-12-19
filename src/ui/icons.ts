/**
 * M6-B: Monochrome geometric SVG icons (antique brass / mist white) replacing colorful emojis
 * across the Astrolabe HUD.
 */
const SVG_OPEN =
  '<svg class="astrolabe-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const SVG_CLOSE = '</svg>';

function wrap(inner: string): string {
  return `${SVG_OPEN}${inner}${SVG_CLOSE}`;
}

export const ASTROLABE_ICONS = {
  layer: wrap('<path d="M8 2 14 5.5 8 9 2 5.5Z"/><path d="M2.5 8.5 8 11.7 13.5 8.5"/><path d="M2.5 11.3 8 14.5 13.5 11.3"/>'),
  heart: wrap('<path d="M8 13.4s-5-3-5-6.6a2.8 2.8 0 0 1 5-1.7 2.8 2.8 0 0 1 5 1.7c0 3.6-5 6.6-5 6.6Z"/>'),
  coin: wrap('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v6M6.3 6.7c0-.7.8-1.2 1.7-1.2s1.7.5 1.7 1.2-.8 1.2-1.7 1.2-1.7.5-1.7 1.2.8 1.2 1.7 1.2 1.7-.5 1.7-1.2"/>'),
  path: wrap('<circle cx="3.2" cy="12.2" r="1.4"/><circle cx="12.8" cy="3.8" r="1.4"/><path d="M4.6 12.2h3.4a2 2 0 0 0 2-2V5.8a2 2 0 0 1 1.4-1.9"/>'),
  pool: wrap('<polygon points="8,1.8 13.4,5 13.4,11 8,14.2 2.6,11 2.6,5"/><circle cx="8" cy="8" r="2"/>'),
  recipe: wrap('<path d="M8 2l1.4 4.1L13.5 7.5 9.4 8.9 8 13l-1.4-4.1L2.5 7.5l4.1-1.4Z"/>'),
  action: wrap('<polygon points="9,1.8 3.2,9 7.6,9 6.8,14.2 12.8,7 8.4,7"/>'),
  inspect: wrap('<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.2 3.2"/>'),
  relic: wrap('<path d="M5 2.5h6M6.2 2.5v2.4L4.2 9a3.8 3.8 0 0 0 7.6 0L9.8 4.9V2.5"/>'),
  waves: wrap('<path d="M2 5.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 2-.9 3 0M2 10.2c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 2-.9 3 0"/>'),
  settings: wrap('<circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.6M8 12.2v1.6M2.2 8h1.6M12.2 8h1.6M3.9 3.9 5 5M11 11l1.1 1.1M12.1 3.9 11 5M5 11l-1.1 1.1"/>'),
  menu: wrap('<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>'),
  restart: wrap('<path d="M12.8 8a4.8 4.8 0 1 1-1.4-3.4L13 6.2"/><path d="M13 2.8v3.4H9.6"/>'),
} as const;

export type AstrolabeIconId = keyof typeof ASTROLABE_ICONS;
