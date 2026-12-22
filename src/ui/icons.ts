import type { GemColor } from '../core/types';

/**
 * Monochrome geometric SVG icons (antique brass / mist white) shared across the Astrolabe HUD,
 * overlays, and modals. Zero colorful system emojis; semantic colors are applied via CSS.
 */
const SVG_OPEN =
  '<svg class="astrolabe-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const SVG_CLOSE = '</svg>';

function wrap(inner: string): string {
  return `${SVG_OPEN}${inner}${SVG_CLOSE}`;
}

export const COLORBLIND_SYMBOLS: Record<GemColor, string> = {
  red: '▲',
  blue: '◆',
  yellow: '●',
  green: '■',
  purple: '✦',
};

export function formatGemSymbol(color: GemColor, colorblindMode: boolean): string {
  return colorblindMode ? COLORBLIND_SYMBOLS[color] : '◆';
}

export const ASTROLABE_ICONS = {
  // Core HUD & navigation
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
  // Controls & status
  speed: wrap('<path d="m3 4 4.5 4L3 12M8.5 4 13 8l-4.5 4"/>'),
  pause: wrap('<path d="M5.5 3.5v9M10.5 3.5v9"/>'),
  play: wrap('<polygon points="4.5,3 12.8,8 4.5,13"/>'),
  soundOn: wrap('<path d="M3 6.2h2.6L9.2 3v10l-3.6-3.2H3Z"/><path d="M11.6 5.6a3.4 3.4 0 0 1 0 4.8M13.3 3.9a5.8 5.8 0 0 1 0 8.2"/>'),
  soundOff: wrap('<path d="M3 6.2h2.6L9.2 3v10l-3.6-3.2H3Z"/><path d="m11.3 6 3 4M14.3 6l-3 4"/>'),
  undo: wrap('<path d="M6.2 4.2 3 7.4l3.2 3.2"/><path d="M3.2 7.4h6a3.8 3.8 0 1 1 0 7.6H7"/>'),
  lock: wrap('<rect x="3.5" y="7.2" width="9" height="6.3" rx="1.2"/><path d="M5.5 7.2V5.4a2.5 2.5 0 0 1 5 0v1.8"/>'),
  unlock: wrap('<rect x="3.5" y="7.2" width="9" height="6.3" rx="1.2"/><path d="M5.5 7.2V5.4a2.5 2.5 0 0 1 4.8-.9"/>'),
  dice: wrap('<rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2"/><circle cx="5.8" cy="5.8" r=".7" fill="currentColor"/><circle cx="10.2" cy="10.2" r=".7" fill="currentColor"/><circle cx="8" cy="8" r=".7" fill="currentColor"/>'),
  extract: wrap('<polygon points="8,7.2 11.8,10.2 8,13.6 4.2,10.2"/><path d="M8 6.4V2.4M5.6 4.4 8 2.2l2.4 2.2"/>'),
  rotate: wrap('<path d="M12.6 8A4.6 4.6 0 1 1 11 4.5"/><path d="M11.6 2.3v2.8H8.8"/>'),
  merge: wrap('<path d="M3 12 8 7l5 5"/><path d="M3 7.5 8 2.5l5 5"/>'),
  elevation: wrap('<path d="M2 12.5h4V9h4V5.5h4"/><path d="M8 3v2M6.4 3.8 8 2.2l1.6 1.6"/>'),
  cube: wrap('<path d="M8 2 13.4 5v6L8 14 2.6 11V5Z"/><path d="M2.6 5 8 8l5.4-3M8 8v6"/>'),
  mapFlat: wrap('<path d="M2.4 4.2 6 2.6l4 1.6 3.6-1.6v9.2L10 13.4l-4-1.6-3.6 1.6Z"/><path d="M6 2.6v9.2M10 4.2v9.2"/>'),
  shake: wrap('<rect x="5" y="3.5" width="6" height="9" rx="1"/><path d="M2.8 5.5 2 8l.8 2.5M13.2 5.5 14 8l-.8 2.5"/>'),
  check: wrap('<path d="m3.2 8.2 3.1 3.1 6.5-6.6"/>'),
  close: wrap('<path d="m3.8 3.8 8.4 8.4M12.2 3.8l-8.4 8.4"/>'),
  // Combat stats & Scheme A statuses
  dmg: wrap('<path d="M12.8 3.2 6 10M12.8 3.2 10 3.6l2.4 2.4Z"/><path d="M4.2 8.4 7.6 11.8M3.2 12.8l2.5-2.5"/>'),
  rate: wrap('<circle cx="8" cy="8.5" r="5"/><path d="M8 8.5 10.6 5.9M6.2 2.2h3.6"/>'),
  range: wrap('<circle cx="8" cy="8" r="5.2"/><circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6"/>'),
  aoe: wrap('<circle cx="8" cy="8" r="2"/><circle cx="8" cy="8" r="5.4" stroke-dasharray="2.4 2.1"/>'),
  ray: wrap('<path d="M2.5 12.5 13.5 3.5"/><circle cx="13.2" cy="3.8" r="1.2" fill="currentColor"/>'),
  chain: wrap('<path d="M2.5 12.5 6.8 8l2 2.4 4.7-6.9"/>'),
  poison: wrap('<path d="M8 2.4C6.2 5.3 4.3 7.4 4.3 9.7a3.7 3.7 0 0 0 7.4 0c0-2.3-1.9-4.4-3.7-7.3Z"/>'),
  chill: wrap('<path d="M8 2v12M2.8 5l10.4 6M13.2 5 2.8 11"/>'),
  vuln: wrap('<path d="M8 2.2 13 4.5v3.7c0 3-2.2 4.8-5 5.8-2.8-1-5-2.8-5-5.8V4.5Z"/><path d="M9.6 5.6 6.8 8.4l2.2 1.2-1.4 2.2"/>'),
  prism: wrap('<polygon points="8,2.2 13.8,12.8 2.2,12.8"/><path d="M1.8 8.2h4.2M10 7.4l4.2-1.8M10.4 9.6l3.8 1.6"/>'),
  // Spire nodes, meta, and modals
  crown: wrap('<path d="m2.5 11.8 1.2-6.2 3 2.8L8 4l1.3 4.4 3-2.8 1.2 6.2Z"/><path d="M2.8 13.4h10.4"/>'),
  skull: wrap('<path d="M8 2.4a4.6 4.6 0 0 0-4.6 4.6c0 1.8 1 3.1 2.2 3.8V13h4.8v-2.2c1.2-.7 2.2-2 2.2-3.8A4.6 4.6 0 0 0 8 2.4Z"/><circle cx="6.3" cy="7.2" r=".9" fill="currentColor"/><circle cx="9.7" cy="7.2" r=".9" fill="currentColor"/>'),
  sword: wrap('<path d="m12.8 2.6-7.6 7.6M12.8 2.6l-.3 3.2-2.9-2.9Z"/><path d="m3.8 9.2 3 3M2.8 13.2l2.4-2.4"/>'),
  shrine: wrap('<polygon points="8,2.2 13.6,12.6 2.4,12.6"/><path d="M5.6 12.6 8 8.4l2.4 4.2"/>'),
  shop: wrap('<path d="M2.8 6.4 4.2 3h7.6l1.4 3.4Z"/><path d="M3.6 6.4V13h8.8V6.4M6.4 13V9.6h3.2V13"/>'),
  event: wrap('<path d="M6 6.2a2.2 2.2 0 1 1 3.1 2c-.8.4-1.1.9-1.1 1.8"/><circle cx="8" cy="12.2" r=".8" fill="currentColor"/>'),
  campfire: wrap('<path d="M8 2.5c1.8 2.1 3.2 3.9 3.2 6a3.2 3.2 0 0 1-6.4 0c0-1.2.6-2.4 1.6-3.5.1 1 .8 1.6 1.2 1.6.1-1.3.2-2.8.4-4.1Z"/><path d="M3.2 13.4h9.6"/>'),
  tower: wrap('<path d="M5.2 13.4h5.6M6 13.4l.8-6.4h2.4l.8 6.4M5.4 7h5.2V4.6H9.3v1.2H6.7V4.6H5.4Z"/>'),
  slate: wrap('<polygon points="8,2.8 13.4,5.8 13.4,10.2 8,13.2 2.6,10.2 2.6,5.8"/><path d="M2.6 5.8 8 8.8l5.4-3M8 8.8v4.4"/>'),
  checkpoint: wrap('<polygon points="8,1.8 9.8,6.2 14.4,6.4 10.9,9.4 12,14 8,11.4 4,14 5.1,9.4 1.6,6.4 6.2,6.2"/>'),
  trophy: wrap('<path d="M5 2.8h6v3.4a3 3 0 0 1-6 0Z"/><path d="M5 4.2H3a1.8 1.8 0 0 0 2 1.8M11 4.2h2a1.8 1.8 0 0 1-2 1.8M8 9.2V12M5.5 13.2h5"/>'),
  infinity: wrap('<path d="M5.2 10.4a2.4 2.4 0 1 1 0-4.8c1.5 0 2.8 2.4 2.8 2.4s1.3 2.4 2.8 2.4a2.4 2.4 0 1 0 0-4.8c-1.5 0-2.8 2.4-2.8 2.4S6.7 10.4 5.2 10.4Z"/>'),
  copy: wrap('<rect x="5.4" y="5.4" width="7.4" height="7.8" rx="1"/><path d="M10.4 5.4V3.6a1 1 0 0 0-1-1H3.6a1 1 0 0 0-1 1v6.2a1 1 0 0 0 1 1h1.8"/>'),
  link: wrap('<path d="M6.6 9.4 9.4 6.6M5.4 11.6l-1 1a2.3 2.3 0 0 1-3.2-3.2l2.4-2.4a2.3 2.3 0 0 1 3.2 0M10.6 4.4l1-1a2.3 2.3 0 0 1 3.2 3.2l-2.4 2.4a2.3 2.3 0 0 1-3.2 0"/>'),
  eye: wrap('<path d="M1.8 8s2.4-4.2 6.2-4.2S14.2 8 14.2 8s-2.4 4.2-6.2 4.2S1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.8"/>'),
  trash: wrap('<path d="M3 4.5h10M6.2 4.5V3h3.6v1.5M4.6 4.5l.6 8.5h5.6l.6-8.5"/>'),
  sparkles: wrap('<path d="M8 2.2 9.1 5.6 12.5 6.7 9.1 7.8 8 11.2 6.9 7.8 3.5 6.7 6.9 5.6ZM12.4 10.4l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6Z"/>'),
  palette: wrap('<circle cx="8" cy="8" r="5.5"/><circle cx="6" cy="6.2" r=".9" fill="currentColor"/><circle cx="9.6" cy="5.8" r=".9" fill="currentColor"/><circle cx="10.4" cy="9.2" r=".9" fill="currentColor"/><circle cx="6.2" cy="10" r=".9" fill="currentColor"/>'),
  touch: wrap('<circle cx="8" cy="6.8" r="2.2"/><path d="M8 2v1.2M4 6.8H2.8M13.2 6.8H12M8 9v5"/>'),
  hint: wrap('<circle cx="8" cy="8" r="5.4"/><path d="M8 7.2v3.6"/><circle cx="8" cy="4.8" r=".7" fill="currentColor"/>'),
  seed: wrap('<path d="M8 2.2v11.6M4.4 5.2 8 2.2l3.6 3M4.4 10.8 8 13.8l3.6-3"/>'),
  upgrade: wrap('<path d="M8 13V3.2M4.4 6.8 8 3l3.6 3.8"/>'),
  wrench: wrap('<path d="M10.2 3.2a2.8 2.8 0 0 0-3.2 3.9L3.2 10.9l1.9 1.9 3.8-3.8a2.8 2.8 0 0 0 3.9-3.2l-1.9 1.9-1.6-1.6Z"/>'),
  wall: wrap('<rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1"/><path d="M2.2 8h11.6M6.5 3.2V8M9.5 8v4.8"/>'),
  plus: wrap('<path d="M8 3v10M3 8h10"/>'),
  warning: wrap('<path d="M8 2.4 14 13H2Z"/><path d="M8 6.4v3.2"/><circle cx="8" cy="11.2" r=".6" fill="currentColor"/>'),
  chevronLeft: wrap('<path d="m10 3.5-4.5 4.5L10 12.5"/>'),
} as const;

export type AstrolabeIconId = keyof typeof ASTROLABE_ICONS;

export function statChip(icon: AstrolabeIconId, value: string | number, title: string, extraClass = ''): string {
  return `<span class="ui-stat-chip ${extraClass}" title="${title.replace(/"/g, '&quot;')}">${ASTROLABE_ICONS[icon]}<span>${value}</span></span>`;
}
