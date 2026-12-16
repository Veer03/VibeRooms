import { describe, expect, it } from 'vitest';
import { RoomRegistry } from './RoomRegistry.js';

describe('RoomRegistry', () => {
  it('creates rooms with slugs and lists public rooms', () => {
    const registry = new RoomRegistry();
    const room = registry.create({ name: '  Punjabi  Night  ', genre: 'Punjabi' });
    expect(room.name).toBe('Punjabi Night');
    expect(room.slug).toMatch(/^punjabi-night-[a-f0-9]{6}$/);
    expect(room.isPublic).toBe(true);
    expect(registry.listPublic()).toHaveLength(1);
    expect(registry.count()).toBe(1);
  });

  it('hides private rooms from the public list and random picker', () => {
    const registry = new RoomRegistry();
    registry.create({ name: 'Private', isPublic: false });
    expect(registry.listPublic()).toHaveLength(0);
    expect(registry.randomPublic()).toBeNull();
  });

  it('returns a room from randomPublic when one exists', () => {
    const registry = new RoomRegistry();
    const created = registry.create({ name: 'English Pop' });
    expect(registry.randomPublic()?.id).toBe(created.id);
  });

  it('returns undefined for unknown room ids', () => {
    const registry = new RoomRegistry();
    expect(registry.get('missing')).toBeUndefined();
  });
});
