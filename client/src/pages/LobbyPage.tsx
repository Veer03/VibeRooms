import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { PublicRoom, RoomKind } from '@viberooms/shared';
import { apiGet, apiPost } from '../lib/api';
import { getGuest, saveNickname } from '../lib/guest';
import { useLibrary } from '../lib/library';
import { DEFAULT_ROOM_KIND, ROOM_KINDS, roomKindMeta } from '../lib/roomKind';
import Brand from '../components/ui/Brand';
import Dialog from '../components/ui/Dialog';
import Icon from '../components/ui/Icon';
import ThemeLamp from '../components/ui/ThemeLamp';
import RoomCard from '../components/RoomCard';

type RoomsResponse = { rooms: PublicRoom[] };

export default function LobbyPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const library = useLibrary();
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState(() => getGuest().nickname);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RoomKind>(DEFAULT_ROOM_KIND);
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showJoinLink, setShowJoinLink] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joiningRandom, setJoiningRandom] = useState(false);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('all');
  const [kindFilter, setKindFilter] = useState<'all' | RoomKind>('all');
  const [sort, setSort] = useState<'people' | 'newest' | 'name'>('people');

  const loadRooms = useCallback(async () => {
    try {
      const data = await apiGet<RoomsResponse>('/api/rooms');
      setRooms(data.rooms);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load rooms');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const timer = window.setInterval(() => void loadRooms(), 10_000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  // `/rooms?create=1` opens the create sheet directly (used by landing CTAs).
  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setShowCreate(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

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
      if (kindFilter !== 'all' && room.kind !== kindFilter) return false;
      if (activeTag !== 'all' && room.genre !== activeTag && room.language !== activeTag) {
        return false;
      }
      if (!q) return true;
      const kindLabel = roomKindMeta(room.kind);
      return `${room.name} ${kindLabel.badge} ${room.genre ?? ''} ${room.language ?? ''} ${room.nowPlaying?.title ?? ''} ${room.nowPlaying?.artist ?? ''}`
        .toLowerCase()
        .includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'newest') return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (sort === 'name') return a.name.localeCompare(b.name);
      return (
        b.listenerCount - a.listenerCount || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
    });
  }, [rooms, search, activeTag, kindFilter, sort]);

  const liveCount = rooms.filter((room) => room.listenerCount > 0).length;
  const totalListeners = rooms.reduce((sum, room) => sum + room.listenerCount, 0);

  function enterRoom(roomId: string) {
    saveNickname(nickname);
    navigate(`/room/${roomId}`);
  }

  function openCreate() {
    setCreateError(null);
    setShowCreate(true);
  }

  async function createRoom(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const data = await apiPost<{ room: PublicRoom }>('/api/rooms', {
        name: name.trim(),
        kind,
        genre: genre.trim() || null,
        language: language.trim() || null,
        isPublic,
        hostId: getGuest().id,
      });
      setShowCreate(false);
      setName('');
      setKind(DEFAULT_ROOM_KIND);
      setGenre('');
      setLanguage('');
      setIsPublic(true);
      enterRoom(data.room.id);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create room');
    } finally {
      setCreating(false);
    }
  }

  function joinByCode(event: React.FormEvent) {
    event.preventDefault();
    const raw = joinCode.trim();
    if (!raw) return;
    const match = raw.match(/\/room\/([^/?#]+)/);
    const id = match?.[1] ?? raw;
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      setJoinError('That does not look like a room link or id.');
      return;
    }
    setJoinError(null);
    setShowJoinLink(false);
    setJoinCode('');
    enterRoom(id);
  }

  async function joinRandom() {
    if (joiningRandom) return;
    setJoiningRandom(true);
    setError(null);
    try {
      const data = await apiGet<{ room: PublicRoom }>('/api/rooms/random');
      enterRoom(data.room.id);
    } catch {
      setError('No public rooms yet. Create the first one!');
    } finally {
      setJoiningRandom(false);
    }
  }

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[26rem] bg-[radial-gradient(65%_80%_at_50%_0%,var(--accent-soft),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="vr-grain pointer-events-none absolute inset-x-0 top-0 -z-0 h-[26rem] mix-blend-overlay"
      />

      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand to="/" />
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <label className="flex items-center gap-2 text-xs text-muted">
              <span className="hidden sm:inline">Your nickname</span>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onBlur={() => saveNickname(nickname)}
                maxLength={40}
                aria-label="Your nickname"
                className="input w-28 px-2.5 py-1.5 text-[0.8rem] sm:w-40"
              />
            </label>
            <ThemeLamp />
          </div>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        {/* Hero */}
        <section className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="vr-eyebrow inline-flex items-center gap-2">
              <span className="live-dot" aria-hidden="true" />
              The lobby
            </p>
            <h1 className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[0.98] tracking-[-0.035em]">
              Vibe<span className="text-accent">Rooms</span>
            </h1>
            <p className="mt-3 max-w-lg text-pretty text-[1rem] text-muted">
              Open rooms. Random people. One shared queue. Find a room that matches your vibe, or
              open your own and invite the group chat.
            </p>
            {!loading && rooms.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="door" size={14} /> {rooms.length} public {rooms.length === 1 ? 'room' : 'rooms'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="users" size={14} /> {totalListeners} {totalListeners === 1 ? 'person' : 'people'} in rooms · {liveCount} live
                </span>
                {library.favorites.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="star" size={13} className="text-favorite" /> {library.favorites.length} saved
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCreate}
              className="btn btn-primary px-5 py-3"
            >
              <Icon name="plus" size={16} />
              Create a room
            </button>
            <button
              type="button"
              onClick={() => void joinRandom()}
              disabled={joiningRandom}
              className="btn btn-secondary px-4 py-3"
            >
              <Icon name="sparkles" size={15} />
              {joiningRandom ? 'Finding a room…' : 'Join a random room'}
            </button>
            <button
              type="button"
              onClick={() => {
                setJoinError(null);
                setShowJoinLink(true);
              }}
              className="btn btn-ghost px-4 py-3"
            >
              <Icon name="link" size={15} />
              Join with a link
            </button>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <span>{error}</span>
            <button type="button" onClick={() => void loadRooms()} className="btn btn-secondary btn-xs">
              Try again
            </button>
          </div>
        )}

        {/* Room list */}
        <section className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-[1.7rem] font-semibold tracking-tight">
                Public rooms
              </h2>
              {rooms.length > 0 && (
                <p className="mt-0.5 text-xs text-faint">
                  Showing {visibleRooms.length} of {rooms.length}
                </p>
              )}
            </div>
            {rooms.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Icon
                    name="search"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search rooms or tags"
                    aria-label="Search rooms"
                    className="input w-48 py-1.5 pl-9 text-sm sm:w-60"
                  />
                </div>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as typeof sort)}
                  aria-label="Sort rooms"
                  className="input w-auto py-1.5 pr-8 text-sm"
                >
                  <option value="people">Most people</option>
                  <option value="newest">Newest</option>
                  <option value="name">Name A–Z</option>
                </select>
              </div>
            )}
          </div>

          {rooms.length > 0 && (
            <div
              role="group"
              aria-label="Filter rooms by type"
              className="mt-4 flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setKindFilter('all')}
                aria-pressed={kindFilter === 'all'}
                className={`chip chip--button ${kindFilter === 'all' ? 'chip--active' : ''}`}
              >
                All types
              </button>
              {ROOM_KINDS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setKindFilter(entry.id)}
                  aria-pressed={kindFilter === entry.id}
                  className={`chip chip--button ${kindFilter === entry.id ? 'chip--active' : ''}`}
                >
                  <Icon name={entry.icon} size={13} />
                  {entry.filterLabel}
                </button>
              ))}
            </div>
          )}

          {rooms.length > 0 && tags.length > 0 && (
            <div
              role="group"
              aria-label="Filter rooms by tag"
              className="mt-3 flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setTag('all')}
                aria-pressed={activeTag === 'all'}
                className={`chip chip--button ${activeTag === 'all' ? 'chip--active' : ''}`}
              >
                All tags
              </button>
              {tags.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTag(option)}
                  aria-pressed={activeTag === option}
                  className={`chip chip--button ${activeTag === option ? 'chip--active' : ''}`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}

          <div className="mt-6">
            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }, (_, index) => (
                  <div key={index} className="card p-3">
                    <div className="skeleton aspect-[16/10] w-full" />
                    <div className="skeleton mt-4 h-5 w-2/3" />
                    <div className="skeleton mt-2 h-3.5 w-1/2" />
                    <div className="skeleton mt-4 h-5 w-24 rounded-full" />
                  </div>
                ))}
              </div>
            ) : rooms.length === 0 ? (
              <div className="card-soft flex flex-col items-center gap-3 px-6 py-16 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <Icon name="disc" size={28} />
                </span>
                <p className="font-display text-2xl font-semibold tracking-tight">No public rooms yet.</p>
                <p className="max-w-sm text-sm text-muted">
                  Be the first to open one — for music, a watch party, or both.
                </p>
                <button type="button" onClick={openCreate} className="btn btn-primary mt-1">
                  <Icon name="plus" size={16} />
                  Open the first room
                </button>
              </div>
            ) : visibleRooms.length === 0 ? (
              <div className="card-soft flex flex-col items-center gap-2 px-6 py-14 text-center">
                <p className="font-display text-xl font-semibold tracking-tight">
                  No rooms match those filters.
                </p>
                <p className="text-sm text-muted">Try a different search or clear the filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setTag('all');
                    setKindFilter('all');
                  }}
                  className="btn btn-secondary btn-sm mt-2"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleRooms.map((room) => (
                  <li key={room.id}>
                    <RoomCard room={room} onOpen={(next) => enterRoom(next.id)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <p className="mt-14 text-center text-xs text-faint">
          New here?{' '}
          <Link to="/" className="underline decoration-line-strong underline-offset-4 hover:text-ink">
            Read how VibeRooms works
          </Link>
        </p>
      </main>

      {/* Create room sheet */}
      <Dialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Open a room"
        subtitle="Pick what the room is for, give it a name, and add songs or videos once you step in."
      >
        <form onSubmit={createRoom} className="grid gap-4 sm:grid-cols-2">
          <fieldset className="sm:col-span-2">
            <legend className="vr-label">Room type</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {ROOM_KINDS.map((entry) => {
                const active = kind === entry.id;
                return (
                  <label
                    key={entry.id}
                    className={`relative flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft/60'
                        : 'border-line bg-bg/50 hover:border-line-strong'
                    }`}
                  >
                    <input
                      type="radio"
                      name="room-kind"
                      value={entry.id}
                      checked={active}
                      onChange={() => setKind(entry.id)}
                      className="sr-only"
                    />
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <Icon
                        name={entry.icon}
                        size={15}
                        className={active ? 'text-accent' : 'text-muted'}
                      />
                      {entry.label}
                    </span>
                    <span className="text-xs leading-snug text-muted">{entry.description}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="sm:col-span-2">
            <label htmlFor="room-name" className="vr-label">
              Room name
            </label>
            <input
              id="room-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
              autoFocus
              placeholder={roomKindMeta(kind).roomPlaceholder}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="room-genre" className="vr-label">
              Genre (optional)
            </label>
            <input
              id="room-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              maxLength={30}
              placeholder="Punjabi"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="room-language" className="vr-label">
              Language (optional)
            </label>
            <input
              id="room-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              maxLength={30}
              placeholder="Hindi"
              className="input"
            />
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-line bg-bg/50 p-3.5 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              <span className="block font-medium text-ink">Public room (anyone can find and join)</span>
              <span className="mt-0.5 block text-xs text-muted">
                Uncheck for a private room — it stays hidden from the lobby and only opens by link.
              </span>
            </span>
          </label>

          {createError && (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger-soft px-3.5 py-2 text-sm text-danger sm:col-span-2">
              {createError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:col-span-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setShowCreate(false)} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={creating || !name.trim()} className="btn btn-primary">
              {creating ? 'Creating…' : 'Create and open room'}
              {!creating && <Icon name="arrowRight" size={16} />}
            </button>
          </div>
        </form>
      </Dialog>

      {/* Join by link sheet */}
      <Dialog
        open={showJoinLink}
        onClose={() => setShowJoinLink(false)}
        title="Join with a link"
        subtitle="Paste a room link or the room id someone shared with you."
      >
        <form onSubmit={joinByCode} className="space-y-4">
          <div>
            <label htmlFor="join-code" className="vr-label">
              Room link or id
            </label>
            <input
              id="join-code"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste room link or id"
              className="input"
              autoFocus
            />
          </div>
          {joinError && <p className="text-sm text-danger">{joinError}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setShowJoinLink(false)} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={!joinCode.trim()} className="btn btn-primary">
              Join
              <Icon name="arrowRight" size={16} />
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
