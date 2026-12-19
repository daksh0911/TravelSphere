import { useEffect } from 'react';

/**
 * Dynamically injects `<meta name="robots" content="noindex, nofollow" />`
 * while a non-indexable route (404, auth, private dashboard) is mounted.
 */
export default function useNoIndex() {
  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]');
    const created = !meta;
    const prevContent = meta?.getAttribute('content') || '';
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');

    return () => {
      if (created) {
        meta?.remove();
      } else if (meta) {
        meta.setAttribute('content', prevContent || 'index, follow');
      }
    };
  }, []);
}
