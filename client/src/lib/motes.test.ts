import { describe, expect, it } from 'vitest';
import {
  MOTE_PALETTES,
  activeMoteCount,
  applyPointerRepulsion,
  createMotes,
  moteFramePosition,
} from './motes';

describe('createMotes', () => {
  it('returns the same field for the same seed and well-formed motes', () => {
    const first = createMotes(40, 1234);
    const second = createMotes(40, 1234);
    expect(first).toEqual(second);
    expect(first).not.toEqual(createMotes(40, 4321));
    expect(first).toHaveLength(40);

    for (const mote of first) {
      expect(mote.x).toBeGreaterThanOrEqual(0.03);
      expect(mote.x).toBeLessThanOrEqual(0.97);
      expect(mote.y).toBeGreaterThanOrEqual(0.03);
      expect(mote.y).toBeLessThanOrEqual(0.97);
      expect(mote.depth).toBeGreaterThan(0);
      expect(mote.depth).toBeLessThanOrEqual(1);
      expect(mote.radius).toBeGreaterThan(0);
      expect(mote.color).toBeGreaterThanOrEqual(0);
      expect(mote.color).toBeLessThan(6);
      expect(mote.scrollLift).toBeGreaterThanOrEqual(0);
    }
  });

  it('mixes ambient drift with a scroll-reactive minority', () => {
    const motes = createMotes(400, 99);
    const reactive = motes.filter((mote) => mote.reactive);
    expect(reactive.length / motes.length).toBeGreaterThan(0.2);
    expect(reactive.length / motes.length).toBeLessThan(0.4);
    for (const mote of motes) {
      if (mote.reactive) expect(mote.scrollLift).toBeGreaterThan(0.1);
      else expect(mote.scrollLift).toBe(0);
    }
  });

  it('handles an empty or odd count', () => {
    expect(createMotes(0)).toEqual([]);
    expect(createMotes(3.9, 7)).toHaveLength(3);
  });
});

describe('moteFramePosition', () => {
  it('drifts over time and keeps coordinates near the viewport', () => {
    const mote = createMotes(1, 5)[0]!;
    const start = moteFramePosition(mote, 0, 0, 1200, 800);
    const later = moteFramePosition(mote, 2.5, 0, 1200, 800);
    expect(later.x).not.toBe(start.x);
    expect(later.y).not.toBe(start.y);
    expect(start.x).toBeGreaterThan(0);
    expect(start.x).toBeLessThan(1200);
    expect(start.y).toBeGreaterThan(0);
    expect(start.y).toBeLessThan(800);
    expect(start.alpha).toBeGreaterThan(0);
  });

  it('lifts reactive motes with scroll but leaves the ambient majority alone', () => {
    const motes = createMotes(120, 77);
    const reactive = motes.find((mote) => mote.reactive)!;
    const ambient = motes.find((mote) => !mote.reactive)!;

    const base = moteFramePosition(reactive, 3, 0, 1000, 800);
    const scrolled = moteFramePosition(reactive, 3, 1, 1000, 800);
    expect(scrolled.y).toBeLessThan(base.y);

    const ambientBase = moteFramePosition(ambient, 3, 0, 1000, 800);
    const ambientScrolled = moteFramePosition(ambient, 3, 1, 1000, 800);
    expect(ambientScrolled.x).toBeCloseTo(ambientBase.x, 6);
    expect(ambientScrolled.y).toBeCloseTo(ambientBase.y, 6);
  });
});

describe('applyPointerRepulsion', () => {
  it('pushes motes away inside the radius and leaves distant ones untouched', () => {
    const moved = applyPointerRepulsion(110, 100, { x: 100, y: 100 }, 100);
    expect(moved.x).toBeGreaterThan(110);
    expect(moved.y).toBeCloseTo(100, 6);

    expect(applyPointerRepulsion(300, 100, { x: 100, y: 100 }, 100)).toEqual({ x: 300, y: 100 });
    expect(applyPointerRepulsion(300, 100, null, 100)).toEqual({ x: 300, y: 100 });
  });
});

describe('activeMoteCount', () => {
  it('scales the field down on small screens', () => {
    expect(activeMoteCount(390, 844, 56)).toBe(24);
    expect(activeMoteCount(768, 1024, 56)).toBe(38);
    expect(activeMoteCount(1366, 768, 56)).toBe(48);
    expect(activeMoteCount(1920, 1080, 56)).toBe(56);
  });
});

describe('MOTE_PALETTES', () => {
  it('separates sunlit multiply dust from lit dark-room dust', () => {
    expect(MOTE_PALETTES.light.blend).toBe('multiply');
    expect(MOTE_PALETTES.dark.blend).toBe('screen');
    expect(MOTE_PALETTES.light.colors).toHaveLength(6);
    expect(MOTE_PALETTES.dark.colors).toHaveLength(6);
    expect(MOTE_PALETTES.light.colors).not.toEqual(MOTE_PALETTES.dark.colors);
  });
});
