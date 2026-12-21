import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTheme, setTheme, toggleTheme } from './theme';

const motionQuery = (matches: boolean) =>
  ((query: string) =>
    ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList) as typeof window.matchMedia;

const originalAnimate = Element.prototype.animate;

function dispatchAnimationEnd(element: Element, animationName = 'vr-ripple-sweep') {
  const event = new Event('animationend');
  Object.defineProperty(event, 'animationName', { value: animationName });
  element.dispatchEvent(event);
}

describe('theme', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.body.innerHTML = '';
    localStorage.clear();
    vi.stubGlobal('matchMedia', motionQuery(false));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalAnimate === undefined) {
      delete (Element.prototype as { animate?: unknown }).animate;
    } else {
      Element.prototype.animate = originalAnimate;
    }
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
  });

  it('treats a fresh visit with no saved choice as cream-paper light', () => {
    expect(getTheme()).toBe('light');
    // Light is the absence of the dark marker, so a first visit never flashes dark.
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('keeps a saved dark choice when the page loads it', () => {
    document.documentElement.dataset.theme = 'dark';
    expect(getTheme()).toBe('dark');
    expect(localStorage.getItem('vr-theme')).toBeNull();
  });

  it('applies a theme instantly, persists it, and notifies subscribers', () => {
    document.documentElement.dataset.theme = 'dark';
    const seen: string[] = [];
    const listener = () => seen.push(getTheme());
    window.addEventListener('vr-theme-change', listener);
    setTheme('light', { animate: false });
    window.removeEventListener('vr-theme-change', listener);
    expect(getTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('vr-theme')).toBe('light');
    expect(seen).toEqual(['light']);
    expect(document.querySelector('.theme-ripple')).toBeNull();
  });

  it('changes the palette right away and sweeps a wavy glass band across it', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 120, y: 240 });
    // The page morphs immediately instead of waiting behind an opaque cover.
    expect(getTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('vr-theme')).toBe('light');

    const overlay = document.querySelector<HTMLElement>('.theme-ripple');
    expect(overlay).not.toBeNull();
    expect(overlay!.dataset.theme).toBe('light');
    expect(overlay!.getAttribute('aria-hidden')).toBe('true');
    expect(overlay!.style.getPropertyValue('--wipe-x')).toBe('120px');
    expect(overlay!.style.getPropertyValue('--wipe-y')).toBe('240px');
    expect(overlay!.querySelector('.theme-ripple__lens')).not.toBeNull();
    expect(overlay!.querySelector('.theme-ripple__sheen')).not.toBeNull();
    expect(overlay!.querySelector('.theme-ripple__crest')).not.toBeNull();
    // The displacement filter that makes the highlights wavy is in the DOM.
    expect(document.querySelector('#vr-glass-warp')).not.toBeNull();

    // Unrelated animations ending on the overlay must not end the wave early.
    dispatchAnimationEnd(overlay!, 'some-other-animation');
    expect(overlay!.classList.contains('theme-ripple--out')).toBe(false);

    dispatchAnimationEnd(overlay!);
    expect(overlay!.classList.contains('theme-ripple--out')).toBe(true);

    vi.advanceTimersByTime(450);
    expect(document.querySelector('.theme-ripple')).toBeNull();
  });

  it('falls back to a circular clip-path sweep without animatable custom properties', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', {});
    document.documentElement.dataset.theme = 'dark';
    let finish: (() => void) | null = null;
    const animate = vi.fn((_keyframes: Keyframe[], _options?: KeyframeAnimationOptions) => ({
      addEventListener: (type: string, handler: () => void) => {
        if (type === 'finish') finish = handler;
      },
      removeEventListener: () => {},
    }));
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;

    toggleTheme({ x: 40, y: 60 });
    expect(getTheme()).toBe('light');
    const overlay = document.querySelector<HTMLElement>('.theme-ripple');
    expect(overlay).not.toBeNull();
    expect(overlay!.classList.contains('theme-ripple--clip')).toBe(true);
    expect(animate).toHaveBeenCalledTimes(1);
    const keyframes = animate.mock.calls[0]![0];
    expect(keyframes[0]?.clipPath).toContain('circle(0px at 40px 60px)');
    expect(keyframes[1]?.clipPath).toContain('at 40px 60px)');
    expect(overlay!.classList.contains('theme-ripple--out')).toBe(false);

    finish!();
    expect(overlay!.classList.contains('theme-ripple--out')).toBe(true);
    vi.advanceTimersByTime(450);
    expect(document.querySelector('.theme-ripple')).toBeNull();
  });

  it('drops an in-flight wave on rapid clicks and starts the next from the new spot', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    toggleTheme({ x: 20, y: 20 });

    // The palette toggled twice (dark -> light -> dark) and only one wave runs.
    expect(getTheme()).toBe('dark');
    const ripples = [...document.querySelectorAll<HTMLElement>('.theme-ripple')];
    expect(ripples).toHaveLength(1);
    expect(ripples[0]!.dataset.theme).toBe('dark');
    expect(ripples[0]!.style.getPropertyValue('--wipe-x')).toBe('20px');
    expect(ripples[0]!.style.getPropertyValue('--wipe-y')).toBe('20px');

    dispatchAnimationEnd(ripples[0]!);
    expect(ripples[0]!.classList.contains('theme-ripple--out')).toBe(true);
  });

  it('switches instantly when reduced motion is requested', () => {
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    vi.stubGlobal('matchMedia', motionQuery(true));
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    expect(getTheme()).toBe('light');
    expect(document.querySelector('.theme-ripple')).toBeNull();
  });

  it('switches instantly when matchMedia is unavailable', () => {
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    vi.stubGlobal('matchMedia', undefined);
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    expect(getTheme()).toBe('light');
    expect(document.querySelector('.theme-ripple')).toBeNull();
  });
});
