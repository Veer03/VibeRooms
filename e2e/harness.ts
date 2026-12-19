import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@viberooms/shared';
import { createRoomsRouter } from '../server/src/http/roomsRoutes.js';
import { RoomRegistry } from '../server/src/rooms/RoomRegistry.js';
import { NoopRoomStore } from '../server/src/db/roomStore.js';
import { attachSocketHandlers, type VibeSocketServer } from '../server/src/sockets/index.js';
import { startRoomTicker } from '../server/src/rooms/roomTicker.js';
import type { ResolvedSong } from '../server/src/sources/youtube.js';
import { SEED_CATALOG, seedQuery } from '../server/src/catalog/seedCatalog.js';

/**
 * Deterministic, offline E2E server. It runs the real RoomRegistry, RoomEngine,
 * Socket.io handlers, REST routes, and ticker, but swaps the two external music
 * lookups for an in-memory catalog and serves a tiny local WAV for audio playback.
 * Nothing here touches YouTube, Audius, or Supabase.
 */

const PORT = Number(process.env.E2E_SERVER_PORT ?? 4100);
const CLIENT_ORIGIN = process.env.E2E_CLIENT_ORIGIN ?? 'http://localhost:5174';
const BASE_URL = `http://localhost:${PORT}`;

type E2ETrack = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
};

const TRACKS: E2ETrack[] = [
  { id: 'e2e00000001', title: 'Electric Sunrise', artist: 'Test Artist', durationMs: 180_000 },
  { id: 'e2e00000002', title: 'Quiet Rain', artist: 'Loop Friends', durationMs: 200_000 },
  { id: 'e2e00000003', title: 'Neon Nights', artist: 'Synth Crew', durationMs: 160_000 },
  { id: 'e2e00000004', title: 'Pasted Track', artist: 'Link Artist', durationMs: 150_000 },
  { id: 'e2e00000008', title: 'NSFW After Dark', artist: 'Mature Act', durationMs: 140_000 },
  // Stays a YouTube source so E2E can exercise video/theater mode with a fake iframe API.
  { id: 'e2e00000009', title: 'Movie Night Trailer', artist: 'Test Studio', durationMs: 180_000 },
];

function audioBuffer(seconds = 5, sampleRate = 8_000): Buffer {
  const samples = seconds * sampleRate;
  const buffer = Buffer.alloc(44 + samples);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples, 40);
  buffer.fill(128, 44);
  return buffer;
}

const WAV = audioBuffer();

function toResolved(track: E2ETrack, source: 'audius' | 'jamendo' = 'audius'): ResolvedSong {
  return {
    song: {
      id: track.id,
      artist: track.artist,
      title: track.title,
      mbid: null,
      language: null,
      genres: [],
      blocked: false,
    },
    source: {
      source,
      sourceId: track.id,
      durationMs: track.durationMs,
      embeddable: true,
      streamUrl: `${BASE_URL}/e2e/audio.wav`,
    },
  };
}

function resolveLink(link: string): Promise<ResolvedSong> {
  let id: string | null = null;
  // YouTube links resolve to the local audio source in E2E so tests stay offline.
  let source: 'audius' | 'jamendo' = 'audius';
  try {
    const url = new URL(link.trim().startsWith('http') ? link.trim() : `https://${link.trim()}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'jamendo.com' || host.endsWith('.jamendo.com')) source = 'jamendo';
    id = url.searchParams.get('v') ?? url.pathname.split('/').filter(Boolean).at(-1) ?? null;
  } catch {
    id = link.trim();
  }
  const track = TRACKS.find((entry) => entry.id === id);
  if (!track) {
    return Promise.reject(new Error('E2E: that link is not in the fake catalog.'));
  }
  if (track.id === 'e2e00000009') {
    return Promise.resolve({
      song: {
        id: track.id,
        artist: track.artist,
        title: track.title,
        mbid: null,
        language: null,
        genres: [],
        blocked: false,
      },
      source: {
        source: 'youtube',
        sourceId: track.id,
        durationMs: track.durationMs,
        embeddable: true,
      },
    });
  }
  return Promise.resolve(toResolved(track, source));
}

function resolveQuery(rawQuery: string): Promise<ResolvedSong> {
  const query = rawQuery.trim().replace(/\s+/g, ' ');
  const seed = SEED_CATALOG.find(
    (song) => seedQuery(song).toLowerCase() === query.toLowerCase(),
  );
  if (seed) {
    const stableId = `seed-${seedQuery(seed).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`;
    return Promise.resolve(
      toResolved({
        id: stableId,
        title: seed.title,
        artist: seed.artist,
        durationMs: 180_000,
      }),
    );
  }
  return Promise.resolve(
    toResolved({
      id: `query-${query.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      title: query,
      artist: 'E2E Search',
      durationMs: 180_000,
    }),
  );
}

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '64kb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'viberooms-e2e-harness' });
});

const registry = new RoomRegistry(new NoopRoomStore());
app.use('/api/rooms', createRoomsRouter(registry));

const E2E_PROVIDERS = { youtube: true, audius: true, jamendo: true };
const E2E_QUOTA = { used: 0, limit: 89, day: 'e2e' };
const E2E_SOURCES = new Set(['all', 'youtube', 'audius', 'jamendo']);

app.get('/api/search/providers', (_req, res) => {
  res.json({ providers: E2E_PROVIDERS, quota: E2E_QUOTA });
});

app.get('/api/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (!q) {
    res.status(400).json({ error: 'Missing search query' });
    return;
  }
  const sourceParam = typeof req.query.source === 'string' && req.query.source ? req.query.source : 'all';
  if (!E2E_SOURCES.has(sourceParam)) {
    res.status(400).json({ error: 'Unknown search source' });
    return;
  }
  const source = sourceParam === 'all' ? 'youtube' : sourceParam;
  const matches = TRACKS.filter(
    (track) =>
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      q.split(/\s+/).some((word) => track.title.toLowerCase().includes(word)),
  ).slice(0, 5);
  res.json({
    results: matches.map((track) => ({
      source,
      id: track.id,
      url:
        source === 'audius'
          ? `https://audius.co/e2e/${track.id}`
          : source === 'jamendo'
            ? `https://www.jamendo.com/track/${track.id}`
            : `https://www.youtube.com/watch?v=${track.id}`,
      title: track.title,
      artist: track.artist,
      durationMs: track.durationMs,
      thumbnailUrl: null,
    })),
    fallback: source !== 'youtube',
    source,
    providers: E2E_PROVIDERS,
    quota: E2E_QUOTA,
  });
});

app.get('/e2e/audio.wav', (_req, res) => {
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Content-Length', String(WAV.length));
  res.setHeader('Cache-Control', 'no-store');
  res.end(WAV);
});

const server = http.createServer(app);
const io: VibeSocketServer = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin: CLIENT_ORIGIN, credentials: true },
});

attachSocketHandlers(io, registry, { resolveLink, searchSong: resolveQuery });
const stopTicker = startRoomTicker(io, registry, 250);

// Close the underlying Engine.IO transports instead of sending a graceful
// Socket.IO disconnect, so browsers see "transport close" and auto-reconnect.
app.post('/e2e/drop-sockets', (_req, res) => {
  for (const socket of io.sockets.sockets.values()) {
    socket.conn.close();
  }
  res.json({ ok: true });
});

server.listen(PORT, () => {
  console.log(`[e2e] harness listening on ${BASE_URL} (client origin ${CLIENT_ORIGIN})`);
});

function shutdown() {
  stopTicker();
  io.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
