/**
 * Demo profiles the "Load demo plant" action can create.
 * Each profile has its own Confluence space; all changes go into the
 * shared ECO Jira project.
 */
import { PLANT_SPACE, PAGES, ECOS } from './plant.js';
import { PHARMA_SPACE, PHARMA_PAGES, PHARMA_ECOS } from './pharma.js';

export const PROFILES = {
  assembly: {
    label: 'Assembly line (bolt torque, valve openings)',
    space: PLANT_SPACE,
    pages: PAGES,
    ecos: ECOS,
  },
  pharma: {
    label: 'Pharma tablet plant (drying temperature, press force and speed)',
    space: PHARMA_SPACE,
    pages: PHARMA_PAGES,
    ecos: PHARMA_ECOS,
  },
};

export const PROFILE_KEYS = Object.keys(PROFILES);

/** Spaces the analysis always scans in full, in addition to search results. */
export const DEMO_SPACE_KEYS = Object.values(PROFILES).map((p) => p.space.key);

/** Resolve user input ("pharma", "tablet", "both", empty) to profile keys. */
export function resolveProfiles(input) {
  const value = String(input || '').trim().toLowerCase();
  if (!value) return ['assembly'];
  if (['both', 'all'].includes(value)) return PROFILE_KEYS;
  const hit = PROFILE_KEYS.find((key) => value.includes(key) || PROFILES[key].label.toLowerCase().includes(value));
  return hit ? [hit] : ['assembly'];
}
