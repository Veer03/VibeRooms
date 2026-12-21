import { beforeEach, describe, expect, it } from 'vitest';
import { getGuest, saveNickname } from './guest';

describe('guest identity', () => {
  beforeEach(() => localStorage.clear());

  it('creates and reuses a guest id and private secret', () => {
    const first = getGuest();
    const second = getGuest();
    expect(first.id).toBe(second.id);
    expect(first.secret).toBe(second.secret);
    expect(first.secret.length).toBeGreaterThanOrEqual(16);
    expect(first.nickname.length).toBeGreaterThan(0);
  });

  it('upgrades an older stored guest with a secret without changing its id', () => {
    localStorage.setItem('viberooms.guest', JSON.stringify({ id: 'old-id', nickname: 'Old' }));
    const guest = getGuest();
    expect(guest.id).toBe('old-id');
    expect(guest.secret.length).toBeGreaterThanOrEqual(16);
    const stored = JSON.parse(localStorage.getItem('viberooms.guest') ?? '{}') as {
      secret?: string;
    };
    expect(stored.secret).toBe(guest.secret);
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
