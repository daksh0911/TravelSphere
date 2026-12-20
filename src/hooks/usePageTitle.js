import { useEffect } from 'react';

const SITE_NAME = 'TravelSphere';
export const DEFAULT_TITLE = `${SITE_NAME} — Plan Curated Journeys, Stays & Transit`;

/**
 * Normalizes any page title so "| TravelSphere" is appended strictly once.
 * Never produces "TravelSphere | TravelSphere".
 */
export function formatPageTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return DEFAULT_TITLE;
  const cleaned = rawTitle
    .replace(/(?:\s*\|\s*TravelSphere\s*)+$/i, '')
    .trim();
  if (!cleaned || cleaned.toLowerCase() === SITE_NAME.toLowerCase()) {
    return DEFAULT_TITLE;
  }
  return `${cleaned} | ${SITE_NAME}`;
}

/**
 * Sets the browser tab title for the current route without restoring a stale
 * title during AnimatePresence route cross-fades.
 */
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = formatPageTitle(title);
  }, [title]);
}
