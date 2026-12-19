import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type WipeOrigin = { x: number; y: number };
export type SetThemeOptions = { origin?: WipeOrigin; animate?: boolean };

const STORAGE_KEY = 'vr-theme';
const EVENT = 'vr-theme-change';
const WIPE_ANIMATION = 'vr-wipe-spread';
const WIPE_DURATION_MS = 820;
const WIPE_FADE_MS = 320;

/** Lands (commits + fades) the wipe that is currently spreading, if any. */
let landActiveWipe: (() => void) | null = null;

function currentTheme(): Theme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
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

function supportsMaskWipe(): boolean {
  // The feathered edge relies on an animatable registered custom property
  // (`--wipe-r` in index.css), which ships alongside CSS.registerProperty.
  return typeof CSS !== 'undefined' && typeof CSS.registerProperty === 'function';
}

function shouldAnimateWipe(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.visibilityState === 'hidden') return false;
  if (typeof window.matchMedia !== 'function') return false;
  if (prefersReducedMotion()) return false;
  if (supportsMaskWipe()) return true;
  // Older engines still get the flood with a crisp circular clip-path edge.
  return typeof Element.prototype.animate === 'function';
}

/**
 * Floods the incoming theme across the viewport from `origin`, like paint
 * spreading over the screen. The theme flips while the flood fully covers the
 * page, then the paint dissolves to reveal it.
 */
function startWipe(target: Theme, origin: WipeOrigin): void {
  // Land any wipe already spreading so rapid clicks start cleanly from the new
  // lamp position. The old overlay keeps fading above the freshly applied
  // theme, so there is no flash between floods.
  landActiveWipe?.();

  const overlay = document.createElement('div');
  overlay.className = 'theme-wipe';
  overlay.dataset.theme = target;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.setProperty('--wipe-x', `${origin.x}px`);
  overlay.style.setProperty('--wipe-y', `${origin.y}px`);
  document.body.appendChild(overlay);

  let landed = false;
  let clipAnimation: Animation | null = null;

  function land() {
    if (landed) return;
    landed = true;
    window.clearTimeout(timeout);
    overlay.removeEventListener('animationend', onAnimationEnd);
    clipAnimation?.removeEventListener('finish', land);
    if (landActiveWipe === land) landActiveWipe = null;
    applyTheme(target);
    overlay.classList.add('theme-wipe--out');
    window.setTimeout(() => overlay.remove(), WIPE_FADE_MS + 80);
  }

  function onAnimationEnd(event: AnimationEvent) {
    if (event.target !== overlay) return;
    if (event.animationName && event.animationName !== WIPE_ANIMATION) return;
    land();
  }

  landActiveWipe = land;

  if (supportsMaskWipe()) {
    overlay.addEventListener('animationend', onAnimationEnd);
  } else {
    overlay.classList.add('theme-wipe--clip');
    const w = window.innerWidth;
    const h = window.innerHeight;
    const radius =
      Math.ceil(Math.hypot(Math.max(origin.x, w - origin.x), Math.max(origin.y, h - origin.y))) +
      64;
    clipAnimation = overlay.animate(
      [
        { clipPath: `circle(0px at ${origin.x}px ${origin.y}px)` },
        { clipPath: `circle(${radius}px at ${origin.x}px ${origin.y}px)` },
      ],
      { duration: WIPE_DURATION_MS, easing: 'cubic-bezier(0.5, 0.05, 0.2, 1)', fill: 'forwards' },
    );
    clipAnimation.addEventListener('finish', land);
    clipAnimation.addEventListener('cancel', land);
  }

  // Safety net in case the animation event never fires (throttled tab, etc.).
  const timeout = window.setTimeout(land, WIPE_DURATION_MS + 160);
}

export function setTheme(theme: Theme, options: SetThemeOptions = {}): void {
  const { origin, animate = true } = options;
  if (!animate || !origin || !shouldAnimateWipe()) {
    // An instant switch supersedes any flood still in flight.
    landActiveWipe?.();
    applyTheme(theme);
    return;
  }
  startWipe(theme, origin);
}

export function toggleTheme(origin?: WipeOrigin): void {
  // If a wipe is still spreading, land it first so the theme is already the
  // target of that flood. A rapid second click should then toggle back from
  // there rather than flood the same theme twice.
  landActiveWipe?.();
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next, origin ? { origin } : {});
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'dark' as Theme);
  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggle: toggleTheme,
  };
}
