import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { RoomRegistry } from '../rooms/RoomRegistry.js';

describe('rooms REST API', () => {
  it('creates a room and returns it in the public list', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);

    const created = await request(app)
      .post('/api/rooms')
      .send({ name: 'Bollywood Beats', genre: 'Bollywood', language: 'Hindi' })
      .expect(201);
    expect(created.body.room.name).toBe('Bollywood Beats');
    expect(created.body.room.id).toBeTruthy();
    // New rooms default to music + video ("mix") unless a kind is chosen.
    expect(created.body.room.kind).toBe('mix');

    const list = await request(app).get('/api/rooms').expect(200);
    expect(list.body.rooms).toHaveLength(1);
    expect(list.body.rooms[0].name).toBe('Bollywood Beats');
    expect(list.body.rooms[0].kind).toBe('mix');
  });

  it('stores the chosen room kind and rejects unknown kinds', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);

    const watch = await request(app)
      .post('/api/rooms')
      .send({ name: 'Friday Movie Night', kind: 'watch' })
      .expect(201);
    expect(watch.body.room.kind).toBe('watch');

    const listen = await request(app)
      .post('/api/rooms')
      .send({ name: 'Punjabi Night', kind: 'listen' })
      .expect(201);
    expect(listen.body.room.kind).toBe('listen');

    await request(app)
      .post('/api/rooms')
      .send({ name: 'Bad Kind', kind: 'cinema' })
      .expect(400);
  });

  it('rejects invalid room payloads', async () => {
    const app = createApp(new RoomRegistry());
    await request(app).post('/api/rooms').send({ name: '   ' }).expect(400);
    await request(app).post('/api/rooms').send({ name: 'x'.repeat(61) }).expect(400);
    await request(app).post('/api/rooms').send({ name: 'Bad Kind', kind: 'cinema' }).expect(400);
  });

  it('fetches a room by id and 404s unknown ids', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);
    const created = await request(app).post('/api/rooms').send({ name: 'Lo-fi' }).expect(201);
    const id = created.body.room.id as string;

    const found = await request(app).get(`/api/rooms/${id}`).expect(200);
    expect(found.body.room.id).toBe(id);
    await request(app).get('/api/rooms/nope').expect(404);
  });

  it('suggests songs that match the room genre and language', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);
    const created = await request(app)
      .post('/api/rooms')
      .send({ name: 'Punjabi Night', genre: 'Punjabi', language: 'Punjabi' })
      .expect(201);
    const id = created.body.room.id as string;

    const response = await request(app).get(`/api/rooms/${id}/suggestions`).expect(200);
    const suggestions = response.body.suggestions as { genre: string; query: string }[];
    expect(suggestions).toHaveLength(6);
    expect(suggestions[0]?.genre).toBe('Punjabi');
    expect(suggestions[0]?.query).toMatch(/ /);
    await request(app).get('/api/rooms/nope/suggestions').expect(404);
  });

  it('boosts artists from the guest library when ranking suggestions', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);
    const created = await request(app).post('/api/rooms').send({ name: 'Anything Goes' }).expect(201);
    const id = created.body.room.id as string;

    const plain = await request(app).get(`/api/rooms/${id}/suggestions`).expect(200);
    expect(plain.body.suggestions[0].artist).not.toBe('Kendrick Lamar');

    const personal = await request(app)
      .get(`/api/rooms/${id}/suggestions`)
      .query({ artists: 'Kendrick Lamar' })
      .expect(200);
    expect(personal.body.suggestions[0].artist).toBe('Kendrick Lamar');
    expect(personal.body.suggestions).toHaveLength(6);
  });

  it('rejects a hostId without its private hostSecret', async () => {
    const app = createApp(new RoomRegistry());
    await request(app).post('/api/rooms').send({ name: 'Spoofed', hostId: 'victim' }).expect(400);
  });

  it('binds the host role to the secret supplied at creation', async () => {
    const registry = new RoomRegistry();
    const app = createApp(registry);
    const created = await request(app)
      .post('/api/rooms')
      .send({ name: 'Owned Room', hostId: 'host-1', hostSecret: 'host-secret-123' })
      .expect(201);
    const engine = registry.get(created.body.room.id as string)!;
    expect(engine.getConfig().hostId).toBe('host-1');
    expect(engine.getConfig().hostCredentialHash).toBeTruthy();
    expect(JSON.stringify(created.body)).not.toContain('host-secret-123');
  });

  it('rate limits room creation per IP', async () => {
    const app = createApp(new RoomRegistry());
    for (let i = 0; i < 20; i += 1) {
      await request(app).post('/api/rooms').send({ name: `Room ${i}` }).expect(201);
    }
    const limited = await request(app).post('/api/rooms').send({ name: 'Too many' }).expect(429);
    expect(limited.body.error).toMatch(/Too many rooms/);
    expect(limited.headers['retry-after']).toBeTruthy();
  });

  it('returns a random public room or 404 when none exist', async () => {
    const app = createApp(new RoomRegistry());
    await request(app).get('/api/rooms/random').expect(404);
    await request(app).post('/api/rooms').send({ name: 'Hip Hop' }).expect(201);
    const random = await request(app).get('/api/rooms/random').expect(200);
    expect(random.body.room.name).toBe('Hip Hop');
  });
});
