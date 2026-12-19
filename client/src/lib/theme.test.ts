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

function dispatchAnimationEnd(element: Element, animationName = 'vr-wipe-spread') {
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
    expect(document.querySelector('.theme-wipe')).toBeNull();
  });

  it('floods the incoming theme across the screen and flips under the cover', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 120, y: 240 });
    const overlay = document.querySelector<HTMLElement>('.theme-wipe');
    expect(overlay).not.toBeNull();
    expect(overlay!.dataset.theme).toBe('light');
    expect(overlay!.getAttribute('aria-hidden')).toBe('true');
    expect(overlay!.style.getPropertyValue('--wipe-x')).toBe('120px');
    expect(overlay!.style.getPropertyValue('--wipe-y')).toBe('240px');
    // The page stays on the old theme until the paint has covered it.
    expect(getTheme()).toBe('dark');

    // Unrelated animations ending on the overlay must not flip the theme early.
    dispatchAnimationEnd(overlay!, 'some-other-animation');
    expect(getTheme()).toBe('dark');

    dispatchAnimationEnd(overlay!);
    expect(getTheme()).toBe('light');
    expect(localStorage.getItem('vr-theme')).toBe('light');
    expect(overlay!.classList.contains('theme-wipe--out')).toBe(true);

    vi.advanceTimersByTime(450);
    expect(document.querySelector('.theme-wipe')).toBeNull();
  });

  it('falls back to a circular clip-path wipe when mask properties are unavailable', () => {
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
    const overlay = document.querySelector<HTMLElement>('.theme-wipe');
    expect(overlay).not.toBeNull();
    expect(overlay!.classList.contains('theme-wipe--clip')).toBe(true);
    expect(animate).toHaveBeenCalledTimes(1);
    const keyframes = animate.mock.calls[0]![0];
    expect(keyframes[0]?.clipPath).toContain('circle(0px at 40px 60px)');
    expect(keyframes[1]?.clipPath).toContain('at 40px 60px)');
    expect(getTheme()).toBe('dark');

    finish!();
    expect(getTheme()).toBe('light');
    expect(overlay!.classList.contains('theme-wipe--out')).toBe(true);
  });

  it('lands an in-flight wipe before starting the next so rapid clicks toggle back', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    toggleTheme({ x: 20, y: 20 });

    // The first click landed immediately (dark -> light) and the second wipe
    // targets dark, starting again from the new click position.
    expect(getTheme()).toBe('light');
    const wipes = [...document.querySelectorAll<HTMLElement>('.theme-wipe')];
    expect(wipes).toHaveLength(2);
    expect(wipes[0]!.classList.contains('theme-wipe--out')).toBe(true);
    expect(wipes[1]!.dataset.theme).toBe('dark');
    expect(wipes[1]!.style.getPropertyValue('--wipe-x')).toBe('20px');

    dispatchAnimationEnd(wipes[1]!);
    expect(getTheme()).toBe('dark');
  });

  it('switches instantly when reduced motion is requested', () => {
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    vi.stubGlobal('matchMedia', motionQuery(true));
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    expect(getTheme()).toBe('light');
    expect(document.querySelector('.theme-wipe')).toBeNull();
  });

  it('switches instantly when matchMedia is unavailable', () => {
    vi.stubGlobal('CSS', { registerProperty: vi.fn() });
    vi.stubGlobal('matchMedia', undefined);
    document.documentElement.dataset.theme = 'dark';

    toggleTheme({ x: 10, y: 10 });
    expect(getTheme()).toBe('light');
    expect(document.querySelector('.theme-wipe')).toBeNull();
  });
});
