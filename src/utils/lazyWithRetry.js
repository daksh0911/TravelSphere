import { lazy } from 'react';

const RELOAD_STORAGE_KEY = 'ts_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15000;
const STALE_CHUNK_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \d+ failed|error loading dynamically imported module/i;

export function isChunkLoadError(error) {
  const msg = String(error?.message || error || '');
  return STALE_CHUNK_PATTERN.test(msg);
}

/**
 * Triggers a single loop-safe page reload when a stale deployment chunk is detected.
 * Uses a timestamp cooldown instead of a permanent once-per-session flag so tabs
 * left open across multiple deployments can still recover automatically.
 */
export function attemptChunkReload() {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastReload = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || 0);
    if (lastReload && now - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wrapper around React.lazy that retries a failed dynamic import once
 * (handling transient network drops) and reloads the page safely if a
 * stale hashed chunk is requested after a new deployment.
 */
export function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }

      await new Promise((resolve) => setTimeout(resolve, 250));

      try {
        return await importer();
      } catch (retryError) {
        if (isChunkLoadError(retryError) && attemptChunkReload()) {
          // Keep Suspense pending while the browser reloads fresh assets
          return new Promise(() => {});
        }
        throw retryError;
      }
    }
  });
}
