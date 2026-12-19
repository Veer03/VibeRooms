import { useSyncExternalStore } from 'react';

/** Tiny matchMedia hook (used to switch between the fixed desktop and mobile room layouts). */
export function useMediaQuery(query: string): boolean {
  function getSnapshot(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia(query).matches;
  }

  function subscribe(callback: () => void): () => void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => {};
    }
    const media = window.matchMedia(query);
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
  }

  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
