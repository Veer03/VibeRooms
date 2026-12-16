import { beforeEach, describe, expect, it } from 'vitest';
import { getGuest, saveNickname } from './guest';

describe('guest identity', () => {
  beforeEach(() => localStorage.clear());

  it('creates and reuses a guest id', () => {
    const first = getGuest();
    const second = getGuest();
    expect(first.id).toBe(second.id);
    expect(first.nickname.length).toBeGreaterThan(0);
  });

  it('saves a trimmed nickname and caps its length', () => {
    const guest = getGuest();
    const updated = saveNickname('  Veer  ');
    expect(updated.id).toBe(guest.id);
    expect(updated.nickname).toBe('Veer');
    expect(saveNickname('x'.repeat(80)).nickname).toHaveLength(40);
  });

  it('falls back to a fresh guest when stored data is corrupt', () => {
    localStorage.setItem('viberooms.guest', '{not-json');
    const guest = getGuest();
    expect(guest.id).toBeTruthy();
    expect(guest.nickname).toMatch(/Guest/);
  });
});
