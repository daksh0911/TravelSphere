import { useEffect } from 'react';

const SITE_NAME = 'TravelSphere';
const DEFAULT_PAGE_TITLE = 'TravelSphere - Discover your next journey';

/**
 * Sets the browser tab title for the current page.
 * usePageTitle('Hotels') -> "Hotels | TravelSphere"
 * usePageTitle() with no argument keeps the default site title.
 */
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : DEFAULT_PAGE_TITLE;
  }, [title]);
}
