import { describe, expect, it, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  readMotionCount,
  recordMotionUse,
  tierForCount,
  tierForUse,
  useMotionTier,
} from './motionPrefs';

describe('motion preferences', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('ramps from fresh to familiar to fluent with use', () => {
    expect(tierForCount(0)).toBe('fresh');
    expect(tierForCount(1)).toBe('familiar');
    expect(tierForCount(2)).toBe('familiar');
    expect(tierForCount(3)).toBe('fluent');
    expect(tierForCount(30)).toBe('fluent');
  });

  it('records uses per control and returns the count before incrementing', () => {
    expect(readMotionCount('love-note')).toBe(0);
    expect(recordMotionUse('love-note')).toBe(0);
    expect(recordMotionUse('love-note')).toBe(1);
    expect(recordMotionUse('love-note')).toBe(2);
    expect(readMotionCount('love-note')).toBe(3);
    expect(tierForUse('love-note')).toBe('fluent');
    // Other controls keep their own budget.
    expect(readMotionCount('other')).toBe(0);
    expect(tierForUse('other')).toBe('fresh');
  });

  it('survives missing or corrupt storage data', () => {
    localStorage.setItem('vr-motion-frequency', '{not json');
    expect(readMotionCount('love-note')).toBe(0);
    localStorage.setItem('vr-motion-frequency', JSON.stringify({ 'love-note': -4, bad: 'x', keep: 2 }));
    expect(readMotionCount('love-note')).toBe(0);
    expect(readMotionCount('bad')).toBe(0);
    expect(readMotionCount('keep')).toBe(2);
  });

  it('adapts the hook after each open', () => {
    const { result, rerender } = renderHook(({ active }) => useMotionTier('love-note', active), {
      initialProps: { active: false },
    });
    expect(result.current).toBe('fresh');

    rerender({ active: true });
    expect(result.current).toBe('fresh');
    rerender({ active: false });
    rerender({ active: true });
    expect(result.current).toBe('familiar');
    rerender({ active: false });
    rerender({ active: true });
    expect(result.current).toBe('familiar');
    rerender({ active: false });
    rerender({ active: true });
    expect(result.current).toBe('fluent');
    expect(readMotionCount('love-note')).toBe(4);
  });
});
