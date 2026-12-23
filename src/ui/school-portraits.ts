import emberMortarUrl from '../assets/schools/ember_mortar.webp';
import prismLensUrl from '../assets/schools/prism_lens.webp';
import prismWeaverUrl from '../assets/schools/prism_weaver.webp';
import sculptorUrl from '../assets/schools/sculptor.webp';
import tinkerUrl from '../assets/schools/tinker.webp';
import voltConductorUrl from '../assets/schools/volt_conductor.webp';
import { SCHOOL_DEFS } from '../core/simulation';
import type { SchoolId } from '../core/types';

export const SCHOOL_PORTRAIT_URLS: Record<SchoolId, string> = {
  tinker: tinkerUrl,
  ember_mortar: emberMortarUrl,
  volt_conductor: voltConductorUrl,
  prism_lens: prismLensUrl,
  prism_weaver: prismWeaverUrl,
  sculptor: sculptorUrl,
};

/** Returns the bundled WebP portrait URL for an active SchoolId. */
export function getSchoolPortraitUrl(schoolId: SchoolId): string {
  return SCHOOL_PORTRAIT_URLS[schoolId] ?? tinkerUrl;
}

/** Renders a compact circular portrait medallion for headers, summary modals, and Hall of Fame cards. */
export function renderSchoolAvatarHtml(schoolId: SchoolId, sizePx = 36, extraClass = ''): string {
  const school = SCHOOL_DEFS[schoolId];
  const url = getSchoolPortraitUrl(schoolId);
  const cls = ['school-avatar-medallion', extraClass].filter(Boolean).join(' ');
  return `<span class="${cls}" style="--lord-accent:${school.accent};width:${sizePx}px;height:${sizePx}px" title="${school.name}"><img src="${url}" alt="${school.name}" loading="eager" decoding="async" /></span>`;
}
