import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PublicRoom } from '@viberooms/shared';
import { apiGet, apiPost } from '../lib/api';
import { getGuest, saveNickname } from '../lib/guest';

type RoomsResponse = { rooms: PublicRoom[] };

export default function LobbyPage() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState(() => getGuest().nickname);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('all');
  const [sort, setSort] = useState<'listeners' | 'newest' | 'name'>('listeners');

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const room of rooms) {
      if (room.genre) set.add(room.genre);
      if (room.language) set.add(room.language);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [rooms]);

  const activeTag = tag !== 'all' && tags.includes(tag) ? tag : 'all';

  const visibleRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rooms.filter((room) => {
      if (activeTag !== 'all' && room.genre !== activeTag && room.language !== activeTag) {
        return false;
      }
      if (!q) return true;
      return `${room.name} ${room.genre ?? ''} ${room.language ?? ''}`.toLowerCase().includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'newest') return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (sort === 'name') return a.name.localeCompare(b.name);
      return (
        b.listenerCount - a.listenerCount || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
    });
  }, [rooms, search, activeTag, sort]);

  async function loadRooms() {
    try {
      const data = await apiGet<RoomsResponse>('/api/rooms');
      setRooms(data.rooms);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load rooms');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRooms();
    const timer = setInterval(() => void loadRooms(), 10_000);
    return () => clearInterval(timer);
  }, []);

  function enterRoom(roomId: string) {
    saveNickname(nickname);
    navigate(`/room/${roomId}`);
  }

  async function createRoom(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const data = await apiPost<{ room: PublicRoom }>('/api/rooms', {
        name: name.trim(),
        genre: genre.trim() || null,
        language: language.trim() || null,
        isPublic,
        hostId: getGuest().id,
      });
      enterRoom(data.room.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create room');
    } finally {
      setCreating(false);
    }
  }

  function joinByCode(event: React.FormEvent) {
    event.preventDefault();
    const raw = joinCode.trim();
    if (!raw) return;
    const match = raw.match(/\/room\/([^/?#]+)/);
    enterRoom(match?.[1] ?? raw);
  }

  async function joinRandom() {
    setError(null);
    try {
      const data = await apiGet<{ room: PublicRoom }>('/api/rooms/random');
      enterRoom(data.room.id);
    } catch {
      setError('No public rooms yet. Create the first one!');
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight">
              Vibe<span className="text-indigo-400">Rooms</span>
            </h1>
            <p className="mt-1 text-slate-400">Open rooms. Random people. One shared playlist.</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-400">
            Your nickname
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onBlur={() => saveNickname(nickname)}
              maxLength={40}
              className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-100 outline-none focus:border-indigo-500"
            />
          </label>
        </header>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={() => void joinRandom()}
            className="rounded-lg bg-indigo-500 px-4 py-2 font-semibold text-white hover:bg-indigo-400"
          >
            Join a random room
          </button>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="rounded-lg border border-slate-700 px-4 py-2 font-semibold text-slate-200 hover:border-slate-500"
          >
            {showCreate ? 'Cancel' : 'Create a room'}
          </button>
          <form onSubmit={joinByCode} className="flex gap-2">
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste room link or id"
              className="w-56 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
            <button className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:border-slate-500">
              Join
            </button>
          </form>
        </div>

        {showCreate && (
          <form onSubmit={createRoom} className="mt-5 grid gap-3 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:grid-cols-2">
            <label className="sm:col-span-2 text-sm text-slate-300">
              Room name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                placeholder="Friday Punjabi night"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-indigo-500"
              />
            </label>
            <label className="text-sm text-slate-300">
              Genre (optional)
              <input
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                maxLength={30}
                placeholder="Punjabi"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-indigo-500"
              />
            </label>
            <label className="text-sm text-slate-300">
              Language (optional)
              <input
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                maxLength={30}
                placeholder="Hindi"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-indigo-500"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4 accent-indigo-500"
              />
              Public room (anyone can find and join)
            </label>
            <button
              disabled={creating}
              className="rounded-lg bg-indigo-500 px-4 py-2 font-semibold text-white hover:bg-indigo-400 disabled:opacity-50 sm:col-span-2"
            >
              {creating ? 'Creating…' : 'Create and open room'}
            </button>
          </form>
        )}

        {error && <p className="mt-4 rounded-lg border border-rose-900 bg-rose-950/50 px-4 py-2 text-sm text-rose-300">{error}</p>}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Public rooms
            {rooms.length > 0 && (
              <span className="ml-2 font-normal normal-case tracking-normal text-slate-600">
                {visibleRooms.length} of {rooms.length}
              </span>
            )}
          </h2>
          {rooms.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search rooms or tags"
                aria-label="Search rooms"
                className="w-44 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm outline-none focus:border-indigo-500 sm:w-52"
              />
              <select
                value={activeTag}
                onChange={(e) => setTag(e.target.value)}
                aria-label="Filter rooms by tag"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
              >
                <option value="all">All tags</option>
                {tags.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                aria-label="Sort rooms"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
              >
                <option value="listeners">Most listeners</option>
                <option value="newest">Newest</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
          )}
        </div>
        {loading && <p className="mt-3 text-slate-500">Loading rooms…</p>}
        {!loading && rooms.length === 0 && (
          <div className="mt-3 rounded-xl border border-dashed border-slate-800 p-8 text-center text-slate-400">
            <p>No public rooms yet.</p>
            <p className="mt-1 text-sm">Be the first to open one and invite strangers in.</p>
          </div>
        )}
        {!loading && rooms.length > 0 && visibleRooms.length === 0 && (
          <div className="mt-3 rounded-xl border border-dashed border-slate-800 p-8 text-center text-slate-400">
            <p>No rooms match those filters.</p>
            <button
              onClick={() => {
                setSearch('');
                setTag('all');
              }}
              className="mt-2 text-sm text-indigo-400 hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleRooms.map((room) => (
            <li key={room.id}>
              <button
                onClick={() => enterRoom(room.id)}
                className="w-full rounded-xl border border-slate-800 bg-slate-900 p-4 text-left transition hover:border-indigo-500"
              >
                <p className="truncate font-semibold">{room.name}</p>
                <p className="mt-1 text-sm text-slate-400">
                  {[room.genre, room.language].filter(Boolean).join(' · ') || 'No tags'}
                </p>
                <p className="mt-3 text-xs text-slate-500">
                  {room.listenerCount} {room.listenerCount === 1 ? 'listener' : 'listeners'} · max {room.maxMembers}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
