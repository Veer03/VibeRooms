import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lockAppBackground, unlockAppBackground, useDelayedLoading } from './hooks';

function mountRoot() {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  return root;
}

describe('background lock', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.body.style.overflow = '';
    document.body.classList.remove('vr-modal-open');
  });

  it('shares one lock across nested overlays and restores the previous state', () => {
    const root = mountRoot();
    root.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'auto';

    lockAppBackground();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body).toHaveClass('vr-modal-open');
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect((root as HTMLElement & { inert: boolean }).inert).toBe(true);

    lockAppBackground();
    unlockAppBackground();
    // The first overlay is still open, so the page stays locked.
    expect(document.body.style.overflow).toBe('hidden');
    expect(root.getAttribute('aria-hidden')).toBe('true');

    unlockAppBackground();
    expect(document.body.style.overflow).toBe('auto');
    expect(document.body).not.toHaveClass('vr-modal-open');
    expect(root.getAttribute('aria-hidden')).toBe('false');
    // jsdom has no real `inert` property, so check that it is no longer truthy.
    expect(Boolean((root as HTMLElement & { inert?: boolean }).inert)).toBe(false);
  });

  it('removes an aria-hidden it added and tolerates a missing root', () => {
    const root = mountRoot();
    lockAppBackground();
    expect(root.getAttribute('aria-hidden')).toBe('true');
    unlockAppBackground();
    expect(root.hasAttribute('aria-hidden')).toBe(false);

    document.body.innerHTML = '';
    lockAppBackground();
    unlockAppBackground();
    expect(document.body.style.overflow).toBe('');
    expect(document.body).not.toHaveClass('vr-modal-open');
  });
});

describe('useDelayedLoading', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('only reveals a loading state after the delay and hides it immediately', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ loading }) => useDelayedLoading(loading, 120),
      { initialProps: { loading: true } },
    );
    expect(result.current).toBe(false);

    act(() => vi.advanceTimersByTime(119));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);

    rerender({ loading: false });
    expect(result.current).toBe(false);
  });

  it('cancels a pending reveal when data arrives early', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ loading }) => useDelayedLoading(loading, 120),
      { initialProps: { loading: true } },
    );
    rerender({ loading: false });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current).toBe(false);
  });
});
