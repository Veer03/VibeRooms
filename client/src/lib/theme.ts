import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type WipeOrigin = { x: number; y: number };
export type SetThemeOptions = { origin?: WipeOrigin; animate?: boolean };

const STORAGE_KEY = 'vr-theme';
const EVENT = 'vr-theme-change';
const RIPPLE_ANIMATION = 'vr-ripple-sweep';
const RIPPLE_DURATION_MS = 1000;
const RIPPLE_FADE_MS = 240;
const RIPPLE_EASING = 'cubic-bezier(0.4, 0.05, 0.3, 1)';
const FILTER_ID = 'vr-glass-warp';

/** Removes the glass ripple that is currently playing, if any. */
let stopActiveRipple: (() => void) | null = null;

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

function supportsMaskRipple(): boolean {
  // The glass ripple animates the registered `--wipe-r` radius that drives its
  // masks and gradients, which ships alongside CSS.registerProperty.
  return typeof CSS !== 'undefined' && typeof CSS.registerProperty === 'function';
}

function shouldAnimateRipple(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.visibilityState === 'hidden') return false;
  if (typeof window.matchMedia !== 'function') return false;
  if (prefersReducedMotion()) return false;
  if (supportsMaskRipple()) return true;
  // Older engines still get a glassy circular sweep through WAAPI clip-path.
  return typeof Element.prototype.animate === 'function';
}

/**
 * Adds the SVG displacement map that warps the ripple's highlights into
 * wavy glass. Created once and reused by every ripple.
 */
function ensureWarpFilter(): void {
  if (document.getElementById(FILTER_ID)) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.style.pointerEvents = 'none';
  svg.innerHTML =
    `<defs><filter id="${FILTER_ID}" x="-15%" y="-15%" width="130%" height="130%" ` +
    'color-interpolation-filters="sRGB">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.009 0.015" numOctaves="2" seed="11" result="noise"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="noise" scale="46" xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter></defs>';
  document.body.appendChild(svg);
}

/**
 * Sweeps a translucent band of wavy glass out from `origin` while the page
 * underneath cross-fades to the new theme. Nothing is opaque, so the room,
 * lobby, or landing page stays visible and its colours visibly change through
 * the glass. The palette itself is already morphing via CSS transitions.
 */
function startRipple(target: Theme, origin: WipeOrigin): void {
  // Rapid re-clicks drop the old wave and start fresh from the new lamp.
  stopActiveRipple?.();
  ensureWarpFilter();

  const overlay = document.createElement('div');
  overlay.className = 'theme-ripple';
  overlay.dataset.theme = target;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.setProperty('--wipe-x', `${origin.x}px`);
  overlay.style.setProperty('--wipe-y', `${origin.y}px`);

  for (const layer of ['lens', 'sheen', 'crest']) {
    const span = document.createElement('span');
    span.className = `theme-ripple__${layer}`;
    overlay.appendChild(span);
  }
  document.body.appendChild(overlay);

  let cleaned = false;
  let timeout = 0;
  let fadeTimer = 0;
  let clipAnimation: Animation | null = null;

  function remove() {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(timeout);
    window.clearTimeout(fadeTimer);
    overlay.removeEventListener('animationend', onAnimationEnd);
    clipAnimation?.removeEventListener('finish', finish);
    clipAnimation?.removeEventListener('cancel', finish);
    overlay.remove();
    if (stopActiveRipple === stop) stopActiveRipple = null;
  }

  // Called once the wave has passed: ease out the last traces, then remove.
  function finish() {
    if (cleaned) return;
    overlay.removeEventListener('animationend', onAnimationEnd);
    clipAnimation?.removeEventListener('finish', finish);
    clipAnimation?.removeEventListener('cancel', finish);
    window.clearTimeout(timeout);
    overlay.classList.add('theme-ripple--out');
    fadeTimer = window.setTimeout(remove, RIPPLE_FADE_MS + 40);
  }

  function stop() {
    // A new ripple supersedes this one immediately.
    remove();
  }

  function onAnimationEnd(event: AnimationEvent) {
    if (event.target !== overlay) return;
    if (event.animationName && event.animationName !== RIPPLE_ANIMATION) return;
    finish();
  }

  stopActiveRipple = stop;

  if (supportsMaskRipple()) {
    overlay.addEventListener('animationend', onAnimationEnd);
  } else {
    overlay.classList.add('theme-ripple--clip');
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
      {
        duration: RIPPLE_DURATION_MS,
        easing: RIPPLE_EASING,
        fill: 'forwards',
      },
    );
    clipAnimation.addEventListener('finish', finish);
    clipAnimation.addEventListener('cancel', finish);
  }

  // Safety net in case the animation event never fires (throttled tab, etc.).
  timeout = window.setTimeout(finish, RIPPLE_DURATION_MS + 160);
}

export function setTheme(theme: Theme, options: SetThemeOptions = {}): void {
  const { origin, animate = true } = options;
  if (currentTheme() === theme) {
    stopActiveRipple?.();
    return;
  }
  // Start the colour morph right away so the page itself visibly changes
  // behind and around the glass wave.
  applyTheme(theme);
  if (!animate || !origin || !shouldAnimateRipple()) {
    stopActiveRipple?.();
    return;
  }
  startRipple(theme, origin);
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
