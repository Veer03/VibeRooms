import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type WipeOrigin = { x: number; y: number };
export type SetThemeOptions = { origin?: WipeOrigin; animate?: boolean };

const STORAGE_KEY = 'vr-theme';
const EVENT = 'vr-theme-change';
const BLOOM_ANIMATION = 'vr-bloom-fade';
const BLOOM_DURATION_MS = 760;

/** Removes the light bloom that is currently playing, if any. */
let stopActiveBloom: (() => void) | null = null;

function currentTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable in private modes; theme still applies for this visit.
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (bg) meta.setAttribute('content', bg);
  }
  window.dispatchEvent(new Event(EVENT));
}

export function getTheme(): Theme {
  return currentTheme();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function shouldAnimateBloom(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.visibilityState === 'hidden') return false;
  if (typeof window.matchMedia !== 'function') return false;
  return !prefersReducedMotion();
}

/**
 * Blooms a soft pool of the new palette's light out from the lamp. The overlay
 * only animates `transform` and `opacity` on two plain gradient layers — no
 * backdrop blur, SVG filters, or animated palette tokens — so switching day and
 * night stays smooth even on busy pages. The palette itself swaps instantly
 * underneath the bloom.
 */
function startBloom(target: Theme, origin: WipeOrigin): void {
  // Rapid re-clicks drop the old bloom and start fresh from the new lamp.
  stopActiveBloom?.();

  const overlay = document.createElement('div');
  overlay.className = 'theme-ripple';
  overlay.dataset.theme = target;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.setProperty('--wipe-x', `${origin.x}px`);
  overlay.style.setProperty('--wipe-y', `${origin.y}px`);
  document.documentElement.classList.add('vr-theme-bloom');

  for (const layer of ['glow', 'ring']) {
    const span = document.createElement('span');
    span.className = `theme-ripple__${layer}`;
    overlay.appendChild(span);
  }
  document.body.appendChild(overlay);

  let cleaned = false;
  let timeout = 0;

  function remove() {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(timeout);
    overlay.removeEventListener('animationend', onAnimationEnd);
    overlay.remove();
    document.documentElement.classList.remove('vr-theme-bloom');
    if (stopActiveBloom === stop) stopActiveBloom = null;
  }

  function stop() {
    remove();
  }

  function onAnimationEnd(event: AnimationEvent) {
    if (event.target !== overlay) return;
    if (event.animationName && event.animationName !== BLOOM_ANIMATION) return;
    remove();
  }

  stopActiveBloom = stop;
  overlay.addEventListener('animationend', onAnimationEnd);

  // Safety net in case the animation event never fires (throttled tab, etc.).
  timeout = window.setTimeout(remove, BLOOM_DURATION_MS + 160);
}

export function setTheme(theme: Theme, options: SetThemeOptions = {}): void {
  const { origin, animate = true } = options;
  if (currentTheme() === theme) {
    stopActiveBloom?.();
    return;
  }
  applyTheme(theme);
  if (!animate || !origin || !shouldAnimateBloom()) {
    stopActiveBloom?.();
    return;
  }
  startBloom(theme, origin);
}

export function toggleTheme(origin?: WipeOrigin): void {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next, origin ? { origin } : {});
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'light' as Theme);
  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggle: toggleTheme,
  };
}
